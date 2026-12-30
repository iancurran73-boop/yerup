// The sound of the race: recorded hoofs and crowd, and the commentator, all kept in step with the picture. Where each recording came from is in client/public/race-credits.txt.
// Scooters, pigs, coconuts, rain and sleigh bells are made on the spot.
// If the recordings can't be loaded, hoofs and a crowd are made on the spot instead, without the commentator.
import type { Race } from './model';
import { PHOTO_AT } from './rules';
import { GAP } from './caller';
import voiceUrl from './audio/commentator.mp3?url';
import packUrl from './audio/pack.mp3?url';
import nearUrl from './audio/near.mp3?url';
import calmUrl from './audio/calm.mp3?url';
import livelyUrl from './audio/lively.mp3?url';
import riseUrl from './audio/rise.mp3?url';
import eruptUrl from './audio/erupt.mp3?url';
import cheerUrl from './audio/cheer.mp3?url';
import neighUrl from './audio/neigh.mp3?url';

const FILES = { voice: [voiceUrl, 24000], pack: [packUrl, 32000], near: [nearUrl, 32000], calm: [calmUrl, 32000], lively: [livelyUrl, 32000], rise: [riseUrl, 32000], erupt: [eruptUrl, 32000], cheer: [cheerUrl, 32000], neigh: [neighUrl, 32000] } as const;
type Name = keyof typeof FILES;
// The parts that go round and round: each file has a quarter of a second to spare at both ends, so the join can't be heard.
const EDGE = 0.25, LOOPS = { pack: 7.8260625, near: 5.217375, calm: 29.6, lively: 23.6 };
const bytes = async (url: string) => { if (!url.startsWith('data:')) { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} for ${url}`); return r.arrayBuffer(); } const raw = atob(url.slice(url.indexOf(',') + 1)), a = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i); return a.buffer; };
const ready: Partial<Record<Name, AudioBuffer>> = {}; let asked = false;
/* Fetches and unpacks the recordings. Needs no tap, so it is done while the runners are on show. A file that fails is asked for again next time. */
export function loadSounds() {
  if (asked) return; asked = true; const Off = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext; if (!Off) return;
  for (const name of Object.keys(FILES) as Name[]) (async () => { const [url, rate] = FILES[name]; ready[name] = await new Off(1, 1, rate).decodeAudioData(await bytes(url)); })().catch((e) => { asked = false; console.info('Race sound not loaded:', name, e); });
}

export class RaceSound {
  private ac: AudioContext; private out: GainNode; private place: GainNode; private voice: GainNode; private crowd: GainNode; private tone: BiquadFilterNode; private noise: AudioBuffer; private next = 0; private word = 0; private did = new Set<string>();
  private loops: Partial<Record<keyof typeof LOOPS, { s: AudioBufferSourceNode; g: GainNode }>> = {}; private shots = new Set<AudioBufferSourceNode>(); private talking = 0;
  constructor() {
    const AC = window.AudioContext || (window as any).webkitAudioContext; this.ac = new AC(); const gain = (v: number, to: AudioNode) => { const g = this.ac.createGain(); g.gain.value = v; g.connect(to); return g; };
    const squash = this.ac.createDynamicsCompressor(); squash.threshold.value = -12; squash.ratio.value = 5; squash.connect(this.ac.destination);
    this.out = gain(0.8, squash); this.place = gain(1, this.out); this.voice = gain(1.25, this.out);
    // the commentator comes back faintly off the grandstand, as he would over a course's loudspeakers
    const late = this.ac.createDelay(0.5), dull = this.ac.createBiquadFilter(), back = gain(0.13, this.out); late.delayTime.value = 0.115; dull.type = 'lowpass'; dull.frequency.value = 1900; this.voice.connect(late); late.connect(dull); dull.connect(back);
    this.noise = this.ac.createBuffer(1, this.ac.sampleRate * 3, this.ac.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.crowd = gain(0, this.place); this.tone = this.ac.createBiquadFilter(); this.tone.type = 'bandpass'; this.tone.frequency.value = 520; this.tone.Q.value = 0.7;
    const roar = this.ac.createBufferSource(); roar.buffer = this.noise; roar.loop = true; roar.connect(this.tone); this.tone.connect(this.crowd); roar.start(); loadSounds();
  }
  wake() { this.ac.resume().catch(() => {}); }
  get on() { return this.ac.state === 'running'; }
  private play(name: Name, to: AudioNode, loud: number, at = 0, from = 0, long?: number, rate = 1) {
    const b = ready[name]; if (!b) return false; const s = this.ac.createBufferSource(), g = this.ac.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = loud; s.connect(g); g.connect(to); s.start(this.ac.currentTime + at, from, long); this.shots.add(s); s.onended = () => { this.shots.delete(s); g.disconnect(); }; return true;
  }
  private loop(name: keyof typeof LOOPS, loud: number, ease: number, rate = 1) {
    let l = this.loops[name];
    if (!l) { const b = ready[name]; if (!b) return false; const s = this.ac.createBufferSource(), g = this.ac.createGain(); s.buffer = b; s.loop = true; s.loopStart = EDGE; s.loopEnd = EDGE + LOOPS[name]; g.gain.value = 0; s.connect(g); g.connect(this.place); s.start(0, EDGE + Math.random() * LOOPS[name]); l = this.loops[name] = { s, g }; }
    l.g.gain.setTargetAtTime(loud, this.ac.currentTime, ease); l.s.playbackRate.setTargetAtTime(rate, this.ac.currentTime, 0.08); return true;
  }
  private thud(t: number, loud: number, pitch: number) {
    const o = this.ac.createOscillator(), g = this.ac.createGain(); o.frequency.setValueAtTime(pitch, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.07); g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.connect(g); g.connect(this.place); o.start(t); o.stop(t + 0.11);
  }
  private ring(freq: number, long: number, loud: number, at = 0) { const t = this.ac.currentTime + at; [1, 2.76, 5.4].forEach((m, i) => { const o = this.ac.createOscillator(), g = this.ac.createGain(); o.frequency.value = freq * m; g.gain.setValueAtTime(loud / (1 + i * 2), t); g.gain.exponentialRampToValueAtTime(0.0005, t + long / (1 + i)); o.connect(g); g.connect(this.place); o.start(t); o.stop(t + long); }); }
  private clang() { const t = this.ac.currentTime; for (const [at, loud] of [[0, 0.8], [0.045, 0.5]]) { const n = this.ac.createBufferSource(), f = this.ac.createBiquadFilter(), g = this.ac.createGain(); n.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.8; g.gain.setValueAtTime(loud, t + at); g.gain.exponentialRampToValueAtTime(0.001, t + at + 0.16); n.connect(f); f.connect(g); g.connect(this.place); n.start(t + at, at, 0.2); this.thud(t + at, loud, 150); } }
  /* Two blasts on a scooter's horn. */
  private horn(loud: number, pitch: number) { const t = this.ac.currentTime; for (const at of [0, 0.2]) for (const f of [pitch, pitch * 1.26]) { const o = this.ac.createOscillator(), g = this.ac.createGain(), l = this.ac.createBiquadFilter(); o.type = 'square'; o.frequency.value = f; l.type = 'lowpass'; l.frequency.value = 1700; g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(loud, t + at + 0.012); g.gain.setValueAtTime(loud, t + at + 0.12); g.gain.linearRampToValueAtTime(0, t + at + 0.15); o.connect(l); l.connect(g); g.connect(this.place); o.start(t + at); o.stop(t + at + 0.16); } }
  /* A grunt, or a squeal: a buzz and a breath through a snout. */
  private oink(loud: number, squeal: boolean) {
    const t = this.ac.currentTime, long = squeal ? 0.42 : 0.2, o = this.ac.createOscillator(), n = this.ac.createBufferSource(), rough = this.ac.createOscillator(), depth = this.ac.createGain(), body = this.ac.createGain(), g = this.ac.createGain(), base = squeal ? 620 + Math.random() * 200 : 88 + Math.random() * 45;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * (squeal ? 1.7 : 1.35), t + long * 0.45); o.frequency.linearRampToValueAtTime(base * 0.85, t + long); n.buffer = this.noise; rough.frequency.value = squeal ? 70 : 38; depth.gain.value = 0.5; body.gain.value = 0.55; rough.connect(depth); depth.connect(body.gain);
    const air = this.ac.createGain(); air.gain.value = squeal ? 0.25 : 0.5; o.connect(body); n.connect(air); air.connect(body); for (const [f, q, v] of squeal ? [[1500, 3, 1], [2900, 4, 0.6]] : [[430, 4, 1.6], [1050, 5, 1], [2300, 4, 0.35]]) { const b = this.ac.createBiquadFilter(), k = this.ac.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; k.gain.value = v; body.connect(b); b.connect(k); k.connect(g); }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.03); g.gain.setValueAtTime(loud, t + long * 0.6); g.gain.exponentialRampToValueAtTime(0.001, t + long); g.connect(this.place); for (const x of [o, n, rough]) { x.start(t); x.stop(t + long + 0.02); } o.onended = () => g.disconnect();
  }
  /* Half a coconut on a hard floor. */
  private clop(t: number, loud: number, pitch: number) { const n = this.ac.createBufferSource(), f = this.ac.createBiquadFilter(), g = this.ac.createGain(); n.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = pitch; f.Q.value = 9; g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.075); n.connect(f); f.connect(g); g.connect(this.place); n.start(t, Math.random() * 2, 0.09); n.onended = () => g.disconnect(); }
  private bell(t: number, loud: number) { for (const f of [4186, 5274, 6645]) { const o = this.ac.createOscillator(), g = this.ac.createGain(); o.frequency.value = f * (0.99 + Math.random() * 0.02); g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0004, t + 0.16); o.connect(g); g.connect(this.place); o.start(t); o.stop(t + 0.17); o.onended = () => g.disconnect(); } }
  /* Sounds that hold a note: eight little motors, and rain on the roof of the stand. */
  private motors: { g: GainNode; o: OscillatorNode[] } | null = null; private wet: GainNode | null = null;
  private hum(loud: number, rate: number) {
    if (!this.motors) { if (loud <= 0) return; const g = this.ac.createGain(), l = this.ac.createBiquadFilter(); g.gain.value = 0; l.type = 'lowpass'; l.frequency.value = 1500; l.connect(g); g.connect(this.place); const o = [118, 123, 131, 349, 362].map((f, i) => { const x = this.ac.createOscillator(), k = this.ac.createGain(); x.type = i < 3 ? 'sawtooth' : 'triangle'; x.frequency.value = f; k.gain.value = i < 3 ? 0.3 : 0.42; x.connect(k); k.connect(l); x.start(); return x; }); this.motors = { g, o }; }
    const t = this.ac.currentTime; this.motors.g.gain.setTargetAtTime(loud, t, 0.12); this.motors.o.forEach((x, i) => x.frequency.setTargetAtTime([118, 123, 131, 349, 362][i] * (0.35 + 0.95 * rate) * (1 + 0.025 * Math.sin(t * (1.3 + i * 0.7))), t, 0.15));
  }
  private rain(loud: number) { if (!this.wet) { if (loud <= 0) return; const n = this.ac.createBufferSource(), f = this.ac.createBiquadFilter(), h = this.ac.createBiquadFilter(); this.wet = this.ac.createGain(); this.wet.gain.value = 0; n.buffer = this.noise; n.loop = true; h.type = 'highpass'; h.frequency.value = 900; f.type = 'lowpass'; f.frequency.value = 6500; n.connect(h); h.connect(f); f.connect(this.wet); this.wet.connect(this.place); n.start(); } this.wet.gain.setTargetAtTime(loud, this.ac.currentTime, 0.5); }
  private once(what: string, fn: () => void) { if (!this.did.has(what)) { this.did.add(what); fn(); } }
  private hush() { for (const s of this.shots) try { s.stop(); } catch { /* already over */ } this.shots.clear(); this.talking = 0; }
  reset() { this.did.clear(); this.next = this.word = 0; this.hush(); }
  /* Called on every frame with the race clock, so the sound can never drift from the picture. rate is under 1 in slow motion. */
  tick(clock: number, race: Pick<Race, 'ms' | 'calls' | 'kind' | 'sky' | 'photo' | 'result' | 'again'>, rate: number) {
    if (!this.on) return; const { ms, calls, kind, sky, photo } = race, end = ms + race.result, t = this.ac.currentTime, near = Math.min(1, Math.max(0, clock / ms)), last = Math.min(1, Math.max(0, (clock - ms * 0.72) / (ms * 0.28))), after = clock - ms;
    // the commentator. A line that should have started a while ago is left out rather than said late.
    calls.forEach((c, i) => { if (clock >= c.at && clock < c.at + 450) this.once('say' + i, () => { let at = 0; for (const [from, long] of c.clips) { this.play('voice', this.voice, 1, at, from, long, c.rate); at += (long + GAP / 1000) / c.rate; } if (ready.voice) this.talking = t + at; }); });
    this.place.gain.setTargetAtTime(t < this.talking ? 0.62 : 1, t, t < this.talking ? 0.08 : 0.35);
    // the crowd: a murmur, then more and more of them on their feet, then the roar
    const // a photo finish hushes them until the result
      since = photo ? clock - end : after, calm = this.loop('calm', clock < ms ? 0.34 + 0.2 * near : 0.4, 0.5), lively = this.loop('lively', clock < 0 ? 0.03 : clock < ms ? 0.08 + 0.2 * near + 0.75 * last ** 1.5 : since < 0 ? Math.max(0.05, 0.9 * Math.exp(-after / 900)) : Math.max(0.1, 0.9 * Math.exp(-since / 5000)), 0.4), real = calm && lively;
    this.crowd.gain.setTargetAtTime(real ? 0 : clock < 0 ? 0.05 : clock < ms ? 0.07 + 0.3 * near ** 3 : Math.max(0.02, 0.6 * Math.exp(-(since < 0 ? after * 3 : since) / 4200)), t, 0.3); this.tone.frequency.setTargetAtTime(clock < ms ? 480 + 420 * near ** 2 : 1050, t, 0.25);
    if (clock > -3300 && clock < -2900) this.once('neigh', () => { if (kind === 'grannies') this.horn(0.09, 440); else if (kind === 'pigs') { this.oink(0.5, true); } else this.play('neigh', this.place, 0.55); });
    if (clock >= 0 && clock < 500) this.once('off', () => { this.clang(); for (let i = 0; i < 6; i++) this.ring(1180, 0.6, 0.1, i * 0.11); this.play('cheer', this.place, 0.3, 0.1); });
    if (after > -6600 && after < -6000) this.once('rise', () => this.play('rise', this.place, 0.7));
    if (after >= 0 && after < 600) this.once('line', () => { if (photo) this.play('cheer', this.place, 0.35); else { this.play('erupt', this.place, 0.95, 0, 0.75); this.play('cheer', this.place, 0.6, 5.5); } });
    if (clock >= end && clock < end + 600) this.once('won', () => { if (photo) { this.play('erupt', this.place, 1, 0, 0.75); this.play('cheer', this.place, 0.6, 5.5); } else this.play('cheer', this.place, 0.6); });
    // the hoofs: the whole field rolling along, and one horse close by
    const replay = clock >= race.again && clock < end, going = clock > 60 && (after < (photo ? PHOTO_AT : 2700) || replay), build = Math.min(1, clock / 1500), pace = Math.max(0.42, rate) * (0.86 + 0.14 * build), loud = !going ? 0 : replay ? 0.55 : build * (after > 0 ? Math.max(0, 1 - after / 3000) : 1);
    const hoofs = kind === 'horses' ? 1 : kind === 'pigs' ? 0.55 : 0, field = this.loop('pack', hoofs * loud * (0.55 + 0.4 * last), 0.12, pace * (kind === 'pigs' ? 1.25 : 1)); this.loop('near', hoofs * loud * (0.22 + 0.4 * last), 0.12, pace * (kind === 'pigs' ? 1.25 : 1));
    this.hum(kind === 'grannies' ? (clock > -3000 && clock < 60 ? 0.05 : loud * (0.17 + 0.07 * last)) : 0, going ? rate : 0); this.rain(sky === 'rain' && clock < end + 6000 ? 0.075 : 0);
    // a word from the runners every now and then
    if (going && !replay && clock > this.word) { if (this.word) { if (kind === 'grannies') this.horn(0.03 + 0.03 * Math.random(), 380 + Math.random() * 170); if (kind === 'pigs') this.oink(0.22 + 0.3 * Math.random(), Math.random() < 0.22); } this.word = clock + (kind === 'pigs' ? 350 + Math.random() * 900 : 1500 + Math.random() * 3200); }
    if (going && (kind === 'panto' || sky === 'snow')) { const beat = 0.3 / Math.max(0.3, rate); if (this.next < t) this.next = t + 0.02; while (this.next < t + 0.12) { if (kind === 'panto') { this.clop(this.next, loud * 1.9, 780); this.clop(this.next + beat * 0.42, loud * 1.4, 1050); this.clop(this.next + beat * 0.2, loud * 0.7, 640); } if (sky === 'snow') this.bell(this.next, loud * 0.012); this.next += beat; } }
    if (going && hoofs && !field && sky !== 'snow') { const beat = 0.435 / Math.max(0.3, rate); if (this.next < t) this.next = t + 0.02; while (this.next < t + 0.12) { const k = (0.16 + 0.22 * near) * (after > 0 ? 0.6 : 1); [0, 0.11, 0.4, 0.53].forEach((p, i) => { this.thud(this.next + p * beat, k * (i === 3 ? 1.2 : 0.85), 105 + i * 9); this.thud(this.next + (p + 0.2 + Math.random() * 0.12) * beat, k * 0.45, 130); }); this.next += beat; } }
  }
  quiet() { const t = this.ac.currentTime; this.crowd.gain.setTargetAtTime(0, t, 0.3); for (const g of [...Object.values(this.loops).map((l) => l!.g), this.motors?.g, this.wet]) g?.gain.setTargetAtTime(0, t, 0.3); this.hush(); }
  close() { this.ac.close().catch(() => {}); }
}
