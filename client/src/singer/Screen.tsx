// The pub's TV screen, at yerup.co.uk/name/screen. Shows who is singing, who is next, and the code to scan.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { get, live } from '../api';
import { qrSvg } from '../lib/qr';
import '../styles/screen.css';
import { Mascot, character, pair } from '../lib/mascots';
import { QuizScreen } from '../game/Quiz';
import { ShowScreen } from '../game/Shows';

const RaceShow = lazy(() => import('../race/RaceShow'));   // only fetched when there is a race
const BoxShow = lazy(() => import('../boxes/BoxShow'));
const lum = (hex: string) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };

export default function Screen() {
  const { slug = '' } = useParams();
  const base = `/api/p/${encodeURIComponent(slug)}`;
  const [d, setD] = useState<any>(null), [missing, setMissing] = useState(false), [cheers, setCheers] = useState<number[] | null>(null);
  const refresh = useCallback(async () => { try { setD(await get(base + '/screen')); } catch (e: any) { if (e.status === 404) setMissing(true); } }, [base]);
  useEffect(() => { refresh(); return live(base + '/events', refresh, { cheer: setCheers }); }, [base, refresh]);
  useEffect(() => { setCheers(null); }, [d?.race?.id]);   // every race starts quiet
  useEffect(() => { if (d) document.title = `${d.name}: ${d.mode === 'disco' ? 'now playing' : 'now singing'}`; }, [d]);
  // keep the TV or laptop awake while this page is showing
  useEffect(() => {
    let lock: any = null;
    const want = async () => { try { if (document.visibilityState === 'visible') lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* not allowed */ } };
    want(); document.addEventListener('visibilitychange', want);
    return () => { document.removeEventListener('visibilitychange', want); lock?.release?.(); };
  }, []);
  // Browsers only allow sound after a tap, so a game with sound offers a button until someone has pressed it. One tap covers both games.
  const game = d?.boxes ? 'boxes' : d?.race ? 'race' : '', [sound, setSound] = useState<any>({}), made = useRef<any>({});
  const soundOn = async () => { try { const s = made.current[game] || (made.current[game] = game === 'boxes' ? new (await import('../boxes/sound')).BoxSound() : new (await import('../race/sound')).RaceSound()); s.wake(); setSound((was: any) => ({ ...was, [game]: s })); } catch { /* no sound on this screen */ } };
  useEffect(() => { if (game && !sound[game] && Object.keys(made.current).length) soundOn(); }, [game]);
  useEffect(() => () => { for (const s of Object.values(made.current) as any[]) s.close(); }, []);
  if (missing) return <div className="tv"><div className="tv-wait"><h1>Nothing at this address.</h1></div></div>;
  if (!d) return <div className="tv" aria-busy="true" />;
  if (game) {
    const corner = !sound[game] && <button className="rc-sound" onClick={soundOn}>Sound on</button>, look = { accent: d.colour, sign: d.name, corner };
    return <div className="rc-box" style={{ position: 'fixed', inset: 0 }}><Suspense fallback={null}>{game === 'boxes' ? <BoxShow state={d.boxes} sound={sound.boxes} {...look} /> : <RaceShow state={d.race} sound={sound.race} cheers={cheers || d.race.cheers} join={d.race.phones ? d.url : ''} {...look} />}</Suspense></div>;
  }
  if (d.gameshow) return d.game && d.game !== 'quiz' ? <ShowScreen slug={slug} d={d} /> : <QuizScreen slug={slug} d={d} />;
  const accent = d.branded && d.theme?.panel ? d.theme.panel : d.colour, ground = d.branded && d.theme?.ground ? d.theme.ground : '#15130F';
  const ink = lum(ground) > 0.179 ? '#000000' : '#FFFDF6', onAccent = lum(accent) > 0.179 ? '#000000' : '#ffffff';
  // a disco night shows the song first and who asked for it second; a karaoke night shows the singer first
  const disco = d.mode === 'disco', by = (r: any, lead: string) => (r.artist ? r.artist + ' · ' : '') + lead + r.who;
  const now = disco ? (d.playing ? { who: d.playing.title, title: by(d.playing, 'asked for by '), artist: '' } : null) : d.queue.find((r: any) => r.singing);
  const next = disco ? d.coming.map((r: any) => ({ who: r.title, title: by(r, 'for ') })) : d.queue.filter((r: any) => !r.singing);
  const waiting = disco ? d.coming.length + (d.comingMore || 0) : d.waiting;
  const shown = d.url.replace(/^https?:\/\//, '');
  return (
    <div className="tv" style={{ background: ground, color: ink, ['--acc' as any]: accent, ['--on' as any]: onAccent }}>
      <header className="tv-top"><b>{d.name}</b>{d.venue && d.venue !== d.name && <span>at {d.venue}</span>}{d.roomCode && <span className="tv-code">Tonight’s code <b>{d.roomCode}</b></span>}</header>
      <main className="tv-main">
        <section className="tv-list" aria-live="polite">
          {!d.open ? <div className="tv-wait"><h1>Requests open soon</h1><p>Scan the code and you will be first in.</p></div>
            : d.draw?.winner ? <div className="tv-win"><span className="tv-lbl">Prize draw winner</span><h1>{d.draw.winner}</h1><p>{d.draw.prize ? d.draw.prize + '. ' : ''}Come and see {d.host}.</p></div>
            : !now && !next.length ? <div className="tv-wait"><h1>{disco ? 'What do you want to hear?' : "Who's first?"}</h1><p>{disco ? `Scan the code and ask ${d.host} for a song.` : `Scan the code, pick a song, and ${d.host} will call you up.`}</p></div>
            : <>
              {now && <div className="tv-now"><span className="tv-lbl">{disco ? 'Now playing' : 'Now singing'}</span><h1>{now.who}</h1><p>{now.title}{now.artist ? ` · ${now.artist}` : ''}</p></div>}
              {next.length > 0 && <div className="tv-next"><span className="tv-lbl">{disco ? 'Coming up' : 'Up next'}</span>
                <ol>{next.slice(0, 4).map((r: any, i: number) => <li key={i}><i>{i + 1}</i><span><b>{r.who}</b><small>{r.title}</small></span></li>)}</ol>
                {waiting > next.slice(0, 4).length && <p className="tv-more">and {waiting - next.slice(0, 4).length} more {disco ? 'to come' : 'in the list'}</p>}</div>}
            </>}
          {d.open && d.draw && d.draw.show && !d.draw.winner && <p className="tv-paused">{d.draw.per === 'person' ? (disco ? 'Get a song played and you are in' : 'Sing tonight and you are in') : (disco ? 'Every song played is an entry in' : 'Every song you sing is an entry in')} the free prize draw{d.draw.prize ? ` for ${d.draw.prize}` : ''}.{d.draw.when ? ` Drawn at ${d.draw.when}.` : ''}</p>}
          {d.open && d.paused && <p className="tv-paused">Requests are paused for a moment.</p>}
        </section>
        <aside className="tv-scan">
          {d.mascot && character(d.mascot) && <Mascot id={d.mascot} pose={d.full ? 'idle' : 'yer-up'} {...pair(onAccent === '#000000' ? '#15130F' : onAccent, accent)} className="tv-mascot" />}
          <h2>{d.full ? 'The list is full tonight' : disco ? 'Want a song?' : 'Want to sing?'}</h2>
          <div className="tv-qr" dangerouslySetInnerHTML={{ __html: qrSvg(d.url) }} />
          <p>{d.full ? 'Scan to follow the list' : 'Scan with your phone camera'}</p>
          <code>{shown}</code>
        </aside>
      </main>
      <footer className="tv-foot">Powered by Yer Up</footer>
    </div>
  );
}
