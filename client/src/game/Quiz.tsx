// Gameshow mode: the quiz. Three views of the same game: the host's controls, a team's phone, and the pub's TV.
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, post, live, store, ordinal } from '../api';
import { qrSvg } from '../lib/qr';
import '../styles/game.css';

const LETTERS = 'ABCD';
const picUrl = (p: string) => (p.startsWith('/') ? p : `/quiz/${p}`);   // the bank's own drawings live in /quiz; a host's uploads have a full path
export function teamId() {
  let t = store.get('yu_singer');
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(t)) { const b = new Uint8Array(18); crypto.getRandomValues(b); t = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''); store.set('yu_singer', t); }
  return t;
}
/* Seconds left on the open question, counted down on this device from what the server last said. */
function useClock(quiz: any) {
  const until = useRef(0), [secs, setSecs] = useState(0);
  useEffect(() => {
    until.current = Date.now() + (quiz?.left || 0);
    const tick = () => setSecs(Math.max(0, Math.ceil((until.current - Date.now()) / 1000)));
    tick();
    if (!quiz?.left) return;
    const t = setInterval(tick, 250); return () => clearInterval(t);
  }, [quiz?.pos, quiz?.phase, quiz?.left]);
  return secs;
}
const Board = ({ rows, me }: { rows: any[]; me?: string }) => (
  <ol className="gm-board">{rows.map((r, i) => <li key={r.name} className={r.name === me ? 'me' : ''} style={{ ['--i' as any]: i }}><span className="p">{i + 1}</span><b>{r.name}</b><span className="s">{r.score}</span></li>)}</ol>
);
const Answers = ({ rows }: { rows: any[] }) => (
  <ol className="gm-answers">{rows.map((r, i) => <li key={i}><span>{r.text}</span><b>{r.right}{r.by ? `, ${r.by}` : ''}</b></li>)}</ol>
);

