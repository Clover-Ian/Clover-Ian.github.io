/**
 * 创作者查看自己出的树：所有题目 + 正确答案 + 邀请码。
 */
(() => {
  const params = new URLSearchParams(location.search);
  const CODE = (params.get('code') || '').toUpperCase();
  const $ = (id) => document.getElementById(id);

  const status = $('status');
  const list = $('reviewList');

  function esc(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  async function waitClient() {
    for (let i = 0; i < 60; i += 1) {
      if (window.iysSupabase) return window.iysSupabase;
      await new Promise((r) => setTimeout(r, 120));
    }
    return null;
  }

  function fail(text) {
    status.textContent = text;
    status.classList.add('is-error');
  }

  async function load() {
    if (!CODE) { fail('No tree code in the link.'); return; }

    const client = await waitClient();
    if (!client) { fail('Could not reach the tree service.'); return; }

    const { data, error } = await client
      .from('tree_trees')
      .select('host_name, questions, created_at')
      .eq('code', CODE)
      .maybeSingle();

    if (error) { fail('Could not load the tree.'); return; }
    if (!data) { fail('No tree with that code.'); return; }

    $('hostLabel').textContent = 'Tree by';
    $('hostTitle').textContent = data.host_name || 'Your tree';
    status.textContent = `${(data.questions || []).length} questions · code ${CODE}`;

    const link = `${location.origin}${location.pathname.replace('review.html', '')}join.html?code=${CODE}`;
    $('codeOut').textContent = CODE;
    $('linkOut').value = link;
    $('shareBox').hidden = false;

    loadBoard(client);

    list.innerHTML = (data.questions || []).map((item, qi) => {
      const correct = Array.isArray(item.correct) ? item.correct.map(Number) : [Number(item.correct) || 0];
      const options = (item.options || []).map((label, oi) => `
        <li class="review-option${correct.includes(oi) ? ' is-correct' : ''}">
          <span>${esc(label)}</span>
          ${correct.includes(oi) ? '<b>✓</b>' : ''}
        </li>`).join('');

      return `
        <article class="review-q">
          <p class="review-index">Question ${qi + 1} · ${correct.length} correct</p>
          <h2>${esc(item.q)}</h2>
          <ul class="review-options">${options}</ul>
        </article>`;
    }).join('');
  }

  async function loadBoard(client) {
    const box = $('boardBox');
    const list = $('boardList');
    if (!box || !list) return;

    const { data, error } = await client
      .from('tree_plays')
      .select('name, score, total, created_at')
      .eq('tree_code', CODE)
      .order('score', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(50);

    if (error) { return; }

    if (!data || !data.length) {
      list.innerHTML = '<p class="review-empty">No one has played this tree yet.</p>';
      box.hidden = false;
      return;
    }

    const when = (iso) => {
      const d = new Date(iso);
      return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };

    list.innerHTML = data.map((row, i) => `
      <div class="review-player">
        <span class="review-rank">${i + 1}</span>
        <span class="review-name">${esc(row.name)}</span>
        <span class="review-score">${row.score} / ${row.total}</span>
        <span class="review-when">${when(row.created_at)}</span>
      </div>`).join('');
    box.hidden = false;
  }

  $('copyBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('linkOut').value);
      $('copyBtn').textContent = 'Copied';
      setTimeout(() => { $('copyBtn').textContent = 'Copy link'; }, 1500);
    } catch { $('linkOut').select(); }
  });

  load();
})();
