// What happens when on the pub screen. The picture, the captions and the sound all read their cues from here, so they can't drift apart.
import { LAST_AT, OPEN_MS, OTHER_AT, SHOWN_AT, worth } from './rules';
import { LINES } from './lines';

export type BoxState = {
  title: string; caller: string; stage: 'pick' | 'open' | 'offer' | 'final' | 'over'; player: string; prizes: string[]; mine: number | null; opened: { box: number; prize: number }[]; toGo: number; offer: string; refused: string[];
  swapped: boolean; swap: boolean; won: string; by: 'offer' | 'box' | ''; bare: boolean; inside: number[] | null; act: { kind: 'start' | 'mine' | 'open' | 'offer' | 'no' | 'skip' | 'taken' | 'last' | 'reveal'; at: number; box?: number; elapsed: number };
};
export type Cue = { at: number; say?: string; hit?: 'latch' | 'bell' | 'applause' | 'gasp' | 'groan' | 'ooh' | 'cheer' };
export const REVEAL_AT = 3000;

export const otherBox = (s: BoxState) => s.prizes.findIndex((_, i) => i !== s.mine && !s.opened.some((o) => o.box === i));
/* When this step's lid starts to lift, and the box it belongs to. The last box is followed by the other one. */
export const lids = (s: BoxState): { box: number; prize: number; at: number }[] => {
  const { kind, box } = s.act, o = kind === 'last' || kind === 'reveal' ? otherBox(s) : -1;
  if (kind === 'open') { const it = s.opened.find((x) => x.box === box); return it ? [{ ...it, at: SHOWN_AT }] : []; }
  if (kind === 'last') return [{ box: s.mine!, prize: s.inside![s.mine!], at: LAST_AT }, { box: o, prize: s.inside![o], at: OTHER_AT }];
  if (kind === 'reveal') return [{ box: s.mine!, prize: s.inside![s.mine!], at: REVEAL_AT }];
  return [];
};

/* The words and noises for a step. A different line each time, chosen by the box so that every screen says the same. */
export function cues(s: BoxState): Cue[] {
  const { kind, box = 0 } = s.act, n = s.prizes.length, next = (at: number): Cue[] => (s.stage === 'final' ? (s.swap ? [{ at, say: 'final' }] : []) : s.stage === 'open' && s.toGo > 0 ? [{ at, say: 'go' + s.toGo }] : []);
  if (kind === 'start') return [{ at: 300, hit: 'applause' }, { at: 2200, say: 'pick' }];
  if (kind === 'mine') return [{ at: 200, say: `box${box + 1}` }, { at: 2200, say: 'mine' }, ...next(5600)];
  if (kind === 'open') {
    const w = worth(lids(s)[0]?.prize ?? 0, n), k = (box % 3) + 1, two = (box % 2) + 1;
    return [{ at: 150, say: `box${box + 1}` }, { at: SHOWN_AT - 750, hit: 'latch' }, { at: SHOWN_AT + 50, hit: w === 0 ? 'applause' : w === 1 ? 'ooh' : 'groan' }, { at: SHOWN_AT + 900, say: w === 0 ? 'low' + k : w === 1 ? 'mid' + two : 'high' + k }, ...next(OPEN_MS + 200)];
  }
  if (kind === 'offer') return [{ at: 0, hit: 'bell' }, { at: 1000, say: 'bell' }, { at: 2900, hit: 'ooh' }, { at: 4300, say: 'ask' }];
  if (kind === 'no') return [{ at: 200, say: 'no' }, { at: 700, hit: 'cheer' }, ...next(3600)];
  if (kind === 'skip') return next(300);
  if (kind === 'taken') return [{ at: 200, say: 'taken' }, { at: 500, hit: 'cheer' }];
  if (kind === 'last') { const top = worth(s.inside![s.mine!], n); return [...(s.swap ? [{ at: 200, say: s.swapped ? 'swap' : 'keep' }] : []), { at: 2000, say: 'last' }, { at: LAST_AT - 750, hit: 'latch' }, { at: LAST_AT + 50, hit: top === 0 ? 'groan' : 'cheer' }, { at: LAST_AT + 1300, say: 'won' }, { at: OTHER_AT - 750, hit: 'latch' }, { at: OTHER_AT + 50, hit: 'gasp' }]; }
  return [{ at: 200, say: 'so' }, { at: REVEAL_AT - 750, hit: 'latch' }, { at: REVEAL_AT + 50, hit: 'gasp' }];
}
export const lineOf = (key: string) => LINES[key]?.[0] || '', lengthOf = (key: string) => (LINES[key]?.[2] || 0) * 1000;
/* What is being said at this moment, for the caption. */
export const saying = (list: Cue[], t: number) => { const c = list.filter((x) => x.say && x.at <= t && t < x.at + lengthOf(x.say) + 700).pop(); return c ? lineOf(c.say!) : ''; };
/* How tense it is, from 0 to 1: up while a lid is about to lift, gone the moment it does. */
export const tension = (s: BoxState, t: number) => { const l = lids(s).filter((x) => s.act.kind !== 'last' || x.at !== OTHER_AT).find((x) => t < x.at - 600); if (l) return Math.min(1, Math.max(0, t / (l.at - 600))) * (s.act.kind === 'last' ? 1 : 0.6); return s.stage === 'offer' && s.offer && t > 3500 ? 0.55 : s.stage === 'final' && t > OPEN_MS ? 0.4 : 0; };
