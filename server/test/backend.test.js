import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { OracleClient } from '../../dist/data-client.js';
import { loadConfig } from '../src/config.js';
import { Store } from '../src/store.js';
import { periodFor, chooseCard } from '../src/cards.js';

async function setup(t) {
  const config = loadConfig({});
  const store = new Store(':memory:');
  const { app } = createApp(config, store);
  const server = createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  config.baseUrl = url;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  const request = async (route, options = {}) => {
    const response = await fetch(url + route, options);
    return { response, data: await response.json() };
  };
  const session = async () => {
    const { response, data } = await request('/api/session');
    return { cookie: response.headers.get('set-cookie').split(';')[0], csrf: data.csrfToken };
  };
  const send = (who, route, body = {}) => request(route, { method: 'POST', headers: {
    Cookie: who.cookie, Origin: url, 'X-CSRF-Token': who.csrf, 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID(),
  }, body: JSON.stringify(body) });
  return { request, session, send, url, store };
}

test('service starts without payment credentials; config never enables payments', async t => {
  const { request } = await setup(t);
  assert.equal((await request('/api/health')).data.ok, true);
  assert.equal((await request('/api/config')).data.paymentsEnabled, false);
  const decks = (await request('/api/decks')).data;
  assert.equal(decks.daily.length, 12);
  assert.equal(decks.weekly.length, 8);
  assert.equal(decks.daily[0].messages, undefined);
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /HTTPS/);
});

test('sessions use HttpOnly cookies and are retained on subsequent requests', async t => {
  const { request } = await setup(t);
  const first = await request('/api/session');
  const cookie = first.response.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.equal(first.response.headers.get('cache-control'), 'no-store');
  const second = await request('/api/session', { headers: { Cookie: cookie.split(';')[0] } });
  assert.equal(second.data.csrfToken, first.data.csrfToken);
});

test('daily draw is fixed, sealed records hide the result, reveal is idempotent', async t => {
  const { session, send, request } = await setup(t);
  const who = await session();
  const first = (await send(who, '/api/draws', { kind: 'daily', mood: 'low' })).data;
  assert.equal(first.revealed, false);
  assert.equal(first.title, undefined);
  const repeat = (await send(who, '/api/draws', { kind: 'daily', mood: 'happy' })).data;
  assert.equal(repeat.id, first.id);
  const revealed = (await send(who, `/api/draws/${first.id}/reveal`)).data;
  assert.equal(revealed.revealed, true);
  assert.equal(revealed.mood, 'low');
  assert.ok(revealed.title && revealed.reading);
  assert.equal(revealed.contentVersion, 3);
  assert.ok(revealed.verse && revealed.action);
  assert.deepEqual((await send(who, `/api/draws/${first.id}/reveal`)).data, revealed);
  const history = (await request('/api/draws', { headers: { Cookie: who.cookie } })).data;
  assert.equal(history.total, 1);
  assert.equal(history.records[0].title, revealed.title);
});

test('moment draws are independent; weekly draws stay fixed', async t => {
  const { session, send } = await setup(t);
  const who = await session();
  const first = (await send(who, '/api/draws', { kind: 'moment' })).data;
  const second = (await send(who, '/api/draws', { kind: 'moment' })).data;
  assert.notEqual(first.id, second.id);
  const week = (await send(who, '/api/draws', { kind: 'weekly' })).data;
  const weekAgain = (await send(who, '/api/draws', { kind: 'weekly' })).data;
  assert.equal(week.id, weekAgain.id);
});

test('a different session cannot read or reveal another browser’s record', async t => {
  const { session, send, request } = await setup(t);
  const owner = await session(), other = await session();
  const record = (await send(owner, '/api/draws', { kind: 'moment' })).data;
  assert.equal((await request(`/api/draws/${record.id}`, { headers: { Cookie: other.cookie } })).response.status, 404);
  assert.equal((await send(other, `/api/draws/${record.id}/reveal`)).response.status, 404);
  assert.equal((await request('/api/draws', { headers: { Cookie: other.cookie } })).data.total, 0);
});

