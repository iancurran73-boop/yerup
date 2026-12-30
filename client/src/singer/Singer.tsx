// The singer page, opened from a QR code at yerup.co.uk/name. No install, no account.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { get, post, live, store, ordinal } from '../api';
import { makeCard } from './shareCard';
import { Mascot, character, pair } from '../lib/mascots';
import '../styles/singer.css';
import { QuizPlay } from '../game/Quiz';
import { ShowPhone } from '../game/Shows';

let memo = '';
function singerId() {
  if (memo) return memo;
  let t = store.get('yu_singer');
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(t)) { const b = new Uint8Array(18); crypto.getRandomValues(b); t = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''); store.set('yu_singer', t); }
  return (memo = t);
}
const hdr = () => ({ 'x-singer': singerId() });
/* The draw, in the bar's own terms: one a song or one each, any limit, and when it is drawn. */
export const drawLine = (p: any) => {
  const d = p.draw, played = p.mode === 'disco', either = p.mode === 'mixed' && d.plays;
  const how = d.per === 'person' ? `${played ? 'Get a song played' : either ? 'Sing or get a song played' : 'Sing tonight'} and you are in` : `${played ? 'Every song you get played' : either ? 'Every song you sing or get played' : 'Every song you sing'} is an entry in`;
  return `${how} the free prize draw${d.prize ? ` for ${d.prize}` : ''}.${d.per !== 'person' && d.cap ? ` Up to ${d.cap} entries each.` : ''}${d.when ? ` Drawn at ${d.when}.` : ''}`;
};
const flapWord = (r: any) => (r.status === 'pending' ? 'SENT' : r.status === 'coming' ? 'SOON' : r.status === 'playing' ? 'NOW' : r.status === 'singing' ? 'NOW' : r.place === 2 ? 'NEXT' : ordinal(r.place).toUpperCase());

function Flaps({ word, small }: { word: string; small?: boolean }) {
  return (
    <div className={'flaps' + (small ? ' small' : '')} role="img" aria-label={word}>
      {word.padEnd(4, ' ').slice(0, 4).split('').map((c, i) => <span className="flap flip" key={i + c} aria-hidden="true">{c}</span>)}
    </div>
  );
}

