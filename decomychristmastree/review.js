/**
 * 创作者查看自己出的树：所有题目 + 正确答案 + 邀请码。
 */
(() => {
  const params = new URLSearchParams(location.search);
  const CODE = (params.get('code') || '').toUpperCase();
  const $ = (id) => document.getElementById(id);

  const status = $('status');
  let boardRows = [];
  let shareCanvas = null;
  let hostName = '';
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
    hostName = data.host_name || 'Your tree';
    $('hostTitle').textContent = hostName;
    status.textContent = `${(data.questions || []).length} questions · code ${CODE}`;

    const link = `${location.origin}${location.pathname.replace('review.html', '')}join.html?code=${CODE}`;
    $('codeOut').textContent = CODE;
    $('linkOut').value = link;
    $('shareBox').hidden = false;

    loadBoard(client, data.questions || []);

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

  const TREE_TOP = 74;
  const TREE_BOTTOM = 252;

  function baubleY(score, total) {
    const ratio = total ? score / total : 0;
    return TREE_BOTTOM - (TREE_BOTTOM - TREE_TOP) * ratio;
  }

  // 每一层树冠的半宽，用来保证球挂在树上
  function halfWidth(y) {
    const anchors = [[70, 26], [110, 36], [160, 52], [220, 70], [282, 88]];
    if (y <= anchors[0][0]) return anchors[0][1];
    for (let i = 1; i < anchors.length; i += 1) {
      const [y2, w2] = anchors[i];
      const [y1, w1] = anchors[i - 1];
      if (y <= y2) {
        const t = (y - y1) / (y2 - y1);
        return w1 + (w2 - w1) * t;
      }
    }
    return anchors[anchors.length - 1][1];
  }

  function paintTree(rows) {
    const crowd = document.getElementById('reviewCrowd');
    const note = document.getElementById('treeNote');
    if (!crowd) return;

    crowd.innerHTML = '';
    const palette = ['#e0313f', '#ffd166', '#8ecae6', '#a06cd5', '#43b87c', '#ff8fab', '#f4a261', '#4f7cc4'];

    rows.slice(0, 14).forEach((row, i) => {
      const y = baubleY(row.score, row.total || 10);   // 同分同高，不做上下偏移
      const w = halfWidth(y);
      const slot = (i % 4) - 1.5;                     // -1.5 / -.5 / .5 / 1.5
      const x = 110 + slot * w * 0.42;
      const color = palette[i % palette.length];
      const initial = String(row.name || '?').trim().slice(0, 1).toUpperCase();
      const name = String(row.name).replace(/[<>&"]/g, '');

      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('transform', `translate(${x} ${y})`);
      g.innerHTML = `
        <path d="M-4 -9 Q 0 -17 4 -9" fill="none" stroke="#c9a45c" stroke-width="1.6" stroke-linecap="round"/>
        <rect x="-3.6" y="-10.5" width="7.2" height="4" rx="1.4" fill="#e6c07a" stroke="#b78f45" stroke-width=".8"/>
        <circle r="8.5" fill="${color}" stroke="rgba(0,0,0,.28)" stroke-width="1.2"/>
        <ellipse cx="-3.2" cy="-3.4" rx="3.2" ry="2.2" fill="#ffffff" opacity=".55"/>
        <ellipse cx="2.6" cy="4" rx="5" ry="3" fill="#000000" opacity=".12"/>
        <text y="3.2" text-anchor="middle" font-size="8.2" font-weight="600" fill="#241407" opacity=".85">${initial}</text>
        <title>${name} — ${row.score}/${row.total}</title>`;
      crowd.append(g);
    });

    if (note) {
      note.textContent = rows.length
        ? `${rows.length} ${rows.length === 1 ? 'person has' : 'people have'} climbed this tree`
        : 'No one has climbed yet.';
    }
  }

  function buildDetail(row, questions) {
    const answers = Array.isArray(row.answers) ? row.answers : null;

    if (!answers) {
      return '<p class="review-empty">No per-question detail — this player finished before the update.</p>';
    }

    return questions.map((item, qi) => {
      const correct = Array.isArray(item.correct) ? item.correct.map(Number) : [Number(item.correct) || 0];
      const picked = Array.isArray(answers[qi]) ? answers[qi].map(Number) : [];
      const same = picked.length === correct.length && picked.every((v) => correct.includes(v));

      const pickedText = picked.map((oi) => esc(item.options?.[oi] ?? '—')).join(' · ');
      const correctText = correct.map((oi) => esc(item.options?.[oi] ?? '—')).join(' · ');

      return `
        <div class="review-answer ${same ? 'is-right' : 'is-wrong'}">
          <p class="review-answer-q">${qi + 1}. ${esc(item.q)}</p>
          <p class="review-answer-row"><span>Picked</span>${pickedText || '<em>nothing</em>'}</p>
          ${same ? '' : `<p class="review-answer-row"><span>Correct</span>${correctText}</p>`}
        </div>`;
    }).join('');
  }

  async function loadBoard(client, questions) {
    const box = $('boardBox');
    const list = $('boardList');
    if (!box || !list) return;

    const { data, error } = await client
      .from('tree_plays')
      .select('id, name, score, total, answers, created_at')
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

    paintTree(data);

    boardRows = data;

    let rank = 0;
    let lastScore = null;

    list.innerHTML = data.map((row, index) => {
      if (row.score !== lastScore) {
        rank += 1;
        lastScore = row.score;
      }
      return `
      <div class="review-player-wrap" data-player="${index}">
        <button type="button" class="review-player">
          <span class="review-rank">${rank}</span>
          <span class="review-name">${esc(row.name)}</span>
          <span class="review-score">${row.score} / ${row.total}</span>
          <span class="review-when">${when(row.created_at)}</span>
          <span class="review-chev" aria-hidden="true">›</span>
        </button>
        <div class="review-detail" hidden></div>
      </div>`;
    }).join('');
    box.hidden = false;

    list.querySelectorAll('.review-player-wrap').forEach((wrap) => {
      const row = data[Number(wrap.dataset.player)];
      const detail = wrap.querySelector('.review-detail');

      wrap.querySelector('.review-player').addEventListener('click', () => {
        if (!detail.hidden) {
          detail.hidden = true;
          wrap.classList.remove('is-open');
          return;
        }

        if (!detail.dataset.built) {
          detail.innerHTML = buildDetail(row, questions);
          detail.dataset.built = '1';
        }
        detail.hidden = false;
        wrap.classList.add('is-open');
      });
    });

  }

  /* ---------- 分享卡片：把树画成一张 1080×1350 的图 ---------- */
  function svgToImage(svg, width, height) {
    const clone = svg.cloneNode(true);

    // 分享卡只画树：去掉所有玩家吊坠（名字、头像），避免暴露别人信息
    clone.querySelectorAll('#reviewCrowd, text, .review-name-label').forEach((node) => node.remove());
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    const text = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
    return new Promise((resolve) => {
      const image = new Image();
      image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
      image.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
      image.src = url;
    });
  }

  async function saveShareCard() {
    const button = $('shareCardBtn');
    const tree = document.querySelector('.review-tree');
    if (!tree) return;

    button.disabled = true;
    button.textContent = 'Drawing…';

    try {
      const W = 1080;
      const H = 1350;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');

      // 背景
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#fbf9f6');
      bg.addColorStop(1, '#f2eee6');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // 标题
      ctx.fillStyle = '#1d1d1f';
      ctx.font = '600 52px "Iowan Old Style", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('IYS Christmas Tree', W / 2, 130);

      ctx.fillStyle = '#6b655c';
      ctx.font = '400 30px -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
      ctx.fillText(hostName, W / 2, 190);

      // 树
      const image = await svgToImage(tree, 220, 320);
      if (image) {
        const treeW = 620;
        const treeH = treeW * (320 / 220);
        ctx.drawImage(image, (W - treeW) / 2, 250, treeW, treeH);
      }

      // 数据
      const total = boardRows.length;

      ctx.fillStyle = '#1d1d1f';
      ctx.font = '500 34px -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
      ctx.fillText(`${total} ${total === 1 ? 'person' : 'people'} climbed`, W / 2, 1200);

      // 邀请码
      ctx.fillStyle = '#9a938a';
      ctx.font = '400 24px ui-monospace, Menlo, monospace';
      ctx.fillText(`code ${CODE}`, W / 2, 1290);

      // 先在站内预览，用户点 Download PNG 再保存
      shareCanvas = canvas;
      const viewer = $('cardViewer');
      const preview = $('cardViewerImage');

      if (preview) preview.src = canvas.toDataURL('image/png');
      if (viewer) viewer.hidden = false;
    } finally {
      button.disabled = false;
      button.textContent = 'Save share card';
    }
  }

  $('shareCardBtn')?.addEventListener('click', saveShareCard);

  $('cardDownload')?.addEventListener('click', () => {
    if (!shareCanvas) return;
    shareCanvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `IYS-tree-${CODE}.png`;
      link.style.display = 'none';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, 'image/png');
  });

  $('cardClose')?.addEventListener('click', () => {
    const viewer = $('cardViewer');
    if (viewer) viewer.hidden = true;
  });

  $('cardViewer')?.addEventListener('click', (event) => {
    if (event.target === $('cardViewer')) $('cardViewer').hidden = true;
  });

  $('copyBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('linkOut').value);
      $('copyBtn').textContent = 'Copied';
      setTimeout(() => { $('copyBtn').textContent = 'Copy link'; }, 1500);
    } catch { $('linkOut').select(); }
  });

  const deleteBtn = $('deleteBtn');
  const deleteNote = $('deleteNote');

  deleteBtn?.addEventListener('click', async () => {
    const ok = await window.IYSConfirm({
      title: 'Delete this tree?',
      body: `${CODE} will stop working and every play on it is removed. This cannot be undone.`,
      okLabel: 'Delete',
      cancelLabel: 'Keep it',
    });
    if (!ok) return;

    deleteBtn.disabled = true;
    deleteNote.textContent = 'Deleting…';

    const client = await waitClient();
    if (!client) { deleteNote.textContent = 'Could not reach the tree service.'; deleteBtn.disabled = false; return; }

    const { data: session } = await client.auth.getSession();
    const uid = session?.session?.user?.id;
    if (!uid) { deleteNote.textContent = 'Sign in again and retry.'; deleteBtn.disabled = false; return; }

    const { error } = await client
      .from('tree_trees')
      .delete()
      .eq('code', CODE)
      .eq('owner_id', uid);

    if (error) {
      deleteNote.textContent = 'Delete failed — the database policy may be missing.';
      deleteBtn.disabled = false;
      return;
    }

    try {
      const all = JSON.parse(localStorage.getItem('iys.tree.mine') || '[]');
      localStorage.setItem('iys.tree.mine', JSON.stringify(all.filter((t) => t.code !== CODE)));
    } catch { /* 忽略 */ }

    location.href = 'index.html';
  });

  load();
})();
