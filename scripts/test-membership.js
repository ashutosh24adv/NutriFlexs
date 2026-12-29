// Run with node scripts/test-membership.js. No live database, network or gateway.
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
process.env.TS_NODE_COMPILER_OPTIONS = JSON.stringify({ module: 'commonjs', moduleResolution: 'node' });
require('ts-node/register/transpile-only');
const { hashPassword } = require('../lib/password');

const user = { id: 'customer-1', email: 'one@example.invalid', role: 'CUSTOMER',
  isActive: true, passwordHash: hashPassword('fixture-password'), passBalance: 0 };
let activeOrder = null;
let failure = false;
let changes = [];
let cookieReads = 0;
const mocks = {
  'next-auth': { getServerSession: async () => { cookieReads++; return { user }; } },
  '@/lib/auth': { authOptions: {} },
  '@/lib/mobile-auth': { getMobileAuthUser: async req => {
    assert.equal(req.headers.has('cookie'), false);
    return req.headers.get('authorization') === 'Bearer valid' ? user : null;
  } },
  '@/lib/rate-limit': { checkDistributedRateLimit: async () => ({ allowed: true }) },
  '@/lib/prisma': { prisma: {
    $transaction: async work => {
      const staged = [];
      const tx = new Proxy({}, { get: (_, model) => ({
        findUnique: async () => user,
        findFirst: async () => model === 'order' ? activeOrder : null,
        update: async args => staged.push({ model, ...args }),
        updateMany: async args => staged.push({ model, ...args }),
        deleteMany: async args => {
          if (failure && model === 'waterLog') throw Error('simulated failure');
          staged.push({ model, ...args });
        },
      }) });
      const result = await work(tx);
      changes.push(...staged);
      return result;
    },
  } },
};
const load = Module._load;
Module._load = function(id, ...args) {
  if (Object.hasOwn(mocks, id)) return mocks[id];
  return load.call(this, id.startsWith('@/') ? path.resolve(__dirname,'..', id.slice(2)) : id, ...args);
};
const { POST } = require('../app/api/mobile/auth/delete/route');
const { customerSession } = require('../lib/customer-session');
Module._load = load;
function attempt(token, confirmation = 'DELETE', password = 'fixture-password') {
  return POST(new Request('http://localhost/api/mobile/auth/delete', {
    method: 'POST', headers: { authorization: token, cookie: 'ignored' },
    body: JSON.stringify({ confirmation, password, userId: 'do-not-delete' }),
  }));
}
async function run() {
  assert.equal((await attempt('')).status, 401);
  assert.equal((await attempt('Bearer invalid')).status, 401);
  assert.equal(cookieReads, 0);
  assert.equal((await customerSession(new Request('http://localhost'))).user.id, user.id);
  assert.equal(cookieReads, 1);
  assert.equal((await attempt('Bearer valid', 'no')).status, 400);
  assert.equal((await attempt('Bearer valid', 'DELETE', 'incorrect')).status, 403);
  user.role = 'ADMIN';
  assert.equal((await attempt('Bearer valid')).status, 403);
  user.role = 'CUSTOMER';
  user.passBalance = 1;
  assert.equal((await attempt('Bearer valid')).status, 409);
  user.passBalance = 0;
  activeOrder = { id: 'outstanding' };
  assert.equal((await attempt('Bearer valid')).status, 409);
  activeOrder = null;
  failure = true;
  assert.equal((await attempt('Bearer valid')).status, 503);
  assert.equal(changes.length, 0);
  failure = false;
  assert.equal((await attempt('Bearer valid')).status, 200);
  const profile = changes.find(c => c.model === 'user');
  assert.equal(profile.where.id, user.id);
  assert.equal(profile.data.passwordHash, null);
  assert.equal(profile.data.isActive, false);
  assert.equal(profile.data.tokenVersion.increment, 1);
  assert.equal(changes.find(c => c.model === 'subscription').data.autoRenew, false);
  for (const model of ['passwordResetToken', 'waterLog', 'dailyHealthMetric', 'foodLog', 'aIConversation']) {
    assert.equal(changes.find(c => c.model === model).where.userId, user.id);
  }
  for (const model of ['walletTransaction', 'order', 'payment', 'subscriptionPayment']) {
    assert.equal(changes.some(c => c.model === model), false);
  }
  console.log('PASS account erasure, rollback, ownership, financial retention and session isolation');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
