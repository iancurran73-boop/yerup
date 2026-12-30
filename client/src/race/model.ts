// How a race is run. The finishing order is drawn by the server before the off; this file only decides how the horses
// get there. Everything comes from the seed, so every screen showing the race shows the same one, even after a reload.
import { louder, say, type Said } from './caller';

export type Call = Said & { at: number };   // at: when it starts, in ms from the off

export type RaceSpec = { seed: number; order: number[]; ms: number };   // order: horse indexes, winner first. ms: from the off to the winner crossing the line
export const LEAD_IN = 5000;      // in the stalls, counting down
export const RESULT_AT = 3600;    // from the winner crossing the line to the winner's screen
const PACE = 6.2;                 // horse lengths a second
const rng = (a: number) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

/* The last strides are shown in slow motion. Turns time on the clock (from the off, in ms) into race time (seconds). */
function clockwork(ms: number) {
  const step = 10, rates: number[] = [0], end = ms + 12000;
  const rate = (t: number) => 1 - 0.66 * smooth(ms - 2500, ms - 1500, t) * (1 - smooth(ms + 500, ms + 1300, t));
  for (let t = step; t <= end; t += step) rates.push(rates[rates.length - 1] + (rate(t - step / 2) * step) / 1000);
  return (clock: number) => { const k = clamp(clock / step, 0, rates.length - 1.001), i = Math.floor(k); return clock <= 0 ? 0 : rates[i] + (rates[i + 1] - rates[i]) * (k - i); };
}
const travelled = (r: number) => PACE * (r - 1.1 * (1 - Math.exp(-r / 1.1)));

