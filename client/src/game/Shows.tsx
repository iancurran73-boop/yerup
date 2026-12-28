// Gameshow mode, the other games: bingo, the wheel, the numbers draw and higher or lower with playing cards. Host controls, the TV, a phone view, and printed bingo tickets.
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, post, live, store } from '../api';
import { QuizDesk } from './Quiz';
import { Mascot } from '../lib/mascots';
import RaceDesk from './RaceDesk';
import BoxDesk from './BoxDesk';
import { HORSES } from '../race/horses';
import '../styles/game.css';

const NAMES: Record<string, string> = { quiz: 'Quiz', bingo: 'Bingo', wheel: 'Wheel', draw: 'Numbers draw', cards: 'Higher or lower', tunes: 'Music bingo', boxes: 'The Last Box', race: 'Horse race' };
const PLAYING = ['', 'One line', 'Two lines', 'Full house'];
const CALLS: Record<number, string> = { 1: "Kelly's eye", 2: 'One little duck', 3: 'Cup of tea', 4: 'Knock at the door', 5: 'Man alive', 7: 'Lucky seven', 8: 'Garden gate', 9: "Doctor's orders", 11: 'Legs eleven', 13: 'Unlucky for some', 16: 'Sweet sixteen', 21: 'Key of the door', 22: 'Two little ducks', 33: 'All the threes', 44: 'All the fours', 45: 'Halfway there', 50: 'Half a century', 55: 'All the fives', 66: 'Clickety click', 77: 'All the sevens', 88: 'All the eights', 90: 'Top of the shop' };
const WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/* How a caller says it: "Two little ducks, twenty-two", "On its own, number six", "Five and two, fifty-two". */
export const callOf = (n: number) => (CALLS[n] ? `${CALLS[n]}, ${n}` : n < 10 ? `On its own, number ${n}` : n % 10 === 0 ? `${WORDS[n / 10]} oh, ${n}` : `${WORDS[Math.floor(n / 10)]} and ${WORDS[n % 10]}, ${n}`);
const say = (text: string) => { try { const u = new SpeechSynthesisUtterance(text); u.lang = 'en-GB'; u.rate = 0.92; const v = speechSynthesis.getVoices().find((x) => x.lang === 'en-GB'); if (v) u.voice = v; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* no voice on this device */ } };
const hue = (n: number) => ['#e8472b', '#f2b233', '#2f9e5f', '#2f6fd0', '#8a4fd0'][Math.floor((n - 1) / 10) % 5];
const Ball = ({ n, big, i = 0 }: { n: number; big?: boolean; i?: number }) => <span className={'gm-ball' + (big ? ' big' : '')} style={{ ['--c' as any]: hue(n), ['--i' as any]: i }}><b>{n}</b></span>;
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/* ---------- the Gameshow tab in the portal ---------- */
export function Gameshow(ctx: any) {
  const { a, run } = ctx;
  const [g, setG] = useState<any>(null), [s, setS] = useState<any>(null);
  const refresh = useCallback(async () => { const r = await get('/api/portal/game'); setG(r); if (r.pro) setS(await get('/api/portal/show')); }, []);
  useEffect(() => { refresh(); return live(`/api/p/${a.slug}/events`, refresh); }, [a.slug, refresh]);
  if (!g) return <section className="panel" aria-busy="true" />;
  if (!g.pro) return <QuizDesk {...ctx} />;
  const act = async (path: string, body?: any, done?: string) => { let out: any; await run(async () => { out = await post(path, body); await refresh(); }, done); return out; };
  const game = s?.game || 'quiz', desk = game === 'boxes' || game === 'race';
  return (<>
    <section className="panel gm-desk">
      <div className="head"><div><h2>Gameshow mode</h2><p>{g.gameshow ? `Your QR code and TV screen show ${game === 'boxes' ? NAMES.boxes : `the ${NAMES[game].toLowerCase()}`}. Song requests are paused.` : 'Your QR code opens song requests, as usual. Switch to gameshow mode when the games start.'}</p></div>
        <div className="seg" role="group" aria-label="What your QR code opens">
          <button aria-pressed={!g.gameshow} onClick={() => act('/api/portal/game/mode', { gameshow: false }, 'Back to presenter mode.')}>Presenter mode</button>
          <button aria-pressed={g.gameshow} onClick={() => act('/api/portal/game/mode', { gameshow: true }, 'Gameshow mode is on.')}>Gameshow mode</button>
        </div>
      </div>
      <div className="seg gm-games" role="group" aria-label="Which game is on">{Object.keys(NAMES).map((k) => <button key={k} aria-pressed={game === k} onClick={() => act('/api/portal/show/pick', { game: k })}>{NAMES[k]}</button>)}</div>
      <p className="mut small">Yer Up runs the game and never handles money. If you play for prizes, the rules for your premises are yours to follow: for bingo that means adults only, no charge to play beyond the stake, no more than £5 a person a game, and everything staked paid out in prizes. <a href={`/${a.slug}/screen`} target="_blank" rel="noopener">Open the TV screen</a></p>
    </section>
    {game === 'quiz' && <QuizDesk {...ctx} bare />}
    {game === 'bingo' && <BingoDesk show={s.show?.kind === 'bingo' ? s.show : null} act={act} />}
    {game === 'wheel' && <WheelDesk show={s.show?.kind === 'wheel' ? s.show : null} act={act} log={s.log} />}
    {game === 'tunes' && <TunesDesk show={s.show?.kind === 'tunes' ? s.show : null} act={act} host={s.tunes} songs={s.songs} />}
    {game === 'draw' && <DrawDesk show={s.show?.kind === 'draw' ? s.show : null} act={act} log={s.log} />}
    {game === 'cards' && <CardsDesk show={s.show?.kind === 'cards' ? s.show : null} act={act} log={s.log} cardLogo={s.cardLogo} mascot={s.mascot} />}
    {desk && !g.gameshow && <div className="banner plain" role="status"><span>Your TV is still on song requests, so the room won’t see this game yet.</span><button className="btn k s" onClick={() => act('/api/portal/game/mode', { gameshow: true }, 'Gameshow mode is on.')}>Turn on gameshow mode</button></div>}
    {desk && <div className="gm-solo">{game === 'boxes' ? <BoxDesk {...ctx} /> : <RaceDesk {...ctx} />}</div>}
  </>);
}

