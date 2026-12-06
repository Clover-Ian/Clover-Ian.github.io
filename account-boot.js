/* 在任何渲染之前判断“本机是否缓存过账号”，避免刷新/跳转时先闪出 Sign in / Sign up */
(() => {
  try {
    const cached = JSON.parse(localStorage.getItem('iys.account.cache') || 'null');
    if (cached && cached.name) {
      document.documentElement.classList.add('has-account-cache');
    }
  } catch { /* 忽略 */ }
})();
