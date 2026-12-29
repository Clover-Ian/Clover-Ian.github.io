/** 全站搜索：账号（按用户名）+ 页面/工具 */
(() => {
  const PAGES = [
    ['IYS AI', 'IYS AI.html', 'ai chat models assistant'],
    ['IYS Lab', 'IYS Lab.html', 'reaction click typing numbers sequence aim circle leaderboard former arcade'],
    ['IYS Playground', 'IYS Playground.html', 'paper ball threes teacher turned around doodle telephone chalk wars colour trap games playground'],
    ['IYM', 'IYM.html', 'autoclicker mouse'],
    ['IYM AutoClicker', 'IYM AutoClicker.html', 'mouse clicker safety click positions timing'],
    ['IYM AutoClicker Pro', 'IYM AutoClicker Pro.html', 'pro app'],
    ['Software', 'IYS Software.html', 'archiver pdf autoclicker download'],
    ['Custom software', 'IYS Software.html#custom-software', 'custom software new app build made to order new tool'],
    ['IYS Archiver', 'IYS Archiver.html', 'zip archive compress extract'],
    ['IYS PDF', 'IYS PDF.html', 'pdf edit annotate'],
    ['IYS PDF Pro', 'IYS PDF.html#iys-pdf-pro', 'pdf hosted ai models pro'],
    ['Studio', 'IYS Studio.html', 'bilibili video music'],
    ['Website', 'IYS Website.html', 'critters community guides'],
    ['IYS Critters', 'IYS Critters.html', 'pet'],
    ['IYS Community', 'IYS Community Home.html', 'community discussion forum notes images video'],
    ['IYS macOS Guides', 'IYS macOS Guides Home.html', 'macos tutorials guides manuals handbooks download icon edition mac user manual pdf'],
    ['Developer tools', 'IYS Developer.html', 'stl image codec qr photo url'],
    ['IYS STL Viewer', 'IYS STL Viewer.html', '3d model'],
    ['IYS Image Tool', 'IYS Image Tool.html', 'resize convert'],
    ['IYS Codec Tool', 'IYS Codec Tool.html', 'encode decode'],
    ['IYS QR Code', 'IYS QR Code.html', 'qr'],
    ['IYS Photo URL', 'IYS Photo URL.html', 'image link host'],
    ['Christmas Tree', 'decomychristmastree/index.html', 'tree questions friends'],
    ['Christmas Games', 'IYS Christmas Games.html', 'gift gingerbread game'],
    ['Christmas Code', 'IYS Christmas Gift.html', 'code autoclicker theme'],
    ['Limited', 'IYS Limited.html', 'seasonal december'],
    ['Pro', 'IYS Pro.html', 'site pro keys price'],
    ['Settings', 'IYS Account Profile.html', 'account profile license pro'],
    ['Inbox', 'IYS Inbox.html', 'messages'],
    ['Terms of Service', 'terms.html', 'legal'],
    ['Privacy Policy', 'privacy.html', 'privacy data'],
    ['Refund Policy', 'refund.html', 'refund'],
  ];

  let overlay = null;
  let input = null;
  let listBox = null;
  let timer = 0;
  let seq = 0;

  function build() {
    overlay = document.createElement('div');
    overlay.className = 'search-overlay';
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="search-sheet" role="dialog" aria-modal="true" aria-label="Search IYS">
        <div class="search-field">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>
          </svg>
          <input type="search" placeholder="Search people, pages and tools" autocomplete="off" spellcheck="false">
          <button type="button" class="search-close" aria-label="Close search">Esc</button>
        </div>
        <div class="search-results" data-results></div>
      </div>`;
    document.body.append(overlay);

    input = overlay.querySelector('input');
    listBox = overlay.querySelector('[data-results]');

    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) close();
    });

    overlay.querySelector('.search-close').addEventListener('click', close);
    input.addEventListener('input', () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(run, 180);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') close();
    });
  }

  function open() {
    if (!overlay) build();
    overlay.hidden = false;
    document.documentElement.classList.add('is-searching');
    input.value = '';
    run();
    setTimeout(() => input.focus(), 30);
  }

  function close() {
    if (!overlay) return;
    overlay.hidden = true;
    document.documentElement.classList.remove('is-searching');
  }

  const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  async function run() {
    const query = input.value.trim();
    const mine = ++seq;

    const pages = PAGES.filter(([title, , keys]) => {
      const hay = (title + ' ' + keys).toLowerCase();
      return !query || hay.includes(query.toLowerCase());
    }).slice(0, query ? 8 : 6);

    let users = [];
    const client = window.iysSupabase;

    if (client) {
      try {
        const { data } = query
          ? await client.rpc('search_users', { p_query: query })
          : { data: [] };
        users = Array.isArray(data) ? data : [];
      } catch { users = []; }

      // IYS 与 Clover 永远置顶
      for (const pinned of ['IYS', 'Clover']) {
        try {
          const { data } = await client.rpc('search_users', { p_query: pinned });
          const hit = (data || []).find((row) => String(row.username || '').toLowerCase() === pinned.toLowerCase());
          if (hit) users.unshift(hit);
        } catch { /* 忽略 */ }
      }

      const seen = new Set();
      users = users.filter((row) => {
        if (!row?.user_id || seen.has(row.user_id)) return false;
        seen.add(row.user_id);
        return true;
      }).slice(0, 12);
    }

    if (mine !== seq) return;

    let signedIn = false;
    try {
      const { data: session } = await (client?.auth?.getSession?.() ?? Promise.resolve({ data: null }));
      signedIn = Boolean(session?.session);
    } catch { signedIn = false; }

    const peopleHint = (query && !users.length && !signedIn)
      ? '<p class="search-empty">Sign in to search people by username.</p>'
      : '';

    const userBlock = users.length
      ? `<p class="search-group">People</p>` + users.map((row) => `
          <a class="search-row" href="IYS User Profile.html?u=${encodeURIComponent(row.username)}">
            <span class="search-avatar">${esc((row.username || '?').slice(0, 1).toUpperCase())}</span>
            <span class="search-name">${esc(row.username)}</span>
            ${row.tier
              ? `<span class="hb-board-pro tier-${esc(row.tier)}">${esc(String(row.tier).toUpperCase())}</span>`
              : ''}
          </a>`).join('')
      : '';

    const pageBlock = pages.length
      ? `<p class="search-group">Pages</p>` + pages.map(([title, href]) => `
          <a class="search-row" href="${href}">
            <span class="search-avatar search-avatar--page">↗</span>
            <span class="search-name">${esc(title)}</span>
          </a>`).join('')
      : '';

    if (peopleHint) {
      listBox.innerHTML = (pageBlock ? pageBlock : '') + peopleHint;
      return;
    }

    if (!userBlock && !pageBlock) {
      listBox.innerHTML = `<p class="search-empty">${query
        ? 'Nothing matched “' + esc(query) + '”.'
        : 'Type a username, a page or a tool.'}</p>`;
      return;
    }

    listBox.innerHTML = userBlock + pageBlock;
  }

  // 导航栏放大镜（邮箱左边）
  function mountButton() {
    const navLinks = document.querySelector('.site-header .nav-links');
    const existing = document.querySelector('.nav-search');
    if (existing) {
      existing.addEventListener('click', open);
      return;
    }

    if (!navLinks) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'nav-search';
    button.setAttribute('aria-label', 'Search IYS');
    button.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>`;
    button.addEventListener('click', open);

    // 放在邮箱左边；没有邮箱时放在登录按钮左边，永远保持在账号区左侧
    const anchor = navLinks.querySelector('.nav-inbox')
      || navLinks.querySelector('.account-nav-link')
      || navLinks.querySelector('.account-menu-container');

    if (anchor) anchor.before(button);
    else navLinks.append(button);
  }

  function boot(tries = 0) {
    mountButton();
    if (!document.querySelector('.nav-search') && tries < 40) {
      setTimeout(() => boot(tries + 1), 100);
    }
  }

  boot();
})();
