// The numbers the server and the pub screen both go by, and prizes to start from.
export const FEWEST = 6, MOST = 22;
export const OPEN_MS = 6200, SHOWN_AT = 3500;      // opening a box: the whole shot, and when the prize can be read
export const LAST_MS = 13000, LAST_AT = 6300;      // the last box takes longer; the other one follows it
export const OTHER_AT = 10200, BELL_MS = 2600;
/* From the wooden spoon to the best in the house. The order matters: the crowd groans when a prize near the end goes. */
export const IDEAS = [
  'A soggy beermat', 'A round of applause', 'A pickled egg', 'Collect the glasses', 'A song we choose for you', 'A packet of crisps', 'Pork scratchings', 'A soft drink', 'A coffee', 'Any song, sung to you',
  'Next slot on the mic', 'A bowl of chips', 'A drink of your choice', 'Pick the next three songs', 'A dessert', 'Two drinks', 'A pub lunch', 'A pizza to share', 'A bottle of wine', 'A round for your table', 'Sunday roast for two', 'Dinner for four',
];
/* As many ideas as there are boxes, spread from worst to best. */
export const ideas = (n: number) => Array.from({ length: n }, (_, i) => IDEAS[Math.round((i * (IDEAS.length - 1)) / Math.max(1, n - 1))]);
/* How good a prize is: 0 for the bottom third of the list, 2 for the top. */
export const worth = (prize: number, n: number) => Math.min(2, Math.floor((prize * 3) / n));
