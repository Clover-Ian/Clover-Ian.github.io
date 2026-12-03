/**
 * Christmas 小游戏
 *  1. 拆礼物：30 秒内点开尽可能多的礼物盒
 *  2. 吃姜饼人：把中间的姜饼人拖进自己的盘子，对面 AI 同时抢
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const best = {
    get unwrap() { return Number(localStorage.getItem('iys.game.unwrap') || 0); },
    set unwrap(v) { localStorage.setItem('iys.game.unwrap', String(v)); },
    get ginger() { return Number(localStorage.getItem('iys.game.ginger') || 0); },
    set ginger(v) { localStorage.setItem('iys.game.ginger', String(v)); },
  };

  const picker = $('picker');
  const stages = { unwrap: $('unwrapStage'), ginger: $('gingerStage') };

  function showStage(name) {
    picker.hidden = true;
    Object.entries(stages).forEach(([key, node]) => { node.hidden = key !== name; });
    if (name === 'unwrap') startUnwrap();
    if (name === 'ginger') startGinger();
  }

  function backToPicker() {
    stopUnwrap();
    stopGinger();
    picker.hidden = false;
    Object.values(stages).forEach((node) => { node.hidden = true; });
  }

  /* ---------------- 拆礼物 ---------------- */
  const UNWRAP_SECONDS = 30;
  const grid = $('unwrapGrid');
  let unwrapTimer = null;
  let unwrapEnd = 0;
  let unwrapCount = 0;
  let unwrapRunning = false;

  const giftSVG = (hue) => `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <ellipse cx="50" cy="90" rx="26" ry="5" fill="rgba(0,0,0,.28)"/>
      <rect x="20" y="42" width="60" height="44" rx="6" fill="hsl(${hue} 62% 42%)"/>
      <rect x="18" y="34" width="64" height="14" rx="4" fill="hsl(${hue} 68% 54%)" class="gift-lid"/>
      <rect x="45" y="34" width="10" height="52" fill="#ffd166" opacity=".95"/>
      <path d="M50 34 q-16 -18 -24 -4 q-4 10 24 4 q28 6 24 -4 q-8 -14 -24 4"
            fill="#ffd166" class="gift-lid"/>
    </svg>`;

  function buildGifts() {
    grid.innerHTML = '';
    const hues = [352, 145, 210, 32, 280, 190, 12, 265, 160];
    for (let i = 0; i < 9; i += 1) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'gift';
      button.setAttribute('aria-label', '礼物盒');
      button.innerHTML = giftSVG(hues[i % hues.length]);
      button.addEventListener('click', () => unwrapGift(button, hues[i % hues.length]));
      grid.append(button);
    }
  }

  function unwrapGift(button, hue) {
    if (!unwrapRunning || button.classList.contains('is-open')) return;

    button.classList.add('is-open');
    unwrapCount += 1;
    $('unwrapCount').textContent = String(unwrapCount);

    setTimeout(() => {
      if (!unwrapRunning) return;
      button.classList.remove('is-open');
      button.innerHTML = giftSVG(hue + 14);
    }, 420);
  }

  function tickUnwrap() {
    const left = Math.max(0, unwrapEnd - performance.now());
    const seconds = left / 1000;
    $('unwrapTime').textContent = seconds.toFixed(1);
    $('unwrapRate').textContent = (unwrapCount / Math.max(1, UNWRAP_SECONDS - seconds)).toFixed(1);

    if (left <= 0) finishUnwrap();
    else unwrapTimer = requestAnimationFrame(tickUnwrap);
  }

  function startUnwrap() {
    unwrapRunning = true;
    unwrapCount = 0;
    unwrapEnd = performance.now() + UNWRAP_SECONDS * 1000;
    $('unwrapCount').textContent = '0';
    $('unwrapTime').textContent = UNWRAP_SECONDS.toFixed(1);
    $('unwrapRate').textContent = '0.0';
    $('unwrapOver').hidden = true;
    buildGifts();
    cancelAnimationFrame(unwrapTimer);
    unwrapTimer = requestAnimationFrame(tickUnwrap);
  }

  function stopUnwrap() {
    unwrapRunning = false;
    cancelAnimationFrame(unwrapTimer);
  }

  function finishUnwrap() {
    stopUnwrap();
    $('unwrapTime').textContent = '0.0';
    $('unwrapFinal').textContent = String(unwrapCount);

    const rate = unwrapCount / UNWRAP_SECONDS;
    let note = '慢一点也没关系，礼物不会跑。';
    if (rate >= 2.4) note = '这手速，包装纸都跟不上你。';
    else if (rate >= 1.6) note = '很快了，再练练能上 70 个。';
    else if (rate >= 0.9) note = '中规中矩，礼物拆得挺优雅。';

    if (unwrapCount > best.unwrap) {
      best.unwrap = unwrapCount;
      note += ' 新纪录！';
    }

    $('unwrapNote').textContent = note;
    $('unwrapOver').hidden = false;
    paintBest();
  }

  /* ---------------- 吃姜饼人 ---------------- */
  const TABLE_COUNT = 12;
  const cookieSVG = `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <g fill="#c98a4b" stroke="#8a5b2c" stroke-width="1.6" stroke-linejoin="round">
        <circle cx="32" cy="16" r="9"/>
        <path d="M32 25 q13 2 13 14 v10 q0 4 -4 4 q-4 0 -4 -4 v-6 h-2 v6 q0 4 -4 4 q-4 0 -4 -4 v-6 h-2 v6 q0 4 -4 4 q-4 0 -4 -4 v-6 h-2 v6 q0 4 -4 4 q-4 0 -4 -4 v-6 h-2 v6 q0 4 -4 4 q-4 0 -4 -4 v-6 h-2 v6 q0 4 -4 4 q-4 0 -4 -4 v-10 q0 -12 13 -14 z"/>
      </g>
      <g fill="#2a1a10">
        <circle cx="28" cy="14" r="1.5"/><circle cx="36" cy="14" r="1.5"/>
      </g>
      <path d="M28 20 q4 3 8 0" fill="none" stroke="#8a5b2c" stroke-width="1.4"/>
    </svg>`;

  let ginger = null;

  function makeCookie() {
    const el = document.createElement('div');
    el.className = 'cookie';
    el.innerHTML = cookieSVG;
    return el;
  }

  function startGinger() {
    const table = $('tableItems');
    const myPlate = $('myPlate');
    const aiPlate = $('aiPlate');
    table.innerHTML = '';
    myPlate.innerHTML = '';
    aiPlate.innerHTML = '';

    ginger = { mine: 0, theirs: 0, left: TABLE_COUNT, over: false, timers: [] };
    $('myScore').textContent = '0';
    $('aiScore').textContent = '0';
    $('leftScore').textContent = String(TABLE_COUNT);
    $('gingerOver').hidden = true;

    for (let i = 0; i < TABLE_COUNT; i += 1) {
      const cookie = makeCookie();
      cookie.addEventListener('pointerdown', beginDrag);
      table.append(cookie);
    }

    scheduleAI();
  }

  function stopGinger() {
    if (!ginger) return;
    ginger.over = true;
    ginger.timers.forEach(clearTimeout);
    ginger.timers = [];
  }

  function scheduleAI() {
    if (!ginger || ginger.over) return;
    const delay = 900 + Math.random() * 700;
    const timer = setTimeout(() => {
      if (!ginger || ginger.over) return;
      const table = $('tableItems');
      const cookie = table.querySelector('.cookie');
      if (!cookie) { finishGinger(); return; }

      cookie.classList.add('caught');
      setTimeout(() => {
        cookie.remove();
        $('aiPlate').append(makeCookie());
        ginger.theirs += 1;
        $('aiScore').textContent = String(ginger.theirs);
        checkGingerLeft();
      }, 320);

      scheduleAI();
    }, delay);
    ginger.timers.push(timer);
  }

  function checkGingerLeft() {
    if (!ginger || ginger.over) return;
    const left = $('tableItems').querySelectorAll('.cookie').length;
    ginger.left = left;
    $('leftScore').textContent = String(left);
    if (left === 0) finishGinger();
  }

  /* 拖拽 */
  let drag = null;

  function beginDrag(event) {
    if (!ginger || ginger.over) return;
    const cookie = event.currentTarget;
    const rect = cookie.getBoundingClientRect();

    drag = { el: cookie, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };

    cookie.classList.add('is-drag');
    cookie.style.left = `${rect.left}px`;
    cookie.style.top = `${rect.top}px`;
    cookie.style.width = `${rect.width}px`;
    cookie.style.height = `${rect.height}px`;

    window.addEventListener('pointermove', moveDrag);
    window.addEventListener('pointerup', endDrag, { once: true });
  }

  function moveDrag(event) {
    if (!drag) return;
    drag.el.style.left = `${event.clientX - drag.offsetX}px`;
    drag.el.style.top = `${event.clientY - drag.offsetY}px`;

    const plate = $('gingerArena').querySelector('.ginger-plate--me');
    const r = plate.getBoundingClientRect();
    const over = event.clientX > r.left && event.clientX < r.right &&
                 event.clientY > r.top && event.clientY < r.bottom;
    plate.classList.toggle('is-hot', over);
  }

  function endDrag(event) {
    window.removeEventListener('pointermove', moveDrag);
    if (!drag) return;

    const plate = $('gingerArena').querySelector('.ginger-plate--me');
    const r = plate.getBoundingClientRect();
    const hit = event.clientX > r.left && event.clientX < r.right &&
                event.clientY > r.top && event.clientY < r.bottom;

    plate.classList.remove('is-hot');

    const cookie = drag.el;
    drag = null;

    if (hit && ginger && !ginger.over) {
      cookie.remove();
      $('myPlate').append(makeCookie());
      ginger.mine += 1;
      $('myScore').textContent = String(ginger.mine);
      checkGingerLeft();
    } else {
      // 放下后回到桌面
      cookie.classList.remove('is-drag');
      cookie.style.cssText = '';
    }
  }

  function finishGinger() {
    if (!ginger || ginger.over) return;
    stopGinger();

    const mine = ginger.mine;
    const theirs = ginger.theirs;

    $('gingerMine').textContent = String(mine);
    $('gingerTheirs').textContent = String(theirs);

    let verdict = '平局';
    let note = '你和 AI 一样快。';
    if (mine > theirs) { verdict = '你赢了'; note = `比 AI 多拿了 ${mine - theirs} 个。`; }
    else if (mine < theirs) { verdict = 'AI 赢了'; note = `还差 ${theirs - mine} 个，再来一局。`; }

    if (mine > best.ginger) {
      best.ginger = mine;
      note += ' 新纪录！';
    }

    $('gingerVerdict').textContent = verdict;
    $('gingerNote').textContent = note;
    $('gingerOver').hidden = false;
    paintBest();
  }

  /* ---------------- 绑定 ---------------- */
  function paintBest() {
    $('bestUnwrap').textContent = String(best.unwrap);
    $('bestGinger').textContent = String(best.ginger);
  }

  document.querySelectorAll('[data-start]').forEach((button) => {
    button.addEventListener('click', () => showStage(button.dataset.start));
  });

  document.querySelectorAll('[data-quit]').forEach((button) => {
    button.addEventListener('click', backToPicker);
  });

  document.querySelectorAll('[data-retry]').forEach((button) => {
    button.addEventListener('click', () => showStage(button.dataset.retry));
  });

  paintBest();
})();
