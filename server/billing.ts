// Stripe: the subscription with its free month, the one-off branding fee, and the events Stripe sends back.
import express, { Router } from 'express';
import Stripe from 'stripe';
import { q, one } from './db';
import { APP_URL, PRICE, Problem, wrap, guard, ownerOnly, billingOn, proOn, freeUntil, PROD, changed, adminEmails, sendMail, MATS, matsOn } from './core';

export const billing = Router();
/* The tests point this at a pretend Stripe on the same machine. The live site (PROD) never looks at it. */
const pretend = () => (PROD ? null : /^http:\/\/127\.0\.0\.1:(\d+)$/.exec(process.env.STRIPE_PRETEND || ''));
const stripe = () => { const p = pretend(); return new Stripe(process.env.STRIPE_SECRET_KEY as string, p ? { host: '127.0.0.1', port: Number(p[1]), protocol: 'http' } : {}); };
const need = () => { if (!billingOn()) throw new Problem(400, 'Billing is not connected yet.'); };

billing.post('/api/portal/billing/checkout', guard('user'), ownerOnly, wrap(async (req: any, res) => {
  need();
  const a = await one('select * from accounts where id = $1', [req.user.accountId]), yearly = req.body.interval === 'yearly';
  // One subscription an account. Someone who already has one changes its plan instead of buying a second.
  if (a.stripe_subscription && a.status !== 'cancelled') throw new Problem(400, 'You already have a subscription. Change it under Plan and billing.');
  const pro = req.body.plan === 'pro';
  if (pro && !proOn()) throw new Problem(400, 'Pro is not on sale by card yet. Email hello@yerup.co.uk and we will switch it on.');
  const price = pro ? process.env.STRIPE_PRICE_PRO : yearly ? process.env.STRIPE_PRICE_YEARLY : process.env.STRIPE_PRICE_MONTHLY;   // Pro is monthly only
  const mats = !!req.body.mats && matsOn();   // beer mats added at sign-up: one payment now, on top of the free month
  const keeps = freeUntil(a);
  const session = await stripe().checkout.sessions.create({
    mode: 'subscription',
    ...(a.stripe_customer ? { customer: a.stripe_customer } : { customer_email: req.user.email }),
    line_items: [{ price: price as string, quantity: 1 }, ...(mats ? [{ price: process.env.STRIPE_PRICE_BEERMATS as string, quantity: 1 }] : [])],
    ...(mats ? { shipping_address_collection: { allowed_countries: ['GB'] as any } } : {}),
    // The free month is given once. Someone coming back after cancelling pays from day one.
    subscription_data: { metadata: { account_id: String(a.id) }, ...(keeps ? { trial_end: keeps } : a.trial_ends_at ? {} : { trial_period_days: 30 }) },
    metadata: { account_id: String(a.id), kind: 'subscription', ...(mats ? { mats: '1' } : {}) },
    success_url: `${APP_URL}/portal?billing=done`, cancel_url: `${APP_URL}/portal?billing=cancelled`,
  });
  res.json({ url: session.url });
}));

/* Move a running subscription up to Pro or back to the standard plan. Stripe works out the part-month and puts it on the next bill. */
billing.post('/api/portal/billing/plan', guard('user'), ownerOnly, wrap(async (req: any, res) => {
  need();
  const pro = req.body.plan === 'pro';
  if (!proOn()) throw new Problem(400, 'Pro is not on sale by card yet. Email hello@yerup.co.uk and we will switch it on.');
  if (!pro && req.body.plan !== 'standard') throw new Problem(400, 'Pick a plan.');
  const a = await one('select * from accounts where id = $1', [req.user.accountId]);
  if (!a.stripe_subscription || a.status === 'cancelled') throw new Problem(400, 'Add a card first, then pick your plan.');
  if (a.status === 'pastdue') throw new Problem(400, 'A payment is overdue. Update your card first, then change your plan.');
  if (a.status === 'suspended') throw new Problem(400, 'This account is suspended. Email hello@yerup.co.uk.');
  const sub = await stripe().subscriptions.retrieve(a.stripe_subscription), item = sub.items.data[0], price = (pro ? process.env.STRIPE_PRICE_PRO : process.env.STRIPE_PRICE_MONTHLY) as string;
  if (!['trialing', 'active'].includes(sub.status)) throw new Problem(400, 'Your subscription is not running. Check your card first, then change your plan.');
  if (sub.cancel_at_period_end || sub.cancel_at) throw new Problem(400, 'Your subscription is set to end. Choose "Change card, plan or cancel" and keep it going first, then change your plan.');
  if (pro ? soldAs(item.price.id) === 'pro' : soldAs(item.price.id) === '') { await applySubscription(sub); return res.json({ ok: true }); }   // already there: a second press changes nothing
  // On the free month its end date is sent back unchanged, so changing plan neither ends it early nor takes a payment.
  const next = await stripe().subscriptions.update(sub.id, {
    items: [{ id: item.id, price, quantity: 1 }],
    ...(sub.status === 'trialing' && sub.trial_end ? { trial_end: sub.trial_end, proration_behavior: 'none' as const } : { proration_behavior: 'create_prorations' as const }),
  });
  await applySubscription(next);
  res.json({ ok: true });
}));

