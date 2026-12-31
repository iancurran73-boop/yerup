// End-to-end API check. Start the server first:  PGLITE_DIR=memory PORT=3999 ADMIN_EMAILS=boss@example.com npx tsx server/index.ts
export {};
const B = process.env.BASE || 'http://127.0.0.1:3999';
let pass = 0, fail = 0;
const ok = (c: any, m: string) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
function client() {
  let cookie = '';
  const call = async (method: string, path: string, body?: any, headers: any = {}) => {
    const r = await fetch(B + path, { method, redirect: 'manual', headers: { 'content-type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    let j: any = null; try { j = await r.json(); } catch {}
    return { s: r.status, j, loc: r.headers.get('location') };
  };
  return { get: (p: string, h?: any) => call('GET', p, undefined, h), post: (p: string, b?: any, h?: any) => call('POST', p, b || {}, h), patch: (p: string, b: any) => call('PATCH', p, b), del: (p: string) => call('DELETE', p) };
}
const tok = (n: string) => ({ 'x-singer': ('singer-token-' + n).padEnd(24, 'x') });
async function signIn(c: any, path: string, body: any) { const r = await c.post(path, body); const v = await c.post('/api/auth/complete', { token: new URL(r.j.devLink).hash.slice(3) }); return { ...v, loc: v.j?.to }; }

(async () => {
  const kaz = client(), anon = client();
  ok((await anon.get('/api/portal/me')).s === 401, 'portal needs sign-in');
  const v = await signIn(kaz, '/api/signup', { email: 'kaz@example.com', name: 'Karaoke with Kaz', kind: 'presenter', town: 'Newcastle', host: 'Kaz' });
  ok(v.s === 200 && v.loc === '/portal', 'sign-up link signs in');
  let me = (await kaz.get('/api/portal/me')).j;
  ok(me.account.slug === 'karaoke-with-kaz' && me.standing.key === 'trial' && !('stripe_customer' in me.account), 'account created on free month, no stripe ids leaked');
  ok(me.account.early_bird === true, 'an account opened during the early bird offer is marked, so its price can be kept');
  ok((await anon.post('/api/signup', { email: 'x@example.com', name: 'Admin', kind: 'pub' })).j.ok && (await anon.get('/api/p/admin-2')).s === 200, 'reserved name gets a different address');
  const g = (await kaz.post('/api/portal/gigs', { day: 'Fri', venue: 'The Lantern & Lark', town: 'Newcastle', ends: '11pm' })).j.gig;
  ok((await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Ian', title: 'Angels' }, tok('a'))).s === 409, 'no requests before the night opens');
  await kaz.post('/api/portal/night/open', { gigId: g.id });
  const page = (await anon.get('/api/p/karaoke-with-kaz')).j;
  ok(page.open && page.venue === 'The Lantern & Lark' && page.hasList === false, 'public page shows tonight');
  ok((await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Ian', title: 'Angels' })).s === 400, 'singer id needed');

  // live updates
  let events = 0; const ac = new AbortController();
  fetch(B + '/api/p/karaoke-with-kaz/events', { signal: ac.signal }).then(async (r) => { const rd = r.body!.getReader(); for (;;) { const { value, done } = await rd.read(); if (done) break; if (new TextDecoder().decode(value).includes('event: changed')) events++; } }).catch(() => {});
  await new Promise((r) => setTimeout(r, 200));

  const ask = async (n: string, name: string, title: string, extra: any = {}) => anon.post('/api/p/karaoke-with-kaz/requests', { name, title, artist: 'Someone', ...extra }, tok(n));
  const desk = async () => (await kaz.get('/api/portal/desk')).j;
  const acceptWho = async (who: string) => { const d = await desk(); const r = d.pending.find((p: any) => p.who === who); return kaz.post(`/api/portal/requests/${r.id}/accept`); };
  await ask('a', 'Dani', 'Valerie'); await ask('b', 'Priya', 'Dancing Queen', { duet: 'Sam', keyChange: -2 }); await ask('c', 'Tom', 'Wonderwall');
  let d = await desk();
  ok(d.pending.length === 3 && d.pending[1].duet === 'Sam' && d.pending[1].keyChange === -2, 'requests wait on the desk with duet and key change');
  ok((await anon.get('/api/p/karaoke-with-kaz/state', tok('z'))).j.queue.length === 0, 'names stay off the public list until accepted');
  await acceptWho('Dani'); await acceptWho('Priya'); await acceptWho('Tom');
  await ask('b', 'Priya', '9 to 5'); await acceptWho('Priya');
  await ask('d', 'Ian', 'Angels'); await acceptWho('Ian');
  d = await desk();
  ok(d.queue.map((r: any) => r.who).join(',') === 'Dani,Priya,Tom,Ian,Priya' && d.queue[4].turn === 2 && d.queue[0].singing, 'fair rotation puts a new singer ahead of a second song: ' + d.queue.map((r: any) => r.who).join(','));
  let st = (await anon.get('/api/p/karaoke-with-kaz/state', tok('d'))).j;
  ok(st.mine[0].place === 4 && /4th in the list/.test(st.mine[0].message) && st.queue[1].who === 'Priya and Sam', 'singer sees their place: ' + st.mine[0].message);
  ok((await ask('b', 'Priya', 'Third song')).s === 409, 'cap of 2 live requests per phone');
  await ask('e', 'Rob', 'Blaydon Races'); d = await desk();
  await kaz.post(`/api/portal/requests/${d.pending[0].id}/decline`, { why: 'none' });
  st = (await anon.get('/api/p/karaoke-with-kaz/state', tok('e'))).j;
  ok(st.mine[0].status === 'declined' && st.mine[0].message === "Sorry, Kaz doesn't have that one. Pick another?", 'decline message: ' + st.mine[0].message);
  ok((await kaz.post(`/api/portal/requests/${d.pending[0].id}/accept`)).s === 404, 'cannot accept after declining');
  const ian = (await desk()).queue[3];
  await kaz.post(`/api/portal/requests/${ian.id}/move`, { dir: -1 });
  ok((await desk()).queue.map((r: any) => r.who).join(',') === 'Dani,Priya,Ian,Tom,Priya', 'move up');
  await kaz.post('/api/portal/next');
  d = await desk(); ok(d.queue[0].who === 'Priya' && d.queue[0].singing && d.queue.length === 4, 'call next');
  st = (await anon.get('/api/p/karaoke-with-kaz/state', tok('d'))).j; ok(/next/.test(st.mine[0].message), 'next message: ' + st.mine[0].message);
  ok((await anon.post(`/api/p/karaoke-with-kaz/requests/${st.mine[0].id}/cancel`, {}, tok('e'))).s === 404, 'cannot cancel someone else\'s request');
  ok((await anon.post(`/api/p/karaoke-with-kaz/requests/${st.mine[0].id}/cancel`, {}, tok('d'))).s === 200, 'cancel own request');
  await kaz.post('/api/portal/requests', { who: 'Walk-up Wendy', title: 'Jolene' });
  d = await desk(); ok(d.queue.some((r: any) => r.who === 'Walk-up Wendy'), 'walk-up added by the host');
  ok((await ask('f', 'A <script>', 'x<b>y')).s === 200 && (await desk()).pending[0].who === 'A script', 'angle brackets stripped');
  ok((await ask('g', 'Fuckwit', 'Song')).s === 400, 'rude names refused');
  d = await desk(); await kaz.post(`/api/portal/singers/${d.pending[0].singerId}/block`);
  ok((await ask('f', 'Again', 'Song')).s === 403, 'blocked phone refused');

  // song list
  const songs = [['Red Red Wine', 'UB40'], ['Angels', 'Robbie Williams'], ['angels', 'robbie williams'], ['Mr. Brightside', 'The Killers']];
  await kaz.post('/api/portal/songs/import', { first: true, mode: 'replace', songs: songs.slice(0, 2) });
  const imp = (await kaz.post('/api/portal/songs/import', { mode: 'replace', songs: songs.slice(2), last: true, source: 'database.xml', format: 'VirtualDJ database', files: 4 })).j;
  ok(imp.total === 3, 'import drops duplicates: ' + imp.total);
  const found = (await anon.get('/api/p/karaoke-with-kaz/songs?q=red%20red')).j.songs;
  ok(found.length === 1 && found[0].artist === 'UB40', 'search the song list');
  ok((await anon.get('/api/p/karaoke-with-kaz/songs?q=%25')).j.songs.length === 0, 'wildcards in a search are treated as text');
  await kaz.patch('/api/portal/settings', { autoAccept: true, maxLive: 9, colour: 'red', msgNo: 'Nope, {host} {why}.' });
  me = (await kaz.get('/api/portal/me')).j; ok(me.account.max_live === 5 && me.account.colour === '#FF7A5C' && me.songs.n === 3 && me.lastImport.source === 'database.xml', 'settings are checked');
  await ask('h', 'Auto Annie', '', { songId: found[0].id });
  d = await desk(); ok(d.queue.some((r: any) => r.who === 'Auto Annie' && r.title === 'Red Red Wine') && !d.pending.some((r: any) => r.who === 'Auto Annie'), 'a song on the list goes straight in');
  await kaz.patch(`/api/portal/songs/${found[0].id}`, { enabled: false });
  ok((await anon.get('/api/p/karaoke-with-kaz/songs?q=red')).j.songs.length === 0, 'a switched-off song is hidden');

  // another account cannot touch this one
  const dave = client(); await signIn(dave, '/api/signup', { email: 'dave@example.com', name: 'The Tin Whistle', kind: 'pub', town: 'Gateshead' });
  d = await desk();
  ok((await dave.post(`/api/portal/requests/${d.queue[1].id}/remove`)).s === 409 && (await dave.patch(`/api/portal/songs/${found[0].id}`, { enabled: true })).s === 200 && (await anon.get('/api/p/karaoke-with-kaz/songs?q=red')).j.songs.length === 0, 'accounts are walled off');
  ok((await dave.get('/api/admin/accounts')).s === 403, 'admin is closed to subscribers');
  await dave.post('/api/portal/night/open'); ok((await anon.get('/api/p/the-tin-whistle')).j.venue === 'The Tin Whistle', 'a pub is its own venue');

  // admin
  const boss = client(); const bv = await signIn(boss, '/api/auth/request', { email: 'boss@example.com' });
  ok(bv.loc === '/admin', 'admin signs in');
  ok((await anon.post('/api/auth/request', { email: 'nobody@example.com' })).j.devLink === undefined, 'unknown address gets no link');
  let acc = (await boss.get('/api/admin/accounts')).j; const tin = acc.accounts.find((a: any) => a.slug === 'the-tin-whistle');
  ok(acc.accounts.length === 3 && tin.tonight === 'The Tin Whistle' && !('stripe_customer' in tin), 'admin sees every account');
  await boss.patch(`/api/admin/accounts/${tin.id}`, { status: 'suspended' });
  ok((await anon.get('/api/p/the-tin-whistle')).j.running === false && (await anon.post('/api/p/the-tin-whistle/requests', { name: 'A', title: 'B' }, tok('q'))).s === 409, 'a suspended account takes no requests');
  await boss.patch(`/api/admin/accounts/${tin.id}`, { status: 'active', branded: true, theme: { ground: '#102a43', ink: '#ffffff', display: 'Fraunces', sign: 'neon', pattern: 'url(evil)', radius: 999, tagline: 'Sing <b>loud</b>' } });
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const logo = (await boss.post(`/api/admin/accounts/${tin.id}/logo`, { dataUrl: png })).j;
  ok((await boss.post(`/api/admin/accounts/${tin.id}/logo`, { dataUrl: 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="x()"/>').toString('base64') })).s === 400, 'scripted SVG refused');
  const tp = (await anon.get('/api/p/the-tin-whistle')).j;
  ok(tp.branded && tp.theme.ground === '#102a43' && tp.theme.display === 'Fraunces' && tp.theme.pattern === 'none' && tp.theme.radius === 32 && tp.theme.tagline === 'Sing b loud /b' && tp.theme.logo === logo.logo, 'branded look is checked and published: ' + JSON.stringify(tp.theme));
  ok((await fetch(B + logo.logo)).status === 200, 'logo is served as a file');
  ok((await anon.get('/api/p/karaoke-with-kaz')).j.theme.ground === undefined, 'unbranded account has no theme');
  await boss.post(`/api/admin/act/${tin.id}`); ok((await boss.get('/api/portal/me')).j.account.slug === 'the-tin-whistle', 'admin can open a portal for support');
  await boss.post('/api/admin/act'); const act = (await boss.get('/api/admin/activity')).j;
  ok(act.log.some((l: any) => l.action === 'opened portal') && act.nights.length === 2, 'support access is logged');

  // ---- the seven later features (run while Kaz's night is still open) ----
  // pub screen
  const scr = (await anon.get('/api/p/karaoke-with-kaz/screen')).j;
  ok(scr.open && Array.isArray(scr.queue) && scr.queue.length <= 6 && scr.queue[0]?.singing && scr.url.endsWith('/karaoke-with-kaz') && !('pending' in scr), 'the pub screen shows who is singing and who is next');
  // dedications: kept for the host, filtered, never on the public list
  await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Zed', title: 'Hey Jude', artist: 'The Beatles', note: 'For <b>Mam</b> on her birthday' }, tok('z'));
  let dk = await desk(); const zed = dk.pending.find((r: any) => r.who === 'Zed');
  ok(zed && zed.note.includes('on her birthday') && !zed.note.includes('<'), 'a dedication reaches the host, with no markup in it');
  ok(!JSON.stringify((await anon.get('/api/p/karaoke-with-kaz/state', tok('z'))).j.queue).includes('birthday') && !JSON.stringify((await anon.get('/api/p/karaoke-with-kaz/screen')).j).includes('birthday'), 'a dedication is never shown publicly');
  ok((await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Yan', title: 'Angels', note: 'you are all ' + 'w' + 'ankers' }, tok('y'))).s === 400, 'rude dedications are refused');
  // alerts: a phone can only subscribe once it has a request in, and only with a real subscription
  ok(typeof (await anon.get('/api/push/key')).j.key === 'string' && (await anon.get('/api/push/key')).j.key.length > 60, 'the alert key is served');
  ok((await anon.post('/api/p/karaoke-with-kaz/push', { subscription: { endpoint: 'https://push.example.com/abc123456789', keys: { p256dh: 'k', auth: 'a' } } }, tok('nobody-yet'))).s === 409, 'no alerts before a request');
  ok((await anon.post('/api/p/karaoke-with-kaz/push', { subscription: { endpoint: 'javascript:alert(1)', keys: { p256dh: 'k', auth: 'a' } } }, tok('z'))).s === 400, 'a bad alert address is refused');
  ok((await anon.post('/api/p/karaoke-with-kaz/push', { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc123456789', keys: { p256dh: 'k', auth: 'a' } } }, tok('z'))).s === 200, 'a phone with a request can ask for alerts');
  // songs the host did not have
  await kaz.post(`/api/portal/requests/${zed.id}/decline`, { why: 'none' });
  await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Zed', title: 'hey jude', artist: 'the beatles' }, tok('z')); dk = await desk();
  await kaz.post(`/api/portal/requests/${dk.pending.find((r: any) => r.who === 'Zed').id}/decline`, { why: 'none' });
  let wanted = (await kaz.get('/api/portal/wanted')).j.wanted;
  ok(wanted.length >= 1 && wanted.find((w: any) => w.title.toLowerCase() === 'hey jude')?.asks === 2 && !JSON.stringify(wanted).includes('Zed'), 'songs the host did not have are counted, with no names');
  await kaz.del(`/api/portal/wanted/${wanted.find((w: any) => w.title.toLowerCase() === 'hey jude').id}`); ok(!(await kaz.get('/api/portal/wanted')).j.wanted.some((w: any) => w.title.toLowerCase() === 'hey jude'), 'a wanted song can be cleared');
  ok((await dave.get('/api/portal/wanted')).j.wanted.length === 0, 'another account sees none of them');
  await kaz.patch('/api/portal/settings', { dedications: false });
  await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Quin', title: 'Yesterday', note: 'hello' }, tok('q')); dk = await desk();
  ok(dk.pending.find((r: any) => r.who === 'Quin').note === '' && (await anon.get('/api/p/karaoke-with-kaz')).j.dedications === false, 'dedications can be switched off');
  await kaz.post(`/api/portal/requests/${dk.pending.find((r: any) => r.who === 'Quin').id}/decline`, { why: 'tonight' }); await kaz.patch('/api/portal/settings', { dedications: true });
  // film reminder and share card: on unless the host switches them off
  ok((await anon.get('/api/p/karaoke-with-kaz')).j.sharing === true, 'the film reminder and share card are on to start with');
  await kaz.patch('/api/portal/settings', { sharing: false }); ok((await anon.get('/api/p/karaoke-with-kaz')).j.sharing === false, 'the host can switch them off');
  await kaz.patch('/api/portal/settings', { sharing: true });
  // the cast: an account picks a character, or none
  ok((await anon.get('/api/p/karaoke-with-kaz')).j.mascot === '', 'no mascot to start with');
  await kaz.patch('/api/portal/settings', { mascot: 'clack' }); ok((await anon.get('/api/p/karaoke-with-kaz')).j.mascot === 'clack' && (await anon.get('/api/p/karaoke-with-kaz/screen')).j.mascot === 'clack', 'the chosen character is given to the singer page and the pub screen');
  await kaz.patch('/api/portal/settings', { mascot: '<img src=x>' }); ok((await anon.get('/api/p/karaoke-with-kaz')).j.mascot === '', 'anything that is not a plain name clears it');
  // staff logins
  ok((await kaz.post('/api/portal/people', { email: 'nope' })).s === 400 && (await kaz.post('/api/portal/people', { email: 'dave@example.com' })).s === 409, 'staff need a fresh, real email address');
  ok((await kaz.post('/api/portal/people', { email: 'Helper@Example.com' })).s === 200, 'a second person is added');
  const helper = client(); await signIn(helper, '/api/auth/request', { email: 'helper@example.com' }); const hme = (await helper.get('/api/portal/me')).j;
  ok(hme.account.slug === 'karaoke-with-kaz' && (await helper.get('/api/portal/desk')).j.night, 'the second person signs in to the same account and desk');
  let people = (await kaz.get('/api/portal/people')).j.people; const hp = people.find((p: any) => p.email === 'helper@example.com'), me1 = people.find((p: any) => p.you);
  ok(people.length === 2 && me1.email === 'kaz@example.com' && (await kaz.del(`/api/portal/people/${me1.id}`)).s === 400, 'you cannot remove yourself');
  ok((await dave.del(`/api/portal/people/${hp.id}`)).s === 200 && (await kaz.get('/api/portal/people')).j.people.length === 2, 'another account cannot remove your people');
  await kaz.del(`/api/portal/people/${hp.id}`); ok((await helper.get('/api/portal/me')).s === 401 && (await kaz.get('/api/portal/people')).j.people.length === 1, 'a removed person is signed out at once');
  // refer a pub
  const refd = client(); await signIn(refd, '/api/signup', { email: 'ref@example.com', name: 'The Referred Arms', kind: 'pub', ref: 'karaoke-with-kaz' });
  const km = (await kaz.get('/api/portal/me')).j;
  ok(km.referral.link.endsWith('/signup?ref=karaoke-with-kaz') && km.referral.signedUp === 1 && km.referral.rewarded === 0, 'a sign-up through a link is counted for the referrer');

  // poster design
  await kaz.patch('/api/portal/settings', { poster: { headline: 'Sing <b>tonight</b> with us, everybody welcome', message: 'Fridays from 8', colour: 'red', layout: 'sideways', showUrl: false, extra: 'x' } });
  let po = (await kaz.get('/api/portal/me')).j.account.poster;
  ok(po.headline.length <= 28 && !po.headline.includes('<') && po.message === 'Fridays from 8' && po.colour === '' && po.layout === 'poster' && po.showUrl === false && !('extra' in po), 'poster design is tidied before it is kept');
  await kaz.patch('/api/portal/settings', { poster: { colour: '#7BE0AD', layout: 'cards' } }); po = (await kaz.get('/api/portal/me')).j.account.poster;
  ok(po.colour === '#7BE0AD' && po.layout === 'cards' && po.message === 'Fridays from 8', 'poster changes keep the rest of the design');

  await kaz.patch('/api/portal/settings', { poster: { layout: 'mats' } }); const kme = (await kaz.get('/api/portal/me')).j;
  ok(kme.account.poster.layout === 'mats' && kme.mats === null && Array.isArray(kme.orders) && kme.orders.length === 0, 'beer mat size is kept, and the paid offer is hidden until it is switched on');
  ok((await kaz.post('/api/portal/billing/beermats')).s === 400, 'beer mats cannot be ordered while payments are off');
  ok(Array.isArray((await boss.get('/api/admin/activity')).j.orders) && (await boss.patch('/api/admin/orders/999', { sent: true })).s === 404, 'the admin has an orders list');

  // the admin sets accounts up
  ok((await dave.post('/api/admin/accounts', { kind: 'pub', name: 'Sneaky', email: 's@example.com' })).s === 403, 'only the admin can add accounts');
  const added = await boss.post('/api/admin/accounts', { kind: 'pub', name: 'The Free House', email: 'Free@Example.com', town: 'Gateshead', days: 30, notify: true });
  ok(added.s === 200 && added.j.slug === 'the-free-house', 'admin adds an account');
  ok((await boss.post('/api/admin/accounts', { kind: 'pub', name: 'Again', email: 'free@example.com', days: 30 })).s === 409, 'one account per email address');
  ok((await boss.post('/api/admin/accounts', { kind: 'pub', name: 'X', email: 'not-an-email', days: 30 })).s === 400, 'a real email address is needed');
  const fh = client(); const fv = await signIn(fh, '/api/auth/request', { email: 'free@example.com' }); const fme = (await fh.get('/api/portal/me')).j;
  ok(fv.loc === '/portal' && fme.account.slug === 'the-free-house' && fme.standing.ok && fme.standing.label === 'Free access' && fme.account.trial_ends_at, 'the new subscriber signs in to free access with an end date');
  const forever = await boss.post('/api/admin/accounts', { kind: 'presenter', name: 'Forever Free', email: 'ff@example.com', days: 0 });
  let all = (await boss.get('/api/admin/accounts')).j.accounts; const ff = all.find((x: any) => x.id === forever.j.id), fhRow = all.find((x: any) => x.slug === 'the-free-house');
  ok(ff.trial_ends_at === null && ff.standing.ok && ff.kind === 'presenter', 'free access can have no end date');
  await boss.patch(`/api/admin/accounts/${fhRow.id}`, { noEnd: true }); all = (await boss.get('/api/admin/accounts')).j.accounts;
  ok(all.find((x: any) => x.id === fhRow.id).trial_ends_at === null, 'an end date can be removed');
  ok((await boss.get('/api/admin/activity')).j.log.some((l: any) => l.action === 'account added'), 'adding an account is logged');

  // end of night
  await new Promise((r) => setTimeout(r, 200)); ac.abort(); ok(events > 10, 'live updates arrived: ' + events);
  await kaz.post('/api/portal/night/end');
  ok((await desk()).night === null && (await anon.get('/api/p/karaoke-with-kaz/state', tok('d'))).j.mine.length === 0 && (await anon.get('/api/p/karaoke-with-kaz')).j.open === false, 'ending the night clears the list');
  const past = (await kaz.get('/api/portal/nights')).j.nights;
  ok(past.length >= 1 && past[0].report && past[0].report.requests > 5 && past[0].report.top.length > 0 && past[0].report.singers > 0 && !JSON.stringify(past[0].report).includes('Priya'), 'the night report has the numbers and song titles, and no singer names');
  // trends: counted when the night ends, by song title, with no names
  const tr = (await kaz.get('/api/portal/trends')).j, wk = tr.mine.week;
  ok(wk.songs.length > 0 && wk.songs.length <= 10 && wk.songs[0].asks >= wk.songs[wk.songs.length - 1].asks && tr.mine.year.songs.length >= wk.songs.length, 'trends list the most asked-for songs, most first');
  ok(wk.stats.singers > 0 && wk.stats.requests > 5 && wk.stats.nights >= 1 && wk.series.length === 7 && wk.series[6].singers === wk.stats.singers && tr.mine.night && tr.mine.night.stats.singers === wk.stats.singers, 'trends give the singer numbers for the period and for the last night');
  ok(wk.artists.length > 0 && wk.artists.every((r: any) => r.artist && r.asks > 0), 'trends list the most asked-for artists');
  ok(!/Priya|Dani|Zed|Quin/.test(JSON.stringify(tr)), 'trends hold no singer names');
  ok(tr.all.week === null && tr.all.year === null, 'the all-venues list stays hidden until three accounts have nights');
  ok(JSON.stringify((await dave.get('/api/portal/trends')).j.mine.year.songs) !== JSON.stringify(tr.mine.year.songs), 'another account does not see these counts as its own');
  const atr = (await boss.get('/api/admin/trends')).j;
  ok(atr.top.week.length > 0 && atr.artists.week.length > 0 && atr.venues.week >= 1 && (await kaz.get('/api/admin/trends')).s === 403, 'the admin sees the top songs across accounts, and only the admin');
  // a full night: with a finish time, the list closes once the singers already in will reach it
  const hm = (ms: number) => new Date(Date.now() + ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/London' });
  await kaz.patch('/api/portal/settings', { songMins: 10, bufferMins: 0 });
  const openRes = await kaz.post('/api/portal/night/open', { venue: 'The Ship', starts: hm(0), ends: hm(22 * 60000) });
  ok(openRes.j.night.ends_at && openRes.j.night.starts_at && new Date(openRes.j.night.ends_at).getTime() > Date.now() + 20 * 60000 && new Date(openRes.j.night.ends_at).getTime() < Date.now() + 23 * 60000, 'the finish time given when opening is kept as a moment in UK time');
  let cap = (await desk()).capacity; ok(cap.known && cap.slots === 2 && cap.room === 2 && !cap.full && (await anon.get('/api/p/karaoke-with-kaz')).j.full === false, 'about twenty minutes at ten a song is room for two');
  ok((await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Una', title: 'Jolene' }, tok('f1'))).s === 200 && (await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Vik', title: 'Creep' }, tok('f2'))).s === 200, 'the first two get in');
  const pg = (await anon.get('/api/p/karaoke-with-kaz')).j, late = await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Wes', title: 'Wonderwall' }, tok('f3'));
  ok(pg.full === true && /enough singers/.test(pg.fullMessage) && late.s === 409 && /enough singers/.test(late.j.error) && (await anon.get('/api/p/karaoke-with-kaz/screen')).j.full === true, 'once the list will reach the finish, the next singer is told it is full');
  ok((await desk()).capacity.full && (await desk()).pending.length === 2 && (await anon.get('/api/p/karaoke-with-kaz/state', tok('f1'))).j.mine.length === 1, 'those already in keep their place');
  await kaz.post('/api/portal/night/more', { more: true });
  ok((await anon.get('/api/p/karaoke-with-kaz')).j.full === false && (await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Wes', title: 'Wonderwall' }, tok('f3'))).s === 200, 'the host can let more in');
  await kaz.post('/api/portal/night/more', { more: false }); ok((await anon.get('/api/p/karaoke-with-kaz')).j.full === true, 'and can go back to closing when full');
  await kaz.patch('/api/portal/settings', { songMins: 2, msgFull: 'Full up tonight, pet.' }); cap = (await desk()).capacity;
  ok(cap.slots >= 10 && !cap.full && (await anon.get('/api/p/karaoke-with-kaz')).j.full === false, 'shorter songs make more room');
  await kaz.patch('/api/portal/settings', { songMins: 10, bufferMins: 15 }); ok((await desk()).capacity.slots === 3, 'letting the show run fifteen minutes over makes room for one more');
  ok((await anon.get('/api/p/karaoke-with-kaz')).j.fullMessage === 'Full up tonight, pet.', 'the full message is the host\'s own');
  await kaz.patch('/api/portal/settings', { autoFull: false }); ok((await anon.get('/api/p/karaoke-with-kaz')).j.full === false && (await desk()).capacity.reached === true, 'closing when full can be switched off');
  await kaz.patch('/api/portal/settings', { autoFull: true, songMins: 4, bufferMins: 5 }); await kaz.post('/api/portal/night/end');
  const noTimes = await kaz.post('/api/portal/night/open', { venue: 'The Ship' }); ok(noTimes.j.night.ends_at === null && (await desk()).capacity.known === false && (await anon.get('/api/p/karaoke-with-kaz')).j.full === false, 'with no finish time the list never closes by itself');
  await kaz.post('/api/portal/night/end');
  // a practice night, the same song twice, and one step back
  await kaz.post('/api/portal/night/open', { practice: true });
  let pd = await desk(); ok(pd.night.practice === true && pd.night.venue === 'Practice night' && !('undo' in pd.night), 'a practice night opens, and the undo store is not sent to the browser');
  for (let i = 0; i < 11; i++) await kaz.post('/api/portal/practice/request');
  pd = await desk(); ok(pd.pending.length === 11, 'pretend singers ask for songs');
  for (const r of pd.pending.slice(0, 3)) await kaz.post(`/api/portal/requests/${r.id}/accept`);
  const sofia = async () => (await desk()).pending.find((r: any) => r.who === 'Sofia');
  ok((await sofia()).same === 'Dani has this in the list', 'a song already in the list is flagged on the new request');
  await kaz.post('/api/portal/next'); pd = await desk();
  ok(pd.queue[0].who === 'Priya' && pd.undo && /Dani/.test(pd.undo.label) && pd.undo.secs > 50, 'calling the next singer offers an undo for a minute');
  ok((await sofia()).same === 'Already sung tonight by Dani', 'a song already sung tonight is flagged');
  const un = await kaz.post('/api/portal/undo'); pd = await desk();
  ok(un.s === 200 && pd.queue[0].who === 'Dani' && pd.queue[0].singing && pd.queue[1].who === 'Priya' && !pd.queue[1].singing && !pd.undo, 'undo puts the singer back at the mic and the next one back in the list');
  ok((await kaz.post('/api/portal/undo')).s === 409, 'there is nothing to undo twice');
  const aisha = pd.pending.find((r: any) => r.who === 'Aisha');
  await kaz.post(`/api/portal/requests/${aisha.id}/decline`, { why: 'none' }); pd = await desk();
  ok(pd.night.declined === 1 && !pd.pending.find((r: any) => r.who === 'Aisha'), 'a decline is counted');
  await kaz.post('/api/portal/undo'); pd = await desk();
  ok(pd.night.declined === 0 && !!pd.pending.find((r: any) => r.who === 'Aisha'), 'undoing a decline puts the request back and takes it off the count');
  ok(!JSON.stringify((await kaz.get('/api/portal/wanted')).j).includes('Rolling in the Deep'), 'a practice decline does not go on the wanted list');
  await kaz.post(`/api/portal/requests/${pd.queue[0].id}/remove`); pd = await desk();
  ok(pd.queue[0].who === 'Priya' && pd.queue[0].singing, 'removing the singer at the mic calls the next one');
  await kaz.post('/api/portal/undo'); pd = await desk();
  ok(pd.queue[0].who === 'Dani' && pd.queue[0].singing && pd.queue[1].who === 'Priya' && !pd.queue[1].singing, 'undoing a removal restores both');
  const pastBefore = (await kaz.get('/api/portal/nights')).j.nights.length, trendBefore = JSON.stringify((await kaz.get('/api/portal/trends')).j.night || null);
  await kaz.post('/api/portal/next'); await kaz.post('/api/portal/night/end');
  ok((await kaz.get('/api/portal/nights')).j.nights.length === pastBefore && (await desk()).night === null, 'a practice night leaves no past night behind');
  ok(JSON.stringify((await kaz.get('/api/portal/trends')).j.night || null) === trendBefore, 'and adds nothing to Trends');
  await kaz.post('/api/portal/night/open', { venue: 'The Ship' });
  ok((await kaz.post('/api/portal/practice/request')).s === 409, 'no pretend singers on a real night');
  await kaz.post('/api/portal/night/end');
  // a disco night: songs to play, no singing, no place in a list
  await kaz.patch('/api/portal/settings', { autoFull: false });
  await kaz.post('/api/portal/night/open', { venue: 'The Ship', mode: 'disco' });
  ok((await anon.get('/api/p/karaoke-with-kaz')).j.mode === 'disco', 'the guest page knows it is a disco night');
  const dj1 = await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Mel', title: 'Dancing Queen', artist: 'ABBA', duet: 'Sam', keyChange: 2, note: 'For Lauren, 30 today' }, tok('d1'));
  const dj2 = await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Owen', title: 'Mr Brightside' }, tok('d2'));
  let dd = await desk(); const melReq = dd.pending.find((r: any) => r.who === 'Mel');
  ok(dj1.s === 200 && dj2.s === 200 && melReq.play === true && melReq.duet === '' && melReq.keyChange === 0 && melReq.note === 'For Lauren, 30 today', 'a disco request is a song to play: no duet or key, and the dedication reaches the DJ');
  const mineOf = async (t: string) => (await anon.get('/api/p/karaoke-with-kaz/state', tok(t))).j.mine[0];
  await kaz.post(`/api/portal/requests/${melReq.id}/accept`); await kaz.post(`/api/portal/requests/${dd.pending.find((r: any) => r.who === 'Owen').id}/accept`);
  dd = await desk(); let m1 = await mineOf('d1');
  ok(dd.queue.length === 0 && dd.plays.length === 2 && dd.plays[0].title === 'Dancing Queen' && m1.status === 'coming' && m1.place === 0 && /coming up/.test(m1.message), 'accepted disco requests go on the list to play, and the guest sees it is coming up with no numbered place');
  ok((await kaz.post('/api/portal/next')).s === 200 && (await desk()).plays.length === 2, 'calling the next singer does not touch songs to play');
  await kaz.post(`/api/portal/requests/${dd.plays[1].id}/played`); dd = await desk(); const m2 = await mineOf('d2');
  ok(dd.plays.length === 1 && dd.playing.title === 'Mr Brightside' && m2.status === 'playing' && /Playing now/.test(m2.message), 'the DJ can play them in any order, and the guest is told it is on now');
  const tvd = (await anon.get('/api/p/karaoke-with-kaz/screen')).j;
  ok(tvd.mode === 'disco' && tvd.playing.title === 'Mr Brightside' && tvd.coming.length === 1 && tvd.coming[0].who === 'Mel' && !JSON.stringify(tvd).includes('Lauren'), 'the pub screen shows what is playing and coming up, and never the dedication');
  await kaz.post('/api/portal/undo'); ok((await desk()).plays.length === 2 && (await mineOf('d2')).status === 'coming', 'marking as playing can be undone');
  ok((await kaz.post(`/api/portal/requests/${dd.plays[0].id}/move`, { dir: 1 })).s === 200 && (await desk()).plays[0].title === 'Dancing Queen', 'moving does nothing to a song to play');
  await kaz.post('/api/portal/night/end');
  // a mixed night: the guest chooses to sing it or just have it played
  await kaz.post('/api/portal/night/open', { venue: 'The Ship', mode: 'mixed' });
  await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Nat', title: 'I Will Survive', play: false }, tok('m1'));
  await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Gaz', title: 'Sex on Fire', play: true }, tok('m2'));
  dd = await desk(); for (const r of dd.pending) await kaz.post(`/api/portal/requests/${r.id}/accept`); dd = await desk();
  ok(dd.queue.length === 1 && dd.queue[0].who === 'Nat' && dd.queue[0].singing && dd.plays.length === 1 && dd.plays[0].who === 'Gaz', 'on a mixed night singers go to the singer list and plays to the list to play');
  ok((await mineOf('m1')).status === 'singing' && (await mineOf('m2')).status === 'coming', 'and each guest sees the right thing');
  await kaz.post('/api/portal/night/end');
  await kaz.post('/api/portal/night/open', { venue: 'The Ship' });
  await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Gaz', title: 'Sex on Fire', play: true }, tok('k1'));
  ok((await desk()).pending[0].play === false, 'a karaoke night ignores "just play it"');
  await kaz.post('/api/portal/night/end'); await kaz.patch('/api/portal/settings', { autoFull: true });
  // the free prize draw: one entry for everyone who has sung, drawn by the host
  await kaz.post('/api/portal/night/open', { venue: 'The Ship' });
  ok((await kaz.post('/api/portal/draw')).s === 409 && (await desk()).draw === null && (await anon.get('/api/p/karaoke-with-kaz')).j.draw === null, 'no draw until it is switched on');
  await kaz.patch('/api/portal/settings', { drawOn: true, drawPrize: 'A £20 bar tab', autoFull: false, maxLive: 2 });
  ok((await anon.get('/api/p/karaoke-with-kaz')).j.draw.prize === 'A £20 bar tab', 'singers are told about the draw and the prize');
  ok((await kaz.post('/api/portal/draw')).s === 409, 'nobody to draw before anyone has sung');
  for (const [nm, t, tk] of [['Dani', 'Valerie', 'w1'], ['Dani', 'Angels', 'w1'], ['Priya', 'Jolene', 'w2']]) await anon.post('/api/p/karaoke-with-kaz/requests', { name: nm, title: t }, tok(tk));
  for (const r of (await desk()).pending) await kaz.post(`/api/portal/requests/${r.id}/accept`);
  for (let i = 0; i < 3; i++) await kaz.post('/api/portal/next');
  let dw = (await desk()).draw; ok(dw.entries === 3 && dw.people === 2 && dw.left === 2 && dw.winner === '', 'every song sung is an entry: two songs, two chances');
  const w1 = await kaz.post('/api/portal/draw'); dw = (await desk()).draw;
  ok(w1.s === 200 && ['Dani', 'Priya'].includes(w1.j.winner) && dw.winner === w1.j.winner && dw.left === 1, 'the host draws a winner');
  const wonTok = w1.j.winner === 'Dani' ? 'w1' : 'w2', lostTok = wonTok === 'w1' ? 'w2' : 'w1';
  ok((await anon.get('/api/p/karaoke-with-kaz/state', tok(wonTok))).j.won === true && (await anon.get('/api/p/karaoke-with-kaz/state', tok(lostTok))).j.won === false, 'only the winner\'s phone says they won');
  ok((await anon.get('/api/p/karaoke-with-kaz/screen')).j.draw.winner === w1.j.winner, 'the pub screen shows the winner');
  const w2 = await kaz.post('/api/portal/draw'); ok(w2.s === 200 && w2.j.winner !== w1.j.winner, 'drawing again picks someone who has not won');
  ok((await kaz.post('/api/portal/draw')).s === 409, 'and stops when everyone has won');
  // the bar's own terms
  await kaz.patch('/api/portal/settings', { drawPer: 'person' }); ok((await desk()).draw.entries === 2, 'one entry each, if the bar prefers');
  await kaz.patch('/api/portal/settings', { drawPer: 'song', drawCap: 2 });
  await anon.post('/api/p/karaoke-with-kaz/requests', { name: 'Dani', title: 'Wonderwall' }, tok('w1')); await kaz.post(`/api/portal/requests/${(await desk()).pending[0].id}/accept`);
  ok((await desk()).draw.entries === 3 && (await kaz.patch('/api/portal/settings', { drawCap: 0 })).s === 200 && (await desk()).draw.entries === 4, 'a limit on entries per person: three songs, two entries');
  await kaz.patch('/api/portal/settings', { drawOnce: false }); ok((await desk()).draw.left === 2 && (await kaz.post('/api/portal/draw')).s === 200, 'winning twice in a night can be allowed');
  await kaz.patch('/api/portal/settings', { drawWhen: '10:30pm' }); const drawPg = (await anon.get('/api/p/karaoke-with-kaz')).j.draw;
  ok(drawPg.when === '10:30pm' && drawPg.per === 'song', 'the draw time is shown to singers');
  await kaz.patch('/api/portal/settings', { drawShow: false });
  ok((await anon.get('/api/p/karaoke-with-kaz')).j.draw === null && (await anon.get('/api/p/karaoke-with-kaz/screen')).j.draw.show === false && (await desk()).draw.entries === 4, 'the draw can be kept a surprise: nothing on phones or the screen, still there on the desk');
  await kaz.patch('/api/portal/settings', { drawShow: true, drawOnce: true, drawWhen: '', drawPer: 'song', drawCap: 0 });
  ok((await anon.post('/api/portal/draw')).s === 401, 'only the host can draw');
  ok((await kaz.patch('/api/portal/settings', { drawPrize: 'shit prize' })).s === 400, 'a rude prize is refused');
  await kaz.post('/api/portal/night/end'); await kaz.patch('/api/portal/settings', { drawOn: false, drawPrize: '', autoFull: true, maxLive: 2 });
  // the admin can hand a host a one-use sign-in link when the email has not arrived
  const kazId = (await boss.get('/api/admin/accounts')).j.accounts.find((a: any) => a.slug === 'karaoke-with-kaz').id;
  const el = await boss.post(`/api/admin/accounts/${kazId}/link`);
  const spare = client(); const sv = await spare.post('/api/auth/complete', { token: new URL(el.j.link).hash.slice(3) });
  ok(el.s === 200 && el.j.email === 'kaz@example.com' && sv.s === 200 && (await spare.get('/api/portal/me')).j.account.slug === 'karaoke-with-kaz', 'an admin sign-in link signs the owner in');
  ok((await client().post('/api/auth/complete', { token: new URL(el.j.link).hash.slice(3) })).s !== 200, 'and it works once');
  ok((await kaz.post(`/api/admin/accounts/${kazId}/link`)).s === 403, 'a host cannot make sign-in links');

  // gameshow mode: the quiz
  const QZ = '/api/p/karaoke-with-kaz/quiz', team = (n: string) => ({ 'x-singer': ('quiz-team-token-' + n).padEnd(24, 'x') });
  const hostView = async () => (await kaz.get('/api/portal/game')).j, seen = async (h?: any) => (await anon.get(QZ, h)).j;
  ok((await kaz.post('/api/portal/game/mode', { gameshow: true })).s === 403 && (await kaz.post('/api/portal/game/quiz', { cats: ['Music'] })).s === 403, 'gameshow mode and quizzes need Pro');
  ok((await kaz.patch(`/api/admin/accounts/${kazId}`, { pro: true })).s === 403, 'a host cannot give themselves Pro');
  await boss.patch(`/api/admin/accounts/${kazId}`, { pro: true });
  let hv = await hostView();
  ok(hv.pro === true && hv.cats.find((c: any) => c.name === 'Music')?.count >= 100, 'Pro shows the question bank by category');
  ok((await anon.get('/api/p/karaoke-with-kaz')).j.gameshow === false, 'the QR code still opens requests until the host switches');
  await kaz.post('/api/portal/game/mode', { gameshow: true });
  ok((await anon.get('/api/p/karaoke-with-kaz')).j.gameshow === true && (await anon.get('/api/p/karaoke-with-kaz/screen')).j.gameshow === true && (await seen()).quiz === null, 'in gameshow mode the code and the screen open the quiz');
  ok((await kaz.post('/api/portal/game/quiz', { cats: ['Nonsense'] })).s === 400 && (await kaz.post('/api/portal/game/quiz', { cats: [] })).s === 400, 'a quiz needs a real category');
  ok((await kaz.post('/api/portal/game/quiz', { cats: ['Music'], rounds: 2, per: 3, secs: 30 })).s === 200 && (await seen()).quiz.phase === 'lobby' && (await seen()).quiz.total === 6, 'a quiz is set up and waits in the lobby');
  ok((await kaz.post('/api/portal/game/quiz', { cats: ['Music'] })).s === 409, 'one quiz at a time');
  ok((await anon.post(QZ + '/join', { name: 'Quizzy Rascals' })).s === 400 && (await anon.post(QZ + '/join', { name: '' }, team('a'))).s === 400, 'a team needs an id and a name');
  await anon.post(QZ + '/join', { name: 'Quizzy Rascals' }, team('a')); await anon.post(QZ + '/join', { name: 'The Gaffers' }, team('b'));
  const twin = (await anon.post(QZ + '/join', { name: 'quizzy rascals' }, team('c'))).j;
  ok(twin.name !== 'quizzy rascals' && (await seen()).quiz.teams === 3 && (await seen(team('a'))).me.name === 'Quizzy Rascals', 'teams join, and a copied name is told apart');
  ok((await anon.post(QZ + '/answer', { pos: 0, choice: 0 }, team('a'))).s === 409, 'no answers before the first question');
  const texts: string[] = [];
  const play = async (last: boolean) => {
    await kaz.post('/api/portal/game/quiz/next');
    const h = (await hostView()).quiz, pubView = (await seen(team('a'))).quiz; texts.push(h.q.text + h.q.pic);
    ok(h.phase === 'question' && typeof h.q.right === 'number' && !('right' in pubView.q) && pubView.q.opts.length === 4 && pubView.left > 0, `question ${h.pos + 1}: the room sees four options and a clock, only the host sees the answer`);
    ok((await anon.post(QZ + '/answer', { pos: h.pos, choice: h.q.right }, team('a'))).s === 200 && (await anon.post(QZ + '/answer', { pos: h.pos, choice: (h.q.right + 1) % 4 }, team('b'))).s === 200, 'teams answer');
    ok((await anon.post(QZ + '/answer', { pos: h.pos, choice: h.q.right }, team('b'))).s === 409 && (await anon.post(QZ + '/answer', { pos: h.pos, choice: 0 }, team('zz'))).s === 403 && (await anon.post(QZ + '/answer', { pos: h.pos + 1, choice: 0 }, team('c'))).s === 409, 'one answer a team, joined teams only, this question only');
    await kaz.post('/api/portal/game/quiz/next');
    const shut = await seen(team('a'));
    ok(shut.quiz.phase === 'closed' && !('right' in shut.quiz.q) && !('ok' in shut.me) && shut.me.picked === h.q.right && (await anon.post(QZ + '/answer', { pos: h.pos, choice: 0 }, team('c'))).s === 409, 'closed: no late answers, and the answer stays hidden until the end');
    if (last) return;
  };
  await play(false); await play(false); await play(false);
  await kaz.post('/api/portal/game/quiz/next');
  let sc = await seen(team('b'));
  ok(sc.quiz.phase === 'scores' && sc.quiz.board[0].name === 'Quizzy Rascals' && sc.quiz.board[0].score === 3 && sc.me.place === 2 && sc.quiz.q === null, 'after a round the scores go up, best first');
  await play(false); await play(false); await play(true);
  await kaz.post('/api/portal/game/quiz/next'); sc = await seen(team('a'));
  ok(sc.quiz.phase === 'final' && sc.me.place === 1 && sc.me.score === 6 && sc.quiz.board.length === 3, 'the final scores name the winner');
  ok((await anon.post(QZ + '/join', { name: 'Latecomers' }, team('d'))).s === 409, 'nobody joins a finished quiz');
  await kaz.post('/api/portal/game/quiz/next'); sc = await seen();
  ok(sc.quiz.phase === 'answers' && sc.quiz.answers.length === 6 && sc.quiz.answers.every((x: any) => x.right) && new Set(texts).size === 6, 'the answers are shown at the end, six different questions');
  ok((await kaz.post('/api/portal/game/quiz/next')).s === 409, 'nothing comes after the answers');
  await kaz.post('/api/portal/game/quiz/end');
  ok((await seen(team('a'))).quiz === null && (await hostView()).quiz === null, 'ending the quiz deletes it and its teams');
  // questions rest before they come back, and the clock closes a question by itself
  await kaz.post('/api/portal/game/quiz', { cats: ['Music'], rounds: 3, per: 15, secs: 1, reveal: true, restWeeks: 12 });
  await anon.post(QZ + '/join', { name: 'Clock Watchers' }, team('a'));
  await kaz.post('/api/portal/game/quiz/next'); hv = await hostView();
  const again: string[] = [];
  ok(hv.restWeeks === 12 && hv.quiz.secs === 1 && !texts.includes(hv.quiz.q.text + hv.quiz.q.pic), 'the next quiz starts with a question that has not been asked');
  await new Promise((r) => setTimeout(r, 2700));
  sc = await seen(team('a'));
  ok(sc.quiz.phase === 'closed' && sc.quiz.q.right === hv.quiz.q.right && (await anon.post(QZ + '/answer', { pos: 0, choice: 0 }, team('a'))).s === 409, 'when the clock runs out the question closes itself, and with the setting on the answer is shown');
  for (let i = 0; i < 130; i++) { const h = (await hostView()).quiz; if (h.q) again.push(h.q.text + h.q.pic); if (h.phase === 'final') break; await kaz.post('/api/portal/game/quiz/next'); if (h.phase === 'question') await new Promise((r) => setTimeout(r, 30)); }
  const unique = new Set(again);
  ok(unique.size === 45 && texts.filter((t) => unique.has(t)).length === 0, '45 more questions, none repeated and none from the quiz before');
  await kaz.post('/api/portal/game/quiz/end');
  // bingo, the wheel and the numbers draw
  const SH = '/api/portal/show', room = async () => (await anon.get('/api/p/karaoke-with-kaz/show')).j;
  ok((await dave.get(SH)).s === 403 && (await dave.post(SH + '/bingo')).s === 403, 'the other games need Pro too');
  ok((await kaz.post(SH + '/pick', { game: 'poker' })).s === 400 && (await kaz.post(SH + '/pick', { game: 'bingo' })).s === 200 && (await anon.get('/api/p/karaoke-with-kaz')).j.game === 'bingo' && (await room()).show === null, 'the host picks which game the code and the screen show');
  ok((await kaz.post(SH + '/bingo/call')).s === 409, 'no calling before a game is set up');
  await kaz.post(SH + '/bingo', { title: 'Friday bingo' });
  const c1 = (await kaz.post(SH + '/bingo/call')).j, c2 = (await kaz.post(SH + '/bingo/call')).j; let rm = await room();
  ok(rm.show.kind === 'bingo' && rm.show.called.length === 2 && rm.show.called[0] === c1.number && c1.number !== c2.number && c1.number >= 1 && c1.number <= 90 && !/order|seed/.test(JSON.stringify(rm)), 'bingo calls one number at a time, and the numbers to come never leave the server');
  const tix = (await kaz.get(SH + '/bingo/tickets?strips=2')).j;
  ok(tix.strips.length === 2 && tix.strips.every((s: any) => s.tickets.length === 6 && new Set(s.tickets.flat(2).filter(Boolean)).size === 90 && s.tickets.every((t: any) => t.every((row: any) => row.filter(Boolean).length === 5))), 'a printed strip is six tickets holding 1 to 90 once, five numbers to a row');
  let chk = (await kaz.post(SH + '/bingo/check', { ticket: '1-1' })).j;
  ok(chk.lines === 0 && chk.wins === false && JSON.stringify(chk.grid) === JSON.stringify(tix.strips[0].tickets[0]) && (await kaz.post(SH + '/bingo/check', { ticket: 'nine' })).s === 400, 'a ticket can be checked by its number, and matches the printed one');
  await kaz.post(SH + '/bingo/playing', { playing: 3 });
  for (let i = 0; i < 88; i++) await kaz.post(SH + '/bingo/call');
  chk = (await kaz.post(SH + '/bingo/check', { ticket: '2-6' })).j; rm = await room();
  ok(chk.lines === 3 && chk.wins === true && chk.missing.length === 0 && new Set(rm.show.called).size === 90 && rm.show.playing === 3 && (await kaz.post(SH + '/bingo/call')).s === 409, 'after ninety calls every ticket is a full house and nothing is left to call');
  await kaz.post(SH + '/pick', { game: 'wheel' });
  ok((await kaz.post(SH + '/wheel', { items: ['Only one'] })).s === 400 && (await kaz.post(SH + '/wheel/spin')).s === 409, 'a wheel needs at least two things on it');
  await kaz.post(SH + '/wheel', { items: ['Free drink', 'Sing a song', '', 'Spin again', 'Crisps'] });
  const sp = (await kaz.post(SH + '/wheel/spin')).j; rm = await room();
  ok(rm.show.kind === 'wheel' && rm.show.items.length === 4 && sp.i >= 0 && sp.i < 4 && rm.show.last === sp.i && rm.show.wait > 3000 && rm.show.wait <= 6000 && rm.show.spins === 1 && (await kaz.get(SH)).j.log[0].what === rm.show.items[sp.i], 'the wheel lands on one of its items and the result is recorded');
  await kaz.post(SH + '/pick', { game: 'draw' }); await kaz.post(SH + '/draw', { pool: 20, count: 5 });
  rm = await room();
  ok(rm.show.kind === 'draw' && rm.show.shown.length === 0 && rm.show.done === false && !/"numbers":\[\d/.test(JSON.stringify({ ...rm, show: { ...rm.show, past: [] } })), 'a numbers draw starts with every ball hidden');
  for (let i = 0; i < 5; i++) await kaz.post(SH + '/draw/next');
  rm = await room();
  ok(rm.show.done === true && new Set(rm.show.shown).size === 5 && rm.show.shown.every((n: number) => n >= 1 && n <= 20) && rm.show.past.length === 1 && (await kaz.post(SH + '/draw/next')).s === 409, 'five different numbers from twenty come out one at a time, and the result is kept');
  await kaz.post(SH + '/draw', { pool: 20, count: 5 });
  ok((await room()).show.shown.length === 0 && (await room()).show.past.length === 1 && (await kaz.get(SH)).j.log.length === 1, 'a new draw starts clean and keeps the record of the last one');
  // higher or lower with playing cards
  await kaz.post(SH + '/pick', { game: 'cards' });
  ok((await kaz.post(SH + '/cards/call', { call: 'higher' })).s === 409 && (await dave.post(SH + '/cards')).s === 403, 'no calling before the cards are dealt, and the card game needs Pro');
  await kaz.post(SH + '/cards', { title: 'Higher or lower', cards: 99 }); rm = await room();
  ok(rm.show.kind === 'cards' && rm.show.n === 8 && rm.show.cards.length === 1 && rm.show.over === '' && rm.show.back === '' && rm.show.mascot && !/"row"|"spare"/.test(JSON.stringify(rm)), 'a row is dealt with one card turned, and the cards to come never leave the server');
  ok((await kaz.post(SH + '/cards/call', { call: 'sideways' })).s === 400 && (await anon.post(SH + '/cards/call', { call: 'higher' })).s === 401, 'only higher or lower, and only from the host');
  const first = rm.show.cards[0], sw = await kaz.post(SH + '/cards/swap'); rm = await room();
  ok(sw.s === 200 && rm.show.cards.length === 1 && rm.show.swapped === true && (rm.show.cards[0].r !== first.r || rm.show.cards[0].s !== first.s) && (await kaz.post(SH + '/cards/swap')).s === 409, 'the card showing can be changed once a row');
  let rows = 0, won = 0, bust = 0, fair = true;
  while (rows < 40 && !(won && bust)) {   // play rows the sensible way until both endings have been seen
    await kaz.post(SH + '/cards', { cards: 3 }); rows++;
    for (;;) { const cs = (await room()).show.cards, was = cs[cs.length - 1].r, call = was >= 6 ? 'lower' : 'higher', r = (await kaz.post(SH + '/cards/call', { call })).j;
      if (r.right !== (call === 'higher' ? r.card.r > was : r.card.r < was) || r.pair !== (r.card.r === was)) fair = false;
      if (r.over) { if (r.over === 'won') won++; else bust++; break; } }
  }
  rm = await room(); const cardLog = (await kaz.get(SH)).j.log;
  ok(fair && won > 0 && bust > 0 && rm.show.over !== '' && cardLog.length === Math.min(30, rows) && (await kaz.post(SH + '/cards/call', { call: 'higher' })).s === 409, 'a right call turns the next card, a wrong call or a pair ends the row, and each row is recorded');
  ok(new Set(rm.show.cards.map((c: any) => c.r + '-' + c.s)).size === rm.show.cards.length && rm.show.cards.every((c: any) => c.r >= 0 && c.r <= 12 && c.s >= 0 && c.s <= 3), 'every card in a row is a different card from one pack');
  const cpng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  ok((await kaz.post(SH + '/cards/logo', { dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+' })).s === 400 && (await kaz.post(SH + '/cards/logo', { dataUrl: cpng.replace('image/png', 'image/jpeg') })).s === 400 && (await anon.post(SH + '/cards/logo', { dataUrl: cpng })).s === 401, 'the card-back picture must be a real PNG, JPG or WebP, sent by the host');
  const up = await kaz.post(SH + '/cards/logo', { dataUrl: cpng }); await kaz.post(SH + '/cards/back', { back: 'logo' }); rm = await room();
  ok(up.s === 200 && /^\/uploads\/cards-\d+-[\w-]+\.png$/.test(up.j.cardLogo) && rm.show.back === up.j.cardLogo && (await kaz.get(SH)).j.cardLogo === up.j.cardLogo && (await anon.get(up.j.cardLogo)).s === 200, 'a venue can put its own logo on the backs of the cards');
  await kaz.post(SH + '/cards/logo/remove'); rm = await room();
  ok(rm.show.back === '' && (await kaz.get(SH)).j.cardLogo === '' && (await anon.get(up.j.cardLogo)).s === 404, 'taking the logo off puts the mascot back and removes the file');
  await kaz.post(SH + '/end'); await kaz.post(SH + '/pick', { game: 'quiz' });
  ok((await room()).show === null, 'ending a game clears it');
  {
  // the host's own quiz questions, with a picture
  const OWN = '/api/portal/game/own';
  ok((await dave.get(OWN)).s === 403 && (await anon.post(OWN, { q: 'x' })).s === 401, 'own questions need Pro and a sign-in');
  ok((await kaz.post(OWN, { q: 'Which bridge is this?', a: 'Tyne Bridge', w: ['Swing Bridge', 'High Level Bridge'] })).s === 400 && (await kaz.post(OWN, { q: 'Which bridge is this?', a: 'Tyne Bridge', w: ['Swing Bridge', 'tyne bridge', 'Redheugh Bridge'] })).s === 400, 'an own question needs four different answers');
  const oq = await kaz.post(OWN, { q: 'Which bridge is this?', a: 'Tyne Bridge', w: ['Swing Bridge', 'High Level Bridge', 'Redheugh Bridge'], pic: cpng });
  ok((await kaz.post(OWN, { q: 'Which bridge is that?', a: 'A', w: ['B', 'C', 'D'], pic: 'data:image/svg+xml;base64,PHN2Zy8+' })).s === 400 && (await kaz.post(OWN, { q: 'Which bridge is that?', a: 'A', w: ['B', 'C', 'D'], pic: cpng.replace('image/png', 'image/webp') })).s === 400, 'a question picture must be a real PNG, JPG or WebP');
  const pasted = await kaz.post(OWN + '/paste', { text: 'What year did the pub open? | 1894 | 1902 | 1877 | 1921\nWho pulls the best pint?\tMags\tDave\tKaz\tNobody\nthis line is wrong\nWhat is the bar snack of the house? | Scratchings | Crisps | Nuts | Olives\nHow many pumps are on the bar? | Six | Four | Eight | Ten' });
  let mineQ = (await kaz.get(OWN)).j.questions;
  ok(oq.s === 200 && pasted.j.added === 4 && pasted.j.skipped.length === 1 && pasted.j.skipped[0].line === 3 && mineQ.length === 5 && /^\/uploads\/quiz-\d+-[\w-]+\.png$/.test(mineQ[4].pic) && (await anon.get(mineQ[4].pic)).s === 200, 'own questions are added one at a time with a picture, or pasted in bulk with bad lines reported');
  let hv = await hostView();
  ok(hv.own === 5 && hv.cats.some((c: any) => c.name === 'Your own questions' && c.count === 5), 'own questions show as a category of their own');
  ok((await kaz.post('/api/portal/game/quiz', { cats: ['Your own questions'], rounds: 1, per: 6, secs: 10 })).s === 400, 'a quiz cannot ask for more own questions than there are');
  ok((await kaz.post('/api/portal/game/quiz', { cats: ['Your own questions'], rounds: 1, per: 5, secs: 10, reveal: true })).s === 200, 'a quiz can be made from own questions alone');
  await kaz.post('/api/portal/game/quiz/next'); let pics = 0, ownSeen = 0;   // nobody has joined: the room answers out loud
  for (let i = 0; i < 5; i++) { const z = (await seen()); if (z.quiz?.q) { ownSeen++; if (z.quiz.q.pic?.startsWith('/uploads/quiz-')) pics++; if (z.quiz.q.cat !== 'Your own questions') ownSeen = -99; } await kaz.post('/api/portal/game/quiz/next'); await kaz.post('/api/portal/game/quiz/next'); }
  ok(ownSeen === 5 && pics === 1, 'an own-question quiz runs with no teams joined, and its picture reaches the room');
  await kaz.post('/api/portal/game/quiz/end');
  ok((await dave.post(`${OWN}/${mineQ[4].id}/delete`)).s === 403 && (await kaz.post(`${OWN}/${mineQ[4].id}/delete`)).s === 200 && (await kaz.get(OWN)).j.questions.length === 4, 'an own question can be removed, by its owner only');
  // bingo with the venue's own tickets, and music bingo
  await kaz.post(SH + '/pick', { game: 'bingo' }); await kaz.post(SH + '/bingo', { title: 'Own books', own: true });
  ok((await room()).show.own === true, 'bingo can be set up for the venue’s own tickets');
  await kaz.post(SH + '/pick', { game: 'tunes' });
  const songs = Array.from({ length: 40 }, (_, i) => `Song number ${i + 1} - Artist ${i % 7}`).join('\n');
  ok((await kaz.post(SH + '/tunes', { songs: 'One - A\nTwo - B' })).s === 400 && (await dave.post(SH + '/tunes', { songs })).s === 403, 'music bingo needs at least thirty songs, and Pro');
  ok((await kaz.post(SH + '/tunes', { title: 'Music bingo', songs: songs + '\nSong number 1 - Artist 0' })).s === 200, 'music bingo is set up from a pasted list');
  rm = await room(); let hs = (await kaz.get(SH)).j;
  ok(rm.show.kind === 'tunes' && rm.show.total === 40 && rm.show.played === 0 && rm.show.gone.length === 0 && hs.tunes.now === null && !!hs.tunes.next.t && !JSON.stringify(rm).includes(hs.tunes.next.t), 'the room is not told which song is coming; the host is');
  const first = hs.tunes.next.t; await kaz.post(SH + '/tunes/next'); rm = await room();
  ok(rm.show.played === 1 && rm.show.gone.length === 0 && !JSON.stringify(rm).includes(first), 'the song playing now is not named to the room');
  await kaz.post(SH + '/tunes/next'); rm = await room();
  ok(rm.show.played === 2 && rm.show.gone.length === 1 && rm.show.gone[0].t === first, 'a song is named once the next one starts');
  const cardsA = (await kaz.get(SH + '/tunes/cards?count=30')).j.cards, cardsB = (await kaz.get(SH + '/tunes/cards?count=30')).j.cards;
  ok(cardsA.length === 30 && cardsA.every((c: any) => c.grid.length === 3 && c.grid.every((r: any) => r.length === 5) && new Set(c.grid.flat().map((x: any) => x.t)).size === 15) && JSON.stringify(cardsA) === JSON.stringify(cardsB) && new Set(cardsA.map((c: any) => JSON.stringify(c.grid))).size === 30, 'every printed card has fifteen different songs, no two cards match, and a reprint gives the same cards');
  for (let i = 2; i < 40; i++) await kaz.post(SH + '/tunes/next');
  const chk = (await kaz.post(SH + '/tunes/check', { card: 7 })).j;
  ok(chk.lines === 3 && chk.wins === true && (await kaz.post(SH + '/tunes/next')).s === 409 && (await kaz.post(SH + '/tunes/check', { card: 999 })).s === 400, 'once every song has played, any card checks as a full house');
  await kaz.post(SH + '/end'); await kaz.post(SH + '/pick', { game: 'quiz' });
  // the no-show step and the in-the-room code, on a fresh account
  const mo = client(); await signIn(mo, '/api/signup', { email: 'mo@example.com', name: 'Mo Sings', kind: 'presenter', town: 'Leeds', host: 'Mo' });
  const MP = '/api/p/mo-sings'; await mo.patch('/api/portal/settings', { roomCheck: true }); await mo.post('/api/portal/night/open', { venue: 'The Crown' });
  let md = (await mo.get('/api/portal/desk')).j;
  ok(/^\d{3}$/.test(md.roomCode) && (await anon.get(MP + '/screen')).j.roomCode === '' && (await mo.get(MP + '/screen')).j.roomCode === md.roomCode, 'tonight’s code is on the host’s desk and their own TV, and not on a screen opened by anyone else');
  const wrong = md.roomCode === '111' ? '222' : '111';
  ok((await anon.post(MP + '/requests', { name: 'Ann', title: 'Jolene' }, tok('m1'))).s === 428 && (await anon.post(MP + '/requests', { name: 'Ann', title: 'Jolene', code: wrong }, tok('m1'))).s === 428, 'a first request needs tonight’s code');
  ok((await anon.post(MP + '/requests', { name: 'Ann', title: 'Jolene', code: md.roomCode }, tok('m1'))).s === 200 && (await anon.post(MP + '/requests', { name: 'Ann', title: 'Valerie' }, tok('m1'))).s === 200, 'the code is asked once for each phone');
  for (const [n, t] of [['Bez', 'Angels'], ['Cal', 'Yellow'], ['Dee', 'Hello']]) await anon.post(MP + '/requests', { name: n, title: t, code: md.roomCode }, tok('m' + n));
  md = (await mo.get('/api/portal/desk')).j; for (const r of md.pending) await mo.post(`/api/portal/requests/${r.id}/accept`);
  await mo.post('/api/portal/next'); md = (await mo.get('/api/portal/desk')).j; const order0 = md.queue.map((r: any) => r.who + ':' + r.title);
  const ns = await mo.post(`/api/portal/requests/${md.queue[0].id}/noshow`); md = (await mo.get('/api/portal/desk')).j;
  ok(ns.j.dropped === false && md.queue[0].singing && md.queue.map((r: any) => r.who + ':' + r.title).join() === [order0[1], order0[2], order0[0], ...order0.slice(3)].join() && md.queue[2].misses === 1, 'a no-show drops two places and the next singer is called');
  const st1 = (await anon.get(MP + '/state', tok('mBez'))).j.mine.find((x: any) => x.title === 'Angels');   // Bez was the one called: Ann's first song had already been sung
  ok(/not there/.test(st1.message) && st1.status === 'queued', 'the singer’s phone says they were called and missed it');
  await mo.post('/api/portal/undo'); md = (await mo.get('/api/portal/desk')).j;
  ok(md.queue.map((r: any) => r.who + ':' + r.title).join() === order0.join() && md.queue[0].misses === 0 && md.queue[0].singing, 'a no-show can be undone');
  await mo.post(`/api/portal/requests/${md.queue[0].id}/noshow`); await mo.post('/api/portal/next'); await mo.post('/api/portal/next'); md = (await mo.get('/api/portal/desk')).j;
  const again = md.queue[0]; const ns2 = await mo.post(`/api/portal/requests/${again.id}/noshow`); md = (await mo.get('/api/portal/desk')).j;
  ok(again.misses === 1 && ns2.j.dropped === true && !md.queue.some((r: any) => r.id === again.id) && again.who === 'Bez' && /called twice/.test((await anon.get(MP + '/state', tok('mBez'))).j.mine.find((x: any) => x.title === 'Angels').message), 'a second no-show takes the singer off the list and tells them why');
  ok((await mo.post(`/api/portal/requests/${md.queue[1]?.id || 0}/noshow`)).s === 404, 'only the singer who has been called can be marked a no-show');
  // posters: the small line above the headline
  await mo.patch('/api/portal/settings', { poster: { kicker: 'Quiz <b>night</b>', headline: 'Join the quiz', message: 'Scan to enter your team.', colour: '#FFD23F', layout: 'mats' } });
  const po = (await mo.get('/api/portal/me')).j.account.poster;
  ok(po.kicker === 'Quiz b night /b' || po.kicker === 'Quiz night' || !/[<>]/.test(po.kicker) && po.headline === 'Join the quiz' && po.layout === 'mats', 'a poster keeps its small line, headline and layout, with markup stripped');
  // help tickets and the ideas box
  const HP = '/api/portal/help';
  ok((await anon.get(HP)).s === 401 && (await mo.get('/api/admin/help')).s === 403 && (await mo.post(HP, { kind: 'issue', subject: 'x', body: 'short' })).s === 400, 'tickets need a sign-in, a subject and some detail; the admin list is for admins');
  const t1 = await mo.post(HP, { kind: 'issue', subject: 'The TV screen stopped updating', body: 'On Friday the screen froze after the third singer.\nI had to refresh it.' });
  const t2 = await mo.post(HP, { kind: 'idea', subject: 'A snack round', body: 'Name that pub snack from a close-up photo, on the TV.' });
  ok(t1.s === 200 && t2.s === 200 && (await mo.get(HP)).j.tickets.length === 2 && (await kaz.get(HP)).j.tickets.length === 0 && (await kaz.post(`${HP}/${t1.j.id}/note`, { body: 'not mine' })).s === 404, 'a customer sees their own tickets and ideas, and nobody else’s');
  let all = (await boss.get('/api/admin/help')).j;
  ok(all.tickets.length === 2 && all.tickets[0].account.name === 'Mo Sings' && all.tickets.find((t: any) => t.id === t1.j.id).body.includes('\n'), 'admin sees every ticket with the account it came from, line breaks kept');
  await boss.patch(`/api/admin/help/${t1.j.id}`, { status: 'in progress', note: 'Thanks. Which browser was the TV using?' });
  await boss.patch(`/api/admin/help/${t2.j.id}`, { decision: 'bespoke', price: '£150 one-off', note: 'We can build that for you.' });
  await boss.patch(`/api/admin/help/${t1.j.id}`, { decision: 'everyone', status: 'nonsense' });
  let mineT = (await mo.get(HP)).j.tickets; const iss = mineT.find((t: any) => t.id === t1.j.id), idea = mineT.find((t: any) => t.id === t2.j.id);
  ok(iss.status === 'in progress' && iss.decision === '' && iss.notes.length === 1 && iss.notes[0].who === 'yerup' && idea.decision === 'bespoke' && idea.price === '£150 one-off' && idea.notes[0].body === 'We can build that for you.', 'the customer sees the reply, the status and, for an idea, the decision and price; a problem cannot be given a decision');
  await boss.patch(`/api/admin/help/${t1.j.id}`, { status: 'done' }); await mo.post(`${HP}/${t1.j.id}/note`, { body: 'It was Chrome. It has happened again.' });
  ok((await mo.get(HP)).j.tickets.find((t: any) => t.id === t1.j.id).status === 'open' && (await boss.get('/api/admin/help')).j.tickets[0].id === t1.j.id, 'a reply from the customer reopens a finished ticket and puts it back at the top');
  // the care home plan
  const moId = (await boss.get('/api/admin/accounts')).j.accounts.find((a: any) => a.slug === 'mo-sings').id;
  await boss.patch(`/api/admin/accounts/${moId}`, { plan: 'care' }); const cg = (await mo.get('/api/portal/game')).j;
  ok(cg.pro === true && cg.gameshow === true && (await anon.get(MP)).j.gameshow === true && (await mo.post(SH + '/bingo', { title: 'Lounge bingo', own: true })).s === 200, 'a care home account has the games and opens straight into them');
  await boss.patch(`/api/admin/accounts/${moId}`, { plan: '' }); ok((await mo.get('/api/portal/game')).j.gameshow === false, 'taking the care plan away puts the code back to song requests');
  }
  await boss.patch(`/api/admin/accounts/${kazId}`, { plan: 'venues' });
  ok((await hostView()).pro === true, 'the Venues Pro plan carries Pro');
  await boss.patch(`/api/admin/accounts/${kazId}`, { plan: '' });
  ok((await anon.get('/api/p/karaoke-with-kaz')).j.gameshow === false && (await seen()).on === false, 'without Pro the code opens song requests again');
  // the horse race and The Last Box, both part of gameshow mode
  ok((await dave.post('/api/portal/race/open')).s === 403 && (await dave.post('/api/portal/boxes/start')).s === 403, 'the race and the boxes come with Pro');
  await boss.patch(`/api/admin/accounts/${kazId}`, { plan: 'pro' });
  await kaz.post('/api/portal/game/mode', { gameshow: true }); await kaz.post('/api/portal/show/pick', { game: 'race' });
  const tv = async () => (await anon.get('/api/p/karaoke-with-kaz/screen')).j.race;
  ok((await anon.get('/api/portal/race')).s === 401 && (await anon.post('/api/portal/race/start')).s === 401, 'only a signed-in host can reach the race');
  ok((await tv()) === null && (await kaz.post('/api/portal/race/start')).s === 409, 'no race until the runners are shown');
  await kaz.post('/api/portal/race/open', { prize: '£40', cause: 'The hospice' });
  await kaz.post('/api/portal/race/names', { backers: ['Dave, Mo', '', 'Priya'] });
  let rt = await tv();
  ok(rt.stage === 'lineup' && rt.backers.length === 8 && rt.backers[0].join() === 'Dave,Mo' && rt.backers[2][0] === 'Priya' && rt.prize === '£40' && !('order' in rt) && !('seed' in rt), 'the screen shows the runners and names, with several people on one horse, and nothing about the result');
  const drawn = rt.names; await kaz.post('/api/portal/race/redraw'); await kaz.post('/api/portal/race/names', { prize: '75' }); rt = await tv();
  ok(drawn.length === 8 && new Set(drawn).size === 8 && rt.names.length === 8 && !rt.names.some((n: string) => drawn.includes(n)) && rt.backers[2][0] === 'Priya', 'eight different horse names are drawn from the bank, and drawing again gives new ones and keeps the players');
  ok(rt.prize === '£75', 'the host sets the prize for the race'); const kept = rt.names;
  // picking on a phone
  const P = '/api/p/karaoke-with-kaz', ph = (n: string) => ({ 'x-singer': ('racephone-' + n).padEnd(24, 'x') }), pick = (n: string, name: string, horse: any, more = {}) => anon.post(P + '/race/pick', { name, horse, ...more }, ph(n)), mine = async (n: string) => (await anon.get(P + '/show', ph(n))).j.runners;
  ok((await pick('a', 'Zoe', 2)).s === 200 && (await pick('b', 'Ali', 2)).s === 200 && (await tv()).backers[2].join() === 'Priya,Zoe,Ali' && (await mine('a')).me.horse === 2 && (await mine('c')).me === null, 'people pick on their phones, and any number can be on one horse');
  ok((await pick('a', 'Zoe', 5)).s === 200 && (await tv()).backers[5].join() === 'Zoe' && (await tv()).backers[2].join() === 'Priya,Ali', 'they can change their mind before the off');
  ok((await pick('c', 'zoe', 1)).s === 409 && (await pick('c', 'dave', 1)).s === 409 && (await pick('c', '', 1)).s === 400 && (await pick('c', 'Cat', 8)).s === 400 && (await pick('c', 'Cat', '1')).s === 400, 'two people cannot have the same name, and a pick needs a name and a horse');
  const cr = (await kaz.get('/api/portal/race')).j.crowd.find((c: any) => c.name === 'Ali'); await kaz.post('/api/portal/race/drop', { id: cr.id }); ok((await tv()).backers[2].join() === 'Priya', 'the host can take a name off');
  await kaz.post('/api/portal/race/names', { phones: false }); ok((await pick('c', 'Cat', 1)).s === 409 && (await mine('c')).phones === false, 'the host can turn picking on phones off'); await kaz.post('/api/portal/race/names', { phones: true });
  await kaz.post('/api/portal/race/names', { kind: 'grannies', sky: 'snow', jumps: true }); rt = await tv(); ok(rt.kind === 'grannies' && rt.sky === 'snow' && rt.jumps === true && !rt.names.some((n: string) => kept.includes(n)) && rt.backers[5].join() === 'Zoe', 'the host changes the runners and the weather, and everyone keeps their number');
  await kaz.post('/api/portal/race/names', { kind: 'constructor', sky: '__proto__', jumps: 'yes' }); rt = await tv(); ok(rt.kind === 'grannies' && rt.sky === 'snow' && rt.jumps === true, 'runners and weather that do not exist are ignored'); const locked = rt.names;
  const off = await kaz.post('/api/portal/race/start', { backers: ['Dave', 'Mo', 'Priya, Pat'] }); rt = await tv();
  ok(off.s === 200 && off.j.stage === 'running' && off.j.order === null && !JSON.stringify((await kaz.get('/api/portal/me')).j).includes('"order"') , 'the desk is not told the winner while the race runs');
  const phone = (await anon.get('/api/p/karaoke-with-kaz/show')).j;
  ok(phone.runners.off === true && phone.runners.backers[2].join() === 'Priya,Pat' && phone.runners.order === null && phone.runners.stage === 'running' && !('seed' in phone.runners), 'a phone sees who has which horse, and nothing about the result');
  await kaz.post('/api/portal/show/pick', { game: 'wheel' }); ok((await tv()) === null && (await anon.get('/api/p/karaoke-with-kaz/show')).j.runners === null, 'the race is on the TV only while it is the game picked'); await kaz.post('/api/portal/show/pick', { game: 'race' });
  await kaz.post('/api/portal/game/mode', { gameshow: false }); ok((await tv()) === null, 'and only in gameshow mode'); await kaz.post('/api/portal/game/mode', { gameshow: true });
  ok([...rt.order].sort().join('') === '01234567' && rt.elapsed < 0 && rt.ms >= 43500 && rt.ms < 47000 && rt.backers[1][0] === 'Mo' && rt.backers[5][0] === 'Zoe', 'the screen gets a full finishing order and a race of about 45 seconds');
  ok(!JSON.stringify((await boss.get('/api/admin/accounts')).j).includes('"seed"'), 'nor is the admin list');
  ok(rt.names.join() === locked.join() && (await kaz.post('/api/portal/race/redraw')).s === 409, 'the horse names are locked at the off');
  ok((await kaz.post('/api/portal/race/names', { backers: ['Late'] })).s === 409 && (await kaz.post('/api/portal/race/start')).s === 409 && (await kaz.post('/api/portal/race/open')).s === 409 && (await pick('c', 'Cat', 1)).s === 409 && (await tv()).backers[0][0] === 'Dave', 'names are locked and the race cannot be run again until it is over');
  ok((await anon.post(P + '/race/cheer', { horse: 5, n: 7 }, ph('a'))).j.ok === true && (await anon.post(P + '/race/cheer', { horse: 5, n: 9e9 }, ph('b'))).j.ok === true && (await tv()).cheers[5] === 19 && (await tv()).order.join() === rt.order.join(), 'cheering fills the meter, a few taps at a time, and leaves the result alone');
  const shut = await kaz.post('/api/portal/race/close');
  ok((await tv()) === null && shut.j.backers.join('') === '' && shut.j.past.length === 0, 'stopping a race clears the names and gives it no winner');
  ok((await anon.post(P + '/race/cheer', { horse: 5, n: 7 }, ph('a'))).j.ok === false && (await pick('a', 'Zoe', 1)).s === 409 && (await mine('a')) === null, 'nothing to pick or cheer once it is closed');
  // a race night
  const three = [{ title: 'The Dog and Duck Stakes', kind: 'pigs', prize: '20' }, { title: '', sky: 'rain' }, { title: 'The Grand Final', sky: 'night', jumps: true }];
  ok((await kaz.post('/api/portal/race/night', { name: 'Test', races: three.slice(0, 2) })).s === 400 && (await kaz.post('/api/portal/race/night/next')).s === 409, 'a race night needs at least three races');
  const rn = (await kaz.post('/api/portal/race/night', { name: 'Hospice night', cause: 'The hospice', races: three })).j; rt = await tv();
  ok(rn.night.of === 3 && rn.night.races[1].title === 'Race 2' && rt.title === 'The Dog and Duck Stakes' && rt.kind === 'pigs' && rt.prize === '£20' && rt.night.race === 1 && !rt.night.final, 'a race night puts its first race up');
  ok((await kaz.post('/api/portal/race/night/next')).s === 409, 'and a race cannot be skipped'); await kaz.post('/api/portal/race/start'); await kaz.post('/api/portal/race/close'); const re = (await kaz.post('/api/portal/race/night/next')).j;
  ok(re.stage === 'lineup' && re.night.race === 1 && re.title === 'The Dog and Duck Stakes', 'a race that was stopped is put up again'); await kaz.post('/api/portal/race/night/board'); rt = await tv(); ok(rt.stage === 'board' && rt.board.length === 0 && rt.over === false, 'the leaderboard goes on the screen');
  await kaz.post('/api/portal/race/night/end'); ok((await tv()) === null && (await kaz.get('/api/portal/race')).j.night === null, 'the host can call the night off');
  await kaz.post('/api/portal/night/open', { venue: 'The Ship' }); await kaz.post('/api/portal/race/open'); await kaz.post('/api/portal/race/names', { backers: ['Dave'] }); await kaz.post('/api/portal/night/end');
  ok((await tv()) === null && !JSON.stringify((await kaz.get('/api/portal/race')).j).includes('Dave'), 'ending the night clears the names on a race');
  // The Last Box
  await kaz.post('/api/portal/show/pick', { game: 'boxes' });
  const G = '/api/portal/boxes', bx = async () => (await anon.get('/api/p/karaoke-with-kaz/screen')).j.boxes, six = ['Beermat', 'Crisps', 'Pint', 'Pizza', 'Roast', 'Dinner'];
  /* The next step, as soon as the pub screen has finished the last one. */
  const turn = async (what: string, body: any = {}) => { for (let i = 0; i < 80; i++) { const r = await kaz.post(`${G}/${what}`, body); if (r.s !== 409 || !/moment/.test(r.j.error)) return r; await new Promise((ok) => setTimeout(ok, 200)); } throw new Error('still waiting to ' + what); };
  ok((await anon.get(G)).s === 401 && (await anon.post(G + '/start')).s === 401 && (await anon.post(G + '/open', { box: 1 })).s === 401, 'only a signed-in host can reach the box game');
  const fresh = await kaz.get(G); ok(fresh.j.game === null && fresh.j.setup.prizes.length === 12 && (await bx()) === null, 'no game to begin with, and twelve empty boxes');
  ok((await kaz.post(G + '/start', { player: 'Jo' })).s === 400, 'every box needs a prize before the start');
  await kaz.post(G + '/setup', { prizes: six, first: 2, then: 9, caller: 'The Boss <b>', title: '' }); const kept2 = (await kaz.get(G)).j.setup;
  ok(kept2.prizes.join() === six.join() && kept2.first === 2 && kept2.caller === 'The Boss b' && kept2.title === 'The Last Box', 'the prizes and rules are saved, and tidied');
  ok((await kaz.post(G + '/setup', { prizes: Array(40).fill('x') })).j.setup.prizes.length === 22 && (await kaz.post(G + '/setup', { prizes: ['x'] })).j.setup.prizes.length === 6, 'from six boxes to twenty-two');
  const go1 = await kaz.post(G + '/start', { prizes: six, player: 'Jo' }), secret = (x: any) => !JSON.stringify(x).includes('"inside":[') ; let tb = await bx();
  ok(go1.s === 200 && go1.j.game.stage === 'pick' && secret(go1.j) && tb.player === 'Jo' && tb.inside === null && tb.opened.length === 0, 'the game starts, and neither the desk nor the screen is told what is in the boxes');
  ok(!JSON.stringify((await kaz.get('/api/portal/me')).j).includes('"boxes":') && !JSON.stringify((await boss.get('/api/admin/accounts')).j).includes('"boxes":'), 'nor does it slip out with the account');
  ok((await kaz.post(G + '/open', { box: 1 })).s === 409 && (await kaz.post(G + '/start')).s === 409, 'nothing out of turn');
  ok((await kaz.post(G + '/mine', { box: 6 })).s === 400 && (await kaz.post(G + '/mine', { box: '1' })).s === 400 && (await kaz.post(G + '/mine', {})).s === 400, 'only a real box can be chosen');
  await turn('mine', { box: 0 }); ok((await turn('open', { box: 0 })).s === 409, "the player's own box stays shut");
  const o1 = await turn('open', { box: 3 }); tb = await bx();
  ok(o1.s === 200 && o1.j.game.shown.length === 0 && tb.opened.length === 1 && tb.opened[0].box === 3 && tb.inside === null, 'the screen is told what is in an opened box, and the desk waits for the lid');
  ok((await kaz.post(G + '/open', { box: 4 })).s === 409, 'a second tap has to wait for the first box');
  const o2 = await turn('open', { box: 1 }); ok(o2.j.game.stage === 'offer' && o2.j.game.shown.length === 1 && (await turn('open', { box: 2 })).s === 409, 'after the first round it is time for an offer');
  ok((await turn('take')).s === 409 && (await turn('offer', { offer: '  ' })).s === 400, 'an offer has to be made before it can be taken');
  const of = await turn('offer', { offer: 'Two pints' }); ok(of.j.game.offer === 'Two pints' && (await bx()).offer === 'Two pints', 'the offer goes to the screen');
  const on = await turn('on'); ok(on.j.game.stage === 'open' && on.j.game.refused[0] === 'Two pints' && on.j.game.toGo === 2, 'turned down, the game goes on, and stops short of the last two');
  await turn('open', { box: 2 }); const o4 = await turn('open', { box: 5 }); ok(o4.j.game.stage === 'offer' && o4.j.game.others === 1, 'one more offer with two boxes left');
  const fin = await turn('on'); ok(fin.j.game.stage === 'final' && (await turn('open', { box: 4 })).s === 409, 'then only the last two');
  const end = await turn('last', { swap: true }); tb = await bx();
  ok(end.j.game.stage === 'over' && end.j.game.won === '' && tb.mine === 4 && tb.swapped && tb.won === six[tb.inside[4]] && [...tb.inside].sort().join() === '0,1,2,3,4,5' && tb.opened.every((x: any) => tb.inside[x.box] === x.prize), 'a swap wins what was in the other box, and every box held what it showed');
  ok((await kaz.post(G + '/close')).j.game === null && (await bx()) === null && (await kaz.get(G)).j.setup.prizes.join() === six.join(), 'closing takes it off the screen and keeps the prizes');
  await kaz.post('/api/portal/night/open', { venue: 'The Ship' }); await kaz.post(G + '/start', { player: 'Dave' }); await kaz.post('/api/portal/night/end'); const last = await kaz.get(G);
  ok((await bx()) === null && last.j.game === null && last.j.setup.prizes.join() === six.join(), 'ending the night ends the game and keeps the prizes');
  await kaz.post(G + '/start', { first: 1, player: 'Mo' }); await turn('mine', { box: 2 }); await turn('open', { box: 0 }); await turn('offer', { offer: 'A pizza' }); const got = await turn('take');
  ok(got.j.game.stage === 'over' && got.j.game.won === 'A pizza' && got.j.game.by === 'offer' && secret(got.j) && (await bx()).inside === null, 'taking an offer wins it, and the boxes stay shut'); const rev = await turn('reveal');
  ok(rev.s === 200 && rev.j.game.inside.length === 6 && rev.j.game.won === 'A pizza' && (await turn('reveal')).s === 409, 'then the host can show what was in them'); await kaz.post(G + '/close');
  await kaz.post('/api/portal/show/pick', { game: 'quiz' }); await kaz.post('/api/portal/game/mode', { gameshow: false });
  await kaz.post('/api/auth/signout'); ok((await kaz.get('/api/portal/me')).s === 401, 'sign out');
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
