// Gameshow mode: the quiz. Teams join from the same QR code, answer on their phones, and the scores keep themselves.
// Yer Up never takes entry money or pays prizes: the winner is decided by score alone.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { q, one } from './db';
import { Problem, wrap, guard, clean, rude, standing, changed, inTurn, rand } from './core';
import { UPLOADS, looksLike } from './admin';

type Q = { id: string; cat: string; q: string; a: string; w: string[]; d: string; pic?: string; by?: string };
const FILE = path.resolve('server/quiz/bank.json');
export const BANK: Q[] = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
const CATS = () => { const m = new Map<string, number>(); for (const b of BANK) m.set(b.cat, (m.get(b.cat) || 0) + 1); return [...m].map(([name, count]) => ({ name, count })); };
/* A host's own questions sit beside the bank as one more category. They are theirs: nobody else's quiz can draw on them. */
export const OWN = 'Your own questions', OWN_MAX = 600;
const ownOf = async (accountId: number): Promise<Q[]> => (await q('select * from quiz_own where account_id = $1 order by id', [accountId])).map((r: any) => ({ id: `own-${r.id}`, cat: OWN, q: r.q, a: r.a, w: r.w, d: 'easy', pic: r.pic || undefined }));
const LEVEL: Record<string, number> = { easy: 0, medium: 1, hard: 2 };
const shuffle = <T>(xs: T[]) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const int = (v: any, lo: number, hi: number, d: number) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const GRACE = 1500;   // a tap that left the phone just as the clock ran out still counts

/* A room full of teams answering at once should not make every phone reload on every tap: tell everyone at most every second and a half. */
const waiting = new Map<number, NodeJS.Timeout>();
const soon = (accountId: number) => { if (!waiting.has(accountId)) waiting.set(accountId, setTimeout(() => { waiting.delete(accountId); changed(accountId); }, 1500).unref()); };

const live = (accountId: number) => one('select * from quizzes where account_id = $1 order by id desc limit 1', [accountId]);
const acct = async (req: any) => { const a = await one('select * from accounts where id = $1', [req.user.accountId]); if (!a) throw new Problem(404, 'Account not found.'); return a; };
const left = (z: any) => (z.phase === 'question' && z.asked_at ? Math.max(0, z.config.secs * 1000 - (Date.now() - new Date(z.asked_at).getTime())) : 0);
/* The clock closes a question by itself: once time is up it counts as closed, whether or not the host has tapped. */
const phaseOf = (z: any) => (z.phase === 'question' && left(z) === 0 ? 'closed' : z.phase);

/* Pick the night's questions. One category per round, in the order the host chose, easy ones first.
   A question this account has asked within its rest period is left out; if a category runs short, the longest-rested ones come back first. */
async function pick(a: any, cats: string[], rounds: number, per: number) {
  const used = new Map<string, number>((await q('select qid, used_at from quiz_used where account_id = $1', [a.id])).map((u: any) => [u.qid, new Date(u.used_at).getTime()]));
  const cutoff = Date.now() - a.quiz_rest_weeks * 7 * 864e5, taken = new Set<string>(), out: any[] = [];
  const own = cats.includes(OWN) ? await ownOf(a.id) : [];
  for (let r = 0; r < rounds; r++) {
    const cat = cats[r % cats.length], pool = (cat === OWN ? own : BANK).filter((b) => b.cat === cat && !taken.has(b.id));
    if (pool.length < per) throw new Problem(400, cat === OWN ? `You have ${pool.length} of your own questions left for this quiz. Add more, ask for fewer a round, or add another category.` : `There are only ${pool.length} ${cat} questions left for this quiz. Ask for fewer, or add another category.`);
    const fresh = shuffle(pool.filter((b) => (used.get(b.id) || 0) < cutoff));
    const rested = pool.filter((b) => (used.get(b.id) || 0) >= cutoff).sort((x, y) => used.get(x.id)! - used.get(y.id)!);
    const chosen = [...fresh, ...rested].slice(0, per).sort((x, y) => LEVEL[x.d] - LEVEL[y.d]);
    for (const b of chosen) {
      taken.add(b.id);
      const opts = shuffle([b.a, ...b.w]);
      out.push({ qid: b.id, cat, round: r + 1, q: b.q, opts, right: opts.indexOf(b.a), pic: b.pic || '', by: b.by || '' });
    }
  }
  return out;
}

