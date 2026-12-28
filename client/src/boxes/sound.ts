// The sound of the box game: the host's voice, a real crowd, and a bell, a latch and a heartbeat made in the browser. Where the recordings came from is in client/public/boxes-credits.txt.
import { LINES } from './lines';
import { SPOKEN } from '../game/voice';
import { cues, tension, type BoxState } from './show';
import hostUrl from './audio/host.mp3?url';
import murmurUrl from './audio/murmur.mp3?url';
import applauseUrl from './audio/applause.mp3?url';
import gaspUrl from './audio/gasp.mp3?url';
import groanUrl from './audio/groan.mp3?url';
import oohUrl from './audio/ooh.mp3?url';
import cheerUrl from './audio/cheer.mp3?url';

const FILES = { host: [hostUrl, 24000], murmur: [murmurUrl, 32000], applause: [applauseUrl, 32000], gasp: [gaspUrl, 32000], groan: [groanUrl, 32000], ooh: [oohUrl, 32000], cheer: [cheerUrl, 32000] } as const;
type Name = keyof typeof FILES;
const bytes = async (url: string) => { if (!url.startsWith('data:')) { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} for ${url}`); return r.arrayBuffer(); } const raw = atob(url.slice(url.indexOf(',') + 1)), a = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i); return a.buffer; };
const ready: Partial<Record<Name, AudioBuffer>> = {}, asked = new Set<Name>();
/* Fetches and unpacks the recordings. Needs no tap. A file that fails is asked for again next time. */
export function loadSounds() {
  const Off = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext; if (!Off) return;
  for (const name of Object.keys(FILES) as Name[]) if (!asked.has(name) && (SPOKEN || name !== 'host')) { asked.add(name); (async () => { const [url, rate] = FILES[name]; ready[name] = await new Off(1, 1, rate).decodeAudioData(await bytes(url)); })().catch((e) => { asked.delete(name); console.info('Box game sound not loaded:', name, e); }); }
}

export class BoxSound {
  private ac: AudioContext; private room: GainNode; private voice: GainNode; private low: GainNode; private bed: GainNode | null = null; private did = new Set<string>(); private shots = new Set<AudioBufferSourceNode>(); private talking = 0; private beat = 0; private noise: AudioBuffer; private step = 0;
  constructor() {
    const AC = window.AudioContext || (window as any).webkitAudioContext; this.ac = new AC(); const gain = (v: number, to: AudioNode) => { const g = this.ac.createGain(); g.gain.value = v; g.connect(to); return g; };
    const squash = this.ac.createDynamicsCompressor(); squash.threshold.value = -12; squash.ratio.value = 5; squash.connect(this.ac.destination); const out = gain(0.85, squash); this.room = gain(1, out); this.voice = gain(1.3, out);
    // the note underneath: three strings a hair out of tune, opened up as it gets tense
    const dull = this.ac.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 420; this.low = gain(0, this.room); dull.connect(this.low); for (const f of [55, 55.4, 82.6]) { const o = this.ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(dull); o.start(); }
    this.noise = this.ac.createBuffer(1, this.ac.sampleRate, this.ac.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; loadSounds();
  }
  wake() { this.ac.resume().catch(() => {}); }
  get on() { return this.ac.state === 'running'; }
  private play(name: Name, to: AudioNode, loud: number, from = 0, long?: number) { const b = ready[name]; if (!b) return; const s = this.ac.createBufferSource(), g = this.ac.createGain(); s.buffer = b; g.gain.value = loud; s.connect(g); g.connect(to); s.start(0, from, long); this.shots.add(s); s.onended = () => { this.shots.delete(s); g.disconnect(); }; }
  private tone(f: number, at: number, long: number, loud: number, end = f) { const t = this.ac.currentTime + at, o = this.ac.createOscillator(), g = this.ac.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(end, t + long); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(loud, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0003, t + long); o.connect(g); g.connect(this.room); o.start(t); o.stop(t + long + 0.02); o.onended = () => g.disconnect(); }
  private click(at: number, freq: number, loud: number, long = 0.05) { const t = this.ac.currentTime + at, s = this.ac.createBufferSource(), f = this.ac.createBiquadFilter(), g = this.ac.createGain(); s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 2.5; g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.001, t + long); s.connect(f); f.connect(g); g.connect(this.room); s.start(t, 0.1, long + 0.02); s.onended = () => g.disconnect(); }
  /* A brass bar bell: the partials of a small bell, struck again and again. */
  private bell() { [0, 0.33, 0.66, 1.05, 1.5].forEach((at, k) => { [[1, 0.3, 2.6], [2.0, 0.17, 1.7], [2.41, 0.12, 1.3], [3.01, 0.1, 0.9], [4.2, 0.06, 0.6], [5.43, 0.04, 0.35]].forEach(([m, l, s]) => this.tone(930 * m, at, s, l * (k % 2 ? 0.75 : 1) * 0.6)); this.click(at, 3800, 0.35, 0.03); }); }
  private latch() { this.click(0, 2600, 0.8, 0.04); this.click(0.07, 1500, 0.6, 0.06); this.tone(170, 0.07, 0.09, 0.25, 90); for (let i = 0; i < 9; i++) this.click(0.24 + i * 0.045 + Math.random() * 0.02, 500 + i * 40, 0.1, 0.03); }
  /* Called on every frame with the time since this step began. */
  tick(s: BoxState, t: number) {
    if (!this.on) return; const now = this.ac.currentTime; if (this.step !== s.act.at) { this.step = s.act.at; this.did.clear(); }
    cues(s).forEach((c, i) => {
      if (t < c.at || t > c.at + 500 || this.did.has('' + i)) return; this.did.add('' + i);   // a cue missed by more than half a second is left out rather than played late
      if (c.say) { const l = LINES[c.say]; if (l && ready.host) { this.play('host', this.voice, 1, l[1], l[2]); this.talking = now + l[2]; } }
      else if (c.hit === 'bell') this.bell(); else if (c.hit === 'latch') this.latch(); else if (c.hit) this.play(c.hit, this.room, c.hit === 'cheer' ? 0.85 : 0.75);
    });
    if (!this.bed && ready.murmur) { const b = this.ac.createBufferSource(); this.bed = this.ac.createGain(); this.bed.gain.value = 0; b.buffer = ready.murmur; b.loop = true; b.loopStart = 0.25; b.loopEnd = 29.85; b.connect(this.bed); this.bed.connect(this.room); b.start(0, 1); }
    const tight = tension(s, t); this.bed?.gain.setTargetAtTime(0.3 * (1 - tight * 0.8), now, 0.4); this.low.gain.setTargetAtTime(tight * 0.11, now, tight ? 0.5 : 0.08); this.room.gain.setTargetAtTime(now < this.talking ? 0.6 : 1, now, now < this.talking ? 0.08 : 0.3);
    if (tight > 0.1 && now > this.beat) { this.tone(62, 0, 0.16, 0.5 * tight, 42); this.tone(56, 0.21, 0.16, 0.36 * tight, 40); this.beat = now + 1.05 - tight * 0.35; }
  }
  quiet() { const t = this.ac.currentTime; this.low.gain.setTargetAtTime(0, t, 0.1); this.bed?.gain.setTargetAtTime(0, t, 0.3); for (const s of this.shots) try { s.stop(); } catch { /* already over */ } this.shots.clear(); this.talking = 0; }
  close() { this.ac.close().catch(() => {}); }
}
