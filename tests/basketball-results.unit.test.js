const mockGetWXContext = jest.fn();
const mockGetTempFileURL = jest.fn();
const mockCollection = jest.fn();
const mockCondition = jest.fn((...clauses) => clauses);
jest.mock('wx-server-sdk', () => ({
  init: jest.fn(),
  getWXContext: mockGetWXContext,
  getTempFileURL: mockGetTempFileURL,
  database: () => ({
    collection: mockCollection,
    command: { or: mockCondition, exists: jest.fn(), gt: jest.fn(), in: ids => ({ in: ids }) },
    RegExp: options => options
  })
}), { virtual: true });

const { main } = require('../cloudfunctions/basketballResults');

function query(rows) {
  const result = {};
  for (const method of ['where', 'field', 'orderBy', 'skip', 'limit']) {
    result[method] = jest.fn(() => result);
  }
  result.get = jest.fn().mockResolvedValue({ data: rows });
  return result;
}

const finished = {
  _id: 'match-1', matchDate: '2026-05-16', status: 'finalized', matchStatus: 'finished',
  scoreUs: 44, scoreOpponent: 39, teamNames: ['Original home', 'Original away'],
  highlights: 'Original remarks', location: 'Original location'
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGetWXContext.mockReturnValue({ APPID: 'wxe8d95bf55ebc2ae7', OPENID: 'test-viewer' });
});

test('scheduled rosters are explicitly published and separate from completed stats', async () => {
  const game = { ...finished, matchStatus: 'scheduled', preGame: {
    title: '早鸟篮球赛', published: true, capacity: 20, privateNotes: 'internal',
    candidates: Array.from({ length: 21 }, (_, i) => ({
      playerId: 'p' + i, stars: i < 4 ? 5 : i < 8 ? 4 : i < 17 ? 3 : 2, captain: i < 2, notes: 'private'
    }))
  } };
  const games = query([game, { ...game, status: 'draft' }, { ...game, preGame: { ...game.preGame, published: false } },
    { ...game, matchStatus: 'finished' }]);
  const people = query(game.preGame.candidates.map(c => ({ _id: c.playerId, nickname: c.playerId, _openid: 'private' })).reverse());
  mockCollection.mockImplementation(name => name === 'matches' ? games : people);
  const response = await main({ action: 'schedule', id: game._id });
  expect(response.games).toHaveLength(1);
  expect(games.where).toHaveBeenCalledWith({ status: 'finalized', matchStatus: 'scheduled', 'preGame.published': true, _id: game._id });
  const match = response.games[0];
  expect(match.candidates).toHaveLength(21);
  expect(match.candidates.filter(c => c.captain).map(c => c.id)).toEqual(['p0', 'p1']);
  expect(match.candidates.reduce((sum, c) => sum + c.stars, 0)).toBe(71);
  expect(JSON.stringify(match)).not.toMatch(/private|_openid|scoreUs|scoreHome|mvpPlayerId|internal|grouping/);
  expect(mockCollection.mock.calls.map(call => call[0])).toEqual(['matches', 'players']);
});

test('schedule returns the time range and only complete locked team rosters', async () => {
  const candidates = Array.from({ length: 21 }, (_, i) => ({ playerId: 'p' + i, stars: 3 }));
  const ids = candidates.map(c => c.playerId);
  const a = { teamName: '金毛队', playerIds: ids.slice(0, 11), notes: 'private' };
  const b = { teamName: 'pann队', playerIds: ids.slice(11) };
  const game = { ...finished, matchStatus: 'scheduled', startTime: '14:00', endTime: '17:00',
    location: '上海GBA SKY篮球馆', isGroupingLocked: true, grouping: { teams: [a, b] },
    preGame: { published: true, candidates } };
  const people = query(ids.map(_id => ({ _id, nickname: _id })));
  const matches = query([game, { ...game, _id: 'pending', isGroupingLocked: false, endTime: '' },
    { ...game, _id: 'invalid', grouping: { teams: [a, a] } },
    { ...game, _id: 'incomplete', grouping: { teams: [a, { ...b, playerIds: b.playerIds.slice(1) }] } }]);
  mockCollection.mockImplementation(name => name === 'matches' ? matches : people);
  const { games } = await main({ action: 'schedule' });
  expect(games[0]).toMatchObject({ time: '14:00–17:00', location: game.location });
  expect(games[0].teams).toEqual([a, b].map(t => ({ name: t.teamName, playerIds: t.playerIds })));
  expect(games[1].time).toBe('14:00');
  expect(games.slice(1).every(g => !g.teams)).toBe(true);
  expect(JSON.stringify(games)).not.toContain('private');
});

