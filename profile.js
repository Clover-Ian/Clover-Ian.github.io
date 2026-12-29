/**
 * 账号中心：左侧选项卡切换，默认 Profile。
 * 全部走 Supabase 客户端，页面只放表单。
 */
(() => {
  const tabs = Array.from(document.querySelectorAll('.profile-tab'));
  const panels = Array.from(document.querySelectorAll('.profile-panel'));

  const avatarSlot = document.querySelector('[data-profile-avatar]');
  const nameEl = document.querySelector('[data-profile-name]');
  const emailEl = document.querySelector('[data-profile-email]');

  const usernameInput = document.querySelector('[data-username-input]');
  const emailInput = document.querySelector('[data-email-input]');
  const passwordInput = document.querySelector('[data-password-input]');
  const passwordConfirm = document.querySelector('[data-password-confirm]');
  const photoInput = document.querySelector('[data-photo-input]');

  function status(key, message, ok = true) {
    const el = document.querySelector(`[data-status="${key}"]`);
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('is-error', !ok);
  }

  function client() {
    return window.iysSupabase;
  }

  async function waitForClient() {
    for (let i = 0; i < 60; i += 1) {
      if (window.iysSupabase) return window.iysSupabase;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return null;
  }

  let user = null;

  function pick() {
    tabs.forEach((tab) => {
      tab.classList.toggle('is-active', tab.dataset.tab === current);
    });
    panels.forEach((panel) => {
      panel.classList.toggle('is-active', panel.dataset.panel === current);
    });
  }


  // 支持 ?tab=ai / ?tab=license（Pro）/ ?tab=danger 直接打开某一页
  const wanted = new URLSearchParams(location.search).get('tab');
  const alias = { pro: 'license', licence: 'license', key: 'license' };
  const initial = alias[(wanted || '').toLowerCase()] || (wanted || '').toLowerCase();
  let current = ['account', 'ai', 'language', 'license', 'danger'].includes(initial) ? initial : 'account';

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      current = tab.dataset.tab;
      pick();
    });
  });

  function initials(name) {
    return (name || '?').trim().slice(0, 1).toUpperCase();
  }

  function renderAvatar() {
    const meta = user?.user_metadata ?? {};
    const url = meta.avatar_url || meta.picture;
    avatarSlot.innerHTML = '';
    if (url) {
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      avatarSlot.append(img);
    } else {
      avatarSlot.textContent = initials(meta.display_name || user?.email || '');
    }
  }

  async function loadUser() {
    const supabase = await waitForClient();
    if (!supabase) {
      status('profile', 'Account service is unavailable.', false);
      return;
    }

    const { data } = await supabase.auth.getSession();
    if (!data?.session?.user) {
      window.location.replace('IYS Account Sign In.html?next=IYS%20Account%20Profile.html');
      return;
    }


    user = data.session.user;
    const meta = user.user_metadata ?? {};

    renderAvatar();
    nameEl.textContent = meta.display_name || meta.username || (user.email || '').split('@')[0];
    paintAccountPro();
    emailEl.textContent = user.email || '';

    usernameInput.value = meta.display_name || meta.username || '';
    emailInput.value = user.email || '';

    loadAiSettings();
    loadLicense();
    loadFollowSetting();
    loadProfileUsername();

    // 定时检查：管理员刚发的 key 会自动出现，不用手动刷新
    setInterval(async () => {
      if (current !== 'license') return;
      await adoptIssuedKey();
      await window.IYS.license.loadAll();
      paintLicense();
    }, 20000);

    // 换设备时从账号里恢复 key
    try {
      const { data } = await client()
        .from('user_site_license')
        .select('license_key')
        .maybeSingle();
      if (data?.license_key && !window.IYS?.license?.key()) {
        await window.IYS.license.setKey(data.license_key);
        await loadLicense();
      }
    } catch { /* 忽略 */ }
  }

  document.querySelector('[data-username-save]')?.addEventListener('click', async () => {
    const value = usernameInput.value.trim();
    if (value.length < 3) {
      status('username', 'Use at least 3 characters.', false);
      return;
    }

    const supabase = client();
    status('username', 'Saving…');

    const { error: metaError } = await supabase.auth.updateUser({ data: { display_name: value } });
    if (metaError) {
      status('username', metaError.message, false);
      return;
    }

    await supabase.from('profiles').upsert({ id: user.id, username: value });

    await supabase.auth.refreshSession();
    await loadUser();
    status('username', 'Username updated.');
  });

  document.querySelector('[data-email-save]')?.addEventListener('click', async () => {
    const value = emailInput.value.trim();
    if (!value.includes('@')) {
      status('email', 'Enter a valid email address.', false);
      return;
    }

    status('email', 'Sending…');
    const { error } = await client().auth.updateUser({ email: value });
    status('email', error ? error.message : 'Confirmation link sent.', !error);
  });

  document.querySelector('[data-password-save]')?.addEventListener('click', async () => {
    const value = passwordInput.value;
    if (value.length < 8) {
      status('password', 'Use at least 8 characters.', false);
      return;
    }

    if (value !== passwordConfirm.value) {
      status('password', 'The two passwords do not match.', false);
      passwordConfirm.focus();
      return;
    }

    status('password', 'Updating…');
    const { error } = await client().auth.updateUser({ password: value });
    passwordInput.value = '';
    passwordConfirm.value = '';
    status('password', error ? error.message : 'Password updated.', !error);
  });

  /* ---------- 头像编辑：拖动 + 缩放 ---------- */
  const avatarCanvas = document.querySelector('[data-avatar-canvas]');
  const avatarCtx = avatarCanvas?.getContext('2d');
  const avatarZoom = document.querySelector('[data-avatar-zoom]');
  const avatarSave = document.querySelector('[data-photo-save]');
  const SIZE = 256;

  const view = { img: null, scale: 1, x: 0, y: 0, dragging: false, lastX: 0, lastY: 0 };

  function paintAvatar() {
    if (!avatarCtx) return;
    avatarCtx.clearRect(0, 0, SIZE, SIZE);

    avatarCtx.fillStyle = '#f2f2f5';
    avatarCtx.fillRect(0, 0, SIZE, SIZE);

    if (!view.img) {
      avatarCtx.fillStyle = 'rgba(29,29,31,0.35)';
      avatarCtx.font = '13px "American Typewriter", Georgia, serif';
      avatarCtx.textAlign = 'center';
      avatarCtx.fillText('Choose a photo', SIZE / 2, SIZE / 2);
      return;
    }

    avatarCtx.drawImage(view.img, view.x, view.y,
      view.img.width * view.scale, view.img.height * view.scale);
  }

  function fitAvatar() {
    if (!view.img) return;
    const cover = Math.max(SIZE / view.img.width, SIZE / view.img.height);
    view.scale = cover;
    avatarZoom.value = '1';
    view.x = (SIZE - view.img.width * cover) / 2;
    view.y = (SIZE - view.img.height * cover) / 2;
    paintAvatar();
  }

  const photoName = document.querySelector('[data-photo-name]');

  function resetPicker() {
    if (photoInput) photoInput.value = '';
    if (photoName) photoName.textContent = 'No image chosen';
  }

  document.querySelector('[data-photo-choose]')?.addEventListener('click', () => {
    resetPicker();
    photoInput?.click();
  });

  photoInput?.addEventListener('change', () => {
    const file = photoInput.files?.[0];
    const nameEl = document.querySelector('[data-photo-name]');
    if (nameEl) nameEl.textContent = file ? file.name : 'No image chosen';
    if (!file) return;

    const image = new Image();
    image.onload = () => {
      view.img = image;
      fitAvatar();
      avatarZoom.disabled = false;
      avatarSave.disabled = false;
      status('photo', 'Drag to position, then save.');
      URL.revokeObjectURL(image.src);
    };
    image.onerror = () => status('photo', 'Could not read that image.', false);
    image.src = URL.createObjectURL(file);
  });

  avatarZoom?.addEventListener('input', () => {
    if (!view.img) return;
    const base = Math.max(SIZE / view.img.width, SIZE / view.img.height);
    const next = base * Number(avatarZoom.value);

    const cx = view.x + (view.img.width * view.scale) / 2;
    const cy = view.y + (view.img.height * view.scale) / 2;
    view.scale = next;
    view.x = cx - (view.img.width * next) / 2;
    view.y = cy - (view.img.height * next) / 2;
    paintAvatar();
  });

  avatarCanvas?.addEventListener('pointerdown', (event) => {
    if (!view.img) return;
    view.dragging = true;
    view.lastX = event.clientX;
    view.lastY = event.clientY;
    avatarCanvas.setPointerCapture(event.pointerId);
  });

  avatarCanvas?.addEventListener('pointermove', (event) => {
    if (!view.dragging) return;
    view.x += event.clientX - view.lastX;
    view.y += event.clientY - view.lastY;
    view.lastX = event.clientX;
    view.lastY = event.clientY;
    paintAvatar();
  });

  ['pointerup', 'pointercancel'].forEach((type) => {
    avatarCanvas?.addEventListener(type, () => { view.dragging = false; });
  });

  avatarSave?.addEventListener('click', async () => {
    if (!view.img || !user) return;

    avatarSave.disabled = true;
    avatarSave.textContent = 'Saving…';
    status('photo', 'Uploading…');

    const supabase = client();

    // 先确认会话还在，否则后面每一步都会报 "Auth session missing!"
    const live = await supabase.auth.getSession();
    if (!live?.data?.session) {
      status('photo', 'Your session expired — please sign in again.', false);
      avatarSave.disabled = false;
      avatarSave.textContent = 'Save photo';
      return;
    }

    try {
      const blob = await new Promise((resolve) => avatarCanvas.toBlob(resolve, 'image/jpeg', 0.9));
      if (!blob) throw new Error('Could not process that image.');

      const path = `${user.id}/avatar.jpg`;
      const { error: uploadError } = await supabase.storage.from('avatars').upload(path, blob, {
        upsert: true,
        contentType: 'image/jpeg',
        cacheControl: '3600',
      });
      if (uploadError) {
        status('photo', `Upload failed: ${uploadError.message}`, false);
        return;
      }

      const { data } = supabase.storage.from('avatars').getPublicUrl(path);
      const url = `${data.publicUrl}?v=${Date.now()}`;

      const { error: metaError } = await supabase.auth.updateUser({ data: { avatar_url: url } });
      if (metaError) {
        status('photo', `Could not attach the photo: ${metaError.message}`, false);
        return;
      }

      await supabase.from('profiles').upsert({ id: user.id, avatar_url: url });
      await supabase.auth.refreshSession();
      await loadUser();
      status('photo', 'Photo updated.');
    } catch (error) {
      status('photo', error.message || 'Could not save the photo.', false);
    } finally {
      avatarSave.disabled = false;
      avatarSave.textContent = 'Save photo';
    }
  });

  document.querySelector('[data-photo-remove]')?.addEventListener('click', async () => {
    if (!user) return;

    // 先复位本地界面，网络失败也不影响再次选图
    view.img = null;
    paintAvatar();
    avatarSave.disabled = true;
    avatarZoom.disabled = true;
    avatarZoom.value = '1';
    resetPicker();

    const supabase = client();

    const check = await supabase.auth.getSession();
    if (!check?.data?.session) {
      status('photo', 'Your session expired — please sign in again.', false);
      return;
    }

    status('photo', 'Removing…');

    await supabase.from('profiles').upsert({ id: user.id, avatar_url: null });
    const { error } = await supabase.auth.updateUser({ data: { avatar_url: null } });
    if (error) {
      status('photo', error.message, false);
      return;
    }

    // Community renders avatars from the public avatar file, so removing the
    // profile image must remove the file as well as the metadata.
    const { error: fileError } = await supabase.storage.from('avatars').remove([`${user.id}/avatar.jpg`]);
    if (fileError) console.warn('[profile] avatar file cleanup failed', fileError);

    view.img = null;
    paintAvatar();
    avatarSave.disabled = true;
    avatarZoom.disabled = true;

    // 清空选择，否则再选同一个文件不会触发 change
    if (photoInput) photoInput.value = '';
    const nameEl = document.querySelector('[data-photo-name]');
    if (nameEl) nameEl.textContent = 'No image chosen';
    await supabase.auth.refreshSession();
    await loadUser();
    status('photo', 'Photo removed.');
  });

  paintAvatar();

  document.querySelector('[data-signout-all]')?.addEventListener('click', async () => {
    status('danger', 'Signing out…');
    // Drop local identity/membership caches first so no old name or IYSVIP
    // badge remains if the network sign-out is slow.
    try { localStorage.removeItem('iys.account.cache'); } catch { /* 忽略 */ }
    try { window.IYS?.license?.clearLocal?.(); } catch { /* 忽略 */ }
    try { await client().auth.signOut({ scope: 'local' }); } catch { /* 忽略 */ }
    client().auth.signOut({ scope: 'global' }).catch(() => {});
    window.location.assign('index.html');
  });

  /* ---------- AI key ---------- */
  async function tokenHeader() {
    try {
      const { data } = await client().auth.getSession();
      const token = data?.session?.access_token;
      return token ? { Authorization: `Bearer ${token}` } : {};
    } catch {
      return {};
    }
  }

  const aiKeyInput = document.querySelector('[data-ai-key]');
  const aiBaseInput = document.querySelector('[data-ai-base]');
  const aiModelInput = document.querySelector('[data-ai-model]');
  const aiKeyState = document.querySelector('[data-ai-key-state]');
  const aiNameInput = document.querySelector('[data-ai-name]');
  const aiModelCustom = document.querySelector('[data-ai-model-custom]');

  const IYS_MODELS = [
    'deepseek-v4.1-flash', 'glm-5.3-flash', 'qwen-3.8-flash',
    'relay-rlx/glm-5.3-flash', 'glm-5.3', 'GLM-5.4', 'deepseek-v4-pro',
    'kimi-k3.1-pro', 'kimi-k3.1-pro-high', 'mimo-v2.6-pro',
    'grok-composer-2.5-fast', 'grok-4.7', 'qwen4_max',
  ];

  let userModels = [];
  let savedKeys = [];

  function renderModelOptions(selected) {
    aiModelInput.innerHTML = '';

    // 默认不选任何模型：先放一条占位项
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = '—';
    aiModelInput.append(placeholder);

    const iys = document.createElement('optgroup');
    iys.label = 'IYS';
    IYS_MODELS.forEach((id) => {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = id;
      iys.append(option);
    });
    aiModelInput.append(iys);

    if (userModels.length) {
      const own = document.createElement('optgroup');
      own.label = aiNameInput?.value.trim() || 'Your key';
      userModels.forEach((id) => {
        const option = document.createElement('option');
        option.value = id;
        option.textContent = id;
        own.append(option);
      });
      aiModelInput.append(own);
    }

    const known = IYS_MODELS.includes(selected) || userModels.includes(selected);
    if (selected && !known) {
      const saved = document.createElement('optgroup');
      saved.label = 'Saved';
      const option = document.createElement('option');
      option.value = selected;
      option.textContent = selected;
      saved.append(option);
      aiModelInput.append(saved);
    }

    const custom = document.createElement('option');
    custom.value = '__custom__';
    custom.textContent = 'Custom model…';
    aiModelInput.append(custom);

    aiModelInput.value = selected || '';
    if (aiModelCustom) aiModelCustom.hidden = !customVisible();
  }

  function customVisible() { return aiModelInput.value === '__custom__'; }
  function currentModelValue() {
    return customVisible() ? (aiModelCustom?.value.trim() ?? '') : aiModelInput.value;
  }

  aiModelInput?.addEventListener('change', () => {
    if (!aiModelCustom) return;
    aiModelCustom.hidden = !customVisible();
  });

  /* 站内确认框（替代浏览器 confirm） */
  const confirmDialog = document.querySelector('[data-confirm-dialog]');
  const confirmTitle = document.querySelector('[data-confirm-title]');
  const confirmText = document.querySelector('[data-confirm-text]');
  const confirmOk = document.querySelector('[data-confirm-ok]');
  const confirmCancel = document.querySelector('[data-confirm-cancel]');

  function askConfirm(title, text, okLabel = 'Delete') {
    return new Promise((resolve) => {
      if (!confirmDialog) { resolve(window.confirm(text)); return; }

      confirmTitle.textContent = title;
      confirmText.textContent = text;
      confirmOk.textContent = okLabel;

      const finish = (value) => {
        confirmOk.removeEventListener('click', onOk);
        confirmCancel.removeEventListener('click', onCancel);
        confirmDialog.removeEventListener('cancel', onEsc);
        if (confirmDialog.open) confirmDialog.close();
        resolve(value);
      };

      const onOk = () => finish(true);
      const onCancel = () => finish(false);
      const onEsc = (event) => { event.preventDefault(); finish(false); };

      confirmOk.addEventListener('click', onOk);
      confirmCancel.addEventListener('click', onCancel);
      confirmDialog.addEventListener('cancel', onEsc);

      confirmDialog.showModal();
    });
  }

  let keyAccess = false;

  /// 输入账户密码，验证通过后本次会话可以复制完整 key
  function askPassword() {
    return new Promise((resolve) => {
      const dialog = document.createElement('dialog');
      dialog.className = 'confirm-dialog key-dialog';
      dialog.innerHTML = `
        <form method="dialog" class="key-dialog-form">
          <h3>Confirm your password</h3>
          <p>Your membership key is stored on your account. Enter your password to copy it for use in an app.</p>
          <input type="password" name="pw" autocomplete="current-password" placeholder="Account password" required>
          <div class="key-dialog-actions">
            <button type="button" value="cancel" data-key-cancel>Cancel</button>
            <button type="submit" value="ok" class="primary">Confirm</button>
          </div>
        </form>`;
      document.body.append(dialog);
      const input = dialog.querySelector('input');
      const finish = (value) => {
        dialog.close();
        dialog.remove();
        resolve(value);
      };
      dialog.querySelector('[data-key-cancel]').addEventListener('click', () => finish(null));
      dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(null); });
      dialog.querySelector('form').addEventListener('submit', (event) => {
        event.preventDefault();
        const value = input.value;
        finish(value ? value : null);
      });
      dialog.showModal();
      setTimeout(() => input.focus(), 50);
    });
  }

  async function ensureKeyAccess() {
    if (keyAccess) return true;
    const password = await askPassword();
    if (!password) return false;

    const c = client();
    const email = user?.email || (await c.auth.getUser()).data?.user?.email;
    if (!email) return false;

    const { error } = await c.auth.signInWithPassword({ email, password });
    if (error) {
      status('license', 'Incorrect password.', false);
      return false;
    }

    keyAccess = true;
    return true;
  }

  const aiEmpty = document.querySelector('[data-ai-empty]');
  const aiList = document.querySelector('[data-ai-list]');
  const aiRows = document.querySelector('[data-ai-rows]');
  const aiForm = document.querySelector('[data-ai-form]');

  const aiFormTitle = document.querySelector('[data-ai-form-title]');

  function showForm(show) {
    if (!aiForm) return;
    aiForm.hidden = !show;
    if (!show) {
      editingRow = null;
      if (aiFormTitle) aiFormTitle.textContent = 'Add API key';
      aiKeyInput.placeholder = 'sk-...';
    }
    if (show) {
      aiForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      aiKeyInput?.focus();
    }
  }

  async function loadAiSettings() {
    if (!user) return;
    const supabase = client();

    const { data, error } = await supabase
      .from('user_ai_settings')
      .select('id, label, api_key, base_url, model, created_at')
      .order('created_at', { ascending: true });

    if (error) {
      status('ai', error.message, false);
      return;
    }

    savedKeys = Array.isArray(data) ? data : [];

    if (!savedKeys.length) {
      aiEmpty.hidden = false;
      aiList.hidden = true;
      return;
    }

    aiEmpty.hidden = true;
    aiList.hidden = false;
    aiRows.innerHTML = '';

    savedKeys.forEach((row) => {
      const tr = document.createElement('tr');

      const name = document.createElement('td');
      name.textContent = row.label || '—';

      const keyCell = document.createElement('td');
      keyCell.className = 'ai-key-mask';
      const raw = row.api_key || '';
      keyCell.textContent = raw.length > 8
        ? `${raw.slice(0, 4)}••••${raw.slice(-4)}`
        : '••••';

      const model = document.createElement('td');
      model.className = 'ai-key-model';
      model.textContent = row.model || '—';
      model.title = row.model || '';

      const base = document.createElement('td');
      base.className = 'ai-key-base';
      base.textContent = row.base_url || '—';
      base.title = row.base_url || '';

      const action = document.createElement('td');
      action.className = 'ai-key-actions';

      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'ai-key-edit';
      edit.title = 'Edit';
      edit.setAttribute('aria-label', `Edit ${row.label || 'key'}`);
      edit.innerHTML = `
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
             stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16v4Z"></path>
          <path d="M13.5 6.5 17.5 10.5"></path>
        </svg>`;
      edit.addEventListener('click', () => startEdit(row));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ai-key-remove';
      remove.textContent = 'Delete';
      remove.addEventListener('click', async () => {
        const ok = await askConfirm(
          `Delete “${row.label || 'this key'}”?`,
          'IYS AI will stop using this key. This cannot be undone.',
        );
        if (!ok) return;
        const { error: deleteError } = await supabase
          .from('user_ai_settings')
          .delete()
          .eq('id', row.id);
        if (deleteError) {
          status('ai', deleteError.message, false);
          return;
        }
        await loadAiSettings();
        status('ai', 'Key deleted.');
      });
      action.append(edit, remove);

      tr.append(name, keyCell, model, base, action);
      aiRows.append(tr);
    });

    // 用自己的 key 拉模型列表
    userModels = [];
    await loadUserModels();
    renderModelOptions(savedKeys[savedKeys.length - 1]?.model || IYS_MODELS[0]);
  }

  async function loadUserModels() {
    const found = new Set();
    await Promise.all(savedKeys.map(async (row) => {
      const base = String(row.base_url || '').trim().replace(/\/+$/, '');
      if (!base || !row.api_key || !/^https?:\/\//i.test(base)) return;
      const candidates = [base + '/models'];
      if (/\/v1$/i.test(base)) candidates.push(base.slice(0, -3) + '/models');
      else candidates.push(base + '/v1/models');
      for (const url of candidates) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        try {
          const res = await fetch(url, {
            headers: { Authorization: `Bearer ${row.api_key}`, Accept: 'application/json' },
            signal: controller.signal,
          });
          if (!res.ok) continue;
          const data = await res.json();
          const list = Array.isArray(data?.data) ? data.data
            : (Array.isArray(data?.models) ? data.models : []);
          const ids = list.map((item) => (typeof item === 'string' ? item : item?.id)).filter(Boolean);
          if (ids.length) {
            ids.forEach((id) => found.add(id));
            break;
          }
        } catch { /* try the other base spelling */ } finally {
          clearTimeout(timer);
        }
      }
    }));
    userModels = [...found];
  }

  const DEFAULT_BASE = 'https://relaydock.omnis.com.cn/v1';

  /** 默认地址用灰色显示，自己改过的才是黑色 */
  function markDefaultBase() {
    if (!aiBaseInput) return;
    const isDefault = aiBaseInput.value.trim() === DEFAULT_BASE;
    aiBaseInput.classList.toggle('is-default-value', isDefault);
  }

  aiBaseInput?.addEventListener('input', markDefaultBase);
  let editingRow = null;

  function startEdit(row) {
    editingRow = row;
    aiFormTitle.textContent = 'Edit API key';
    aiKeyInput.value = '';
    aiKeyInput.placeholder = 'Leave empty to keep the current key';
    aiNameInput.value = row.label || '';
    aiBaseInput.value = row.base_url || DEFAULT_BASE;
    markDefaultBase();
    renderModelOptions(row.model || IYS_MODELS[0]);
    status('ai', '');
    showForm(true);
  }

  document.querySelectorAll('[data-ai-add]').forEach((button) => {
    button.addEventListener('click', () => {
      aiForm?.reset();
      editingRow = null;
      aiHasSavedKey = false;
      if (aiFormTitle) aiFormTitle.textContent = 'Add API key';
      aiKeyInput.placeholder = 'sk-...';
      // 打开就是空的，默认地址只当占位符提示，不预先填进去
      if (aiBaseInput) {
        aiBaseInput.value = '';
        aiBaseInput.placeholder = DEFAULT_BASE;
      }
      markDefaultBase();
      renderModelOptions('');
      showForm(true);
    });
  });

  document.querySelector('[data-ai-cancel]')?.addEventListener('click', () => showForm(false));

  function validateAiFields() {
    const key = aiKeyInput.value.trim();
    const base = aiBaseInput.value.trim();
    const model = currentModelValue();
    const name = aiNameInput?.value.trim() ?? '';

    [aiKeyInput, aiBaseInput, aiModelInput, aiModelCustom, aiNameInput]
      .forEach((el) => el?.classList.remove('is-invalid'));

    const keyRequired = !editingRow;

    if ((keyRequired && !key) || !base || !model || !name) {
      if (keyRequired && !key) aiKeyInput.classList.add('is-invalid');
      if (!base) aiBaseInput.classList.add('is-invalid');
      if (!model) (customVisible() ? aiModelCustom : aiModelInput)?.classList.add('is-invalid');
      if (!name) aiNameInput?.classList.add('is-invalid');
      return 'All fields are required.';
    }

    if (key && !/^sk-[A-Za-z0-9_-]{16,}$/.test(key)) {
      aiKeyInput.classList.add('is-invalid');
      return 'The key should look like sk- followed by at least 16 characters.';
    }

    if (/iys/i.test(name)) {
      aiNameInput.classList.add('is-invalid');
      return 'The name cannot contain “IYS”.';
    }

    let parsed = null;
    try { parsed = new URL(base); } catch { /* 下面报错 */ }
    if (!parsed || !/^https?:$/.test(parsed.protocol)) {
      aiBaseInput.classList.add('is-invalid');
      return 'The base URL must be a valid https:// address.';
    }

    if (!/^[A-Za-z0-9._/-]+$/.test(model)) {
      (customVisible() ? aiModelCustom : aiModelInput)?.classList.add('is-invalid');
      return 'Model names can only contain letters, numbers, dots, dashes, underscores and slashes.';
    }

    return null;
  }

  [aiKeyInput, aiBaseInput, aiModelInput, aiModelCustom, aiNameInput].forEach((el) => {
    el?.addEventListener('input', () => el.classList.remove('is-invalid'));
  });

  document.querySelector('[data-ai-save]')?.addEventListener('click', async () => {
    const problem = validateAiFields();
    if (problem) {
      status('ai', problem, false);
      return;
    }

    status('ai', 'Saving…');
    const supabase = client();

    const payload = {
      label: aiNameInput.value.trim(),
      base_url: aiBaseInput.value.trim(),
      model: currentModelValue(),
    };
    if (aiKeyInput.value.trim()) payload.api_key = aiKeyInput.value.trim();

    const query = editingRow
      ? supabase.from('user_ai_settings').update(payload).eq('id', editingRow.id)
      : supabase.from('user_ai_settings').insert({ ...payload, user_id: user.id });

    const { error } = await query;

    if (error) {
      status('ai', error.message, false);
      return;
    }

    showForm(false);
    await loadAiSettings();
    status('ai', 'Key saved.');
  });

  /* ---------- 网站授权 key ---------- */
  const licenseInput = document.querySelector('[data-license-input]');
  const licenseState = document.querySelector('[data-license-state]');
  const licenseTable = document.querySelector('[data-license-table]');
  const licenseRows = document.querySelector('[data-license-rows]');
  const licenseEmpty = document.querySelector('[data-license-empty]');


  function maskKey(key) {
    if (!key) return '';
    const head = key.slice(0, 9);
    const rest = Math.max(0, key.length - head.length);
    return head + '*'.repeat(rest);
  }

  function remainingText(state) {
    if (!state) return '—';
    if (!state.expires_at) return state.pro ? 'Never expires' : '—';

    const left = new Date(state.expires_at).getTime() - Date.now();
    if (left <= 0) return 'Expired';

    const days = Math.floor(left / 86400000);
    const hours = Math.floor((left % 86400000) / 3600000);
    return days > 0 ? `${days} days` : `${hours} hours`;
  }

  function maskKey(key) {
    if (!key) return '';
    const head = key.slice(0, 9);
    return head + '*'.repeat(Math.max(0, key.length - head.length));
  }

  function remainingText(expiresAt, active) {
    if (!expiresAt) return active ? 'No expiry' : '—';

    const left = new Date(expiresAt).getTime() - Date.now();
    if (left <= 0) return 'Expired';

    const days = Math.floor(left / 86400000);
    const hours = Math.floor((left % 86400000) / 3600000);
    return days > 0 ? `${days} days` : `${hours} hours`;
  }

  /** 这把 key 的总时长（从开始到到期），永久就是 Forever */
  function totalText(row) {
    if (!row.expires_at) return 'Forever';

    const startRaw = row.starts_at || row.activated_at;
    if (!startRaw) return '—';

    const totalMs = new Date(row.expires_at).getTime() - new Date(startRaw).getTime();
    if (!Number.isFinite(totalMs) || totalMs <= 0) return '—';

    const days = Math.round(totalMs / 86400000);
    return days >= 1 ? `${days} days` : `${Math.max(1, Math.round(totalMs / 3600000))} hours`;
  }

  /* ---------- 是否允许被关注 ---------- */
  const followToggle = document.querySelector('[data-allow-follow]');

  async function loadProfileUsername() {
    if (!usernameInput || !user) return;
    try {
      const { data } = await client()
        .from('profiles')
        .select('username')
        .eq('id', user.id)
        .maybeSingle();
      if (data?.username) usernameInput.value = data.username;
    } catch { /* 忽略 */ }
  }

  async function loadFollowSetting() {
    if (!followToggle || !user) return;
    try {
      const { data } = await client()
        .from('profiles')
        .select('allow_follow')
        .eq('id', user.id)
        .maybeSingle();
      followToggle.checked = data?.allow_follow !== false;
    } catch { /* 忽略 */ }
  }

  followToggle?.addEventListener('change', async () => {
    const allow = followToggle.checked;
    try {
      const { data, error } = await client().rpc('set_allow_follow', { p_allow: allow });
      if (error || data !== true) throw error || new Error('failed');
      status('follow', allow ? 'People can follow you again.' : 'Followers are turned off.');
    } catch {
      followToggle.checked = !allow;
      status('follow', 'Could not save that setting.', false);
    }
  });

  function paintAccountPro() {
    const badge = document.querySelector('[data-profile-pro]');
    if (!badge) return;
    const state = window.IYS?.license?.state();
    const sameAccount = !state?.uid || !user?.id || state.uid === user.id;
    const confirmed = sameAccount && state?.definitive === true;
    const pro = confirmed && Boolean(window.IYS?.license?.isPro());
    // The tier label is honorary and independent of whether the site product
    // itself is active. `pro` still controls site features, not this badge.
    const rawTier = confirmed ? String(window.IYS?.license?.tier?.() || '').toLowerCase() : '';
    const tier = ['vip', 'svip', 'iysvip'].includes(rawTier) ? rawTier : '';
    badge.hidden = !tier;
    if (tier) badge.textContent = tier.toUpperCase();
    badge.classList.toggle('tier-svip', tier === 'svip');
    badge.classList.toggle('tier-iysvip', tier === 'iysvip');
  }

  function paintLicense() {
    const rows = window.IYS?.license?.rows?.() ?? [];
    const pro = Boolean(window.IYS?.license?.isPro());

    if (!rows.length) {
      if (licenseTable) licenseTable.hidden = true;
      if (licenseEmpty) licenseEmpty.hidden = false;
      return;
    }

    if (licenseTable) licenseTable.hidden = false;
    if (licenseEmpty) licenseEmpty.hidden = true;
    if (licenseRows) licenseRows.innerHTML = '';

    paintAccountPro();

    const locallyRemoved = (() => {
      try { return JSON.parse(localStorage.getItem('iys.removed.keys') || '[]'); } catch { return []; }
    })();

    rows
      .filter((row) => !row.revoked && !row.removedAt)
      .filter((row) => !locallyRemoved.includes(String(row.key || '').toUpperCase()))
      .forEach((row) => {
      const line = document.createElement('div');
      line.className = 'ai-key-row';

      const key = document.createElement('span');
      key.className = 'ai-key-value';
      key.dataset.licenseKey = '';
      key.textContent = maskKey(row.key);

      const badge = document.createElement('span');
      badge.className = 'ai-key-badge ' + (row.active ? 'is-on' : (row.queued ? 'is-queued' : 'is-off'));
      const tierLabel = (row.tier || 'vip').toUpperCase();
      badge.textContent = row.revoked
        ? 'Disabled'
        : row.active
          ? tierLabel
          : (row.queued ? 'Queued' : 'Expired');

      const orderCell = document.createElement('span');
      orderCell.className = 'ai-key-note ai-key-order';
      orderCell.textContent = row.order || '—';
      if (!row.order) orderCell.classList.add('is-empty');

      const totalCell = document.createElement('span');
      totalCell.className = 'ai-key-note ai-key-total';
      totalCell.dataset.licenseTotal = '';
      totalCell.textContent = totalText(row);

      const left = document.createElement('span');
      left.className = 'ai-key-note';
      left.dataset.licenseRemaining = '';
      left.textContent = row.queued
        ? `Starts in ${remainingText(row.starts_at, true)}`
        : remainingText(row.expires_at, row.active);

      const actions = document.createElement('span');
      actions.className = 'ai-key-actions';

      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'ai-key-copy';
      copy.textContent = 'Copy';
      copy.addEventListener('click', async () => {
        if (!(await ensureKeyAccess())) return;
        try {
          await navigator.clipboard.writeText(row.key);
          copy.textContent = 'Copied';
          setTimeout(() => { copy.textContent = 'Copy'; }, 1400);
        } catch {
          status('license', 'Could not copy — open Settings on a browser that allows clipboard access.', false);
        }
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ai-key-delete';
      remove.textContent = 'Remove';
      remove.addEventListener('click', async () => {
        const ok = await askConfirm(
          'Remove this key?',
          'The key is cancelled permanently — it cannot be activated again by anyone.',
          'Remove',
        );
        if (!ok) return;

        // 先让这一行立刻消失，再在后台删 + 刷新
        remove.disabled = true;
        const wasActive = row.active;

        // 立刻记下来，即使服务端还返回这把 key，也不再显示
        try {
          const list = JSON.parse(localStorage.getItem('iys.removed.keys') || '[]');
          const key = String(row.key || '').toUpperCase();
          if (key && !list.includes(key)) list.push(key);
          localStorage.setItem('iys.removed.keys', JSON.stringify(list.slice(-50)));
        } catch { /* 忽略 */ }
        const shortKey = maskKey(row.key).slice(0, 12);
        line.remove();

        if (wasActive && licenseState) licenseState.textContent = '';

        // 删除过程中给对方一个明确的进度提示
        status('license', '');
        const busy = document.querySelector('[data-status="license"]');
        if (busy) {
          busy.hidden = false;
          busy.textContent = `Deleting ${shortKey}…`;
          busy.classList.add('is-busy');
          busy.classList.remove('is-error');
        }

        (async () => {
          const { data, error } = await client().rpc('remove_my_site_key', { p_key: row.key });
          if (error) throw error;
          if (data !== true) throw new Error('the server did not allow it');

          await client().rpc('resync_site_queue');
          await window.IYS.license.loadAll();
          paintLicense();

          const done = document.querySelector('[data-status="license"]');
          if (done) done.classList.remove('is-busy');
          status('license', 'Key removed and cancelled.');

          if (!window.IYS?.license?.isPro()) {
            try { localStorage.removeItem('iys.account.pro'); } catch { /* 忽略 */ }
            window.IYS?.license?.setKey?.('').catch(() => {});
            window.dispatchEvent(new CustomEvent('iys:license', { detail: { pro: false, definitive: true } }));
          }
        })().catch((error) => {
          const failed = document.querySelector('[data-status="license"]');
          if (failed) failed.classList.remove('is-busy');
          status('license', `Could not remove the key: ${error.message || error}`, false);
          window.IYS.license.loadAll().then(() => paintLicense());
        });
      });

      actions.append(copy, remove);
      line.append(key, badge, orderCell, totalCell, left, actions);
      licenseRows?.append(line);
    });

    if (licenseState) {
      licenseState.textContent = pro
        ? `${rows.filter((row) => row.active).length} active key(s) — Pro is on.`
        : 'No active key — membership features are locked.';
    }

    // 被禁用时，像账号被封一样给一条明显的提示
    const revoked = rows.find((row) => row.revoked);
    if (revoked) {
      const banner = document.querySelector('[data-license-banner]');
      if (banner) {
        banner.hidden = false;
        banner.textContent = revoked.reason
          ? `This licence was disabled: ${revoked.reason}`
          : 'This licence was disabled by IYS.';
      }
    } else {
      const banner = document.querySelector('[data-license-banner]');
      if (banner) banner.hidden = true;
    }
  }

  async function adoptIssuedKey() {
    try {
      const { data: session } = await client().auth.getUser();
      if (!session?.user) return;

      const { data, error } = await client()
        .from('site_orders')
        .select('issued_key')
        .not('issued_key', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1);

      if (error || !data?.length) return;
      const key = data[0].issued_key;
      if (!key || window.IYS?.license?.key?.() === key) return;

      await window.IYS.license.setKey(key);
    } catch { /* 忽略 */ }
  }

  async function loadLicense() {
    if (licenseInput) licenseInput.value = '';

    // 以前：本机没有 key 就直接显示"没有授权"，但在别的设备激活的账号会被误判
    await window.IYS.license.loadAll();
    paintLicense();

    if (!(window.IYS?.license?.rows?.()?.length)) {
      // 会话可能刚恢复，再试一次
      setTimeout(async () => {
        await window.IYS.license.loadAll();
        paintLicense();
      }, 1200);
    }
  }

  document.querySelector('[data-license-save]')?.addEventListener('click', async () => {
    const value = (licenseInput?.value || '').trim();
    if (!value) {
      status('license', 'Paste a key first.', false);
      return;
    }

    status('license', 'Activating…');
    const result = await window.IYS.license.setKey(value);
    const ok = result.status === 'active' || result.status === 'queued';

    if (ok) {
      await window.IYS.license.loadAll();
      paintLicense();
      licenseInput.value = '';
      status('license', result.status === 'queued'
        ? 'Key added — it starts after your current key ends.'
        : 'Key activated.');
      return;
    }

    // 失败：不动表格，只显示原因
    const messages = {
      taken: 'This key is already activated on another account.',
      used: 'This key was already used and cannot be activated again.',
      expired: 'This key has expired.',
      'not-found': 'This key is not in the IYS database.',
      revoked: 'This key was revoked.',
      'wrong-product': result.products
        ? `This key was issued for: ${result.products.join(', ')} — the website is not included.`
        : 'That key was not issued for the website.',
      signin: 'Please sign in again.',
    };
    const reason = messages[result.status]
      || (result.message ? `Activation failed: ${result.message}` : 'This key could not be activated.');
    status('license', reason, false);
  });

  /* ---------- 删除账号：密码 + 勾选确认 ---------- */
  const deleteDialog = document.getElementById('delete-dialog');
  const deleteForm = document.getElementById('delete-form');
  const deletePassword = deleteForm?.elements.currentPassword;
  const deleteCheckbox = deleteForm?.elements.confirmation;
  const deleteFeedback = deleteForm?.querySelector('.account-feedback');
  const deleteSubmit = document.querySelector('[data-delete-submit]');

  function deleteMessage(text, error = true) {
    if (!deleteFeedback) return;
    deleteFeedback.textContent = text;
    deleteFeedback.hidden = false;
    deleteFeedback.classList.toggle('is-success', !error);
  }

  document.querySelector('[data-delete-account]')?.addEventListener('click', () => {
    deleteForm?.reset();
    if (deleteFeedback) {
      deleteFeedback.hidden = true;
      deleteFeedback.textContent = '';
    }
    deleteDialog?.showModal();
    deletePassword?.focus();
  });

  document.querySelector('[data-delete-cancel]')?.addEventListener('click', () => {
    deleteDialog?.close();
  });

  deleteForm?.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (!deleteCheckbox?.checked) {
      deleteMessage('Please confirm that you want to delete your account.');
      return;
    }

    const password = deletePassword?.value ?? '';
    if (password.length < 6) {
      deleteMessage('Enter your current password.');
      return;
    }

    const supabase = client();
    deleteSubmit.disabled = true;
    deleteSubmit.textContent = 'Deleting…';
    deleteMessage('Checking your password…', false);

    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password,
      });
      if (authError) {
        deleteMessage('That password is not correct.');
        return;
      }

      const { error } = await supabase.rpc('delete_my_account');
      if (error) {
        deleteMessage(error.message || 'Could not delete the account.');
        return;
      }

      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      window.location.assign('index.html');
    } catch (error) {
      deleteMessage(error.message || 'Could not delete the account.');
    } finally {
      deleteSubmit.disabled = false;
      deleteSubmit.textContent = 'Delete account';
    }
  });

  loadUser();
})();
