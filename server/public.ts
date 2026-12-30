// What anyone can reach without signing in: the singer page's data, sign-in and sign-up.
import { Router } from 'express';
import { q, one } from './db';
import { rudeTitle, earlyBird, listPlay, nowPlaying, APP_URL, pushKey, PROD, WHY, Problem, wrap, limit, devLinks, clean, isEmail, rude, ordinal, sha, standing, openNight, listFor, capacity, liveCount, accept, changed, listen, inTurn, startSession, endSession, whoIs, sendSignInLink, adminEmails, freeSlug, billingOn } from './core';
import { raceForScreen } from './race';
import { boxesForScreen } from './boxes';

export const pub = Router();

async function find(slug: string) {
  const name = String(slug).toLowerCase();
  const a = /^[a-z0-9-]{1,60}$/.test(name) ? await one('select * from accounts where slug = $1', [name]) : null;
  if (!a) throw new Problem(404, 'No such page.');
  return { a, night: await openNight(a.id), st: standing(a) };
}
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;
const pushHost = (endpoint: string) => { try { const u = new URL(endpoint); return u.protocol === 'https:' && !u.port && !u.username && PUSH_HOSTS.test(u.hostname); } catch { return false; } };
const singerToken = (req: any) => { const t = String(req.headers['x-singer'] || ''); if (!/^[A-Za-z0-9_-]{16,80}$/.test(t)) throw new Problem(400, 'Missing singer id.'); return t; };

pub.get('/api/p/:slug', wrap(async (req, res) => {
  const { a, night, st } = await find(req.params.slug);
  const list = await one('select count(*)::int as n from songs where account_id = $1 and enabled', [a.id]);
  const cap = night && st.ok ? capacity(a, night, await liveCount(night.id)) : { full: false };
  res.json({
    slug: a.slug, name: a.name, host: a.host || a.name, kind: a.kind, colour: a.colour, branded: a.branded, theme: a.branded ? a.theme : {},
    running: st.ok, open: st.ok && !!night, paused: !!night?.paused, venue: night?.venue || '', town: night?.town || '', until: night?.until || '',
    hasList: list.n > 0, maxLive: a.max_live, dedications: a.dedications, sharing: a.sharing,
    full: cap.full, fullMessage: cap.full ? a.msg_full : '', mascot: a.mascot, mode: night?.mode || 'karaoke', gameshow: a.gameshow && a.pro && st.ok, game: a.game,
    draw: a.draw_on && a.draw_show ? { prize: a.draw_prize, per: a.draw_per, cap: a.draw_per === 'song' ? a.draw_cap : 0, when: a.draw_when, plays: a.draw_plays } : null,
  });
}));

/* The pub TV screen: who is singing and who is next. Only names already shown on every singer's list. */
pub.get('/api/p/:slug/screen', wrap(async (req, res) => {
  const { a, night, st } = await find(req.params.slug);
  const queue = night && st.ok ? await listFor(night.id) : [];
  const disco = !!night && st.ok && night.mode === 'disco', on = disco ? await nowPlaying(night.id) : null, coming = disco ? await listPlay(night.id) : [];
  const games = a.gameshow && a.pro && st.ok;
  // tonight's code shows only on a screen opened from the host's own sign-in, so it cannot be read from outside the room
  const mine = a.room_check ? (await whoIs(req).catch(() => null))?.accountId === a.id : false;
  res.json({
    draw: a.draw_on && night && st.ok ? { prize: a.draw_prize, per: a.draw_per, when: a.draw_when, show: a.draw_show, winner: night.draw && Date.now() - Number(night.draw.at) < 3 * 60000 ? night.draw.who : '' } : null,
    gameshow: games, game: a.game, race: games && a.game === 'race' ? raceForScreen(a) : null, boxes: games && a.game === 'boxes' ? boxesForScreen(a) : null,
    mode: night?.mode || 'karaoke', playing: on ? { title: on.title, artist: on.artist, who: on.who } : null,
    coming: coming.slice(0, 6).map((r) => ({ title: r.title, artist: r.artist, who: r.who })), comingMore: Math.max(0, coming.length - 6),
    slug: a.slug, name: a.name, host: a.host || a.name, colour: a.colour, branded: a.branded, theme: a.branded ? a.theme : {}, url: `${APP_URL}/${a.slug}`,
    open: st.ok && !!night, paused: !!night?.paused, venue: night?.venue || '', waiting: Math.max(0, queue.length - 1), roomCode: a.room_check && night && st.ok && mine ? night.code : '', roomCheck: !!a.room_check && !!night,
    full: night && st.ok ? capacity(a, night, await liveCount(night.id)).full : false, mascot: a.mascot,
    queue: queue.slice(0, 6).map((r) => ({ who: r.who + (r.duet ? ` and ${r.duet}` : ''), title: r.title, artist: r.artist, singing: r.status === 'singing' })),
  });
}));

