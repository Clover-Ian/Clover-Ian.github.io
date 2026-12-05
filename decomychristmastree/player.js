/** 单个玩家的逐题对错 */
(() => {
  const params = new URLSearchParams(location.search);
  const CODE = (params.get('code') || '').toUpperCase();
  const ID = params.get('id') || '';
  const $ = (id) => document.getElementById(id);

  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
  }[c]));

  async function waitClient() {
    for (let i = 0; i < 60; i += 1) {
      if (window.iysSupabase) return window.iysSupabase;
      await new Promise((r) => setTimeout(r, 150));
    }
    return null;
  }

  function fail(text) {
    $('playerScore').textContent = text;
    $('playerScore').classList.add('is-error');
  }

  async function load() {
    if (!CODE || !ID) { fail('Missing tree or player id.'); return; }
    $('backLink').href = `review.html?code=${encodeURIComponent(CODE)}`;

    const client = await waitClient();
    if (!client) { fail('Could not reach the service.'); return; }

    const [tree, play] = await Promise.all([
      client.from('tree_trees').select('host_name, questions').eq('code', CODE).maybeSingle(),
      client.from('tree_plays').select('name, score, total, answers, created_at').eq('id', ID).maybeSingle(),
    ]);

    if (tree.error || !tree.data) { fail('Tree not found.'); return; }
    if (play.error || !play.data) { fail('Player not found.'); return; }

    const row = play.data;
    $('playerName').textContent = row.name || 'Player';
    $('playerScore').textContent = `${row.score} / ${row.total} on ${tree.data.host_name}'s tree`;

    const questions = tree.data.questions || [];
    const answers = Array.isArray(row.answers) ? row.answers : null;

    if (!answers) {
      $('answerList').innerHTML = '<p class="review-empty">No per-question detail — this player finished before the update.</p>';
      return;
    }

    $('answerList').innerHTML = questions.map((item, qi) => {
      const correct = Array.isArray(item.correct) ? item.correct.map(Number) : [Number(item.correct) || 0];
      const picked = Array.isArray(answers[qi]) ? answers[qi].map(Number) : [];
      const same = picked.length === correct.length && picked.every((v) => correct.includes(v));

      const pickedText = picked.map((oi) => esc(item.options?.[oi] ?? '—')).join(' · ');
      const correctText = correct.map((oi) => esc(item.options?.[oi] ?? '—')).join(' · ');

      return `
        <article class="review-answer ${same ? 'is-right' : 'is-wrong'}">
          <p class="review-answer-q">${qi + 1}. ${esc(item.q)}</p>
          <p class="review-answer-row"><span>Picked</span>${pickedText || '<em>nothing</em>'}</p>
          ${same ? '' : `<p class="review-answer-row"><span>Correct</span>${correctText}</p>`}
        </article>`;
    }).join('');
  }

  load();
})();
