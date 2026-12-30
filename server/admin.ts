// Platform admin: every account, its standing, and the branded look for pubs. Everything done here is logged.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { q, one } from './db';
import { earlyBird, signInLinkFor, APP_URL, PRICE, Problem, wrap, clean, guard, standing, rand, changed, billingOn, isEmail, freeSlug, adminEmails, sendMail, topSongs, topArtists, venuesCounted, PERIODS } from './core';

export const admin = Router();
admin.use('/api/admin', guard('admin'));
export const UPLOADS = path.resolve(process.env.UPLOAD_DIR || './uploads');
const id = (v: any) => parseInt(v, 10) || 0;
const log = (req: any, action: string, accountId: number | null, detail = '') => q('insert into admin_log (user_id, action, account_id, detail) values ($1, $2, $3, $4)', [req.user.id, action, accountId, detail]);

const FONTS = ['Inter Tight', 'Archivo', 'Bricolage Grotesque', 'Urbanist', 'Fraunces', 'DM Serif Display', 'Space Grotesk', 'Barlow Condensed', 'Playfair Display', 'Rubik'];
/* The first bytes of a real PNG, JPG or WebP. */
export const looksLike = (kind: string, b: Buffer) => kind === 'png' ? b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) : kind === 'jpeg' ? b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff : kind === 'webp' ? b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' : false;
const hex = (v: any, d: string) => (/^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
/* A pub's look is a small set of checked values, never free CSS, so one pub's page cannot break or imitate another site. */
export function tidyTheme(t: any, old: any = {}) {
  return {
    ground: hex(t.ground, '#FF7A5C'), ink: hex(t.ink, '#000000'), panel: hex(t.panel, '#15130F'), panelInk: hex(t.panelInk, '#FFFDF6'), card: hex(t.card, '#FFFDF6'),
    display: FONTS.includes(t.display) ? t.display : 'Inter Tight', body: FONTS.includes(t.body) ? t.body : 'Inter Tight',
    radius: Math.max(0, Math.min(32, id(t.radius ?? 26))), sign: ['flaps', 'plain', 'neon'].includes(t.sign) ? t.sign : 'flaps',
    pattern: ['none', 'dots', 'stripes', 'glow'].includes(t.pattern) ? t.pattern : 'none', caps: !!t.caps,
    tagline: clean(t.tagline, 60), logo: typeof old.logo === 'string' ? old.logo : '',
  };
}

admin.get('/api/admin/accounts', wrap(async (req, res) => {
  const rows = await q(`select a.*, (select count(*)::int from songs s where s.account_id = a.id) as songs,
      (select coalesce(sum(n.total), 0)::int from nights n where n.account_id = a.id and n.opened_at > now() - interval '30 days') as req30,
      (select venue from nights n where n.account_id = a.id and n.ended_at is null order by id desc limit 1) as tonight,
      (select string_agg(u.email, ', ') from users u where u.account_id = a.id) as emails
    from accounts a order by a.id desc`);
  const accounts = rows.map((row) => { const { stripe_customer, stripe_subscription, race: _race, boxes: _boxes, ...a } = row; return { ...a, hasCard: !!stripe_subscription, standing: standing(row) }; });
  const paying = accounts.filter((a) => a.status === 'active' || a.status === 'pastdue');
  res.json({ accounts, fonts: FONTS, price: PRICE, billingOn: billingOn(), yearly: Math.round(paying.reduce((n, a) => n + (a.pro_billed ? (a.plan === 'venues' ? PRICE.venues : PRICE.pro) * 12 : a.billing_interval === 'yearly' ? PRICE.yearly : PRICE.monthly * 12), 0)) });
}));

/* Set an account up for someone. They sign in at /login with the email given here. */
admin.post('/api/admin/accounts', wrap(async (req: any, res) => {
  const b = req.body, email = clean(b.email, 200).toLowerCase(), name = clean(b.name, 40), town = clean(b.town, 30);
  const kind = b.kind === 'pub' ? 'pub' : 'presenter', host = clean(b.host, 30) || (kind === 'pub' ? 'the DJ' : name);
  if (!isEmail(email)) throw new Problem(400, 'That does not look like an email address.');
  if (name.length < 2) throw new Problem(400, kind === 'pub' ? 'What is the pub called?' : 'What is the show called?');
  if (await one('select 1 from users where email = $1', [email])) throw new Problem(409, 'That email address already has an account.');
  const days = Math.max(0, Math.min(3660, id(b.days)));   // 0 = free with no end date
  const slug = await freeSlug(name);
  const a = await one(`insert into accounts (kind, name, host, town, slug, early_bird, status, comp, trial_ends_at)
    values ($1, $2, $3, $4, $5, ${earlyBird()}, 'trial', true, ${days ? "now() + ($6 || ' days')::interval" : 'null'}) returning *`, days ? [kind, name, host, town, slug, String(days)] : [kind, name, host, town, slug]);
  await q('insert into users (account_id, email, is_admin) values ($1, $2, $3)', [a.id, email, adminEmails().includes(email)]);
  if (['pro', 'venues', 'care'].includes(b.plan)) await q('update accounts set plan = $1, pro = true, gameshow = $3 where id = $2', [b.plan, a.id, b.plan === 'care']);   // a care home account opens straight into the games
  let emailed = false;
  if (b.notify) {
    await sendMail(email, 'Your Yer Up account is ready', `An account has been set up for ${name} on Yer Up, the song request page for karaoke and DJ nights.\n\nTo sign in, go to ${APP_URL}/login and enter this email address. We will send you a sign-in link. There is no password.\n\nYour singer page will be at ${APP_URL}/${slug}\n\n${days ? `It is free to use for ${days} days.` : 'It is free to use.'}`).then(() => { emailed = !!process.env.SMTP_HOST; }).catch(() => {});
  }
  await log(req, 'account added', a.id, `${kind}, ${days ? days + ' days free' : 'free, no end date'}, ${email}`);
  res.json({ ok: true, id: a.id, slug, emailed });
}));

admin.patch('/api/admin/accounts/:id', wrap(async (req: any, res) => {
  const a = await one('select * from accounts where id = $1', [id(req.params.id)]); if (!a) throw new Problem(404, 'No such account.');
  const b = req.body, done: string[] = [];
  if (['trial', 'active', 'suspended', 'cancelled', 'pastdue'].includes(b.status)) { await q('update accounts set status = $1, overdue_since = case when $1 = \'pastdue\' then coalesce(overdue_since, now()) else null end where id = $2', [b.status, a.id]); done.push('status ' + b.status); }
  if (b.extendDays) { const d = Math.max(1, Math.min(366, id(b.extendDays))); await q("update accounts set status = 'trial', comp = true, trial_ends_at = greatest(coalesce(trial_ends_at, now()), now()) + ($1 || ' days')::interval where id = $2", [String(d), a.id]); done.push(`free access extended ${d} days`); }
  if (b.noEnd) { await q("update accounts set status = 'trial', comp = true, trial_ends_at = null where id = $1", [a.id]); done.push('free access, no end date'); }
  if ('branded' in b) { await q('update accounts set branded = $1 where id = $2', [!!b.branded, a.id]); done.push('branded ' + !!b.branded); }
  if ('brandingPaid' in b) { await q('update accounts set branding_paid_at = $1 where id = $2', [b.brandingPaid ? new Date() : null, a.id]); done.push('branding paid ' + !!b.brandingPaid); }
  if (['', 'pro', 'venues', 'care'].includes(b.plan)) { await q('update accounts set plan = $1, pro = $2, gameshow = (gameshow and $2) or $4 where id = $3', [b.plan, b.plan !== '', a.id, b.plan === 'care']); done.push('plan ' + (b.plan || 'standard')); }
  if ('pro' in b) { await q('update accounts set pro = $1, gameshow = gameshow and $1 where id = $2', [!!b.pro, a.id]); done.push('pro ' + !!b.pro); }
  if (b.theme) { await q('update accounts set theme = $1 where id = $2', [JSON.stringify(tidyTheme(b.theme, a.theme)), a.id]); done.push('look updated'); }
  await log(req, 'account', a.id, done.join(', ')); changed(a.id); res.json({ ok: true });
}));

/* A pub's logo is saved as a file, not inside the database. */
admin.post('/api/admin/accounts/:id/logo', wrap(async (req: any, res) => {
  const a = await one('select * from accounts where id = $1', [id(req.params.id)]); if (!a) throw new Problem(404, 'No such account.');
  const m = /^data:image\/(png|jpeg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body.dataUrl || ''));
  if (!m) throw new Problem(400, 'Send a PNG, JPG, WebP or SVG image.');
  const buf = Buffer.from(m[2], 'base64'); if (buf.length > 600e3) throw new Problem(413, 'Keep the logo under 600 KB.');
  // An SVG can carry more than a drawing. Anything that could run, embed a page or reach another site is refused.
  if (m[1] === 'svg+xml' && /<script|<foreignObject|<iframe|<embed|<object|<link|<meta|<!ENTITY|<!DOCTYPE|\bon\w+\s*=|javascript:|data:text\/html|href\s*=\s*["']?\s*(?!#|data:image\/)/i.test(buf.toString('utf8'))) throw new Problem(400, 'That SVG contains more than a drawing. Export it as a PNG instead.');
  if (m[1] !== 'svg+xml' && !looksLike(m[1], buf)) throw new Problem(400, 'That file is not the kind of image it says it is.');
  fs.mkdirSync(UPLOADS, { recursive: true });
  const name = `logo-${a.id}-${rand(6)}.${m[1] === 'jpeg' ? 'jpg' : m[1] === 'svg+xml' ? 'svg' : m[1]}`;
  fs.writeFileSync(path.join(UPLOADS, name), buf);
  if (a.theme?.logo) fs.rm(path.join(UPLOADS, path.basename(a.theme.logo)), () => {});
  await q('update accounts set theme = $1 where id = $2', [JSON.stringify({ ...tidyTheme(a.theme || {}, a.theme), logo: `/uploads/${name}` }), a.id]);
  await log(req, 'logo', a.id); changed(a.id); res.json({ ok: true, logo: `/uploads/${name}` });
}));

/* Open an account's portal for support. Logged every time. */
/* Show night, and the sign-in email has not arrived: a one-use link the admin can read out or message to the owner. */
admin.post('/api/admin/accounts/:id/link', wrap(async (req: any, res) => {
  const u = await one('select id, email from users where account_id = $1 order by id limit 1', [parseInt(req.params.id, 10) || 0]);
  if (!u) throw new Problem(404, 'No sign-in on that account.');
  await log(req, 'sign-in link', parseInt(req.params.id, 10), u.email);
  res.json({ link: await signInLinkFor(u.id), email: u.email });
}));
admin.post('/api/admin/act/:id', wrap(async (req: any, res) => {
  const a = await one('select id, name from accounts where id = $1', [id(req.params.id)]); if (!a) throw new Problem(404, 'No such account.');
  await q('update sessions set acting_account = $1 where id_hash = $2', [a.id, req.user.sessionHash]); await log(req, 'opened portal', a.id); res.json({ ok: true });
}));
admin.post('/api/admin/act', wrap(async (req: any, res) => { await q('update sessions set acting_account = null where id_hash = $1', [req.user.sessionHash]); res.json({ ok: true }); }));

admin.get('/api/admin/activity', wrap(async (req, res) => {
  const nights = await q('select n.id, n.venue, n.opened_at, n.ended_at, n.total, n.accepted, n.declined, a.name, a.colour from nights n join accounts a on a.id = n.account_id order by n.id desc limit 30');
  const log = await q('select l.action, l.detail, l.created_at, a.name, u.email from admin_log l left join accounts a on a.id = l.account_id left join users u on u.id = l.user_id order by l.id desc limit 40');
  const orders = await q('select o.id, o.item, o.qty, o.amount, o.ship_name, o.ship_address, o.created_at, o.sent_at, o.account_id, a.name, a.slug from orders o join accounts a on a.id = o.account_id order by o.sent_at is not null, o.id desc limit 60');
  res.json({ nights, log, orders });
}));

/* The most asked-for songs across every account. Titles and counts only. */
admin.get('/api/admin/trends', wrap(async (req, res) => {
  const out: any = { top: {}, artists: {}, venues: {} };
  for (const [name, days] of PERIODS) { out.top[name] = await topSongs({ days }); out.artists[name] = await topArtists({ days }); out.venues[name] = await venuesCounted(days); }
  res.json(out);
}));

admin.patch('/api/admin/orders/:id', wrap(async (req: any, res) => {
  const o = await one('update orders set sent_at = $1 where id = $2 returning *', [req.body.sent ? new Date() : null, id(req.params.id)]);
  if (!o) throw new Problem(404, 'No such order.');
  await log(req, 'order', o.account_id, `${o.qty} ${o.item} ${req.body.sent ? 'marked as sent' : 'marked as not sent'}`); changed(o.account_id); res.json({ ok: true });
}));
