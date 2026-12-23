// The cast: the characters an account can choose from. One appears on that account's singer page, share card,
// social posts and pub screen. The drawings are our own SVG files in ../mascots; each is loaded only when needed.
import { useEffect, useState } from 'react';
import cast from '../mascots/cast.json';

export type Pose = 'idle' | 'yer-up' | 'cheer' | 'icon';
export type Character = { id: string; name: string; tagline: string; story: string; bestFor: string; caption: string };
export const CAST = cast as Character[];
export const character = (id: string) => CAST.find((c) => c.id === id) || null;

const files = import.meta.glob('../mascots/*/*.svg', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const loaded = new Map<string, Promise<string>>();
export function mascotSvg(id: string, pose: Pose): Promise<string> {
  const key = `../mascots/${id}/${pose}.svg`;
  if (!character(id) || !files[key]) return Promise.resolve('');
  if (!loaded.has(key)) loaded.set(key, files[key]().catch(() => ''));
  return loaded.get(key)!;
}
/* Every drawing uses the same two colours for body and face, so it can take on an account's own pair. */
const BODY = '#15130F', FACE = '#FFFDF6';
export function tint(svg: string, body = BODY, face = FACE) {
  if (body === BODY && face === FACE) return svg;
  return svg.split(BODY).join('\u0001').split(FACE).join(face).split('\u0001').join(body);
}
const lum = (hex: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim()); if (!m) return 0; const v = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
/* The pair to draw with on a given page: the body takes the page's text colour, and the face is whatever shows against it. */
export function pair(ink: string, ground: string) { return lum(ink) < 0.18 ? { body: ink, face: FACE } : { body: ink, face: ground }; }

/* The drawing as a picture, for the canvas that makes share cards and posts. */
export async function mascotPicture(id: string, pose: Pose, body?: string, face?: string): Promise<HTMLImageElement | null> {
  const svg = await mascotSvg(id, pose); if (!svg) return null;
  const sized = tint(svg, body, face).replace(/<svg /, '<svg width="400" height="400" ');
  return new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sized); setTimeout(() => done(null), 4000); });
}

export function Mascot({ id, pose, body, face, className, label }: { id: string; pose: Pose; body?: string; face?: string; className?: string; label?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => { let dead = false; mascotSvg(id, pose).then((s) => { if (!dead) setSvg(s); }); return () => { dead = true; }; }, [id, pose]);
  if (!svg) return null;
  return <span className={'mascot' + (className ? ' ' + className : '')} key={pose} role="img" aria-label={label || character(id)?.name || 'Mascot'} dangerouslySetInnerHTML={{ __html: tint(svg, body, face) }} />;
}
