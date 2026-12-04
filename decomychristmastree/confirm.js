/** 站内确认弹窗（替代浏览器 confirm） */
(() => {
  window.IYSConfirm = (options) => new Promise((resolve) => {
    const { title = 'Are you sure?', body = '', okLabel = 'Delete', cancelLabel = 'Cancel' } = options || {};

    const layer = document.createElement('div');
    layer.className = 'iys-confirm';
    layer.innerHTML = `
      <div class="iys-confirm-card" role="dialog" aria-modal="true">
        <p class="iys-confirm-title">${title}</p>
        <p class="iys-confirm-body">${body}</p>
        <div class="iys-confirm-actions">
          <button type="button" class="iys-confirm-cancel">${cancelLabel}</button>
          <button type="button" class="iys-confirm-ok">${okLabel}</button>
        </div>
      </div>`;

    const close = (result) => {
      layer.remove();
      document.removeEventListener('keydown', onKey);
      resolve(result);
    };

    const onKey = (event) => {
      if (event.key === 'Escape') close(false);
    };

    layer.querySelector('.iys-confirm-cancel').addEventListener('click', () => close(false));
    layer.querySelector('.iys-confirm-ok').addEventListener('click', () => close(true));
    layer.addEventListener('click', (event) => { if (event.target === layer) close(false); });
    document.addEventListener('keydown', onKey);

    document.body.append(layer);
    layer.querySelector('.iys-confirm-ok').focus();
  });
})();
