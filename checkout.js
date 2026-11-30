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

  function paintMethods() {
    methods.forEach((item) => {
      const on = item.dataset.method === method;
      item.classList.toggle('is-selected', on);
      item.setAttribute('aria-pressed', String(on));
    });

    if (!method) {
      if (payBox) payBox.hidden = true;
      if (payQR) payQR.hidden = true;
      if (confirm) confirm.disabled = true;
      return;
    }

    if (payBox) payBox.hidden = false;
    if (payQR) {
      payQR.hidden = false;
      payQR.onerror = () => { payQR.hidden = true; };
      payQR.src = `${qr[method]}?t=${Date.now()}`;
    }
    if (payCode) {
      payCode.textContent = `$${plan?.dataset.price || '—'} · ${labels[method]}`;
    }
  }

  plans.forEach((item) => {
    item.addEventListener('click', () => {
      plan = item;
      paintPlans();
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
      createOrder();
    });
  });

  async function createOrder() {
    const client = window.iysSupabase;
    if (!client || !plan) return;

    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session) {
      window.location.href = `IYS Account Sign In.html?next=${encodeURIComponent('IYS Pro Checkout.html')}`;
      return;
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
      if (confirm) confirm.disabled = true;
      return;
    }

    orderId = data.id;
    const code = String(orderId).slice(0, 8).toUpperCase();

    if (payCode) {
      payCode.textContent = `$${plan.dataset.price} · ${code}`;
    }

    if (confirm) confirm.disabled = false;
    say(`Order #${code} saved. Pay ${plan.dataset.price} USD with the reference ${code}.`);
  }

  confirm?.addEventListener('click', async () => {
    const client = window.iysSupabase;
    if (!client || !orderId) return;

    confirm.disabled = true;
    say('Sending…');

    const { data, error } = await client.rpc('claim_order', { p_order: orderId });

    if (error || data === false) {
      say(error?.message || 'Could not mark it — email iys-ian@outlook.com instead.', true);
      confirm.disabled = false;
      return;
    }

    say('Thanks — payment is being checked. Your key appears in Settings → Pro once issued.');
  });

  paintPlans();
  paintMethods();
})();