function BingoDesk({ show, act }: any) {
  const [title, setTitle] = useState(''), [auto, setAuto] = useState(0), [voice, setVoice] = useState(() => store.get('yu-bingo-voice') !== 'off'), [ticket, setTicket] = useState(''), [res, setRes] = useState<any>(null), [strips, setStrips] = useState(10), [own, setOwn] = useState(false), [claim, setClaim] = useState('');
  const called: number[] = show?.called || [], last = called[called.length - 1];
  const call = useCallback(async () => { const r = await act('/api/portal/show/bingo/call'); if (r?.number && voice) say(callOf(r.number)); }, [act, voice]);
  const ref = useRef(call); ref.current = call;
  useEffect(() => { if (!auto || !show || called.length >= 90) return; const t = setInterval(() => ref.current(), auto * 1000); return () => clearInterval(t); }, [auto, !!show, called.length >= 90]);
  if (!show) return (
    <section className="panel gm-desk"><h3>Bingo, UK 90-ball</h3>
      <p>Numbers 1 to 90, called one at a time in a random order with the balls on your TV. Print your tickets once the game is set up: each game has its own.</p>
      <form className="gm-row" onSubmit={(e) => { e.preventDefault(); act('/api/portal/show/bingo', { title, own }, own ? 'Bingo is set up for your own tickets. Call the first number.' : 'Bingo is set up. Print the tickets, then call the first number.'); }}>
        <label>Name on the screen<input className="field" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} placeholder="Friday bingo" /></label><button className="btn a">Set up a game</button></form>
      <label className="tick"><input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} />We use our own bingo tickets or books. Yer Up just calls the numbers and shows them on the TV.</label>
    </section>);
  return (
    <section className="panel gm-desk gm-run">
      <p className="gm-where">{called.length ? `${called.length} of 90 called. Last number: ${last}, "${callOf(last)}".` : 'Eyes down. Nothing called yet.'} Playing for: {PLAYING[show.playing].toLowerCase()}.</p>
      <div className="gm-btns">
        <button className="btn a" disabled={called.length >= 90} onClick={() => call()}>Call the next number</button>
        <label className="gm-inline">Call by itself<select className="field" value={auto} onChange={(e) => setAuto(+e.target.value)}><option value={0}>Off</option><option value={4}>Every 4 seconds</option><option value={6}>Every 6 seconds</option><option value={8}>Every 8 seconds</option><option value={10}>Every 10 seconds</option><option value={15}>Every 15 seconds</option><option value={20}>Every 20 seconds</option></select></label>
        <button className="btn k s" aria-pressed={voice} onClick={() => { const v = !voice; setVoice(v); store.set('yu-bingo-voice', v ? 'on' : 'off'); if (v) say('Voice on'); }}>{voice ? 'Voice on' : 'Voice off'}</button>
      </div>
      <div className="seg" role="group" aria-label="Playing for">{[1, 2, 3].map((n) => <button key={n} aria-pressed={show.playing === n} onClick={() => act('/api/portal/show/bingo/playing', { playing: n })}>{PLAYING[n]}</button>)}</div>
      {show.own && (() => { const nums = (claim.match(/\d+/g) || []).map(Number).filter((n) => n >= 1 && n <= 90), not = nums.filter((n) => !called.includes(n)); return (<div className="gm-row"><label>Check a claim: type the numbers on the line or ticket<input className="field" value={claim} onChange={(e) => setClaim(e.target.value)} placeholder="4 17 33 58 72" inputMode="numeric" /></label>
        {nums.length > 0 && <b className="gm-claim" role="status">{not.length ? `Not called yet: ${not.join(', ')}` : `All ${nums.length} have been called.`}</b>}</div>); })()}
      {!show.own && <form className="gm-row" onSubmit={(e) => { e.preventDefault(); act('/api/portal/show/bingo/check', { ticket }).then((r: any) => setRes(r || null)); }}>
        <label>Check a ticket<input className="field" value={ticket} onChange={(e) => setTicket(e.target.value)} placeholder="12-4" inputMode="numeric" /></label><button className="btn k s">Check</button></form>}
      {!show.own && res && <div className="gm-check" role="status"><b>{res.wins ? `Ticket ${res.ticket} wins: ${res.lines === 3 ? 'a full house' : res.lines === 2 ? 'two lines' : 'one line'}.` : `Ticket ${res.ticket} has ${res.lines} ${res.lines === 1 ? 'line' : 'lines'}. Not a winner for ${PLAYING[show.playing].toLowerCase()}.`}</b>
        <table className="gm-ticket"><tbody>{res.grid.map((row: number[], i: number) => <tr key={i}>{row.map((n, j) => <td key={j} className={n ? (called.includes(n) ? 'hit' : 'miss') : ''}>{n || ''}</td>)}</tr>)}</tbody></table></div>}
      <div className="gm-row">{!show.own && <><label>Strips of six to print<input className="field" type="number" min={1} max={50} value={strips} onChange={(e) => setStrips(+e.target.value)} /></label><a className="btn k s" href={`/portal?tickets=${strips}`} target="_blank" rel="noopener">Print tickets</a></>}
        <button className="btn k s" onClick={() => { if (window.confirm?.('End this game? Its tickets stop working.') !== false) act('/api/portal/show/end', {}, 'Game ended.'); }}>End the game</button></div>
      <div className="gm-called">{called.slice().reverse().map((n) => <Ball key={n} n={n} />)}</div>
    </section>);
}

