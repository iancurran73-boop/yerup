import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync } from 'node:fs';

// True once scripts/get-pictures.sh has put the marketing page's three pictures in client/public/rota/.
const ownPictures = existsSync('client/public/rota/glow.webp');

export default defineConfig(({ isSsrBuild }) => ({
  root: 'client',
  plugins: [react()],
  define: { __OWN_PICTURES__: JSON.stringify(ownPictures) },
  build: { outDir: '../dist/client', emptyOutDir: true, manifest: !isSsrBuild, copyPublicDir: !isSsrBuild },
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000', '/uploads': 'http://localhost:3000' } },
}));
