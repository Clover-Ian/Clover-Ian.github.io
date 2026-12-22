/**
 * 下载控件：主按钮下载最新版，箭头选历史版本。
 * 最新版优先读取同源的 Sparkle appcast（data-appcast），再合并
 * downloads/manifest.json 和 GitHub Releases；manifest 只做历史与离线兜底。
 * GitHub API 被限流时，最新版仍然来自 appcast，不需要手动改版本号。
 * 文件夹约定：downloads/<app>/<版本>.dmg
 *   例：downloads/archiver/v0.2.dmg
 *
 * 用法：<div class="dl" data-download="archiver"></div>
 */
(() => {
  const SUPABASE_URL = window.IYS_SUPABASE_URL || 'https://qbkfdhmjogdwtjovqzaw.supabase.co';
  const SUPABASE_KEY = window.IYS_SUPABASE_KEY || 'sb_publishable_n04Iayrnlhn4aznjtLa0Rg_gSJqdBTS';
  const BUCKET = 'downloads';
  const CACHE_KEY = 'iys.downloads.v2';
  const CACHE_TTL = 5 * 60 * 1000;
  const APP_NAMES = {
    archiver: 'IYS Archiver', pdf: 'IYS PDF', mail: 'IYS Mail',
    autoclicker: 'IYM AutoClicker',
  };

  const cache = (() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed.at || Date.now() - parsed.at > CACHE_TTL) return {};
      return parsed.data ?? {};
    } catch { return {}; }
  })();

  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data: cache }));
    } catch { /* 忽略 */ }
  }

  async function fetchWithTimeout(url, options = {}, ms = 3000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  const manifestPromise = (async () => {
    try {
      const url = new URL('downloads/manifest.json', location.href);
      url.searchParams.set('ts', String(Date.now()));
      const res = await fetchWithTimeout(url.href, { cache: 'no-store' }, 3000);
      if (!res.ok) return null;
      const data = await res.json();
      return data && data.apps ? data : null;
    } catch {
      return null;
    }
  })();

  function itemsFromManifest(manifest, app) {
    const releases = manifest?.apps?.[app]?.releases;
    if (!Array.isArray(releases)) return null;
    const items = releases
      .filter((release) => release && release.tag && release.file && release.url)
      .map((release) => ({
        file: release.file,
        tag: release.tag,
        size: release.size ?? 0,
        github: release.url,
      }));
    return items.length ? items : null;
  }

  const SPARKLE_NS = 'http://www.andymatuschak.org/xml-namespaces/sparkle';

  /// Latest versions automatically come from the same-origin Sparkle feed.
  /// Its enclosure is the signed archive that is created for each release.
  async function fetchAppcastItems(url) {
    if (!url) return [];
    try {
      const feedURL = new URL(url, location.href);
      feedURL.searchParams.set('ts', String(Date.now()));
      const res = await fetchWithTimeout(feedURL.href, { cache: 'no-store' }, 3000);
      if (!res.ok) return [];
      const xml = new DOMParser().parseFromString(await res.text(), 'application/xml');
      if (xml.querySelector('parsererror')) return [];
      return [...xml.querySelectorAll('item')].map((item) => {
        const short = item.getElementsByTagNameNS(SPARKLE_NS, 'shortVersionString')[0]?.textContent?.trim()
          || item.getElementsByTagName('title')[0]?.textContent?.trim();
        const enclosure = item.getElementsByTagName('enclosure')[0];
        const href = enclosure?.getAttribute('url');
        if (!short || !href) return null;
        const absolute = new URL(href, location.href);
        const file = decodeURIComponent(absolute.pathname.split('/').pop() || '');
        return {
          file,
          tag: short.startsWith('v') ? short : `v${short}`,
          size: Number(enclosure?.getAttribute('length') || 0),
          github: absolute.href,
        };
      }).filter(Boolean);
    } catch {
      return [];
    }
  }

  const label = (bytes) => bytes ? `${(bytes / 1048576).toFixed(1)} MB` : '';

  /// 站点自己托管的位置：downloads/<app>/<文件名>
  function siteURL(app, file) {
    return new URL(`downloads/${app}/${encodeURIComponent(file)}`, location.href).href;
  }

  function publicURL(app, file) {
    return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${app}/${encodeURIComponent(file)}`;
  }

  /// 版本号排序：v0.2 > v0.1，v1.17 > v1.9
  function versionWeight(name) {
    return name.replace(/\.dmg$/i, '').replace(/^v/i, '')
      .split(/[.\-]/).map((n) => parseInt(n, 10) || 0);
  }

  function compare(a, b) {
    const x = versionWeight(a), y = versionWeight(b);
    for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
      const d = (y[i] ?? 0) - (x[i] ?? 0);      // 大的在前
      if (d !== 0) return d;
    }
    return 0;
  }

  /// 先读 Supabase Storage（国内快），没有文件时回退 GitHub Releases
  async function listFromStorage(app) {
    const res = await fetchWithTimeout(`${SUPABASE_URL}/storage/v1/object/list/${BUCKET}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefix: `${app}/`, limit: 100 }),
    }, 2500);
    if (!res.ok) return [];
    const rows = await res.json();
    return rows
      .filter((r) => r.name && r.name.toLowerCase().endsWith('.dmg'))
      .sort((a, b) => compare(a.name, b.name))
      .map((r) => ({
        file: r.name,
        tag: r.name.replace(/\.dmg$/i, ''),
        size: r.metadata?.size ?? 0,
        github: publicURL(app, r.name),
      }));
  }

  /// 备用版本列表：GitHub Releases（API 配额不足时由 manifest 兜底）
  async function listVersions(repo) {
    if (cache[repo]) return cache[repo];

    const res = await fetchWithTimeout(`https://api.github.com/repos/${repo}/releases?per_page=30`, {
      headers: { Accept: 'application/vnd.github+json' },
    }, 3000);
    if (!res.ok) throw new Error(`GitHub ${res.status}`);

    const files = (await res.json())
      .map((r) => {
        const asset = (r.assets ?? []).find((a) => a.name.toLowerCase().endsWith('.dmg'));
        if (!asset) return null;
        return {
          file: asset.name,
          tag: r.tag_name,
          size: asset.size,
          github: asset.browser_download_url,
        };
      })
      .filter(Boolean);

    if (files.length) {          // 空结果不缓存，避免一次失败被记住 5 分钟
      cache[repo] = files;
      saveCache();
    }
    return files;
  }

  const apiPromises = new Map();

  function listVersionsOnce(repo) {
    if (!repo) return Promise.resolve([]);
    if (!apiPromises.has(repo)) {
      apiPromises.set(repo, listVersions(repo).catch(() => []));
    }
    return apiPromises.get(repo);
  }

  function mergeReleases(base, extra) {
    const byTag = new Map(base.map((item) => [item.tag, item]));
    const seen = new Set();
    const merged = [];
    for (const item of extra) {
      if (!item || !item.tag) continue;
      merged.push({ ...(byTag.get(item.tag) || {}), ...item });
      seen.add(item.tag);
    }
    for (const item of base) {
      if (!seen.has(item.tag)) merged.push(item);
    }
    return sortReleases(merged);
  }

  function sortReleases(list) {
    return list.slice().sort((a, b) => compare(a.tag, b.tag));
  }

  /// 三级取值：站点自托管 → Supabase → GitHub
  async function resolveURL(app, item) {
    const candidates = [
      siteURL(app, `${item.tag}.dmg`),      // downloads/<app>/v0.1.dmg（推荐命名）
      siteURL(app, item.file),              // 或者原始文件名
      publicURL(app, item.file),
    ];
    for (const url of candidates) {
      try {
        const head = await fetch(url, { method: 'HEAD' });
        if (head.ok) return url;
      } catch { /* 继续尝试下一个 */ }
    }
    return item.github;
  }

  function build(host, app, list, repo) {
    host.innerHTML = '';
    const latest = list[0];
    if (!latest) {
      host.innerHTML = '<span class="dl-loading">No downloads yet.</span>';
      return;
    }

    let selected = latest;
    let isLatestSelected = true;

    const group = document.createElement('div');
    group.className = 'dl-group';

    const main = document.createElement('a');
    main.className = 'dl-main';
    main.textContent = 'Download';
    main.setAttribute('download', '');

    function syncMainButton() {
      main.href = selected.github;
      resolveURL(app, selected).then((url) => { main.href = url; }).catch(() => {});
    }

    main.addEventListener('click', (event) => {
      event.preventDefault();
      if (typeof window.IYSLogDownload === 'function') {
        window.IYSLogDownload({
          kind: 'software',
          target: app,
          label: `${APP_NAMES[app] || app} · ${selected.tag}`,
        });
      }
      resolveURL(app, selected).then((url) => {
        const a = document.createElement('a');
        a.href = url;
        a.setAttribute('download', '');
        document.body.append(a);
        a.click();
        a.remove();
      }).catch(() => { window.location.href = selected.github; });
    });

    const caret = document.createElement('button');
    caret.type = 'button';
    caret.className = 'dl-caret';
    caret.setAttribute('aria-label', 'Choose a version');
    caret.setAttribute('aria-expanded', 'false');
    caret.innerHTML = '<svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

    const menu = document.createElement('div');
    menu.className = 'dl-menu';
    menu.hidden = true;

    const caption = document.createElement('p');
    caption.className = 'dl-caption';

    function setCaption(item, isLatest) {
      caption.textContent = `${item.tag}${isLatest ? ' · latest' : ''}${item.size ? ` · ${label(item.size)}` : ''}`;
    }

    list.forEach((item, index) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'dl-option';

      const tag = document.createElement('span');
      tag.className = 'dl-option-tag';
      tag.textContent = item.tag;

      const meta = document.createElement('span');
      meta.className = 'dl-option-meta';
      meta.textContent = label(item.size);

      option.append(tag, meta);

      if (index === 0) {
        const badge = document.createElement('span');
        badge.className = 'dl-latest';
        badge.textContent = 'latest';
        option.append(badge);
      }

      option.addEventListener('click', () => {
        selected = item;
        isLatestSelected = index === 0;
        setCaption(item, isLatestSelected);
        syncMainButton();
        close();
      });

      menu.append(option);
    });

    function close() {
      menu.hidden = true;
      caret.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', onOutside, true);
    }
    function onOutside(event) {
      if (!group.contains(event.target)) close();
    }

    caret.addEventListener('click', (event) => {
      event.stopPropagation();
      const open = menu.hidden;
      menu.hidden = !open;
      caret.setAttribute('aria-expanded', String(open));
      if (open) document.addEventListener('click', onOutside, true);
    });

    group.append(main, caret, menu);
    host.append(group, caption);

    setCaption(latest, true);
    syncMainButton();
  }

  /// GitHub API 被限流时的兜底：使用真实版本号和真实文件名，不再显示 "latest"
  const KNOWN_ASSET = {
    'Clover-Ian/IYS-IYM-AutoClicker': { tag: 'v1.17', file: 'IYM-AutoClicker_v1.17_macOS_Universal.dmg' },
    'Clover-Ian/IYS-Archiver': { tag: 'v0.1', file: 'IYS-Archiver_v0.1_macOS_Arm64.dmg' },
  };

  function knownItem(repo) {
    const known = repo && KNOWN_ASSET[repo];
    if (!known) return null;
    return {
      file: known.file,
      tag: known.tag,
      size: 0,
      github: `https://github.com/${repo}/releases/download/${known.tag}/${known.file}`,
    };
  }

  async function refreshFromGitHub(host, app, repo, base) {
    const extra = await listVersionsOnce(repo);
    if (!extra.length) return;
    const baseTags = new Set(base.map((item) => item.tag));
    if (!extra.some((item) => !baseTags.has(item.tag))) return;
    build(host, app, mergeReleases(base, extra), repo);
  }

  document.querySelectorAll('[data-download]').forEach(async (host) => {
    const app = host.dataset.download;
    const repo = host.dataset.github;
    host.innerHTML = '<span class="dl-loading">Loading versions…</span>';

    const [manifest, feedItems] = await Promise.all([
      manifestPromise,
      fetchAppcastItems(host.dataset.appcast),
    ]);
    const packaged = sortReleases(mergeReleases(
      itemsFromManifest(manifest, app) ?? [],
      feedItems,
    ));
    if (packaged.length) {
      build(host, app, packaged, repo);
      refreshFromGitHub(host, app, repo, packaged);
      return;
    }

    const known = knownItem(repo);
    let fallbackTimer = 0;
    if (known) {
      // 网络慢或请求卡住时，先用已知版本把下载按钮显示出来
      fallbackTimer = window.setTimeout(() => {
        build(host, app, [known], repo);
      }, 1200);
    }
    try {
      const local = await listFromStorage(app).catch(() => []);
      const files = local.length ? local : await listVersions(repo);
      build(host, app, files, repo);
    } catch (error) {
      console.warn('[download] 读取版本失败：', error);

      // API 限流（403）时仍给出可用的下载按钮
      if (known) {
        build(host, app, [known], repo);
        return;
      }

      host.innerHTML = '';
      if (repo) {
        const fallback = document.createElement('a');
        fallback.className = 'dl-main';
        fallback.style.borderRadius = '999px';
        fallback.href = `https://github.com/${repo}/releases`;
        fallback.target = '_blank';
        fallback.rel = 'noopener noreferrer';
        fallback.textContent = 'Download on GitHub';
        host.append(fallback);
      }
    } finally {
      window.clearTimeout(fallbackTimer);
    }
  });
})();
