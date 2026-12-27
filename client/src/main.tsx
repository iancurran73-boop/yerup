import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App, { type Ready } from './App';
import './styles/fonts.css';

const root = document.getElementById('root')!;
const page = (ready: Ready) => <BrowserRouter><App ready={ready} /></BrowserRouter>;

async function start() {
  if (!root.dataset.ready) return createRoot(root).render(page({}));
  // This page came with its words in place (see prerender.tsx). Fetch its code first, then bring it to life.
  const ready: Ready = root.dataset.ready === 'home' ? { Home: (await import('./site/Home')).default } : { Legal: (await import('./site/Legal')).default };
  hydrateRoot(root, page(ready));
}
start();
