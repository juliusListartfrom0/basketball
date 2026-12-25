import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHandler } from '../../cloudfunctions/basketballWebApi/handler.js';

const match = {
  requestId: '12345678123456781234567812345678',
  date: '2026-11-25',
  home: '主队', away: '客队',
  homeScore: 42, awayScore: 39
};

const admin = 'Bearer admin';
const member = 'Bearer member';
const stranger = 'Bearer stranger';
const api = (repo) => buildHandler({
  repo,
  verifySession: async credential => credential.slice('Bearer '.length),
  adminIds: new Set(['admin']),
  readerIds: new Set(['member']),
  origins: new Set(['https://team.example.com'])
});

function submit(handler, authorization, body = match) {
  return handler({
    headers: { authorization }, httpMethod: 'POST', path: '/basketball-api/matches',
    body: JSON.stringify(body)
  });
}

test('unauthenticated and unapproved visitors cannot read players', async () => {
  const handler = api({ list: () => assert.fail('A rejected request must not reach the database.') });
  assert.equal((await handler({ httpMethod: 'GET', path: '/players' })).statusCode, 401);
  assert.equal((await handler({ httpMethod: 'GET', path: '/players', headers: { authorization: stranger } })).statusCode, 403);
});

test('the roster exposes display fields only', async () => {
  const handler = api({ list: async () => [{
    _id: 'p1', nickname: '球员甲', height: 185,
    _openid: 'private', linkedOpenid: 'private', birthday: '2000-01-01'
  }] });
  const result = await handler({ httpMethod: 'GET', path: '/players', headers: { authorization: member } });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(JSON.parse(result.body).items, [{ id: 'p1', name: '球员甲', position: '', height: 185 }]);
});

test('match details show the imported stat fields without identity metadata', async () => {
  const handler = api({ match: async () => ({
    match: { _id: 'm1', teamNames: ['甲队', '乙队'] },
    stats: [{ nickname: '球员甲', points: '12', _openid: 'private' }]
  }) });
  const result = await handler({ httpMethod: 'GET', path: '/basketball-api/matches/m1', headers: { authorization: member } });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(JSON.parse(result.body).stats, [{ player: '球员甲', points: 12, rebounds: 0, assists: 0, steals: 0, blocks: 0 }]);
});

test('only the verified admin may save, and invalid scores are rejected before writing', async () => {
  const saved = [];
  const handler = api({ createMatch: async (record, uid) => {
    saved.push({ record, uid });
    return saved.length === 1;
  } });
  assert.equal((await submit(handler, member, { ...match, uid: 'admin' })).statusCode, 403);
  assert.equal((await submit(handler, admin, { ...match, homeScore: -1 })).statusCode, 400);
  assert.equal((await submit(handler, admin, { ...match, date: '2026-02-30' })).statusCode, 400);
  assert.equal(saved.length, 0);
  assert.equal((await submit(handler, admin, match)).statusCode, 201);
  assert.equal((await submit(handler, admin, match)).statusCode, 200);
  assert.equal(saved[0].uid, 'admin');
  assert.equal(saved[0].record._id, match.requestId);
  assert.equal(saved[0].record.result, 'win');
  assert.equal(saved[0].record.status, 'finalized');
});
