// End-to-end checks against a running app. WARNING: resets all data first.
// Usage: BASE_URL=http://localhost:3000 npm test
import assert from 'node:assert/strict';
import nextEnv from '@next/env';

nextEnv.loadEnvConfig(process.cwd());
const BASE = process.env.BASE_URL ?? 'http://localhost:3000';

async function call(path, { body, raw, headers } = {}) {
  const response = await fetch(BASE + path, {
    method: body || raw ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: raw ?? (body && JSON.stringify(body)),
  });
  return { code: response.status, data: await response.json() };
}
const admin = (body) => call('/api/test-tools', { body, headers: { 'x-admin-password': process.env.ADMIN_PASSWORD } });
const state = async () => (await admin()).data;
const dashboard = async () => (await call('/api/dashboard')).data.providers;
let next = 0;
const lead = (serviceId, mobile = String(9000000000 + next++)) =>
  call('/api/leads', { body: { name: 'Tester', mobile, city: 'Bengaluru', serviceId, description: 'Test enquiry' } });
const reset = () => admin({ action: 'reset-data' });
const check = (name) => console.log('PASS', name);

await reset();
assert.equal((await lead(1, '123')).code, 400); check('validation');
assert.equal((await lead(1, '9999999999')).code, 201);
assert.equal((await lead(2, '9999999999')).code, 201);
assert.equal((await lead(1, '9999999999')).code, 409); check('duplicate rule');

await reset();
const same = await Promise.all(Array.from({ length: 10 }, () => lead(1, '8888888888')));
assert.equal(same.filter((r) => r.code === 201).length, 1);
assert.equal(same.filter((r) => r.code === 409).length, 9); check('simultaneous duplicates');

await reset();
for (let i = 0; i < 6; i++) await lead(1);
let p = await dashboard();
assert.deepEqual(p.map((x) => x.total_leads), [6, 4, 4, 4, 0, 0, 0, 0]); check('mandatory provider and fair rotation');

await reset();
const burst = await Promise.all(Array.from({ length: 20 }, (_, i) => lead((i % 3) + 1)));
assert.ok(burst.every((r) => r.code === 201));
p = await dashboard();
for (const x of p) {
  assert.ok(x.total_leads <= 10);
  assert.equal(x.total_leads + x.remaining_quota, 10);
  assert.equal(new Set(x.leads.map((l) => l.id)).size, x.leads.length);
}
const allocated = burst.filter((r) => r.data.status === 'ALLOCATED').length;
assert.equal(p.reduce((n, x) => n + x.total_leads, 0), allocated * 3); check(`20 simultaneous leads (${allocated} allocated)`);

await reset();
for (let i = 0; i < 12; i++) await lead(1);
assert.equal((await state()).pendingLeads.length, 2); check('quota exhausted gives pending');
let r = await admin({ action: 'payment-duplicate', providerId: 1 });
assert.equal(r.data.responses.filter((x) => x.body.duplicate === false).length, 1);
assert.equal((await state()).providers[0].remaining_quota, 10); check('duplicate webhooks apply once');
await admin({ action: 'retry-allocations' });
let s = await state();
assert.equal(s.providers[1].remaining_quota >= 0, true);
assert.equal(s.pendingLeads.length, 0); check('retry pending after payment');
const remaining = s.providers[0].remaining_quota;
await admin({ action: 'payment-failed', providerId: 1 });
r = await admin({ action: 'payment-invalid-signature', providerId: 1 });
assert.equal(r.data.responses[0].code, 401);
assert.equal((await state()).providers[0].remaining_quota, remaining); check('failed payment and bad signature change nothing');
r = await call('/api/webhook/payment-success', { raw: '{}', headers: { 'x-webhook-signature': 'nope' } });
assert.equal(r.code, 401); check('public webhook rejects unsigned call');
assert.equal((await call('/api/test-tools')).code, 401); check('test tools protected');

await reset();
await admin({ action: 'toggle-provider', providerId: 5 });
assert.equal((await lead(2)).data.status, 'PENDING'); check('inactive mandatory provider');

await reset();
await admin({ action: 'toggle-notification-failure' });
await lead(1);
assert.equal((await state()).unsentNotifications.length, 3);
await admin({ action: 'toggle-notification-failure' });
await admin({ action: 'retry-notifications' });
assert.equal((await state()).unsentNotifications.length, 0);
assert.equal((await dashboard()).reduce((n, x) => n + x.total_leads, 0), 3); check('notification retry, no duplicates');

r = await call('/api/dashboard?search=%25&service=1&pages=1,x');
assert.equal(r.code, 200);
assert.equal(r.data.providers[0].leads.length, 0); check('search and filter');
await reset();
console.log('All checks passed.');