billing.post('/api/portal/billing/manage', guard('user'), ownerOnly, wrap(async (req: any, res) => {
  need();
  const a = await one('select * from accounts where id = $1', [req.user.accountId]);
  if (!a.stripe_customer) throw new Problem(400, 'No card on file yet.');
  const session = await stripe().billingPortal.sessions.create({ customer: a.stripe_customer, return_url: `${APP_URL}/portal` });
  res.json({ url: session.url });
}));

billing.post('/api/portal/billing/branding', guard('user'), ownerOnly, wrap(async (req: any, res) => {
  need();
  const a = await one('select * from accounts where id = $1', [req.user.accountId]);
  if (a.kind !== 'pub') throw new Problem(400, 'The branded page is for pub accounts.');
  if (a.branding_paid_at) throw new Problem(400, 'The branded page is already paid for.');
  const session = await stripe().checkout.sessions.create({
    mode: 'payment',
    ...(a.stripe_customer ? { customer: a.stripe_customer } : { customer_email: req.user.email }),
    line_items: [{ price: process.env.STRIPE_PRICE_BRANDING as string, quantity: 1 }],
    metadata: { account_id: String(a.id), kind: 'branding' },
    success_url: `${APP_URL}/portal?branding=done`, cancel_url: `${APP_URL}/portal`,
  });
  res.json({ url: session.url });
}));

billing.post('/api/portal/billing/beermats', guard('user'), ownerOnly, wrap(async (req: any, res) => {
  need();
  if (!matsOn()) throw new Problem(400, 'Beer mats are not on sale yet.');
  const a = await one('select * from accounts where id = $1', [req.user.accountId]);
  const session = await stripe().checkout.sessions.create({
    mode: 'payment',
    ...(a.stripe_customer ? { customer: a.stripe_customer } : { customer_email: req.user.email }),
    line_items: [{ price: process.env.STRIPE_PRICE_BEERMATS as string, quantity: 1 }],
    shipping_address_collection: { allowed_countries: ['GB'] as any },
    metadata: { account_id: String(a.id), kind: 'beermats' },
    success_url: `${APP_URL}/portal?mats=done`, cancel_url: `${APP_URL}/portal`,
  });
  res.json({ url: session.url });
}));

/* A paid beer mat order: keep it with the delivery address Stripe collected, and tell whoever runs Yer Up. */
async function matsOrder(o: any, accountId: number) {
  const ship = o.collected_information?.shipping_details || o.shipping_details || {}, ad = ship.address || o.customer_details?.address || {};
  const name = String(ship.name || o.customer_details?.name || '').slice(0, 120);
  const address = [ad.line1, ad.line2, ad.city, ad.state, ad.postal_code, ad.country].filter(Boolean).join(', ').slice(0, 400);
  const row = await one(`insert into orders (account_id, item, qty, amount, ship_name, ship_address, stripe_session) values ($1, 'beermats', $2, $3, $4, $5, $6)
    on conflict (stripe_session) do nothing returning id`, [accountId, MATS.qty, MATS.price, name, address, o.id]);
  if (!row) return;
  const acc = await one('select name, slug from accounts where id = $1', [accountId]);
  for (const to of adminEmails()) await sendMail(to, `Beer mat order: ${acc?.name || 'an account'}`, `${acc?.name} has paid for ${MATS.qty} beer mats.\n\nDeliver to:\n${name}\n${address}\n\nTheir artwork: open ${APP_URL}/admin, choose Activity, then "Open their portal" on the order. In the portal go to QR code, choose Beer mats, then Print and save as PDF.`).catch(() => {});
}

/* Which plan a Stripe price is for. A price it does not know (an old one, say) changes nothing about the plan. */
function soldAs(price?: string): '' | 'pro' | 'venues' | null {
  if (!price) return null;
  if (price === process.env.STRIPE_PRICE_PRO) return 'pro';
  if (price === process.env.STRIPE_PRICE_VENUES) return 'venues';
  return price === process.env.STRIPE_PRICE_MONTHLY || price === process.env.STRIPE_PRICE_YEARLY ? '' : null;
}

