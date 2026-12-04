/**
 * 出题：从 100 道题库里随机抽 10 道，创作者选自己的答案，
 * 然后调用 tree_create 生成 6 位邀请码。
 */
(() => {
  const PICK = 10;

  const el = {
    steps: {
      name: document.querySelector('[data-step="name"]'),
      quiz: document.querySelector('[data-step="quiz"]'),
      done: document.querySelector('[data-step="done"]'),
    },
    host: document.getElementById('hostInput'),
    next: document.getElementById('nextBtn'),
    note: document.getElementById('note'),
    skip: document.getElementById('skipBtn'),
    skipNote: document.getElementById('skipNote'),
    back: document.getElementById('backBtn'),
    nextBtn: document.getElementById('nextQBtn'),
    customBtn: document.getElementById('customBtn'),
    customPanel: document.getElementById('customPanel'),
    cqText: document.getElementById('cqText'),
    cqSave: document.getElementById('cqSave'),
    cqCancel: document.getElementById('cqCancel'),
    cqClear: document.getElementById('cqClear'),
    cqHint: document.getElementById('cqHint'),
    draftNote: document.getElementById('draftNote'),
    pool: [],
    count: document.getElementById('mkCount'),
    dots: document.getElementById('mkDots'),
    question: document.getElementById('mkQuestion'),
    answers: document.getElementById('mkAnswers'),
    hint: document.getElementById('mkHint'),
    code: document.getElementById('code'),
    link: document.getElementById('link'),
    copy: document.getElementById('copyBtn'),
  };

  const DRAFT_KEY = 'iys.tree.draft';

  const state = {
    host: '',
    questions: [],
    index: 0,
    picked: [],
  };

  /* ---------- 草稿 ---------- */
  function saveDraft(extra) {
    try {
      const panel = el.customPanel && !el.customPanel.hidden ? {
        open: true,
        text: el.cqText.value,
        options: Array.from(el.customPanel.querySelectorAll('[data-opt]')).map((i) => i.value),
        correct: Array.from(el.customPanel.querySelectorAll('[data-correct]')).map((b) => b.checked),
      } : null;

      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        host: state.host,
        questions: state.questions,
        index: state.index,
        panel: panel || extra?.panel || null,
        at: Date.now(),
      }));
      if (el.draftNote) el.draftNote.hidden = false;
    } catch { /* 忽略 */ }
  }

  function readDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      const draft = JSON.parse(raw);
      if (!Array.isArray(draft.questions) || !draft.questions.length) return null;
      return draft;
    } catch { return null; }
  }

  function clearDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* 忽略 */ }
  }

  async function paintMyTrees() {
    const box = document.getElementById('myTrees');
    const list = document.getElementById('myTreeList');
    if (!box || !list) return;

    let mine = [];
    try { mine = JSON.parse(localStorage.getItem('iys.tree.mine') || '[]'); } catch { /* 忽略 */ }

    // 优先从数据库拿（换设备也能看到自己的树）
    const client = window.iysSupabase;
    if (client) {
      try {
        const { data } = await client.auth.getSession();
        const uid = data?.session?.user?.id;
        if (uid) {
          const { data: rows } = await client
            .from('tree_trees')
            .select('code, host_name, created_at')
            .eq('owner_id', uid)
            .order('created_at', { ascending: false })
            .limit(12);

          if (Array.isArray(rows) && rows.length) {
            mine = rows.map((r) => ({ code: r.code, host: r.host_name }));
          }
        }
      } catch { /* 回退到本地列表 */ }
    }

    if (!mine.length) {
      list.innerHTML = '<p class="mk-mine-empty">No trees yet — the one you publish will show up here.</p>';
      box.hidden = false;
      return;
    }

    list.innerHTML = mine.map((item) => `
      <div class="mk-mine-row">
        <span class="mk-mine-host">${String(item.host || '').replace(/[<>&]/g, '')}</span>
        <span class="mk-mine-code">${item.code}</span>
        <a href="review.html?code=${encodeURIComponent(item.code)}">view</a>
        <button type="button" class="my-tree-del" data-code="${item.code}">delete</button>
      </div>`).join('');
    box.hidden = false;
  }

  function show(step) {
    Object.values(el.steps).forEach((node) => { node.hidden = true; });
    el.steps[step].hidden = false;
  }

  function shuffle(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function makeItem([q, options]) {
    return { q, options, correct: [] };
  }

  function pickQuestions() {
    const bank = shuffle(window.TREE_BANK || []);
    el.pool = bank.map(makeItem);          // 剩余的题目
    const first = el.pool.splice(0, PICK);
    return first;
  }

  function skipCurrent() {
    // 换成题库里还没用过的题
    const next = el.pool.shift();
    if (!next) {
      el.skipNote.textContent = 'No more questions to swap in.';
      return;
    }

    state.questions[state.index] = next;
    el.skipNote.textContent = '';
    render();
    saveDraft();
  }

  function paintDots() {
    el.dots.innerHTML = '';
    state.questions.forEach((item, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'mk-dot' + (Array.isArray(item.correct) && item.correct.length ? ' is-done' : '') + (i === state.index ? ' is-now' : '');
      dot.title = `Question ${i + 1}`;
      dot.addEventListener('click', () => goTo(i));
      el.dots.append(dot);
    });
  }

  /* ---------- 自定义问题 ---------- */
  function openCustom() {
    const item = state.questions[state.index];
    el.cqText.value = item?.q || '';

    const opts = el.customPanel.querySelectorAll('[data-opt]');
    const marks = el.customPanel.querySelectorAll('[data-correct]');
    opts.forEach((input, i) => {
      input.value = item?.options?.[i] || '';
    });
    marks.forEach((box, i) => {
      box.checked = Array.isArray(item?.correct) && item.correct.includes(i);
    });

    el.cqHint.textContent = 'Tick the correct answer(s) — at least two options.';
    el.cqHint.classList.remove('is-error');
    el.customPanel.hidden = false;
    el.cqText.focus();
    saveDraft();
  }

  function closeCustom() {
    el.customPanel.hidden = true;
    saveDraft({ panel: null });
  }

  function saveCustom() {
    const q = (el.cqText.value || '').trim();
    const opts = Array.from(el.customPanel.querySelectorAll('[data-opt]'));
    const marks = Array.from(el.customPanel.querySelectorAll('[data-correct]'));

    const options = opts.map((input) => (input.value || '').trim());
    const filled = options.filter(Boolean);
    const correct = marks
      .map((box, i) => (box.checked && options[i] ? i : -1))
      .filter((i) => i >= 0);

    if (!q) {
      el.cqHint.textContent = 'Write a question first.';
      el.cqHint.classList.add('is-error');
      el.cqText.focus();
      return;
    }
    if (filled.length < 2) {
      el.cqHint.textContent = 'Fill in at least two options.';
      el.cqHint.classList.add('is-error');
      return;
    }
    if (!correct.length) {
      el.cqHint.textContent = 'Tick at least one correct answer.';
      el.cqHint.classList.add('is-error');
      return;
    }

    state.questions[state.index] = { q, options, correct };
    closeCustom();
    render();
    saveDraft();
  }

  function goTo(index) {
    if (index < 0 || index >= state.questions.length) return;
    state.index = index;
    render();
    saveDraft();
  }

  function render() {
    const item = state.questions[state.index];
    if (!Array.isArray(item.correct)) item.correct = [];

    el.count.textContent = `${state.index + 1} / ${state.questions.length}`;
    el.question.textContent = item.q;
    el.answers.innerHTML = '';

    item.options.forEach((label, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mk-answer' + (item.correct.includes(i) ? ' is-picked' : '');

      const mark = document.createElement('span');
      mark.className = 'mk-tick';
      mark.textContent = item.correct.includes(i) ? '✓' : '';

      button.append(mark, document.createTextNode(label));
      button.addEventListener('click', () => toggle(i));
      el.answers.append(button);
    });

    paintDots();
    el.skipNote.textContent = '';

    if (el.back) el.back.disabled = state.index === 0;
    if (el.nextBtn) el.nextBtn.disabled = item.correct.length === 0;
  }

  function toggle(index) {
    const item = state.questions[state.index];
    if (!Array.isArray(item.correct)) item.correct = [];

    const at = item.correct.indexOf(index);
    if (at === -1) item.correct.push(index);
    else item.correct.splice(at, 1);

    render();
    saveDraft();
  }

  function nextQuestion() {
    const item = state.questions[state.index];
    if (!item.correct?.length) return;

    if (state.index + 1 >= state.questions.length) {
      publish();
      return;
    }

    state.index += 1;
    render();
    saveDraft();
  }

  async function publish() {
    const client = window.iysSupabase;
    show('done');
    el.code.textContent = '…';
    el.link.value = '';

    if (!client) {
      el.code.textContent = 'Offline';
      return;
    }

    const { data: session } = await client.auth.getSession();
    if (!session?.session) {
      window.location.href = `../IYS Account Sign In.html?next=${encodeURIComponent('decomychristmastree/create.html')}`;
      return;
    }

    const { data, error } = await client.rpc('tree_create', {
      p_host: state.host,
      p_questions: state.questions,
    });

    if (error || !data) {
      el.code.textContent = 'Failed';
      el.hint.textContent = error?.message || 'Could not create the tree — try again.';
      return;
    }

    clearDraft();
    const code = String(data).toUpperCase();

    try {
      const mine = JSON.parse(localStorage.getItem('iys.tree.mine') || '[]');
      mine.unshift({ code, host: state.host, at: Date.now() });
      localStorage.setItem('iys.tree.mine', JSON.stringify(mine.slice(0, 12)));
      const myTreeList = document.getElementById('myTreeList');
  if (myTreeList) {
    myTreeList.addEventListener('click', async (event) => {
      const btn = event.target.closest('.my-tree-del');
      if (!btn) return;

      const code = btn.dataset.code;
      const ok = await window.IYSConfirm({
        title: 'Delete this tree?',
        body: `${code} will stop working and every play on it is removed. This cannot be undone.`,
        okLabel: 'Delete',
        cancelLabel: 'Keep it',
      });
      if (!ok) return;

      const client = window.iysSupabase;
      if (!client) return;

      btn.disabled = true;
      btn.textContent = '…';

      const { data: session } = await client.auth.getSession();
      const uid = session?.session?.user?.id;
      const { error } = uid
        ? await client.from('tree_trees').delete().eq('code', code).eq('owner_id', uid)
        : { error: true };

      if (error) {
        btn.textContent = 'delete';
        btn.disabled = false;
        alert('Delete failed — the database delete policy may be missing.');
        return;
      }

      try {
        const mine = JSON.parse(localStorage.getItem('iys.tree.mine') || '[]');
        localStorage.setItem('iys.tree.mine', JSON.stringify(mine.filter((t) => t.code !== code)));
      } catch { /* 忽略 */ }

      btn.closest('.mk-mine-row')?.remove();
    });
  }

  paintMyTrees();
    } catch { /* 忽略 */ }
    el.code.textContent = code;
    el.link.value = `${location.origin}${location.pathname.replace(/create\.html$/, '')}join.html?code=${code}`;
    const review = el.reviewLink || document.getElementById('reviewLink');
    if (review) review.href = `review.html?code=${code}`;
  }

  el.next.addEventListener('click', () => {
    const name = (el.host.value || '').trim().slice(0, 20);
    if (!name) {
      el.note.textContent = 'Put your name on the tree first.';
      el.note.classList.add('is-error');
      el.host.focus();
      return;
    }

    state.host = name;
    state.questions = pickQuestions();
    state.index = 0;
    show('quiz');
    render();
    saveDraft();
  });

  el.host.addEventListener('keydown', (event) => { if (event.key === 'Enter') el.next.click(); });

  // 恢复草稿
  const draft = readDraft();
  if (draft) {
    state.host = draft.host || '';
    state.questions = draft.questions;
    state.index = Math.min(draft.index || 0, draft.questions.length - 1);
    el.host.value = state.host;
    show('quiz');
    render();
    if (el.draftNote) el.draftNote.hidden = false;

    // 上次填到一半的自定义题也恢复
    if (draft.panel && draft.panel.open) {
      openCustom();
      el.cqText.value = draft.panel.text || '';
      el.customPanel.querySelectorAll('[data-opt]').forEach((input, i) => {
        input.value = draft.panel.options?.[i] || '';
      });
      el.customPanel.querySelectorAll('[data-correct]').forEach((box, i) => {
        box.checked = Boolean(draft.panel.correct?.[i]);
      });
    }
  }

  el.skip.addEventListener('click', skipCurrent);
  el.back.addEventListener('click', () => goTo(state.index - 1));
  el.nextBtn.addEventListener('click', nextQuestion);

  el.customBtn.addEventListener('click', openCustom);

  // 面板里每敲一下都存一次草稿
  el.customPanel.addEventListener('input', () => {
    if (!el.customPanel.hidden) saveDraft();
  });
  // 面板打开时每 400ms 兜底存一次（不依赖 input 事件）
  setInterval(() => {
    if (el.customPanel && !el.customPanel.hidden) saveDraft();
  }, 400);

  window.addEventListener('pagehide', () => saveDraft());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveDraft();
  });

  // 输入法组合期间不要处理按键
  el.customPanel.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Enter' && event.target.tagName === 'INPUT' && event.target.type === 'text') {
      event.preventDefault();
    }
  }, true);
  el.cqSave.addEventListener('click', saveCustom);

  el.cqClear.addEventListener('click', () => {
    el.cqText.value = '';
    el.customPanel.querySelectorAll('[data-opt]').forEach((input) => { input.value = ''; });
    el.customPanel.querySelectorAll('[data-correct]').forEach((box) => { box.checked = false; });
    el.cqText.focus();
  });
  el.cqCancel.addEventListener('click', closeCustom);
  let backdropDown = false;
  el.customPanel.addEventListener('pointerdown', (event) => {
    backdropDown = event.target === el.customPanel;
  });
  el.customPanel.addEventListener('click', (event) => {
    if (backdropDown && event.target === el.customPanel) closeCustom();
    backdropDown = false;
  });


  paintMyTrees();

  el.copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(el.link.value);
      el.copy.textContent = 'Copied';
      setTimeout(() => { el.copy.textContent = 'Copy link'; }, 1500);
    } catch { el.link.select(); }
  });
})();
