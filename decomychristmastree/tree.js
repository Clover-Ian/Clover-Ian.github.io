/**
 * Decorate my Christmas tree
 * 状态全部存在 URL 的 #d= 里，分享就是复制链接。
 */
(() => {
  const COLORS = [
    ['#e63946', 'Red'], ['#ff8fab', 'Rose'], ['#ffd166', 'Gold'],
    ['#8ecae6', 'Ice'], ['#a06cd5', 'Violet'], ['#2f9e63', 'Pine'],
    ['#fff1e6', 'Cream'], ['#ff9f1c', 'Amber'],
  ];

  const SHAPES = [
    ['bauble', 'Bauble'],
    ['star', 'Star'],
    ['bell', 'Bell'],
    ['candy', 'Candy cane'],
    ['flake', 'Snowflake'],
    ['gift', 'Gift'],
    ['heart', 'Heart'],
    ['ball', 'Pom-pom'],
  ];

  const toast = document.getElementById('toast');
  let toastTimer = 0;

  function say(text) {
    toast.textContent = text;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-on'), 2200);
  }

  /* ---------- 图形 ---------- */
  function shapeSVG(shape, color) {
    const c = color;
    switch (shape) {
      case 'star':
        return `<svg viewBox="0 0 24 24"><path d="M12 2 15 9 22 9.5 17 14 18.6 21 12 17.2 5.4 21 7 14 2 9.5 9 9Z" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width=".8"/></svg>`;
      case 'bell':
        return `<svg viewBox="0 0 24 24"><path d="M12 3a5 5 0 0 0-5 5v4l-2 3h14l-2-3V8a5 5 0 0 0-5-5Z" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width=".8"/><circle cx="12" cy="18.4" r="1.9" fill="${c}"/></svg>`;
      case 'candy':
        return `<svg viewBox="0 0 24 24"><path d="M14 3a3 3 0 0 1 4 4l-9 9a3 3 0 0 1-4-4Z" fill="${c}"/><path d="M14 3a3 3 0 0 1 4 4l-1.6 1.6-2.4-2.4Z" fill="rgba(255,255,255,.6)"/><path d="M5 16a3 3 0 0 0 4 4l2.4-2.4-2.4-2.4Z" fill="rgba(255,255,255,.35)"/></svg>`;
      case 'flake':
        return `<svg viewBox="0 0 24 24" stroke="${c}" stroke-width="1.8" stroke-linecap="round"><path d="M12 2v20M3.5 6.5l17 11M20.5 6.5l-17 11M12 5.5 9.6 8M12 5.5 14.4 8M12 18.5 9.6 16M12 18.5 14.4 16"/></svg>`;
      case 'gift':
        return `<svg viewBox="0 0 24 24"><rect x="3" y="9" width="18" height="12" rx="2" fill="${c}"/><rect x="2" y="6" width="20" height="4" rx="1.6" fill="rgba(255,255,255,.55)"/><rect x="10.6" y="6" width="2.8" height="15" fill="rgba(255,255,255,.7)"/></svg>`;
      case 'heart':
        return `<svg viewBox="0 0 24 24"><path d="M12 21S3 14.6 3 8.9A4.9 4.9 0 0 1 12 6a4.9 4.9 0 0 1 9 2.9C21 14.6 12 21 12 21Z" fill="${c}"/></svg>`;
      case 'ball':
        return `<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8" fill="${c}"/><circle cx="9.4" cy="10.2" r="2.4" fill="rgba(255,255,255,.45)"/></svg>`;
      default:
        return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="${c}"/><path d="M9 5.4c-2 1.1-3.2 3-3.4 5.2" stroke="rgba(255,255,255,.55)" stroke-width="1.6" fill="none" stroke-linecap="round"/><rect x="10.6" y="1.4" width="2.8" height="3" rx="1" fill="rgba(255,255,255,.7)"/></svg>`;
    }
  }

  /* ---------- 状态 ---------- */
  const state = {
    ornaments: [],
    color: COLORS[0][0],
    shape: 'bauble',
    light: 'twinkle',
    snow: 45,
    garland: true,
    star: true,
    scene: 'night',
    greeting: 'Merry Christmas',
  };

  const el = {
    stage: document.getElementById('stage'),
    tree: document.getElementById('tree'),
    tierLights: document.getElementById('lights'),
    garland: document.getElementById('garland'),
    ornaments: document.getElementById('ornaments'),
    topper: document.getElementById('topper'),
    greeting: document.getElementById('greeting'),
    tray: document.getElementById('tray'),
    swatches: document.getElementById('swatches'),
    snowLevel: document.getElementById('snowLevel'),
    garlandToggle: document.getElementById('garlandToggle'),
    starToggle: document.getElementById('starToggle'),
    scenes: document.getElementById('scenes'),
    lightModes: document.getElementById('lightModes'),
    shareDialog: document.getElementById('shareDialog'),
    shareLink: document.getElementById('shareLink'),
  };

  /* ---------- 编码 ---------- */
  function encode() {
    const compact = {
      o: state.ornaments.map((o) => [o.x, o.y, o.s, o.c]),
      c: state.color,
      s: state.shape,
      l: state.light,
      n: state.snow,
      g: state.garland ? 1 : 0,
      t: state.star ? 1 : 0,
      b: state.scene,
      m: state.greeting,
    };
    const json = JSON.stringify(compact);
    return btoa(unescape(encodeURIComponent(json)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decode(text) {
    try {
      const padded = text.replace(/-/g, '+').replace(/_/g, '/');
      const json = decodeURIComponent(escape(atob(padded)));
      const d = JSON.parse(json);
      state.ornaments = (d.o || []).map(([x, y, s, c]) => ({ x, y, s, c }));
      state.color = d.c || state.color;
      state.shape = d.s || state.shape;
      state.light = d.l || state.light;
      state.snow = typeof d.n === 'number' ? d.n : state.snow;
      state.garland = d.g !== 0;
      state.star = d.t !== 0;
      state.scene = d.b || state.scene;
      state.greeting = typeof d.m === 'string' ? d.m : state.greeting;
      return true;
    } catch {
      return false;
    }
  }

  /* ---------- 渲染 ---------- */
  function paintLights() {
    const group = el.tierLights;
    group.innerHTML = '';

    if (state.light === 'off') return;

    const rows = [
      { y: 150, x0: 118, x1: 282, count: 9 },
      { y: 232, x0: 100, x1: 300, count: 11 },
      { y: 318, x0: 80, x1: 320, count: 13 },
      { y: 404, x0: 62, x1: 338, count: 15 },
    ];

    rows.forEach((row, rowIndex) => {
      for (let i = 0; i < row.count; i += 1) {
        const t = i / (row.count - 1);
        const x = row.x0 + (row.x1 - row.x0) * t;
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', x.toFixed(1));
        circle.setAttribute('cy', row.y + Math.sin(t * Math.PI) * 6);
        circle.setAttribute('r', '3.4');
        circle.setAttribute('fill', i % 3 === 0 ? '#ffe89a' : (i % 3 === 1 ? '#ffd166' : '#fff6d8'));
        circle.classList.add('light', state.light);
        circle.style.animationDelay = `${(rowIndex * 0.12 + t * 0.9).toFixed(2)}s`;
        group.append(circle);
      }
    });
  }

  function paintGarland() {
    const g = el.garland;
    g.innerHTML = '';
    if (!state.garland) return;

    const strands = [
      'M110 168 Q200 206 290 168',
      'M92 254 Q200 300 308 254',
      'M74 342 Q200 396 326 342',
      'M58 424 Q200 482 342 424',
    ];

    strands.forEach((d) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'rgba(255, 209, 102, 0.65)');
      path.setAttribute('stroke-width', '1.6');
      path.setAttribute('stroke-linecap', 'round');
      g.append(path);
    });
  }

  function paintOrnaments() {
    el.ornaments.innerHTML = '';

    state.ornaments.forEach((item, index) => {
      const node = document.createElement('div');
      node.className = 'ornament';
      node.style.left = `${item.x}%`;
      node.style.top = `${item.y}%`;
      node.dataset.index = String(index);
      node.innerHTML = shapeSVG(item.s, item.c);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', 'Remove ornament');
      remove.addEventListener('click', (event) => {
        event.stopPropagation();
        state.ornaments.splice(index, 1);
        paintOrnaments();
      });
      node.append(remove);

      attachDrag(node, index);
      el.ornaments.append(node);
    });
  }

  function paintScene() {
    document.body.classList.remove('scene-night', 'scene-aurora', 'scene-room');
    document.body.classList.add(`scene-${state.scene}`);

    el.topper.hidden = !state.star;
    el.greeting.textContent = state.greeting;

    el.snowLevel.value = String(state.snow);
    el.garlandToggle.checked = state.garland;
    el.starToggle.checked = state.star;

    el.lightModes.querySelectorAll('button').forEach((button) => {
      button.classList.toggle('is-on', button.dataset.mode === state.light);
    });

    el.scenes.querySelectorAll('button').forEach((button) => {
      button.classList.toggle('is-on', button.dataset.scene === state.scene);
    });

    el.swatches.querySelectorAll('button').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.color === state.color);
    });

    el.tray.querySelectorAll('button').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.shape === state.shape);
    });
  }

  function paintAll() {
    paintLights();
    paintGarland();
    paintOrnaments();
    paintScene();
    syncURL();
  }

  /* ---------- 拖拽 ---------- */
  function placeAt(clientX, clientY) {
    const box = el.tree.getBoundingClientRect();
    const x = ((clientX - box.left) / box.width) * 100;
    const y = ((clientY - box.top) / box.height) * 100;
    return {
      x: Math.max(6, Math.min(94, x)),
      y: Math.max(8, Math.min(96, y)),
    };
  }

  function attachDrag(node, index) {
    node.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      node.setPointerCapture(event.pointerId);
      node.classList.add('is-dragging');

      const move = (moveEvent) => {
        const point = placeAt(moveEvent.clientX, moveEvent.clientY);
        node.style.left = `${point.x}%`;
        node.style.top = `${point.y}%`;
        state.ornaments[index].x = point.x;
        state.ornaments[index].y = point.y;
      };

      const up = () => {
        node.classList.remove('is-dragging');
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', up);
        syncURL();
      };

      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
    });

    node.addEventListener('dblclick', () => {
      state.ornaments.splice(index, 1);
      paintOrnaments();
      syncURL();
    });
  }

  /* ---------- 面板 ---------- */
  function buildTray() {
    SHAPES.forEach(([shape, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.shape = shape;
      button.title = label;
      button.setAttribute('aria-label', label);
      button.innerHTML = shapeSVG(shape, state.color);
      button.addEventListener('click', () => {
        state.shape = shape;
        paintScene();
      });
      el.tray.append(button);
    });
  }

  function buildSwatches() {
    COLORS.forEach(([color, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.color = color;
      button.style.background = color;
      button.title = label;
      button.setAttribute('aria-label', label);
      button.addEventListener('click', () => {
        state.color = color;
        el.tray.querySelectorAll('button').forEach((trayButton) => {
          trayButton.innerHTML = shapeSVG(trayButton.dataset.shape, color);
        });
        paintScene();
      });
      el.swatches.append(button);
    });
  }

  /* ---------- 拖放到树 ---------- */
  function dropOnTree(clientX, clientY) {
    const point = placeAt(clientX, clientY);
    state.ornaments.push({
      x: point.x,
      y: point.y,
      s: state.shape,
      c: state.color,
    });
    paintOrnaments();
    syncURL();
  }

  /* ---------- 雪花 ---------- */
  const canvas = document.getElementById('snow');
  const ctx = canvas.getContext('2d');
  let flakes = [];
  let raf = 0;

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function buildFlakes() {
    const count = Math.round((state.snow / 100) * 160);
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 0.8 + Math.random() * 2.2,
      v: 0.3 + Math.random() * 1.1,
      d: Math.random() * Math.PI * 2,
    }));
  }

  function frame() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';

    flakes.forEach((flake) => {
      flake.y += flake.v;
      flake.d += 0.01;
      flake.x += Math.sin(flake.d) * 0.4;

      if (flake.y > window.innerHeight + 4) {
        flake.y = -6;
        flake.x = Math.random() * window.innerWidth;
      }

      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
      ctx.fill();
    });

    raf = requestAnimationFrame(frame);
  }

  function restartSnow() {
    buildFlakes();
    if (!raf) frame();
  }

  /* ---------- URL ---------- */
  function syncURL() {
    const hash = `#d=${encode()}`;
    history.replaceState(null, '', hash);
  }

  /* ---------- 分享 ---------- */
  document.getElementById('btn-share').addEventListener('click', async () => {
    syncURL();
    el.shareLink.value = location.href;
    el.shareDialog.showModal();

    try {
      await navigator.clipboard.writeText(location.href);
      say('Link copied');
    } catch { /* 用户自己点复制 */ }
  });

  document.getElementById('btn-copy').addEventListener('click', async () => {
    el.shareLink.select();
    try {
      await navigator.clipboard.writeText(el.shareLink.value);
      say('Link copied');
    } catch {
      document.execCommand('copy');
      say('Link copied');
    }
  });

  /* ---------- 预览 ---------- */
  document.getElementById('btn-preview').addEventListener('click', (event) => {
    const on = !document.body.classList.contains('is-preview');
    document.body.classList.toggle('is-preview', on);
    event.currentTarget.classList.toggle('is-on', on);
    event.currentTarget.textContent = on ? 'Edit' : 'Preview';
    syncURL();
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    state.ornaments = [];
    state.light = 'twinkle';
    state.snow = 45;
    state.garland = true;
    state.star = true;
    state.scene = 'night';
    state.greeting = 'Merry Christmas';
    restartSnow();
    paintAll();
    say('Tree cleared');
  });

  /* ---------- 事件 ---------- */
  el.lightModes.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-mode]');
    if (!button) return;
    state.light = button.dataset.mode;
    paintLights();
    paintScene();
    syncURL();
  });

  el.scenes.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-scene]');
    if (!button) return;
    state.scene = button.dataset.scene;
    paintScene();
    syncURL();
  });

  el.snowLevel.addEventListener('input', () => {
    state.snow = Number(el.snowLevel.value);
    restartSnow();
    syncURL();
  });

  el.garlandToggle.addEventListener('change', () => {
    state.garland = el.garlandToggle.checked;
    paintGarland();
    syncURL();
  });

  el.starToggle.addEventListener('change', () => {
    state.star = el.starToggle.checked;
    paintScene();
    syncURL();
  });

  el.greeting.addEventListener('input', () => {
    state.greeting = el.greeting.textContent.trim().slice(0, 40) || 'Merry Christmas';
    syncURL();
  });

  el.greeting.addEventListener('blur', () => {
    el.greeting.textContent = state.greeting;
  });

  // 从托盘拖到树上
  el.tray.addEventListener('dragstart', (event) => event.preventDefault());

  el.tray.querySelectorAll('button').forEach((button) => {
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();

      const ghost = document.createElement('div');
      ghost.className = 'ornament is-dragging';
      ghost.style.pointerEvents = 'none';
      ghost.innerHTML = shapeSVG(state.shape, state.color);
      document.body.append(ghost);
      document.body.style.cursor = 'grabbing';

      const move = (moveEvent) => {
        ghost.style.position = 'fixed';
        ghost.style.left = `${moveEvent.clientX}px`;
        ghost.style.top = `${moveEvent.clientY}px`;
        ghost.style.margin = '-17px 0 0 -17px';
      };

      const up = (upEvent) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        ghost.remove();
        document.body.style.cursor = '';

        const box = el.tree.getBoundingClientRect();
        const inside = upEvent.clientX > box.left && upEvent.clientX < box.right
                    && upEvent.clientY > box.top && upEvent.clientY < box.bottom;
        if (inside) dropOnTree(upEvent.clientX, upEvent.clientY);
      };

      move(event);
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
  });

  // 双击空白树位置也放一个
  el.tree.addEventListener('dblclick', (event) => {
    if (event.target.closest('.ornament')) return;
    dropOnTree(event.clientX, event.clientY);
  });

  window.addEventListener('resize', () => {
    resizeCanvas();
    restartSnow();
  });

  /* ---------- 启动 ---------- */
  const hash = location.hash.match(/#d=([^&]+)/);
  if (hash) decode(hash[1]);

  buildTray();
  buildSwatches();
  paintAll();
  resizeCanvas();
  restartSnow();

  if (!hash) {
    // 首次访问：随机的三颗球，不至于空树
    [[46, 34], [58, 46], [40, 60], [62, 70]].forEach(([x, y], i) => {
      state.ornaments.push({
        x, y,
        s: SHAPES[i % SHAPES.length][0],
        c: COLORS[i % COLORS.length][0],
      });
    });
    paintOrnaments();
    syncURL();
  }
})();
