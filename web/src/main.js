import cloudbase from '@cloudbase/js-sdk';
import { attachPhoneForm, normalizePhone, phoneForm, requestBindingCode, requestLoginCode } from './phone-auth.js';
import './style.css';

const { VITE_CLOUDBASE_ENV: env, VITE_API_BASE: apiBase } = import.meta.env;
const phoneLoginEnabled = import.meta.env.VITE_PHONE_LOGIN_ENABLED === 'true';
const app = cloudbase.init({ env, region: 'ap-shanghai', auth: { detectSessionInUrl: false } });
const auth = app.auth();
const root = document.querySelector('#app');
const nav = [
  { path: 'overview', label: '总览' },
  { path: 'players', label: '球员' },
  { path: 'matches', label: '比赛' }
];
if (phoneLoginEnabled) nav.push({ path: 'account', label: '登录设置' });
const matchTypes = { friendly: '友谊赛', league: '联赛', cup: '杯赛', fiba: 'FIBA', ncaa: 'NCAA' };
const statFields = [
  ['points', '得分'], ['rebounds', '篮板'], ['assists', '助攻'], ['steals', '抢断'], ['blocks', '盖帽']
];
let overview;
let activeRequest = 0;
let loggedIn = false;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function cleanId(value) {
  return encodeURIComponent(String(value));
}

function dateToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}

async function api(path, options = {}) {
  const { data, error } = await auth.getSession();
  const token = data?.session?.access_token;
  if (error || !token) throw Object.assign(new Error('登录已失效，请重新登录。'), { status: 401 });
  const res = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {})
    },
    cache: 'no-store'
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(res.status === 401 ? '登录已失效，请重新登录。' :
      res.status === 403 ? '该账号尚未加入球队。' : body.message || '暂时无法读取数据，请稍后重试。'), { status: res.status });
  }
  return body;
}

function brand() {
  return '<span class="brand-mark" aria-hidden="true">篮</span><span>我的篮球</span>';
}

function renderLogin(message = '', method = phoneLoginEnabled ? 'phone' : 'password') {
  loggedIn = false;
  overview = undefined;
  const usePhone = phoneLoginEnabled && method === 'phone';
  document.title = '登录 · 我的篮球';
  root.innerHTML = `
    <main class="signin">
      <section class="signin-visual" aria-hidden="true">
        <div class="court"><i></i><b></b></div>
        <div class="signin-brand">${brand()}</div>
        <div class="signin-display">我的<br>篮球<span>。</span></div>
        <p>球员、比赛与技术统计</p>
      </section>
      <section class="signin-form">
        <div class="mobile-brand">${brand()}</div>
        <h1>登录球队工作台</h1>
        <p>${usePhone ? '使用已绑定的手机号登录。首次使用，请先用账号密码登录并绑定手机号。' : '使用管理员发给你的账号登录。'}</p>
        ${phoneLoginEnabled ? `<div class="signin-methods" role="group" aria-label="登录方式">
          <button class="button" type="button" data-login-method="phone" aria-pressed="${usePhone}">短信验证码</button>
          <button class="button" type="button" data-login-method="password" aria-pressed="${!usePhone}">账号密码</button>
        </div>` : ''}
        <p id="login-message" class="message" role="status" ${message ? '' : 'hidden'}>${esc(message)}</p>
        ${usePhone ? phoneForm('phone-login', '登录') : `<form id="login">
          <label>用户名<input name="username" autocomplete="username" required maxlength="48"></label>
          <label>密码<input type="password" name="password" autocomplete="current-password" required maxlength="128"></label>
          <p id="password-message" class="message" role="status"></p>
          <button class="button primary wide" type="submit">登录</button>
        </form>`}
      </section>
    </main>`;

  const methodButtons = root.querySelectorAll('[data-login-method]');
  const setMethodDisabled = disabled => methodButtons.forEach(button => { button.disabled = disabled; });
  const onSuccess = async () => {
    loggedIn = true;
    await renderRoute();
  };

  methodButtons.forEach(button => button.addEventListener('click', () => {
    if (button.dataset.loginMethod === method) return;
    renderLogin('', button.dataset.loginMethod);
    root.querySelector('form input').focus();
  }));

  if (usePhone) {
    attachPhoneForm(root.querySelector('#phone-login'), {
      requestCode: value => requestLoginCode(auth, value), onSuccess, setMethodDisabled
    });
    return;
  }

  root.querySelector('#login').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const button = form.querySelector('button');
    const status = document.querySelector('#password-message');
    button.disabled = true;
    setMethodDisabled(true);
    status.textContent = '';
    try {
      const { data, error } = await auth.signInWithPassword({
        username: String(fields.get('username')).trim(), password: String(fields.get('password'))
      });
      if (error || !data?.session) throw new Error('登录失败，请检查用户名和密码。');
      await onSuccess();
    } catch (error) {
      status.textContent = error.message || '登录失败，请稍后重试。';
    } finally {
      button.disabled = false;
      setMethodDisabled(false);
    }
  });
}