/* ---------- music bingo ---------- */
const songName = (s: any) => (s ? `${s.t}${s.a ? `, ${s.a}` : ''}` : '');
function TunesDesk({ show, act, host, songs }: any) {
  const [title, setTitle] = useState(''), [list, setList] = useState(''), [reveal, setReveal] = useState(true), [n, setN] = useState(50), [card, setCard] = useState(''), [res, setRes] = useState<any>(null), [count, setCount] = useState(30);
  const lines = list.split('\n').filter((l) => l.trim()).length;
  if (!show) return (
    <section className="panel gm-desk"><h3>Music bingo</h3>
      <p>Bingo with songs in place of numbers. You bring the list and play the songs on your own equipment; Yer Up makes the cards, tells you which song to play next and checks a winning card. Each card holds fifteen songs in three lines of five. Yer Up plays no music and takes no stakes.</p>
      <form className="gm-setup" onSubmit={(e) => { e.preventDefault(); act('/api/portal/show/tunes', { title, songs: list, reveal }, 'Music bingo is set up. Print the cards, then play the first song.'); }}>
        <label>Name on the screen<input className="field" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} placeholder="80s music bingo" /></label>
        <label className="gm-paste">Tonight’s songs, one a line, as Title - Artist. 30 to 100 songs; 50 makes a good game.
          <textarea className="field" rows={8} value={list} onChange={(e) => setList(e.target.value)} placeholder={'Dancing Queen - ABBA\nTake On Me - a-ha\nGold - Spandau Ballet'} /></label>
        <label className="tick"><input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />Show each song’s name on the TV once the next one starts, so nobody argues about what it was.</label>
        <div className="gm-btns"><button className="btn a" disabled={lines < 30}>Set up with these {lines} songs</button>
          {songs >= 30 && <><label className="gm-inline">or draw<input className="field" type="number" min={30} max={Math.min(100, songs)} value={Math.min(n, songs)} onChange={(e) => setN(+e.target.value)} />from your song list</label>
            <button type="button" className="btn k s" onClick={() => act('/api/portal/show/tunes', { title, fromList: n, reveal }, 'Music bingo is set up from your song list. Print the cards, then play the first song.')}>Use my song list</button></>}</div>
      </form>
    </section>);
  return (
    <section className="panel gm-desk gm-run">
      <p className="gm-where">{show.played ? `Song ${show.played} of ${show.total}.` : `${show.total} songs ready. Nothing played yet.`} Playing for: {PLAYING[show.playing].toLowerCase()}.</p>
      <div className="gm-tunes">
        <div><span className="lab">Playing now</span><b>{host?.now ? songName(host.now) : 'Nothing yet'}</b></div>
        <div><span className="lab">Cue up next</span><b>{host?.next ? songName(host.next) : 'That was the last song'}</b></div>
      </div>
      <div className="gm-btns"><button className="btn a" disabled={!host?.next} onClick={() => act('/api/portal/show/tunes/next')}>{show.played ? 'I’m playing the next song' : 'I’m playing the first song'}</button></div>
      <div className="seg" role="group" aria-label="Playing for">{[1, 2, 3].map((k) => <button key={k} aria-pressed={show.playing === k} onClick={() => act('/api/portal/show/tunes/playing', { playing: k })}>{PLAYING[k]}</button>)}</div>
      <form className="gm-row" onSubmit={(e) => { e.preventDefault(); act('/api/portal/show/tunes/check', { card }).then((r: any) => setRes(r || null)); }}>
        <label>Check a card<input className="field" value={card} onChange={(e) => setCard(e.target.value)} placeholder="17" inputMode="numeric" /></label><button className="btn k s">Check</button></form>
      {res && <div className="gm-check" role="status"><b>{res.wins ? `Card ${res.card} wins: ${res.lines === 3 ? 'a full house' : res.lines === 2 ? 'two lines' : 'one line'}.` : `Card ${res.card} has ${res.lines} ${res.lines === 1 ? 'line' : 'lines'}. Not a winner for ${PLAYING[show.playing].toLowerCase()}.`}</b>
        <table className="gm-ticket gm-tunecheck"><tbody>{res.grid.map((row: any[], i: number) => <tr key={i}>{row.map((s, j) => <td key={j} className={s.hit ? 'hit' : 'miss'}>{s.t}</td>)}</tr>)}</tbody></table></div>}
      <div className="gm-row"><label>Cards to print<input className="field" type="number" min={1} max={120} value={count} onChange={(e) => setCount(+e.target.value)} /></label><a className="btn k s" href={`/portal?cards=${count}`} target="_blank" rel="noopener">Print cards</a>
        <button className="btn k s" onClick={() => { if (window.confirm?.('End this game? Its cards stop working.') !== false) act('/api/portal/show/end', {}, 'Game ended.'); }}>End the game</button></div>
    </section>);
}
/* The printed cards: three to an A4 page. */
export function TuneCards({ count }: { count: number }) {
  const [d, setD] = useState<any>(null), [err, setErr] = useState('');
  useEffect(() => { get(`/api/portal/show/tunes/cards?count=${Math.max(1, Math.min(120, count || 30))}`).then(setD, (e) => setErr(e.message || 'Set up a music bingo game first.')); }, [count]);
  if (err) return <p className="tk-msg">{err}</p>;
  if (!d) return <p className="tk-msg" aria-busy="true">Making your cards.</p>;
  const pages: any[][] = []; for (let i = 0; i < d.cards.length; i += 3) pages.push(d.cards.slice(i, i + 3));
  return (<div className="tk">
    <div className="tk-bar"><b>{d.cards.length} cards</b><button onClick={() => window.print()}>Print</button><span>Three cards to a page. Cut along the gaps. Every card is different.</span></div>
    {pages.map((pg, k) => <section className="tk-page tc-page" key={k}>{pg.map((c: any) => <div className="tc-card" key={c.n}><h1>{d.title}<span>Card {c.n}</span></h1>
      <table><tbody>{c.grid.map((row: any[], r: number) => <tr key={r}>{row.map((s, j) => <td key={j}><b>{s.t}</b>{s.a && <i>{s.a}</i>}</td>)}</tr>)}</tbody></table><p>Mark a song when you hear it. Powered by Yer Up</p></div>)}</section>)}
  </div>);
}