/* Alerts: the browser's push subscription for this singer, kept only until the night ends. */
pub.get('/api/push/key', wrap(async (req, res) => { res.json({ key: await pushKey() }); }));
pub.post('/api/p/:slug/push', wrap(async (req, res) => {
  const { night } = await find(req.params.slug), token = singerToken(req), sub = req.body.subscription || {};
  if (!night) throw new Problem(409, 'Requests are not open right now.');
  const me = await one('select * from singers where night_id = $1 and token = $2', [night.id, token]);
  if (!me) throw new Problem(409, 'Send a request first.');
  const endpoint = String(sub.endpoint || '');
  // Alerts are only ever sent to the real push services, never to an address a visitor makes up.
  if (!/^https:\/\/[^\s]{10,800}$/.test(endpoint) || !pushHost(endpoint) || typeof sub.keys?.p256dh !== 'string' || typeof sub.keys?.auth !== 'string') throw new Problem(400, 'That did not work on this phone.');
  limit('push:' + token, 6, 600e3);
  await q('insert into push_subs (singer_id, endpoint, p256dh, auth) values ($1, $2, $3, $4) on conflict (singer_id, endpoint) do nothing', [me.id, endpoint, clean(sub.keys.p256dh, 200), clean(sub.keys.auth, 100)]);
  res.json({ ok: true });
}));

