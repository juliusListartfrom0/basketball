const PAGE_SIZE = 30;
const SCORE_FIELDS = ['points', 'rebounds', 'assists', 'steals', 'blocks'];

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function response(statusCode, body, origin) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin'
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type, X-Basketball-Session';
  }
  return { statusCode, headers, body: statusCode === 204 ? '' : JSON.stringify(body) };
}

function dateLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? '' : date.toISOString().slice(0, 10);
}

function playerView(record) {
  return {
    id: record._id,
    name: record.nickname || record.name || '未命名球员',
    position: record.position || (Array.isArray(record.positions) ? record.positions.join(' / ') : ''),
    height: typeof record.height === 'number' ? record.height : null
  };
}

function matchView(record) {
  return {
    id: record._id,
    date: dateLabel(record.matchDate),
    teams: Array.isArray(record.teamNames) && record.teamNames.length >= 2
      ? record.teamNames : [record.homeTeamName || '主队', record.awayTeamName || record.opponent || '客队'],
    score: [Number(record.scoreUs || 0), Number(record.scoreOpponent || 0)],
    type: record.matchType || 'friendly',
    status: record.status || 'finalized',
    location: record.location || ''
  };
}

function statView(record) {
  return {
    player: record.nickname || record.playerNickname || '未命名球员',
    ...Object.fromEntries(SCORE_FIELDS.map(field => [field, Number(record[field]) || 0]))
  };
}

function readBody(event) {
  if (typeof event.body !== 'string' || event.body.length > 4096) {
    throw new RequestError(400, '请提交有效的比分信息。');
  }
  try {
    const body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error();
    return body;
  } catch {
    throw new RequestError(400, '请提交有效的比分信息。');
  }
}

function newMatch(body) {
  if (typeof body.requestId !== 'string' || !/^[a-f0-9]{32}$/.test(body.requestId)) {
    throw new RequestError(400, '无效的录入编号，请刷新页面重试。');
  }

  const teamNames = [body.home, body.away].map(team => typeof team === 'string' ? team.trim() : '');
  if (teamNames.some(team => !team || team.length > 40) || teamNames[0] === teamNames[1]) {
    throw new RequestError(400, '请输入两个不同的队名，每个队名最多 40 字。');
  }
  if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) || body.date !== dateLabel(body.date)) {
    throw new RequestError(400, '请选择有效的比赛日期。');
  }
  if ([body.homeScore, body.awayScore].some(score => !Number.isInteger(score) || score < 0 || score > 999)) {
    throw new RequestError(400, '比分必须是 0 到 999 的整数。');
  }
  if (body.location !== undefined && (typeof body.location !== 'string' || body.location.length > 80)) {
    throw new RequestError(400, '比赛地点最多 80 字。');
  }

  return {
    _id: body.requestId,
    matchDate: body.date,
    teamNames,
    scoreUs: body.homeScore,
    scoreOpponent: body.awayScore,
    opponent: teamNames[1],
    result: body.homeScore === body.awayScore ? 'draw' : body.homeScore > body.awayScore ? 'win' : 'loss',
    matchType: 'friendly',
    status: 'finalized',
    matchStatus: 'finished',
    isGroupingLocked: true,
    location: (body.location || '').trim(),
    quarters: [],
    selectedPlayerIds: [],
    playerStats: []
  };
}

function parsePage(search) {
  const page = Number(search.page ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw new RequestError(400, '页码无效。');
  return page;
}

function buildHandler({ repo, verifySession, adminIds, readerIds, origins }) {
  return async event => {
    const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([key, value]) => [key.toLowerCase(), value]));
    const origin = origins.has(headers.origin) ? headers.origin : undefined;
    const method = event.httpMethod;
    const path = (event.path || '/').replace(/^\/basketball-api(?=\/|$)/, '') || '/';
    try {
      if (headers.origin && !origin) throw new RequestError(403, '此站点未获授权。');
      if (method === 'OPTIONS') return response(204, null, origin);

      const authorization = headers.authorization || headers['x-basketball-session'];
      if (typeof authorization !== 'string' || authorization.length > 10000 || !/^Bearer [\w.-]+$/i.test(authorization)) {
        throw new RequestError(401, '请先登录。');
      }
      const uid = await verifySession(authorization);
      if (!uid) throw new RequestError(401, '登录已失效，请重新登录。');
      const canWrite = adminIds.has(uid);
      if (!canWrite && !readerIds.has(uid)) throw new RequestError(403, '该账号尚未加入球队。');

      if (method === 'GET' && path === '/overview') {
        const { counts, recent, teams } = await repo.overview();
        return response(200, {
          canWrite, counts, recent: recent.map(matchView),
          teams: teams.map(team => ({ id: team._id, name: team.name || '未命名球队' }))
        }, origin);
      }
      if (method === 'GET' && (path === '/players' || path === '/matches')) {
        const page = parsePage(event.queryStringParameters || {});
        const items = await repo.list(path.slice(1), (page - 1) * PAGE_SIZE, PAGE_SIZE + 1);
        return response(200, {
          items: items.slice(0, PAGE_SIZE).map(path === '/players' ? playerView : matchView),
          hasMore: items.length > PAGE_SIZE,
          page
        }, origin);
      }
      const match = path.match(/^\/matches\/([A-Za-z0-9_-]{1,80})$/);
      if (method === 'GET' && match) {
        const detail = await repo.match(match[1]);
        if (!detail.match) throw new RequestError(404, '比赛记录不存在。');
        return response(200, {
          match: matchView(detail.match),
          stats: detail.stats.length ? detail.stats.map(statView) : (detail.match.playerStats || []).map(statView)
        }, origin);
      }
      if (method === 'POST' && path === '/matches') {
        if (!canWrite) throw new RequestError(403, '只有管理员可以录入比分。');
        const match = newMatch(readBody(event));
        const created = await repo.createMatch(match, uid);
        return response(created ? 201 : 200, { match: matchView(match) }, origin);
      }
      throw new RequestError(404, '此接口不存在。');
    } catch (error) {
      if (!(error instanceof RequestError)) console.error('basketball-web-api:', error.code || error.name);
      return response(error.status || 500, {
        message: error instanceof RequestError ? error.message : '暂时无法完成操作，请稍后重试。'
      }, origin);
    }
  };
}

module.exports = { buildHandler, RequestError };
