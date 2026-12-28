// The box game, run from the desk: type a prize for every box, then open the ones the player calls out.
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, post, live } from '../api';
import { FEWEST, MOST, ideas } from '../boxes/rules';

const OFFERS = ['A drink of your choice', 'Two drinks', 'A round for your table', 'Next slot on the mic', 'A pizza to share'];
const plural = (n: number) => `${n} ${n === 1 ? 'box' : 'boxes'}`;

export default function BoxDesk({ st, say }: any) {
  const [s, setS] = useState<any>(null), [f, setF] = useState<any>(null), [player, setPlayer] = useState(''), [pick, setPick] = useState<number | null>(null), [offer, setOffer] = useState(''), [busy, setBusy] = useState(false), [sure, setSure] = useState(false), [undo, setUndo] = useState<string[] | null>(null);
  const typing = useRef(false), dirty = useRef(false);
  const take = useCallback((x: any) => { setS({ ...x, got: Date.now() }); if (!typing.current && !dirty.current) setF(x.setup); }, []);
  const load = useCallback(() => get('/api/portal/boxes').then(take).catch(() => {}), [take]);
  useEffect(() => { load(); return live('/api/portal/events', load); }, [load]);
  const g = s?.game;
  // look again when the TV has shown what is in the box, and when it is ready for the next one
  useEffect(() => { const next = g?.hidden || g?.wait; if (!next) return; const t = setTimeout(load, next + 150); return () => clearTimeout(t); }, [s, load]);
  const go = async (what: string, body: any = {}, done?: string) => { setBusy(true); setSure(false); typing.current = false; try { const x = await post('/api/portal/boxes/' + what, body); if (what === 'setup' || what === 'start') dirty.current = false; take(x); setPick(null); if (done) say(done); } catch (e: any) { say(e.message); load(); } setBusy(false); };
  // saved a moment after the last change, so nothing typed is lost
  const later = useRef<any>(null), latest = useRef<any>(null); latest.current = f;
  const change = (part: any) => { dirty.current = true; setF((x: any) => ({ ...x, ...part })); clearTimeout(later.current); later.current = setTimeout(async () => { const sent = latest.current; try { await post('/api/portal/boxes/setup', sent); if (latest.current === sent) dirty.current = false; } catch (e: any) { say(e.message); } }, 700); };
  useEffect(() => () => { clearTimeout(later.current); if (dirty.current) post('/api/portal/boxes/setup', latest.current).catch(() => {}); }, []);
  if (!s || !f) return null;
  const n = f.prizes.length, empty = f.prizes.filter((p: string) => !p.trim()).length;
  const size = (to: number) => { const k = Math.min(MOST, Math.max(FEWEST, to)); change({ prizes: Array.from({ length: k }, (_, i) => f.prizes[i] || '') }); };
  const set = (i: number, v: string) => change({ prizes: f.prizes.map((p: string, k: number) => (k === i ? v : p)) });
  const move = (i: number, by: number) => { const p = [...f.prizes]; [p[i], p[i + by]] = [p[i + by], p[i]]; change({ prizes: p }); };
  const fill = () => { const left = ideas(MOST).filter((x) => !f.prizes.includes(x)), every = ideas(n); setUndo(f.prizes); change({ prizes: f.prizes.map((p: string, i: number) => { if (p.trim()) return p; const k = left.indexOf(every[i]); return left.splice(k >= 0 ? k : 0, 1)[0]; }) }); };
  const begin = () => { clearTimeout(later.current); go('start', { ...f, player }, 'The boxes are shuffled and on your TV.'); };

  if (g) {
    const wait = !!g.wait, shown = (b: number) => g.shown.find((x: any) => x.box === b), who = g.player || 'The player', over = g.stage === 'over', gone = new Set(g.shown.map((x: any) => x.prize));
    const calls = g.stage === 'pick' || g.stage === 'open', lastBox = g.prizes.findIndex((_: string, i: number) => i !== g.mine && !g.opened.includes(i));
    return (
      <>
        <div className="head"><div><h2>{s.setup.title}</h2><p>{g.player ? `${g.player} is playing.` : 'A game is on.'} {plural(g.prizes.length)}.</p></div></div>
        <div className="two">
          <section className="card" role="status">
            {g.stage === 'pick' && <><h2>Which box does {g.player || 'the player'} want to keep?</h2><p className="mut">It stays shut until the end.</p></>}
            {g.stage === 'open' && <><h2>{g.hidden ? `Opening box ${g.box + 1}` : g.toGo ? `${plural(g.toGo)} to open` : 'Which box next?'}</h2><p className="mut">Tap the number {g.player || 'the player'} calls out.</p></>}
            {g.stage === 'offer' && !g.offer && <><h2>{g.hidden ? `Opening box ${g.box + 1}` : 'Time for an offer'}</h2><p className="mut">{plural(g.others + 1)} still shut, counting {g.player ? `${g.player}'s` : 'their'} own. Type what {s.setup.caller} will give {g.player || 'the player'} to stop now.</p>
              <input className="field" aria-label="The offer" maxLength={60} placeholder="A round for your table" value={offer} onChange={(e) => setOffer(e.target.value)} />
              <div className="row" role="group" aria-label="Ideas for an offer">{OFFERS.map((v) => <button key={v} className="btn l s" onClick={() => setOffer(v)}>{v}</button>)}</div>
              <div className="row"><button className="btn a" disabled={busy || wait || !offer.trim()} onClick={() => { go('offer', { offer }); setOffer(''); }}>Ring the bell and make the offer</button><button className="btn l" disabled={busy || wait} onClick={() => go('on')}>No offer this time</button></div></>}
            {g.stage === 'offer' && g.offer && <><h2>On offer: {g.offer}</h2><p className="mut">What does {g.player || 'the player'} say?</p><div className="row"><button className="btn a" disabled={busy || wait} onClick={() => go('take')}>They take it</button><button className="btn k" disabled={busy || wait} onClick={() => go('on')}>They play on</button></div></>}
            {g.stage === 'final' && <><h2>{g.hidden ? `Opening box ${g.box + 1}` : 'Two boxes left'}</h2><p className="mut">{who} has box {g.mine + 1}. The other is box {lastBox + 1}.{s.setup.swap ? ' Keep it, or swap?' : ''}</p><div className="row"><button className="btn a" disabled={busy || wait} onClick={() => go('last', { swap: false })}>{s.setup.swap ? `Keep and open box ${g.mine + 1}` : `Open box ${g.mine + 1}`}</button>{s.setup.swap && <button className="btn k" disabled={busy || wait} onClick={() => go('last', { swap: true })}>Swap and open box {lastBox + 1}</button>}</div></>}
            {over && <>{g.won ? <><h2>{who} won: {g.won}</h2><p className="mut">{g.by === 'offer' ? `They took the offer from ${s.setup.caller}.` : g.swapped ? `They swapped and opened box ${g.mine + 1}.` : `It was in their own box, number ${g.mine + 1}.`}{g.inside && g.by === 'offer' ? ` Their box had: ${g.prizes[g.inside[g.mine]]}.` : ''}</p></> : <h2>Opening the last box</h2>}
              <div className="row">{!g.bare && <button className="btn a" disabled={busy || wait} onClick={() => go('reveal')}>Show what was in their box</button>}<button className={'btn ' + (g.bare ? 'a' : 'l')} disabled={busy || wait} onClick={() => { setPlayer(''); go('close', {}, 'Off the TV. Your prizes are saved.'); }}>{g.bare ? 'Finish' : 'Take it off the TV'}</button></div></>}
            {!over && <div className="boxpad" role="group" aria-label="The boxes">{g.prizes.map((_: string, i: number) => { const open = g.opened.includes(i), own = i === g.mine; return <button key={i} aria-pressed={pick === i} className={own ? 'own' : open ? 'open' : ''} disabled={busy || wait || open || own || !calls} onClick={() => setPick(pick === i ? null : i)} aria-label={`Box ${i + 1}${own ? ', the player\'s own' : open ? `, opened${shown(i) ? `: ${g.prizes[shown(i).prize]}` : ''}` : ''}`}>{i + 1}</button>; })}</div>}
            {calls && <div className="row"><button className="btn a" disabled={busy || wait || pick === null} onClick={() => go(g.stage === 'pick' ? 'mine' : 'open', { box: pick })}>{pick === null ? 'Tap a box number' : g.stage === 'pick' ? `Keep box ${pick + 1}` : `Open box ${pick + 1}`}</button></div>}
            {!over && <div className="row" style={{ marginTop: 6 }}>{sure ? <><button className="btn k s" disabled={busy} onClick={() => go('close', {}, 'Game stopped. Your prizes are saved.')}>Yes, stop with no winner</button><button className="btn l s" onClick={() => setSure(false)}>Keep playing</button></> : <button className="btn l s" onClick={() => setSure(true)}>Stop the game</button>}</div>}
          </section>
          <section className="card">
            <h2>{over && g.bare && g.inside ? 'What was in every box' : 'Prizes still in play'}</h2>
            {g.inside ? <ul className="boxleft">{g.prizes.map((_: string, i: number) => <li key={i} className={i === g.mine ? 'on' : ''}><b>{i + 1}</b><span>{g.prizes[g.inside[i]]}</span></li>)}</ul>
              : <ul className="boxleft">{g.prizes.map((p: string, i: number) => <li key={i} className={gone.has(i) ? 'gone' : ''}><span>{p}{gone.has(i) && <span className="sr"> (gone)</span>}</span></li>)}</ul>}
            <p className="small mut">You can't see what's in a box until it opens on the TV. Nobody can.</p>
          </section>
        </div>
      </>
    );
  }
  return (
    <>
      <div className="head"><div><h2>The Last Box</h2><p>One player, one box to keep, and a prize you've typed into every one. It plays on your TV.</p></div></div>
      <div className="two">
        <section className="card">
          <h2>What's in the boxes?</h2>
          <div className="row"><button className="btn l s" aria-label="One box fewer" disabled={n <= FEWEST} onClick={() => size(n - 1)}>−</button><b aria-live="polite">{plural(n)}</b><button className="btn l s" aria-label="One box more" disabled={n >= MOST} onClick={() => size(n + 1)}>+</button>{[10, 16, 22].map((k) => <button key={k} className={'btn s ' + (n === k ? 'k' : 'l')} aria-pressed={n === k} onClick={() => size(k)}>{k}</button>)}</div>
          <p className="mut small">Put the worst prize first and the best last, so the crowd groans at the right moments. The boxes are shuffled when you start.</p>
          <ol className="boxprizes">{f.prizes.map((p: string, i: number) => <li key={i}><span>{i === 0 ? 'Worst' : i === n - 1 ? 'Best' : i + 1}</span><input className="field" aria-label={`Prize ${i + 1}`} maxLength={40} value={p} onFocus={() => { typing.current = true; }} onBlur={() => { typing.current = false; }} onChange={(e) => set(i, e.target.value)} /><button className="btn l s" aria-label={`Move prize ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button><button className="btn l s" aria-label={`Move prize ${i + 1} down`} disabled={i === n - 1} onClick={() => move(i, 1)}>↓</button></li>)}</ol>
          <div className="row"><button className="btn l s" disabled={!empty} onClick={fill}>Fill the empty ones with ideas</button>{undo ? <button className="btn l s" onClick={() => { change({ prizes: undo }); setUndo(null); }}>Undo</button> : empty < n && <button className="btn l s" onClick={() => { setUndo(f.prizes); change({ prizes: f.prizes.map(() => '') }); }}>Clear them all</button>}</div>
        </section>
        <div style={{ display: 'grid', gap: 18 }}>
          <section className="card">
            <h2>Start a game</h2>
            <div><label className="lab" htmlFor="bp">Who's playing?</label><input className="field" id="bp" maxLength={24} placeholder="Name" value={player} onChange={(e) => setPlayer(e.target.value)} /></div>
            {empty > 0 && <p className="mut small">{empty === 1 ? '1 prize is' : `${empty} prizes are`} still empty.</p>}
            <div className="row"><button className="btn a" disabled={busy || !st.ok || empty > 0} onClick={begin}>Shuffle the boxes and start</button></div>
            <p className="small mut">For the voice, the bell and the crowd, tap Sound on once on the TV screen page itself.</p>
          </section>
          <section className="card">
            <h2>How it plays</h2>
            <div><label className="lab" htmlFor="bt">Name of the game</label><input className="field" id="bt" maxLength={28} value={f.title} onChange={(e) => change({ title: e.target.value })} /></div>
            <label className="boxtick"><input type="checkbox" checked={f.offers} onChange={(e) => change({ offers: e.target.checked })} /> Make offers between rounds</label>
            {f.offers && <><div><label className="lab" htmlFor="bc">Who makes the offers?</label><input className="field" id="bc" maxLength={24} value={f.caller} onChange={(e) => change({ caller: e.target.value })} /></div>
              <div className="boxtwo"><div><label className="lab" htmlFor="b1">Boxes before the first offer</label><select className="field" id="b1" value={f.first} onChange={(e) => change({ first: +e.target.value })}>{Array.from({ length: 10 }, (_, i) => <option key={i}>{i + 1}</option>)}</select></div><div><label className="lab" htmlFor="b2">Then between offers</label><select className="field" id="b2" value={f.then} onChange={(e) => change({ then: +e.target.value })}>{Array.from({ length: 10 }, (_, i) => <option key={i}>{i + 1}</option>)}</select></div></div></>}
            <label className="boxtick"><input type="checkbox" checked={f.swap} onChange={(e) => change({ swap: e.target.checked })} /> Let them swap boxes at the end</label>
          </section>
          <section className="card">
            <h2>Keep it free to play</h2>
            <p className="mut">Winning a prize by luck can count as gaming even when the prize isn't cash. Don't charge to enter, and pick your player fairly. If you want to charge, or you're not sure, ask your council's licensing team first.</p>
            <p className="small"><a href="https://www.gamblingcommission.gov.uk/licensees-and-businesses/guide/page/exempt-gaming-in-pubs" target="_blank" rel="noopener">Gambling Commission: gaming in pubs</a></p>
          </section>
        </div>
      </div>
    </>
  );
}