pub.get('/api/p/:slug/state', wrap(async (req, res) => {
  const { a, night, st } = await find(req.params.slug), token = singerToken(req);
  if (!night || !st.ok) return res.json({ queue: [], mine: [] });
  const me = await one('select * from singers where night_id = $1 and token = $2', [night.id, token]);
  const queue = await listFor(night.id), plays = await listPlay(night.id);
  const mineRows = me ? await q("select * from requests where night_id = $1 and singer_id = $2 and status <> 'cancelled' order by id desc limit 8", [night.id, me.id]) : [];
  const host = a.host || a.name;
  res.json({
    queue: queue.map((r, i) => ({ id: r.id, place: i + 1, who: r.who + (r.duet ? ` and ${r.duet}` : ''), title: r.title, singing: r.status === 'singing', mine: !!me && r.singer_id === me.id })),
    coming: plays.map((r) => ({ id: r.id, who: r.who, title: r.title, artist: r.artist, mine: !!me && r.singer_id === me.id })),
    won: !!me && !!a.draw_on && !!night.draw && night.draw.singerId === me.id,
    mine: mineRows.map((r) => {
      if (r.play) {   // a song to be played: no place in a list, only asked, coming up, on now, played
        const fresh = r.status === 'done' && Date.now() - new Date(r.decided_at).getTime() < 5 * 60000;
        const status = r.status === 'queued' ? 'coming' : fresh ? 'playing' : r.status === 'done' ? 'played' : r.status;
        const message = r.status === 'pending' ? `Waiting for ${host} to answer.` : r.status === 'queued' ? `${host} has it. It is coming up.` : fresh ? 'Playing now. This one is yours.'
          : r.status === 'done' ? 'Played. Nice choice.' : r.status === 'declined' ? a.msg_no.replace('{host}', host).replace('{why}', WHY[r.why] || WHY.none) : r.status === 'removed' ? 'Your request was taken off the list.' : '';
        return { id: r.id, title: r.title, artist: r.artist, duet: '', keyChange: 0, status, place: 0, waitMins: 0, message, play: true };
      }
      const place = queue.findIndex((x) => x.id === r.id) + 1;
      let message = '';
      if (r.status === 'pending') message = `Waiting for ${host} to answer.`;
      else if (r.status === 'singing') message = "Yer up! Get to the mic.";
      else if (r.status === 'queued') message = (r.misses ? 'We called you and you were not there, so you have dropped back. Miss it again and you come off the list. ' : '') + (place === 2 ? "You're next. Head for the front." : r.misses ? `You're ${ordinal(place)} in the list.` : `${a.msg_yes} You're ${ordinal(place)} in the list.`);
      else if (r.status === 'declined') message = a.msg_no.replace('{host}', host).replace('{why}', WHY[r.why] || WHY.none);
      else if (r.status === 'removed') message = r.why === 'noshow' ? 'You were called twice and were not there, so you are off the list. Ask again if you are back.' : 'Your request was taken off the list.';
      else if (r.status === 'done') message = 'Sung. Nice one.';
      return { id: r.id, title: r.title, artist: r.artist, duet: r.duet, keyChange: r.key_change, status: r.status, place, waitMins: place > 1 ? (place - 1) * (a.song_mins || 4) : 0, message };
    }),
  });
}));

pub.get('/api/p/:slug/songs', wrap(async (req, res) => {
  const { a } = await find(req.params.slug);
  limit('songs:' + req.ip, 1500, 60e3);   // typing in the search box, across a whole pub on one address
  const term = clean(req.query.q, 60).toLowerCase().replace(/[%_\\]/g, ' ').trim();
  if (req.query.q && !term) return res.json({ songs: [] });
  const rows = term
    ? await q("select id, title, artist from songs where account_id = $1 and enabled and lower(title || ' ' || artist) like $2 order by title limit 30", [a.id, `%${term}%`])
    : await q('select id, title, artist from songs where account_id = $1 and enabled order by title limit 12', [a.id]);
  res.json({ songs: rows });
}));

