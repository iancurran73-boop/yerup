// Shared pieces: sign-in sessions, email, live updates, limits and the fair rotation rule.
import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import nodemailer from 'nodemailer';
import { q, one } from './db';

export const APP_URL = (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
/* Live mode: secure cookies, the cross-site check and https-only. An https address switches it on by itself,
   so a missing NODE_ENV line cannot leave the live site in developer mode. */
export const PROD = process.env.NODE_ENV === 'production' || APP_URL.startsWith('https://');
/* On a developer's own machine, with no email set up, the sign-in link is handed back to the page. Never anywhere else. */
export const devLinks = () => !PROD && !process.env.SMTP_HOST && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(APP_URL);
export const PRICE = { monthly: 4.99, yearly: 49, branding: 100, pro: 14.99, venues: 24.99 };
/* Printed beer mats, sold as an extra. Off until STRIPE_PRICE_BEERMATS is set. The amount shown must match that Stripe price. */
export const MATS = { qty: Number(process.env.BEERMATS_QTY) || 500, price: Number(process.env.BEERMATS_PRICE) || 35 };
export const matsOn = () => !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_PRICE_BEERMATS;
export const WHY: Record<string, string> = { none: "doesn't have that one", tonight: 'is not doing that one tonight', dupe: 'already has that one in the list' };
export const RESERVED = ['api', 'portal', 'admin', 'login', 'signup', 'auth', 'uploads', 'assets', 'privacy', 'terms', 'pricing', 'about', 'help', 'demo', 'static', 'www', 'yerup', 'favicon.ico', 'robots.txt', 'video', 'rota', 'sw', 'screen', 'trends', 'settings', 'cast', 'mascots', 'support', 'security', 'billing', 'mail', 'email'];

export const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
export const rand = (n = 32) => crypto.randomBytes(n).toString('base64url');
/* Text from outside: no control characters, no angle brackets, trimmed to length, and no half-characters left by the cut
   (half an emoji is not valid text, and the database refuses it). */
export const clean = (s: any, max = 80) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
  .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '').trim();
/* A plain address only: letters, digits and . _ % + - before the @, an ordinary domain after it. Anything cleverer
   (quotes, brackets, comments, two addresses in one) is refused, because that is how mail gets sent to the wrong place. */
export const isEmail = (s: string) => typeof s === 'string' && s.length < 200 && !s.includes('..') && /^[A-Za-z0-9._%+-]{1,64}@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/.test(s);
export const ordinal = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
export const slugify = (s: string) => clean(s, 40).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const BAD = (process.env.BLOCKED_WORDS || 'fuck,cunt,shit,wank,twat,nigg,fagg,rapist,nazi').split(',').map((w) => w.trim()).filter(Boolean);
/* For song titles: checked a word at a time, so a real title is not refused because two harmless words run together ("Push It").
   Letters spelled out with spaces between them are joined back up first, so that trick still fails. */
export const rudeTitle = (s: string) => { const words: string[] = []; let run = ''; for (const w of String(s).split(/\s+/)) { if (w.replace(/[^a-zA-Z]/g, '').length <= 1) run += w; else { if (run) { words.push(run); run = ''; } words.push(w); } } if (run) words.push(run); return words.some((w) => rude(w)); };
export const rude = (s: string) => { const t = s.toLowerCase().replace(/[^a-z]/g, ''); return BAD.some((w) => t.includes(w)); };

export class Problem extends Error { constructor(public status: number, message: string) { super(message); } }
export const wrap = (fn: (req: Request, res: Response) => Promise<any>) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

/* ---------- limits: how fast one phone or address may do something ---------- */
const hits = new Map<string, number[]>();
export function limit(key: string, max: number, perMs: number) {
  const now = Date.now(), list = (hits.get(key) || []).filter((t) => now - t < perMs);
  if (list.length >= max) throw new Problem(429, 'Too many tries. Give it a minute.');
  list.push(now); hits.set(key, list);
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some((t) => now - t < 3600e3)) hits.delete(k); }, 600e3).unref();
/* The same idea for busy addresses, where keeping every timestamp would cost too much: a count per minute. */
const counts = new Map<string, { n: number; until: number }>();
export function throttle(key: string, maxPerMinute: number) {
  const now = Date.now(), c = counts.get(key);
  if (!c || c.until < now) { counts.set(key, { n: 1, until: now + 60e3 }); return; }
  if (++c.n > maxPerMinute) throw new Problem(429, 'Too many requests. Give it a minute.');
}
setInterval(() => { const now = Date.now(); for (const [k, v] of counts) if (v.until < now) counts.delete(k); }, 120e3).unref();