function startLayout(path) {
  if (document.querySelector('#view')) {
    document.querySelectorAll('.nav-link').forEach(link => {
      if (link.dataset.path === path) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    return;
  }
  root.innerHTML = `
    <div class="shell">
      <header class="header">
        <a class="brand" href="#overview">${brand()}</a>
        <nav aria-label="网站导航">${nav.map(item => `
          <a class="nav-link" data-path="${item.path}" href="#${item.path}" ${item.path === path ? 'aria-current="page"' : ''}>${item.label}</a>
        `).join('')}</nav>
        <button id="logout" class="button logout" type="button">退出登录</button>
      </header>
      <main id="view" class="content"></main>
    </div>`;
  document.querySelector('#logout').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const { error } = await auth.signOut();
      if (error) throw error;
      activeRequest++;
      renderLogin();
    } catch {
      button.disabled = false;
      window.alert('退出失败，请重试。');
    }
  });
}

function scoreCard(match) {
  const rivals = match.teams.slice(0, 2);
  return `
    <a href="#matches/${cleanId(match.id)}" class="score-card">
      <div class="score-meta"><span>${esc(match.date || '日期未记录')}</span><span>${esc(matchTypes[match.type] || match.type)}</span></div>
      <div class="score-line">
        <strong>${esc(rivals[0])}</strong>
        <span class="score-value">${match.status === 'draft' ? '待分组' : `${esc(match.score[0])}<i>:</i>${esc(match.score[1])}`}</span>
        <strong>${esc(rivals[1])}</strong>
      </div>
      <div class="score-foot"><span>${esc(match.location || (match.status === 'draft' ? '草稿' : '已结束'))}</span><span>查看详情 →</span></div>
    </a>`;
}

function home(data) {
  return `
    <section class="hero">
      <div class="court" aria-hidden="true"><i></i><b></b></div>
      <div class="hero-copy">
        <h1>球队总览</h1>
        <p>查看阵容、最近赛果和球员表现。</p>
        <a class="button hero-button" href="#matches">查看比赛 <span aria-hidden="true">→</span></a>
      </div>
    </section>
    <div class="metrics">
      ${[['players', '球员'], ['teams', '球队'], ['matches', '比赛'], ['player_match_stats', '技术统计']].map(([key, label]) =>
        `<div class="metric"><span>${label}</span><strong>${esc(data.counts[key])}</strong></div>`).join('')}
    </div>
    <div class="overview-grid">
      <section><div class="section-title"><h2>最近比赛</h2><a href="#matches">全部比赛 →</a></div>
        <div class="score-list">${data.recent.length ? data.recent.map(scoreCard).join('') : '<p class="empty">暂无比赛。</p>'}</div>
      </section>
      <section><div class="section-title"><h2>球队</h2></div><div class="panel team-list">
        ${data.teams.length ? data.teams.map(team => `<div class="team"><span class="team-mark" aria-hidden="true">${esc(team.name.slice(0, 1))}</span><strong>${esc(team.name)}</strong></div>`).join('') : '<p class="empty">暂无球队。</p>'}
      </div></section>
    </div>`;
}

