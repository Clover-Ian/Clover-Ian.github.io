/**
 * GitHub Pages 会缓存 HTML（约 10 分钟），导致强刷也拿不到新版本。
 * 这里每次加载都绕过缓存读 version.json，和当前脚本里的构建号比较，
 * 不一致就带 ?v=构建号 重新加载一次。
 */
(() => {
  const BUILD = '20261210.1921';   // 发布时同步更新
  const KEY = 'iys.build.seen';

  fetch(`version.json?ts=${Date.now()}`, { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      const latest = data?.build;
      if (!latest || latest === BUILD) return;

      // 同一个构建只自动刷新一次，避免循环
      try {
        if (sessionStorage.getItem(KEY) === latest) return;
        sessionStorage.setItem(KEY, latest);
      } catch { /* 忽略 */ }

      const url = new URL(location.href);
      url.searchParams.set('v', latest);
      location.replace(url.toString());
    })
    .catch(() => {});
})();
