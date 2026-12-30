// Database access. Postgres when DATABASE_URL is set; otherwise a small local Postgres (PGlite) kept in ./data.
import pg from 'pg';

type Impl = { query(text: string, params?: any[]): Promise<{ rows: any[] }> };
let impl: Impl;

const SCHEMA = `
create table if not exists accounts (
  id serial primary key,
  kind text not null default 'presenter',
  name text not null,
  host text not null default '',
  town text not null default '',
  slug text not null unique,
  colour text not null default '#FF7A5C',
  status text not null default 'pending',
  billing_interval text not null default 'monthly',
  trial_ends_at timestamptz,
  overdue_since timestamptz,
  stripe_customer text,
  stripe_subscription text,
  branded boolean not null default false,
  branding_paid_at timestamptz,
  theme jsonb not null default '{}',
  max_live int not null default 2,
  auto_accept boolean not null default false,
  fair boolean not null default true,
  msg_yes text not null default 'You''re in. Listen out for your name.',
  msg_no text not null default 'Sorry, {host} {why}. Pick another?',
  created_at timestamptz not null default now(),
  last_active_at timestamptz
);
alter table accounts add column if not exists poster jsonb not null default '{}';
alter table accounts add column if not exists comp boolean not null default false;
create table if not exists users (
  id serial primary key,
  account_id int references accounts(id) on delete cascade,
  email text not null unique,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists login_tokens (
  token_hash text primary key,
  user_id int not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);
create table if not exists sessions (
  id_hash text primary key,
  user_id int not null references users(id) on delete cascade,
  acting_account int,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create table if not exists gigs (
  id serial primary key,
  account_id int not null references accounts(id) on delete cascade,
  day text not null,
  venue text not null,
  town text not null default '',
  starts text not null default '8pm',
  ends text not null default '11pm'
);
create table if not exists nights (
  id serial primary key,
  account_id int not null references accounts(id) on delete cascade,
  venue text not null default '',
  town text not null default '',
  until text not null default '',
  opened_at timestamptz not null default now(),
  ended_at timestamptz,
  paused boolean not null default false,
  accepted int not null default 0,
  declined int not null default 0,
  total int not null default 0
);
create table if not exists songs (
  id serial primary key,
  account_id int not null references accounts(id) on delete cascade,
  title text not null,
  artist text not null default '',
  enabled boolean not null default true
);
create index if not exists songs_account on songs(account_id);
create table if not exists imports (
  id serial primary key,
  account_id int not null references accounts(id) on delete cascade,
  source text not null default '',
  format text not null default '',
  files int not null default 0,
  kept int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists singers (
  id serial primary key,
  night_id int not null references nights(id) on delete cascade,
  token text not null,
  name text not null default '',
  blocked boolean not null default false,
  unique (night_id, token)
);
create table if not exists requests (
  id serial primary key,
  night_id int not null references nights(id) on delete cascade,
  singer_id int references singers(id) on delete cascade,
  who text not null,
  title text not null,
  artist text not null default '',
  song_id int,
  duet text not null default '',
  key_change int not null default 0,
  status text not null default 'pending',
  why text,
  ord double precision not null default 0,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists requests_night on requests(night_id);
create table if not exists admin_log (
  id serial primary key,
  user_id int,
  action text not null,
  account_id int,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists orders (
  id serial primary key,
  account_id int references accounts(id) on delete cascade,
  item text not null,
  qty int not null default 1,
  amount numeric(10,2) not null default 0,
  ship_name text not null default '',
  ship_address text not null default '',
  stripe_session text unique,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table requests add column if not exists note text not null default '';
alter table requests add column if not exists nudged text not null default '';
alter table requests add column if not exists misses int not null default 0;
alter table accounts add column if not exists room_check boolean not null default false;
alter table nights add column if not exists code text not null default '';
alter table singers add column if not exists inroom boolean not null default false;
alter table nights add column if not exists report jsonb;
alter table accounts add column if not exists dedications boolean not null default true;
alter table accounts add column if not exists sharing boolean not null default true;
alter table accounts add column if not exists auto_full boolean not null default true;
alter table accounts add column if not exists mascot text not null default '';
alter table accounts add column if not exists card_logo text not null default '';
alter table accounts add column if not exists song_mins int not null default 4;
alter table accounts add column if not exists buffer_mins int not null default 5;
alter table accounts add column if not exists msg_full text not null default 'Sorry, we have enough singers for this evening. There''s always next time.';
alter table nights add column if not exists starts_at timestamptz;
alter table nights add column if not exists ends_at timestamptz;
alter table nights add column if not exists more boolean not null default false;
alter table nights add column if not exists undo jsonb;
alter table nights add column if not exists practice boolean not null default false;
alter table nights add column if not exists mode text not null default 'karaoke';
alter table requests add column if not exists play boolean not null default false;
alter table accounts add column if not exists draw_on boolean not null default false;
alter table accounts add column if not exists draw_prize text not null default '';
alter table nights add column if not exists draw jsonb;
-- Everyone who joined while the early bird price was on keeps that price while their subscription continues.
alter table accounts add column if not exists early_bird boolean not null default true;
-- Pro accounts get gameshow mode: quiz, bingo, the wheel and the numbers draw. In gameshow mode the QR code opens the game instead of requests.
alter table accounts add column if not exists pro boolean not null default false;
alter table accounts add column if not exists gameshow boolean not null default false;
alter table accounts add column if not exists quiz_rest_weeks int not null default 8;
alter table accounts add column if not exists game text not null default 'quiz';
-- '' is the standard plan, 'pro' is Pro for one presenter or venue, 'venues' is Pro for up to three sites on one bill.
alter table accounts add column if not exists plan text not null default '';
-- The horse race and The Last Box. Each holds what has been drawn, so neither ever leaves the server with the rest of the account.
alter table accounts add column if not exists race jsonb;
alter table accounts add column if not exists boxes jsonb;
-- Pro paid for through Stripe. Only this kind is taken away when the subscription goes back to the standard price; Pro given by hand in /admin is left alone.
alter table accounts add column if not exists pro_billed boolean not null default false;
-- The plan picked on the sign-up page, so the card step opens with it chosen.
alter table accounts add column if not exists want_plan text not null default '';
create table if not exists shows (account_id int primary key references accounts(id) on delete cascade, kind text not null, config jsonb not null, state jsonb not null, updated_at timestamptz not null default now());
create table if not exists quizzes (id serial primary key, account_id int not null references accounts(id) on delete cascade, config jsonb not null, questions jsonb not null, pos int not null default -1, phase text not null default 'lobby', asked_at timestamptz, created_at timestamptz not null default now(), ended_at timestamptz);
create table if not exists quiz_teams (id serial primary key, quiz_id int not null references quizzes(id) on delete cascade, name text not null, token text not null, score int not null default 0, ms bigint not null default 0, unique (quiz_id, token));
create table if not exists quiz_answers (quiz_id int not null references quizzes(id) on delete cascade, team_id int not null references quiz_teams(id) on delete cascade, pos int not null, choice int not null, ok boolean not null, ms int not null, primary key (team_id, pos));
create table if not exists tickets (id serial primary key, account_id int not null references accounts(id) on delete cascade, kind text not null default 'issue', subject text not null, body text not null, status text not null default 'open', decision text not null default '', price text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists tickets_account on tickets (account_id);
create table if not exists ticket_notes (id serial primary key, ticket_id int not null references tickets(id) on delete cascade, who text not null, body text not null, at timestamptz not null default now());
create table if not exists quiz_own (id serial primary key, account_id int not null references accounts(id) on delete cascade, q text not null, a text not null, w jsonb not null, pic text not null default '', created_at timestamptz not null default now());
create index if not exists quiz_own_account on quiz_own (account_id);
create table if not exists quiz_used (account_id int not null references accounts(id) on delete cascade, qid text not null, used_at timestamptz not null default now(), primary key (account_id, qid));
alter table accounts add column if not exists draw_per text not null default 'song';
alter table accounts add column if not exists draw_cap int not null default 0;
alter table accounts add column if not exists draw_show boolean not null default true;
alter table accounts add column if not exists draw_once boolean not null default true;
alter table accounts add column if not exists draw_when text not null default '';
alter table accounts add column if not exists draw_plays boolean not null default false;
alter table accounts add column if not exists referred_by int;
alter table accounts add column if not exists referral_rewarded_at timestamptz;
alter table accounts add column if not exists free_months int not null default 0;
create table if not exists song_counts (
  id serial primary key,
  account_id int not null references accounts(id) on delete cascade,
  night_id int not null references nights(id) on delete cascade,
  day date not null,
  k text not null,
  title text not null,
  artist text not null default '',
  asks int not null default 0,
  sung int not null default 0,
  unique (night_id, k)
);
create index if not exists song_counts_day on song_counts(day);
create index if not exists song_counts_account on song_counts(account_id, day);
create table if not exists wanted (
  id serial primary key,
  account_id int not null references accounts(id) on delete cascade,
  title text not null,
  artist text not null default '',
  k text not null,
  asks int not null default 1,
  last_asked timestamptz not null default now(),
  unique (account_id, k)
);
create table if not exists push_subs (
  id serial primary key,
  singer_id int not null references singers(id) on delete cascade,
  endpoint text not null,
  p256dh text not null default '',
  auth text not null default '',
  unique (singer_id, endpoint)
);
create table if not exists settings (
  k text primary key,
  v text not null
);
create table if not exists stripe_events (
  id text primary key,
  type text not null default '',
  created_at timestamptz not null default now()
)`;

export async function initDb() {
  if (process.env.DATABASE_URL) {
    impl = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const { pg_trgm } = await import('@electric-sql/pglite/contrib/pg_trgm');
    const dir = process.env.PGLITE_DIR || './data/pglite';
    const db: any = dir === 'memory' ? new PGlite({ extensions: { pg_trgm } }) : new PGlite(dir, { extensions: { pg_trgm } });
    await db.waitReady;
    impl = { query: (t, p) => db.query(t, p) };
  }
  for (const stmt of SCHEMA.split(';\n')) await impl.query(stmt);
  // Fast search on big song lists. If the extension is not available the search still works, only slower.
  try {
    await impl.query('create extension if not exists pg_trgm');
    await impl.query("create index if not exists songs_search on songs using gin ((lower(title || ' ' || artist)) gin_trgm_ops)");
  } catch (e: any) {
    console.warn('[db] song search index not created:', e.message);
  }
}

export const q = async (text: string, params: any[] = []): Promise<any[]> => (await impl.query(text, params)).rows;
export const one = async (text: string, params: any[] = []): Promise<any> => (await q(text, params))[0];