function WheelDesk({ show, act, log }: any) {
  const [text, setText] = useState(show ? show.items.join('\n') : 'Free drink\nBag of crisps\nSing a song\nPick the next song\nSpin again\nNothing this time'), [title, setTitle] = useState(show?.title || '');
  return (
    <section className="panel gm-desk gm-run"><h3>The wheel</h3>
      <p>Put anything on it: forfeits, treats, or the names of people who entered free. The host spins and the TV shows where it lands. Spins are never sold.</p>
      <form className="gm-setup" onSubmit={(e) => { e.preventDefault(); act('/api/portal/show/wheel', { title, items: text.split('\n') }, 'The wheel is ready.'); }}>
        <label>Name on the screen<input className="field" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} placeholder="Wheel of fortune" /></label>
        <label>What is on the wheel, one to a line, up to 24<textarea className="field" rows={7} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <div className="gm-btns"><button className="btn k s">{show ? 'Save the wheel' : 'Set up the wheel'}</button>{show && <button type="button" className="btn a" onClick={() => act('/api/portal/show/wheel/spin')}>Spin the wheel</button>}</div>
      </form>
      {show && show.last != null && <p className="gm-where">Last spin landed on: {show.items[show.last]}</p>}
      <Log rows={log} />
    </section>);
}

