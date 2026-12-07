/**
 * Who's on Ian's tree?
 * 答 10 道关于 Ian 的题，每答对一题，你的彩球往上爬一层。
 */
(() => {
  const CODE = (new URLSearchParams(location.search).get('code') || '').toUpperCase();
  let QUESTIONS = [];          // 由数据库填充：[text, [options], correctIndex]
  let HOST = 'Ian';
  let TOTAL = 10;

  const el = {
    screens: Array.from(document.querySelectorAll('[data-screen]')),
    name: document.getElementById('playerName'),
    start: document.getElementById('startBtn'),
    question: document.querySelector('[data-question]'),
    answers: document.getElementById('answers'),
    submit: document.getElementById('answerSubmit'),
    pickHint: document.getElementById('pickHint'),
    feedback: document.querySelector('[data-feedback]'),
    progress: document.querySelector('[data-progress]'),
    dots: document.getElementById('dots'),
    climb: document.getElementById('climbBauble'),
    resultTitle: document.querySelector('[data-result]'),
    resultCopy: document.querySelector('[data-result-copy]'),
    resultBauble: document.getElementById('resultBauble'),
    baubleName: document.querySelector('[data-bauble-name]'),
    playerLabels: Array.from(document.querySelectorAll('[data-player]')),
    friendCount: document.getElementById('friendCount'),
    share: document.getElementById('shareBtn'),
    toast: document.getElementById('toast'),
  };

  const BAUBLE_COLORS = [
    ['#ff8fab', '#d9668a', '#6c2136'],   // 粉
    ['#e63946', '#b32c37', '#5a1218'],   // 红
    ['#ffd166', '#d9a13a', '#5a4410'],   // 金
    ['#8ecae6', '#5c9fbf', '#14404f'],   // 冰蓝
    ['#a06cd5', '#7a4cab', '#331a4d'],   // 紫
    ['#43b87c', '#2b8a5c', '#0f3d29'],   // 绿
  ];

  const state = {
    name: '',
    index: 0,
    score: 0,
    locked: false,
    color: BAUBLE_COLORS[0],
    picked: [],
    answers: [],       // 每题选了哪些选项（用于作者回看）
  };

  const DEMO = new URLSearchParams(location.search).has('demo');

  async function loadTree() {
    const client = window.iysSupabase;

    // 本地预览：不连数据库，用题库随机拼一棵假树
    if (DEMO && Array.isArray(window.TREE_BANK)) {
      const bank = window.TREE_BANK.slice().sort(() => Math.random() - 0.5).slice(0, 10);
      const forceSingle = new URLSearchParams(location.search).has('single');
      QUESTIONS = bank.map(([q, options]) => {
        const count = forceSingle ? 1 : (Math.random() < 0.5 ? 1 : 2);
        const idx = options.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, count);
        return [q, options, idx.sort((a, b) => a - b)];
      });
      TOTAL = QUESTIONS.length;
      document.querySelectorAll('[data-host]').forEach((node) => { node.textContent = HOST; });
      paintPolaroid();
      revealCard();
      return QUESTIONS.length > 0;
    }

    if (!client || !CODE) return false;

    const fetchTree = () => client
      .from('tree_trees')
      .select('host_name, questions')
      .eq('code', CODE)
      .maybeSingle();

    let { data, error } = await fetchTree();

    // 偶发的网络空结果，重试一次再判定"没有这棵树"
    if (!error && !data) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      ({ data, error } = await fetchTree());
    }

    if (error) return 'error';        // 服务没准备好
    if (!data) return 'missing';      // 码不存在

    HOST = data.host_name || 'Ian';
    QUESTIONS = (data.questions || []).map((item) => {
      const raw = item.correct;
      const correct = Array.isArray(raw) ? raw.map(Number) : [Number(raw) || 0];
      return [item.q, item.options, correct];
    });
    TOTAL = QUESTIONS.length || 10;

    document.querySelectorAll('[data-host]').forEach((node) => { node.textContent = HOST; });
    paintPolaroid();
    return QUESTIONS.length > 0;
  }

  function revealCard() {
    document.documentElement.classList.remove('tree-booting');
  }

  function showMissing(kind) {
    revealCard();
    show('intro');

    // 丝带标题原本写着主人名字，这里不能继续显示，否则会误导
    const ribbon = document.querySelector('[data-screen="intro"] .ribbon span');
    if (ribbon) ribbon.textContent = kind === 'error' ? 'Something is not ready' : 'No tree here';

    const card = document.querySelector('[data-screen="intro"] .card-body');
    const title = kind === 'error'
      ? 'The tree service is not ready'
      : kind === 'nocode' ? 'This link is incomplete' : 'Tree not found';

    const copy = kind === 'error'
      ? 'Something on our side is not set up yet. Try again in a moment.'
      : kind === 'nocode'
        ? 'The link is missing the tree code. Ask the person who sent it for the six-character code — or start your own tree.'
        : `The code <strong>${escapeHTML(CODE)}</strong> does not open a tree. Check it with the friend who sent it — codes are six characters, like 7K3M9Q.`;

    card.innerHTML = `
      <p class="result-title">${title}</p>
      <p class="result-copy">${copy}</p>
      <a class="cta" href="#" onclick="location.reload();return false">Try again</a>
      <a class="ghost" href="join.html" style="display:block;margin-top:10px;text-align:center;text-decoration:none">Enter a code</a>
      <a class="ghost" href="create.html" style="display:block;margin-top:10px;text-align:center;text-decoration:none">Make your own tree</a>`;
  }

  const treeTop = 74;     // 最高也要在星星下面
  const treeBottom = 252;

  function say(text) {
    el.toast.textContent = text;
    el.toast.classList.add('is-on');
    clearTimeout(say.timer);
    say.timer = setTimeout(() => el.toast.classList.remove('is-on'), 2200);
  }

  function show(screen) {
    el.screens.forEach((node) => {
      node.classList.toggle('is-hidden', node.dataset.screen !== screen);
    });
  }

  function baubleY(score, total = QUESTIONS.length) {
    // 分数越高，位置越靠上
    const ratio = total === 0 ? 0 : score / total;
    return treeBottom - (treeBottom - treeTop) * ratio;
  }

  function paintBaubleColor() {
    const [fill, stroke, ink] = state.color;

    el.climb?.querySelector('.bauble-body')?.setAttribute('fill', fill);
    el.climb?.querySelector('.bauble-body')?.setAttribute('stroke', stroke);

    el.resultBauble?.querySelector('.bauble-body')?.setAttribute('fill', fill);
    el.resultBauble?.querySelector('.bauble-body')?.setAttribute('stroke', stroke);

    if (el.baubleName) el.baubleName.setAttribute('fill', ink);

    const big = document.querySelector('.bauble');
    if (big) {
      big.style.background = `radial-gradient(circle at 34% 28%, #ffffff88, ${fill} 45%, ${stroke} 100%)`;
      big.style.borderColor = stroke;
      big.style.boxShadow = `0 12px 22px ${stroke}55, inset -6px -8px 14px ${stroke}44`;
      const label = big.querySelector('span');
      if (label) label.style.color = ink;
    }
  }

  function paintClimb() {
    const y = baubleY(state.score);
    el.climb.setAttribute('transform', `translate(0 ${y - 30})`);
  }

  function paintDots() {
    el.dots.innerHTML = '';
    for (let i = 0; i < QUESTIONS.length; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'dot';
      if (i < state.index) dot.classList.add(state.results?.[i] ? 'is-hit' : 'is-miss');
      el.dots.append(dot);
    }
  }

  function startGame() {
    // 题目还没加载完（慢网络）就先等一下
    if (!QUESTIONS.length) {
      say('Loading the tree…');
      loadTree().then((ok) => { if (ok === true) startGame(); });
      return;
    }

    const name = (el.name.value || '').trim().slice(0, 14);
    if (!name) {
      el.name.focus();
      el.name.classList.add('is-shaking');
      setTimeout(() => el.name.classList.remove('is-shaking'), 400);
      say('Put your name on the bauble first');
      return;
    }

    state.name = name;
    state.index = 0;
    state.score = 0;
    state.results = [];
    state.locked = false;
    paintBaubleColor();
  rememberColor();
    el.playerLabels.forEach((label) => { label.textContent = name; });
    if (el.baubleName) el.baubleName.textContent = initialOf(name);

    show('quiz');
    paintClimb();
    paintDots();
    renderQuestion();
  }

  function renderQuestion() {
    const [text, options] = QUESTIONS[state.index];
    el.progress.textContent = `${state.index + 1} / ${QUESTIONS.length}`;
    el.question.textContent = text;
    el.feedback.textContent = '';
    el.answers.innerHTML = '';
    state.locked = false;
    state.picked = [];
    if (el.submit) el.submit.disabled = true;

    // 告诉玩家这题有几个正确答案
    const need = QUESTIONS[state.index][2].length;
    if (el.pickHint) {
      el.pickHint.textContent = need > 1
        ? `Pick ${need} answers — all of them have to be right.`
        : 'Pick 1 answer.';
    }

    paintDots();

    // 选项顺序随机
    const order = options.map((label, i) => ({ label, i })).sort(() => Math.random() - 0.5);
    el.currentOrder = order;

    order.forEach(({ label, i }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'answer';
      button.textContent = label;
      button.dataset.index = String(i);
      button.addEventListener('click', () => toggle(button, i));
      el.answers.append(button);
    });
  }

  function toggle(button, index) {
    if (state.locked) return;

    const need = QUESTIONS[state.index][2].length;
    const at = state.picked.indexOf(index);

    // 单选题：点另一个直接换过去，不用先取消
    if (need === 1 && at === -1) {
      state.picked = [index];
      Array.from(el.answers.children).forEach((node) => {
        node.classList.toggle('is-picked', Number(node.dataset.index) === index);
      });
      if (el.pickHint) el.pickHint.textContent = 'Pick 1 answer.';
      if (el.submit) el.submit.disabled = false;
      return;
    }

    if (at === -1) {
      if (state.picked.length >= need) {
        // 已经选满，先取消一个再选
        el.pickHint?.classList.add('is-full');
        setTimeout(() => el.pickHint?.classList.remove('is-full'), 400);
        return;
      }
      state.picked.push(index);
    } else {
      state.picked.splice(at, 1);
    }

    button.classList.toggle('is-picked', state.picked.includes(index));

    if (el.pickHint) {
      el.pickHint.textContent = need > 1
        ? `Pick ${need} — ${state.picked.length} selected.`
        : 'Pick 1 answer.';
    }

    if (el.submit) el.submit.disabled = state.picked.length !== need;
  }

  function submitAnswer() {
    if (state.locked || !state.picked.length) return;
    state.locked = true;

    const correct = QUESTIONS[state.index][2];
    const picked = [...state.picked].sort((a, b) => a - b);
    const wanted = [...correct].sort((a, b) => a - b);
    const right = picked.length === wanted.length && picked.every((v, i) => v === wanted[i]);

    Array.from(el.answers.children).forEach((node) => {
      const at = Number(node.dataset.index);
      node.disabled = true;
      if (wanted.includes(at)) node.classList.add('is-right');
      else if (picked.includes(at)) node.classList.add('is-wrong');
    });

    if (el.submit) el.submit.disabled = true;

    state.answers[state.index] = [...state.picked].sort((a, b) => a - b);

    if (right) {
      state.score += 1;
      state.results.push(true);
      paintClimb();
      el.feedback.textContent = wanted.length > 1
        ? 'All of them — your bauble climbs a branch 🎄'
        : 'Correct — your bauble climbs a branch 🎄';
    } else {
      state.results.push(false);
      el.feedback.textContent = 'Not this time — but the tree is still yours.';
    }

    paintDots();
    setTimeout(() => {
      state.index += 1;
      if (state.index >= QUESTIONS.length) finish();
      else renderQuestion();
    }, 1100);
  }


  function localPlayed() {
    try {
      const all = JSON.parse(localStorage.getItem('iys.tree.played') || '{}');
      return all[CODE] || null;
    } catch { return null; }
  }

  const HISTORY_KEY = 'iys.trees.history';

  function rememberTree(entry) {
    try {
      const all = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      const list = Array.isArray(all) ? all : [];
      const next = [entry, ...list.filter((item) => item.code !== entry.code)].slice(0, 40);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch { /* 忽略 */ }
  }

  function savePlayed(row) {
    try {
      const all = JSON.parse(localStorage.getItem('iys.tree.played') || '{}');
      all[CODE] = row;
      localStorage.setItem('iys.tree.played', JSON.stringify(all));
    } catch { /* 忽略 */ }
  }

  function initialOf(name) {
    const text = String(name || '').trim();
    return text ? text[0].toUpperCase() : '?';
  }

  function savedColorIndex() {
    try {
      const raw = localStorage.getItem(`iys.tree.color.${CODE}`);
      const index = Number(raw);
      if (Number.isInteger(index) && index >= 0 && index < BAUBLE_COLORS.length) return index;
    } catch { /* 忽略 */ }
    return null;
  }

  function rememberColor() {
    try {
      const index = BAUBLE_COLORS.indexOf(state.color);
      if (index >= 0) localStorage.setItem(`iys.tree.color.${CODE}`, String(index));
    } catch { /* 忽略 */ }
  }

  function renderPlayed(row, fromCache) {
    revealCard();
    state.name = row.name;

    // 沿用第一次爬树时随机到的颜色，不要每次刷新都换
    const savedColor = savedColorIndex();
    if (savedColor !== null) state.color = BAUBLE_COLORS[savedColor];
    paintBaubleColor();
    state.score = row.score;
    const y = baubleY(row.score, row.total || QUESTIONS.length || 10);

    el.resultTitle.textContent = `Branch ${row.score} of ${row.total ?? QUESTIONS.length}`;
    el.resultCopy.textContent = fromCache
      ? 'You already climbed this tree — one climb per account. Your result is saved below.'
      : 'You already climbed this tree — one climb per account. Your result is saved below.';
    el.resultBauble.setAttribute('transform', `translate(0 ${y - 30})`);
    el.baubleName.textContent = initialOf(row.name);

    show('result');
  }

  async function showAlreadyPlayed() {
    // 先看本机记录：立刻出结果，不等数据库
    const cached = localPlayed();
    if (cached) {
      renderPlayed(cached, true);
      paintBoard();
      return true;
    }

    const client = window.iysSupabase;
    if (!client || !CODE) return false;

    try {
      const { data: session } = await client.auth.getSession();
      const uid = session?.session?.user?.id;
      if (!uid) return false;

      const { data } = await client
        .from('tree_plays')
        .select('name, score, total')
        .eq('tree_code', CODE)
        .eq('player_id', uid)
        .order('created_at', { ascending: true })
        .limit(1);

      const row = data?.[0];
      if (!row) return false;

      savePlayed(row);
      renderPlayed(row, false);
      paintBoard();
      return true;
    } catch { return false; }
  }

  function finish() {
    const score = state.score;
    const y = baubleY(score);

    el.resultTitle.textContent = `Branch ${score} of ${QUESTIONS.length}`;
    el.resultCopy.textContent = score >= 8
      ? `${state.name}, you know ${HOST} suspiciously well. Your bauble is hanging near the top.`
      : score >= 4
        ? `${state.name}, a solid climb. Your bauble is hanging in the middle of the tree.`
        : `${state.name}, you made it onto the tree — just low down, among the gifts.`;

    el.resultBauble.setAttribute('transform', `translate(0 ${y - 30})`);
    el.baubleName.textContent = initialOf(state.name);

    const total = friendCount() + 1;
    el.friendCount.textContent = String(total);
    bumpFriendCount(total);

    savePlayed({ name: state.name, score, total: QUESTIONS.length });
    rememberTree({
      code: CODE,
      host: HOST,
      score,
      total: QUESTIONS.length,
      at: Date.now(),
    });

    show('result');
    syncURL();
    submitScore(score);
  }

  async function submitScore(score) {
    const client = window.iysSupabase;
    if (!client || !CODE) return;

    try {
      const { data } = await client.rpc('tree_submit', {
        p_code: CODE,
        p_name: state.name,
        p_score: score,
        p_total: QUESTIONS.length,
        p_answers: state.answers,
      });

      if (data?.ok) {
        el.resultCopy.textContent += ` You are #${data.rank} of ${data.played} on this tree.`;
      }

      await paintBoard();
    } catch { /* 忽略 */ }
  }

  // 把每个玩过的人挂到树上的对应高度
  function paintCrowd(rows) {
    const group = document.getElementById('treeCrowd');
    if (!group) return;

    group.innerHTML = '';
    const palette = ['#e0313f', '#ffd166', '#8ecae6', '#a06cd5', '#43b87c', '#ff8fab'];

    rows.slice(0, 8).forEach((row, i) => {
      const y = baubleY(row.score, row.total || QUESTIONS.length || 10);
      const x = 110 + ((i % 3) - 1) * 24;
      const color = palette[i % palette.length];

      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('transform', `translate(${x} ${y})`);
      g.innerHTML = `
        <circle r="7" fill="${color}" stroke="${color}" stroke-width="1.5" opacity=".92"></circle>
        <title>${String(row.name).replace(/[<>&"]/g, '')} — ${row.score}/${row.total}</title>`;
      group.append(g);
    });
  }

  async function paintBoard() {
    const client = window.iysSupabase;
    if (!client || !CODE) return;

    const { data } = await client
      .from('tree_plays')
      .select('name, score, total')
      .eq('tree_code', CODE)
      .order('score', { ascending: false })
      .limit(8);

    const host = document.querySelector('[data-board]');
    if (!host) return;

    paintCrowd(data || []);

    if (!data?.length) { host.innerHTML = ''; return; }

    let rank = 0;
    let lastScore = null;
    const rows = data.map((row) => {
      // 密集排名：同分并列，下一个名次只加一（1, 1, 2, 3…）
      if (row.score !== lastScore) {
        rank += 1;
        lastScore = row.score;
      }
      const isMe = state.name && String(row.name).trim() === String(state.name).trim();
      return `
      <div class="board-row${isMe ? ' is-me' : ''}">
        <span class="board-rank">${rank}</span>
        <span class="board-name">${escapeHTML(row.name)}</span>
        <span class="board-score">${row.score} / ${row.total}</span>
      </div>`;
    }).join('');

    host.innerHTML = `<p class="board-title">Top climbers</p>` + rows;
  }

  // 拍立得用名字生成的字母卡，不再是写死的图片
  function paintPolaroid() {
    const face = document.querySelector('[data-polaroid-face]');
    const name = document.querySelector('[data-polaroid-name]');
    if (!face) return;

    const trimmed = (HOST || '').trim();
    face.textContent = trimmed ? trimmed.slice(0, 1).toUpperCase() : '?';
    if (name) name.textContent = trimmed || 'Someone';

    // 根据名字生成稳定的配色
    let hash = 0;
    for (const ch of trimmed) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
    face.style.background = `linear-gradient(150deg, hsl(${hash} 72% 84%), hsl(${(hash + 26) % 360} 64% 68%))`;
    face.style.color = `hsl(${hash} 55% 22%)`;
  }

  function escapeHTML(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function friendCount() {
    try { return Number(localStorage.getItem('iys.tree.friends') || '0'); } catch { return 0; }
  }

  function bumpFriendCount(total) {
    try { localStorage.setItem('iys.tree.friends', String(total)); } catch { /* 忽略 */ }
  }

  function syncURL() {
    if (!state.name) return;
    const params = new URLSearchParams();
    if (CODE) params.set('code', CODE);
    params.set('n', state.name);
    params.set('s', String(state.score));
    history.replaceState(null, '', `?${params.toString()}`);
  }

  function share() {
    const params = new URLSearchParams();
    if (CODE) params.set('code', CODE);
    params.set('n', state.name);
    params.set('s', String(state.score));
    const url = `${location.origin}${location.pathname}?${params.toString()}`;
    navigator.clipboard?.writeText(url).then(
      () => say('Link copied — send it to a friend'),
      () => say(url),
    );
  }

  /* ---------- 雪花 ---------- */
  const canvas = document.getElementById('snow');
  const ctx = canvas.getContext('2d');
  let flakes = [];

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    flakes = Array.from({ length: 70 }, () => ({
      x: Math.random() * innerWidth,
      y: Math.random() * innerHeight,
      r: 0.8 + Math.random() * 2,
      v: 0.25 + Math.random() * 0.9,
      d: Math.random() * Math.PI * 2,
    }));
  }

  function frame() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.fillStyle = 'rgba(255,255,255,.82)';
    flakes.forEach((f) => {
      f.y += f.v;
      f.d += 0.01;
      f.x += Math.sin(f.d) * 0.35;
      if (f.y > innerHeight + 4) { f.y = -6; f.x = Math.random() * innerWidth; }
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    });
    requestAnimationFrame(frame);
  }

  /* ---------- 启动 ---------- */
  el.submit?.addEventListener('click', submitAnswer);
  el.start.addEventListener('click', startGame);
  el.name.addEventListener('keydown', (event) => { if (event.key === 'Enter') startGame(); });
  el.share.addEventListener('click', share);

  const remembered = savedColorIndex();
  state.color = remembered !== null
    ? BAUBLE_COLORS[remembered]
    : BAUBLE_COLORS[Math.floor(Math.random() * BAUBLE_COLORS.length)];
  paintBaubleColor();
  el.friendCount.textContent = String(friendCount() + 1);
  resize();
  frame();
  addEventListener('resize', resize);

  setTimeout(revealCard, 4000);

  const withTimeout = (promise, ms) => Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve('timeout'), ms)),
  ]);

  (async () => {
    if (!CODE && !DEMO) {
      revealCard();
      showMissing('nocode');
      return;
    }

    // 1) 本机记录：立刻出成绩
    if (!DEMO) {
      const cached = localPlayed();
      if (cached) {
        renderPlayed(cached, true);
        paintBoard();
        return;
      }
    }

    // 2) 数据库：这个账号是否已经玩过（与树数据并行，不等它）
    if (!DEMO && CODE) {
      const played = await withTimeout(showAlreadyPlayed(), 6000);
      if (played === true) {
        paintBoard();
        return;
      }
    }

    // 3) 正常加载
    const result = await withTimeout(loadTree(), 10000);
    if (result === 'timeout') { showMissing('error'); return; }
    if (result === 'missing' || result === 'error') { showMissing(result); return; }
    if (result !== true) { showMissing('missing'); return; }

    paintBoard();
  })().catch(() => { revealCard(); showMissing('error'); });
})();
