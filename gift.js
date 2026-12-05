/** 圣诞兑换码：完成三个任务后领取（一人一码，单次使用） */
(() => {
  const $ = (id) => document.getElementById(id);
  const claimBtn = $('claimBtn');
  const note = $('giftNote');

  let state = { play: false, create: false, game: false };

  function paintTasks() {
    document.querySelectorAll('[data-task]').forEach((node) => {
      const done = state[node.dataset.task];
      node.textContent = done ? 'Done' : 'Not done yet';
      node.classList.toggle('is-done', done);
    });
    const ready = state.play && state.create && state.game;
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

    state.game = localStorage.getItem('iys.games.played') === '1';

    if (uid) {
      const [plays, trees] = await Promise.all([
        client.from('tree_plays').select('id').eq('player_id', uid).limit(1),
        client.from('tree_trees').select('code').eq('owner_id', uid).limit(1),
      ]);
      state.play = Boolean(plays.data?.length);
      state.create = Boolean(trees.data?.length);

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