pub.post('/api/p/:slug/requests', wrap(async (req, res) => {
  const { a, night, st } = await find(req.params.slug), token = singerToken(req);
  if (!st.ok || !night) throw new Problem(409, 'Requests are not open right now.');
  if (night.paused) throw new Problem(409, 'Requests are paused. Try again in a bit.');
  limit('req:' + req.ip, 120, 600e3); limit('req:' + token, 8, 600e3);   // per address (a pub's wifi), and per phone
  const play = night.mode === 'disco' || (night.mode === 'mixed' && !!req.body.play);
  const who = clean(req.body.name, 30), duet = play ? '' : clean(req.body.duet, 30), key = play ? 0 : Math.max(-6, Math.min(6, parseInt(req.body.keyChange, 10) || 0));
  const note = a.dedications ? clean(req.body.note, 80) : '';
  let title = clean(req.body.title, 80), artist = clean(req.body.artist, 80), songId: number | null = null;
  if (!who) throw new Problem(400, play ? 'Tell us who is asking.' : 'Tell us the name to call out.');
  if (req.body.songId) {
    const s = await one('select * from songs where id = $1 and account_id = $2 and enabled', [parseInt(req.body.songId, 10) || 0, a.id]);
    if (s) { songId = s.id; title = s.title; artist = s.artist; }
  }
  if (!title) throw new Problem(400, 'Tell us which song.');
  if (rude(who) || rude(duet) || rudeTitle(title) || rude(note)) throw new Problem(400, 'Try different wording.');
  const out = await inTurn(a.id, async () => {
    let me = await one('select * from singers where night_id = $1 and token = $2', [night.id, token]);
    if (!me) me = await one('insert into singers (night_id, token, name) values ($1, $2, $3) returning *', [night.id, token, who]);
    else if (me.name !== who) await q('update singers set name = $1 where id = $2', [who, me.id]);
    if (me.blocked) throw new Problem(403, 'Requests from this phone are switched off tonight.');
    // the in-the-room check: the first request from a phone needs tonight's code, which is on the screen and the host's desk
    if (a.room_check && night.code && !me.inroom) {
      const given = String(req.body.code || '').replace(/\D/g, '');
      if (!given) throw new Problem(428, `Type the 3-digit code from the screen, or ask ${a.host || a.name} for it.`);
      limit('code:' + req.ip, 60, 600e3); limit('code:' + token, 8, 600e3);
      if (given !== night.code) throw new Problem(428, 'That is not tonight’s code. It is on the screen.');
      await q('update singers set inroom = true where id = $1', [me.id]);
    }
    const live = await one("select count(*)::int as n from requests where night_id = $1 and singer_id = $2 and status in ('pending', 'queued', 'singing')", [night.id, me.id]);
    if (live.n >= a.max_live) throw new Problem(409, `You already have ${live.n} in. Wait for one to be ${play ? 'played' : 'sung'}.`);
    // enough singers to reach the finish: nobody new is let in, unless the host has chosen to let more in
    if (capacity(a, night, await liveCount(night.id)).full) throw new Problem(409, a.msg_full);
    // a flood of junk cannot bury the desk: past this many unanswered requests, new ones wait
    if ((await one("select count(*)::int as n from requests where night_id = $1 and status = 'pending'", [night.id])).n >= 150) throw new Problem(429, 'The host has a lot of requests to get through. Try again in a few minutes.');
    const r = await one('insert into requests (night_id, singer_id, who, title, artist, song_id, duet, key_change, note, play) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning *', [night.id, me.id, who, title, artist, songId, duet, key, note, play]);
    await q('update nights set total = total + 1 where id = $1', [night.id]);
    if (a.auto_accept && songId) await accept(a, night, r);
    return r;
  });
  changed(a.id);
  res.json({ ok: true, id: out.id });
}));

pub.post('/api/p/:slug/requests/:id/cancel', wrap(async (req, res) => {
  const { a, night } = await find(req.params.slug), token = singerToken(req);
  if (!night) throw new Problem(409, 'The night has ended.');
  await inTurn(a.id, async () => {
    const r = await one("select r.* from requests r join singers s on s.id = r.singer_id where r.id = $1 and r.night_id = $2 and s.token = $3 and r.status in ('pending', 'queued')", [parseInt(req.params.id, 10) || 0, night.id, token]);
    if (!r) throw new Problem(404, 'That request cannot be cancelled.');
    await q("update requests set status = 'cancelled', decided_at = now() where id = $1", [r.id]);
  });
  changed(a.id);
  res.json({ ok: true });
}));

pub.get('/api/p/:slug/events', wrap(async (req, res) => { const { a } = await find(req.params.slug); listen(a.id, req, res); }));

/* ---------- sign-in and sign-up ---------- */
pub.post('/api/auth/request', wrap(async (req, res) => {
  const email = clean(req.body.email, 200).toLowerCase();
  if (!isEmail(email)) throw new Problem(400, 'That does not look like an email address.');
  limit('login:' + req.ip, 10, 600e3); limit('login:' + email, 5, 600e3);
  let user = await one('select * from users where email = $1', [email]);
  if (!user && adminEmails().includes(email)) user = await one('insert into users (email, is_admin) values ($1, true) returning *', [email]);
  let devLink: string | undefined;
  if (user) { const link = await sendSignInLink(user); if (devLinks()) devLink = link; }
  // Same answer whether or not the address is known, so nobody can use this to check who has an account.
  res.json({ ok: true, devLink });
}));

