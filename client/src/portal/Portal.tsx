// The subscriber's portal: live desk, song list, gigs, QR code, settings and billing.
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, post, patch, del, live, ordinal, store } from '../api';
import { parseSongs, unique, type Item } from '../lib/import';
import { qrSvg } from '../lib/qr';
import { Gameshow, Tickets, TuneCards } from '../game/Shows';
import { HelpTab } from './Help';
import '../styles/desk.css';
import { CAST, Mascot, character } from '../lib/mascots';

const num = (n: number) => n.toLocaleString('en-GB');
const ago = (t: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000)); return m < 1 ? 'just now' : `${m} min ago`; };
const CHIP: Record<string, string> = { trial: 'warn', active: 'ok', pastdue: 'bad', off: 'bad', suspended: 'off', cancelled: 'off', pending: 'warn', ended: 'bad' };
/* "8pm", "11.30pm" or "23:00" as the 24-hour time a time field wants. */
const asTime = (t: string) => { const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*$/i.exec(t || ''); if (!m) return ''; let h = +m[1] % 24; const ap = (m[3] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return `${String(h).padStart(2, '0')}:${m[2] || '00'}`; };
const nowTime = () => { const d = new Date(Math.round(Date.now() / 300e3) * 300e3); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/* A suggested finish is only offered if it is still a good while off. */
const laterToday = (t: string) => { if (!t) return ''; const [h, m] = t.split(':').map(Number), d = new Date(), mins = (h * 60 + m) - (d.getHours() * 60 + d.getMinutes()); return mins > 60 || mins < -12 * 60 ? t : ''; };
const Icon = ({ d }: { d: string }) => <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
const Switch = ({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) => <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}><i /></button>;
const key = (n: number) => (n ? `Key ${n > 0 ? '+' : ''}${n}` : '');

export default function Portal() { const p = new URLSearchParams(location.search), t = p.get('tickets'), c = p.get('cards'); return t ? <Tickets strips={+t} /> : c ? <TuneCards count={+c} /> : <PortalMain />; }
function PortalMain() {
  const [me, setMe] = useState<any>(null), [desk, setDesk] = useState<any>({ night: null, pending: [], queue: [] });
  const [tab, setTab] = useState('live'), [toast, setToast] = useState('');
  const timer = useRef<any>();
  const say = (m: string) => { setToast(m); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(''), 3600); };
  const reload = useCallback(async () => {
    try {
      if (waiting().length) await flush();   // anything pressed while the connection was down goes first, in the order it was pressed
      const [m, d] = await Promise.all([get('/api/portal/me'), get('/api/portal/desk')]); setMe(m); setDesk(d); setOffline(false); setAsAt(0);
      store.set(CACHE, JSON.stringify({ me: m, desk: d, at: Date.now() }));
    }
    catch (e: any) {
      if (e.status === 401 || e.status === 403) location.href = '/login';
      else if (!e.status) { setOffline(true); setMe((cur: any) => { if (cur) return cur; try { const c = JSON.parse(store.get(CACHE)); if (c?.me && Date.now() - c.at < 18 * 3600e3) { setDesk(c.desk); setAsAt(c.at); return c.me; } } catch {} return cur; }); }
    }
  }, []);
  /* Without a connection the desk's main buttons still work: the press is kept on this laptop, the list on screen moves on, and the press is sent when the connection is back. */
  const [asAt, setAsAt] = useState(0), [held, setHeld] = useState(() => waiting().length);
  const flush = () => (sending ||= (async () => {   // one sender at a time, however many things ask: a press must never go through twice
    try {
      for (let list = waiting(); list.length; list = waiting()) {
        try { await post(list[0].path, list[0].body); } catch (e: any) { if (!e.status) throw e; /* the server said no (already dealt with): drop it and carry on */ }
        store.set(QUEUE, JSON.stringify(waiting().slice(1))); setHeld(waiting().length);
      }
    } finally { sending = null; }
  })());
  const send = async (path: string, body?: any, done?: string) => {
    if (!waiting().length) { try { await post(path, body); if (done) say(done); await reload(); return; } catch (e: any) { if (e.status) { say(e.message); return; } } }
    store.set(QUEUE, JSON.stringify([...waiting(), { path, body }].slice(-200))); setHeld(waiting().length); setOffline(true);
    setDesk((d: any) => { const next = ahead(d, path); store.set(CACHE, JSON.stringify({ me, desk: next, at: asAt || Date.now() })); return next; });
    say('No connection. Kept on this laptop, and it will go through when the connection is back.');
  };
  // A new request makes a sound and shows in the tab's title, for a host whose eyes are on the music.
  const [offline, setOffline] = useState(false), [sound, setSound] = useState(() => store.get('yu-desk-sound') !== 'off');
  const newest = useRef<number | null>(null), audio = useRef<any>(null);
  const ding = () => {
    try {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext; if (!AC) return;
      const ac = audio.current || (audio.current = new AC()); if (ac.state === 'suspended') ac.resume();
      [[880, 0], [1175, 0.16]].forEach(([f, at]) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.32); });
    } catch { /* no sound on this computer */ }
  };
  useEffect(() => {
    const n = desk.pending.length, top = desk.pending.reduce((m: number, r: any) => Math.max(m, r.id), 0);
    document.title = n ? `(${n}) new ${n === 1 ? 'request' : 'requests'} · Yer Up` : 'Live desk · Yer Up';
    if (newest.current !== null && top > newest.current && sound) ding();
    if (desk.night) newest.current = Math.max(newest.current ?? 0, top); else newest.current = null;
  }, [desk, sound]);
  const flipSound = () => { const on = !sound; setSound(on); store.set('yu-desk-sound', on ? 'on' : 'off'); if (on) ding(); };
  // The undo offer lasts a minute; look again when it runs out so the button goes.
  useEffect(() => { if (!desk.undo) return; const t = setTimeout(reload, desk.undo.secs * 1000 + 300); return () => clearTimeout(t); }, [desk.undo?.label, desk.undo?.secs, reload]);
  useEffect(() => { reload(); return live('/api/portal/events', reload); }, [reload]);
  // Keep the desk's page and files on this laptop, so a refresh while the wifi is down still opens it.
  useEffect(() => {
    const back = () => reload(); window.addEventListener('online', back);
    (async () => { try {
      if (!('serviceWorker' in navigator) || !('caches' in window)) return;
      await navigator.serviceWorker.register('/sw.js');
      const files = performance.getEntriesByType('resource').map((r) => new URL(r.name)).filter((u) => u.origin === location.origin && u.pathname.startsWith('/assets/')).map((u) => u.pathname);
      const c = await caches.open('yu-desk-v1'); await c.addAll(['/portal', ...new Set(files)]);
    } catch { /* an old browser: the desk still works while the connection holds */ } })();
    return () => window.removeEventListener('online', back);
  }, [reload]);
  useEffect(() => { const p = new URLSearchParams(location.search); if (p.get('billing') === 'done') say('Card saved. Your free month has started.'); if (p.get('branding') === 'done') say('Paid. We will be in touch about your look.'); if (p.toString()) history.replaceState(null, '', '/portal'); }, []);
  const run = async (fn: () => Promise<any>, done?: string) => { try { await fn(); if (done) say(done); await reload(); } catch (e: any) { say(e.message); } };

  // On a phone the tabs sit in one scrolling row, so bring the chosen one into view.
  useEffect(() => { const el = document.querySelector('.nav [aria-current="page"]'); if (el && window.matchMedia('(max-width:820px)').matches) el.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [tab, me]);

  if (!me) return null;
  const a = me.account, st = me.standing;
  const tabs = [['live', 'Live desk'], ['game', 'Gameshow'], ['songs', 'Song list'], ...(a.kind === 'presenter' ? [['gigs', 'Gigs']] : []), ['qr', 'QR code'], ['nights', 'Past nights'], ['trends', 'Trends'], ['settings', 'Settings'], ['billing', 'Plan and billing'], ['help', 'Help and ideas']];
  const ctx = { me, a, st, desk, run, send, say, reload, setTab, offline, sound, flipSound, asAt, held };
  return (
    <div className="app" style={{ ['--a' as any]: a.colour }}>
      <nav className="nav" aria-label="Portal">
        <div className="brand"><i aria-hidden="true">Y</i><span>Yer Up<small>{a.name}</small></span></div>
        <ul>{tabs.map(([id, label]) => <li key={id}><button aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}><span>{label}</span>{id === 'live' && desk.pending.length > 0 && <span className="count" aria-label={`${desk.pending.length} waiting`}>{desk.pending.length}</span>}</button></li>)}</ul>
        <div className="foot">
          <a href={`/${a.slug}`} target="_blank" rel="noopener">Open my singer page</a>
          <a href={`/${a.slug}/screen`} target="_blank" rel="noopener">Open the pub screen</a>
          {me.user.admin && <a href="/admin" onClick={async (e) => { e.preventDefault(); await post('/api/admin/act'); location.href = '/admin'; }}>Back to admin</a>}
          <button style={{ textDecoration: 'underline', textAlign: 'left' }} onClick={async () => { await post('/api/auth/signout'); try { localStorage.removeItem(CACHE); localStorage.removeItem(QUEUE); } catch {} location.href = '/'; }}>Sign out</button>
        </div>
      </nav>
      <main className="main">
        {me.user.acting && <div className="banner warn">You are viewing this account as the platform admin. This visit is logged.</div>}
        {st.key === 'pending' ? <Start {...ctx} /> : (
          <>
            {!st.ok && <div className="banner">{st.label}. Singers cannot send requests until this is sorted under Plan and billing.</div>}
            {st.key === 'pastdue' && <div className="banner warn">A payment is overdue. Update the card under Plan and billing within 7 days to keep requests running.</div>}
            {tab === 'live' && <Live {...ctx} />}
            {tab === 'game' && <Gameshow {...ctx} />}
            {tab === 'songs' && <><Songs {...ctx} /><Wanted {...ctx} /></>}
            {tab === 'nights' && <Nights {...ctx} />}
            {tab === 'trends' && <Trends {...ctx} />}
            {tab === 'gigs' && <Gigs {...ctx} />}
            {tab === 'qr' && <Qr {...ctx} />}
            {tab === 'settings' && <><Settings {...ctx} /><Cast {...ctx} /><People {...ctx} /></>}
            {tab === 'billing' && <><Billing {...ctx} /><Refer {...ctx} /></>}
            {tab === 'help' && <HelpTab {...ctx} />}
          </>
        )}
      </main>
      <div className={'toast' + (toast ? ' show' : '')} role="status" aria-live="polite">{toast}</div>
    </div>
  );
}

