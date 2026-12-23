# Yer Up build notes (working file)
Stack: Node 22, Express, raw SQL on Postgres (pg in production, PGlite when DATABASE_URL is unset), React + Vite.
Routes: / marketing (Rota template from Construct), /login /signup, /portal, /admin, /:slug singer page.
Decisions from Ian: one plan £4.99/mo or £49/yr, card at sign-up, first month free, no VAT, seller "Ian Curran trading as Yerup",
presenters + pubs at launch, branded pub page = £100 one-off with a unique look per pub, desk laptop-first, no-show at host's discretion,
key change + duet partner in v1, domain yerup.co.uk, host on Hetzner box that runs Probari (probari-app-01, PM2 + Nginx + Postgres pattern).
Demo sources to reuse: /home/claude/cue-kj-demo/site/shared/{guest.css,desk.css,cue.js(parser, rotation)}.
Construct template code: fetch get_design rota what=code pictures=online with _save_result_to_file (5 parts).

## Progress
- Server DONE and tested (npm test: 15 unit + 45 API checks pass). Files: server/{db,core,public,portal,admin,billing,index}.ts, test/{unit.ts,api.ts,run.sh}.
- NEXT: client (singer page /:slug, portal, admin, login/signup), marketing site from Rota, deploy/ (PM2 + Nginx runbook), browser tests, zip, update scope doc (branding £100, unique look), reply.
- To stop test servers: pkill -f "server/index.ts"
- Client: Singer.tsx, Auth.tsx, Portal.tsx written and building. Home/Legal/Admin are stubs still. e2e test: test/e2e.py (playwright, python).
- Admin.tsx written (accounts, activity, branding studio). NEXT: marketing site (Rota), Legal pages, deploy files, e2e for admin+branding, zip, update scope doc.
