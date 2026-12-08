/**
 * 手机端导航：把栏目收进一个 Menu 按钮，
 * 避免一长排链接被裁掉或需要横向滑动才能看到。
 */
(() => {
  const navLinks = document.querySelector('.site-header .nav-links');
  if (!navLinks) return;

  const main = navLinks.querySelector('.nav-main');
  if (!main) return;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nav-toggle';
  button.setAttribute('aria-expanded', 'false');
  button.textContent = 'Menu';

  main.before(button);

  const setOpen = (open) => {
    main.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'Close' : 'Menu';
  };

  button.addEventListener('click', () => setOpen(!main.classList.contains('is-open')));

  document.addEventListener('click', (event) => {
    if (!main.classList.contains('is-open')) return;
    if (main.contains(event.target) || button.contains(event.target)) return;
    setOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setOpen(false);
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 700) setOpen(false);
  });
})();
