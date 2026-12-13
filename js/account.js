/* =========================================================
   花游 · Flora.io — 账号与存档
   纯前端方案：账号表与存档都写在 localStorage。
   换设备/清缓存会丢，这是静态站的上限；要跨设备得接后端。
   ========================================================= */
window.F = window.F || {};

F.Account = {
  ACC_KEY: 'flora.accounts.v1',
  SESSION_KEY: 'flora.session.v1',
  SAVE_PREFIX: 'flora.save.v1.',

  _accounts() {
    try { return JSON.parse(localStorage.getItem(this.ACC_KEY) || '{}') || {}; }
    catch (e) { return {}; }
  },

  _writeAccounts(a) {
    try { localStorage.setItem(this.ACC_KEY, JSON.stringify(a)); } catch (e) {}
  },

  /* SHA-256 优先；file:// 下没有 SubtleCrypto，退化成 FNV 累加（只防手滑，不防破解） */
  async _hash(pw, salt) {
    const bytes = new TextEncoder().encode(salt + '::' + pw + '::flora.io');
    if (window.crypto && crypto.subtle && crypto.subtle.digest) {
      try {
        const buf = await crypto.subtle.digest('SHA-256', bytes);
        return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
      } catch (e) {}
    }
    let h = 2166136261;
    for (const b of bytes) { h ^= b; h = Math.imul(h, 16777619); }
    return 'fnv' + (h >>> 0).toString(16);
  },

  _salt() {
    const a = new Uint8Array(16);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (let i = 0; i < 16; i++) a[i] = (Math.random() * 256) | 0;
    return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
  },

  validate(name, pw, pw2) {
    if (!name) return '请填写用户名';
    if (!/^[\w\u4e00-\u9fa5-]{2,16}$/.test(name)) return '用户名 2–16 位，可用中英文、数字、下划线';
    if (!pw || pw.length < 4) return '密码至少 4 位';
    if (pw.length > 40) return '密码太长了';
    if (pw2 !== undefined && pw !== pw2) return '两次输入的密码不一致';
    return null;
  },

  async register(name, pw, pw2) {
    const err = this.validate(name, pw, pw2);
    if (err) return { ok: false, msg: err };
    const acc = this._accounts();
    if (acc[name]) return { ok: false, msg: '这个用户名已经被注册了' };
    const salt = this._salt();
    const hash = await this._hash(pw, salt);
    acc[name] = { name, salt, hash, created: Date.now(), lastPlay: Date.now() };
    this._writeAccounts(acc);
    try { localStorage.setItem(this.SESSION_KEY, name); } catch (e) {}
    return { ok: true, name };
  },

  async login(name, pw) {
    const acc = this._accounts();
    const a = acc[name];
    if (!a) return { ok: false, msg: '没有这个用户，先注册一个' };
    const hash = await this._hash(pw, a.salt);
    if (hash !== a.hash) return { ok: false, msg: '密码不对' };
    a.lastPlay = Date.now();
    this._writeAccounts(acc);
    try { localStorage.setItem(this.SESSION_KEY, name); } catch (e) {}
    return { ok: true, name };
  },

  logout() {
    try { localStorage.removeItem(this.SESSION_KEY); } catch (e) {}
  },

  current() {
    let n = null;
    try { n = localStorage.getItem(this.SESSION_KEY); } catch (e) {}
    if (!n) return null;
    return this._accounts()[n] ? n : null;
  },

  meta() {
    const n = this.current();
    if (!n) return null;
    return this._accounts()[n] || null;
  },

  /* ---------- 存档 ---------- */
  save(state) {
    const n = this.current();
    if (!n) return false;
    state.savedAt = Date.now();
    state.v = 1;
    try {
      localStorage.setItem(this.SAVE_PREFIX + n, JSON.stringify(state));
      const acc = this._accounts();
      if (acc[n]) { acc[n].lastPlay = Date.now(); this._writeAccounts(acc); }
      return true;
    } catch (e) { return false; }
  },

  load() {
    const n = this.current();
    if (!n) return null;
    try {
      const raw = localStorage.getItem(this.SAVE_PREFIX + n);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  },

  hasSave() {
    const n = this.current();
    if (!n) return false;
    try { return !!localStorage.getItem(this.SAVE_PREFIX + n); } catch (e) { return false; }
  },

  /* ---------- 迁移码：换浏览器/换设备时把账号和存档一起搬过去 ----------
     纯静态站没有服务端，只能由用户自己保管这段字符串。 */
  exportCode() {
    const name = this.current();
    if (!name) return null;
    const acc = this._accounts()[name];
    if (!acc) return null;
    const payload = { v: 1, a: acc, s: this.load() };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  },

  importCode(code) {
    let payload;
    try {
      const bin = atob((code || '').trim().replace(/\s+/g, ''));
      const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      return { ok: false, msg: '这段码读不出来，可能复制不全' };
    }
    if (!payload || payload.v !== 1 || !payload.a || !payload.a.name) {
      return { ok: false, msg: '不是花游的存档码' };
    }
    const a = payload.a;
    if (!a.salt || !a.hash) return { ok: false, msg: '账号数据不完整' };
    const acc = this._accounts();
    const existed = !!acc[a.name];
    acc[a.name] = {
      name: a.name, salt: a.salt, hash: a.hash,
      created: a.created || Date.now(), lastPlay: Date.now()
    };
    this._writeAccounts(acc);
    if (payload.s) {
      try { localStorage.setItem(this.SAVE_PREFIX + a.name, JSON.stringify(payload.s)); } catch (e) {}
    }
    try { localStorage.setItem(this.SESSION_KEY, a.name); } catch (e) {}
    // 导入后马上要重载页面，别让 beforeunload 把当前这局的默认进度盖回去
    this._noSave = true;
    return { ok: true, name: a.name, existed };
  },

  wipeSave() {
    const n = this.current();
    if (!n) return false;
    try { localStorage.removeItem(this.SAVE_PREFIX + n); return true; } catch (e) { return false; }
  }
};
