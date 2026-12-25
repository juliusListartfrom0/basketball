const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const command = db.command;
const appId = 'wxe8d95bf55ebc2ae7';
const pageSize = 20;
const matchIdPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const resultFields = { _id: true, matchDate: true, status: true, matchStatus: true, scoreUs: true, scoreOpponent: true };
const statsFields = { points: true, rebounds: true, assists: true, steals: true, blocks: true };
const namedResultFields = { ...resultFields, teamNames: true, homeTeamName: true, awayTeamName: true, opponent: true, mvpPlayerId: true };
const playedMatchFields = { ...namedResultFields, playerStats: true };
const nameFields = { _id: true, nickname: true, name: true };
const portraitFields = { ...nameFields, avatar: true };
const profileFields = {
  ...portraitFields, position: true,
  height: true, weight: true, age: true, birthday: true, birthYear: true, isMvp: true
};
const linkedStatsFields = { ...statsFields, playerId: true, matchId: true, played: true };

const validId = value => typeof value === 'string' && matchIdPattern.test(value);
const cleanText = value => typeof value === 'string' ? value.trim() : '';
const displayName = row => cleanText(row.nickname) || cleanText(row.name) || '未命名球员';

function count(value) {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

function isFinished(match) {
  return match.status === 'finalized' &&
    (match.matchStatus === 'finished' ||
      (match.matchStatus == null && (count(match.scoreUs) > 0 || count(match.scoreOpponent) > 0)));
}

function result(match) {
  return {
    id: match._id,
    date: typeof match.matchDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(match.matchDate) ? match.matchDate : '',
    scoreHome: count(match.scoreUs),
    scoreAway: count(match.scoreOpponent)
  };
}

function namedResult(match) {
  const names = Array.isArray(match.teamNames) ? match.teamNames : [];
  return {
    ...result(match),
    homeName: cleanText(names[0]) || cleanText(match.homeTeamName) || '主队',
    awayName: cleanText(names[1]) || cleanText(match.awayTeamName) || cleanText(match.opponent) || '客队'
  };
}

async function list(offset, named = false) {
  const finished = command.or([
    { status: 'finalized', matchStatus: 'finished' },
    { status: 'finalized', matchStatus: command.exists(false), scoreUs: command.gt(0) },
    { status: 'finalized', matchStatus: command.exists(false), scoreOpponent: command.gt(0) },
    ...(named ? [
      { status: 'finalized', matchStatus: null, scoreUs: command.gt(0) },
      { status: 'finalized', matchStatus: null, scoreOpponent: command.gt(0) }
    ] : [])
  ]);
  const { data } = await db.collection('matches').where(finished).field(named ? namedResultFields : resultFields)
    .orderBy('matchDate', 'desc').orderBy('_id', 'desc').skip(offset).limit(pageSize + 1).get();
  const page = data.slice(0, pageSize).filter(isFinished);
  const matches = page.map(named ? namedResult : result);
  if (named) {
    const ids = [...new Set(page.map(match => match.mvpPlayerId).filter(validId))];
    if (ids.length) {
      const { data: rows } = await db.collection('players').where({ _id: command.in(ids) })
        .field(portraitFields).limit(ids.length).get();
      const winners = await resolveDefaultAvatars(rows.map(portrait));
      const byId = new Map(winners.map(player => [player.id, player]));
      page.forEach((match, index) => {
        const winner = byId.get(match.mvpPlayerId);
        if (winner) matches[index].mvp = winner;
      });
    }
  }
  return { ok: true, matches, nextOffset: data.length > pageSize ? offset + pageSize : null };
}

function positiveNumber(value) {
  return Number.isFinite(value) && value > 0 ? value : null;
}

// Birthdays are calendar dates in China. Never send the full date to the client.
function publicAge(row) {
  const chinaDate = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
  const today = chinaDate(Date.now());
  const year = Number(today.slice(0, 4));
  const date = row.birthday instanceof Date ? row.birthday.getTime()
    : typeof row.birthday === 'string' ? Date.parse(row.birthday) : NaN;
  if (Number.isFinite(date)) {
    const birth = chinaDate(date);
    const age = year - Number(birth.slice(0, 4)) - Number(today.slice(5) < birth.slice(5));
    if (age > 0 && age < 120) return { age };
  }
  if (Number.isInteger(row.birthYear) && row.birthYear < year && row.birthYear > year - 120) {
    return { birthYear: row.birthYear };
  }
  return { age: Number.isInteger(row.age) && row.age < 120 ? positiveNumber(row.age) : null };
}

function portrait(row) {
  const avatar = cleanText(row.avatar);
  return {
    id: row._id,
    nickname: displayName(row),
    avatar: /^(https:\/\/|cloud:\/\/)/i.test(avatar) ? avatar : ''
  };
}

function profile(row) {
  return {
    ...portrait(row),
    position: cleanText(row.position),
    height: positiveNumber(row.height),
    weight: positiveNumber(row.weight),
    ...publicAge(row),
    isMvp: row.isMvp === true
  };
}

async function resolveDefaultAvatars(players) {
  const env = process.env.TCB_ENV || process.env.SCF_NAMESPACE;
  if (!env) return players;
  const fileIds = new Set(players.map(player => player.avatar).filter(avatar =>
    avatar.startsWith(`cloud://${env}.`) &&
    /^[a-z0-9-]+\/player-avatars\/sap-s10\/v1\/[WD]0[1-9]-[a-f0-9]{12}\.jpg$/.test(avatar.slice(`cloud://${env}.`.length))
  ));
  if (!fileIds.size) return players;

  const urls = new Map();
  try {
    const { fileList } = await cloud.getTempFileURL({ fileList: [...fileIds] });
    for (const file of fileList || []) {
      if (file.status === 0 && fileIds.has(file.fileID) && /^https:\/\//i.test(file.tempFileURL || '')) {
        urls.set(file.fileID, file.tempFileURL);
      }
    }
  } catch (error) {
    console.error('Default avatar signing failed', error.errCode || error.code || 'unknown');
  }
  return players.map(player => {
    if (!fileIds.has(player.avatar)) return player;
    // Only the already validated, versioned illustration name can select a bundled thumbnail.
    const avatarAsset = player.avatar.slice(player.avatar.lastIndexOf('/') + 1);
    return { ...player, avatar: urls.get(player.avatar) || '', avatarAsset };
  });
}

// Expose only a complete, locked split of the published players. Never send the raw snapshot.
function publishedTeams(row, candidates) {
  const teams = row.grouping?.teams;
  if (row.isGroupingLocked !== true || !Array.isArray(teams) || teams.length !== 2) return;
  const remaining = new Set(candidates.map(c => c.id));
  const result = [];
  for (const team of teams) {
    const name = cleanText(team?.teamName);
    if (!name || !Array.isArray(team.playerIds) || team.playerIds.length < 5) return;
    if (!team.playerIds.every(id => remaining.delete(id))) return;
    result.push({ name, playerIds: team.playerIds });
  }
  if (!remaining.size) return result;
}

async function schedule(id, offset) {
  const filter = { status: 'finalized', matchStatus: 'scheduled', 'preGame.published': true };
  if (id) filter._id = id;
  const { data } = await db.collection('matches').where(filter)
    .field({ _id: true, status: true, matchStatus: true, matchDate: true, location: true, startTime: true,
      endTime: true, preGame: true, isGroupingLocked: true, grouping: true })
    .orderBy('matchDate', 'asc').orderBy('_id', 'asc').skip(offset).limit(pageSize + 1).get();
  const games = [];
  const ids = new Set();
  for (const row of data.slice(0, pageSize)) {
    const plan = row.preGame;
    if (row.status !== 'finalized' || row.matchStatus !== 'scheduled' || plan?.published !== true ||
        !result(row).date || !Array.isArray(plan.candidates) || !plan.candidates.length) continue;
    const seen = new Set();
    const candidates = [];
    for (const entry of plan.candidates) {
      if (!validId(entry?.playerId) || seen.has(entry.playerId) || ![2, 3, 4, 5].includes(entry.stars)) continue;
      seen.add(entry.playerId);
      ids.add(entry.playerId);
      candidates.push({ id: entry.playerId, stars: entry.stars, captain: entry.captain === true });
    }
    const start = cleanText(row.startTime);
    const end = cleanText(row.endTime);
    games.push({
      id: row._id, date: row.matchDate, title: cleanText(plan.title) || '早鸟篮球赛',
      time: start && end ? start + '–' + end : start, location: cleanText(row.location),
      capacity: count(plan.capacity) || 20, candidates
    });
  }
  const keys = [...ids];
  const players = [];
  for (let i = 0; i < keys.length; i += 50) {
    const { data: rows } = await db.collection('players')
      .where({ _id: command.in(keys.slice(i, i + 50)) }).field(profileFields).limit(50).get();
    players.push(...rows.map(profile));
  }
  const signed = new Map((await resolveDefaultAvatars(players)).map(p => [p.id, p]));
  const byId = new Map(data.map(row => [row._id, row]));
  for (const game of games) {
    game.candidates = game.candidates.filter(c => signed.has(c.id)).map(c => ({ ...signed.get(c.id), ...c }));
    const teams = publishedTeams(byId.get(game.id), game.candidates);
    if (teams) game.teams = teams;
  }
  return { ok: true, games, nextOffset: data.length > pageSize ? offset + pageSize : null };
}

async function profiles(search, offset) {
  const filter = search ? { nickname: db.RegExp({
    regexp: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), options: 'i'
  }) } : {};
  const { data } = await db.collection('players').where(filter).field(profileFields)
    .orderBy('nickname', 'asc').orderBy('_id', 'asc').skip(offset).limit(pageSize + 1).get();
  const players = await resolveDefaultAvatars(data.slice(0, pageSize).map(profile));
  return { ok: true, players, nextOffset: data.length > pageSize ? offset + pageSize : null };
}

