/**
 * 导航悬停面板：每个导航项有自己的内容，切换时快速淡入 + 轻微上浮。
 * 停在导航栏的空白处不会关闭，也不会改变当前内容。
 */
(() => {
  const navLinks = document.querySelector('.nav-links');
  const header = document.querySelector('.site-header');
  if (!navLinks || !header) return;

  const SECTIONS = {
    iym: {
      title: 'IYM',
      columns: [
        { heading: 'IYM', links: [
          ['IYM AutoClicker', 'IYM AutoClicker.html'],
          ['About IYM', 'IYM.html'],
        ] },
        { heading: 'Pro', links: [
          ['IYM AutoClicker Pro', 'IYM AutoClicker Pro.html'],
        ] },
        { heading: 'Creator', links: [
          ["Max Qiu's website", 'https://happppy-mac.github.io/'],
        ] },
      ],
    },
    pro: {
      title: 'Membership',
      columns: [
        { heading: 'clover-ian.github.io', links: [
          ['Membership — VIP, SVIP, IYSVIP', 'IYS Pro.html#website'],
          ['Activate a key', 'IYS Account Profile.html?tab=license'],
        ] },
        { heading: 'Software', links: [
          ['IYS PDF Pro', 'IYS PDF Pro.html'],
          ['IYS Archiver Pro', 'IYS Archiver Pro.html'],
          ['IYM AutoClicker Pro', 'IYM AutoClicker Pro.html'],
        ] },
      ],
    },
    software: {
      title: 'Software',
      columns: [
        { heading: 'IYS Software', links: [
          ['IYS Archiver', 'IYS Archiver.html'],
          ['IYS PDF', 'IYS PDF.html'],
          ['IYM AutoClicker', 'IYM AutoClicker.html'],
          ['Custom software', 'IYS Software.html#custom-software'],
        ] },
        { heading: 'Pro', links: [
          ['IYS PDF Pro', 'IYS PDF Pro.html'],
          ['IYS Archiver Pro', 'IYS Archiver Pro.html'],
          ['IYM AutoClicker Pro', 'IYM AutoClicker Pro.html'],
        ] },
        { heading: 'Community', links: [
          ['IYS Software Community', 'IYS Software Community.html'],
        ] },
      ],
    },
    studio: {
      title: 'Studio',
      columns: [
        { heading: 'IYS Studio', links: [
          ['Bilibili', 'https://space.bilibili.com/3546826449881110'],
        ] },
      ],
    },
    limited: {
      title: 'Limited',
      columns: [
        { heading: 'Seasonal', links: [
          ['IYS Christmas Tree', 'decomychristmastree/index.html'],
          ['Christmas Games', 'IYS Christmas Games.html'],
          ['IYM AutoClicker Christmas Code', 'IYS Christmas Gift.html'],
        ] },
        { heading: 'Limited', links: [
          ['IYS Limited — December', 'IYS Limited.html'],
          ['All limited releases', 'IYS Limited.html#past'],
        ] },
      ],
    },
    developer: {
      title: 'IYS Developer',
      columns: [
        { heading: 'IYS Developer', links: [
          ['IYS STL Viewer', 'IYS STL Viewer.html'],
          ['IYS Image Tool', 'IYS Image Tool.html'],
          ['IYS Codec Tool', 'IYS Codec Tool.html'],
          ['IYS QR Code', 'IYS QR Code.html'],
          ['IYS Photo URL', 'IYS Photo URL.html'],
        ] },
        { heading: 'Developer', links: [
          ['Photo URL Pro', 'IYS Pro.html#developer'],
        ] },
        { heading: 'Community', links: [
          ['IYS Software Community', 'IYS Software Community.html'],
        ] },
      ],
    },
    website: {
      title: 'Website',
      columns: [
        { heading: 'IYS Website', links: [
          ['IYS Lab', 'IYS Lab.html'],
          ['IYS Playground', 'IYS Playground.html'],
          ['IYS Critters', 'IYS Critters.html'],
          ['IYS Community', 'IYS Community Home.html'],
          ['IYS Software Community', 'IYS Software Community.html'],
          ['IYS macOS Guides', 'IYS macOS Guides Home.html'],
        ] },
      ],
    },
  };

  const triggerFor = (link) => {
    if (!link) return null;
    const href = link.getAttribute('href') ?? '';
    if (href === 'IYM.html') return 'iym';
    if (href === 'IYS Pro.html') return 'pro';
    if (href === 'IYS Software.html') return 'software';
    if (href === 'IYS Studio.html') return 'studio';
    if (href === 'IYS Website.html') return 'website';
    if (href === 'IYS Developer.html') return 'developer';
    if (href === 'IYS Limited.html') return 'limited';
    return null;
  };

  const panel = document.createElement('div');
  panel.className = 'mega-panel';
  panel.hidden = true;

  const inner = document.createElement('div');
  inner.className = 'mega-inner';
  panel.append(inner);
  header.append(panel);

  let current = '';
  let openTimer = 0;
  let closeTimer = 0;
  let swapTimer = 0;

  function render(key, immediate = false) {
    const section = SECTIONS[key];
    if (!section) return;

    const paint = () => {
      inner.innerHTML = '';
      inner.dataset.section = key;

      section.columns.forEach((column) => {
        const col = document.createElement('div');
        col.className = 'mega-column';

        const heading = document.createElement('p');
        heading.className = 'mega-heading';
        heading.textContent = column.heading;
        col.append(heading);

        column.links.forEach(([label, href], index) => {
          const link = document.createElement('a');
          link.className = 'mega-link';
          link.href = href;
          link.style.animationDelay = `${index * 18}ms`;
          link.textContent = label;

          // 外站链接：右上角小箭头 + 新标签打开
          if (/^https?:/i.test(href)) {
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            const arrow = document.createElement('span');
            arrow.className = 'mega-external';
            arrow.setAttribute('aria-hidden', 'true');
            arrow.textContent = '↗';
            link.append(arrow);
          }

          col.append(link);
        });

        inner.append(col);
      });
    };

    if (immediate || !panel.classList.contains('is-open')) {
      paint();
      current = key;
      return;
    }

    // 快速交叉淡出 → 换内容 → 淡入
    inner.classList.add('is-swapping');
    window.clearTimeout(swapTimer);
    swapTimer = window.setTimeout(() => {
      paint();
      inner.classList.remove('is-swapping');
      current = key;
    }, 90);
  }

  function open() {
    window.clearTimeout(closeTimer);
    window.clearTimeout(openTimer);
    openTimer = window.setTimeout(() => {
      panel.hidden = false;
      document.body.classList.add('is-mega-open');
      requestAnimationFrame(() => panel.classList.add('is-open'));
    }, 40);
  }

  function close() {
    window.clearTimeout(openTimer);
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => {
      panel.classList.remove('is-open');
      document.body.classList.remove('is-mega-open');
      window.setTimeout(() => {
        if (!panel.classList.contains('is-open')) panel.hidden = true;
      }, 220);
    }, 140);
  }

  // 最后一个触发项（现在是 Developer）的右边缘 —— 只有它右边的空白才收起
  const triggerNodes = Array.from(navLinks.querySelectorAll('a'))
    .filter((link) => triggerFor(link));

  const lastTriggerRight = () =>
    triggerNodes.reduce((max, link) => Math.max(max, link.getBoundingClientRect().right), 0);

  navLinks.addEventListener('mouseover', (event) => {
    const link = event.target.closest('a');
    const key = triggerFor(link);

    if (key) {
      open();
      if (key !== current) render(key);
      return;
    }

    if (link) {                     // Contact / 账号区
      close();
      return;
    }

    // 空白处：最后一个触发项右边（到 Contact）才收起，其余空白保持
    const edge = lastTriggerRight();
    if (edge && event.clientX > edge) {
      close();
      return;
    }

    if (panel.classList.contains('is-open')) window.clearTimeout(closeTimer);
  });

  // 只有离开「导航栏 + 面板」才关闭
  const leave = () => close();
  navLinks.addEventListener('mouseleave', (event) => {
    const to = event.relatedTarget;
    if (to && panel.contains(to)) return;
    leave();
  });
  panel.addEventListener('mouseenter', () => window.clearTimeout(closeTimer));
  panel.addEventListener('mouseleave', (event) => {
    const to = event.relatedTarget;
    if (to && navLinks.contains(to)) return;
    leave();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });

  window.addEventListener('scroll', () => {
    if (!panel.hidden && window.scrollY > 40) close();
  }, { passive: true });
})();
