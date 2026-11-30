/**
 * Pro 页面：未登录时把「Activate a key」改成先去登录，
 * 避免账号页先渲染再跳走导致的闪烁。
 */
(() => {
  const target = 'IYS Account Profile.html?tab=license';
  const links = document.querySelectorAll(`a[href^="IYS Account Profile.html"]`);

  async function sync() {
    const client = window.iysSupabase;
    if (!client) return;

    const { data } = await client.auth.getSession();
    const signedIn = Boolean(data?.session);

    links.forEach((link) => {
      if (signedIn) {
        link.href = target;
        link.removeAttribute('data-needs-signin');
      } else {
        link.href = `IYS Account Sign In.html?next=${encodeURIComponent(target)}`;
        link.dataset.needsSignin = '';
      }
    });
  }

  sync();

  // 点击时再确认一次，避免会话过期后闪现账号页
  document.addEventListener('click', async (event) => {
    const link = event.target.closest('a[data-needs-signin]');
    if (!link) return;

    event.preventDefault();
    const client = window.iysSupabase;
    const { data } = client ? await client.auth.getSession() : { data: {} };

    if (data?.session) {
      window.location.href = target;
    } else {
      window.location.href = `IYS Account Sign In.html?next=${encodeURIComponent(target)}`;
    }
  });
})();

/* ---------- 站内下单 ---------- */
(() => {
  const note = document.querySelector('[data-order-note]');
  const payPanel = document.querySelector('[data-pay-panel]');
  const payCode = document.querySelector('[data-pay-code]');
  const payQR = document.querySelector('[data-pay-qr]');
  const payTabs = Array.from(document.querySelectorAll('[data-pay-method]'));
  let payMethod = '';
  const paySrc = { wechat: 'wechat-pay.png', alipay: 'alipay-pay.png' };

  payTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      payMethod = tab.dataset.payMethod;
      payTabs.forEach((item) => item.classList.toggle('is-active', item === tab));
      if (payQR) {
        payQR.hidden = false;
        payQR.src = `${paySrc[payMethod]}?t=${Date.now()}`;
      }
    });
  });
  const claimRow = document.querySelector('[data-claim-row]');
  const buy = document.querySelector('[data-buy]');
  const cards = Array.from(document.querySelectorAll('[data-plan]'));
  if (!buy || !cards.length) return;

  // Pro 页：点方案卡直接带着计划去结账页
  if (buy.tagName === 'A') {
    cards.forEach((card) => {
      card.addEventListener('click', () => {
        window.location.href = `IYS Pro Checkout.html?plan=${card.dataset.plan}`;
      });
    });
    return;
  }

  // 默认不选，必须先点一个方案
  let chosen = null;

  function paint() {
    cards.forEach((card) => {
      card.classList.toggle('is-selected', card === chosen);
      card.setAttribute('aria-pressed', String(card === chosen));
    });

    if (chosen) {
      buy.disabled = false;
      buy.textContent = `Buy ${chosen.dataset.plan} days — $${chosen.dataset.price}`;
    } else {
      buy.disabled = true;
      buy.textContent = 'Choose a plan';
    }
  }

  cards.forEach((card) => {
    card.addEventListener('click', () => {
      chosen = card;
      if (note) note.hidden = true;
      paint();
    });
  });

  const say = (text) => {
    if (!note) return;
    note.hidden = false;
    note.textContent = text;
  };

  buy.addEventListener('click', async () => {
    const client = window.iysSupabase;
    if (!client) return;

    const { data } = await client.auth.getSession();
    if (!data?.session) {
      window.location.href = `IYS Account Sign In.html?next=${encodeURIComponent('IYS Pro.html')}`;
      return;
    }

    const plan = chosen?.dataset.plan;
    const price = Number(chosen?.dataset.price || 0);
    if (!plan) return;

    buy.disabled = true;
    say('Saving your order…');

    const { data: saved, error } = await client
      .from('site_orders')
      .insert({ plan, price_usd: price, product: 'site' })
      .select('id')
      .single();

    buy.disabled = false;

    if (error) {
      say(`Could not save the order: ${error.message}`);
      return;
    }

    if (saved?.id) document.body.dataset.orderId = saved.id;
    if (claimRow) claimRow.hidden = false;
    const code = String(saved?.id || '').slice(0, 8).toUpperCase();
    say(`Order #${code} saved — ${plan} days, $${price}.`);

    if (payPanel) {
      payPanel.hidden = false;
      if (payCode) payCode.textContent = `$${price} · ${code}`;
      if (payQR) {
        payQR.onerror = () => { payQR.hidden = true; };
        payQR.hidden = !payMethod;
        if (payMethod) payQR.src = `${paySrc[payMethod]}?t=${Date.now()}`;
      }
      payPanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  paint();
})();


/* 「我已付款」——只把自己的订单标记为已付款待核对 */
(() => {
  const claimButton = document.querySelector('[data-claim]');
  if (!claimButton) return;

  claimButton.addEventListener('click', async () => {
    const client = window.iysSupabase;
    const note = document.querySelector('[data-order-note]');
    const orderId = document.body.dataset.orderId;
    if (!client || !orderId) {
      if (note) { note.hidden = false; note.textContent = 'Place an order first.'; }
      return;
    }

    claimButton.disabled = true;
    const { data, error } = await client.rpc('claim_order', { p_order: orderId });
    claimButton.disabled = false;

    if (note) {
      note.hidden = false;
      note.textContent = (error || data === false)
        ? 'Could not mark it — try again or email iys-ian@outlook.com.'
        : 'Marked as paid. Ian checks the transfer and issues your key.';
    }
  });
})();
