// Gameshow mode: the races for the pub screen. The finishing order is drawn here, by the server, at the moment of the off.
// Yer Up never takes or holds any money: names, the prize and the good cause are only words. People pick a runner on their phone or tell the host, and any number can be on the same one.
import { Router } from 'express';
import { randomInt } from 'node:crypto';
import { q, one } from './db';
import { BANK } from '../client/src/race/names';
import { KINDS, SKIES, PLAIN, NIGHT, POINTS, FEWEST, MOST, resultAt, type Card, type Kind, type Look } from '../client/src/race/rules';
import { Problem, wrap, clean, guard, standing, changed, inTurn, tell, limit, throttle, rude, sha, openNight } from './core';

const RUNNERS = 8, LEAD_IN = 5000, CROWD = 300;                             // CROWD: how many phones can be in one race
const SHOW_FOR = 10 * 60e3, KEEP_FOR = 12 * 3600e3;   // a result stays on the screen this long; names are never kept longer than this
type Picker = { id: string; name: string; horse: number };                   // someone who picked on their phone. id: a hash of the phone's own number, never the number itself
type Night = { name: string; races: Card[]; at: number; board: { name: string; points: number; wins: number }[]; ran: number };   // ran: which race was the last to finish, or -1
type Saved = Look & {
  stage: 'lineup' | 'running' | 'board' | 'closed'; names: string[]; backers: string[][]; crowd: Picker[]; phones: boolean; share: boolean; title: string; prize: string; cause: string; touched: number;
  startAt?: number; seed?: number; order?: number[]; ms?: number; photo?: boolean; past: { horse: number; name: string; prize: string; at: number }[]; night: Night | null;
};
const none = (): string[][] => Array.from({ length: RUNNERS }, () => []);
const ids = Array.from({ length: RUNNERS }, (_, i) => i);

/* Eight names from the bank, none of them used in the last race. */
function draw(kind: Kind, not: string[] = []) { const bag = BANK[kind].filter((n) => !not.includes(n)); return ids.map(() => bag.splice(randomInt(bag.length), 1)[0]); }
/* "40" means £40. Anything else, such as "A bar tab", is left as typed. */
const money = (v: any) => { const t = clean(v, 16); return /^\d{1,6}(\.\d\d)?$/.test(t) ? '£' + t : t; };
const own = <T extends object>(o: T, k: any): k is keyof T => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const look = (b: any, was: Look): Look => ({ kind: own(KINDS, b?.kind) ? b.kind : was.kind, sky: own(SKIES, b?.sky) ? b.sky : was.sky, jumps: typeof b?.jumps === 'boolean' ? b.jumps : was.jumps });
/* One box on the desk holds everybody on that runner, with commas between them. */
const people = (v: any) => [...new Set((Array.isArray(v) ? v : clean(v, 400).split(',')).slice(0, 20).map((n: any) => clean(n, 24)).filter(Boolean))] as string[];

/* Anything saved before there were different runners and race nights is filled in as it is read. */
function read(a: any): Saved | null {
  const r = a.race as Saved | null; if (!r || Date.now() - r.touched >= KEEP_FOR) return null;
  return tally({ ...PLAIN, crowd: [], phones: true, share: true, title: '', night: null, ...r, backers: ids.map((i) => people((r.backers as any)?.[i] || '')) });
}
const ends = (r: Saved) => r.startAt! + r.ms! + resultAt(r.photo);
/* The race has been run and the pub screen has shown who won. */
const over = (r: Saved) => r.stage === 'running' && Date.now() >= ends(r);
/* Everyone on each runner, the ones the host typed in first. */
const riders = (r: Saved) => ids.map((k) => [...r.backers[k], ...r.crowd.filter((c) => c.horse === k).map((c) => c.name)]);
/* Past winners, by runner only. The race just run counts once it is over. */
const winners = (r: Saved | null) => (!r ? [] : over(r) ? [{ horse: r.order![0], name: r.names[r.order![0]], prize: r.prize, at: r.startAt! }, ...r.past] : r.past).slice(0, 10);
const last = (n: Night) => n.at >= n.races.length - 1, finished = (n: Night) => n.ran >= n.races.length - 1;
/* Points for a finished race go on the leaderboard once, whoever looks first. */
function tally(r: Saved): Saved {
  const n = r.night; if (!n || !over(r) || n.ran === n.at) return r;
  const all = riders(r), board = n.board.map((b) => ({ ...b })), twice = last(n) ? 2 : 1;
  r.order!.slice(0, 3).forEach((h, i) => { for (const name of new Set(all[h])) { let b = board.find((x) => x.name.toLowerCase() === name.toLowerCase()); if (!b) board.push((b = { name, points: 0, wins: 0 })); b.points += POINTS[i] * twice; if (!i) b.wins++; } });
  board.sort((x, y) => y.points - x.points || y.wins - x.wins || x.name.localeCompare(y.name));
  return { ...r, night: { ...n, board, ran: n.at } };
}
const words = (b: any, was?: Saved) => ({
  backers: Array.isArray(b?.backers) ? ids.map((i) => people(b.backers[i])) : was?.backers || none(),
  prize: b?.prize === undefined ? was?.prize || '' : money(b.prize), cause: b?.cause === undefined ? was?.cause || '' : clean(b.cause, 40), title: b?.title === undefined ? was?.title || '' : clean(b.title, 32),
  phones: typeof b?.phones === 'boolean' ? b.phones : was?.phones ?? true, share: typeof b?.share === 'boolean' ? b.share : was?.share ?? true,
});
const save = (a: any, r: Saved) => q('update accounts set race = $1 where id = $2', [JSON.stringify(r), a.id]);

