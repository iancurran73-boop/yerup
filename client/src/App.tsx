import { StrictMode, Suspense, lazy, type ComponentType } from 'react';
import { Routes, Route } from 'react-router-dom';

type Page<P = {}> = ComponentType<P>;
/* The two pages the build writes out as finished HTML. Whoever shows one passes it in ready loaded,
   so the browser picks up the HTML that is already there instead of blanking it. */
export type Ready = { Home?: Page; Legal?: Page<{ page: 'privacy' | 'terms' }> };

// Each area loads only its own code and styles: the marketing site, the signed-in pages, and the singer page.
const LazyHome = lazy(() => import('./site/Home'));
const LazyLegal = lazy(() => import('./site/Legal'));
const Auth = lazy(() => import('./portal/Auth'));
const Portal = lazy(() => import('./portal/Portal'));
const Admin = lazy(() => import('./admin/Admin'));
const Singer = lazy(() => import('./singer/Singer'));
const Screen = lazy(() => import('./singer/Screen'));
const GameshowPage = lazy(() => import('./site/Gameshow'));
const CarePage = lazy(() => import('./site/Care'));

export default function App({ ready = {} }: { ready?: Ready }) {
  const Home = ready.Home || LazyHome, Legal = ready.Legal || LazyLegal;
  return (
    <StrictMode>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/privacy" element={<Legal page="privacy" />} />
          <Route path="/terms" element={<Legal page="terms" />} />
          <Route path="/gameshow" element={<GameshowPage />} />
          <Route path="/care-homes" element={<CarePage />} />
          <Route path="/login" element={<Auth mode="login" />} />
          <Route path="/signup" element={<Auth mode="signup" />} />
          <Route path="/portal" element={<Portal />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/:slug/screen" element={<Screen />} />
          <Route path="/:slug" element={<Singer />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </Suspense>
    </StrictMode>
  );
}
