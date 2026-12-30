// Yer Up server. Serves the API, the uploaded logos and, in production, the built website.
import './env';
import express from 'express';
import { initDb, q } from './db';
import { PROD, billingOn, proOn, Problem, sameOrigin, endNight, backfillSongCounts, throttle } from './core';
import { pub } from './public';
import { portal } from './portal';
import { admin, UPLOADS } from './admin';
import { billing } from './billing';
import { pages } from './pages';
import { game } from './quiz';
import { shows } from './games';
import { race } from './race';
import { boxes } from './boxes';
import { help } from './help';


const CSP = ["default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://www.tobiadonadon.com", "media-src 'self' blob:", "connect-src 'self'", "worker-src 'self'", "manifest-src 'self'",
  "frame-ancestors 'self'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"].join('; ');
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin'); res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  // Only our own scripts may run. Fonts are our own files; a pub's bespoke typeface still comes from Google Fonts. Pictures come from this site and the design library.
  res.setHeader('Content-Security-Policy', CSP);
  if (PROD) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  next();
});
// Stripe's webhook needs the untouched body, so JSON parsing skips that one address.
const json = express.json({ limit: '2mb' });
app.use((req, res, next) => (req.path === '/api/stripe/webhook' ? next() : json(req, res, next)));
// Whatever was sent, the routes are handed a plain object: never nothing, a list, a number or a string.
app.use((req, res, next) => { if (req.path !== '/api/stripe/webhook' && (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))) req.body = {}; next(); });
// A backstop against one address hammering the public pages. Set high, because a full pub can share one address.
app.use('/api/p', (req, res, next) => { try { throttle('pub:' + req.ip, 6000); next(); } catch (e) { next(e); } });
app.use(sameOrigin);
app.use(billing);
app.use(pub);
app.use(game);
app.use(shows);
app.use(race);
app.use(boxes);
app.use(help);
app.use(portal);
app.use(admin);
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use('/uploads', express.static(UPLOADS, { maxAge: '7d', setHeaders: (res) => res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'") }));

app.use(pages);

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof Problem) return res.status(err.status).json({ error: err.message });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'That is too big to send in one go.' });
  if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'That could not be read.' });   // broken JSON and the like
  console.error('[error]', req.method, req.path, err);
  res.status(500).json({ error: 'Something went wrong on our side.' });
});

/* Housekeeping: a night nobody ended closes itself 24 hours after it opened, and old sign-in records are cleared. */
async function tidy() {
  for (const night of await q("select * from nights where ended_at is null and opened_at < now() - interval '24 hours'")) await endNight(night);
  await q("delete from login_tokens where expires_at < now() - interval '1 day'");
  await q('delete from sessions where expires_at < now()');
  // players' names in the horse race and The Last Box go after 12 hours at most
  await q("update accounts set race = null where race is not null and (race->>'touched')::bigint < $1", [Date.now() - 12 * 3600e3]);
  await q("update accounts set boxes = boxes - 'game' where (boxes->'game'->>'touched')::bigint < $1", [Date.now() - 12 * 3600e3]);
}

const port = Number(process.env.PORT || 3000);
initDb().then(() => {
  // On the live server only Nginx talks to this, so it listens on the machine's own address and nothing reaches it from outside.
  app.listen(port, process.env.HOST || (PROD ? '127.0.0.1' : '0.0.0.0'), () => console.log(`Yer Up is listening on port ${port}${process.env.DATABASE_URL ? '' : ' (local database in ./data)'}`));
  if (billingOn() && !proOn()) console.warn('STRIPE_PRICE_PRO is not set: the site says Pro can be chosen at sign-up, but nobody can buy it yet.');
  tidy().catch(console.error);
  backfillSongCounts().catch((e) => console.error('song count backfill failed', e));
  setInterval(() => tidy().catch(console.error), 600e3).unref();
}).catch((e) => { console.error('Could not start:', e); process.exit(1); });