const board = (quizId: number, n = 50) => q('select name, score from quiz_teams where quiz_id = $1 order by score desc, ms asc, id asc limit $2', [quizId, n]);

/* What everyone may see. The right answer is only in here once the host's settings say it can be shown. */
async function view(z: any, full = false) {
  const ph = phaseOf(z), c = z.config, cur = z.pos >= 0 ? z.questions[z.pos] : null, over = ph === 'final' || ph === 'answers';
  const teams = await one('select count(*)::int as n from quiz_teams where quiz_id = $1', [z.id]);
  const answered = cur ? await one('select count(*)::int as n from quiz_answers where quiz_id = $1 and pos = $2', [z.id, z.pos]) : { n: 0 };
  const showRight = full || over || (ph === 'closed' && c.reveal);
  return {
    phase: ph, pos: z.pos, total: z.questions.length, rounds: c.rounds, per: c.per, secs: c.secs, left: left(z), teams: teams.n, answered: answered.n, reveal: !!c.reveal,
    q: cur && !over && ph !== 'scores' ? { cat: cur.cat, round: cur.round, n: (z.pos % c.per) + 1, text: cur.q, opts: cur.opts, pic: cur.pic, ...(showRight ? { right: cur.right, by: cur.by } : {}) } : null,
    round: cur ? cur.round : 0, cats: c.cats,
    board: ph === 'scores' || over || full ? await board(z.id, full ? 200 : 10) : null,
    answers: ph === 'answers' || (full && over) ? z.questions.map((x: any) => ({ round: x.round, cat: x.cat, text: x.q, right: x.opts[x.right], by: x.by })) : null,
  };
}

export const game = Router();
game.use('/api/portal/game', guard('user'));

game.get('/api/portal/game', wrap(async (req: any, res) => {
  const a = await acct(req), z = await live(a.id);
  const mine = await one('select count(*)::int as n from quiz_own where account_id = $1', [a.id]);
  res.json({ pro: a.pro, gameshow: a.gameshow, restWeeks: a.quiz_rest_weeks, cats: [...CATS(), ...(mine.n ? [{ name: OWN, count: mine.n, own: true }] : [])], own: mine.n, ownMax: OWN_MAX, quiz: z ? await view(z, true) : null });
}));

/* Presenter mode or gameshow mode. In gameshow mode the QR code opens the quiz instead of song requests. */
game.post('/api/portal/game/mode', wrap(async (req: any, res) => {
  const a = await acct(req), on = !!req.body.gameshow;
  if (on && !a.pro) throw new Problem(403, 'Gameshow mode comes with Pro.');
  await q('update accounts set gameshow = $1 where id = $2', [on, a.id]);
  changed(a.id); res.json({ ok: true, gameshow: on });
}));

