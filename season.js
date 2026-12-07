/**
 * 季节性内容开关。
 * 过了赛季结束日期，带 data-xmas-season 的区块自动隐藏，
 * 相关的导航 / 卡片也跟着收起，不需要手动改 HTML。
 */
(() => {
  const SEASON = {
    start: '2026-12-01T00:00:00+08:00',
    end: '2027-01-06T00:00:00+08:00',
  };

  const now = Date.now();
  const inSeason = now >= Date.parse(SEASON.start) && now < Date.parse(SEASON.end);

  if (inSeason) return;

  document.querySelectorAll('[data-xmas-season]').forEach((el) => {
    el.hidden = true;
    el.setAttribute('aria-hidden', 'true');
  });

  // 已经过季的入口从导航里也收掉
  document.querySelectorAll('a[href="IYS Limited.html"]').forEach((el) => {
    if (now >= Date.parse(SEASON.end)) el.hidden = true;
  });
})();
