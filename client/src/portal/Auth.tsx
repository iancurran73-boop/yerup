// Sign in by emailed link, and sign up. No passwords anywhere.
import { useEffect, useState } from 'react';
import { post } from '../api';
import '../styles/desk.css';
import { Mascot } from '../lib/mascots';

export default function Auth({ mode }: { mode: 'login' | 'signup' }) {
  const [email, setEmail] = useState(''), [name, setName] = useState(''), [town, setTown] = useState(''), [host, setHost] = useState('');
  const [kind, setKind] = useState<'presenter' | 'pub'>(new URLSearchParams(location.search).get('kind') === 'pub' ? 'pub' : 'presenter');
  const wantsPro = new URLSearchParams(location.search).get('plan') === 'pro';
  const [sent, setSent] = useState<any>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(!!new URLSearchParams(location.search).get('expired')), [arriving, setArriving] = useState(location.hash.startsWith('#t='));
  // Arriving from the emailed link: the token after the # is swapped for a sign-in, once.
  useEffect(() => {
    const finish = () => {
      if (!location.hash.startsWith('#t=')) return;
      const token = location.hash.slice(3); history.replaceState(null, '', location.pathname + location.search); setArriving(true);
      post('/api/auth/complete', { token }).then((r) => { location.replace(r.to || '/portal'); }).catch(() => { setArriving(false); setSent(null); setExpired(true); });
    };
    finish(); window.addEventListener('hashchange', finish); return () => window.removeEventListener('hashchange', finish);
  }, []);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { setSent(await post(mode === 'login' ? '/api/auth/request' : '/api/signup', { email, name, town, host, kind, plan: wantsPro ? 'pro' : undefined, ref: new URLSearchParams(location.search).get('ref') || undefined })); }
    catch (x: any) { setErr(x.message); }
    setBusy(false);
  }
  return (
    <div className="auth">
      <section className="card">
        <Mascot id="clack" pose={sent ? 'cheer' : mode === 'login' ? 'idle' : 'yer-up'} className="authm" label="" />
        <a className="brandline" href="/"><i aria-hidden="true">Y</i>Yer Up</a>
        {arriving ? (
          <><h1>Signing you in.</h1><p className="mut" aria-busy="true">One moment.</p></>
        ) : sent ? (
          <>
            <h1>Check your email.</h1>
            <p>If <b>{email}</b> {mode === 'login' ? 'has an account, a sign-in link is on its way' : 'is a working address, your sign-in link is on its way'}. It works once and lasts 20 minutes.</p>
            {sent.devLink && <p className="banner warn">Email is not set up on this copy, so here is the link: <a href={sent.devLink}>sign in</a></p>}
            <button className="btn l" onClick={() => setSent(null)}>Use a different address</button>
          </>
        ) : (
          <form onSubmit={go} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h1>{mode === 'login' ? 'Sign in' : 'Start your free month'}</h1>
            {mode === 'signup' && (wantsPro
              ? <p className="mut">Yer Up Pro: karaoke lists, song requests, quiz, bingo and games, from your customers' own phones. £14.99 a month after the free month.</p>
              : <p className="mut">Karaoke lists and song requests from your customers' own phones. £4.99 a month or £49 a year after the free month. That is the early bird price, and it stays yours for as long as you keep your subscription.</p>)}
            {mode === 'signup' && <p className="mut"><b>You add a card on the next step.</b> Nothing is taken for 30 days, and you can cancel before then.</p>}
            {mode === 'signup' && !wantsPro && <p className="mut">Want quiz, bingo and games too? Choose Pro on the next step, at £14.99 a month.</p>}
            {expired && <p className="banner warn">That link has expired or was already used. Ask for a new one.</p>}
            {mode === 'signup' && (
              <>
                <div className="pick" role="group" aria-label="Who are you?">
                  <button type="button" aria-pressed={kind === 'presenter'} onClick={() => setKind('presenter')}>Karaoke presenter or DJ<span>Your code goes with you from pub to pub</span></button>
                  <button type="button" aria-pressed={kind === 'pub'} onClick={() => setKind('pub')}>Pub or bar<span>Your code stays with the venue</span></button>
                </div>
                <div><label className="lab" htmlFor="nm">{kind === 'pub' ? 'Name of the pub' : 'Name of your show'}</label><input className="field" id="nm" required minLength={2} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'pub' ? 'The Lantern & Lark' : 'Karaoke with Kaz'} /></div>
                <div className="form2">
                  <div><label className="lab" htmlFor="hs">{kind === 'pub' ? 'What singers call the host' : 'Your name on the mic'}</label><input className="field" id="hs" maxLength={30} value={host} onChange={(e) => setHost(e.target.value)} placeholder={kind === 'pub' ? 'the DJ' : 'Kaz'} /></div>
                  <div><label className="lab" htmlFor="tw">Town</label><input className="field" id="tw" maxLength={30} value={town} onChange={(e) => setTown(e.target.value)} /></div>
                </div>
              </>
            )}
            <div><label className="lab" htmlFor="em">Email address</label><input className="field" id="em" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            {err && <p className="banner" role="alert">{err}</p>}
            <button className="btn a" type="submit" disabled={busy}>{mode === 'login' ? 'Email me a sign-in link' : 'Create my account'}</button>
            <p className="small mut">{mode === 'login' ? <>New here? <a href="/signup">Start a free month</a>.</> : <>Already signed up? <a href="/login">Sign in</a>. By creating an account you agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy notice</a>.</>}</p>
          </form>
        )}
      </section>
    </div>
  );
}
