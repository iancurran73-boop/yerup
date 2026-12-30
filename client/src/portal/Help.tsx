// Help: report a problem, and the "Ask Clack" ideas box for new games and features. HelpTab is the customer's side, HelpAdmin is Yer Up's.
import { useCallback, useEffect, useState } from 'react';
import { get, post, patch } from '../api';
import { Mascot } from '../lib/mascots';

const when = (v: string) => new Date(v).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const STATUS: Record<string, string> = { open: 'Sent', 'in progress': 'Being looked at', done: 'Done', closed: 'Closed' };
/* What the customer reads once Yer Up has decided about an idea. */
export const decided = (t: any) => t.decision === 'bespoke' ? `We can build this just for you${t.price ? `, for ${t.price}` : ''}.` : t.decision === 'everyone' ? 'We are adding this for everyone, at no extra cost.' : t.decision === 'extra' ? `We are adding this as a paid extra${t.price ? `, at ${t.price}` : ''}.` : t.decision === 'no' ? 'Not one we will build for now.' : '';

function Thread({ t, mine }: { t: any; mine: boolean }) {
  return (<>
    <p className="hp-body">{t.body}</p>
    {t.notes.map((n: any, i: number) => <div key={i} className={'hp-note' + ((n.who === 'yerup') !== mine ? ' me' : '')}><span className="lab">{n.who === 'yerup' ? 'Yer Up' : mine ? 'You' : 'Customer'} · {when(n.at)}</span><p>{n.body}</p></div>)}
  </>);
}

export function HelpTab({ run }: any) {
  const [rows, setRows] = useState<any[] | null>(null), [issue, setIssue] = useState({ subject: '', body: '' }), [idea, setIdea] = useState({ subject: '', body: '' }), [reply, setReply] = useState<Record<number, string>>({});
  const load = useCallback(async () => setRows((await get('/api/portal/help')).tickets), []);
  useEffect(() => { load(); }, [load]);
  const send = (kind: string, v: any, clear: () => void, done: string) => (e: any) => { e.preventDefault(); run(async () => { await post('/api/portal/help', { kind, ...v }); clear(); await load(); }, done); };
  return (<>
    <div className="head"><div><h1>Help and ideas</h1><p>Tell us when something is not working, or ask Clack for a game or feature you would like. Every one is read by a person.</p></div></div>
    <div className="two">
      <section className="card"><h2>Something not working?</h2>
        <form className="hp-form" onSubmit={send('issue', issue, () => setIssue({ subject: '', body: '' }), 'Sent. We will answer here and by email.')}>
          <label className="lab" htmlFor="hs">In a few words</label><input className="field" id="hs" maxLength={90} value={issue.subject} onChange={(e) => setIssue({ ...issue, subject: e.target.value })} placeholder="The TV screen stopped updating" required />
          <label className="lab" htmlFor="hb">What happened, and what did you expect?</label><textarea className="field" id="hb" rows={5} maxLength={2000} value={issue.body} onChange={(e) => setIssue({ ...issue, body: e.target.value })} placeholder="Which night, which screen, and what you pressed just before." required />
          <button className="btn a">Send to Yer Up</button>
        </form></section>
      <section className="card hp-clack"><div className="hp-clackhead"><Mascot id="clack" pose="idle" label="Clack" /><div><h2>Ask Clack</h2><p className="mut small">Got an idea for a game, a round or a feature? Put it in the box. If we can build it we will say whether it is for everyone, a paid extra, or a one-off made just for you, and what it would cost before anything is built.</p></div></div>
        <form className="hp-form" onSubmit={send('idea', idea, () => setIdea({ subject: '', body: '' }), 'In the box. Clack will get back to you.')}>
          <label className="lab" htmlFor="is">Your idea</label><input className="field" id="is" maxLength={90} value={idea.subject} onChange={(e) => setIdea({ ...idea, subject: e.target.value })} placeholder="Name that smell: a pub snack round" required />
          <label className="lab" htmlFor="ib">How would it work on the night?</label><textarea className="field" id="ib" rows={5} maxLength={2000} value={idea.body} onChange={(e) => setIdea({ ...idea, body: e.target.value })} placeholder="Who plays, what goes on the TV, and how someone wins." required />
          <button className="btn a">Put it in the box</button>
        </form></section>
    </div>
    <section className="card" style={{ marginTop: 18 }}><h2>Yours so far <span className="chip">{rows?.length ?? 0}</span></h2>
      {rows && !rows.length && <p className="empty">Nothing yet.</p>}
      {rows?.map((t) => <details className="hp-row" key={t.id}>
        <summary><span className={'chip ' + (t.kind === 'idea' ? 'hp-idea' : 'hp-issue')}>{t.kind === 'idea' ? 'Idea' : 'Problem'}</span><b>{t.subject}</b><span className="mut small">{STATUS[t.status]} · {when(t.updated)}</span></summary>
        {t.kind === 'idea' && decided(t) && <p className="hp-decided">{decided(t)}</p>}
        <Thread t={t} mine />
        <form className="hp-reply" onSubmit={(e) => { e.preventDefault(); run(async () => { await post(`/api/portal/help/${t.id}/note`, { body: reply[t.id] }); setReply({ ...reply, [t.id]: '' }); await load(); }, 'Reply sent.'); }}>
          <label className="lab" htmlFor={'hr' + t.id}>Add a reply</label><textarea className="field" id={'hr' + t.id} rows={2} maxLength={2000} value={reply[t.id] || ''} onChange={(e) => setReply({ ...reply, [t.id]: e.target.value })} required /><button className="btn k s">Send reply</button></form>
      </details>)}
    </section>
  </>);
}

