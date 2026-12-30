// Card payments, start to finish, against a pretend Stripe on this machine. The real server and the real Stripe library
// run; only the far end is made up, so no payment is ever taken.   npx tsx test/billing.ts
import http from 'node:http';
import { spawn } from 'node:child_process';
import Stripe from 'stripe';
const PORT = Number(process.env.PORT || 3990), FAKE = PORT + 1000, B = `http://127.0.0.1:${PORT}`, KEEP = !!process.env.KEEP;
let pass = 0, fail = 0;
const ok = (c: any, m: string) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };

/* ---------- the pretend Stripe ---------- */
const subs = new Map<string, any>(), calls: { path: string; body: Record<string, string> }[] = [];
let n = 0;
const price = (id: string) => ({ id, recurring: { interval: id === 'price_year' ? 'year' : 'month' } });
const fake = http.createServer((req, res) => {
  let raw = ''; req.on('data', (d) => (raw += d)); req.on('end', () => {
    const body = Object.fromEntries(new URLSearchParams(raw)), path = req.url!.split('?')[0], out = (o: any) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    if (req.method === 'POST') calls.push({ path, body });
    if (path === '/v1/checkout/sessions') return out({ id: 'cs_' + ++n, url: `${B}/portal` });
    const s = subs.get(path.split('/').pop()!);
    if (path.startsWith('/v1/subscriptions/') && s) {
      if (req.method === 'POST') {
        if (body['items[0][id]'] !== s.items.data[0].id) { res.statusCode = 400; return out({ error: { message: 'would add a second item' } }); }
        s.items.data[0].price = price(body['items[0][price]']);
      }
      return out(s);
    }
    if (path.endsWith('/balance_transactions')) return out({ id: 'cbtxn_1' });
    res.statusCode = 404; out({ error: { message: 'not in the pretend Stripe: ' + path } });
  });
});

const KEY = 'whsec_pretend', signer = new Stripe('sk_test_pretend');
async function hook(type: string, object: any) {
  const payload = JSON.stringify({ id: 'evt_' + ++n, type, data: { object } });
  return (await fetch(B + '/api/stripe/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': signer.webhooks.generateTestHeaderString({ payload, secret: KEY }) }, body: payload })).status;
}
function client() {
  let cookie = '';
  const call = async (method: string, path: string, body?: any) => {
    const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { s: r.status, j: await r.json().catch(() => null) as any };
  };
  return { get: (p: string) => call('GET', p), post: (p: string, b: any = {}) => call('POST', p, b), patch: (p: string, b: any) => call('PATCH', p, b) };
}
async function join(email: string, name: string, extra: any = {}, path = '/api/signup') {
  const c = client(), r = await c.post(path, { email, name, kind: 'presenter', ...extra });
  await c.post('/api/auth/complete', { token: new URL(r.j.devLink).hash.slice(3) }); return c;
}
const me = async (c: any) => (await c.get('/api/portal/me')).j;
/* Finish the card page: Stripe makes the subscription and tells the server. */
async function pay(c: any, sub: string, priceId: string, status = 'trialing') {
  const id = (await me(c)).account.id;
  const s = { id: sub, customer: 'cus_' + id, status, metadata: { account_id: String(id) }, cancel_at_period_end: false, cancel_at: null, trial_end: status === 'trialing' ? Math.floor(Date.now() / 1000) + 20 * 86400 : null, items: { data: [{ id: 'si_' + sub, price: price(priceId) }] } };
  subs.set(sub, s);
  await hook('checkout.session.completed', { id: 'cs_x' + sub, mode: 'subscription', subscription: sub, customer: s.customer, payment_status: 'paid', metadata: { account_id: String(id), kind: 'subscription' } });
  return s;
}
const moved = (s: any) => hook('customer.subscription.updated', s);
const last = (path: string) => calls.filter((c) => c.path === path).pop()?.body || {};
const PLAN = '/api/portal/billing/plan', PAY = '/api/portal/billing/checkout';

