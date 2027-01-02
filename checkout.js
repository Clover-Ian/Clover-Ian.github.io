/**
 * 结账页：选方案 → 选支付方式 → 显示金额与收款码 → 我已付款。
 * 订单写进 site_orders，你在 IYS Pro 里发号。
 */
(() => {
  let plans = Array.from(document.querySelectorAll('[data-plan]'));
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
  let method = '';

  const tiersNode = document.querySelector('[data-tiers]');
  const titleNode = document.querySelector('[data-checkout-title]');
  const leadNode = document.querySelector('[data-checkout-lead]');
  const planHeading = document.querySelector('[data-plan-heading]');
  const planSub = document.querySelector('[data-plan-sub]');
  const plansNode = document.querySelector('[data-plans]');

  const TIERS = {
    vip: {
      title: 'Buy VIP — the site.',
      lead: 'VIP is an honorary membership label. This checkout activates the site, including IYS AI and every developer tool.',
      heading: 'Pick a duration',
      sub: 'Any length works. Buying again queues the new key after the current one.',
      plans: [
        { id: 'vip-30', days: '30 days', price: '2', note: 'About $0.07 a day' },
        { id: 'vip-90', days: '90 days', price: '4', note: 'About $0.04 a day' },
        { id: 'vip-365', days: '365 days', price: '8', note: 'Under $0.03 a day' }
      ]
    },
    svip: {
      title: 'Buy SVIP.',
      lead: 'SVIP is an honorary membership label — not a limit on how many products your key covers.',
      heading: 'One year',
      sub: 'Tell us which products you need after paying. Product access is set on the key.',
      plans: [
        { id: 'svip-1y', days: '1 year', price: '12', note: 'Honorary SVIP membership' }
      ]
    },
    iysvip: {
      title: 'Buy IYSVIP.',
      lead: 'IYSVIP is an honorary membership label, not a product limit.',
      heading: 'Pick a duration',
      sub: 'Tell us which products you need after paying. Buying again queues it after the current key.',
      plans: [
        { id: 'iysvip-1y', days: '1 year', price: '30', note: '¥216 · about $2.50 a month' },
        { id: 'iysvip-2y', days: '2 years', price: '48', note: '¥346 · about $2 a month' },
        { id: 'iysvip-5y', days: '5 years', price: '88', note: '¥634 · best value' }
      ]
    },
    apps: {
      title: 'Buy App Pro.',
      lead: 'Standalone upgrades for IYS PDF and IYS Archiver. IYM AutoClicker is sold separately, not here.',
      heading: 'Choose an app',
      sub: 'App keys are sold on their own pages.',
      plans: []
    }
  };

  const APP_LINKS = [
    { label: 'IYS PDF Pro', note: 'From $2 · 30 days', href: 'IYS PDF Pro - buy.html' },
    { label: 'IYS Archiver Pro', note: 'From $1 · 30 days', href: 'IYS Archiver Pro - buy.html' }
  ];

  function renderPlans(tierKey) {
    const tier = TIERS[tierKey];
    if (!tier || !plansNode) return;

    plansNode.innerHTML = '';
    plans = [];

    if (tierKey === 'apps') {
      APP_LINKS.forEach((item) => {
        const link = document.createElement('a');
        link.className = 'checkout-plan';
        link.href = item.href;
        link.innerHTML = `<span class="checkout-plan-days">${item.label}</span>
          <span class="checkout-plan-note">${item.note}</span>
          <span class="checkout-plan-note">Open →</span>`;
        plansNode.append(link);
      });
      return;
    }

    tier.plans.forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'checkout-plan';
      button.dataset.plan = item.id;
      button.dataset.price = item.price;
      button.dataset.label = item.days;
      button.innerHTML = `<span class="checkout-plan-days">${item.days}</span>
        <span class="checkout-plan-price">$${item.price}</span>
        <span class="checkout-plan-note">${item.note}</span>`;
      button.addEventListener('click', () => {
        plan = button;
        paintPlans();
        paintPay();
        if (payStep) payStep.hidden = false;
        if (note) note.hidden = true;
        payStep?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (index === 0) paintPlans();
      });
      plansNode.append(button);
      plans.push(button);
    });
  }

  function setTier(tierKey) {
    const tier = TIERS[tierKey];
    if (!tier) return;

    const target = document.querySelector(`[data-tier="${tierKey}"]`);
    if (target?.disabled) {
      say('SVIP and IYSVIP are not open yet — VIP is available now.');
      setTier('vip');
      return;
    }

    document.querySelectorAll('[data-tier]').forEach((item) => {
      const on = item.dataset.tier === tierKey;
      item.classList.toggle('is-selected', on);
      item.setAttribute('aria-pressed', String(on));
    });

    if (titleNode) titleNode.textContent = tier.title;
    if (leadNode) leadNode.textContent = tier.lead;
    if (planHeading) planHeading.textContent = tier.heading;
    if (planSub) planSub.textContent = tier.sub;

    plan = null;
    method = '';
    paintMethods();
    if (payStep) payStep.hidden = true;
    if (payBox) payBox.hidden = true;
    renderPlans(tierKey);
    paintPlans();
    paintPay();
  }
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
    const days = plan?.dataset.label || plan?.dataset.plan || '';
    const lines = [
      'IYS Membership — order confirmation',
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
      'Your key appears in Settings → Membership once the payment is checked.',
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

    say(`Order ${reference} received. Once the payment is checked your key appears in Settings → Membership — usually within 7 working days.`);
    openSaveSheet();
  });

  // 从 ?plan= 进入时预选方案
  const wanted = new URLSearchParams(location.search).get('plan');
  const preset = plans.find((item) => item.dataset.plan === wanted);
  if (preset) {
    plan = preset;
    if (payStep) payStep.hidden = false;
  }

  const params = new URLSearchParams(location.search);
  const presetTier = params.get('tier');
  const legacy = {
    'iysvip-5': 'iysvip-1y',
    'iysvip-3': 'iysvip-5y',
    'iysvip-5m': 'iysvip-1y',
    'iysvip-3y': 'iysvip-5y'
  }[params.get('plan') || ''];

  const tierKey = legacy ? 'iysvip' : (TIERS[presetTier] ? presetTier : 'vip');
  setTier(tierKey);

  // ?tier=iysvip&plan=5m → 直接选中 iysvip-5m；旧参数 ?plan=iysvip-5 也兼容
  const wantedPlan = legacy || `${tierKey}-${params.get('plan') || ''}`;
  const match = Array.from(plansNode?.children || []).find((el) => el.dataset.plan === wantedPlan);
  if (match) match.click();

  document.querySelectorAll('[data-tier]').forEach((item) => {
    item.addEventListener('click', () => setTier(item.dataset.tier));
  });
})();