function DrawDesk({ show, act, log }: any) {
  const [pool, setPool] = useState(show?.pool || 49), [count, setCount] = useState(show?.count || 6), [title, setTitle] = useState(show?.title || '');
  return (
    <section className="panel gm-desk gm-run"><h3>Numbers draw</h3>
      <p>Choose how many numbers are in the draw and how many come out. The balls are picked at random when you start and shown one at a time. Yer Up only draws the numbers: it does not sell tickets or hold money.</p>
      <form className="gm-setup" onSubmit={(e) => { e.preventDefault(); act('/api/portal/show/draw', { title, pool, count }, 'A new draw is ready.'); }}>
        <div className="gm-nums"><label>Name on the screen<input className="field" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} placeholder="Sunday numbers" /></label>
          <label>Numbers in the draw<input className="field" type="number" min={5} max={99} value={pool} onChange={(e) => setPool(+e.target.value)} /></label>
          <label>Numbers drawn<input className="field" type="number" min={1} max={10} value={count} onChange={(e) => setCount(+e.target.value)} /></label></div>
        <div className="gm-btns"><button className="btn k s">{show ? 'Start a new draw' : 'Set up the draw'}</button>{show && !show.done && <button type="button" className="btn a" onClick={() => act('/api/portal/show/draw/next')}>{show.shown.length ? 'Draw the next ball' : 'Draw the first ball'}</button>}</div>
      </form>
      {show && <div className="gm-called">{show.shown.map((n: number) => <Ball key={n} n={n} />)}{show.done && <span className="mut"> All out.</span>}</div>}
      <Log rows={log} />
    </section>);
}
/* ---------- higher or lower ---------- */
const SUITS = ['\u2660\uFE0E', '\u2665\uFE0E', '\u2666\uFE0E', '\u2663\uFE0E'], RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITN = ['spades', 'hearts', 'diamonds', 'clubs'], RANKN = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King', 'Ace'];
type PC = { r: number; s: number };
/* One card. Face down it shows the back: the account's Yer Up character, or the venue's own picture. Turning it over is a CSS flip. */
function PlayingCard({ c, back, mascot, i }: { c: PC | null; back: string; mascot: string; i: number }) {
  return (<div className={'gm-pc' + (c ? ' up' : '')} style={{ ['--i' as any]: i }} role="img" aria-label={c ? `${RANKN[c.r]} of ${SUITN[c.s]}` : 'Face down'}>
    <div className="gm-pc-in">
      <div className={'gm-pc-back' + (back ? ' own' : '')}>{back ? <img src={back} alt="" /> : <Mascot id={mascot} pose="icon" label="Yer Up" />}</div>
      <div className={'gm-pc-face' + (c && (c.s === 1 || c.s === 2) ? ' red' : '')}>{c && <div className="gm-pc-pips" key={c.r + '-' + c.s}><b>{RANKS[c.r]}<i>{SUITS[c.s]}</i></b><span>{SUITS[c.s]}</span><b className="b2">{RANKS[c.r]}<i>{SUITS[c.s]}</i></b></div>}</div>
    </div></div>);
}
const CardRow = ({ s, cls = '' }: { s: any; cls?: string }) => <div className={'gm-pcs ' + cls} style={{ ['--n' as any]: s.n }}>{Array.from({ length: s.n }, (_, i) => <PlayingCard key={i} c={s.cards[i] || null} back={s.back} mascot={s.mascot} i={i} />)}</div>;
const cardsLine = (s: any) => s.over === 'won' ? 'Every card right!' : s.over === 'bust' ? (s.last?.pair ? 'A pair. That ends the row.' : `It was ${s.last?.call === 'higher' ? 'lower' : 'higher'}. That ends the row.`) : s.last ? `${s.last.call === 'higher' ? 'Higher' : 'Lower'} it is!` : 'Higher or lower?';

