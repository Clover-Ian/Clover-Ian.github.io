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
      // 一次激活、绑定账号；重复提交只会返回当前状态
      const { data, error } = await c.rpc('activate_site_license', { p_key: key });
      if (error) {
        console.warn('[license] activation failed:', error.message);
        return { pro: false, status: 'error', message: error.message };
      }

      const status = data?.status ?? 'unknown';
      const pro = status === 'active';
      const payload = {
        pro,
        status,
        key,
        expires_at: data?.expires_at ?? null,
        activated_at: data?.activated_at ?? null,
        days: data?.days ?? null,
      };

      writeState(payload);
      console.info('[license] activation:', status, data);
      return payload;
    } catch (error) {
      console.warn('[license] activation crashed:', error);
      return { pro: false, status: 'error', message: String(error?.message || error) };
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
