/** 首页「我的树」：按当前账号从数据库读 */
(() => {
  const box = document.getElementById('myTrees');
  const list = document.getElementById('myTreeList');
  if (!box || !list) return;

  const esc = (t) => String(t).replace(/[<>&"]/g, '');
  let clientRef = null;
  let uidRef = null;

  async function run() {
    let client = window.iysSupabase;
    if (!client) {
      for (let i = 0; i < 40 && !client; i += 1) {
        await new Promise((r) => setTimeout(r, 150));
        client = window.iysSupabase;
      }
    }
    if (!client) return;

    let uid = null;
    try {
      const { data } = await client.auth.getSession();
      uid = data?.session?.user?.id || null;
    } catch { return; }
    if (!uid) return;

    clientRef = client;
    uidRef = uid;

    const { data, error } = await client
      .from('tree_trees')
      .select('code, host_name, created_at')
      .eq('owner_id', uid)
      .order('created_at', { ascending: false })
      .limit(12);

    if (error || !Array.isArray(data) || !data.length) return;

    list.innerHTML = data.map((row) => `
      <div class="my-tree-row">
        <span class="my-tree-host">${esc(row.host_name)}</span>
        <span class="my-tree-code">${row.code}</span>
        <a href="review.html?code=${encodeURIComponent(row.code)}">view</a>
        <button type="button" class="my-tree-del" data-code="${row.code}">delete</button>
      </div>`).join('');
    box.hidden = false;
  }

  list.addEventListener('click', async (event) => {
    const btn = event.target.closest('.my-tree-del');
    if (!btn) return;

    const code = btn.dataset.code;
    const ok = await window.IYSConfirm({
      title: 'Delete this tree?',
      body: `${esc(code)} will stop working and every play on it is removed. This cannot be undone.`,
      okLabel: 'Delete',
      cancelLabel: 'Keep it',
    });
    if (!ok) return;

    if (!clientRef || !uidRef) {
      alert('Not signed in yet — reload the page and try again.');
      return;
    }

    btn.disabled = true;
    btn.textContent = '…';

    const { error } = await clientRef
      .from('tree_trees')
      .delete()
      .eq('code', code)
      .eq('owner_id', uidRef);

    if (error) {
      console.error('[my-trees] delete failed', error);
      btn.textContent = 'delete';
      btn.disabled = false;
      alert('Delete failed — the database delete policy may be missing.');
      return;
    }

    try {
      const mine = JSON.parse(localStorage.getItem('iys.tree.mine') || '[]');
      localStorage.setItem('iys.tree.mine', JSON.stringify(mine.filter((t) => t.code !== code)));
    } catch { /* 忽略 */ }

    btn.closest('.my-tree-row')?.remove();
    if (!list.querySelector('.my-tree-row')) box.hidden = true;
  });

  run();
})();
