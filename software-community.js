(() => {
    'use strict';

    const TABLE = 'software_submissions';
    const BUCKET = 'software-submissions';
    const ICON_MAX = 2 * 1024 * 1024;
    const FILE_MAX = 50 * 1024 * 1024;
    const NAME_MAX = 60;
    const INTRO_MAX = 800;
    const LABEL_MAX = 24;
    const MAX_LABELS = 5;

    const ICON_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    const ICON_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.icns'];
    const ICON_MIME = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.gif': 'image/gif',
        '.icns': 'image/icns',
    };
    const ICNS_SIZES = {
        icp4: 16, icp5: 32, icp6: 64, ic07: 128, ic08: 256, ic09: 512, ic10: 1024,
        ic11: 32, ic12: 64, ic13: 256, ic14: 512, ic04: 16, ic05: 32,
    };
    const SOFTWARE_EXTENSIONS = [
        '.tar.gz', '.tgz', '.zip', '.dmg', '.pkg', '.exe', '.msi', '.apk',
        '.appimage', '.deb', '.rpm', '.7z', '.rar', '.gz', '.tar',
    ];
    const PRESET_LABELS = [
        'macOS', 'Windows', 'Linux', 'Web', 'iOS', 'Android',
        'Open source', 'Game', 'Tool', 'Productivity', 'Education', 'AI',
        'Design', 'Developer',
    ];
    const STATUS_LABELS = {
        pending: 'Waiting for review',
        approved: 'Published',
        rejected: 'Not published',
    };
    const PUBLIC_COLUMNS = 'id,owner_id,name,intro,tags,icon_path,download_path,download_name,download_size,repo_url,created_at,reviewed_at';
    const AVATAR_CACHE_VERSION = Date.now();

    let client = null;
    let currentUser = null;
    let selectedLabels = [];
    let submitting = false;
    let toastTimer = 0;
    let iconObjectURL = null;
    let reviewRows = [];
    let reviewFilter = 'pending';
    let shelfRows = [];
    let shelfRenderSeq = 0;
    const openShelfComments = new Set();
    const pendingStars = new Set();

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    function esc(value) {
        return String(value ?? '').replace(/[&<>"']/g, (character) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
        }[character]));
    }

    function uid() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
        return 'software-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
    }

    function waitForClient() {
        if (window.iysSupabase) {
            client = window.iysSupabase;
            return Promise.resolve(client);
        }
        return new Promise((resolve) => {
            let tries = 0;
            const timer = setInterval(() => {
                if (window.iysSupabase) {
                    clearInterval(timer);
                    client = window.iysSupabase;
                    resolve(client);
                } else if (++tries > 120) {
                    clearInterval(timer);
                    resolve(null);
                }
            }, 50);
        });
    }

    async function readSession() {
        if (!client) return null;
        try {
            let result = await client.auth.getSession();
            let session = result?.data?.session || null;
            if (!session) {
                await sleep(350);
                result = await client.auth.getSession();
                session = result?.data?.session || null;
            }
            currentUser = session?.user || null;
        } catch {
            currentUser = null;
        }
        return currentUser;
    }

    function missingTable(error) {
        const message = String(error?.message || '');
        return error?.code === 'PGRST205'
            || /software_submissions/i.test(message) && /(schema cache|not find|does not exist)/i.test(message);
    }

    function friendlyError(error, fallback) {
        const message = String(error?.message || '');
        if (missingTable(error)) return 'IYS Software Community is still being set up. Please try again soon.';
        if (/bucket not found/i.test(message)) return 'Uploads are not open yet. Please try again soon.';
        if (/exceeded the maximum allowed size|payload too large|entity too large/i.test(message)) {
            return 'This file is larger than the current upload limit. Try a smaller file, or host it on GitHub Releases and paste the link instead.';
        }
        if (error?.status === 401 || /JWT|not authenticated/i.test(message)) return 'Please sign in again and try once more.';
        if (/row-level security|permission denied/i.test(message)) return 'This action is not allowed for this account.';
        return message || fallback || 'Something went wrong. Please try again.';
    }

    function safeHttpUrl(value) {
        if (typeof value !== 'string' || !value.trim()) return null;
        try {
            const url = new URL(value.trim());
            return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
        } catch {
            return null;
        }
    }

    function formatDate(value) {
        if (!value) return '';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '';
        return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    }

    function formatBytes(value) {
        const bytes = Number(value);
        if (!Number.isFinite(bytes) || bytes < 0) return '';
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    function extensionOf(filename, extensions) {
        const lower = String(filename || '').toLowerCase();
        return extensions.find((extension) => lower.endsWith(extension)) || '';
    }

    /**
     * Browsers cannot show an .icns inside an <img>, so pull the largest
     * PNG/JPEG preview out of the ICNS container and use that as the icon.
     */
    async function convertIcnsToImage(file) {
        const buffer = await file.arrayBuffer();
        if (buffer.byteLength < 8) throw new Error('This ICNS file is too short.');
        const view = new DataView(buffer);
        const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
        if (magic !== 'icns') throw new Error('This file is not an ICNS icon.');
        const declared = view.getUint32(4, false);
        const total = Math.min(buffer.byteLength, declared || buffer.byteLength);
        const isPng = (bytes) => bytes.length >= 8
            && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
            && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
        const isJpeg = (bytes) => bytes.length >= 3
            && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
        let best = null;
        let offset = 8;
        while (offset + 8 <= total) {
            const type = String.fromCharCode(
                view.getUint8(offset), view.getUint8(offset + 1),
                view.getUint8(offset + 2), view.getUint8(offset + 3),
            );
            const length = view.getUint32(offset + 4, false);
            if (length < 8 || offset + length > buffer.byteLength) break;
            const bytes = new Uint8Array(buffer, offset + 8, length - 8);
            let ext = '';
            let mime = '';
            if (isPng(bytes)) { ext = '.png'; mime = 'image/png'; }
            else if (isJpeg(bytes)) { ext = '.jpg'; mime = 'image/jpeg'; }
            if (ext) {
                const dimension = ICNS_SIZES[type] || 0;
                if (!best || dimension > best.dimension
                    || (dimension === best.dimension && bytes.byteLength > best.bytes.byteLength)) {
                    best = { bytes, ext, mime, dimension };
                }
            }
            offset += length;
        }
        if (!best) throw new Error('This ICNS file has no PNG or JPEG preview.');
        const base = String(file.name || 'icon').replace(/\.icns$/i, '') || 'icon';
        const converted = new File([best.bytes], `${base}${best.ext}`, {
            type: best.mime,
            lastModified: Date.now(),
        });
        return { source: file, file: converted, ext: best.ext, type: best.mime };
    }

    function initialOf(name) {
        return String(name || '?').trim().charAt(0).toUpperCase() || '?';
    }

    function signInHref() {
        const here = location.pathname.split('/').pop() + location.search;
        return `IYS Account Sign In.html?next=${encodeURIComponent(here)}`;
    }

    function avatarUrlFor(userId) {
        if (!client || !userId) return null;
        try {
            const publicUrl = client.storage.from('avatars').getPublicUrl(`${userId}/avatar.jpg`).data?.publicUrl;
            return publicUrl ? `${publicUrl}?v=${AVATAR_CACHE_VERSION}` : null;
        } catch {
            return null;
        }
    }

    function avatarMarkup(userId, name, className = 'swc-author-avatar') {
        const url = avatarUrlFor(userId);
        return `<span class="${className}" aria-hidden="true">${esc(initialOf(name))}${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : ''}</span>`;
    }

    async function fetchUserNames(ids) {
        const names = new Map();
        const unique = [...new Set(ids.filter(Boolean))];
        for (let i = 0; i < unique.length; i += 400) {
            const { data, error } = await client.rpc('leaderboard_names', { p_ids: unique.slice(i, i + 400) });
            if (error) throw error;
            (data || []).forEach((row) => {
                if (row.user_id && row.name) names.set(row.user_id, row.name);
            });
        }
        return names;
    }

    function showToast(message, kind = 'info') {
        if (!document.body) return;
        let toast = $('.swc-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.className = 'swc-toast';
            toast.setAttribute('role', 'status');
            toast.setAttribute('aria-live', 'polite');
            document.body.append(toast);
        }
        toast.textContent = message;
        toast.dataset.kind = kind;
        toast.hidden = false;
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => { toast.hidden = true; }, 4600);
    }

    async function createDownloadUrl(path, name) {
        if (!client) throw new Error('The community service is unavailable.');
        const { data, error } = await client.storage
            .from(BUCKET)
            .createSignedUrl(path, 3600, { download: name || true });
        if (error) throw error;
        if (!data?.signedUrl) throw new Error('Could not prepare the download.');
        return data.signedUrl;
    }

    async function createIconUrls(rows) {
        return Promise.all(rows.map(async (row) => {
            let iconUrl = null;
            if (row.icon_path) {
                try {
                    const { data, error } = await client.storage
                        .from(BUCKET)
                        .createSignedUrl(row.icon_path, 3600);
                    if (!error) iconUrl = data?.signedUrl || null;
                } catch {
                    iconUrl = null;
                }
            }
            return { ...row, _iconUrl: iconUrl };
        }));
    }

    function iconMarkup(row, className, iconUrl = row._iconUrl) {
        if (iconUrl) {
            return `<img class="${className}" src="${esc(iconUrl)}" alt="" loading="lazy">`;
        }
        return `<span class="${className} ${className}--fallback" aria-hidden="true">${esc(initialOf(row.name))}</span>`;
    }

    function tagsMarkup(tags) {
        const list = Array.isArray(tags) ? tags : [];
        return list.slice(0, MAX_LABELS).filter(Boolean)
            .map((tag) => `<li class="swc-tag">${esc(tag)}</li>`)
            .join('');
    }

    function searchTextOf(row) {
        const tags = Array.isArray(row.tags) ? row.tags : [];
        return [row.name, row.intro, ...tags, row._author].filter(Boolean).join(' ').toLowerCase();
    }

    function cardMarkup(row) {
        const repo = safeHttpUrl(row.repo_url);
        const actions = [];
        if (row.download_path) {
            actions.push(`<button type="button" class="swc-button swc-button--primary" data-software-download="${esc(row.download_path)}" data-software-download-name="${esc(row.download_name || '')}">Download <span aria-hidden="true">↓</span></button>`);
        }
        if (repo) {
            actions.push(`<a class="swc-button swc-button--ghost" href="${esc(repo)}" target="_blank" rel="noopener noreferrer">Repository <span aria-hidden="true">↗</span></a>`);
        }
        const authorName = row._author || 'IYS member';
        const liked = Boolean(row._liked);
        const likes = Number(row._likes) || 0;
        const comments = Array.isArray(row._comments) ? row._comments : [];
        const commentItems = comments.map((comment) => `
            <div class="swc-comment">
                ${avatarMarkup(comment.authorId, comment.author, 'swc-comment-avatar')}
                <div class="swc-comment-main">
                    <div class="swc-comment-head">
                        <strong class="swc-comment-author">${esc(comment.author || 'IYS member')}</strong>
                        ${comment.createdAt ? `<span class="swc-comment-date">${esc(formatDate(comment.createdAt))}</span>` : ''}
                    </div>
                    <p class="swc-comment-text">${esc(comment.text || '')}</p>
                </div>
            </div>`).join('');
        const commentSummary = comments.length
            ? `${comments.length} comment${comments.length === 1 ? '' : 's'}`
            : (currentUser ? 'Add a comment' : 'Comments');
        const commentsOpen = openShelfComments.has(row.id) ? ' open' : '';
        const commentForm = currentUser
            ? `<form class="swc-comment-form" data-software-comment-form="${esc(row.id)}">
                    <input type="text" name="body" maxlength="400" placeholder="Write a comment…" required autocomplete="off" aria-label="Comment on ${esc(row.name || 'this software')}">
                    <button type="submit" class="swc-button">Post</button>
                </form>`
            : `<p class="swc-comment-signin"><a href="${esc(signInHref())}">Sign in</a> to comment.</p>`;
        return `
            <article class="swc-card" data-software-id="${esc(row.id)}" data-search="${esc(searchTextOf(row))}">
                <div class="swc-card-head">
                    ${iconMarkup(row, 'swc-card-icon')}
                    <div class="swc-card-heading">
                        <h3>${esc(row.name || 'Untitled software')}</h3>
                        <ul class="swc-tags">${tagsMarkup(row.tags)}</ul>
                    </div>
                </div>
                <div class="swc-card-byline">
                    <span class="swc-author">
                        ${avatarMarkup(row.owner_id, authorName)}
                        <span class="swc-author-copy">by <span class="swc-author-name">${esc(authorName)}</span></span>
                    </span>
                    <button type="button" class="swc-star${liked ? ' is-starred' : ''}" data-software-star="${esc(row.id)}" data-software-star-name="${esc(row.name || 'this software')}" aria-pressed="${liked}" aria-label="${liked ? 'Remove star from' : 'Star'} ${esc(row.name || 'this software')}" title="${liked ? 'Starred' : 'Star'}">
                        <span class="swc-star-glyph" aria-hidden="true">${liked ? '★' : '☆'}</span>
                        <span class="swc-star-count" data-star-count>${likes}</span>
                    </button>
                </div>
                <p class="swc-card-intro">${esc(row.intro || '')}</p>
                <button type="button" class="swc-more" data-card-more aria-expanded="false" hidden>Read more</button>
                ${actions.length ? `<div class="swc-actions">${actions.join('')}</div>` : ''}
                <details class="swc-comments" data-comments-for="${esc(row.id)}"${commentsOpen}>
                    <summary>
                        <span class="swc-comment-label">
                            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/></svg>
                            ${esc(commentSummary)}
                        </span>
                    </summary>
                    <div class="swc-comment-list">${commentItems}</div>
                    ${commentForm}
                </details>
            </article>`;
    }

    function updateCardExpanders(root = document) {
        root.querySelectorAll('#softwareShelf .swc-card').forEach((card) => {
            const intro = card.querySelector('.swc-card-intro');
            const button = card.querySelector('[data-card-more]');
            if (!intro || !button) return;
            if (intro.classList.contains('is-expanded')) {
                button.hidden = false;
                return;
            }
            button.hidden = intro.scrollHeight <= intro.clientHeight + 1;
        });
    }

    function bindShelfCommentDetails(root) {
        root.querySelectorAll('details[data-comments-for]').forEach((details) => {
            details.addEventListener('toggle', () => {
                const id = details.getAttribute('data-comments-for');
                if (!id) return;
                if (details.open) openShelfComments.add(id);
                else openShelfComments.delete(id);
            });
        });
    }

    function applyShelfSearch() {
        const shelf = $('#softwareShelf');
        const input = $('#swShelfSearch');
        const clear = $('#swShelfClear');
        const count = $('#swShelfCount');
        if (!shelf) return;
        const query = (input?.value || '').trim();
        if (clear) clear.hidden = !query;
        const cards = $$('.swc-card', shelf);
        if (!cards.length) return;
        const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
        let visible = 0;
        cards.forEach((card) => {
            const hay = card.dataset.search || '';
            const match = terms.every((term) => hay.includes(term));
            card.hidden = !match;
            if (match) visible += 1;
        });
        const empty = $('#swShelfNoMatches', shelf);
        if (empty) {
            empty.hidden = visible > 0;
            if (visible === 0) empty.textContent = `No published software matches “${query}”. Try a different word.`;
        }
        if (count) {
            if (!query) count.textContent = `${shelfRows.length} published`;
            else if (visible === 0) count.textContent = `No matches for “${query}”`;
            else count.textContent = `${visible} of ${shelfRows.length} matched “${query}”`;
        }
    }

    function initShelfSearch() {
        const input = $('#swShelfSearch');
        if (!input) return;
        const clear = $('#swShelfClear');
        input.addEventListener('input', applyShelfSearch);
        input.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape' || !input.value) return;
            event.preventDefault();
            input.value = '';
            applyShelfSearch();
        });
        if (clear) {
            clear.addEventListener('click', () => {
                input.value = '';
                applyShelfSearch();
                input.focus();
            });
        }
    }

    function paintShelfStar(button, row) {
        const liked = Boolean(row._liked);
        const name = button.getAttribute('data-software-star-name') || 'this software';
        button.classList.toggle('is-starred', liked);
        button.setAttribute('aria-pressed', String(liked));
        button.setAttribute('aria-label', `${liked ? 'Remove star from' : 'Star'} ${name}`);
        button.title = liked ? 'Starred' : 'Star';
        const glyph = button.querySelector('.swc-star-glyph');
        if (glyph) glyph.textContent = liked ? '★' : '☆';
        const count = button.querySelector('[data-star-count]');
        if (count) count.textContent = String(Number(row._likes) || 0);
    }

    async function handleShelfStar(button) {
        const id = button.getAttribute('data-software-star');
        const row = shelfRows.find((item) => item.id === id);
        if (!id || !row) return;
        if (!currentUser) {
            location.assign(signInHref());
            return;
        }
        if (pendingStars.has(id)) return;
        const wasLiked = Boolean(row._liked);
        const previousLikes = Number(row._likes) || 0;
        const nextLiked = !wasLiked;
        row._liked = nextLiked;
        row._likes = Math.max(0, previousLikes + (nextLiked ? 1 : -1));
        paintShelfStar(button, row);
        pendingStars.add(id);
        try {
            if (wasLiked) {
                const { error } = await client.from('software_likes')
                    .delete()
                    .eq('submission_id', id)
                    .eq('user_id', currentUser.id);
                if (error) throw error;
            } else {
                const { error } = await client.from('software_likes').insert({
                    submission_id: id,
                    user_id: currentUser.id,
                });
                if (error) throw error;
            }
        } catch (error) {
            row._liked = wasLiked;
            row._likes = previousLikes;
            paintShelfStar(button, row);
            showToast(friendlyError(error, 'Could not update the star.'), 'error');
        } finally {
            pendingStars.delete(id);
        }
    }

    async function handleShelfCommentSubmit(form) {
        const id = form.getAttribute('data-software-comment-form');
        const input = form.querySelector('input[name="body"]');
        const text = (input?.value || '').trim();
        if (!id || !text) return;
        if (!currentUser) {
            location.assign(signInHref());
            return;
        }
        const submit = form.querySelector('button[type="submit"]');
        if (submit) submit.disabled = true;
        try {
            const { error } = await client.from('software_comments').insert({
                submission_id: id,
                user_id: currentUser.id,
                body: text,
            });
            if (error) throw error;
            openShelfComments.add(id);
            await renderShelf();
            const nextInput = $(`#softwareShelf [data-software-comment-form="${id}"] input[name="body"]`);
            if (nextInput) nextInput.focus();
        } catch (error) {
            showToast(friendlyError(error, 'Could not post the comment.'), 'error');
            if (submit) submit.disabled = false;
        }
    }

    function miniMarkup(row) {
        const tags = (Array.isArray(row.tags) ? row.tags : []).slice(0, 2).map((tag) => esc(tag)).join(' · ');
        return `
            <a class="swc-mini" href="IYS Software Community.html#shelf">
                ${iconMarkup(row, 'swc-mini-icon')}
                <span class="swc-mini-copy">
                    <span class="swc-mini-name">${esc(row.name || 'Untitled software')}</span>
                    <span class="swc-mini-tags">${tags}</span>
                </span>
            </a>`;
    }

    function mineMarkup(row) {
        const status = row.status || 'pending';
        const label = STATUS_LABELS[status] || status;
        const meta = row.reviewed_at
            ? `Reviewed ${formatDate(row.reviewed_at)}`
            : `Submitted ${formatDate(row.created_at)}`;
        return `
            <div class="swc-mine">
                ${iconMarkup(row, 'swc-mine-icon')}
                <span class="swc-mine-copy">
                    <span class="swc-mine-name">${esc(row.name || 'Untitled software')}</span>
                    <span class="swc-mine-meta">${esc(meta)}</span>
                </span>
                <span class="swc-status swc-status--${esc(status)}">${esc(label)}</span>
            </div>`;
    }

    async function fetchPublished(limit) {
        const { data, error } = await client
            .from(TABLE)
            .select(PUBLIC_COLUMNS)
            .eq('status', 'approved')
            .order('reviewed_at', { ascending: false, nullsFirst: false })
            .order('created_at', { ascending: false })
            .limit(limit);
        if (error) throw error;
        return Array.isArray(data) ? data : [];
    }

    async function decorateShelfRows(rows) {
        if (!Array.isArray(rows) || !rows.length) return [];
        const ids = rows.map((row) => row.id);
        let likes = [];
        let comments = [];
        try {
            const { data, error } = await client.from('software_likes')
                .select('submission_id,user_id')
                .in('submission_id', ids)
                .limit(5000);
            if (error) throw error;
            likes = Array.isArray(data) ? data : [];
        } catch (error) {
            console.warn('[software community] likes', error);
        }
        try {
            const { data, error } = await client.from('software_comments')
                .select('id,submission_id,user_id,body,created_at')
                .in('submission_id', ids)
                .order('created_at', { ascending: true })
                .limit(5000);
            if (error) throw error;
            comments = Array.isArray(data) ? data : [];
        } catch (error) {
            console.warn('[software community] comments', error);
        }
        const names = new Map();
        try {
            const found = await fetchUserNames([
                ...rows.map((row) => row.owner_id),
                ...comments.map((comment) => comment.user_id),
            ]);
            found.forEach((value, key) => names.set(key, value));
        } catch (error) {
            console.warn('[software community] author names', error);
        }
        if (currentUser) {
            const display = currentUser.user_metadata?.display_name || currentUser.user_metadata?.name || currentUser.email || 'You';
            if (!names.has(currentUser.id)) names.set(currentUser.id, display);
        }
        const likesBy = new Map();
        likes.forEach((like) => {
            if (!likesBy.has(like.submission_id)) likesBy.set(like.submission_id, []);
            likesBy.get(like.submission_id).push(like.user_id);
        });
        const commentsBy = new Map();
        comments.forEach((comment) => {
            if (!commentsBy.has(comment.submission_id)) commentsBy.set(comment.submission_id, []);
            commentsBy.get(comment.submission_id).push({
                id: comment.id,
                authorId: comment.user_id,
                author: names.get(comment.user_id) || (currentUser && comment.user_id === currentUser.id ? 'You' : 'IYS member'),
                text: comment.body || '',
                createdAt: comment.created_at || '',
            });
        });
        return rows.map((row) => {
            const rowLikes = likesBy.get(row.id) || [];
            return {
                ...row,
                _author: names.get(row.owner_id) || (currentUser && row.owner_id === currentUser.id ? 'You' : 'IYS member'),
                _likes: rowLikes.length,
                _liked: Boolean(currentUser && rowLikes.includes(currentUser.id)),
                _comments: commentsBy.get(row.id) || [],
            };
        });
    }

    async function tableReady() {
        const { error } = await client.from(TABLE).select('id').limit(1);
        if (error) throw error;
    }

    async function renderPromoPreview() {
        const preview = document.querySelector('[data-software-shelf-preview]');
        if (!preview) return;
        if (!client) {
            preview.innerHTML = '<p class="swc-promo-empty">IYS Software Community is opening soon.</p>';
            return;
        }
        const limit = Math.max(1, Number(preview.getAttribute('data-limit')) || 3);
        try {
            let rows = await fetchPublished(limit);
            if (!rows.length) {
                preview.innerHTML = '<p class="swc-promo-empty">IYS Software Community is open. Be the first to share your software.</p>';
                return;
            }
            rows = await createIconUrls(rows);
            preview.innerHTML = rows.map(miniMarkup).join('');
        } catch (error) {
            console.warn('[software community] preview', error);
            preview.innerHTML = '<p class="swc-promo-empty">IYS Software Community is opening soon.</p>';
        }
    }

    async function renderShelf() {
        const shelf = $('#softwareShelf');
        if (!shelf) return;
        const count = $('#swShelfCount');
        const clear = $('#swShelfClear');
        const seq = ++shelfRenderSeq;
        shelfRows = [];
        if (!client) {
            shelf.innerHTML = '<p class="swc-empty">The community service is unavailable right now. Please try again later.</p>';
            if (count) count.textContent = '';
            return;
        }
        shelf.innerHTML = '<p class="swc-loading">Loading community software…</p>';
        if (count) count.textContent = '';
        try {
            let rows = await fetchPublished(60);
            if (seq !== shelfRenderSeq) return;
            if (!rows.length) {
                shelf.innerHTML = '<p class="swc-empty">No community software has been published yet. Check back soon.</p>';
                if (clear) clear.hidden = true;
                if (count) count.textContent = 'Nothing published yet';
                return;
            }
            rows = await createIconUrls(rows);
            rows = await decorateShelfRows(rows);
            if (seq !== shelfRenderSeq) return;
            shelfRows = rows;
            shelf.innerHTML = rows.map(cardMarkup).join('') + '<p class="swc-empty" id="swShelfNoMatches" hidden></p>';
            updateCardExpanders(shelf);
            bindShelfCommentDetails(shelf);
            applyShelfSearch();
        } catch (error) {
            if (seq !== shelfRenderSeq) return;
            console.warn('[software community] shelf', error);
            shelfRows = [];
            if (count) count.textContent = '';
            shelf.innerHTML = missingTable(error)
                ? '<p class="swc-empty">IYS Software Community is being set up. Check back soon.</p>'
                : '<p class="swc-empty">Could not load community software right now. Please try again later.</p>';
        }
    }

    async function refreshMine() {
        const section = $('#my-submissions');
        const list = $('#softwareMine');
        if (!section || !list) return;
        if (!currentUser) {
            section.hidden = true;
            list.innerHTML = '';
            return;
        }
        section.hidden = false;
        list.innerHTML = '<p class="swc-empty">Loading your submissions…</p>';
        try {
            const { data, error } = await client
                .from(TABLE)
                .select('id,name,status,icon_path,created_at,reviewed_at')
                .eq('owner_id', currentUser.id)
                .order('created_at', { ascending: false })
                .limit(100);
            if (error) throw error;
            let rows = Array.isArray(data) ? data : [];
            if (!rows.length) {
                list.innerHTML = '<p class="swc-empty">You have not submitted anything yet.</p>';
                return;
            }
            rows = await createIconUrls(rows);
            list.innerHTML = rows.map(mineMarkup).join('');
        } catch (error) {
            console.warn('[software community] mine', error);
            list.innerHTML = `<p class="swc-empty">${esc(friendlyError(error, 'Could not load your submissions.'))}</p>`;
        }
    }

    async function updateAdminLink() {
        const link = $('#swAdminLink');
        if (!link) return;
        if (!currentUser) {
            link.hidden = true;
            return;
        }
        try {
            const { data, error } = await client.rpc('is_admin', { p_uid: currentUser.id });
            if (error) throw error;
            link.hidden = data !== true;
        } catch {
            link.hidden = true;
        }
    }

    async function applyAuthState() {
        const gate = $('#swSignInGate');
        const form = $('#softwareForm');
        const loading = $('#swAuthLoading');
        if (loading) loading.hidden = true;
        if (gate) gate.hidden = Boolean(currentUser);
        if (form) form.hidden = !currentUser;
        await refreshMine();
        await updateAdminLink();
    }

    function renderLabelUI() {
        const presets = $('#swPresets');
        if (!presets) return;
        const selectedWrap = $('#swSelectedLabels');
        const labelCount = $('#swLabelCount');
        presets.innerHTML = PRESET_LABELS.map((label) => {
            const selected = selectedLabels.some((choice) => choice.toLowerCase() === label.toLowerCase());
            return `<button type="button" class="swc-chip${selected ? ' is-selected' : ''}" data-preset-label="${esc(label)}" aria-pressed="${selected}">${esc(label)}</button>`;
        }).join('');
        if (selectedWrap) {
            selectedWrap.innerHTML = selectedLabels.map((label) => (
                `<button type="button" class="swc-chip is-selected" data-remove-label="${esc(label)}" aria-label="Remove ${esc(label)}">${esc(label)} <span aria-hidden="true">×</span></button>`
            )).join('');
        }
        if (labelCount) {
            labelCount.textContent = `Selected ${selectedLabels.length}/${MAX_LABELS}. Choose 1–5 labels; use the list or add your own.`;
        }
    }

    function addLabel(raw) {
        const label = String(raw || '').trim().replace(/\s+/g, ' ');
        if (!label) return;
        if (label.length > LABEL_MAX) {
            showToast(`Labels can be up to ${LABEL_MAX} characters.`, 'error');
            return;
        }
        if (selectedLabels.some((choice) => choice.toLowerCase() === label.toLowerCase())) {
            showToast('That label is already selected.', 'info');
            return;
        }
        if (selectedLabels.length >= MAX_LABELS) {
            showToast(`You can choose up to ${MAX_LABELS} labels.`, 'error');
            return;
        }
        selectedLabels.push(label);
        renderLabelUI();
    }

    function initLabelPicker() {
        const presets = $('#swPresets');
        if (!presets) return;
        const selectedWrap = $('#swSelectedLabels');
        const customInput = $('#swCustomLabel');
        const addButton = $('#swAddLabel');
        presets.addEventListener('click', (event) => {
            const button = event.target.closest('[data-preset-label]');
            if (!button) return;
            const label = button.getAttribute('data-preset-label');
            if (!label) return;
            const index = selectedLabels.findIndex((choice) => choice.toLowerCase() === label.toLowerCase());
            if (index >= 0) {
                selectedLabels.splice(index, 1);
                renderLabelUI();
            } else {
                addLabel(label);
            }
        });
        if (selectedWrap) {
            selectedWrap.addEventListener('click', (event) => {
                const button = event.target.closest('[data-remove-label]');
                if (!button) return;
                const label = String(button.getAttribute('data-remove-label') || '').toLowerCase();
                selectedLabels = selectedLabels.filter((choice) => choice.toLowerCase() !== label);
                renderLabelUI();
            });
        }
        if (addButton && customInput) {
            addButton.addEventListener('click', () => {
                addLabel(customInput.value);
                customInput.value = '';
                customInput.focus();
            });
            customInput.addEventListener('keydown', (event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                addLabel(customInput.value);
                customInput.value = '';
            });
        }
        renderLabelUI();
    }

    function initForm() {
        const form = $('#softwareForm');
        if (!form) return;
        const message = $('#swFormMessage');
        const iconInput = $('#swIcon');
        const iconPreview = $('#swIconPreview');
        const nameInput = $('#swName');
        const nameCount = $('#swNameCount');
        const introInput = $('#swIntro');
        const introCount = $('#swIntroCount');
        const repoInput = $('#swRepo');
        const fileInput = $('#swFile');
        const fileHint = $('#swFileName');
        const submitButton = $('#swSubmit');
        const fields = [iconInput, nameInput, introInput, repoInput, fileInput].filter(Boolean);
        let iconPrepared = null;

        const setMessage = (text, kind = '') => {
            if (!message) return;
            message.textContent = text;
            if (kind) message.dataset.kind = kind;
            else delete message.dataset.kind;
        };
        const clearInvalid = () => {
            fields.forEach((field) => field.classList.remove('is-invalid'));
        };
        const fail = (text, field) => {
            setMessage(text, 'error');
            if (field) {
                field.classList.add('is-invalid');
                field.focus();
            }
        };
        const updateIntroCount = () => {
            if (introCount && introInput) introCount.textContent = String(introInput.value.length);
        };
        const updateNameCount = () => {
            if (nameCount && nameInput) nameCount.textContent = `${nameInput.value.length}/${NAME_MAX}`;
        };
        const clearIconPreview = () => {
            iconPrepared = null;
            if (iconObjectURL) {
                URL.revokeObjectURL(iconObjectURL);
                iconObjectURL = null;
            }
            if (iconPreview) iconPreview.textContent = 'Icon preview';
        };

        fields.forEach((field) => {
            field.addEventListener('input', () => {
                field.classList.remove('is-invalid');
                if (message && message.dataset.kind === 'error') setMessage('');
            });
        });

        if (iconInput && iconPreview) {
            iconInput.addEventListener('change', async () => {
                clearIconPreview();
                iconInput.classList.remove('is-invalid');
                if (message && message.dataset.kind === 'error') setMessage('');
                const file = iconInput.files && iconInput.files[0];
                if (!file) return;
                const ext = extensionOf(file.name, ICON_EXTENSIONS);
                if (ext === '.icns') {
                    iconPreview.textContent = 'Reading ICNS…';
                    try {
                        const converted = await convertIcnsToImage(file);
                        if (!iconInput.files || iconInput.files[0] !== file) return;
                        iconPrepared = converted;
                        iconObjectURL = URL.createObjectURL(converted.file);
                        const image = new Image();
                        image.src = iconObjectURL;
                        image.alt = '';
                        iconPreview.replaceChildren(image);
                    } catch {
                        if (!iconInput.files || iconInput.files[0] !== file) return;
                        iconPreview.textContent = 'Could not read ICNS';
                        fail('That ICNS file could not be read. Choose a different icon or a PNG.', iconInput);
                    }
                    return;
                }
                if (!String(file.type).startsWith('image/')) {
                    iconPreview.textContent = 'Not an image';
                    return;
                }
                iconObjectURL = URL.createObjectURL(file);
                const image = new Image();
                image.src = iconObjectURL;
                image.alt = '';
                iconPreview.replaceChildren(image);
            });
        }

        if (fileInput && fileHint) {
            fileInput.addEventListener('change', () => {
                const file = fileInput.files && fileInput.files[0];
                fileHint.textContent = file
                    ? `${file.name} · ${formatBytes(file.size)}`
                    : 'No file selected.';
            });
        }
        if (introInput) introInput.addEventListener('input', updateIntroCount);
        if (nameInput) nameInput.addEventListener('input', updateNameCount);

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            if (submitting) return;
            if (!currentUser) {
                setMessage('Sign in to submit your software.', 'error');
                return;
            }
            clearInvalid();

            const iconFile = iconInput?.files?.[0] || null;
            const softwareFile = fileInput?.files?.[0] || null;
            const name = nameInput?.value.trim() || '';
            const intro = introInput?.value.trim() || '';
            const labels = selectedLabels.slice();
            const rawRepo = repoInput?.value.trim() || '';

            if (!iconFile) {
                fail('Choose an icon for your software.', iconInput);
                return;
            }
            if (iconFile.size > ICON_MAX) {
                fail(`The icon is too large. Choose an image under ${formatBytes(ICON_MAX)}.`, iconInput);
                return;
            }
            const sourceIconExt = extensionOf(iconFile.name, ICON_EXTENSIONS);
            const isIcns = sourceIconExt === '.icns';
            if (!sourceIconExt || (!isIcns && iconFile.type && !ICON_TYPES.includes(iconFile.type))) {
                fail('The icon must be a PNG, JPG, WebP, GIF or ICNS image.', iconInput);
                return;
            }
            if (!name) {
                fail('Give your software a name.', nameInput);
                return;
            }
            if (name.length > NAME_MAX) {
                fail(`The name can be up to ${NAME_MAX} characters.`, nameInput);
                return;
            }
            if (!labels.length) {
                fail('Choose at least one label.', customLabelInput());
                return;
            }
            if (!intro) {
                fail('Write a short introduction.', introInput);
                return;
            }
            if (intro.length > INTRO_MAX) {
                fail(`The introduction can be up to ${INTRO_MAX} characters.`, introInput);
                return;
            }
            let fileExt = '';
            if (softwareFile) {
                if (softwareFile.size > FILE_MAX) {
                    fail(`The software file is too large. The limit is ${formatBytes(FILE_MAX)}. Host bigger files on GitHub Releases and paste the link above.`, fileInput);
                    return;
                }
                fileExt = extensionOf(softwareFile.name, SOFTWARE_EXTENSIONS);
                if (!fileExt) {
                    fail('Choose a ZIP, DMG, PKG, EXE, MSI, APK, 7z, RAR or similar installer/archive.', fileInput);
                    return;
                }
            }
            let repoUrl = null;
            if (rawRepo) {
                let candidate = rawRepo;
                if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) candidate = `https://${candidate}`;
                try {
                    const parsed = new URL(candidate);
                    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('scheme');
                    repoUrl = parsed.href;
                } catch {
                    fail('Enter a valid http(s) link, or leave the repository field blank.', repoInput);
                    return;
                }
            }

            let uploadIcon = iconFile;
            let uploadIconExt = sourceIconExt;
            let uploadIconType = iconFile.type || ICON_MIME[sourceIconExt] || 'application/octet-stream';
            if (isIcns) {
                try {
                    const prepared = iconPrepared && iconPrepared.source === iconFile
                        ? iconPrepared
                        : await convertIcnsToImage(iconFile);
                    uploadIcon = prepared.file;
                    uploadIconExt = prepared.ext;
                    uploadIconType = prepared.type;
                } catch {
                    fail('That ICNS file could not be read. Choose a different icon or a PNG.', iconInput);
                    return;
                }
                if (uploadIcon.size > ICON_MAX) {
                    fail(`The icon is too large. Choose an image under ${formatBytes(ICON_MAX)}.`, iconInput);
                    return;
                }
            }

            submitting = true;
            const previousLabel = submitButton?.textContent;
            if (submitButton) {
                submitButton.disabled = true;
                submitButton.textContent = 'Submitting…';
            }
            setMessage('Uploading your icon…', 'info');
            const id = uid();
            const iconPath = `${currentUser.id}/${id}/icon${uploadIconExt}`;
            let downloadPath = null;
            try {
                const iconUpload = await client.storage.from(BUCKET).upload(iconPath, uploadIcon, {
                    upsert: false,
                    cacheControl: '3600',
                    contentType: uploadIconType,
                });
                if (iconUpload.error) throw iconUpload.error;

                if (softwareFile) {
                    setMessage('Uploading your software file…', 'info');
                    downloadPath = `${currentUser.id}/${id}/download${fileExt}`;
                    const fileUpload = await client.storage.from(BUCKET).upload(downloadPath, softwareFile, {
                        upsert: false,
                        cacheControl: '3600',
                        contentType: softwareFile.type || 'application/octet-stream',
                    });
                    if (fileUpload.error) throw fileUpload.error;
                }

                setMessage('Saving your submission…', 'info');
                const inserted = await client.from(TABLE).insert({
                    id,
                    owner_id: currentUser.id,
                    name,
                    intro,
                    tags: labels,
                    icon_path: iconPath,
                    download_path: downloadPath,
                    download_name: softwareFile ? softwareFile.name : null,
                    download_size: softwareFile ? softwareFile.size : null,
                    repo_url: repoUrl,
                    status: 'pending',
                });
                if (inserted.error) throw inserted.error;

                form.reset();
                selectedLabels = [];
                renderLabelUI();
                clearIconPreview();
                if (fileHint) fileHint.textContent = 'No file selected.';
                updateIntroCount();
                updateNameCount();
                setMessage('Submitted for review. It will appear here after IYS has tested it.', 'ok');
                await refreshMine();
            } catch (error) {
                console.warn('[software community] submit', error);
                const cleanup = [iconPath, downloadPath].filter(Boolean);
                if (cleanup.length) {
                    try { await client.storage.from(BUCKET).remove(cleanup); } catch { /* ignore cleanup */ }
                }
                setMessage(friendlyError(error, 'Could not submit your software.'), 'error');
            } finally {
                submitting = false;
                if (submitButton) {
                    submitButton.disabled = false;
                    submitButton.textContent = previousLabel || 'Submit for review';
                }
            }
        });

        updateIntroCount();
        updateNameCount();
    }

    function customLabelInput() {
        return $('#swCustomLabel');
    }

    function initSubmitDrawer() {
        const toggle = $('#swSubmitToggle');
        const panel = $('#submit');
        if (!toggle || !panel) return;
        const setOpen = (open) => {
            panel.hidden = !open;
            toggle.setAttribute('aria-expanded', String(open));
        };
        toggle.addEventListener('click', () => setOpen(panel.hidden));
        const openFromHash = () => {
            if (location.hash !== '#submit') return;
            setOpen(true);
            window.setTimeout(() => panel.scrollIntoView({ block: 'start', behavior: 'smooth' }), 40);
        };
        openFromHash();
        window.addEventListener('hashchange', openFromHash);
    }

    function initCommunityPage() {
        initSubmitDrawer();
        initLabelPicker();
        initForm();
        initShelfSearch();
        updateAdminLink();
        const shelf = $('#softwareShelf');
        if (shelf) {
            shelf.addEventListener('error', (event) => {
                const img = event.target;
                if (img instanceof HTMLImageElement && img.closest('.swc-author-avatar, .swc-comment-avatar')) img.remove();
            }, true);
        }
        (async () => {
            await readSession();
            await renderShelf();
            try {
                await tableReady();
            } catch {
                const loading = $('#swAuthLoading');
                if (loading) loading.hidden = true;
                const notice = $('#swSetupNotice');
                if (notice) notice.hidden = false;
                return;
            }
            await applyAuthState();
            try {
                client.auth.onAuthStateChange(async (_event, session) => {
                    const nextUser = session?.user || null;
                    const changed = (nextUser?.id || null) !== (currentUser?.id || null);
                    currentUser = nextUser;
                    await applyAuthState();
                    if (changed) await renderShelf();
                });
            } catch { /* the account menu still works without this */ }
        })();
    }

    function reviewFilterCounts() {
        const counts = { pending: 0, approved: 0, rejected: 0, all: reviewRows.length };
        for (const row of reviewRows) {
            if (counts[row.status] != null) counts[row.status] += 1;
        }
        return counts;
    }

    function updateReviewCounts() {
        const counts = reviewFilterCounts();
        const nodes = $$('[data-review-count]');
        nodes.forEach((node) => {
            const name = node.getAttribute('data-review-count');
            if (counts[name] != null) node.textContent = String(counts[name]);
        });
    }

    function sortedReviewRows() {
        const order = { pending: 0, approved: 1, rejected: 2 };
        return reviewRows.slice().sort((a, b) => {
            const statusDelta = (order[a.status] ?? 9) - (order[b.status] ?? 9);
            if (statusDelta) return statusDelta;
            return new Date(b.created_at || 0) - new Date(a.created_at || 0);
        });
    }

    function reviewCardMarkup(row) {
        const status = row.status || 'pending';
        const label = STATUS_LABELS[status] || status;
        const repo = safeHttpUrl(row.repo_url);
        const actions = [];
        if (status !== 'approved') {
            actions.push(`<button type="button" class="swc-button swc-button--approve" data-review-action="approve" data-review-id="${esc(row.id)}">Approve</button>`);
        }
        if (status !== 'rejected') {
            actions.push(`<button type="button" class="swc-button swc-button--danger" data-review-action="reject" data-review-id="${esc(row.id)}">${status === 'approved' ? 'Unpublish' : 'Reject'}</button>`);
        }
        const fileMeta = row.download_name
            ? `${esc(row.download_name)}${row.download_size ? ` · ${esc(formatBytes(row.download_size))}` : ''}`
            : 'No software file';
        return `
            <article class="swc-review-card" data-review-card="${esc(row.id)}">
                <div class="swc-card-head">
                    ${iconMarkup(row, 'swc-card-icon')}
                    <div class="swc-card-heading">
                        <h3>${esc(row.name || 'Untitled software')}</h3>
                        <ul class="swc-tags">${tagsMarkup(row.tags)}</ul>
                    </div>
                </div>
                <p class="swc-card-intro">${esc(row.intro || '')}</p>
                <div class="swc-review-meta">
                    <span class="swc-status swc-status--${esc(status)}">${esc(label)}</span>
                    <span>Submitted ${esc(formatDate(row.created_at))}</span>
                    <span>${fileMeta}</span>
                </div>
                <div class="swc-review-actions">
                    ${row.download_path ? `<button type="button" class="swc-button" data-software-download="${esc(row.download_path)}" data-software-download-name="${esc(row.download_name || '')}">Download to test</button>` : ''}
                    ${repo ? `<a class="swc-button swc-button--ghost" href="${esc(repo)}" target="_blank" rel="noopener noreferrer">Repository <span aria-hidden="true">↗</span></a>` : ''}
                    ${actions.join('')}
                    <p class="swc-message" data-review-message="${esc(row.id)}"></p>
                </div>
            </article>`;
    }

    function renderReviewList() {
        const list = $('#swReviewList');
        if (!list) return;
        let rows = sortedReviewRows();
        if (reviewFilter !== 'all') rows = rows.filter((row) => row.status === reviewFilter);
        if (!rows.length) {
            const messages = {
                pending: 'Nothing waiting for review right now.',
                approved: 'Nothing has been published yet.',
                rejected: 'No rejected submissions.',
                all: 'No one has submitted software yet.',
            };
            list.innerHTML = `<p class="swc-review-empty">${messages[reviewFilter] || messages.all}</p>`;
            return;
        }
        list.innerHTML = rows.map(reviewCardMarkup).join('');
    }

    function setReviewMessage(id, text, kind = '') {
        const node = document.querySelector(`[data-review-message="${CSS.escape(id)}"]`);
        if (!node) return;
        node.textContent = text;
        if (kind) node.dataset.kind = kind;
        else delete node.dataset.kind;
    }

    async function loadReviewRows() {
        const list = $('#swReviewList');
        if (!list) return;
        list.innerHTML = '<p class="swc-review-empty">Loading submissions…</p>';
        try {
            const { data, error } = await client
                .from(TABLE)
                .select(`${PUBLIC_COLUMNS},owner_id,status`)
                .order('created_at', { ascending: false })
                .limit(500);
            if (error) throw error;
            let rows = Array.isArray(data) ? data : [];
            rows = await createIconUrls(rows);
            reviewRows = rows;
            updateReviewCounts();
            renderReviewList();
        } catch (error) {
            console.warn('[software review] load', error);
            list.innerHTML = `<p class="swc-review-empty">${esc(friendlyError(error, 'Could not load submissions.'))}</p>`;
        }
    }

    async function initReviewPage() {
        const app = $('#swReviewApp');
        if (!app) return;
        const loading = $('#swReviewLoading');
        const gate = $('#swReviewGate');
        const denied = $('#swReviewDenied');
        const panel = $('#swReviewPanel');
        const list = $('#swReviewList');
        if (loading) loading.hidden = true;
        const show = (which) => {
            if (gate) gate.hidden = which !== 'gate';
            if (denied) denied.hidden = which !== 'denied';
            if (panel) panel.hidden = which !== 'panel';
        };
        const user = await readSession();
        if (!user) {
            show('gate');
            return;
        }
        let admin = false;
        try {
            const { data, error } = await client.rpc('is_admin', { p_uid: user.id });
            if (error) throw error;
            admin = data === true;
        } catch (error) {
            console.warn('[software review] admin check', error);
        }
        if (!admin) {
            show('denied');
            return;
        }
        show('panel');
        await loadReviewRows();

        const filters = $('.swc-review-filters');
        if (filters) {
            filters.addEventListener('click', (event) => {
                const button = event.target.closest('[data-review-filter]');
                if (!button) return;
                reviewFilter = button.getAttribute('data-review-filter') || 'pending';
                $$('[data-review-filter]', filters).forEach((item) => {
                    item.classList.toggle('is-active', item === button);
                    item.setAttribute('aria-pressed', String(item === button));
                });
                renderReviewList();
            });
        }
        if (list) {
            list.addEventListener('click', async (event) => {
                const button = event.target.closest('[data-review-action]');
                if (!button) return;
                const id = button.getAttribute('data-review-id');
                const action = button.getAttribute('data-review-action');
                if (!id || !action) return;
                const row = reviewRows.find((item) => item.id === id);
                if (!row) return;
                if (action === 'reject') {
                    const question = row.status === 'approved'
                        ? 'Remove this software from the public listing?'
                        : 'Reject this submission?';
                    if (!window.confirm(question)) return;
                }
                const card = document.querySelector(`[data-review-card="${CSS.escape(id)}"]`);
                const buttons = card ? $$('button', card) : [];
                buttons.forEach((item) => { item.disabled = true; });
                setReviewMessage(id, 'Saving…', 'info');
                const nextStatus = action === 'approve' ? 'approved' : 'rejected';
                try {
                    const reviewedAt = new Date().toISOString();
                    const { error } = await client.from(TABLE).update({
                        status: nextStatus,
                        reviewed_at: reviewedAt,
                    }).eq('id', id);
                    if (error) throw error;
                    reviewRows = reviewRows.map((item) => (
                        item.id === id ? { ...item, status: nextStatus, reviewed_at: reviewedAt } : item
                    ));
                    updateReviewCounts();
                    renderReviewList();
                    showToast(nextStatus === 'approved' ? 'Published in IYS Software Community.' : 'Removed from the public listing.', 'info');
                } catch (error) {
                    console.warn('[software review] update', error);
                    setReviewMessage(id, friendlyError(error, 'Could not update this submission.'), 'error');
                    buttons.forEach((item) => { item.disabled = false; });
                }
            });
        }
    }

    function handleNoClient() {
        const shelf = $('#softwareShelf');
        if (shelf) shelf.innerHTML = '<p class="swc-empty">The community service is unavailable right now. Please try again later.</p>';
        const preview = document.querySelector('[data-software-shelf-preview]');
        if (preview) preview.innerHTML = '<p class="swc-promo-empty">IYS Software Community is opening soon.</p>';
        const loading = $('#swAuthLoading');
        if (loading) {
            loading.hidden = false;
            loading.textContent = 'The community service is unavailable right now.';
        }
        const reviewLoading = $('#swReviewLoading');
        if (reviewLoading) reviewLoading.textContent = 'The community service is unavailable right now.';
    }

    async function init() {
        const preview = document.querySelector('[data-software-shelf-preview]');
        const community = Boolean($('#softwareShelf') || $('#softwareForm'));
        const review = Boolean($('#swReviewApp'));
        if (!preview && !community && !review) return;

        await waitForClient();
        if (!client) {
            handleNoClient();
            return;
        }

        document.addEventListener('click', (event) => {
            const button = event.target.closest('[data-software-download]');
            if (!button) return;
            event.preventDefault();
            const path = button.getAttribute('data-software-download');
            const name = button.getAttribute('data-software-download-name') || '';
            if (!path || button.disabled) return;
            const previous = button.textContent;
            button.disabled = true;
            button.textContent = 'Preparing…';
            createDownloadUrl(path, name).then((url) => {
                const link = document.createElement('a');
                link.href = url;
                link.download = name || '';
                link.rel = 'noopener';
                document.body.append(link);
                link.click();
                link.remove();
            }).catch((error) => {
                showToast(friendlyError(error, 'Could not prepare the download.'), 'error');
            }).finally(() => {
                button.disabled = false;
                button.textContent = previous;
            });
        });

        document.addEventListener('click', (event) => {
            const button = event.target.closest('[data-card-more]');
            if (!button) return;
            const card = button.closest('.swc-card');
            const intro = card?.querySelector('.swc-card-intro');
            if (!intro) return;
            const expanded = !intro.classList.contains('is-expanded');
            intro.classList.toggle('is-expanded', expanded);
            button.setAttribute('aria-expanded', String(expanded));
            button.textContent = expanded ? 'Show less' : 'Read more';
        });

        document.addEventListener('click', (event) => {
            const button = event.target?.closest?.('[data-software-star]');
            if (!button) return;
            event.preventDefault();
            handleShelfStar(button);
        });

        document.addEventListener('submit', (event) => {
            const form = event.target?.closest?.('[data-software-comment-form]');
            if (!form) return;
            event.preventDefault();
            handleShelfCommentSubmit(form);
        });

        let resizeTimer = 0;
        window.addEventListener('resize', () => {
            window.clearTimeout(resizeTimer);
            resizeTimer = window.setTimeout(() => updateCardExpanders(), 150);
        });

        if (preview) renderPromoPreview();
        if (community) initCommunityPage();
        if (review) initReviewPage();
    }

    init();
})();