async function getProfile(id) {
  const { data: [row] } = await db.collection('players').where({ _id: id }).field(profileFields).limit(1).get();
  return row ? { ok: true, player: profile(row) } : { ok: false, code: 'not-found' };
}

function readStat(value) {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function publicStats(row) {
  return Object.fromEntries(Object.keys(statsFields).map(key => [key, readStat(row[key])]));
}

function quarterResults(match) {
  const quarters = (Array.isArray(match.quarters) ? match.quarters : []).filter(Boolean).map((row, i) => ({
    number: count(row.quarter) || i + 1,
    scoreHome: readStat(row.scoreUs),
    scoreAway: readStat(row.scoreOpponent)
  }));
  if (count(match.scoreUs) + count(match.scoreOpponent) > 0 && !quarters.some(row => row.scoreHome > 0 || row.scoreAway > 0)) return [];
  return quarters.filter(row => row.scoreHome !== null || row.scoreAway !== null);
}

function teamSide(match, playerId, summary) {
  if (!playerId || !match.grouping) return '';
  const { grouping } = match;
  if (Array.isArray(grouping.teams) && grouping.teams.length) {
    const teams = grouping.teams.filter(team => Array.isArray(team?.playerIds) && team.playerIds.includes(playerId));
    if (teams.length !== 1 || summary.homeName === summary.awayName) return '';
    const name = cleanText(teams[0].teamName);
    return name === summary.homeName ? 'home' : name === summary.awayName ? 'away' : '';
  }
  const home = Array.isArray(grouping.teamAPlayerIds) && grouping.teamAPlayerIds.includes(playerId);
  const away = Array.isArray(grouping.teamBPlayerIds) && grouping.teamBPlayerIds.includes(playerId);
  return home === away ? '' : home ? 'home' : 'away';
}

async function allMatchStats(id) {
  const stats = [];
  for (let offset = 0; ; offset += 100) {
    const { data } = await db.collection('player_match_stats').where({ matchId: id }).field(linkedStatsFields)
      .orderBy('_id', 'asc').skip(offset).limit(100).get();
    stats.push(...data);
    if (data.length < 100) return stats;
  }
}

function playedStats(match, indexed) {
  const rows = Array.isArray(match.playerStats) ? match.playerStats.filter(Boolean) : [];
  const blocked = new Set(rows.filter(row => row.played === false && validId(row.playerId)).map(row => row.playerId));
  const seen = new Set();
  const embedded = rows.filter(row => row.played !== false);
  return [...embedded, ...indexed.filter(row => validId(row.playerId) || !embedded.length)].filter(row => {
    if (row.played === false || blocked.has(row.playerId)) return false;
    if (!validId(row.playerId)) return true;
    if (seen.has(row.playerId)) return false;
    seen.add(row.playerId);
    return true;
  });
}

async function namedDetail(id) {
  const { data: [match] } = await db.collection('matches').where({ _id: id })
    .field({ ...playedMatchFields, grouping: true, quarters: true }).limit(1).get();
  if (!match || !isFinished(match)) return { ok: false, code: 'not-found' };
  const summary = namedResult(match);
  const rows = playedStats(match, await allMatchStats(id));
  const ids = [...new Set(rows.map(row => row.playerId).filter(validId))];
  const names = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const { data } = await db.collection('players').where({ _id: command.in(ids.slice(i, i + 50)) })
      .field(nameFields).limit(50).get();
    for (const row of data) names.set(row._id, displayName(row));
  }
  const players = rows.map((row, index) => ({
    number: index + 1,
    ...(names.has(row.playerId) ? {
      id: row.playerId, nickname: names.get(row.playerId), isMatchMvp: match.mvpPlayerId === row.playerId
    } : {}),
    side: teamSide(match, row.playerId, summary),
    ...publicStats(row)
  }));
  return { ok: true, match: { ...summary, quarters: quarterResults(match), players } };
}

