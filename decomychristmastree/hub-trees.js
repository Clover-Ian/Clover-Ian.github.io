/** 首页「我的树」：按当前账号从数据库读 */
(() => {
  const box = document.getElementById('myTrees');
  const list = document.getElementById('myTreeList');
  if (!box || !list) return;

  const esc = (t) => String(t).replace(/[<>&"]/g, '');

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
        <a href="play.html?code=${encodeURIComponent(row.code)}">play</a>
      </div>`).join('');
    box.hidden = false;
  }

  run();
})();
