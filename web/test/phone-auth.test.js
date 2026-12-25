import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, requestLoginCode, requestBindingCode } from '../src/phone-auth.js';

test('normalizes Mainland China numbers and rejects invalid numbers', () => {
  assert.equal(normalizePhone('+86 138-0013-8000'), '13800138000');
  assert.equal(normalizePhone('23800138000'), null);
  assert.equal(normalizePhone('1380013800x'), null);
});

test('sends a login code for an existing account only and checks it with the same challenge', async () => {
  const auth = {
    async signInWithOtp(args) {
      assert.deepEqual(args, { phone: '13800138000', options: { shouldCreateUser: false } });
      return { data: { async verifyOtp(args) {
        assert.deepEqual(args, { token: '123456' });
        return { data: { session: { user: { id: 'existing' } } } };
      } } };
    }
  };
  const verify = await requestLoginCode(auth, '+8613800138000');
  await assert.rejects(verify('1234'), /6 位/);
  await verify('123456');
});

test('rejects an invalid phone before making a request', async () => {
  await assert.rejects(requestLoginCode({
    signInWithOtp: () => assert.fail('No request should be made')
  }, '000'), /手机号/);
});

test('binds a phone to the signed-in account without creating another identity', async () => {
  let phone;
  const auth = {
    async getUser() { return { data: { user: { id: 'existing', phone } } }; },
    async updateUser(args) {
      assert.deepEqual(args, { phone: '13800138000' });
      return { data: { async verifyOtp(args) {
        assert.deepEqual(args, { phone: '13800138000', token: '654321' });
        phone = '+8613800138000';
        return { data: { user: { id: 'existing' } } };
      } } };
    }
  };
  const verify = await requestBindingCode(auth, '13800138000');
  await verify('654321');
  await assert.rejects(requestBindingCode(auth, '13900139000'), /已绑定/);
});

test('stops a pending binding when the session changes', async () => {
  let id = 'first';
  const auth = {
    async getUser() { return { data: { user: { id } } }; },
    async updateUser() {
      return { data: { verifyOtp: () => assert.fail('A different session must not use this challenge') } };
    }
  };
  const verify = await requestBindingCode(auth, '13800138000');
  id = 'second';
  await assert.rejects(verify('123456'), /账号已切换/);
});
