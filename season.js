/**
 * 季节性内容状态。
 * 过季不隐藏入口，而是把它标记成"当前不在季节"，让人知道十二月会回来。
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
    el.classList.add('is-offseason');

    const badge = el.querySelector('.xmas-hero-badge, [data-season-badge]');
    if (badge) badge.textContent = 'Out of season';

    const kicker = el.querySelector('.xmas-hero-kicker, [data-season-kicker]');
    if (kicker) kicker.textContent = 'Returns in December';

    // 入口保留，但点击时说明现在不开
    el.querySelectorAll('a[href*="decomychristmastree"]').forEach((link) => {
      link.dataset.seasonHref = link.getAttribute('href');
      link.setAttribute('href', '#');
      link.addEventListener('click', (event) => {
        event.preventDefault();
        const note = el.querySelector('.season-note') || document.createElement('p');
        note.className = 'season-note';
        note.textContent = 'The Christmas tree and games open again in December.';
        if (!note.parentNode) el.append(note);
      });
    });
  });
})();
