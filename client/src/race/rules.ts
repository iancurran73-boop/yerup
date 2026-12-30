// What the server, the desk, the pub screen and the phones all have to agree on about a race.
export const KINDS = { horses: 'Horses', grannies: 'Grannies on mobility scooters', pigs: 'Pigs', panto: 'Pantomime horses' } as const;
export const SKIES = { day: 'Sunny afternoon', night: 'Night, under floodlights', rain: 'Pouring rain', snow: 'Snow' } as const;
export type Kind = keyof typeof KINDS;
export type Sky = keyof typeof SKIES;
export type Look = { kind: Kind; sky: Sky; jumps: boolean };
export const PLAIN: Look = { kind: 'horses', sky: 'day', jumps: false };
/* What one runner is called. */
export const ONE: Record<Kind, string> = { horses: 'horse', grannies: 'granny', pigs: 'pig', panto: 'horse' };

/* After the winner crosses the line, in ms. Most races are shown again in slow motion. A tight one stops on a photo finish first. */
export const PHOTO_AT = 1500, PHOTO_FOR = 4200, REPLAY_FOR = 4600, HOLD = 700, STRAIGHT = 2700;
export const replayAt = (photo?: boolean) => (photo ? PHOTO_AT + PHOTO_FOR : STRAIGHT);
/* From the winner crossing the line to the winner's screen. Until then nobody is told the result anywhere else. */
export const resultAt = (photo?: boolean) => replayAt(photo) + REPLAY_FOR + HOLD;

/* A race night: points for everyone on the first three home, and twice as many in the final. */
export const POINTS = [5, 3, 1];
export const FEWEST = 3, MOST = 8;
export type Card = Look & { title: string; prize: string };
/* The night offered to start with. The host can change every bit of it. */
export const NIGHT: Card[] = [
  { title: 'The First Round Handicap', kind: 'horses', sky: 'day', jumps: false, prize: '' },
  { title: 'The Post Office Dash', kind: 'grannies', sky: 'day', jumps: false, prize: '' },
  { title: 'The Pork Scratching Hurdle', kind: 'pigs', sky: 'day', jumps: true, prize: '' },
  { title: 'The Wet Weekend Stakes', kind: 'horses', sky: 'rain', jumps: true, prize: '' },
  { title: 'The Behind You Cup', kind: 'panto', sky: 'snow', jumps: false, prize: '' },
  { title: 'The Grand Final', kind: 'horses', sky: 'night', jumps: true, prize: '' },
];

/* "Dave, Priya and Mo", or "Dave, Priya and 4 more". */
export const list = (who: string[], most = 3) => (who.length <= most ? who.join(', ').replace(/, ([^,]*)$/, ' and $1') : `${who.slice(0, most - 1).join(', ')} and ${who.length - most + 1} more`);
/* Who won a race night. Level on points and wins is a tie, not whoever comes first in the alphabet. */
export const champion = (board: { name: string; points: number; wins: number }[]) => { const w = board.filter((b) => b.points === board[0].points && b.wins === board[0].wins).map((b) => b.name); return !w.length ? 'Nobody wins the night' : `${list(w)} ${w.length > 1 ? 'share' : 'wins'} the night`; };
/* What each winner takes when a prize in pounds is shared: £40 between three is £13.33. Nothing when it can't be shared out. */
export function each(prize: string, n: number) { const m = /^£(\d+(?:\.\d\d)?)$/.exec(prize); if (!m || n < 2) return ''; const p = Math.floor((Number(m[1]) * 100) / n + 1e-6); return p ? '£' + (p % 100 ? (p / 100).toFixed(2) : p / 100) : ''; }
