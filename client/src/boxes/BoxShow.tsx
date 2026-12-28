// The whole box game on a screen: the boxes, the list of prizes still in play, the offers and the winner. Used by the pub TV.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cues, lids, otherBox, saying, type BoxState } from './show';
import { OPEN_MS, OTHER_AT, SHOWN_AT } from './rules';
import { loadSounds, type BoxSound } from './sound';
import type { BoxStage } from './scene3d';
import '../styles/race.css';
import '../styles/boxes.css';

/* The boxes drawn flat, for a screen that can't manage the 3D bar. */
function Flat({ s, t }: { s: BoxState; t: number }) {
  const list = lids(s), up = [...list].reverse().find((l) => t >= l.at - 2400), other = s.stage === 'final' || s.stage === 'over' ? otherBox(s) : -1, big = s.act.kind === 'open' && t >= OPEN_MS ? undefined : up;
  if (s.act.kind === 'offer' && t < 2600) return <div className="bx-flat"><b className="bx-ding" aria-hidden="true">🔔</b></div>;
  if (big) return <div className="bx-flat"><div className={'bx-one' + (t >= big.at - 300 ? ' open' : '')} key={big.box}><p>{s.prizes[big.prize]}</p><div><i>{big.box + 1}</i></div></div></div>;
  return <div className="bx-flat"><ol style={{ '--n': Math.ceil(Math.sqrt(s.prizes.length * 1.2)) } as CSSProperties}>{s.prizes.map((_, i) => <li key={i} className={i === s.mine ? 'own' : s.opened.some((o) => o.box === i) || (s.stage === 'over' && s.act.kind === 'last' && i === other) ? 'gone' : ''}><i>{i + 1}</i></li>)}</ol></div>;
}

