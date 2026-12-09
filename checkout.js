/**
 * 结账页：选方案 → 选支付方式 → 显示金额与收款码 → 我已付款。
 * 订单写进 site_orders，你在 IYS Pro 里发号。
 */
(() => {
  const plans = Array.from(document.querySelectorAll('[data-plan]'));
  const methods = Array.from(document.querySelectorAll('[data-method]'));
  const payStep = document.querySelector('[data-step="pay"]');
  const payBox = document.querySelector('[data-pay]');
  const payCode = document.querySelector('[data-pay-code]');
  const payQR = document.querySelector('[data-pay-qr]');
  const confirm = document.querySelector('[data-confirm]');
  const note = document.querySelector('[data-note]');

  const qr = { wechat: 'wechat-qr.jpg', alipay: 'alipay-qr.jpg' };
  const labels = { wechat: 'WeChat', alipay: 'Alipay' };

  let plan = null;

  // ?plan=iysvip-5 / iysvip-3 直接进入 IYSVIP 的付款流程
  const PRESETS = {
    'iysvip-5': { plan: 'iysvip-5m', price: '15', label: 'IYSVIP · 5 months' },
    'iysvip-3': { plan: 'iysvip-3y', price: '48', label: 'IYSVIP · 3 years' }
  };
  const chosenPreset = PRESETS[new URLSearchParams(location.search).get('plan') || ''] || null;
  let method = '';
  // 订单号在本地生成，先给用户看；点「我已付款」才写进数据库
  function makeRef() {
    const alphabet = '0123456789ABCDEF';
    let out = '';
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    for (const byte of bytes) out += alphabet[byte % 16];
    return out;
  }

  let reference = makeRef();

  function say(text, isError = false) {
    if (!note) return;
    note.hidden = false;
    note.textContent = text;
    note.classList.toggle('is-error', isError);
  }

  function paintPlans() {
    plans.forEach((item) => {
      const on = item === plan;
      item.classList.toggle('is-selected', on);
      item.setAttribute('aria-pressed', String(on));
    });
  }

  // 两张码只加载一次，切换时直接用缓存
  const preloaded = {};
  Object.entries(qr).forEach(([name, src]) => {
    const img = new Image();
    img.src = `${src}?v=6`;
    preloaded[name] = img;
  });

  function amountText() {
    if (!plan) return '—';
    return `$${plan.dataset.price} · ${reference}`;
  }

  async function submitOrder() {
    const client = window.iysSupabase;
    if (!client || !plan || !method) return false;

    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session) {
      window.location.href = `IYS Account Sign In.html?next=${encodeURIComponent('IYS Pro Checkout.html')}`;
      return false;
    }

    const { error } = await client.from('site_orders').insert({
      plan: plan.dataset.plan,
      price_usd: Number(plan.dataset.price),
      product: 'site',
      note: `pay with ${labels[method]}`,
      ref: reference,
      status: 'claimed',
    });

    if (error) {
      say(`Could not save the order: ${error.message}`, true);
      return false;
    }

    return true;
  }

  function paintPay() {
    if (!method || !plan) {
      if (payBox) payBox.hidden = true;
      if (payQR) payQR.hidden = true;
      if (confirm) confirm.disabled = true;
      return;
    }

    if (payBox) payBox.hidden = false;
    if (payCode) payCode.textContent = amountText();

    if (payQR) {
      const wanted = `${qr[method]}?v=6`;
      if (payQR.getAttribute('src') !== wanted) {
        payQR.hidden = false;
        payQR.onerror = () => { payQR.hidden = true; };
        payQR.src = wanted;
      }
    }

    if (confirm) confirm.disabled = false;
  }

  function paintMethods() {
    methods.forEach((item) => {
      const on = item.dataset.method === method;
      item.classList.toggle('is-selected', on);
      item.setAttribute('aria-pressed', String(on));
    });
    paintPay();
  }

  plans.forEach((item) => {
    item.addEventListener('click', () => {
      plan = item;
      paintPlans();
      paintPay();
      if (payStep) payStep.hidden = false;
      if (note) note.hidden = true;
      payStep?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  methods.forEach((item) => {
    item.addEventListener('click', () => {
      method = item.dataset.method;
      paintMethods();
    });
  });

  /* ---------- 订单号文件：必须让用户保存 ---------- */
  const saveSheet = document.querySelector('[data-order-save]');
  const saveCode = document.querySelector('[data-order-save-code]');
  const saveBtn = document.querySelector('[data-order-download]');
  const saveDone = document.querySelector('[data-order-done]');
  const saveHint = document.querySelector('[data-order-hint]');
  let savedOnce = false;

  function orderFileText() {
    const price = plan?.dataset.price || '';
    const days = plan?.dataset.plan || '';
    const lines = [
      'IYS Site Pro — order confirmation',
      '',
      `Order number: ${reference}`,
      `Plan: ${days} days`,
      `Amount: $${price}`,
      `Payment method: ${method || '—'}`,
      `Created: ${new Date().toLocaleString('en-GB')}`,
      '',
      'Keep this file. The order number is needed to check your payment',
      'and to request a refund. It cannot be recovered for you.',
      '',
      'Next step: send the amount with the order number in the transfer note.',
      'Your key appears in Settings → Pro once the payment is checked.',
      '',
      'Questions: iys-ian@outlook.com',
    ];
    return lines.join('\n');
  }

  function downloadOrderFile() {
    const blob = new Blob([orderFileText()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `IYS-order-${reference}.txt`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);

    savedOnce = true;
    if (saveDone) saveDone.disabled = false;
    if (saveHint) saveHint.textContent = 'File downloaded. Keep it somewhere you can find it.';
    if (saveBtn) saveBtn.textContent = 'Download again';
  }

  function openSaveSheet() {
    if (!saveSheet) return;
    if (saveCode) saveCode.textContent = reference;
    saveSheet.hidden = false;
    saveDone && (saveDone.disabled = !savedOnce);
  }

  saveBtn?.addEventListener('click', downloadOrderFile);
  saveDone?.addEventListener('click', () => {
    if (!savedOnce) return;
    if (saveSheet) saveSheet.hidden = true;
  });

  confirm?.addEventListener('click', async () => {
    const client = window.iysSupabase;
    if (!client) return;

    confirm.disabled = true;
    say('Sending…');

    const ok = await submitOrder();
    if (!ok) { confirm.disabled = false; return; }

    say(`Order ${reference} received. Once the payment is checked your key appears in Settings → Pro — usually within 7 working days.`);
    openSaveSheet();
  });

  // 从 ?plan= 进入时预选方案
  const wanted = new URLSearchParams(location.search).get('plan');
  const preset = plans.find((item) => item.dataset.plan === wanted);
  if (preset) {
    plan = preset;
    if (payStep) payStep.hidden = false;
  }

  paintPlans();
  paintMethods();

  if (chosenPreset) {
    plan = { dataset: { plan: chosenPreset.plan, price: chosenPreset.price } };
    paintPlans();
    paintPay();
    say(`${chosenPreset.label} — $${chosenPreset.price}`);
  }
})();