/* After a song: a picture to post, drawn on this phone. Shown until the singer shares it or says not now. */
function ShareCard({ page, r, slug, onClose, say }: { page: any; r: any; slug: string; onClose: () => void; say: (m: string) => void }) {
  const [url, setUrl] = useState(''), blob = useRef<Blob | null>(null);
  const th = page.branded ? page.theme : null, place = page.venue || page.name;
  const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const under = [page.venue && page.venue !== page.name ? page.name : '', page.town, day].filter(Boolean).join(' · ');
  const file = `yer-up-${slug}.png`, words = `${r.duet ? 'We' : 'I'} sang ${r.title} at ${place}.`;
  useEffect(() => {
    let dead = false, made = '';
    makeCard({ title: r.title, artist: r.artist, duet: r.duet, place, under, mascot: page.mascot || undefined, ground: th ? th.ground : page.colour, ink: th?.ink, panel: th?.panel, panelInk: th?.panelInk, display: th?.display, caps: th?.caps, logo: th?.logo, radius: th?.radius })
      .then((b) => { if (dead) return; blob.current = b; made = URL.createObjectURL(b); setUrl(made); }).catch(() => {});
    return () => { dead = true; if (made) URL.revokeObjectURL(made); };
  }, [r.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const shareable = () => { try { return !!blob.current && !!(navigator as any).canShare?.({ files: [new File([blob.current], file, { type: 'image/png' })] }); } catch { return false; } };
  async function share() {
    try { await (navigator as any).share({ files: [new File([blob.current!], file, { type: 'image/png' })], text: words }); onClose(); }
    catch (e: any) { if (e?.name !== 'AbortError') say('Sharing did not open. Save the picture instead.'); }
  }
  if (!url) return null;
  return (
    <section className="share" aria-label="Share your song">
      <img src={url} width={1080} height={1350} alt={`A picture that says: ${words}`} />
      <div className="share-t">
        <h2>Nice one. Share it?</h2>
        <p>A picture for your socials. It is made on your phone, and nobody sees it unless you post it.</p>
        <div className="act">
          {shareable() && <button className="btn k" onClick={share}>Share</button>}
          <a className={'btn ' + (shareable() ? 'o' : 'k')} href={url} download={file}>Save the picture</a>
          <button className="text" onClick={onClose}>Not now</button>
        </div>
      </div>
    </section>
  );
}

export default function Singer() {
  const { slug = '' } = useParams();
  const base = `/api/p/${encodeURIComponent(slug)}`;
  const [page, setPage] = useState<any>(null), [missing, setMissing] = useState(false);
  const [state, setState] = useState<{ queue: any[]; mine: any[] }>({ queue: [], mine: [] });
  const [tab, setTab] = useState<'request' | 'list'>('request');
  const [q, setQ] = useState(''), [results, setResults] = useState<any[]>([]), [resultsFor, setResultsFor] = useState<string | null>(null);
  const [title, setTitle] = useState(''), [artist, setArtist] = useState(''), [duet, setDuet] = useState(''), [keyChange, setKeyChange] = useState(0), [note, setNote] = useState(''), [play, setPlay] = useState(false);
  const [alerts, setAlerts] = useState<'off' | 'on' | 'none'>('off');
  const audio = useRef<any>(null), lastAlert = useRef(''), lock = useRef<any>(null), pushed = useRef(false);
  const [name, setName] = useState(store.get('yu_name')), [ask, setAsk] = useState<any>(null), [draft, setDraft] = useState(''), [room, setRoom] = useState<any>(null), [code, setCode] = useState('');
  const [toast, setToast] = useState(''), [busy, setBusy] = useState(false);
  const [gone, setGone] = useState<number[]>([]);
  const [carded, setCarded] = useState<number[]>(() => store.get('yu_cards').split(',').map(Number).filter(Boolean));
  const toastTimer = useRef<any>();
  const say = (m: string) => { setToast(m); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(''), 3400); };

  const refresh = useCallback(async () => {
    try { const [p, s] = await Promise.all([get(base), get(base + '/state', hdr())]); setPage(p); setState(s); setOffline(false); }
    catch (e: any) { if (e.status === 404) setMissing(true); else if (!e.status) setOffline(true); }
  }, [base]);
  // Pub signal comes and goes. Say so, instead of quietly showing an old place in the list.
  const [offline, setOffline] = useState(false);
  useEffect(() => { const off = () => setOffline(true), on = () => refresh(); window.addEventListener('offline', off); window.addEventListener('online', on); return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on); }; }, [refresh]);
  useEffect(() => { refresh(); return live(base + '/events', refresh); }, [base, refresh]);

  useEffect(() => {
    if (!page?.hasList) return;
    const term = q.trim(), t = setTimeout(() => get(`${base}/songs?q=${encodeURIComponent(term)}`).then((r) => { setResults(r.songs); setResultsFor(term); }).catch(() => {}), 180);
    return () => clearTimeout(t);
  }, [q, page?.hasList, base]);

  // A branded pub's fonts are loaded only when its page is opened.
  useEffect(() => {
    if (!page?.branded) return;
    const fams = [...new Set([page.theme.display, page.theme.body].filter(Boolean))] as string[];
    const link = document.createElement('link'); link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?' + fams.map((f) => 'family=' + f.replace(/ /g, '+') + ':wght@500;700;800').join('&') + '&display=swap';
    document.head.appendChild(link); document.title = page.name;
    return () => link.remove();
  }, [page?.branded, page?.theme?.display, page?.theme?.body, page?.name]);

  /* ---- "you're next": buzz, tone and a title change while the page is open, and keep the screen awake ---- */
  const asPlay = page?.mode === 'disco' || (page?.mode === 'mixed' && play), coming: any[] = (state as any).coming || [];
  const mineNow = state.mine.some((x) => x.status === 'singing') ? 'now' : state.mine.some((x) => x.status === 'playing') ? 'on' : state.mine.some((x) => x.status === 'queued' && x.place === 2) ? 'next' : '';
  const hasLive = state.mine.some((x) => ['pending', 'queued', 'singing', 'coming'].includes(x.status));
  useEffect(() => {
    if (mineNow === lastAlert.current) return;
    lastAlert.current = mineNow;
    if (!mineNow) return;
    try { navigator.vibrate?.(mineNow === 'now' ? [300, 120, 300, 120, 600] : [250, 120, 250]); } catch { /* not on this phone */ }
    try {
      const ctx = audio.current;
      if (ctx) { ctx.resume?.(); [0, 0.22, 0.44].slice(0, mineNow === 'now' ? 3 : 2).forEach((t, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880 + i * 220; g.gain.setValueAtTime(0.0001, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18); o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2); }); }
    } catch { /* no sound */ }
  }, [mineNow]);
  useEffect(() => {
    if (!page || page.branded && !mineNow) return;
    if (mineNow) document.title = mineNow === 'now' ? "YER UP! Get to the mic" : mineNow === 'on' ? 'Your song is on now' : "You're next";
    else if (!page.branded) document.title = `${page.name} on Yer Up`;
  }, [mineNow, page]);
  useEffect(() => {
    const want = async () => { try { if (hasLive && document.visibilityState === 'visible' && !lock.current) { lock.current = await (navigator as any).wakeLock?.request('screen'); lock.current?.addEventListener?.('release', () => { lock.current = null; }); } } catch { /* not allowed */ } };
    if (hasLive) want(); else { lock.current?.release?.(); lock.current = null; }
    document.addEventListener('visibilitychange', want);
    return () => document.removeEventListener('visibilitychange', want);
  }, [hasLive]);
  /* ---- alerts with the phone locked: needs the browser's permission, and is not offered by every phone ---- */
  const canPush = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  async function subscribe(askFirst: boolean) {
    const reg = await navigator.serviceWorker.register('/sw.js');
    if (askFirst && (await Notification.requestPermission()) !== 'granted') { setAlerts('none'); say('Alerts are blocked in this browser. Keep this page open and it will tell you.'); return; }
    if (Notification.permission !== 'granted') return;
    await navigator.serviceWorker.ready;
    const { key } = await get('/api/push/key'), pad = '='.repeat((4 - (key.length % 4)) % 4), raw = atob((key + pad).replace(/-/g, '+').replace(/_/g, '/'));
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) }));
    await post(base + '/push', { subscription: sub.toJSON() }, hdr());
    setAlerts('on');
  }
  useEffect(() => {
    // someone who allowed alerts on an earlier night is signed up again without being asked
    if (!canPush || !hasLive || pushed.current || Notification.permission !== 'granted') return;
    pushed.current = true; subscribe(false).catch(() => {});
  }, [canPush, hasLive]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(payload: any, who = name) {
    if (!who) { setAsk(payload); return; }
    setBusy(true);
    try {
      // sound is only allowed after a tap, so the alert tone is set up here
      try { audio.current ||= new ((window as any).AudioContext || (window as any).webkitAudioContext)(); } catch { /* no sound on this phone */ }
      await post(base + '/requests', { ...payload, name: who, duet, keyChange, note, play: asPlay, code }, hdr());
      setCode(''); setRoom(null);
      setQ(''); setTitle(''); setArtist(''); setDuet(''); setKeyChange(0); setNote(''); say(`Sent to ${page.host}.`); await refresh();
    } catch (e: any) { if (e.status === 428) setRoom({ payload, who, why: e.message }); else say(e.message); }
    setBusy(false);
  }
  async function cancel(id: number) { try { await post(`${base}/requests/${id}/cancel`, {}, hdr()); say('Request cancelled.'); await refresh(); } catch (e: any) { say(e.message); } }

  if (missing) return <div className="stage"><div className="phone"><div className="screen pad"><p className="lbl">Yer Up</p><h1 className="h1">Nothing at this address.</h1><p className="sub">Check the code you scanned, or ask your host for their link.</p><Mascot id="pipes" pose="idle" className="lost" label="" /><div className="grow" /><a className="btn k wide" href="/">What is Yer Up?</a></div></div></div>;
  if (!page) return <div className="stage"><div className="phone"><div className="screen pad" aria-busy="true" /></div></div>;
  // Gameshow mode: the same code opens the quiz instead of song requests.
  if (page.gameshow) return page.game && page.game !== 'quiz' ? <ShowPhone slug={slug} page={page} /> : <QuizPlay slug={slug} page={page} />;

  const th = page.branded ? page.theme : null;
  const style: any = th
    ? { '--g': th.ground, '--ink': th.ink, '--sign': th.panel, '--cream': th.panelInk, '--card': th.card, '--r': th.radius + 'px', '--display': `'${th.display}', system-ui, sans-serif`, '--body': `'${th.body}', system-ui, sans-serif` }
    : { '--g': page.colour };
  const cls = 'phone' + (th ? ` themed sign-${th.sign} pat-${th.pattern}${th.caps ? ' caps' : ''}` : '');
  const active = state.mine.filter((r) => ['pending', 'queued', 'singing', 'coming', 'playing'].includes(r.status));
  const mineLive = active.filter((r) => r.status !== 'playing');
  const last = state.mine.find((r) => (r.status === 'declined' || r.status === 'removed') && !gone.includes(r.id));
  const canAsk = page.open && !page.paused && !page.full && mineLive.length < page.maxLive;
  const sung = page.sharing ? state.mine.find((r) => r.status === 'done' && !carded.includes(r.id)) : null;
  const closeCard = (id: number) => { const next = [...carded, id].slice(-30); setCarded(next); store.set('yu_cards', next.join(',')); };
  const exact = results.some((s) => s.title.toLowerCase() === q.trim().toLowerCase());
  const where = page.venue && page.venue !== page.name ? `Tonight at ${page.venue}${page.town ? ', ' + page.town : ''}.${page.until ? ' Until ' + page.until + '.' : ''}` : page.until ? `Tonight until ${page.until}.` : '';

  const who = page.mascot && character(page.mascot) ? page.mascot : '', tone = th ? pair(th.ink, th.ground) : pair('#15130F', page.colour);
  return (
    <div className="stage" style={style}>
      <div className={cls}>
        <div className={'screen pad' + (who ? ' has-mascot' : '')}>
          {who && <Mascot id={who} pose={mineNow ? 'yer-up' : sung ? 'cheer' : 'idle'} body={tone.body} face={tone.face} className="top" />}
          {th?.logo && <img className="logo" src={th.logo} alt={page.name} />}
          <p className="lbl">{page.mode === 'disco' ? 'Song requests tonight' : page.mode === 'mixed' ? 'Karaoke and requests tonight' : page.kind === 'pub' ? 'Song requests' : 'Karaoke tonight'}</p>
          <h1 className="h1">{page.name}</h1>
          {(th?.tagline || where) && <p className="sub">{th?.tagline || where}</p>}
          {(state as any).won ? <div className="wonbox" role="status"><b>You have won the draw!</b><span>{page.draw?.prize ? page.draw.prize + '. ' : ''}Go and see {page.host}.</span></div>
            : page.draw && page.open && <p className="drawline">{drawLine(page)}</p>}

          {!page.running && <p className="notice">Requests are not running here right now.</p>}
          {page.running && !page.open && <p className="notice">Requests are not open yet. This page updates by itself when {page.host} starts.</p>}
          {page.open && page.paused && <p className="notice">{page.host} has paused requests for a moment.</p>}
          {page.open && page.full && active.length === 0 && !sung && (
            <section className="sign fullup" aria-live="polite">
              <div className="top"><span>Tonight's list</span><span>{page.venue || page.name}</span></div>
              <Flaps word="FULL" />
              <p className="song">{page.fullMessage}</p>
              <p className="line">You can still watch the list from here.</p>
            </section>)}

          {(active.length > 0 || last) && (
            <section className="sign" aria-live="polite">
              {active.map((r, i) => (
                <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="top"><span>{r.play ? 'Your request' : 'Your place in the list'}</span><span>{page.venue || page.name}</span></div>
                  <Flaps word={flapWord(r)} small={i > 0} />
                  <div><p className="song">{r.title}</p>{r.artist && <p className="by">{r.artist}</p>}</div>
                  {(r.duet || r.keyChange !== 0) && <p className="chiprow">{r.duet && <span>With {r.duet}</span>}{r.keyChange !== 0 && <span>Key {r.keyChange > 0 ? '+' : ''}{r.keyChange}</span>}</p>}
                  <p className="line">{r.message}{r.status === 'queued' && r.waitMins > 0 ? ` About ${r.waitMins} minutes.` : ''}</p>
                  {page.sharing && r.status === 'queued' && r.place === 2 && <p className="film">Want it on film? Get a friend filming before you go up.</p>}
                  {r.status !== 'singing' && r.status !== 'playing' && <div className="act"><button className="btn o" onClick={() => cancel(r.id)}>Cancel this request</button></div>}
                </div>
              ))}
              {mineLive.length > 0 && !mineNow.includes('now') && (canPush && alerts === 'off' && Notification.permission === 'default'
                ? <div className="act"><button className="btn o" onClick={() => subscribe(true).catch(() => say('Alerts did not switch on. Keep this page open and listen out for your name.'))}>{mineLive.every((r: any) => r.play) ? 'Buzz my phone when my song is on' : 'Buzz my phone when I am next'}</button></div>
                : <p className="hint">{alerts === 'on' || (canPush && Notification.permission === 'granted') ? (mineLive.every((r: any) => r.play) ? 'Alerts are on. Your phone will tell you when your song is on.' : 'Alerts are on. Your phone will tell you when you are next.') : (mineLive.every((r: any) => r.play) ? 'Keep this page open to see when your song is on.' : 'Keep this page open and on screen. If you lock your phone or swap apps it cannot tell you, so listen out for your name too.')}</p>)}
              {last && <><p className="line" style={active.length ? { borderTop: '1px solid #38352f', paddingTop: 12 } : undefined}><b>{last.title}:</b> {last.message}</p><div className="act"><button className="btn o" onClick={() => setGone([...gone, last.id])}>OK</button></div></>}
            </section>
          )}

          {sung && <ShareCard key={sung.id} page={page} r={sung} slug={slug} say={say} onClose={() => closeCard(sung.id)} />}

          <div className="seg" role="tablist">
            <button role="tab" aria-selected={tab === 'request'} onClick={() => setTab('request')}>Request</button>
            <button role="tab" aria-selected={tab === 'list'} onClick={() => setTab('list')}>{page.mode === 'disco' ? `Coming up (${coming.length})` : `The list (${state.queue.length + (page.mode === 'mixed' ? coming.length : 0)})`}</button>
          </div>

          {tab === 'list' && page.mode !== 'karaoke' && coming.length > 0 && (
            <>
              {page.mode === 'mixed' && <p className="lbl" style={{ marginTop: 14 }}>Songs coming up</p>}
              <ul className="rows">
                {coming.map((r: any) => <li key={r.id} className={r.mine ? 'me' : ''}><div className="t"><h3>{r.title}</h3><p>{r.artist ? r.artist + '. ' : ''}Asked for by {r.who}{r.mine ? ' (you)' : ''}</p></div></li>)}
              </ul>
              {page.mode === 'mixed' && state.queue.length > 0 && <p className="lbl" style={{ marginTop: 14 }}>Singers</p>}
            </>
          )}
          {tab === 'list' && page.mode === 'disco' && !coming.length && <p className="notice">Nothing coming up yet. Ask for the first one.</p>}
          {tab === 'list' && page.mode !== 'disco' && (state.queue.length ? (
            <ol className="rows">
              {state.queue.map((r) => <li key={r.id} className={r.mine ? 'me' : ''}><span className="n" aria-hidden="true">{r.place}</span><div className="t"><h3>{r.who}{r.mine ? ' (you)' : ''}</h3><p>{r.title}{r.singing ? '. Singing now.' : ''}</p></div></li>)}
            </ol>
          ) : (page.mode === 'mixed' && coming.length ? null : <p className="notice">Nobody in the list yet. Be the first.</p>))}

          {tab === 'request' && page.open && !canAsk && !page.paused && !page.full && <p className="notice">You have {mineLive.length} in. Ask again once one has been {page.mode === 'disco' ? 'played' : 'sung'}.</p>}
          {tab === 'request' && page.open && page.full && !page.paused && (active.length > 0 || sung) && <p className="notice">{page.fullMessage}</p>}
          {tab === 'request' && canAsk && (
            <>
              {page.mode === 'mixed' && (
                <div className="seg two" role="group" aria-label="What would you like?">
                  <button type="button" aria-pressed={!play} onClick={() => setPlay(false)}>I want to sing</button>
                  <button type="button" aria-pressed={play} onClick={() => setPlay(true)}>Just play it</button>
                </div>
              )}
              {page.hasList ? (
                <>
                  <input className="search" type="search" autoComplete="off" aria-label="Search the song list" placeholder="Search the song list" value={q} onChange={(e) => setQ(e.target.value)} />
                  <ul className="rows">
                    {results.map((s) => <li key={s.id}><div className="t"><h3>{s.title}</h3><p>{s.artist}</p></div><button className="btn k" disabled={busy} onClick={() => send({ songId: s.id })}>{asPlay ? 'Play it' : 'Sing it'}</button></li>)}
                    {q.trim() && resultsFor === q.trim() && !exact && <li><div className="t"><h3>Not on the list?</h3><p>Ask for “{q.trim()}” anyway.</p></div><button className="btn k" disabled={busy} onClick={() => send({ title: q.trim() })}>Ask</button></li>}
                  </ul>
                </>
              ) : (
                <form className="ask" onSubmit={(e) => { e.preventDefault(); if (!title.trim()) return say('Type the song you want first.'); send({ title: title.trim(), artist: artist.trim() }); }}>
                  <label htmlFor="st">Song</label>
                  <input className="search" id="st" maxLength={80} autoComplete="off" placeholder="Song title" value={title} onChange={(e) => setTitle(e.target.value)} />
                  <label htmlFor="sa">Artist</label>
                  <input className="search" id="sa" maxLength={80} autoComplete="off" placeholder="Artist, if you know it" value={artist} onChange={(e) => setArtist(e.target.value)} />
                  <button className="btn k wide" type="submit" disabled={busy}>Send to {page.host}</button>
                </form>
              )}
              {(!asPlay || page.dedications) && <details className="more">
                <summary>{asPlay ? 'Add a dedication' : page.dedications ? 'Duet partner, key change or dedication' : 'Duet partner or key change'}{(!asPlay && (duet || keyChange)) || note ? ' (added)' : ''}</summary>
                <div className="in">
                  {!asPlay && <><label htmlFor="du">Singing with</label>
                  <input className="search" id="du" style={{ marginTop: 0 }} maxLength={30} autoComplete="off" placeholder="Their name" value={duet} onChange={(e) => setDuet(e.target.value)} />
                  <label id="kl">Key change</label>
                  <div className="keyrow" role="group" aria-labelledby="kl">
                    <button type="button" aria-label="Lower" disabled={keyChange <= -6} onClick={() => setKeyChange(keyChange - 1)}>−</button>
                    <span aria-live="polite">{keyChange === 0 ? 'Original key' : `${keyChange > 0 ? '+' : ''}${keyChange}`}</span>
                    <button type="button" aria-label="Higher" disabled={keyChange >= 6} onClick={() => setKeyChange(keyChange + 1)}>+</button>
                  </div></>}
                  {page.dedications && <><label htmlFor="dn">Dedication, for {page.host} to read out</label>
                    <input className="search" id="dn" style={{ marginTop: 0 }} maxLength={80} autoComplete="off" placeholder="For Mam, on her birthday" value={note} onChange={(e) => setNote(e.target.value)} /></>}
                </div>
              </details>}
            </>
          )}

          <div className="grow" />
          <p className="foot"><a href="/">Powered by Yer Up</a><a href="/privacy">Privacy</a>{name && <button onClick={() => { setDraft(name); setAsk({ rename: true }); }} style={{ textDecoration: 'underline' }}>Singing as {name}</button>}</p>
        </div>

        {room && (
          <div className="veil" onClick={(e) => { if (e.target === e.currentTarget) setRoom(null); }}>
            <form className="sheet" onSubmit={(e) => { e.preventDefault(); if (code.length === 3) send(room.payload, room.who); }}>
              <h2>Tonight’s code</h2>
              <p>{room.why} It is only asked once.</p>
              <label htmlFor="rc">3-digit code</label>
              <input id="rc" autoFocus inputMode="numeric" pattern="[0-9]*" maxLength={3} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
              <button className="btn g wide" type="submit" disabled={code.length !== 3 || busy}>Send my request</button>
              <button className="text" type="button" onClick={() => setRoom(null)}>Not now</button>
            </form>
          </div>
        )}
        {ask && (
          <div className="veil" onClick={(e) => { if (e.target === e.currentTarget) setAsk(null); }}>
            <form className="sheet" onSubmit={(e) => { e.preventDefault(); const who = draft.trim(); if (!who) return; setName(who); store.set('yu_name', who); const a = ask; setAsk(null); if (!a.rename) send(a, who); }}>
              <h2>{asPlay && !ask.rename ? 'Who is asking?' : 'What name should we call out?'}</h2>
              <p>{asPlay && !ask.rename ? `So ${page.host} knows who it is from. It shows beside your song once it is accepted.` : `This is what ${page.host} reads out. It shows on the list once you are accepted.`}</p>
              <label htmlFor="nm">Your name</label>
              <input id="nm" autoFocus maxLength={30} autoComplete="given-name" value={draft} onChange={(e) => setDraft(e.target.value)} />
              <button className="btn g wide" type="submit">{ask.rename ? 'Save' : 'Send my request'}</button>
              <button className="text" type="button" onClick={() => setAsk(null)}>Not now</button>
            </form>
          </div>
        )}
        {offline && <div className="nosig" role="alert">No signal. Your place in the list is safe, and this page catches up by itself when you are back online.</div>}
        <div className={'toast' + (toast ? ' show' : '')} role="status" aria-live="polite">{toast}</div>
      </div>
    </div>
  );
}
