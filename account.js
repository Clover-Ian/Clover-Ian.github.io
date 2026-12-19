/**
 * 注册 / 登录页面共用的表单逻辑。
 * 账号由 Supabase Auth 托管；浏览器本地保存会话，不再依赖我们自己的后端。
 */
(() => {
  const form = document.querySelector('form[data-account-form]');
  if (!form) return;

  const mode = form.dataset.accountForm; // "signup" | "signin"
  const button = form.querySelector('button[type="submit"]');
  const feedback = form.querySelector('.account-feedback');
  const defaultLabel = button ? button.textContent : '';
  const client = window.iysSupabase;

  /** 登录/注册完成后回到哪里 */
  function nextDestination() {
    const param = new URLSearchParams(window.location.search).get('next');
    const blocked = [
      'IYS Account Sign In.html',
      'IYS Account Sign Up.html',
      'IYS Account Reset Password.html',
      'IYS Account Banned.html',
    ];
    const hereFile = decodeURIComponent(window.location.pathname.split('/').pop() || '');

    for (const raw of [param, document.referrer]) {
      if (!raw) continue;
      try {
        const url = new URL(raw, window.location.href);
        if (url.origin !== window.location.origin) continue;

        // pathname 是百分号编码的，必须解码后再比较
        const path = decodeURIComponent(url.pathname);
        const file = path.split('/').pop() || 'index.html';

        if (blocked.includes(file)) continue;   // 不回登录页
        if (file === hereFile) continue;        // 不回当前页
        if (!file) continue;

        // 保留完整相对路径（例如 decomychristmastree/index.html），
        // 只返回 file 会掉回站点根目录
        const relative = path.replace(/^\/+/, '');
        return (relative || 'index.html') + url.search + url.hash;
      } catch { /* 忽略非法值 */ }
    }
    return 'index.html';
  }

  // 每次跳转时重新计算，避免 referrer 尚未就绪时拿到空值
  const destination = () => nextDestination();
  const herePath = window.location.pathname;

  // 注册后用 8 位验证码确认邮箱（同一份代码也跑在登录页，那里没有这些节点）
  const verifyStep = document.querySelector('[data-verify-step]');
  const verifyForm = document.querySelector('[data-verify-form]');
  const verifyEmail = document.querySelector('[data-verify-email]');
  const verifyCode = document.querySelector('[data-verify-code]');
  const verifyFeedback = verifyStep ? verifyStep.querySelector('.account-feedback') : null;
  const verifyButton = verifyForm ? verifyForm.querySelector('button[type="submit"]') : null;
  const resendButton = document.querySelector('[data-verify-resend]');
  let pendingEmail = '';

  // 已经登录的人不需要停在登录页：直接回到原页面或首页
  if (mode === 'signin' && client) {
    client.auth.getSession().then(({ data }) => {
      if (!data?.session?.user) return;
      window.location.replace(destination() || 'index.html');
    }).catch(() => {});
  }

  const ERROR_MESSAGES = {
    invalid_credentials: 'Email or password is incorrect.',
    email_not_confirmed: 'Please confirm your email before signing in.',
    user_already_exists: 'An account with this email already exists. Try signing in instead.',
    email_exists: 'An account with this email already exists. Try signing in instead.',
    weak_password: 'Password is too weak. Use at least 8 characters.',
    over_email_send_rate_limit: 'Too many emails sent. Please wait a few minutes and try again.',
    over_request_rate_limit: 'Too many attempts. Please wait a few minutes and try again.',
    signup_disabled: 'Sign ups are currently disabled.',
    email_address_invalid: 'Please enter a valid email address.',
    otp_expired: 'That code has expired or is invalid. Send a new one.',
    token_expired: 'That code has expired. Send a new one.',
    invalid_token: 'That code is not right. Check it and try again.',
  };

  function showMessage(message, type = 'error', html = false) {
    if (!feedback) return;
    if (html) feedback.innerHTML = message;
    else feedback.textContent = message;
    feedback.classList.toggle('is-success', type === 'success');
    feedback.hidden = false;
  }

  function clearMessage() {
    if (!feedback) return;
    feedback.hidden = true;
    feedback.textContent = '';
    feedback.classList.remove('is-success');
  }

  function usernameProblem(name) {
    if (!name) return 'Please choose a name.';
    if (name.length < 2) return 'Names need at least 2 characters.';
    if (name.length > 24) return 'Names can be at most 24 characters.';
    if (!/^[\p{L}\p{N} ._-]+$/u.test(name)) return 'Use letters, numbers, spaces, dots, dashes or underscores.';
    return '';
  }

  /** true = 这个邮箱已经注册过；null = 查不了 */
  async function emailExists(candidate) {
    if (!client || !candidate) return null;
    try {
      const { data, error } = await client.rpc('email_exists', { candidate });
      if (error) {
        console.warn('[account] 邮箱查询失败：', error.message);
        return null;
      }
      return data === true;
    } catch (error) {
      console.warn('[account] 邮箱查询异常：', error);
      return null;
    }
  }

  function showAccountExists() {
    showMessage(
      'An account with this email already exists. '
      + '<a href="IYS Account Sign In.html">Sign in</a> instead — or email '
      + '<a href="mailto:iys-ian@outlook.com?subject=IYS%20account%20help">iys-ian@outlook.com</a> '
      + 'if you need help.',
      'error',
      true,
    );
  }

  /** true = 已被占用；null = 查不了（表还没建好，别挡住注册） */
  async function isUsernameTaken(name) {
    if (!client) return null;
    try {
      const { data, error } = await client
        .from('profiles')
        .select('username')
        .ilike('username', name)
        .limit(1);
      if (error) {
        console.warn('[account] 用户名查询失败：', error.message);
        return null;
      }
      return Array.isArray(data) && data.length > 0;
    } catch (error) {
      console.warn('[account] 用户名查询异常：', error);
      return null;
    }
  }

  /** 登录后把用户名写进 profiles（已有就跳过） */
  async function saveProfile(user) {
    if (!client || !user) return;
    const name = String(user.user_metadata?.display_name ?? '').trim();
    if (!name) return;
    try {
      const { data } = await client.from('profiles').select('id').eq('id', user.id).limit(1);
      if (Array.isArray(data) && data.length) return;
      const { error } = await client.from('profiles').insert({ id: user.id, username: name });
      if (error) console.warn('[account] 写入 profiles 失败：', error.message);
    } catch (error) {
      console.warn('[account] 写入 profiles 异常：', error);
    }
  }

  function showVerifyMessage(message, type = 'error') {
    if (!verifyFeedback) return;
    verifyFeedback.textContent = message;
    verifyFeedback.classList.toggle('is-success', type === 'success');
    verifyFeedback.hidden = false;
  }

  function clearVerifyMessage() {
    if (!verifyFeedback) return;
    verifyFeedback.hidden = true;
    verifyFeedback.textContent = '';
    verifyFeedback.classList.remove('is-success');
  }

  /** 切到"输验证码"这一步 */
  function showVerifyStep(email) {
    pendingEmail = email;
    if (!verifyStep) return;
    if (verifyEmail) verifyEmail.textContent = email;
    form.hidden = true;
    verifyStep.hidden = false;
    clearVerifyMessage();
    verifyCode?.focus();
  }

  function setBusy(busy) {
    if (!button) return;
    button.disabled = busy;
    button.textContent = busy
      ? mode === 'signup'
        ? 'Creating account…'
        : 'Signing in…'
      : defaultLabel;
  }

  /** 账号被封禁 */
  function isBannedError(error) {
    if (!error) return false;
    const code = String(error.code ?? '').toLowerCase();
    const text = String(error.message ?? '').toLowerCase();
    return code.includes('banned') || text.includes('banned');
  }

  /** 展示封禁说明（原因 + 申诉邮箱） */
  async function showBanNotice(email) {
    let reason = '';
    let until = '';

    try {
      const { data } = await client.rpc('ban_details', { p_email: email });
      const row = Array.isArray(data) ? data[0] : data;
      if (row) {
        reason = row.reason ?? '';
        if (row.until) {
          const date = new Date(row.until);
          const years = (date - Date.now()) / (1000 * 60 * 60 * 24 * 365);
          until = years > 50 ? 'This ban has no end date.' : `Lifts on ${date.toLocaleString('en-GB')}.`;
        }
      }
    } catch (banError) {
      console.warn('[account] 读取封禁信息失败：', banError);
    }

    form.hidden = true;
    if (verifyStep) verifyStep.hidden = true;

    const card = document.createElement('section');
    card.className = 'account-verify';
    card.setAttribute('role', 'alert');

    const title = document.createElement('h2');
    title.textContent = 'This account is suspended.';
    card.append(title);

    const copy = document.createElement('p');
    copy.className = 'account-verify-copy';
    copy.textContent = reason
      ? `Reason: ${reason}`
      : 'No reason was recorded for this suspension.';
    card.append(copy);

    if (until) {
      const when = document.createElement('p');
      when.className = 'account-verify-copy';
      when.textContent = until;
      card.append(when);
    }

    const contact = document.createElement('p');
    contact.className = 'account-verify-copy';
    contact.innerHTML = 'If you think this is a mistake, email <a href="mailto:iys-ian@outlook.com">iys-ian@outlook.com</a>.';
    card.append(contact);

    form.parentElement.append(card);
  }

  /** Supabase 用 email_not_confirmed 表示"还没验证邮箱" */
  function isUnconfirmedEmail(error) {
    if (!error) return false;
    if (error.code === 'email_not_confirmed') return true;
    return /email not confirmed|not confirmed/i.test(String(error.message ?? ''));
  }

  function messageForError(error) {
    const text = String(error?.message ?? '');

    // 网络层失败（浏览器给的是 "Load failed" / "Failed to fetch"）
    if (error instanceof TypeError
        || /load failed|failed to fetch|network connection was lost|timed out/i.test(text)) {
      return 'Could not reach IYS. Your connection dropped — please try signing in again.';
    }

    return ERROR_MESSAGES[error?.code] || text || 'Something went wrong. Please try again.';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearMessage();

    if (!client) {
      showMessage('Account service is not available. Please try again later.');
      return;
    }

    const values = Object.fromEntries(new FormData(form));
    const email = String(values.email ?? '').trim();
    const password = String(values.password ?? '');

    if (mode === 'signup') {
      const confirmation = String(values['password-confirmation'] ?? '');
      if (password !== confirmation) {
        showMessage('Passwords do not match.');
        form.querySelector('input[name="password-confirmation"]')?.focus();
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const displayName = String(values.name ?? '').trim();
        const problem = usernameProblem(displayName);
        if (problem) {
          showMessage(problem);
          form.querySelector('input[name="name"]')?.focus();
          setBusy(false);
          return;
        }
        const existing = await emailExists(email);
        if (existing === true) {
          showAccountExists();
          emailInput?.focus();
          setBusy(false);
          return;
        }

        const taken = await isUsernameTaken(displayName);
        if (taken === true) {
          showMessage('That name is already taken. Please pick another one.');
          form.querySelector('input[name="name"]')?.focus();
          setBusy(false);
          return;
        }

        const options = {
          // 明确指定邮件确认后的落地页，避免依赖 Supabase 的 Site URL。
          emailRedirectTo: new URL(destination(), window.location.href).href,
        };
        if (displayName) options.data = { display_name: displayName };

        const { data, error } = await client.auth.signUp({
          email,
          password,
          options,
        });
        if (error) throw error;

        // Supabase 为了防邮箱探测，重复邮箱会返回一个 identities 为空的假用户
        if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          showAccountExists();
          setBusy(false);
          return;
        }

        if (!data.session) {
          // Supabase 这边开启了邮箱确认：拿不到会话，进入输码步骤
          showVerifyStep(email);
          setBusy(false);
          return;
        }
        saveProfile(data.user);
      } else {
        // 这个网络（尤其 Safari）偶尔会直接掐断请求，失败时自动再试两次。
        // 每次请求最多等 10 秒，避免一直卡在 pending。
        const withTimeout = (promise, ms) => Promise.race([
          promise,
          new Promise((resolve) => setTimeout(
            () => resolve({ data: null, error: new Error('Request timed out') }),
            ms,
          )),
        ]);

        let signIn = null;
        let error = null;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const result = await withTimeout(
            client.auth.signInWithPassword({ email, password }),
            10000,
          );
          signIn = result.data;
          error = result.error;

          const networkFailure = Boolean(error)
            && /load failed|failed to fetch|network|timed out/i.test(String(error.message ?? ''));
          if (!networkFailure) break;
          if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
        }

        // 邮箱没确认：不报错，直接跳到输码这一步，并补发一封验证邮件
        if (error && isUnconfirmedEmail(error)) {
          pendingEmail = email;
          showVerifyStep(email);
          setBusy(false);
          showVerifyMessage('This email still needs confirmation. Sending a new code…', 'success');
          try {
            const { error: resendError } = await client.auth.resend({ type: 'signup', email });
            if (resendError) throw resendError;
            showVerifyMessage('Enter the 8-digit code we just sent to your email.', 'success');
          } catch (resendFailure) {
            showVerifyMessage(`Your email still needs confirmation. ${messageForError(resendFailure)}`);
          }
          return;
        }

        // 账号被禁用：给一个"为什么被封"的链接
        if (error && isBannedError(error)) {
          showMessage('This account is suspended and cannot sign in.');
          const link = document.createElement('a');
          link.href = `IYS Account Banned.html?email=${encodeURIComponent(email)}`;
          link.className = 'account-ban-link';
          link.textContent = 'Why am I banned?';
          feedback?.insertAdjacentElement('afterend', link);
          setBusy(false);
          return;
        }

        if (error) throw error;
        // 不要等这张表写完，否则网络慢时会卡住跳转
        saveProfile(signIn?.user).catch(() => {});
      }

      showMessage(
        mode === 'signup'
          ? 'Account created. Taking you to the homepage…'
          : 'Signed in. Taking you to the homepage…',
        'success',
      );
      const target = destination() || 'index.html';
      const stillHere = () => window.location.pathname === herePath;

      const go = (replace) => {
        if (!stillHere()) return;
        try {
          if (replace) window.location.replace(target);
          else window.location.assign(target);
        } catch {
          window.location.href = target;
        }
      };

      // 立即跳转：延迟跳转在后台标签页里会被浏览器节流
      go(true);
      window.setTimeout(() => go(true), 400);
      window.setTimeout(() => go(false), 1200);

      // 兜底：仍在登录页就回首页 / 刷新（会话已写入，刷新后即为登录态）
      window.setTimeout(() => {
        if (!stillHere()) return;
        try { window.location.href = new URL('index.html', window.location.href).href; }
        catch { window.location.href = 'index.html'; }
      }, 2500);

      window.setTimeout(() => {
        if (stillHere()) window.location.reload();
      }, 5000);
    } catch (error) {
      showMessage(messageForError(error));
      setBusy(false);
      signInButton?.focus();
    }
  });

  // ----- 邮箱验证码 -----
  if (verifyForm) {
    // 只允许数字，最多 8 位
    verifyCode?.addEventListener('input', () => {
      const digits = verifyCode.value.replace(/\D/g, '').slice(0, 8);
      if (digits !== verifyCode.value) verifyCode.value = digits;
    });

    verifyForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearVerifyMessage();

      if (!client) {
        showVerifyMessage('Account service is not available. Please try again later.');
        return;
      }

      const code = String(verifyCode?.value ?? '').replace(/\D/g, '');
      if (code.length !== 8) {
        showVerifyMessage('Enter the 8-digit code from the email.');
        verifyCode?.focus();
        return;
      }

      if (verifyButton) {
        verifyButton.disabled = true;
        verifyButton.textContent = 'Verifying…';
      }

      try {
        const { data: verified, error } = await client.auth.verifyOtp({
          email: pendingEmail,
          token: code,
          type: 'signup',
        });
        if (error) throw error;
        saveProfile(verified?.user);

        const target = destination();
        showVerifyMessage('Email confirmed. Taking you back…', 'success');

        // 立刻跳转，并留一个兜底（有些浏览器会把 assign 和 UI 更新挤在一起）
        window.setTimeout(() => window.location.assign(target), 300);
        window.setTimeout(() => {
          if (window.location.pathname === herePath) window.location.assign(target);
        }, 2500);
      } catch (error) {
        showVerifyMessage(messageForError(error));
        if (verifyButton) {
          verifyButton.disabled = false;
          verifyButton.textContent = 'Verify email';
        }
        verifyCode?.select();
      }
    });
  }

  // 注册页：邮箱填完就查有没有注册过
  const emailInput = form.querySelector('input[name="email"]');
  if (mode === 'signup' && emailInput) {
    emailInput.addEventListener('blur', async () => {
      const value = emailInput.value.trim();
      if (!value || !value.includes('@')) return;
      const exists = await emailExists(value);
      if (exists === true) {
        showAccountExists();
      } else {
        clearMessage();
      }
    });
  }

  // 注册页：边输名字边查重
  const nameInput = form.querySelector('input[name="name"]');
  const nameHint = document.querySelector('[data-name-hint]');
  if (mode === 'signup' && nameInput && nameHint) {
    let typingTimer = 0;
    nameInput.addEventListener('input', () => {
      window.clearTimeout(typingTimer);
      const value = nameInput.value.trim();
      nameHint.hidden = true;
      if (!value) return;

      const problem = usernameProblem(value);
      if (problem) {
        nameHint.textContent = problem;
        nameHint.hidden = false;
        return;
      }
      typingTimer = window.setTimeout(async () => {
        const taken = await isUsernameTaken(value);
        if (taken === true) {
          nameHint.textContent = 'That name is already taken.';
          nameHint.hidden = false;
        }
      }, 400);
    });
  }

  if (resendButton) {
    resendButton.addEventListener('click', async () => {
      clearVerifyMessage();
      if (!client || !pendingEmail) return;

      resendButton.disabled = true;
      try {
        const { error } = await client.auth.resend({ type: 'signup', email: pendingEmail });
        if (error) throw error;
        showVerifyMessage('A new code is on its way. Check your inbox.', 'success');
      } catch (error) {
        showVerifyMessage(messageForError(error));
      } finally {
        resendButton.disabled = false;
      }
    });
  }

  // Forgot password: only send a reset email when nobody is signed in.
  const forgotLink = form.querySelector('[data-forgot-password]');
  if (mode === 'signin' && forgotLink) {
    forgotLink.addEventListener('click', async (event) => {
      event.preventDefault();
      clearMessage();

      if (!client) {
        showMessage('Account service is not available. Please try again later.');
        return;
      }

      const emailInput = form.querySelector('input[name="email"]');
      const email = String(emailInput?.value ?? '').trim();
      if (!email) {
        showMessage('Enter your email address first.');
        emailInput?.focus();
        return;
      }

      try {
        const { data: { session } } = await client.auth.getSession();
        if (session) {
          showMessage(
            'You are already signed in. Change your password from the account menu.',
            'success',
          );
          return;
        }

        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: new URL('IYS Account Reset Password.html', window.location.href).href,
        });
        if (error) throw error;

        showMessage('If an account exists for that email, a reset link has been sent.', 'success');
      } catch (error) {
        showMessage(messageForError(error));
      }
    });
  }
})();
