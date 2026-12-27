// Platform admin: every account, billing standing, activity, and the design studio for a pub's own look.
import { HelpAdmin } from '../portal/Help';
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, post, patch } from '../api';
import '../styles/desk.css';
import { Ranked } from '../portal/Portal';

const num = (n: number) => Number(n || 0).toLocaleString('en-GB');
/* The most asked-for songs and artists across every account, with no names. */
function TopSongs() {
  const [d, setD] = useState<any>(null), [span, setSpan] = useState('week');
  useEffect(() => { get('/api/admin/trends').then(setD).catch(() => {}); }, []);
  const songs: any[] = d?.top[span] || [], artists: any[] = d?.artists[span] || [], venues = d?.venues[span] || 0;
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <div><h2 style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-.01em' }}>Most asked for, across every account</h2><p className="mut small">From finished nights at {venues} account{venues === 1 ? '' : 's'}. Titles and counts only.</p></div>
        <div className="seg" role="group" aria-label="Period">{[['week', '7 days'], ['month', '30 days'], ['year', '12 months']].map(([k, label]) => <button key={k} aria-pressed={span === k} onClick={() => setSpan(k)}>{label}</button>)}</div>
      </div>
      <div className="two" style={{ marginBottom: 18 }}>
        <section className="card"><h2>Top ten songs</h2>{songs.length ? <Ranked rows={songs.map((r) => ({ name: r.title, sub: r.artist, asks: r.asks }))} /> : <p className="empty">No finished nights in this period yet.</p>}</section>
        <section className="card"><h2>Top ten artists</h2>{artists.length ? <Ranked rows={artists.map((r) => ({ name: r.artist, sub: r.songs > 1 ? `${r.songs} different songs` : '', asks: r.asks }))} /> : <p className="empty">No artists named in this period yet.</p>}</section>
      </div>
    </>
  );
}
const CHIP: Record<string, string> = { trial: 'warn', active: 'ok', pastdue: 'bad', off: 'bad', suspended: 'off', cancelled: 'off', pending: 'warn', ended: 'bad' };
const when = (d: string) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const DEFAULT = { ground: '#FF7A5C', ink: '#000000', panel: '#15130F', panelInk: '#FFFDF6', card: '#FFFDF6', display: 'Inter Tight', body: 'Inter Tight', radius: 26, sign: 'flaps', pattern: 'none', caps: false, tagline: '', logo: '' };