test('schedule ignores invalid, duplicate and missing candidate identities and refuses invalid queries', async () => {
  const games = query([{ ...finished, matchStatus: 'scheduled', preGame: { published: true, candidates: [
    { playerId: 'known', stars: 3 }, { playerId: 'known', stars: 5 }, { playerId: 'gone', stars: 2 },
    { playerId: 'invalid', stars: 9 }, null
  ] } }]);
  const people = query([{ _id: 'known', nickname: '球员' }]);
  mockCollection.mockImplementation(name => name === 'matches' ? games : people);
  expect((await main({ action: 'schedule', id: {} })).code).toBe('invalid-request');
  expect((await main({ action: 'schedule', offset: -1 })).code).toBe('invalid-request');
  const response = await main({ action: 'schedule' });
  expect(response.games[0].candidates).toEqual([expect.objectContaining({ id: 'known', stars: 3, captain: false })]);
});

test('lists only completed results and returns a public field allowlist', async () => {
  const matches = query([finished, { ...finished, matchStatus: 'scheduled' }, { ...finished, status: 'draft' }]);
  mockCollection.mockReturnValue(matches);

  expect(await main({ action: 'list', offset: 20 })).toEqual({
    ok: true,
    matches: [{ id: 'match-1', date: '2026-05-16', scoreHome: 44, scoreAway: 39 }],
    nextOffset: null
  });
  expect(matches.skip).toHaveBeenCalledWith(20);
  expect(matches.limit).toHaveBeenCalledWith(21);
});

test('rejects draft or scheduled detail links before reading any player stats', async () => {
  mockCollection.mockReturnValue(query([{ ...finished, matchStatus: 'scheduled' }]));

  expect(await main({ action: 'detail', id: 'match-1' })).toEqual({ ok: false, code: 'not-found' });
  expect(mockCollection.mock.calls).toEqual([['matches']]);
});

test('allows a scored legacy match and publishes anonymous numeric box scores', async () => {
  const matches = query([{
    ...finished,
    matchStatus: undefined,
    quarters: [{ quarter: 1, scoreUs: 12, scoreOpponent: 9, note: 'Private' }]
  }]);
  const stats = query([{
    _id: 'stat-1', playerId: 'player-1', nickname: 'Original name', avatar: 'private-url',
    points: 8, rebounds: 4, assists: 3, steals: 2, blocks: 1
  }]);
  mockCollection.mockImplementation(name => name === 'matches' ? matches : stats);

  expect(await main({ action: 'detail', id: 'match-1' })).toEqual({
    ok: true,
    match: {
      id: 'match-1', date: '2026-05-16', scoreHome: 44, scoreAway: 39,
      quarters: [{ number: 1, scoreHome: 12, scoreAway: 9 }],
      players: [{ number: 1, points: 8, rebounds: 4, assists: 3, steals: 2, blocks: 1 }]
    }
  });
  expect(stats.where).toHaveBeenCalledWith({ matchId: 'match-1' });
});

test('rejects client writes and caller-supplied identities', async () => {
  expect(await main({ action: 'update', id: 'match-1' })).toEqual({ ok: false, code: 'invalid-request' });
  mockGetWXContext.mockReturnValue({ APPID: 'another-app', OPENID: 'test-viewer' });
  expect(await main({ action: 'list', appid: 'wxe8d95bf55ebc2ae7' })).toEqual({ ok: false, code: 'forbidden' });
  expect(mockCollection).not.toHaveBeenCalled();
});

test('does not display zero-filled legacy quarter placeholders for a scored match', async () => {
  mockCollection.mockReturnValue(query([{
    ...finished,
    quarters: [{ quarter: 1, scoreUs: 0, scoreOpponent: 0 }],
    playerStats: [{ played: true, points: 5 }]
  }]));

  const response = await main({ action: 'detail', id: 'match-1' });
  expect(response.match.quarters).toEqual([]);
  expect(response.match.players[0]).toMatchObject({ number: 1, points: 5 });
});

test('lists team names in the new result response', async () => {
  mockCollection.mockReturnValue(query([finished]));
  const response = await main({ action: 'listV2' });
  expect(response.matches[0]).toEqual({
    id: 'match-1', date: '2026-05-16', scoreHome: 44, scoreAway: 39,
    homeName: 'Original home', awayName: 'Original away'
  });
});

