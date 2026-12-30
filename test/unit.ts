// Checks that need no running server: the rotation rule and what Stripe events do to an account.
process.env.PGLITE_DIR = 'memory';
import { createHash } from 'node:crypto';
import { initDb, q, one } from '../server/db';
import { freeUntil, sha, whoIs, fairIndex, turns, standing, nudge, setPusher, accept, openNight, songKey, saveSongCounts, topSongs, topArtists, trends, backfillSongCounts, venuesCounted, capacity, ukTime, showTimes, clock, isEmail, clean } from '../server/core';
import { handleEvent, rewardReferrer } from '../server/billing';
import { cues, lids, lengthOf } from '../client/src/boxes/show';
import { LINES } from '../client/src/boxes/lines';
import { IDEAS, ideas } from '../client/src/boxes/rules';
import { makeRace } from '../client/src/race/model';
import { HORSES } from '../client/src/race/horses';
import { KINDS, SKIES, POINTS, champion, each, list, resultAt, type Kind, type Sky } from '../client/src/race/rules';
import { BANK } from '../client/src/race/names';
import { raceForScreen, runnersForPhone } from '../server/race';
import { closeLoop } from '../client/src/race/horse3d';
import { AnimationClip, QuaternionKeyframeTrack } from 'three';
let pass = 0, fail = 0;
const ok = (c: any, m: string) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
(async () => {
  const w = (s: string) => s.split(',').filter(Boolean).map((who) => ({ who, status: 'queued' }));
  ok(fairIndex(w('Priya,Tom,Callum,Priya'), { dani: 1 }, 'Ian') === 3, 'new singer goes ahead of a second song');
  ok(fairIndex(w('Priya,Tom'), { dani: 1 }, 'Dani') === 2, 'a singer who has sung goes behind first songs');
  ok(fairIndex(w('Priya,Priya,Tom'), {}, 'priya ') === 3, 'third song goes to the back');
  ok(fairIndex([], {}, 'Ian') === 0, 'empty list');
  ok(turns([{ who: 'Dani', status: 'singing' }, ...w('Priya,Dani,Priya')], { dani: 1 }).join() === '1,1,2,2', 'turn numbers');

  await initDb();
  const a = await one("insert into accounts (name, slug) values ('Test', 'test') returning *");
  ok(standing(a).ok === false, 'a new account with billing on is not live until checkout');
  const sub = (status: string, extra: any = {}) => ({ id: 'evt_' + Math.random(), type: 'customer.subscription.updated', data: { object: { id: 'sub_1', customer: 'cus_1', status, metadata: { account_id: String(a.id) }, items: { data: [{ price: { recurring: { interval: 'year' } } }] }, ...extra } } });
  const now = async () => one('select * from accounts where id = $1', [a.id]);
  await handleEvent(sub('trialing', { trial_end: Math.floor(Date.now() / 1000) + 30 * 86400 }));
  let x = await now(); ok(x.status === 'trial' && x.billing_interval === 'yearly' && x.stripe_customer === 'cus_1' && x.trial_ends_at && standing(x).ok, 'trialing starts the free month');
  await handleEvent(sub('active')); x = await now(); ok(x.status === 'active' && standing(x).label === 'Active', 'active');
  const overdue = sub('past_due'); await handleEvent(overdue); x = await now(); ok(x.status === 'pastdue' && x.overdue_since && standing(x).ok, 'overdue keeps running at first');
  await q("update accounts set overdue_since = now() - interval '8 days' where id = $1", [a.id]); x = await now(); ok(!standing(x).ok, 'switched off after 7 days overdue');
  await handleEvent(sub('active')); x = await now(); ok(x.status === 'active' && x.overdue_since === null, 'paying clears the overdue clock');
  await q("update accounts set status = 'suspended' where id = $1", [a.id]); await handleEvent(sub('active')); ok((await now()).status === 'suspended', 'an admin suspension is not undone by Stripe');
  await q("update accounts set status = 'active' where id = $1", [a.id]); await handleEvent(overdue); ok((await now()).status === 'active', 'a repeated event is ignored');
  await handleEvent(sub('canceled')); ok((await now()).status === 'cancelled', 'cancelled');
  await handleEvent({ id: 'evt_b', type: 'checkout.session.completed', data: { object: { mode: 'payment', payment_status: 'paid', customer: 'cus_1', metadata: { account_id: String(a.id), kind: 'branding' } } } });
  x = await now(); ok(x.branding_paid_at && x.branded === false, 'branding payment is recorded; the look is switched on by the admin');
  // a paid beer mat order is kept once, with the address Stripe collected (both shapes Stripe has used for it)
  const paid = (id: string, extra: any) => ({ id: 'evt_' + id, type: 'checkout.session.completed', data: { object: { id: 'cs_' + id, mode: 'payment', payment_status: 'paid', customer: 'cus_1', metadata: { account_id: String(a.id), kind: 'beermats' }, ...extra } } });
  const first = paid('m1', { collected_information: { shipping_details: { name: 'The Lantern & Lark', address: { line1: '1 High Street', city: 'Gateshead', postal_code: 'NE8 1AA', country: 'GB' } } } });
  await handleEvent(first); await handleEvent({ ...first, id: 'evt_m1_again' });
  await handleEvent(paid('m2', { shipping_details: { name: 'Kaz', address: { line1: '2 Low Road', city: 'Newcastle', postal_code: 'NE1 2BB', country: 'GB' } } }));
  await handleEvent(paid('m3', { payment_status: 'unpaid' }));
  const orders = await q('select * from orders where account_id = $1 order by id', [a.id]);
  ok(orders.length === 2 && orders[0].qty === 500 && Number(orders[0].amount) === 35 && orders[0].ship_address === '1 High Street, Gateshead, NE8 1AA, GB' && orders[1].ship_name === 'Kaz' && orders[0].sent_at === null, 'a paid beer mat order is recorded once, with its delivery address');
  const withSub = { id: 'evt_m4', type: 'checkout.session.completed', data: { object: { id: 'cs_m4', mode: 'subscription', payment_status: 'paid', customer: 'cus_1', metadata: { account_id: String(a.id), kind: 'subscription', mats: '1' }, shipping_details: { name: 'Sign-up order', address: { line1: '3 Quay', postal_code: 'NE1 3CC' } } } } };
  await handleEvent(withSub); ok((await q('select 1 from orders where account_id = $1', [a.id])).length === 3, 'beer mats added at sign-up make an order too');

  // refer a pub: the referrer gets 30 days when the referred account first pays, once
  const refr = await one("insert into accounts (name, slug, status, trial_ends_at) values ('Referrer', 'referrer', 'trial', now() + interval '5 days') returning *");
  await q("insert into users (account_id, email) values ($1, 'referrer@example.com')", [refr.id]);
  const newbie = await one("insert into accounts (name, slug, referred_by) values ('Newbie', 'newbie', $1) returning *", [refr.id]);
  const nsub = (status: string) => ({ id: 'evt_' + Math.random(), type: 'customer.subscription.updated', data: { object: { id: 'sub_n', customer: 'cus_n', status, metadata: { account_id: String(newbie.id) }, items: { data: [{ price: { recurring: { interval: 'month' } } }] } } } });
  await handleEvent(nsub('trialing')); ok((await one('select free_months from accounts where id = $1', [refr.id])).free_months === 0, 'no reward while the referred account is still on its free month');
  await handleEvent(nsub('active')); await handleEvent(nsub('active'));
  const after = await one('select * from accounts where id = $1', [refr.id]);
  ok(after.free_months === 1 && (new Date(after.trial_ends_at).getTime() - Date.now()) / 864e5 > 30, 'the referrer gets one free month, once');

  // alerts: the singer at the mic and the next one are each told once
  const na = await one("insert into accounts (name, slug, status) values ('Nudge', 'nudge', 'active') returning *");
  const nn = await one('insert into nights (account_id) values ($1) returning *', [na.id]);
  const sent: any[] = []; setPusher(async (sub, payload) => { sent.push([sub.endpoint, payload.title]); });
  for (const who of ['Ann', 'Bob', 'Cat']) {
    const sg = await one('insert into singers (night_id, token, name) values ($1, $2, $3) returning *', [nn.id, 'tok-' + who, who]);
    await q('insert into push_subs (singer_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)', [sg.id, 'https://push.example/' + who, 'k', 'a']);
    await accept(na, nn, await one("insert into requests (night_id, singer_id, who, title) values ($1, $2, $3, 'Song') returning *", [nn.id, sg.id, who]));
  }
  await nudge(na.id); await nudge(na.id); await new Promise((r) => setTimeout(r, 30));
  ok(sent.length === 2 && sent.some((x) => x[0].endsWith('Ann') && x[1] === 'Yer up!') && sent.some((x) => x[0].endsWith('Bob') && x[1] === "You're next"), 'the singer at the mic and the next singer are told once each');
  const q0 = await one("select id from requests where night_id = $1 and status = 'singing'", [nn.id]); await q("update requests set status = 'done' where id = $1", [q0.id]);
  const q1 = await one("select id from requests where night_id = $1 and status = 'queued' order by ord limit 1", [nn.id]); await q("update requests set status = 'singing' where id = $1", [q1.id]);
  await nudge(na.id); await new Promise((r) => setTimeout(r, 30));
  ok(sent.length === 4 && sent[2][0].endsWith('Bob') && sent[2][1] === 'Yer up!' && sent[3][0].endsWith('Cat'), 'when the list moves on, the new pair are told');
  setPusher(null);

  // free access given by the admin ends on its date; a free month with a card behind it is ended by Stripe
  const past = new Date(Date.now() - 86400e3), future = new Date(Date.now() + 86400e3);
  ok(standing({ status: 'trial', comp: true, trial_ends_at: past }).ok === false && standing({ status: 'trial', comp: true, trial_ends_at: past }).label === 'Free access ended', 'free access ends on its date');
  ok(standing({ status: 'trial', comp: true, trial_ends_at: future }).ok && standing({ status: 'trial', comp: true, trial_ends_at: null }).ok, 'free access runs to its date, or with no end');
  ok(standing({ status: 'trial', trial_ends_at: past, stripe_subscription: 'sub_1' }).ok, 'a free month with a card is left to Stripe');
  // text and addresses from outside
  ok(['kaz@example.com', 'kaz+gigs@example.co.uk', 'the.lantern_lark-1@pub-mail.org'].every(isEmail) && !['a@b', 'a@b.c', 'a b@c.com', '"a b"@c.com', 'a@b.com(c@d.com)', 'a@b.com;c@d.com', 'a..b@c.com', 'a@-b.com', 'a@b.com\nBcc: x@y.com', '@b.com', 'a@[127.0.0.1]', 'a'.repeat(70) + '@b.com'].some(isEmail), 'only plain email addresses are accepted');
  ok(clean('  <b>Hi</b>\u0000 there\n ') === 'b Hi /b there' && clean('\ud83c\udfa4'.repeat(5), 3) === '\ud83c\udfa4' && clean('\ud83c', 5) === '' && clean('x'.repeat(200), 10).length === 10, 'outside text loses markup and control characters, and is never cut through the middle of an emoji');
  // a full night
  ok(ukTime('2026-07-01', '21:30')!.toISOString() === '2026-07-01T20:30:00.000Z' && ukTime('2026-12-22', '21:30')!.toISOString() === '2026-12-22T21:30:00.000Z' && ukTime('2026-12-22', '25:00') === null && ukTime('2026-12-22', '') === null, 'a clock time is read as UK time, summer and winter');
  const at = new Date('2026-12-22T19:40:00Z'), st1 = showTimes('20:00', '23:00', at), st2 = showTimes('22:00', '00:30', at), st3 = showTimes('20:00', '01:00', new Date('2026-12-23T00:20:00Z'));
  ok(st1.ends!.toISOString() === '2026-12-22T23:00:00.000Z' && st2.ends!.toISOString() === '2026-12-23T00:30:00.000Z' && st3.starts!.toISOString() === '2026-12-22T20:00:00.000Z' && st3.ends!.toISOString() === '2026-12-23T01:00:00.000Z' && showTimes('20:00', '', at).ends === null, 'a finish after midnight is the next morning, whenever the night was opened');
  ok(clock('2026-12-22T23:00:00Z') === '11pm' && clock('2026-07-01T20:30:00Z') === '9:30pm', 'times are shown the way a pub writes them');
  const acct4 = { auto_full: true, song_mins: 4, buffer_mins: 5 }, nightAt = { starts_at: '2026-12-22T20:00:00Z', ends_at: '2026-12-22T23:00:00Z', more: false }, t0 = Date.parse('2026-12-22T19:30:00Z'), at2 = (hm: string) => Date.parse(`2026-12-22T${hm}:00Z`);
  ok(capacity(acct4, nightAt, 0, t0).slots === 46 && capacity(acct4, nightAt, 45, t0).full === false && capacity(acct4, nightAt, 46, t0).full === true, 'before the start the whole show counts: three hours and five minutes over is 46 songs');
  ok(capacity(acct4, nightAt, 10, at2('22:00')).slots === 16 && capacity(acct4, nightAt, 16, at2('22:00')).full && capacity(acct4, nightAt, 16, at2('22:00')).room === 0 && capacity({ ...acct4, buffer_mins: 0 }, nightAt, 0, at2('22:00')).slots === 15, 'an hour from the end there is room for sixteen, or fifteen with no running over');
  ok(capacity(acct4, nightAt, 0, at2('22:55')).slots === 2 && !capacity(acct4, nightAt, 1, at2('22:55')).full && capacity(acct4, nightAt, 2, at2('22:55')).full, 'five minutes from the finish, the minutes over still leave room for two');
  ok(capacity(acct4, nightAt, 0, at2('23:02')).full && !capacity(acct4, nightAt, 0, at2('23:02')).over && capacity(acct4, nightAt, 0, at2('23:05')).over, 'past the finish nobody new is let in, and the night is over once the extra minutes have gone');
  ok(!capacity(acct4, { ...nightAt, more: true }, 99, t0).full && !capacity({ ...acct4, auto_full: false }, nightAt, 99, t0).full && !capacity(acct4, { ends_at: null }, 99, t0).known, 'the host letting more in, the switch being off, or no finish time, all leave the list open');
  // trends: one song under one key however it was typed, counted per night, totalled per period
  ok(songKey('  Don\u2019t Stop Believin\u2019 ') === songKey("dont stop believin") && songKey('Angels (Live)') === songKey('ANGELS') && songKey('Beyonc\u00e9') === 'beyonce' && songKey('(I\u2019ve Had) The Time of My Life') === 'the time of my life' && songKey('(What)') === 'what', 'song titles are matched whatever the case, accents, punctuation or bracketed note');
  const venue = async (slug: string, daysAgo: number, songs: [string, string, string][]) => {
    const acc = await one('insert into accounts (name, slug) values ($1, $1) returning *', [slug]);
    const night = await one("insert into nights (account_id, opened_at) values ($1, now() - ($2 || ' days')::interval) returning *", [acc.id, String(daysAgo)]);
    for (const [title, artist, status] of songs) await q("insert into requests (night_id, who, title, artist, status) values ($1, 'Someone', $2, $3, $4)", [night.id, title, artist, status]);
    await saveSongCounts(night); await saveSongCounts(night); return acc;
  };
  const v1 = await venue('trend-one', 0, [['Angels', 'Robbie Williams', 'done'], ['angels', '', 'done'], ['ANGELS (live)', 'Robbie Williams', 'declined'], ['Valerie', 'Amy Winehouse', 'done'], ['Sweet Caroline', '', 'cancelled'], ['Rude Song', '', 'removed']]);
  const mine = await topSongs({ accountId: v1.id, days: 7 });
  ok(mine.length === 2 && mine[0].title === 'Angels' && mine[0].artist === 'Robbie Williams' && mine[0].asks === 3 && mine[0].sung === 2 && mine[1].title === 'Valerie', 'a night is counted once: typed variants add up, cancelled and removed requests are left out');
  await venue('trend-two', 20, [['Valerie', 'Amy Winehouse', 'done'], ['Mr Brightside', 'The Killers', 'done']]);
  ok((await venuesCounted(7)) === 1 && (await venuesCounted(30)) === 2, 'venues are counted by period');
  await venue('trend-three', 200, Array.from({ length: 12 }, (_, i) => [`Song ${i}`, '', 'done'] as [string, string, string]).concat([['Valerie', '', 'done']]));
  const year = await topSongs({ days: 365 });
  ok((await venuesCounted(365)) === 3 && year.length === 10 && year[0].title === 'Valerie' && year[0].asks === 3 && year[1].title === 'Angels' && (await topSongs({ days: 7 })).length === 2 && (await topSongs({ days: 30 })).some((r: any) => r.title === 'Mr Brightside'), 'the top ten across venues is totalled over the period and stops at ten');
  const art = await topArtists({ days: 365 });
  ok(art.length === 3 && art[0].artist === 'Robbie Williams' && art[0].asks === 3 && art[1].artist === 'Amy Winehouse' && art[1].asks === 2 && art.every((r: any) => r.artist), 'artists are totalled only from requests that named one');
  // the numbers per period come from each finished night's report
  const rep = (singers: number, requests: number) => JSON.stringify({ requests, accepted: requests, declined: 0, sung: requests - 1, singers, top: [{ title: 'Hey Jude', artist: 'The Beatles', n: 2 }], busiestHour: { hour: 21, requests: 4 }, minutes: 180 });
  const tv = await one("insert into accounts (name, slug) values ('Trendy', 'trendy') returning *");
  for (const [ago, singers, requests] of [[1, 10, 14], [3, 8, 9], [12, 20, 30], [45, 5, 6], [400, 9, 9]] as number[][])
    await q("insert into nights (account_id, venue, opened_at, ended_at, report) values ($1, 'The Ship', now() - ($2 || ' days')::interval, now() - ($2 || ' days')::interval + interval '3 hours', $3)", [tv.id, String(ago), rep(singers, requests)]);
  await backfillSongCounts(); await backfillSongCounts();
  const t = await trends(tv.id);
  ok(t.week.stats.singers === 18 && t.week.stats.nights === 2 && t.month.stats.singers === 38 && t.year.stats.singers === 43 && t.year.stats.requests === 59, 'singers and requests are totalled for 7 days, 30 days and 12 months');
  ok(t.week.before.singers === 20 && t.week.series.length === 7 && t.month.series.length === 30 && t.year.series.length === 12 && t.week.series.reduce((x: number, d: any) => x + d.singers, 0) === 18 && t.year.series.reduce((x: number, d: any) => x + d.singers, 0) <= 43, 'each period has the one before it for comparison, and a point per day or month');
  ok(t.night && t.night.stats.singers === 10 && t.night.venue === 'The Ship' && t.night.busiestHour.hour === 21, 'the last finished night is given on its own');
  ok(t.year.songs.length === 1 && t.year.songs[0].title === 'Hey Jude' && t.year.songs[0].asks === 8 && t.week.songs[0].asks === 4 && t.year.artists[0].artist === 'The Beatles', 'older nights are counted once from their kept top songs');
  ok((await trends(v1.id)).night === null, 'an account with no finished night has no last night');
  // the admin list is the only thing that makes an admin, whatever was stored when the account was made
  const boss = await one("insert into users (email, is_admin) values ('boss@example.com', true) returning *");
  await q("insert into sessions (id_hash, user_id, expires_at, acting_account) values ($1, $2, now() + interval '1 day', $3)", [sha('admin-test'), boss.id, a.id]);
  const bossReq: any = { headers: { cookie: 'yu_s=admin-test' } }, listed = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = 'Boss@example.com'; let who: any = await whoIs(bossReq); ok(who.admin && who.acting && who.accountId === a.id, 'an address on the admin list is an admin');
  process.env.ADMIN_EMAILS = 'other@example.com'; who = await whoIs(bossReq); ok(!who.admin && !who.acting && who.accountId === null, 'taken off the list: no longer an admin, nor inside an account they had opened');
  if (listed === undefined) delete process.env.ADMIN_EMAILS; else process.env.ADMIN_EMAILS = listed;
  // the horse race: the picture must always end the way the server drew it
  let right = true, same = true, inShot = true, tidy = true, called = true, numbers = true, tight = true, hops = true; const said = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'], kinds = Object.keys(KINDS) as Kind[], skies = Object.keys(SKIES) as Sky[];
  for (let i = 0; i < 64; i++) {
    const order = [0, 1, 2, 3, 4, 5, 6, 7]; for (let k = 7; k > 0; k--) { const j = (i * 31 + k * 17) % (k + 1); [order[k], order[j]] = [order[j], order[k]]; }
    // every runner in every kind of weather, with and without fences, a photo finish and a race night
    const spec = { seed: i * 7919, order, ms: 45000, kind: kinds[i % 4], sky: skies[(i >> 2) % 4], jumps: i % 32 > 15, photo: i % 2 === 1, race: i % 3, final: i % 7 === 6 }, race = makeRace(spec), end = race.toRace(45000), shown = 45000 + resultAt(spec.photo);
    if (race.places(end).join() !== order.join() || Math.abs(race.at(order[0], end) - race.distance) > 0.02 || race.places(race.shown(shown - 1).r)[0] !== order[0]) right = false;
    if (makeRace(spec).at(3, 20) !== race.at(3, 20)) same = false;
    const calls = [...race.calls].sort((x, y) => x.at - y.at); calls.forEach((c, j) => { const next = calls[j + 1]; if (next && next.at - c.at - c.long < 0) tidy = false; if (c.text.includes('{n}') || kinds.some((k) => BANK[k].some((n) => c.text.includes(n))) || HORSES.some((h) => c.text.includes(h.name))) numbers = false; });
    const wins = calls.filter((c) => c.text === `Number ${said[order[0]]} wins it!`), from = spec.photo ? shown - 1000 : 45000; if (wins.length !== 1 || wins[0].at < from || wins[0].at > from + 1000 || calls.some((c) => /wins it/.test(c.text) && c !== wins[0])) called = false;
    if (spec.photo && race.at(order[0], end) - race.at(order[1], end) > 0.1) tight = false; if (spec.photo && race.shown(45000 + 3000).on !== 'photo') tight = false; if (race.shown(shown - 2000).on !== 'replay') tight = false;
    if (race.fences.length !== (spec.jumps ? 6 : 0)) hops = false; for (const f of race.fences) { let r = 0; while (race.at(order[0], r) < f) r += 0.02; if (race.leap(order[0], r).y < 0.9 || race.leap(order[0], r + 2.5).y > 0) hops = false; } if (race.leap(order[0], end).y > 0) hops = false;
    for (let t = 0; t <= 45000; t += 500) { const r = race.toRace(t), cam = race.camera(r); if (order.some((h) => Math.abs(race.at(h, r) - cam) > 3.2)) inShot = false; }
  }
  ok(right, 'every race finishes in the order that was drawn, on time'); ok(same, 'two screens show the same race'); ok(inShot, 'the whole field stays in shot'); ok(tidy, 'the commentator never talks over himself'); ok(numbers, 'the commentator uses numbers, not names'); ok(called, 'the commentator calls the right winner, and not before the photo has been shown');
  ok(tight, 'a photo finish is a nose apart, then frozen, then shown again in slow motion'); ok(hops, 'everyone clears every fence, and nobody is in the air on the line');
  ok(kinds.every((k) => BANK[k].length >= 24 && new Set(BANK[k]).size === BANK[k].length && BANK[k].every((n) => n.length <= 24)), 'each kind of runner has plenty of names, all different');
  ok(each('£40', 3) === '£13.33' && each('£40', 2) === '£20' && each('£40', 1) === '' && each('A bar tab', 3) === '' && list(['Dave', 'Priya', 'Mo']) === 'Dave, Priya and Mo' && list(['A', 'B', 'C', 'D', 'E']) === 'A, B and 3 more', 'a prize in pounds is shared to the penny, and long lists of names are cut short');
  { const t = Date.now(), at = (d: number, status = 'trial') => freeUntil({ status, trial_ends_at: new Date(t + d * 864e5) }, t); ok(at(-1) === 0 && at(9, 'cancelled') === 0 && freeUntil({ status: 'pending', trial_ends_at: null }) === 0 && at(9) === Math.ceil((t + 9 * 864e5) / 1000), 'free time carries over only while it is running'); }
  { const b = (name: string, points: number, wins: number) => ({ name, points, wins }); ok(champion([b('Dave', 18, 2), b('Mo', 18, 2), b('Zoe', 15, 2)]) === 'Dave and Mo share the night' && champion([b('Dave', 18, 2), b('Mo', 18, 1)]) === 'Dave wins the night' && champion([]) === 'Nobody wins the night', 'a tie at the end of a race night is shared'); }
  // who is told what, and when; and the points on a race night
  const N8 = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], hash = (t: string) => createHash('sha256').update('race:' + t).digest('hex').slice(0, 24), card = { title: 'x', prize: '', kind: 'horses', sky: 'day', jumps: false };
  const ran = (ago: number, more: any = {}) => ({ id: 1, race: { stage: 'running', names: N8, backers: [['Dave', 'Mo'], ['Priya'], [], [], [], [], [], ['Sam']], crowd: [{ id: hash('phone-number-000001'), name: 'Zoe', horse: 0 }, { id: 'x', name: 'dave', horse: 1 }], phones: true, share: true, title: 'T', prize: '£40', cause: '', touched: Date.now(), kind: 'horses', sky: 'day', jumps: false, startAt: Date.now() - ago, seed: 5, order: [0, 1, 2, 3, 4, 5, 6, 7], ms: 45000, photo: true, past: [], night: null, ...more } });
  const early: any = runnersForPhone(ran(45000 + resultAt(true) - 2000), 'phone-number-000001'), late: any = runnersForPhone(ran(45000 + resultAt(true) + 50), 'phone-number-000001');
  ok(early.stage === 'running' && early.order === null && !('seed' in early) && late.stage === 'done' && late.order.join() === '0,1,2', 'a phone is told the result only once the TV has shown it, photo finish and all');
  ok(late.me.horse === 0 && late.me.name === 'Zoe' && late.backers[0].join() === 'Dave,Mo,Zoe' && (runnersForPhone(ran(1000)) as any).me === null && !JSON.stringify(late).includes(hash('phone-number-000001')), 'a phone knows its own pick, everyone on one runner is listed, and no phone ids go out');
  const night = (at: number) => ({ name: 'N', races: [card, card, card], at, board: [{ name: 'Priya', points: 5, wins: 1 }], ran: at - 1 }), points = (at: number) => (runnersForPhone(ran(90000, { night: night(at) })) as any).board.map((b: any) => `${b.name} ${b.points} ${b.wins}`).join();
  ok(points(1) === `Dave ${POINTS[0] + POINTS[1]} 1,Priya ${5 + POINTS[1]} 1,Mo 5 1,Zoe 5 1` && points(2) === 'Dave 16 1,Priya 11 1,Mo 10 1,Zoe 10 1', 'points go to everyone on the first three, whatever way they write their name, and count double in the final');
  ok((runnersForPhone(ran(30000, { night: night(1) })) as any).board === null, 'and not before the race is over');
  const older: any = raceForScreen({ id: 2, race: { stage: 'lineup', names: N8, backers: ['Dave', '', '', '', '', '', '', ''], prize: '', cause: '', touched: Date.now(), past: [] } }); ok(older.backers[0].join() === 'Dave' && older.kind === 'horses' && older.jumps === false, 'a race saved before this version still opens');
  // the gallop: the last drawing must lead back into the first, or every leg jumps once a stride
  const lean = (i: number) => { const a = 0.6 * Math.sin((2 * Math.PI * i) / 24); return [Math.sin(a / 2), 0, 0, Math.cos(a / 2)]; }, open = new AnimationClip('Gallop', 23 / 24, [new QuaternionKeyframeTrack('leg.quaternion', Array.from({ length: 24 }, (_, i) => i / 24), Array.from({ length: 24 }, (_, i) => lean(i)).flat())]);
  const leg = closeLoop(open).tracks[0], legAt = (i: number) => leg.values[i * 4], steps = Array.from({ length: leg.times.length - 1 }, (_, i) => Math.abs(legAt(i + 1) - legAt(i)));
  ok(Math.abs(legAt(0) - legAt(leg.times.length - 1)) < 1e-5 && Math.max(...steps) < 0.03 && Math.abs(legAt(18) - lean(6)[0]) < 0.01, 'the gallop joins up and keeps its shape');
  // the box game: the words, the lid and the lists must agree, whatever happens
  let spoken = true, apart = true, shows = true; const say = (s: any, n: number) => { const c = cues(s).filter((x) => x.say); if (c.some((x) => !LINES[x.say!])) spoken = false; c.forEach((x, i) => { if (c[i + 1] && c[i + 1].at < x.at + lengthOf(x.say!)) apart = false; }); for (const l of lids(s)) if (l.prize !== (l.box * 5 + 1) % n) shows = false; };
  for (const n of [6, 7, 12, 19, 22]) { const m = n % 5 ? n : n + 1, base = { title: '', caller: '', player: '', prizes: Array(m).fill('x'), mine: 0, opened: [], toGo: 3, offer: '', refused: [], swapped: false, swap: true, won: '', by: '', bare: false, inside: Array.from({ length: m }, (_, b) => (b * 5 + 1) % m), stage: 'open' };
    for (let b = 0; b < m; b++) for (let k = 1; k <= 10; k++) { const act = (kind: string) => ({ kind, at: 1, box: b, elapsed: 0 }), shut = Array.from({ length: m }, (_, i) => i).filter((i) => i !== b && i !== (b + 1) % m).map((box) => ({ box, prize: (box * 5 + 1) % m }));
      say({ ...base, mine: b, act: act('mine'), toGo: k }, m); say({ ...base, mine: (b + 1) % m, opened: [{ box: b, prize: (b * 5 + 1) % m }], act: act('open'), toGo: k }, m); for (const kind of ['start', 'offer', 'no', 'skip', 'taken']) say({ ...base, act: act(kind), toGo: k }, m); say({ ...base, act: act('no'), stage: 'final' }, m); for (const kind of ['last', 'reveal']) say({ ...base, mine: b, opened: shut, stage: 'over', act: act(kind) }, m); } }
  ok(spoken, 'every line the box game can ask for has been recorded'); ok(apart, 'the box game never talks over itself'); ok(shows, 'a lid only ever shows what is in that box');
  ok(new Set(ideas(22)).size === 22 && new Set(ideas(6)).size === 6 && ideas(6)[0] === ideas(22)[0] && ideas(6)[5] === ideas(22)[21] && IDEAS.every((p) => p.length <= 40), 'the ready-made prizes run from worst to best with no repeats');
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
