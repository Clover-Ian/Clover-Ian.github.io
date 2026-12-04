/**
 * Christmas 区域：离开主站进入圣诞必须登录。
 * 未登录时遮住页面，并提供带回跳地址的登录入口。
 */
(() => {
  const gate = document.getElementById('xmasGate');
  const body = document.body;
  if (!gate) return;

  // 登录后回到当前这一页（保留文件名）
  const file = window.location.pathname.split('/').pop() || 'IYS Christmas.html';
  const next = encodeURIComponent(file);

  const signIn = document.getElementById('gateSignIn');
  const signUp = document.getElementById('gateSignUp');
  if (signIn) signIn.href = `IYS Account Sign In.html?next=${next}`;
  if (signUp) signUp.href = `IYS Account Sign Up.html?next=${next}`;

  function lock() {
    gate.hidden = false;
    body.classList.add('is-xmas-locked');
  }

  function unlock() {
    gate.hidden = true;
    body.classList.remove('is-xmas-locked');
  }

  async function check() {
    // 本地预览：跳过登录墙
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    if (local && new URLSearchParams(location.search).has('dev')) { unlock(); return; }

    const client = window.iysSupabase;
    if (!client) { lock(); return; }

    try {
      const { data } = await client.auth.getSession();
      if (data?.session) unlock();
      else lock();
    } catch {
      lock();
    }
  }

  // 滚动时给导航加阴影
  const nav = document.querySelector('.xmas-nav');
  if (nav) {
    const onScroll = () => nav.classList.toggle('is-stuck', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // 等 supabase 客户端就绪（最多 4 秒）
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    if (window.iysSupabase || tries > 20) {
      clearInterval(timer);
      check();
    }
  }, 200);
})();