/* ---------- sign-in ---------- */
function cookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0) { try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* a mangled cookie is ignored */ } } }
  return out;
}
export async function startSession(res: Response, userId: number) {
  const id = rand();
  await q("insert into sessions (id_hash, user_id, expires_at) values ($1, $2, now() + interval '60 days')", [sha(id), userId]);
  res.setHeader('Set-Cookie', `yu_s=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${PROD ? '; Secure' : ''}`);
}
/* A sign-in lasts 60 days from the last time it was used, so a host who is here every week is never signed out before a show. */
export const SESSION_DAYS = 60;
export async function renewSession(req: Request, res: Response) {
  const id = cookies(req).yu_s; if (!id || res.headersSent) return;
  await q("update sessions set expires_at = now() + interval '60 days' where id_hash = $1", [sha(id)]);
  res.setHeader('Set-Cookie', `yu_s=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${PROD ? '; Secure' : ''}`);
}
export async function endSession(req: Request, res: Response) {
  const id = cookies(req).yu_s; if (id) await q('delete from sessions where id_hash = $1', [sha(id)]);
  res.setHeader('Set-Cookie', `yu_s=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${PROD ? '; Secure' : ''}`);
}
export async function whoIs(req: Request) {
  const id = cookies(req).yu_s; if (!id) return null;
  const s = await one(`select s.id_hash, s.acting_account, u.id, u.email, u.account_id, (s.expires_at < now() + interval '53 days') as stale,
      (select min(o.id) from users o where o.account_id = u.account_id) as owner_id
    from sessions s join users u on u.id = s.user_id where s.id_hash = $1 and s.expires_at > now()`, [sha(id)]);
  if (!s) return null;
  const admin = adminEmails().includes(String(s.email).toLowerCase()), acting = !!(admin && s.acting_account);
  // The owner is the first sign-in on the account. Only the owner changes who else can sign in, and the billing.
  return { id: s.id, email: s.email, admin, stale: !!s.stale, sessionHash: s.id_hash, accountId: acting ? s.acting_account : s.account_id, acting, owner: !acting && !!s.account_id && s.id === s.owner_id };
}
export const adminEmails = () => (process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map((e) => e.trim()).filter(Boolean);
export function guard(kind: 'user' | 'admin') {
  return (req: any, res: Response, next: NextFunction) => {
    whoIs(req).then(async (u) => {
      if (!u) { res.status(401).json({ error: 'Please sign in.' }); return; }
      if (kind === 'admin' && !u.admin) { res.status(403).json({ error: 'Not allowed.' }); return; }
      if (kind === 'user' && !u.accountId) { res.status(403).json({ error: 'No account on this sign-in.' }); return; }
      req.user = u;
      // used at least a week after it was last renewed: push the end date out again
      if (u.stale) await renewSession(req, res).catch(() => {});
      next();
    }).catch(next);
  };
}
/* For the routes only the account's owner may use (or the admin, when helping). */
export function ownerOnly(req: any, res: Response, next: NextFunction) {
  if (!req.user?.owner && !req.user?.admin) return res.status(403).json({ error: 'Only the account owner can do that.' });
  next();
}
/* Blocks cross-site form posts: any request that changes something must come from our own pages. */
export function sameOrigin(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path.startsWith('/api/stripe/')) return next();
  const origin = req.headers.origin;
  if (origin && PROD && origin !== APP_URL) return res.status(403).json({ error: 'Wrong origin.' });
  next();
}

/* ---------- email ---------- */
let mailer: any = null;
export async function sendMail(to: string, subject: string, text: string) {
  if (!process.env.SMTP_HOST) { console.log(`\n[email not sent: no SMTP set]\nTo: ${to}\nSubject: ${subject}\n${text}\n`); return; }
  mailer ||= nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: Number(process.env.SMTP_PORT) === 465, auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
  await mailer.sendMail({ from: process.env.MAIL_FROM || 'Yer Up <hello@yerup.co.uk>', to, subject, text });
}
/* A one-use sign-in link, without the email. The admin hands it to a host whose email has not arrived on show night. */
export async function signInLinkFor(userId: number) {
  const token = rand();
  await q("insert into login_tokens (token_hash, user_id, expires_at) values ($1, $2, now() + interval '20 minutes')", [sha(token), userId]);
  return `${APP_URL}/login#t=${token}`;
}
export async function sendSignInLink(user: { id: number; email: string }) {
  const token = rand();
  await q("insert into login_tokens (token_hash, user_id, expires_at) values ($1, $2, now() + interval '20 minutes')", [sha(token), user.id]);
  // The token sits after the #, which browsers never send to a server. So it is not written to access logs,
  // and a mail scanner that opens the link to check it cannot use it up before the person clicks.
  const link = `${APP_URL}/login#t=${token}`;
  await sendMail(user.email, 'Your Yer Up sign-in link', `Here is your sign-in link for Yer Up. It works once and lasts 20 minutes.\n\n${link}\n\nIf you did not ask for this, ignore this email.\n\nIan Curran trading as Yerup`);
  return link;
}

