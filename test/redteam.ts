// Attack tests: everything here is something an outsider, a singer, a rival account or a member of bar staff might try.
export {};
// Each line states what MUST be true. Run with test/redteam.sh, which starts throwaway servers with in-memory databases.
const B = process.env.BASE || 'http://127.0.0.1:3981', S = process.env.SECURE_BASE || 'http://127.0.0.1:3982';
let pass = 0, fail = 0; const failed: string[] = [];
const ok = (c: any, m: string) => { if (c) pass++; else { fail++; failed.push(m); console.log('  FAIL:', m); } };
function client(base = B) {
  let cookie = '';
  const call = async (method: string, path: string, body?: any, headers: any = {}, raw?: string) => {
    const r = await fetch(base + path, { method, redirect: 'manual', headers: { ...(raw === undefined ? { 'content-type': 'application/json' } : {}), cookie, ...headers }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { /* not JSON */ }
    return { s: r.status, j, text, h: r.headers, setCookie: sc || '' };
  };
  return { get: (p: string, h?: any) => call('GET', p, undefined, h), post: (p: string, b?: any, h?: any) => call('POST', p, b ?? {}, h), patch: (p: string, b: any) => call('PATCH', p, b), del: (p: string) => call('DELETE', p),
    raw: (method: string, p: string, body: string, h: any = {}) => call(method, p, undefined, h, body), setCookie: (c: string) => { cookie = c; }, cookie: () => cookie };
}
const tok = (n: string) => ({ 'x-singer': ('redteam-singer-' + n).padEnd(24, 'x') });
const tokenOf = (link: string) => new URL(link).hash.replace(/^#t=/, '') || new URL(link).searchParams.get('token') || '';
async function signIn(c: any, path: string, body: any) { const r = await c.post(path, body); if (!r.j?.devLink) return r; const u = new URL(r.j.devLink); return u.hash.startsWith('#t=') ? c.post('/api/auth/complete', { token: tokenOf(r.j.devLink) }) : c.get(u.pathname + u.search); }
const linkFor = async (c: any, email: string) => (await c.post('/api/auth/request', { email })).j.devLink as string;

(async () => {
  const anon = client(), ann = client(), bob = client(), staff = client(), boss = client();
  await signIn(ann, '/api/signup', { email: 'ann@example.com', name: 'Ann Sings', kind: 'presenter', town: 'Leeds', host: 'Ann' });
  await signIn(bob, '/api/signup', { email: 'bob@example.com', name: 'The Rival Arms', kind: 'pub', town: 'York' });
  await signIn(boss, '/api/auth/request', { email: 'boss@example.com' });
  const annMe = (await ann.get('/api/portal/me')).j, bobMe = (await bob.get('/api/portal/me')).j;
  ok(annMe?.account?.slug === 'ann-sings' && bobMe?.account?.slug === 'the-rival-arms', 'setup: two separate accounts exist');

  /* ---------- 1. nobody gets in without signing in ---------- */
  const closed: [string, string][] = [['GET', '/api/portal/me'], ['GET', '/api/portal/desk'], ['GET', '/api/portal/trends'], ['GET', '/api/portal/people'], ['GET', '/api/portal/nights'], ['GET', '/api/portal/songs'], ['POST', '/api/portal/night/open'], ['POST', '/api/portal/next'],
    ['PATCH', '/api/portal/settings'], ['DELETE', '/api/portal/songs'], ['POST', '/api/portal/billing/checkout'], ['POST', '/api/portal/billing/manage'], ['GET', '/api/admin/accounts'], ['GET', '/api/admin/activity'], ['GET', '/api/admin/trends'], ['POST', '/api/admin/accounts'], ['POST', '/api/admin/act/1'], ['PATCH', '/api/admin/accounts/1'], ['POST', '/api/admin/accounts/1/logo']];
  let leaks = 0; for (const [m, p] of closed) { const r = await (anon as any)[m === 'GET' ? 'get' : m === 'POST' ? 'post' : m === 'PATCH' ? 'patch' : 'del'](p, {}); if (r.s !== 401) { leaks++; console.log('   open without sign-in:', m, p, r.s); } }
  ok(leaks === 0, `all ${closed.length} private routes refuse a visitor who is not signed in`);
  let adminLeaks = 0; for (const [m, p] of closed.filter(([, p]) => p.startsWith('/api/admin'))) { const r = await (ann as any)[m === 'GET' ? 'get' : m === 'POST' ? 'post' : 'patch'](p, {}); if (r.s !== 403) { adminLeaks++; console.log('   admin route open to a customer:', m, p, r.s); } }
  ok(adminLeaks === 0, 'a signed-in customer is refused on every admin route');
  ok((await anon.get('/api/portal/me', { cookie: 'yu_s=' + 'A'.repeat(43) })).s === 401 && (await anon.get('/api/portal/me', { cookie: "yu_s=' or 1=1--" })).s === 401 && (await anon.get('/api/portal/me', { cookie: 'yu_s=%E0%A4%A' })).s !== 500, 'a made-up or malformed session cookie gets nothing');

  /* ---------- 2. one account cannot reach another's data ---------- */
  await ann.post('/api/portal/night/open', { venue: 'The Ship' }); await bob.post('/api/portal/night/open', {});
  await anon.post('/api/p/ann-sings/requests', { name: 'Vera', title: 'Jolene', note: 'for Nana' }, tok('v'));
  await anon.post('/api/p/ann-sings/requests', { name: 'Walt', title: 'Creep' }, tok('w'));
  let desk = (await ann.get('/api/portal/desk')).j; const vera = desk.pending.find((r: any) => r.who === 'Vera'), walt = desk.pending.find((r: any) => r.who === 'Walt');
  const tries = [await bob.post(`/api/portal/requests/${vera.id}/accept`), await bob.post(`/api/portal/requests/${vera.id}/decline`, { why: 'none' }), await bob.post(`/api/portal/requests/${vera.id}/remove`), await bob.post(`/api/portal/requests/${vera.id}/move`, { dir: -1 }), await bob.post(`/api/portal/singers/${vera.singerId}/block`)];
  desk = (await ann.get('/api/portal/desk')).j;
  ok(tries.every((r) => r.s === 404) && desk.pending.length === 2, 'a rival account cannot accept, decline, remove, move or block on someone else\'s night');
  const gig = (await ann.post('/api/portal/gigs', { day: 'Fri', venue: 'The Ship' })).j.gig; await bob.del(`/api/portal/gigs/${gig.id}`);
  ok((await ann.get('/api/portal/me')).j.gigs.length === 1, 'a rival account cannot delete someone else\'s gig');
  await ann.post('/api/portal/songs/import', { songs: [['Angels', 'Robbie Williams']], first: true, last: true, mode: 'replace' });
  const song = (await ann.get('/api/portal/songs')).j.rows[0]; await bob.patch(`/api/portal/songs/${song.id}`, { enabled: false });
  ok((await ann.get('/api/portal/songs')).j.rows[0].enabled === true && (await bob.get('/api/portal/songs')).j.rows.length === 0, 'a rival account cannot see or switch off someone else\'s songs');
  ok(!JSON.stringify((await bob.get('/api/portal/desk')).j).includes('Vera') && !JSON.stringify((await bob.get('/api/portal/nights')).j).includes('Ship') && !JSON.stringify((await bob.get('/api/portal/me')).j).includes('ann@example.com'), 'a rival account sees none of the other\'s singers, nights or email addresses');
  ok((await bob.post('/api/p/ann-sings/requests', { name: 'Bob', title: 'x', songId: song.id }, tok('b'))).s === 200 && (await anon.post('/api/p/the-rival-arms/requests', { name: 'Zed', songId: song.id }, tok('z'))).s === 400, 'a song id from one account cannot be used to request on another');

  /* ---------- 3. bar staff cannot take over the account ---------- */
  await ann.post('/api/portal/people', { email: 'staff@example.com' });
  await signIn(staff, '/api/auth/request', { email: 'staff@example.com' });
  const people = (await ann.get('/api/portal/people')).j.people, owner = people.find((p: any) => p.email === 'ann@example.com'), helper = people.find((p: any) => p.email === 'staff@example.com');
  ok((await staff.get('/api/portal/desk')).s === 200, 'setup: the staff login can run the desk');
  const kick = await staff.del(`/api/portal/people/${owner.id}`), add = await staff.post('/api/portal/people', { email: 'mate@example.com' });
  ok(kick.s === 403 && (await ann.get('/api/portal/me')).s === 200, 'a staff login cannot remove the account owner');
  ok(add.s === 403 && (await ann.get('/api/portal/people')).j.people.length === 2, 'a staff login cannot add more logins');
  ok((await staff.post('/api/portal/billing/manage')).s === 403 && (await staff.post('/api/portal/billing/checkout', { interval: 'monthly' })).s === 403 && (await staff.post('/api/portal/billing/beermats')).s === 403, 'a staff login cannot reach billing');
  ok((await bob.del(`/api/portal/people/${helper.id}`)).s !== 500 && (await ann.get('/api/portal/people')).j.people.length === 2, 'a rival account cannot remove someone else\'s staff');
  ok((await ann.del(`/api/portal/people/${helper.id}`)).s === 200 && (await staff.get('/api/portal/desk')).s === 401, 'the owner can remove a staff login, and its session dies at once');

  /* ---------- 4. singers cannot touch each other or the host side ---------- */
  ok((await anon.post(`/api/p/ann-sings/requests/${walt.id}/cancel`, {}, tok('v'))).s === 404 && (await anon.post(`/api/p/the-rival-arms/requests/${walt.id}/cancel`, {}, tok('w'))).s === 404, 'a singer cannot cancel someone else\'s request, even knowing its number');
  ok((await anon.post('/api/p/ann-sings/requests', { name: 'X', title: 'Y' }, { 'x-singer': '../../etc/passwd' })).s === 400 && (await anon.get('/api/p/ann-sings/state', { 'x-singer': 'short' })).s === 400, 'a malformed phone id is refused');
  const state = (await anon.get('/api/p/ann-sings/state', tok('nobody'))).j;
  ok(state.mine.length === 0 && !JSON.stringify(state).includes('Nana') && !JSON.stringify((await anon.get('/api/p/ann-sings/screen')).j).includes('Nana'), 'a stranger sees nobody\'s own requests, and never a dedication');
  ok(!JSON.stringify((await anon.get('/api/p/ann-sings')).j).match(/ann@example|stripe|referred_by|trial_ends/), 'the public page gives away no email, billing or account details');

  /* ---------- 5. hostile input ---------- */
  const nasty = ["'; drop table accounts;--", '" OR ""="', '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '{{7*7}}', '${7*7}', '%00', '\u0000\u0008', '../../../etc/passwd', 'a'.repeat(5000), '\ud83c\udfa4'.repeat(40), '\u202eevil'];
  let boom = 0;
  for (const [i, n] of nasty.entries()) {
    for (const r of [await anon.get('/api/p/' + encodeURIComponent(n)), await anon.get('/api/p/ann-sings/songs?q=' + encodeURIComponent(n)), await ann.get('/api/portal/songs?q=' + encodeURIComponent(n)),
      await anon.post('/api/p/ann-sings/requests', { name: n, title: n, artist: n, duet: n, note: n, keyChange: n, songId: n }, tok('n' + i)), await anon.post('/api/auth/request', { email: n }), await anon.post('/api/signup', { email: n, name: n, town: n, host: n, kind: n, ref: n }),
      await ann.patch('/api/portal/settings', { host: n, town: n, msgYes: n, msgNo: n, msgFull: n, colour: n, mascot: n, maxLive: n, songMins: n, bufferMins: n, poster: { headline: n, message: n, venue: n, colour: n, layout: n } }),
      await ann.post('/api/portal/gigs', { day: n, venue: n, town: n }), await ann.post('/api/portal/requests', { who: n, title: n, artist: n }), await ann.post('/api/portal/songs/import', { songs: [[n, n], n, null, [null], { 0: n }], source: n, format: n, files: n })]) if (r.s >= 500) { boom++; console.log('   server error on hostile input', i, r.s); }
  }
  ok(boom === 0, 'hostile text in every field never crashes the server');
  ok((await ann.get('/api/portal/me')).j?.account?.slug === 'ann-sings' && (await bob.get('/api/portal/me')).s === 200, 'the accounts table survived the SQL injection attempts');
  const all = JSON.stringify([(await ann.get('/api/portal/desk')).j, (await ann.get('/api/portal/me')).j, (await anon.get('/api/p/ann-sings')).j, (await anon.get('/api/p/ann-sings/state', tok('n2'))).j]);
  ok(!/<script|<img|onerror=\s*alert\(1\)>/i.test(all), 'no markup survives into what the pages are sent');
  let odd = 0;
  for (const body of [null, [], [1, 2], 7, 'x', { name: {}, title: [] }, { name: ['a'], title: { $gt: '' } }, { __proto__: { admin: true }, constructor: { prototype: { admin: true } } }])
    for (const r of [await anon.post('/api/p/ann-sings/requests', body, tok('odd')), await anon.post('/api/auth/request', body), await anon.post('/api/auth/complete', body), await anon.post('/api/signup', body), await ann.patch('/api/portal/settings', body), await ann.post('/api/portal/songs/import', body), await ann.post('/api/portal/people', body), await boss.post('/api/admin/accounts', body)]) if (r.s >= 500) odd++;
  for (const r of [await anon.raw('POST', '/api/p/ann-sings/requests', 'name=x&title=y', { ...tok('f'), 'content-type': 'application/x-www-form-urlencoded' }), await anon.raw('POST', '/api/auth/request', 'hello', { 'content-type': 'text/plain' }), await anon.raw('POST', '/api/signup', '{"email":', { 'content-type': 'application/json' }), await anon.raw('POST', '/api/auth/complete', '', {}), await ann.raw('PATCH', '/api/portal/settings', '<xml/>', { 'content-type': 'application/xml' })]) if (r.s >= 500) odd++;
  ok(odd === 0, 'wrong shapes, wrong content types and broken JSON are refused politely, never with a server error');
  ok((await anon.raw('POST', '/api/signup', JSON.stringify({ email: 'big@example.com', name: 'x'.repeat(3e6) }), { 'content-type': 'application/json' })).s === 413, 'an oversized body is refused');
  ok(({} as any).admin === undefined && (await anon.get('/api/auth/me')).j.user === null, 'prototype pollution attempts changed nothing');
  for (const p of ['/.env', '/.git/config', '/package.json', '/server/index.ts', '/uploads/..%2f.env', '/uploads/%2e%2e/%2e%2e/etc/passwd', '/api/p/..%2f..%2fadmin', '/assets/..%2f..%2f.env', '/deploy/yerup.service'])
    { const r = await anon.get(p); ok(!/DATABASE_URL|STRIPE_SECRET|SMTP_PASS|root:x:0|ExecStart|"dependencies"/.test(r.text), `nothing private is served at ${p}`); }

  /* ---------- 6. sign-in ---------- */
  const link = await linkFor(anon, 'ann@example.com'), t = tokenOf(link);
  ok(/\/login#t=/.test(link), 'the emailed link keeps its token after the #, so it never reaches server logs or link scanners');
  const scanner = client(); const peek = await scanner.get('/api/auth/verify?token=' + t);
  ok(!peek.setCookie.includes('yu_s=') || /Max-Age=0/.test(peek.setCookie), 'an email scanner that opens the link does not get signed in');
  const first = client(), second = client();
  ok((await first.post('/api/auth/complete', { token: t })).s === 200 && (await first.get('/api/portal/me')).s === 200, 'the link still works for the real person afterwards');
  ok((await second.post('/api/auth/complete', { token: t })).s === 400 && (await second.get('/api/portal/me')).s === 401, 'a sign-in link works once only');
  ok((await second.post('/api/auth/complete', { token: 'A'.repeat(43) })).s === 400 && (await second.post('/api/auth/complete', { token: 'x'.repeat(100000) })).s === 400, 'a guessed or giant token is refused');
  const same = [await anon.post('/api/auth/request', { email: 'nobody-here@example.com' }), await anon.post('/api/auth/request', { email: 'bob@example.com' })];
  ok(same[0].s === 200 && same[1].s === 200 && same[0].j.ok && !same[0].j.devLink, 'asking for a link does not reveal whether an email has an account');
  const old = first.cookie(); await first.post('/api/auth/signout'); const ghost = client(); ghost.setCookie(old);
  ok((await ghost.get('/api/portal/me')).s === 401, 'a stolen cookie is useless after sign-out');
  let limited = false; for (let i = 0; i < 14; i++) if ((await anon.post('/api/auth/request', { email: 'flood@example.com' })).s === 429) limited = true;
  ok(limited, 'asking for sign-in links over and over is slowed down');
  for (const e of ['a@b.c(evil@x.example)', '"a b"@example.com', 'a@b.com;c@d.com', 'a@b.com,c@d.com', 'a@b.com\r\nBcc: x@y.example', 'a@[127.0.0.1]', 'a@@b.com', 'a@b', 'a b@c.com'])
    ok((await client().post('/api/signup', { email: e, name: 'Tester' })).s === 400, `an email address built to confuse the mailer is refused: ${JSON.stringify(e)}`);

  /* ---------- 7. floods and limits ---------- */
  let stopped = 0; for (let i = 0; i < 12; i++) if ((await anon.post('/api/p/ann-sings/requests', { name: 'Spam', title: 'Song ' + i }, tok('flood'))).s === 429) stopped++;
  ok(stopped > 0, 'one phone sending request after request is slowed down');
  const big = await ann.post('/api/portal/songs/import', { songs: Array.from({ length: 5000 }, (_, i) => ['Song ' + i, 'Artist']), first: true, mode: 'replace' });
  ok(big.s === 200 && big.j.total <= 2001, 'a song import is taken in batches, not all at once');
  const opened: AbortController[] = []; let refused = 0;
  for (let i = 0; i < 12; i++) { const ac = new AbortController(); opened.push(ac); const r = await fetch(B + '/api/p/ann-sings/events', { signal: ac.signal }).catch(() => null); if (r && r.status === 429) refused++; }
  opened.forEach((a) => a.abort());
  ok(refused > 0, 'one address cannot hold open an endless number of live connections');

  /* ---------- 8. alerts cannot be pointed at other servers ---------- */
  const sub = (endpoint: string) => anon.post('/api/p/ann-sings/push', { subscription: { endpoint, keys: { p256dh: 'k', auth: 'a' } } }, tok('v'));
  ok((await sub('https://169.254.169.254/latest/meta-data/x')).s === 400 && (await sub('https://localhost:5433/abcdefghij')).s === 400 && (await sub('https://internal.example.com/hook/abcdef')).s === 400 && (await sub('http://fcm.googleapis.com/fcm/send/abc')).s === 400, 'a phone alert address must belong to a real push service');
  ok((await sub('https://fcm.googleapis.com/fcm/send/abcdefghij')).s === 200 && (await sub('https://web.push.apple.com/abcdefghijkl')).s === 200 && (await sub('https://updates.push.services.mozilla.com/wpush/v2/abcdef')).s === 200, 'the real push services are accepted');

  /* ---------- 9. admin-only actions ---------- */
  const svg = (s: string) => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');
  ok((await ann.post(`/api/admin/accounts/${annMe.account.id}/logo`, { dataUrl: svg('<svg xmlns="http://www.w3.org/2000/svg"/>') })).s === 403 && (await ann.patch(`/api/admin/accounts/${annMe.account.id}`, { branded: true, noEnd: true, status: 'active' })).s === 403, 'a customer cannot give themselves a logo, free time or a paid look');
  ok((await ann.get('/api/portal/me')).j.account.branded === false, 'the customer\'s account is unchanged after trying');
  ok((await ann.post(`/api/admin/act/${bobMe.account.id}`)).s === 403 && (await ann.get('/api/portal/me')).j.account.slug === 'ann-sings', 'a customer cannot open another account\'s portal');
  for (const [what, d] of [['script tag', svg('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')], ['event handler', svg('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')], ['javascript link', svg('<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="9" height="9"/></a></svg>')], ['embedded page', svg('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><iframe src="https://evil.example"/></foreignObject></svg>')], ['HTML file', 'data:text/html;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64')], ['not base64', 'data:image/png;base64,<<<>>>']] as [string, string][])
    ok((await boss.post(`/api/admin/accounts/${bobMe.account.id}/logo`, { dataUrl: d })).s === 400, `a logo upload carrying a ${what} is refused`);
  const good = await boss.post(`/api/admin/accounts/${bobMe.account.id}/logo`, { dataUrl: svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9"/></svg>') });
  const served = good.j?.logo ? await fetch(B + good.j.logo) : null;
  ok(good.s === 200 && served?.status === 200 && /default-src 'none'/.test(served.headers.get('content-security-policy') || '') && served.headers.get('x-content-type-options') === 'nosniff', 'an uploaded logo is served locked down, so it could not run script even if one slipped through');

  /* ---------- the race: picking and cheering from a phone ---------- */
  await boss.patch(`/api/admin/accounts/${annMe.account.id}`, { plan: 'pro' }); await ann.post('/api/portal/game/mode', { gameshow: true }); await ann.post('/api/portal/show/pick', { game: 'race' }); await ann.post('/api/portal/race/open', {});
  const RP = '/api/p/ann-sings/race/pick', RC = '/api/p/ann-sings/race/cheer', onTv = async () => (await anon.get('/api/p/ann-sings/screen')).j.race;
  ok((await anon.post(RP, { name: 'Eve', horse: 1 })).s === 400 && (await anon.post(RP, { name: 'Eve', horse: 1 }, { 'x-singer': '../../etc' })).s === 400 && (await anon.post('/api/p/the-rival-arms/race/pick', { name: 'Eve', horse: 1 }, tok('eve'))).s === 409, 'a pick needs a phone of its own and a race that is on');
  let daft = 0; for (const horse of [-1, 8, 1.5, '1', null, [1], {}, 'constructor', 1e99]) if ((await anon.post(RP, { name: 'Eve', horse }, tok('eve'))).s !== 400) daft++; for (const name of ['', '   ', '\u200b', {}, []]) if ((await anon.post(RP, { name, horse: 1 }, tok('eve'))).s >= 500) daft++;
  ok(daft === 0 && (await onTv()).backers.flat().every((n: string) => typeof n === 'string'), 'a runner that does not exist, or a name that is not one, is refused and never crashes the server');
  await anon.post(RP, { name: 'x'.repeat(5000), horse: 2 }, tok('long')); await anon.post(RP, { name: 'A,B,C,D', horse: 3 }, tok('comma')); const bk = (await onTv()).backers;
  ok(bk[2].join('').length <= 24 && bk[3].length === 1 && !bk[3][0].includes(','), 'one phone is one short name on one runner, however it is typed');
  const inside = (await ann.get('/api/portal/race')).j, seenBy = JSON.stringify((await anon.get('/api/p/ann-sings/show', tok('eve'))).j) + JSON.stringify(await onTv()); ok(inside.crowd.length >= 2 && inside.crowd.every((c: any) => !seenBy.includes(c.id) && !tok('long')['x-singer'].includes(c.id)), 'phone ids are not given out, and the desk only sees a hash of them');
  ok((await bob.post('/api/portal/race/drop', { id: inside.crowd[0].id })).s >= 400 && (await anon.post('/api/portal/race/drop', { id: inside.crowd[0].id })).s === 401 && (await ann.get('/api/portal/race')).j.crowd.length === inside.crowd.length, 'only the host can take a name off');
  ok((await anon.post(RC, { horse: 1, n: 5 }, tok('eve'))).j.ok === false, 'nobody can cheer before the off'); await ann.post('/api/portal/race/start');
  ok((await anon.post(RP, { name: 'Late', horse: 1 }, tok('late1'))).s === 409, 'nobody can pick after the off');
  const drawnOrder = (await onTv()).order.join(), flood = await Promise.all(Array.from({ length: 60 }, () => anon.post(RC, { horse: 1, n: 1e9 }, tok('eve')))); let wrong = 0; for (const n of [-50, 'NaN', null, 1e99, {}]) if ((await anon.post(RC, { horse: 2, n }, tok('z' + n))).s >= 500) wrong++;
  const ch = (await onTv()).cheers; ok(wrong === 0 && ch[1] <= 720 && flood.some((r) => r.j.ok) && ch.every((n: number) => n >= 0 && Number.isFinite(n)) && (await onTv()).order.join() === drawnOrder, 'one phone cannot flood the cheer meter, make it go backwards or touch the result');
  const secret = JSON.stringify((await anon.get('/api/p/ann-sings/show', tok('eve'))).j) + JSON.stringify((await ann.get('/api/portal/race')).j); ok(!/"seed"/.test(secret) && /"order":null/.test(secret) && !/"photo"/.test(secret), 'nor can it, or the desk, find out who wins while the race is on');
  ok((await ann.post('/api/portal/race/night', { races: 'x'.repeat(3000) })).s < 500, 'a race night that makes no sense is refused'); await ann.post('/api/portal/race/close'); const huge = await ann.post('/api/portal/race/night', { name: 'n'.repeat(5000), races: Array.from({ length: 60 }, () => ({ title: 't'.repeat(500), kind: '__proto__', prize: 'p'.repeat(500) })) });
  ok(huge.s === 200 && huge.j.night.races.length === 8 && JSON.stringify(huge.j).length < 9000, 'and an enormous one is cut down to size'); await ann.post('/api/portal/night/end'); ok(!JSON.stringify((await ann.get('/api/portal/race')).j).includes('A B C D'), 'names from phones go when the night ends');

  /* ---------- 10. an account that is switched off stays off ---------- */
  await boss.patch(`/api/admin/accounts/${bobMe.account.id}`, { status: 'suspended' });
  ok((await anon.post('/api/p/the-rival-arms/requests', { name: 'Late', title: 'Song' }, tok('late'))).s === 409 && (await anon.get('/api/p/the-rival-arms')).j.open === false, 'a suspended account takes no requests');
  await bob.post('/api/portal/night/end'); ok((await bob.post('/api/portal/night/open', {})).s === 402, 'a suspended account cannot open a new night');

  /* ---------- 11. headers on every page ---------- */
  const h = (await anon.get('/api/health')).h, page = (await anon.get('/')).h;
  ok(h.get('x-content-type-options') === 'nosniff' && h.get('x-frame-options') === 'SAMEORIGIN' && !h.get('x-powered-by') && !!h.get('referrer-policy'), 'the basic protective headers are sent, and the server does not advertise what it runs on');
  const csp = page.get('content-security-policy') || h.get('content-security-policy') || '';
  ok(/default-src 'self'/.test(csp) && /script-src 'self'(;|$| (?!'unsafe))/.test(csp + ';') && /frame-ancestors 'self'/.test(csp) && /object-src 'none'/.test(csp), 'a content security policy stops injected script from running');

  /* ---------- 12. the live set-up (https address, as on yerup.co.uk) ---------- */
  const live = client(S), liveLink = await live.post('/api/auth/request', { email: 'boss@example.com' });
  ok(liveLink.s === 200 && liveLink.j.devLink === undefined, 'on an https address the sign-in link is never handed back to the browser, even if NODE_ENV was left unset');
  const up = await live.post('/api/signup', { email: 'new@example.com', name: 'New Place', kind: 'pub' });
  ok(up.j?.devLink === undefined, 'nor is a new account\'s link');
  ok((await client(S).raw('POST', '/api/signup', JSON.stringify({ email: 'csrf@example.com', name: 'Forged' }), { 'content-type': 'application/json', origin: 'https://evil.example' })).s === 403, 'a form posted from another website is refused');
  ok(/max-age=\d{7,}/.test((await live.get('/api/health')).h.get('strict-transport-security') || ''), 'browsers are told to use https only');
  ok((await client(S).raw('POST', '/api/stripe/webhook', JSON.stringify({ id: 'evt_forged', type: 'checkout.session.completed', data: { object: { metadata: { account_id: '1', kind: 'branding' }, payment_status: 'paid' } } }), { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=deadbeef' })).s === 400, 'a forged payment notice is refused');
  ok((await client(S).raw('POST', '/api/stripe/webhook', '{}', { 'content-type': 'application/json' })).s === 400, 'so is one with no signature at all');

  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
