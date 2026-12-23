// Reads a song library in the presenter's browser: a VirtualDJ database, a CSV export, a playlist or a list of file names.
// Only titles and artists come out of it. The file itself is never uploaded.
export type Item = { t: string; a: string; ext: string };
const EXT = /\.(zip|cdg|mp3|mp4|mkv|avi|wmv|m4a|m4v|mov|webm|flac|wav|kar|mpg|mpeg|ogg|wma|aac)$/i;
const DISC = /^[A-Z]{2,6}[- ]?\d{2,6}(?:[-_]\d{1,3})?$/i, DISCT = /^[A-Z]{2,6}[- ]?\d{2,6}[-_]\d{1,3}$/i;
const tidy = (x: any) => String(x ?? '').replace(/\s+/g, ' ').trim();
const ent = (x: string) => x.replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16))).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const extOf = (p: string) => { const m = EXT.exec(p); return m ? m[1].toLowerCase() : ''; };

/* "DK204-07 - Queen - Bohemian Rhapsody.zip" or "Queen - Bohemian Rhapsody" gives [title, artist]. */
export function fromName(path: string): [string, string] | null {
  const f = String(path).split(/[\\/]/).pop()!.replace(EXT, '');
  const p = f.split(/\s+-\s+/).map(tidy).filter(Boolean);
  if (p.length >= 3) { if (DISCT.test(p[0])) p.shift(); else if (DISC.test(p[p.length - 1])) p.pop(); else if (DISC.test(p[0])) p.shift(); }
  if (p.length >= 2) return [p.slice(1).join(' - '), p[0]];
  return p.length ? [p[0], ''] : null;
}
const attr = (s: string, n: string) => { const m = new RegExp('\\b' + n + '="([^"]*)"').exec(s); return m ? tidy(ent(m[1])) : ''; };
function parseVdj(text: string): Item[] {
  return text.split(/<Song\b/).slice(1).map((c) => {
    const head = c.slice(0, c.indexOf('>') + 1), path = attr(head, 'FilePath'), tm = /<(?:Tags|Display)\b([^>]*)>/.exec(c), tags = tm ? tm[1] : '';
    const t = attr(tags, 'Title'), a = attr(tags, 'Author'), n = fromName(path) || ['', ''];
    return { t: t || n[0], a: t ? a : a || n[1], ext: /^netsearch:/i.test(path) ? 'online' : extOf(path) };
  }).filter((x) => x.t);
}
function cells(line: string, d: string) {
  const out: string[] = []; let cur = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false; } else cur += ch; }
    else if (ch === '"') quoted = true; else if (ch === d) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out.map(tidy);
}
function parseTable(text: string): { format: string; items: Item[] } {
  const lines = text.split(/\r?\n/).filter((l) => tidy(l) && l[0] !== '#');
  if (!lines.length) return { format: 'List', items: [] };
  const first = lines[0], d = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  if (first.split(d).length < 2) return { format: 'List of file names', items: lines.map((l) => { const n = fromName(l); return n && { t: n[0], a: n[1], ext: extOf(l) }; }).filter(Boolean) as Item[] };
  const head = cells(first, d).map((h) => h.toLowerCase()), col = (re: RegExp) => head.findIndex((h) => re.test(h));
  const ti = col(/^(title|song|song title|track)$/), ai = col(/^(artist|author|singer|band)$/), fi = col(/^(file ?path|file ?name|path|file)$/), has = ti > -1 || fi > -1;
  return { format: 'Spreadsheet (CSV)', items: (has ? lines.slice(1) : lines).map((l) => {
    const c = cells(l, d);
    if (!has) return { t: c[1] || '', a: c[0] || '', ext: '' };
    if (ti > -1 && c[ti]) return { t: c[ti], a: ai > -1 ? c[ai] : '', ext: fi > -1 ? extOf(c[fi]) : '' };
    const n = fi > -1 && c[fi] ? fromName(c[fi]) : null; return n ? { t: n[0], a: n[1], ext: extOf(c[fi]) } : null;
  }).filter((x) => x && x.t) as Item[] };
}
export function parseSongs(raw: string) {
  const text = String(raw).replace(/^\uFEFF/, '');
  if (/<VirtualDJ_Database|<Song\b[^>]*FilePath=/.test(text)) return { format: 'VirtualDJ database', items: parseVdj(text) };
  return parseTable(text);
}
/* One row per song, however many versions the library holds. */
export function unique(items: Item[], swap = false): [string, string][] {
  const seen = new Set<string>(), out: [string, string][] = [];
  for (const x of items) { const t = swap ? x.a : x.t, a = swap ? x.t : x.a; if (!t) continue; const k = (t + '|' + a).toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push([t, a]); } }
  return out.sort((x, y) => x[0].localeCompare(y[0]));
}
