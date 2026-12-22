/**
 * Signed-in download activity for the public profile Activity feed.
 * Never blocks or replaces the download itself; failures are silent.
 */
(() => {
  window.IYSLogDownload = async function logDownload(payload) {
    try {
      const client = window.iysSupabase;
      if (!client) return;
      const { data } = await client.auth.getSession();
      if (!data?.session) return;
      const kind = payload?.kind === 'guide' ? 'guide' : 'software';
      await client.from('user_downloads').insert({
        kind,
        target: String(payload?.target || ''),
        label: String(payload?.label || ''),
      });
    } catch (error) {
      console.warn('[downloads] activity could not be recorded:', error);
    }
  };

  // Mac guide / PDF download links opt in with data-activity-download.
  document.addEventListener('click', (event) => {
    const link = event.target?.closest?.('a[data-activity-download]');
    if (!link) return;
    window.IYSLogDownload({
      kind: link.dataset.activityKind || 'guide',
      target: link.dataset.activityTarget || link.getAttribute('href') || '',
      label: link.dataset.activityDownload || '',
    });
  }, true);
})();
