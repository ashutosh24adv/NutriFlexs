// Local disposable cluster only. Creates throwaway users. Never points at the application database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
const pw = fs.readFileSync('scratch/round3/dbpw', 'utf8').trim();
const endpoint = new URL('postgresql://qa@127.0.0.1:55439/postgres');
endpoint.password = pw;
process.env.DATABASE_URL = process.env.DIRECT_URL = endpoint.href;
process.env.NEXTAUTH_SECRET = crypto.randomBytes(32).toString('hex');
process.env.NODE_ENV = 'test';
for (const key of Object.keys(process.env)) {
  if (/^(RAZORPAY|UPSTASH|RESEND|SENDGRID|GEMINI)/.test(key)) delete process.env[key];
}
global.fetch = async () => { throw Error('External HTTP disabled'); };
process.env.TS_NODE_COMPILER_OPTIONS = JSON.stringify({ module: 'commonjs', moduleResolution: 'node' });
require('ts-node/register/transpile-only');
const load = Module._load;
Module._load = function(id, ...args) {
  if (id === 'next/cache') return { unstable_cache: fn => fn };
  return load.call(this, id.startsWith('@/') ? path.resolve(__dirname, '..', id.slice(2)) : id, ...args);
};
const { encode } = require('next-auth/jwt');
const { prisma } = require('../lib/prisma');
const { hashPassword } = require('../lib/password');
const { getAvailableSlots } = require('../services/dietitian.service');
const subscriptions = require('../app/api/subscriptions/route');
const cancellation = require('../app/api/subscriptions/cancel/route');
const appointments = require('../app/api/consultations/route');
const chat = require('../app/api/consultations/[id]/messages/route');
const deletion = require('../app/api/mobile/auth/delete/route');
async function run() {
  const id = crypto.randomUUID();
  const password = crypto.randomBytes(20).toString('hex');
  const user = await prisma.user.create({ data: {
    id, email: id + '@example.invalid', name: 'QA Customer', passwordHash: hashPassword(password),
    weightKg: 70, waterLogs: { create: { dateKey: '2026-12-29' } },
    aiConversations: { create: { title: 'QA conversation' } },
    passwordResetTokens: { create: { tokenHash: crypto.randomUUID(), expiresAt: new Date(Date.now()+1000) } },
  } });
  const token = await encode({ secret: process.env.NEXTAUTH_SECRET, token: { id, email: user.email, tokenVersion: 0 } });
  const req = body => new Request('http://localhost', { headers: { authorization: 'Bearer ' + token },
    method: body ? 'POST' : 'GET', body: JSON.stringify(body) });
  const plan = await prisma.subscriptionPlan.create({ data: {
    name: 'QA Meal Pass', description: 'Throwaway fixture', price: 100, benefits: '[]',
  } });
  const sub = await prisma.subscription.create({ data: {
    userId: id, planId: plan.id, status: 'ACTIVE', autoRenew: true, endDate: new Date(Date.now()+86400000),
  } });
  const menu = await (await subscriptions.GET(req())).json();
  assert.equal(menu.activeSubscription?.id, sub.id);
  assert.equal((await cancellation.POST(req({}))).status, 200);
  const refreshed = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } });
  assert.equal(refreshed.autoRenew, false);
  assert.equal(refreshed.status, 'ACTIVE');
  console.log('PASS mobile authenticated pass status and cancellation through paid period');
  const day = new Date(Date.now() + 7 * 86400000);
  const profile = await prisma.dietitianProfile.create({ data: {
    user: { create: { role: 'DIETITIAN', email: crypto.randomUUID() + '@example.invalid', name: 'QA Expert' } },
    fullName: 'QA Expert', languages: ['English'], specializations: ['QA'], bio: 'Fixture', qualifications: 'QA', consultationFee: 0, isVerified: true,
    verificationStatus: 'APPROVED', availabilities: { create: {
      dayOfWeek: day.getDay(), startTime: '10:00', endTime: '12:00', slotDurationMinutes: 30, isAvailable: true,
    } },
  } });
  const slots = await getAvailableSlots(profile.id, day);
  assert.ok(slots.length);
  const booked = await (await appointments.POST(req({ dietitianId: profile.id, scheduledDate: day.toISOString(),
    timeSlot: slots[0], consultationType: 'ONLINE', primaryConcern: 'QA fixture', paymentMethod: 'WALLET' }))).json();
  assert.equal(booked.consultation?.status, 'CONFIRMED');
  const ctx = { params: { id: booked.consultation.id } };
  assert.equal((await chat.POST(req({ content: 'QA message' }), ctx)).status, 200);
  assert.ok((await (await chat.GET(req(), ctx)).json()).messages.length >= 2);
  console.log('PASS verified provider slot, booking, send and receive consultation messages');
  const erase = () => deletion.POST(req({ confirmation: 'DELETE', password }));
  assert.equal((await erase()).status, 409);
  await prisma.consultation.update({ where: { id: ctx.params.id }, data: { status: 'COMPLETED' } });
  assert.equal((await erase()).status, 200);
  assert.equal((await appointments.GET(req())).status, 401);
  const erased = await prisma.user.findUniqueOrThrow({ where: { id } });
  assert.equal(erased.passwordHash, null);
  assert.equal(erased.weightKg, null);
  assert.equal(erased.isActive, false);
  for (const table of ['waterLog', 'aIConversation', 'passwordResetToken']) {
    assert.equal(await prisma[table].count({ where: { userId: id } }), 0);
  }
  assert.equal(await prisma.consultationMessage.count({ where: { consultationId: ctx.params.id } }), 0);
  assert.equal(await prisma.subscription.count({ where: { userId: id } }), 1);
  console.log('PASS active booking guard, immediate erasure, retained payment link and token revocation');
}
run().catch(e => {
  console.error('FAILED', e.code || e.name, e.stack?.split('\n').filter(line => line.includes('test-membership-db.js:')).at(-1));
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