/* Shown once, after sign-up, when Stripe is connected: the card is taken here and the free month starts. */
function Start({ me, a, say }: any) {
  const [choice, setChoice] = useState(me.proOn && a.want_plan === 'pro' ? 'pro' : 'monthly'), [busy, setBusy] = useState(false), [mats, setMats] = useState(false);
  const go = async () => { setBusy(true); try { location.href = (await post('/api/portal/billing/checkout', { interval: choice === 'yearly' ? 'yearly' : 'monthly', plan: choice === 'pro' ? 'pro' : '', mats })).url; } catch (e: any) { say(e.message); setBusy(false); } };
  return (
    <>
      <div className="head"><div><h1>Start your free month</h1><p>Add a card to begin. Nothing is taken for 30 days, and you can cancel before then.</p></div></div>
      <section className="card" style={{ maxWidth: 560 }}>
        <h2>Pick your plan</h2>
        <div className="pick plans" role="group" aria-label="Your plan after the free month">
          <button aria-pressed={choice === 'monthly'} onClick={() => setChoice('monthly')}>Yer Up, £{me.price.monthly.toFixed(2)} a month<span>Karaoke lists and song requests</span></button>
          <button aria-pressed={choice === 'yearly'} onClick={() => setChoice('yearly')}>Yer Up, £{me.price.yearly} a year<span>The same, and works out at £{(me.price.yearly / 12).toFixed(2)} a month</span></button>
          {me.proOn && <button className="wide" aria-pressed={choice === 'pro'} onClick={() => setChoice('pro')}>Yer Up Pro, £{me.price.pro.toFixed(2)} a month<span>Adds quiz, bingo, music bingo, race nights, The Last Box, the wheel, the numbers draw and higher or lower</span></button>}
        </div>
        {!me.proOn && <p className="small mut">Want quiz, bingo and games? Start here, then email <a href="mailto:hello@yerup.co.uk">hello@yerup.co.uk</a> about Pro.</p>}
        {me.mats && <label className="tick" style={{ alignItems: 'flex-start' }}><input type="checkbox" checked={mats} onChange={(e) => setMats(e.target.checked)} /><span><b>Add {num(me.mats.qty)} beer mats printed with your code, £{me.mats.price}.</b><span className="mut small" style={{ display: 'block' }}>One payment, taken today. Delivered to a UK address. You design them in your portal first, and we print them once you are happy.</span></span></label>}
        <button className="btn a" disabled={busy} onClick={go}>{mats ? `Add my card, pay £${me.mats.price} for beer mats, and start` : 'Add my card and start'}</button>
        <p className="small mut">Payment is handled by Stripe. Yer Up never sees your card number.</p>
      </section>
    </>
  );
}

