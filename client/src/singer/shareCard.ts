// The share card: a picture saying "I sang [song] at [pub]", drawn on the singer's own phone.
// Nothing is sent anywhere. The singer chooses whether to post it.
export type CardInput = {
  title: string; artist?: string; duet?: string;
  place: string; under: string;                      // the big name in the panel, and the small line beneath it
  ground: string; ink?: string; panel?: string; panelInk?: string;
  display?: string; caps?: boolean; logo?: string; radius?: number; mascot?: string;
};
export const W = 1080, H = 1350, PAD = 84;
export const SYSTEM = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Inter Tight', system-ui, 'Segoe UI', Roboto, sans-serif";

export function luminance(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim()); if (!m) return 1;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/* Breaks text into lines no wider than the space. A single word that is too wide is carried over mid-word. */
export function lines(c: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = []; let line = '', split = false;
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (c.measureText(word).width > max && word.length > 1) {
      let n = word.length - 1; while (n > 1 && c.measureText(word.slice(0, n)).width > max) n--;
      if (line) { out.push(line); line = ''; }
      out.push(word.slice(0, n)); word = word.slice(n); split = true;
    }
    const next = line ? line + ' ' + word : word;
    if (line && c.measureText(next).width > max) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return { l: out, split };
}
/* The largest size, between two limits, at which the text fits the width in the given number of lines.
   Words are kept whole unless even the smallest size cannot hold one; text still too long ends in an ellipsis. */
export function fit(c: CanvasRenderingContext2D, text: string, font: (px: number) => string, max: number, big: number, small: number, rows: number) {
  for (let px = big; px > small; px -= 4) { c.font = font(px); const r = lines(c, text, max); if (r.l.length <= rows && !r.split) return { px, l: r.l }; }
  c.font = font(small); const l = lines(c, text, max).l;
  if (l.length > rows) { l.length = rows; let last = l[rows - 1]; while (last.length > 1 && c.measureText(last + '…').width > max) last = last.slice(0, -1); l[rows - 1] = last.trimEnd() + '…'; }
  return { px: small, l };
}
export function box(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
export function picture(src: string) {
  return new Promise<HTMLImageElement | null>((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src; setTimeout(() => done(null), 4000); });
}

export type Look = { ground: string; ink?: string; panel?: string; panelInk?: string; display?: string; caps?: boolean; logo?: string; radius?: number; mascot?: string };
export type Extras = { logo: HTMLImageElement | null; mascot: HTMLImageElement | null };
/* What every picture shares: the ground, a row of flap tiles, the logo if there is one, and the Yer Up line at the foot. */
export function frame(o: Look, tiles: string, logo: HTMLImageElement | null) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!;
  const dark = luminance(o.ground) < 0.06;   // on a near-black ground the panel is turned light so it still shows
  const ink = o.ink || (luminance(o.ground) > 0.179 ? '#000000' : '#FFFDF6'), panel = o.panel || (dark ? '#FFFDF6' : '#15130F'), cream = o.panelInk || (dark ? '#15130F' : '#FFFDF6');
  const fam = o.display ? `'${o.display}', ${SYSTEM}` : SYSTEM, face = (w: number) => (px: number) => `${w} ${px}px ${fam}`, body = (w: number) => (px: number) => `${w} ${px}px ${SYSTEM}`;
  const up = (s: string) => (o.caps ? s.toUpperCase() : s);
  c.fillStyle = o.ground; c.fillRect(0, 0, W, H);
  c.textBaseline = 'alphabetic';
  // the flap sign, as on the singer's page
  const fw = 132, fh = 164, gap = 14;
  tiles.split('').forEach((ch, i) => {
    const x = PAD + i * (fw + gap), y = PAD;
    c.fillStyle = panel; box(c, x, y, fw, fh, 20); c.fill();
    c.fillStyle = cream; c.font = face(800)(118); c.textAlign = 'center'; c.fillText(ch, x + fw / 2, y + fh / 2 + 41);
    c.fillStyle = o.ground; c.globalAlpha = 0.55; c.fillRect(x, y + fh / 2 - 2, fw, 4); c.globalAlpha = 1;
  });
  c.textAlign = 'left';
  const used = tiles.length * (fw + gap), space = W - PAD * 2 - used - 16;
  if (logo && logo.naturalWidth && space > 90) {
    const s = Math.min(Math.min(300, space) / logo.naturalWidth, fh / logo.naturalHeight), w = logo.naturalWidth * s, h = logo.naturalHeight * s;
    c.drawImage(logo, W - PAD - w, PAD + (fh - h) / 2, w, h);
  }
  // whose night this was booked through
  c.fillStyle = ink; c.font = `800 52px ${SYSTEM}`; c.fillText('Yer Up!', PAD, H - 70);
  c.font = `600 38px ${SYSTEM}`; c.textAlign = 'right'; c.fillText('yerup.co.uk', W - PAD, H - 72); c.textAlign = 'left';
  /* The account's character, standing on the top edge of a panel at its right-hand end. Returns the width it takes. */
  const stand = (pic: HTMLImageElement | null, panelY: number, size: number) => { if (!pic) return 0; c.drawImage(pic, W - PAD - size - 8, panelY - size * 0.93, size, size); return size + 24; };
  return { cv, c, ink, panel, cream, face, body, up, stand, top: PAD + fh, radius: Math.min(60, Math.max(8, (o.radius ?? 26) * 1.6)) };
}
export async function loadLook(o: Look, pose: 'yer-up' | 'cheer' = 'cheer'): Promise<Extras> {
  if (o.display) { try { await Promise.race([(document as any).fonts.load(`800 100px '${o.display}'`), new Promise((r) => setTimeout(r, 2500))]); } catch { /* the device's own font is used */ } }
  let mascot: HTMLImageElement | null = null;
  if (o.mascot) { const { mascotPicture, pair } = await import('../lib/mascots'); const ink = o.ink || (luminance(o.ground) > 0.179 ? '#000000' : '#FFFDF6'), p = pair(ink === '#000000' ? '#15130F' : ink, o.ground); mascot = await mascotPicture(o.mascot, pose, p.body, p.face); }
  return { logo: o.logo ? await picture(o.logo) : null, mascot };
}