/* ---------- the host's controls, in the portal ---------- */
export function QuizDesk({ me, a, run, bare, setTab }: any) {
  const [g, setG] = useState<any>(null);
  const [cats, setCats] = useState<string[]>([]), [rounds, setRounds] = useState(4), [per, setPer] = useState(10), [secs, setSecs] = useState(20), [rest, setRest] = useState(8), [reveal, setReveal] = useState(false);
  const refresh = useCallback(async () => { const r = await get('/api/portal/game'); setG(r); setRest(r.restWeeks); }, []);
  useEffect(() => { refresh(); return live(`/api/p/${a.slug}/events`, refresh); }, [a.slug, refresh]);
  const z = g?.quiz, left = useClock(z);
  if (!g) return <section className="panel" aria-busy="true" />;
  const act = (path: string, body?: any, done?: string) => run(async () => { await post(path, body); await refresh(); }, done);
  if (!g.pro) return (
    <section className="panel"><h2>Gameshow mode</h2>
      <p>Gameshow mode comes with Yer Up Pro at £14.99 a month. Your QR code opens a quiz instead of song requests: teams answer on their phones, the scores keep themselves, and the questions go up on your TV one at a time.</p>
      <p>Pro also brings bingo with animated balls and printed tickets, a prize wheel, a numbers draw, a horse race with commentary and The Last Box, all on the same screen.</p>
      {me.proOn && me.user.owner ? <button className="btn a" onClick={() => setTab('billing')}>See Pro under Plan and billing</button> : <p className="mut">{me.proOn ? 'The account owner can switch to Pro under Plan and billing.' : 'To switch to Pro, email hello@yerup.co.uk.'}</p>}
    </section>
  );
  const total = rounds * per, pool = g.cats.filter((c: any) => cats.includes(c.name)).reduce((n: number, c: any) => n + c.count, 0);
  const label = !z ? '' : z.phase === 'lobby' ? 'Start the quiz' : z.phase === 'question' ? 'Close this question' : z.phase === 'closed' ? (z.pos === z.total - 1 ? 'Finish and show the winner' : (z.pos + 1) % z.per === 0 ? `Show the scores after round ${z.round}` : 'Next question') : z.phase === 'scores' ? `Start round ${z.round + 1}` : z.phase === 'final' ? 'Show the answers' : '';
  return (
    <section className="panel gm-desk">
      {!bare && <div className="head"><div><h2>Gameshow mode</h2><p>{g.gameshow ? 'Your QR code opens the quiz. Song requests are paused.' : 'Your QR code opens song requests, as usual.'}</p></div>
        <div className="seg" role="group" aria-label="What your QR code opens">
          <button aria-pressed={!g.gameshow} onClick={() => act('/api/portal/game/mode', { gameshow: false }, 'Back to presenter mode.')}>Presenter mode</button>
          <button aria-pressed={g.gameshow} onClick={() => act('/api/portal/game/mode', { gameshow: true }, 'Gameshow mode is on.')}>Gameshow mode</button>
        </div>
      </div>}
      {!z && <form className="gm-setup" onSubmit={(e) => { e.preventDefault(); act('/api/portal/game/quiz', { cats, rounds, per, secs, restWeeks: rest, reveal }, 'Quiz ready. Teams can join.'); }}>
        <h3>Set up a quiz</h3>
        <fieldset><legend>Categories, one per round in this order</legend>
          <div className="gm-cats">{g.cats.map((c: any) => <label key={c.name} className={cats.includes(c.name) ? 'on' : ''}><input type="checkbox" checked={cats.includes(c.name)} onChange={(e) => setCats(e.target.checked ? [...cats, c.name] : cats.filter((x) => x !== c.name))} />{c.name} <span className="mut">{c.count}</span></label>)}</div>
        </fieldset>
        <div className="gm-nums">
          <label>Rounds<input className="field" type="number" min={1} max={10} value={rounds} onChange={(e) => setRounds(+e.target.value)} /></label>
          <label>Questions a round<input className="field" type="number" min={3} max={15} value={per} onChange={(e) => setPer(+e.target.value)} /></label>
          <label>Seconds to answer<input className="field" type="number" min={10} max={90} value={secs} onChange={(e) => setSecs(+e.target.value)} /></label>
          <label>Weeks before a question can come back<input className="field" type="number" min={1} max={52} value={rest} onChange={(e) => setRest(+e.target.value)} /></label>
        </div>
        <label className="tick"><input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />Show the right answer after each question. Left off, the answers come at the end.</label>
        <p className="mut small">{total} questions in all{cats.length ? `, from ${pool} in the categories you picked` : ''}. The winner is decided by score, and ties by speed.</p>
        <button className="btn a" disabled={!cats.length}>Set up the quiz</button>
      </form>}
      {!z && <OwnQuestions count={g.own} max={g.ownMax} run={run} refresh={refresh} />}
      {z && <div className="gm-run">
        <p className="gm-where">{z.phase === 'lobby' ? `${z.teams} ${z.teams === 1 ? 'team has' : 'teams have'} joined. Start when the room is ready.` : z.phase === 'final' || z.phase === 'answers' ? 'The quiz is over.' : `Round ${z.round} of ${z.rounds} · question ${(z.pos % z.per) + 1} of ${z.per} · ${z.answered} of ${z.teams} answered`}{z.phase === 'question' && <b className="gm-secs"> {left}s</b>}</p>
        {z.q && <div className="gm-now"><span className="lab">{z.q.cat}</span><h3>{z.q.text}</h3><ol className="gm-opts">{z.q.opts.map((o: string, i: number) => <li key={i} className={i === z.q.right ? 'right' : ''}><span>{LETTERS[i]}</span>{o}</li>)}</ol></div>}
        <div className="gm-btns">
          {label && <button className="btn a" onClick={() => act('/api/portal/game/quiz/next')}>{label}</button>}
          <button className="btn k s" onClick={() => { if (z.phase === 'answers' || z.phase === 'final' || z.phase === 'lobby' || window.confirm?.('End the quiz now? Teams and scores are deleted.') !== false) act('/api/portal/game/quiz/end', {}, 'Quiz ended. Team names and answers are deleted.'); }}>End the quiz</button>
          <a className="btn k s" href={`/${a.slug}/screen`} target="_blank" rel="noopener">Open the TV screen</a>
        </div>
        {z.board?.length > 0 && <><h3>Scores</h3><Board rows={z.board} /></>}
        {z.answers && <><h3>Answers</h3><Answers rows={z.answers} /></>}
      </div>}
    </section>
  );
}

