const cloudbase = require('@cloudbase/node-sdk');
const { buildHandler, RequestError } = require('./handler');

const env = process.env.BASKETBALL_ENV;
const settings = name => new Set((process.env[name] || '').split(',').map(value => value.trim()).filter(Boolean));
const app = cloudbase.init({ env });
const db = app.database();

async function verifySession(authorization) {
  const reply = await fetch(`https://${env}.api.tcloudbasegateway.com/auth/v1/user/me`, {
    headers: { Authorization: authorization },
    redirect: 'error',
    signal: AbortSignal.timeout(5000)
  });
  if ([400, 401, 403].includes(reply.status)) return null;
  if (!reply.ok) throw new RequestError(503, '暂时无法验证账号，请稍后重试。');
  const payload = await reply.json();
  const user = payload.data || payload;
  return user.sub || user.uid || user.id || null;
}

const repo = {
  async overview() {
    const names = ['players', 'teams', 'matches', 'player_match_stats'];
    const counts = await Promise.all(names.map(async name => [name, (await db.collection(name).count()).total]));
    const [recent, teams] = await Promise.all([this.list('matches', 0, 4), this.list('teams', 0, 20)]);
    return { counts: Object.fromEntries(counts), recent, teams };
  },
  async list(name, skip, limit) {
    const sortedBy = name === 'matches' ? 'matchDate' : 'createdAt';
    const { data } = await db.collection(name).orderBy(sortedBy, 'desc').orderBy('_id', 'desc').skip(skip).limit(limit).get();
    return data;
  },
  async match(id) {
    const [matches, stats] = await Promise.all([
      db.collection('matches').where({ _id: id }).limit(1).get(),
      db.collection('player_match_stats').where({ matchId: id }).limit(100).get()
    ]);
    return { match: matches.data[0], stats: stats.data };
  },
  async createMatch(match, uid) {
    try {
      await db.collection('matches').add({
        ...match,
        webCreatedBy: uid,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      });
      return true;
    } catch (error) {
      const { data } = await db.collection('matches').where({ _id: match._id }).limit(1).get();
      if (!data.length) throw error;
      const existing = data[0];
      const sameRequest = existing.webCreatedBy === uid &&
        ['matchDate', 'scoreUs', 'scoreOpponent', 'location'].every(key => existing[key] === match[key]) &&
        JSON.stringify(existing.teamNames) === JSON.stringify(match.teamNames);
      if (!sameRequest) throw new RequestError(409, '录入编号已使用，请刷新后再提交。');
      return false;
    }
  }
};

exports.main = buildHandler({
  repo, verifySession,
  adminIds: settings('BASKETBALL_ADMIN_IDS'),
  readerIds: settings('BASKETBALL_READER_IDS'),
  origins: settings('BASKETBALL_WEB_ORIGINS')
});