function CardsDesk({ show, act, log, cardLogo, mascot }: any) {
  const [title, setTitle] = useState(show?.title || ''), [n, setN] = useState(show?.n || 5), [back, setBack] = useState(show?.wantsLogo && cardLogo ? 'logo' : 'mascot'), [err, setErr] = useState('');
  const choose = (b: string) => { setBack(b); if (show) act('/api/portal/show/cards/back', { back: b }); };
  const pick = (file?: File) => {
    setErr(''); if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { setErr('Send a PNG, JPG or WebP picture.'); return; }
    if (file.size > 600e3) { setErr('Keep the picture under 600 KB.'); return; }
    const rd = new FileReader(); rd.onload = async () => { const r = await act('/api/portal/show/cards/logo', { dataUrl: rd.result }, 'Your picture is on the backs of the cards.'); if (r?.cardLogo) choose('logo'); }; rd.readAsDataURL(file);
  };
  return (
    <section className="panel gm-desk gm-run"><h3>Higher or lower</h3>
      <p>A row of playing cards, face down. The first is turned over, the room shouts higher or lower, and you press what they call. Aces are high, and the same value twice counts as wrong. Yer Up only turns the cards: it takes no stakes and pays no prizes.</p>
      <form className="gm-setup" onSubmit={(e) => { e.preventDefault(); act('/api/portal/show/cards', { title, cards: n, back }, show ? 'A new row is dealt.' : 'The cards are dealt.'); }}>
        <div className="gm-nums"><label>Name on the screen<input className="field" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} placeholder="Higher or lower" /></label>
          <label>Cards in a row<input className="field" type="number" min={3} max={8} value={n} onChange={(e) => setN(+e.target.value)} /></label></div>
        <fieldset className="gm-backs"><legend>Backs of the cards</legend>
          <label><input type="radio" name="gm-back" checked={back === 'mascot'} onChange={() => choose('mascot')} /><span className="gm-pcs mini"><PlayingCard c={null} back="" mascot={mascot} i={0} /></span>Yer Up mascot</label>
          <label className={cardLogo ? '' : 'off'}><input type="radio" name="gm-back" checked={back === 'logo'} disabled={!cardLogo} onChange={() => choose('logo')} />{cardLogo ? <span className="gm-pcs mini"><PlayingCard c={null} back={cardLogo} mascot={mascot} i={0} /></span> : <span className="gm-pcs mini"><span className="gm-pc gm-pc-none">?</span></span>}Your own logo</label>
          <div className="gm-btns"><label className="btn k s gm-file">{cardLogo ? 'Change the picture' : 'Upload your logo'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
            {cardLogo && <button type="button" className="btn k s" onClick={() => { setBack('mascot'); act('/api/portal/show/cards/logo/remove', {}, 'Picture removed. The mascot is back on the cards.'); }}>Remove it</button>}</div>
          <p className="mut small">PNG, JPG or WebP, under 600 KB. A square logo on a plain background sits best.</p>
          {err && <p className="gm-err" role="alert">{err}</p>}
        </fieldset>
        <div className="gm-btns"><button className="btn k s">{show ? 'Deal a new row' : 'Deal the cards'}</button></div>
      </form>
      {show && <>
        <CardRow s={show} cls="on-desk" />
        <p className="gm-where" aria-live="polite">{cardsLine(show)} {show.cards.length} of {show.n} turned.</p>
        {!show.over && <div className="gm-btns"><button type="button" className="btn a" onClick={() => act('/api/portal/show/cards/call', { call: 'higher' })}>Higher ▲</button><button type="button" className="btn a" onClick={() => act('/api/portal/show/cards/call', { call: 'lower' })}>Lower ▼</button>
          <button type="button" className="btn k s" disabled={show.swapped} onClick={() => act('/api/portal/show/cards/swap', {}, 'Card changed.')}>{show.swapped ? 'Change used' : 'Change this card'}</button></div>}
      </>}
      <Log rows={log} />
    </section>);
}
const Log = ({ rows }: { rows: any[] }) => (rows?.length ? <details className="gm-log"><summary>Record of results ({rows.length})</summary><ol>{rows.map((r, i) => <li key={i}><b>{r.what}</b> <span className="mut">{when(r.at)}</span></li>)}</ol></details> : null);

