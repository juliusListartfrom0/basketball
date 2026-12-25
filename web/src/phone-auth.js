export function normalizePhone(value) {
  const phone = String(value ?? '').trim().replace(/[ -]/g, '').replace(/^\+86/, '');
  return /^1[3-9]\d{9}$/.test(phone) ? phone : null;
}

function requirePhone(value) {
  const phone = normalizePhone(value);
  if (!phone) throw new Error('请输入有效的中国大陆手机号。');
  return phone;
}

function requireCode(value) {
  const token = String(value ?? '').trim();
  if (!/^\d{6}$/.test(token)) throw new Error('请输入 6 位短信验证码。');
  return token;
}

export async function requestLoginCode(auth, value) {
  const phone = requirePhone(value);
  const { data, error } = await auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
  if (error || typeof data?.verifyOtp !== 'function') {
    throw new Error('暂时无法发送验证码。请确认手机号已绑定，稍后再试。');
  }

  return async code => {
    const { data: result, error: verifyError } = await data.verifyOtp({ token: requireCode(code) });
    if (verifyError || !result?.session) throw new Error('验证码有误或已过期，请重新获取。');
  };
}

export async function requestBindingCode(auth, value) {
  const phone = requirePhone(value);
  const { data: current, error: userError } = await auth.getUser();
  const user = current?.user;
  if (userError || !user?.id) throw new Error('登录已失效，请重新登录。');
  if (user.phone) throw new Error('此账号已绑定手机号。');

  const { data, error } = await auth.updateUser({ phone });
  if (error || typeof data?.verifyOtp !== 'function') {
    throw new Error('暂时无法发送验证码。请确认手机号可用，稍后再试。');
  }

  return async code => {
    const token = requireCode(code);
    const { data: active, error: activeError } = await auth.getUser();
    if (activeError || active?.user?.id !== user.id) throw new Error('当前账号已切换，请重新打开登录设置。');
    if (active.user.phone) throw new Error('此账号已绑定手机号。');
    const { error: verifyError } = await data.verifyOtp({ phone, token });
    if (verifyError) throw new Error('验证码有误或已过期，请重新获取。');

    const { data: updated, error: updateError } = await auth.getUser();
    if (updateError || updated?.user?.id !== user.id || normalizePhone(updated.user.phone) !== phone) {
      throw new Error('暂时无法确认绑定结果，请刷新登录设置。');
    }
  };
}

export function phoneForm(id, submitLabel) {
  return `
    <form id="${id}">
      <label>手机号<input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="19" placeholder="中国大陆手机号" required></label>
      <div class="otp-row">
        <label>短信验证码<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
        <button class="button" type="button" data-send-code>获取验证码</button>
      </div>
      <p class="message" role="status" data-otp-status></p>
      <button class="button primary wide" type="submit">${submitLabel}</button>
    </form>`;
}

let nextSendAt = 0;

export function attachPhoneForm(form, { requestCode, onSuccess, setMethodDisabled = () => {} }) {
  const phone = form.elements.namedItem('phone');
  const code = form.elements.namedItem('code');
  const send = form.querySelector('[data-send-code]');
  const submit = form.querySelector('button[type="submit"]');
  const status = form.querySelector('[data-otp-status]');
  let busy = false;
  let challenge;
  let timer;

  function update() {
    const seconds = Math.max(0, Math.ceil((nextSendAt - Date.now()) / 1000));
    send.disabled = busy || seconds > 0;
    send.textContent = seconds > 0 ? `${seconds} 秒后重发` : '获取验证码';
    submit.disabled = busy || !challenge;
    phone.readOnly = busy;
    code.readOnly = busy;
    setMethodDisabled(busy);
    if (timer && (!seconds || !form.isConnected)) {
      clearInterval(timer);
      timer = undefined;
    }
  }

  phone.addEventListener('input', () => {
    challenge = undefined;
    code.value = '';
    status.textContent = '';
    update();
  });

  send.addEventListener('click', async () => {
    if (busy || Date.now() < nextSendAt) return;
    if (!phone.reportValidity()) return;
    busy = true;
    status.textContent = '正在发送…';
    update();
    try {
      challenge = await requestCode(phone.value);
      nextSendAt = Date.now() + 60_000;
      code.value = '';
      status.textContent = '验证码已发送，请查收短信。';
      timer ||= setInterval(update, 1000);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      update();
      if (challenge) code.focus();
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !challenge) return;
    busy = true;
    status.textContent = '正在验证…';
    update();
    try {
      await challenge(code.value);
      await onSuccess();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      update();
    }
  });

  if (Date.now() < nextSendAt) timer = setInterval(update, 1000);
  update();
}
