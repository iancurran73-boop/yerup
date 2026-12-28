// The horse race, run from the desk: fill in who has which horse, then send them off on the TV.
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, post, live } from '../api';
import { HORSES } from '../race/horses';

const none = () => HORSES.map(() => '');
const QUICK = ['£10', '£20', '£50', '£100'];
const Dot = ({ k }: { k: number }) => <i className="rdot" style={{ background: HORSES[k].colour, color: HORSES[k].on }}>{k + 1}</i>;

export default function RaceDesk({ st, say }: any) {
  const [r, setR] = useState<any>(null), [names, setNames] = useState<string[]>(none), [prize, setPrize] = useState(''), [cause, setCause] = useState(''), [busy, setBusy] = useState(false), [sure, setSure] = useState(false);
  const loaded = useRef(false), typing = useRef(false);
  const take = useCallback((x: any) => { setR(x); if (!typing.current) { setNames(x.backers); if (!loaded.current || x.stage !== 'closed') { setPrize(x.prize); setCause(x.cause); } } loaded.current = true; }, []);
  const load = useCallback(() => get('/api/portal/race').then(take).catch(() => {}), [take]);
  useEffect(() => { load(); return live('/api/portal/events', load); }, [load]);
  // look again the moment the TV shows the winner
  useEffect(() => { if (r?.stage !== 'running') return; const t = setTimeout(load, r.left + 250); return () => clearTimeout(t); }, [r, load]);
  const go = async (what: string, body: any = {}, done?: string) => { setBusy(true); setSure(false); typing.current = false; try { take(await post('/api/portal/race/' + what, body)); if (done) say(done); } catch (e: any) { say(e.message); } setBusy(false); };
  const card = { backers: names, prize, cause };
  const keep = async (amount?: any) => { typing.current = false; if (r?.stage !== 'lineup') return; try { take(await post('/api/portal/race/names', typeof amount === 'string' ? { ...card, prize: amount } : card)); } catch (e: any) { say(e.message); } };
  const field = (set: (v: string) => void) => ({ onFocus: () => { typing.current = true; }, onBlur: () => keep(), onChange: (e: any) => set(e.target.value) });
  if (!r) return null;
  const horse = (k: number) => r.names[k] || HORSES[k].name;
  const lineup = r.stage === 'lineup', running = r.stage === 'running', done = r.stage === 'done', taken = names.filter((n) => n.trim()).length;
  return (
    <>
      <div className="head"><div><h2>Horse race</h2><p>Eight horses, about 45 seconds, and any of them can win. It plays on your TV.</p></div></div>
      {running && <div className="banner plain" role="status"><span>They're off! Names are locked. The result shows here when the race is over.</span>{sure ? <span className="row"><button className="btn k s" disabled={busy} onClick={() => go('close', {}, 'Race stopped. It has no winner.')}>Yes, stop it with no winner</button><button className="btn l s" onClick={() => setSure(false)}>Let it run</button></span> : <button className="btn l s" onClick={() => setSure(true)}>Stop the race</button>}</div>}
      {done && <section className="card" style={{ marginBottom: 18 }} role="status">
        <h2>{horse(r.order[0])} won</h2>
        <p style={{ fontSize: 18 }}>{r.backers[r.order[0]] ? <><b>{r.backers[r.order[0]]}</b> had number {r.order[0] + 1}{r.prize ? <> and wins <b>{r.prize}</b></> : ''}.</> : <>Nobody had number {r.order[0] + 1}.</>}</p>
        <p className="mut">Second: {horse(r.order[1])}{r.backers[r.order[1]] ? `, ${r.backers[r.order[1]]}` : ''}. Third: {horse(r.order[2])}{r.backers[r.order[2]] ? `, ${r.backers[r.order[2]]}` : ''}.</p>
        <div className="row"><button className="btn a" disabled={busy} onClick={() => go('open', { prize, cause })}>New race, new players</button><button className="btn l" disabled={busy} onClick={() => go('open', { prize, cause, keep: true })}>Race again, same players</button><button className="btn l" disabled={busy} onClick={() => go('close', {}, 'Off the TV.')}>Take it off the TV</button></div>
      </section>}
      <div className="two">
        <section className="card">
          <h2>{lineup ? 'Who has which horse?' : 'The runners'} {lineup && <span className="chip">{taken} of 8 taken</span>}</h2>
          <div className="runners">{HORSES.map((_, k) => <label key={k}><Dot k={k} /><span>{r.stage === 'closed' ? `Horse ${k + 1}` : horse(k)}</span><input className="field" aria-label={`Who has number ${k + 1}`} placeholder={lineup ? 'Name' : ''} maxLength={24} disabled={!lineup} value={names[k] || ''} {...field((v) => setNames((n) => n.map((x, i) => (i === k ? v : x))))} /></label>)}</div>
          {lineup && <div className="row"><button className="btn l s" disabled={busy} onClick={() => go('redraw', {}, 'New horse names drawn.')}>Draw new horse names</button><span className="mut small">Eight at random from the bank.</span></div>}
          {lineup && <div className="row"><button className="btn a" disabled={busy || !st.ok} onClick={() => go('start', card, 'Under starter\'s orders.')}>Start the race</button><button className="btn l" disabled={busy} onClick={() => go('close', {}, 'Off the TV.')}>Take it off the TV</button></div>}
          {r.stage === 'closed' && <><p className="mut">Put the runners on the TV first, then fill in names as people pick.</p><div className="row"><button className="btn a" disabled={busy || !st.ok} onClick={() => go('open', { prize, cause }, 'The runners are on your TV.')}>Show the runners</button></div></>}
        </section>
        <div style={{ display: 'grid', gap: 18 }}>
          <section className="card">
            <h2>Prize</h2>
            <div><label className="lab" htmlFor="rp">Prize money for this race</label><div className="row" style={{ marginBottom: 8 }} role="group" aria-label="Set the prize">{QUICK.map((v) => <button key={v} className={'btn s ' + (prize === v ? 'k' : 'l')} aria-pressed={prize === v} disabled={running || done} onClick={() => { setPrize(v); keep(v); }}>{v}</button>)}</div><input className="field" id="rp" maxLength={16} placeholder="Or type an amount" disabled={running || done} value={prize} {...field(setPrize)} /></div>
            <div><label className="lab" htmlFor="rc">Good cause, if you are raising money</label><input className="field" id="rc" maxLength={40} placeholder="The local hospice" disabled={running || done} value={cause} {...field(setCause)} /></div>
            <p className="small mut">Set it before each race. After a race it stays as it was until you change it.</p>
            <p className="small mut">For the hoofs and crowd, tap Sound on once on the TV screen page itself. The commentary is written on the screen, and calls the horses by number.</p>
          </section>
          {r.past.length > 0 && <section className="card"><h2>Recent winners</h2><div className="row">{r.past.map((w: any, i: number) => <span className="chip" key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Dot k={w.horse} />{w.name}{w.prize ? `, ${w.prize}` : ''}</span>)}</div></section>}
          <section className="card">
            <h2>If people pay to pick a horse</h2>
            <p className="mut">Yer Up doesn't take or hold any money. You collect the stakes and pay the winner yourself, so the gambling rules are yours to follow.</p>
            <p className="mut">The simplest way is a charity race night, where everything after reasonable costs goes to the good cause. If the winner takes the pot instead, pubs have strict limits, including on stakes and on taking a cut. Adults only either way.</p>
            <p className="small"><a href="https://www.gamblingcommission.gov.uk/public-and-players/guide/page/fundraising-with-bingo-casino-poker-or-race-nights" target="_blank" rel="noopener">Gambling Commission: race nights</a><br /><a href="https://www.gamblingcommission.gov.uk/licensees-and-businesses/guide/page/exempt-gaming-in-pubs" target="_blank" rel="noopener">Gambling Commission: gaming in pubs</a></p>
          </section>
        </div>
      </div>
    </>
  );
}
