/**
 * Photo → URL：压缩后上传到 Supabase Storage 的 photos 桶，
 * 按选择的天数记录过期时间，到点由数据库定时任务删除。
 */
(() => {
  const drop = document.getElementById('photo-drop');
  const input = document.getElementById('photo-input');
  const expiry = document.getElementById('photo-expiry');
  const customWrap = document.getElementById('photo-custom-wrap');
  const customDays = document.getElementById('photo-custom-days');
  const FREE_MAX_DAYS = 7;
  const maxWidth = document.getElementById('photo-max');
  const quality = document.getElementById('photo-quality');
  const run = document.getElementById('photo-run');
  const status = document.getElementById('photo-status');
  const result = document.getElementById('photo-result');
  const preview = document.getElementById('photo-preview');
  const linkField = document.getElementById('photo-link');
  const copy = document.getElementById('photo-copy');
  const expiresText = document.getElementById('photo-expires');

  let file = null;

  function say(message, error = false) {
    status.textContent = message;
    status.style.color = error ? '#ff8a80' : '';
  }

  function syncExpiry() {
    customWrap.hidden = expiry.value !== 'custom';
  }

  expiry.addEventListener('change', syncExpiry);
  syncExpiry();

  /* ---- 付费控制：Never / Custom 需要全站授权 ---- */
  function applyProLimits() {
    const pro = Boolean(window.IYS?.license?.isPro());
    Array.from(expiry.options).forEach((option) => {
      if (option.value === 'forever' || option.value === 'custom') {
        option.disabled = !pro;
      }
    });

    if (!pro && (expiry.value === 'forever' || expiry.value === 'custom')) {
      expiry.value = '7';
      syncExpiry();
    }

    const note = document.getElementById('photo-pro-note');
    if (note) note.hidden = pro;
  }

  applyProLimits();
  window.addEventListener('load', () => {
    applyProLimits();
    window.IYS?.license?.verify?.().then(applyProLimits).catch(() => applyProLimits());
  });

  function pickImage(chosen) {
    if (!chosen || !chosen.type.startsWith('image/')) {
      say('That is not an image.', true);
      return;
    }
    file = chosen;
    run.disabled = false;
    result.hidden = true;
    say(`${chosen.name} · ${Math.round(chosen.size / 1024)} KB`);
  }

  drop.addEventListener('click', () => input.click());
  input.addEventListener('change', () => pickImage(input.files?.[0]));

  ['dragenter', 'dragover'].forEach((type) => drop.addEventListener(type, (event) => {
    event.preventDefault();
    drop.classList.add('is-over');
  }));

  ['dragleave', 'drop'].forEach((type) => drop.addEventListener(type, (event) => {
    event.preventDefault();
    drop.classList.remove('is-over');
  }));

  drop.addEventListener('drop', (event) => pickImage(event.dataTransfer?.files?.[0]));

  /** 非 Pro 只能用 7 天以内的期限 */
  function applyProGate() {
    const pro = Boolean(window.IYS?.license?.isPro());
    const select = document.getElementById('photo-expiry');
    if (!select) return;

    Array.from(select.options).forEach((option) => {
      const value = option.value;
      const needsPro = value === 'forever' || value === 'custom' || Number(value) > FREE_MAX_DAYS;
      option.disabled = !pro && needsPro;
    });

    if (!pro) {
      if (Number(select.value) > FREE_MAX_DAYS || select.value === 'forever' || select.value === 'custom') {
        select.value = '7';
        select.dispatchEvent(new Event('change'));
      }
    }

    if (customDays) customDays.disabled = !pro;
  }

  function chosenDays() {
    if (expiry.value === 'forever') return null;
    if (expiry.value === 'custom') {
      const value = Number(customDays.value);
      return Number.isFinite(value) && value > 0 ? Math.min(value, 3650) : null;
    }
    return Number(expiry.value);
  }

  async function prepare(image, sourceType) {
    const limit = Number(maxWidth.value || 0);
    const ratio = limit > 0 ? Math.min(1, limit / image.width) : 1;
    const w = Math.max(1, Math.round(image.width * ratio));
    const h = Math.max(1, Math.round(image.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, w, h);

    const q = Number(quality.value || 95) / 100;

    // 截图类（PNG）先用无损，太大再降级为高质量 JPEG
    if ((sourceType || '').includes('png')) {
      const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (png && png.size < 4 * 1024 * 1024) {
        return { blob: png, ext: 'png', type: 'image/png' };
      }
    }

    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));
    return { blob: jpeg, ext: 'jpg', type: 'image/jpeg' };
  }

  run.addEventListener('click', async () => {
    if (!file) return;

    const client = window.iysSupabase;
    if (!client) {
      say('The upload service is not available.', true);
      return;
    }

    run.disabled = true;
    say('Preparing…');

    try {
      const image = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = URL.createObjectURL(file);
      });

      const prepared = await prepare(image, file.type);
      const blob = prepared.blob;
      if (!blob) throw new Error('Could not process that image.');

      const name = `${crypto.randomUUID()}.${prepared.ext}`;
      const path = `public/${name}`;

      say('Uploading…');
      const { error: uploadError } = await client.storage.from('photos').upload(path, blob, {
        contentType: prepared.type,
        cacheControl: '3600',
      });
      if (uploadError) throw uploadError;

      let days = chosenDays();
      if (!window.IYS?.license?.isPro() && days && days > FREE_MAX_DAYS) {
        days = FREE_MAX_DAYS;   // 服务端也会校验，这里先拦一层
      }
      const expiresAt = days ? new Date(Date.now() + days * 86400000).toISOString() : null;

      await client.from('photo_links').insert({ path, expires_at: expiresAt });

      const { data } = client.storage.from('photos').getPublicUrl(path);

      linkField.value = data.publicUrl;
      preview.src = data.publicUrl;
      result.hidden = false;

      expiresText.textContent = days
        ? `Expires ${new Date(expiresAt).toLocaleString()} — the file is deleted after that.`
        : 'No expiry — this link stays until you delete it.';

      say('Uploaded.');
    } catch (error) {
      say(error.message || 'Upload failed.', true);
    } finally {
      run.disabled = false;
    }
  });

  applyProGate();
  // license 验证可能晚一点完成，真实 Pro 状态下再放开一次
  setTimeout(applyProGate, 1200);
  setTimeout(applyProGate, 3000);

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(linkField.value);
      copy.textContent = 'Copied';
      setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
    } catch {
      linkField.select();
    }
  });
})();
