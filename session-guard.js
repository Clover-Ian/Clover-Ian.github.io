/**
 * 登录保持：
 * - 记录上次活跃时间（每 60 秒最多写一次）
 * - 超过 90 天没有活动才登出，其余时间保持登录
 * 真正的 90 天续期还需要在 Supabase 后台把 refresh token 有效期调长。
 */
(() => {
  const KEY = 'iys.lastActive';
  const LIMIT = 90 * 24 * 60 * 60 * 1000;   // 90 天
  const now = Date.now();

  let last = 0;
  try { last = Number(localStorage.getItem(KEY) || 0) || 0; } catch { /* 忽略 */ }

  // 过期：清掉本地缓存并登出
  if (last && now - last > LIMIT) {
    try {
      localStorage.removeItem('iys.account.cache');
      localStorage.removeItem('iys.account.pro');
      localStorage.removeItem('iys.site.license.state');
    } catch { /* 忽略 */ }

    const go = () => {
      const client = window.iysSupabase;
      if (!client) return;
      client.auth.signOut().catch(() => {});
    };

    if (window.iysSupabase) go();
    else window.addEventListener('load', go, { once: true });

    try { localStorage.removeItem(KEY); } catch { /* 忽略 */ }
    return;
  }

  let lastWrite = last;
  const touch = () => {
    const stamp = Date.now();
    if (stamp - lastWrite < 60_000) return;
    lastWrite = stamp;
    try { localStorage.setItem(KEY, String(stamp)); } catch { /* 忽略 */ }
  };

  try { localStorage.setItem(KEY, String(now)); } catch { /* 忽略 */ }
  lastWrite = now;

  ['pointerdown', 'keydown', 'scroll', 'visibilitychange'].forEach((event) => {
    window.addEventListener(event, touch, { passive: true });
  });
})();
