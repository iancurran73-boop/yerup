// The subscriber's portal: live desk, song list, gigs, settings. Every route checks the signed-in account.
import { Router } from 'express';
import crypto from 'node:crypto';
import { q, one } from './db';
import { drawEntries, tellWinner, rude, songKey, MODES, listPlay, nowPlaying, tellPlayed, tellMissed, APP_URL, PRICE, MATS, matsOn, isEmail, sendMail, adminEmails, Problem, wrap, clean, guard, standing, billingOn, proOn, openNight, endNight, listFor, turns, sungCounts, topSongs, topArtists, trends, venuesCounted, PERIODS, capacity, liveCount, showTimes, clock, accept, changed, listen, inTurn } from './core';

export const portal = Router();
portal.use('/api/portal', guard('user'));
const acct = async (req: any) => { const a = await one('select * from accounts where id = $1', [req.user.accountId]); if (!a) throw new Problem(404, 'Account not found.'); return a; };
const id = (v: any) => parseInt(v, 10) || 0;

portal.get('/api/portal/me', wrap(async (req: any, res) => {
  const a = await acct(req), night = await openNight(a.id);
  const songs = await one('select count(*)::int as n, count(*) filter (where enabled)::int as live from songs where account_id = $1', [a.id]);
  const lastImport = await one('select source, format, files, kept, created_at from imports where account_id = $1 order by id desc limit 1', [a.id]);
  const gigs = await q('select * from gigs where account_id = $1 order by id', [a.id]);
  const { stripe_customer, stripe_subscription, race: _race, boxes: _boxes, ...safe } = a;   // the games hold what has been drawn, so they have their own routes
  const orders = await q('select id, item, qty, amount, created_at, sent_at from orders where account_id = $1 order by id desc limit 10', [a.id]);
  const refs = await one('select count(*)::int as n, count(referral_rewarded_at)::int as paid from accounts where referred_by = $1', [a.id]);
  res.json({ user: { email: req.user.email, admin: req.user.admin, acting: req.user.acting, owner: req.user.owner }, account: safe, standing: standing(a), billingOn: billingOn(), proOn: proOn(), hasCard: !!stripe_subscription, price: PRICE, mats: matsOn() ? MATS : null, orders, referral: { link: `${APP_URL}/signup?ref=${a.slug}`, signedUp: refs.n, rewarded: refs.paid, freeMonths: a.free_months }, userId: req.user.id, night, songs, lastImport, gigs, url: `${APP_URL}/${a.slug}` });
}));

portal.get('/api/portal/events', wrap(async (req: any, res) => listen(req.user.accountId, req, res)));

/* ---------- the night ---------- */
portal.post('/api/portal/night/open', wrap(async (req: any, res) => {
  const a = await acct(req);
  if (!standing(a).ok) throw new Problem(402, 'Sort out billing first, then open requests.');
  let night = await openNight(a.id);
  if (!night) {
    const gig = req.body.gigId ? await one('select * from gigs where id = $1 and account_id = $2', [id(req.body.gigId), a.id]) : null;
    const venue = gig ? gig.venue : a.kind === 'pub' ? a.name : clean(req.body.venue, 40), town = gig ? gig.town : a.kind === 'pub' ? a.town : clean(req.body.town, 30);
    const t = showTimes(req.body.starts, req.body.ends);
    const practice = !!req.body.practice, mode = MODES.includes(req.body.mode) ? req.body.mode : 'karaoke';
    night = await one(`insert into nights (account_id, venue, town, until, starts_at, ends_at, practice, mode, code) values ($1, $2, $3, $4, $5, $6, $7, $8, '${crypto.randomInt(100, 1000)}') returning *`,
      [a.id, practice ? 'Practice night' : venue, practice ? '' : town, t.ends ? clock(t.ends) : gig ? gig.ends : clean(req.body.until, 12), t.ends ? t.starts || new Date() : null, t.ends, practice, mode]);
    await q('update accounts set last_active_at = now() where id = $1', [a.id]);
  }
  changed(a.id); res.json({ night });
}));
portal.post('/api/portal/night/pause', wrap(async (req: any, res) => {
  const a = await acct(req), night = await openNight(a.id); if (!night) throw new Problem(409, 'No night is open.');
  await q('update nights set paused = $1 where id = $2', [!!req.body.paused, night.id]); changed(a.id); res.json({ ok: true });
}));
/* Let more singers in after the list has filled, or go back to closing it when it is full. */
portal.post('/api/portal/night/more', wrap(async (req: any, res) => {
  const a = await acct(req), night = await openNight(a.id); if (!night) throw new Problem(409, 'Requests are not open.');
  await q('update nights set more = $1 where id = $2', [!!req.body.more, night.id]); changed(a.id); res.json({ ok: true });
}));
portal.post('/api/portal/night/end', wrap(async (req: any, res) => {
  const a = await acct(req), night = await openNight(a.id); if (night) await inTurn(a.id, () => endNight(night)); res.json({ ok: true });
}));