export default function BoxShow({ state: s, accent = '#FF7A5C', sign = 'Yer Up', sound, corner }: { state: BoxState; accent?: string; sign?: string; sound?: BoxSound | null; corner?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), stage = useRef<BoxStage | null>(null), live = useRef({ s, sound }); live.current = { s, sound };
  const [mode, setMode] = useState<'wait' | '3d' | 'flat'>('wait'), [now, setNow] = useState(0);
  // This screen's own clock for the step, set from the server's when the step arrives, and put right only if it is well out.
  const origin = useRef(0), step = useRef(0), heard = useRef<BoxState | null>(null); if (heard.current !== s) { heard.current = s; const guess = performance.now() - s.act.elapsed; if (step.current !== s.act.at || Math.abs(guess - origin.current) > 1500) { step.current = s.act.at; origin.current = guess; } }
  useEffect(loadSounds, []);
  useEffect(() => {
    let gone = false, made: BoxStage | null = null;
    (async () => { try { await document.fonts?.load('800 40px "Inter Tight Variable"').catch(() => {}); const { makeBar } = await import('./scene3d'); if (gone) return; made = await makeBar(canvas.current!, accent, sign); if (gone) return made.dispose(); stage.current = made; setMode('3d'); } catch (e) { if (!gone) { console.info('Using the flat boxes:', e); setMode('flat'); } } })();
    return () => { gone = true; stage.current = null; made?.dispose(); };
  }, [accent, sign]);
  useEffect(() => {
    if (mode === 'wait') return; const bar = mode === '3d' ? stage.current : null; let raf = 0, level = 0, count = 0, since = 0, told = -1e9;
    const size = () => {
      if (!box.current || !bar) return; const r = box.current.getBoundingClientRect(), hole = box.current.querySelector('.bx-hole')?.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2, 2200 / Math.max(r.width, r.height)); if (r.width < 2) return;
      bar.resize(r.width, r.height, d * [1, 0.75, 0.6][level], hole && hole.width ? { x: (hole.x - r.x) / r.width, y: (hole.y - r.y) / r.height, w: hole.width / r.width, h: hole.height / r.height } : { x: 0, y: 0, w: 1, h: 1 });
    };
    // A slow screen gets fewer pixels, then a plainer picture, then the flat boxes.
    const pace = (t: number) => { if (document.visibilityState !== 'visible' || t - since > 3000) { since = t; count = 0; return; } if (++count < 45 && t - since < 1500) return; const each = (t - since) / count; since = t; count = 0; if (each < 34) return; if (level < 2) { level++; if (level === 2) bar!.plain(2); size(); } else if (each > 110) setMode('flat'); };
    size(); const ro = new ResizeObserver(size); ro.observe(box.current!); const hole = box.current!.querySelector('.bx-hole'); if (hole) ro.observe(hole);
    const frame = () => { raf = requestAnimationFrame(frame); const p = performance.now(), t = p - origin.current, { s, sound } = live.current; if (bar) { if (!bar.forced) pace(p); bar.draw(s, t, p / 1000); } sound?.tick(s, t); if (p - told > 120) { told = p; setNow(t); } };
    raf = requestAnimationFrame(frame); return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [mode]);
  useEffect(() => () => sound?.quiet(), [sound]);

  const t = step.current === s.act.at ? Math.max(0, performance.now() - origin.current) : 0; void now;
  const list = useMemo(() => cues(s), [s]), lifted = lids(s).filter((l) => t >= l.at), { kind } = s.act;
  // a prize is only struck off once the lid is up
  const out = new Set(s.opened.filter((o) => !(kind === 'open' && o.box === s.act.box && t < SHOWN_AT)).map((o) => o.prize)); if (s.bare && s.by === 'box') for (const l of lifted) if (l.box !== s.mine) out.add(l.prize);
  const who = s.player || 'The player', ended = s.stage === 'over' && (kind === 'last' ? t >= OTHER_AT + 1500 : kind === 'reveal' ? t >= 4200 : t >= 1800), offer = s.stage === 'offer' && s.offer && t >= 2600;
  const said = saying(list, t), quiet = kind === 'open' && t < OPEN_MS;
  const prompt = said || (quiet || (kind === 'offer' && t < 2600) || s.stage === 'over' ? '' : s.stage === 'pick' ? `Which box is ${s.player ? `${s.player}'s` : 'yours'}?` : s.stage === 'offer' ? (s.offer ? 'Take it, or play on?' : `${s.caller} is thinking`) : s.stage === 'final' ? (s.swap ? 'Keep it, or swap?' : 'One box to open') : s.toGo ? `${s.toGo} ${s.toGo === 1 ? 'box' : 'boxes'} to open` : 'Pick another box');
  const half = Math.ceil(s.prizes.length / 2), hot = kind === 'open' && t >= SHOWN_AT && t < OPEN_MS ? lifted[0]?.prize : -1;
  const board = (from: number, to: number) => <ol>{s.prizes.slice(from, to).map((p, k) => { const i = from + k; return <li key={i} className={(out.has(i) ? 'out' : '') + (hot === i ? ' now' : '')}><span>{p}</span></li>; })}</ol>;
  return (
    <div className={`bx${mode === '3d' ? ' bx-3d' : ''}${ended ? ' bx-done' : ''}`} ref={box} style={{ '--a': accent } as CSSProperties}>
      <canvas ref={canvas} role="img" aria-label="Numbered boxes on the shelves of a bar" hidden={mode !== '3d'} />
      <div className="bx-grid" aria-label="Prizes still in play">{board(0, half)}<div className="bx-hole">{mode === 'flat' && <Flat s={s} t={t} />}</div>{board(half, s.prizes.length)}</div>
      <header className="bx-top"><b>{s.title}</b>{s.mine !== null && !ended && <span>{s.player ? `${s.player}'s box` : 'Your box'} <i>{s.mine + 1}</i></span>}</header>
      {corner && <div className="bx-corner">{corner}</div>}
      {offer && <div className="bx-offer" role="status"><p>{s.caller} offers</p><h1>{s.offer}</h1></div>}
      {!ended && prompt && <p className="bx-say" role="status"><span key={prompt}>{prompt}</span></p>}
      {ended && <div className="bx-win" role="status"><p>{who} wins</p><h1>{s.won}</h1>{kind === 'taken' ? <small>What was in box {s.mine! + 1}?</small> : kind === 'reveal' ? <small>Box {s.mine! + 1} had: {s.prizes[s.inside![s.mine!]]}</small> : <small>Box {otherBox(s) + 1} had: {s.prizes[s.inside![otherBox(s)]]}</small>}</div>}
    </div>
  );
}