/* ---------- the host's own questions, with pictures ---------- */
function OwnQuestions({ count, max, run, refresh }: any) {
  const [open, setOpen] = useState(false), [rows, setRows] = useState<any[] | null>(null), [qn, setQn] = useState(''), [right, setRight] = useState(''), [w, setW] = useState(['', '', '']), [pic, setPic] = useState(''), [paste, setPaste] = useState(''), [note, setNote] = useState('');
  const load = useCallback(async () => { setRows((await get('/api/portal/game/own')).questions); }, []);
  useEffect(() => { if (open) load(); }, [open, load]);
  const after = async () => { await load(); await refresh(); };
  const choose = (file?: File) => {
    setNote(''); if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { setNote('The picture must be a PNG, JPG or WebP.'); return; }
    if (file.size > 900e3) { setNote('Keep each picture under 900 KB.'); return; }
    const rd = new FileReader(); rd.onload = () => setPic(String(rd.result)); rd.readAsDataURL(file);
  };
  const add = (e: any) => { e.preventDefault(); run(async () => { await post('/api/portal/game/own', { q: qn, a: right, w, pic }); setQn(''); setRight(''); setW(['', '', '']); setPic(''); await after(); }, 'Question added.'); };
  const many = () => run(async () => { const r = await post('/api/portal/game/own/paste', { text: paste }); setPaste(''); setNote(r.skipped.length ? `${r.added} added. Not read: ${r.skipped.map((x: any) => `line ${x.line} (${x.why})`).join('; ')}` : `${r.added} added.`); await after(); });
  return (
    <details className="gm-own" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary><b>Your own questions</b> <span className="mut">{count} of {max}</span></summary>
      <p className="mut small">Add your own rounds, with a picture if you like: a local landmark, a baby photo of the bar staff, a close-up of a pub snack. Only your quizzes can use them. Tick “Your own questions” above to put them in a quiz. Use pictures you have the right to show.</p>
      <form className="gm-ownform" onSubmit={add}>
        <label>Question<input className="field" value={qn} maxLength={220} onChange={(e) => setQn(e.target.value)} placeholder="Which bridge is this?" required /></label>
        <label>Right answer<input className="field" value={right} maxLength={90} onChange={(e) => setRight(e.target.value)} required /></label>
        <div className="gm-nums">{w.map((x, i) => <label key={i}>Wrong answer {i + 1}<input className="field" value={x} maxLength={90} onChange={(e) => setW(w.map((y, j) => (j === i ? e.target.value : y)))} required /></label>)}</div>
        <div className="gm-btns"><label className="btn k s gm-file">{pic ? 'Change the picture' : 'Add a picture'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} /></label>
          {pic && <><img className="gm-ownpic" src={pic} alt="The picture for this question" /><button type="button" className="btn k s" onClick={() => setPic('')}>Remove</button></>}
          <button className="btn a">Add the question</button></div>
      </form>
      <label className="gm-paste">Or paste many at once, one a line: question | right answer | wrong | wrong | wrong
        <textarea className="field" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'What year did the pub open? | 1894 | 1902 | 1877 | 1921'} /></label>
      <div className="gm-btns"><button type="button" className="btn k s" disabled={!paste.trim()} onClick={many}>Add the pasted questions</button></div>
      {note && <p className="gm-err" role="status">{note}</p>}
      {rows && rows.length > 0 && <ol className="gm-ownlist">{rows.map((r) => <li key={r.id}>{r.pic && <img src={r.pic} alt="" />}<span><b>{r.q}</b><br />{r.a} <span className="mut">· not {r.w.join(', ')}</span></span>
        <button type="button" className="btn k s" onClick={() => run(async () => { await post(`/api/portal/game/own/${r.id}/delete`); await after(); }, 'Question removed.')}>Remove</button></li>)}</ol>}
    </details>);
}

