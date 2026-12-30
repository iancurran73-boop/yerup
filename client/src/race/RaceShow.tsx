// The whole race on a screen: the runners, the race itself and the winner. Used by the pub TV.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { HORSES } from './horses';
import { clamp, makeRace, type Race } from './model';
import { ONE, PLAIN, champion, each, list, type Kind, type Look } from './rules';
import { qrSvg } from '../lib/qr';
import { ordinal } from '../api';
import { drawRunner, drawRace, drawWinner, makeView, newStage } from './draw';
import { loadSounds, RaceSound } from './sound';
import type { Stage3D } from './scene3d';
import { settle, sharp, watch } from '../game/steady';
import '../styles/race.css';

type Night = { name: string; race: number; of: number; final: boolean };
export type RaceState = Partial<Look> & { stage: 'lineup' | 'running' | 'board'; names?: string[]; backers: string[][]; prize: string; cause: string; title?: string; share?: boolean; night?: Night | null; id?: number; elapsed?: number; seed?: number; order?: number[]; ms?: number; photo?: boolean; board?: { name: string; points: number; wins: number }[]; over?: boolean; next?: string };
const tint = (k: number) => ({ '--h': HORSES[k].colour, '--n': HORSES[k].on }) as CSSProperties;
const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* A runner standing in the parade ring, for its card. */
function Portrait({ k, kind }: { k: number; kind: Kind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, x = c.getContext('2d')!; let raf = 0, last = 0;
    const paint = (now: number) => {
      if (now - last > 40) { last = now; const d = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const s = Math.min(w / 262, h / 246); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.translate(w / 2 + 112 * s, h - 8 * s); x.scale(s, s); x.fillStyle = 'rgba(0,0,0,.16)'; x.beginPath(); x.ellipse(-116, 1, 92, 6, 0, 0, 7); x.fill(); drawRunner(x, kind, HORSES[k], k, 0, 0, 0, now / 1000); }
      if (!calm()) raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint); const again = () => { last = 0; if (calm()) paint(performance.now() + 100); }; addEventListener('resize', again);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', again); };
  }, [k, kind]);
  return <canvas ref={ref} aria-hidden="true" />;
}

