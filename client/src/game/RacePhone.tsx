// A race on somebody's own phone: pick a runner, tap to cheer it on, then see how it did. The result comes from the server only after the TV has shown it.
import { useEffect, useRef, useState } from 'react';
import { post, store, ordinal } from '../api';
import { HORSES } from '../race/horses';
import { ONE, champion, each, list } from '../race/rules';
import { teamId } from './Quiz';

const Dot = ({ k, big }: { k: number; big?: boolean }) => <i className={'gm-dot' + (big ? ' big' : '')} style={{ background: HORSES[k].colour, color: HORSES[k].on }}>{k + 1}</i>;
/* Runs down to a moment the server gave as "this many ms from now". */
function useLeft(ms: number, key: any) { const [now, setNow] = useState(Date.now()), end = useRef(0); useEffect(() => { end.current = Date.now() + ms; setNow(Date.now()); }, [ms, key]); useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []); return (end.current || now + ms) - now; }

export default function RacePhone({ slug, r, refresh }: { slug: string; r: any; refresh: () => Promise<void> }) {
  const base = `/api/p/${encodeURIComponent(slug)}/race`, head = { 'x-singer': teamId() }, me = r.me, what = ONE[r.kind as keyof typeof ONE] || 'horse';
  const [name, setName] = useState(() => store.get('yu-race-name')), [code, setCode] = useState(''), [askCode, setAskCode] = useState(false), [want, setWant] = useState<number | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { setWant(null); setErr(''); }, [r.stage, r.names.join()]);
  useEffect(() => { if (r.stage !== 'running' || !r.left) return; const t = setTimeout(refresh, r.left + 200 + Math.random() * 700); return () => clearTimeout(t); }, [r.left]);   // spread out, so a full pub doesn't ask all at once
  const pick = async (horse: number) => { setBusy(true); setErr(''); try { await post(base + '/pick', { horse, name: name.trim(), ...(code ? { code } : {}) }, head); store.set('yu-race-name', name.trim()); setAskCode(false); setWant(null); await refresh(); } catch (e: any) { if (e.status === 428) setAskCode(true); setErr(e.message); } setBusy(false); };
  const called = (k: number) => r.names[k] || HORSES[k].name;

  if (r.stage === 'board' || (r.stage === 'done' && !me && r.board?.length)) return <Board r={r} />;
  if (r.stage === 'running') return <Cheer r={r} base={base} head={head} called={called} />;
  if (r.stage === 'done') {
    const [a, b, c] = r.order, place = me ? r.order.indexOf(me.horse) : -1, won = place === 0, many = r.backers[a].length, cut = r.share ? each(r.prize, many) : '';
    return <>
      <div className={'gm-card gm-result' + (won ? ' won' : '')} style={{ ['--h' as any]: HORSES[a].colour, ['--n' as any]: HORSES[a].on }}>
        {won ? <><h1>You won!</h1><p>Number {a + 1}, {called(a)}, came in first.{r.prize ? cut ? ` ${many} of you share ${r.prize}, so that is ${cut} each.` : many > 1 && r.share ? ` ${many} of you share ${r.prize}.` : ` You win ${r.prize}.` : ''}</p><p><b>Show this to the host.</b></p></>
          : <><h1>{me ? (place > 0 ? `${place === 1 ? 'Second' : 'Third'}. So close.` : 'Not this time') : `Number ${a + 1} won`}</h1><p>{called(a)} won it. Second was {called(b)}, and third was {called(c)}.{me && place < 0 ? ` You had ${called(me.horse)}.` : ''}</p></>}
      </div>
      {r.board?.length > 0 && <Board r={r} me={me?.name} />}
    </>;
  }
  // the line-up
  const mine = want ?? me?.horse ?? null, changedName = me && name.trim() && name.trim() !== me.name;
  return <div className="gm-card">
    <h1>{me && want === null ? `You're on number ${me.horse + 1}` : `Pick your ${what}`}</h1>
    <p>{r.title && <><b>{r.title}.</b> </>}{me && want === null ? 'Tap another if you change your mind. Picks lock when the race starts.' : r.phones ? 'Any number of people can be on the same one.' : 'Tell the host which number you want.'}{r.prize ? ` The winner gets ${r.prize}.` : ''}</p>
    {r.phones && <label htmlFor="rn">Your name<input id="rn" className="gm-in" value={name} maxLength={24} autoComplete="given-name" placeholder="Priya" onChange={(e) => setName(e.target.value)} /></label>}
    {askCode && <label htmlFor="rcode">Tonight's code<input id="rcode" className="gm-in" inputMode="numeric" maxLength={3} value={code} onChange={(e) => setCode(e.target.value)} /></label>}
    <ol className="gm-horses">{HORSES.map((_, k) => { const who = r.backers[k], inner = <><Dot k={k} /><span><b>{called(k)}</b><small>{who.length ? list(who) : 'Nobody yet'}</small></span></>; return <li key={k}>{r.phones ? <button className={mine === k ? 'mine' : ''} aria-pressed={mine === k} disabled={busy} onClick={() => setWant(k)}>{inner}</button> : <div>{inner}</div>}</li>; })}</ol>
    {err && <p className="gm-err" role="alert">{err}</p>}
    {r.phones && mine !== null && (want !== null || changedName) && <div className="gm-stick"><button className="gm-go" disabled={busy || !name.trim()} onClick={() => pick(mine)}>{name.trim() ? `Back number ${mine + 1}` : 'Type your name first'}</button></div>}
  </div>;
}

