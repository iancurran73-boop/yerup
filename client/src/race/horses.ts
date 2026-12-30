// The eight runners. Each keeps its number and colour every race, so a regular can have a favourite.
export type Horse = { name: string; colour: string; on: string; trim: string; silks: 'plain' | 'hoops' | 'sash' | 'spots' | 'halves' | 'chevron'; coat: string; dark: string; mane: string; says: string };
export const HORSES: Horse[] = [
  { name: 'Last Orders', says: 'the red', colour: '#E5322D', on: '#FFFFFF', trim: '#FFFFFF', silks: 'hoops', coat: '#8A4B2A', dark: '#5E301A', mane: '#23140D' },
  { name: 'Lock-In Larry', says: 'the white', colour: '#FFFFFF', on: '#15130F', trim: '#2456C7', silks: 'sash', coat: '#4A2E22', dark: '#301C14', mane: '#17100C' },
  { name: 'Quiz Machine', says: 'the blue', colour: '#2456C7', on: '#FFFFFF', trim: '#FFD23F', silks: 'spots', coat: '#9A5226', dark: '#6B3514', mane: '#8A4A1B' },
  { name: 'Sticky Carpet', says: 'the yellow', colour: '#FFD23F', on: '#15130F', trim: '#15130F', silks: 'halves', coat: '#6E3B22', dark: '#4A2514', mane: '#1D120C' },
  { name: 'Dry Roasted', says: 'the green', colour: '#12894E', on: '#FFFFFF', trim: '#FFFFFF', silks: 'chevron', coat: '#A6A8AC', dark: '#6B6E75', mane: '#6A6F79' },
  { name: 'Barred for Life', says: 'the black', colour: '#1B1B1F', on: '#FFFFFF', trim: '#E5322D', silks: 'sash', coat: '#834526', dark: '#582D16', mane: '#2B180F' },
  { name: 'Two Pint Tony', says: 'the orange', colour: '#F57C1F', on: '#15130F', trim: '#FFFFFF', silks: 'spots', coat: '#33241E', dark: '#1E1512', mane: '#0F0B09' },
  { name: 'Pickled Egg', says: 'the pink', colour: '#F48FC0', on: '#15130F', trim: '#5B2A86', silks: 'hoops', coat: '#C08D4E', dark: '#8F622E', mane: '#F4E6C8' },
];