function Live({ me, a, st, desk, run, send, say, offline, sound, flipSound, asAt, held }: any) {
  const [no, setNo] = useState(0), [ending, setEnding] = useState(false), [gigId, setGigId] = useState<number | ''>(''), [venue, setVenue] = useState('');
  const [walk, setWalk] = useState({ who: '', title: '', artist: '' }), [mode, setMode] = useState('karaoke'), [walkPlay, setWalkPlay] = useState(false);
  const [starts, setStarts] = useState(nowTime), [ends, setEnds] = useState(() => laterToday('23:00'));
  const n = desk.night, cap = desk.capacity;
  const pickGig = (v: number | '') => { setGigId(v); const g = me.gigs.find((x: any) => x.id === v); if (g) { setStarts(asTime(g.starts) || nowTime()); setEnds(laterToday(asTime(g.ends))); } };
  if (!n) return (
    <>
      <div className="head"><div><h1>Live desk</h1><p>Requests are closed. Open them when you are set up and ready.</p></div></div>
      <section className="card" style={{ maxWidth: 560 }}>
        <h2>Open tonight's requests</h2>
        {a.kind === 'presenter' && (me.gigs.length ? (
          <div><label className="lab" htmlFor="gg">Where are you tonight?</label>
            <select className="field" id="gg" value={gigId} onChange={(e) => pickGig(e.target.value ? Number(e.target.value) : '')}>
              <option value="">Somewhere else</option>{me.gigs.map((g: any) => <option key={g.id} value={g.id}>{g.day}: {g.venue}{g.town ? ', ' + g.town : ''}</option>)}
            </select></div>
        ) : <p className="mut">Tip: add your regular nights under Gigs and pick one here.</p>)}
        {a.kind === 'presenter' && gigId === '' && <div><label className="lab" htmlFor="vn">Venue</label><input className="field" id="vn" maxLength={40} value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="The Lantern & Lark" /></div>}
        <div><span className="lab" id="ml">What kind of night?</span>
          <div className="row" role="group" aria-labelledby="ml">{[['karaoke', 'Karaoke'], ['disco', 'Disco requests'], ['mixed', 'Both']].map(([m, l]) => <button key={m} type="button" className={'btn s ' + (mode === m ? 'k' : 'l')} aria-pressed={mode === m} onClick={() => setMode(m)}>{l}</button>)}</div>
          <p className="small mut" style={{ marginTop: 6 }}>{mode === 'karaoke' ? 'Singers ask for a song and you call them up.' : mode === 'disco' ? 'Guests ask for a song and can add a dedication. Nobody sings, and you play them in any order.' : 'Guests choose on their phone: sing it, or just play it. You get a singer list and a list to play.'}</p></div>
        <div className="times">
          <div><label className="lab" htmlFor="stt">Show starts</label><input className="field" id="stt" type="time" value={starts} onChange={(e) => setStarts(e.target.value)} /></div>
          <div><label className="lab" htmlFor="fin">Show finishes</label><input className="field" id="fin" type="time" value={ends} onChange={(e) => setEnds(e.target.value)} /></div>
        </div>
        <p className="small mut">{!a.auto_full ? 'Closing the list when the night is full is switched off under Settings.' : ends ? `When there are enough singers to reach the finish, new requests are turned away with a friendly message. That allows ${a.song_mins} minutes a song${a.buffer_mins ? ` and lets the show run up to ${a.buffer_mins} minutes past the finish` : ''}; change either under Settings.` : 'Give a finish time and the list closes by itself once there are enough singers to reach it. Leave it empty to take requests all night.'}</p>
        <button className="btn a" disabled={!st.ok} onClick={() => run(() => post('/api/portal/night/open', { gigId: gigId || undefined, venue, starts, ends, mode }), 'Requests are open. Singers can scan your code.')}>Open requests</button>
        <p className="small mut">Singer names and requests are deleted when you end the night.</p>
      </section>
      <section className="card" style={{ maxWidth: 560 }}>
        <h2>First time? Have a practice night</h2>
        <p className="mut">Open a pretend night with made-up singers and try the whole desk: accept, decline, call the next singer, undo. Scan your own code to see the singer's side on your phone. Nothing is counted, and it is all wiped when you end it.</p>
        <button className="btn l" onClick={() => run(() => post('/api/portal/night/open', { practice: true, mode }), 'Practice night open. Send yourself a pretend request.')}>Open a practice night</button>
      </section>
    </>
  );
  const q = desk.queue, now = q[0], plays: any[] = desk.plays || [];
  const playList = n.mode !== 'karaoke' && (
    <>
      {n.mode === 'mixed' && <h2 style={{ marginTop: 22 }}>To play <span className="chip">{plays.length}</span></h2>}
      {desk.playing && <p className="small mut">On now: {desk.playing.title}, for {desk.playing.who}.</p>}
      {!plays.length && <p className="empty">Nothing waiting to be played.</p>}
      {plays.length > 0 && <ol className="q">{plays.map((r: any, i: number) => (
        <li key={r.id}><span className="n" aria-hidden="true">{i + 1}</span>
          <div className="t"><b>{r.title}</b><span className="mut">{r.artist ? r.artist + ' · ' : ''}for {r.who}{r.note ? ` · “${r.note}”` : ''}</span></div>
          <button className="btn a s" onClick={() => send(`/api/portal/requests/${r.id}/played`, undefined, `${r.who} has been told it is on.`)}>Playing now</button>
          <button className="icon" aria-label={`Remove ${r.title} from the list`} onClick={() => send(`/api/portal/requests/${r.id}/remove`, undefined, 'Removed from the list.')}><Icon d="M6 6l12 12M18 6L6 18" /></button></li>
      ))}</ol>}
    </>
  );
  return (
    <>
      <div className="head">
        <div><h1>Live desk</h1><p>{n.practice ? 'A practice night. Nothing here is counted.' : n.venue ? `Tonight at ${n.venue}${n.town ? ', ' + n.town : ''}.` : 'Tonight.'}{cap?.known ? ` Finishing at ${cap.ends}.` : ''}</p></div>
        <div className="tools">
          <button className="btn l" aria-pressed={sound} onClick={flipSound}>{sound ? 'Sound on' : 'Sound off'}</button>
          {n.mode !== 'karaoke' && <span className="chip">{n.mode === 'disco' ? 'Disco requests' : 'Karaoke and requests'}</span>}
          <span className={'chip ' + (n.paused || cap?.full ? 'warn' : 'ok')}>{n.paused ? 'Requests paused' : cap?.full ? 'List full' : 'Taking requests'}</span>
          {cap?.known && !cap.full && !n.more && a.auto_full && <span className="chip">{cap.room === 1 ? 'Room for 1 more' : `Room for ${cap.room} more`}</span>}
          {cap?.full && <button className="btn l" onClick={() => run(() => post('/api/portal/night/more', { more: true }), 'More singers can ask now. The list will not close by itself again tonight.')}>Let more in</button>}
          {n.more && cap?.known && <button className="btn l" onClick={() => run(() => post('/api/portal/night/more', { more: false }))}>Close when full</button>}
          <button className="btn l" onClick={() => run(() => post('/api/portal/night/pause', { paused: !n.paused }))}>{n.paused ? 'Resume requests' : 'Pause requests'}</button>
          {ending ? <><button className="btn k" onClick={() => { setEnding(false); run(() => post('/api/portal/night/end'), 'Night ended. The list has been cleared.'); }}>Yes, end and clear the list</button><button className="btn l" onClick={() => setEnding(false)}>Keep going</button></> : <button className="btn l" onClick={() => setEnding(true)}>End the night</button>}
        </div>
      </div>
      {offline && <div className="banner" role="alert">No connection.{asAt ? ` This is the list as it was at ${new Date(asAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : ''} You can keep calling singers up: {held ? `${held} ${held === 1 ? 'press is' : 'presses are'} kept on this laptop and will go through when the connection is back.` : 'what you press is kept on this laptop and sent when the connection is back.'} New requests will appear then too. Nothing sent by singers is lost.</div>}
      {n.practice && <div className="banner plain"><span>Practice night. Try anything: it is wiped when you end it.</span><button className="btn a s" onClick={() => run(() => post('/api/portal/practice/request'))}>Send a pretend request</button></div>}
      {desk.undo && <div className="banner plain" role="status"><span>{desk.undo.label}.</span><button className="btn k s" onClick={() => run(() => post('/api/portal/undo'), 'Put back as it was.')}>Undo</button></div>}
      {cap?.full && <div className="banner warn" role="status">{cap.over ? `It is past your finish time of ${cap.ends}.` : `The list is full: ${cap.live} ${cap.live === 1 ? 'singer takes' : 'singers take'} you to your finish at ${cap.ends}${a.buffer_mins ? `, with up to ${a.buffer_mins} minutes over` : ''}.`} New requests are being turned away with your message. Everyone already in keeps their place.</div>}
      <div className="cols live">
        <section className="card">
          <h2>New requests <span className="chip hot">{desk.pending.length}</span></h2>
          {!desk.pending.length && <p className="empty">Nothing waiting. Requests land here the moment {n.mode === 'disco' ? 'a guest' : 'a singer'} sends one.</p>}
          {desk.pending.map((r: any) => (
            <div className="req" key={r.id}>
              <div className="who"><span>{r.who}{r.duet ? ` and ${r.duet}` : ''}</span><span className="mut small">{ago(r.at)}</span></div>
              <div><h3>{r.title}</h3>{r.artist && <p className="mut">{r.artist}</p>}{r.note && <p className="note">“{r.note}”</p>}</div>
              <div className="row">
                {me.songs.n > 0 && <span className={'chip ' + (r.onList ? 'ok' : 'warn')}>{r.onList ? 'On your song list' : 'Not on your song list'}</span>}
                {n.mode === 'mixed' && <span className="chip">{r.play ? 'Just play it' : 'Wants to sing'}</span>}
                {r.same && <span className="chip warn">{r.same}</span>}
                {r.note && <span className="chip">Dedication</span>}
                {r.keyChange !== 0 && <span className="chip">{key(r.keyChange)}</span>}{r.duet && <span className="chip">Duet</span>}
              </div>
              {no === r.id ? (
                <><div className="row" role="group" aria-label="Why not">
                  {[['none', 'Do not have it'], ['tonight', 'Not tonight'], ['dupe', 'Already in the list']].map(([why, label]) => <button key={why} className="btn k s" onClick={() => { setNo(0); send(`/api/portal/requests/${r.id}/decline`, { why }, `Message sent to ${r.who}.`); }}>{label}</button>)}
                  <button className="btn l s" onClick={() => setNo(0)}>Back</button></div>
                  <div className="row"><button className="btn l s" onClick={() => { setNo(0); run(() => post(`/api/portal/singers/${r.singerId}/block`), 'That phone is blocked for tonight.'); }}>Block this phone for tonight</button></div></>
              ) : <div className="row"><button className="btn a" onClick={() => send(`/api/portal/requests/${r.id}/accept`, undefined, r.play ? `${r.title} is on your list to play. ${r.who} has been told.` : `${r.who} is in the list. They have been told.`)}>Accept</button><button className="btn l" onClick={() => setNo(r.id)}>Decline</button></div>}
            </div>
          ))}
        </section>
        {n.mode === 'disco' ? <section className="card"><h2>To play <span className="chip">{plays.length}</span></h2>{playList}</section> : <section className="card">
          <h2>Singer list <span className="chip">{q.length}</span></h2>
          {!now && <p className="empty">The list is empty.</p>}
          {now && <div className="now"><span className="lab">Singing now</span><div><h3>{now.who}{now.duet ? ` and ${now.duet}` : ''}</h3><p>{now.title}{now.artist ? ', ' + now.artist : ''}{now.keyChange ? `. ${key(now.keyChange)}` : ''}</p>{now.note && <p className="note">Read out: “{now.note}”</p>}</div><button className="btn a" onClick={() => send('/api/portal/next')}>Done. Call the next singer</button><button className="btn k s" onClick={() => send(`/api/portal/requests/${now.id}/noshow`, undefined, now.misses ? `${now.who} missed a second call and is off the list.` : `${now.who} has dropped two places and been told.`)}>{now.misses ? 'Not here again. Take them off' : 'Not here. Drop them two places'}</button></div>}
          {q.length > 1 && <ol className="q">{q.slice(1).map((r: any, i: number, arr: any[]) => (
            <li key={r.id}><span className="n" aria-hidden="true">{i + 2}</span>
              <div className="t"><b>{r.who}{r.duet ? ` and ${r.duet}` : ''} {r.turn > 1 && <span className="chip">{ordinal(r.turn)} song</span>} {r.keyChange !== 0 && <span className="chip">{key(r.keyChange)}</span>}</b><span className="mut">{r.title}{r.note ? ` · “${r.note}”` : ''}</span></div>
              <button className="icon" aria-label={`Move ${r.who} up`} disabled={i === 0} onClick={() => run(() => post(`/api/portal/requests/${r.id}/move`, { dir: -1 }))}><Icon d="M12 19V5M6 11l6-6 6 6" /></button>
              <button className="icon" aria-label={`Move ${r.who} down`} disabled={i === arr.length - 1} onClick={() => run(() => post(`/api/portal/requests/${r.id}/move`, { dir: 1 }))}><Icon d="M12 5v14M6 13l6 6 6-6" /></button>
              <button className="icon" aria-label={`Remove ${r.who} from the list`} onClick={() => send(`/api/portal/requests/${r.id}/remove`, undefined, 'Removed from the list.')}><Icon d="M6 6l12 12M18 6L6 18" /></button></li>
          ))}</ol>}
          {playList}
        </section>}
        <section className="card">
          <h2>Tonight</h2>
          <div className="stat"><div><b>{desk.pending.length}</b><span>waiting for an answer</span></div><div><b>{q.length + plays.length}</b><span>{n.mode === 'disco' ? 'to play' : 'in the list'}</span></div><div><b>{n.accepted}</b><span>accepted</span></div><div><b>{n.declined}</b><span>declined</span></div></div>
          {desk.roomCode && <div className="drawbox"><span className="lab">Tonight’s code</span><p className="roomcode">{desk.roomCode}</p><p className="small">A phone is asked for this once, with its first request. It shows on the TV when the screen is opened from this sign-in. Read it out if you have no screen.</p></div>}
          {desk.draw && <div className="drawbox">
            <span className="lab">Free prize draw{desk.draw.prize ? `: ${desk.draw.prize}` : ''}</span>
            <p className="small">{desk.draw.entries} {desk.draw.entries === 1 ? 'entry' : 'entries'} from {desk.draw.people} {desk.draw.people === 1 ? 'person' : 'people'} so far.{desk.draw.winner && <> Winner: <b>{desk.draw.winner}</b>.</>}</p>
            <button className="btn k s" disabled={!desk.draw.left} onClick={() => run(async () => { const r = await post('/api/portal/draw'); say(`The winner is ${r.winner}. Their phone and the pub screen have been told.`); })}>{desk.draw.drawn ? 'Draw again' : 'Draw a winner'}</button>
          </div>}
          <form style={{ display: 'flex', flexDirection: 'column', gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (!walk.who.trim() || !walk.title.trim()) return say('A name and a song are needed.'); run(() => post('/api/portal/requests', { ...walk, play: walkPlay }), `${walk.who} added to the list.`).then(() => setWalk({ who: '', title: '', artist: '' })); }}>
            <span className="lab">{n.mode === 'disco' ? 'Add a request by hand' : 'Add a singer by hand'}</span>
            <input className="field" aria-label="Singer's name" placeholder="Name" maxLength={30} value={walk.who} onChange={(e) => setWalk({ ...walk, who: e.target.value })} />
            <input className="field" aria-label="Song" placeholder="Song" maxLength={80} value={walk.title} onChange={(e) => setWalk({ ...walk, title: e.target.value })} />
            <input className="field" aria-label="Artist" placeholder="Artist" maxLength={80} value={walk.artist} onChange={(e) => setWalk({ ...walk, artist: e.target.value })} />
            {n.mode === 'mixed' && <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={walkPlay} onChange={(e) => setWalkPlay(e.target.checked)} /> Just play it, no singing</label>}
            <button className="btn l" type="submit">Add to the list</button>
          </form>
        </section>
      </div>
    </>
  );
}

function Songs({ me, run, say, reload }: any) {
  const [q, setQ] = useState(''), [rows, setRows] = useState<any[]>([]), [imp, setImp] = useState<any>(null), [progress, setProgress] = useState(-1), [clearing, setClearing] = useState(false);
  const load = useCallback(() => get(`/api/portal/songs?q=${encodeURIComponent(q.trim())}`).then((r) => setRows(r.rows)).catch(() => {}), [q]);
  useEffect(() => { const t = setTimeout(load, 180); return () => clearTimeout(t); }, [load, me.songs.n]);

  function take(name: string, text: string) {
    const p = parseSongs(text);
    if (!p.items.length) return say('No songs found in that file. Try a database.xml, a CSV or a list of file names.');
    const count: Record<string, number> = {}; p.items.forEach((x) => (count[x.ext] = (count[x.ext] || 0) + 1));
    const kar = ['zip', 'cdg', 'kar'].some((k) => count[k]), exts: Record<string, boolean> = {};
    Object.keys(count).forEach((k) => (exts[k] = kar ? ['zip', 'cdg', 'kar'].includes(k) : true));
    setImp({ step: 'preview', name, format: p.format, items: p.items, count, exts, swap: false });
  }
  async function upload(mode: 'replace' | 'add') {
    const files: Item[] = imp.items.filter((x: Item) => imp.exts[x.ext]), list = unique(files, imp.swap), size = 1000;
    setProgress(0);
    try {
      let total = 0;
      for (let i = 0; i < list.length || i === 0; i += size) {
        const last = i + size >= list.length;
        total = (await post('/api/portal/songs/import', { first: i === 0, last, mode, songs: list.slice(i, i + size), source: imp.name, format: imp.format, files: files.length })).total;
        setProgress(Math.min(100, Math.round(((i + size) / Math.max(1, list.length)) * 100)));
      }
      setImp(null); say(`${num(total)} songs on your list. Singers can search them now.`); await reload();
    } catch (e: any) { say(e.message); }
    setProgress(-1);
  }

  if (imp?.step === 'pick') return (
    <>
      <div className="head"><div><h1>Import your songs</h1><p>Bring your library in once. Singers then search what you really have, so you rarely have to say no.</p></div><div className="tools"><button className="btn l" onClick={() => setImp(null)}>Back to the song list</button></div></div>
      <div className="two">
        <section className="card"><h2>Choose a file</h2>
          <div><label className="lab" htmlFor="file">A VirtualDJ database, a spreadsheet, a playlist or a list of file names</label>
            <input className="field" id="file" type="file" accept=".xml,.csv,.tsv,.txt,.m3u,.m3u8" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => take(f.name, String(rd.result)); rd.onerror = () => say('That file could not be read.'); rd.readAsText(f); }} /></div>
          <p className="small mut">The file is read on this computer. Only song titles and artists are sent to Yer Up, never the music.</p></section>
        <section className="card"><h2>Where to find it</h2><div className="ways">
          <div><h3>VirtualDJ, your whole library</h3><p className="mut">Choose the file called database.xml in your VirtualDJ folder. Karaoke kept on an external drive has its own database.xml, in the VirtualDJ folder on that drive.</p></div>
          <div><h3>VirtualDJ, just your karaoke folder</h3><p className="mut">Right-click the folder, choose Export, then the Text tab and CSV. Choose the file it saves.</p></div>
          <div><h3>Anything else</h3><p className="mut">A spreadsheet saved as CSV with Artist and Title columns, a saved playlist, or a plain list of file names such as “DK204-07 - Queen - Bohemian Rhapsody.zip”.</p></div></div></section>
      </div>
    </>
  );
  if (imp?.step === 'preview') {
    const files = imp.items.filter((x: Item) => imp.exts[x.ext]), list = unique(files, imp.swap), kinds = Object.keys(imp.exts).sort((x, y) => imp.count[y] - imp.count[x]);
    return (
      <>
        <div className="head"><div><h1>Check the import</h1><p>{imp.name}. {imp.format}, {num(imp.items.length)} files read.</p></div><div className="tools"><button className="btn l" onClick={() => setImp({ step: 'pick' })}>Choose a different file</button></div></div>
        <div className="two">
          <section className="card"><h2>What goes in <span className="chip ok">{num(list.length)} songs</span></h2>
            {kinds.length > 1 && <div><p className="lab">Which of these are your karaoke?</p>
              {kinds.map((k) => <label className="tick" key={k}><input type="checkbox" checked={imp.exts[k]} onChange={(e) => setImp({ ...imp, exts: { ...imp.exts, [k]: e.target.checked } })} />{k === 'online' ? 'Online catalogue tracks' : k ? `.${k} files` : 'No file type given'} <span className="mut">{num(imp.count[k])}</span></label>)}
              <p className="small mut">Karaoke tracks are usually .zip or .cdg. Leave your music files unticked.</p></div>}
            {files.length > list.length && <p className="mut">{num(files.length - list.length)} files are a second version of a song already counted, so each song shows once.</p>}
            {progress >= 0 ? <div><div className="bar"><i style={{ width: progress + '%' }} /></div><p className="small mut">Sending {progress}%</p></div> : (
              <div className="row"><button className="btn a" disabled={!list.length} onClick={() => upload('replace')}>Replace my song list</button>{me.songs.n > 0 && <button className="btn l" disabled={!list.length} onClick={() => upload('add')}>Add to my song list</button>}<button className="btn l" onClick={() => setImp(null)}>Cancel</button></div>)}
          </section>
          <section className="card"><h2>First few songs</h2>
            <div className="scroll"><table><thead><tr><th>Song</th><th>Artist</th></tr></thead><tbody>{list.slice(0, 8).map((s, i) => <tr key={i}><td><b>{s[0]}</b></td><td className="mut">{s[1]}</td></tr>)}{!list.length && <tr><td colSpan={2} className="mut">Nothing ticked yet.</td></tr>}</tbody></table></div>
            <div className="set"><div><b>Song and artist the wrong way round?</b><span className="mut small">Some file names put the song first.</span></div><button className="btn l s" onClick={() => setImp({ ...imp, swap: !imp.swap })}>Swap them</button></div></section>
        </div>
      </>
    );
  }
  if (!me.songs.n) return (
    <>
      <div className="head"><div><h1>Song list</h1><p>You have not added a song list yet. It is optional.</p></div><div className="tools"><button className="btn a" onClick={() => setImp({ step: 'pick' })}>Import my songs</button></div></div>
      <div className="two">
        <section className="card"><h2>Without a list <span className="chip ok">How you run now</span></h2><ul style={{ listStyle: 'disc', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}><li>Singers type the song they want.</li><li>You look it up in your own software, then accept or decline.</li><li>They see their place in the list.</li></ul></section>
        <section className="card"><h2>With your list</h2><ul style={{ listStyle: 'disc', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}><li>Import it once, from VirtualDJ or a spreadsheet.</li><li>Singers search the songs you really have, so you rarely have to say no.</li><li>Songs on your list can go straight into the singer list.</li></ul><p className="small mut">Included in your subscription.</p></section>
      </div>
    </>
  );
  return (
    <>
      <div className="head"><div><h1>Song list</h1><p>{num(me.songs.live)} of {num(me.songs.n)} songs on tonight. Singers search this list on their phone.{me.lastImport ? ` Last import: ${me.lastImport.source}.` : ''}</p></div>
        <div className="tools"><button className="btn a" onClick={() => setImp({ step: 'pick' })}>Import songs</button>{clearing ? <><button className="btn k" onClick={() => { setClearing(false); run(() => del('/api/portal/songs'), 'Song list removed.'); }}>Yes, remove every song</button><button className="btn l" onClick={() => setClearing(false)}>Keep it</button></> : <button className="btn l" onClick={() => setClearing(true)}>Remove the list</button>}</div></div>
      <section className="card">
        <input className="field" type="search" aria-label="Search your song list" placeholder="Search your song list" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 360 }} />
        <div className="scroll"><table><thead><tr><th>Song</th><th>Artist</th><th>On tonight</th></tr></thead><tbody>
          {rows.map((s) => <tr key={s.id}><td><b>{s.title}</b></td><td className="mut">{s.artist}</td><td><Switch on={s.enabled} label={`${s.title} on tonight`} onChange={(v) => { setRows(rows.map((x) => (x.id === s.id ? { ...x, enabled: v } : x))); patch(`/api/portal/songs/${s.id}`, { enabled: v }).then(reload).catch((e) => say(e.message)); }} /></td></tr>)}
          {!rows.length && <tr><td colSpan={3} className="mut">No songs match.</td></tr>}
          {rows.length >= 150 && <tr><td colSpan={3} className="mut">Showing the first 150. Search to find the rest.</td></tr>}
        </tbody></table></div>
      </section>
    </>
  );
}

function Gigs({ me, run }: any) {
  const [f, setF] = useState({ venue: '', town: '', day: 'Fri', starts: '8pm', ends: '11pm' });
  return (
    <>
      <div className="head"><div><h1>Gigs</h1><p>Your regular nights. One QR code works at all of them. Pick the venue when you open requests.</p></div></div>
      <div className="two">
        <section className="card"><h2>Regular nights <span className="chip">{me.gigs.length}</span></h2><div>
          {!me.gigs.length && <p className="empty">No gigs yet. Add your first one.</p>}
          {me.gigs.map((g: any) => <div className="gig" key={g.id}><span className="day">{g.day}</span><div className="t"><b>{g.venue}</b><span className="mut">{g.town ? g.town + '. ' : ''}{g.starts} to {g.ends}.</span></div><button className="icon" aria-label={`Remove ${g.venue}`} onClick={() => run(() => del(`/api/portal/gigs/${g.id}`))}><Icon d="M6 6l12 12M18 6L6 18" /></button></div>)}
        </div></section>
        <section className="card"><h2>Add a gig</h2>
          <form className="form2" onSubmit={(e) => { e.preventDefault(); run(() => post('/api/portal/gigs', f), `${f.venue} added.`).then(() => setF({ ...f, venue: '', town: '' })); }}>
            <div className="full"><label className="lab" htmlFor="gv">Venue</label><input className="field" id="gv" required maxLength={40} value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} /></div>
            <div><label className="lab" htmlFor="gt">Town</label><input className="field" id="gt" maxLength={30} value={f.town} onChange={(e) => setF({ ...f, town: e.target.value })} /></div>
            <div><label className="lab" htmlFor="gd">Day</label><select className="field" id="gd" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })}>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <option key={d}>{d}</option>)}</select></div>
            <div><label className="lab" htmlFor="gs">Starts</label><input className="field" id="gs" maxLength={10} value={f.starts} onChange={(e) => setF({ ...f, starts: e.target.value })} /></div>
            <div><label className="lab" htmlFor="ge">Ends</label><input className="field" id="ge" maxLength={10} value={f.ends} onChange={(e) => setF({ ...f, ends: e.target.value })} /></div>
            <div className="full"><button className="btn k" type="submit">Add the gig</button></div>
          </form></section>
      </div>
    </>
  );
}

/* Starting points for the poster, table cards and beer mats. Every word and the colour can be changed after picking one. */
/* ---------- the desk without a connection ---------- */
const CACHE = 'yu-desk-cache', QUEUE = 'yu-desk-queue';
let sending: Promise<void> | null = null;
const waiting = (): { path: string; body?: any }[] => { try { const v = JSON.parse(store.get(QUEUE) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
/* What the list will look like once a held press has gone through, so the host can keep working from the screen. */
function ahead(d: any, path: string) {
  const m = /\/requests\/(\d+)\/(accept|decline|remove|noshow|played)$/.exec(path), id = m ? +m[1] : 0;
  let pending = [...(d.pending || [])], queue = [...(d.queue || [])];
  const callNext = () => { if (queue[0]) queue[0] = { ...queue[0], singing: true }; };
  if (path.endsWith('/api/portal/next')) { if (queue[0]?.singing) queue.shift(); callNext(); }
  else if (m?.[2] === 'accept') { const r = pending.find((x) => x.id === id); pending = pending.filter((x) => x.id !== id); if (r && !r.play) queue.push({ ...r, singing: false, turn: 0, misses: 0 }); }
  else if (m?.[2] === 'decline') pending = pending.filter((x) => x.id !== id);
  else if (m?.[2] === 'remove' || m?.[2] === 'played') { const was = queue[0]?.id === id && queue[0]?.singing; queue = queue.filter((x) => x.id !== id); if (was) callNext(); }
  else if (m?.[2] === 'noshow') { const r = queue.find((x) => x.id === id); queue = queue.filter((x) => x.id !== id); if (r && !r.misses) queue.splice(Math.min(2, queue.length), 0, { ...r, singing: false, misses: 1 }); callNext(); }
  return { ...d, pending, queue, undo: null };
}
const POSTER_TEMPLATES: { name: string; kicker: string; headline: string; message: string; colour: string }[] = [
  { name: 'Karaoke', kicker: 'Karaoke night', headline: 'Pick your song', message: 'Scan with your phone camera. No app needed.', colour: '#FF7A5C' },
  { name: 'Song requests', kicker: 'Requests', headline: 'Ask for a song', message: 'Scan to send the DJ your request.', colour: '#7CC6FE' },
  { name: 'Quiz night', kicker: 'Quiz night', headline: 'Join the quiz', message: 'Scan to enter your team. Answer on your phone.', colour: '#FFD23F' },
  { name: 'Bingo night', kicker: 'Bingo night', headline: 'Eyes down', message: 'Scan to follow the numbers on your phone.', colour: '#7BE0AD' },
  { name: 'Music bingo', kicker: 'Music bingo', headline: 'Name that tune', message: 'Scan to follow along. Cards from the bar.', colour: '#C9A7FF' },
  { name: 'Games night', kicker: 'Games night', headline: 'Play along', message: 'Scan to join in on your phone.', colour: '#FF8FB1' },
];
const POSTER_COLOURS = ['#FF7A5C', '#FFD23F', '#7BE0AD', '#7CC6FE', '#C9A7FF', '#FF8FB1', '#FFFDF6', '#15130F'];
/* black or white, whichever reads better on the chosen colour */
const inkOn = (hex: string) => {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] > 0.179 ? '#000000' : '#ffffff';   // whichever of black or white has the stronger contrast
};

function Qr({ me, a, run, say }: any) {
  const svg = qrSvg(me.url);
  const start = { headline: 'Pick your song', message: 'Scan with your phone camera. No app needed.', venue: '', colour: a.branded && a.theme?.ground ? a.theme.ground : a.colour, layout: 'poster', showUrl: true, ...Object.fromEntries(Object.entries(a.poster || {}).filter(([, v]) => v !== '' && v != null)) };
  const [p, setP] = useState<any>(start);
  const set = (k: string, v: any) => setP({ ...p, [k]: v });
  const ink = inkOn(p.colour), shown = me.url.replace(/^https?:\/\//, '');
  const save = () => run(() => patch('/api/portal/settings', { poster: p }), 'Poster design saved.');
  const download = () => { const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); const l = document.createElement('a'); l.href = u; l.download = `yerup-${a.slug}-qr.svg`; l.click(); URL.revokeObjectURL(u); };
  const card = (k: number) => (
    <div className="pcard" key={k} style={{ background: p.colour, color: ink }}>
      <div className="pin">
        {p.kicker && <span className="kick">{p.kicker}</span>}
        <h3>{p.headline || 'Pick your song'}</h3>
        <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="who"><b>{a.name}</b>{p.venue && <span>at {p.venue}</span>}</div>
        {p.message && <p>{p.message}</p>}
        {p.showUrl && <code>{shown}</code>}
        <small>Powered by Yer Up</small>
      </div>
    </div>
  );
  return (
    <>
      <div className="head"><div><h1>Your QR code</h1><p>{a.kind === 'pub' ? 'Design a poster or table cards, then print them for the tables, the bar and the screen.' : 'One code for every venue. Design a poster or table cards, then print them.'}</p></div>
        <div className="tools noprint"><button className="btn k" onClick={() => { patch('/api/portal/settings', { poster: p }).catch(() => {}); window.print(); }}>Print</button><button className="btn a" onClick={save}>Save the design</button><button className="btn l" onClick={download}>Download the code</button><button className="btn l" onClick={() => navigator.clipboard?.writeText(me.url).then(() => say('Link copied.'), () => say(me.url))}>Copy the link</button></div></div>
      <div className="two">
        <section className="card noprint"><h2>Design</h2>
          <div className="form2">
            <div className="full"><span className="lab" id="ptl">Start from a template, then change anything</span>
              <div className="row ptpl" role="group" aria-labelledby="ptl">{POSTER_TEMPLATES.map((t) => <button key={t.name} type="button" className="btn l s" aria-pressed={p.kicker === t.kicker && p.headline === t.headline} onClick={() => setP({ ...p, kicker: t.kicker, headline: t.headline, message: t.message, colour: a.branded && a.theme?.ground ? p.colour : t.colour })}><i style={{ background: t.colour }} />{t.name}</button>)}</div></div>
            <div className="full"><label className="lab" htmlFor="pk">Small line above the headline</label><input className="field" id="pk" maxLength={24} value={p.kicker || ''} onChange={(e) => set('kicker', e.target.value)} placeholder="Quiz night, every Tuesday" /></div>
            <div className="full"><label className="lab" htmlFor="ph">Headline</label><input className="field" id="ph" maxLength={28} value={p.headline} onChange={(e) => set('headline', e.target.value)} placeholder="Pick your song" /></div>
            <div className="full"><label className="lab" htmlFor="pm">Message under the code</label><input className="field" id="pm" maxLength={90} value={p.message} onChange={(e) => set('message', e.target.value)} placeholder="Karaoke every Friday from 8" /></div>
            {a.kind === 'presenter' && <div className="full"><label className="lab" htmlFor="pv">Venue, if this print is for one pub</label><input className="field" id="pv" maxLength={40} list="pgigs" value={p.venue} onChange={(e) => set('venue', e.target.value)} placeholder="Leave empty for a poster that works anywhere" /><datalist id="pgigs">{me.gigs.map((g: any) => <option key={g.id} value={g.venue} />)}</datalist></div>}
            <div className="full"><span className="lab" id="pcl">Colour</span>
              <div className="row" role="group" aria-labelledby="pcl">{POSTER_COLOURS.map((c) => <button key={c} type="button" className={'dotpick' + (p.colour.toLowerCase() === c.toLowerCase() ? ' on' : '')} style={{ background: c }} aria-label={'Colour ' + c} aria-pressed={p.colour.toLowerCase() === c.toLowerCase()} onClick={() => set('colour', c)} />)}
                <input className="swatch" type="color" aria-label="Any other colour" value={p.colour} onChange={(e) => set('colour', e.target.value)} /></div></div>
            <div className="full"><span className="lab" id="pll">What to print</span>
              <div className="pick three" role="group" aria-labelledby="pll"><button type="button" aria-pressed={p.layout === 'poster'} onClick={() => set('layout', 'poster')}>A4 poster<span>For the wall, the bar or the booth</span></button><button type="button" aria-pressed={p.layout === 'cards'} onClick={() => set('layout', 'cards')}>Table cards<span>Four on an A4 sheet, with lines to cut along</span></button><button type="button" aria-pressed={p.layout === 'mats'} onClick={() => set('layout', 'mats')}>Beer mats<span>94 mm square, four on an A4 sheet</span></button></div></div>
            <label className="tick full"><input type="checkbox" checked={p.showUrl} onChange={(e) => set('showUrl', e.target.checked)} />Print the web address under the code, for phones that will not scan</label>
          </div>
          <p className="small mut">The code itself always prints black on white, so it scans whatever colour you pick. In the print window choose A4, and switch on “Background graphics” if the colour is missing. “Save as PDF” there gives you a file to send to a print shop.</p>
        </section>
        <section className="card" style={{ alignItems: 'center' }}><h2 className="noprint" style={{ alignSelf: 'flex-start' }}>Preview</h2>
          <div className={'sheet lay-' + p.layout}>{p.layout === 'poster' ? card(0) : [0, 1, 2, 3].map(card)}</div>
          <p className="small mut noprint" style={{ wordBreak: 'break-all' }}>{me.url}</p></section>
      </div>
      {me.mats && (
        <section className="card noprint" style={{ marginTop: 18 }}><h2>Have beer mats printed for you <span className="chip">£{me.mats.price} for {num(me.mats.qty)}</span></h2>
          <p>{num(me.mats.qty)} beer mats, 94 mm square, printed with your code and this design, and delivered to a UK address. One payment.</p>
          <p className="mut small">We print the design as you have saved it here, so check the Beer mats preview first. Printed to order, so an order cannot be cancelled once it is placed.</p>
          <div className="row"><button className="btn a" onClick={async () => { try { await patch('/api/portal/settings', { poster: p }); location.href = (await post('/api/portal/billing/beermats')).url; } catch (e: any) { say(e.message); } }}>Order {num(me.mats.qty)} beer mats, £{me.mats.price}</button></div>
        </section>
      )}
    </>
  );
}

function Settings({ me, a, run }: any) {
  const [yes, setYes] = useState(a.msg_yes), [no, setNo] = useState(a.msg_no), [host, setHost] = useState(a.host), [fullMsg, setFullMsg] = useState(a.msg_full);
  const set = (b: any, done?: string) => run(() => patch('/api/portal/settings', b), done);
  const COLOURS = ['#FF7A5C', '#2FC4B2', '#F9C513', '#B7DD4F', '#FF9CC2', '#8FB8FF'];
  return (
    <>
      <div className="head"><div><h1>Settings</h1><p>How requests work on your nights.</p></div></div>
      <div className="two">
        <section className="card"><h2>Requests</h2><div>
          <div className="set"><div><b>Fair rotation</b><span className="mut small">New singers go ahead of anyone's second song. You can still move people by hand.</span></div><Switch on={a.fair} label="Fair rotation" onChange={(v) => set({ fair: v })} /></div>
          <div className="set"><div><b>Songs per singer at once</b><span className="mut small">Stops one table filling the list.</span></div><div className="row"><button className="icon" aria-label="Fewer" disabled={a.max_live <= 1} onClick={() => set({ maxLive: a.max_live - 1 })}>−</button><b aria-live="polite" style={{ minWidth: 20, textAlign: 'center', fontSize: 20 }}>{a.max_live}</b><button className="icon" aria-label="More" disabled={a.max_live >= 5} onClick={() => set({ maxLive: a.max_live + 1 })}>+</button></div></div>
          <div className="set"><div><b>Close the list when the night is full</b><span className="mut small">Once the singers already in will fill the time to your finish, new requests are turned away. Needs a finish time when you open.</span></div><Switch on={a.auto_full} label="Close the list when the night is full" onChange={(v) => set({ autoFull: v })} /></div>
          {a.auto_full && <div className="set"><div><b>Minutes per song</b><span className="mut small">Including the changeover.</span></div><div className="row"><button className="icon" aria-label="Fewer minutes" disabled={a.song_mins <= 2} onClick={() => set({ songMins: a.song_mins - 1 })}>−</button><b aria-live="polite" style={{ minWidth: 20, textAlign: 'center', fontSize: 20 }}>{a.song_mins}</b><button className="icon" aria-label="More minutes" disabled={a.song_mins >= 10} onClick={() => set({ songMins: a.song_mins + 1 })}>+</button></div></div>}
          {a.auto_full && <div className="set"><div><b>Minutes the show may run over</b><span className="mut small">The list can run this far past your finish time before it closes.</span></div><div className="seg" role="group" aria-label="Minutes past the finish">{[0, 5, 10, 15].map((m) => <button key={m} aria-pressed={a.buffer_mins === m} onClick={() => set({ bufferMins: m })}>{m}</button>)}</div></div>}
          <div className="set"><div><b>Dedications</b><span className="mut small">Singers can add a short message for you to read out. Only you see it.</span></div><Switch on={a.dedications} label="Dedications" onChange={(v) => set({ dedications: v })} /></div>
          <div className="set"><div><b>Only take requests from the room</b><span className="mut small">Each night gets a 3-digit code, shown on your desk and your TV. A phone types it once with its first request, so nobody can send requests from home.</span></div><Switch on={a.room_check} label="Only take requests from the room" onChange={(v) => set({ roomCheck: v })} /></div>
          <div className="set"><div><b>Prize draw</b><span className="mut small">A free draw for everyone who sings, set up your way below. You draw the winner from your desk. Entry must be free: never tie it to buying a drink or a ticket.</span></div><Switch on={a.draw_on} label="Prize draw" onChange={(v) => set({ drawOn: v })} /></div>
          {a.draw_on && <div className="set"><div><b>The prize</b><span className="mut small">Shown to singers and on the pub screen. Leave empty to keep it a surprise.</span></div><input className="field" style={{ maxWidth: 240 }} maxLength={60} defaultValue={a.draw_prize} placeholder="A £20 bar tab" aria-label="The prize" onBlur={(e) => { if (e.target.value.trim() !== a.draw_prize) set({ drawPrize: e.target.value }); }} /></div>}
          {a.draw_on && <div className="set"><div><b>How entries work</b><span className="mut small">{a.draw_per === 'person' ? 'Everyone who sings gets one entry, however many songs.' : 'Every song is another entry, so more songs mean more chances.'}</span></div><div className="seg" role="group" aria-label="How entries work">{[['song', 'One a song'], ['person', 'One each']].map(([v, l]) => <button key={v} aria-pressed={a.draw_per === v} onClick={() => set({ drawPer: v })}>{l}</button>)}</div></div>}
          {a.draw_on && a.draw_per === 'song' && <div className="set"><div><b>Most entries for one person</b><span className="mut small">Stops one keen singer running away with it.</span></div><div className="seg" role="group" aria-label="Most entries for one person">{[[0, 'No limit'], [2, '2'], [3, '3'], [5, '5']].map(([v, l]) => <button key={v} aria-pressed={a.draw_cap === v} onClick={() => set({ drawCap: v })}>{l}</button>)}</div></div>}
          {a.draw_on && <div className="set"><div><b>When you will draw</b><span className="mut small">Shown with the prize, so people stay for it. Leave empty if you will decide on the night.</span></div><input className="field" style={{ maxWidth: 240 }} maxLength={30} defaultValue={a.draw_when} placeholder="10:30pm" aria-label="When you will draw" onBlur={(e) => { if (e.target.value.trim() !== a.draw_when) set({ drawWhen: e.target.value }); }} /></div>}
          {a.draw_on && <div className="set"><div><b>Tell singers about the draw</b><span className="mut small">Shows it on the singer page and the pub screen. Switch off to keep it a surprise until you draw.</span></div><Switch on={a.draw_show} label="Tell singers about the draw" onChange={(v) => set({ drawShow: v })} /></div>}
          {a.draw_on && <div className="set"><div><b>One win per person a night</b><span className="mut small">When you draw again, earlier winners are left out.</span></div><Switch on={a.draw_once} label="One win per person a night" onChange={(v) => set({ drawOnce: v })} /></div>}
          {a.draw_on && <div className="set"><div><b>Count songs played on request too</b><span className="mut small">On a night with both karaoke and requests, a song someone asked you to play is an entry as well. Disco nights always count them.</span></div><Switch on={a.draw_plays} label="Count songs played on request too" onChange={(v) => set({ drawPlays: v })} /></div>}
          <div className="set"><div><b>Film reminder and share card</b><span className="mut small">Singers are reminded to get a friend filming when they are next, and get a picture to post once they have sung. The picture is made on their phone.</span></div><Switch on={a.sharing} label="Film reminder and share card" onChange={(v) => set({ sharing: v })} /></div>
          {me.songs.n > 0 && <div className="set"><div><b>Accept songs on your list automatically</b><span className="mut small">You only answer the ones you might not have.</span></div><Switch on={a.auto_accept} label="Accept songs on your list automatically" onChange={(v) => set({ autoAccept: v })} /></div>}
          {!a.branded && <div className="set"><div><b>Your colour</b><span className="mut small">The background of your singer page.</span></div><div className="row" role="group" aria-label="Colour">{COLOURS.map((c) => <button key={c} className="sw" style={{ background: c }} aria-pressed={a.colour === c} aria-label={`Colour ${c}`} onClick={() => set({ colour: c })} />)}</div></div>}
        </div></section>
        <section className="card"><h2>Messages to singers</h2>
          <div><label className="lab" htmlFor="hn">Name singers see for the host</label><input className="field" id="hn" maxLength={30} value={host} onChange={(e) => setHost(e.target.value)} onBlur={() => host !== a.host && set({ host }, 'Saved.')} /></div>
          <div><label className="lab" htmlFor="my">When you accept</label><input className="field" id="my" maxLength={120} value={yes} onChange={(e) => setYes(e.target.value)} onBlur={() => yes !== a.msg_yes && set({ msgYes: yes }, 'Saved.')} /></div>
          <div><label className="lab" htmlFor="mn">When you do not have it</label><input className="field" id="mn" maxLength={160} value={no} onChange={(e) => setNo(e.target.value)} onBlur={() => no !== a.msg_no && set({ msgNo: no }, 'Saved.')} /><p className="small mut" style={{ marginTop: 6 }}>{'{host}'} is the host's name. {'{why}'} is the reason you pick.</p></div>
          <div><label className="lab" htmlFor="mf">When the list is full</label><input className="field" id="mf" maxLength={160} value={fullMsg} onChange={(e) => setFullMsg(e.target.value)} onBlur={() => fullMsg !== a.msg_full && set({ msgFull: fullMsg })} /></div>
          <div className="req"><span className="small mut">The singer sees</span><p><b>{no.replace('{host}', host || a.name).replace('{why}', "doesn't have that one")}</b></p></div></section>
      </div>
    </>
  );
}

/* Songs people asked for that the host said they did not have. Titles only, no names. */
function Wanted({ run }: any) {
  const [rows, setRows] = useState<any[] | null>(null);
  const load = useCallback(() => get('/api/portal/wanted').then((r) => setRows(r.wanted)).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  if (!rows || !rows.length) return null;
  return (
    <section className="card" style={{ marginTop: 18 }}><h2>Asked for, and you did not have it <span className="chip">{rows.length}</span></h2>
      <p className="mut">Every time you decline a request as “Do not have it”, the song is counted here. The ones at the top are the tracks worth buying.</p>
      <div className="scroll"><table><thead><tr><th>Song</th><th>Artist</th><th>Asked</th><th>Last asked</th><th></th></tr></thead><tbody>
        {rows.map((w) => <tr key={w.id}><td><b>{w.title}</b></td><td>{w.artist}</td><td>{w.asks === 1 ? 'once' : `${w.asks} times`}</td><td>{new Date(w.last_asked).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td>
          <td><button className="btn l s" onClick={() => run(() => del(`/api/portal/wanted/${w.id}`), 'Cleared.').then(load)}>Got it now</button></td></tr>)}
      </tbody></table></div>
    </section>
  );
}

/* Each finished night in numbers. Singer names are deleted when a night ends, so none appear here. */
/* ---------- Trends: the numbers, a chart over time, the top tens, and pictures for socials ---------- */
const SPAN: Record<string, { label: string; long: string; before: string; post: string; unit: string }> = {
  night: { label: 'Last night', long: 'your last finished night', before: '', post: '', unit: '' },
  week: { label: '7 days', long: 'the last 7 days', before: 'the 7 days before', post: 'this week', unit: 'day' },
  month: { label: '30 days', long: 'the last 30 days', before: 'the 30 days before', post: 'this month', unit: 'day' },
  year: { label: '12 months', long: 'the last 12 months', before: 'the 12 months before', post: 'in the past year', unit: 'month' },
};
const hour = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
/* A ranked list with one bar each: the name, how often it was asked for, and nothing else. */
export function Ranked({ rows }: { rows: { name: string; sub?: string; asks: number }[] }) {
  const most = rows[0]?.asks || 1;
  return (
    <ol className="trend">{rows.map((r, i) => (
      <li key={i}><span className="rk" aria-hidden="true">{i + 1}</span>
        <div className="tt"><b>{r.name}</b>{r.sub && <span className="mut">{r.sub}</span>}<span className="bar" aria-hidden="true"><i style={{ width: `${Math.max(3, Math.round((r.asks / most) * 100))}%` }} /></span></div>
        <span className="ct"><b>{num(r.asks)}</b><span className="mut small">{r.asks === 1 ? 'request' : 'requests'}</span></span></li>))}
    </ol>
  );
}
/* Singers over time: one column per day or month. Hover or tab to a column for its numbers; the table below has them all. */
function Columns({ series, unit }: { series: any[]; unit: string }) {
  const [at, setAt] = useState<number | null>(null);
  const most = Math.max(...series.map((s) => s.singers), 0);
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((s) => s * 4 >= most) || 10000, top = Math.max(step, step * Math.ceil(most / step));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step), peak = series.findIndex((s) => s.singers === most);
  const n = series.length, shown = (i: number) => n <= 12 || (n - 1 - i) % 5 === 0;
  return (
    <div className="vz">
      <div className="vz-plot" role="group" aria-label={`Singers per ${unit}. ${series.filter((s) => s.nights).length} with a night.`}>
        {ticks.map((t) => <div className="vz-tick" key={t} style={{ bottom: `${(t / top) * 100}%` }}><span>{num(t)}</span></div>)}
        <div className="vz-cols">{series.map((s, i) => (
          <div className={'vz-col' + (at === i ? ' on' : '')} key={i} tabIndex={0} aria-label={`${s.long}: ${s.singers} ${s.singers === 1 ? 'singer' : 'singers'}`}
            onPointerEnter={() => setAt(i)} onPointerLeave={() => setAt(null)} onFocus={() => setAt(i)} onBlur={() => setAt(null)}>
            {s.singers > 0 && <i style={{ height: `${(s.singers / top) * 100}%` }} />}
            {i === peak && most > 0 && at === null && <b className="vz-val" style={{ bottom: `${(s.singers / top) * 100}%` }}>{num(s.singers)}</b>}
            {at === i && <div className={'vz-tip' + (i < n * 0.25 ? ' l' : i > n * 0.75 ? ' r' : '')} role="tooltip" style={{ bottom: `calc(${(s.singers / top) * 100}% + 10px)` }}>
              <b>{num(s.singers)} {s.singers === 1 ? 'singer' : 'singers'}</b><span>{s.long}</span>{s.nights > 0 && <span>{num(s.requests)} requests{s.nights > 1 ? `, ${s.nights} nights` : ''}</span>}</div>}
          </div>))}
        </div>
      </div>
      <div className="vz-xs" aria-hidden="true">{series.map((s, i) => <span key={i}>{shown(i) ? s.label : ''}</span>)}</div>
      <details className="astable"><summary>Show as a table</summary>
        <div className="scroll"><table><thead><tr><th>{unit === 'month' ? 'Month' : 'Day'}</th><th>Nights</th><th>Singers</th><th>Requests</th><th>Songs sung</th></tr></thead>
          <tbody>{series.filter((s) => s.nights > 0).map((s, i) => <tr key={i}><td>{s.long}</td><td>{s.nights}</td><td>{num(s.singers)}</td><td>{num(s.requests)}</td><td>{num(s.sung)}</td></tr>)}
            {!series.some((s) => s.nights > 0) && <tr><td colSpan={5} className="mut">No finished nights in this period.</td></tr>}</tbody></table></div>
      </details>
    </div>
  );
}
/* A picture and a caption for the host's own socials, made from the numbers on this page. */
function PostMaker({ a, span, p, say }: any) {
  const [kind, setKind] = useState<'songs' | 'artists' | 'numbers'>('songs'), [url, setUrl] = useState(''), [caption, setCaption] = useState('');
  const blob = useRef<Blob | null>(null);
  const when = span === 'night' ? `on ${p.when}` : SPAN[span].post, file = `yer-up-${a.slug}-${kind}.png`;
  const has = kind === 'songs' ? p.songs.length > 0 : kind === 'artists' ? p.artists.length > 0 : p.stats.singers > 0;
  useEffect(() => {
    let dead = false, made = ''; setUrl(''); blob.current = null;
    if (!has) return;
    const th = a.branded && a.theme ? a.theme : null, mascot = a.mascot && character(a.mascot) ? a.mascot : undefined, look = th ? { ground: th.ground, ink: th.ink, panel: th.panel, panelInk: th.panelInk, display: th.display, caps: th.caps, logo: th.logo, radius: th.radius, mascot } : { ground: a.colour, mascot };
    const list = (rows: any[], f: (r: any) => string) => rows.map((r, i) => `${i + 1}. ${f(r)}`).join('\n');
    const data: any = kind === 'songs' ? { kind, name: a.name, phrase: when, rows: p.songs }
      : kind === 'artists' ? { kind, name: a.name, phrase: when, rows: p.artists }
      : { kind, name: a.name, phrase: when, singers: p.stats.singers, requests: p.stats.requests, sung: p.stats.sung, nights: p.stats.nights, top: p.songs[0] ? p.songs[0].title + (p.songs[0].artist ? ', ' + p.songs[0].artist : '') : undefined };
    setCaption(kind === 'songs' ? `The most asked-for songs at ${a.name} ${when}:\n${list(p.songs, (r) => r.title + (r.artist ? ', ' + r.artist : ''))}\n\nWhat would you sing? Pick it from your phone at our next karaoke night.`
      : kind === 'artists' ? `The most asked-for artists at ${a.name} ${when}:\n${list(p.artists, (r) => r.artist)}\n\nWho would you sing? Pick a song from your phone at our next karaoke night.`
      : `${num(p.stats.singers)} ${p.stats.singers === 1 ? 'singer' : 'singers'} took the mic at ${a.name} ${when}, with ${num(p.stats.requests)} song requests.${p.songs[0] ? ` Most asked for: ${p.songs[0].title}.` : ''}\n\nCome and add yours at our next karaoke night.`);
    import('./postCard').then(({ makePost }) => makePost(look, data)).then((b) => { if (dead) return; blob.current = b; made = URL.createObjectURL(b); setUrl(made); }).catch(() => {});
    return () => { dead = true; if (made) URL.revokeObjectURL(made); };
  }, [kind, span, has, p, a.mascot]); // eslint-disable-line react-hooks/exhaustive-deps
  const shareable = () => { try { return !!blob.current && !!(navigator as any).canShare?.({ files: [new File([blob.current], file, { type: 'image/png' })] }); } catch { return false; } };
  const share = async () => { try { await (navigator as any).share({ files: [new File([blob.current!], file, { type: 'image/png' })], text: caption }); } catch (e: any) { if (e?.name !== 'AbortError') say('Sharing did not open. Save the picture instead.'); } };
  return (
    <section className="card">
      <h2>Make a post</h2>
      <p className="mut">A picture and a caption from these numbers, in your colours, sized for Facebook and Instagram. It is made on this device and goes nowhere until you post it.</p>
      <div className="pick three" role="group" aria-label="What the post shows">
        {([['songs', 'Top ten songs', 'The songs asked for most'], ['artists', 'Top ten artists', 'The artists asked for most'], ['numbers', 'The numbers', 'How many singers took the mic']] as const).map(([k, t, s]) =>
          <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{t}<span>{s}</span></button>)}
      </div>
      {!has ? <p className="empty">{kind === 'artists' ? 'No artists were named in the requests for this period.' : `Nothing to show for ${SPAN[span].long} yet.`}</p> : (
        <div className="postrow">
          <div className="postpic">{url ? <img src={url} width={1080} height={1350} alt={`The post picture: ${caption.split('\n')[0]}`} /> : <div className="postwait" aria-busy="true" />}</div>
          <div className="postside">
            <label className="lab" htmlFor="cap">Caption, yours to change</label>
            <textarea id="cap" className="field cap" rows={9} value={caption} onChange={(e) => setCaption(e.target.value)} />
            <div className="row">
              {url && shareable() && <button className="btn k" onClick={share}>Share</button>}
              {url && <a className={'btn ' + (shareable() ? 'l' : 'k')} href={url} download={file}>Save the picture</a>}
              <button className="btn l" onClick={() => navigator.clipboard?.writeText(caption).then(() => say('Caption copied.'), () => say('Could not copy.'))}>Copy the caption</button>
            </div>
          </div>
        </div>)}
    </section>
  );
}
function Trends({ a, say }: any) {
  const [d, setD] = useState<any>(null), [span, setSpan] = useState('week'), [scope, setScope] = useState('mine');
  useEffect(() => { get('/api/portal/trends').then(setD).catch(() => setD({ mine: {}, all: {} })); }, []);
  // a pub with its own look has its typeface loaded for the post pictures
  useEffect(() => {
    if (!a.branded || !a.theme?.display) return;
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'https://fonts.googleapis.com/css2?family=' + String(a.theme.display).replace(/ /g, '+') + ':wght@800&display=swap';
    document.head.appendChild(link); return () => link.remove();
  }, [a.branded, a.theme?.display]);
  const head = (
    <div className="head"><div><h1>Trends</h1><p>Your nights in numbers. Each night is counted when you end it, and no singer names are kept.</p></div>
      <div className="seg" role="group" aria-label="Period">{Object.entries(SPAN).map(([k, v]) => <button key={k} aria-pressed={span === k} onClick={() => setSpan(k)}>{v.label}</button>)}</div></div>
  );
  if (!d) return <>{head}<section className="card"><p className="empty" aria-busy="true">Loading.</p></section></>;
  const p = d.mine[span];
  if (!p) return <>{head}<section className="card"><p className="empty">No finished nights yet. End a night and its numbers appear here.</p></section></>;
  const s = p.stats, b = p.before, diff = b ? s.singers - b.singers : 0;
  const all = span === 'night' ? undefined : d.all[span];
  const songs = scope === 'mine' ? p.songs : all?.songs, artists = scope === 'mine' ? p.artists : all?.artists;
  return (
    <>
      {head}
      {span === 'night' && <p className="mut" style={{ marginTop: -10, marginBottom: 14 }}>{p.when}{p.venue && p.venue !== a.name ? `, ${p.venue}` : ''}</p>}
      <div className="kpis">
        <section className="card kpi hero"><span className="lab">Singers</span><b>{num(s.singers)}</b>
          {b && (b.nights > 0 || s.nights > 0) && <span className={'delta ' + (diff > 0 ? 'up' : diff < 0 ? 'down' : '')}>{diff === 0 ? 'The same as' : `${diff > 0 ? '▲' : '▼'} ${num(Math.abs(diff))} ${diff > 0 ? 'more' : 'fewer'} than`} {SPAN[span].before}</span>}
          {b && b.nights === 0 && s.nights === 0 && <span className="delta">No finished nights in {SPAN[span].long}</span>}</section>
        <section className="card kpi"><span className="lab">Song requests</span><b>{num(s.requests)}</b></section>
        <section className="card kpi"><span className="lab">Songs sung</span><b>{num(s.sung)}</b></section>
        {span === 'night' ? <section className="card kpi"><span className="lab">Busiest hour</span><b>{p.busiestHour ? hour(p.busiestHour.hour) : 'None'}</b>{p.busiestHour && <span className="delta">{p.busiestHour.requests} requests</span>}</section>
          : <section className="card kpi"><span className="lab">Nights</span><b>{num(s.nights)}</b></section>}
      </div>
      {span !== 'night' && <section className="card" style={{ marginBottom: 18 }}>
        <h2>Singers per {SPAN[span].unit}</h2>
        <Columns series={p.series} unit={SPAN[span].unit} />
        <p className="mut small">Singers are counted night by night, so a regular who sings on three nights counts three times.</p>
      </section>}
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <h2 style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-.01em' }}>Most asked for</h2>
        <div className="seg" role="group" aria-label="Whose nights">{[['mine', 'Your nights'], ['all', 'All of Yer Up']].map(([k, label]) => <button key={k} aria-pressed={scope === k} onClick={() => setScope(k)}>{label}</button>)}</div>
      </div>
      {scope === 'all' && !all ? <section className="card" style={{ marginBottom: 18 }}><p className="empty">{span === 'night' ? 'All of Yer Up is shown for 7 days, 30 days and 12 months.' : `Not enough venues yet. This appears once at least three venues have run nights in ${SPAN[span].long}, so that no single venue's requests are on show.`}</p></section> : (
        <div className="two" style={{ marginBottom: 18 }}>
          <section className="card"><h2>Top ten songs</h2>{songs?.length ? <Ranked rows={songs.map((r: any) => ({ name: r.title, sub: r.artist, asks: r.asks }))} /> : <p className="empty">No songs counted for {SPAN[span].long} yet.</p>}</section>
          <section className="card"><h2>Top ten artists</h2>{artists?.length ? <Ranked rows={artists.map((r: any) => ({ name: r.artist, sub: r.songs > 1 ? `${r.songs} different songs` : '', asks: r.asks }))} /> : <p className="empty">No artists named in the requests for {SPAN[span].long}.</p>}
            <p className="mut small">A request typed with no artist cannot be counted here.</p></section>
        </div>)}
      <PostMaker a={a} span={span} p={p} say={say} />
    </>
  );
}