/* ---------- live updates (server-sent events), one channel per account ---------- */
const listeners = new Map<number, Set<Response>>();
const openBy = new Map<string, number>();
const SSE_PER_IP = Number(process.env.SSE_PER_IP) || 400, SSE_PER_ACCOUNT = 4000;   // a whole pub can share one address on its wifi
export function listen(accountId: number, req: Request, res: Response) {
  const ip = String(req.ip || ''), mine = openBy.get(ip) || 0;
  if (mine >= SSE_PER_IP || (listeners.get(accountId)?.size || 0) >= SSE_PER_ACCOUNT) { res.status(429).json({ error: 'Too many live connections from here.' }); return; }
  openBy.set(ip, mine + 1);
  req.on('close', () => { const n = (openBy.get(ip) || 1) - 1; if (n <= 0) openBy.delete(ip); else openBy.set(ip, n); });
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 3000\n\nevent: hello\ndata: {}\n\n');
  const set = listeners.get(accountId) || new Set<Response>(); set.add(res); listeners.set(accountId, set);
  req.on('close', () => { set.delete(res); if (!set.size) listeners.delete(accountId); });
}
/* A small live message that needs no page to look anything up, such as how loud the cheering is. */
export function tell(accountId: number, what: string, data: any) { for (const res of listeners.get(accountId) || []) res.write(`event: ${what}\ndata: ${JSON.stringify(data)}\n\n`); }
export function changed(accountId: number) {
  for (const res of listeners.get(accountId) || []) res.write('event: changed\ndata: {}\n\n');
  // after any change, see whether someone has just become next or is up
  inTurn(accountId, () => nudge(accountId)).catch(() => {});
}
setInterval(() => { for (const set of listeners.values()) for (const res of set) res.write(': keep-alive\n\n'); }, 25e3).unref();

/* ---------- one thing at a time per account, so two taps cannot scramble the list ---------- */
const chains = new Map<number, Promise<any>>();
export function inTurn<T>(accountId: number, fn: () => Promise<T>): Promise<T> {
  const next = (chains.get(accountId) || Promise.resolve()).then(fn, fn);
  chains.set(accountId, next.catch(() => {}));
  return next;
}

/* ---------- accounts ---------- */
/* The early bird price is on until EARLY_BIRD=off is set. Accounts made while it is on are marked, so the promise can be kept. */
export const earlyBird = () => process.env.EARLY_BIRD !== 'off';
export const billingOn = () => !!process.env.STRIPE_SECRET_KEY;
/* Pro can be bought by card once its Stripe price is set. Until then it is switched on by hand in /admin. */
export const proOn = () => billingOn() && !!process.env.STRIPE_PRICE_PRO;
/* Someone partway through a free month who adds a card keeps the rest of it: the end date for Stripe, in seconds, or 0.
   Stripe needs at least 48 hours, so the last two days are rounded up, never down. */