/* ---------- the cheering: only counted while a race is on, and never written down ---------- */
const cheers = new Map<number, { id: number; n: number[]; told: boolean }>();
const cheering = (a: any, r: Saved) => { const c = cheers.get(a.id); return c && c.id === r.startAt ? c.n : ids.map(() => 0); };
setInterval(() => { for (const [k, c] of cheers) if (Date.now() - c.id > 600e3) cheers.delete(k); }, 300e3).unref();

const nightly = (n: Night | null) => (n ? { name: n.name, race: n.at + 1, of: n.races.length, final: last(n) } : null);
/* What the pub screen may know. The order only leaves the server once the race is off and the names are locked. */
export function raceForScreen(a: any) {
  const r = read(a); if (!r || r.stage === 'closed') return null;
  const card = { names: r.names, backers: riders(r), prize: r.prize, cause: r.cause, title: r.title, share: r.share, phones: r.phones, kind: r.kind, sky: r.sky, jumps: r.jumps, night: nightly(r.night) };
  if (r.stage === 'board') return { stage: 'board', ...card, board: r.night!.board.slice(0, 8), over: finished(r.night!), next: finished(r.night!) ? '' : r.night!.races[r.night!.ran + 1].title };
  if (r.stage === 'lineup') return { stage: 'lineup', ...card };
  const elapsed = Date.now() - r.startAt!;
  return elapsed > r.ms! + SHOW_FOR ? null : { stage: 'running', ...card, id: r.startAt, elapsed, seed: r.seed, order: r.order, ms: r.ms, photo: !!r.photo, cheers: cheering(a, r) };
}
const phoneId = (token: any) => (/^[A-Za-z0-9_-]{16,80}$/.test(String(token || '')) ? sha('race:' + token).slice(0, 24) : '');
/* What a phone may see: who is on what, and its own pick. The result comes only once the pub screen has shown it, so nobody at a table can know first. */
export function runnersForPhone(a: any, token?: any) {
  const r = read(a); if (!r || r.stage === 'closed') return null; const id = phoneId(token), me = id ? r.crowd.find((c) => c.id === id) : null, done = over(r);
  return {
    stage: r.stage === 'running' && done ? 'done' : r.stage, off: r.stage === 'running', names: r.names, backers: riders(r), prize: r.prize, title: r.title, share: r.share, phones: r.phones, kind: r.kind, night: nightly(r.night),
    me: me ? { name: me.name, horse: me.horse } : null, starts: r.stage === 'running' ? r.startAt! - Date.now() : 0, line: r.stage === 'running' ? r.startAt! + r.ms! - Date.now() : 0, left: r.stage === 'running' && !done ? ends(r) - Date.now() : 0, order: done ? r.order!.slice(0, 3) : null,
    board: r.stage === 'board' || (done && r.night) ? r.night!.board.slice(0, 10) : null, over: r.stage === 'board' && finished(r.night!), room: !!a.room_check,
  };
}
/* What the host's desk may know: the winner, but only once the screen has shown it. */
const forDesk = (r: Saved | null) => {
  const running = r?.stage === 'running', done = !!r && over(r);
  return {
    stage: !r ? 'closed' : running && done ? 'done' : r.stage, names: r?.names || [], backers: (r?.backers || none()).map((b) => b.join(', ')), crowd: r?.crowd || [], all: r ? riders(r) : none(), phones: r?.phones ?? true, share: r?.share ?? true, title: r?.title || '', prize: r?.prize || '', cause: r?.cause || '',
    kind: r?.kind || 'horses', sky: r?.sky || 'day', jumps: !!r?.jumps, left: running && !done ? ends(r!) - Date.now() : 0, order: done ? r!.order!.slice(0, 3) : null, past: running && !done ? r!.past : winners(r),
    night: r?.night ? { ...nightly(r.night)!, ran: r.night.ran, over: finished(r.night), races: r.night.races, board: running && !done ? r.night.board : r.night.board.slice(0, 30) } : null, offer: r?.night ? null : NIGHT,
  };
};