export default function Admin() {
  const [data, setData] = useState<any>(null), [activity, setActivity] = useState<any>(null), [tab, setTab] = useState('accounts'), [studio, setStudio] = useState<number | null>(null), [toast, setToast] = useState('');
  const [adding, setAdding] = useState(false), [nu, setNu] = useState<any>({ kind: 'pub', name: '', email: '', town: '', days: '30', notify: true, plan: '' });
  const timer = useRef<any>();
  const say = (m: string) => { setToast(m); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(''), 3400); };
  const reload = useCallback(async () => {
    try { setData(await get('/api/admin/accounts')); setActivity(await get('/api/admin/activity')); }
    catch (e: any) { if (e.status === 401 || e.status === 403) location.href = '/login'; }
  }, []);
  useEffect(() => { reload(); const t = setInterval(reload, 30000); return () => clearInterval(t); }, [reload]);
  const run = async (fn: () => Promise<any>, done?: string) => { try { await fn(); if (done) say(done); await reload(); } catch (e: any) { say(e.message); } };
  if (!data) return null;
  const acc: any[] = data.accounts, open = acc.filter((a) => a.tonight).length, paying = acc.filter((a) => a.status === 'active' || a.status === 'pastdue').length;
  const picked = acc.find((a) => a.id === studio);

  return (
    <div className="app">
      <nav className="nav" aria-label="Platform admin">
        <div className="brand"><i aria-hidden="true">Y</i><span>Yer Up<small>Platform admin</small></span></div>
        <ul>{[['accounts', 'Accounts'], ['activity', 'Activity'], ['help', 'Tickets and ideas']].map(([id, label]) => <li key={id}><button aria-current={tab === id && !picked ? 'page' : undefined} onClick={() => { setTab(id); setStudio(null); reload(); }}><span>{label}</span></button></li>)}</ul>
        <div className="foot"><a href="/">Marketing site</a><button style={{ textDecoration: 'underline', textAlign: 'left' }} onClick={async () => { await post('/api/auth/signout'); location.href = '/'; }}>Sign out</button></div>
      </nav>
      <main className="main">
        {!data.billingOn && <div className="banner warn">Stripe is not connected on this copy. New accounts start a free month with no card, and nothing is charged.</div>}
        {picked ? <Studio a={picked} fonts={data.fonts} run={run} say={say} close={() => setStudio(null)} /> : tab === 'help' ? <HelpAdmin run={run} /> : tab === 'accounts' ? (
          <>
            <div className="head"><div><h1>Accounts</h1><p>Every presenter and pub on Yer Up.</p></div><div className="tools"><button className="btn a" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add an account'}</button></div></div>
            {activity?.orders?.some((o: any) => !o.sent_at) && <div className="banner warn">{activity.orders.filter((o: any) => !o.sent_at).length} beer mat order{activity.orders.filter((o: any) => !o.sent_at).length === 1 ? ' is' : 's are'} waiting to be printed. See Activity.</div>}
            {adding && (
              <section className="card"><h2>Add an account</h2>
                <p className="mut">Sets up a presenter or pub with free access and no card. They sign in at /login with the email address you give here.</p>
                <form className="form2" onSubmit={async (e) => { e.preventDefault(); try { const r = await post('/api/admin/accounts', { ...nu, days: Number(nu.days) }); say(r.emailed ? `Added. ${nu.email} has been emailed how to sign in.` : `Added. Tell them to sign in at /login with ${nu.email}.`); setNu({ ...nu, name: '', email: '', town: '' }); setAdding(false); await reload(); } catch (err: any) { say(err.message); } }}>
                  <div className="full"><span className="lab" id="nk">Kind of account</span><div className="pick" role="group" aria-labelledby="nk"><button type="button" aria-pressed={nu.kind === 'pub'} onClick={() => setNu({ ...nu, kind: 'pub' })}>Pub or bar<span>The code stays with the venue</span></button><button type="button" aria-pressed={nu.kind === 'presenter'} onClick={() => setNu({ ...nu, kind: 'presenter' })}>Presenter or DJ<span>The code goes from pub to pub</span></button></div></div>
                  <div><label className="lab" htmlFor="nn">{nu.kind === 'pub' ? 'Name of the pub' : 'Name of the show'}</label><input className="field" id="nn" required minLength={2} maxLength={40} value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} /></div>
                  <div><label className="lab" htmlFor="ne">Their email address</label><input className="field" id="ne" type="email" required value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} /></div>
                  <div><label className="lab" htmlFor="nt">Town</label><input className="field" id="nt" maxLength={30} value={nu.town} onChange={(e) => setNu({ ...nu, town: e.target.value })} /></div>
                  <div><label className="lab" htmlFor="nd">Free access for</label><select className="field" id="nd" value={nu.days} onChange={(e) => setNu({ ...nu, days: e.target.value })}><option value="30">30 days</option><option value="90">90 days</option><option value="365">1 year</option><option value="0">No end date</option></select></div>
                  <div><label className="lab" htmlFor="np">Plan</label><select className="field" id="np" value={nu.plan} onChange={(e) => setNu({ ...nu, plan: e.target.value })}><option value="">Standard: karaoke and requests</option><option value="pro">Pro: adds quiz, bingo, wheel and draw</option><option value="venues">Venues Pro: Pro for up to three sites</option><option value="care">Care home: the games, £4.99</option></select></div>
                  <label className="tick full"><input type="checkbox" checked={nu.notify} onChange={(e) => setNu({ ...nu, notify: e.target.checked })} />Email them how to sign in</label>
                  <div className="full"><button className="btn k" type="submit">Add the account</button></div>
                </form>
              </section>
            )}
            <div className="stats4">
              <div className="card"><b>{acc.length}</b><span className="mut">accounts</span></div><div className="card"><b>{open}</b><span className="mut">open right now</span></div>
              <div className="card"><b>{paying}</b><span className="mut">paying</span></div><div className="card"><b>£{num(data.yearly)}</b><span className="mut">a year at current subscribers</span></div>
            </div>
            <section className="card"><div className="scroll"><table>
              <thead><tr><th>Account</th><th>Status</th><th>Plan</th><th>Billing</th><th>Tonight</th><th>Songs</th><th>Requests, 30 days</th><th>Actions</th></tr></thead>
              <tbody>{acc.map((a) => (
                <tr key={a.id}>
                  <td><div style={{ display: 'flex', gap: 2, alignItems: 'flex-start', minWidth: 170 }}><span className="dot" style={{ background: a.branded ? a.theme.ground : a.colour, flexShrink: 0, marginTop: 4 }} aria-hidden="true" /><div><b>{a.name}</b><div className="mut small">{a.kind === 'pub' ? 'Pub' : 'Presenter'}{a.town ? ', ' + a.town : ''} · /{a.slug}</div><div className="mut small">{a.emails}</div></div></div></td>
                  <td><span className={'chip ' + CHIP[a.standing.key]}>{a.standing.label}</span>{a.status === 'trial' && !a.hasCard && <div className="mut small">{a.trial_ends_at ? 'until ' + new Date(a.trial_ends_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'no end date'}</div>}{a.kind === 'pub' && (a.branded ? <div className="mut small">Branded</div> : a.branding_paid_at ? <div className="small"><b>Branding paid, design needed</b></div> : null)}</td>
                  <td><select className="field" style={{ minWidth: 168 }} aria-label={`Plan for ${a.name}`} value={a.plan || (a.pro ? 'pro' : '')} onChange={(e) => { const v = e.target.value; run(() => patch(`/api/admin/accounts/${a.id}`, { plan: v }), `${a.name} is on ${v === 'venues' ? 'Venues Pro' : v === 'pro' ? 'Pro' : v === 'care' ? 'the care home plan' : 'the standard plan'}.`); }}><option value="">Standard, £4.99</option><option value="pro">Pro, £14.99</option><option value="venues">Venues Pro, £24.99</option><option value="care">Care home, £4.99</option></select><div className="mut small">{a.pro ? 'Quiz, bingo, wheel and draw on' : 'Karaoke and requests'}</div>{a.pro_billed ? <div className="mut small">Paid by card</div> : ['pro', 'venues'].includes(a.plan) && a.hasCard ? <div className="small"><b>Set by hand, not billed as Pro.</b></div> : null}</td>
                  <td>{a.billing_interval === 'yearly' ? 'Yearly' : 'Monthly'}<div className="mut small">{a.hasCard ? 'Card on file' : 'No card'}</div></td>
                  <td>{a.tonight || <span className="mut">Closed</span>}</td><td>{num(a.songs)}</td><td>{num(a.req30)}</td>
                  <td><div className="row">
                    {a.status === 'suspended' ? <button className="btn k s" onClick={() => run(() => patch(`/api/admin/accounts/${a.id}`, { status: 'active' }), `${a.name} is active.`)}>Reactivate</button> : <button className="btn l s" onClick={() => run(() => patch(`/api/admin/accounts/${a.id}`, { status: 'suspended' }), `${a.name} suspended. Their singer page is off.`)}>Suspend</button>}
                    <button className="btn l s" onClick={() => run(() => patch(`/api/admin/accounts/${a.id}`, { extendDays: 30 }), `${a.name} has 30 more free days.`)}>+30 free days</button>
                    {a.status === 'trial' && !a.hasCard && a.trial_ends_at && <button className="btn l s" onClick={() => run(() => patch(`/api/admin/accounts/${a.id}`, { noEnd: true }), `${a.name} has free access with no end date.`)}>No end date</button>}
                    <button className="btn l s" onClick={async () => { await post(`/api/admin/act/${a.id}`); location.href = '/portal'; }}>Open portal</button>
                    <button className="btn l s" onClick={async () => { try { const r = await post(`/api/admin/accounts/${a.id}/link`); window.prompt(`One-use sign-in link for ${r.email}. It lasts 20 minutes. Copy it and send it to them:`, r.link); } catch (e: any) { window.alert(e.message); } }}>Sign-in link</button>
                    {a.kind === 'pub' && <button className="btn l s" onClick={() => setStudio(a.id)}>Their look</button>}
                    <a className="btn l s" href={`/${a.slug}`} target="_blank" rel="noopener">Singer page</a>
                  </div></td>
                </tr>))}
                {!acc.length && <tr><td colSpan={8} className="mut">No accounts yet.</td></tr>}
              </tbody></table></div></section>
          </>
        ) : (
          <>
            <div className="head"><div><h1>Activity</h1><p>Orders to send, recent nights, and everything done from this admin. Singer names are never kept.</p></div></div>
            <section className="card"><h2>Beer mat orders</h2><div className="scroll"><table><thead><tr><th>Ordered</th><th>Account</th><th>Order</th><th>Deliver to</th><th>Status</th><th></th></tr></thead><tbody>
              {activity?.orders?.map((o: any) => <tr key={o.id}><td>{when(o.created_at)}</td><td>{o.name}<div className="mut small">/{o.slug}</div></td><td>{num(o.qty)} beer mats<div className="mut small">£{Number(o.amount).toFixed(2)} paid</div></td><td style={{ minWidth: 200 }}>{o.ship_name}<div className="mut small">{o.ship_address || 'No address collected'}</div></td>
                <td><span className={'chip ' + (o.sent_at ? 'ok' : 'warn')}>{o.sent_at ? 'Sent ' + when(o.sent_at) : 'To print'}</span></td>
                <td><div className="row"><button className="btn l s" onClick={async () => { await post(`/api/admin/act/${o.account_id}`); location.href = '/portal'; }}>Open their portal</button><button className="btn k s" onClick={() => run(() => patch(`/api/admin/orders/${o.id}`, { sent: !o.sent_at }), o.sent_at ? 'Marked as not sent.' : 'Marked as sent.')}>{o.sent_at ? 'Not sent after all' : 'Mark as sent'}</button></div></td></tr>)}
              {!activity?.orders?.length && <tr><td colSpan={6} className="mut">No orders yet.</td></tr>}</tbody></table></div>
              <p className="small mut">For the artwork, open their portal, go to QR code, choose Beer mats, then Print and save as PDF.</p></section>
            <TopSongs />
            <div className="two">
              <section className="card"><h2>Nights</h2><div className="scroll"><table><thead><tr><th>Account</th><th>Opened</th><th>Requests</th><th>Accepted</th><th>Declined</th></tr></thead><tbody>
                {activity?.nights.map((n: any) => <tr key={n.id}><td><span className="dot" style={{ background: n.colour }} aria-hidden="true" />{n.name}<div className="mut small" style={{ marginLeft: 22 }}>{n.venue}</div></td><td>{when(n.opened_at)}{!n.ended_at && <div className="small"><span className="chip ok">Open</span></div>}</td><td>{n.total}</td><td>{n.accepted}</td><td>{n.declined}</td></tr>)}
                {!activity?.nights.length && <tr><td colSpan={5} className="mut">No nights yet.</td></tr>}</tbody></table></div></section>
              <section className="card"><h2>Admin log</h2><div className="scroll"><table><thead><tr><th>When</th><th>What</th><th>Account</th></tr></thead><tbody>
                {activity?.log.map((l: any, i: number) => <tr key={i}><td>{when(l.created_at)}</td><td><b>{l.action}</b>{l.detail && <div className="mut small">{l.detail}</div>}</td><td>{l.name}</td></tr>)}
                {!activity?.log.length && <tr><td colSpan={3} className="mut">Nothing yet.</td></tr>}</tbody></table></div></section>
            </div>
          </>
        )}
      </main>
      <div className={'toast' + (toast ? ' show' : '')} role="status" aria-live="polite">{toast}</div>
    </div>
  );
}

