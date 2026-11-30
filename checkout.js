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

  const qr = { wechat: 'wechat-pay.png', alipay: 'alipay-pay.png' };
  const labels = { wechat: 'WeChat', alipay: 'Alipay' };

  let plan = null;
  let method = '';
  let orderId = '';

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
    img.src = `${src}?v=1`;
    preloaded[name] = img;
  });

  function amountText() {
    if (!plan) return '—';
    const price = plan.dataset.price;
    if (!orderId) return `$${price}`;          // 还没下单，先只显示金额
    const code = String(orderId).slice(0, 8).toUpperCase();
    return `$${price} · ${code}`;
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
      const wanted = `${qr[method]}?v=1`;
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
      if (note) note.hidden = true;
      paintMethods();
    });
  });

  async function createOrder() {
    const client = window.iysSupabase;
    if (!client || !plan || !method) return null;

    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session) {
      window.location.href = `IYS Account Sign In.html?next=${encodeURIComponent('IYS Pro Checkout.html')}`;
      return null;
    }

    const { data, error } = await client
      .from('site_orders')
      .insert({
        plan: plan.dataset.plan,
        price_usd: Number(plan.dataset.price),
        product: 'site',
        note: `pay with ${labels[method]}`,
      })
      .select('id')
      .single();

    if (error) {
      say(`Could not save the order: ${error.message}`, true);
      return null;
    }

    orderId = data.id;
    if (payCode) payCode.textContent = amountText();
    return orderId;
  }

  confirm?.addEventListener('click', async () => {
    const client = window.iysSupabase;
    if (!client || !orderId) return;

    confirm.disabled = true;
    say('Sending…');

    const id = orderId || await createOrder();
    if (!id) {
      confirm.disabled = false;
      return;
    }

    const { data, error } = await client.rpc('claim_order', { p_order: id });

    if (error || data === false) {
      say(error?.message || 'Could not mark it — email iys-ian@outlook.com instead.', true);
      confirm.disabled = false;
      return;
    }

    say('Thanks — payment is being checked. Your key appears in Settings → Pro once issued.');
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
})();