export const race = Router();
race.use('/api/portal/race', guard('user'));
/* Each step reads the saved race and writes it back, one at a time for the account. */
const step = (fn: (a: any, r: Saved | null, body: any) => Saved | Promise<Saved>) => wrap(async (req: any, res) => {
  const id = req.user.accountId;
  const r = await inTurn(id, async () => {
    const a = await one('select * from accounts where id = $1', [id]); if (!a) throw new Problem(404, 'Account not found.'); if (!a.pro) throw new Problem(403, 'Gameshow mode comes with Pro.');
    const next = { ...(await fn(a, read(a), req.body || {})), touched: Date.now() }; await save(a, next); return next;
  });
  changed(id); res.json(forDesk(r));
});
const busy = (r: Saved | null) => { if (r?.stage === 'running' && !over(r)) throw new Problem(409, 'The race is still running.'); };
const paid = (a: any) => { if (!standing(a).ok) throw new Problem(402, 'Sort out billing first, then run a race.'); };
const waiting = (r: Saved | null): Saved => { if (r?.stage !== 'lineup') throw new Problem(409, 'Names are locked once the race is off.'); return r; };
/* The next race goes up with fresh names and nobody on it, unless the host wants the same people again. */
const lineup = (r: Saved | null, b: any, { kind, sky, jumps }: Look, keep = false): Saved => ({ ...words(b, r ? { ...r, backers: keep ? r.backers : none() } : undefined), kind, sky, jumps, stage: 'lineup', names: draw(kind, r?.names), crowd: keep && r ? r.crowd : [], touched: 0, past: winners(r), night: r?.night || null });

