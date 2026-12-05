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
    const gate = document.getElementById(name === 'unwrap' ? 'unwrapGate' : 'gingerGate');
    if (gate) gate.hidden = false;

    // 让整个金色框完整出现在窗口里
    requestAnimationFrame(() => {
      stages[name]?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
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

  const GIFT_IMG = 'emoji/gift.webp';
  const SPARK_IMG = 'emoji/sparkle.webp';

  function giftMarkup() {
    return `<img src="${GIFT_IMG}" alt="" draggable="false">
            <img class="spark" src="${SPARK_IMG}" alt="" draggable="false">`;
  }

  function buildGifts() {
    grid.innerHTML = '';
    for (let i = 0; i < 9; i += 1) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'gift';
      button.setAttribute('aria-label', 'Gift');
      button.innerHTML = giftMarkup();
      button.style.order = String(i);
      button.dataset.busy = '0';
      button.addEventListener('click', () => unwrapGift(button));
      grid.append(button);
    }
  }

  function unwrapGift(button) {
    if (!unwrapRunning || button.dataset.busy === '1') return;

    button.dataset.busy = '1';
    button.classList.add('is-open');
    unwrapCount += 1;
    $('unwrapCount').textContent = String(unwrapCount);

    setTimeout(() => {
      if (!unwrapRunning) return;

      button.classList.remove('is-open');
      button.innerHTML = giftMarkup();

      const img = button.querySelector('img');
      if (img) {
        const tilt = (Math.random() * 10 - 5).toFixed(1);
        const scale = (0.92 + Math.random() * 0.14).toFixed(2);
        img.style.transform = `rotate(${tilt}deg) scale(${scale})`;
      }

      // 随机挪到别的格子里
      button.style.order = String(Math.floor(Math.random() * 9));
      button.dataset.busy = '0';
    }, 520);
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
    let note = 'Slow and steady — the presents are not going anywhere.';
    if (rate >= 2.4) note = 'That fast? The wrapping paper could not keep up.';
    else if (rate >= 1.6) note = 'Quick — keep going and 70 is within reach.';
    else if (rate >= 0.9) note = 'Steady pace, and quite elegant about it.';

    if (unwrapCount > best.unwrap) {
      best.unwrap = unwrapCount;
      note += ' New best!';
    }

    try { localStorage.setItem('iys.games.unwrap', '1'); } catch { /* 忽略 */ }
    $('unwrapNote').textContent = note;
    $('unwrapOver').hidden = false;
    paintBest();
  }

  /* ---------------- 吃姜饼人 ---------------- */
  const TABLE_COUNT = 12;
  const COOKIE_IMG = 'emoji/gingerbread.svg';

  let ginger = null;

  function makeCookie() {
    const el = document.createElement('img');
    el.className = 'cookie';
    el.src = COOKIE_IMG;
    el.alt = 'Gingerbread';
    el.draggable = false;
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
      const cookie = table.querySelector('.cookie:not(.caught)');
      if (!cookie) { finishGinger(); return; }

      // 正在被玩家拖着：这轮跳过，别和玩家抢同一个
      if (drag && drag.el === cookie) { scheduleAI(); return; }

      // 立刻标记并计数，避免动画期间被重复抓走
      cookie.classList.add('caught');
      ginger.theirs += 1;
      $('aiScore').textContent = String(ginger.theirs);

      setTimeout(() => {
        cookie.remove();
        $('aiPlate').append(makeCookie());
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
    if (cookie.classList.contains('caught')) return;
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

    if (hit && ginger && !ginger.over && cookie.isConnected && !cookie.classList.contains('caught')) {
      cookie.classList.add('caught');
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

    let verdict = 'Draw';
    let note = 'You and the AI finished level.';
    if (mine > theirs) { verdict = 'You win'; note = `You took ${mine - theirs} more than the AI.`; }
    else if (mine < theirs) { verdict = 'AI wins'; note = `${theirs - mine} short — one more round?`; }

    if (mine > best.ginger) {
      best.ginger = mine;
      note += ' New best!';
    }

    if (mine > theirs) {
      try { localStorage.setItem('iys.games.ginger', '1'); } catch { /* 忽略 */ }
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

  document.querySelectorAll('.start-gate').forEach((gate) => {
    const go = () => {
      if (gate.hidden) return;
      gate.hidden = true;
      if (gate.id === 'unwrapGate') startUnwrap();
      else startGinger();
    };
    gate.addEventListener('click', go);
    gate.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); go(); }
    });
  });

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
