/**
 * 强制登录：没有 IYS 账号就看不了这棵树。
 * 未登录会直接送去登录页，登录后自动回到这里。
 */
(() => {
  const here = location.pathname.split('/').pop() || 'index.html';

  // 把查询串一起带上（?code=XXXXXX），否则登录回来会丢掉是哪棵树
  const params = new URLSearchParams(location.search);
  params.delete('dev');
  const query = params.toString();
  const next = encodeURIComponent(
    `decomychristmastree/${here}${query ? `?${query}` : ''}${location.hash || ''}`,
  );
  const signIn = `../IYS Account Sign In.html?next=${next}`;

  function waitForClient() {
    return new Promise((resolve) => {
      let tries = 0;
      const timer = setInterval(() => {
        tries += 1;
        if (window.iysSupabase) {
          clearInterval(timer);
          resolve(window.iysSupabase);
        } else if (tries > 200) {
          clearInterval(timer);
          resolve(null);
        }
      }, 100);
    });
  }

  async function start() {
    // 本地调试：只有 localhost 带 ?dev=1 才跳过（线上无效）
    const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
    if (local && location.search.includes('dev=1')) {
      document.documentElement.classList.remove('is-checking');
      document.documentElement.classList.remove('is-checking');
    document.body.classList.add('is-ready');
      return;
    }

    const client = await waitForClient();

    if (!client) {
      // 网络慢导致客户端没起来：不要跳走，盖一层提示即可
      showGate();
      return;
    }

    let session = null;
    try {
      const { data } = await client.auth.getSession();
      session = data?.session || null;
    } catch {
      showGate();
      return;
    }

    if (!session) {
      showGate();
      return;
    }

    document.documentElement.classList.remove('is-checking');
    document.body.classList.add('is-ready');

    // 账号被禁也进不来
    try {
      const { data: banned } = await client.rpc('am_i_banned');
      if (banned === true) window.location.replace('../IYS Account Banned.html');
    } catch { /* 忽略 */ }

    // 会话掉线时不要再整页跳走：先确认一次，确实没了就盖登录层，页面内容保留
    client.auth.onAuthStateChange(async (event, session) => {
      if (session) return;
      if (event !== 'SIGNED_OUT') return;

      try {
        const { data } = await client.auth.getSession();
        if (data?.session) return;      // 误报，忽略
      } catch { /* 网络抖动也忽略 */ }

      if (!document.querySelector('.tree-gate')) showGate();
    });
  }

  /** 未登录：留在页面上，盖一层圣诞风的登录提示 */
  function showGate() {
    document.documentElement.classList.remove('is-checking');

    const layer = document.createElement('div');
    layer.className = 'tree-gate';
    layer.innerHTML = `
      <div class="tree-gate-card">
        <p class="tree-gate-kicker">IYS account needed</p>
        <h2>Sign in to decorate</h2>
        <p class="tree-gate-copy">
          The tree is yours to trim, but we keep it with your account so the link
          you share always opens the version you made.
        </p>
        <a class="tree-gate-button" href="${signIn}">Sign in to decorate</a>
        <a class="tree-gate-link" href="../IYS Account Sign Up.html?next=${next}">Create an account</a>
      </div>`;

    const reopen = () => {
      if (layer.parentNode) layer.remove();
      body().classList.add('is-gated');
    };

    function body() { return document.body; }

    body().append(layer);
    body().classList.add('is-gated');
    document.body.classList.remove('is-ready');
  }

  document.documentElement.classList.add('is-checking');
  start();
})();
