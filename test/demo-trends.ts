// A throwaway server with a year of made-up nights, to look at the Trends page.  Run:  PORT=3996 npx tsx test/demo-trends.ts
// Uses an in-memory database. Nothing here touches a real one.
process.env.PGLITE_DIR = 'memory'; process.env.PORT ||= '3996'; process.env.APP_URL ||= `http://127.0.0.1:${process.env.PORT}`; delete process.env.DATABASE_URL;
const SONGS: [string, string, number][] = [["Sweet Caroline", "Neil Diamond", 10], ["Mr Brightside", "The Killers", 9], ["Angels", "Robbie Williams", 9], ["Don't Stop Believin'", "Journey", 8], ["Dancing Queen", "ABBA", 8], ["Valerie", "Amy Winehouse", 7],
  ["Livin' on a Prayer", "Bon Jovi", 7], ["I Will Survive", "Gloria Gaynor", 6], ["Wonderwall", "Oasis", 6], ["9 to 5", "Dolly Parton", 6], ["Total Eclipse of the Heart", "Bonnie Tyler", 5], ["Shallow", "Lady Gaga and Bradley Cooper", 5],
  ["Bohemian Rhapsody", "Queen", 5], ["Don't Look Back in Anger", "Oasis", 5], ["Mamma Mia", "ABBA", 4], ["Rolling in the Deep", "Adele", 4], ["Let Me Entertain You", "Robbie Williams", 4], ["Fairytale of New York", "The Pogues", 3],
  ["Islands in the Stream", "Dolly Parton and Kenny Rogers", 3], ["Hey Jude", "The Beatles", 3], ["Someone Like You", "Adele", 3], ["Run", "Snow Patrol", 2], ["Chasing Cars", "Snow Patrol", 2], ["Local Hero", "", 2], ["Blaydon Races", "", 2]];
(async () => {
  await import('../server/index');
  const { q, one } = await import('../server/db');
  const base = process.env.APP_URL!;
  for (let i = 0; i < 80; i++) { try { if ((await fetch(base + '/api/health')).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 250)); }
  await fetch(base + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'kaz@example.com', name: 'Karaoke with Kaz', kind: 'presenter', town: 'Newcastle' }) });
  const acc = await one("select * from accounts where slug = 'karaoke-with-kaz'");
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let ago = 372; ago >= 1; ago--) {
    const d = new Date(Date.now() - ago * 86400000), dow = d.getUTCDay();
    if (!(dow === 5 || dow === 6 || (dow === 4 && rnd() < 0.3))) continue;
    const singers = Math.round(14 + (372 - ago) / 372 * 16 + rnd() * 12 + (dow === 6 ? 6 : 0)), requests = Math.round(singers * (1.3 + rnd() * 0.5)), sung = Math.round(requests * (0.78 + rnd() * 0.12));
    const picks = new Map<number, number>(); const totalW = SONGS.reduce((t, s) => t + s[2], 0);
    for (let k = 0; k < requests; k++) { let w = rnd() * totalW, i = 0; while ((w -= SONGS[i][2]) > 0) i++; picks.set(i, (picks.get(i) || 0) + 1); }
    const top = [...picks.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([i, n]) => ({ title: SONGS[i][0], artist: SONGS[i][1], n }));
    const report = { requests, accepted: Math.round(requests * 0.93), declined: Math.round(requests * 0.07), sung, singers, top, busiestHour: { hour: 21 + Math.floor(rnd() * 2), requests: Math.round(requests * 0.38) }, minutes: 200 };
    const night = await one("insert into nights (account_id, venue, town, opened_at, ended_at, report) values ($1, 'The Lantern & Lark', 'Newcastle', $2, $3, $4) returning *", [acc.id, new Date(d.getTime() - 3 * 3600e3), d, JSON.stringify(report)]);
    for (const [i, n] of picks) await q('insert into song_counts (account_id, night_id, day, k, title, artist, asks, sung) values ($1, $2, $3, $4, $5, $6, $7, $8)', [acc.id, night.id, d.toISOString().slice(0, 10), SONGS[i][0].toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), SONGS[i][0], SONGS[i][1], n, Math.round(n * 0.85)]);
  }
  console.log('seeded', (await one('select count(*)::int as n from nights where account_id = $1', [acc.id])).n, 'nights at', base);
})();