/* The design studio: one pub's own look. Every value is checked again on the server before it is saved. */
function Studio({ a, fonts, run, say, close }: any) {
  const [t, setT] = useState<any>({ ...DEFAULT, ...a.theme });
  const set = (k: string, v: any) => setT({ ...t, [k]: v });
  const weak = [['Text on the background', t.ink, t.ground], ['Sign text on the sign', t.panelInk, t.panel], ['Text in the fields', t.ink, t.card]].filter(([, x, y]) => contrast(x, y) < 4.5);
  useEffect(() => {
    const link = document.createElement('link'); link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?' + fonts.map((f: string) => 'family=' + f.replace(/ /g, '+') + ':wght@500;800').join('&') + '&display=swap';
    document.head.appendChild(link); return () => link.remove();
  }, [fonts]);
  const logo = (file?: File) => { if (!file) return; const rd = new FileReader(); rd.onload = () => run(() => post(`/api/admin/accounts/${a.id}/logo`, { dataUrl: rd.result }), 'Logo saved.'); rd.readAsDataURL(file); };
  const colour = (k: string, label: string) => <div><label className="lab" htmlFor={'c-' + k}>{label}</label><div className="row"><input className="swatch" id={'c-' + k} type="color" value={t[k]} onChange={(e) => set(k, e.target.value)} /><code>{t[k]}</code></div></div>;
  return (
    <>
      <div className="head"><div><h1>{a.name}: their look</h1><p>A singer page designed for this pub alone. £100 once. “Powered by Yer Up” stays at the foot.</p></div>
        <div className="tools"><button className="btn a" onClick={() => run(() => patch(`/api/admin/accounts/${a.id}`, { theme: t }), 'Look saved.')}>Save the look</button><a className="btn l" href={`/${a.slug}`} target="_blank" rel="noopener">Open their page</a><button className="btn l" onClick={close}>Back to accounts</button></div></div>
      <div className="two">
        <section className="card"><h2>Design</h2>
          <div className="form2">{colour('ground', 'Background')}{colour('ink', 'Text')}{colour('panel', 'Sign')}{colour('panelInk', 'Sign text')}{colour('card', 'Fields')}
            <div><label className="lab" htmlFor="rd">Corners: {t.radius}</label><input id="rd" type="range" min={0} max={32} value={t.radius} onChange={(e) => set('radius', Number(e.target.value))} style={{ width: '100%' }} /></div>
            <div><label className="lab" htmlFor="fd">Heading typeface</label><select className="field" id="fd" value={t.display} onChange={(e) => set('display', e.target.value)}>{fonts.map((f: string) => <option key={f}>{f}</option>)}</select></div>
            <div><label className="lab" htmlFor="fb">Text typeface</label><select className="field" id="fb" value={t.body} onChange={(e) => set('body', e.target.value)}>{fonts.map((f: string) => <option key={f}>{f}</option>)}</select></div>
            <div><label className="lab" htmlFor="sg">Place-in-list sign</label><select className="field" id="sg" value={t.sign} onChange={(e) => set('sign', e.target.value)}><option value="flaps">Flap board</option><option value="plain">Big plain figures</option><option value="neon">Neon outline</option></select></div>
            <div><label className="lab" htmlFor="pt">Background texture</label><select className="field" id="pt" value={t.pattern} onChange={(e) => set('pattern', e.target.value)}><option value="none">None</option><option value="dots">Dots</option><option value="stripes">Stripes</option><option value="glow">Glow from the top</option></select></div>
            <div className="full"><label className="lab" htmlFor="tg">Line under the pub's name</label><input className="field" id="tg" maxLength={60} value={t.tagline} onChange={(e) => set('tagline', e.target.value)} placeholder="Karaoke every Friday from 8" /></div>
            <label className="tick full"><input type="checkbox" checked={t.caps} onChange={(e) => set('caps', e.target.checked)} />Headings in capitals</label>
            <div className="full"><label className="lab" htmlFor="lg">Logo (PNG, JPG, WebP or SVG, under 600 KB)</label><input className="field" id="lg" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => logo(e.target.files?.[0])} /></div>
          </div>
          <div>
            <div className="set"><div><b>Branding fee paid</b><span className="mut small">{a.branding_paid_at ? `Recorded ${when(a.branding_paid_at)}.` : 'Set by Stripe when they pay, or tick it here if they paid another way.'}</span></div><button className="switch" role="switch" aria-checked={!!a.branding_paid_at} aria-label="Branding fee paid" onClick={() => run(() => patch(`/api/admin/accounts/${a.id}`, { brandingPaid: !a.branding_paid_at }))}><i /></button></div>
            <div className="set"><div><b>Branded page live</b><span className="mut small">Singers see this look in place of the standard one.</span></div><button className="switch" role="switch" aria-checked={a.branded} aria-label="Branded page live" onClick={() => run(() => patch(`/api/admin/accounts/${a.id}`, { branded: !a.branded, theme: t }), a.branded ? 'Back to the standard look.' : 'Their own look is live.')}><i /></button></div>
          </div>
        </section>
        <section className="card"><h2>Preview</h2>
          <div className="preview" style={{ background: t.ground, color: t.ink, fontFamily: `'${t.body}', system-ui, sans-serif` }}>
            {a.theme?.logo && <img src={a.theme.logo} alt="" style={{ maxHeight: 56, maxWidth: '60%', objectFit: 'contain', alignSelf: 'flex-start' }} />}
            <span style={{ fontSize: 13, fontWeight: 600 }}>Song requests</span>
            <b style={{ fontFamily: `'${t.display}', system-ui, sans-serif`, fontSize: 34, lineHeight: 1, fontWeight: 800, letterSpacing: t.caps ? 0 : '-.03em', textTransform: t.caps ? 'uppercase' : 'none' }}>{a.name}</b>
            {t.tagline && <span style={{ fontWeight: 500 }}>{t.tagline}</span>}
            <div className="pv-sign" style={{ background: t.panel, color: t.panelInk, borderRadius: t.radius }}>
              <span style={{ fontSize: 12, opacity: 0.8 }}>Your place in the list</span>
              <span style={{ display: 'flex', gap: t.sign === 'plain' ? 0 : 6 }}>{'NEXT'.split('').map((c, i) => <span key={i} style={{ fontFamily: `'${t.display}', system-ui, sans-serif`, fontWeight: 800, fontSize: 40, width: t.sign === 'plain' ? 'auto' : 46, height: t.sign === 'plain' ? 'auto' : 58, display: 'grid', placeItems: 'center', borderRadius: 6, background: t.sign === 'flaps' ? 'rgba(255,255,255,.1)' : 'none', border: t.sign === 'neon' ? `2px solid ${t.panelInk}` : 'none', color: t.panelInk, textShadow: t.sign === 'neon' ? `0 0 14px ${t.panelInk}99` : 'none' }}>{c}</span>)}</span>
              <b style={{ fontFamily: `'${t.display}', system-ui, sans-serif` }}>Sweet Caroline</b>
            </div>
            <span style={{ background: t.card, color: t.ink, borderRadius: t.radius * 0.55, padding: '12px 14px', fontSize: 14 }}>Valerie</span>
            <span style={{ background: t.ink, color: t.ground, borderRadius: 99, padding: '12px 18px', fontWeight: 700, textAlign: 'center' }}>Send to the DJ</span>
          </div>
          {weak.map(([what, x, y]) => <p key={what} className="banner warn" role="status" style={{ marginTop: 12 }}>{what} is hard to read: contrast {contrast(x, y).toFixed(1)} to 1, and it needs 4.5 or more.</p>)}
          <p className="small mut">The preview shows the main pieces. Save, then open their page to see the whole thing on a phone.</p>
        </section>
      </div>
    </>
  );
}

/* WCAG contrast ratio between two #rrggbb colours */
function contrast(a: string, b: string) {
  const lum = (h: string) => {
    const v = [1, 3, 5].map((i) => parseInt((h || '#000000').slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
