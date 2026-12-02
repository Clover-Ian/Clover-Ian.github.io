/**
 * 圣诞场景：天空星星、彩灯、树枝、雪堆、挂饰 + 加厚飘雪。
 * 背景全部程序生成，不依赖图片。
 */
(() => {
  if (document.querySelector('.xmas-scene')) return;

  const scene = document.createElement('div');
  scene.className = 'xmas-scene';
  scene.setAttribute('aria-hidden', 'true');

  scene.innerHTML = `
    <div class="xmas-stars"></div>

    <div class="xmas-lights">
      <svg viewBox="0 0 1200 70" preserveAspectRatio="none">
        <path d="M0 14 Q 150 62 300 22 Q 450 62 600 22 Q 750 62 900 22 Q 1050 62 1200 14"
              fill="none" stroke="rgba(255,255,255,.22)" stroke-width="1.5"/>
        ${Array.from({ length: 24 }, (_, i) => {
          const t = i / 23;
          const x = 1200 * t;
          const y = 14 + Math.sin(t * Math.PI * 4) * 18 + 12;
          const colors = ['#ffd166', '#ff8fab', '#8ecae6', '#a06cd5', '#43b87c'];
          const c = colors[i % colors.length];
          return `<circle class="xmas-bulb" cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="4"
                          fill="${c}" style="animation-delay:${(i * 0.18).toFixed(2)}s"/>
                  <circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="9" fill="${c}" opacity=".18"/>`;
        }).join('')}
      </svg>
    </div>

    <svg class="xmas-branch xmas-branch--left" viewBox="0 0 200 220">
      <path d="M20 0 q30 60 10 120 q-10 50 10 100" fill="none" stroke="#1d5c3c" stroke-width="7" stroke-linecap="round"/>
      <g stroke="#2f8a5b" stroke-width="5" stroke-linecap="round">
        <path d="M26 30 q40 6 60 -6"/><path d="M30 62 q44 10 66 -2"/>
        <path d="M26 96 q40 12 60 2"/><path d="M30 130 q38 14 56 4"/>
        <path d="M36 164 q32 12 48 6"/>
      </g>
      <circle cx="70" cy="46" r="5" fill="#e63946"/>
      <circle cx="58" cy="104" r="5" fill="#ffd166"/>
      <circle cx="52" cy="152" r="4" fill="#8ecae6"/>
    </svg>

    <svg class="xmas-branch xmas-branch--right" viewBox="0 0 200 220">
      <path d="M20 0 q30 60 10 120 q-10 50 10 100" fill="none" stroke="#1d5c3c" stroke-width="7" stroke-linecap="round"/>
      <g stroke="#2f8a5b" stroke-width="5" stroke-linecap="round">
        <path d="M26 30 q40 6 60 -6"/><path d="M30 62 q44 10 66 -2"/>
        <path d="M26 96 q40 12 60 2"/><path d="M30 130 q38 14 56 4"/>
      </g>
      <circle cx="66" cy="52" r="5" fill="#ff8fab"/>
      <circle cx="60" cy="118" r="5" fill="#43b87c"/>
    </svg>

    <div class="xmas-window">
      <span class="win-moon" aria-hidden="true"></span>
      <span class="win-sill" aria-hidden="true"></span>
    </div>
    <div class="xmas-spill" aria-hidden="true"></div>

    <svg class="xmas-hang xmas-hang--a" viewBox="0 0 40 120">
      <line x1="20" y1="0" x2="20" y2="54" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>
      <circle cx="20" cy="72" r="16" fill="#e63946" stroke="#9e1f2b" stroke-width="2"/>
      <circle cx="14" cy="66" r="4" fill="#ffffff55"/>
    </svg>
    <svg class="xmas-hang xmas-hang--b" viewBox="0 0 40 120">
      <line x1="20" y1="0" x2="20" y2="54" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>
      <circle cx="20" cy="72" r="16" fill="#ffd166" stroke="#c9922c" stroke-width="2"/>
      <circle cx="14" cy="66" r="4" fill="#ffffff66"/>
    </svg>
    <svg class="xmas-hang xmas-hang--c" viewBox="0 0 40 120">
      <line x1="20" y1="0" x2="20" y2="46" stroke="rgba(255,255,255,.3)" stroke-width="1.5"/>
      <circle cx="20" cy="64" r="14" fill="#8ecae6" stroke="#4f8fae" stroke-width="2"/>
    </svg>

    <div class="xmas-snowdrift"></div>

    <!-- 暖光 -->
    <div class="xmas-warm" aria-hidden="true"></div>

    <!-- 壁炉 -->
    <div class="xmas-hearth" aria-hidden="true">
      <svg viewBox="0 0 220 160">
        <rect x="18" y="28" width="184" height="120" rx="8" fill="#2a1a14"/>
        <rect x="6" y="18" width="208" height="18" rx="6" fill="#3a241b"/>
        <rect x="46" y="64" width="128" height="84" rx="10" fill="#140b08"/>
        <!-- 柴火 -->
        <g stroke="#4a2c1a" stroke-width="9" stroke-linecap="round">
          <line x1="70" y1="142" x2="150" y2="132"/>
          <line x1="72" y1="132" x2="148" y2="144"/>
        </g>

        <g class="hearth-fire">
          <ellipse class="fire-glow" cx="110" cy="132" rx="58" ry="20" fill="#ff9f1c" opacity=".28"/>
          <g class="flames">
            <path class="flame flame--back" d="M110 62 q18 24 10 42 q-8 18 -20 2 q-12 -18 10 -44"
                  fill="#ff7b00" opacity=".75"/>
            <path class="flame flame--mid" d="M110 78 q20 26 8 42 q-12 18 -22 0 q-10 -18 14 -42"
                  fill="#ffb703"/>
            <path class="flame flame--front" d="M110 94 q14 20 5 32 q-8 14 -16 0 q-8 -14 11 -32"
                  fill="#ffe08a"/>
          </g>
          <g class="embers">
            <circle class="ember" cx="98" cy="104" r="1.8" fill="#ffc46b"/>
            <circle class="ember" cx="118" cy="98" r="1.4" fill="#ffd98a" style="animation-delay:1.1s"/>
            <circle class="ember" cx="108" cy="92" r="1.2" fill="#ffb347" style="animation-delay:2.2s"/>
          </g>
        </g>
        <rect x="34" y="140" width="152" height="14" rx="6" fill="#3a241b"/>
      </svg>
    </div>

    <!-- 礼物 -->
    <div class="xmas-gifts" aria-hidden="true">
      <svg class="gift gift--a" viewBox="0 0 120 110">
        <rect x="10" y="44" width="96" height="62" rx="6" fill="#b3202c"/>
        <rect x="6" y="34" width="104" height="18" rx="5" fill="#e05a63"/>
        <rect x="52" y="34" width="14" height="72" fill="#ffd166" opacity=".9"/>
        <path d="M60 34 q-22 -26 -34 -6 q-6 12 34 6 q40 6 34 -6 q-12 -20 -34 6" fill="#ffd166"/>
      </svg>
      <svg class="gift gift--b" viewBox="0 0 120 110">
        <rect x="10" y="48" width="92" height="56" rx="6" fill="#1f6f52"/>
        <rect x="6" y="38" width="100" height="16" rx="5" fill="#3fa27a"/>
        <rect x="50" y="38" width="12" height="66" fill="#fff1f1" opacity=".85"/>
        <circle cx="56" cy="34" r="9" fill="#fff1f1" opacity=".85"/>
      </svg>
      <svg class="gift gift--c" viewBox="0 0 120 110">
        <rect x="12" y="52" width="84" height="50" rx="6" fill="#2a4d8f"/>
        <rect x="8" y="42" width="92" height="15" rx="4" fill="#4f7cc4"/>
        <rect x="48" y="42" width="11" height="60" fill="#ffd166" opacity=".85"/>
      </svg>
    </div>
  `;

  document.body.prepend(scene);

  // 加厚飘雪
  const canvas = document.getElementById('snow');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let flakes = [];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = Math.round(Math.min(220, window.innerWidth / 7));
    flakes = Array.from({ length: count }, () => {
      const depth = Math.random();
      return {
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: 0.6 + depth * 2.6,
        v: 0.25 + depth * 1.5,
        d: Math.random() * Math.PI * 2,
        a: 0.35 + depth * 0.55,
      };
    });
  }

  function frame() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    flakes.forEach((f) => {
      f.y += f.v;
      f.d += 0.008;
      f.x += Math.sin(f.d) * 0.5;

      if (f.y > window.innerHeight + 6) { f.y = -8; f.x = Math.random() * window.innerWidth; }
      if (f.x < -10) f.x = window.innerWidth + 6;
      if (f.x > window.innerWidth + 10) f.x = -6;

      ctx.beginPath();
      ctx.fillStyle = `rgba(255,255,255,${f.a})`;
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    });
    requestAnimationFrame(frame);
  }

  resize();
  frame();
  window.addEventListener('resize', resize);
})();
