/**
 * 导航栏账号菜单。会话由 Supabase Auth 管理。
 * 支持：显示当前用户、改用户名、改邮箱、改密码、退出登录。
 */
(() => {
  function displayNameOf(user) {
    const name = user?.user_metadata?.display_name;
    if (typeof name === 'string' && name.trim()) return name.trim();
    return user?.email || 'Account';
  }

  const AVATAR_COLORS = ['#6554d9', '#0a84ff', '#2fa36b', '#e0453f', '#c2410c', '#0891b2', '#7c3aed', '#be185d'];

  function avatarUrlOf(user) {
    const url = user?.user_metadata?.avatar_url;
    return typeof url === 'string' && url ? url : null;
  }

  function initialOf(name) {
    const text = String(name || '').trim();
    return text ? text.slice(0, 1).toUpperCase() : '?';
  }

  function avatarColorOf(name) {
    const text = String(name || '');
    let hash = 0;
    for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) % 100003;
    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
  }

  function buildAvatar(user, size) {
    const el = document.createElement('span');
    el.className = 'avatar';
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;

    const url = avatarUrlOf(user);
    if (url) {
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      img.loading = 'lazy';
      el.append(img);
    } else {
      const name = displayNameOf(user);
      el.textContent = initialOf(name);
      el.style.backgroundColor = avatarColorOf(name);
      el.style.fontSize = `${Math.round(size * 0.42)}px`;
    }
    return el;
  }

  const navLinks = document.querySelector('.nav-links');
  // 用后缀匹配，子目录页面（如 decomychristmastree/）的 ../ 前缀也能找到
  const signInLink = document.querySelector('.account-nav-link[href$="IYS Account Sign In.html"]');
  const signUpLink = document.querySelector('.account-nav-link[href$="IYS Account Sign Up.html"]');
  if (!navLinks || !signInLink || !signUpLink) return;

  // 当前页面所在目录（根目录为 ""，子目录为 "../"）
  const basePrefix = (signInLink.getAttribute('href') || '').replace(/IYS Account Sign In\.html.*$/, '');

  // 只把栏目链接包起来居中，账号相关的元素原地不动
  if (!navLinks.querySelector('.nav-main')) {
    const main = document.createElement('span');
    main.className = 'nav-main';
    Array.from(navLinks.children).forEach((el) => {
      // 账号相关的、以及搜索按钮留在右侧，不要塞进居中的栏目组
      if (el.classList.contains('account-nav-link')) return;
      if (el.classList.contains('nav-search')) return;
      main.append(el);
    });
    navLinks.prepend(main);
  }

  // 兜底：旧版本/缓存可能把搜索按钮塞进了栏目组，挪回右侧
  {
    const main = navLinks.querySelector('.nav-main');
    const search = navLinks.querySelector('.nav-search');
    if (main && search && main.contains(search)) {
      const anchor = navLinks.querySelector('.nav-inbox')
        || signInLink
        || navLinks.querySelector('.account-menu-container');
      if (anchor) anchor.before(search);
      else navLinks.append(search);
    }
  }

  // 登录/注册后回到当前页
  (() => {
    const here = location.pathname.split('/').pop() + location.search;
    if (/IYS Account (Sign In|Sign Up|Reset Password)\.html$/.test(decodeURIComponent(location.pathname))) return;
    if (!here) return;
    const suffix = `?next=${encodeURIComponent(here)}`;
    const baseOf = (href, file) => href.split('?')[0].replace(new RegExp(`${file}$`), '');
    const inBase = baseOf(signInLink.getAttribute('href') || '', 'IYS Account Sign In.html');
    const upBase = baseOf(signUpLink.getAttribute('href') || '', 'IYS Account Sign Up.html');

    signInLink.href = `${inBase}IYS Account Sign In.html${suffix}`;
    signUpLink.href = `${upBase}IYS Account Sign Up.html${suffix}`;
  })();

  const client = window.iysSupabase;
  if (!client) return;

  /* ---------- 先用缓存把账号显示出来，避免刷新时闪成 Sign in ---------- */
  const CACHE_KEY = 'iys.account.cache';
  const cachedPro = (() => {
    try {
      const raw = localStorage.getItem('iys.account.pro');

      // 没有 Pro 缓存（新设备、清过站点数据）：只要本机还留着授权 key，
      // 就先按 Pro 显示，等验证回来再纠正。
      if (!raw) {
        try {
          if (localStorage.getItem('iys.site.license')) return true;
        } catch { /* 忽略 */ }
        return false;
      }

      if (raw === '0') {
        try {
          if (localStorage.getItem('iys.site.license')) return true;
        } catch { /* 忽略 */ }
        return false;
      }

      const data = raw === '1' ? { pro: true, exp: null } : JSON.parse(raw);
      if (!data?.pro) return false;

      // 有到期时间就按时间判断：过期后即使没联网也不会再显示 PRO
      if (data.exp) {
        const left = new Date(data.exp).getTime() - Date.now();
        if (!Number.isFinite(left) || left <= 0) return false;
      }
      return true;
    } catch { return false; }
  })();
  const cachedUser = (() => {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { return null; }
  })();

  // 只有“确实有缓存账号”时才藏起 Sign in / Sign up
  let pendingTimer = null;
  let provisional = null;
  if (cachedUser?.name) {
    navLinks.classList.add('is-account-pending');
    pendingTimer = setTimeout(() => navLinks.classList.remove('is-account-pending'), 3000);
  }

  if (cachedUser?.name) {
    provisional = document.createElement('a');
    provisional.className = 'account-nav-link account-nav-user is-cached';
    provisional.href = `${basePrefix}IYS Account Profile.html`;
    provisional.append(buildAvatar({ user_metadata: { display_name: cachedUser.name, avatar_url: cachedUser.avatar } }, 24));
    const cachedLabel = document.createElement('span');
    cachedLabel.className = 'account-nav-name';
    cachedLabel.textContent = cachedUser.name;
    provisional.append(cachedLabel);

    if (false) {
      let cachedTier = 'vip';
      try {
        const raw = JSON.parse(localStorage.getItem('iys.account.pro') || 'null');
        cachedTier = raw?.tier || 'vip';
      } catch { /* 忽略 */ }

      provisional.classList.add('is-pro');
      provisional.classList.toggle('tier-svip', cachedTier === 'svip');
      provisional.classList.toggle('tier-iysvip', cachedTier === 'iysvip');

      // 首帧也不显示角标，靠胶囊颜色区分
    }

    navLinks.append(provisional);
  }

  async function currentSession() {
    const first = await client.auth.getSession();
    if (first?.data?.session?.user) return first.data.session;
    await new Promise((resolve) => setTimeout(resolve, 350));
    const second = await client.auth.getSession();
    return second?.data?.session ?? null;
  }

  async function kickIfBanned() {
    try {
      const { data, error } = await client.rpc('am_i_banned');
      if (error) return false;
      if (data === true) {
        await client.auth.signOut();
        window.location.reload();
        return true;
      }
    } catch { /* 忽略 */ }
    return false;
  }

  async function refreshInboxBadge(badge, icon) {
    try {
      const { count } = await client
        .from('user_messages')
        .select('id', { count: 'exact', head: true })
        .eq('sender', 'admin')
        .eq('read_by_user', false);
      const unread = count ?? 0;
      badge.hidden = unread === 0;
      badge.textContent = unread > 99 ? '99+' : String(unread);
      icon.setAttribute('aria-label', unread > 0 ? `Inbox, ${unread} unread` : 'Inbox');
    } catch { /* 忽略 */ }
  }

  let initialised = false;

  async function init() {
    if (initialised) return;
    const session = await currentSession();
    if (session?.user) initialised = true;

    navLinks.classList.remove('is-account-pending');
    clearTimeout(pendingTimer);
    if (provisional) { provisional.remove(); provisional = null; }

    if (!session?.user) {
      try { localStorage.removeItem(CACHE_KEY); } catch { /* 忽略 */ }
      document.documentElement.classList.remove('has-account-cache');
      return;
    }

    if (await kickIfBanned()) return;

    const user = session.user;

    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        name: displayNameOf(user),
        avatar: avatarUrlOf(user),
      }));
    } catch { /* 忽略 */ }

    // 头像 + 名字的胶囊
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'account-nav-link account-nav-user';
    pill.setAttribute('aria-expanded', 'false');
    pill.setAttribute('aria-label', `Account options for ${displayNameOf(user)}`);

    const label = document.createElement('span');
    label.className = 'account-nav-name';
    label.textContent = displayNameOf(user);
    pill.append(buildAvatar(user, 24), label);

    // Pro 用户：名字后面加一个小 PRO 角标
    let menuTier = null;

    const proBadge = document.createElement('span');
    proBadge.className = 'account-nav-pro';
    proBadge.textContent = 'PRO';
    proBadge.hidden = true;
    pill.append(proBadge);

    const paintPro = () => {
      // 有本地 key，或者账号里有生效中的授权行（在别的设备上激活的也算）
      const rows = window.IYS?.license?.rows?.() ?? [];
      const hasActiveRow = rows.some((row) => row.active);
      const state = window.IYS?.license?.state();
      const hasActive = window.IYS?.license?.isPro() && (window.IYS?.license?.key?.() || hasActiveRow);

      // 状态可能来自上一个登录的账号；uid 不一致就不用它
      const sameAccount = !state?.uid || !user?.id || state.uid === user.id;

      // 只有服务端确认过的状态才给胶囊上色，避免"先闪 VIP 再变蓝"
      const confirmed = sameAccount && state?.definitive === true;
      const pro = confirmed && hasActive;
      const confirmedNotPro = confirmed && !hasActive;
      // VIP/SVIP/IYSVIP are honorary labels. They can exist without site Pro,
      // so the pill colour follows the tier even when only an app is unlocked.
      const rawTier = confirmed ? window.IYS?.license?.tier?.() : null;
      const tierName = rawTier && ['vip', 'svip', 'iysvip'].includes(String(rawTier).toLowerCase())
        ? String(rawTier).toLowerCase()
        : null;
      pill.classList.toggle('is-pro', Boolean(tierName));
      pill.classList.toggle('tier-vip', tierName === 'vip');
      pill.classList.toggle('tier-svip', tierName === 'svip');
      pill.classList.toggle('tier-iysvip', tierName === 'iysvip');
      proBadge.hidden = true;   // 颜色已经代表档位，不再单独显示角标

      if (menuTier) {
        menuTier.hidden = !tierName;
        menuTier.textContent = tierName ? tierName.toUpperCase() : '';
        menuTier.className = 'account-menu-tier'
          + (tierName === 'svip' ? ' tier-svip' : '')
          + (tierName === 'iysvip' ? ' tier-iysvip' : '')
          + (tierName === 'vip' ? ' tier-vip' : '');
      }

      if (confirmedNotPro) {
        try { localStorage.removeItem('iys.account.pro'); } catch { /* 忽略 */ }
      }

      if (pro) {
        try {
          localStorage.setItem('iys.account.pro', JSON.stringify({
            pro: true,
            tier: tierName,
            exp: state?.expires_at || null,
            at: Date.now(),
          }));
        } catch { /* 忽略 */ }
      }
    };
    paintPro();
    setTimeout(paintPro, 1200);
    setTimeout(paintPro, 3000);

    // 新设备 / 清过缓存时没有任何授权状态：主动去服务端拉一次，
    // 否则这个页面永远不会知道该不该点亮 PRO。
    if (!window.IYS?.license?.state()) {
      // 先用一次轻量查询拿到档位，再补全 key 列表
      window.IYS?.license?.syncTier?.().catch(() => {});
      const pull = () => window.IYS?.license?.loadAll?.().catch(() => {});
      pull();
      // 会话刚恢复时 RLS 可能还没生效，隔一会儿再试一次
      setTimeout(() => {
        if (!window.IYS?.license?.state()) pull();
      }, 1500);
    }

    // 状态不确定时主动确认一次（旧缓存、失败的上一次查询都算）
    if (window.IYS?.license?.state()?.definitive !== true) {
      setTimeout(() => {
        if (window.IYS?.license?.state()?.definitive !== true) {
          window.IYS?.license?.loadAll?.().catch(() => {});
        }
      }, 600);
    }

    // license 验证完成时刷新；再轮询几次，保证颜色最终一定跟上
    window.addEventListener('iys:license', paintPro);

    let tries = 0;
    const poll = setInterval(() => {
      tries += 1;
      paintPro();
      if (window.IYS?.license?.state()?.definitive === true || tries >= 12) clearInterval(poll);
    }, 700);

    // 菜单：Settings / Sign out
    const menu = document.createElement('div');
    menu.className = 'account-menu';
    menu.hidden = true;
    menu.setAttribute('aria-label', 'Account options');

    // 顶部：头像 + 名字 + 邮箱
    const menuUser = document.createElement('div');
    menuUser.className = 'account-menu-user';
    const avatarSlot = document.createElement('span');
    const identity = document.createElement('span');
    identity.className = 'account-menu-user-name';
    const strong = document.createElement('strong');
    strong.textContent = displayNameOf(user);

    menuTier = document.createElement('span');
    menuTier.className = 'account-menu-tier';
    menuTier.hidden = true;

    const nameRow = document.createElement('span');
    nameRow.className = 'account-menu-name-row';
    nameRow.append(strong, menuTier);

    const mail = document.createElement('span');
    mail.textContent = user.email || '';
    identity.append(nameRow, mail);
    menuUser.append(avatarSlot, identity);

    try {
      avatarSlot.append(buildAvatar(user, 40));
    } catch { /* 忽略 */ }

    // 收件箱
    const inbox = document.createElement('a');
    inbox.href = `${basePrefix}IYS Inbox.html`;
    inbox.className = 'account-menu-inbox';
    inbox.textContent = 'Inbox';

    const settings = document.createElement('a');
    settings.href = `${basePrefix}IYS Account Profile.html?v=20261129`;
    settings.className = 'account-menu-profile';
    settings.textContent = 'Settings';

    const signOut = document.createElement('button');
    signOut.type = 'button';
    signOut.textContent = 'Sign out';

    menu.append(inbox, menuUser, settings, signOut);

    const wrap = document.createElement('div');
    wrap.className = 'account-menu-container';
    wrap.append(pill, menu);

    function setOpen(open) {
      menu.hidden = !open;
      pill.setAttribute('aria-expanded', String(open));
    }

    pill.addEventListener('click', (event) => {
      event.stopPropagation();
      setOpen(menu.hidden);
    });

    document.addEventListener('click', (event) => {
      if (!wrap.contains(event.target)) setOpen(false);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') setOpen(false);
    });

    inbox.addEventListener('click', () => setOpen(false));
    settings.addEventListener('click', () => setOpen(false));

    signOut.addEventListener('click', async () => {
      setOpen(false);
      // Clear identity/membership caches and hide the pill immediately. A slow
      // auth request must not leave the previous name / IYSVIP badge on screen.
      try { localStorage.removeItem(CACHE_KEY); } catch { /* 忽略 */ }
      try { window.IYS?.license?.clearLocal?.(); } catch { /* 忽略 */ }
      wrap.remove();
      try { await client.auth.signOut({ scope: 'local' }); } catch { /* 忽略 */ }
      window.location.assign(`${basePrefix}index.html`);
    });

    // Inbox 图标
    const inboxIcon = document.createElement('a');
    inboxIcon.href = `${basePrefix}IYS Inbox.html`;
    inboxIcon.className = 'nav-inbox';
    inboxIcon.setAttribute('aria-label', 'Inbox');
    inboxIcon.title = 'Inbox';
    inboxIcon.innerHTML = `
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none"
           stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="5" width="18" height="14" rx="3"></rect>
        <path d="m4 7 8 6 8-6"></path>
      </svg>`;
    const badge = document.createElement('span');
    badge.className = 'nav-inbox-badge';
    badge.hidden = true;
    inboxIcon.append(badge);

    // 账号区独立成一个容器，避免和居中的栏目链接混在一起
    signInLink.replaceWith(wrap);
    signUpLink.remove();

    wrap.before(inboxIcon);

    refreshInboxBadge(badge, inboxIcon);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshInboxBadge(badge, inboxIcon);
    });
  }

  // 登录状态变化时，如果导航还没更新就刷新一次
  try {
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        sessionStorage.removeItem('iys.nav.synced');
        return;
      }
      if (!session?.user) return;

      // 登录/注册/重置页自己会跳转，别在这里刷新（会把跳转冲掉）
      const path = decodeURIComponent(location.pathname);
      if (/IYS Account (Sign In|Sign Up|Reset Password)\.html$/.test(path)) return;

      if (!document.querySelector('.account-nav-link[href^="IYS Account Sign In"]')) return;
      if (sessionStorage.getItem('iys.nav.synced')) return;
      sessionStorage.setItem('iys.nav.synced', '1');
      window.location.reload();
    });
  } catch { /* 忽略 */ }

  init().catch((error) => {
    console.error('Unable to update IYS account navigation.', error);
    // 出错也不要让导航一直处于"隐藏登录按钮"的状态
    navLinks.classList.remove('is-account-pending');
    provisional?.remove();
  });

  // 会话比脚本晚就绪时（冷启动、慢网络），等它恢复后再跑一次
  try {
    client.auth.onAuthStateChange((event, session) => {
      if (session?.user && !initialised) init().catch(() => {});
    });
  } catch { /* 忽略 */ }
})();