async function history(playerId, offset) {
  const { data } = await db.collection('players').where({ _id: playerId }).field({ _id: true }).limit(1).get();
  if (!data.length) return { ok: false, code: 'not-found' };
  const { data: indexes } = await db.collection('player_match_stats').where({ playerId }).field(linkedStatsFields)
    .orderBy('matchDate', 'desc').orderBy('matchId', 'desc').orderBy('_id', 'desc')
    .skip(offset).limit(pageSize + 1).get();
  const page = indexes.slice(0, pageSize).filter(row => validId(row.matchId) && row.played !== false);
  const ids = [...new Set(page.map(row => row.matchId))];
  const records = [];
  if (ids.length) {
    const { data } = await db.collection('matches').where({ _id: command.in(ids) })
      .field(playedMatchFields).limit(pageSize).get();
    const matches = new Map(data.filter(isFinished).map(match => [match._id, match]));
    for (const id of ids) {
      const match = matches.get(id);
      if (!match) continue;
      const row = playedStats(match, page.filter(item => item.matchId === id)).find(item => item.playerId === playerId);
      if (row) records.push({ ...namedResult(match), ...publicStats(row), isMatchMvp: match.mvpPlayerId === playerId });
    }
  }
  return { ok: true, matches: records, nextOffset: indexes.length > pageSize ? offset + pageSize : null };
}

