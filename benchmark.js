/**
 * IYS Human Benchmark — 三个小测试的前端逻辑。
 *
 * 全部在浏览器里跑，不联网、不上传：
 *   - 反应测试：5 轮，随机 1.5–4 秒后变绿
 *   - 点击测试：10 秒 / 60 秒，统计次数与 CPS
 *   - 打字测试：从几段长文里随机抽一段，禁复制粘贴，算 WPM 与准确率
 *
 * 成绩不存本地：登录后写进 Supabase 账号的 user_metadata，未登录不记录。
 */
(() => {
  'use strict';

  // ------------------------------------------------------------ 工具

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const fmtMs = (ms) => `${Math.round(ms)} ms`;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  // ------------------------------------------------------------ 云端成绩（Supabase）

  const cloud = { client: null, userId: null, user: null, ready: false };
  let cloudInitPromise = null;
  const cloudBest = {}; // 云端每个测试的最好成绩；点击测试按时长分开：click:10 / click:60

  const LOWER_IS_BETTER = new Set(['reaction', 'aim']);
  const clickKey = (duration) => `click:${duration}`;

  async function initCloud() {
    const client = window.iysSupabase;
    if (!client) return;
    try {
      const { data } = await client.auth.getSession();
      const user = data?.session?.user;
      if (!user) return;
      cloud.client = client;
      cloud.userId = user.id;
      cloud.user = user;
      cloud.ready = true;
    } catch (error) {
      console.warn('[benchmark] 读取会话失败', error);
    }
  }

  /**
   * 成绩存在用户的 user_metadata 里（Supabase 账号自带的 JSON 字段）。
   * 好处：不需要建表、不需要后台，客户端用 publishable key 就能读写。
   * 坏处：只有最好成绩，没有历史；而且用户自己也能改（不适合当防作弊数据）。
   */
  const META_KEY = 'benchmark';

  function bestsFromUser(user) {
    const meta = user?.user_metadata?.[META_KEY];
    if (!meta || typeof meta !== 'object') return {};
    const clean = {};
    for (const [key, raw] of Object.entries(meta)) {
      const value = Number(raw);
      if (Number.isFinite(value) && value > 0) clean[key] = value;
    }
    return clean;
  }

  /**
   * 取最新的用户资料。
   * getSession() 读的是浏览器里的缓存，另一台设备改过之后就过期了；
   * getUser() 会向服务器要一次，跨设备才能立刻同步。网络失败时退回缓存。
   */
  async function currentUser() {
    try {
      const { data, error } = await cloud.client.auth.getUser();
      if (!error && data?.user) return data.user;
    } catch (error) {
      // 离线或请求失败，退回本地会话
    }
    const { data } = await cloud.client.auth.getSession();
    return data?.session?.user ?? null;
  }

  /** 从账号里读出历史最好成绩 */
  async function loadCloudBests() {
    if (!cloud.ready) return;
    try {
      const user = await currentUser();
      Object.assign(cloudBest, bestsFromUser(user));
    } catch (error) {
      console.warn('[benchmark] 读取账号成绩失败：', error);
    }
  }

  /** 成绩写回账号（只写更好的那个） */
  async function saveScoreToCloud(key, value) {
    const state = $('[data-save-state]');
    if (!cloud.ready) {
      if (state) state.textContent = 'Sign in to save this score.';
      return false;
    }

    const previous = cloudBest[key];
    const better = previous === undefined
      || (LOWER_IS_BETTER.has(key) ? value < previous : value > previous);
    if (!better) {
      if (state) state.textContent = 'Score saved (not a new best).';
      return true;
    }

    if (state) state.textContent = 'Saving…';
    try {
      const user = await currentUser();
      const meta = { ...bestsFromUser(user), [key]: value };
      const { error } = await cloud.client.auth.updateUser({ data: { [META_KEY]: meta } });
      if (error) throw error;
      cloudBest[key] = value;
      if (state) state.textContent = 'Saved to your IYS account.';
      return true;
    } catch (error) {
      console.warn('[benchmark] 保存到账号失败：', error?.message || error);
      if (state) state.textContent = 'Could not save to your account.';
      return false;
    }
  }

  /** 成绩只存在账号里，没有登录就没有成绩 */
  function bestOf(key) {
    return cloudBest[key] ?? null;
  }

  /** 这次是不是比之前更好（反应时间越小越好） */
  function isRecord(key, value) {
    const current = cloudBest[key];
    if (current === undefined || current === null) return true;
    return LOWER_IS_BETTER.has(key) ? value < current : value > current;
  }

  function updateAccountNote() {
    const note = $('[data-account-note]');
    if (!note) return;
    if (cloud.ready) {
      note.textContent = 'Signed in — every new score is saved to your IYS account.';
    } else {
      note.innerHTML = '<a href="IYS Account Sign In.html">Sign in</a> to keep your scores in your IYS account.';
    }
  }

  // ------------------------------------------------------------ 视图切换

  const views = {
    home: $('#view-home'),
    reaction: $('#view-reaction'),
    click: $('#view-click'),
    typing: $('#view-typing'),
    numbers: $('#view-numbers'),
    sequence: $('#view-sequence'),
    aim: $('#view-aim'),
    circle: $('#view-circle'),
    leaderboard: $('#view-leaderboard'),
    history: $('#view-history'),
  };

  let activeView = 'home';

  function hashView() {
    const name = (window.location.hash || '').replace('#', '');
    return views[name] ? name : null;
  }

  function showView(name) {
    if (!views[name]) return;
    if (activeView === 'reaction') reactionTeardown();
    if (activeView === 'click') clickTeardown();
    if (activeView === 'typing') typingStopClock();
    if (activeView === 'numbers') numbersTeardown();
    if (activeView === 'sequence') sequenceTeardown();
    if (activeView === 'aim') aimTeardown();
    if (activeView === 'circle') circleTeardown();

    Object.entries(views).forEach(([key, node]) => {
      node.classList.toggle('is-active', key === name);
    });
    activeView = name;
    // 让每个测试都有自己的链接，方便分享和直接打开
    const hash = name === 'home' ? '' : `#${name}`;
    if (window.location.hash !== hash) {
      window.history.replaceState(null, '', hash || window.location.pathname);
    }
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    if (name === 'leaderboard') loadLeaderboard();
    if (name === 'history') loadHistory(true);
    if (name === 'circle') sizeCircleCanvas();
    if (name === 'click') showIymAd();
    else hideIymAd();
    if (name === 'typing') {
      if (typing.startedAt && !typing.finished) typingResumeClock();
      else typingStartNewPassage();
    }
  }

  $$('[data-open]').forEach((button) => {
    button.addEventListener('click', () => showView(button.dataset.open));
  });
  $$('[data-home]').forEach((button) => {
    button.addEventListener('click', () => showView('home'));
  });

  // 首页卡片上显示历史最好成绩
  function refreshBests() {
    const reaction = bestOf('reaction');
    const click10 = bestOf(clickKey(10));
    const click60 = bestOf(clickKey(60));
    const typing = bestOf('typing');

    const label = (element, text) => { if (element) element.textContent = text; };
    if (!cloud.ready) {
      ['reaction', 'click', 'typing', 'numbers', 'sequence', 'aim', 'circle'].forEach((key) => {
        label($(`[data-best="${key}"]`), 'Sign in to save scores');
      });
      return;
    }
    label($('[data-best="reaction"]'), reaction ? `Best ${fmtMs(reaction)}` : 'Not tested yet');
    const clickParts = [];
    if (click10) clickParts.push(`${Math.round(click10)} (10s)`);
    if (click60) clickParts.push(`${Math.round(click60)} (60s)`);
    label($('[data-best="click"]'), clickParts.length ? `Best ${clickParts.join(' · ')}` : 'Not tested yet');
    label($('[data-best="typing"]'), typing ? `Best ${Math.round(typing)} WPM` : 'Not tested yet');

    const numbersBest = bestOf('numbers');
    const sequenceBest = bestOf('sequence');
    const aimBest = bestOf('aim');
    label($('[data-best="numbers"]'), numbersBest ? `Best level ${Math.round(numbersBest)}` : 'Not tested yet');
    label($('[data-best="sequence"]'), sequenceBest ? `Best level ${Math.round(sequenceBest)}` : 'Not tested yet');
    label($('[data-best="aim"]'), aimBest ? `Best ${Math.round(aimBest)} ms` : 'Not tested yet');

    const circleBest = bestOf('circle');
    label($('[data-best="circle"]'), circleBest ? `Best ${Math.round(circleBest)}%` : 'Not tested yet');
    updateCircleBests();
    updateNumberBests();
    updateSequenceBests();
    updateAimBest();
  }

  // ============================================================ 反应测试

  const REACTION_ROUNDS = 5;
  const reactionStage = $('[data-reaction-stage]');
  const reactionTitle = $('[data-reaction-title]');
  const reactionCopy = $('[data-reaction-copy]');
  const reactionRoundLabel = $('[data-reaction-round]');
  const reactionLast = $('[data-reaction-last]');
  const reactionAverage = $('[data-reaction-average]');
  const reactionBest = $('[data-reaction-best]');
  const reactionRoundsList = $('[data-reaction-rounds]');

  let reaction = {
    state: 'idle',      // idle | waiting | ready | early | done
    timer: null,
    readyAt: 0,
    results: [],
  };

  function reactionSetStage(mode) {
    reactionStage.classList.remove('is-waiting', 'is-ready', 'is-early');
    if (mode === 'waiting') reactionStage.classList.add('is-waiting');
    if (mode === 'ready') reactionStage.classList.add('is-ready');
    if (mode === 'early') reactionStage.classList.add('is-early');
  }

  function reactionReset() {
    clearTimeout(reaction.timer);
    reaction = { state: 'idle', timer: null, readyAt: 0, results: [] };
    reactionSetStage('idle');
    reactionTitle.textContent = 'Click to start';
    reactionCopy.textContent = 'Five rounds. Wait for green, then click as fast as you can.';
    reactionRoundLabel.textContent = '1';
    reactionLast.textContent = '—';
    reactionAverage.textContent = '—';
    reactionBest.textContent = '—';
    reactionRoundsList.innerHTML = '';
  }

  function reactionRoundStart() {
    const index = reaction.results.length;
    reactionRoundLabel.textContent = String(index + 1);
    reactionTitle.textContent = 'Wait for green…';
    reactionCopy.textContent = 'Clicking too early will restart the round.';
    reactionSetStage('waiting');
    reaction.state = 'waiting';

    const delay = 1500 + Math.random() * 2500; // 1.5–4 秒
    reaction.timer = setTimeout(() => {
      reaction.state = 'ready';
      reaction.readyAt = performance.now();
      reactionSetStage('ready');
      reactionTitle.textContent = 'Click!';
      reactionCopy.textContent = '';
    }, delay);
  }

  function reactionRegister(ms) {
    reaction.results.push(ms);
    const item = document.createElement('li');
    item.textContent = fmtMs(ms);
    reactionRoundsList.appendChild(item);

    reactionLast.textContent = fmtMs(ms);
    const sum = reaction.results.reduce((total, value) => total + value, 0);
    reactionAverage.textContent = fmtMs(sum / reaction.results.length);
    reactionBest.textContent = fmtMs(Math.min(...reaction.results));

    if (reaction.results.length >= REACTION_ROUNDS) {
      reaction.state = 'done';
      reactionSetStage('idle');
      const average = sum / reaction.results.length;
      const record = isRecord('reaction', average);
      if (cloud.ready) {
        saveScoreToCloud('reaction', average);
        saveScoreToBoard('reaction', average);
      }
      reactionTitle.textContent = cloud.ready && record ? 'New personal best' : 'Done';
      reactionCopy.textContent = cloud.ready
        ? `Average ${fmtMs(average)} over ${REACTION_ROUNDS} rounds. Click to try again.`
        : `Average ${fmtMs(average)} over ${REACTION_ROUNDS} rounds. Sign in to keep this score. Click to try again.`;
      reactionRoundLabel.textContent = String(REACTION_ROUNDS);
      refreshBests();
      return;
    }

    reaction.state = 'idle';
    reactionSetStage('idle');
    reactionTitle.textContent = 'Get ready…';
    reactionCopy.textContent = '';
    reaction.timer = setTimeout(() => {
      if (activeView !== 'reaction') return;
      reactionRoundStart();
    }, 700);
  }

  reactionStage.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (reaction.state === 'done') {
      reactionReset();
      reactionRoundStart();
      return;
    }
    if (reaction.state === 'idle') {
      reactionRoundStart();
      return;
    }
    if (reaction.state === 'waiting') {
      clearTimeout(reaction.timer);
      reaction.state = 'early';
      reactionSetStage('early');
      reactionTitle.textContent = 'Too soon';
      reactionCopy.textContent = 'Wait for the screen to turn green. Restarting the round…';
      reaction.timer = setTimeout(() => {
        if (activeView !== 'reaction') return;
        reactionRoundStart();
      }, 1100);
      return;
    }
    if (reaction.state === 'ready') {
      const elapsed = performance.now() - reaction.readyAt;
      reaction.state = 'idle';
      reactionSetStage('idle');
      reactionRegister(elapsed);
    }
  });

  // 键盘也能玩：空格 / 回车
  reactionStage.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    reactionStage.dispatchEvent(new PointerEvent('pointerdown', { bubbles: false }));
  });

  function reactionTeardown() {
    // 离开页面就彻底重置：只把 state 改回 idle 会保留上一轮的 results，
    // 再进来就会从第 6 轮开始
    reactionReset();
  }

  // ============================================================ 点击测试

  const clickStage = $('[data-click-stage]');
  const clickCount = $('[data-click-count]');
  const clickCopy = $('[data-click-copy]');
  const clickTime = $('[data-click-time]');
  const clickCps = $('[data-click-cps]');
  const clickBest = $('[data-click-best]');
  const clickRestart = $('[data-click-restart]');
  const clickActions = $('[data-click-actions]');

  let click = {
    duration: 10,
    running: false,
    count: 0,
    startedAt: 0,
    finishedAt: 0,
    timer: 0,
  };

  /** 当前时长对应的最好成绩（10 秒和 60 秒分开算） */
  function updateClickBest() {
    const best = bestOf(clickKey(click.duration));
    clickBest.textContent = best ? `${Math.round(best)} clicks` : '—';
  }

  function clickReset() {
    clearInterval(click.timer);
    click.running = false;
    click.count = 0;
    click.startedAt = 0;
    click.finishedAt = 0;
    clickStage.classList.remove('is-running');
    clickCount.textContent = '0';
    clickCopy.textContent = 'Click anywhere in this box to start';
    clickTime.textContent = `${click.duration}s`;
    clickCps.textContent = '—';
    clickActions.hidden = true;
    updateClickBest();
  }

  /** 开始一轮（区域点击和下面的按钮都走这里） */
  function clickStart() {
    click.finishedAt = 0;
    click.running = true;
    click.count = 1;
    click.startedAt = performance.now();
    clickCount.textContent = '1';
    clickCopy.textContent = 'Go!';
    clickCps.textContent = '—';
    clickActions.hidden = true;
    clickStage.classList.add('is-running');
    click.timer = setInterval(clickTick, 100);
  }

  function clickTick() {
    const elapsed = (performance.now() - click.startedAt) / 1000;
    const left = Math.max(0, click.duration - elapsed);
    clickTime.textContent = `${left.toFixed(1)}s`;

    if (left <= 0) clickFinish(elapsed);
  }

  function clickFinish(elapsed) {
    clearInterval(click.timer);
    click.running = false;
    clickStage.classList.remove('is-running');
    const cps = click.count / Math.max(elapsed, 0.001);
    clickCps.textContent = cps.toFixed(2);
    clickTime.textContent = '0.0s';
    click.finishedAt = performance.now();
    const record = isRecord(clickKey(click.duration), click.count);
    if (cloud.ready) {
      saveScoreToCloud(clickKey(click.duration), click.count);
      saveScoreToBoard('click', click.count, { seconds: click.duration });
    }
    const clicks = `${click.count} click${click.count === 1 ? '' : 's'}`;
    clickCopy.textContent = !cloud.ready
      ? `${clicks} in ${click.duration}s. Sign in to keep this score.`
      : record
        ? `New personal best — ${clicks}.`
        : `${clicks} in ${click.duration}s.`;
    clickActions.hidden = false;
    updateClickBest();
    refreshBests();
  }

  clickStage.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (click.running) {
      click.count += 1;
      clickCount.textContent = String(click.count);
      return;
    }
    // 一轮结束后，必须点下面的按钮才能重开，避免手还在连点时误触
    if (click.finishedAt) return;
    clickStart();
  });

  clickRestart.addEventListener('click', () => {
    // 回到"点框开始"的状态：手移回框里再点第一下，计时才起跳，不浪费这段移动时间
    clickReset();
    clickStage.focus();
  });

  $$('[data-duration]').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (click.running) return;
      $$('[data-duration]').forEach((other) => other.classList.toggle('is-selected', other === chip));
      click.duration = Number(chip.dataset.duration);
      clickReset();
    });
  });

  function clickTeardown() {
    clearInterval(click.timer);
    click.running = false;
    clickReset();
  }

  // ============================================================ 打字测试

  // 每次随机抽一段；长度都在 400 字符以上，够长
  const PASSAGES = [
    `Typing quickly is less about moving your fingers and more about trusting them. When you stop watching every key and let your hands repeat what they already know, the words begin to arrive in a steadier rhythm. The trick is to keep your eyes on the sentence ahead of the one you are writing, the way a driver looks down the road instead of at the bonnet. Accuracy first, speed second, because a fast mistake always costs more time than a slow correct letter.`,

    `Most of the work happens before anything is written down. You sit with a problem long enough that the noise around it begins to settle, and what is left is usually a single question worth answering. Tools cannot shorten that part. They can only make the answering faster once you know what you are asking. So the useful habit is not to collect more equipment, but to stay with one thing a little longer than feels comfortable, and to notice when your attention quietly leaves the room.`,

    `Early morning is the only hour when a city belongs to the people who walk it. Shutters are still down, the roads are wide and empty, and every sound carries farther than it will later in the day. Bakeries switch on their lights one by one, and the smell of bread drifts across the pavement in slow waves. Nobody is in a hurry yet, and for a few minutes the streets feel less like infrastructure and more like a place someone built on purpose.`,

    `The first version of anything should be small enough to explain in one breath. If you cannot describe what it does without listing its features, it is probably doing too much, and the parts will start to argue with each other. Build the plainest thing that works, use it for a week, and notice where you hesitate. The hesitation is the real specification, and it is almost never where you expected it to be before you started.`,

    `Light does most of the work in a photograph, and it is rarely the light you planned for. A room at four in the afternoon, with the sun low and the curtains half closed, will show you textures that no amount of bright, even illumination can produce. The same is true of a face. What makes it readable is not the amount of light but the direction it comes from, and the small shadows it leaves behind the eyes.`,
  ];

  const passageNode = $('[data-typing-passage]');
  const typingInput = $('[data-typing-input]');
  const typingTime = $('[data-typing-time]');
  const typingWpm = $('[data-typing-wpm]');
  const typingAccuracy = $('[data-typing-accuracy]');

  let typing = {
    target: '',
    chars: [],
    startedAt: 0,   // 第一次按键的时刻
    endedAt: 0,     // 打完整段的时刻
    timer: 0,       // 走秒用的 interval
    finished: false,
    lastPassageIndex: -1,
  };

  /** 已经用了多少秒；结束之后不再走表 */
  function typingElapsed() {
    if (!typing.startedAt) return 0;
    const end = typing.endedAt || performance.now();
    return Math.max(0, (end - typing.startedAt) / 1000);
  }

  /** 第一次按键就开始计时，不等到 input 事件 */
  function typingStartClock() {
    if (typing.startedAt || typing.finished) return;
    typing.startedAt = performance.now();
    typing.timer = setInterval(typingTick, 50); // 50ms 刷新一次，看起来是连续走的
  }

  function typingStopClock() {
    clearInterval(typing.timer);
    typing.timer = 0;
  }

  function typingResumeClock() {
    if (typing.startedAt && !typing.finished && !typing.timer) {
      typing.timer = setInterval(typingTick, 50);
    }
  }

  function typingStartNewPassage() {
    // 避免连续抽到同一段
    let index = Math.floor(Math.random() * PASSAGES.length);
    if (PASSAGES.length > 1 && index === typing.lastPassageIndex) {
      index = (index + 1) % PASSAGES.length;
    }
    typing.lastPassageIndex = index;
    typing.target = PASSAGES[index];
    typingStopClock();
    typing.startedAt = 0;
    typing.endedAt = 0;
    typing.finished = false;

    passageNode.innerHTML = '';
    typing.chars = Array.from(typing.target).map((character) => {
      const span = document.createElement('span');
      span.className = 'hb-char';
      span.textContent = character;
      passageNode.appendChild(span);
      return span;
    });

    typingInput.value = '';
    typingInput.disabled = false;
    typingTime.textContent = '0.0s';
    typingWpm.textContent = '—';
    typingAccuracy.textContent = '—';
  }

  function typingStats() {
    const typed = typingInput.value;
    const elapsed = typingElapsed();

    // 逐位比对：错一个只算那一个错，不影响后面的字符
    let correct = 0;
    for (let i = 0; i < typed.length; i += 1) {
      if (typed[i] === typing.target[i]) correct += 1;
    }

    const minutes = elapsed / 60;
    const wpm = minutes > 0 ? (correct / 5) / minutes : 0;
    const accuracy = typed.length ? (correct / typed.length) * 100 : 0;

    return { typed, elapsed, correct, wpm, accuracy };
  }

  function typingRender() {
    const typed = typingInput.value;
    for (let i = 0; i < typing.chars.length; i += 1) {
      const span = typing.chars[i];
      span.classList.remove('is-correct', 'is-wrong', 'is-current');

      if (i < typed.length) {
        span.classList.add(typed[i] === typing.target[i] ? 'is-correct' : 'is-wrong');
      } else if (i === typed.length) {
        span.classList.add('is-current');
      }
    }
  }

  /** 只刷新数字，不改状态 */
  function typingPaint() {
    const { typed, elapsed, wpm, accuracy } = typingStats();
    typingTime.textContent = `${elapsed.toFixed(1)}s`;
    if (typed.length >= 1) {
      typingWpm.textContent = String(Math.round(wpm));
      typingAccuracy.textContent = `${Math.round(clamp(accuracy, 0, 100))}%`;
    }
    return { typed, elapsed, wpm, accuracy };
  }

  /** 每 50ms 走一次表，跟有没有打字无关 */
  function typingTick() {
    if (!typing.startedAt || typing.finished) return;
    typingPaint();
  }

  function typingUpdate() {
    typingStartClock();
    typingRender();
    const { typed, elapsed, wpm, accuracy } = typingPaint();

    if (!typing.finished && typed.length >= typing.target.length) {
      typing.finished = true;
      typing.endedAt = performance.now();   // 定格在打完整段的那一刻
      typingStopClock();
      typingInput.disabled = true;

      const finalElapsed = typingElapsed();
      const finalWpm = finalElapsed > 0 ? wpm : 0;
      const record = isRecord('typing', Math.round(finalWpm));
      saveScoreToCloud('typing', Math.round(finalWpm));
      saveScoreToBoard('typing', Math.round(finalWpm), { accuracy: Math.round(accuracy) });

      typingTime.textContent = `${finalElapsed.toFixed(1)}s`;
      typingWpm.textContent = String(Math.round(finalWpm));
      typingAccuracy.textContent = `${Math.round(clamp(accuracy, 0, 100))}%`;
      if (cloud.ready && record) typingWpm.textContent = `${Math.round(finalWpm)} ★`;
      refreshBests();
    }
  }

  // 禁用复制粘贴与拖拽
  ['paste', 'copy', 'cut', 'drop', 'dragover'].forEach((type) => {
    typingInput.addEventListener(type, (event) => event.preventDefault());
  });
  typingInput.addEventListener('contextmenu', (event) => event.preventDefault());
  typingInput.addEventListener('input', typingUpdate);

  // keydown / beforeinput 比 input 事件更早触发，计时从这里开始
  typingInput.addEventListener('keydown', (event) => {
    if (event.key && event.key.length === 1) typingStartClock();
  });
  typingInput.addEventListener('beforeinput', (event) => {
    if (String(event.inputType || '').startsWith('insert')) typingStartClock();
  });

  $('[data-typing-restart]').addEventListener('click', () => {
    typingStartNewPassage();
    typingInput.focus();
  });

  // ============================================================ 记数字

  const NUM_MAX = 50;
  const numDisplay = $('[data-num-display]');
  const numTitle = $('[data-num-title]');
  const numCopy = $('[data-num-copy]');
  const numForm = $('[data-num-form]');
  const numInput = $('[data-num-input]');
  const numLevelEl = $('[data-num-level]');
  const numDigitsEl = $('[data-num-digits]');
  const numCurrent = $('[data-num-current]');
  const numBest = $('[data-num-best]');
  const numDigitsBest = $('[data-num-digits-best]');
  const numState = $('[data-num-state]');

  const numbers = { level: 1, answer: '', timer: 0, playing: false };
  const numStage = $('[data-num-stage]');

  function randomNumber(length) {
    let out = '';
    for (let i = 0; i < length; i += 1) out += String(Math.floor(Math.random() * 10));
    return out;
  }

  function updateNumberBests() {
    const best = bestOf('numbers');
    if (numBest) numBest.textContent = best ? `Level ${Math.round(best)}` : '—';
    if (numDigitsBest) numDigitsBest.textContent = best ? String(Math.round(best)) : '—';
  }

  function numbersReset() {
    clearTimeout(numbers.timer);
    numbers.playing = false;
    numbers.level = 1;
    numbers.answer = '';
    if (numDisplay) numDisplay.hidden = true;
    if (numForm) numForm.hidden = true;
    if (numTitle) numTitle.textContent = 'Remember the number';
    if (numCopy) numCopy.textContent = 'Click the box to start. The number disappears when you have to type it.';
    if (numLevelEl) numLevelEl.textContent = '1';
    if (numDigitsEl) numDigitsEl.textContent = '1';
    if (numCurrent) numCurrent.textContent = '—';
    if (numState) numState.textContent = '';
    updateNumberBests();
  }

  function numbersRound() {
    numbers.playing = true;
    const digits = Math.min(numbers.level, NUM_MAX);
    numbers.answer = randomNumber(digits);
    if (numLevelEl) numLevelEl.textContent = String(numbers.level);
    if (numDigitsEl) numDigitsEl.textContent = String(digits);
    if (numCurrent) numCurrent.textContent = String(numbers.level);
    if (numTitle) numTitle.textContent = 'Remember the number';
    if (numCopy) numCopy.textContent = '';
    if (numDisplay) { numDisplay.textContent = numbers.answer; numDisplay.hidden = false; }
    if (numForm) numForm.hidden = true;

    // 位数越多，给的时间越长
    const showMs = 1000 + digits * 320;
    numbers.timer = setTimeout(() => {
      if (activeView !== 'numbers') return;
      if (numDisplay) numDisplay.hidden = true;
      if (numTitle) numTitle.textContent = 'Type what you saw';
      if (numForm) numForm.hidden = false;
      if (numInput) { numInput.value = ''; numInput.focus(); }
    }, showMs);
  }

  function numbersFinish(perfect) {
    numbers.playing = false;
    clearTimeout(numbers.timer);
    if (numForm) numForm.hidden = true;
    if (numDisplay) numDisplay.hidden = true;

    const reached = perfect ? NUM_MAX : numbers.level - 1;
    if (numTitle) numTitle.textContent = perfect ? 'Perfect run' : 'Game over';
    if (numCopy) numCopy.textContent =
      `You remembered ${reached} digit${reached === 1 ? '' : 's'}. Click to try again.`;
    if (numCurrent) numCurrent.textContent = String(reached);

    if (cloud.ready) {
      const record = isRecord('numbers', reached);
      saveScoreToCloud('numbers', reached);
      // 每次都写一条：榜单只显示每人最好的一次，
      // 但如果只在破纪录时写，之前没写进去的成绩就永远补不上了
      saveScoreToBoard('numbers', reached).then((err) => {
        if (!numState) return;
        numState.textContent = err ? `Leaderboard write failed: ${err}` : (record ? 'New best saved.' : 'Saved.');
      });
    }
    updateNumberBests();
  }

  function numbersTeardown() {
    clearTimeout(numbers.timer);
    // 中途离开也要记成绩，否则"答对了 10 位但没答错"就永远不会上榜
    if (numbers.playing) {
      numbersFinish(false);
      return;
    }
    numbers.playing = false;
  }

  if (numForm) {
    numForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!numbers.playing || !numInput) return;
      const answer = numInput.value.trim();
      if (!answer) return;
      if (answer === numbers.answer) {
        numbers.level += 1;
        if (numbers.level > NUM_MAX) { numbersFinish(true); return; }
        numbersRound();
        return;
      }
      numbersFinish(false);
    });
  }
  // 跟反应测试一样：点舞台就开始
  numStage?.addEventListener('pointerdown', (event) => {
    if (numbers.playing) return;
    if (event.target.closest('[data-num-actions]')) return;
    event.preventDefault();
    numbers.level = 1;
    numbersRound();
  });

  // ============================================================ 记忆顺序

  const SEQ_MAX = 50;
  const seqCells = $$('.hb-cell');
  const seqStatus = $('[data-seq-status]');
  const seqLevelEl = $('[data-seq-level]');
  const seqLengthEl = $('[data-seq-length]');
  const seqCurrent = $('[data-seq-current]');
  const seqBest = $('[data-seq-best]');
  const seqSteps = $('[data-seq-steps]');
  const seqState = $('[data-seq-state]');

  const sequence = { level: 1, seq: [], index: 0, accepting: false, running: false, timers: [] };

  function seqClearTimers() {
    sequence.timers.forEach((id) => clearTimeout(id));
    sequence.timers = [];
  }

  function seqLock(locked) {
    seqCells.forEach((cell) => { cell.disabled = locked; });
  }

  function updateSequenceBests() {
    const best = bestOf('sequence');
    if (seqBest) seqBest.textContent = best ? `Level ${Math.round(best)}` : '—';
    if (seqSteps) seqSteps.textContent = best ? String(Math.round(best)) : '—';
  }

  function sequenceReset() {
    seqClearTimers();
    sequence.level = 1;
    sequence.seq = [];
    sequence.index = 0;
    sequence.accepting = false;
    sequence.running = false;
    seqLock(false);
    seqCells.forEach((cell) => cell.classList.remove('is-active', 'is-right', 'is-wrong'));
    if (seqStatus) seqStatus.textContent = 'Click a square to start.';
    if (seqLevelEl) seqLevelEl.textContent = '1';
    if (seqLengthEl) seqLengthEl.textContent = '1';
    if (seqCurrent) seqCurrent.textContent = '—';
    if (seqState) seqState.textContent = '';
    updateSequenceBests();
  }

  function sequencePlay() {
    sequence.accepting = false;
    seqLock(true);
    if (seqStatus) seqStatus.textContent = 'Watch…';

    let i = 0;
    const step = () => {
      if (activeView !== 'sequence') return;
      if (i >= sequence.seq.length) {
        sequence.index = 0;
        sequence.accepting = true;
        seqLock(false);
        if (seqStatus) seqStatus.textContent = 'Your turn — repeat the order.';
        return;
      }
      const cell = seqCells[sequence.seq[i]];
      if (!cell) return;
      cell.classList.add('is-active');
      sequence.timers.push(setTimeout(() => {
        cell.classList.remove('is-active');
        i += 1;
        sequence.timers.push(setTimeout(step, 200));
      }, 450));
    };
    sequence.timers.push(setTimeout(step, 400));
  }

  function sequenceAdvance() {
    sequence.level += 1;
    if (seqLevelEl) seqLevelEl.textContent = String(sequence.level);
    if (seqLengthEl) seqLengthEl.textContent = String(sequence.level);
    if (seqCurrent) seqCurrent.textContent = String(sequence.level);
    sequence.seq.push(Math.floor(Math.random() * 9));
    sequencePlay();
  }

  function sequenceFinish() {
    seqClearTimers();
    sequence.running = false;
    sequence.accepting = false;
    // 解锁，否则按钮是 disabled，点不动也就没法重开
    seqLock(false);
    const reached = sequence.level - 1;
    if (seqStatus) seqStatus.textContent = reached > 0
      ? `Game over — you cleared ${reached} step${reached === 1 ? '' : 's'}. Click any square to try again.`
      : 'Game over. Click any square to try again.';
    if (seqCurrent) seqCurrent.textContent = String(reached);

    if (cloud.ready) {
      const record = isRecord('sequence', reached);
      saveScoreToCloud('sequence', reached);
      // 每次都写一条：榜单只显示每人最好的一次，
      // 但如果只在破纪录时写，之前没写进去的成绩就永远补不上了
      saveScoreToBoard('sequence', reached).then((err) => {
        if (!seqState) return;
        seqState.textContent = err ? `Leaderboard write failed: ${err}` : (record ? 'New best saved.' : 'Saved.');
      });
    }
    updateSequenceBests();
  }

  function sequenceTeardown() {
    const wasRunning = sequence.running;
    sequence.accepting = false;
    seqClearTimers();
    seqLock(false);
    seqCells.forEach((cell) => cell.classList.remove('is-active', 'is-right', 'is-wrong'));
    if (wasRunning) sequenceFinish();
  }

  seqCells.forEach((cell, index) => {
    cell.addEventListener('click', () => {
      // 还没开始：点任意格子就开局（跟反应测试点屏幕开始一个道理）
      if (!sequence.running) { sequenceStart(); return; }
      if (!sequence.accepting) return;
      if (index !== sequence.seq[sequence.index]) {
        cell.classList.add('is-wrong');
        sequence.timers.push(setTimeout(() => cell.classList.remove('is-wrong'), 450));
        sequenceFinish();
        return;
      }
      cell.classList.add('is-right');
      sequence.timers.push(setTimeout(() => cell.classList.remove('is-right'), 160));
      sequence.index += 1;

      if (sequence.index >= sequence.seq.length) {
        sequence.accepting = false;
        seqLock(true);
        if (sequence.level >= SEQ_MAX) {
          if (seqStatus) seqStatus.textContent = 'Perfect run.';
          sequenceFinish();
          return;
        }
        sequence.timers.push(setTimeout(sequenceAdvance, 600));
      }
    });
  });

  function sequenceStart() {
    sequenceReset();
    sequence.running = true;
    sequence.seq = [Math.floor(Math.random() * 9)];
    if (seqLevelEl) seqLevelEl.textContent = '1';
    if (seqLengthEl) seqLengthEl.textContent = '1';
    if (seqCurrent) seqCurrent.textContent = '1';
    sequencePlay();
  }


  // ============================================================ 目标点击

  const AIM_TOTAL = 30;
  const aimStage = $('[data-aim-stage]');
  const aimHint = $('[data-aim-hint]');
  const aimHitsEl = $('[data-aim-hits]');
  const aimAverageEl = $('[data-aim-average]');
  const aimBestEl = $('[data-aim-best]');
  const aimState = $('[data-aim-state]');
  const aimActions = $('[data-aim-actions]');
  const aimRestart = $('[data-aim-restart]');

  const aim = { hits: 0, times: [], targetAt: 0, playing: false, finished: false };

  /* ---- 触屏锁定：玩的时候不让页面滚动/缩放/长按选中 ---- */
  let lockCount = 0;

  function lockScroll(on) {
    lockCount = Math.max(0, lockCount + (on ? 1 : -1));
    const locked = lockCount > 0;
    document.documentElement.style.overscrollBehavior = locked ? 'none' : '';
    document.body.style.overflow = locked ? 'hidden' : '';
    document.body.style.touchAction = locked ? 'none' : '';
  }

  /* ---- 手动锁定：滚到合适位置后点一下，页面就不再跟着手指走 ---- */
  let pageLocked = false;
  const lockButton = document.createElement('button');
  lockButton.type = 'button';
  lockButton.className = 'hb-lock-toggle';
  lockButton.hidden = true;
  lockButton.setAttribute('aria-pressed', 'false');

  function paintLockButton() {
    lockButton.textContent = pageLocked ? 'Unlock page' : 'Lock page';
    lockButton.classList.toggle('is-active', pageLocked);
    lockButton.setAttribute('aria-pressed', String(pageLocked));
  }

  function lockPage() {
    if (pageLocked) return;
    pageLocked = true;
    document.body.classList.add('is-locked');
    document.documentElement.style.overscrollBehavior = 'none';
    paintLockButton();
  }

  function unlockPage() {
    if (!pageLocked) return;
    pageLocked = false;
    document.body.classList.remove('is-locked');
    document.documentElement.style.overscrollBehavior = '';
    paintLockButton();
  }

  lockButton.addEventListener('click', () => {
    if (pageLocked) unlockPage();
    else lockPage();
  });
  paintLockButton();

  const aimView = document.querySelector('#view-aim');
  // 直接挂到 body：祖先若有 transform / backdrop-filter，
  // position: fixed 会退化成 absolute（跟着内容滚），放到 body 才真正悬浮
  document.body.append(lockButton);

  function syncLockButton() {
    const visible = !!aimView && !aimView.hidden && aimView.offsetParent !== null;
    lockButton.hidden = !visible;
    if (!visible) unlockPage();
  }

  syncLockButton();
  if (aimView) {
    new MutationObserver(syncLockButton).observe(aimView, {
      attributes: true,
      attributeFilter: ['hidden', 'class', 'style'],
    });
  }
  window.addEventListener('hashchange', syncLockButton);

  // 阻止触摸拖动导致的页面滑动 / 双击缩放
  function blockTouch(event) {
    if (!pageLocked) return;
    if (event.cancelable) event.preventDefault();
  }
  document.addEventListener('touchmove', blockTouch, { passive: false });
  document.addEventListener('gesturestart', (event) => { if (aim.playing) event.preventDefault(); });
  aimStage?.addEventListener('contextmenu', (event) => {
    if (aim.playing) event.preventDefault();
  });

  function updateAimBest() {
    const best = bestOf('aim');
    if (aimBestEl) aimBestEl.textContent = best ? `${Math.round(best)} ms` : '—';
  }

  function aimClearTargets() {
    if (!aimStage) return;
    aimStage.querySelectorAll('.hb-target').forEach((target) => target.remove());
  }

  function aimReset() {
    aimClearTargets();
    aim.playing = false;
    aim.finished = false;
    aim.hits = 0;
    aim.times = [];
    if (aimHint) { aimHint.hidden = false; aimHint.textContent = 'Click anywhere in this box to start.'; }
    if (aimHitsEl) aimHitsEl.textContent = '0';
    if (aimAverageEl) aimAverageEl.textContent = '—';
    if (aimState) aimState.textContent = '';
    if (aimActions) aimActions.hidden = true;
    updateAimBest();
  }

  function aimSpawn() {
    if (!aimStage) return;
    const target = document.createElement('button');
    target.type = 'button';
    target.className = 'hb-target';
    target.setAttribute('aria-label', 'Target');

    const rect = aimStage.getBoundingClientRect();
    const pad = 44;
    const x = pad + Math.random() * Math.max(1, rect.width - pad * 2);
    const y = pad + Math.random() * Math.max(1, rect.height - pad * 2);
    target.style.left = `${x}px`;
    target.style.top = `${y}px`;

    aim.targetAt = performance.now();
    target.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (!aim.playing) return;
      aim.times.push(performance.now() - aim.targetAt);
      aim.hits += 1;
      if (aimHitsEl) aimHitsEl.textContent = String(aim.hits);
      target.remove();
      if (aim.hits >= AIM_TOTAL) aimFinish();
      else aimSpawn();
    }, { once: true });

    aimStage.append(target);
  }

  function aimFinish() {
    aim.playing = false;
    aim.finished = true;
    const total = aim.times.reduce((sum, value) => sum + value, 0);
    const average = aim.times.length ? total / aim.times.length : 0;
    if (aimAverageEl) aimAverageEl.textContent = `${Math.round(average)} ms`;
    if (aimHint) {
      aimHint.hidden = false;
      aimHint.textContent = `Done — ${Math.round(average)} ms per target.`;
    }
    if (aimActions) aimActions.hidden = false;

    if (cloud.ready) {
      const record = isRecord('aim', Math.round(average));
      saveScoreToCloud('aim', Math.round(average));
      // 每次都写一条：榜单只显示每人最好的一次，
      // 但如果只在破纪录时写，之前没写进去的成绩就永远补不上了
      saveScoreToBoard('aim', Math.round(average)).then((err) => {
        if (!aimState) return;
        aimState.textContent = err ? `Leaderboard write failed: ${err}` : (record ? 'New best saved.' : 'Saved.');
      });
    }
    updateAimBest();
  }

  function aimTeardown() {
    aim.playing = false;
    aimClearTargets();
    unlockPage();
  }

  /** 开始一轮：清空计数，弹出第一个目标 */
  function aimStart() {
    aimClearTargets();
    aim.hits = 0;
    aim.times = [];
    aim.playing = true;
    aim.finished = false;
    if (aimHitsEl) aimHitsEl.textContent = '0';
    if (aimAverageEl) aimAverageEl.textContent = '—';
    if (aimState) aimState.textContent = '';
    if (aimHint) aimHint.hidden = true;
    if (aimActions) aimActions.hidden = true;
    aimSpawn();
  }

  aimRestart?.addEventListener('click', () => {
    aimReset();
    if (aimHint) {
      aimHint.hidden = false;
      aimHint.textContent = 'Click anywhere in this box to start.';
    }
  });

  // 在框里点一下就开局；结束后必须点下面的 Restart，避免手还在连点时误触
  aimStage?.addEventListener('pointerdown', (event) => {
    if (aim.playing) return;
    if (aim.finished) return;          // 打完后必须点 Try again
    if (event.target.closest('.hb-target')) return;
    event.preventDefault();
    aimStart();
  });




  // ============================================================ 我的成绩

  const historySearch = $('[data-history-search]');
  const historyStatus = $('[data-history-status]');
  const historyRows = $('[data-history-rows]');
  const historyBoard = $('[data-history-board]');

  const history = { rows: [], loaded: false, token: 0 };

  const TEST_LABELS = {
    reaction: 'Reaction Time',
    click: 'Click Speed',
    typing: 'Typing Speed',
    numbers: 'Number Memory',
    sequence: 'Sequence Memory',
    aim: 'Aim Trainer',
    circle: 'Circle Drawing',
  };

  // 搜索时额外认这些词，比如 numbers / digits 都能找到 Number Memory
  const TEST_KEYWORDS = {
    reaction: 'reaction time',
    click: 'click clicks speed',
    typing: 'typing wpm words',
    numbers: 'number numbers digits memory',
    sequence: 'sequence sequences simon memory',
    aim: 'aim target targets trainer',
    circle: 'circle drawing round roundness hand',
  };

  function historyScore(row) {
    const detail = row.detail || {};
    if (row.test === 'click') {
      const secs = detail.seconds === 60 ? ' (60s)' : ' (10s)';
      return `${formatScore('click', row.value)}${secs}`;
    }
    if (row.test === 'typing' && detail.accuracy != null) {
      return `${formatScore('typing', row.value)} · ${Math.round(detail.accuracy)}%`;
    }
    return formatScore(row.test, row.value);
  }

  function historyWhen(iso) {
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} `
      + `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  /** 把搜索内容拆成若干条件：日期（任何写法）或普通文字，全部满足才算匹配 */
  function parseHistoryQuery(raw) {
    return raw.toLowerCase().split(/\s+/).filter(Boolean).map((token) => {
      const parts = token.split(/[./\-]/).filter(Boolean);
      const allNumeric = parts.length > 0 && parts.every((part) => /^\d+$/.test(part));
      const isDate = (parts.length > 1 && allNumeric)
        || (parts.length === 1 && /^\d{4}$/.test(parts[0]));
      return isDate ? { type: 'date', parts: parts.map(Number) } : { type: 'text', raw: token };
    });
  }

  /** 2026-11-12 / 2026.11.12 / 12/11/2026 / 11-12 / 2026-11 都能对上 */
  function historyDateMatches(parts, date) {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const withYear = parts.find((value) => value > 31);
    if (withYear !== undefined && withYear !== year) return false;

    const rest = parts.filter((value) => value !== withYear);
    if (rest.length === 0) return true;
    if (rest.length === 1) return rest[0] === month || rest[0] === day;
    if (rest.length === 2) {
      return (rest[0] === month && rest[1] === day)
        || (rest[0] === day && rest[1] === month);
    }
    return false;
  }

  function renderHistory() {
    if (!historyRows || !historyStatus) return;

    const term = (historySearch?.value || '').trim().toLowerCase();
    const conditions = term ? parseHistoryQuery(term) : [];
    const rows = conditions.length
      ? history.rows.filter((row) => {
        const date = new Date(row.created_at);
        const when = historyWhen(row.created_at);
        const haystack = `${when} ${when.replace(/[-:]/g, ' ')} ${TEST_LABELS[row.test] || row.test} ${TEST_KEYWORDS[row.test] || ''} ${historyScore(row)}`.toLowerCase();
        return conditions.every((cond) => (cond.type === 'date'
          ? historyDateMatches(cond.parts, date)
          : haystack.includes(cond.raw)));
      })
      : history.rows;

    historyRows.innerHTML = '';
    if (!rows.length) {
      historyStatus.hidden = false;
      historyStatus.textContent = history.rows.length
        ? 'No scores match that search.'
        : 'No scores yet. Play a test and it will show up here.';
      if (historyBoard) historyBoard.hidden = true;
      return;
    }

    if (historyBoard) historyBoard.hidden = false;
    if (term) {
      historyStatus.hidden = false;
      historyStatus.textContent = `${rows.length} of ${history.rows.length} scores`;
    } else {
      historyStatus.hidden = true;
    }

    // 先按时间正序算出"当时是否破纪录"，再倒序展示
    const chronological = [...rows].slice(0, 500).sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at));

    const runningBest = new Map();
    const wasRecord = new Map();   // created_at + test -> bool
    chronological.forEach((row) => {
      const value = Number(row.value);
      if (!Number.isFinite(value)) return;
      const key = `${row.created_at}|${row.test}`;
      const current = runningBest.get(row.test);
      const better = current === undefined
        || (LOWER_IS_BETTER.has(row.test) ? value < current : value > current);
      wasRecord.set(key, better);
      if (better) runningBest.set(row.test, value);
    });

    rows.slice(0, 500).forEach((row) => {
      const li = document.createElement('li');
      li.className = 'hb-board-row hb-history-row';

      const when = document.createElement('span');
      when.className = 'hb-history-when';
      when.textContent = historyWhen(row.created_at);

      const test = document.createElement('span');
      test.className = 'hb-history-test';
      test.textContent = TEST_LABELS[row.test] || row.test;

      const score = document.createElement('span');
      score.className = 'hb-board-score';
      score.textContent = historyScore(row);

      const cardButton = document.createElement('button');
      cardButton.type = 'button';
      cardButton.className = 'hb-card-button';
      cardButton.textContent = 'Card';
      cardButton.addEventListener('click', (event) => {
        event.stopPropagation();
        window.IYSCard?.open({
          test: TEST_LABELS[row.test] || row.test,
          score: historyScore(row),
          date: historyWhen(row.created_at),
          name: (cloud.user?.user_metadata?.display_name || '').trim(),
        });
      });

      li.append(when, test, score, cardButton);

      if (wasRecord.get(`${row.created_at}|${row.test}`)) {
        const badge = document.createElement('span');
        badge.className = 'hb-record-badge';
        badge.textContent = 'Record';
        badge.title = 'This run set a personal best when it was played.';
        li.append(badge);
      }
      historyRows.append(li);
    });
  }

  async function loadHistory(force = false) {
    if (!historyStatus || !historyRows) return;
    // 直接打开 #history 时，账号信息可能还没读完，等一下
    if (!cloud.ready) {
      await new Promise((resolve) => {
        const startedAt = Date.now();
        const timer = setInterval(() => {
          if (cloud.ready || Date.now() - startedAt > 6000) {
            clearInterval(timer);
            resolve();
          }
        }, 100);
      });
    }
    const client = window.iysSupabase;

    if (!cloud.ready || !client) {
      historyStatus.hidden = false;
      historyStatus.textContent = 'Sign in to see your scores.';
      if (historyBoard) historyBoard.hidden = true;
      return;
    }

    if (history.loaded && !force) {
      renderHistory();
      return;
    }

    history.token += 1;
    const token = history.token;
    historyStatus.hidden = false;
    historyStatus.textContent = 'Loading…';

    try {
      const { data: sessionData } = await client.auth.getSession();
      const user = sessionData?.session?.user;
      if (!user) {
        historyStatus.textContent = 'Sign in to see your scores.';
        return;
      }

      const { data, error } = await client
        .from('benchmark_scores')
        .select('test, value, detail, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1000);
      if (error) throw error;
      if (token !== history.token || activeView !== 'history') return;

      history.rows = data || [];
      history.loaded = true;
      renderHistory();
    } catch (error) {
      if (token !== history.token) return;
      historyStatus.hidden = false;
      historyStatus.textContent = 'Could not load your scores. Try again.';
      console.warn('[benchmark] 历史成绩加载失败：', error?.message || error);
    }
  }

  historySearch?.addEventListener('input', renderHistory);


  // ============================================================ 画圆

  const CIRCLE_MIN_RADIUS = 45;

  const circleCanvas = $('[data-circle-canvas]');
  const circleStage = $('[data-circle-stage]');
  const circleHint = $('[data-circle-hint]');
  const circleNote = $('[data-circle-note]');
  const circleScoreEl = $('[data-circle-score]');
  const circleBestEl = $('[data-circle-best]');
  const circleRadiusEl = $('[data-circle-radius]');
  const circleState = $('[data-circle-state]');

  const circle = { points: [], drawing: false, finished: false, result: null };

  function circleContext() {
    return circleCanvas ? circleCanvas.getContext('2d') : null;
  }

  function sizeCircleCanvas() {
    if (!circleCanvas) return;
    const rect = circleCanvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = window.devicePixelRatio || 1;
    circleCanvas.width = Math.round(rect.width * dpr);
    circleCanvas.height = Math.round(rect.height * dpr);
    circleRedraw();
  }

  function circleCenter() {
    const rect = circleCanvas.getBoundingClientRect();
    return { x: rect.width / 2, y: rect.height / 2 };
  }

  function circlePointFromEvent(event) {
    const rect = circleCanvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }


  /** 画圆用的品牌渐变：左半粉、右半蓝，中间过渡 */
  function circleStrokeStyle(ctx) {
    let minX = Infinity;
    let maxX = -Infinity;
    for (const point of circle.points) {
      if (point.x < minX) minX = point.x;
      if (point.x > maxX) maxX = point.x;
    }
    if (!Number.isFinite(minX) || maxX - minX < 1) return '#f07acb';

    const gradient = ctx.createLinearGradient(minX, 0, maxX, 0);
    gradient.addColorStop(0.00, '#ffe7ff');   // 品牌粉（最深就是它）
    gradient.addColorStop(0.35, '#ffe7ff');
    gradient.addColorStop(0.65, '#dcf1ff');   // 品牌蓝
    gradient.addColorStop(1.00, '#dcf1ff');
    return gradient;
  }

  function circleRedraw() {
    const ctx = circleContext();
    if (!ctx || !circleCanvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = circleCanvas.width / dpr;
    const h = circleCanvas.height / dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 圆心一直显示在画面正中
    const fixed = circleCenter();
    ctx.beginPath();
    ctx.arc(fixed.x, fixed.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#1d1d1f';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(fixed.x, fixed.y, 7, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(29, 29, 31, 0.25)';
    ctx.stroke();

    if (!circle.points.length) return;

    // 用户这条线：左粉右蓝、中间渐变
    ctx.beginPath();
    ctx.moveTo(circle.points[0].x, circle.points[0].y);
    for (const point of circle.points.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = circleStrokeStyle(ctx);
    // 浅色的品牌色需要一点极轻的投影，才在白底上立得住
    ctx.shadowColor = 'rgba(96, 84, 140, 0.22)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // 评分后画一个理想圆做对比（画得很准时就不画，免得互相叠着看不清）
    if (circle.result?.center && circle.result.accuracy < 95) {
      ctx.beginPath();
      ctx.setLineDash([4, 7]);
      ctx.arc(circle.result.center.x, circle.result.center.y, circle.result.radius, 0, Math.PI * 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(29, 29, 31, 0.16)';
      ctx.stroke();
      ctx.setLineDash([]);

      // 圆心（黑点）
      ctx.beginPath();
      ctx.arc(circle.result.center.x, circle.result.center.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#1d1d1f';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(circle.result.center.x, circle.result.center.y, 7, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(29, 29, 31, 0.25)';
      ctx.stroke();
    }
  }

  function updateCircleBests() {
    const best = bestOf('circle');
    if (circleBestEl) circleBestEl.textContent = best ? `${Math.round(best)}%` : '—';
  }

  function circleReset() {
    circle.points = [];
    circle.drawing = false;
    circle.finished = false;
    circle.result = null;
    if (circleHint) {
      circleHint.hidden = false;
      circleHint.textContent = 'Press and drag to draw a circle';
    }
    if (circleNote) circleNote.hidden = false;
    if (circleScoreEl) circleScoreEl.textContent = '—';
    if (circleRadiusEl) circleRadiusEl.textContent = '—';
    if (circleState) circleState.textContent = '';
    circleRedraw();
    updateCircleBests();
  }

  function evaluateCircle(points) {
    if (points.length < 30) return { ok: false, reason: 'Draw the whole circle in one stroke.' };

    const { x: cx, y: cy } = circleCenter();
    const radii = points.map((p) => Math.hypot(p.x - cx, p.y - cy));
    const meanR = radii.reduce((a, b) => a + b, 0) / radii.length;

    if (meanR < CIRCLE_MIN_RADIUS) return { ok: false, reason: 'Too small — draw a bigger circle.' };

    const minR = Math.min(...radii);
    const maxR = Math.max(...radii);
    const centroidX = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const centroidY = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    const offset = Math.hypot(centroidX - cx, centroidY - cy);
    if (maxR / Math.max(minR, 1) > 2.4 || offset > meanR * 0.45) {
      return { ok: false, reason: 'Draw around the dot — keep it in the middle.' };
    }

    const tooClose = radii.filter((r) => r < meanR * 0.45).length;
    if (tooClose > points.length * 0.25) return { ok: false, reason: 'Keep away from the middle of the circle.' };

    let maxGap = 0;
    let previous = null;
    for (const point of points) {
      const angle = Math.atan2(point.y - cy, point.x - cx);
      if (previous !== null) {
        let delta = Math.abs(angle - previous);
        if (delta > Math.PI) delta = Math.PI * 2 - delta;
        if (delta > maxGap) maxGap = delta;
      }
      previous = angle;
    }
    if (maxGap > Math.PI / 3) return { ok: false, reason: 'Close the loop — go all the way round.' };

    const first = points[0];
    const last = points[points.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) / meanR > 0.6) {
      return { ok: false, reason: 'Finish near where you started.' };
    }

    const rms = Math.sqrt(radii.reduce((sum, r) => sum + (r - meanR) ** 2, 0) / radii.length);
    const accuracy = Math.max(0, Math.min(100, Math.round(100 * (1 - (rms / meanR) * 2.4))));
    return { ok: true, accuracy, radius: meanR, center: circleCenter() };
  }

  function circleFinish() {
    circle.drawing = false;
    const result = evaluateCircle(circle.points);
    if (!result.ok) {
      circle.result = null;
      circleRedraw();
      if (circleHint) {
        circleHint.hidden = false;
        circleHint.textContent = result.reason;
      }
      if (circleScoreEl) circleScoreEl.textContent = '—';
      if (circleState) circleState.textContent = '';
      return;
    }

    circle.finished = true;
    circle.result = result;
    circleRedraw();

    if (circleHint) {
      circleHint.hidden = false;
      circleHint.textContent = 'Draw again to try another circle.';
    }
    if (circleNote) circleNote.hidden = true;
    if (circleScoreEl) circleScoreEl.textContent = `${result.accuracy}%`;
    if (circleRadiusEl) circleRadiusEl.textContent = `${Math.round(result.radius)} px`;
    if (cloud.ready) {
      const record = isRecord('circle', result.accuracy);
      saveScoreToCloud('circle', result.accuracy).then(() => {
        updateCircleBests();
        refreshBests();
      });
      saveScoreToBoard('circle', result.accuracy);
      if (circleState) circleState.textContent = record ? 'New best saved.' : 'Saved.';
    } else if (circleState) {
      circleState.textContent = '';
    }
    updateCircleBests();
  }

  function circleTeardown() {
    circle.drawing = false;
  }

  if (circleCanvas) {
    circleCanvas.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      circleCanvas.setPointerCapture?.(event.pointerId);
      circle.points = [circlePointFromEvent(event)];
      circle.drawing = true;
      circle.finished = false;
      circle.result = null;
      if (circleHint) circleHint.hidden = true;
      if (circleNote) circleNote.hidden = true;
      if (circleScoreEl) circleScoreEl.textContent = '—';
      if (circleRadiusEl) circleRadiusEl.textContent = '—';
      if (circleState) circleState.textContent = '';
      circleRedraw();
    });

    circleCanvas.addEventListener('pointermove', (event) => {
      if (!circle.drawing) return;
      event.preventDefault();
      const point = circlePointFromEvent(event);
      const last = circle.points[circle.points.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < 1.5) return;
      circle.points.push(point);
      circleRedraw();
    });

    const stop = (event) => {
      if (!circle.drawing) return;
      event.preventDefault();
      circleFinish();
    };
    circleCanvas.addEventListener('pointerup', stop);
    circleCanvas.addEventListener('pointercancel', stop);
    circleCanvas.addEventListener('pointerleave', (event) => {
      if (circle.drawing) stop(event);
    });

    window.addEventListener('resize', sizeCircleCanvas);
  }

  // 直接在画布上再画一笔就是新的一轮，不需要按钮


  // ============================================================ IYM 广告

  const adPanel = $('[data-iym-ad]');


  // 从 IYM AutoClicker 页面点过来时会带 ?iym=member，这里记住"已经在用"
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('iym') === 'member') {
      localStorage.setItem('iym-autoclicker-member', '1');
      params.delete('iym');
      const query = params.toString();
      window.history.replaceState(null, '', window.location.pathname
        + (query ? `?${query}` : '') + window.location.hash);
    }
  } catch (error) {
    console.warn('[benchmark] 广告偏好读取失败', error);
  }

  /** 已经在用 IYM AutoClicker 的人不显示广告（账号里有标记就跳过） */
  function iymAdHiddenByPreference() {
    try {
      if (localStorage.getItem('iym-autoclicker-member') === '1') return true;
    } catch (error) {
      // 忽略
    }
    const meta = cloud.user?.user_metadata;
    return Boolean(meta?.iym_member || meta?.autoclicker_member || meta?.iym_autoclicker);
  }

  function showIymAd() {
    if (!adPanel || iymAdHiddenByPreference()) return;
    adPanel.classList.add('is-visible');
  }

  function hideIymAd() {
    if (!adPanel) return;
    adPanel.classList.remove('is-visible');
  }

  $('[data-iym-ad-close]')?.addEventListener('click', hideIymAd);

  // ============================================================ 排行榜

  const lbRows = $('[data-lb-rows]');
  const lbStatus = $('[data-lb-status]');
  const lbDuration = $('[data-lb-duration]');

  const leaderboard = { test: 'reaction', seconds: 10 };
  let leaderboardToken = 0; // 快速切标签时，丢掉已经过期的请求结果

  const BOARD_COLORS = ['#6554d9', '#0a84ff', '#2fa36b', '#e0453f', '#c2410c', '#0891b2', '#7c3aed', '#be185d'];

  function boardColor(name) {
    const text = String(name || '');
    let hash = 0;
    for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) % 100003;
    return BOARD_COLORS[hash % BOARD_COLORS.length];
  }

  /**
   * 排行榜里的头像。
   * 头像文件路径是固定的 avatars/<user_id>/avatar.jpg，
   * 所以按 ID 拼地址就能拿到，旧成绩也能显示照片；
   * 没有文件（404）时自动退回首字母。
   */
  function boardAvatar(userId, name, size = 28) {
    const el = document.createElement('span');
    el.className = 'avatar';
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;

    const paintInitial = () => {
      el.textContent = (String(name || '?').trim().slice(0, 1) || '?').toUpperCase();
      el.style.fontSize = `${Math.round(size * 0.42)}px`;
      el.style.backgroundColor = boardColor(name);
    };

    const base = window.IYS_SUPABASE_URL;
    if (userId && base) {
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = '';
      img.src = `${base}/storage/v1/object/public/avatars/${userId}/avatar.jpg`;
      img.addEventListener('error', () => {
        img.remove();
        paintInitial();
      }, { once: true });
      el.append(img);
    } else {
      paintInitial();
    }
    return el;
  }

  function formatScore(test, value) {
    if (test === 'reaction' || test === 'aim') return `${Math.round(value)} ms`;
    if (test === 'typing') return `${Math.round(value)} WPM`;
    if (test === 'numbers' || test === 'sequence') return `Level ${Math.round(value)}`;
    if (test === 'circle') return `${Math.round(value)}%`;
    return `${Math.round(value)}`;
  }

  const BOARD_TIER_LABELS = { vip: 'VIP', svip: 'SVIP', iysvip: 'IYSVIP' };

  function isBoardTier(value) {
    return typeof value === 'string'
      && Object.prototype.hasOwnProperty.call(BOARD_TIER_LABELS, value);
  }

  function setBoardTierBadge(node, tier) {
    if (!node) return;
    const name = node.querySelector('.hb-board-name');
    if (!name) return;
    let badge = name.querySelector('.hb-board-pro');
    if (!isBoardTier(tier)) {
      if (badge) badge.remove();
      return;
    }
    if (!badge) {
      badge = document.createElement('span');
      name.append(badge);
    }
    badge.className = `hb-board-pro tier-${tier}`;
    badge.textContent = BOARD_TIER_LABELS[tier];
  }

  /** 把一条成绩写进共享表，供排行榜读取；表不存在时静默跳过 */
  async function saveScoreToBoard(test, value, extra = {}) {
    const client = window.iysSupabase;
    if (!client || !cloud.ready) return 'Not signed in — the score was not sent to the leaderboard.';
    try {
      const { data } = await client.auth.getSession();
      const user = data?.session?.user;
      if (!user) return;
      // 只显示用户名（注册时填的 Name）；没填就显示 Player，绝不用邮箱
      const displayName = user.user_metadata?.display_name;
      const name = (typeof displayName === 'string' && displayName.trim()) || 'Player';
      const tier = window.IYS?.license?.tier?.();
      const { error } = await client.from('benchmark_scores').insert({
        user_id: user.id,
        test,
        value,
        detail: {
          name,
          avatar: user.user_metadata?.avatar_url || null,
          pro: Boolean(window.IYS?.license?.isPro()),
          tier: isBoardTier(tier) ? tier : null,
          ...extra,
        },
      });
      if (error) {
        console.warn('[benchmark] 排行榜写入失败：', error.message);
        return error.message;
      }
      return null;
    } catch (error) {
      console.warn('[benchmark] 排行榜写入失败：', error?.message || error);
      return error?.message || String(error);
    }
  }

  async function loadLeaderboard() {
    const client = window.iysSupabase;
    if (!lbRows || !lbStatus) return;

    const token = ++leaderboardToken;

    lbRows.innerHTML = '';
    lbStatus.hidden = false;
    lbStatus.textContent = 'Loading…';

    if (!client) {
      lbStatus.textContent = 'Leaderboard is not available right now.';
      return;
    }

    // 多取一些，去重之后再截前 100
    let query = client
      .from('benchmark_scores')
      .select('user_id, test, value, detail')
      .limit(1000)
      .order('value', { ascending: leaderboard.test === 'reaction' || leaderboard.test === 'aim' });

    if (leaderboard.test === 'click') {
      query = query.eq('test', 'click').eq('detail->>seconds', String(leaderboard.seconds));
    } else {
      query = query.eq('test', leaderboard.test);
    }

    const { data, error } = await query;

    // 期间又切了标签，这次的结果作废，避免两次渲染叠在一起
    if (token !== leaderboardToken) return;

    if (error) {
      console.warn('[benchmark] 排行榜读取失败：', error.message);
      lbStatus.textContent = error.code === 'PGRST205'
        ? 'Leaderboard is not set up yet.'
        : 'Could not load the leaderboard.';
      return;
    }

    if (!data || data.length === 0) {
      lbStatus.textContent = 'No scores yet — be the first.';
      return;
    }

    // 用账号当前的名字，而不是提交成绩时的旧名字
    const liveNames = new Map();
    try {
      const ids = [...new Set(data.map((row) => row.user_id).filter(Boolean))];
      if (ids.length) {
        const { data: nameRows } = await client.rpc('leaderboard_names', { p_ids: ids });
        (nameRows ?? []).forEach((row) => {
          if (row.user_id && row.name) liveNames.set(row.user_id, row.name);
        });
      }
    } catch (nameError) {
      console.warn('[benchmark] 读取用户名失败：', nameError);
    }

    // 名字查询也是 await：期间用户可能已经切了标签，
    // 这里必须再确认一次，否则旧结果会追加到新榜单下面。
    if (token !== leaderboardToken) return;

    // 同一用户同一项目只留最好的一条（数据已按成绩排好，先出现的即最好）
    const seen = new Set();
    const top = [];
    for (const row of data) {
      const key = row.user_id || row.detail?.name || String(top.length);
      if (seen.has(key)) continue;
      seen.add(key);
      top.push(row);
      if (top.length >= 100) break;
    }

    lbStatus.hidden = true;
    const me = cloud.userId;

    // 成绩相同就并列名次，名次连续（1, 1, 1, 2, 2, 3）
    let lastLabel = null;
    let lastRank = 0;

    top.forEach((row) => {
      const label = formatScore(row.test, Number(row.value));
      if (label !== lastLabel) {
        lastRank += 1;
        lastLabel = label;
      }

      const item = document.createElement('li');
      item.className = 'hb-board-row';
      if (me && row.user_id === me) item.classList.add('is-me');
      item.dataset.rank = String(lastRank);
      if (row.user_id) item.dataset.userId = row.user_id;

      const rank = document.createElement('span');
      rank.className = 'hb-board-rank';
      rank.textContent = String(lastRank);

      const display = liveNames.get(row.user_id) || row.detail?.name || 'Player';
      const name = document.createElement('span');
      name.className = 'hb-board-name';
      name.append(boardAvatar(row.user_id, display));

      const nameText = document.createElement('span');
      nameText.className = 'hb-board-name-text';
      nameText.textContent = display;
      name.append(nameText);

      if (isBoardTier(row.detail?.tier)) {
        const knownTier = document.createElement('span');
        knownTier.className = `hb-board-pro tier-${row.detail.tier}`;
        knownTier.textContent = BOARD_TIER_LABELS[row.detail.tier];
        name.append(knownTier);
      }

      const score = document.createElement('span');
      score.className = 'hb-board-score';
      score.textContent = label;

      item.append(rank, name, score);
      lbRows.appendChild(item);
    });

    // 角标：不阻塞渲染，最多等 4 秒，失败就算了
    if (top.some((row) => row.user_id)) {
      const ids = [...new Set(top.map((row) => row.user_id).filter(Boolean))];
      const withTimeout = (promise, ms) => Promise.race([
        promise,
        new Promise((resolve) => setTimeout(() => resolve(null), ms)),
      ]);

      withTimeout(client.rpc('pro_users', { p_ids: ids }), 4000)
        .then(async (result) => {
          if (token !== leaderboardToken) return;
          const rows = result?.data;
          if (!Array.isArray(rows)) return;
          const proIds = new Set(rows.map((row) => row.user_id));

          // A stored score may contain an old pro/tier flag. The RPC is the
          // live source of truth for who still has an active membership.
          lbRows.querySelectorAll('[data-user-id]').forEach((node) => {
            if (!proIds.has(node.dataset.userId)) setBoardTierBadge(node, null);
          });

          const proRows = top.filter((row) => row.user_id && proIds.has(row.user_id));
          if (!proRows.length) return;

          // pro_users returns ids only; public_profile is the existing public
          // source for the actual tier. Fetch it only for current Pro users.
          const work = proRows.slice();
          const workers = Array.from({ length: Math.min(4, work.length) }, async () => {
            while (work.length) {
              const row = work.shift();
              const node = lbRows.querySelector(`[data-user-id="${row.user_id}"]`);
              if (!node) continue;
              const display = liveNames.get(row.user_id) || row.detail?.name || 'Player';
              let tier = isBoardTier(row.detail?.tier) ? row.detail.tier : null;
              if (!tier && row.user_id === me) {
                const ownTier = window.IYS?.license?.tier?.();
                if (isBoardTier(ownTier)) tier = ownTier;
              }
              if (display && display !== 'Player') {
                try {
                  const profileResult = await withTimeout(
                    client.rpc('public_profile', { p_username: display }),
                    3000
                  );
                  if (token !== leaderboardToken) return;
                  const profile = profileResult?.data;
                  if (profile?.ok && profile.id === row.user_id && isBoardTier(profile.tier)) {
                    tier = profile.tier;
                  }
                } catch { /* keep the fallback tier */ }
              }
              if (token !== leaderboardToken) return;
              setBoardTierBadge(node, tier || 'vip');
            }
          });
          await Promise.all(workers);
        })
        .catch(() => { /* 没有这个函数就不显示角标 */ });
    }
  }

  $$('[data-lb-test]').forEach((tab) => {
    tab.addEventListener('click', () => {
      leaderboard.test = tab.dataset.lbTest;
      $$('[data-lb-test]').forEach((other) => {
        const selected = other === tab;
        other.classList.toggle('is-selected', selected);
        other.setAttribute('aria-selected', String(selected));
      });
      if (lbDuration) lbDuration.hidden = leaderboard.test !== 'click';
      loadLeaderboard();
    });
  });

  $$('[data-lb-seconds]').forEach((chip) => {
    chip.addEventListener('click', () => {
      leaderboard.seconds = Number(chip.dataset.lbSeconds);
      $$('[data-lb-seconds]').forEach((other) => other.classList.toggle('is-selected', other === chip));
      loadLeaderboard();
    });
  });

  // ============================================================ 启动

  reactionStage.setAttribute('tabindex', '0');
  reactionStage.setAttribute('role', 'button');
  reactionReset();
  clickReset();
  numbersReset();
  sequenceReset();
  aimReset();
  circleReset();
  refreshBests();
  sizeCircleCanvas();
  typingStartNewPassage();
  showView(hashView() || 'home');

  cloudInitPromise = initCloud()
    .then(async () => {
      if (cloud.ready) await loadCloudBests();
      refreshBests();
      updateClickBest();
      updateAccountNote();
      const banner = $('[data-signin-banner]');
      if (banner) banner.hidden = cloud.ready;

      // 账号信息读完后再判断一次广告（会员就不显示）
      if (activeView === 'click') {
        if (iymAdHiddenByPreference()) hideIymAd();
        else showIymAd();
      }
      if (activeView === 'history') await loadHistory(true);
    })
    .catch((error) => console.warn('[benchmark] 初始化账号失败', error));

  window.addEventListener('hashchange', () => {
    const name = hashView();
    if (name && name !== activeView) showView(name);
  });
})();
