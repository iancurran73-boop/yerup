// Pictures for the host's own social posts, made from the Trends numbers.
// Drawn in the browser at 1080 by 1350, in the account's colour or the pub's own look. Nothing is uploaded.
import { W, H, PAD, fit, box, frame, loadLook, blobOf, type Look, type Extras } from '../singer/shareCard';

export type Post =
  | { kind: 'songs'; name: string; phrase: string; rows: { title: string; artist?: string }[] }
  | { kind: 'artists'; name: string; phrase: string; rows: { artist: string }[] }
  | { kind: 'numbers'; name: string; phrase: string; singers: number; requests: number; sung: number; nights: number; top?: string };

const count = (n: number) => Number(n || 0).toLocaleString('en-GB');

function draw(look: Look, post: Post, x: Extras) {
  const tiles = post.kind === 'numbers' ? String(Math.min(99999, post.singers)) : 'TOP10';
  const { cv, c, ink, panel, cream, face, body, up, stand, top, radius } = frame(look, tiles, x.logo);
  const wide = W - PAD * 2;

  if (post.kind === 'numbers') {
    // "128" on the flaps, then what the number is
    const panelH = post.top ? 340 : 250, panelY = H - 150 - panelH, side = x.mascot ? 320 : 0;
    const head = fit(c, up(post.singers === 1 ? 'singer took the mic' : 'singers took the mic'), face(800), wide, 136, 84, 2);
    let y = top + 70; c.fillStyle = ink; c.font = face(800)(head.px);
    for (const l of head.l) { y += head.px * 1.0; c.fillText(l, PAD - head.px * 0.03, y - head.px * 0.12); }
    y += 74; c.font = body(600)(46); c.fillText(fit(c, 'at ' + post.name, body(600), wide - (y > panelY - 290 ? side : 0), 46, 32, 1).l[0], PAD, y);
    y += 60; c.globalAlpha = 0.86; c.font = body(600)(46); c.fillText(fit(c, post.phrase, body(600), wide - (y > panelY - 290 ? side : 0), 46, 30, 1).l[0], PAD, y); c.globalAlpha = 1;

    const cols = [[count(post.requests), post.requests === 1 ? 'song request' : 'song requests'], [count(post.sung), post.sung === 1 ? 'song sung' : 'songs sung'], ...(post.nights > 1 ? [[count(post.nights), 'nights']] : [])];
    c.fillStyle = panel; box(c, PAD, panelY, wide, panelH, radius); c.fill();
    stand(x.mascot, panelY, 290);
    c.fillStyle = cream;
    cols.forEach(([n, label], i) => {
      const x = PAD + 48 + i * ((wide - 96) / cols.length);
      c.font = face(800)(92); c.fillText(n, x, panelY + 124);
      c.globalAlpha = 0.78; c.font = body(500)(32); c.fillText(label, x, panelY + 176); c.globalAlpha = 1;
    });
    if (post.top) {
      c.globalAlpha = 0.25; c.fillRect(PAD + 48, panelY + 214, wide - 96, 2); c.globalAlpha = 0.78;
      c.font = body(500)(32); c.fillText('Most asked for', PAD + 48, panelY + 262); c.globalAlpha = 1;
      c.font = body(700)(38); c.fillText(fit(c, post.top, body(700), wide - 96, 38, 28, 1).l[0], PAD + 48, panelY + 308);
    }
    return cv;
  }

  // top ten: whose list, what it is, then the list on the dark panel
  c.fillStyle = ink;
  const side = x.mascot ? 216 : 0;
  const name = fit(c, up(post.name), face(800), wide - side, 76, 44, 1);
  c.font = face(800)(name.px); c.fillText(name.l[0], PAD - name.px * 0.03, top + 96);
  c.globalAlpha = 0.86; c.font = body(600)(40);
  c.fillText(fit(c, `Most asked-for ${post.kind === 'songs' ? 'songs' : 'artists'}, ${post.phrase}`, body(600), wide - side, 40, 28, 1).l[0], PAD, top + 152); c.globalAlpha = 1;

  const rows = post.rows.slice(0, 10), panelY = top + 186, panelH = H - 150 - panelY, inner = panelH - 56, rowH = Math.min(108, inner / Math.max(rows.length, 1));
  c.fillStyle = panel; box(c, PAD, panelY, wide, panelH, radius); c.fill();
  stand(x.mascot, panelY, 192);
  const size = Math.min(50, Math.round(rowH * 0.5)), x0 = PAD + 44, textX = x0 + size * 1.9, room = W - PAD - 44 - textX;
  rows.forEach((r, i) => {
    const y = panelY + 28 + rowH * i + rowH * 0.5 + size * 0.35;
    c.fillStyle = cream; c.textAlign = 'right'; c.font = face(800)(size); c.globalAlpha = i === 0 ? 1 : 0.6; c.fillText(String(i + 1), x0 + size * 1.25, y); c.globalAlpha = 1; c.textAlign = 'left';
    const main = 'title' in r ? r.title : r.artist, extra = 'title' in r ? r.artist || '' : '';
    c.font = body(700)(size); const t = fit(c, main, body(700), room, size, size, 1).l[0]; c.fillText(t, textX, y);
    const used = c.measureText(t).width + size * 0.5;
    if (extra && room - used > size * 3.2) { c.globalAlpha = 0.72; c.font = body(500)(Math.round(size * 0.82)); c.fillText(fit(c, extra, body(500), room - used, Math.round(size * 0.82), Math.round(size * 0.82), 1).l[0], textX + used, y); c.globalAlpha = 1; }
    if (i < rows.length - 1) { c.globalAlpha = 0.14; c.fillRect(textX, panelY + 28 + rowH * (i + 1) - 1, room, 2); c.globalAlpha = 1; }
  });
  return cv;
}

export async function makePost(look: Look, post: Post): Promise<Blob> {
  const x = await loadLook(look, post.kind === 'numbers' ? 'cheer' : 'yer-up');
  try { return await blobOf(draw(look, post, x)); }
  catch { return blobOf(draw(look, post, { logo: null, mascot: x.mascot })); }   // a logo the browser will not let us copy is left off
}
