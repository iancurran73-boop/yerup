// The races, run from the desk: choose who runs and in what weather, see who has picked what, then send them off on the TV. Or string several together as a race night.
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, post, live, ordinal } from '../api';
import { HORSES } from '../race/horses';
import { champion, KINDS, SKIES, ONE, FEWEST, MOST, each, list, type Card, type Kind, type Sky } from '../race/rules';

const none = () => HORSES.map(() => '');
const QUICK = ['£10', '£20', '£50', '£100'];
const Dot = ({ k }: { k: number }) => <i className="rdot" style={{ background: HORSES[k].colour, color: HORSES[k].on }}>{k + 1}</i>;
const Choice = ({ id, label, of, value, onChange, disabled }: any) => <div><label className="lab" htmlFor={id}>{label}</label><select className="field" id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>{Object.entries(of).map(([k, v]) => <option key={k} value={k}>{v as string}</option>)}</select></div>;

export default function RaceDesk({ st, say }: any) {
  const [r, setR] = useState<any>(null), [names, setNames] = useState<string[]>(none), [prize, setPrize] = useState(''), [cause, setCause] = useState(''), [title, setTitle] = useState(''), [busy, setBusy] = useState(false), [sure, setSure] = useState(false), [plan, setPlan] = useState(false);
  const [how, setHow] = useState<{ kind: Kind; sky: Sky; jumps: boolean }>({ kind: 'horses', sky: 'day', jumps: false });
  const loaded = useRef(false), typing = useRef(false);
  const take = useCallback((x: any) => { setR(x); if (!typing.current) { setNames(x.backers); if (!loaded.current || x.stage !== 'closed') { setPrize(x.prize); setCause(x.cause); setTitle(x.title); setHow({ kind: x.kind, sky: x.sky, jumps: x.jumps }); } } loaded.current = true; }, []);
  const load = useCallback(() => get('/api/portal/race').then(take).catch(() => {}), [take]);
  useEffect(() => { load(); return live('/api/portal/events', load); }, [load]);
  // look again the moment the TV shows the winner
  useEffect(() => { if (r?.stage !== 'running') return; const t = setTimeout(load, r.left + 250); return () => clearTimeout(t); }, [r, load]);
  const go = async (what: string, body: any = {}, done?: string) => { setBusy(true); setSure(false); typing.current = false; let ok = true; try { take(await post('/api/portal/race/' + what, body)); if (done) say(done); } catch (e: any) { ok = false; say(e.message); } setBusy(false); return ok; };
  const card = { backers: names, prize, cause, title };
  const keep = async (part: any = {}) => { typing.current = false; if (r?.stage !== 'lineup') return; try { take(await post('/api/portal/race/names', { ...card, ...part })); } catch (e: any) { say(e.message); } };
  const field = (set: (v: string) => void) => ({ onFocus: () => { typing.current = true; }, onBlur: () => keep(), onChange: (e: any) => set(e.target.value) });
  const change = (part: any) => { setHow((h) => ({ ...h, ...part })); keep(part); };
  if (!r) return null;
  const horse = (k: number) => r.names[k] || HORSES[k].name, night = r.night;
  const lineup = r.stage === 'lineup', running = r.stage === 'running', done = r.stage === 'done', board = r.stage === 'board', locked = running || done || board, inIt = r.all.flat().length;
  const [a] = r.order || [0], on: string[] = done ? r.all[a] : [], cut = r.share ? each(r.prize, on.length) : '';
  const nextUp = night && !night.over ? night.races[night.ran + 1] : null, isFinal = night && night.ran + 1 === night.races.length - 1;
  const place = (i: number) => { const k = r.order[i], who = r.all[k]; return `${horse(k)}${who.length ? ` (${list(who, 5)})` : ''}`; };
  return (
    <>
      <div className="head"><div><h2>{night ? night.name : 'Horse race'}</h2><p>{night ? `Race ${night.race} of ${night.of}${title ? `: ${title}` : ''}.` : 'Eight runners, about a minute, and any of them can win. It plays on your TV.'}</p></div>
        {!night && !plan && !running && <button className="btn k" disabled={busy || !st.ok} onClick={() => setPlan(true)}>Plan a race night</button>}
        {night && !running && <button className="btn l" disabled={busy} onClick={() => (night.over || sure ? go('night/end', {}, 'Race night over.') : setSure(true))}>{sure && !night.over ? 'Yes, end it and clear the points' : 'End the race night'}</button>}</div>
      {plan && !night && <Planner offer={r.offer} busy={busy} close={() => setPlan(false)} start={async (n: any) => { if (await go('night', { ...n, cause }, 'Race 1 is on your TV.')) setPlan(false); }} />}
      {running && <div className="banner plain" role="status"><span>They're off! Names are locked. The result shows here when the race is over.</span>{sure ? <span className="row"><button className="btn k s" disabled={busy} onClick={() => go('close', {}, 'Race stopped. It has no winner.')}>Yes, stop it with no winner</button><button className="btn l s" onClick={() => setSure(false)}>Let it run</button></span> : <button className="btn l s" onClick={() => setSure(true)}>Stop the race</button>}</div>}
      {done && <section className="card" style={{ marginBottom: 18 }} role="status">
        <h2>{horse(a)} won</h2>
        <p style={{ fontSize: 18 }}>{on.length ? <><b>{list(on, 12)}</b> had number {a + 1}{r.prize ? on.length === 1 ? <> and wins <b>{r.prize}</b></> : cut ? <> and share <b>{r.prize}</b>, which is <b>{cut} each</b></> : <> and {r.share ? 'share' : 'each win'} <b>{r.prize}</b></> : ''}.</> : <>Nobody had number {a + 1}.</>}</p>
        <p className="mut">Second: {place(1)}. Third: {place(2)}.</p>
        <div className="row">{night ? <><button className="btn a" disabled={busy} onClick={() => go('night/board', {}, night.over ? 'The champion is on your TV.' : 'The leaderboard is on your TV.')}>{night.over ? 'Crown the champion' : 'Show the leaderboard'}</button>{nextUp && <button className="btn l" disabled={busy} onClick={() => go('night/next', {}, 'The next race is on your TV.')}>Skip to the next race</button>}</>
          : <><button className="btn a" disabled={busy} onClick={() => go('open', { ...how, prize, cause, title })}>New race, new players</button><button className="btn l" disabled={busy} onClick={() => go('open', { ...how, prize, cause, title, keep: true })}>Race again, same players</button><button className="btn l" disabled={busy} onClick={() => go('close', {}, 'Off the TV.')}>Take it off the TV</button></>}</div>
      </section>}
      {night && (board || r.stage === 'closed') && <section className="card" style={{ marginBottom: 18 }}>
        <h2>{night.over ? champion(night.board) : isFinal ? 'Next, the final' : 'Next race'}</h2>
        {nextUp ? <><p>{nextUp.title}. {KINDS[nextUp.kind as Kind]}, {SKIES[nextUp.sky as Sky].toLowerCase()}{nextUp.jumps ? ', with jumps' : ''}.{isFinal ? ' Points count double.' : ''}</p><div className="row"><button className="btn a" disabled={busy || !st.ok} onClick={() => go('night/next', {}, 'The runners are on your TV.')}>Show the runners</button></div></> : <p className="mut">End the race night when you have given out the prize. The names are cleared then.</p>}
      </section>}
      <div className="two">
        <section className="card">
          <h2>{lineup ? `Who has which ${ONE[how.kind]}?` : 'The runners'} {lineup && <span className="chip">{inIt} {inIt === 1 ? 'person' : 'people'} in</span>}</h2>
          {lineup && <p className="mut small">Any number of people can be on the same one. Put commas between names you type.{r.phones ? ' Picks from phones show underneath.' : ''}</p>}
          <div className="runners">{HORSES.map((_, k) => { const from = r.crowd.filter((c: any) => c.horse === k); return <div key={k}><label><Dot k={k} /><span>{r.stage === 'closed' ? `Number ${k + 1}` : horse(k)}</span><input className="field" aria-label={`Who has number ${k + 1}`} placeholder={lineup ? 'Dave, Priya' : ''} maxLength={400} disabled={!lineup} value={names[k] || ''} {...field((v) => setNames((n) => n.map((x, i) => (i === k ? v : x))))} /></label>
            {from.length > 0 && <p className="picks">{from.map((c: any) => <span className="chip" key={c.id}>{c.name}{lineup && <button aria-label={`Take ${c.name} off number ${k + 1}`} disabled={busy} onClick={() => go('drop', { id: c.id })}>×</button>}</span>)}</p>}</div>; })}</div>
          {lineup && <div className="row"><button className="btn l s" disabled={busy} onClick={() => go('redraw', {}, 'New names drawn.')}>Draw new runners' names</button><span className="mut small">Eight at random from the bank.</span></div>}
          {lineup && <div className="row"><button className="btn a" disabled={busy || !st.ok} onClick={() => go('start', card, 'Under starter\'s orders.')}>Start the race</button><button className="btn l" disabled={busy} onClick={() => go('close', {}, 'Off the TV.')}>Take it off the TV</button></div>}
          {r.stage === 'closed' && !night && <><p className="mut">Put the runners on the TV first. People then pick on their phones, or tell you and you type them in.</p><div className="row"><button className="btn a" disabled={busy || !st.ok} onClick={() => go('open', { ...how, prize, cause, title }, 'The runners are on your TV.')}>Show the runners</button></div></>}
        </section>
        <div style={{ display: 'grid', gap: 18 }}>
          {night && <section className="card"><h2>Leaderboard</h2>{night.board.length ? <ol className="rboard">{night.board.map((b: any, i: number) => <li key={b.name}><span className="mut">{ordinal(i + 1)}</span><b>{b.name}</b><span>{b.points} {b.points === 1 ? 'point' : 'points'}</span></li>)}</ol> : <p className="mut">Nobody has points yet.</p>}<p className="small mut">Everyone on the winner gets 5 points, second 3 and third 1. The final counts double.</p></section>}
          <section className="card">
            <h2>The race</h2>
            <Choice id="rk" label="Who is running" of={KINDS} value={how.kind} disabled={locked} onChange={(kind: Kind) => change({ kind })} />
            <Choice id="rs" label="Weather" of={SKIES} value={how.sky} disabled={locked} onChange={(sky: Sky) => change({ sky })} />
            <label className="tick"><input type="checkbox" checked={how.jumps} disabled={locked} onChange={(e) => change({ jumps: e.target.checked })} /> {how.kind === 'grannies' ? 'Ramps to fly over' : 'Fences to jump'}</label>
            <label className="tick"><input type="checkbox" checked={r.phones} disabled={!lineup} onChange={(e) => keep({ phones: e.target.checked })} /> People can pick on their own phones</label><p className="small">Only when it's free to enter. If people pay, untick this and type the names in yourself.</p>
            <div><label className="lab" htmlFor="rt">Name of the race</label><input className="field" id="rt" maxLength={32} placeholder="The Dog and Duck Stakes" disabled={locked} value={title} {...field(setTitle)} /></div>
          </section>
          <section className="card">
            <h2>Prize</h2>
            <div><label className="lab" htmlFor="rp">Prize money for this race</label><div className="row" style={{ marginBottom: 8 }} role="group" aria-label="Set the prize">{QUICK.map((v) => <button key={v} className={'btn s ' + (prize === v ? 'k' : 'l')} aria-pressed={prize === v} disabled={locked} onClick={() => { setPrize(v); keep({ prize: v }); }}>{v}</button>)}</div><input className="field" id="rp" maxLength={16} placeholder="Or type an amount" disabled={locked} value={prize} {...field(setPrize)} /></div>
            <div><span className="lab" id="rsh">If several people have the winner</span><div className="seg" role="group" aria-labelledby="rsh"><button aria-pressed={r.share} disabled={!lineup} onClick={() => keep({ share: true })}>They share it</button><button aria-pressed={!r.share} disabled={!lineup} onClick={() => keep({ share: false })}>They get one each</button></div></div>
            <div><label className="lab" htmlFor="rc">Good cause, if you are raising money</label><input className="field" id="rc" maxLength={40} placeholder="The local hospice" disabled={locked} value={cause} {...field(setCause)} /></div>
            <p className="small mut">{night ? 'Each race in the night has its own prize.' : 'Set it before each race. After a race it stays as it was until you change it.'}</p>
            <p className="small mut">For the commentary and crowd, tap Sound on once on the TV screen page itself. The commentator calls the runners by number.</p>
          </section>
          {r.past.length > 0 && <section className="card"><h2>Recent winners</h2><div className="row">{r.past.map((w: any, i: number) => <span className="chip" key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Dot k={w.horse} />{w.name}{w.prize ? `, ${w.prize}` : ''}</span>)}</div></section>}
          <section className="card">
            <h2>If people pay to pick a runner</h2>
            <p className="mut">Yer Up doesn't take or hold any money. You collect the stakes and pay the winner yourself, so the gambling rules are yours to follow.</p>
            <p className="mut">The simplest way is a charity race night, where everything after reasonable costs goes to the good cause. If the winner takes the pot instead, pubs have strict limits, including on stakes and on taking a cut. Adults only either way. The Gambling Commission says neither can be run remotely, so if people pay, take their picks in person and turn off picking on phones.</p>
            <p className="small"><a href="https://www.gamblingcommission.gov.uk/public-and-players/guide/page/fundraising-with-bingo-casino-poker-or-race-nights" target="_blank" rel="noopener">Gambling Commission: race nights</a><br /><a href="https://www.gamblingcommission.gov.uk/licensees-and-businesses/guide/page/exempt-gaming-in-pubs" target="_blank" rel="noopener">Gambling Commission: gaming in pubs</a></p>
          </section>
        </div>
      </div>
    </>
  );
}

/* A race night, planned before it starts: a handful of races, each with its own name, runners, weather and prize. The last one is the final. */
const blank = (i: number): Card => ({ title: `Race ${i + 1}`, kind: 'horses', sky: 'day', jumps: false, prize: '' });
function Planner({ offer, busy, start, close }: { offer: Card[]; busy: boolean; start: (n: { name: string; races: Card[] }) => void; close: () => void }) {
  const [name, setName] = useState('Race night'), [races, setRaces] = useState<Card[]>(() => offer || []);
  const set = (i: number, part: Partial<Card>) => setRaces((x) => x.map((c, k) => (k === i ? { ...c, ...part } : c)));
  // more races go in before the final, which stays last
  const size = (n: number) => setRaces((x) => (n > x.length ? [...x.slice(0, -1), blank(x.length - 1), x[x.length - 1]] : [...x.slice(0, -2), x[x.length - 1]]));
  return <section className="card" style={{ marginBottom: 18 }}>
    <h2>Plan a race night</h2>
    <p className="mut">Everyone on the first three home gets points, the leaderboard goes on the TV between races, and the final counts double.</p>
    <div><label className="lab" htmlFor="nn">Name of the night</label><input className="field" id="nn" maxLength={32} value={name} onChange={(e) => setName(e.target.value)} /></div>
    <ol className="rplan">{races.map((c, i) => <li key={i}><h3>{i === races.length - 1 ? 'The final' : `Race ${i + 1}`}</h3>
      <div><label className="lab" htmlFor={`n${i}t`}>Name</label><input className="field" id={`n${i}t`} maxLength={32} value={c.title} onChange={(e) => set(i, { title: e.target.value })} /></div>
      <Choice id={`n${i}k`} label="Who is running" of={KINDS} value={c.kind} onChange={(kind: Kind) => set(i, { kind })} />
      <Choice id={`n${i}s`} label="Weather" of={SKIES} value={c.sky} onChange={(sky: Sky) => set(i, { sky })} />
      <div><label className="lab" htmlFor={`n${i}p`}>Prize</label><input className="field" id={`n${i}p`} maxLength={16} placeholder="20" value={c.prize} onChange={(e) => set(i, { prize: e.target.value })} /></div>
      <label className="tick"><input type="checkbox" checked={c.jumps} onChange={(e) => set(i, { jumps: e.target.checked })} /> {c.kind === 'grannies' ? 'Ramps' : 'Fences'}</label></li>)}</ol>
    <div className="row"><button className="btn l s" disabled={races.length >= MOST} onClick={() => size(races.length + 1)}>Add a race</button><button className="btn l s" disabled={races.length <= FEWEST} onClick={() => size(races.length - 1)}>Take one out</button></div>
    <div className="row"><button className="btn a" disabled={busy} onClick={() => start({ name, races })}>Start the race night</button><button className="btn l" onClick={close}>Not now</button></div>
  </section>;
}
