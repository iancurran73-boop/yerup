// Gameshow mode, The Last Box: a prize in every box, one box kept to the end. What is in which box is drawn here, by the server, when the game starts.
// Nobody is told what a box holds until it is opened, and that includes the host. Prizes are only words the host types in.
import { Router } from 'express';
import { randomInt } from 'node:crypto';
import { q, one } from './db';
import { FEWEST, MOST, OPEN_MS, SHOWN_AT, LAST_AT, LAST_MS, BELL_MS } from '../client/src/boxes/rules';
import { Problem, wrap, clean, guard, standing, changed, inTurn } from './core';

const SHOW_FOR = 10 * 60e3, IDLE_FOR = 2 * 3600e3, KEEP_FOR = 12 * 3600e3;   // a result, and a game nobody is touching, leave the screen by themselves
type Setup = { title: string; caller: string; prizes: string[]; offers: boolean; swap: boolean; first: number; then: number };
type Act = { kind: 'start' | 'mine' | 'open' | 'offer' | 'no' | 'skip' | 'taken' | 'last' | 'reveal'; at: number; box?: number };
type Game = {
  stage: 'pick' | 'open' | 'offer' | 'final' | 'over'; player: string; prizes: string[]; inside: number[]; mine: number | null; opened: number[]; toGo: number;
  offer: string; refused: string[]; swapped: boolean; won: string; by: 'offer' | 'box' | ''; bare: boolean; act: Act; touched: number;
};
type Saved = { setup: Setup; game: Game | null };

const count = (v: any, or: number, low: number, high: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : or; };
const FRESH: Setup = { title: 'The Last Box', caller: 'The Landlord', prizes: Array(12).fill(''), offers: true, swap: true, first: 4, then: 3 };
function tidy(b: any, was: Setup): Setup {
  const prizes = Array.isArray(b?.prizes) ? b.prizes.slice(0, MOST).map((p: any) => clean(p, 40)) : was.prizes; while (prizes.length < FEWEST) prizes.push('');
  return {
    prizes, title: b?.title === undefined ? was.title : clean(b.title, 28) || FRESH.title, caller: b?.caller === undefined ? was.caller : clean(b.caller, 24) || FRESH.caller,
    offers: typeof b?.offers === 'boolean' ? b.offers : was.offers, swap: typeof b?.swap === 'boolean' ? b.swap : was.swap, first: count(b?.first, was.first, 1, 10), then: count(b?.then, was.then, 1, 10),
  };
}
const read = (a: any): Saved => { const s = a.boxes as Saved | null; return { setup: s?.setup || FRESH, game: s?.game && Date.now() - s.game.touched < KEEP_FOR ? s.game : null }; };
const save = (a: any, s: Saved) => q('update accounts set boxes = $1 where id = $2', [JSON.stringify(s), a.id]);

const others = (g: Game) => g.prizes.length - 1 - g.opened.length;   // boxes still shut, not counting the player's own
const since = (g: Game) => Date.now() - g.act.at;
/* How long the pub screen needs before the next step makes sense. */
const wait = (g: Game) => Math.max(0, ({ open: OPEN_MS, last: LAST_MS, mine: 2500, offer: BELL_MS } as Record<string, number>)[g.act.kind] - since(g) || 0);
const hidden = (g: Game) => (g.act.kind === 'open' && since(g) < SHOWN_AT) || (g.act.kind === 'last' && since(g) < LAST_AT);
const lastOther = (g: Game) => g.prizes.findIndex((_, i) => i !== g.mine && !g.opened.includes(i));

/* What the pub screen may know: a box's prize only once that box is being opened. */
export function boxesForScreen(a: any) {
  const { setup, game: g } = read(a); if (!g || since(g) > (g.stage === 'over' ? SHOW_FOR : IDLE_FOR)) return null;
  const all = g.act.kind === 'last' || g.act.kind === 'reveal';
  return {
    title: setup.title, caller: setup.caller, stage: g.stage, player: g.player, prizes: g.prizes, mine: g.mine, opened: g.opened.map((box) => ({ box, prize: g.inside[box] })), toGo: setup.offers ? g.toGo : 0,
    offer: g.offer, refused: g.refused, swapped: g.swapped, swap: setup.swap, won: g.won, by: g.by, bare: g.bare, act: { ...g.act, elapsed: since(g) }, inside: all ? g.inside : null,
  };
}
/* What the host's desk may know: the same, but not before the lid has lifted on the pub screen. */
function forDesk(s: Saved) {
  const g = s.game; if (!g) return { setup: s.setup, game: null };
  const shut = hidden(g), seen = shut && g.act.kind === 'open' ? g.opened.slice(0, -1) : g.opened, all = !shut && (g.act.kind === 'last' || g.act.kind === 'reveal');
  return {
    setup: s.setup,
    game: {
      stage: g.stage, player: g.player, prizes: g.prizes, mine: g.mine, opened: g.opened, shown: seen.map((box) => ({ box, prize: g.inside[box] })), others: others(g), toGo: s.setup.offers ? g.toGo : 0, offer: g.offer, refused: g.refused,
      swapped: g.swapped, won: shut ? '' : g.won, by: g.by, bare: g.bare, inside: all ? g.inside : null, act: g.act.kind, box: g.act.box ?? null, wait: wait(g), hidden: shut ? (g.act.kind === 'last' ? LAST_AT : SHOWN_AT) - since(g) : 0,
    },
  };
}

