import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { chooseCard, periodFor, publicDecks, validateDrawInput } from './cards.js';

const cookieName = 'oracle_session';
function sameToken(left, right) {
  return typeof left === 'string' && typeof right === 'string' && /^[a-f0-9]{64}$/.test(left) && /^[a-f0-9]{64}$/.test(right)
    && timingSafeEqual(Buffer.from(left), Buffer.from(right));
}
function cookieToken(req) {
  return (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
}
const error = (status, message) => Object.assign(new Error(message), { status });

export function createApp(config, store) {
  const app = express();
  app.disable('x-powered-by');
  const limits = new Map();
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'",
    });
    next();
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const now = Date.now();
    if (limits.size >= 2000) for (const [key, row] of limits) if (row.until <= now) limits.delete(key);
    const key = config.clientIp ? config.clientIp(req) : req.ip;
    let limit = limits.get(key);
    if (!limit || limit.until <= now) {
      if (!limit && limits.size >= 2000) return next(error(503, '服务繁忙，请稍后再试'));
      limit = { count: 0, until: now + 60_000 };
      limits.set(key, limit);
    }
    if (++limit.count > 180) { res.set('Retry-After', '60'); return next(error(429, '操作太快，请稍后再试')); }
    next();
  });
  app.use(express.json({ limit: '8kb', strict: true }));
  app.get('/api/health', async (req, res) => {
    await store.health();
    res.json({ ok: true, service: 'oracle-server' });
  });
  app.get('/api/config', (req, res) => res.json({
    version: '0.1.0', timezone: 'Asia/Shanghai', paymentsEnabled: false,
    modes: ['daily', 'moment', 'weekly'], moodOptional: true,
    historyLimits: { daily: 7, moment: 30, weekly: 4 },
  }));
  app.get('/api/decks', (req, res) => res.json(publicDecks()));
  app.get('/api/session', async (req, res) => {
    let session = await store.session(cookieToken(req));
    if (!session) {
      const created = await store.newSession();
      session = created.row;
      res.cookie(cookieName, created.token, { httpOnly: true, secure: config.secureCookie, sameSite: 'lax', path: '/', maxAge: 30 * 86400_000 });
    }
    res.json({ scope: session.user_id, csrfToken: session.csrf, expiresAt: new Date(session.expires_at).toISOString() });
  });
  app.use('/api', async (req, res, next) => {
    const session = await store.session(cookieToken(req));
    if (!session) return next(error(401, '请先建立浏览器会话'));
    req.session = session;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (req.headers.origin && req.headers.origin !== (config.originFor ? config.originFor(req) : config.baseUrl)) return next(error(403, '请求来源无效'));
      if (!sameToken(req.headers['x-csrf-token'], session.csrf)) return next(error(403, '请求校验失败，请刷新后重试'));
      if (!req.is('application/json')) return next(error(415, '请使用 application/json 请求体'));
    }
    next();
  });
  app.post('/api/draws', async (req, res) => {
    const { kind, mood } = validateDrawInput(req.body);
    const key = req.get('Idempotency-Key');
    if (!key || !/^[A-Za-z0-9_-]{16,80}$/.test(key)) throw error(400, '缺少有效的抽牌请求编号');
    const record = await store.newDraw(req.session.user_id, kind, periodFor(kind), () => chooseCard(kind, mood), { key, mood });
    res.json(record);
  });
  app.get('/api/draws', async (req, res) => {
    if (Object.keys(req.query).some(key => !['limit', 'offset'].includes(key))) throw error(400, '分页参数无效');
    const limitText = req.query.limit ?? '30', offsetText = req.query.offset ?? '0';
    if (typeof limitText !== 'string' || typeof offsetText !== 'string' || !/^\d{1,3}$/.test(limitText) || !/^\d{1,6}$/.test(offsetText)) throw error(400, '分页参数无效');
    const limit = Number(limitText), offset = Number(offsetText);
    if (limit < 1 || limit > 50 || offset > 100000) throw error(400, '分页参数超出范围');
    res.json(await store.history(req.session.user_id, limit, offset));
  });
  app.get('/api/draws/:id', async (req, res) => {
    const record = await store.draw(req.session.user_id, req.params.id);
    if (!record) throw error(404, '没有找到这张牌');
    res.json(record);
  });
  app.post('/api/draws/:id/reveal', async (req, res) => {
    const record = await store.revealDraw(req.session.user_id, req.params.id);
    if (!record) throw error(404, '没有找到这张牌');
    res.json(record);
  });
  // Only the existing public frontend is served; keys, SQLite and src stay outside it.
  if (config.frontendPath) app.use(express.static(config.frontendPath, { dotfiles: 'deny', index: 'index.html' }));
  app.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: '地址不存在' } }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.type === 'entity.too.large' ? 413 : err.type === 'entity.parse.failed' ? 400 : (err.status >= 400 && err.status < 500 ? err.status : 500);
    const message = status === 500 ? '服务暂时不可用，请稍后再试' : status === 413 ? '请求内容过大' : err.type === 'entity.parse.failed' ? 'JSON 格式无效' : err.message;
    res.status(status).json({ error: { code: `HTTP_${status}`, message } });
  });
  return { app, store };
}
