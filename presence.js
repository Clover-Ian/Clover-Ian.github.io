/**
 * 网站在线状态：登录且页面开着时定时上报。
 * 切到别的标签页或别的 App 不会立刻离线；只有真正离开页面才标记离线，
 * 服务器另有 90 秒无心跳兜底。
 */
(() => {
  const client = window.iysSupabase;
  if (!client) return;

  const HEARTBEAT = 30_000;   // 每 30 秒一次

  let userID = null;
  let timer = null;

  async function beat() {
    if (!userID) return;
    try {
      const { error } = await client.rpc('touch_presence', { p_online: true });
      if (error) console.warn('[presence] 上报失败：', error.message);
    } catch (error) {
      console.warn('[presence] 上报异常：', error);
    }
  }

  /// 关闭页面时用 keepalive 直接发 REST 请求：
  /// 普通 fetch 会在页面卸载时被取消，导致 online 一直停在 true。
  function markOffline() {
    if (!userID) return;
    try {
      const url = new URL(`${window.IYS_SUPABASE_URL}/rest/v1/rpc/touch_presence`);

      const token = sessionToken();
      const headers = {
        'apikey': window.IYS_SUPABASE_KEY,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal',
      };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      fetch(url.toString(), {
        method: 'POST',        /* PostgREST 的 rpc 只接受 POST，PATCH 会 405 */
        headers,
        body: JSON.stringify({ p_online: false }),
        keepalive: true,
      }).catch(() => {});
    } catch (error) {
      /* 失败也不要紧，服务器还有 90 秒兜底 */
    }
  }

  function sessionToken() {
    try {
      const raw = localStorage.getItem('sb-qbkfdhmjogdwtjovqzaw-auth-token');
      if (!raw) return null;
      return JSON.parse(raw)?.access_token ?? null;
    } catch {
      return null;
    }
  }

  async function init() {
    const { data } = await client.auth.getSession();
    userID = data?.session?.user?.id ?? null;
    if (!userID) return;

    await beat();
    timer = window.setInterval(beat, HEARTBEAT);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        beat();
      }
    });

    // 真正关闭/离开页面才标记离线
    window.addEventListener('pagehide', () => markOffline());
    window.addEventListener('beforeunload', () => {
      if (timer) window.clearInterval(timer);
    });
  }

  init();
})();