function pager(route, data) {
  return data.page > 1 || data.hasMore
    ? `<div class="pagination">${data.page > 1 ? `<a class="button" href="#${route}?page=${data.page - 1}">上一页</a>` : ''}<span>第 ${esc(data.page)} 页</span>${data.hasMore ? `<a class="button" href="#${route}?page=${data.page + 1}">下一页</a>` : ''}</div>`
    : '';
}

function players(data) {
  return `<div class="page-title"><h1>球员</h1><label class="search"><span>搜索本页球员</span><input type="search" id="player-search" placeholder="输入名字"></label></div>
    <div class="roster">${data.items.length ? data.items.map(player => `
      <article class="player" data-name="${esc(player.name)}">
        <div class="player-avatar" aria-hidden="true">${esc(player.name.slice(0, 1))}</div>
        <h2>${esc(player.name)}</h2>
        <p>${esc(player.position || '位置未记录')}${player.height === null ? '' : ` · ${esc(player.height)} cm`}</p>
      </article>`).join('') : '<p class="empty">暂无球员。</p>'}</div>
      <p class="empty" id="search-empty" hidden>找不到符合的球员。</p>${pager('players', data)}`;
}

function matches(data, canWrite) {
  return `<div class="page-title"><h1>比赛记录</h1>${canWrite ? '<a class="button primary" href="#matches/new">＋ 录入比分</a>' : ''}</div>
    <div class="score-list">${data.items.length ? data.items.map(scoreCard).join('') : '<p class="empty">暂无比赛。</p>'}</div>${pager('matches', data)}`;
}