export function freeUntil(a: any, now = Date.now()) {
  const left = a.status === 'trial' && a.trial_ends_at ? new Date(a.trial_ends_at).getTime() : 0;
  return left > now ? Math.ceil(Math.max(left, now + 49 * 36e5) / 1000) : 0;
}
/* Whether singers may send requests, and the label shown for the account. */
export function standing(a: any) {
  const now = Date.now(), overdueDays = a.overdue_since ? (now - new Date(a.overdue_since).getTime()) / 864e5 : 0;
  if (a.status === 'pending') return { ok: false, label: 'Not started', key: 'pending' };
  if (a.status === 'suspended') return { ok: false, label: 'Suspended', key: 'suspended' };
  if (a.status === 'cancelled') return { ok: false, label: 'Cancelled', key: 'cancelled' };
  if (a.status === 'pastdue') return overdueDays > 7 ? { ok: false, label: 'Switched off, payment overdue', key: 'off' } : { ok: true, label: 'Payment overdue', key: 'pastdue' };
  if (a.status === 'trial') {
    // A free month that came with a card is ended by Stripe. Free time with no subscription behind it
    // (billing off, or given by the admin) ends on its date. No date means no end.
    const over = a.trial_ends_at && new Date(a.trial_ends_at).getTime() < now;
    if (over && !a.stripe_subscription) return { ok: false, label: a.comp ? 'Free access ended' : 'Free month ended', key: 'ended' };
    return { ok: true, label: a.comp ? 'Free access' : 'Free month', key: 'trial' };
  }
  return { ok: true, label: 'Active', key: 'active' };
}
export async function freeSlug(name: string) {
  const base = slugify(name) || 'night';
  for (let i = 0; i < 50; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    if (!RESERVED.includes(slug) && !(await one('select 1 from accounts where slug = $1', [slug]))) return slug;
  }
  return `${base}-${rand(3).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
}
export const openNight = (accountId: number) => one('select * from nights where account_id = $1 and ended_at is null order by id desc limit 1', [accountId]);
/* What happened on a night, with no singer names in it. Built just before the names are deleted. */
export async function nightReport(night: any) {
  const rows = await q('select who, title, artist, status, created_at from requests where night_id = $1', [night.id]);
  const sung = rows.filter((r) => ['done', 'singing'].includes(r.status)), inList = rows.filter((r) => ['done', 'singing', 'queued'].includes(r.status));
  const counts = new Map<string, { title: string; artist: string; n: number }>();
  for (const r of rows) { const k = (r.title + '|' + r.artist).toLowerCase(), c = counts.get(k) || { title: r.title, artist: r.artist, n: 0 }; c.n++; counts.set(k, c); }
  const hours: Record<string, number> = {};
  for (const r of rows) { const h = new Date(r.created_at).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/London' }).slice(0, 2); hours[h] = (hours[h] || 0) + 1; }
  const busiest = Object.entries(hours).sort((x, y) => y[1] - x[1])[0];
  return {
    requests: rows.length, accepted: inList.length, declined: rows.filter((r) => r.status === 'declined').length, sung: sung.length,
    singers: new Set(inList.map((r) => r.who.toLowerCase().trim())).size,
    top: [...counts.values()].sort((x, y) => y.n - x.n || x.title.localeCompare(y.title)).slice(0, 5),
    busiestHour: busiest ? { hour: Number(busiest[0]), requests: busiest[1] } : null,
    minutes: Math.max(0, Math.round((Date.now() - new Date(night.opened_at).getTime()) / 60000)),
  };
}
export function reportText(name: string, night: any, r: any) {
  const hr = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
  return [`${name}${night.venue && night.venue !== name ? ' at ' + night.venue : ''}, ${new Date(night.opened_at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' })}`, '',
    `${r.requests} requests from ${r.singers} singers. ${r.sung} songs sung, ${r.declined} declined.`,
    r.busiestHour ? `Busiest hour: ${hr(r.busiestHour.hour)} to ${hr((r.busiestHour.hour + 1) % 24)}, with ${r.busiestHour.requests} requests.` : '',
    r.top.length ? '\nMost asked for:\n' + r.top.map((t: any, i: number) => `${i + 1}. ${t.title}${t.artist ? ' (' + t.artist + ')' : ''}${t.n > 1 ? ', ' + t.n + ' times' : ''}`).join('\n') : ''].filter((l) => l !== '').join('\n');
}
/* ---------- a full night: when the singers already in will take the show to its finish ---------- */
/* A clock time typed by the host ("21:30") as a moment in UK time on the given day. */
export function ukTime(day: string, hhmm: string) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim()); if (!m || +m[1] > 23 || +m[2] > 59) return null;
  const guess = new Date(`${day}T${m[1].padStart(2, '0')}:${m[2]}:00Z`);
  const shown = new Date(guess.toLocaleString('en-US', { timeZone: 'Europe/London' }) + ' UTC');   // what a UK clock shows at that moment
  return new Date(guess.getTime() - (shown.getTime() - guess.getTime()));
}
/* The start and finish the host gave when opening. A finish at or before the start is the next morning. */
export function showTimes(starts: string, ends: string, now = new Date()) {
  const day = now.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  let s = ukTime(day, starts), e = ukTime(day, ends);
  if (s && s.getTime() - now.getTime() > 12 * 3600e3) s = new Date(s.getTime() - 86400e3);   // opened after midnight for a show that began the evening before
  if (e && e.getTime() <= (s || now).getTime()) e = new Date(e.getTime() + 86400e3);
  return { starts: s, ends: e };
}
export const clock = (d: any) => new Date(d).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Europe/London' }).replace(/:00/, '').replace(/\s/g, '');
/* How many more singers fit, allowing so many minutes a song. The show may run a few minutes past its finish
   (`buffer_mins`), so the last singer is not cut off for the sake of a minute or two.
   `live` is everyone still to sing: waiting for an answer, in the list, or at the mic. */
