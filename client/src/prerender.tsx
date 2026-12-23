/* Run by "npm run build", after the site is built. Writes the marketing page, privacy and terms out as finished HTML
   in dist/pages, so search engines and link previews can read them without running any script. The server fills in the head. */
import fs from 'node:fs';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import App from './App';
import Home from './site/Home';
import Legal from './site/Legal';

const shell = fs.readFileSync('dist/client/index.html', 'utf8');
const manifest = JSON.parse(fs.readFileSync('dist/client/.vite/manifest.json', 'utf8'));
const EMPTY = '<div id="root"></div>';
if (!shell.includes(EMPTY)) throw new Error('prerender: index.html no longer has an empty root to fill');

fs.mkdirSync('dist/pages', { recursive: true });
for (const [name, at, source] of [['home', '/', 'src/site/Home.tsx'], ['privacy', '/privacy', 'src/site/Legal.tsx'], ['terms', '/terms', 'src/site/Legal.tsx']]) {
  const body = renderToString(<StaticRouter location={at}><App ready={{ Home, Legal }} /></StaticRouter>);
  const entry = manifest[source];
  const links = [...(entry.css || []).map((f: string) => `<link rel="stylesheet" crossorigin href="/${f}">`), `<link rel="modulepreload" crossorigin href="/${entry.file}">`];
  fs.writeFileSync(`dist/pages/${name}.html`, shell
    .replace('</head>', () => `${links.join('\n')}\n</head>`)
    .replace(EMPTY, () => `<div id="root" data-ready="${at === '/' ? 'home' : 'legal'}">${body}</div>`));
}
fs.rmSync('dist/client/.vite', { recursive: true });   // only needed here
console.log('Wrote home, privacy and terms as finished pages.');