function detail(data) {
  return `<a class="back" href="#matches">← 返回比赛</a>
    <div class="page-title"><h1>比赛详情</h1></div>${scoreCard(data.match)}
    <div class="section-title stats-heading"><h2>球员技术统计</h2></div>
    ${data.stats.length ? `<div class="panel table-wrap"><table><thead><tr><th scope="col">球员</th>
    ${statFields.map(([, label]) => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>
    ${data.stats.map(stat => `<tr><th scope="row">${esc(stat.player)}</th>${statFields.map(([key]) => `<td>${esc(stat[key])}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">这场比赛暂无球员统计。</p>'}`;
}

function recordForm(teams) {
  return `<a class="back" href="#matches">← 返回比赛</a>
    <div class="page-title"><h1>录入比赛比分</h1></div>
    <form id="record" class="panel record-form">
      <datalist id="teams">${teams.map(team => `<option value="${esc(team.name)}"></option>`).join('')}</datalist>
      <div class="form-grid">
        <label>主队<input name="home" list="teams" required maxlength="40"></label>
        <label>客队<input name="away" list="teams" required maxlength="40"></label>
        <label>主队得分<input name="homeScore" type="number" inputmode="numeric" min="0" max="999" step="1" required></label>
        <label>客队得分<input name="awayScore" type="number" inputmode="numeric" min="0" max="999" step="1" required></label>
        <label>比赛日期<input name="date" type="date" required value="${esc(dateToday())}"></label>
        <label>球馆或地点（选填）<input name="location" maxlength="80"></label>
      </div>
      <p id="record-message" class="message" role="status"></p>
      <button class="button primary" type="submit">保存比分</button>
    </form>`;
}

function accountSettings(user) {
  const phone = normalizePhone(user.phone);
  return `<div class="page-title"><h1>登录设置</h1></div>
    <section class="panel phone-settings">
      <h2>手机号</h2>
      ${phone ? `<p>已绑定 ${phone.slice(0, 3)} **** ${phone.slice(-4)}。下次可使用短信验证码登录。</p>` : `
        <p>绑定后，你可以用手机号登录当前账号。</p>
        ${phoneForm('bind-phone', '绑定手机号')}`}
    </section>`;
}

function bindPage() {
  const binding = document.querySelector('#bind-phone');
  if (binding) {
    attachPhoneForm(binding, {
      requestCode: value => requestBindingCode(auth, value),
      onSuccess: () => binding.isConnected && renderRoute()
    });
  }
  const search = document.querySelector('#player-search');
  search?.addEventListener('input', () => {
    let visible = 0;
    const term = search.value.trim().toLocaleLowerCase();
    document.querySelectorAll('.player').forEach(card => {
      card.hidden = !card.dataset.name.toLocaleLowerCase().includes(term);
      if (!card.hidden) visible++;
    });
    document.querySelector('#search-empty').hidden = visible > 0;
  });
  const form = document.querySelector('#record');
  let requestId = crypto.randomUUID().replaceAll('-', '');
  form?.addEventListener('submit', async event => {
    event.preventDefault();
    const controls = form.querySelector('button');
    const status = form.querySelector('#record-message');
    const fields = Object.fromEntries(new FormData(form));
    controls.disabled = true;
    status.textContent = '正在保存…';
    try {
      const data = await api('/matches', {
        method: 'POST',
        body: JSON.stringify({ ...fields, requestId, homeScore: Number(fields.homeScore), awayScore: Number(fields.awayScore) })
      });
      overview = undefined;
      location.hash = `matches/${cleanId(data.match.id)}`;
    } catch (error) {
      status.textContent = error.message;
      if (error.status === 409) requestId = crypto.randomUUID().replaceAll('-', '');
    } finally {
      controls.disabled = false;
    }
  });
}

async function renderRoute() {
  if (!loggedIn) return;
  const serial = ++activeRequest;
  const hash = location.hash.slice(1);
  const [route, query = ''] = hash.split('?');
  const [group, suffix] = route.split('/');
  const path = nav.some(item => item.path === group) ? group : 'overview';
  document.title = `${nav.find(item => item.path === path).label} · 我的篮球`;
  startLayout(path);
  const view = document.querySelector('#view');
  view.innerHTML = '<p class="empty" role="status">正在加载…</p>';
  const page = new URLSearchParams(query).get('page') || '1';
  try {
    overview ||= await api('/overview');
    let html;
    if (path === 'players') html = players(await api(`/players?page=${cleanId(page)}`));
    else if (path === 'account') {
      const { data, error } = await auth.getUser();
      if (error || !data?.user) throw new Error('暂时无法加载登录设置，请重试。');
      html = accountSettings(data.user);
    }
    else if (path === 'matches' && suffix === 'new') html = overview.canWrite ? recordForm(overview.teams) : '<p class="empty">只有管理员可以录入比分。</p>';
    else if (path === 'matches' && suffix) html = detail(await api(`/matches/${cleanId(suffix)}`));
    else if (path === 'matches') html = matches(await api(`/matches?page=${cleanId(page)}`), overview.canWrite);
    else html = home(overview);
    if (serial !== activeRequest) return;
    view.innerHTML = html;
    bindPage();
  } catch (error) {
    if (serial !== activeRequest) return;
    if ([401, 403].includes(error.status)) {
      await auth.signOut().catch(() => {});
      if (serial === activeRequest) renderLogin(error.message);
      return;
    }
    view.innerHTML = `<div class="panel error-panel"><p>${esc(error.message)}</p><button class="button" id="retry">重试</button></div>`;
    document.querySelector('#retry').addEventListener('click', renderRoute);
  }
}

window.addEventListener('hashchange', renderRoute);
root.innerHTML = '<p class="empty" role="status">正在检查登录状态…</p>';
auth.getSession().then(({ data }) => {
  if (data?.session) {
    loggedIn = true;
    return renderRoute();
  }
  renderLogin();
}).catch(() => renderLogin());
