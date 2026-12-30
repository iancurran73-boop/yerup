// How a race is run. The finishing order is drawn by the server before the off; this file only decides how the horses
// get there. Everything comes from the seed, so every screen showing the race shows the same one, even after a reload.
import { louder, say, type Said } from './caller';
import { HOLD, PHOTO_AT, PLAIN, REPLAY_FOR, replayAt, resultAt, type Look } from './rules';

export type Call = Said & { at: number };   // at: when it starts, in ms from the off

/* race and final: where this one comes in a race night, if there is one. photo: the first two are a nose apart. */
export type RaceSpec = { seed: number; order: number[]; ms: number; photo?: boolean; race?: number; final?: boolean } & Partial<Look>;   // order: horse indexes, winner first. ms: from the off to the winner crossing the line
export const LEAD_IN = 5000;      // in the stalls, counting down
const PACE = 6.2;                 // horse lengths a second
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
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

export function makeRace({ seed, order, ms, photo = false, race = 0, final = false, kind = PLAIN.kind, sky = PLAIN.sky, jumps = false }: RaceSpec) {
  const toRace = clockwork(ms), total = toRace(ms), distance = travelled(total), n = order.length;
  const rank = order.reduce((m, h, i) => { m[h] = i; return m; }, [] as number[]);

  // A running plan: how far each horse is ahead of or behind the pace at any moment, ending in the drawn order.
  const plan = (random: () => number) => {
    const waves = Array.from({ length: n }, () => [[1.35, 15, 26], [0.75, 7.5, 12], [0.22, 3.4, 5]].map(([size, lo, hi]) => ({ size: size * (0.75 + random() * 0.5), speed: (Math.PI * 2) / (lo + random() * (hi - lo)), from: random() * Math.PI * 2 })));
    const gaps = [0]; for (let i = 1; i < n; i++) gaps.push(gaps[i - 1] - (i === 1 ? (photo ? 0.035 + random() * 0.05 : 0.24 + random() * 0.6) : 0.22 + random() * 0.72));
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
  /* What the pub screen shows at a moment: the race itself, then the finish frozen for a photo if it was tight, then the finish again in slow motion. */
  const result = resultAt(photo), again = ms + replayAt(photo);
  const shown = (clock: number): { r: number; on: 'race' | 'photo' | 'replay' } => {
    if (photo && clock >= ms + PHOTO_AT && clock < again) return { r: total - 0.012, on: 'photo' };
    if (clock >= again) { const k = clamp((clock - again) / REPLAY_FOR); return { r: mix(total - 1.25, total + 0.02, k), on: 'replay' }; }
    return { r: toRace(clock), on: 'race' };
  };
  /* Fences, as lengths from the start. Nobody falls: now and then somebody clips the top and keeps going. */
  const luck = rng(seed + 4242), fences = jumps ? [0.13, 0.27, 0.41, 0.535, 0.735, 0.865].map((k) => k * distance) : [], trips = fences.map((_, i) => (i && luck() < 0.6 ? Math.floor(luck() * n) : -1));
  /* Over a fence: how high off the ground, 0 to 1, which way the nose points, and a stumble on landing. x is how far past the fence, in lengths. */
  const WAY = 1.25, leap = (h: number, r: number) => {
    const x0 = at(h, r); for (let i = 0; i < fences.length; i++) { const x = x0 - fences[i]; if (x < -WAY || x > WAY + 2.2) continue; const up = Math.abs(x) < WAY ? 1 - (x / WAY) ** 2 : 0, y = up * up * (3 - 2 * up), trip = trips[i] === h ? Math.sin(Math.PI * clamp((x - WAY * 0.7) / 2.2)) ** 2 : 0; return { y, tip: Math.abs(x) < WAY ? -Math.sin((Math.PI * x) / WAY) * Math.cos((Math.PI * x) / WAY / 2) : 0, trip }; }
    return { y: 0, tip: 0, trip: 0 };
  };
  return { ms, total, distance, order, photo, kind, sky, jumps, result, again, shown, fences, leap, toRace, at, places, lead, camera, calls: commentary() };

  /* The commentator talks from the off to the line, and each call is about the race as it stands when they say it. */
  function commentary(): Call[] {
    const dice = rng(seed + 7919), out: Call[] = [], add = (at: number, said: Said) => { out.push({ at, ...said }); return said.long; };
    const now = (clock: number) => places(toRace(clock)), apart = (clock: number, a: number, b: number) => Math.abs(at(a, toRace(clock)) - at(b, toRace(clock)));
    const some = (...of: Said[]) => of[Math.floor(dice() * of.length)], horses = kind === 'horses';
    // before the off: who they are, then the hush
    const intro = final ? say('grand') : race ? say(['race', race - 1]) : kind === 'grannies' ? some(say('nans'), say('charged')) : kind === 'pigs' ? say('pigs') : kind === 'panto' ? say('panto') : sky === 'night' ? say('lights') : some(say('stalls'), say('loaded'));
    add(-LEAD_IN + 100, intro); add(-2700, (race || final) && !horses ? say(({ grannies: 'nans', pigs: 'pigs', panto: 'panto' } as const)[kind as 'pigs']) : kind === 'grannies' && dice() < 0.6 ? say('bags') : some(say('quiet'), say('pints'))); add(0, say('off')); add(1350, say('even'));
    let clock = 3100, front = -1, second = -1, half = false, turned = false, cheer = false; const end = ms - 6900, used: string[] = [], once = new Set<string>();
    // when the leader reaches each fence, on the clock
    const jumpAt = fences.map((f) => { let a = 0, b = ms; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; lead(toRace(m)) < f ? (a = m) : (b = m); } return a; }), ramps = kind === 'grannies', told = new Set<number>();
    while (clock < end) {
      // what is true now: who leads, how far ahead they are, and who has come through the field in the last few seconds
      const p = now(clock), before = now(Math.max(1500, clock - 4500)), late = smooth(0.55, 0.97, clock / ms), lift = (s: Said) => louder(s, 1 + 0.05 * late), leads = (long: number) => now(clock + long * 0.8)[0] === p[0];
      const gap = apart(clock, p[0], p[1]), mover = p.slice(0, 5).find((h, i) => i > 0 && before.indexOf(h) - i >= 3) ?? -1, back = p[n - 1]; let said: Said;
      const fence = jumpAt.findIndex((t, i) => !told.has(i) && (i === 0 || i === fences.length - 1 ? clock > t - 2300 && clock < t - 300 : clock > t + 500 && clock < t + 2600));
      if (fence >= 0) {
        told.add(fence); const hit = trips[fence], best = p.slice(0, 3)[Math.floor(dice() * 3)];
        said = lift(fence === 0 ? say(ramps ? 'ramp' : 'fence') : fence === fences.length - 1 && !ramps ? say('lastf') : hit >= 0 && !ramps ? say(['trip', hit]) : dice() < 0.6 ? say(['jump', best]) : say(ramps ? 'up' : 'over'));
      }
      else if (!half && clock > ms * 0.47) { half = true; said = lift(say(['half', p[0]], ['from', p[1]])); }
      else if (!turned && clock > ms * 0.69) { turned = true; said = lift(say(['turn', p[0]], ['but', p[2]])); }
      else if (turned && !cheer) { cheer = true; said = lift(some(say('noise'), say('crowd'))); }
      else {
        const early = clock < ms * 0.65, middle = early && clock > ms * 0.16;
        const all: [string, boolean, () => Said][] = p[0] !== front && front >= 0
          ? [['front', true, () => say(['front', p[0]])], ['new', true, () => say(['new', p[0]])], ['here', true, () => say(['here', p[0]], ['past', p[1]])], ['takes', true, () => say(['takes', p[0]], ['from', p[1]])], ['hit', true, () => say(['hit', p[0]])], ['now', true, () => say(['now', p[0]], ['from', p[1]])]]
          : [['still', true, () => say(['still', p[0]], ['chase', p[1]])], ['hang', p[1] === second && gap < 0.8, () => say(['hang', p[1]])], ['clear', gap > 0.95, () => say(['clear', p[0]])], ['order', true, () => say(['one', p[0]], ['two', p[1]], ['then', p[2]])], ['between', gap < 0.7, () => say(['between', p[0]], ['and', p[1]])],
            ['creep', before.indexOf(p[2]) > 2, () => say(['creep', p[2]])], ['run', mover >= 0, () => say(['run', mover])], ['ground', mover >= 0, () => say(['ground', mover])], ['flying', mover >= 0 && clock > ms * 0.6, () => say(['flying', mover])],
            ['todo', early, () => say(['todo', back])], ['pint', horses && middle, () => say(['pint', back])], ['rear', early, () => say(['rear', back])],
            ['blanket', apart(clock, p[0], p[4]) < 1.5, () => say('blanket')], ['anyone', apart(clock, p[0], p[4]) < 1.9 && clock > ms * 0.3, () => say('anyone')], ['what', clock > ms * 0.55, () => say('what')],
            ['rain', sky === 'rain' && middle, () => say('rain')], ['snow', sky === 'snow' && middle, () => say('snow')], ['lights', sky === 'night' && middle && (race > 0 || !horses), () => say('lights')],
            // the jokes that go with whoever is running
            ['bingo', kind === 'grannies' && middle, () => say(['bingo', p[0]])], ['tea', kind === 'grannies' && middle, () => say(['tea', back])], ['horn', kind === 'grannies', () => say(['horn', p[1]])], ['pace', kind === 'grannies', () => say('pace')], ['brakes', kind === 'grannies' && !early, () => say('brakes')],
            ['dinner', kind === 'pigs', () => say(['dinner', p[0]])], ['mud', kind === 'pigs' && middle, () => say(['mud', back])], ['food', kind === 'pigs', () => say('food')], ['bacon', kind === 'pigs' && !early, () => say('bacon')],
            ['legs', kind === 'panto' && middle, () => say(['legs', back])], ['apart', kind === 'panto' && middle, () => say(['apart', p[n - 2]])], ['behind', kind === 'panto' && gap < 1, () => say('behind')], ['ohno', kind === 'panto' && !early, () => say('ohno')]];
        const JOKES = ['bingo', 'tea', 'horn', 'pace', 'brakes', 'dinner', 'mud', 'food', 'bacon', 'legs', 'apart', 'behind', 'ohno', 'rain', 'snow', 'lights'], RARE = ['pint', 'blanket', 'anyone', 'what', 'rear', 'todo', ...JOKES];
        const can = all.filter(([id, ok, make]) => ok && !used.slice(-4).includes(id) && !once.has(id) && ((id !== 'still' && id !== 'clear') || leads(make().long)) && clock + make().long < end + 200); if (!can.length) { clock += 300; continue; }
        // somebody coming through the field is the story, so that is told first
        const story = can.filter(([id]) => ['run', 'ground', 'flying', 'creep', 'pint'].includes(id)), joke = can.filter(([id]) => JOKES.includes(id)), pool = joke.length && dice() < 0.5 ? joke : story.length && dice() < 0.6 ? story : can, [id, , make] = pool[Math.floor(dice() * pool.length)];
        used.push(id); if (RARE.includes(id)) once.add(id); said = lift(make());
      }
      front = p[0]; second = p[1];
      if (clock + said.long > end + 200) break;
      clock += add(clock, said) + (240 + dice() * 380) * (1 - 0.6 * late);
    }
    const f = now(ms - 6600), close = apart(ms - 4500, f[0], f[1]) < 0.9, z = now(ms - 2300), roar = louder(say(['goon', z[0]], ['goon', z[1]]), 1.06);
    add(ms - 6600, louder(say(['final', f[0]], [close ? 'neck' : 'but', f[1]]), 1.04));
    if (roar.long < 2650 && dice() < 0.5) add(ms - 2700, roar); else { add(ms - 2700, louder(say(['shout', z[0]], ['shout', z[1]]), 1.04)); add(ms - 920, say('line')); }
    // a tight finish is not called until the slow motion has shown it
    const wins = say(['wins', order[0]]), read = say(['winner', order[0]], ['second', order[1]], ['third', order[2]]);
    if (photo) { const what = say('photo'); add(ms + 60, what); add(ms + PHOTO_AT + 500, say('tight')); add(ms + PHOTO_AT + 2450, say('judge')); add(again + 160, say('again')); add(ms + result - HOLD - 60, wins); }
    else { add(ms + 60, wins); add(ms + 1650, say(apart(ms, order[0], order[1]) < 0.3 ? 'close' : 'finish')); add(again + 460, say('again')); }
    const from = ms + result + (photo ? 900 : 500); if (!photo) add(from, read); else add(from, say(['second', order[1]], ['third', order[2]]));
    add(from + 800 + (photo ? say(['second', order[1]], ['third', order[2]]).long : read.long), say(['drinks', order[0]]));
    return out;
  }
}
export type Race = ReturnType<typeof makeRace>;