/* Big button, tapped as fast as you like. Taps are gathered up and sent once a second. */
function Cheer({ r, base, head, called }: any) {
  const [k, setK] = useState<number | null>(r.me ? r.me.horse : null), [taps, setTaps] = useState(0), waiting = useRef(0), left = useLeft(r.line, r.stage), starts = useLeft(r.starts, r.stage), over = left < -1500;
  const at = useRef(k); at.current = k;
  useEffect(() => { const t = setInterval(() => { if (!waiting.current || at.current === null) return; const n = Math.min(12, waiting.current); waiting.current = 0; post(base + '/cheer', { horse: at.current, n }, head).catch(() => {}); }, 1000); return () => clearInterval(t); }, []);
  const tap = () => { waiting.current++; setTaps((n) => n + 1); try { navigator.vibrate?.(12); } catch { /* not on this phone */ } };
  if (over) return <div className="gm-card"><h1>Eyes on the TV</h1><p>The result is about to come up.</p></div>;
  if (k === null) return <div className="gm-card"><h1>Who are you cheering for?</h1><ol className="gm-horses">{HORSES.map((_, i) => <li key={i}><button onClick={() => setK(i)}><Dot k={i} /><span><b>{called(i)}</b></span></button></li>)}</ol></div>;
  return <div className="gm-cheer" style={{ ['--h' as any]: HORSES[k].colour, ['--n' as any]: HORSES[k].on }}>
    <p>{starts > 0 ? 'Under starter’s orders' : left < 8000 ? 'Nearly there!' : 'They’re off!'}</p>
    <button onClick={tap} aria-label={`Cheer for number ${k + 1}, ${called(k)}`}><b key={taps}>{k + 1}</b><span>Tap to cheer</span></button>
    <h1>Go on, {called(k)}!</h1><p>{taps ? `${taps} ${taps === 1 ? 'cheer' : 'cheers'} from you. ` : ''}Fill the meter on the TV.</p>
  </div>;
}
function Board({ r, me = r.me?.name || store.get('yu-race-name') }: any) {
  return <div className="gm-card"><h1>{r.over ? champion(r.board) : r.night?.name || 'Leaderboard'}</h1>{r.night && !r.over && <p>After race {r.night.race} of {r.night.of}.</p>}
    {r.board.length ? <ol className="gm-board">{r.board.map((b: any, i: number) => <li key={b.name} className={b.name === me ? 'me' : ''} style={{ ['--i' as any]: i }}><span className="p">{ordinal(i + 1)}</span><span>{b.name}</span><span className="s">{b.points}</span></li>)}</ol> : <p>No points yet.</p>}</div>;
}