portal.get('/api/portal/desk', wrap(async (req: any, res) => {
  const a = await acct(req), night = await openNight(a.id);
  if (!night) return res.json({ night: null, pending: [], queue: [] });
  const pending = await q("select id, singer_id, who, title, artist, duet, key_change, song_id, note, created_at, play from requests where night_id = $1 and status = 'pending' order by id", [night.id]);
  const queue = await listFor(night.id), t = turns(queue, await sungCounts(night.id)), plays = await listPlay(night.id), on = await nowPlaying(night.id);
  // The same song twice in one night: say so on the request, and let the host decide.
  const sung = await q("select who, title, play from requests where night_id = $1 and status = 'done'", [night.id]);
  const same = (r: any) => {
    const k = songKey(r.title); if (!k) return '';
    const inList = [...queue, ...plays].find((x) => songKey(x.title) === k); if (inList) return inList.who === r.who ? 'Already in the list from them' : `${inList.who} has this in the list`;
    const done = sung.find((x) => songKey(x.title) === k); if (done) return done.play ? `Already played tonight for ${done.who}` : `Already sung tonight by ${done.who}`;
    const before = pending.find((x) => x.id < r.id && songKey(x.title) === k); return before ? `${before.who} asked for this too` : '';
  };
  const { undo: u, draw: dr, ...nightOut } = night;
  const entries = a.draw_on ? await drawEntries(night, a) : [], past: string[] = dr?.past || [], out = a.draw_once ? past : [];
  res.json({
    night: nightOut, capacity: capacity(a, night, await liveCount(night.id)),
    undo: u && Date.now() - Number(u.at) < UNDO_MS ? { label: u.label, secs: Math.ceil((UNDO_MS - (Date.now() - Number(u.at))) / 1000) } : null,
    pending: pending.map((r) => ({ id: r.id, singerId: r.singer_id, who: r.who, title: r.title, artist: r.artist, duet: r.duet, keyChange: r.key_change, onList: !!r.song_id, note: r.note, at: r.created_at, same: same(r), play: r.play })),
    roomCode: a.room_check && night ? night.code : '',
    draw: a.draw_on ? { prize: a.draw_prize, entries: entries.length, people: new Set(entries.map((e) => e.k)).size, left: new Set(entries.filter((e) => !out.includes(e.k)).map((e) => e.k)).size, winner: dr?.who || '', drawn: past.length } : null,
    plays: plays.map((r) => ({ id: r.id, who: r.who, title: r.title, artist: r.artist, note: r.note })),
    playing: on ? { title: on.title, artist: on.artist, who: on.who, note: on.note } : null,
    queue: queue.map((r, i) => ({ id: r.id, who: r.who, title: r.title, artist: r.artist, duet: r.duet, keyChange: r.key_change, note: r.note, singing: r.status === 'singing', turn: t[i], misses: r.misses || 0 })),
  });
}));