const called = (names: string[] | undefined, k: number) => names?.[k] || HORSES[k].name;
const Dots = ({ night }: { night: Night }) => <p className="rc-night">{night.final ? 'The final' : `Race ${night.race} of ${night.of}`}<span>{night.name}{night.final ? '. Double points' : ''}</span></p>;
function Lineup({ names, backers, prize, cause, title, night, corner, pictures, kind = PLAIN.kind, share, join }: RaceState & { corner?: ReactNode; pictures: string[] | null; join?: string }) {
  const code = useMemo(() => (join ? qrSvg(join) : ''), [join]);
  return (
    <div className="rc-line">
      <header><div className="rc-head">{night && <Dots night={night} />}<h1 className={title && title.length > 17 ? 'long' : ''}>{title || `Pick your ${ONE[kind]}`}</h1></div>
        <div className="rc-terms">{corner}{prize && <p className="rc-prize">Winner gets <b>{prize}</b></p>}{prize && share && <p>Shared if several win</p>}{cause && <p>Raising money for <b>{cause}</b></p>}</div>
        {join && <div className="rc-join"><div dangerouslySetInnerHTML={{ __html: code }} /><p><b>Scan to pick yours</b>{join.replace(/^https?:\/\//, '')}</p></div>}</header>
      <ol>{HORSES.map((_, k) => <li key={k} style={tint(k)}><i>{k + 1}</i>{backers[k].length > 1 && <u>{backers[k].length} on</u>}{pictures ? <img src={pictures[k]} alt="" /> : <Portrait k={k} kind={kind} />}<div><b>{called(names, k)}</b><span className={backers[k].length ? 'on' : ''}>{backers[k].length ? list(backers[k]) : 'Nobody yet'}</span></div></li>)}</ol>
    </div>
  );
}
/* Between races on a race night: who is winning, and at the end of it, who won. */
function Leaderboard({ board = [], night, over, next, corner }: RaceState & { corner?: ReactNode }) {
  const top = Math.max(1, ...board.map((b) => b.points));
  return <div className={'rc-line rc-board' + (over ? ' over' : '')}>
    <header><div className="rc-head"><p className="rc-night">{over ? night?.name : `After race ${night?.race} of ${night?.of}`}</p><h1>{over ? (board[0] ? champion(board) : 'That is all, folks') : 'Leaderboard'}</h1></div>{corner}{next && <div className="rc-terms"><p>Next race</p><p className="rc-prize"><b>{next}</b></p></div>}</header>
    {board.length ? <ol>{board.map((b, i) => <li key={b.name} style={{ '--c': b.points / top, '--i': board.length - i } as CSSProperties}><span>{ordinal(i + 1)}</span><b>{b.name}</b>{b.wins > 0 && <em>{b.wins} {b.wins === 1 ? 'win' : 'wins'}</em>}<strong>{b.points}</strong></li>)}</ol> : <p className="rc-none">Nobody has points yet. Back one of the first three home to get on the board.</p>}
  </div>;
}

type Hud = { places: number[]; call: string; togo: string; count: number; won: boolean; on: 'race' | 'photo' | 'replay'; hush: boolean };
type Props = { state: RaceState; cheers?: number[]; join?: string; corner?: ReactNode; accent?: string; sign?: string; sound?: RaceSound | null; onWon?: () => void };
/* A new course is laid out whenever the runners or the weather change. */
export default function RaceShow(p: Props) { return p.state.stage === 'board' ? <Leaderboard {...p.state} corner={p.corner} /> : <Show key={`${p.state.kind} ${p.state.sky} ${!!p.state.jumps}`} {...p} />; }
function Show({ state, cheers, join, accent = '#FF7A5C', sign = 'Yer Up', sound, corner, onWon }: Props) {
  const kind = state.kind || PLAIN.kind, sky = state.sky || PLAIN.sky;
  const canvas = useRef<HTMLCanvasElement>(null), deep = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), won = useRef(onWon); won.current = onWon;
  const running = state.stage === 'running', key = running ? `${state.id}` : '';
  const race = useMemo<Race | null>(() => (running ? makeRace({ seed: state.seed!, order: state.order!, ms: state.ms!, photo: state.photo, kind, sky, jumps: state.jumps, race: state.night?.race, final: state.night?.final }) : null), [key]);
  const [hud, setHud] = useState<Hud>({ places: HORSES.map((_, k) => k), call: '', togo: '', count: 0, won: false, on: 'race', hush: false });
  // This screen's own clock, set from the server's when the race arrives, and put right only if it is well out.
  const origin = useRef(0), forKey = useRef('');
  if (running) { const guess = performance.now() - state.elapsed!; if (forKey.current !== key) { forKey.current = key; origin.current = guess; } }
  useEffect(() => { if (!running) return; const guess = performance.now() - state.elapsed!; if (Math.abs(guess - origin.current) > 1500) origin.current = guess; }, [state]);

  useEffect(loadSounds, []);
  const level = useRef(0), fit = (scene: Stage3D) => { const r = box.current!.getBoundingClientRect(); scene.resize(Math.max(2, r.width), Math.max(2, r.height), sharp(r, level.current)); };
  const ready = async (scene: Stage3D) => {
    const trial = makeRace({ seed: 7, order: HORSES.map((_, k) => k), ms: 45000, photo: true, kind, sky, jumps: state.jumps }), all = () => { fit(scene); scene.warm(trial, 0); }; level.current = 0; fit(scene); if (scene.forced) { all(); return true; }
    return settle((i) => scene.warm(trial, 0, 9000 + i * 17), (n) => { level.current = n; scene.simpler(n); }, all, () => !box.current);
  };
  // The 3D racecourse gets ready while the runners are on show. If this screen can't draw it, the flat one is used instead.
  const [mode, setMode] = useState<'wait' | '3d' | 'flat'>('wait'), [pictures, setPictures] = useState<string[] | null>(null), stage3d = useRef<Stage3D | null>(null);
  useEffect(() => {
    let gone = false, made: Stage3D | null = null;
    (async () => {
      try { await document.fonts?.load('800 40px "Inter Tight Variable"').catch(() => {}); const { makeStage } = await import('./scene3d'); if (gone) return; made = await makeStage(deep.current!, accent, sign, { kind, sky, jumps: !!state.jumps }); if (gone) return made.dispose(); stage3d.current = made; setPictures(made.portraits(880, 360)); if (!(await ready(made))) { stage3d.current = null; made.dispose(); made = null; throw new Error('too slow for 3D'); } if (gone) return; setMode('3d'); }
      catch (e) { if (!gone) { console.info('Using the flat race:', e); setMode('flat'); } }
    })();
    return () => { gone = true; stage3d.current = null; made?.dispose(); };
  }, [accent, sign]);

  useEffect(() => {
    if (!race || mode === 'wait') return;
    const flat = mode === 'flat', scene = stage3d.current, c = canvas.current!, x = flat ? c.getContext('2d', { alpha: false })! : null, stage = newStage(); let angle = -1; let view: ReturnType<typeof makeView> | null = null, raf = 0, hudAt = -1e9, hudOn: Hud['on'] = 'race', was = '', told = false;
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
      const clock = now - origin.current, { r, on } = race.shown(clock), end = race.ms + race.result, isWon = clock >= end; if (!flat && !scene!.forced && !isWon) { const on = scene!.angle(race, clock); pace(now, on !== angle); angle = on; }
      if (isWon) { if (!told) { told = true; won.current?.(); } if (flat) drawWinner(x!, c.width, c.height, race.order[0], (clock - end) / 1000, calm(), kind); else scene!.winner(race.order[0], (clock - end) / 1000); }
      else if (!flat) scene!.race(race, clock);
      else { view ||= makeView(c.width, c.height, accent); drawRace(x!, view, race, clock, stage, calm()); }
      sound?.tick(clock, race, clamp((race.shown(clock + 20).r - r) * 50, 0, 1));
      if (clock - hudAt > 220 || (clock >= race.ms && hudAt < race.ms) || on !== hudOn || (isWon && hudAt < end)) {
        hudAt = clock; hudOn = on;
        const said = race.calls.filter((q) => q.at <= clock).pop(), call = said && (clock < 0 || clock >= race.ms || clock - said.at < said.long + 900) ? said.text : ''; // a stale call would be wrong
        const left = Math.max(0, (race.distance - race.lead(r)) / 42);
        const next: Hud = { places: clock <= 600 ? HORSES.map((_, k) => k) : race.photo ? race.places(race.toRace(Math.min(clock, race.ms - 900))) : clock >= race.ms ? race.order : race.places(r), call, togo: clock < 0 ? 'At the start' : on === 'photo' ? 'Photo finish' : on === 'replay' ? 'Slow motion' : clock >= race.ms ? (race.photo ? 'Too close to call' : 'Finished') : left < 1 ? 'Final furlong' : `${Math.ceil(left)} furlongs to go`, count: clock < 0 && clock > -3000 ? Math.ceil(-clock / 1000) : 0, won: isWon, on: isWon ? 'race' : on, hush: !isWon && race.photo && clock >= race.ms - 900 };
        const sig = JSON.stringify(next); if (sig !== was) { was = sig; setHud(next); }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); sound?.quiet(); };
  }, [race, accent, sound, mode]);

  const [a, b, d] = race ? race.order : [0, 1, 2], on = state.backers[a], loudest = Math.max(12, ...(cheers || [])), share = state.share !== false, cut = share ? each(state.prize, on.length) : '';
  const names = (k: number) => { const w = state.backers[k]; return w.length ? (w.length > 1 ? `${w[0]} +${w.length - 1}` : w[0]) : called(state.names, k); };
  return (
    <div className={'rc' + (hud.won ? ' rc-done' : '') + (mode === '3d' ? ' rc-3d' : '') + (hud.on === 'photo' ? ' rc-photo' : '')} ref={box}>
      <canvas ref={deep} role="img" aria-label="Eight runners racing" hidden={mode === 'flat'} /><canvas ref={canvas} aria-hidden="true" hidden={mode !== 'flat'} />
      {!race && <Lineup {...state} corner={corner} pictures={pictures} join={join} />}
      {race && !hud.won && <>
        <ol className={'rc-order' + (hud.hush ? ' hush' : '')} aria-hidden="true">{HORSES.map((h, k) => { const at = hud.places.indexOf(k); return <li key={k} style={{ ...tint(k), '--at': at, '--c': (cheers?.[k] || 0) / loudest } as CSSProperties} className={at === 0 ? 'first' : ''}><i>{k + 1}</i><span>{names(k)}</span><em /></li>; })}</ol>
        <p className="rc-togo">{hud.togo}</p>
        {hud.on === 'photo' && <div className="rc-flash" />}
        <p className="rc-call" role="status"><span key={hud.call}>{hud.call}</span></p>
        {hud.count > 0 && <b className="rc-count" key={hud.count} aria-hidden="true">{hud.count}</b>}
        {hud.count === 0 && state.night && !hud.call && hud.togo === 'At the start' && <Dots night={state.night} />}
      </>}
      {race && corner && <div className="rc-corner">{corner}</div>}
      {race && hud.won && mode === '3d' && <div className="rc-shade" />}
      {race && hud.won && <div className="rc-win" style={tint(a)}>
        <p className="rc-no">Number {a + 1} wins{state.title ? ` ${/^the /i.test(state.title) ? state.title.replace(/^the /i, 'the ') : state.title}` : ''}</p>
        <h1>{called(state.names, a)}</h1>
        {on.length ? <p className="rc-who"><b>{list(on, 6)}</b>{state.prize ? on.length > 1 ? <> {share ? 'share' : 'each win'} <span>{state.prize}</span>{cut && <>, <span>{cut} each</span></>}</> : <> wins <span>{state.prize}</span></> : ' had the winner'}</p> : <p className="rc-who">Nobody picked it.</p>}
        <ol>{[b, d].map((k, i) => <li key={k} style={tint(k)}><span>{i ? '3rd' : '2nd'}</span><i>{k + 1}</i><b>{called(state.names, k)}</b>{state.backers[k].length > 0 && <em>{list(state.backers[k], 2)}</em>}</li>)}</ol>
        {state.cause && <p className="rc-cause">Raising money for {state.cause}</p>}
      </div>}
    </div>
  );
}
