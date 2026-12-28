// The whole race on a screen: the runners, the race itself and the winner. Used by the pub TV.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { HORSES } from './horses';
import { makeRace, RESULT_AT, type Race } from './model';
import { drawHorse, drawRace, drawWinner, makeView, newStage } from './draw';
import { loadSounds, RaceSound } from './sound';
import type { Stage3D } from './scene3d';
import { settle, sharp, watch } from '../game/steady';
import '../styles/race.css';

export type RaceState = { stage: 'lineup' | 'running'; names?: string[]; backers: string[]; prize: string; cause: string; id?: number; elapsed?: number; seed?: number; order?: number[]; ms?: number };
const tint = (k: number) => ({ '--h': HORSES[k].colour, '--n': HORSES[k].on }) as CSSProperties;
const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* A horse standing in the parade ring, for its card. */
function Portrait({ k }: { k: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, x = c.getContext('2d')!; let raf = 0, last = 0;
    const paint = (now: number) => {
      if (now - last > 40) { last = now; const d = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const s = Math.min(w / 262, h / 246); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.translate(w / 2 + 112 * s, h - 8 * s); x.scale(s, s); x.fillStyle = 'rgba(0,0,0,.16)'; x.beginPath(); x.ellipse(-116, 1, 92, 6, 0, 0, 7); x.fill(); drawHorse(x, HORSES[k], k, 0, 0, 0, now / 1000); }
      if (!calm()) raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint); const again = () => { last = 0; if (calm()) paint(performance.now() + 100); }; addEventListener('resize', again);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', again); };
  }, [k]);
  return <canvas ref={ref} aria-hidden="true" />;
}

type Card = { names?: string[]; backers: string[]; prize: string; cause: string };
const called = (names: string[] | undefined, k: number) => names?.[k] || HORSES[k].name;
function Lineup({ names, backers, prize, cause, corner, pictures }: Card & { corner?: ReactNode; pictures: string[] | null }) {
  return (
    <div className="rc-line">
      <header><h1>Pick your horse</h1>{corner}<div className="rc-terms">{prize && <p className="rc-prize">Winner gets <b>{prize}</b></p>}{cause && <p>Raising money for <b>{cause}</b></p>}</div></header>
      <ol>{HORSES.map((_, k) => <li key={k} style={tint(k)}><i>{k + 1}</i>{pictures ? <img src={pictures[k]} alt="" /> : <Portrait k={k} />}<div><b>{called(names, k)}</b><span className={backers[k] ? 'on' : ''}>{backers[k] || 'Still free'}</span></div></li>)}</ol>
    </div>
  );
}