function draw(o: CardInput, x: Extras) {
  const { cv, c, ink, panel, cream, face, body, up, stand, top: flapsEnd, radius } = frame(o, 'SUNG', x.logo);
  const fh = flapsEnd - PAD;

  // the song
  const top = PAD + fh + 104, panelH = 290, panelY = H - 150 - panelH, extras = (o.artist ? 70 : 0) + (o.duet ? 64 : 0), side = x.mascot ? 264 : 0, room = panelY - 70 - (top + 30) - extras - (x.mascot ? 150 : 0);
  let t = fit(c, up(o.title), face(800), W - PAD * 2, 172, 76, 4);
  while (t.px > 76 && t.l.length * t.px * 1.02 > room) t = fit(c, up(o.title), face(800), W - PAD * 2, t.px - 8, 76, 4);
  // a short title sits a little lower, so the space above and below it is shared
  let y = top + Math.max(0, room - t.l.length * t.px * 1.02) * 0.4;
  c.fillStyle = ink; c.font = body(600)(54); c.fillText(o.duet ? 'We sang' : 'I sang', PAD, y);
  c.font = face(800)(t.px); y += 30;
  for (const l of t.l) { y += t.px * 1.02; c.fillText(l, PAD - t.px * 0.03, y - t.px * 0.14); }
  if (o.artist) { y += 70; c.globalAlpha = 0.86; c.font = body(600)(50); c.fillText(fit(c, o.artist, body(600), W - PAD * 2 - side, 50, 36, 1).l[0], PAD, y); c.globalAlpha = 1; }
  if (o.duet) { y += 64; c.globalAlpha = 0.86; c.font = body(600)(44); c.fillText(fit(c, 'with ' + o.duet, body(600), W - PAD * 2 - side, 44, 34, 1).l[0], PAD, y); c.globalAlpha = 1; }

  // where
  c.fillStyle = panel; box(c, PAD, panelY, W - PAD * 2, panelH, radius); c.fill();
  stand(x.mascot, panelY, 240);
  c.fillStyle = cream; c.globalAlpha = 0.78; c.font = body(600)(36); c.fillText('Sung at', PAD + 48, panelY + 72); c.globalAlpha = 1;
  // a long pub name takes two lines rather than being cut short
  let p = fit(c, up(o.place), face(800), W - PAD * 2 - 96, 84, 60, 1);
  const two = p.l.length > 1 || c.measureText(p.l[0]).width > W - PAD * 2 - 96 || p.l[0].endsWith('…');
  if (two) p = fit(c, up(o.place), face(800), W - PAD * 2 - 96, 60, 44, 2);
  c.font = face(800)(p.px);
  if (p.l.length > 1) { c.fillText(p.l[0], PAD + 48, panelY + 138); c.fillText(p.l[1], PAD + 48, panelY + 138 + p.px * 1.06); }
  else c.fillText(p.l[0], PAD + 48, panelY + 172);
  c.globalAlpha = 0.78; c.font = body(500)(36); c.fillText(fit(c, o.under, body(500), W - PAD * 2 - 96, 36, 26, 1).l[0], PAD + 48, panelY + (p.l.length > 1 ? 252 : 236)); c.globalAlpha = 1;

  return cv;
}
export const blobOf = (cv: HTMLCanvasElement) => new Promise<Blob>((ok, no) => { try { cv.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'); } catch (e) { no(e); } });

export async function makeCard(o: CardInput): Promise<Blob> {
  const x = await loadLook(o, 'cheer');
  try { return await blobOf(draw(o, x)); }
  catch { return blobOf(draw(o, { logo: null, mascot: x.mascot })); }   // a logo the browser will not let us copy is left off
}
