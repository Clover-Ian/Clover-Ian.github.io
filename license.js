/**
 * 全站授权：一把 key 解锁所有付费功能。
 * key 由 IYS Pro 生成（产品 = clover-ian.github.io），通过 RPC key_status 校验。
 */
(() => {
  const APP = 'clover-ian.github.io';
  const STORE = { key: 'iys.site.license', state: 'iys.site.license.state' };
  const TTL = 10 * 60 * 1000;

  function readKey() {
    try { return localStorage.getItem(STORE.key) || ''; } catch { return ''; }
  }

  function readState() {
    try {
      const raw = localStorage.getItem(STORE.state);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed?.at || Date.now() - parsed.at > TTL) return null;
      return parsed;
    } catch { return null; }
  }

  function writeState(payload) {
    try {
      localStorage.setItem(STORE.state, JSON.stringify({ ...payload, at: Date.now() }));
    } catch { /* 忽略 */ }
  }

  function client() { return window.iysSupabase; }

  async function verify(key = readKey()) {
    if (!key) return { pro: false, status: 'missing' };

    const c = client();
    if (!c) return { pro: false, status: 'offline' };

    try {
      const { data, error } = await c.rpc('key_status', { p_candidate: key, p_app: APP });
      if (error) return { pro: false, status: 'error' };

      const row = Array.isArray(data) ? data[0] : data;
      if (!row) {
        writeState({ pro: false, status: 'not-found', key });
        return { pro: false, status: 'not-found' };
      }
      const status = row?.st ?? row?.status ?? 'unknown';
      const pro = status === 'active' || status === 'unused';

      writeState({ pro, status, key });
      return { pro, status };
    } catch {
      return { pro: false, status: 'error' };
    }
  }

  const cached = readState();

  window.IYS = window.IYS || {};
  window.IYS.license = {
    APP,
    key: readKey,
    state: () => readState(),
    isPro: () => Boolean(readState()?.pro),
    status: () => readState()?.status ?? (readKey() ? 'checking' : 'missing'),
    async setKey(value) {
      const key = String(value || '').trim().toUpperCase();
      try {
        if (key) localStorage.setItem(STORE.key, key);
        else localStorage.removeItem(STORE.key);
        localStorage.removeItem(STORE.state);
      } catch { /* 忽略 */ }
      return verify(key);
    },
    verify,
  };

  // 有 key 但状态过期时，后台再验一次
  if (readKey() && !cached) verify().catch(() => {});
})();
