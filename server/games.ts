// Gameshow mode, the other games: bingo (UK 90-ball), the wheel, the numbers draw and higher or lower with playing cards.
// The Last Box and the horse race have files of their own: boxes.ts and race.ts.
// The host runs every game from the desk. Yer Up never sells tickets or spins and never takes or pays out money.
import { Router } from 'express';
import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { UPLOADS, looksLike } from './admin';
import { q, one } from './db';
import { runnersForPhone } from './race';
import { Problem, wrap, guard, clean, rude, standing, changed, inTurn, rand } from './core';

export const GAMES = ['quiz', 'bingo', 'tunes', 'wheel', 'draw', 'cards', 'boxes', 'race'];
const int = (v: any, lo: number, hi: number, d: number) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const shuffled = (n: number) => { const a = Array.from({ length: n }, (_, i) => i + 1); for (let i = n - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- UK bingo tickets ----------
   A strip is six tickets that hold every number from 1 to 90 once. Each ticket is three rows of nine squares with five numbers in a row,
   and the columns run 1-9, 10-19 and so on to 80-90. Tickets are worked out from the game's seed and the strip's number,
   so the same ticket can be printed today and checked later without storing it. */
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const RANGE = [[1, 9], [10, 19], [20, 29], [30, 39], [40, 49], [50, 59], [60, 69], [70, 79], [80, 90]];
export function strip(seed: number, n: number): number[][][] {
  const r = rng(Math.imul(seed, 1000003) + n * 7919), mix = <T>(xs: T[]) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // how many numbers each ticket takes from each column: one each, then the spare ones dealt so that every ticket ends on fifteen
  const counts = Array.from({ length: 6 }, () => Array(9).fill(1)), need = Array(6).fill(6);
  const cols = mix([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  cols.forEach((c, k) => {
    const spare = RANGE[c][1] - RANGE[c][0] + 1 - 6, left = 9 - k;
    const order = mix([0, 1, 2, 3, 4, 5]).sort((x, y) => (need[y] >= left ? 1 : 0) - (need[x] >= left ? 1 : 0) || need[y] - need[x]);
    for (const t of order.slice(0, spare)) { counts[t][c]++; need[t]--; }
  });
  const nums = RANGE.map(([lo, hi]) => mix(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)));
  return counts.map((cnt) => {
    const grid = Array.from({ length: 3 }, () => Array(9).fill(0)), filled = [0, 0, 0];
    for (const c of mix([0, 1, 2, 3, 4, 5, 6, 7, 8]).sort((x, y) => cnt[y] - cnt[x])) {
      const rows = mix([0, 1, 2]).sort((x, y) => filled[x] - filled[y]).slice(0, cnt[c]).sort((x, y) => x - y);
      const take = nums[c].splice(0, cnt[c]).sort((x, y) => x - y);
      rows.forEach((row, i) => { grid[row][c] = take[i]; filled[row]++; });
    }
    return grid;
  });
}
const ticketOf = (seed: number, id: string) => { const m = /^(\d{1,3})-([1-6])$/.exec(String(id).trim()); if (!m || +m[1] < 1 || +m[1] > 200) throw new Problem(400, 'A ticket number looks like 12-4.'); return strip(seed, +m[1])[+m[2] - 1]; };

const acct = async (req: any) => { const a = await one('select * from accounts where id = $1', [req.user.accountId]); if (!a) throw new Problem(404, 'Account not found.'); if (!a.pro) throw new Problem(403, 'Gameshow mode comes with Pro.'); return a; };
const showOf = (accountId: number) => one('select * from shows where account_id = $1', [accountId]);
const save = (accountId: number, kind: string, config: any, state: any) => q('insert into shows (account_id, kind, config, state) values ($1, $2, $3, $4) on conflict (account_id) do update set kind = excluded.kind, config = excluded.config, state = excluded.state, updated_at = now()', [accountId, kind, JSON.stringify(config), JSON.stringify(state)]);
const want = async (a: any, kind: string) => { const s = await showOf(a.id); if (!s || s.kind !== kind) throw new Problem(409, 'Set that game up first.'); return s; };

/* What the room may see. Numbers and results not yet called or drawn never leave the server. */
const SPIN_MS = 6000;   // the TV's wheel turns for 5.4 seconds, plus a moment for the message to reach it
const cardOf = (id: number) => ({ r: id % 13, s: Math.floor(id / 13) });   // r: 0 is a two, 12 is an ace (aces high); s: spades, hearts, diamonds, clubs
function view(s: any, a: any) {
  if (!s) return null;
  const c = s.config, st = s.state;
  if (s.kind === 'tunes') {   // the room is told how many songs have gone, and the names of those before the one playing now
    const gone = st.order.slice(0, Math.max(0, st.played - 1)).map((i: number) => c.songs[i]);
    return { kind: 'tunes', played: st.played, total: c.songs.length, playing: st.playing, title: c.title || '', reveal: !!c.reveal, gone: c.reveal ? gone.reverse() : [] };
  }
  if (s.kind === 'cards') return { kind: 'cards', n: c.n, cards: st.row.slice(0, st.shown).map(cardOf), over: st.over, swapped: st.swapped, last: st.last, title: c.title || '', back: c.back === 'logo' && a.card_logo ? a.card_logo : '', wantsLogo: c.back === 'logo', mascot: a.mascot || 'clack' };
  if (s.kind === 'bingo') return { kind: 'bingo', called: st.order.slice(0, st.called), playing: st.playing, title: c.title || '', own: !!c.own };
  if (s.kind === 'wheel') {   // wait: how long until the wheel on the TV has stopped, so that a phone does not give the result away
    const spun = st.spins[st.spins.length - 1];
    return { kind: 'wheel', items: c.items, spins: st.spins.length, last: spun ? spun.i : null, wait: spun ? Math.min(SPIN_MS, Math.max(0, SPIN_MS - (Date.now() - Date.parse(spun.at)))) : 0, title: c.title || '' };
  }
  return { kind: 'draw', pool: c.pool, count: c.count, shown: st.numbers.slice(0, st.shown), done: st.shown >= c.count, title: c.title || '', past: st.past || [] };
}

export const shows = Router();
shows.use('/api/portal/show', guard('user'));
const host = (fn: (a: any, req: any) => Promise<any>) => wrap(async (req: any, res) => { const a = await acct(req); const out = await inTurn(a.id, () => fn(a, req)); changed(a.id); res.json({ ok: true, ...(out || {}) }); });

shows.get('/api/portal/show', wrap(async (req: any, res) => { const a = await acct(req), s = await showOf(a.id);
  const songs = (await one('select count(*)::int as n from songs where account_id = $1', [a.id])).n;
  const tunes = s?.kind === 'tunes' ? { now: s.state.played ? s.config.songs[s.state.order[s.state.played - 1]] : null, next: s.state.played < s.config.songs.length ? s.config.songs[s.state.order[s.state.played]] : null } : null;   // only the host is told what is playing and what comes next
  res.json({ game: a.game, show: view(s, a), log: s?.state?.log || [], cardLogo: a.card_logo || '', mascot: a.mascot || 'clack', tunes, songs }); }));
/* Which game the QR code and the TV open while gameshow mode is on. */
shows.post('/api/portal/show/pick', host(async (a, req) => { if (!GAMES.includes(req.body.game)) throw new Problem(400, 'No such game.'); await q('update accounts set game = $1 where id = $2', [req.body.game, a.id]); }));
shows.post('/api/portal/show/end', host(async (a) => { await q('delete from shows where account_id = $1', [a.id]); }));
const titled = (req: any) => { const t = clean(req.body.title, 40); if (rude(t)) throw new Problem(400, 'Pick a different title.'); return t; };

// bingo
shows.post('/api/portal/show/bingo', host(async (a, req) => { await save(a.id, 'bingo', { title: titled(req), seed: randomInt(1, 2 ** 31 - 1), own: !!req.body.own }, { order: shuffled(90), called: 0, playing: 1 }); }));
shows.post('/api/portal/show/bingo/call', host(async (a) => { const s = await want(a, 'bingo'); if (s.state.called >= 90) throw new Problem(409, 'All ninety numbers have been called.'); s.state.called++; await save(a.id, 'bingo', s.config, s.state); return { number: s.state.order[s.state.called - 1], called: s.state.called }; }));
/* One line, two lines or a full house: what the room is playing for now. */
shows.post('/api/portal/show/bingo/playing', host(async (a, req) => { const s = await want(a, 'bingo'); s.state.playing = int(req.body.playing, 1, 3, 1); await save(a.id, 'bingo', s.config, s.state); }));
shows.post('/api/portal/show/bingo/check', wrap(async (req: any, res) => {
  const a = await acct(req), s = await want(a, 'bingo'), grid = ticketOf(s.config.seed, req.body.ticket), called = new Set<number>(s.state.order.slice(0, s.state.called));
  const lines = grid.filter((row) => row.filter(Boolean).every((n) => called.has(n))).length;
  res.json({ ticket: String(req.body.ticket).trim(), grid, lines, wins: lines >= s.state.playing, missing: grid.flat().filter((n) => n && !called.has(n)) });
}));
shows.get('/api/portal/show/bingo/tickets', wrap(async (req: any, res) => {
  const a = await acct(req), s = await want(a, 'bingo'), from = int(req.query.from, 1, 200, 1), strips = int(req.query.strips, 1, 50, 10);
  res.json({ title: s.config.title || a.name, strips: Array.from({ length: Math.min(strips, 201 - from) }, (_, i) => ({ n: from + i, tickets: strip(s.config.seed, from + i) })) });
}));

/* ---------- music bingo ----------
   The host brings a list of songs and plays them on their own equipment. Yer Up makes the cards (fifteen songs each, three rows of five),
   says which song to play next, and checks a card. It plays no music itself. Cards are worked out from the game's seed and the card's number. */
export function tuneCard(seed: number, n: number, total: number): number[][] {
  const r = rng(Math.imul(seed, 1000003) + n * 104729), all = Array.from({ length: total }, (_, i) => i);
  for (let i = total - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return [all.slice(0, 5), all.slice(5, 10), all.slice(10, 15)];
}
const cardNo = (v: any) => { const n = parseInt(String(v).trim(), 10); if (!Number.isFinite(n) || n < 1 || n > 500) throw new Problem(400, 'A card number is between 1 and 500.'); return n; };
function songLines(text: string) {   // one song a line: "Title - Artist". The artist is optional.
  const seen = new Set<string>(), out: { t: string; a: string }[] = [];
  for (const line of String(text || '').slice(0, 40000).split(/\r?\n/)) {
    const m = line.split(/\s+[-–—|]\s+|\t/), t = clean(m[0], 60), a = clean(m.slice(1).join(' - '), 50), key = (t + '|' + a).toLowerCase();
    if (!t || seen.has(key)) continue;
    seen.add(key); out.push({ t, a });
  }
  return out;
}
shows.post('/api/portal/show/tunes', host(async (a, req) => {
  let songs = songLines(req.body.songs);
  if (!songs.length && req.body.fromList) {   // or draw them from the song list the account has already imported
    const n = int(req.body.fromList, 30, 100, 50), rows = await q('select title, artist from songs where account_id = $1 order by random() limit $2', [a.id, n]);
    songs = songLines(rows.map((r: any) => `${r.title}\t${r.artist}`).join('\n'));
  }
  if (songs.length < 30) throw new Problem(400, `Music bingo needs at least 30 songs so the cards differ. You gave ${songs.length}.`);
  if (songs.length > 100) throw new Problem(400, 'Keep the list to 100 songs or fewer.');
  await save(a.id, 'tunes', { title: titled(req), seed: randomInt(1, 2 ** 31 - 1), songs, reveal: req.body.reveal !== false }, { order: shuffled(songs.length).map((x) => x - 1), played: 0, playing: 1 });
}));
shows.post('/api/portal/show/tunes/next', host(async (a) => {
  const s = await want(a, 'tunes'); if (s.state.played >= s.config.songs.length) throw new Problem(409, 'Every song has been played.');
  s.state.played++; await save(a.id, 'tunes', s.config, s.state); return { song: s.config.songs[s.state.order[s.state.played - 1]], played: s.state.played };
}));
shows.post('/api/portal/show/tunes/playing', host(async (a, req) => { const s = await want(a, 'tunes'); s.state.playing = int(req.body.playing, 1, 3, 1); await save(a.id, 'tunes', s.config, s.state); }));
shows.post('/api/portal/show/tunes/check', wrap(async (req: any, res) => {
  const a = await acct(req), s = await want(a, 'tunes'), n = cardNo(req.body.card), grid = tuneCard(s.config.seed, n, s.config.songs.length), played = new Set<number>(s.state.order.slice(0, s.state.played));
  const lines = grid.filter((row) => row.every((i) => played.has(i))).length;
  res.json({ card: n, lines, wins: lines >= s.state.playing, grid: grid.map((row) => row.map((i) => ({ ...s.config.songs[i], hit: played.has(i) }))) });
}));
shows.get('/api/portal/show/tunes/cards', wrap(async (req: any, res) => {
  const a = await acct(req), s = await want(a, 'tunes'), from = int(req.query.from, 1, 500, 1), count = int(req.query.count, 1, 120, 30);
  res.json({ title: s.config.title || a.name, cards: Array.from({ length: Math.min(count, 501 - from) }, (_, i) => ({ n: from + i, grid: tuneCard(s.config.seed, from + i, s.config.songs.length).map((row) => row.map((k) => s.config.songs[k])) })) });
}));

// the wheel
shows.post('/api/portal/show/wheel', host(async (a, req) => {
  const items = (Array.isArray(req.body.items) ? req.body.items : []).map((x: any) => clean(x, 28)).filter(Boolean).slice(0, 24);
  if (items.length < 2) throw new Problem(400, 'A wheel needs at least two things on it.');
  if (items.some((x: string) => rude(x))) throw new Problem(400, 'Take the rude word off the wheel.');
  await save(a.id, 'wheel', { title: titled(req), items }, { spins: [], log: [] });
}));
shows.post('/api/portal/show/wheel/spin', host(async (a) => {
  const s = await want(a, 'wheel'), i = randomInt(s.config.items.length), at = new Date().toISOString();
  s.state.spins = [...s.state.spins, { i, at }].slice(-50); s.state.log = [{ what: s.config.items[i], at }, ...(s.state.log || [])].slice(0, 30);
  await save(a.id, 'wheel', s.config, s.state); return { i };
}));

// the numbers draw: so many numbers out of so many, one ball at a time
shows.post('/api/portal/show/draw', host(async (a, req) => {
  const pool = int(req.body.pool, 5, 99, 49), count = int(req.body.count, 1, Math.min(10, pool), 6), old = await showOf(a.id);
  const past = old?.kind === 'draw' ? old.state.past || [] : [], log = old?.kind === 'draw' ? old.state.log || [] : [];
  await save(a.id, 'draw', { title: titled(req), pool, count }, { numbers: shuffled(pool).slice(0, count), shown: 0, past, log });
}));
shows.post('/api/portal/show/draw/next', host(async (a) => {
  const s = await want(a, 'draw'); if (s.state.shown >= s.config.count) throw new Problem(409, 'Every ball is out. Start a new draw.');
  s.state.shown++;
  if (s.state.shown === s.config.count) { const at = new Date().toISOString(), numbers = [...s.state.numbers].sort((x: number, y: number) => x - y); s.state.past = [{ numbers, at }, ...(s.state.past || [])].slice(0, 5); s.state.log = [{ what: `${numbers.join(', ')} (${s.config.count} from ${s.config.pool})`, at }, ...(s.state.log || [])].slice(0, 30); }
  await save(a.id, 'draw', s.config, s.state); return { number: s.state.numbers[s.state.shown - 1] };
}));

// higher or lower: a row of playing cards turned one at a time. The room calls it, the host presses it.
shows.post('/api/portal/show/cards', host(async (a, req) => {
  const n = int(req.body.cards, 3, 8, 5), old = await showOf(a.id), deck = shuffled(52).map((x) => x - 1);
  const log = old?.kind === 'cards' ? old.state.log || [] : [];
  await save(a.id, 'cards', { title: titled(req), n, back: req.body.back === 'logo' ? 'logo' : 'mascot' }, { row: deck.slice(0, n), spare: deck.slice(n), shown: 1, swapped: false, over: '', last: null, log });
}));
shows.post('/api/portal/show/cards/call', host(async (a, req) => {
  const s = await want(a, 'cards'), st = s.state, call = req.body.call;
  if (call !== 'higher' && call !== 'lower') throw new Problem(400, 'Call it higher or lower.');
  if (st.over) throw new Problem(409, 'That row is finished. Deal a new one.');
  const was = st.row[st.shown - 1] % 13, now = st.row[st.shown] % 13, right = call === 'higher' ? now > was : now < was;   // the same value again is wrong either way
  st.shown++; st.last = { call, right, pair: now === was };
  if (!right) st.over = 'bust'; else if (st.shown >= s.config.n) st.over = 'won';
  if (st.over) st.log = [{ what: st.over === 'won' ? `All ${s.config.n} cards, a clean run` : `${st.shown - 2} right, then out on card ${st.shown} of ${s.config.n}${now === was ? ' (a pair)' : ''}`, at: new Date().toISOString() }, ...(st.log || [])].slice(0, 30);
  await save(a.id, 'cards', s.config, st); return { right, pair: now === was, over: st.over, card: cardOf(st.row[st.shown - 1]) };
}));
/* One change a row: the card showing goes back and the next one off the pack takes its place. */
shows.post('/api/portal/show/cards/swap', host(async (a) => {
  const s = await want(a, 'cards'), st = s.state;
  if (st.over) throw new Problem(409, 'That row is finished. Deal a new one.');
  if (st.swapped) throw new Problem(409, 'One change a row, and it has been used.');
  st.row[st.shown - 1] = st.spare.shift(); st.swapped = true; st.last = null;
  await save(a.id, 'cards', s.config, st); return { card: cardOf(st.row[st.shown - 1]) };
}));
/* Change the backs without dealing again. */
shows.post('/api/portal/show/cards/back', host(async (a, req) => { const s = await want(a, 'cards'); s.config.back = req.body.back === 'logo' ? 'logo' : 'mascot'; await save(a.id, 'cards', s.config, s.state); }));
/* The venue's own picture for the backs of the cards. A photo or logo file only: no SVG here, so nothing but a picture can be uploaded. */
shows.post('/api/portal/show/cards/logo', host(async (a, req) => {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body.dataUrl || ''));
  if (!m) throw new Problem(400, 'Send a PNG, JPG or WebP picture.');
  const buf = Buffer.from(m[2], 'base64'); if (buf.length > 600e3) throw new Problem(413, 'Keep the picture under 600 KB.');
  if (!looksLike(m[1], buf)) throw new Problem(400, 'That file is not the kind of picture it says it is.');
  fs.mkdirSync(UPLOADS, { recursive: true });
  const name = `cards-${a.id}-${rand(6)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  fs.writeFileSync(path.join(UPLOADS, name), buf);
  if (a.card_logo) fs.rm(path.join(UPLOADS, path.basename(a.card_logo)), () => {});
  await q('update accounts set card_logo = $1 where id = $2', [`/uploads/${name}`, a.id]); return { cardLogo: `/uploads/${name}` };
}));
shows.post('/api/portal/show/cards/logo/remove', host(async (a) => {
  if (a.card_logo) fs.rmSync(path.join(UPLOADS, path.basename(a.card_logo)), { force: true });
  await q("update accounts set card_logo = '' where id = $1", [a.id]);
}));

shows.get('/api/p/:slug/show', wrap(async (req, res) => {
  const a = /^[a-z0-9-]{1,60}$/.test(req.params.slug) ? await one('select * from accounts where slug = $1', [req.params.slug]) : null;
  if (!a) throw new Problem(404, 'No such page.');
  const on = a.gameshow && a.pro && standing(a).ok;
  res.json({ on, game: a.game, name: a.name, colour: a.colour, show: on ? view(await showOf(a.id), a) : null, runners: on && a.game === 'race' ? runnersForPhone(a, req.headers['x-singer']) : null });
}));