/* Every change to the list runs one at a time for the account. */
async function act(req: any, fn: (a: any, night: any) => Promise<any>) {
  const a = await acct(req);
  const out = await inTurn(a.id, async () => { const night = await openNight(a.id); if (!night) throw new Problem(409, 'No night is open.'); return fn(a, night); });
  changed(a.id); return out;
}
/* One step back. Before a call that cannot be seen coming (next singer, remove, decline) the rows it touches are kept for a minute. */
const UNDO_MS = 60000;
async function keep(night: any, label: string, ids: number[], declined = 0) {
  const rows = ids.length ? await q('select id, status, why, ord, decided_at, misses from requests where id = any($1::int[])', [ids]) : [];
  await q('update nights set undo = $1 where id = $2', [JSON.stringify({ label, at: Date.now(), rows, declined }), night.id]);
}
portal.post('/api/portal/undo', wrap(async (req: any, res) => {
  const label = await act(req, async (a, n) => {
    const u = n.undo; if (!u || Date.now() - Number(u.at) >= UNDO_MS) throw new Problem(409, 'There is nothing to undo now.');
    for (const r of u.rows || []) await q('update requests set status = $1, why = $2, ord = $3, decided_at = $4, misses = $7 where id = $5 and night_id = $6', [r.status, r.why, r.ord, r.decided_at, r.id, n.id, r.misses || 0]);
    if (u.declined) await q('update nights set declined = greatest(0, declined - $1) where id = $2', [u.declined, n.id]);
    await q('update nights set undo = null where id = $1', [n.id]);
    return u.label;
  });
  res.json({ ok: true, label });
}));
/* A pretend singer for a practice night, so the host can try the desk before a real crowd. */
const PRETEND: [string, string, string][] = [['Dani', 'Valerie', 'Amy Winehouse'], ['Priya', 'Dancing Queen', 'ABBA'], ['Callum', 'Wonderwall', 'Oasis'], ['Aisha', 'Rolling in the Deep', 'Adele'], ['Gaz', 'Mr Brightside', 'The Killers'], ['Mel', 'Sex on Fire', 'Kings of Leon'], ['Owen', 'Dakota', 'Stereophonics'], ['Nat', 'I Will Survive', 'Gloria Gaynor'], ['Hassan', 'Angels', 'Robbie Williams'], ['Chloe', '9 to 5', 'Dolly Parton'], ['Sofia', 'Valerie', 'Amy Winehouse'], ['Liam', 'Sweet Caroline', 'Neil Diamond']];
portal.post('/api/portal/practice/request', wrap(async (req: any, res) => {
  await act(req, async (a, n) => {
    if (!n.practice) throw new Problem(409, 'Pretend singers are only for a practice night.');
    const made = (await one('select count(*)::int as n from requests where night_id = $1', [n.id])).n;
    if (made >= 60) throw new Problem(409, 'That is plenty for a practice. End it and open a real night when you are ready.');
    const p = PRETEND[made % PRETEND.length];
    await q('insert into requests (night_id, who, title, artist, play) values ($1, $2, $3, $4, $5)', [n.id, p[0], p[1], p[2], n.mode === 'disco' || (n.mode === 'mixed' && made % 2 === 1)]);
    await q('update nights set total = total + 1 where id = $1', [n.id]);
  });
  res.json({ ok: true });
}));
const mine = async (night: any, rid: any, statuses: string[]) => {
  const r = await one('select * from requests where id = $1 and night_id = $2', [id(rid), night.id]);
  if (!r || !statuses.includes(r.status)) throw new Problem(404, 'That request has already been dealt with.');
  return r;
};
portal.post('/api/portal/requests/:id/accept', wrap(async (req: any, res) => { await act(req, async (a, n) => accept(a, n, await mine(n, req.params.id, ['pending']))); res.json({ ok: true }); }));
portal.post('/api/portal/requests/:id/decline', wrap(async (req: any, res) => {
  const why = ['none', 'tonight', 'dupe'].includes(req.body.why) ? req.body.why : 'none';
  await act(req, async (a, n) => { const r = await mine(n, req.params.id, ['pending']); await keep(n, `Declined ${r.who}`, [r.id], 1); await q("update requests set status = 'declined', why = $1, decided_at = now() where id = $2", [why, r.id]); await q('update nights set declined = declined + 1 where id = $1', [n.id]);
    if (why === 'none' && !n.practice) await q(`insert into wanted (account_id, title, artist, k) values ($1, $2, $3, $4)
      on conflict (account_id, k) do update set asks = wanted.asks + 1, last_asked = now()`, [a.id, r.title, r.artist, (r.title + '|' + r.artist).toLowerCase().replace(/\s+/g, ' ').trim()]);
  });
  res.json({ ok: true });
}));
portal.post('/api/portal/requests/:id/remove', wrap(async (req: any, res) => {
  await act(req, async (a, n) => {
    const r = await mine(n, req.params.id, ['queued', 'singing']);
    const after = r.status === 'singing' ? (await listFor(n.id)).find((x) => x.id !== r.id) : null;
    await keep(n, `Took ${r.who} off the list`, [r.id, ...(after ? [after.id] : [])]);
    await q("update requests set status = 'removed', decided_at = now() where id = $1", [r.id]);
    if (after) await q("update requests set status = 'singing' where id = $1", [after.id]);
  });
  res.json({ ok: true });
}));
/* The free prize draw. Every song is one entry; one is picked by the server's secure random number, from people who have not already won tonight. */
portal.post('/api/portal/draw', wrap(async (req: any, res) => {
  const a = await acct(req); let won: any = null;
  if (!a.draw_on) throw new Problem(409, 'Switch the prize draw on under Settings first.');
  await act(req, async (_a, n) => {
    const past: string[] = n.draw?.past || [], pool = (await drawEntries(n, a)).filter((e) => !a.draw_once || !past.includes(e.k));
    if (!pool.length) throw new Problem(409, past.length ? 'Everyone in the draw has already won tonight.' : n.mode === 'disco' ? 'No requests have been played yet, so there is nobody to draw.' : 'Nobody has sung yet, so there is nobody to draw.');
    won = pool[crypto.randomInt(pool.length)];
    await q('update nights set draw = $1 where id = $2', [JSON.stringify({ who: won.who, singerId: won.singer_id, at: Date.now(), past: [...past, won.k] }), n.id]);
  });
  if (won) tellWinner(a.id, won.singer_id, a.draw_prize).catch(() => {});
  res.json({ ok: true, winner: won.who });
}));
/* Disco requests: the DJ marks one as playing, in any order. The guest's phone flips to NOW. */
portal.post('/api/portal/requests/:id/played', wrap(async (req: any, res) => {
  let told: any = null;
  const a = await acct(req);
  await act(req, async (_a, n) => {
    const r = await mine(n, req.params.id, ['queued']); if (!r.play) throw new Problem(409, 'That one is in the singer list. Call them up instead.');
    await keep(n, `Marked ${r.title} as playing`, [r.id]);
    await q("update requests set status = 'done', decided_at = now() where id = $1", [r.id]); told = r;
  });
  if (told) tellPlayed(a.id, told).catch(() => {});
  res.json({ ok: true });
}));
portal.post('/api/portal/requests/:id/move', wrap(async (req: any, res) => {
  await act(req, async (a, n) => {
    const r = await mine(n, req.params.id, ['queued']); if (r.play) return; const waiting = (await listFor(n.id)).filter((x) => x.status === 'queued');
    const i = waiting.findIndex((x) => x.id === r.id), other = waiting[i + (req.body.dir < 0 ? -1 : 1)];
    if (!other) return;
    await q('update requests set ord = $1 where id = $2', [other.ord, r.id]); await q('update requests set ord = $1 where id = $2', [r.ord, other.id]);
  });
  res.json({ ok: true });
}));
portal.post('/api/portal/next', wrap(async (req: any, res) => {
  await act(req, async (a, n) => {
    const queue = await listFor(n.id);
    if (queue.length) await keep(n, queue[0].status === 'singing' ? `Called time on ${queue[0].who}` : `Called ${queue[0].who} up`, queue.slice(0, 2).map((x) => x.id));
    if (queue[0]?.status === 'singing') { await q("update requests set status = 'done', decided_at = now() where id = $1", [queue[0].id]); queue.shift(); }
    if (queue[0]) await q("update requests set status = 'singing' where id = $1", [queue[0].id]);
  });
  res.json({ ok: true });
}));
/* A no-show: the singer was called and is not there. The first time they drop two places and are told; the second time they come off the list. */
portal.post('/api/portal/requests/:id/noshow', wrap(async (req: any, res) => {
  let out = { dropped: false, who: '' }, tell: any = null;
  const a = await acct(req);
  await act(req, async (_a, n) => {
    const r = await mine(n, req.params.id, ['singing']), waiting = (await listFor(n.id)).filter((x) => x.id !== r.id);
    out.who = r.who;
    await keep(n, `Marked ${r.who} as a no-show`, [r.id, ...waiting.map((x) => x.id)]);
    if (r.misses >= 1) { await q("update requests set status = 'removed', why = 'noshow', decided_at = now() where id = $1", [r.id]); out.dropped = true; }
    else {
      const order = [...waiting.slice(0, 2), r, ...waiting.slice(2)], ords = [r, ...waiting].map((x) => Number(x.ord)).sort((x, y) => x - y);
      for (let i = 0; i < order.length; i++) await q("update requests set ord = $1 where id = $2", [ords[i], order[i].id]);
      await q("update requests set status = 'queued', misses = misses + 1, nudged = '' where id = $1", [r.id]); tell = r;
    }
    if (waiting[0]) await q("update requests set status = 'singing' where id = $1", [waiting[0].id]);
  });
  if (tell) tellMissed(a, tell).catch(() => {});
  res.json({ ok: true, ...out });
}));
/* A walk-up: someone without a phone, added by the host. */
portal.post('/api/portal/requests', wrap(async (req: any, res) => {
  const who = clean(req.body.who, 30), title = clean(req.body.title, 80);
  if (!who || !title) throw new Problem(400, 'A name and a song are needed.');
  await act(req, async (a, n) => {
    const play = n.mode === 'disco' || (n.mode === 'mixed' && !!req.body.play);
    const r = await one('insert into requests (night_id, who, title, artist, duet, key_change, play) values ($1, $2, $3, $4, $5, $6, $7) returning *', [n.id, who, title, clean(req.body.artist, 80), play ? '' : clean(req.body.duet, 30), play ? 0 : Math.max(-6, Math.min(6, parseInt(req.body.keyChange, 10) || 0)), play]);
    await q('update nights set total = total + 1 where id = $1', [n.id]);
    await accept(a, n, r);
  });
  res.json({ ok: true });
}));
portal.post('/api/portal/singers/:id/block', wrap(async (req: any, res) => {
  await act(req, async (a, n) => {
    const s = await one('select * from singers where id = $1 and night_id = $2', [id(req.params.id), n.id]); if (!s) throw new Problem(404, 'Singer not found.');
    await q('update singers set blocked = true where id = $1', [s.id]);
    await q("update requests set status = 'declined', why = 'tonight', decided_at = now() where singer_id = $1 and status = 'pending'", [s.id]);
  });
  res.json({ ok: true });
}));

