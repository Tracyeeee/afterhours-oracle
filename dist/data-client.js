const prefix = 'afterhours-oracle:v2:';
const kinds = ['daily', 'moment', 'weekly'];
const fail = (code, message) => Object.assign(new Error(message), { code });
function defaultStorage() { try { return globalThis.localStorage; } catch { return null; } }
function validRecord(record) {
  return record && typeof record.id === 'string' && kinds.includes(record.kind)
    && typeof record.period === 'string' && typeof record.drawnAt === 'string' && Number.isFinite(Date.parse(record.drawnAt))
    && typeof record.revealed === 'boolean' && (!record.revealed || ['title', 'symbol', 'color', 'verse', 'reading', 'action'].every(key => typeof record[key] === 'string'));
}

export class OracleClient {
  constructor({ fetchImpl = globalThis.fetch.bind(globalThis), storage = defaultStorage(), timeout = 8000 } = {}) {
    this.fetch = fetchImpl; this.storage = storage; this.timeout = timeout;
    this.session = null; this.connecting = null; this.cached = []; this.drawing = null;
    this.memory = new Map(); this.persistent = Boolean(storage);
  }
  read(key, fallback = null) {
    let raw;
    try { raw = !this.persistent && this.memory.has(key) ? this.memory.get(key) : this.storage?.getItem(prefix + key) ?? this.memory.get(key); }
    catch { raw = this.memory.get(key); }
    try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
  }
  write(key, value) {
    this.memory.set(key, JSON.stringify(value));
    try { if (!this.storage) throw new Error(); this.storage.setItem(prefix + key, JSON.stringify(value)); }
    catch { this.persistent = false; }
  }
  async request(path, { method = 'GET', body, key } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);
    try {
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (method !== 'GET') headers['X-CSRF-Token'] = this.session?.csrfToken || '';
      if (key) headers['Idempotency-Key'] = key;
      const response = await this.fetch(path, { method, headers, credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
      let data;
      try { data = await response.json(); } catch { throw fail('NETWORK', '暂时无法连接抽牌服务，请稍后重试。'); }
      if (!response.ok) throw fail(`HTTP_${response.status}`, data.error?.message || '请求未完成，请重试。');
      return data;
    } catch (error) {
      if (['NETWORK', 'STORAGE', 'SESSION_CHANGED'].includes(error.code) || /^HTTP_\d+$/.test(error.code || '')) throw error;
      throw fail('NETWORK', '网络连接未完成，请重试；不会因此重新抽一张。');
    } finally { clearTimeout(timer); }
  }
  async connect(force = false) {
    if (this.connecting) return this.connecting;
    if (this.session && !force) return this.session;
    this.connecting = (async () => {
      const session = await this.request('/api/session');
      if (typeof session.scope !== 'string' || typeof session.csrfToken !== 'string') throw fail('NETWORK', '抽牌服务尚未就绪，请重试。');
      this.session = session;
      this.write('last-scope', session.scope);
      const cached = this.read(`cache:${session.scope}`, []);
      this.cached = Array.isArray(cached) ? cached.filter(validRecord) : [];
      return session;
    })();
    try { return await this.connecting; } finally { this.connecting = null; }
  }
  get pending() {
    const pending = this.read('pending');
    return pending && kinds.includes(pending.kind) && typeof pending.key === 'string' && typeof pending.scope === 'string' && typeof pending.mood === 'string' ? pending : null;
  }
  discardPending() { this.write('pending', null); }
  loadCached() {
    const scope = this.session?.scope || this.read('last-scope');
    if (scope) {
      const cached = this.read(`cache:${scope}`, []);
      this.cached = Array.isArray(cached) ? cached.filter(validRecord) : [];
    }
    return this.cached;
  }
  remember(record) {
    if (!validRecord(record)) throw fail('NETWORK', '收到的牌面不完整，请重试原请求。');
    const previous = this.cached.find(item => item.id === record.id);
    const entry = previous?.revealed && !record.revealed ? previous : record;
    this.cached = [entry, ...this.cached.filter(item => item.id !== record.id)]
      .sort((a, b) => b.drawnAt.localeCompare(a.drawnAt)).slice(0, 50);
    if (this.session) this.write(`cache:${this.session.scope}`, this.cached);
    return entry;
  }
  async refresh() {
    await this.connect(true);
    const scope = this.session.scope;
    const data = await this.request('/api/draws?limit=50');
    if (!Array.isArray(data.records) || !data.records.every(validRecord)) throw fail('NETWORK', '记录同步未完成，请重试。');
    if (scope !== this.session.scope) throw fail('SESSION_CHANGED', '浏览器会话已改变，请重新连接。');
    const previous = new Map(this.cached.map(record => [record.id, record]));
    this.cached = data.records.map(record => previous.get(record.id)?.revealed && !record.revealed ? previous.get(record.id) : record);
    this.write(`cache:${scope}`, this.cached);
    return this.cached;
  }
  async draw(kind, mood) {
    if (this.drawing) return this.drawing;
    const run = async () => {
      await this.connect(true);
      let pending = this.pending;
      if (pending && pending.scope !== this.session.scope) throw fail('SESSION_CHANGED', '浏览器会话已改变，无法确认上次抽牌。请先查看旧缓存，再开始新会话。');
      if (!pending) {
        pending = { key: globalThis.crypto.randomUUID(), kind, mood, scope: this.session.scope };
        this.write('pending', pending);
        // Without a durable request key, a reload after a lost response could draw twice.
        if (!this.persistent) { this.discardPending(); throw fail('STORAGE', '浏览器暂时无法保存重试信息，请允许本站使用本机存储后重试。'); }
      }
      const record = await this.request('/api/draws', { method: 'POST', body: { kind: pending.kind, mood: pending.mood }, key: pending.key });
      const saved = this.remember(record);
      this.discardPending();
      return saved;
    };
    this.drawing = globalThis.navigator?.locks
      ? globalThis.navigator.locks.request('oracle-server-draw', run) : run();
    try { return await this.drawing; } finally { this.drawing = null; }
  }
  async get(record) {
    if (record.source === 'legacy') return record;
    const scope = this.session?.scope || this.read('last-scope');
    try {
      await this.connect(true);
      if (scope && scope !== this.session.scope) throw fail('SESSION_CHANGED', '浏览器会话已改变，请重新读取记录。');
      return this.remember(await this.request(`/api/draws/${encodeURIComponent(record.id)}`));
    } catch (error) {
      if (error.code === 'NETWORK' && record.revealed) return { ...record, offline: true };
      throw error;
    }
  }
  async reveal(record) {
    if (record.source === 'legacy') return { ...record, revealed: true };
    const scope = this.session?.scope || this.read('last-scope');
    await this.connect(true);
    if (scope && scope !== this.session.scope) throw fail('SESSION_CHANGED', '浏览器会话已改变，暂时无法翻开这张牌。');
    return this.remember(await this.request(`/api/draws/${encodeURIComponent(record.id)}/reveal`, { method: 'POST', body: {} }));
  }
  legacyRecords() {
    return kinds.flatMap(kind => {
      try {
        const records = JSON.parse(this.storage?.getItem(`afterhours-oracle:v1:${kind}`) || '[]');
        if (!Array.isArray(records)) return [];
        return records.filter(record => record && record.kind === kind && typeof record.id === 'string'
          && Number.isFinite(Date.parse(record.drawnAt))
          && ['title', 'symbol', 'color', 'verse', 'reading', 'action'].every(key => typeof record[key] === 'string'))
          .map(record => ({ ...record, revealed: record.revealed !== false, source: 'legacy' }));
      } catch { return []; }
    }).sort((a, b) => b.drawnAt.localeCompare(a.drawnAt));
  }
}