export function makeRace({ seed, order, ms }: RaceSpec) {
  const toRace = clockwork(ms), total = toRace(ms), distance = travelled(total), n = order.length;
  const rank = order.reduce((m, h, i) => { m[h] = i; return m; }, [] as number[]);

  // A running plan: how far each horse is ahead of or behind the pace at any moment, ending in the drawn order.
  const plan = (random: () => number) => {
    const waves = Array.from({ length: n }, () => [[1.35, 15, 26], [0.75, 7.5, 12], [0.22, 3.4, 5]].map(([size, lo, hi]) => ({ size: size * (0.75 + random() * 0.5), speed: (Math.PI * 2) / (lo + random() * (hi - lo)), from: random() * Math.PI * 2 })));
    const gaps = [0]; for (let i = 1; i < n; i++) gaps.push(gaps[i - 1] - (i === 1 ? 0.1 + random() * 0.65 : 0.22 + random() * 0.72));
    const kick = 0.7 + random() * 0.1;   // when the run for home begins
    const gate = Array.from({ length: n }, () => random() * 0.35);
    return (h: number, r: number) => {
      const wander = waves[h].reduce((s, w) => s + w.size * Math.sin(w.from + w.speed * r), 0);
      const home = smooth(kick, 0.99, r / total);
      return smooth(0, 7, r) * ((1 - home) * wander + home * gaps[rank[h]]) - gate[h] * smooth(0, 1.2, r) * (1 - smooth(4, 9, r));
    };
  };
  const leaderAt = (p: ReturnType<typeof plan>, r: number) => { let best = 0, v = -99; for (let h = 0; h < n; h++) { const x = p(h, r); if (x > v) { v = x; best = h; } } return best; };
  /* Keep a plan that makes a good race: the lead changes hands, everyone is in the hunt at some point, and most races
     are won late. Some are not, so the crowd can never be sure. None of this touches who wins. */
  const good = (p: ReturnType<typeof plan>, late: boolean) => {
    let changes = 0, last = 0, was = -1; const seen = new Set<number>();
    for (let k = 0.08; k < 0.998; k += 0.012) {
      const r = k * total, xs = order.map((_, h) => p(h, r)), top = [...xs].sort((a, b) => b - a), lead = xs.indexOf(top[0]);
      xs.forEach((x, h) => { if (x >= top[2]) seen.add(h); });
      if (was >= 0 && lead !== was) { changes++; last = k; } was = lead;
    }
    return changes >= 5 && seen.size === n && (late ? last > 0.92 : true);
  };
  const random = rng(seed), late = random() < 0.7;
  let ahead = plan(rng(seed + 1));
  for (let k = 2; k < 600 && !good(ahead, late); k++) ahead = plan(rng(seed + k));

  const at = (h: number, r: number) => travelled(r) + ahead(h, r);
  const places = (r: number) => order.map((_, h) => h).sort((a, b) => at(b, r) - at(a, r));
  const lead = (r: number) => at(leaderAt(ahead, r), r);
  /* The camera keeps the whole field in shot, then eases to a stop on the line and lets them gallop through. */
  // The front and back of the field are taken softly: a hard first and last would jolt the camera whenever one horse takes over from another.
  const edge = (r: number, way: number) => { let sum = 0; for (let h = 0; h < n; h++) sum += Math.exp(way * 2.5 * ahead(h, r)); return (Math.log(sum) * way) / 2.5; };
  const WEIGHTS = Array.from({ length: 13 }, (_, i) => Math.cos(((i - 6) / 7) * Math.PI / 2) ** 2), WHOLE = WEIGHTS.reduce((a, b) => a + b, 0);
  const middle = (r: number) => 0.4 * edge(r, -1) + 0.6 * edge(r, 1);
  const camera = (r: number) => {
    let m = 0; for (let i = 0; i < 13; i++) m += (middle(Math.max(0, r + (i - 6) * 0.22)) * WEIGHTS[i]) / WHOLE;
    const follow = travelled(r) + m - 0.35, stop = distance - 0.15, gap = stop - follow, soft = 0.7;
    return gap > soft ? follow : stop - soft * Math.exp((gap - soft) / soft);
  };
  return { ms, total, distance, order, toRace, at, places, lead, camera, calls: commentary() };

  /* The commentator talks from the off to the line, and each call is about the race as it stands when they say it. */
  function commentary(): Call[] {
    const dice = rng(seed + 7919), out: Call[] = [], add = (at: number, said: Said) => { out.push({ at, ...said }); return said.long; };
    const now = (clock: number) => places(toRace(clock)), apart = (clock: number, a: number, b: number) => Math.abs(at(a, toRace(clock)) - at(b, toRace(clock)));
    const some = (...of: Said[]) => of[Math.floor(dice() * of.length)];
    add(-LEAD_IN + 100, some(say('stalls'), say('loaded'))); add(-2700, some(say('quiet'), say('pints'))); add(0, say('off')); add(1350, say('even'));
    let clock = 3100, front = -1, second = -1, half = false, turned = false, cheer = false; const end = ms - 6900, used: string[] = [], once = new Set<string>();
    while (clock < end) {
      // what is true now: who leads, how far ahead they are, and who has come through the field in the last few seconds
      const p = now(clock), before = now(Math.max(1500, clock - 4500)), late = smooth(0.55, 0.97, clock / ms), lift = (s: Said) => louder(s, 1 + 0.05 * late), leads = (long: number) => now(clock + long * 0.8)[0] === p[0];
      const gap = apart(clock, p[0], p[1]), mover = p.slice(0, 5).find((h, i) => i > 0 && before.indexOf(h) - i >= 3) ?? -1, back = p[n - 1]; let said: Said;
      if (!half && clock > ms * 0.47) { half = true; said = lift(say(['half', p[0]], ['from', p[1]])); }
      else if (!turned && clock > ms * 0.69) { turned = true; said = lift(say(['turn', p[0]], ['but', p[2]])); }
      else if (turned && !cheer) { cheer = true; said = lift(some(say('noise'), say('crowd'))); }
      else {
        const all: [string, boolean, () => Said][] = p[0] !== front && front >= 0
          ? [['front', true, () => say(['front', p[0]])], ['new', true, () => say(['new', p[0]])], ['here', true, () => say(['here', p[0]], ['past', p[1]])], ['takes', true, () => say(['takes', p[0]], ['from', p[1]])], ['hit', true, () => say(['hit', p[0]])], ['now', true, () => say(['now', p[0]], ['from', p[1]])]]
          : [['still', true, () => say(['still', p[0]], ['chase', p[1]])], ['hang', p[1] === second && gap < 0.8, () => say(['hang', p[1]])], ['clear', gap > 0.95, () => say(['clear', p[0]])], ['order', true, () => say(['one', p[0]], ['two', p[1]], ['then', p[2]])], ['between', gap < 0.7, () => say(['between', p[0]], ['and', p[1]])],
            ['creep', before.indexOf(p[2]) > 2, () => say(['creep', p[2]])], ['run', mover >= 0, () => say(['run', mover])], ['ground', mover >= 0, () => say(['ground', mover])], ['flying', mover >= 0 && clock > ms * 0.6, () => say(['flying', mover])],
            ['todo', clock < ms * 0.65, () => say(['todo', back])], ['pint', clock < ms * 0.6 && clock > ms * 0.2, () => say(['pint', back])], ['rear', clock < ms * 0.65, () => say(['rear', back])],
            ['blanket', apart(clock, p[0], p[4]) < 1.5, () => say('blanket')], ['anyone', apart(clock, p[0], p[4]) < 1.9 && clock > ms * 0.3, () => say('anyone')], ['what', clock > ms * 0.55, () => say('what')]];
        const RARE = ['pint', 'blanket', 'anyone', 'what', 'rear', 'todo'], can = all.filter(([id, ok, make]) => ok && !used.slice(-4).includes(id) && !once.has(id) && ((id !== 'still' && id !== 'clear') || leads(make().long)) && clock + make().long < end + 200); if (!can.length) { clock += 300; continue; }
        // somebody coming through the field is the story, so that is told first
        const story = can.filter(([id]) => ['run', 'ground', 'flying', 'creep', 'pint'].includes(id)), [id, , make] = story.length && dice() < 0.6 ? story[Math.floor(dice() * story.length)] : can[Math.floor(dice() * can.length)];
        used.push(id); if (RARE.includes(id)) once.add(id); said = lift(make());
      }
      front = p[0]; second = p[1];
      if (clock + said.long > end + 200) break;
      clock += add(clock, said) + (240 + dice() * 380) * (1 - 0.6 * late);
    }
    const f = now(ms - 6600), close = apart(ms - 4500, f[0], f[1]) < 0.9, z = now(ms - 2300), roar = louder(say(['goon', z[0]], ['goon', z[1]]), 1.06);
    add(ms - 6600, louder(say(['final', f[0]], [close ? 'neck' : 'but', f[1]]), 1.04));
    if (roar.long < 2650 && dice() < 0.5) add(ms - 2700, roar); else { add(ms - 2700, louder(say(['shout', z[0]], ['shout', z[1]]), 1.04)); add(ms - 920, say('line')); }
    add(ms + 60, say(['wins', order[0]])); add(ms + 1750, say(apart(ms, order[0], order[1]) < 0.3 ? 'close' : 'finish'));
    const read = say(['winner', order[0]], ['second', order[1]], ['third', order[2]]); add(ms + RESULT_AT + 500, read); add(ms + RESULT_AT + 1300 + read.long, say(['drinks', order[0]]));
    return out;
  }
}
export type Race = ReturnType<typeof makeRace>;