type Hud = { places: number[]; call: string; togo: string; count: number; won: boolean };
export default function RaceShow({ state, accent = '#FF7A5C', sign = 'Yer Up', sound, corner, onWon }: { state: RaceState; corner?: ReactNode; accent?: string; sign?: string; sound?: RaceSound | null; onWon?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), deep = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), won = useRef(onWon); won.current = onWon;
  const running = state.stage === 'running', key = running ? `${state.id}` : '';
  const race = useMemo<Race | null>(() => (running ? makeRace({ seed: state.seed!, order: state.order!, ms: state.ms! }) : null), [key]);
  const [hud, setHud] = useState<Hud>({ places: HORSES.map((_, k) => k), call: '', togo: '', count: 0, won: false });
  // This screen's own clock, set from the server's when the race arrives, and put right only if it is well out.
  const origin = useRef(0), forKey = useRef('');
  if (running) { const guess = performance.now() - state.elapsed!; if (forKey.current !== key) { forKey.current = key; origin.current = guess; } }
  useEffect(() => { if (!running) return; const guess = performance.now() - state.elapsed!; if (Math.abs(guess - origin.current) > 1500) origin.current = guess; }, [state]);

  useEffect(loadSounds, []);
  const level = useRef(0), fit = (scene: Stage3D) => { const r = box.current!.getBoundingClientRect(); scene.resize(Math.max(2, r.width), Math.max(2, r.height), sharp(r, level.current)); };
  const ready = async (scene: Stage3D) => {
    const trial = makeRace({ seed: 7, order: HORSES.map((_, k) => k), ms: 45000 }), all = () => { fit(scene); scene.warm(trial, 0); }; level.current = 0; fit(scene); if (scene.forced) { all(); return true; }
    return settle((i) => scene.warm(trial, 0, 9000 + i * 17), (n) => { level.current = n; scene.simpler(n); }, all, () => !box.current);
  };
  // The 3D racecourse gets ready while the runners are on show. If this screen can't draw it, the flat one is used instead.
  const [mode, setMode] = useState<'wait' | '3d' | 'flat'>('wait'), [pictures, setPictures] = useState<string[] | null>(null), stage3d = useRef<Stage3D | null>(null);
  useEffect(() => {
    let gone = false, made: Stage3D | null = null;
    (async () => {
      try { await document.fonts?.load('800 40px "Inter Tight Variable"').catch(() => {}); const { makeStage } = await import('./scene3d'); if (gone) return; made = await makeStage(deep.current!, accent, sign); if (gone) return made.dispose(); stage3d.current = made; setPictures(made.portraits(800, 400)); if (!(await ready(made))) { stage3d.current = null; made.dispose(); made = null; throw new Error('too slow for 3D'); } if (gone) return; setMode('3d'); }
      catch (e) { if (!gone) { console.info('Using the flat race:', e); setMode('flat'); } }
    })();
    return () => { gone = true; stage3d.current = null; made?.dispose(); };
  }, [accent, sign]);

  useEffect(() => {
    if (!race || mode === 'wait') return;
    const flat = mode === 'flat', scene = stage3d.current, c = canvas.current!, x = flat ? c.getContext('2d', { alpha: false })! : null, stage = newStage(); let angle = -1; let view: ReturnType<typeof makeView> | null = null, raf = 0, hudAt = -1e9, was = '', told = false;
    sound?.reset();
    const size = () => {
      if (!box.current) return; if (!flat) return fit(scene!); const r = box.current.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2, 2200 / Math.max(r.width, r.height));
      c.width = Math.max(2, Math.round(r.width * d)); c.height = Math.max(2, Math.round(r.height * d)); view = null;
    };
    const pace = watch(level, (n) => { scene!.simpler(n); size(); });
    size(); const ro = new ResizeObserver(size); ro.observe(box.current!);
    // the time comes from the screen's own beat, not from when this happens to run, so the horses move evenly from one picture to the next
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const clock = now - origin.current, r = race.toRace(clock), end = race.ms + RESULT_AT, isWon = clock >= end; if (!flat && !scene!.forced && !isWon) { const on = scene!.angle(race, clock); pace(now, on !== angle); angle = on; }
      if (isWon) { if (!told) { told = true; won.current?.(); } if (flat) drawWinner(x!, c.width, c.height, race.order[0], (clock - end) / 1000, calm()); else scene!.winner(race.order[0], (clock - end) / 1000); }
      else if (!flat) scene!.race(race, clock);
      else { view ||= makeView(c.width, c.height, accent); drawRace(x!, view, race, clock, stage, calm()); }
      sound?.tick(clock, race, (race.toRace(clock + 20) - r) * 50);
      if (clock - hudAt > 220 || (clock >= race.ms && hudAt < race.ms) || (isWon && hudAt < end)) {
        hudAt = clock;
        const said = race.calls.filter((q) => q.at <= clock).pop(), call = said && (clock < 0 || clock >= race.ms || clock - said.at < said.long + 900) ? said.text : ''; // a stale call would be wrong
        const left = Math.max(0, (race.distance - race.lead(r)) / 42);
        const next: Hud = { places: clock <= 600 ? HORSES.map((_, k) => k) : clock >= race.ms ? race.order : race.places(r), call, togo: clock < 0 ? 'At the start' : clock >= race.ms ? 'Finished' : left < 1 ? 'Final furlong' : `${Math.ceil(left)} furlongs to go`, count: clock < 0 && clock > -3000 ? Math.ceil(-clock / 1000) : 0, won: isWon };
        const sig = JSON.stringify(next); if (sig !== was) { was = sig; setHud(next); }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); sound?.quiet(); };
  }, [race, accent, sound, mode]);

  const [a, b, d] = race ? race.order : [0, 1, 2], who = (k: number) => state.backers[k];
  return (
    <div className={'rc' + (hud.won ? ' rc-done' : '') + (mode === '3d' ? ' rc-3d' : '')} ref={box}>
      <canvas ref={deep} role="img" aria-label="Eight horses racing" hidden={mode === 'flat'} /><canvas ref={canvas} aria-hidden="true" hidden={mode !== 'flat'} />
      {!race && <Lineup {...state} corner={corner} pictures={pictures} />}
      {race && !hud.won && <>
        <ol className="rc-order" aria-hidden="true">{HORSES.map((h, k) => { const at = hud.places.indexOf(k); return <li key={k} style={{ ...tint(k), '--at': at } as CSSProperties} className={at === 0 ? 'first' : ''}><i>{k + 1}</i><span>{who(k) || called(state.names, k)}</span></li>; })}</ol>
        <p className="rc-togo">{hud.togo}</p>
        <p className="rc-call" role="status"><span key={hud.call}>{hud.call}</span></p>
        {hud.count > 0 && <b className="rc-count" key={hud.count} aria-hidden="true">{hud.count}</b>}
      </>}
      {race && corner && <div className="rc-corner">{corner}</div>}
      {race && hud.won && mode === '3d' && <div className="rc-shade" />}
      {race && hud.won && <div className="rc-win" style={tint(a)}>
        <p className="rc-no">Number {a + 1} wins</p>
        <h1>{called(state.names, a)}</h1>
        {who(a) ? <p className="rc-who"><b>{who(a)}</b>{state.prize ? <> wins <span>{state.prize}</span></> : ' had the winner'}</p> : <p className="rc-who">Nobody picked it.</p>}
        <ol>{[b, d].map((k, i) => <li key={k} style={tint(k)}><span>{i ? '3rd' : '2nd'}</span><i>{k + 1}</i><b>{called(state.names, k)}</b>{who(k) && <em>{who(k)}</em>}</li>)}</ol>
        {state.cause && <p className="rc-cause">Raising money for {state.cause}</p>}
      </div>}
    </div>
  );
}
