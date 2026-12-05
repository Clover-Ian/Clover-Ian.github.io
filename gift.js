/** 圣诞兑换码：完成三个任务后领取（一人一码，单次使用） */
(() => {
  const $ = (id) => document.getElementById(id);
  const claimBtn = $('claimBtn');
  const note = $('giftNote');

  const ARCADE_TESTS = ['reaction', 'click', 'typing', 'numbers', 'sequence', 'aim', 'circle'];
  let state = { tree: false, arcade: false, arcadeDone: 0, games: false, gamesDone: 0 };

  function paintTasks() {
    const treeNode = document.querySelector('[data-task="tree"]');
    if (treeNode) {
      treeNode.textContent = state.tree ? 'Done — perfect climb' : 'Not done yet';
      treeNode.classList.toggle('is-done', state.tree);
    }

    const arcadeNode = document.querySelector('[data-task="arcade"]');
    if (arcadeNode) {
      arcadeNode.textContent = state.arcade
        ? 'Done — all 7 tests'
        : `${state.arcadeDone} / 7 done`;
      arcadeNode.classList.toggle('is-done', state.arcade);
    }

    const gamesNode = document.querySelector('[data-task="games"]');
    if (gamesNode) {
      gamesNode.textContent = state.games
        ? 'Done — both games played'
        : `${state.gamesDone} / 2 done`;
      gamesNode.classList.toggle('is-done', state.games);
    }

    const ready = state.tree && state.arcade && state.games;
    claimBtn.disabled = !ready;
    if (!ready) note.textContent = 'Finish all three tasks to unlock the code.';
  }

  async function waitClient() {
    for (let i = 0; i < 60; i += 1) {
      if (window.iysSupabase) return window.iysSupabase;
      await new Promise((r) => setTimeout(r, 150));
    }
    return null;
  }

  async function load() {
    const client = await waitClient();
    if (!client) return;

    const { data: session } = await client.auth.getSession();
    const uid = session?.session?.user?.id;

    const unwrapDone = localStorage.getItem('iys.games.unwrap') === '1';
    const gingerDone = localStorage.getItem('iys.games.ginger') === '1';
    state.gamesDone = Number(unwrapDone) + Number(gingerDone);
    state.games = unwrapDone && gingerDone;

    if (uid) {
      const [plays, scores] = await Promise.all([
        client.from('tree_plays').select('score, total').eq('player_id', uid).limit(50),
        client.from('benchmark_scores').select('test').eq('user_id', uid).limit(200),
      ]);

      state.tree = Boolean((plays.data || []).some((row) => row.total > 0 && row.score >= row.total));

      const done = new Set((scores.data || []).map((row) => row.test));
      state.arcadeDone = ARCADE_TESTS.filter((t) => done.has(t)).length;
      state.arcade = state.arcadeDone === ARCADE_TESTS.length;

      // 已经领过：直接把码显示出来
      const { data: mine } = await client
        .from('xmas_codes')
        .select('code')
        .eq('claimed_by', uid)
        .limit(1);

      if (mine?.length) showCode(mine[0].code, true);
    }

    paintTasks();

    await paintRemaining(client);
  }

  async function paintRemaining(client) {
    const { data: left } = await client.rpc('xmas_remaining');
    if (typeof left !== 'number') return;

    const text = left > 0 ? `${left} of 20 codes left` : 'All 20 codes have been claimed';
    $('remaining').textContent = text;
    const top = $('seatsTop');
    if (top) top.textContent = text;
  }

  function showCode(code, already) {
    $('codeBox').hidden = false;
    $('codeValue').textContent = code;
    claimBtn.hidden = true;
    note.textContent = already
      ? 'You already claimed a code — this one is yours.'
      : '';
  }

  claimBtn.addEventListener('click', async () => {
    claimBtn.disabled = true;
    note.textContent = 'Claiming…';

    const client = window.iysSupabase;
    const { data, error } = await client.rpc('xmas_claim');

    if (error || !data?.ok) {
      const reason = data?.reason;
      note.textContent = reason === 'empty'
        ? 'All codes are gone — sorry about that.'
        : 'Could not claim a code. Try again in a moment.';
      claimBtn.disabled = false;
      return;
    }

    showCode(data.code, data.again);
    await paintRemaining(client);
  });

  $('copyBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('codeValue').textContent);
      $('copyBtn').textContent = 'Copied';
      setTimeout(() => { $('copyBtn').textContent = 'Copy code'; }, 1500);
    } catch { /* 忽略 */ }
  });

  load();
})();
