// Keeps the 3D games running evenly. The picture this screen can manage is worked out before the game is on show. If it still runs
// slowly the picture gets plainer, but only where the camera cuts, so it can't be seen. Once a game is in 3D it stays in 3D.
export const LEVELS = [1, 1, 0.75, 0.6];   // sharpness at each step down: as drawn, without the blur of the lens, softer, and without shadows
export const sharp = (r: { width: number; height: number }, level: number) => Math.min(devicePixelRatio || 1, 2, 2200 / Math.max(r.width, r.height)) * LEVELS[level];

/* Tries each step until one is quick enough. trial draws the heaviest moment and says how long it took, in ms. False: not even the plainest will do. */
export async function settle(trial: (i: number) => number, step: (level: number) => void, all: () => void, gone: () => boolean) {
  // no graphics card to speak of: don't keep the room waiting to find out. The first drawing is always slow, so the best of three counts.
  if (Math.min(trial(0), trial(1), trial(2)) > 220) return false;
  for (let level = 0; ; level++) {
    if (level) step(level); all(); const took: number[] = [];
    for (let i = 0; i < 8; i++) { await new Promise((done) => setTimeout(done, 0)); if (gone()) return true; took.push(trial(i)); }
    const each = took.sort((a, b) => a - b)[3]; if (each < 11) return true; if (level === LEVELS.length - 1) return each < 90; if (each > 45) level = LEVELS.length - 2;   // far off: go straight to the plainest
  }
}

/* Watches the time between pictures. The middle one of 45 is what counts, so one long wait, or a window left in the background, changes nothing.
   A screen held to 30 a second by its battery saver is left alone once a step down has made no difference. */
export function watch(level: { current: number }, step: (level: number) => void) {
  let last = 0, gaps: number[] = [], before = Infinity, due = false;
  return (now: number, cut: boolean) => {
    if (cut) { last = 0; gaps = []; if (due) { due = false; level.current++; step(level.current); } return; }
    if (last) gaps.push(now - last); last = now; if (gaps.length < 45) return;
    const each = gaps.sort((a, b) => a - b)[22]; gaps = []; if (document.visibilityState !== 'visible' || each < 22 || due || (each < 36 && each > before * 0.9) || level.current >= LEVELS.length - 1) return;
    due = true; before = each;
  };
}
