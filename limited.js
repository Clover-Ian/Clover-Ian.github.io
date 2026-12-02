(() => {
  const now = new Date();
  const month = now.getMonth();          // 0 = January, 11 = December
  const isSeason = month === 11;

  document.querySelectorAll('[data-season]').forEach((node) => {
    node.hidden = node.dataset.season !== (isSeason ? 'on' : 'off');
  });

  const sub = document.querySelector('[data-limited-sub]');
  if (sub) {
    sub.textContent = isSeason
      ? 'December is open — the Christmas tree is live until the 31st.'
      : 'Seasonal pages from IYS — they open, they close, they come back next year.';
  }

  const countdown = document.querySelector('[data-countdown]');
  if (countdown) {
    const year = month === 11 ? now.getFullYear() + 1 : now.getFullYear();
    const open = new Date(year, 11, 1, 0, 0, 0);
    const days = Math.max(1, Math.ceil((open - now) / 86400000));
    countdown.textContent = month === 11
      ? 'It closes in a few days — come back next December.'
      : `Opens in ${days} day${days === 1 ? '' : 's'} · 1 December ${year}`;
  }
})();