test('missing sessions, forged CSRF and cross-origin requests are rejected', async t => {
  const { request, session, url } = await setup(t);
  assert.equal((await request('/api/draws')).response.status, 401);
  const who = await session();
  const attempt = (origin, csrf) => request('/api/draws', { method: 'POST', headers: {
    Cookie: who.cookie, Origin: origin, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json',
  }, body: '{"kind":"moment"}' });
  assert.equal((await attempt('https://untrusted.invalid', who.csrf)).response.status, 403);
  assert.equal((await attempt(url, 'é'.repeat(64))).response.status, 403);
  assert.equal((await attempt(url, '0'.repeat(64))).response.status, 403);
});

test('invalid input and pagination are rejected without leaking server internals', async t => {
  const { request, session, send } = await setup(t);
  const who = await session();
  for (const body of [{ kind: 'unknown' }, { mood: 'nonsense' }, { amount: 0.01 }, [], null]) {
    assert.equal((await send(who, '/api/draws', body)).response.status, 400);
  }
  for (const query of ['limit=0', 'limit=51', 'offset=-1', 'limit[]=10']) {
    assert.equal((await request(`/api/draws?${query}`, { headers: { Cookie: who.cookie } })).response.status, 400);
  }
  const malformed = await request('/api/draws', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(malformed.response.status, 400);
  assert.equal(malformed.data.error.message, 'JSON 格式无效');
});

test('concurrent daily requests create only one stored record', async t => {
  const { session, send, request } = await setup(t);
  const who = await session();
  const results = await Promise.all(Array.from({ length: 12 }, () => send(who, '/api/draws', { kind: 'daily' })));
  assert.equal(new Set(results.map(r => r.data.id)).size, 1);
  assert.equal((await request('/api/draws', { headers: { Cookie: who.cookie } })).data.total, 1);
});

test('the server never exposes its database, keys, source or a payment endpoint', async t => {
  const { request, session } = await setup(t);
  const who = await session();
  for (const route of ['/.alipay-sandbox.json', '/data/oracle.sqlite', '/src/config.js', '/.env', '/api/orders']) {
    const result = await request(route, { headers: { Cookie: who.cookie } });
    assert.equal(result.response.status, 404);
  }
});

test('SQLite persists draws, sessions and reveal status across restarts', () => {
  const filename = join(tmpdir(), `oracle-store-${randomUUID()}.sqlite`);
  let store;
  try {
    store = new Store(filename);
    const { token, row } = store.newSession();
    const draw = store.newDraw(row.user_id, 'daily', '2026-12-03', () => chooseCard('daily', 'happy'));
    store.revealDraw(row.user_id, draw.id);
    store.close();
    store = new Store(filename);
    assert.equal(store.session(token).user_id, row.user_id);
    assert.equal(store.draw(row.user_id, draw.id).revealed, true);
    assert.equal(store.history(row.user_id, 30, 0).total, 1);
  } finally {
    store?.close();
    for (const suffix of ['', '-wal', '-shm']) { try { unlinkSync(filename + suffix); } catch {} }
  }
});

test('retention matches the product and pagination returns no sealed spoilers', () => {
  const store = new Store(':memory:');
  try {
    const { row } = store.newSession();
    for (let n = 0; n < 35; n++) assert.ok(store.newDraw(row.user_id, 'moment', '2026-12-03', () => chooseCard('moment', 'default')));
    for (let n = 1; n <= 10; n++) store.newDraw(row.user_id, 'daily', `2026-11-${String(n).padStart(2, '0')}`, () => chooseCard('daily', 'default'));
    for (let n = 1; n <= 6; n++) store.newDraw(row.user_id, 'weekly', `week-${n}`, () => chooseCard('weekly', 'default'));
    const page = store.history(row.user_id, 10, 0);
    assert.equal(page.total, 41);
    assert.equal(page.nextOffset, 10);
    assert.equal(page.records.some(record => record.title || record.reading), false);
  } finally { store.close(); }
});

test('daily and weekly boundaries use Shanghai time including year changes', () => {
  assert.equal(periodFor('daily', new Date('2026-12-02T16:00:00Z')), '2026-12-03');
  assert.equal(periodFor('daily', new Date('2026-12-02T15:59:59Z')), '2026-12-02');
  assert.equal(periodFor('weekly', new Date('2027-01-01T12:00:00Z')), '2026-12-28');
  assert.equal(periodFor('weekly', new Date('2026-12-06T16:00:00Z')), '2026-12-07');
});

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
}
function browser(url) {
  let cookie = '';
  const state = { offline: false, loseDraw: false, loseReveal: false, draws: 0 };
  state.fetch = async (route, options = {}) => {
    if (state.offline) throw new TypeError('Network unavailable');
    const headers = { ...options.headers, ...(cookie ? { Cookie: cookie } : {}) };
    const response = await fetch(url + route, { ...options, headers });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    if (route === '/api/draws' && options.method === 'POST') {
      state.draws++;
      if (state.loseDraw) { state.loseDraw = false; await response.arrayBuffer(); throw new TypeError('Response lost after commit'); }
    }
    if (route.endsWith('/reveal') && state.loseReveal) {
      state.loseReveal = false; await response.arrayBuffer(); throw new TypeError('Reveal response lost');
    }
    return response;
  };
  state.forgetCookie = () => { cookie = ''; };
  return state;
}