race.get('/api/portal/race', wrap(async (req: any, res) => { res.json(forDesk(read(await one('select race from accounts where id = $1', [req.user.accountId])))); }));
race.post('/api/portal/race/open', step((a, r, b) => { paid(a); busy(r); return lineup(r, b, look(b, r || PLAIN), !!b.keep); }));
race.post('/api/portal/race/names', step((_a, was, b) => {
  const r = waiting(was), how = look(b, r);
  return { ...r, ...words(b, r), ...how, names: how.kind === r.kind ? r.names : draw(how.kind) };
}));
race.post('/api/portal/race/redraw', step((_a, was) => { const r = waiting(was); return { ...r, names: draw(r.kind, r.names) }; }));
/* The host can take off a name that came in from a phone. */
race.post('/api/portal/race/drop', step((_a, was, b) => { const r = waiting(was); return { ...r, crowd: r.crowd.filter((c) => c.id !== String(b.id || '')) }; }));
race.post('/api/portal/race/start', step((a, r, b) => {
  paid(a);
  if (r?.stage !== 'lineup') throw new Problem(409, 'Put the runners on the screen first.');
  const order = [...ids];
  for (let i = RUNNERS - 1; i > 0; i--) { const j = randomInt(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  return { ...r, ...words(b, r), stage: 'running', order, photo: randomInt(100) < 45, seed: randomInt(2 ** 31), ms: 43500 + randomInt(3500), startAt: Date.now() + LEAD_IN };
}));
/* Closing takes the race off the screen and forgets who was on it. Closed mid-race, it has no winner. */
race.post('/api/portal/race/close', step((_a, r) => ({ ...lineup(r, {}, r || PLAIN), stage: 'closed', names: r?.names || [] })));

/* ---------- a race night: several races, one leaderboard and a final ---------- */
const mine = (r: Saved | null): Saved & { night: Night } => { if (!r?.night) throw new Problem(409, 'Start a race night first.'); return r as Saved & { night: Night }; };
const upNext = (r: Saved, n: Night): Saved => { const c = n.races[n.at]; return { ...lineup({ ...r, night: n }, { title: c.title, prize: c.prize }, look(c, PLAIN)), night: n }; };
race.post('/api/portal/race/night', step((a, r, b) => {
  paid(a); busy(r);
  const races = (Array.isArray(b.races) ? b.races : []).slice(0, MOST).map((c: any, i: number): Card => ({ ...look(c, PLAIN), title: clean(c?.title, 32) || `Race ${i + 1}`, prize: money(c?.prize) }));
  if (races.length < FEWEST) throw new Problem(400, `A race night needs at least ${FEWEST} races.`);
  const n: Night = { name: clean(b.name, 32) || 'Race night', races, at: 0, board: [], ran: -1 };
  return { ...upNext({ ...lineup(r, { cause: b.cause }, PLAIN), night: n }, n) };
}));
race.post('/api/portal/race/night/board', step((_a, was) => { const r = mine(was); busy(r); return { ...r, stage: 'board', past: winners(r), backers: none(), crowd: [] }; }));
race.post('/api/portal/race/night/next', step((a, was) => {
  paid(a); const r = mine(was); busy(r); if (r.stage === 'lineup') throw new Problem(409, 'Run this race first.');
  // a race that was stopped, or taken off before it ran, is put up again rather than skipped
  if (finished(r.night)) throw new Problem(409, 'That was the final.');
  return upNext(r, { ...r.night, at: r.night.ran + 1 });
}));
race.post('/api/portal/race/night/end', step((_a, was) => { const r = mine(was); busy(r); return { ...lineup(r, { title: '' }, PLAIN), stage: 'closed', names: r.names, night: null }; }));

/* ---------- from a phone in the pub ---------- */
const at = async (slug: any) => {
  const name = String(slug).toLowerCase(), a = /^[a-z0-9-]{1,60}$/.test(name) ? await one('select * from accounts where slug = $1', [name]) : null; if (!a) throw new Problem(404, 'No such page.');
  if (!a.gameshow || !a.pro || !standing(a).ok || a.game !== 'race') throw new Problem(409, 'There is no race on right now.'); return a;
};
const phone = (req: any) => { const id = phoneId(req.headers['x-singer']); if (!id) throw new Problem(400, 'Missing phone id.'); return id; };
const runner = (v: any) => { if (!Number.isInteger(v) || v < 0 || v >= RUNNERS) throw new Problem(400, 'Choose one of the eight.'); return v as number; };
race.post('/api/p/:slug/race/pick', wrap(async (req, res) => {
  const { id: account } = await at(req.params.slug), id = phone(req), horse = runner(req.body.horse), name = clean(String(req.body.name || '').replace(/,/g, ' '), 24);
  limit('pick:' + req.ip, 600, 600e3); limit('pick:' + id, 40, 600e3);   // per address (a pub's wifi), and per phone
  if (!name) throw new Problem(400, 'Tell us your name first.'); if (rude(name)) throw new Problem(400, 'Try a different name.');
  await inTurn(account, async () => {
    const a = await one('select * from accounts where id = $1', [account]), r = read(a); if (!r || r.stage === 'closed' || r.stage === 'board') throw new Problem(409, 'There is no race to pick for yet.'); if (r.stage !== 'lineup') throw new Problem(409, 'They are off. Picks are locked.');
    if (!r.phones) throw new Problem(409, 'Tell the host which one you want.');
    const had = r.crowd.find((c) => c.id === id);
    // the in-the-room check, where the host has it on: the first pick from a phone needs tonight's code
    if (a.room_check && !had) { const night = await openNight(a.id); if (night?.code) { const given = String(req.body.code || '').replace(/\D/g, ''); if (!given) throw new Problem(428, `Type the 3-digit code from ${a.host || a.name}.`); limit('code:' + req.ip, 60, 600e3); limit('code:' + id, 8, 600e3); if (given !== night.code) throw new Problem(428, 'That is not tonight’s code.'); } }
    if (!had && r.crowd.length >= CROWD) throw new Problem(409, 'This race is full. Tell the host which one you want.');
    const same = (n: string) => n.toLowerCase() === name.toLowerCase(); if (r.crowd.some((c) => c.id !== id && same(c.name)) || r.backers.some((b) => b.some(same))) throw new Problem(409, `There is already a ${name}. Add an initial.`);
    await save(a, { ...r, touched: Date.now(), crowd: had ? r.crowd.map((c) => (c.id === id ? { id, name, horse } : c)) : [...r.crowd, { id, name, horse }] });
  });
  changed(account); res.json({ ok: true });
}));
/* Tapping to cheer. It fills a meter on the pub screen and does nothing else: the result was drawn before the off. */
race.post('/api/p/:slug/race/cheer', wrap(async (req, res) => {
  const id = phone(req), horse = runner(req.body.horse), n = Math.min(12, Math.max(0, Math.floor(Number(req.body.n)) || 0)); throttle('cheer:' + id, 90); throttle('cheer:' + req.ip, 6000);
  const a = await at(req.params.slug), r = read(a), now = Date.now(); if (!r || r.stage !== 'running' || now < r.startAt! - LEAD_IN || now > r.startAt! + r.ms! + 2000) return res.json({ ok: false });
  let c = cheers.get(a.id); if (!c || c.id !== r.startAt) cheers.set(a.id, (c = { id: r.startAt!, n: ids.map(() => 0), told: false }));
  c.n[horse] += n; const live = c;
  if (!live.told) { live.told = true; setTimeout(() => { live.told = false; tell(a.id, 'cheer', live.n); }, 500).unref(); }
  res.json({ ok: true });
}));