export function capacity(a: any, night: any, live: number, now = Date.now()) {
  if (!night?.ends_at) return { known: false, full: false, over: false, slots: 0, room: 0, live };
  const end = new Date(night.ends_at).getTime(), from = Math.max(now, night.starts_at ? new Date(night.starts_at).getTime() : now);
  const extra = (a.buffer_mins ?? 5) * 60000, over = now >= end + extra, slots = Math.max(0, Math.floor((end + extra - from) / (Math.max(1, a.song_mins ?? 4) * 60000)));
  const reached = over || live >= slots;
  return { known: true, full: reached && a.auto_full !== false && !night.more, reached, over, slots, room: Math.max(0, slots - live), live, ends: clock(night.ends_at) };
}
export const liveCount = async (nightId: number) => (await one("select count(*)::int as n from requests where night_id = $1 and status in ('pending', 'queued', 'singing')", [nightId])).n as number;

/* ---------- trends: how often each song was asked for, kept by title once the names are gone ---------- */
/* One song under one key however it was typed: case, accents, punctuation and a bracketed note are ignored. */
export const songKey = (title: string) => {
  const flat = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2018\u2019`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  return flat(title.replace(/\(.*?\)|\[.*?\]/g, ' ')) || flat(title);
};
export async function saveSongCounts(night: any) {
  const rows = await q("select title, artist, status from requests where night_id = $1 and status not in ('cancelled', 'removed')", [night.id]);
  const songs = new Map<string, { title: string; artists: Map<string, number>; asks: number; sung: number }>();
  for (const r of rows) {
    const k = songKey(r.title); if (!k) continue;
    const s = songs.get(k) || { title: String(r.title).trim(), artists: new Map(), asks: 0, sung: 0 };
    s.asks++; if (['done', 'singing'].includes(r.status)) s.sung++;
    const artist = String(r.artist || '').trim(); if (artist) s.artists.set(artist, (s.artists.get(artist) || 0) + 1);
    songs.set(k, s);
  }
  const day = new Date(night.opened_at).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  for (const [k, s] of songs) {
    const artist = [...s.artists.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] || '';
    await q(`insert into song_counts (account_id, night_id, day, k, title, artist, asks, sung) values ($1, $2, $3, $4, $5, $6, $7, $8)
      on conflict (night_id, k) do update set asks = excluded.asks, sung = excluded.sung`, [night.account_id, night.id, day, k.slice(0, 120), s.title.slice(0, 120), artist.slice(0, 120), s.asks, s.sung]);
  }
}
export const PERIODS: [string, number][] = [['week', 7], ['month', 30], ['year', 365]];
type Scope = { accountId?: number; nightId?: number; days?: number; shared?: boolean };
function scope(o: Scope) {
  const w: string[] = [], p: any[] = [];
  if (o.accountId) { p.push(o.accountId); w.push(`account_id = $${p.length}`); }
  if (o.nightId) { p.push(o.nightId); w.push(`night_id = $${p.length}`); }
  if (o.days) { p.push(o.days); w.push(`day > current_date - $${p.length}::int`); }
  return { where: w.length ? 'where ' + w.join(' and ') : '', p };
}
/* The ten most asked-for songs: for one account, one night, or (with no account) every account. */
export function topSongs(o: Scope) {
  const { where, p } = scope(o);
  return q(`select (array_agg(title order by asks desc, id))[1] as title, (array_agg(artist order by (artist = ''), asks desc, id))[1] as artist,
      sum(asks)::int as asks, sum(sung)::int as sung
    from song_counts ${where} group by k ${o.shared ? 'having count(distinct account_id) >= 2' : ''} order by sum(asks) desc, sum(sung) desc, k limit ${o.shared ? 40 : 10}`, p)
    .then((rows) => (o.shared ? rows.filter((r) => !rude(r.title) && !rude(r.artist || '')).slice(0, 10) : rows));
}
/* The ten most asked-for artists. A request typed with no artist cannot be counted here. */
export function topArtists(o: Scope) {
  const { where, p } = scope(o);
  return q(`select (array_agg(artist order by asks desc, id))[1] as artist, sum(asks)::int as asks, count(distinct k)::int as songs
    from song_counts ${where ? where + ' and' : 'where'} artist <> '' group by lower(artist) ${o.shared ? 'having count(distinct account_id) >= 2' : ''} order by sum(asks) desc, lower(artist) limit ${o.shared ? 40 : 10}`, p)
    .then((rows) => (o.shared ? rows.filter((r) => !rude(r.artist)).slice(0, 10) : rows));
}
export const venuesCounted = async (days: number) => (await one('select count(distinct account_id)::int as n from song_counts where day > current_date - $1::int', [days])).n as number;

/* The numbers behind the Trends page, worked out from the reports kept for each finished night. No names are involved. */
const londonDay = (d: any) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const dayNumber = (iso: string) => Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000);
export async function trends(accountId: number) {
  const nights = (await q("select id, venue, opened_at, report from nights where account_id = $1 and ended_at is not null and report is not null and opened_at > now() - interval '740 days' order by opened_at", [accountId]))
    .map((n) => ({ id: n.id, venue: n.venue, at: n.opened_at, day: londonDay(n.opened_at), r: typeof n.report === 'string' ? JSON.parse(n.report) : n.report }));
  const today = dayNumber(londonDay(new Date()));
  // a period is only compared with the one before it when this account already had nights that far back
  const first = await one('select min(opened_at) as at from nights where account_id = $1 and ended_at is not null', [accountId]), firstAge = first?.at ? today - dayNumber(londonDay(first.at)) : -1;
  const total = (rows: typeof nights) => ({ nights: rows.length, singers: rows.reduce((t, n) => t + (n.r.singers || 0), 0), requests: rows.reduce((t, n) => t + (n.r.requests || 0), 0), sung: rows.reduce((t, n) => t + (n.r.sung || 0), 0) });
  const within = (from: number, to: number) => nights.filter((n) => { const age = today - dayNumber(n.day); return age >= from && age < to; });
  const out: any = {};
  for (const [name, days] of PERIODS) {
    const rows = within(0, days), series: any[] = [];
    if (name === 'year') {
      // twelve calendar months, ending with this one
      const now = new Date(londonDay(new Date()) + 'T12:00:00Z');
      for (let m = 11; m >= 0; m--) {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1)), key = d.toISOString().slice(0, 7), inMonth = rows.filter((n) => n.day.startsWith(key));
        series.push({ label: d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), long: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }), ...total(inMonth) });
      }
    } else {
      for (let ago = days - 1; ago >= 0; ago--) {
        const d = new Date((today - ago) * 86400000), key = d.toISOString().slice(0, 10), onDay = rows.filter((n) => n.day === key);
        series.push({ label: d.toLocaleDateString('en-GB', days === 7 ? { weekday: 'short', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' }), long: d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }), ...total(onDay) });
      }
    }
    out[name] = { stats: total(rows), before: firstAge >= days * 2 - 1 ? total(within(days, days * 2)) : null, series, songs: await topSongs({ accountId, days }), artists: await topArtists({ accountId, days }) };
  }
  const last = nights[nights.length - 1];
  out.night = last ? {
    when: new Date(last.at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' }), venue: last.venue,
    stats: total([last]), busiestHour: last.r.busiestHour || null, series: [], songs: await topSongs({ nightId: last.id }), artists: await topArtists({ nightId: last.id }),
  } : null;
  return out;
}
/* Nights that ended before song counts were kept still have their five most asked-for songs in the report: count those once. */
export async function backfillSongCounts() {
  const old = await q('select n.id, n.account_id, n.opened_at, n.report from nights n where n.ended_at is not null and n.report is not null and not exists (select 1 from song_counts c where c.night_id = n.id)');
  for (const n of old) {
    const r = typeof n.report === 'string' ? JSON.parse(n.report) : n.report;
    for (const t of r?.top || []) {
      const k = songKey(String(t.title || '')); if (!k) continue;
      await q(`insert into song_counts (account_id, night_id, day, k, title, artist, asks, sung) values ($1, $2, $3, $4, $5, $6, $7, 0) on conflict (night_id, k) do update set asks = song_counts.asks + excluded.asks`,
        [n.account_id, n.id, londonDay(n.opened_at), k.slice(0, 120), String(t.title).slice(0, 120), String(t.artist || '').slice(0, 120), Number(t.n) || 1]);
    }
  }
}

export async function endNight(night: any) {
  // A practice night leaves nothing behind: no report, no counts for Trends, no email.
  if (night.practice) {
    await q('delete from nights where id = $1', [night.id]);
    changed(night.account_id); return;
  }
  // The report is worked out first. Then singer names and requests go; only counts and song titles are kept.
  let report: any = null;
  try {
    report = await nightReport(night);
    await q('update nights set report = $1 where id = $2', [JSON.stringify(report), night.id]);
  } catch (e) { console.error('night report failed', e); }
  try { await saveSongCounts(night); } catch (e) { console.error('song counts failed', e); }
  await q('delete from requests where night_id = $1', [night.id]);
  await q("update accounts set race = null, boxes = boxes - 'game' where id = $1", [night.account_id]);   // names typed into the horse race and The Last Box go too
  await q('delete from singers where night_id = $1', [night.id]);
  // the undo note and the draw both hold a name, so they go with the names
  await q('update nights set ended_at = now(), undo = null, draw = null where id = $1', [night.id]);
  changed(night.account_id);
  if (report && report.requests > 0) {
    const acc = await one('select name from accounts where id = $1', [night.account_id]);
    for (const u of await q('select email from users where account_id = $1', [night.account_id])) sendMail(u.email, `Your night in numbers: ${acc?.name || 'Yer Up'}`, reportText(acc?.name || 'Your night', night, report) + `\n\nEvery past night is in your portal under Past nights: ${APP_URL}/portal`).catch(() => {});
  }
}

/* ---------- "you're next" alerts to singers' phones ---------- */
type Pusher = (sub: { endpoint: string; p256dh: string; auth: string }, payload: any) => Promise<void>;
let pusher: Pusher | null = null, vapid: { publicKey: string; privateKey: string } | null = null;
export const setPusher = (fn: Pusher | null) => { pusher = fn; };
export async function pushKey() {
  if (vapid) return vapid.publicKey;
  const webpush = (await import('web-push')).default;
  const saved = await one("select v from settings where k = 'vapid'");
  vapid = saved ? JSON.parse(saved.v) : webpush.generateVAPIDKeys();
  if (!saved) await q("insert into settings (k, v) values ('vapid', $1) on conflict (k) do nothing", [JSON.stringify(vapid)]);
  webpush.setVapidDetails('mailto:' + (adminEmails()[0] || 'hello@yerup.co.uk'), vapid!.publicKey, vapid!.privateKey);
  pusher ||= async (sub, payload) => { await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 600 }); };
  return vapid!.publicKey;
}
/* Tell the singer at the mic and the singer after them, once each. */
export async function nudge(accountId: number) {
  const night = await openNight(accountId); if (!night) return;
  const acc = await one('select name, slug, host, sharing from accounts where id = $1', [accountId]), queue = await listFor(night.id);
  for (const [i, state] of [[0, 'now'], [1, 'next']] as [number, string][]) {
    const r = queue[i]; if (!r || !r.singer_id || r.nudged === state) continue;
    if (i === 0 && r.status !== 'singing') continue;
    await q('update requests set nudged = $1 where id = $2', [state, r.id]);
    const subs = await q('select * from push_subs where singer_id = $1', [r.singer_id]); if (!subs.length) continue;
    await pushKey();
    const payload = { title: state === 'now' ? "Yer up!" : "You're next", body: state === 'now' ? `${r.title}. Get to the mic.` : `${r.title}. Head for the front.${acc.sharing ? ' Want it on film? Get a friend filming.' : ''}`, url: `/${acc.slug}`, tag: 'yu-' + r.id };
    for (const sub of subs) pusher!(sub, payload).catch(async (e: any) => { if (e?.statusCode === 404 || e?.statusCode === 410) await q('delete from push_subs where id = $1', [sub.id]); });
  }
}

/* ---------- the singer list ---------- */
export async function listFor(nightId: number) {
  const rows = await q("select * from requests where night_id = $1 and not play and status in ('singing', 'queued') order by (status = 'singing') desc, ord asc, id asc", [nightId]);
  return rows;
}
/* The free prize draw: one entry for every song sung tonight (or, on a disco night, every song played), so more songs mean more chances. */
export async function drawEntries(night: any, a: any = {}) {
  // Whose songs count is the bar's choice: singers; on a disco night, songs played; on a mixed night, both if they say so.
  const both = night.mode === 'mixed' && !!a.draw_plays;
  const rows = (await q(`select lower(trim(who)) as k, who, singer_id from requests
    where night_id = $1 and (play = $2 or $3) and status in ('done', 'singing') order by id`, [night.id, night.mode === 'disco', both])) as { k: string; who: string; singer_id: number | null }[];
  // ...and so is how many entries a person can have: one each, one a song, or one a song up to a limit.
  const most = a.draw_per === 'person' ? 1 : Number(a.draw_cap) > 0 ? Number(a.draw_cap) : Infinity, seen: Record<string, number> = {};
  return rows.filter((r) => (seen[r.k] = (seen[r.k] || 0) + 1) <= most);
}
export async function tellWinner(accountId: number, singerId: number | null, prize: string) {
  if (!singerId) return;
  const subs = await q('select * from push_subs where singer_id = $1', [singerId]); if (!subs.length) return;
  const acc = await one('select slug, host, name from accounts where id = $1', [accountId]);
  await pushKey();
  for (const sub of subs) pusher!(sub, { title: 'You have won the draw!', body: `${prize ? prize + '. ' : ''}Go and see ${acc.host || acc.name}.`, url: `/${acc.slug}`, tag: 'yu-draw' }).catch(async (e: any) => { if (e?.statusCode === 404 || e?.statusCode === 410) await q('delete from push_subs where id = $1', [sub.id]); });
}
/* Disco requests: songs to be played, not sung. Accepted ones wait here until the DJ marks them as playing. */
export const MODES = ['karaoke', 'disco', 'mixed'];
export const listPlay = (nightId: number) => q("select * from requests where night_id = $1 and play and status = 'queued' order by ord asc, id asc", [nightId]);
/* The request on now: the last one marked as playing, for five minutes. */
export const nowPlaying = (nightId: number) => one("select * from requests where night_id = $1 and play and status = 'done' and decided_at > now() - interval '5 minutes' order by decided_at desc, id desc limit 1", [nightId]);
/* The singer was called and was not there: tell their phone they have dropped two places. */
export async function tellMissed(acc: any, r: any) {
  if (!r.singer_id) return;
  const subs = await q('select * from push_subs where singer_id = $1', [r.singer_id]); if (!subs.length) return;
  await pushKey();
  for (const sub of subs) pusher!(sub, { title: 'We called you up', body: `You missed your turn for ${r.title}. You are back in the list, two songs down.`, url: `/${acc.slug}`, tag: 'yu-miss-' + r.id }).catch(async (e: any) => { if (e?.statusCode === 404 || e?.statusCode === 410) await q('delete from push_subs where id = $1', [sub.id]); });
}
export async function tellPlayed(accountId: number, r: any) {
  if (!r.singer_id) return;
  const subs = await q('select * from push_subs where singer_id = $1', [r.singer_id]); if (!subs.length) return;
  const acc = await one('select slug from accounts where id = $1', [accountId]);
  await pushKey();
  for (const sub of subs) pusher!(sub, { title: 'Your song is on now', body: `${r.title}. Get on the dance floor.`, url: `/${acc.slug}`, tag: 'yu-play-' + r.id }).catch(async (e: any) => { if (e?.statusCode === 404 || e?.statusCode === 410) await q('delete from push_subs where id = $1', [sub.id]); });
}
const key = (who: string) => who.toLowerCase().trim();
/* Which song of the night this is for that singer: 1 for the first, 2 for the second. */
export function turns(queue: any[], sung: Record<string, number>) {
  const seen: Record<string, number> = {};
  return queue.map((r) => { const k = key(r.who); if (r.status === 'singing') return sung[k] || 1; seen[k] = (seen[k] || 0) + 1; return (sung[k] || 0) + seen[k]; });
}
/* Fair rotation: where a newly accepted singer goes. Ahead of anyone's second or later song, behind everyone still on their first. */
export function fairIndex(waiting: { who: string }[], sung: Record<string, number>, who: string) {
  const mine = (sung[key(who)] || 0) + waiting.filter((x) => key(x.who) === key(who)).length;
  const seen: Record<string, number> = {}; let at = 0;
  waiting.forEach((x, i) => { const k = key(x.who), round = (sung[k] || 0) + (seen[k] || 0); seen[k] = (seen[k] || 0) + 1; if (round <= mine) at = i + 1; });
  return at;
}
export async function sungCounts(nightId: number) {
  const rows = await q("select lower(trim(who)) as k, count(*)::int as n from requests where night_id = $1 and not play and status in ('done', 'singing') group by 1", [nightId]);
  return Object.fromEntries(rows.map((r) => [r.k, r.n])) as Record<string, number>;
}
/* Accept a waiting request into the list. */
export async function accept(account: any, night: any, r: any) {
  if (r.play) {   // a song to play goes to the end of the "to play" list; there is no turn to be fair about
    await q("update requests set status = 'queued', ord = (select coalesce(max(ord), 0) + 1 from requests where night_id = $1 and play), decided_at = now() where id = $2", [night.id, r.id]);
    await q('update nights set accepted = accepted + 1 where id = $1', [night.id]);
    return;
  }
  const queue = await listFor(night.id), waiting = queue.filter((x) => x.status === 'queued');
  if (!queue.length) {
    await q("update requests set status = 'singing', ord = 0, decided_at = now() where id = $1", [r.id]);
  } else {
    const at = account.fair ? fairIndex(waiting, await sungCounts(night.id), r.who) : waiting.length;
    const order = [...waiting.slice(0, at).map((x) => x.id), r.id, ...waiting.slice(at).map((x) => x.id)];
    await q("update requests set status = 'queued', decided_at = now() where id = $1", [r.id]);
    for (let i = 0; i < order.length; i++) await q('update requests set ord = $1 where id = $2', [i + 1, order[i]]);
  }
  await q('update nights set accepted = accepted + 1 where id = $1', [night.id]);
}