(async () => {
  await new Promise<void>((r) => fake.listen(FAKE, '127.0.0.1', r));
  const srv = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { stdio: process.env.SHOW ? 'inherit' : 'ignore', env: { ...process.env, NODE_ENV: '', DATABASE_URL: '', SMTP_HOST: '', PGLITE_DIR: 'memory', PORT: String(PORT), APP_URL: B, ADMIN_EMAILS: 'boss@example.com', UPLOAD_DIR: '/tmp/yerup-billing-uploads', SIGNUPS: '',
    STRIPE_PRETEND: `http://127.0.0.1:${FAKE}`, STRIPE_SECRET_KEY: 'sk_test_pretend', STRIPE_WEBHOOK_SECRET: KEY, STRIPE_PRICE_MONTHLY: 'price_month', STRIPE_PRICE_YEARLY: 'price_year', STRIPE_PRICE_PRO: 'price_pro', STRIPE_PRICE_VENUES: 'price_venues', STRIPE_PRICE_BEERMATS: '' } });
  process.on('exit', () => srv.kill());
  for (let i = 0; i < 80; i++) { if (await fetch(B + '/api/health').then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 250)); }

  // signing up for Pro
  const pia = await join('pia@example.com', 'Pia Plays', { plan: 'pro' }); let m = await me(pia);
  ok(m.standing.key === 'pending' && m.proOn && m.account.want_plan === 'pro' && !m.account.pro, 'choosing Pro at sign-up is remembered, and gives nothing until the card is in');
  ok((await pia.post(PAY, { plan: 'pro', interval: 'yearly' })).s === 200, 'Pro checkout opens');
  let c = last('/v1/checkout/sessions');
  ok(c['line_items[0][price]'] === 'price_pro' && c['subscription_data[trial_period_days]'] === '30' && !('line_items[1][price]' in c), 'Pro is charged at the Pro price, with the free month');
  const ps = await pay(pia, 'sub_pia', 'price_pro'); m = await me(pia);
  ok(m.account.pro && m.account.plan === 'pro' && m.account.pro_billed && m.standing.key === 'trial', 'paying for Pro switches the games on');
  ok((await pia.get('/api/portal/game')).j.pro === true, 'the games tab opens');
  ok((await pia.post('/api/portal/race/open')).s === 200, 'and so do the races');
  ok((await pia.post(PAY, { plan: 'pro' })).s === 400, 'a second subscription cannot be bought on top of the first');

  // up and down on the free month
  const kaz = await join('kaz@example.com', 'Kaz'); await kaz.post(PAY, { interval: 'monthly' });
  ok(last('/v1/checkout/sessions')['line_items[0][price]'] === 'price_month', 'the standard plan still uses the standard price');
  ok((await kaz.post(PLAN, { plan: 'pro' })).s === 400, 'no plan change before there is a card');
  const ks = await pay(kaz, 'sub_kaz', 'price_month'); ok(!(await me(kaz)).account.pro, 'the standard plan has no games');
  const ends = ks.trial_end; ok((await kaz.post(PLAN, { plan: 'pro' })).s === 200 && (await me(kaz)).account.pro, 'switching to Pro works at once');
  c = last('/v1/subscriptions/sub_kaz');
  ok(c['items[0][price]'] === 'price_pro' && c.trial_end === String(ends) && c.proration_behavior === 'none', 'the free month keeps its end date and nothing is billed');
  let before = calls.length; await kaz.post(PLAN, { plan: 'pro' }); ok(calls.length === before, 'pressing it twice changes nothing');
  await kaz.post('/api/portal/game/mode', { gameshow: true });
  await kaz.post('/api/portal/game/pick', { game: 'race' });
  ok((await kaz.post(PLAN, { plan: 'standard' })).s === 200, 'leaving Pro works'); m = await me(kaz);
  ok((await kaz.post('/api/portal/race/open')).s === 403, 'and no race can be opened');
  ok(!m.account.pro && !m.account.gameshow && m.account.plan === '' && m.standing.ok, 'the games go, the code is back on requests, and the account runs on');

  // once paying
  ks.status = 'active'; ks.trial_end = null; await moved(ks); await kaz.post(PLAN, { plan: 'pro' }); c = last('/v1/subscriptions/sub_kaz');
  ok(c.proration_behavior === 'create_prorations' && !('trial_end' in c), 'a paying customer has the part-month put on the next bill');
  before = calls.length;
  ks.cancel_at_period_end = true; ok((await kaz.post(PLAN, { plan: 'standard' })).s === 400, 'no plan change on a subscription that is ending'); ks.cancel_at_period_end = false;
  ks.status = 'past_due'; await moved(ks); ok((await kaz.post(PLAN, { plan: 'standard' })).s === 400 && calls.length === before, 'no plan change while a payment is overdue');
  ok((await me(kaz)).account.pro, 'a late payment does not take Pro away by itself');
  ks.status = 'active'; await moved(ks);
  ok((await kaz.post(PLAN, { plan: 'gold' })).s === 400, 'a made-up plan is refused');

  // changes made in Stripe itself
  ks.items.data[0].price = price('price_venues'); await moved(ks); ok((await me(kaz)).account.plan === 'venues', 'the Venues price is recognised');
  ks.items.data[0].price = price('price_old'); await moved(ks); ok((await me(kaz)).account.pro, 'a price it does not know takes nothing away');
  ks.items.data[0].price = price('price_month'); await moved(ks); ok(!(await me(kaz)).account.pro, 'back on the standard price, Pro goes');

  // on a free month with no card yet (joined before billing was connected, or given free time)
  const boss0 = await join('boss@example.com', 'Boss'); await boss0.post('/api/admin/accounts', { email: 'flo@example.com', name: 'Flo', kind: 'presenter', days: 1 });
  const flo = await join('flo@example.com', 'Flo', {}, '/api/auth/request'), fid = (await me(flo)).account.id;
  await flo.post(PAY, { interval: 'monthly' }); const secs = Number(last('/v1/checkout/sessions')['subscription_data[trial_end]']) - Date.now() / 1000;
  ok(secs > 48 * 3600 && secs < 50 * 3600, 'the last two days of free time are rounded up to the 48 hours Stripe needs');
  await boss0.patch(`/api/admin/accounts/${fid}`, { extendDays: 12 }); const until = Math.ceil(new Date((await me(flo)).account.trial_ends_at).getTime() / 1000); await flo.post(PAY, { interval: 'monthly' }); c = last('/v1/checkout/sessions');
  ok(until > Date.now() / 1000 + 10 * 86400 && c['subscription_data[trial_end]'] === String(until) && !('subscription_data[trial_period_days]' in c), 'adding a card partway through a free month keeps the rest of it');
  await flo.post(PAY, { plan: 'pro' }); ok(last('/v1/checkout/sessions')['subscription_data[trial_end]'] === String(until), 'the same when they pick Pro');

  // Pro given by hand
  const boss = boss0, all = async () => (await boss.get('/api/admin/accounts')).j;
  const gil = await join('gil@example.com', 'Gil'), gs = await pay(gil, 'sub_gil', 'price_month', 'active'), gid = (await me(gil)).account.id;
  await boss.patch(`/api/admin/accounts/${gid}`, { plan: 'pro' }); await moved(gs); m = await me(gil);
  ok(m.account.pro && !m.account.pro_billed, 'Pro given by hand survives a renewal at the standard price');
  await boss.patch(`/api/admin/accounts/${gid}`, { plan: 'care' }); await moved(gs); ok((await me(gil)).account.plan === 'care', 'so does the care home plan');
  gs.items.data[0].price = price('price_pro'); await moved(gs); m = await me(gil); ok(m.account.pro_billed && m.account.plan === 'care', 'moving them to the Pro price in Stripe marks them as paying for it');

  // cancelling and coming back
  ps.status = 'canceled'; await hook('customer.subscription.deleted', ps); ok((await me(pia)).standing.key === 'cancelled', 'cancelled');
  ok((await pia.post(PLAN, { plan: 'standard' })).s === 400, 'a cancelled subscription cannot be changed');
  ok((await pia.post(PAY, { interval: 'monthly' })).s === 200 && !('subscription_data[trial_period_days]' in last('/v1/checkout/sessions')), 'coming back is allowed, with no second free month');
  await pay(pia, 'sub_pia2', 'price_month', 'active'); m = await me(pia); ok(m.standing.key === 'active' && !m.account.pro, 'coming back on the standard plan does not bring Pro with it');
  await hook('customer.subscription.deleted', ps); ok((await me(pia)).standing.key === 'active', 'a late word about the old subscription does not cancel the new one');

  ks.items.data[0].price = price('price_pro'); await moved(ks);
  ok((await all()).yearly === Math.round(14.99 * 12 * 2 + 4.99 * 12), 'admin counts Pro customers at the Pro price');
  // referring someone while on Pro is worth a month of Pro
  const ref = await join('new@example.com', 'New One', { ref: 'kaz' }); await pay(ref, 'sub_new', 'price_month', 'active');
  ok(calls.some((x) => x.path === '/v1/customers/' + ks.customer + '/balance_transactions' && x.body.amount === '-1499'), 'a free month earned on Pro is worth £14.99');

  console.log(`${pass} passed, ${fail} failed`);
  if (KEEP) { console.log(`left running at ${B}`); await join('look@example.com', 'Look Here', { plan: 'pro' }); return; }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
