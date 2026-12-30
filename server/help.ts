// Help tickets and the "Ask Clack" ideas box. A customer reports a problem or suggests a game or feature from the portal;
// Yer Up answers from the admin page, sets where it stands, and for an idea records what was decided and any price.
import { Router } from 'express';
import { q, one } from './db';
import { Problem, wrap, guard, clean, limit, sendMail, adminEmails, APP_URL } from './core';

export const help = Router();
help.use('/api/portal/help', guard('user'));
help.use('/api/admin/help', guard('admin'));

export const KINDS = ['issue', 'idea'], STATUSES = ['open', 'in progress', 'done', 'closed'];
/* What Yer Up decided about an idea: build it for this customer alone at a quoted price, add it for everyone, add it as a paid extra, or leave it. */
export const DECISIONS = ['', 'bespoke', 'everyone', 'extra', 'no'];
const num = (v: any) => parseInt(v, 10) || 0;
const text = (v: any, max: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);   // keeps line breaks, which clean() does not
const withNotes = async (rows: any[]) => {
  if (!rows.length) return rows;
  const notes = await q('select ticket_id, who, body, at from ticket_notes where ticket_id = any($1::int[]) order by id', [rows.map((r) => r.id)]);
  return rows.map((r) => ({ id: r.id, kind: r.kind, subject: r.subject, body: r.body, status: r.status, decision: r.decision, price: r.price, at: r.created_at, updated: r.updated_at, account: r.account_name ? { id: r.account_id, name: r.account_name, slug: r.slug, plan: r.plan } : undefined, notes: notes.filter((n: any) => n.ticket_id === r.id).map((n: any) => ({ who: n.who, body: n.body, at: n.at })) }));
};

// ---------- the customer's side ----------
help.get('/api/portal/help', wrap(async (req: any, res) => {
  res.json({ tickets: await withNotes(await q('select * from tickets where account_id = $1 order by id desc limit 100', [req.user.accountId])) });
}));
help.post('/api/portal/help', wrap(async (req: any, res) => {
  const kind = KINDS.includes(req.body.kind) ? req.body.kind : 'issue', subject = clean(req.body.subject, 90), body = text(req.body.body, 2000);
  if (subject.length < 3) throw new Problem(400, kind === 'idea' ? 'Give your idea a name.' : 'Say in a few words what is wrong.');
  if (body.length < 10) throw new Problem(400, kind === 'idea' ? 'Tell us a bit more about the idea.' : 'Tell us what happened, and what you expected.');
  limit('help:' + req.user.accountId, 12, 3600e3);
  const a = await one('select name, slug from accounts where id = $1', [req.user.accountId]);
  const t = await one('insert into tickets (account_id, kind, subject, body) values ($1, $2, $3, $4) returning id', [req.user.accountId, kind, subject, body]);
  for (const to of adminEmails()) sendMail(to, `${kind === 'idea' ? 'Idea' : 'Problem'} from ${a.name}: ${subject}`, `${body}\n\nFrom ${req.user.email} at ${a.name} (${a.slug}).\nAnswer it at ${APP_URL}/admin`).catch(() => {});
  res.json({ ok: true, id: t.id });
}));
help.post('/api/portal/help/:id/note', wrap(async (req: any, res) => {
  const t = await one('select * from tickets where id = $1 and account_id = $2', [num(req.params.id), req.user.accountId]);
  if (!t) throw new Problem(404, 'That is not one of yours.');
  const body = text(req.body.body, 2000); if (body.length < 2) throw new Problem(400, 'Write your reply.');
  limit('help:' + req.user.accountId, 12, 3600e3);
  await q("insert into ticket_notes (ticket_id, who, body) values ($1, 'you', $2)", [t.id, body]);
  await q("update tickets set status = case when status in ('done', 'closed') then 'open' else status end, updated_at = now() where id = $1", [t.id]);
  for (const to of adminEmails()) sendMail(to, `Reply on: ${t.subject}`, `${body}\n\nFrom ${req.user.email}.\nAnswer it at ${APP_URL}/admin`).catch(() => {});
  res.json({ ok: true });
}));

// ---------- Yer Up's side ----------
help.get('/api/admin/help', wrap(async (req: any, res) => {
  const rows = await q(`select t.*, a.name as account_name, a.slug, a.plan from tickets t join accounts a on a.id = t.account_id
    order by (t.status in ('open', 'in progress')) desc, t.updated_at desc limit 300`);
  res.json({ tickets: await withNotes(rows), statuses: STATUSES, decisions: DECISIONS });
}));
help.patch('/api/admin/help/:id', wrap(async (req: any, res) => {
  const t = await one('select * from tickets where id = $1', [num(req.params.id)]);
  if (!t) throw new Problem(404, 'No such ticket.');
  const b = req.body, status = STATUSES.includes(b.status) ? b.status : t.status;
  const decision = t.kind === 'idea' && DECISIONS.includes(b.decision) ? b.decision : t.decision, price = 'price' in b ? clean(b.price, 40) : t.price;
  const note = text(b.note, 2000);
  await q('update tickets set status = $1, decision = $2, price = $3, updated_at = now() where id = $4', [status, decision, price, t.id]);
  if (note) {
    await q("insert into ticket_notes (ticket_id, who, body) values ($1, 'yerup', $2)", [t.id, note]);
    const people = await q('select email from users where account_id = $1', [t.account_id]);
    for (const p of people) sendMail(p.email, `Yer Up answered: ${t.subject}`, `${note}\n\nRead it and reply in your portal: ${APP_URL}/portal`).catch(() => {});
  }
  res.json({ ok: true });
}));