/* ---------- song list ---------- */
portal.get('/api/portal/songs', wrap(async (req: any, res) => {
  const term = clean(req.query.q, 60).toLowerCase().replace(/[%_\\]/g, ' ').trim(), a = req.user.accountId;
  const rows = term
    ? await q("select id, title, artist, enabled from songs where account_id = $1 and lower(title || ' ' || artist) like $2 order by title limit 150", [a, `%${term}%`])
    : await q('select id, title, artist, enabled from songs where account_id = $1 order by title limit 150', [a]);
  res.json({ rows });
}));
portal.patch('/api/portal/songs/:id', wrap(async (req: any, res) => {
  await q('update songs set enabled = $1 where id = $2 and account_id = $3', [!!req.body.enabled, id(req.params.id), req.user.accountId]); changed(req.user.accountId); res.json({ ok: true });
}));
portal.delete('/api/portal/songs', wrap(async (req: any, res) => { await q('delete from songs where account_id = $1', [req.user.accountId]); changed(req.user.accountId); res.json({ ok: true }); }));
/* The browser reads the file and sends titles and artists in batches. Audio never leaves the laptop. */
portal.post('/api/portal/songs/import', wrap(async (req: any, res) => {
  const a = req.user.accountId, songs: any[] = Array.isArray(req.body.songs) ? req.body.songs.slice(0, 2000) : [];
  const rows = songs.map((s) => [clean(s?.[0], 120), clean(s?.[1], 120)]).filter((s) => s[0]);
  if (req.body.first && req.body.mode === 'replace') await q('delete from songs where account_id = $1', [a]);
  const have = await one('select count(*)::int as n from songs where account_id = $1', [a]);
  if (have.n + rows.length > 150000) throw new Problem(413, 'That is more than 150,000 songs. Import your karaoke folder only.');
  if (rows.length) {
    await q(`insert into songs (account_id, title, artist)
      select $1, x.t, x.a from (select e->>0 as t, e->>1 as a from jsonb_array_elements($2::jsonb) e) x
      where not exists (select 1 from songs s where s.account_id = $1 and lower(s.title) = lower(x.t) and lower(s.artist) = lower(x.a))`, [a, JSON.stringify(rows)]);
  }
  let total = have.n;
  if (req.body.last) {
    total = (await one('select count(*)::int as n from songs where account_id = $1', [a])).n;
    await q('insert into imports (account_id, source, format, files, kept) values ($1, $2, $3, $4, $5)', [a, clean(req.body.source, 120), clean(req.body.format, 40), id(req.body.files), total]);
    changed(a);
  }
  res.json({ ok: true, total });
}));

