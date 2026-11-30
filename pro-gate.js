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
  const buy = document.querySelector('[data-buy]');
  const cards = Array.from(document.querySelectorAll('[data-plan]'));
  if (!buy || !cards.length) return;

  const saved = localStorage.getItem('iys.pro.plan');
  let chosen = cards.find((card) => card.dataset.plan === saved) || cards[cards.length - 1];

  function paint() {
    cards.forEach((card) => {
      card.classList.toggle('is-selected', card === chosen);
      card.setAttribute('aria-pressed', String(card === chosen));
    });
    const price = chosen?.dataset.price || '';
    buy.textContent = `Buy ${chosen?.dataset.plan || ''} days — $${price}`;
  }

  cards.forEach((card) => {
    card.addEventListener('click', () => {
      chosen = card;
      localStorage.setItem('iys.pro.plan', card.dataset.plan);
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

    const { error } = await client.from('site_orders').insert({ plan, price_usd: price });

    buy.disabled = false;

    if (error) {
      say(`Could not save the order: ${error.message}`);
      return;
    }

    say(`Order saved: ${plan} days ($${price}). Payment is arranged with Ian — your key appears in Settings → Pro once issued.`);
  });

  paint();
})();