/* The cast: pick the character that suits your night. It then shows on your singer page, share cards, posts and pub screen. */
function Cast({ a, run }: any) {
  const set = (mascot: string) => run(() => patch('/api/portal/settings', { mascot }), mascot ? `${character(mascot)?.name} is on your singer page.` : 'No mascot on your singer page.');
  const mine = character(a.mascot);
  return (
    <section className="card" style={{ marginTop: 18 }}>
      <h2>Your mascot</h2>
      <p className="mut">Pick the character that suits your night. It appears on your singer page, the share card, your posts and the pub screen, in your colours. You can change it whenever you like.</p>
      <div className="cast" role="group" aria-label="Mascot">
        <button className="castcard none" aria-pressed={!mine} onClick={() => set('')}><span className="castpic" aria-hidden="true">None</span><b>No mascot</b><span className="mut small">Keep the page as it is.</span></button>
        {CAST.map((c) => <button className="castcard" key={c.id} aria-pressed={a.mascot === c.id} onClick={() => set(c.id)}>
          <span className="castpic" style={{ background: a.branded ? '#FF7A5C' : a.colour }}><Mascot id={c.id} pose="idle" label="" /></span><b>{c.name}</b><span className="mut small">{c.tagline}</span></button>)}
      </div>
      {mine && <div className="caststory"><Mascot id={mine.id} pose="yer-up" label="" className="castbig" /><div><h3>{mine.name}</h3><p>{mine.story}</p><p className="mut small"><b>Best for:</b> {mine.bestFor}</p><p className="mut small">In its own words: “{mine.caption}”</p></div></div>}
    </section>
  );
}

