// Gameshow mode: the horse race for the pub screen. The finishing order is drawn here, by the server, at the moment of the off.
// Yer Up never takes or holds any money: names, the prize and the good cause are only words the host types in.
import { Router } from 'express';
import { randomInt } from 'node:crypto';
import { q, one } from './db';
import { NAMES } from '../client/src/race/names';
import { Problem, wrap, clean, guard, standing, changed, inTurn } from './core';

const RUNNERS = 8, LEAD_IN = 5000, RESULT_AT = 3600;
const SHOW_FOR = 10 * 60e3, KEEP_FOR = 12 * 3600e3;   // a result stays on the screen this long; names are never kept longer than this
type Saved = { stage: 'lineup' | 'running' | 'closed'; names: string[]; backers: string[]; prize: string; cause: string; touched: number; startAt?: number; seed?: number; order?: number[]; ms?: number; past: { horse: number; name: string; prize: string; at: number }[] };
const blank = (): string[] => Array(RUNNERS).fill('');

/* Eight names from the bank, none of them used in the last race. */
function draw(not: string[] = []) { const bag = NAMES.filter((n) => !not.includes(n)); return blank().map(() => bag.splice(randomInt(bag.length), 1)[0]); }
/* "40" means £40. Anything else, such as "A bar tab", is left as typed. */
const money = (v: any) => { const t = clean(v, 16); return /^\d{1,6}(\.\d\d)?$/.test(t) ? '£' + t : t; };

const read = (a: any): Saved | null => { const r = a.race as Saved | null; return r && Date.now() - r.touched < KEEP_FOR ? r : null; };
const over = (r: Saved) => r.stage === 'running' && Date.now() >= r.startAt! + r.ms!;
/* Past winners, by horse only. The race just run counts once it is over. */
const winners = (r: Saved | null) => (!r ? [] : over(r) ? [{ horse: r.order![0], name: r.names[r.order![0]], prize: r.prize, at: r.startAt! }, ...r.past] : r.past).slice(0, 10);
const words = (b: any, was?: Saved) => ({
  backers: Array.isArray(b?.backers) ? blank().map((_, i) => clean(b.backers[i], 24)) : was?.backers || blank(),
  prize: b?.prize === undefined ? was?.prize || '' : money(b.prize), cause: b?.cause === undefined ? was?.cause || '' : clean(b.cause, 40),
});
const save = (a: any, r: Saved) => q('update accounts set race = $1 where id = $2', [JSON.stringify(r), a.id]);

/* What the pub screen may know. The order only leaves the server once the race is off and the names are locked. */
export function raceForScreen(a: any) {
  const r = read(a); if (!r || r.stage === 'closed') return null;
  const card = { names: r.names, backers: r.backers, prize: r.prize, cause: r.cause };
  if (r.stage === 'lineup') return { stage: 'lineup', ...card };
  const elapsed = Date.now() - r.startAt!;
  return elapsed > r.ms! + SHOW_FOR ? null : { stage: 'running', ...card, id: r.startAt, elapsed, seed: r.seed, order: r.order, ms: r.ms };
}
/* What a phone may see: who has which horse. Never the order, so nobody at a table can know before the screen shows it. */
export const runnersForPhone = (a: any) => { const r = read(a); return r && r.stage !== 'closed' ? { off: r.stage === 'running', names: r.names, backers: r.backers, prize: r.prize } : null; };
/* What the host's desk may know: the winner, but only once the screen has shown it. */
const forDesk = (r: Saved | null) => {
  const running = r?.stage === 'running', done = !!r && running && Date.now() >= r.startAt! + r.ms! + RESULT_AT;
  return { stage: !r ? 'closed' : running && done ? 'done' : r.stage, names: r?.names || [], backers: r?.backers || blank(), prize: r?.prize || '', cause: r?.cause || '',
    left: running && !done ? r!.startAt! + r!.ms! + RESULT_AT - Date.now() : 0, order: done ? r!.order!.slice(0, 3) : null, past: running && !done ? r!.past : winners(r) };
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
const busy = (r: Saved | null) => { if (r?.stage === 'running' && Date.now() < r.startAt! + r.ms! + RESULT_AT) throw new Problem(409, 'The race is still running.'); };

race.get('/api/portal/race', wrap(async (req: any, res) => { res.json(forDesk(read(await one('select race from accounts where id = $1', [req.user.accountId])))); }));
race.post('/api/portal/race/open', step((a, r, b) => {
  if (!standing(a).ok) throw new Problem(402, 'Sort out billing first, then run a race.');
  busy(r);
  return { stage: 'lineup', names: draw(r?.names), ...words(b, r ? { ...r, backers: b.keep ? r.backers : blank() } : undefined), touched: 0, past: winners(r) };
}));
race.post('/api/portal/race/names', step((_a, r, b) => {
  if (r?.stage !== 'lineup') throw new Problem(409, 'Names are locked once the race is off.');
  return { ...r, ...words(b, r) };
}));
race.post('/api/portal/race/redraw', step((_a, r) => {
  if (r?.stage !== 'lineup') throw new Problem(409, 'Names are locked once the race is off.');
  return { ...r, names: draw(r.names) };
}));
race.post('/api/portal/race/start', step((a, r, b) => {
  if (!standing(a).ok) throw new Problem(402, 'Sort out billing first, then run a race.');
  if (r?.stage !== 'lineup') throw new Problem(409, 'Put the runners on the screen first.');
  const order = blank().map((_, i) => i);
  for (let i = RUNNERS - 1; i > 0; i--) { const j = randomInt(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  return { ...r, ...words(b, r), stage: 'running', order, seed: randomInt(2 ** 31), ms: 43500 + randomInt(3500), startAt: Date.now() + LEAD_IN };
}));
/* Closing takes the race off the screen and forgets the names. Closed mid-race, it has no winner. */
race.post('/api/portal/race/close', step((_a, r) => ({ stage: 'closed', names: r?.names || [], backers: blank(), prize: r?.prize || '', cause: r?.cause || '', touched: 0, past: winners(r) })));