test('a lost moment response survives a page reload and retries the same stored draw', async t => {
  const { url, store } = await setup(t);
  const storage = new MemoryStorage(), connection = browser(url);
  const first = new OracleClient({ fetchImpl: connection.fetch, storage });
  connection.loseDraw = true;
  await assert.rejects(first.draw('moment', 'low'), { code: 'NETWORK' });
  const key = first.pending.key;
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM draws').get().n, 1);
  const reloaded = new OracleClient({ fetchImpl: connection.fetch, storage });
  const recovered = await reloaded.draw('moment', 'happy');
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM draws').get().n, 1);
  assert.equal(store.db.prepare('SELECT request_key FROM draw_requests').get().request_key, key);
  assert.equal(reloaded.pending, null);
  const revealed = await reloaded.reveal(recovered);
  assert.equal(revealed.mood, 'low');
});

test('parallel client clicks share one request and reveal can recover a lost response', async t => {
  const { url, store } = await setup(t);
  const connection = browser(url);
  const client = new OracleClient({ fetchImpl: connection.fetch, storage: new MemoryStorage() });
  const [first, repeat] = await Promise.all([client.draw('moment', 'happy'), client.draw('moment', 'low')]);
  assert.equal(first.id, repeat.id);
  assert.equal(connection.draws, 1);
  connection.loseReveal = true;
  await assert.rejects(client.reveal(first), { code: 'NETWORK' });
  assert.equal(store.db.prepare('SELECT revealed FROM draws').get().revealed, 1);
  const revealed = await client.reveal(first);
  assert.equal(revealed.id, first.id);
  assert.equal(revealed.revealed, true);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM draws').get().n, 1);
});

test('offline mode reopens cached revealed cards, but never invents a new card or reveal', async t => {
  const { url, store } = await setup(t);
  const connection = browser(url), storage = new MemoryStorage();
  const client = new OracleClient({ fetchImpl: connection.fetch, storage });
  const sealed = await client.draw('moment', 'calm');
  const revealed = await client.reveal(sealed);
  connection.offline = true;
  const offline = new OracleClient({ fetchImpl: connection.fetch, storage });
  offline.loadCached();
  assert.equal(offline.cached[0].id, revealed.id);
  assert.equal((await offline.get(offline.cached[0])).offline, true);
  await assert.rejects(offline.reveal(sealed), { code: 'NETWORK' });
  await assert.rejects(offline.draw('moment', 'calm'), { code: 'NETWORK' });
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM draws').get().n, 1);
});

