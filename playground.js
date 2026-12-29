/* IYS Playground — five tiny desk games. No dependencies. */
(() => {
    'use strict';

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
    const abs = Math.abs;
    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
    const rand = (min, max) => min + Math.random() * (max - min);
    const pick = (items) => items[Math.floor(Math.random() * items.length)];
    const pad = (n) => String(n).padStart(2, '0');
    const fonts = {
        round: '"Arial Rounded MT Bold", "Avenir Next", Arial, sans-serif',
        type: '"American Typewriter", "Chalkboard", Georgia, serif',
    };

    const store = {
        get(key) {
            try { return localStorage.getItem(key); } catch { return null; }
        },
        set(key, value) {
            try { localStorage.setItem(key, value); } catch { /* file:// or private mode */ }
        },
    };
    const bestStore = {
        read(id) { return Number(store.get('iys.playground.best.' + id)) || 0; },
        write(id, value) { store.set('iys.playground.best.' + id, String(value)); },
    };

    const MEMBER_LABELS = { vip: 'VIP', svip: 'SVIP', iysvip: 'IYSVIP' };
    const AVATAR_COLORS = ['#6554d9', '#0a84ff', '#2fa36b', '#e0453f', '#c2410c', '#0891b2', '#7c3aed', '#be185d'];

    function normalizeGameProfile(profile) {
        const source = profile && typeof profile === 'object' ? profile : {};
        const tier = String(source.tier || '').toLowerCase();
        let avatar = '';
        const rawAvatar = String(source.avatar || '').trim();
        if (rawAvatar) {
            try {
                const url = new URL(rawAvatar, location.href);
                if (url.protocol === 'https:' || url.protocol === 'http:') avatar = url.href;
            } catch { /* use initials */ }
        }
        return {
            name: String(source.name || '').replace(/\s+/g, ' ').trim().slice(0, 48),
            avatar,
            tier: MEMBER_LABELS[tier] ? tier : '',
        };
    }

    function profileForIndex(info, index) {
        const id = info?.players?.[index];
        return normalizeGameProfile(info?.profiles?.[id]);
    }

    function playerNameFor(info, index) {
        return profileForIndex(info, index).name || 'Player ' + (index + 1);
    }

    let selfProfilePromise = null;

    function profileWithTimeout(promise, ms) {
        return Promise.race([
            promise,
            new Promise((resolve) => setTimeout(() => resolve(null), ms)),
        ]);
    }

    async function loadSelfProfile() {
        const client = window.iysSupabase;
        let user = null;
        try {
            const { data } = await client.auth.getSession();
            user = data?.session?.user || null;
        } catch { /* fall through with a guest-safe profile */ }

        const meta = user?.user_metadata || {};
        let name = String(meta.display_name || meta.username || (user?.email || '').split('@')[0] || '').replace(/\s+/g, ' ').trim().slice(0, 48) || 'Player';
        let avatar = String(meta.avatar_url || meta.picture || '').trim();
        let publicName = String(meta.display_name || meta.username || '').trim();
        const licenseState = window.IYS?.license?.state?.();
        const sameAccount = !licenseState?.uid || !user?.id || licenseState.uid === user.id;
        const localTier = sameAccount ? String(window.IYS?.license?.tier?.() || '').toLowerCase() : '';
        let tier = MEMBER_LABELS[localTier] ? localTier : '';

        if (client && user) {
            try {
                const rowResult = await profileWithTimeout(
                    client.from('profiles').select('username, avatar_url').eq('id', user.id).maybeSingle(),
                    1800,
                );
                const row = rowResult?.data;
                if (row?.username) publicName = String(row.username).trim();
                if (row?.avatar_url) avatar = String(row.avatar_url).trim();
            } catch { /* metadata still has a usable name */ }
        }

        if (client?.rpc && publicName) {
            try {
                const profileResult = await profileWithTimeout(
                    client.rpc('public_profile', { p_username: publicName }),
                    3000,
                );
                const data = profileResult?.data;
                if (data?.ok && (!data.id || !user?.id || data.id === user.id)) {
                    if (data.username) name = String(data.username).replace(/\s+/g, ' ').trim().slice(0, 48) || name;
                    if (data.avatar) avatar = String(data.avatar).trim();
                    const remoteTier = String(data.tier || '').toLowerCase();
                    tier = MEMBER_LABELS[remoteTier] ? remoteTier : '';
                }
            } catch { /* use the session profile and local membership */ }
        }

        return normalizeGameProfile({ name, avatar, tier });
    }

    function getSelfProfile() {
        if (!selfProfilePromise) {
            selfProfilePromise = loadSelfProfile().catch(() => normalizeGameProfile({ name: 'Player' }));
        }
        return selfProfilePromise;
    }

    function avatarColorForName(name) {
        const text = String(name || '');
        let hash = 0;
        for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) % 100003;
        return AVATAR_COLORS[hash % AVATAR_COLORS.length];
    }

    function gameAvatar(profile, size = 32) {
        const clean = normalizeGameProfile(profile);
        const el = document.createElement('span');
        el.className = 'avatar';
        el.setAttribute('aria-hidden', 'true');
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        const fallback = () => {
            el.replaceChildren();
            el.textContent = String(clean.name || '?').trim().slice(0, 1).toUpperCase() || '?';
            el.style.backgroundColor = avatarColorForName(clean.name);
            el.style.fontSize = `${Math.round(size * 0.42)}px`;
        };
        if (clean.avatar) {
            const img = document.createElement('img');
            img.alt = '';
            img.loading = 'lazy';
            img.decoding = 'async';
            img.referrerPolicy = 'no-referrer';
            img.src = clean.avatar;
            img.addEventListener('error', fallback, { once: true });
            el.append(img);
        } else {
            fallback();
        }
        return el;
    }

    function membershipBadge(profile) {
        const clean = normalizeGameProfile(profile);
        if (!clean.tier) return null;
        const badge = document.createElement('span');
        badge.className = `pg-member-badge tier-${clean.tier}`;
        badge.textContent = MEMBER_LABELS[clean.tier];
        return badge;
    }

    function setCanvas(canvas, ctx, w, h) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        canvas.style.aspectRatio = w + ' / ' + h;
    }

    function canvasPoint(canvas, event, w, h) {
        const r = canvas.getBoundingClientRect();
        return { x: (event.clientX - r.left) * w / r.width, y: (event.clientY - r.top) * h / r.height };
    }

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    function randomIdleGreeting() {
        return pick(['Nice.', 'Again!', 'One more?', 'Go on.']);
    }

    // ---------------------------------------------------------------------
    // 01 · Paper Ball Threes
    // ---------------------------------------------------------------------
    function createPaperGame() {
        const root = $('[data-game="paper"]');
        const canvas = $('#paper-canvas');
        const ctx = canvas.getContext('2d');
        const scoreEl = $('#paper-score');
        const shotsEl = $('#paper-shots');
        const bestEl = $('#paper-best');
        const flashEl = $('#paper-flash');
        const restartBtn = $('#paper-restart');
        const W = 1000, H = 600, R = 20, GRAVITY = 1500, FLOOR = 535;
        const launch = { x: 145, y: 445 };
        const BIN_WIDTH = 165;
        const BIN_MIN_LEFT = 528;
        const BIN_MAX_LEFT = 808;
        // The scoring zone inside the rim is 133px wide. A bigger move means the
        // same release point cannot score in two consecutive spots.
        const BIN_MIN_SHIFT = 140;
        const bin = { left: 650, right: 815, top: 305, bottom: 530 };
        let s = null;
        let raf = 0;
        let last = 0;
        let flashTimer = 0;
        let active = false;

        const bestLabel = () => bestStore.read('paper') ? 'Best ' + bestStore.read('paper') : 'Best —';
        bestEl.textContent = bestStore.read('paper') || '—';

        function chooseBinLeft(previous) {
            if (previous === null) {
                return BIN_MIN_LEFT + Math.floor(Math.random() * (BIN_MAX_LEFT - BIN_MIN_LEFT + 1));
            }
            const spans = [];
            const lowEnd = Math.min(BIN_MAX_LEFT, previous - BIN_MIN_SHIFT);
            if (lowEnd >= BIN_MIN_LEFT) spans.push([BIN_MIN_LEFT, lowEnd]);
            const highStart = Math.max(BIN_MIN_LEFT, previous + BIN_MIN_SHIFT);
            if (highStart <= BIN_MAX_LEFT) spans.push([highStart, BIN_MAX_LEFT]);
            const total = spans.reduce((sum, [lo, hi]) => sum + (hi - lo + 1), 0);
            let pick = Math.floor(Math.random() * total);
            for (const [lo, hi] of spans) {
                const count = hi - lo + 1;
                if (pick < count) return lo + pick;
                pick -= count;
            }
            return BIN_MIN_LEFT;
        }

        function moveBin(keepDistance = false) {
            const left = chooseBinLeft(keepDistance ? bin.left : null);
            bin.left = left;
            bin.right = left + BIN_WIDTH;
        }

        function showFlash(text, ms = 850) {
            flashEl.textContent = text;
            flashEl.classList.add('is-show');
            clearTimeout(flashTimer);
            flashTimer = setTimeout(() => flashEl.classList.remove('is-show'), ms);
        }

        function resetGame() {
            clearTimeout(flashTimer);
            flashEl.classList.remove('is-show');
            s = {
                phase: 'ready', score: 0, shots: 5, aim: null, timer: 0,
                ball: { x: launch.x, y: launch.y, vx: 0, vy: 0 },
                previous: { x: launch.x, y: launch.y },
                trail: [], bits: [], settleAt: 0, age: 0,
            };
            moveBin(false);
            scoreEl.textContent = '0';
            shotsEl.textContent = '5';
            bestEl.textContent = bestStore.read('paper') || '—';
            draw();
        }

        function updateHud() {
            scoreEl.textContent = String(s.score);
            shotsEl.textContent = String(s.shots);
            bestEl.textContent = bestStore.read('paper') || '—';
        }

        function throwAt(point) {
            const dx = point.x - launch.x;
            const dy = point.y - launch.y;
            const len = Math.hypot(dx, dy);
            if (len < 18) return false;
            const scaled = Math.min(len, 250) / len;
            const b = s.ball;
            b.x = launch.x; b.y = launch.y;
            b.vx = dx * scaled * 5.8;
            b.vy = dy * scaled * 5.8;
            s.shots -= 1;
            s.phase = 'flying';
            s.age = 0;
            s.trail = [];
            s.aim = null;
            updateHud();
            return true;
        }

        function addBits(x, y, color, count = 15) {
            for (let i = 0; i < count; i += 1) {
                s.bits.push({
                    x, y, vx: rand(-220, 220), vy: rand(-330, -40),
                    life: rand(.5, 1.1), color: pick(color ? [color] : ['#FFD83D', '#FF6846', '#72DCF2', '#FFFFFF']),
                    size: rand(3, 7), spin: rand(0, 6),
                });
            }
        }

        function afterShot(made) {
            if (s.shots <= 0) {
                s.phase = 'over';
                const best = bestStore.read('paper');
                if (s.score > best) bestStore.write('paper', s.score);
                updateHud();
                showFlash(s.score > 0 ? 'Full time — ' + s.score + ' points' : 'Full time — no buckets', 6000);
                flashEl.classList.add('is-show');
                return;
            }
            s.phase = 'ready';
            s.ball = { x: launch.x, y: launch.y, vx: 0, vy: 0 };
            s.trail = [];
            s.previous = { x: launch.x, y: launch.y };
            s.age = 0;
            s.settleAt = 0;
            s.aim = null;
            moveBin(true);
        }

        function step(dt) {
            const steps = Math.max(1, Math.ceil(dt / .006));
            const d = dt / steps;
            for (let k = 0; k < steps; k += 1) {
                if (s.phase !== 'flying') return;
                const b = s.ball;
                s.previous.x = b.x; s.previous.y = b.y;
                b.vy += GRAVITY * d;
                b.x += b.vx * d;
                b.y += b.vy * d;
                s.age += d;

                // A downward crossing of the rim anywhere inside the mouth is a bucket.
                if (b.vy > 0 && s.previous.y + R <= bin.top && b.y + R > bin.top
                    && b.x > bin.left + 16 && b.x < bin.right - 16) {
                    s.phase = 'made';
                    s.score += 3;
                    updateHud();
                    addBits(b.x, bin.top + 15, '#FFD83D', 18);
                    showFlash('Swish!  +3', 650);
                    s.timer = 0;
                    return;
                }

                // Bounce off the two left/right sides of the bin below the rim.
                if (b.y > bin.top + 24) {
                    if (b.x + R > bin.left && b.x < bin.left + 16 && b.vx > 0) {
                        b.x = bin.left - R;
                        b.vx *= -0.48;
                    } else if (b.x - R < bin.right && b.x > bin.right - 16 && b.vx < 0) {
                        b.x = bin.right + R;
                        b.vx *= -0.48;
                    }
                }

                // The two rim ends are little round bumpers.
                for (const rim of [{ x: bin.left, y: bin.top }, { x: bin.right, y: bin.top }]) {
                    const dx = b.x - rim.x, dy = b.y - rim.y;
                    const dist = Math.hypot(dx, dy);
                    if (dist > 0 && dist < R + 7) {
                        const nx = dx / dist, ny = dy / dist;
                        b.x = rim.x + nx * (R + 7);
                        b.y = rim.y + ny * (R + 7);
                        const dot = b.vx * nx + b.vy * ny;
                        if (dot < 0) { b.vx -= 1.55 * dot * nx; b.vy -= 1.55 * dot * ny; }
                        b.vx *= .85; b.vy *= .85;
                    }
                }

                // Floor and side walls.
                if (b.y + R > FLOOR) {
                    b.y = FLOOR - R;
                    if (b.vy > 0) { b.vy = -b.vy * .5; b.vx *= .82; }
                }
                if (b.x - R < 0) { b.x = R; b.vx = Math.abs(b.vx) * .5; }
                if (b.x + R > W) { b.x = W - R; b.vx = -Math.abs(b.vx) * .5; }
                if (Math.abs(b.vy) < 85 && b.y > FLOOR - R - 2) {
                    s.phase = 'settling'; s.settleAt = performance.now(); return;
                }
                if (b.y > H + 80 || b.x < -100 || b.x > W + 100 || s.age > 8) {
                    s.phase = 'stopped'; s.timer = 0; return;
                }
            }
        }

        function drawBackground() {
            ctx.fillStyle = '#FFF8E6';
            ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = 'rgba(23,32,42,.075)';
            ctx.lineWidth = 1;
            for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
            for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

            // Chalk-wall lettering and a little desk horizon.
            ctx.save();
            ctx.translate(35, 72);
            ctx.rotate(-.055);
            ctx.fillStyle = 'rgba(23,32,42,.12)';
            ctx.font = '700 27px ' + fonts.type;
            ctx.fillText('PAPER BALL THREES', 0, 0);
            ctx.fillStyle = '#FF6846';
            ctx.font = '900 77px ' + fonts.round;
            ctx.fillText('+3', 0, 76);
            ctx.restore();

            ctx.fillStyle = '#F0DDB8';
            ctx.fillRect(0, FLOOR, W, H - FLOOR);
            ctx.fillStyle = 'rgba(23,32,42,.22)';
            ctx.fillRect(0, FLOOR, W, 4);
            ctx.strokeStyle = 'rgba(23,32,42,.13)';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(0, FLOOR + 18); ctx.lineTo(W, FLOOR + 18); ctx.stroke();

        }

        function drawBin() {
            const b = bin;
            ctx.save();
            ctx.lineJoin = 'round';

            // back rim
            ctx.beginPath();
            ctx.ellipse((b.left + b.right) / 2, b.top, (b.right - b.left) / 2, 15, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#153B54';
            ctx.fill();
            ctx.strokeStyle = '#17202a';
            ctx.lineWidth = 5;
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(b.left, b.top);
            ctx.lineTo(b.right, b.top);
            ctx.lineTo(b.right - 24, b.bottom);
            ctx.lineTo(b.left + 24, b.bottom);
            ctx.closePath();
            ctx.fillStyle = '#64C9FF';
            ctx.fill();
            ctx.strokeStyle = '#17202a';
            ctx.lineWidth = 6;
            ctx.stroke();

            // front lip
            roundRect(ctx, b.left - 7, b.top - 9, b.right - b.left + 14, 20, 10);
            ctx.fillStyle = '#FFFDF4';
            ctx.fill();
            ctx.strokeStyle = '#17202a';
            ctx.lineWidth = 5;
            ctx.stroke();

            ctx.fillStyle = 'rgba(23,32,42,.7)';
            ctx.font = '700 20px ' + fonts.type;
            ctx.textAlign = 'center';
            ctx.fillText('BIN', (b.left + b.right) / 2, b.top + 76);
            ctx.textAlign = 'start';
            ctx.restore();
        }

        function drawBall() {
            if (!s || !['ready', 'aiming', 'flying'].includes(s.phase)) return;
            let b = s.ball;
            ctx.save();
            for (const t of s.trail) {
                ctx.globalAlpha = t.a;
                ctx.beginPath(); ctx.arc(t.x, t.y, 2.5, 0, Math.PI * 2); ctx.fillStyle = '#17202a'; ctx.fill();
            }
            ctx.globalAlpha = 1;
            ctx.translate(b.x, b.y);
            ctx.rotate(s.phase === 'flying' ? (s.age * 6) : -.12);
            ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2);
            ctx.fillStyle = '#FFFDF4';
            ctx.fill();
            ctx.strokeStyle = '#17202a';
            ctx.lineWidth = 5;
            ctx.stroke();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = 'rgba(23,32,42,.42)';
            ctx.beginPath(); ctx.moveTo(-13, -5); ctx.lineTo(-1, -12); ctx.lineTo(11, 0); ctx.lineTo(2, 10); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-1, -12); ctx.lineTo(4, 1); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-13, -5); ctx.lineTo(-2, 4); ctx.lineTo(11, 0); ctx.stroke();
            ctx.restore();

            if (s.phase === 'aiming' && s.aim) drawAimLine(s.aim);
        }

        function drawAimLine(pointer) {
            const dx = pointer.x - launch.x, dy = pointer.y - launch.y;
            if (Math.hypot(dx, dy) < 18) return;
            ctx.save();
            ctx.globalAlpha = .8;
            ctx.strokeStyle = '#FF6846';
            ctx.lineWidth = 3.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(launch.x, launch.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
            ctx.restore();
        }

        function drawBits() {
            for (const p of s.bits) {
                ctx.save();
                ctx.globalAlpha = clamp(p.life, 0, 1);
                ctx.translate(p.x, p.y); ctx.rotate(p.spin); ctx.fillStyle = p.color;
                ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * .68);
                ctx.restore();
            }
        }

        function draw() {
            drawBackground();
            drawBin();
            drawBits();
            drawBall();
            if (s && s.phase === 'over') {
                ctx.save();
                ctx.fillStyle = 'rgba(255,247,226,.83)';
                ctx.fillRect(0, 0, W, 88);
                ctx.fillStyle = '#17202a';
                ctx.font = '700 26px ' + fonts.type;
                ctx.textAlign = 'center';
                ctx.fillText('FULL TIME   ·   ' + s.score + ' POINTS   ·   ' + (bestStore.read('paper') || 0) + ' BEST', W / 2, 55);
                ctx.restore();
            }
        }

        function loop(now) {
            if (!active) return;
            const dt = Math.min(.034, Math.max(0, (now - last) / 1000));
            last = now;
            if (!s) resetGame();
            if (s.phase === 'flying') step(dt);
            if (s.phase === 'made') {
                s.timer += dt;
                if (s.timer > .64) afterShot(true);
            }
            if (s.phase === 'settling' && now - s.settleAt > 420) afterShot(false);
            if (s.phase === 'stopped') {
                s.timer += dt;
                if (s.timer > .35) afterShot(false);
            }
            for (const p of s.bits) {
                p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
            }
            s.bits = s.bits.filter(p => p.life > 0);
            if (s.phase === 'flying') {
                s.trail.push({ x: s.ball.x, y: s.ball.y, a: .38 });
                if (s.trail.length > 20) s.trail.shift();
            }
            draw();
            raf = requestAnimationFrame(loop);
        }

        // Pointer input
        const onDown = (e) => {
            if (!active || !s || s.phase !== 'ready') return;
            e.preventDefault();
            s.phase = 'aiming';
            s.aim = canvasPoint(canvas, e, W, H);
        };
        const onMove = (e) => {
            if (!active || !s || s.phase !== 'aiming') return;
            s.aim = canvasPoint(canvas, e, W, H);
        };
        const onUp = (e) => {
            if (!active || !s || s.phase !== 'aiming') return;
            e.preventDefault();
            const point = canvasPoint(canvas, e, W, H);
            if (!throwAt(point)) { s.phase = 'ready'; s.aim = null; }
        };
        canvas.addEventListener('pointerdown', onDown);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', () => { if (s && s.phase === 'aiming') { s.phase = 'ready'; s.aim = null; } });

        restartBtn.addEventListener('click', () => { resetGame(); });

        function start() {
            stop();
            active = true;
            resetGame();
            last = performance.now();
            raf = requestAnimationFrame(loop);
        }
        function stop() {
            active = false;
            cancelAnimationFrame(raf);
            clearTimeout(flashTimer);
            flashEl.classList.remove('is-show');
        }

        return {
            start, stop,
            debug: { state: () => s, throwAt, resetGame, bin: () => ({ ...bin }) },
        };
    }

    // ---------------------------------------------------------------------
    // 05 · Colour Trap (Stroop)
    // ---------------------------------------------------------------------
    function createColorGame() {
        const root = $('[data-game="color"]');
        const wordEl = $('#color-word');
        const gridEl = $('#color-grid');
        const scoreEl = $('#color-score');
        const timeEl = $('#color-time');
        const bestEl = $('#color-best');
        const feedbackEl = $('#color-feedback');
        const startBtn = $('#color-start');
        const field = $('.pg-color-field');
        const palette = [
            { id: 'red', name: 'RED', hex: '#E63946' },
            { id: 'blue', name: 'BLUE', hex: '#2667FF' },
            { id: 'green', name: 'GREEN', hex: '#139552' },
            { id: 'yellow', name: 'YELLOW', hex: '#B98A00' },
            { id: 'purple', name: 'PURPLE', hex: '#7C4DFF' },
        ];
        const choiceButtons = palette.map((c) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'pg-color-choice';
            button.dataset.color = c.id;
            button.setAttribute('aria-label', c.name.toLowerCase());
            button.style.setProperty('--choice', c.hex);
            const swatch = document.createElement('i');
            button.append(swatch, document.createTextNode(c.name));
            button.addEventListener('click', () => choose(c.id));
            gridEl.append(button);
            return button;
        });
        let s = { running: false, score: 0, penalty: 0, startedAt: 0, word: null, ink: null, lastTick: 0 };
        let raf = 0;

        bestEl.textContent = bestStore.read('color') || '—';
        feedbackEl.textContent = 'Press start when you are ready.';

        function updateHud() {
            scoreEl.textContent = String(s.score);
            const left = s.running ? Math.max(0, 30 - (performance.now() - s.startedAt) / 1000 - s.penalty) : 30;
            timeEl.textContent = left.toFixed(1);
            bestEl.textContent = bestStore.read('color') || '—';
        }

        function nextRound() {
            const word = pick(palette);
            let ink = pick(palette);
            while (ink.id === word.id) ink = pick(palette);
            s.word = word; s.ink = ink;
            wordEl.textContent = word.name;
            wordEl.style.color = ink.hex;
            wordEl.setAttribute('aria-label', 'The word ' + word.name + ', printed in ' + ink.id);
        }

        function setFeedback(text, tone = '') {
            feedbackEl.textContent = text;
            feedbackEl.classList.toggle('is-good', tone === 'good');
            feedbackEl.classList.toggle('is-bad', tone === 'bad');
        }

        function choose(id) {
            if (!s.running) return;
            if (id === s.ink.id) {
                s.score += 1;
                updateHud();
                setFeedback('Right — ' + s.ink.name.toLowerCase() + ' ink.', 'good');
                nextRound();
            } else {
                s.penalty += 0.6;
                field.classList.remove('is-wrong');
                void field.offsetWidth;
                field.classList.add('is-wrong');
                setFeedback('That is the word. Choose the ink — −0.6s', 'bad');
                updateHud();
            }
        }

        function finish() {
            s.running = false;
            cancelAnimationFrame(raf);
            const best = bestStore.read('color');
            if (s.score > best) bestStore.write('color', s.score);
            timeEl.textContent = '0.0';
            wordEl.textContent = 'TIME';
            wordEl.style.color = 'var(--ink)';
            wordEl.removeAttribute('aria-label');
            setFeedback(s.score > 0 ? s.score + ' colours in 30 seconds. ' + randomIdleGreeting() : 'No colours this time. One more?', 'good');
            bestEl.textContent = bestStore.read('color') || '—';
            startBtn.disabled = false;
            startBtn.textContent = 'Play again';
            updateHud();
        }

        function loop(now) {
            if (!s.running) return;
            updateHud();
            if (now - s.startedAt >= 30000) { finish(); return; }
            raf = requestAnimationFrame(loop);
        }

        function start() {
            cancelAnimationFrame(raf);
            s = { running: true, score: 0, penalty: 0, startedAt: performance.now(),
                  word: null, ink: null, lastTick: 0 };
            bestEl.textContent = bestStore.read('color') || '—';
            scoreEl.textContent = '0';
            timeEl.textContent = '30.0';
            startBtn.disabled = true;
            startBtn.textContent = 'Keep choosing…';
            field.classList.remove('is-wrong');
            setFeedback('Pick the ink colour — not the word.', '');
            nextRound();
            raf = requestAnimationFrame(loop);
        }

        startBtn.addEventListener('click', start);
        window.addEventListener('keydown', (e) => {
            if (!s.running || root.hidden) return;
            const map = { '1': 'red', '2': 'blue', '3': 'green', '4': 'yellow', '5': 'purple' };
            if (map[e.key]) { e.preventDefault(); choose(map[e.key]); }
        });
        // Reset the display when the game is left.
        function stop() {
            s.running = false;
            cancelAnimationFrame(raf);
        }
        return {
            start() {
                cancelAnimationFrame(raf);
                s = { running: false, score: 0, penalty: 0, startedAt: 0, word: null, ink: null, lastTick: 0 };
                updateHud();
                timeEl.textContent = '30.0';
                scoreEl.textContent = '0';
                wordEl.textContent = 'READY';
                wordEl.style.color = 'var(--ink)';
                wordEl.removeAttribute('aria-label');
                bestEl.textContent = bestStore.read('color') || '—';
                startBtn.disabled = false;
                startBtn.textContent = 'Start 30 seconds';
                setFeedback('Press start when you are ready.', '');
                field.classList.remove('is-wrong');
            },
            stop,
            debug: { state: () => s, choose },
        };
    }

    // ---------------------------------------------------------------------
    // 02 · Teacher Turned Around
    // ---------------------------------------------------------------------
    function createTeacherGame() {
        const root = $('[data-game="teacher"]');
        const canvas = $('#teacher-canvas');
        const ctx = canvas.getContext('2d');
        const heartsEl = $('#teacher-hearts');
        const percentEl = $('#teacher-percent');
        const bestEl = $('#teacher-best');
        const meterEl = $('#teacher-meter');
        const statusEl = $('#teacher-status');
        const flashEl = $('#teacher-flash');
        const startBtn = $('#teacher-start');
        const holdBtn = $('#teacher-hold');
        const W = 1000, H = 600;
        let s = null;
        let raf = 0, last = 0, active = false, flashTimer = 0;

        function bestLabel() {
            const v = bestStore.read('teacher');
            return v ? v.toFixed(1) + 's' : '—';
        }

        function showFlash(text, ms = 800) {
            flashEl.textContent = text;
            flashEl.classList.add('is-show');
            clearTimeout(flashTimer);
            flashTimer = setTimeout(() => flashEl.classList.remove('is-show'), ms);
        }

        function idleState() {
            s = {
                running: false, finished: false, won: false, hearts: 3, progress: 0,
                elapsed: 0, teacher: 'back', nextAt: 0, pointerHeld: false,
                keyHeld: false, holding: false, graceUntil: 0, startedAt: 0,
            };
            startBtn.disabled = false;
            startBtn.textContent = 'Start lesson';
            holdBtn.disabled = true;
            holdBtn.setAttribute('aria-pressed', 'false');
            statusEl.textContent = 'Press Start lesson to begin.';
            updateHud();
            draw(performance.now());
        }

        function updateHud() {
            const full = '♥'.repeat(Math.max(0, s.hearts));
            const empty = '♡'.repeat(Math.max(0, 3 - s.hearts));
            heartsEl.textContent = [...(full + empty)].join(' ');
            percentEl.textContent = Math.round(s.progress * 100) + '%';
            meterEl.style.width = Math.round(s.progress * 100) + '%';
            bestEl.textContent = bestLabel();
            holdBtn.setAttribute('aria-pressed', s.holding ? 'true' : 'false');
        }

        function setHolding(value) {
            if (!s || !s.running) return;
            s.holding = value;
            updateHud();
        }

        function startLesson() {
            if (s && s.running) return;
            s = {
                running: true, finished: false, won: false, hearts: 3, progress: 0,
                elapsed: 0, teacher: 'back', nextAt: performance.now() + rand(1500, 2600),
                pointerHeld: false, keyHeld: false, holding: false, graceUntil: 0,
                startedAt: performance.now(),
            };
            startBtn.disabled = true;
            startBtn.textContent = 'Lesson in progress…';
            holdBtn.disabled = false;
            statusEl.textContent = 'Teacher is writing. Hold to scribble.';
            flashEl.classList.remove('is-show');
            updateHud();
            last = performance.now();
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(loop);
            draw(last);
        }

        function caught(now) {
            if (!s || !s.running || now < s.graceUntil) return;
            s.hearts -= 1;
            s.progress = Math.max(0, s.progress - .25);
            s.graceUntil = now + 1050;
            s.nextAt = Math.max(s.nextAt, now + 900);
            updateHud();
            showFlash(s.hearts > 0 ? 'Caught!' : 'Caught out', 760);
            statusEl.textContent = s.hearts > 0
                ? 'Eyes on you! Release to get away with it.'
                : 'The teacher saw you.';
            if (s.hearts <= 0) finish(false);
        }

        function finish(won) {
            if (!s || !s.running) return;
            s.running = false;
            s.finished = true;
            s.won = won;
            cancelAnimationFrame(raf);
            s.holding = false;
            s.pointerHeld = false;
            s.keyHeld = false;
            holdBtn.disabled = true;
            startBtn.disabled = false;
            startBtn.textContent = 'Try again';
            updateHud();
            if (won) {
                const previous = bestStore.read('teacher');
                if (!previous || s.elapsed < previous) bestStore.write('teacher', s.elapsed);
                bestEl.textContent = bestLabel();
                statusEl.textContent = 'Recess! You finished the doodle in ' + s.elapsed.toFixed(1) + 's.';
                showFlash('Recess!', 6000);
            } else {
                statusEl.textContent = 'You were caught three times. Try again.';
                showFlash('Caught out', 6000);
            }
            draw(performance.now());
        }

        function loop(now) {
            if (!active || !s || !s.running) return;
            const dt = Math.min(.05, Math.max(0, (now - last) / 1000));
            last = now;
            s.elapsed += dt;

            if (now >= s.nextAt) {
                if (s.teacher === 'back') {
                    s.teacher = 'turning';
                    s.nextAt = now + 380;
                } else if (s.teacher === 'turning') {
                    s.teacher = 'looking';
                    s.nextAt = now + rand(900, 1450);
                    statusEl.textContent = 'Eyes on you!';
                    if (s.holding && now >= s.graceUntil) caught(now);
                } else {
                    s.teacher = 'back';
                    s.nextAt = now + rand(1400, 2800);
                    statusEl.textContent = 'Teacher is writing. Hold to scribble.';
                }
            }
            if (s.running && s.teacher === 'looking' && s.holding && now >= s.graceUntil) caught(now);
            if (s.running && s.teacher === 'back' && s.holding) {
                s.progress += dt * .175;
                if (s.progress >= 1) { s.progress = 1; updateHud(); finish(true); return; }
            }
            updateHud();
            draw(now);
            if (s.running) raf = requestAnimationFrame(loop);
        }

        function drawBoard() {
            ctx.fillStyle = '#F6E4C2';
            ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = 'rgba(23,32,42,.07)';
            for (let y = 520; y < H; y += 28) ctx.fillRect(0, y, W, 2);

            roundRect(ctx, 45, 38, 910, 242, 18);
            ctx.fillStyle = '#1E5C47';
            ctx.fill();
            ctx.strokeStyle = '#17202a';
            ctx.lineWidth = 7;
            ctx.stroke();

            ctx.save();
            ctx.fillStyle = 'rgba(255,247,226,.85)';
            ctx.font = '700 31px ' + fonts.type;
            ctx.fillText('2 + 2 = ?', 88, 117);
            ctx.font = '700 25px ' + fonts.type;
            ctx.globalAlpha = .65;
            ctx.fillText('Homework: read chapter 3', 88, 170);
            ctx.strokeStyle = 'rgba(255,247,226,.55)';
            ctx.lineWidth = 4;
            ctx.beginPath(); ctx.moveTo(88, 205); ctx.quadraticCurveTo(170, 180, 250, 205); ctx.lineTo(312, 200); ctx.stroke();
            ctx.restore();
        }

        function drawNotebook() {
            ctx.save();
            ctx.translate(85, 402);
            ctx.rotate(-.06);
            roundRect(ctx, 0, 0, 240, 170, 8);
            ctx.fillStyle = '#FFFDF4';
            ctx.fill();
            ctx.strokeStyle = '#17202a';
            ctx.lineWidth = 4;
            ctx.stroke();
            // lines
            ctx.strokeStyle = 'rgba(42,123,245,.25)';
            ctx.lineWidth = 2;
            for (let y = 26; y < 165; y += 25) { ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(222, y); ctx.stroke(); }
            // scribbles already earned
            ctx.strokeStyle = '#FF5967';
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            ctx.beginPath();
            const n = Math.floor(s.progress * 60);
            for (let i = 1; i < n; i += 1) {
                const x = 20 + (i * 7) % 200;
                const y = 24 + (Math.floor(i / 28) * 42) - ((i % 2) ? 10 : -10);
                if (i === 1) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.restore();

            ctx.save();
            ctx.fillStyle = 'rgba(23,32,42,.5)';
            ctx.font = '700 15px ' + fonts.type;
            ctx.fillText('YOUR DOODLE  ·  ' + Math.round(s.progress * 100) + '%', 79, 595);
            ctx.restore();
        }

        function drawTeacher(now) {
            const isLooking = s.teacher === 'looking';
            const showFace = isLooking || s.teacher === 'turning';
            const cx = 660, hy = 330;
            ctx.save();
            // torso
            ctx.beginPath();
            ctx.moveTo(cx - 92, 535);
            ctx.lineTo(cx - 78, 408);
            ctx.quadraticCurveTo(cx, 372, cx + 78, 408);
            ctx.lineTo(cx + 92, 535);
            ctx.closePath();
            ctx.fillStyle = showFace ? '#435780' : '#344767';
            ctx.fill();
            ctx.strokeStyle = '#17202a';
            ctx.lineWidth = 6;
            ctx.stroke();
            // collar
            ctx.beginPath(); ctx.moveTo(cx - 27, 395); ctx.lineTo(cx, 430); ctx.lineTo(cx + 27, 395);
            ctx.strokeStyle = '#FFF7E2'; ctx.lineWidth = 5; ctx.stroke();
            ctx.beginPath();
            if (showFace) {
                // face
                ctx.arc(cx, hy, 72, 0, Math.PI * 2);
                ctx.fillStyle = '#FFD3A8'; ctx.fill();
                ctx.strokeStyle = '#17202a'; ctx.lineWidth = 6; ctx.stroke();
                // hair
                ctx.beginPath(); ctx.arc(cx, hy - 18, 75, Math.PI * 1.04, Math.PI * 1.95); ctx.fillStyle = '#242A38'; ctx.fill();
                // ears
                ctx.beginPath(); ctx.arc(cx - 72, hy + 6, 14, 0, Math.PI * 2); ctx.fillStyle = '#FFD3A8'; ctx.fill(); ctx.stroke();
                ctx.beginPath(); ctx.arc(cx + 72, hy + 6, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
                // glasses
                ctx.lineWidth = 5; ctx.strokeStyle = '#17202a';
                ctx.beginPath(); ctx.arc(cx - 27, hy + 2, 20, 0, Math.PI * 2); ctx.stroke();
                ctx.beginPath(); ctx.arc(cx + 27, hy + 2, 20, 0, Math.PI * 2); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(cx - 7, hy + 2); ctx.lineTo(cx + 7, hy + 2); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(cx - 42, hy + 2); ctx.lineTo(cx - 72, hy + 2); ctx.stroke();
                // eyes
                ctx.fillStyle = '#17202a';
                ctx.beginPath(); ctx.arc(cx - 27, hy + 2, 6, 0, Math.PI * 2); ctx.fill();
                ctx.beginPath(); ctx.arc(cx + 27, hy + 2, 6, 0, Math.PI * 2); ctx.fill();
                // eyebrows
                ctx.lineWidth = 5; ctx.strokeStyle = '#17202a'; ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(cx - 42, hy - 25); ctx.lineTo(cx - 19, hy - 16); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(cx + 42, hy - 25); ctx.lineTo(cx + 19, hy - 16); ctx.stroke();
                // mouth
                ctx.beginPath(); ctx.moveTo(cx - 14, hy + 44); ctx.quadraticCurveTo(cx, hy + 38, cx + 14, hy + 44); ctx.stroke();
            } else {
                // back of the head: hair with a little ear visible
                ctx.beginPath(); ctx.arc(cx, hy, 76, 0, Math.PI * 2);
                ctx.fillStyle = '#242A38'; ctx.fill();
                ctx.strokeStyle = '#17202a'; ctx.lineWidth = 6; ctx.stroke();
                ctx.beginPath(); ctx.arc(cx - 75, hy + 9, 13, 0, Math.PI * 2); ctx.fillStyle = '#FFD3A8'; ctx.fill(); ctx.stroke();
                ctx.beginPath(); ctx.arc(cx + 75, hy + 9, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
                ctx.strokeStyle = 'rgba(255,255,255,.24)'; ctx.lineWidth = 4;
                ctx.beginPath(); ctx.arc(cx - 20, hy - 5, 40, Math.PI * 1.15, Math.PI * 1.65); ctx.stroke();
            }
            ctx.restore();

        }

        function draw() {
            drawBoard();
            drawNotebook();
            drawTeacher(performance.now());
            // chalk dust
            ctx.save();
            ctx.fillStyle = 'rgba(255,247,226,.7)';
            for (let i = 0; i < 14; i += 1) {
                const x = 132 + (i * 61) % 404;
                const y = 247 + (i * 37) % 26;
                ctx.beginPath(); ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2); ctx.fill();
            }
            ctx.restore();
        }

        startBtn.addEventListener('click', startLesson);
        holdBtn.addEventListener('pointerdown', (e) => {
            if (!s || !s.running) return;
            e.preventDefault();
            try { holdBtn.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
            s.pointerHeld = true;
            setHolding(true);
        });
        const releasePointer = () => {
            if (!s) return;
            s.pointerHeld = false;
            setHolding(s.keyHeld || s.pointerHeld);
        };
        window.addEventListener('pointerup', releasePointer);
        window.addEventListener('pointercancel', releasePointer);
        window.addEventListener('blur', () => {
            if (!s) return;
            s.pointerHeld = false; s.keyHeld = false; setHolding(false);
        });
        window.addEventListener('keydown', (e) => {
            if (e.code !== 'Space' || root.hidden) return;
            e.preventDefault();
            if (!s || !s.running) return;
            s.keyHeld = true;
            setHolding(true);
        });
        window.addEventListener('keyup', (e) => {
            if (e.code !== 'Space' || root.hidden) return;
            if (!s) return;
            s.keyHeld = false;
            setHolding(s.keyHeld || s.pointerHeld);
        });

        function stop() {
            active = false;
            cancelAnimationFrame(raf);
            clearTimeout(flashTimer);
            flashEl.classList.remove('is-show');
            if (s) s.running = false;
        }

        return {
            start() {
                stop();
                active = true;
                idleState();
            },
            stop,
            debug: { state: () => s, startLesson },
        };
    }

    // ---------------------------------------------------------------------
    // 03 · Doodle Telephone
    // ---------------------------------------------------------------------
    function createTelephoneGame() {
        const root = $('[data-game="telephone"]');
        const setupPanel = $('#phone-setup');
        const passPanel = $('#phone-pass');
        const drawPanel = $('#phone-draw');
        const guessPanel = $('#phone-guess');
        const revealPanel = $('#phone-reveal');
        const waitPanel = $('#phone-wait');
        const panels = [setupPanel, passPanel, waitPanel, drawPanel, guessPanel, revealPanel];
        const playerButtons = $$('[data-players]', root);
        const startBtn = $('#phone-start');
        const passName = $('#phone-pass-name');
        const passNote = $('#phone-pass-note');
        const readyBtn = $('#phone-ready');
        const drawLabel = $('#phone-draw-label');
        const drawPrompt = $('#phone-draw-prompt');
        const canvas = $('#phone-canvas');
        const ctx = canvas.getContext('2d');
        const undoBtn = $('#phone-undo');
        const clearBtn = $('#phone-clear');
        const eraserBtn = $('#phone-eraser');
        const doneBtn = $('#phone-done');
        const guessLabel = $('#phone-guess-label');
        const guessImg = $('#phone-guess-img');
        const guessForm = $('#phone-guess-form');
        const guessInput = $('#phone-guess-input');
        const revealTitle = $('#phone-reveal-title');
        const chainEl = $('#phone-chain');
        const againBtn = $('#phone-again');
        const waitRoom = $('#phone-wait-room');
        const waitTitle = $('#phone-wait-title');
        const waitNote = $('#phone-wait-note');
        const swatches = $$('.pg-swatch', root);
        const W = 900, H = 520;
        const prompts = [
            { text: 'a cat wearing sunglasses', keywords: [['cat', 'kitty', 'kitten'], ['sunglasses', 'sun glasses', 'glasses', 'shades']] },
            { text: 'a teacher on a skateboard', keywords: [['teacher', 'instructor'], ['skateboard', 'skate board']] },
            { text: 'a shark eating homework', keywords: [['shark'], ['homework', 'home work', 'assignment']] },
            { text: 'a snowman at the beach', keywords: [['snowman', 'snow man'], ['beach']] },
            { text: 'a robot watering a flower', keywords: [['robot'], ['flower']] },
            { text: 'a fish riding a bicycle', keywords: [['fish'], ['bicycle', 'bike', 'cycle']] },
            { text: 'a dog doing homework', keywords: [['dog', 'puppy'], ['homework', 'home work', 'assignment']] },
            { text: 'a ghost with bubble tea', keywords: [['ghost'], ['bubble tea', 'boba']] },
            { text: 'a rocket full of pencils', keywords: [['rocket'], ['pencil']] },
            { text: 'a dinosaur playing piano', keywords: [['dinosaur'], ['piano']] },
            { text: 'a snail delivering mail', keywords: [['snail'], ['mail', 'letter', 'post']] },
            { text: 'a rabbit with a jetpack', keywords: [['rabbit', 'bunny'], ['jetpack', 'jet pack']] },
            { text: 'a giant bowl of noodles', keywords: [['bowl'], ['noodle']] },
            { text: 'a penguin at the dentist', keywords: [['penguin'], ['dentist']] },
            { text: 'a castle made of books', keywords: [['castle'], ['book']] },
            { text: 'a whale with a garden on its back', keywords: [['whale'], ['garden']] },
            { text: 'a duck in a raincoat', keywords: [['duck'], ['raincoat', 'rain coat']] },
            { text: 'a pizza wearing a hat', keywords: [['pizza'], ['hat', 'cap']] },
            { text: 'a monkey taking a selfie', keywords: [['monkey', 'ape'], ['selfie', 'photo', 'picture', 'self portrait']] },
            { text: 'a bus with wings', keywords: [['bus'], ['wing']] },
            { text: 'a broccoli playing football', keywords: [['broccoli'], ['football', 'soccer']] },
            { text: 'a unicorn eating pancakes', keywords: [['unicorn'], ['pancake']] },
            { text: 'a detective cat with a magnifying glass', keywords: [['detective', 'inspector'], ['cat', 'kitty', 'kitten'], ['magnifying glass', 'magnifier']] },
            { text: 'a pancake holding a balloon', keywords: [['pancake'], ['balloon']] },
            { text: 'a tiny dragon baking bread', keywords: [['dragon'], ['bread']] },
        ];

        function stemWord(word) {
            if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
            if (word.length > 4 && /(?:ses|xes|zes|ches|shes)$/.test(word)) return word.slice(0, -2);
            if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
            return word;
        }

        function normalizedWords(text) {
            return String(text || '').toLowerCase()
                .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                .replace(/[^a-z0-9]+/g, ' ')
                .trim().split(/\s+/).filter(Boolean).map(stemWord);
        }

        function hasKeyword(words, phrase) {
            const target = normalizedWords(phrase);
            if (!target.length) return false;
            for (let i = 0; i <= words.length - target.length; i += 1) {
                let same = true;
                for (let j = 0; j < target.length; j += 1) {
                    if (words[i + j] !== target[j]) { same = false; break; }
                }
                if (same) return true;
            }
            return false;
        }

        function promptMatched(text, groups) {
            const words = normalizedWords(text);
            if (!words.length || !groups?.length) return false;
            const hits = groups.filter((group) => group.some((phrase) => hasKeyword(words, phrase))).length;
            return hits >= Math.min(2, groups.length);
        }

        let s = { players: 3, phase: 'setup', turn: 0, prompt: '', keywords: [], steps: [], color: '#171923' };
        let drawing = false;
        let eraser = false;
        let undoStack = [];
        let lastPoint = null;
        let onlineCtx = null;

        function setPanel(id) {
            panels.forEach((panel) => { panel.hidden = panel.id !== id; });
        }
        function setSelectedPlayerCount() {
            playerButtons.forEach((button) => {
                const selected = Number(button.dataset.players) === s.players;
                button.classList.toggle('is-selected', selected);
                button.setAttribute('aria-pressed', selected ? 'true' : 'false');
            });
        }
        function showSetup() {
            s.phase = 'setup'; s.turn = 0; s.prompt = ''; s.keywords = []; s.steps = [];
            againBtn.hidden = false;
            setSelectedPlayerCount();
            setPanel('phone-setup');
        }
        function actionFor(turn) { return turn % 2 === 0 ? 'draw' : 'guess'; }

        function showWaiting(title, note) {
            waitRoom.textContent = onlineCtx ? 'Room ' + onlineCtx.info.code : 'Online room';
            waitTitle.textContent = title;
            waitNote.textContent = note;
            s.phase = 'wait';
            setPanel('phone-wait');
        }

        function showOnlineTurn() {
            if (!onlineCtx) return;
            if (s.turn >= s.players) { showReveal(); return; }
            const action = actionFor(s.turn);
            if (s.turn === onlineCtx.info.selfIndex) {
                if (action === 'draw') showDraw(); else showGuess();
            } else {
                showWaiting(
                    'Waiting for ' + playerNameFor(onlineCtx?.info, s.turn) + '…',
                    'They are ' + (action === 'draw' ? 'drawing' : 'guessing') + ' on their own device.'
                );
            }
        }

        function finishOnlineStep(step) {
            s.steps.push(step);
            s.turn += 1;
            const done = s.turn >= s.players;
            onlineCtx.room.hostSend('telephone-turn', {
                step, turn: s.turn, index: s.steps.length - 1, done,
            });
            if (done) showReveal(); else showOnlineTurn();
        }

        function hostAcceptStep(type, data = {}) {
            if (!onlineCtx?.info?.isHost || s.turn >= s.players || actionFor(s.turn) !== type) return false;
            let step;
            if (type === 'draw') {
                const image = typeof data.image === 'string' ? data.image : '';
                if (!image.startsWith('data:image/')) return false;
                step = {
                    type: 'draw', player: s.turn + 1,
                    source: s.turn === 0 ? s.prompt : s.steps[s.turn - 1].text,
                    image,
                };
            } else {
                const text = String(data.text || '').trim().slice(0, 70);
                if (!text) return false;
                step = { type: 'guess', player: s.turn + 1, text };
            }
            finishOnlineStep(step);
            return true;
        }

        function startHostRound(ctx) {
            if (!ctx?.info?.isHost) return;
            onlineCtx = ctx;
            const chosen = pick(prompts);
            s.players = ctx.info.players.length;
            s.turn = 0; s.steps = []; s.prompt = chosen.text; s.keywords = chosen.keywords;
            ctx.room.hostSend('telephone-start', { prompt: s.prompt, keywords: s.keywords });
            showOnlineTurn();
        }

        function handleRoomEvent(kind, payload, ctx) {
            if (!ctx || !payload) return;
            if (kind === 'telephone-start') {
                if (ctx.info.isHost || payload.from !== ctx.info.hostId) return;
                onlineCtx = ctx;
                s.players = ctx.info.players.length;
                s.turn = 0; s.steps = [];
                s.prompt = String(payload.prompt || '');
                s.keywords = Array.isArray(payload.keywords) ? payload.keywords : [];
                showOnlineTurn();
                return;
            }
            if (!onlineCtx) return;
            if (kind === 'telephone-action') {
                if (!onlineCtx.info.isHost || s.turn >= s.players) return;
                if (Number(payload.turn) !== s.turn) return;
                if (payload.from !== onlineCtx.info.players[s.turn]) return;
                if (payload.type !== actionFor(s.turn)) return;
                hostAcceptStep(payload.type, payload);
                return;
            }
            if (kind === 'telephone-turn') {
                if (onlineCtx.info.isHost || payload.from !== onlineCtx.info.hostId) return;
                const index = Number(payload.index);
                if (!Number.isInteger(index) || index !== s.steps.length || s.steps.length >= s.players) return;
                if (!payload.step || !['draw', 'guess'].includes(payload.step.type)) return;
                s.steps.push(payload.step);
                s.turn = index + 1;
                if (payload.done || s.turn >= s.players) showReveal(); else showOnlineTurn();
            }
        }

        function showPass() {
            s.phase = 'pass';
            passName.textContent = playerNameFor(onlineCtx?.info, s.turn);
            passNote.textContent = actionFor(s.turn) === 'draw'
                ? 'You are drawing this round. Keep the screen hidden until it is yours.'
                : 'You are guessing this round. Keep the screen hidden until it is yours.';
            setPanel('phone-pass');
        }

        function showDraw() {
            s.phase = 'draw';
            const source = s.turn === 0 ? s.prompt : s.steps[s.turn - 1].text;
            drawLabel.textContent = playerNameFor(onlineCtx?.info, s.turn) + ' · draw this';
            drawPrompt.textContent = source;
            undoStack = [];
            s.color = '#171923';
            eraser = false;
            eraserBtn.setAttribute('aria-pressed', 'false');
            swatches.forEach((b) => b.classList.toggle('is-selected', b.dataset.color === s.color));
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, W, H);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 7;
            ctx.strokeStyle = s.color;
            setPanel('phone-draw');
        }

        function showGuess() {
            s.phase = 'guess';
            const previous = s.steps[s.turn - 1];
            guessLabel.textContent = playerNameFor(onlineCtx?.info, s.turn) + ' · what is this?';
            guessImg.src = previous.image;
            guessInput.value = '';
            setPanel('phone-guess');
            setTimeout(() => { if (s.phase === 'guess') guessInput.focus(); }, 60);
        }

        function afterTurn() {
            s.turn += 1;
            if (s.turn >= s.players) showReveal();
            else showPass();
        }

        function showReveal() {
            s.phase = 'reveal';
            chainEl.replaceChildren();
            const start = document.createElement('div');
            start.className = 'pg-chain-start';
            const startLabel = document.createElement('span');
            startLabel.textContent = 'The original prompt';
            const startText = document.createElement('strong');
            startText.textContent = s.prompt;
            start.append(startLabel, startText);
            chainEl.append(start);

            s.steps.forEach((step) => {
                const row = document.createElement('div');
                row.className = 'pg-chain-step';
                const label = document.createElement('span');
                if (step.type === 'draw') {
                    const stepName = playerNameFor(onlineCtx?.info, step.player - 1);
                    label.textContent = stepName + ' · drew';
                    const img = document.createElement('img');
                    img.src = step.image;
                    img.alt = 'Drawing by ' + stepName;
                    const caption = document.createElement('p');
                    caption.textContent = step.source;
                    row.append(label, img, caption);
                } else {
                    label.textContent = playerNameFor(onlineCtx?.info, step.player - 1) + ' · guessed';
                    const text = document.createElement('strong');
                    text.textContent = '“' + step.text + '”';
                    row.append(label, text);
                }
                chainEl.append(row);
            });
            const last = s.steps[s.steps.length - 1];
            if (last && last.type === 'guess') {
                const exact = last.text.trim().toLowerCase() === s.prompt.trim().toLowerCase();
                if (promptMatched(last.text, s.keywords)) {
                    revealTitle.textContent = exact
                        ? 'Straight through — nailed it!'
                        : 'Close enough — the idea survived!';
                } else {
                    revealTitle.textContent = 'Somewhere in there, something got lost.';
                }
            } else {
                revealTitle.textContent = 'Here is what happened.';
            }
            againBtn.hidden = Boolean(onlineCtx) && !onlineCtx.info.isHost;
            setPanel('phone-reveal');
        }

        // Canvas drawing
        function point(e) { return canvasPoint(canvas, e, W, H); }
        function beginStroke(e) {
            if (s.phase !== 'draw') return;
            if (e.button !== undefined && e.button !== 0) return;
            e.preventDefault();
            try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
            drawing = true;
            lastPoint = point(e);
            undoStack.push(ctx.getImageData(0, 0, W, H));
            if (undoStack.length > 40) undoStack.shift();
            ctx.strokeStyle = s.color;
            ctx.lineWidth = eraser ? 28 : 7;
            ctx.strokeStyle = eraser ? '#ffffff' : s.color;
            ctx.beginPath();
            ctx.moveTo(lastPoint.x, lastPoint.y);
            ctx.lineTo(lastPoint.x + .01, lastPoint.y + .01);
            ctx.stroke();
        }
        function moveStroke(e) {
            if (!drawing || s.phase !== 'draw') return;
            e.preventDefault();
            const p = point(e);
            ctx.beginPath(); ctx.moveTo(lastPoint.x, lastPoint.y); ctx.lineTo(p.x, p.y); ctx.stroke();
            lastPoint = p;
        }
        function endStroke() { drawing = false; lastPoint = null; }
        canvas.addEventListener('pointerdown', beginStroke);
        window.addEventListener('pointermove', moveStroke);
        window.addEventListener('pointerup', endStroke);
        window.addEventListener('pointercancel', endStroke);

        swatches.forEach((button) => {
            button.addEventListener('click', () => {
                s.color = button.dataset.color;
                eraser = false;
                eraserBtn.setAttribute('aria-pressed', 'false');
                swatches.forEach((b) => b.classList.toggle('is-selected', b === button));
            });
        });
        eraserBtn.addEventListener('click', () => {
            eraser = !eraser;
            eraserBtn.setAttribute('aria-pressed', String(eraser));
            swatches.forEach((b) => b.classList.toggle('is-selected', !eraser && b.dataset.color === s.color));
        });
        undoBtn.addEventListener('click', () => {
            if (s.phase !== 'draw' || !undoStack.length) return;
            ctx.putImageData(undoStack.pop(), 0, 0);
        });
        clearBtn.addEventListener('click', () => {
            if (s.phase !== 'draw') return;
            undoStack.push(ctx.getImageData(0, 0, W, H));
            if (undoStack.length > 40) undoStack.shift();
            ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
        });

        playerButtons.forEach((button) => {
            button.addEventListener('click', () => {
                s.players = Number(button.dataset.players);
                setSelectedPlayerCount();
            });
        });
        startBtn.addEventListener('click', () => {
            const chosen = pick(prompts);
            s.prompt = chosen.text; s.keywords = chosen.keywords; s.turn = 0; s.steps = [];
            showPass();
        });
        readyBtn.addEventListener('click', () => {
            if (actionFor(s.turn) === 'draw') showDraw(); else showGuess();
        });
        doneBtn.addEventListener('click', () => {
            if (s.phase !== 'draw') return;
            const source = s.turn === 0 ? s.prompt : s.steps[s.turn - 1].text;
            const image = canvas.toDataURL('image/jpeg', onlineCtx ? .72 : .88);
            drawing = false;
            if (onlineCtx) {
                if (s.turn !== onlineCtx.info.selfIndex) return;
                if (onlineCtx.info.isHost) hostAcceptStep('draw', { image });
                else {
                    onlineCtx.room.send('telephone-action', { turn: s.turn, type: 'draw', image });
                    showWaiting('Sending your drawing…', 'Waiting for the chain to move on.');
                }
                return;
            }
            s.steps.push({ type: 'draw', player: s.turn + 1, source, image });
            afterTurn();
        });
        guessForm.addEventListener('submit', (e) => {
            e.preventDefault();
            if (s.phase !== 'guess') return;
            const value = guessInput.value.trim();
            if (!value) { guessInput.focus(); return; }
            if (onlineCtx) {
                if (s.turn !== onlineCtx.info.selfIndex) return;
                if (onlineCtx.info.isHost) hostAcceptStep('guess', { text: value });
                else {
                    onlineCtx.room.send('telephone-action', { turn: s.turn, type: 'guess', text: value });
                    showWaiting('Sending your guess…', 'Waiting for the chain to move on.');
                }
                return;
            }
            s.steps.push({ type: 'guess', player: s.turn + 1, text: value });
            afterTurn();
        });
        againBtn.addEventListener('click', () => {
            if (onlineCtx) {
                if (onlineCtx.info.isHost) startHostRound(onlineCtx);
                return;
            }
            showSetup();
        });

        return {
            start() {
                drawing = false;
                undoStack = [];
                onlineCtx = null;
                if (!s || !s.players) s = { players: 3, phase: 'setup', turn: 0, prompt: '', keywords: [], steps: [], color: '#171923' };
                // Preserve the chosen player count for another chain; reset the rest.
                s.turn = 0; s.steps = []; s.prompt = '';
                showSetup();
                ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
            },
            stop() { drawing = false; lastPoint = null; },
            online: {
                startHostRound,
                handleRoomEvent,
                clear() { onlineCtx = null; againBtn.hidden = false; },
                abort() {
                    onlineCtx = null;
                    showSetup();
                },
            },
            debug: { state: () => s, showDraw, showGuess, showReveal, matches: (text) => promptMatched(text, s.keywords) },
        };
    }

    // ---------------------------------------------------------------------
    // 04 · Chalk Wars
    // ---------------------------------------------------------------------
    function createChalkGame() {
        const root = $('[data-game="chalk"]');
        const canvas = $('#chalk-canvas');
        const ctx = canvas.getContext('2d');
        const shots1El = $('#chalk-shots-1');
        const shots2El = $('#chalk-shots-2');
        const shotsLabel1El = $('#chalk-shots-label-1');
        const shotsLabel2El = $('#chalk-shots-label-2');
        const turnEl = $('#chalk-turn');
        const flashEl = $('#chalk-flash');
        const restartBtn = $('#chalk-restart');
        const W = 1000, H = 600, GRAVITY = 1450, FLOOR = 535;
        const launch = [{ x: 95, y: 510 }, { x: 905, y: 510 }];
        const colors = ['#FFF7E2', '#FFB9D8'];
        let s = null;
        let raf = 0, last = 0, active = false, flashTimer = 0;
        let onlineCtx = null;

        function playerLabel(index) {
            return playerNameFor(onlineCtx?.info, index);
        }

        function makePieces() {
            const out = [];
            for (let owner = 0; owner < 2; owner += 1) {
                for (let i = 0; i < 5; i += 1) {
                    const x = owner === 0 ? 74 + i * 47 : 744 + i * 47;
                    const y = 451 + (i % 2 === 0 ? -6 : 8);
                    out.push({ owner, x, y, angle: (i - 2) * .09 + (i % 2 ? .2 : -.16), alive: true, r: 23 });
                }
            }
            return out;
        }

        function showFlash(text, ms = 700) {
            flashEl.textContent = text;
            flashEl.classList.add('is-show');
            clearTimeout(flashTimer);
            flashTimer = setTimeout(() => flashEl.classList.remove('is-show'), ms);
        }

        function updateHud() {
            shots1El.textContent = String(s.shots[0]);
            shots2El.textContent = String(s.shots[1]);
            shotsLabel1El.textContent = playerLabel(0) + ' · shots';
            shotsLabel2El.textContent = playerLabel(1) + ' · shots';
            if (s.phase === 'over') turnEl.textContent = s.winner === null ? 'Draw' : playerLabel(s.winner) + ' wins';
            else if (s.phase === 'flying') turnEl.textContent = 'Chalk in the air…';
            else if (onlineCtx) turnEl.textContent = s.turn === onlineCtx.info.selfIndex ? 'Your turn' : playerLabel(s.turn) + "'s turn";
            else turnEl.textContent = playerLabel(s.turn) + "'s turn";
            const myTurn = onlineCtx ? s.turn === onlineCtx.info.selfIndex : s.turn === 0;
            turnEl.style.background = s.phase === 'over' || myTurn ? '#FFB35C' : '#72DCF2';
            turnEl.style.color = '#17202a';
        }

        function newMatch() {
            cancelAnimationFrame(raf);
            s = { turn: 0, shots: [5, 5], pieces: makePieces(), phase: 'aim', aim: null,
                  projectile: null, winner: null, bits: [] };
            updateHud();
            draw();
            last = performance.now();
            if (active) raf = requestAnimationFrame(loop);
        }

        function aimVector(pointer) {
            const l = launch[s.turn];
            const dx = pointer.x - l.x, dy = pointer.y - l.y;
            const len = Math.hypot(dx, dy);
            if (len < 18) return null;
            const f = Math.min(len, 380) / len * 3.8;
            return { vx: dx * f, vy: dy * f };
        }

        function fire(pointer) {
            const v = aimVector(pointer);
            if (!v) return false;
            const l = launch[s.turn];
            s.projectile = { x: l.x, y: l.y, vx: v.vx, vy: v.vy, age: 0, bounces: 0, r: 10, owner: s.turn };
            s.shots[s.turn] -= 1;
            s.phase = 'flying';
            s.aim = null;
            updateHud();
            if (onlineCtx?.info?.isHost) broadcastOnlineShot();
            return true;
        }

        function addBits(x, y, color) {
            for (let i = 0; i < 16; i += 1) {
                s.bits.push({ x, y, vx: rand(-220, 220), vy: rand(-230, 40),
                    life: rand(.35, .8), color: i % 2 ? color : '#fff', size: rand(3, 7), spin: rand(0, 6) });
            }
        }

        function finishShot(hitPoint) {
            if (s.phase === 'over') return;
            const enemyLeft = s.pieces.filter((p) => p.owner !== s.turn && p.alive).length;
            if (enemyLeft === 0) {
                s.phase = 'over'; s.winner = s.turn; s.turn = s.winner;
                s.projectile = null; s.aim = null;
                updateHud(); showFlash(resultFlashText(), 6000);
                flashEl.classList.add('is-show');
                broadcastOnlineState();
                return;
            }
            if (s.shots[0] === 0 && s.shots[1] === 0) {
                const left0 = aliveChalks(0);
                const left1 = aliveChalks(1);
                s.phase = 'over';
                s.winner = left0 === left1 ? null : (left0 > left1 ? 0 : 1);
                if (s.winner !== null) s.turn = s.winner;
                s.projectile = null; s.aim = null;
                updateHud(); showFlash(resultFlashText(), 6000);
                flashEl.classList.add('is-show');
                broadcastOnlineState();
                return;
            }
            let next = 1 - s.turn;
            if (s.shots[next] === 0) next = s.turn;
            s.turn = next;
            s.phase = 'aim'; s.aim = null; s.projectile = null;
            updateHud();
            broadcastOnlineState();
        }

        function aliveChalks(owner) {
            return s.pieces.reduce((count, piece) => count + (piece.owner === owner && piece.alive ? 1 : 0), 0);
        }

        function resultFlashText() {
            if (s.winner === null) return 'Draw — level on chalk';
            const winnerLeft = aliveChalks(s.winner);
            const otherLeft = aliveChalks(1 - s.winner);
            if (otherLeft === 0) return playerLabel(s.winner) + ' wins!';
            return playerLabel(s.winner) + ' wins — ' + winnerLeft + ' chalks left to ' + otherLeft + '.';
        }

        function piecesSnapshot() {
            return s.pieces.map((piece) => ({
                owner: piece.owner, x: piece.x, y: piece.y,
                angle: piece.angle, alive: piece.alive, r: piece.r,
            }));
        }

        function broadcastOnlineState() {
            if (!onlineCtx?.info?.isHost || !s) return;
            onlineCtx.room.hostSend('chalk-state', {
                pieces: piecesSnapshot(),
                shots: s.shots.slice(),
                turn: s.turn,
                phase: s.phase,
                winner: s.winner,
            });
        }

        function broadcastOnlineShot() {
            if (!onlineCtx?.info?.isHost || !s?.projectile) return;
            const p = s.projectile;
            onlineCtx.room.hostSend('chalk-shot', {
                pieces: piecesSnapshot(),
                shots: s.shots.slice(),
                turn: s.turn,
                phase: 'flying',
                winner: null,
                projectile: {
                    x: p.x, y: p.y, vx: p.vx, vy: p.vy,
                    age: p.age, bounces: p.bounces, r: p.r, owner: p.owner,
                },
            });
        }

        function canAim() {
            if (!s || s.phase !== 'aim') return false;
            if (!onlineCtx) return true;
            return s.turn === onlineCtx.info.selfIndex;
        }

        function applyOnlineState(payload, ctx) {
            if (!ctx || !payload || !Array.isArray(payload.pieces) || !Array.isArray(payload.shots)) return;
            onlineCtx = ctx;
            restartBtn.hidden = true;
            s.pieces = payload.pieces.map((piece) => ({
                owner: Number(piece.owner), x: Number(piece.x), y: Number(piece.y),
                angle: Number(piece.angle), alive: Boolean(piece.alive), r: Number(piece.r) || 23,
            }));
            s.shots = payload.shots.map((value) => Number(value) || 0);
            s.turn = Number(payload.turn) || 0;
            s.phase = payload.phase === 'over' ? 'over' : 'aim';
            s.winner = s.phase === 'over' && payload.winner !== null ? Number(payload.winner) : null;
            s.projectile = null;
            s.aim = null;
            s.bits = [];
            updateHud();
            draw();
            if (s.phase === 'over') {
                showFlash(resultFlashText(), 6000);
                flashEl.classList.add('is-show');
            } else {
                flashEl.classList.remove('is-show');
            }
        }

        function startOnlineShot(payload, ctx) {
            if (!ctx || !payload || ctx.info.isHost || payload.from !== ctx.info.hostId) return;
            if (!s || s.phase === 'over' || !payload.projectile) return;
            const raw = payload.projectile;
            const projectile = {
                x: Number(raw.x), y: Number(raw.y), vx: Number(raw.vx), vy: Number(raw.vy),
                age: Number(raw.age) || 0, bounces: Number(raw.bounces) || 0,
                r: Number(raw.r) || 10, owner: Number(raw.owner),
            };
            const turn = Number(payload.turn);
            if (![projectile.x, projectile.y, projectile.vx, projectile.vy].every(Number.isFinite)) return;
            if (![0, 1].includes(projectile.owner) || projectile.owner !== turn) return;
            if (Array.isArray(payload.pieces)) {
                s.pieces = payload.pieces.map((piece) => ({
                    owner: Number(piece.owner), x: Number(piece.x), y: Number(piece.y),
                    angle: Number(piece.angle), alive: Boolean(piece.alive), r: Number(piece.r) || 23,
                }));
            }
            if (Array.isArray(payload.shots)) s.shots = payload.shots.map((value) => Number(value) || 0);
            onlineCtx = ctx;
            restartBtn.hidden = true;
            s.turn = turn;
            s.phase = 'flying';
            s.aim = null;
            s.winner = null;
            s.bits = [];
            s.projectile = projectile;
            updateHud();
        }

        function startHostDuel(ctx) {
            if (!ctx?.info?.isHost) return;
            onlineCtx = ctx;
            restartBtn.hidden = false;
            active = true;
            s = null;
            newMatch();
            broadcastOnlineState();
        }

        function handleRoomEvent(kind, payload, ctx) {
            if (!ctx || !payload) return;
            if (kind === 'chalk-shot') {
                startOnlineShot(payload, ctx);
                return;
            }
            if (kind === 'chalk-state') {
                if (ctx.info.isHost || payload.from !== ctx.info.hostId) return;
                applyOnlineState(payload, ctx);
                return;
            }
            if (kind !== 'chalk-fire' || !onlineCtx?.info?.isHost) return;
            if (!s || s.phase !== 'aim' || s.turn !== 1) return;
            if (payload.from !== onlineCtx.info.players[1] || Number(payload.turn) !== s.turn) return;
            const point = payload.point;
            if (!point || !Number.isFinite(Number(point.x)) || !Number.isFinite(Number(point.y))) return;
            if (!fire({ x: Number(point.x), y: Number(point.y) })) s.aim = null;
        }

        function step(dt) {
            const p = s.projectile;
            if (!p) return;
            const visualOnly = Boolean(onlineCtx && !onlineCtx.info.isHost);
            const steps = Math.max(1, Math.ceil(dt / .005));
            const d = dt / steps;
            for (let n = 0; n < steps; n += 1) {
                if (!s.projectile) return;
                p.vy += GRAVITY * d;
                p.x += p.vx * d;
                p.y += p.vy * d;
                p.age += d;
                if (p.y + p.r > FLOOR) {
                    p.y = FLOOR - p.r;
                    p.vy = -Math.abs(p.vy) * .42;
                    p.vx *= .82;
                    p.bounces += 1;
                    if (p.bounces >= 3) {
                        if (visualOnly) {
                            s.projectile = null;
                            updateHud();
                        } else {
                            finishShot();
                        }
                        return;
                    }
                }
                if (p.x - p.r < 0) { p.x = p.r; p.vx = Math.abs(p.vx) * .45; }
                if (p.x + p.r > W) { p.x = W - p.r; p.vx = -Math.abs(p.vx) * .45; }
                if (p.y - p.r < 0) { p.y = p.r; p.vy = Math.abs(p.vy) * .45; }

                if (!visualOnly) {
                    for (const piece of s.pieces) {
                        if (!piece.alive || piece.owner === p.owner) continue;
                        const dx = piece.x - p.x, dy = piece.y - p.y;
                        if (dx * dx + dy * dy < (piece.r + p.r) * (piece.r + p.r)) {
                            piece.alive = false;
                            addBits(piece.x, piece.y, colors[piece.owner]);
                            finishShot();
                            return;
                        }
                    }
                }
                if (p.age > 6.5 || p.x < -80 || p.x > W + 80 || p.y > H + 80) {
                    if (visualOnly) {
                        s.projectile = null;
                        updateHud();
                    } else {
                        finishShot();
                    }
                    return;
                }
            }
        }

        function drawBackground() {
            ctx.fillStyle = '#1E5C47';
            ctx.fillRect(0, 0, W, H);
            // faint chalk ghost doodles
            ctx.save();
            ctx.strokeStyle = 'rgba(255,247,226,.12)';
            ctx.lineWidth = 4;
            for (let i = 0; i < 7; i += 1) {
                const x = 110 + i * 130, y = 110 + (i % 2) * 65;
                ctx.beginPath(); ctx.arc(x, y, 18 + (i % 3) * 8, .2, Math.PI * 1.45); ctx.stroke();
            }
            ctx.font = '700 22px ' + fonts.type;
            ctx.fillStyle = 'rgba(255,247,226,.2)';
            ctx.fillText('x = ?', 460, 112);
            ctx.fillText('a² + b² = c²', 700, 70);
            ctx.restore();

            ctx.fillStyle = '#123D31';
            ctx.fillRect(0, FLOOR, W, H - FLOOR);
            ctx.strokeStyle = 'rgba(255,247,226,.28)';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(0, FLOOR); ctx.lineTo(W, FLOOR); ctx.stroke();
            ctx.beginPath();
            for (let x = 0; x < W; x += 28) { const y = FLOOR + 18 + Math.sin(x * .05) * 4; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
            ctx.stroke();
        }

        function drawChalk(piece) {
            if (!piece.alive) return;
            ctx.save();
            ctx.translate(piece.x, piece.y);
            ctx.rotate(piece.angle);
            roundRect(ctx, -28, -11, 56, 22, 8);
            ctx.fillStyle = colors[piece.owner];
            ctx.fill();
            ctx.strokeStyle = '#17202a';
            ctx.lineWidth = 4;
            ctx.stroke();
            ctx.strokeStyle = 'rgba(23,32,42,.26)';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(-13, -4); ctx.lineTo(-6, 3); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(8, -5); ctx.lineTo(15, 2); ctx.stroke();
            ctx.restore();
        }

        function drawTitle() {
            ctx.save();
            ctx.fillStyle = '#FFF7E2';
            ctx.font = '700 20px ' + fonts.type;
            ctx.fillText('CHALK WARS', 35, 48);
            ctx.fillStyle = 'rgba(255,247,226,.5)';
            ctx.font = '600 13px ' + fonts.type;
            ctx.fillText('DRAG TO AIM  ·  RELEASE TO FIRE', 35, 70);
            ctx.restore();
        }

        function drawLauncher(owner) {
            const l = launch[owner];
            ctx.save();
            ctx.fillStyle = 'rgba(0,0,0,.22)';
            ctx.beginPath(); ctx.ellipse(l.x, l.y + 30, 35, 8, 0, 0, Math.PI * 2); ctx.fill();
            roundRect(ctx, l.x - 19, l.y - 6, 38, 14, 7);
            ctx.fillStyle = '#FFD83D';
            ctx.fill();
            ctx.strokeStyle = '#17202a'; ctx.lineWidth = 3.5; ctx.stroke();
            ctx.restore();
        }

        function drawAimLine() {
            if (!s.aim || s.phase !== 'aim' || !aimVector(s.aim)) return;
            const l = launch[s.turn];
            ctx.save();
            ctx.globalAlpha = .8;
            ctx.strokeStyle = colors[s.turn];
            ctx.lineWidth = 2.8;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(l.x, l.y);
            ctx.lineTo(s.aim.x, s.aim.y);
            ctx.stroke();
            ctx.restore();
        }

        function draw() {
            drawBackground();
            drawTitle();
            drawLauncher(0); drawLauncher(1);
            for (const p of s.pieces) drawChalk(p);
            if (s.projectile) {
                const p = s.projectile;
                ctx.save();
                ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fillStyle = '#fff'; ctx.fill();
                ctx.strokeStyle = '#17202a'; ctx.lineWidth = 3; ctx.stroke();
                ctx.restore();
            }
            drawAimLine();
            for (const b of s.bits) {
                ctx.save(); ctx.globalAlpha = clamp(b.life * 2, 0, 1);
                ctx.translate(b.x, b.y); ctx.rotate(b.spin); ctx.fillStyle = b.color;
                ctx.fillRect(-b.size / 2, -b.size / 2, b.size, b.size * .7); ctx.restore();
            }
        }

        function loop(now) {
            if (!active) return;
            const dt = Math.min(.034, Math.max(0, (now - last) / 1000));
            last = now;
            if (s.phase === 'flying') step(dt);
            for (const b of s.bits) { b.vy += 800 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; b.spin += dt * 5; }
            s.bits = s.bits.filter((b) => b.life > 0);
            draw();
            raf = requestAnimationFrame(loop);
        }

        canvas.addEventListener('pointerdown', (e) => {
            if (!active || !canAim()) return;
            e.preventDefault();
            s.aim = canvasPoint(canvas, e, W, H);
        });
        window.addEventListener('pointermove', (e) => {
            if (!active || !canAim() || !s.aim) return;
            s.aim = canvasPoint(canvas, e, W, H);
        });
        window.addEventListener('pointerup', (e) => {
            if (!active || !canAim() || !s.aim) return;
            e.preventDefault();
            const point = canvasPoint(canvas, e, W, H);
            if (onlineCtx && !onlineCtx.info.isHost) {
                if (!aimVector(point)) { s.aim = null; return; }
                onlineCtx.room.send('chalk-fire', { turn: s.turn, point });
                s.phase = 'flying';
                s.aim = null;
                updateHud();
                return;
            }
            if (!fire(point)) s.aim = null;
        });
        window.addEventListener('pointercancel', () => { if (s && s.phase === 'aim') s.aim = null; });
        restartBtn.addEventListener('click', () => {
            if (onlineCtx && !onlineCtx.info.isHost) return;
            newMatch();
            broadcastOnlineState();
        });

        function start() {
            stop();
            active = true;
            s = null;
            onlineCtx = null;
            restartBtn.hidden = false;
            newMatch();
            raf = requestAnimationFrame(loop);
        }
        function stop() {
            active = false;
            cancelAnimationFrame(raf);
            clearTimeout(flashTimer);
            flashEl.classList.remove('is-show');
        }
        return {
            start, stop,
            online: {
                startHostDuel,
                handleRoomEvent,
                clear() { onlineCtx = null; restartBtn.hidden = false; },
                abort() {
                    onlineCtx = null;
                    restartBtn.hidden = false;
                    if (active) newMatch();
                },
            },
            debug: { state: () => s, fire, newMatch },
        };
    }

    // ---------------------------------------------------------------------
    // Lobby / shared wiring
    // ---------------------------------------------------------------------
    const titles = {
        paper: 'Paper Ball Threes', teacher: 'Teacher Turned Around',
        telephone: 'Doodle Telephone', chalk: 'Chalk Wars', color: 'Colour Trap',
    };
    const games = {
        paper: createPaperGame(),
        teacher: createTeacherGame(),
        telephone: createTelephoneGame(),
        chalk: createChalkGame(),
        color: createColorGame(),
    };
    let activeId = null;

    const onlineConfigs = {
        telephone: {
            title: 'Doodle Telephone',
            intro: 'Play from separate devices. Create a room for 2–8 players, or quick match with one random player.',
            minPlayers: 2, maxPlayers: 8, startLabel: 'Start a chain →',
        },
        chalk: {
            title: 'Chalk Wars',
            intro: 'Play this duel on two devices. Create a private room for a friend, or quick match with a random opponent.',
            minPlayers: 2, maxPlayers: 2, startLabel: 'Start the duel →',
        },
    };
    const onlineDialog = $('#pg-room-dialog');
    const onlineTitle = $('#pg-room-title');
    const onlineIntro = $('#pg-room-intro');
    const roomChooser = $('#pg-room-chooser');
    const roomLobby = $('#pg-room-lobby');
    const roomSearch = $('#pg-room-search');
    const roomCodeInput = $('#pg-room-code-input');
    const roomCodeView = $('#pg-room-code-view');
    const roomStatus = $('#pg-room-status');
    const roomYou = $('#pg-room-you');
    const roomPlayers = $('#pg-room-players');
    const roomMessage = $('#pg-room-message');
    const roomCreate = $('#pg-room-create');
    const roomQuick = $('#pg-room-quick');
    const roomQuickCancel = $('#pg-room-quick-cancel');
    const quickTitle = $('#pg-quick-title');
    const quickStatus = $('#pg-quick-status');
    const quickRadar = $('.pg-room-radar', roomSearch);
    const roomJoinForm = $('#pg-room-join-form');
    const roomJoin = roomJoinForm.querySelector('button[type="submit"]');
    const roomStart = $('#pg-room-start');
    const roomCopy = $('#pg-room-copy');
    const roomLeave = $('#pg-room-leave');
    const roomClose = $('#pg-room-close');
    const phoneOnlineRoster = $('#phone-online-roster');
    const chalkOnlineRoster = $('#chalk-online-roster');
    const onlineOpenButtons = $$('[id$="-online-open"]');
    const noticeEl = $('#pg-notice');
    let onlineSession = null;
    let quickSession = null;
    let dialogGameId = null;
    let roomRequestId = 0;
    let noticeTimer = 0;

    function showNotice(text) {
        if (!noticeEl || !text) return;
        noticeEl.textContent = text;
        noticeEl.hidden = false;
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => { noticeEl.hidden = true; }, 4200);
    }

    function setRoomMessage(text, error = false) {
        roomMessage.textContent = text || '';
        roomMessage.classList.toggle('is-error', Boolean(error));
    }

    function setDialogBusy(busy) {
        onlineDialog.dataset.busy = busy ? '1' : '0';
        roomCreate.disabled = busy;
        roomQuick.disabled = busy;
        roomJoin.disabled = busy;
        roomCodeInput.disabled = busy;
    }

    function setOnlineButtons(disabled) {
        onlineOpenButtons.forEach((button) => { button.disabled = disabled; });
        document.body.classList.toggle('pg-online-active', Boolean(disabled));
    }

    function stopQuickSearch() {
        const search = quickSession;
        if (!search) return false;
        quickSession = null;
        roomRequestId += 1;
        try { search.controller?.cancel?.(); } catch { /* already stopping */ }
        return true;
    }

    function clearInviteQuery() {
        try {
            const url = new URL(location.href);
            if (!url.searchParams.has('room')) return;
            url.searchParams.delete('room');
            history.replaceState(null, '', url.pathname + url.search + url.hash);
        } catch { /* file:// or history unavailable */ }
    }

    function makeOnlineContext(room) {
        return {
            gameId: room.gameId,
            room,
            info: {
                code: room.code, gameId: room.gameId, selfId: room.selfId, isHost: room.isHost,
                hostId: room.hostId, players: room.players.slice(), selfIndex: room.selfIndex,
                profiles: { ...(room.profiles || {}) },
                locked: room.locked, full: room.full, maxPlayers: room.maxPlayers,
            },
        };
    }

    function canStartOnline(info, config) {
        if (!info || !info.isHost || info.locked) return false;
        if (config.maxPlayers === 2) return info.players.length === 2;
        return info.players.length >= config.minPlayers && info.players.length <= config.maxPlayers;
    }

    function playerCard(info, id, index, showHost = true) {
        const profile = normalizeGameProfile(info.profiles?.[id]);
        const item = document.createElement('li');
        item.className = 'pg-player-chip';
        if (id === info.selfId) item.classList.add('is-you');
        const order = document.createElement('span');
        order.className = 'pg-player-order';
        order.textContent = String(index + 1);
        const copy = document.createElement('span');
        copy.className = 'pg-player-copy';
        const line = document.createElement('span');
        line.className = 'pg-player-line';
        const name = document.createElement('strong');
        name.className = 'pg-player-name';
        name.textContent = profile.name || 'Player ' + (index + 1);
        name.title = name.textContent;
        line.append(name);
        const badge = membershipBadge(profile);
        if (badge) line.append(badge);
        copy.append(line);
        const tags = [];
        if (showHost && id === info.hostId) tags.push('host');
        if (id === info.selfId) tags.push('you');
        if (tags.length) {
            const tagRow = document.createElement('span');
            tagRow.className = 'pg-player-tags';
            tags.forEach((text) => {
                const tag = document.createElement('small');
                tag.textContent = text;
                tagRow.append(tag);
            });
            copy.append(tagRow);
        }
        item.append(order, gameAvatar(profile, 34), copy);
        return item;
    }

    function hideOnlineRosters() {
        [phoneOnlineRoster, chalkOnlineRoster].forEach((roster) => {
            if (!roster) return;
            roster.hidden = true;
            roster.replaceChildren();
        });
    }

    function renderOnlineRoster(session) {
        if (!session?.started) {
            hideOnlineRosters();
            return;
        }
        const gameId = session.gameId;
        const target = gameId === 'telephone' ? phoneOnlineRoster : gameId === 'chalk' ? chalkOnlineRoster : null;
        const other = gameId === 'telephone' ? chalkOnlineRoster : gameId === 'chalk' ? phoneOnlineRoster : null;
        if (other) {
            other.hidden = true;
            other.replaceChildren();
        }
        if (!target) {
            hideOnlineRosters();
            return;
        }
        target.replaceChildren();
        session.ctx.info.players.forEach((id, index) => {
            target.append(playerCard(session.ctx.info, id, index, !session.quick));
        });
        target.hidden = target.children.length === 0;
    }

    function renderRoomChooser(gameId, code = '') {
        const config = onlineConfigs[gameId];
        if (!config) return;
        dialogGameId = gameId;
        onlineTitle.textContent = config.title;
        onlineIntro.textContent = config.intro;
        roomClose.hidden = false;
        roomChooser.hidden = false;
        roomLobby.hidden = true;
        roomSearch.hidden = true;
        quickTitle.textContent = 'Looking for another player…';
        quickStatus.textContent = "We'll pair you with the next person who picks quick match. Your game starts automatically.";
        quickRadar.hidden = false;
        roomQuickCancel.hidden = false;
        roomCodeInput.value = window.IYSPlaygroundRooms.normalizeCode(code);
        setRoomMessage(roomCodeInput.value ? 'Join room ' + roomCodeInput.value + ' to enter.' : '');
        setDialogBusy(false);
    }

    function renderRoomLobby(info) {
        const gameId = onlineSession?.gameId || dialogGameId;
        const config = onlineConfigs[gameId];
        if (!config) return;
        const quick = Boolean(onlineSession?.quick);
        roomClose.hidden = true;
        roomChooser.hidden = true;
        roomLobby.hidden = false;
        roomSearch.hidden = true;
        roomCodeView.textContent = info.code;
        roomYou.textContent = info.selfIndex >= 0
            ? 'You are ' + playerNameFor(info, info.selfIndex) + (info.isHost && !quick ? ' · host' : '')
            : '';
        roomPlayers.replaceChildren();
        info.players.forEach((id, index) => {
            roomPlayers.append(playerCard(info, id, index, !quick));
        });

        const count = info.players.length;
        if (info.locked) {
            roomStatus.textContent = 'Game in progress.';
        } else if (quick) {
            roomStatus.textContent = 'Match found — starting the game…';
        } else if (info.isHost) {
            if (gameId === 'chalk') {
                roomStatus.textContent = count === 2 ? 'Both players are here.' : 'Waiting for the second player…';
            } else {
                roomStatus.textContent = count >= config.minPlayers
                    ? 'Everyone is here — start when you are ready.'
                    : 'Waiting for at least one more player…';
            }
        } else {
            roomStatus.textContent = 'Waiting for the host to start…';
        }
        roomStart.hidden = quick || !info.isHost;
        roomStart.disabled = !canStartOnline(info, config);
        roomStart.textContent = config.startLabel;
    }

    function renderQuickSearch() {
        const config = onlineConfigs[dialogGameId];
        if (!config) return;
        onlineIntro.textContent = 'One random player, one quick game. No room code needed.';
        roomClose.hidden = false;
        roomChooser.hidden = true;
        roomLobby.hidden = true;
        roomSearch.hidden = false;
        quickTitle.textContent = 'Looking for another player…';
        quickStatus.textContent = "We'll pair you with the next person who picks quick match. Your game starts automatically.";
        quickRadar.hidden = false;
        roomQuickCancel.hidden = false;
        setRoomMessage('');
        setDialogBusy(true);
    }

    function renderQuickMatched() {
        if (!onlineConfigs[dialogGameId]) return;
        onlineIntro.textContent = 'One random player, one quick game. No room code needed.';
        roomClose.hidden = false;
        roomChooser.hidden = true;
        roomLobby.hidden = true;
        roomSearch.hidden = false;
        quickTitle.textContent = 'Match found — starting…';
        quickStatus.textContent = 'You are paired. The game starts automatically for both players.';
        quickRadar.hidden = true;
        roomQuickCancel.hidden = true;
        setRoomMessage('');
        setDialogBusy(true);
    }

    function onlineRoomHandlers() {
        return {
            onLobby(info) {
                const session = onlineSession;
                if (!session || session.room.code !== info.code) return;
                session.ctx.info = info;
                if (session.started) renderOnlineRoster(session);
                else if (!session.quick) renderRoomLobby(info);
            },
            onEvent(kind, payload) { handleOnlineRoomEvent(kind, payload); },
            onHostLeft() { handleHostLeft(); },
            onPlayerLeave() {
                const session = onlineSession;
                if (!session || !session.ctx.info.isHost) return;
                endOnlineSession(
                    session.quick ? 'Your partner left, so the match closed.' : 'A player left, so the room closed.',
                    { hostAbort: true },
                );
            },
            onError(message) {
                if (onlineSession) showNotice(message);
            },
        };
    }

    function openOnlineDialog(gameId, code = '') {
        if (!onlineConfigs[gameId] || !games[gameId]?.online) return;
        getSelfProfile();
        if (onlineSession) {
            if (!onlineDialog.open) onlineDialog.showModal();
            if (onlineSession.quick) {
                if (onlineSession.started) {
                    if (onlineDialog.open) onlineDialog.close();
                } else {
                    renderQuickMatched();
                }
            } else {
                renderRoomLobby(onlineSession.ctx.info);
            }
            return;
        }
        renderRoomChooser(gameId, code);
        if (!onlineDialog.open) onlineDialog.showModal();
        if (roomCodeInput.value) roomCodeInput.focus();
        else roomCreate.focus();
    }

    function closeOnlineDialog() {
        if (onlineSession) {
            endOnlineSession('', {});
            return;
        }
        if (stopQuickSearch()) {
            setDialogBusy(false);
            if (onlineDialog.open) onlineDialog.close();
            clearInviteQuery();
            return;
        }
        roomRequestId += 1;
        setDialogBusy(false);
        if (onlineDialog.open) onlineDialog.close();
        clearInviteQuery();
    }

    function endOnlineSession(message = '', options = {}) {
        const session = onlineSession;
        if (!session) {
            stopQuickSearch();
            setDialogBusy(false);
            hideOnlineRosters();
            if (onlineDialog.open) onlineDialog.close();
            return;
        }
        onlineSession = null;
        roomRequestId += 1;
        hideOnlineRosters();
        setDialogBusy(false);
        if (onlineDialog.open) onlineDialog.close();
        setOnlineButtons(false);
        clearInviteQuery();
        games[session.gameId]?.online?.abort?.();
        (async () => {
            if (options.hostAbort && session.ctx.info.isHost) {
                const closeMessage = message || (session.quick ? 'The match closed.' : 'The online room closed.');
                try { await session.room.hostSend('room-abort', { message: closeMessage }); } catch { /* room is closing */ }
            }
            try { await session.room.leave(); } catch { /* already gone */ }
            if (message) showNotice(message);
        })();
    }

    async function createOnlineRoom() {
        if (onlineSession || onlineDialog.dataset.busy === '1') return;
        const gameId = dialogGameId;
        const config = onlineConfigs[gameId];
        if (!config) return;
        const request = ++roomRequestId;
        setDialogBusy(true);
        setRoomMessage('Creating a room…');
        const profile = await getSelfProfile();
        if (request !== roomRequestId || !onlineDialog.open) return;
        try {
            const room = await window.IYSPlaygroundRooms.createRoom({
                gameId, maxPlayers: config.maxPlayers, handlers: onlineRoomHandlers(), profile,
            });
            if (request !== roomRequestId || !onlineDialog.open) {
                room.leave();
                return;
            }
            const session = { gameId, room, ctx: makeOnlineContext(room), started: false, quick: false };
            onlineSession = session;
            setDialogBusy(false);
            setOnlineButtons(true);
            setRoomMessage('');
            clearInviteQuery();
            room.arm?.();
            if (onlineSession !== session || session.started) return;
            renderRoomLobby(session.ctx.info);
        } catch (error) {
            if (request !== roomRequestId) return;
            setDialogBusy(false);
            setRoomMessage(error?.message || 'Could not create a room.', true);
        }
    }

    async function joinOnlineRoom(rawCode) {
        if (onlineSession || onlineDialog.dataset.busy === '1') return;
        const code = window.IYSPlaygroundRooms.normalizeCode(rawCode);
        if (code.length !== window.IYSPlaygroundRooms.codeLength) {
            setRoomMessage('Enter a 5-character room code.', true);
            roomCodeInput.focus();
            return;
        }
        const gameId = dialogGameId;
        const config = onlineConfigs[gameId];
        if (!config) return;
        const request = ++roomRequestId;
        setDialogBusy(true);
        setRoomMessage('Joining room…');
        const profile = await getSelfProfile();
        if (request !== roomRequestId || !onlineDialog.open) return;
        try {
            const room = await window.IYSPlaygroundRooms.joinRoom({
                gameId, code, handlers: onlineRoomHandlers(), profile,
            });
            if (request !== roomRequestId || !onlineDialog.open) {
                room.leave();
                return;
            }
            const session = { gameId, room, ctx: makeOnlineContext(room), started: false, quick: false };
            onlineSession = session;
            setDialogBusy(false);
            setOnlineButtons(true);
            setRoomMessage('');
            clearInviteQuery();
            room.arm?.();
            if (onlineSession !== session || session.started) return;
            renderRoomLobby(session.ctx.info);
        } catch (error) {
            if (request !== roomRequestId) return;
            setDialogBusy(false);
            setRoomMessage(error?.message || 'Could not join that room.', true);
        }
    }

    async function startQuickMatch() {
        if (onlineSession || quickSession || onlineDialog.dataset.busy === '1') return;
        const gameId = dialogGameId;
        if (!onlineConfigs[gameId]) return;
        const request = ++roomRequestId;
        renderQuickSearch();
        const search = { gameId, request, controller: null };
        quickSession = search;

        const profile = await getSelfProfile();
        if (quickSession !== search || request !== roomRequestId || !onlineDialog.open) return;

        let controller;
        try {
            controller = window.IYSPlaygroundRooms.quickMatch({
                gameId, handlers: onlineRoomHandlers(), profile,
            });
        } catch (error) {
            if (quickSession === search) quickSession = null;
            setDialogBusy(false);
            renderRoomChooser(gameId);
            setRoomMessage(error?.message || 'Could not start quick match.', true);
            return;
        }

        search.controller = controller;
        controller.promise.then((room) => {
            if (quickSession !== search || request !== roomRequestId || !onlineDialog.open) {
                if (quickSession === search) quickSession = null;
                try { room.leave(); } catch { /* already gone */ }
                return;
            }
            quickSession = null;
            const session = {
                gameId, room, ctx: makeOnlineContext(room), started: false, quick: true,
            };
            onlineSession = session;
            setDialogBusy(false);
            setOnlineButtons(true);
            setRoomMessage('');
            clearInviteQuery();
            room.arm?.();
            if (onlineSession !== session || session.started) return;
            renderQuickMatched();
            if (session.ctx.info.isHost) startOnlineFromLobby();
        }).catch((error) => {
            if (quickSession !== search || request !== roomRequestId) return;
            quickSession = null;
            if (error?.name === 'AbortError') return;
            setDialogBusy(false);
            renderRoomChooser(gameId);
            setRoomMessage(error?.message || 'Could not start quick match. Check your connection and try again.', true);
        });
    }

    async function startOnlineFromLobby() {
        const session = onlineSession;
        if (!session || !session.ctx.info.isHost || session.started) return;
        const config = onlineConfigs[session.gameId];
        if (!config || !canStartOnline(session.ctx.info, config)) return;
        session.started = true;
        roomStart.disabled = true;
        await session.room.lock(true);
        if (onlineSession !== session) return;
        if (onlineDialog.open) onlineDialog.close();
        setOnlineButtons(true);
        renderOnlineRoster(session);
        try {
            if (session.gameId === 'telephone') games.telephone.online.startHostRound(session.ctx);
            else games.chalk.online.startHostDuel(session.ctx);
        } catch (error) {
            endOnlineSession('Could not start the online game.', {});
        }
    }

    function handleOnlineRoomEvent(kind, payload) {
        const session = onlineSession;
        if (!session || !payload) return;
        if (kind === 'room-abort') {
            if (payload.from !== session.ctx.info.hostId) return;
            endOnlineSession(payload.message || (session.quick ? 'The match closed.' : 'The online room closed.'), {});
            return;
        }
        if (!session.started && (kind === 'telephone-start' || kind === 'chalk-state')) {
            session.started = true;
            if (onlineDialog.open) onlineDialog.close();
            setOnlineButtons(true);
            renderOnlineRoster(session);
        }
        const controller = games[session.gameId]?.online;
        controller?.handleRoomEvent?.(kind, payload, session.ctx);
    }

    function handleHostLeft() {
        if (!onlineSession) return;
        endOnlineSession(onlineSession.quick ? 'Your partner left, so the match closed.' : 'The host closed the room.', {});
    }

    async function copyInviteLink() {
        const session = onlineSession;
        if (!session) return;
        const url = new URL(location.href);
        url.search = '';
        url.searchParams.set('room', session.room.code);
        url.hash = session.gameId;
        const link = url.href;
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(link);
            } else {
                const field = document.createElement('textarea');
                field.value = link;
                field.style.position = 'fixed';
                field.style.opacity = '0';
                document.body.append(field);
                field.select();
                if (!document.execCommand('copy')) throw new Error('copy failed');
                field.remove();
            }
            setRoomMessage('Invite link copied.');
        } catch {
            setRoomMessage('Could not copy it. Share room code ' + session.room.code + '.', true);
        }
    }

    onlineOpenButtons.forEach((button) => {
        const id = button.id === 'phone-online-open' ? 'telephone' : 'chalk';
        button.addEventListener('click', () => openOnlineDialog(id));
    });
    roomCreate.addEventListener('click', createOnlineRoom);
    roomQuick.addEventListener('click', startQuickMatch);
    roomQuickCancel.addEventListener('click', () => {
        if (!stopQuickSearch()) return;
        setDialogBusy(false);
        renderRoomChooser(dialogGameId);
    });
    roomJoinForm.addEventListener('submit', (event) => {
        event.preventDefault();
        joinOnlineRoom(roomCodeInput.value);
    });
    roomCodeInput.addEventListener('input', () => {
        roomCodeInput.value = window.IYSPlaygroundRooms.normalizeCode(roomCodeInput.value);
    });
    roomStart.addEventListener('click', startOnlineFromLobby);
    roomCopy.addEventListener('click', copyInviteLink);
    roomLeave.addEventListener('click', closeOnlineDialog);
    roomClose.addEventListener('click', closeOnlineDialog);
    onlineDialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        closeOnlineDialog();
    });

    // Warm the public profile early so opening an online room does not wait
    // on the network when a player clicks Create / Join / Quick match.
    getSelfProfile();

    function refreshBestLabels() {
        $$('[data-best]').forEach((el) => {
            const id = el.dataset.best;
            const value = bestStore.read(id);
            if (!value) { el.textContent = 'Best —'; return; }
            el.textContent = 'Best ' + (id === 'teacher' ? value.toFixed(1) + 's' : value);
        });
    }

    function openGame(id) {
        if (!games[id]) return;
        if (onlineSession && activeId && activeId !== id) endOnlineSession('', {});
        if (activeId && activeId !== id) games[activeId].stop();
        activeId = id;
        $('#pg-lobby').hidden = true;
        $$('.pg-game').forEach((section) => { section.hidden = section.dataset.game !== id; });
        games[id].start();
        document.body.classList.add('pg-game-open');
        document.title = titles[id] + ' — IYS Playground';
        try { history.replaceState(null, '', location.pathname + location.search + '#' + id); } catch { /* file URL */ }
        window.scrollTo(0, 0);
        $('#pg-main').focus({ preventScroll: true });
    }

    function closeGame() {
        if (onlineSession) endOnlineSession('', {});
        if (activeId) games[activeId].stop();
        activeId = null;
        $$('.pg-game').forEach((section) => { section.hidden = true; });
        $('#pg-lobby').hidden = false;
        document.body.classList.remove('pg-game-open');
        document.title = 'IYS Playground';
        try { history.replaceState(null, '', location.pathname + location.search); } catch { /* file URL */ }
        refreshBestLabels();
        window.scrollTo(0, 0);
    }

    $$('[data-open-game]').forEach((button) => {
        button.addEventListener('click', () => openGame(button.dataset.openGame));
    });
    $$('[data-back]').forEach((button) => button.addEventListener('click', closeGame));
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && activeId && !onlineDialog.open && !e.target.closest('input, textarea')) closeGame();
    });

    refreshBestLabels();
    const inviteCode = window.IYSPlaygroundRooms.normalizeCode(new URLSearchParams(location.search).get('room') || '');
    const initialGame = location.hash.replace('#', '') || (inviteCode ? 'telephone' : '');
    if (games[initialGame]) openGame(initialGame);
    if (inviteCode && onlineConfigs[initialGame]) openOnlineDialog(initialGame, inviteCode);

    // A tiny hook for the local browser tests in the IYS repo.
    window.IYSPlayground = { openGame, closeGame, games, online: { open: openOnlineDialog, state: () => onlineSession } };
})();