async function detail(id) {
  const { data: [match] } = await db.collection('matches').where({ _id: id })
    .field({ ...resultFields, quarters: true, playerStats: true }).limit(1).get();
  if (!match || !isFinished(match)) return { ok: false, code: 'not-found' };

  const summary = result(match);
  const storedQuarters = (Array.isArray(match.quarters) ? match.quarters : []).filter(Boolean)
    .map((quarter, index) => ({
      number: count(quarter.quarter) || index + 1,
      scoreHome: count(quarter.scoreUs),
      scoreAway: count(quarter.scoreOpponent)
    }));
  const hasQuarterScores = storedQuarters.some(quarter => quarter.scoreHome > 0 || quarter.scoreAway > 0);
  const quarters = summary.scoreHome + summary.scoreAway > 0 && !hasQuarterScores ? [] : storedQuarters;
  let stats = (Array.isArray(match.playerStats) ? match.playerStats : [])
    .filter(row => row && row.played !== false);
  if (stats.length === 0) {
    const reply = await db.collection('player_match_stats').where({ matchId: id })
      .field(statsFields).orderBy('_id', 'asc').limit(100).get();
    stats = reply.data;
  }

  const players = stats.map((row, index) => ({
    number: index + 1,
    points: count(row.points),
    rebounds: count(row.rebounds),
    assists: count(row.assists),
    steals: count(row.steals),
    blocks: count(row.blocks)
  }));
  return { ok: true, match: { ...summary, quarters, players } };
}

exports.main = async (event = {}) => {
  const { APPID, OPENID } = cloud.getWXContext();
  if (APPID !== appId || !OPENID) return { ok: false, code: 'forbidden' };

  try {
    if (event.action === 'list') {
      const offset = event.offset === undefined ? 0 : event.offset;
      if (Number.isSafeInteger(offset) && offset >= 0 && offset <= 10000) return await list(offset);
    }
    if (event.action === 'detail' && typeof event.id === 'string' && matchIdPattern.test(event.id)) {
      return await detail(event.id);
    }
    const offset = event.offset === undefined ? 0 : event.offset;
    const canPage = Number.isSafeInteger(offset) && offset >= 0 && offset <= 10000;
    if (event.action === 'schedule' && canPage && (event.id === undefined || validId(event.id))) {
      return await schedule(event.id, offset);
    }
    if (event.action === 'listV2' && canPage) return await list(offset, true);
    if (event.action === 'detailV2' && validId(event.id)) return await namedDetail(event.id);
    if (event.action === 'players' && canPage && typeof event.search === 'string' && event.search.length <= 40) {
      return await profiles(event.search.trim(), offset);
    }
    if (event.action === 'player' && validId(event.id)) {
      const entry = await getProfile(event.id);
      if (!entry.ok) return entry;
      const [player] = await resolveDefaultAvatars([entry.player]);
      return { ok: true, player };
    }
    if (event.action === 'history' && validId(event.id) && canPage) return await history(event.id, offset);
    return { ok: false, code: 'invalid-request' };
  } catch (error) {
    console.error('查询篮球赛果失败', error.code || error.errCode || error.name);
    return { ok: false, code: 'unavailable' };
  }
};