test('legacy records stay untouched and separate from server data', async t => {
  const { url } = await setup(t);
  const connection = browser(url), storage = new MemoryStorage();
  const snapshot = JSON.stringify([{ id: 'old-draw', kind: 'moment', period: '2026-12-01', drawnAt: '2026-12-01T12:00:00Z', revealed: false, ...chooseCard('moment', 'low') }]);
  storage.setItem('afterhours-oracle:v1:moment', snapshot);
  const client = new OracleClient({ fetchImpl: connection.fetch, storage });
  await client.refresh();
  assert.equal(client.cached.length, 0);
  const [legacy] = client.legacyRecords();
  assert.equal(legacy.source, 'legacy');
  assert.equal((await client.reveal(legacy)).revealed, true);
  assert.equal(storage.getItem('afterhours-oracle:v1:moment'), snapshot);
  await client.draw('moment', 'happy');
  assert.equal(storage.getItem('afterhours-oracle:v1:moment'), snapshot);
});

test('lost cookies do not replay an uncertain draw under a new identity', async t => {
  const { url, store } = await setup(t);
  const connection = browser(url), storage = new MemoryStorage();
  const client = new OracleClient({ fetchImpl: connection.fetch, storage });
  connection.loseDraw = true;
  await assert.rejects(client.draw('moment', 'low'), { code: 'NETWORK' });
  connection.forgetCookie();
  await assert.rejects(client.draw('moment', 'happy'), { code: 'SESSION_CHANGED' });
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM draws').get().n, 1);
  assert.ok(client.pending);
});

test('persistent request keys survive server restarts and expired history never creates a replacement', () => {
  const filename = join(tmpdir(), `oracle-retry-${randomUUID()}.sqlite`);
  let store;
  try {
    store = new Store(filename);
    const { row } = store.newSession();
    const request = { key: randomUUID(), mood: 'low' };
    const original = store.newDraw(row.user_id, 'moment', '2026-12-03', () => chooseCard('moment', 'low'), request);
    store.close(); store = new Store(filename);
    const recovered = store.newDraw(row.user_id, 'moment', '2026-12-03', () => { throw new Error('Must not choose again'); }, request);
    assert.equal(recovered.id, original.id);
    assert.throws(() => store.newDraw(row.user_id, 'moment', '2026-12-03', () => ({}), { ...request, mood: 'happy' }), /请求编号/);
    for (let n = 0; n < 31; n++) store.newDraw(row.user_id, 'moment', '2026-12-03', () => chooseCard('moment', 'low'));
    assert.throws(() => store.newDraw(row.user_id, 'moment', '2026-12-03', () => { throw new Error('Must not replace'); }, request), /保留范围/);
  } finally {
    store?.close();
    for (const suffix of ['', '-wal', '-shm']) { try { unlinkSync(filename + suffix); } catch {} }
  }
});

test('blocked or malformed local storage cannot cause an unsafe POST', async t => {
  const { url } = await setup(t);
  const connection = browser(url);
  const blocked = { getItem() { return null; }, setItem() { throw new Error('Storage blocked'); } };
  const client = new OracleClient({ fetchImpl: connection.fetch, storage: blocked });
  await assert.rejects(client.draw('moment', 'low'), { code: 'STORAGE' });
  assert.equal(connection.draws, 0);
  const malformed = new MemoryStorage();
  const ready = new OracleClient({ fetchImpl: connection.fetch, storage: malformed });
  const session = await ready.connect();
  malformed.setItem('afterhours-oracle:v2:cache:' + session.scope, '{}');
  assert.deepEqual(ready.loadCached(), []);
});

test('request timeouts use the same recoverable network error as disconnections', async () => {
  const fetchImpl = (url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Timed out', 'AbortError')), { once: true });
  });
  const client = new OracleClient({ fetchImpl, storage: new MemoryStorage(), timeout: 5 });
  await assert.rejects(client.connect(), { code: 'NETWORK' });
});