function Nights({ a, say }: any) {
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => { get('/api/portal/nights').then((r) => setRows(r.nights)).catch(() => setRows([])); }, []);
  const hr = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
  const date = (d: string) => new Date(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const text = (n: any) => { const r = n.report; return `${a.name}${n.venue && n.venue !== a.name ? ' at ' + n.venue : ''}, ${date(n.opened_at)}\n${r.requests} requests from ${r.singers} singers. ${r.sung} songs sung.${r.busiestHour ? `\nBusiest hour: ${hr(r.busiestHour.hour)} to ${hr((r.busiestHour.hour + 1) % 24)}.` : ''}${r.top.length ? '\nMost asked for: ' + r.top.map((t: any) => t.title).join(', ') + '.' : ''}`; };
  return (
    <>
      <div className="head"><div><h1>Past nights</h1><p>Each night in numbers, emailed to you when you end it. Show them to a venue to prove the room was busy.</p></div></div>
      {rows && !rows.length && <section className="card"><p className="empty">No finished nights yet. End a night and its numbers appear here.</p></section>}
      <div className="nights">{rows?.map((n) => { const r = n.report; return (
        <section className="card" key={n.id}><h2>{date(n.opened_at)}</h2><p className="mut">{n.venue || a.name}{n.town ? ', ' + n.town : ''}</p>
          {r ? <>
            <div className="stats4"><div><b>{r.requests}</b><span className="mut">requests</span></div><div><b>{r.singers}</b><span className="mut">singers</span></div><div><b>{r.sung}</b><span className="mut">songs sung</span></div><div><b>{r.declined}</b><span className="mut">declined</span></div></div>
            {r.busiestHour && <p>Busiest hour: <b>{hr(r.busiestHour.hour)} to {hr((r.busiestHour.hour + 1) % 24)}</b>, with {r.busiestHour.requests} requests.</p>}
            {r.top.length > 0 && <div><p className="lab">Most asked for</p><ol style={{ listStyle: 'decimal', paddingLeft: 20 }}>{r.top.map((t: any, i: number) => <li key={i}>{t.title}{t.artist ? `, ${t.artist}` : ''}{t.n > 1 ? ` (${t.n} times)` : ''}</li>)}</ol></div>}
            <div className="row"><button className="btn l s" onClick={() => navigator.clipboard?.writeText(text(n)).then(() => say('Summary copied.'), () => say('Could not copy.'))}>Copy the summary</button></div>
          </> : <p className="mut">No numbers were kept for this night.</p>}
        </section>); })}</div>
    </>
  );
}

