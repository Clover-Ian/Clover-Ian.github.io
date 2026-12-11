/** 公开资料页：/IYS User Profile.html?u=username */
(() => {
  const params = new URLSearchParams(location.search);
  const HANDLE = (params.get('u') || '').trim();
  const $ = (sel) => document.querySelector(sel);

  const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const note = $('[data-public-note]');
  const say = (text, bad = false) => {
    if (!note) return;
    note.textContent = text;
    note.hidden = !text;
    note.classList.toggle('is-error', bad);
  };

  async function waitClient() {
    for (let i = 0; i < 60; i += 1) {
      if (window.iysSupabase) return window.iysSupabase;
      await new Promise((r) => setTimeout(r, 120));
    }
    return null;
  }

  function paintArcade(arcade) {
    const box = $('[data-public-arcade]');
    const list = $('[data-arcade-list]');
    if (!box || !list) return;

    const labels = {
      reaction: (v) => `${Math.round(v)} ms`,
      click: (v) => `${v} clicks`,
      typing: (v) => `${Math.round(v)} WPM`,
      numbers: (v) => `level ${v}`,
      sequence: (v) => `level ${v}`,
      aim: (v) => `${Math.round(v)} ms`,
      circle: (v) => `${v} pts`,
    };
    const names = {
      reaction: 'Reaction', click: 'Click', typing: 'Typing',
      numbers: 'Numbers', sequence: 'Sequence', aim: 'Aim', circle: 'Circle',
    };

    const rows = Object.entries(arcade || {}).map(([test, value]) => `
      <div class="public-arcade-row">
        <span>${names[test] || test}</span>
        <strong>${(labels[test] || String)(value)}</strong>
      </div>`);

    if (!rows.length) { box.hidden = true; return; }
    list.innerHTML = rows.join('');
    box.hidden = false;
  }

  function paintApps(apps) {
    const box = $('[data-public-apps]');
    const list = $('[data-app-list]');
    if (!box || !list) return;

    const names = {
      archiver: 'IYS Archiver', pdf: 'IYS PDF',
      'clover-ian.github.io': 'Website Pro',
    };
    const items = (apps || []).map((id) => `<span class="public-app">${esc(names[id] || id)}</span>`);
    if (!items.length) { box.hidden = true; return; }
    list.innerHTML = items.join('');
    box.hidden = false;
  }

  async function load() {
    if (!HANDLE) {
      say('No profile name in the link.', true);
      return;
    }

    const client = await waitClient();
    if (!client) { say('Could not reach the profile service.', true); return; }

    const { data, error } = await client.rpc('public_profile', { p_username: HANDLE });
    if (error || !data?.ok) {
      say('We could not find that profile.', true);
      return;
    }

    $('[data-public-name]').textContent = data.username;
    $('[data-public-handle]').textContent = '@' + data.username;
    const proBadge = $('[data-public-pro]');
    if (proBadge) {
      proBadge.hidden = !data.pro;
      proBadge.className = 'profile-pro';
      if (data.pro) {
        const tier = String(data.tier || 'vip').toLowerCase();
        proBadge.textContent = tier.toUpperCase();
        proBadge.classList.add(`tier-${tier}`);
      }
    }

    const avatar = $('[data-public-avatar]');
    if (data.avatar) {
      const img = document.createElement('img');
      img.src = data.avatar;
      img.alt = '';
      avatar.append(img);
    } else {
      avatar.textContent = String(data.username || '?').slice(0, 1).toUpperCase();
    }

    $('[data-stat-followers]').textContent = data.followers ?? 0;
    $('[data-stat-following]').textContent = data.following ?? 0;
    $('[data-stat-trees]').textContent = data.trees_made ?? 0;
    $('[data-stat-played]').textContent = data.trees_played ?? 0;
    $('[data-public-stats]').hidden = false;

    paintArcade(data.arcade);
    paintApps(data.apps);

    const { data: session } = await client.auth.getSession();
    const me = session?.session?.user?.id;
    const button = $('[data-follow]');

    if (me && me === data.id) {
      $('[data-owner-link]').hidden = false;
      return;
    }

    if (!me) {
      button.hidden = false;
      button.textContent = 'Sign in to follow';
      button.addEventListener('click', () => {
        location.href = 'IYS Account Sign In.html?next=' + encodeURIComponent(location.pathname + location.search);
      });
      return;
    }

    if (!data.allow_follow) {
      say('This account is not accepting followers.');
      return;
    }

    let following = false;
    try {
      const { data: mine } = await client.rpc('my_following');
      following = Array.isArray(mine) && mine.some((row) => row.user_id === data.id);
    } catch { /* 忽略 */ }

    button.hidden = false;
    const paint = () => {
      button.textContent = following ? 'Following' : 'Follow';
      button.classList.toggle('is-following', following);
    };
    paint();

    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        if (following) {
          await client.rpc('unfollow_user', { p_target: data.id });
          following = false;
          $('[data-stat-followers]').textContent = Math.max(0, Number($('[data-stat-followers]').textContent) - 1);
        } else {
          const { data: result } = await client.rpc('follow_user', { p_target: data.id });
          if (result?.ok === false) {
            say(result.reason === 'closed'
              ? 'This account is not accepting followers.'
              : 'Could not follow this account.', true);
            return;
          }
          following = true;
          $('[data-stat-followers]').textContent = Number($('[data-stat-followers]').textContent) + 1;
        }
        paint();
      } finally {
        button.disabled = false;
      }
    });
  }

  load();
})();
