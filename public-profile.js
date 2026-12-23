/** 公开资料页：/IYS User Profile.html?u=username */
(() => {
  const params = new URLSearchParams(location.search);
  const HANDLE = (params.get('u') || '').trim();
  const $ = (sel) => document.querySelector(sel);

  const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
  const APP_NAMES = {
    archiver: 'IYS Archiver', pdf: 'IYS PDF', mail: 'IYS Mail',
    'clover-ian.github.io': 'Website Pro',
  };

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

    const items = (apps || []).map((id) => `<span class="public-app">${esc(APP_NAMES[id] || id)}</span>`);
    if (!items.length) { box.hidden = true; return; }
    list.innerHTML = items.join('');
    box.hidden = false;
  }

  const when = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(undefined, {
      month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  };

  const excerpt = (value, max = 180) => {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
  };
  const plural = (count, word) => {
    const n = Number(count) || 0;
    return `${n} ${word}${n === 1 ? '' : 's'}`;
  };

  const activityRow = (main, at) => `
      <li class="activity-item">
        <div class="activity-main">${main}</div>
        <time class="activity-time" datetime="${esc(at || '')}">${esc(when(at))}</time>
      </li>`;

  const activitySection = (title, rows) => `
      <section class="activity-section">
        <h4>${esc(title)} <span>${rows.length}</span></h4>
        <ul class="activity-list">${rows.join('')}</ul>
      </section>`;

  function renderActivity(activity) {
    const box = $('[data-public-activity]');
    const body = $('[data-activity-body]');
    if (!box || !body) return;

    const joined = $('[data-activity-joined]');
    if (joined && activity.joined_at) {
      joined.textContent = 'Joined ' + when(activity.joined_at);
      joined.hidden = false;
    }

    const trees = Array.isArray(activity.trees) ? activity.trees : [];
    const plays = Array.isArray(activity.tree_plays) ? activity.tree_plays : [];
    const posts = Array.isArray(activity.community_posts) ? activity.community_posts : [];
    const comments = Array.isArray(activity.community_comments) ? activity.community_comments : [];
    const likes = Array.isArray(activity.community_likes) ? activity.community_likes : [];
    const software = (Array.isArray(activity.software) ? activity.software : [])
      .filter((item) => !/auto.?click/i.test(String(item.product || '')));
    const appLogins = Array.isArray(activity.app_logins) ? activity.app_logins : [];
    const downloads = Array.isArray(activity.downloads) ? activity.downloads : [];
    const arcade = Array.isArray(activity.arcade) ? activity.arcade : [];
    const tierByProduct = new Map(software.map((item) => [String(item.product || ''), item.tier]));
    const softwareMap = new Map();
    for (const item of software) {
      const product = String(item.product || '');
      if (!product) continue;
      softwareMap.set(product, {
        product, tier: item.tier,
        firstAt: item.first_at, lastAt: item.last_at,
        loginFirstAt: null, loginLastAt: null,
      });
    }
    for (const login of appLogins) {
      const product = String(login.product || '');
      if (!product) continue;
      const entry = softwareMap.get(product) || {
        product, tier: null, firstAt: null, lastAt: null,
        loginFirstAt: null, loginLastAt: null,
      };
      entry.loginFirstAt = login.first_at || null;
      entry.loginLastAt = login.last_at || null;
      if (login.first_at && (!entry.firstAt || login.first_at < entry.firstAt)) entry.firstAt = login.first_at;
      if (login.last_at && (!entry.lastAt || login.last_at > entry.lastAt)) entry.lastAt = login.last_at;
      softwareMap.set(product, entry);
    }
    const usedSoftware = [...softwareMap.values()].sort((a, b) => {
      const ta = Date.parse(a.loginLastAt || a.lastAt || '') || 0;
      const tb = Date.parse(b.loginLastAt || b.lastAt || '') || 0;
      return tb - ta;
    });
    const tierBadge = (tier) => {
      const value = String(tier || '').toLowerCase();
      if (!['vip', 'svip', 'iysvip'].includes(value)) return '';
      return `<span class="activity-tier tier-${esc(value)}">${esc(value.toUpperCase())}</span>`;
    };
    const sections = [];

    if (trees.length) {
      sections.push(activitySection('Trees published', trees.map((tree) => activityRow(`
          <strong><a href="decomychristmastree/review.html?code=${encodeURIComponent(tree.code || '')}">${esc(tree.host || 'Untitled tree')}</a></strong>
          <code class="activity-code">${esc(tree.code || '')}</code>
          <span class="activity-sub">${plural(tree.question_count, 'question')} · ${plural(tree.plays, 'play')}</span>`,
          tree.created_at))));
    }

    if (plays.length) {
      sections.push(activitySection('Trees played', plays.map((play) => activityRow(`
          <strong>${esc(play.host || 'Unknown tree')}</strong>
          <code class="activity-code">${esc(play.tree_code || '')}</code>
          <span class="activity-sub">${esc(play.score ?? 0)} / ${esc(play.total ?? 0)}</span>`,
          play.created_at))));
    }

    if (posts.length) {
      sections.push(activitySection('Community posts', posts.map((post) => activityRow(`
          <strong>${esc(post.title || 'Untitled post')}</strong>
          <span class="activity-sub">${esc(post.topic || '')} · ${plural(post.likes, 'like')} · ${plural(post.comments, 'comment')}</span>
          <span class="activity-excerpt">${esc(excerpt(post.body))}</span>`,
          post.created_at))));
    }

    if (comments.length) {
      sections.push(activitySection('Community replies', comments.map((comment) => activityRow(`
          <strong>${esc(comment.post_title || 'Community post')}</strong>
          <span class="activity-excerpt">“${esc(excerpt(comment.body))}”</span>`,
          comment.created_at))));
    }

    if (likes.length) {
      sections.push(activitySection('Community likes', likes.map((like) => activityRow(`
          <span class="activity-sub">liked</span>
          <strong>${esc(like.post_title || 'A community post')}</strong>`,
          like.created_at))));
    }

    if (usedSoftware.length) {
      sections.push(activitySection('IYS Software', usedSoftware.map((item) => {
        const label = APP_NAMES[item.product] || item.product || 'IYS Software';
        const last = item.loginLastAt || item.lastAt || item.firstAt;
        const first = item.loginFirstAt || item.firstAt;
        const firstLine = first && first !== last
          ? `<span class="activity-sub">first seen ${esc(when(first))}</span>` : '';
        return activityRow(`<strong>${esc(label)}</strong> ${tierBadge(item.tier)}${firstLine}`, last);
      })));
    }

    if (downloads.length) {
      sections.push(activitySection('Website downloads', downloads.map((item) => {
        const tier = item.kind === 'guide' ? null : tierByProduct.get(String(item.target || ''));
        return activityRow(`
          <strong>${esc(item.label || item.target || item.kind || 'Download')}</strong> ${tierBadge(tier)}
          <span class="activity-sub">${item.kind === 'guide' ? 'Mac guide' : 'Software'}</span>`,
          item.created_at);
      })));
    }

    if (arcade.length) {
      const names = {
        reaction: 'Reaction', click: 'Click', 'click:10': 'Click · 10s', 'click:60': 'Click · 60s',
        typing: 'Typing',
        numbers: 'Numbers', sequence: 'Sequence', aim: 'Aim', circle: 'Circle',
      };
      const values = {
        reaction: (v) => `${Math.round(v)} ms`, click: (v) => `${v} clicks`,
        'click:10': (v) => `${Math.round(v)} clicks in 10s`,
        'click:60': (v) => `${Math.round(v)} clicks in 60s`,
        typing: (v) => `${Math.round(v)} WPM`, numbers: (v) => `level ${v}`,
        sequence: (v) => `level ${v}`, aim: (v) => `${Math.round(v)} ms`,
        circle: (v) => `${v} pts`,
      };
      sections.push(activitySection('Arcade bests', arcade.map((score) => activityRow(`
          <strong>${esc(names[score.test] || score.test)}</strong>
          <span class="activity-sub">${esc((values[score.test] || String)(score.value))}</span>`,
          score.created_at))));
    }

    body.innerHTML = sections.length ? sections.join('')
      : '<p class="public-activity-empty">No public activity yet.</p>';
    box.hidden = false;
  }

  async function loadActivity(client) {
    try {
      const { data: activity, error } = await client.rpc('public_user_activity', { p_username: HANDLE });
      if (error || !activity?.ok) return;
      renderActivity(activity);
    } catch (error) {
      console.warn('[profile] activity unavailable:', error);
    }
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
      const rawTier = String(data.tier || '').toLowerCase();
      const tier = ['vip', 'svip', 'iysvip'].includes(rawTier) ? rawTier : '';
      proBadge.hidden = !tier;
      proBadge.className = 'profile-pro';
      if (tier) {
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

    paintApps(data.apps);
    loadActivity(client);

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