/* ---------- gigs and settings ---------- */
portal.post('/api/portal/gigs', wrap(async (req: any, res) => {
  const venue = clean(req.body.venue, 40), day = clean(req.body.day, 3); if (!venue) throw new Problem(400, 'Which venue?');
  if (!['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].includes(day)) throw new Problem(400, 'Pick a day.');
  const g = await one('insert into gigs (account_id, day, venue, town, starts, ends) values ($1, $2, $3, $4, $5, $6) returning *', [req.user.accountId, day, venue, clean(req.body.town, 30), clean(req.body.starts, 12) || '8pm', clean(req.body.ends, 12) || '11pm']);
  res.json({ gig: g });
}));
portal.delete('/api/portal/gigs/:id', wrap(async (req: any, res) => { await q('delete from gigs where id = $1 and account_id = $2', [id(req.params.id), req.user.accountId]); res.json({ ok: true }); }));
portal.patch('/api/portal/settings', wrap(async (req: any, res) => {
  const a = await acct(req), b = req.body, set: Record<string, any> = {};
  if ('maxLive' in b) set.max_live = Math.max(1, Math.min(5, id(b.maxLive)));
  if ('autoAccept' in b) set.auto_accept = !!b.autoAccept;
  if ('fair' in b) set.fair = !!b.fair;
  if ('dedications' in b) set.dedications = !!b.dedications;
  if ('drawOn' in b) set.draw_on = !!b.drawOn;
  if ('roomCheck' in b) set.room_check = !!b.roomCheck;
  if ('drawPer' in b) set.draw_per = b.drawPer === 'person' ? 'person' : 'song';
  if ('drawCap' in b) set.draw_cap = Math.max(0, Math.min(10, id(b.drawCap)));
  if ('drawShow' in b) set.draw_show = !!b.drawShow;
  if ('drawOnce' in b) set.draw_once = !!b.drawOnce;
  if ('drawPlays' in b) set.draw_plays = !!b.drawPlays;
  if ('drawWhen' in b) { const w = clean(b.drawWhen, 30); if (rude(w)) throw new Problem(400, 'Try different wording for the draw time.'); set.draw_when = w; }
  if ('drawPrize' in b) { const p = clean(b.drawPrize, 60); if (rude(p)) throw new Problem(400, 'Try different wording for the prize.'); set.draw_prize = p; }
  if ('sharing' in b) set.sharing = !!b.sharing;
  if ('mascot' in b) set.mascot = /^[a-z]{1,20}$/.test(String(b.mascot)) ? String(b.mascot) : '';
  if ('autoFull' in b) set.auto_full = !!b.autoFull;
  if ('songMins' in b) set.song_mins = Math.max(2, Math.min(10, id(b.songMins) || 4));
  if ('bufferMins' in b) set.buffer_mins = Math.max(0, Math.min(30, id(b.bufferMins)));
  if ('msgFull' in b) set.msg_full = clean(b.msgFull, 160) || a.msg_full;
  if ('msgYes' in b) set.msg_yes = clean(b.msgYes, 120) || a.msg_yes;
  if ('msgNo' in b) set.msg_no = clean(b.msgNo, 160) || a.msg_no;
  if ('host' in b) set.host = clean(b.host, 30) || a.host;
  if ('town' in b) set.town = clean(b.town, 30);
  if ('colour' in b && /^#[0-9a-fA-F]{6}$/.test(b.colour)) set.colour = b.colour;
  if (b.poster && typeof b.poster === 'object') set.poster = JSON.stringify(tidyPoster(b.poster, a.poster));
  const keys = Object.keys(set);
  if (keys.length) await q(`update accounts set ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`, [a.id, ...keys.map((k) => set[k])]);
  changed(a.id); res.json({ ok: true });
}));

/* ---------- past nights ---------- */
portal.get('/api/portal/nights', wrap(async (req: any, res) => {
  const a = await acct(req);
  res.json({ nights: await q('select id, venue, town, opened_at, ended_at, report from nights where account_id = $1 and ended_at is not null order by id desc limit 30', [a.id]) });
}));

/* ---------- trends: singer numbers, and the ten most asked-for songs and artists ---------- */
/* "All of Yer Up" is only given once three accounts have nights in the period, so no single venue's requests are on show. */
portal.get('/api/portal/trends', wrap(async (req: any, res) => {
  const a = await acct(req), out: any = { mine: await trends(a.id), all: {} };
  // Across venues, a song or artist is only listed once two or more accounts have had it asked for, so one account cannot fill the list.
  for (const [name, days] of PERIODS) out.all[name] = (await venuesCounted(days)) >= 3 ? { songs: await topSongs({ days, shared: true }), artists: await topArtists({ days, shared: true }) } : null;
  res.json(out);
}));

/* ---------- songs people asked for that the host did not have ---------- */
portal.get('/api/portal/wanted', wrap(async (req: any, res) => {
  const a = await acct(req);
  res.json({ wanted: await q('select id, title, artist, asks, last_asked from wanted where account_id = $1 order by asks desc, last_asked desc limit 100', [a.id]) });
}));
portal.delete('/api/portal/wanted/:id', wrap(async (req: any, res) => {
  const a = await acct(req); await q('delete from wanted where id = $1 and account_id = $2', [id(req.params.id), a.id]); res.json({ ok: true });
}));

/* ---------- who can sign in to this account ---------- */
portal.get('/api/portal/people', wrap(async (req: any, res) => {
  const a = await acct(req);
  res.json({ people: (await q('select id, email, created_at from users where account_id = $1 order by id', [a.id])).map((u, i) => ({ ...u, you: u.id === req.user.id, owner: i === 0 })) });
}));
portal.post('/api/portal/people', wrap(async (req: any, res) => {
  const a = await acct(req), email = clean(req.body.email, 200).toLowerCase();
  if (!req.user.owner) throw new Problem(403, req.user.acting ? 'Sign in as the account owner to add people.' : 'Only the account owner can add people.');
  if (!isEmail(email)) throw new Problem(400, 'That does not look like an email address.');
  if ((await one('select count(*)::int as n from users where account_id = $1', [a.id])).n >= 10) throw new Problem(409, 'Ten people can share an account. Remove someone first.');
  if (await one('select 1 from users where email = $1', [email])) throw new Problem(409, 'That email address already has a Yer Up sign-in.');
  await q('insert into users (account_id, email, is_admin) values ($1, $2, $3)', [a.id, email, adminEmails().includes(email)]);
  sendMail(email, `You have been added to ${a.name} on Yer Up`, `${req.user.email} has added you to ${a.name} on Yer Up, the song request page for karaoke and DJ nights.\n\nTo sign in, go to ${APP_URL}/login and enter this email address. We will send you a sign-in link. There is no password.`).catch(() => {});
  res.json({ ok: true });
}));
portal.delete('/api/portal/people/:id', wrap(async (req: any, res) => {
  const a = await acct(req), uid = id(req.params.id);
  if (!req.user.owner && !req.user.admin) throw new Problem(403, 'Only the account owner can remove people.');
  if (uid === req.user.id) throw new Problem(400, 'You cannot remove yourself.');
  const first = await one('select min(id) as id from users where account_id = $1', [a.id]);
  if (uid === first?.id) throw new Problem(400, 'The account owner cannot be removed.');
  await q('delete from users where id = $1 and account_id = $2', [uid, a.id]);   // their sessions go with them
  res.json({ ok: true });
}));

/* The printed QR poster. Only these values are kept, so nothing unexpected can be stored or printed. */
export function tidyPoster(p: any, old: any = {}) {
  const hex = (v: any, d: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
  return {
    kicker: clean(p.kicker ?? old.kicker ?? '', 24),
    headline: clean(p.headline ?? old.headline ?? '', 28),
    message: clean(p.message ?? old.message ?? '', 90),
    venue: clean(p.venue ?? old.venue ?? '', 40),
    colour: hex(p.colour, hex(old.colour, '')),
    layout: ['poster', 'cards', 'mats'].includes(p.layout) ? p.layout : (old.layout || 'poster'),
    showUrl: 'showUrl' in p ? !!p.showUrl : old.showUrl !== false,
  };
}
