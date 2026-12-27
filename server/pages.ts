// The web pages themselves: which addresses exist, and what search engines and link previews are told about each.
import { Router } from 'express';
import compression from 'compression';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { one } from './db';
import { APP_URL, PRICE } from './core';

const CLIENT = path.resolve('dist/client'), READY = path.resolve('dist/pages');
const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type Head = { title: string; about: string; at?: string; hide?: boolean; extra?: string };
const HOME: Head = {
  title: "Yer Up! Karaoke, quiz and bingo nights from your customers' phones",
  about: `Yer Up runs pub entertainment from one QR code: karaoke lists and song requests, quizzes, bingo, a prize wheel and a numbers draw on your own TV. From £${PRICE.monthly} a month, first month free.`,
  at: '/',
  extra: `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Yer Up', url: `${APP_URL}/`, applicationCategory: 'BusinessApplication', operatingSystem: 'Any, in a web browser',
    description: 'Karaoke lists, song requests, quizzes, bingo, a prize wheel and a numbers draw for pubs, from one QR code and the customers\' own phones.',
    offers: [['Monthly', PRICE.monthly], ['Yearly', PRICE.yearly]].map(([name, price]) => ({ '@type': 'Offer', name, price: String(price), priceCurrency: 'GBP' })),
  }).replace(/</g, '\\u003c')}</script>`,
};
const FIXED: Record<string, Head> = {
  '/': HOME,
  '/privacy': { title: 'Privacy · Yer Up', about: 'What Yer Up keeps about singers, presenters and pubs, why, and for how long.', at: '/privacy' },
  '/terms': { title: 'Terms · Yer Up', about: 'The terms for using Yer Up, for karaoke, song requests and game nights in pubs.', at: '/terms' },
  '/gameshow': { title: 'Gameshow nights: quiz, bingo and more · Yer Up Pro', about: 'Yer Up Pro turns the QR code on your tables into a quiz, UK 90-ball bingo, a prize wheel, a numbers draw or higher or lower, on your own TV. £14.99 a month.', at: '/gameshow' },
  '/care-homes': { title: 'Bingo, quizzes and games for care homes · Yer Up', about: 'Bingo, quizzes with your own photo rounds, music bingo and higher or lower on the lounge TV, run from one laptop. £4.99 a month for care homes and day centres.', at: '/care-homes' },
  '/login': { title: 'Sign in · Yer Up', about: 'Sign in to your Yer Up desk.', at: '/login' },
  '/signup': { title: 'Start your free month · Yer Up', about: HOME.about, at: '/signup' },
  '/portal': { title: 'Yer Up', about: 'Your Yer Up desk.', hide: true },
  '/admin': { title: 'Yer Up', about: 'Yer Up admin.', hide: true },
};
const MISSING: Head = { title: 'Nothing at this address · Yer Up', about: 'There is no Yer Up page at this address.', hide: true };

function tags({ title, about, at, hide, extra }: Head) {
  const t = esc(title), d = esc(about), url = esc(APP_URL + (at || '/')), pic = esc(`${APP_URL}/share.png`);
  return [
    `<title>${t}</title>`, `<meta name="description" content="${d}">`,
    hide ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">`,
    ...(hide ? [] : [
      '<meta property="og:type" content="website">', '<meta property="og:site_name" content="Yer Up">', '<meta property="og:locale" content="en_GB">',
      `<meta property="og:title" content="${t}">`, `<meta property="og:description" content="${d}">`, `<meta property="og:url" content="${url}">`,
      `<meta property="og:image" content="${pic}">`, '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
      '<meta property="og:image:alt" content="Karaoke night? Yer Up! Clack, the Yer Up mascot, holding out a microphone.">',
      '<meta name="twitter:card" content="summary_large_image">',
    ]),
    extra || '',
  ].filter(Boolean).join('\n');
}

/* A singer page, or its pub screen, exists only if an account has that address. */
async function headFor(where: string): Promise<Head> {
  if (Object.hasOwn(FIXED, where)) return FIXED[where];
  const m = /^\/([a-z0-9-]{1,60})(\/screen)?$/.exec(where);
  const a = m && await one('select name, slug from accounts where slug = $1', [m[1]]);
  if (!a) return MISSING;
  return { title: `${a.name}: ask for a song`, about: 'Pick a song on your own phone and see your place in the list. No app, no sign-up.', at: `/${a.slug}`, hide: !!m[2] };
}

export const pages = Router();
if (fs.existsSync(path.join(CLIENT, 'index.html'))) {
  const read = (f: string) => fs.readFileSync(f, 'utf8');
  const shell = read(path.join(CLIENT, 'index.html'));
  // Written by the build with their words already in place, so they can be read before any script runs.
  const ready: Record<string, string> = {};
  for (const [at, f] of [['/', 'home'], ['/privacy', 'privacy'], ['/terms', 'terms']])
    if (fs.existsSync(path.join(READY, f + '.html'))) ready[at] = read(path.join(READY, f + '.html'));

  // Only the site's files and pages are compressed. The live updates under /api must never be held back.
  pages.use(compression());
  // Built files have their contents in their name, so a browser can keep them for good.
  pages.use('/assets', express.static(path.join(CLIENT, 'assets'), { maxAge: '1y', immutable: true, fallthrough: false }));
  pages.use(express.static(CLIENT, { maxAge: '1h', index: false }));
  pages.get('*', async (req, res, next) => {
    try {
      const where = req.path.toLowerCase().replace(/(.)\/+$/, '$1');
      const head = await headFor(where);
      res.status(head === MISSING ? 404 : 200).set('Cache-Control', 'no-cache').type('html')
        .send((ready[where] || shell).replace(/<!--head-->[\s\S]*?<!--\/head-->/, () => tags(head)));
    } catch (e) { next(e); }
  });
}