/* ---------- the TV ---------- */
function useShow(slug: string) {
  const base = `/api/p/${encodeURIComponent(slug)}`, [g, setG] = useState<any>(null);
  const refresh = useCallback(async () => { try { setG(await get(base + '/show')); } catch { /* keep the last screen */ } }, [base]);
  useEffect(() => { refresh(); return live(base + '/events', refresh); }, [base, refresh]);
  return g;
}
const WHEEL = ['#e8472b', '#f2b233', '#2f9e5f', '#2f6fd0', '#8a4fd0', '#e86aa6', '#17a2a2', '#f07f2e'];
function Wheel({ items, spins, last }: { items: string[]; spins: number; last: number | null }) {
  const n = items.length, seg = 360 / n, [done, setDone] = useState(spins), first = useRef(spins);
  const turn = last == null ? 0 : spins * 1800 + (360 - (last + 0.5) * seg);
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => { if (still || spins === first.current) setDone(spins); else { const t = setTimeout(() => setDone(spins), 5600); return () => clearTimeout(t); } }, [spins]);
  const pt = (deg: number, r: number) => { const a = (deg - 90) * Math.PI / 180; return `${(100 + r * Math.cos(a)).toFixed(2)} ${(100 + r * Math.sin(a)).toFixed(2)}`; };
  return (<div className="gm-wheelwrap">
    <div className="gm-wheel"><svg viewBox="0 0 200 200" style={{ transform: `rotate(${turn}deg)`, transition: still || spins === first.current ? 'none' : 'transform 5.4s cubic-bezier(.12,.72,.1,1)' }} aria-hidden="true">
      {items.map((it, i) => <g key={i}><path d={`M100 100 L${pt(i * seg, 98)} A98 98 0 0 1 ${pt((i + 1) * seg, 98)}Z`} fill={WHEEL[i % WHEEL.length]} stroke="#0d0d12" strokeWidth=".8" />
        <text x="100" y="100" transform={`rotate(${(i + 0.5) * seg - 90} 100 100) translate(92 0)`} textAnchor="end" dominantBaseline="middle" fontSize={n > 14 ? 5.2 : n > 8 ? 6.6 : 8} fontWeight="700" fill="#fff">{it.length > 20 ? it.slice(0, 19) + '…' : it}</text></g>)}
      <circle cx="100" cy="100" r="9" fill="#0d0d12" stroke="#fff" strokeWidth="2" /></svg><i className="gm-pin" /></div>
    <div className="gm-landed" aria-live="polite">{last != null && done === spins ? <><p className="gm-lab">It landed on</p><h1 key={spins}>{items[last]}</h1></> : spins > 0 ? <p className="gm-sub">Spinning…</p> : <p className="gm-sub">Ready to spin</p>}</div>
  </div>);
}
export function ShowScreen({ slug, d }: { slug: string; d: any }) {
  const g = useShow(slug), s = g?.show, kind = g?.game || d.game;
  useEffect(() => { document.title = `${d.name}: ${NAMES[kind] || 'games'}`; }, [d.name, kind]);
  const called: number[] = s?.kind === 'bingo' ? s.called : [], last = called[called.length - 1];
  return (
    <div className="gm gm-tv" style={{ ['--acc' as any]: d.colour }}>
      <header><b>{d.name}</b><span>{s?.title || NAMES[kind] || 'Game night'}</span></header>
      {(!s || s.kind !== kind) && <main className="gm-lobby"><div><p className="gm-lab">Coming up</p><h1>{NAMES[kind]}</h1><p className="gm-sub">The host is getting it ready.</p></div></main>}
      {s?.kind === 'bingo' && kind === 'bingo' && <main className="gm-bingo">
        <div className="gm-now2">
          <p className="gm-lab">Playing for {PLAYING[s.playing].toLowerCase()} · {called.length} of 90</p>
          {last ? <><div className="gm-drop" key={last}><Ball n={last} big /></div><h1 key={'c' + last} className="gm-callout">{callOf(last).split(',')[0]}</h1></> : <h1 className="gm-callout">Eyes down</h1>}
          <div className="gm-recent">{called.slice(-6, -1).reverse().map((n, i) => <Ball key={n} n={n} i={i} />)}</div>
        </div>
        <ol className="gm-grid90" aria-label="Numbers called">{Array.from({ length: 90 }, (_, i) => i + 1).map((n) => <li key={n} className={called.includes(n) ? (n === last ? 'on new' : 'on') : ''} style={{ ['--c' as any]: hue(n) }}>{n}</li>)}</ol>
      </main>}
      {s?.kind === 'wheel' && kind === 'wheel' && <main className="gm-spin"><Wheel items={s.items} spins={s.spins} last={s.last} /></main>}
      {s?.kind === 'draw' && kind === 'draw' && <main className="gm-draw">
        <p className="gm-lab">{s.count} from {s.pool}</p>
        <div className="gm-tubes">{Array.from({ length: s.count }, (_, i) => <div key={i} className="gm-slot">{s.shown[i] != null && <div className="gm-drop" key={s.shown[i]}><Ball n={s.shown[i]} big /></div>}</div>)}</div>
        <h1 className="gm-callout">{s.done ? 'Those are your numbers' : s.shown.length ? `${s.count - s.shown.length} to come` : 'The draw is about to start'}</h1>
        {s.past?.length > 1 && <p className="gm-sub">Last draw: {s.past[1].numbers.join(', ')}</p>}
      </main>}
      {s?.kind === 'tunes' && kind === 'tunes' && <main className="gm-tunestv">
        <div className="gm-eq" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ ['--i' as any]: i }} className={s.played ? 'on' : ''} />)}</div>
        <div className="gm-tunesnow"><p className="gm-lab">Playing for {PLAYING[s.playing].toLowerCase()}</p><h1 className="gm-callout" key={s.played}>{s.played ? `Song ${s.played}` : 'Ears open'}</h1><p className="gm-sub">{s.played ? `of ${s.total}. Know it? Mark your card.` : 'Mark a song on your card when you hear it.'}</p></div>
        {s.reveal && s.gone.length > 0 && <ol className="gm-gone">{s.gone.slice(0, 7).map((g: any, i: number) => <li key={s.played - 1 - i} style={{ ['--i' as any]: i }}><span>{s.played - 1 - i}</span><b>{g.t}</b>{g.a && <i>{g.a}</i>}</li>)}</ol>}
      </main>}
      {s?.kind === 'cards' && kind === 'cards' && <main className="gm-cards">
        <p className="gm-lab">{s.over ? 'End of the row' : `Card ${s.cards.length} of ${s.n}`} · aces high</p>
        <CardRow s={s} cls="on-tv" />
        <h1 className={'gm-callout gm-verdict' + (s.over === 'bust' ? ' no' : s.last?.right ? ' yes' : '')} key={s.cards.length + s.over + (s.swapped ? 's' : '')}>{cardsLine(s)}</h1>
      </main>}
      <footer><span>Powered by Yer Up</span><code>{d.url.replace(/^https?:\/\//, '')}</code></footer>
    </div>);
}