/* Links from before the change, and anything that opens one to inspect it: nothing is signed in here.
   The page at /login finishes the job when a person is really there. */
pub.get('/api/auth/verify', wrap(async (req, res) => {
  const t = String(req.query.token || '');
  res.redirect(/^[A-Za-z0-9_-]{20,100}$/.test(t) ? `/login#t=${t}` : '/login?expired=1');
}));
/* The sign-in page sends the token from the link here. It works once. */
pub.post('/api/auth/complete', wrap(async (req, res) => {
  limit('complete:' + req.ip, 40, 600e3);
  const token = typeof req.body.token === 'string' && req.body.token.length <= 100 ? req.body.token : '';
  const t = token ? await one('update login_tokens set used_at = now() where token_hash = $1 and used_at is null and expires_at > now() returning user_id', [sha(token)]) : null;
  if (!t) throw new Problem(400, 'That link has expired or was already used. Ask for a new one.');
  await startSession(res, t.user_id);
  const u = await one('select account_id from users where id = $1', [t.user_id]);
  res.json({ ok: true, to: u.account_id ? '/portal' : '/admin' });
}));

pub.post('/api/auth/signout', wrap(async (req, res) => { await endSession(req, res); res.json({ ok: true }); }));
pub.get('/api/auth/me', wrap(async (req, res) => { const u = await whoIs(req); res.json({ user: u ? { email: u.email, admin: u.admin, acting: u.acting, hasAccount: !!u.accountId } : null }); }));

pub.post('/api/signup', wrap(async (req, res) => {
  const email = clean(req.body.email, 200).toLowerCase(), name = clean(req.body.name, 40), town = clean(req.body.town, 30);
  const kind = req.body.kind === 'pub' ? 'pub' : 'presenter', host = clean(req.body.host, 30) || (kind === 'pub' ? 'the DJ' : name);
  if (!isEmail(email)) throw new Problem(400, 'That does not look like an email address.');
  if (name.length < 2) throw new Problem(400, kind === 'pub' ? 'What is the pub called?' : 'What is your show called?');
  if (rude(name)) throw new Problem(400, 'Try a different name.');
  if (process.env.SIGNUPS === 'closed') throw new Problem(403, 'Sign-ups are not open yet. Email hello@yerup.co.uk and we will set you up.');
  limit('signup:' + req.ip, 6, 3600e3);
  let user = await one('select * from users where email = $1', [email]);
  if (!user) {
    const slug = await freeSlug(name);
    const referrer = req.body.ref ? await one('select id from accounts where slug = $1', [clean(req.body.ref, 60).toLowerCase()]) : null;
    // With Stripe connected the free month starts at checkout, where the card is taken. Without it, it starts now.
    const a = billingOn()
      ? await one("insert into accounts (kind, name, host, town, slug, early_bird) values ($1, $2, $3, $4, $5, $6) returning *", [kind, name, host, town, slug, earlyBird()])
      : await one("insert into accounts (kind, name, host, town, slug, early_bird, status, trial_ends_at) values ($1, $2, $3, $4, $5, $6, 'trial', now() + interval '30 days') returning *", [kind, name, host, town, slug, earlyBird()]);
    if (billingOn() && req.body.plan === 'pro') await q("update accounts set want_plan = 'pro' where id = $1", [a.id]);
    if (referrer) await q('update accounts set referred_by = $1 where id = $2', [referrer.id, a.id]);
    user = await one('insert into users (account_id, email, is_admin) values ($1, $2, $3) returning *', [a.id, email, adminEmails().includes(email)]);
  }
  const link = await sendSignInLink(user);
  res.json({ ok: true, devLink: devLinks() ? link : undefined });
}));