/* Who can sign in to this account: the presenter, bar staff, a second DJ. */
function People({ me, a, run, say }: any) {
  const [rows, setRows] = useState<any[]>([]), [email, setEmail] = useState('');
  const load = useCallback(() => get('/api/portal/people').then((r) => setRows(r.people)).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  return (
    <section className="card" style={{ marginTop: 18 }}><h2>Who can sign in <span className="chip">{rows.length}</span></h2>
      <p className="mut">Add your presenter, a second DJ or bar staff. Each person signs in with their own email address and sees the same desk. Up to ten people.</p>
      <div>{rows.map((u) => <div className="set" key={u.id}><span style={{ wordBreak: 'break-all' }}>{u.email}{u.you ? ' (you)' : ''}{u.owner ? <span className="chip" style={{ marginLeft: 8 }}>Owner</span> : null}</span>{!u.you && !u.owner && (me.user.owner || me.user.admin) && <button className="btn l s" onClick={() => run(() => del(`/api/portal/people/${u.id}`), `${u.email} can no longer sign in.`).then(load)}>Remove</button>}</div>)}</div>
      {!me.user.owner && <p className="mut small">Only the account owner can add or remove people.</p>}
      {me.user.owner && <form className="row" onSubmit={async (e) => { e.preventDefault(); try { await post('/api/portal/people', { email }); say(`${email} can now sign in at /login.`); setEmail(''); load(); } catch (err: any) { say(err.message); } }}>
        <label className="sr" htmlFor="pe">Their email address</label><input className="field" id="pe" type="email" required placeholder="Their email address" value={email} onChange={(e) => setEmail(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
        <button className="btn k" type="submit">Add them</button>
      </form>}
    </section>
  );
}

/* Refer a pub: a free month when someone who signed up through your link starts paying. */
function Refer({ me, say }: any) {
  const r = me.referral;
  return (
    <section className="card" style={{ marginTop: 18 }}><h2>Get a free month <span className="chip">{r.freeMonths} earned</span></h2>
      <p>Share your link with a pub or another presenter. When they sign up through it and make their first payment, your next month is free.</p>
      <div className="set"><b style={{ wordBreak: 'break-all', fontWeight: 600 }}>{r.link}</b><button className="btn k s" onClick={() => navigator.clipboard?.writeText(r.link).then(() => say('Link copied.'), () => say(r.link))}>Copy my link</button></div>
      <p className="mut small">{r.signedUp === 0 ? 'Nobody has signed up through your link yet.' : `${r.signedUp} signed up through your link. ${r.rewarded} ${r.rewarded === 1 ? 'has' : 'have'} started paying.`}</p>
    </section>
  );
}

function Billing({ me, a, st, say, run }: any) {
  const go = async (path: string, body: any = {}) => { try { location.href = (await post(path, body)).url; } catch (e: any) { say(e.message); } };
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false);
  // "running" is a subscription Stripe is still billing. After cancelling, the choices to pay come back.
  const running = me.hasCard && a.status !== 'cancelled', paidPro = a.pro_billed, free = st.key === 'trial';
  const swap = async (plan: string) => { setBusy(true); await run(() => post('/api/portal/billing/plan', { plan }), plan === 'pro' ? 'You are on Pro. Open Gameshow to set up your first game.' : 'You are back on the standard plan.'); setBusy(false); setAsking(false); };
  const yearly = a.billing_interval === 'yearly' && !paidPro, cost = paidPro ? (a.plan === 'venues' ? me.price.venues : me.price.pro).toFixed(2) : yearly ? me.price.yearly : me.price.monthly.toFixed(2), day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <>
      <div className="head"><div><h1>Plan and billing</h1><p>Your subscription to Yer Up.</p></div></div>
      {!me.user.owner && !me.user.admin && <div className="banner warn" role="status">Only the account owner can change the plan, the card or place orders. You can see where things stand here.</div>}
      <div className="two">
        <section className="card"><h2>{paidPro ? (a.plan === 'venues' ? 'Yer Up Venues Pro' : 'Yer Up Pro') : 'Yer Up'} <span className={'chip ' + CHIP[st.key]}>{st.label}</span></h2>
          <p><b style={{ fontSize: 44, letterSpacing: '-.04em', lineHeight: 1 }}>£{cost}</b> {yearly ? 'a year' : 'a month'}. {paidPro ? '' : yearly ? `Or £${me.price.monthly.toFixed(2)} a month.` : `Or £${me.price.yearly} a year.`}</p>
          {me.billingOn && st.key === 'trial' && a.trial_ends_at && !me.hasCard && <p className="mut">You can add a card now. Nothing is taken until your free time ends.</p>}
          {st.key === 'trial' && a.comp && !me.hasCard ? <p className="mut">{a.trial_ends_at ? `You have free access until ${day(a.trial_ends_at)}.` : 'You have free access, with no end date.'}</p> : st.key === 'trial' && a.trial_ends_at && <p className="mut">Your free month runs until {day(a.trial_ends_at)}.{me.hasCard ? ` Then it renews each ${yearly ? 'year' : 'month'} until you cancel.` : ''}</p>}
          <ul style={{ listStyle: 'disc', paddingLeft: 20 }}><li>Your own QR code and singer page</li><li>Accept or decline each request, with a message</li><li>Live singer list with fair rotation</li><li>Song list import from VirtualDJ or a spreadsheet</li>{a.pro && <li>Quiz, bingo, music bingo, race nights, The Last Box, the wheel, the numbers draw and higher or lower</li>}</ul>
          {me.billingOn ? <div className="row">{running ? <button className="btn k" onClick={() => go('/api/portal/billing/manage')}>Change card, plan or cancel</button> : <><button className="btn a" onClick={() => go('/api/portal/billing/checkout', { interval: 'monthly' })}>Pay monthly</button><button className="btn l" onClick={() => go('/api/portal/billing/checkout', { interval: 'yearly' })}>Pay yearly</button>{me.proOn && (!a.pro || paidPro) && <button className="btn l" onClick={() => go('/api/portal/billing/checkout', { plan: 'pro' })}>Pay for Pro, £{me.price.pro.toFixed(2)} a month</button>}</>}</div>
            : <p className="banner warn">Card payments are not connected on this copy of Yer Up yet, so nothing will be charged.</p>}
          {running && me.proOn && st.ok && (!a.pro || (paidPro && a.plan === 'pro')) && (
            <div className="swap">
              {!asking ? (paidPro
                ? <button className="btn l" onClick={() => setAsking(true)}>Go back to £{me.price.monthly.toFixed(2)} a month</button>
                : <><p><b>Want quiz, bingo and games?</b> They come with Pro, at £{me.price.pro.toFixed(2)} a month.</p><button className="btn a" onClick={() => setAsking(true)}>Switch to Pro</button></>)
                : <>
                  <p>{paidPro
                    ? <><b>Go back to £{me.price.monthly.toFixed(2)} a month?</b> The games switch off straight away. {free ? 'Your free month carries on.' : 'What is left of this month on Pro comes off your next bill.'}</>
                    : <><b>Switch to Pro at £{me.price.pro.toFixed(2)} a month?</b> The games switch on straight away. {free ? `Nothing is taken until your free month ends${a.trial_ends_at ? ` on ${day(a.trial_ends_at)}` : ''}.` : yearly ? 'Pro is paid monthly, starting today. What is left of your year comes off your Pro bills.' : 'The extra for the rest of this month goes on your next bill.'}</>}</p>
                  <div className="row"><button className={paidPro ? 'btn k' : 'btn a'} disabled={busy} onClick={() => swap(paidPro ? 'standard' : 'pro')}>{paidPro ? 'Yes, leave Pro' : 'Yes, switch to Pro'}</button><button className="btn l" disabled={busy} onClick={() => setAsking(false)}>Keep my plan</button></div>
                </>}
            </div>
          )}
          {a.early_bird && !paidPro && <p className="small"><b>Early bird price.</b> You joined early, so this stays your price for as long as you keep your subscription, even if it goes up for new sign-ups.</p>}
          <p className="small mut">Sold by Ian Curran trading as Yerup. No VAT is charged.</p>
          {me.orders.length > 0 && <div><h3 style={{ fontSize: 16, margin: '8px 0 4px' }}>Your orders</h3>{me.orders.map((o: any) => <div className="set" key={o.id}><span>{num(o.qty)} beer mats, ordered {day(o.created_at)}</span><b>{o.sent_at ? `Sent ${day(o.sent_at)}` : 'Being printed'}</b></div>)}</div>}
        </section>
        {a.kind === 'pub' ? (
          <section className="card"><h2>Your own look {a.branded ? <span className="chip ok">Live</span> : a.branding_paid_at ? <span className="chip warn">Being designed</span> : <span className="chip">£{me.price.branding} once</span>}</h2>
            <p>A singer page designed for {a.name} alone: your logo, your colours, your typeface and your style of sign, with “Powered by Yer Up” at the foot.</p>
            {a.branded ? <p className="mut">Your branded page is live at {me.url}.</p> : a.branding_paid_at ? <p className="mut">Paid, thank you. We will be in touch to design your look.</p>
              : me.billingOn ? <div className="row"><button className="btn a" onClick={() => go('/api/portal/billing/branding')}>Pay £{me.price.branding} and get started</button></div> : <p className="mut">Ask us to set this up for you.</p>}
            <p className="small mut">One payment, no extra monthly cost.</p></section>
        ) : (
          <section className="card"><h2>Account</h2><div>
            <div className="set"><span>Signed in as</span><b>{me.user.email}</b></div><div className="set"><span>Singer page</span><b style={{ wordBreak: 'break-all' }}>{me.url}</b></div><div className="set"><span>Songs on your list</span><b>{num(me.songs.n)}</b></div></div></section>
        )}
      </div>
    </>
  );
}