test('links known players by ID, preserves anonymous rows, and distinguishes zero from missing', async () => {
  mockCollection.mockImplementation(name => query({
    matches: [{
      ...finished,
      grouping: { teams: [{ teamName: 'Original home', playerIds: ['p1'] }] },
      playerStats: [{ playerId: 'p1', played: true, points: 0 }, { nickname: 'do not return', points: 5 },
        { playerId: 'benched', played: false }]
    }],
    player_match_stats: [{ playerId: 'p1', points: 99 }, { playerId: 'p2', points: 3 },
      { playerId: 'benched', points: 3 }],
    players: [{ _id: 'p1', nickname: 'Known', realName: 'omit' }]
  }[name]));

  const response = await main({ action: 'detailV2', id: 'match-1' });
  expect(response.match.players).toEqual([
    { number: 1, id: 'p1', nickname: 'Known', isMatchMvp: false, side: 'home', points: 0, rebounds: null, assists: null, steals: null, blocks: null },
    { number: 2, side: '', points: 5, rebounds: null, assists: null, steals: null, blocks: null },
    { number: 3, side: '', points: 3, rebounds: null, assists: null, steals: null, blocks: null }
  ]);
});

test('searches literal nickname text and returns only profile fields across pages', async () => {
  const rows = Array.from({ length: 21 }, (_, i) => ({
    _id: 'p' + i, nickname: 'Player', avatar: 'cloud://test/avatar.png', position: 'SF', realName: 'omit', _openid: 'omit'
  }));
  const players = query(rows);
  mockCollection.mockReturnValue(players);
  const response = await main({ action: 'players', search: '.*', offset: 20 });
  expect(players.where).toHaveBeenCalledWith({ nickname: { regexp: '\\.\\*', options: 'i' } });
  expect(response.players).toHaveLength(20);
  expect(response.nextOffset).toBe(40);
  expect(response.players[0]).toEqual({
    id: 'p0', nickname: 'Player', avatar: 'cloud://test/avatar.png', position: 'SF',
    height: null, weight: null, age: null, isMvp: false
  });
});

test('profiles show exact age on the birthday in China without disclosing the date', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-16T16:00:00Z'));
  try {
    const players = query([{
      _id: 'p1', nickname: 'Ace', height: 183, weight: 76.9, age: 28,
      birthday: new Date('1995-12-17T00:00:00Z'), isMvp: true, realName: 'omit'
    }]);
    mockCollection.mockReturnValue(players);
    const result = await main({ action: 'player', id: 'p1' });
    expect(players.field).toHaveBeenCalledWith(expect.objectContaining({
      height: true, weight: true, birthday: true, birthYear: true, age: true, isMvp: true
    }));
    expect(result.player).toEqual({
      id: 'p1', nickname: 'Ace', position: '', avatar: '', height: 183, weight: 76.9, age: 31, isMvp: true
    });
    now.mockReturnValue(Date.parse('2026-12-16T15:59:59Z'));
    expect((await main({ action: 'players', search: '' })).players[0].age).toBe(30);
  } finally {
    now.mockRestore();
  }
});

test('keeps partial birth information, reported ages and unconfirmed awards distinct', async () => {
  mockCollection.mockReturnValue(query([
    { _id: 'p1', birthYear: 1992, birthday: null, isMvp: 'false' },
    { _id: 'p2', age: 31, height: 0, weight: -1 }
  ]));
  const { players } = await main({ action: 'players', search: '' });
  expect(players[0]).toMatchObject({ birthYear: 1992, isMvp: false });
  expect(players[0]).not.toHaveProperty('age');
  expect(players[1]).toMatchObject({ age: 31, height: null, weight: null });
});

test('detail identifies a single match winner by ID even with identical nicknames and career MVP flags', async () => {
  const matches = query([{ ...finished, mvpPlayerId: 'p2', playerStats: [
    { playerId: 'p1', points: 30 }, { playerId: 'p2', points: 10 }
  ] }]);
  mockCollection.mockImplementation(name => name === 'matches' ? matches : query(name === 'players'
    ? ['p1', 'p2'].map(_id => ({ _id, nickname: 'Same', isMvp: true })) : []));
  const result = await main({ action: 'detailV2', id: 'match-1' });
  expect(matches.field).toHaveBeenCalledWith(expect.objectContaining({ mvpPlayerId: true }));
  expect(result.match.players.filter(row => row.isMatchMvp).map(row => row.id)).toEqual(['p2']);
  expect(result.match).not.toHaveProperty('mvpPlayerId');
});