export const boxes = Router();
boxes.use('/api/portal/boxes', guard('user'));
/* Each step reads the saved game and writes it back, one at a time for the account. */
const step = (fn: (a: any, s: Saved, body: any) => Saved) => wrap(async (req: any, res) => {
  const id = req.user.accountId;
  const s = await inTurn(id, async () => {
    const a = await one('select * from accounts where id = $1', [id]); if (!a) throw new Problem(404, 'Account not found.'); if (!a.pro) throw new Problem(403, 'Gameshow mode comes with Pro.');
    const next = fn(a, read(a), req.body || {}); if (next.game) next.game.touched = Date.now(); await save(a, next); return next;
  });
  changed(id); res.json(forDesk(s));
});
/* A step in a game that is already going. A tap that comes too early, twice, or out of turn is refused. */
const play = (stages: Game['stage'][], fn: (g: Game, body: any, setup: Setup) => Partial<Game>) => step((_a, s, b) => {
  const g = s.game; if (!g) throw new Problem(409, 'Start a game first.');
  if (!stages.includes(g.stage)) throw new Problem(409, 'The game has moved on. Have another look.');
  if (wait(g)) throw new Problem(409, 'Give the TV a moment to finish.');
  return { ...s, game: { ...g, ...fn(g, b, s.setup) } };
});
const act = (kind: Act['kind'], box?: number): Act => ({ kind, at: Date.now(), ...(box === undefined ? {} : { box }) });
const pickOf = (g: Game, v: any) => { if (!Number.isInteger(v) || v < 0 || v >= g.prizes.length) throw new Problem(400, 'Choose one of the boxes.'); if (v === g.mine) throw new Problem(409, "That's the player's own box. It stays shut until the end."); if (g.opened.includes(v)) throw new Problem(409, `Box ${v + 1} is already open.`); return v as number; };
/* After a round, or an offer turned down: more boxes, or the last two. */
const onwards = (g: Pick<Game, 'prizes' | 'opened'>, setup: Setup): Partial<Game> => { const left = g.prizes.length - 1 - g.opened.length; return left <= 1 ? { stage: 'final', toGo: 0 } : { stage: 'open', toGo: Math.min(setup.then, left - 1) }; };

boxes.get('/api/portal/boxes', wrap(async (req: any, res) => { res.json(forDesk(read(await one('select boxes from accounts where id = $1', [req.user.accountId])))); }));
boxes.post('/api/portal/boxes/setup', step((_a, s, b) => ({ setup: tidy(b, s.setup), game: s.game })));
boxes.post('/api/portal/boxes/start', step((a, s, b) => {
  if (!standing(a).ok) throw new Problem(402, 'Sort out billing first, then start a game.');
  if (s.game && s.game.stage !== 'over') throw new Problem(409, 'A game is already going.');
  const setup = tidy(b, s.setup), n = setup.prizes.length, gap = setup.prizes.findIndex((p) => !p);
  if (gap >= 0) throw new Problem(400, `Prize ${gap + 1} is empty. Type something in, or use fewer boxes.`);
  const inside = setup.prizes.map((_, i) => i); for (let i = n - 1; i > 0; i--) { const j = randomInt(i + 1); [inside[i], inside[j]] = [inside[j], inside[i]]; }
  return { setup, game: { stage: 'pick', player: clean(b.player, 24), prizes: setup.prizes, inside, mine: null, opened: [], toGo: Math.min(setup.first, n - 2), offer: '', refused: [], swapped: false, won: '', by: '', bare: false, act: act('start'), touched: 0 } };
}));
boxes.post('/api/portal/boxes/mine', play(['pick'], (g, b) => { const box = pickOf(g, b.box); return { mine: box, stage: 'open', act: act('mine', box) }; }));
boxes.post('/api/portal/boxes/open', play(['open'], (g, b, setup) => {
  const box = pickOf(g, b.box), opened = [...g.opened, box], left = g.prizes.length - 1 - opened.length, toGo = g.toGo - 1;
  const next: Partial<Game> = !setup.offers ? (left <= 1 ? { stage: 'final' } : { stage: 'open' }) : toGo <= 0 || left <= 1 ? { stage: 'offer', toGo: 0 } : { toGo };
  return { ...next, opened, offer: '', act: act('open', box) };
}));
boxes.post('/api/portal/boxes/offer', play(['offer'], (g, b) => { const offer = clean(b.offer, 60); if (!offer) throw new Problem(400, 'Type the offer first.'); if (g.offer) throw new Problem(409, 'There is already an offer on the table.'); return { offer, act: act('offer') }; }));
/* No offer this time, or the player says no. */
boxes.post('/api/portal/boxes/on', play(['offer'], (g, _b, setup) => ({ ...onwards(g, setup), refused: g.offer ? [...g.refused, g.offer] : g.refused, offer: '', act: act(g.offer ? 'no' : 'skip') })));
boxes.post('/api/portal/boxes/take', play(['offer'], (g) => { if (!g.offer) throw new Problem(409, 'There is no offer yet.'); return { stage: 'over', won: g.offer, by: 'offer', act: act('taken') }; }));
boxes.post('/api/portal/boxes/last', play(['final'], (g, b, setup) => { const swapped = setup.swap && b.swap === true, mine = swapped ? lastOther(g) : g.mine!; return { stage: 'over', swapped, mine, won: g.prizes[g.inside[mine]], by: 'box', bare: true, act: act('last', mine) }; }));
/* After an offer is taken: what they would have had. */
boxes.post('/api/portal/boxes/reveal', play(['over'], (g) => { if (g.bare) throw new Problem(409, 'The boxes are already open.'); return { bare: true, act: act('reveal', g.mine!) }; }));
/* Closing takes the game off the screen and forgets the player. The prizes stay for next time. */
boxes.post('/api/portal/boxes/close', step((_a, s) => ({ setup: s.setup, game: null })));
