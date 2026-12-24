/**
 * 全站授权：一把 key 解锁所有付费功能。
 * key 由 IYS Pro 生成（产品 = clover-ian.github.io），通过 RPC key_status 校验。
 */
(() => {
  const APP = 'clover-ian.github.io';
  const STORE = { key: 'iys.site.license', state: 'iys.site.license.state' };
  const TTL = 10 * 60 * 1000;
  const PRO_CACHE = 'iys.account.pro';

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

  /**
   * Remove a key from the temporary "locally removed" hide list. That list
   * exists so Remove can disappear instantly before the server confirms it.
   * It must not permanently hide the same key after the user adds it again.
   */
  function forgetRemovedKeys(keys) {
    try {
      const current = JSON.parse(localStorage.getItem('iys.removed.keys') || '[]');
      if (!Array.isArray(current) || !current.length) return;
      const returned = new Set(keys.map((key) => String(key || '').toUpperCase().replace(/\s+/g, '')));
      const kept = current.filter((key) => !returned.has(String(key || '').toUpperCase().replace(/\s+/g, '')));
      if (kept.length === current.length) return;
      if (kept.length) localStorage.setItem('iys.removed.keys', JSON.stringify(kept));
      else localStorage.removeItem('iys.removed.keys');
    } catch { /* 忽略 */ }
  }

  function writeState(payload) {
    try {
      localStorage.setItem(STORE.state, JSON.stringify({ ...payload, at: Date.now() }));
    } catch { /* 忽略 */ }

    // 记住 Pro 状态：下次打开页面第一帧就能直接显示 PRO
    try {
      const previous = localStorage.getItem(PRO_CACHE);
      const confirmed = payload.definitive !== false;

      // 服务端明确说"没有生效中的授权"时，把缓存一起清掉
      if (payload.definitive === true && !payload.pro) {
        localStorage.removeItem(PRO_CACHE);
      }

      // 没查到数据时保留旧的 Pro 缓存，避免一次网络抖动就把角标抹掉
      if (confirmed || !previous) {
        localStorage.setItem(PRO_CACHE, JSON.stringify({
          pro: Boolean(payload.pro),
          exp: payload.expires_at || null,   // 到期时间；null = 永久
          at: Date.now(),
        }));
      }
    } catch { /* 忽略 */ }

    // 通知页面其它部分（比如导航栏的 PRO 角标）
    try {
      window.dispatchEvent(new CustomEvent('iys:license', { detail: payload }));
    } catch { /* 忽略 */ }
  }

  function client() { return window.iysSupabase; }

  /** 等 auth 恢复会话：太早发请求会以匿名身份被 RLS 挡掉，返回空数组 */
  async function ensureSession(c) {
    const first = await c.auth.getSession();
    if (first?.data?.session) return first.data.session;

    // 再等一会儿，最多重试 6 次（约 3 秒）
    for (let i = 0; i < 6; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const again = await c.auth.getSession();
      if (again?.data?.session) return again.data.session;
    }

    return null;
  }

  async function verify(key = readKey()) {
    if (!key) return { pro: false, status: 'missing' };

    const c = client();
    if (!c) return { pro: false, status: 'offline' };

    try {
      // 先确认会话有效，否则 RPC 会因为 auth.uid() 为空而失败
      const { data: sessionData } = await c.auth.getSession();
      if (!sessionData?.session) return { pro: false, status: 'signin' };

      // 一次激活、绑定账号；重复提交只会返回当前状态
      let { data, error } = await c.rpc('activate_site_license', { p_key: key });

      // 偶发的首次失败（令牌刚刷新）重试一次
      if (error) {
        await new Promise((r) => setTimeout(r, 500));
        ({ data, error } = await c.rpc('activate_site_license', { p_key: key }));
      }
      if (error) {
        console.warn('[license] activation failed:', error.message);
        return { pro: false, status: 'error', message: error.message };
      }

      const status = data?.status ?? 'unknown';
      const pro = status === 'active';
      const payload = {
        pro,
        status,
        products: data?.products ?? null,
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

  /** 只问一次档位：服务端判定，比拉全部 key 快 */
  async function syncTier() {
    const c = client();
    if (!c) return null;

    try {
      const session = await ensureSession(c);
      if (!session) return null;

      const { data, error } = await c.rpc('my_tier');
      if (error) return null;

      const tier = typeof data === 'string' && data ? data : null;
      // Tier is an honorary account label now; it must never turn on site Pro
      // by itself. Preserve the existing Pro state and let loadAll() decide
      // whether the site product is active for this account.
      const previous = readState();
      if (previous) {
        writeState({
          ...previous,
          uid: session?.user?.id ?? null,
          tier,
        });
      } else {
        writeState({
          uid: session?.user?.id ?? null,
          pro: false,
          tier,
          definitive: false,
          status: tier ? 'active' : 'missing',
          key: readKey() || null,
        });
      }
      return tier;
    } catch {
      return null;
    }
  }

  /** 读这个账号所有已激活的 key（可能有好几把） */
  async function loadAll() {
    const c = client();
    if (!c) return [];

    try {
      // 没恢复会话就查询，RLS 会让它返回空表 —— 看起来就像"没有 Pro"
      const session = await ensureSession(c);
      if (!session) return [];

      // select('*')：线上表可能还没有 starts_at 这一列，写死列名会整条查询失败
      const { data, error } = await c
        .from('site_license_activations')
        .select('*')
        .is('removed_at', null)
        .order('activated_at', { ascending: false });

      if (error) {
        console.warn('[license] loadAll failed:', error.message);
        return [];
      }
      if (!Array.isArray(data)) return [];

      // A key can be removed and then added again. Once the server returns
      // that key again, forget the old local hide marker so it shows up.
      forgetRemovedKeys(data.map((row) => row.license_key));

      // 兜底：激活表读不到时，用 user_site_license 里记的那把 key 再验一次
      if (data.length === 0) {
        try {
          const { data: mine } = await c.from('user_site_license').select('license_key').maybeSingle();
          if (mine?.license_key) {
            const verified = await verify(mine.license_key);
            if (verified?.pro) return [{ key: mine.license_key, active: true, queued: false, revoked: false, expired: false, expires_at: verified.expires_at, activated_at: verified.activated_at, starts_at: null }];
          }
        } catch { /* 忽略 */ }
      }

      // 备注 / 订单号：只有服务端知道，能拿到就附在行上
      const notes = new Map();
      const tiers = new Map();
      try {
        const { data: meta } = await c.rpc('my_key_meta');
        (meta || []).forEach((item) => {
          const key = String(item.license_key).toUpperCase();
          notes.set(key, item.note || '');
          if (item.tier) tiers.set(key, String(item.tier).toLowerCase());
        });
      } catch { /* 没这个函数就跳过 */ }

      const now = Date.now();
      // 逐个问服务端：这把 key 有没有被禁用
      // 已经过期的 key 不需要再问服务端，直接按 expired 处理（少一堆请求）
      const nowMs = Date.now();
      const states = await Promise.all(data.map(async (row) => {
        const expires = row.expires_at ? new Date(row.expires_at).getTime() : null;
        if (expires !== null && expires <= nowMs) return { status: 'ok' };

        try {
          const { data: state } = await c.rpc('site_key_state', { p_key: row.license_key });
          return state ?? { status: 'ok' };
        } catch {
          return { status: 'ok' };
        }
      }));

      const rows = data.map((row, index) => {
        const starts = row.starts_at ? new Date(row.starts_at).getTime() : new Date(row.activated_at).getTime();
        const expires = row.expires_at ? new Date(row.expires_at).getTime() : null;
        const notStarted = starts > now;
        const expired = expires !== null && expires <= now;
        const state = states[index] ?? { status: 'ok' };
        const revoked = state.status === 'revoked';

        const note = notes.get(String(row.license_key).toUpperCase()) || '';
        const order = (note.match(/order\s+([A-Za-z0-9]+)/i) || [])[1] || '';

        return {
          key: row.license_key,
          note,
          order,
          tier: tiers.has(String(row.license_key).toUpperCase())
            ? tiers.get(String(row.license_key).toUpperCase())
            : null,
          starts_at: row.starts_at,
          activated_at: row.activated_at,
          expires_at: row.expires_at,
          revoked,
          reason: state.reason ?? '',
          queued: !revoked && notStarted && !expired,
          active: !revoked && !notStarted && !expired,
          expired: revoked || expired,
        };
      });

      const activeRows = rows.filter((row) => row.active);
      const rank = { vip: 1, svip: 2, iysvip: 3 };
      const topTier = activeRows.reduce((best, row) => {
        if (!row.tier) return best;
        return (rank[row.tier] || 0) > (rank[best] || 0) ? row.tier : best;
      }, null);
      let membershipTier = null;
      let membershipKnown = false;
      try {
        const { data: mt, error: mtError } = await c.rpc('my_tier');
        if (!mtError) {
          membershipKnown = true;
          if (typeof mt === 'string' && mt) membershipTier = mt;
        }
      } catch { /* fall back to the site licence tier */ }
      const best = activeRows.sort((a, b) => {
        const av = a.expires_at ? new Date(a.expires_at).getTime() : Number.MAX_SAFE_INTEGER;
        const bv = b.expires_at ? new Date(b.expires_at).getTime() : Number.MAX_SAFE_INTEGER;
        return bv - av;
      })[0] || null;

      writeState({
        uid: (await c.auth.getSession())?.data?.session?.user?.id ?? null,
        pro: activeRows.length > 0,
        definitive: rows.length > 0 || membershipKnown,
        tier: membershipTier || topTier,
        status: activeRows.length ? 'active' : (rows.length ? 'expired' : 'missing'),
        key: best?.key ?? null,
        expires_at: best?.expires_at ?? null,
        rows,
      });

      return rows;
    } catch {
      return [];
    }
  }

  const cached = readState();

  window.IYS = window.IYS || {};
  window.IYS.license = {
    APP,
    key: readKey,
    rows: () => readState()?.rows ?? [],
    loadAll,
    state: () => readState(),
    syncTier,
    isPro: () => Boolean(readState()?.pro),
    tier: () => readState()?.tier ?? null,
    status: () => readState()?.status ?? (readKey() ? 'checking' : 'missing'),
    clearLocal() {
      try {
        localStorage.removeItem(STORE.key);
        localStorage.removeItem(STORE.state);
        localStorage.removeItem(PRO_CACHE);
        localStorage.removeItem('iys.removed.keys');
      } catch { /* 忽略 */ }
      window.dispatchEvent(new CustomEvent('iys:license', { detail: { pro: false, definitive: true } }));
    },
    async setKey(value) {
      const key = String(value || '').trim().toUpperCase();
      try {
        if (key) localStorage.setItem(STORE.key, key);
        else localStorage.removeItem(STORE.key);
        localStorage.removeItem(STORE.state);
      } catch { /* 忽略 */ }
      const result = await verify(key);
      if (result?.status === 'active' || result?.status === 'queued') {
        forgetRemovedKeys([key]);
      }
      return result;
    },
    verify,
  };

  // 有 key 但状态过期时，后台再验一次
  if (readKey() && !cached) verify().catch(() => {});
})();