game.post('/api/portal/game/quiz', wrap(async (req: any, res) => {
  const a = await acct(req);
  if (!a.pro) throw new Problem(403, 'Quizzes come with Pro.');
  if (!standing(a).ok) throw new Problem(402, 'This account is not running.');
  const known = new Set([...BANK.map((b) => b.cat), OWN]);
  const cats = (Array.isArray(req.body.cats) ? req.body.cats : []).map(String).filter((c: string) => known.has(c)).slice(0, 12);
  if (!cats.length) throw new Problem(400, 'Choose at least one category.');
  const rounds = int(req.body.rounds, 1, 10, 4), per = int(req.body.per, 3, 15, 10), secs = int(req.body.secs, Number(process.env.QUIZ_MIN_SECS) || 10, 90, 20);
  const restWeeks = int(req.body.restWeeks, 1, 52, a.quiz_rest_weeks);
  await inTurn(a.id, async () => {
    const old = await live(a.id);
    if (old && old.phase !== 'answers' && old.phase !== 'final') throw new Problem(409, 'A quiz is already running. End it first.');
    if (old) await q('delete from quizzes where id = $1', [old.id]);
    await q('update accounts set quiz_rest_weeks = $1 where id = $2', [restWeeks, a.id]);
    const questions = await pick({ ...a, quiz_rest_weeks: restWeeks }, cats, rounds, per);
    await q('insert into quizzes (account_id, config, questions) values ($1, $2, $3)', [a.id, JSON.stringify({ cats, rounds, per, secs, reveal: !!req.body.reveal }), JSON.stringify(questions)]);
  });
  changed(a.id); res.json({ ok: true });
}));