const DECISION: Record<string, string> = { '': 'Not decided', bespoke: 'Bespoke: build for them, quoted', everyone: 'Add for everyone, free', extra: 'Add as a paid extra', no: 'Not for now' };
export function HelpAdmin({ run }: any) {
  const [d, setD] = useState<any>(null), [show, setShow] = useState('all'), [draft, setDraft] = useState<Record<number, any>>({});
  const load = useCallback(async () => setD(await get('/api/admin/help')), []);
  useEffect(() => { load(); }, [load]);
  if (!d) return null;
  const rows = d.tickets.filter((t: any) => show === 'all' || t.kind === show), waiting = d.tickets.filter((t: any) => t.status === 'open').length;
  const save = (t: any, body: any, done: string) => run(async () => { await patch(`/api/admin/help/${t.id}`, body); setDraft({ ...draft, [t.id]: {} }); await load(); }, done);
  return (<>
    <div className="head"><div><h1>Tickets and ideas</h1><p>{waiting} waiting for a first answer. Problems customers report, and what they have put in the Ask Clack box.</p></div>
      <div className="tools"><div className="seg" role="group" aria-label="Show">{[['all', 'All'], ['issue', 'Problems'], ['idea', 'Ideas']].map(([k, l]) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}</div></div></div>
    {!rows.length && <p className="empty">Nothing here yet.</p>}
    {rows.map((t: any) => { const v = draft[t.id] || {}, set = (x: any) => setDraft({ ...draft, [t.id]: { ...v, ...x } }); return (
      <section className="card hp-admin" key={t.id}>
        <div className="hp-top"><span className={'chip ' + (t.kind === 'idea' ? 'hp-idea' : 'hp-issue')}>{t.kind === 'idea' ? 'Idea' : 'Problem'}</span><h2>{t.subject}</h2><span className="mut small">{t.account.name}{t.account.plan ? ` · ${t.account.plan}` : ''} · {when(t.at)}</span></div>
        <Thread t={t} mine={false} />
        <div className="hp-controls">
          <label className="lab">Where it stands<select className="field" value={t.status} onChange={(e) => save(t, { status: e.target.value }, 'Status saved.')}>{d.statuses.map((s: string) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select></label>
          {t.kind === 'idea' && <><label className="lab">Decision<select className="field" value={t.decision} onChange={(e) => save(t, { decision: e.target.value }, 'Decision saved. The customer can see it.')}>{d.decisions.map((s: string) => <option key={s} value={s}>{DECISION[s]}</option>)}</select></label>
            <label className="lab">Price, if any<input className="field" defaultValue={t.price} maxLength={40} placeholder="£150 one-off, or £3 a month" onBlur={(e) => { if (e.target.value !== t.price) save(t, { price: e.target.value }, 'Price saved.'); }} /></label></>}
        </div>
        {t.kind === 'idea' && decided(t) && <p className="hp-decided">They see: {decided(t)}</p>}
        <form className="hp-reply" onSubmit={(e) => { e.preventDefault(); save(t, { note: v.note, ...(t.status === 'open' ? { status: 'in progress' } : {}) }, 'Reply sent, and emailed to them.'); }}>
          <label className="lab" htmlFor={'ar' + t.id}>Reply to {t.account.name}</label><textarea className="field" id={'ar' + t.id} rows={3} maxLength={2000} value={v.note || ''} onChange={(e) => set({ note: e.target.value })} required /><button className="btn a s">Send reply</button></form>
      </section>); })}
  </>);
}