/* ---------- a team's phone ---------- */
export function QuizPlay({ slug, page }: { slug: string; page: any }) {
  const base = `/api/p/${encodeURIComponent(slug)}`, head = { 'x-singer': teamId() };
  const [d, setD] = useState<any>(null), [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [picked, setPicked] = useState<number | null>(null);
  const refresh = useCallback(async () => { try { setD(await get(base + '/quiz', head)); } catch { /* keep what is on screen */ } }, [base]);
  useEffect(() => { refresh(); return live(base + '/events', refresh); }, [base, refresh]);
  const z = d?.quiz, me = d?.me, left = useClock(z);
  useEffect(() => { setPicked(null); }, [z?.pos]);
  useEffect(() => { document.title = `${page.name}: quiz`; }, [page.name]);
  const go = async (fn: () => Promise<any>) => { setBusy(true); setErr(''); try { await fn(); await refresh(); } catch (e: any) { setErr(e.message || 'That did not work. Try again.'); } setBusy(false); };
  const mine = me?.picked ?? picked;
  return (
    <div className="gm gm-phone" style={{ ['--acc' as any]: page.colour }}>
      <header><b>{page.name}</b><span>Quiz night{me ? ` · ${me.name}` : ''}</span></header>
      <main aria-live="polite">
        {!d && <p className="gm-wait" aria-busy="true">Loading the quiz.</p>}
        {d && !z && <div className="gm-card"><h1>No quiz yet</h1><p>Keep this page open. It changes by itself when the host sets one up.</p></div>}
        {z && !me && (z.phase === 'final' || z.phase === 'answers' ? <div className="gm-card"><h1>The quiz has finished</h1></div> :
          <form className="gm-card" onSubmit={(e) => { e.preventDefault(); go(() => post(base + '/quiz/join', { name }, head)); }}>
            <h1>Join the quiz</h1><p>One phone per team. Pick a name the host can read out.</p>
            <label htmlFor="team">Team name</label><input id="team" className="gm-in" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Quizzy Rascals" autoComplete="off" />
            <button className="gm-go" disabled={busy || !name.trim()}>Join</button>
          </form>)}
        {z && me && z.phase === 'lobby' && <div className="gm-card"><h1>You are in</h1><p>{z.teams} {z.teams === 1 ? 'team' : 'teams'} so far. The first question appears here when the host starts.</p></div>}
        {z && me && z.q && <div className="gm-q" key={z.pos}>
          <p className="gm-lab">Round {z.q.round} · {z.q.cat} · question {z.q.n} of {z.per}</p>
          {z.q.pic && <img className="gm-pic" src={picUrl(z.q.pic)} alt="Picture clue" />}
          <h1>{z.q.text}</h1>
          {z.phase === 'question' && <div className="gm-bar" aria-hidden="true"><i style={{ animationDuration: `${z.left}ms` }} /></div>}
          <div className="gm-pick">{z.q.opts.map((o: string, i: number) => (
            <button key={i} disabled={busy || mine != null || z.phase !== 'question'} className={[mine === i ? 'mine' : '', z.q.right === i ? 'right' : '', z.q.right != null && mine === i && z.q.right !== i ? 'wrong' : ''].join(' ')}
              onClick={() => { setPicked(i); go(() => post(base + '/quiz/answer', { pos: z.pos, choice: i }, head)); }}><span>{LETTERS[i]}</span>{o}</button>))}</div>
          <p className="gm-note">{z.phase === 'question' ? (mine != null ? 'Locked in. Wait for the next question.' : `${left} seconds left`) : mine == null ? 'Time is up. No answer from your team.' : me.ok === true ? 'Time is up. You got it right.' : me.ok === false ? 'Time is up. Not this time.' : 'Time is up. Answers come at the end.'}</p>
        </div>}
        {z && me && z.board && <div className="gm-card"><h1>{z.phase === 'scores' ? `After round ${z.round}` : 'Final scores'}</h1>{me.place && <p className="gm-place">Your team is <b>{ordinal(me.place)}</b> with <b>{me.score}</b> {me.score === 1 ? 'point' : 'points'}.</p>}<Board rows={z.board} me={me.name} /></div>}
        {z && z.answers && <div className="gm-card"><h1>The answers</h1><Answers rows={z.answers} /></div>}
        {err && <p className="gm-err" role="alert">{err}</p>}
      </main>
      <footer>Powered by Yer Up</footer>
    </div>
  );
}

/* ---------- the pub's TV ---------- */
export function QuizScreen({ slug, d }: { slug: string; d: any }) {
  const base = `/api/p/${encodeURIComponent(slug)}`;
  const [g, setG] = useState<any>(null), [page, setPage] = useState(0);
  const refresh = useCallback(async () => { try { setG(await get(base + '/quiz')); } catch { /* keep the last screen up */ } }, [base]);
  useEffect(() => { refresh(); return live(base + '/events', refresh); }, [base, refresh]);
  const z = g?.quiz, left = useClock(z), shown = d.url.replace(/^https?:\/\//, '');
  useEffect(() => { if (z?.phase !== 'answers') return; const t = setInterval(() => setPage((p) => p + 1), 12000); return () => clearInterval(t); }, [z?.phase]);
  useEffect(() => { document.title = `${d.name}: quiz`; }, [d.name]);
  const round = z?.answers ? (page % z.rounds) + 1 : 0;
  return (
    <div className="gm gm-tv" style={{ ['--acc' as any]: d.colour }}>
      <header><b>{d.name}</b><span>{z && z.pos >= 0 && z.phase !== 'final' && z.phase !== 'answers' ? `Round ${z.round} of ${z.rounds}` : 'Quiz night'}</span></header>
      {(!z || z.phase === 'lobby') && <main className="gm-lobby">
        <div><p className="gm-lab">{z ? 'Scan to join' : 'Quiz coming up'}</p><h1>{z ? 'Get your team in' : 'Quiz night'}</h1><p className="gm-sub">{z ? `${z.teams} ${z.teams === 1 ? 'team' : 'teams'} in so far. One phone per team.` : 'The host is setting up. Have your phone ready.'}</p></div>
        <div className="gm-code"><div dangerouslySetInnerHTML={{ __html: qrSvg(d.url) }} /><code>{shown}</code></div>
      </main>}
      {z && z.q && <main className="gm-stage" key={z.pos}>
        <p className="gm-lab">{z.q.cat} · question {z.q.n} of {z.per}</p>
        <div className="gm-ask">{z.q.pic && <img className="gm-pic" src={picUrl(z.q.pic)} alt="Picture clue" />}<h1>{z.q.text}</h1></div>
        <ol className="gm-opts">{z.q.opts.map((o: string, i: number) => <li key={i} className={z.q.right === i ? 'right' : z.q.right != null ? 'dim' : ''} style={{ ['--i' as any]: i }}><span>{LETTERS[i]}</span>{o}</li>)}</ol>
        <div className="gm-foot">
          {z.phase === 'question' ? <div className="gm-ring" role="timer" aria-label={`${left} seconds left`}><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" /><circle className="go" cx="50" cy="50" r="44" style={{ animationDuration: `${z.left}ms` }} /></svg><b>{left}</b></div> : <p className="gm-up">Time is up</p>}
          <p className="gm-count"><b>{z.answered}</b> of {z.teams} answered</p>
        </div>
      </main>}
      {z && z.board && !z.answers && <main className="gm-scores" key={z.phase + z.pos}>
        <p className="gm-lab">{z.phase === 'final' ? 'Final scores' : `After round ${z.round}`}</p>
        {z.phase === 'final' && z.board[0] && <h1 className="gm-win">{z.board[0].name} <span>win with {z.board[0].score}</span></h1>}
        <Board rows={z.board.slice(0, 8)} />
      </main>}
      {z && z.answers && <main className="gm-scores" key={'a' + round}>
        <p className="gm-lab">The answers · round {round} of {z.rounds}</p>
        <Answers rows={z.answers.filter((x: any) => x.round === round)} />
      </main>}
      <footer><span>Powered by Yer Up</span><code>{shown}</code></footer>
    </div>
  );
}