/* ---------- the host's own questions ---------- */
const pro = async (req: any) => { const a = await acct(req); if (!a.pro) throw new Problem(403, 'Your own questions come with Pro.'); return a; };
function shape(body: any) {
  const text = clean(body.q, 220), right = clean(body.a, 90), wrong = (Array.isArray(body.w) ? body.w : []).map((x: any) => clean(x, 90)).filter(Boolean).slice(0, 3);
  if (text.length < 5) throw new Problem(400, 'Write the question.');
  if (!right) throw new Problem(400, 'Give the right answer.');
  if (wrong.length < 3) throw new Problem(400, 'Give three wrong answers, so there are four to choose from.');
  if (new Set([right, ...wrong].map((x) => x.toLowerCase())).size < 4) throw new Problem(400, 'The four answers must all be different.');
  return { text, right, wrong };
}
function picture(accountId: number, dataUrl: any) {   // a photo or drawing only: PNG, JPG or WebP, checked by its first bytes
  if (!dataUrl) return '';
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m) throw new Problem(400, 'The picture must be a PNG, JPG or WebP.');
  const buf = Buffer.from(m[2], 'base64'); if (buf.length > 900e3) throw new Problem(413, 'Keep each picture under 900 KB.');
  if (!looksLike(m[1], buf)) throw new Problem(400, 'That file is not the kind of picture it says it is.');
  fs.mkdirSync(UPLOADS, { recursive: true });
  const name = `quiz-${accountId}-${rand(8)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  fs.writeFileSync(path.join(UPLOADS, name), buf); return `/uploads/${name}`;
}
const room = async (a: any, extra: number) => { const n = (await one('select count(*)::int as n from quiz_own where account_id = $1', [a.id])).n; if (n + extra > OWN_MAX) throw new Problem(400, `You can keep up to ${OWN_MAX} of your own questions. You have ${n}.`); };
game.get('/api/portal/game/own', wrap(async (req: any, res) => { const a = await pro(req); res.json({ questions: (await q('select id, q, a, w, pic from quiz_own where account_id = $1 order by id desc', [a.id])), max: OWN_MAX }); }));
game.post('/api/portal/game/own', wrap(async (req: any, res) => {
  const a = await pro(req), s = shape(req.body); await room(a, 1);
  const pic = picture(a.id, req.body.pic);
  const row = await one('insert into quiz_own (account_id, q, a, w, pic) values ($1, $2, $3, $4, $5) returning id', [a.id, s.text, s.right, JSON.stringify(s.wrong), pic]);
  res.json({ ok: true, id: row.id });
}));
/* Paste many at once, one question a line: question | right answer | wrong | wrong | wrong. Tabs work too, so a spreadsheet can be pasted straight in. */
game.post('/api/portal/game/own/paste', wrap(async (req: any, res) => {
  const a = await pro(req), lines = String(req.body.text || '').slice(0, 200000).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, OWN_MAX);
  const good: any[] = [], skipped: { line: number; why: string }[] = [];
  lines.forEach((l, i) => { const parts = l.split(l.includes('\t') ? '\t' : '|').map((x) => x.trim()); try { good.push(shape({ q: parts[0], a: parts[1], w: parts.slice(2, 5) })); } catch (e: any) { skipped.push({ line: i + 1, why: e.message }); } });
  if (!good.length) throw new Problem(400, skipped.length ? `None of those lines could be read. Line ${skipped[0].line}: ${skipped[0].why}` : 'Paste at least one question.');
  await room(a, good.length);
  for (const s of good) await q('insert into quiz_own (account_id, q, a, w) values ($1, $2, $3, $4)', [a.id, s.text, s.right, JSON.stringify(s.wrong)]);
  res.json({ ok: true, added: good.length, skipped: skipped.slice(0, 20) });
}));
game.post('/api/portal/game/own/:id/delete', wrap(async (req: any, res) => {
  const a = await pro(req), row = await one('delete from quiz_own where id = $1 and account_id = $2 returning pic', [parseInt(req.params.id, 10) || 0, a.id]);
  if (!row) throw new Problem(404, 'That question is not there.');
  if (row.pic) fs.rm(path.join(UPLOADS, path.basename(row.pic)), () => {});
  res.json({ ok: true });
}));

/* The host's one button: start, close the question, show the scores, move on, finish. */
game.post('/api/portal/game/quiz/next', wrap(async (req: any, res) => {
  const a = await acct(req);
  await inTurn(a.id, async () => {
    const z = await live(a.id);
    if (!z) throw new Problem(409, 'No quiz is set up.');
    const ph = phaseOf(z), last = z.pos === z.questions.length - 1, endOfRound = (z.pos + 1) % z.config.per === 0;
    const ask = async (pos: number) => {
      await q("update quizzes set pos = $1, phase = 'question', asked_at = now() where id = $2", [pos, z.id]);
      await q('insert into quiz_used (account_id, qid) values ($1, $2) on conflict (account_id, qid) do update set used_at = now()', [a.id, z.questions[pos].qid]);
    };
    if (ph === 'lobby') await ask(0);
    else if (ph === 'question') await q("update quizzes set phase = 'closed' where id = $1", [z.id]);
    else if (ph === 'closed') { if (last) await q("update quizzes set phase = 'final', ended_at = now() where id = $1", [z.id]); else if (endOfRound) await q("update quizzes set phase = 'scores' where id = $1", [z.id]); else await ask(z.pos + 1); }
    else if (ph === 'scores') await ask(z.pos + 1);
    else if (ph === 'final') await q("update quizzes set phase = 'answers' where id = $1", [z.id]);
    else throw new Problem(409, 'The quiz has finished. End it to start another.');
  });
  changed(a.id); res.json({ ok: true });
}));

/* Ending a quiz deletes it, its team names and their answers. Only the note of which questions were asked is kept. */
game.post('/api/portal/game/quiz/end', wrap(async (req: any, res) => {
  const a = await acct(req);
  await q('delete from quizzes where account_id = $1', [a.id]);
  changed(a.id); res.json({ ok: true });
}));

/* ---------- the teams' side and the pub screen ---------- */
const token = (req: any) => { const t = String(req.headers['x-singer'] || ''); return /^[A-Za-z0-9_-]{16,80}$/.test(t) ? t : ''; };
async function find(slug: string) {
  const a = /^[a-z0-9-]{1,60}$/.test(slug) ? await one('select * from accounts where slug = $1', [slug]) : null;
  if (!a) throw new Problem(404, 'No such page.');
  return { a, on: a.gameshow && a.pro && standing(a).ok };
}

game.get('/api/p/:slug/quiz', wrap(async (req, res) => {
  const { a, on } = await find(req.params.slug), z = on ? await live(a.id) : null, t = token(req);
  let me: any = null;
  if (z && t) {
    const team = await one('select id, name, score from quiz_teams where quiz_id = $1 and token = $2', [z.id, t]);
    if (team) {
      const mine = z.pos >= 0 ? await one('select choice, ok from quiz_answers where team_id = $1 and pos = $2', [team.id, z.pos]) : null;
      const ph = phaseOf(z), told = ph === 'final' || ph === 'answers' || (ph === 'closed' && z.config.reveal);
      const ahead = await one('select count(*)::int as n from quiz_teams where quiz_id = $1 and (score > $2 or (score = $2 and (ms < (select ms from quiz_teams where id = $3) or (ms = (select ms from quiz_teams where id = $3) and id < $3))))', [z.id, team.score, team.id]);
      me = { name: team.name, picked: mine ? mine.choice : null, ...(told && mine ? { ok: mine.ok } : {}), ...(ph === 'scores' || ph === 'final' || ph === 'answers' ? { score: team.score, place: ahead.n + 1 } : {}) };
    }
  }
  res.json({ on, name: a.name, host: a.host || a.name, colour: a.colour, mascot: a.mascot, quiz: z ? await view(z) : null, me });
}));

game.post('/api/p/:slug/quiz/join', wrap(async (req, res) => {
  const { a, on } = await find(req.params.slug), t = token(req), z = on ? await live(a.id) : null;
  if (!t) throw new Problem(400, 'Missing team id.');
  if (!z || ['final', 'answers'].includes(z.phase)) throw new Problem(409, 'There is no quiz to join right now.');
  let name = clean(req.body.name, 24);
  if (!name) throw new Problem(400, 'Give your team a name.');
  if (rude(name)) throw new Problem(400, 'Pick a different team name.');
  if ((await one('select count(*)::int as n from quiz_teams where quiz_id = $1', [z.id])).n >= 200) throw new Problem(409, 'This quiz is full.');
  if (await one('select 1 as x from quiz_teams where quiz_id = $1 and lower(name) = lower($2) and token <> $3', [z.id, name, t])) name = `${name.slice(0, 21)} ${randomInt(2, 99)}`;
  await q('insert into quiz_teams (quiz_id, name, token) values ($1, $2, $3) on conflict (quiz_id, token) do update set name = excluded.name', [z.id, name, t]);
  changed(a.id); res.json({ ok: true, name });
}));

game.post('/api/p/:slug/quiz/answer', wrap(async (req, res) => {
  const { a, on } = await find(req.params.slug), t = token(req), z = on ? await live(a.id) : null;
  if (!z || !t) throw new Problem(409, 'There is no question open.');
  const pos = int(req.body.pos, 0, 999, -1), choice = int(req.body.choice, 0, 3, -1);
  const took = z.asked_at ? Date.now() - new Date(z.asked_at).getTime() : 1e9;
  if (z.phase !== 'question' || pos !== z.pos || choice < 0 || took > z.config.secs * 1000 + GRACE) throw new Problem(409, 'Time is up for that question.');
  const team = await one('select id from quiz_teams where quiz_id = $1 and token = $2', [z.id, t]);
  if (!team) throw new Problem(403, 'Join the quiz first.');
  const ok = choice === z.questions[pos].right;
  const put = await q('insert into quiz_answers (quiz_id, team_id, pos, choice, ok, ms) values ($1, $2, $3, $4, $5, $6) on conflict (team_id, pos) do nothing returning pos', [z.id, team.id, pos, choice, ok, Math.min(took, 2e9)]);
  if (!put.length) throw new Problem(409, 'Your team has already answered this one.');
  if (ok) await q('update quiz_teams set score = score + 1, ms = ms + $1 where id = $2', [Math.min(took, 2e9), team.id]);
  soon(a.id); res.json({ ok: true });
}));