/* What a Stripe subscription status means for an account. An account the admin has suspended stays suspended. */
export async function applySubscription(sub: any) {
  const a = sub.metadata?.account_id ? await one('select * from accounts where id = $1', [parseInt(sub.metadata.account_id, 10) || 0]) : await one('select * from accounts where stripe_subscription = $1', [sub.id]);
  if (!a) return;
  const map: Record<string, string> = { trialing: 'trial', active: 'active', past_due: 'pastdue', unpaid: 'pastdue', canceled: 'cancelled', incomplete_expired: 'cancelled' };
  const next = map[sub.status]; if (!next) return;
  // The end of an old subscription says nothing about the one that replaced it.
  if (next === 'cancelled' && a.stripe_subscription && a.stripe_subscription !== sub.id) return;
  const status = a.status === 'suspended' ? 'suspended' : next;
  const interval = sub.items?.data?.[0]?.price?.recurring?.interval === 'year' ? 'yearly' : 'monthly';
  await q(`update accounts set status = $1, billing_interval = $2, stripe_subscription = $3, stripe_customer = coalesce($4, stripe_customer),
      trial_ends_at = coalesce($5, trial_ends_at), overdue_since = case when $6 then coalesce(overdue_since, now()) else null end where id = $7`,
    [status, interval, sub.id, typeof sub.customer === 'string' ? sub.customer : sub.customer?.id || null, sub.trial_end ? new Date(sub.trial_end * 1000) : null, next === 'pastdue', a.id]);
  const bought = soldAs(sub.items?.data?.[0]?.price?.id);
  // A care home, or a Venues Pro customer set by hand, keeps that plan's name: both already include Pro.
  if (bought && next !== 'cancelled') await q("update accounts set plan = case when $1 = 'pro' and plan in ('venues', 'care') and not pro_billed then plan else $1 end, pro = true, pro_billed = true, want_plan = '' where id = $2", [bought, a.id]);
  else if (bought === '' && a.pro_billed) await q("update accounts set plan = '', pro = false, gameshow = false, pro_billed = false where id = $1", [a.id]);
  changed(a.id);
  if (next === 'active' && a.referred_by && !a.referral_rewarded_at) await rewardReferrer(a).catch((e) => console.error('referral reward failed', e));
}

/* The first time a referred account pays, whoever referred it gets a month free:
   money off their next bill if they pay by card, or 30 more days if they are on free time. */
export async function rewardReferrer(referred: any) {
  const claimed = await one('update accounts set referral_rewarded_at = now() where id = $1 and referral_rewarded_at is null returning id', [referred.id]);
  if (!claimed) return;
  const ref = await one('select * from accounts where id = $1', [referred.referred_by]); if (!ref) return;
  if (billingOn() && ref.stripe_customer && ref.stripe_subscription) {
    await stripe().customers.createBalanceTransaction(ref.stripe_customer, { amount: -Math.round((ref.pro_billed ? (ref.plan === 'venues' ? PRICE.venues : PRICE.pro) : PRICE.monthly) * 100), currency: 'gbp', description: `Free month for referring ${referred.name}` });
  } else if (ref.status === 'trial' && ref.trial_ends_at) {
    await q("update accounts set trial_ends_at = greatest(trial_ends_at, now()) + interval '30 days' where id = $1", [ref.id]);
  }
  await q('update accounts set free_months = free_months + 1 where id = $1', [ref.id]);
  for (const u of await q('select email from users where account_id = $1', [ref.id])) sendMail(u.email, 'You have earned a free month on Yer Up', `${referred.name} signed up through your link and has started paying, so your next month of Yer Up is free.\n\nYour link, to share again: ${APP_URL}/signup?ref=${ref.slug}`).catch(() => {});
  changed(ref.id);
}
export async function handleEvent(event: any) {
  // Stripe can send the same event twice. Each one is acted on once.
  const fresh = await one('insert into stripe_events (id, type) values ($1, $2) on conflict (id) do nothing returning id', [event.id, event.type]);
  if (!fresh) return;
  const o = event.data.object;
  if (event.type === 'checkout.session.completed') {
    const accountId = parseInt(o.metadata?.account_id, 10) || 0;
    if (o.customer) await q('update accounts set stripe_customer = $1 where id = $2', [o.customer, accountId]);
    if (o.metadata?.kind === 'branding' && o.payment_status === 'paid') {
      await q('update accounts set branding_paid_at = now() where id = $1', [accountId]);
      // tell whoever runs Yer Up that a pub is waiting for its design
      const pub = await one('select name, slug from accounts where id = $1', [accountId]);
      for (const to of adminEmails()) await sendMail(to, `${pub?.name || 'A pub'} has paid for its own look`, `${pub?.name} (${APP_URL}/${pub?.slug}) has paid the one-off fee for its own look.\n\nDesign it at ${APP_URL}/admin, under "Their look", then switch "Branded page live" on.`).catch(() => {});
    }
    if ((o.metadata?.kind === 'beermats' || o.metadata?.mats === '1') && o.payment_status === 'paid') await matsOrder(o, accountId);
    if (o.mode === 'subscription' && o.subscription && billingOn()) await applySubscription(await stripe().subscriptions.retrieve(o.subscription));
    changed(accountId);
  } else if (event.type.startsWith('customer.subscription.')) await applySubscription(o);
}

/* Stripe signs each event; the raw body is needed to check the signature. */
billing.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), wrap(async (req, res) => {
  need();
  let event: any;
  try { event = stripe().webhooks.constructEvent(req.body, req.headers['stripe-signature'] as string, process.env.STRIPE_WEBHOOK_SECRET as string); }
  catch { throw new Problem(400, 'Bad signature.'); }
  await handleEvent(event);
  res.json({ received: true });
}));