/* ---------- a phone: follow along ---------- */
export function ShowPhone({ slug, page }: { slug: string; page: any }) {
  const g = useShow(slug), s = g?.show, kind = g?.game || page.game;
  useEffect(() => { document.title = `${page.name}: ${NAMES[kind] || 'games'}`; }, [page.name, kind]);
  return (
    <div className="gm gm-phone" style={{ ['--acc' as any]: page.colour }}>
      <header><b>{page.name}</b><span>{s?.title || NAMES[kind]}</span></header>
      <main aria-live="polite">
        {(!s || s.kind !== kind) && kind !== 'boxes' && !(kind === 'race' && g?.runners) && <div className="gm-card"><h1>{NAMES[kind]} coming up</h1><p>Keep this page open. It follows the game by itself.</p></div>}
        {kind === 'boxes' && <div className="gm-card"><h1>{NAMES.boxes}</h1><p>One player, one box to keep, and a prize in every one. Watch the big screen, and shout out what they should do.</p></div>}
        {kind === 'race' && g?.runners && <div className="gm-card"><h1>{g.runners.off ? 'Watch the TV' : 'Pick your horse'}</h1><p>{g.runners.off ? 'The names are locked, and the result shows on the big screen.' : 'Tell the host which number you want.'}{g.runners.prize ? ` The winner gets ${g.runners.prize}.` : ''}</p>
          <ol className="gm-horses">{HORSES.map((h, k) => <li key={k}><i style={{ background: h.colour, color: h.on }}>{k + 1}</i><b>{g.runners.names[k] || h.name}</b><span>{g.runners.backers[k] || (g.runners.off ? '' : 'Still free')}</span></li>)}</ol></div>}
        {s?.kind === 'bingo' && kind === 'bingo' && <div className="gm-card"><h1>{s.called.length ? `Last number: ${s.called[s.called.length - 1]}` : 'Eyes down'}</h1><p>Playing for {PLAYING[s.playing].toLowerCase()}. {s.called.length} of 90 called. Mark your paper ticket and shout when you win.</p><div className="gm-called">{s.called.slice().reverse().map((n: number) => <Ball key={n} n={n} />)}</div></div>}
        {s?.kind === 'wheel' && kind === 'wheel' && <div className="gm-card"><h1>{s.last != null ? s.items[s.last] : 'Ready to spin'}</h1><p>{s.last != null ? 'That is where the last spin landed. Watch the big screen for the next one.' : 'Watch the big screen.'}</p></div>}
        {s?.kind === 'draw' && kind === 'draw' && <div className="gm-card"><h1>{s.done ? 'The numbers are out' : `${s.count} from ${s.pool}`}</h1><div className="gm-called">{s.shown.map((n: number) => <Ball key={n} n={n} />)}</div><p>{s.done ? 'Check them against yours.' : 'The balls appear here as they are drawn.'}</p></div>}
        {s?.kind === 'tunes' && kind === 'tunes' && <div className="gm-card"><h1>{s.played ? `Song ${s.played} of ${s.total}` : 'Ears open'}</h1><p>Playing for {PLAYING[s.playing].toLowerCase()}. Mark your paper card when you hear a song on it, and shout when you win.</p>
          {s.reveal && s.gone.length > 0 && <ol className="gm-gone ph">{s.gone.map((g: any, i: number) => <li key={i}><span>{s.played - 1 - i}</span><b>{g.t}</b>{g.a && <i>{g.a}</i>}</li>)}</ol>}</div>}
        {s?.kind === 'cards' && kind === 'cards' && <div className="gm-card"><h1>{cardsLine(s)}</h1><CardRow s={s} cls="on-phone" /><p>{s.over ? 'Watch the big screen for the next row.' : 'Shout higher or lower. The host presses what the room calls.'}</p></div>}
      </main>
      <footer>Powered by Yer Up</footer>
    </div>);
}

/* ---------- printed bingo tickets: one strip of six to a page ---------- */
export function Tickets({ strips }: { strips: number }) {
  const [d, setD] = useState<any>(null), [err, setErr] = useState('');
  useEffect(() => { get(`/api/portal/show/bingo/tickets?strips=${Math.max(1, Math.min(50, strips || 10))}`).then(setD, (e) => setErr(e.message || 'Set up a bingo game first.')); }, [strips]);
  if (err) return <p className="tk-msg">{err}</p>;
  if (!d) return <p className="tk-msg" aria-busy="true">Making your tickets.</p>;
  return (<div className="tk">
    <div className="tk-bar"><b>{d.strips.length} strips, {d.strips.length * 6} tickets</b><button onClick={() => window.print()}>Print</button><span>One strip to a page. Each strip holds every number from 1 to 90 once.</span></div>
    {d.strips.map((st: any) => <section className="tk-page" key={st.n}><h1>{d.title}</h1>
      {st.tickets.map((grid: number[][], i: number) => <div className="tk-ticket" key={i}><table><tbody>{grid.map((row, r) => <tr key={r}>{row.map((n, c) => <td key={c} className={n ? '' : 'blank'}>{n || ''}</td>)}</tr>)}</tbody></table><span>Ticket {st.n}-{i + 1}</span></div>)}
      <p>Powered by Yer Up</p></section>)}
  </div>);
}