test('history marks only the award game and includes only existing finished appearances', async () => {
  const ids = ['match-2', 'match-1', 'missing', 'draft', 'benched'];
  const matches = query([
    { ...finished, mvpPlayerId: 'p2' },
    { ...finished, _id: 'match-2', mvpPlayerId: 'p1', playerStats: [{ playerId: 'p1', played: true, points: 4 }] },
    { ...finished, _id: 'draft', status: 'draft', mvpPlayerId: 'p1' },
    { ...finished, _id: 'benched', mvpPlayerId: 'p1', playerStats: [{ playerId: 'p1', played: false }] }
  ]);
  mockCollection.mockImplementation(name => name === 'matches' ? matches : query({
    players: [{ _id: 'p1', nickname: 'Known', isMvp: true }],
    player_match_stats: ids.map(matchId => ({ matchId, playerId: 'p1', points: 9 }))
  }[name]));
  const response = await main({ action: 'history', id: 'p1' });
  expect(matches.field).toHaveBeenCalledWith(expect.objectContaining({ mvpPlayerId: true }));
  expect(response.matches.map(row => [row.id, row.points, row.isMatchMvp])).toEqual([['match-2', 4, true], ['match-1', 9, false]]);
  expect(response.nextOffset).toBeNull();
});

describe('private default avatars', () => {
  const env = 'test-env';
  const first = `cloud://${env}.test-bucket/player-avatars/sap-s10/v1/W02-123456789abc.jpg`;
  const second = `cloud://${env}.test-bucket/player-avatars/sap-s10/v1/D01-123456789abc.jpg`;
  const custom = 'https://example.com/custom.jpg';
  const signed = 'https://example.com/signed.jpg';
  const savedEnv = process.env.TCB_ENV;

  beforeEach(() => { process.env.TCB_ENV = env; });
  afterEach(() => {
    if (savedEnv === undefined) delete process.env.TCB_ENV;
    else process.env.TCB_ENV = savedEnv;
  });

  test('lists only the current page winners, reuses portraits, and keeps unmatched results visible', async () => {
    const ids = ['p1', 'p2', 'p1', 'missing', undefined, 'bad/id'];
    const matches = query(Array.from({ length: 21 }, (_, i) => ({
      ...finished, _id: 'game-' + i, mvpPlayerId: i === 20 ? 'nextPage' : ids[i]
    })));
    const players = query([
      { _id: 'p2', name: 'B', avatar: second },
      { _id: 'p1', nickname: 'A', avatar: first, birthday: new Date(), realName: 'omit' }
    ]);
    mockCollection.mockImplementation(name => name === 'matches' ? matches : players);
    mockGetTempFileURL.mockResolvedValueOnce({ fileList: [{ fileID: first, status: 0, tempFileURL: signed }] });
    const page = await main({ action: 'listV2' });
    expect(matches.field).toHaveBeenCalledWith(expect.objectContaining({ mvpPlayerId: true }));
    expect(players.where).toHaveBeenCalledWith({ _id: { in: ['p1', 'p2', 'missing'] } });
    expect(players.field).toHaveBeenCalledWith({ _id: true, name: true, nickname: true, avatar: true });
    expect(players.get).toHaveBeenCalledTimes(1);
    expect(mockGetTempFileURL).toHaveBeenCalledTimes(1);
    expect(page.nextOffset).toBe(20);
    expect(page.matches).toHaveLength(20);
    const a = { id: 'p1', nickname: 'A', avatar: signed, avatarAsset: 'W02-123456789abc.jpg' };
    expect(page.matches.slice(0, 6).map(row => row.mvp)).toEqual([
      a, { id: 'p2', nickname: 'B', avatar: '', avatarAsset: 'D01-123456789abc.jpg' }, a, undefined, undefined, undefined
    ]);
  });

  test('signs the batch once and only falls back for the failed avatar', async () => {
    mockCollection.mockReturnValue(query([
      { _id: 'p1', avatar: first }, { _id: 'p2', avatar: second }, { _id: 'p3', avatar: custom }
    ]));
    mockGetTempFileURL.mockResolvedValueOnce({ fileList: [
      { fileID: first, status: 0, tempFileURL: signed }, { fileID: second, status: -1 }
    ] });
    const result = await main({ action: 'players', search: '' });
    expect(result.players.map(player => player.avatar)).toEqual([signed, '', custom]);
    expect(mockGetTempFileURL).toHaveBeenCalledTimes(1);
    expect(mockGetTempFileURL).toHaveBeenCalledWith({ fileList: [first, second] });
  });

  test('returns the signed image on a player detail request', async () => {
    mockCollection.mockReturnValue(query([{ _id: 'p1', avatar: first }]));
    mockGetTempFileURL.mockResolvedValueOnce({ fileList: [{ fileID: first, status: 0, tempFileURL: signed }] });
    expect(await main({ action: 'player', id: 'p1' })).toMatchObject({ ok: true, player: { avatar: signed } });
  });
});
