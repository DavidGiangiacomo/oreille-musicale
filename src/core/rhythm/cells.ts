// Cellules rythmiques (docs/DESIGN.md §12.2) : ce qui se passe pendant un temps.
// Le temps est découpé en 12 positions (multiple commun de 4 et de 3 : doubles
// croches comme triolets), qui valent chacune attaque, son tenu ou silence.

/** Ce qui se passe à une position d'un temps. */
export type Slot = 'attack' | 'hold' | 'rest';

/** Positions par temps : 4 doubles croches ou 3 croches de triolet tombent juste. */
export const POSITIONS_PER_BEAT = 12;

/** Cellules du parcours Rythme binaire (4/4, le temps est une noire), dans l'ordre du parcours. */
export const BINARY_CELLS = [
  'q',
  'ee',
  'r',
  'ssss',
  'ess',
  'sse',
  're',
  'er',
  'des',
  'ses',
  'e3',
  't',
  'te',
] as const;

/** Cellules du parcours Rythme ternaire (6/8, le temps est une noire pointée), dans son ordre. */
export const TERNARY_CELLS = ['dq', 'eee', 'qe', 'eq', 'dr', 'dese', 'dt'] as const;

export type BinaryCell = (typeof BINARY_CELLS)[number];
export type TernaryCell = (typeof TERNARY_CELLS)[number];
export type RhythmCell = BinaryCell | TernaryCell;

/** Toutes les cellules : binaires, puis ternaires. Une série ne mêle jamais les deux. */
export const RHYTHM_CELLS: readonly RhythmCell[] = [...BINARY_CELLS, ...TERNARY_CELLS];

export interface CellDef {
  code: RhythmCell;
  /**
   * Les 12 positions du temps : « A » attaque, « - » son tenu, « . » silence. Un temps
   * qui commence par « - » prolonge la note du temps précédent (tenue).
   */
  pattern: string;
  /** Nom complet, pour le feedback et les lecteurs d'écran. */
  name: string;
  /** Nom court, sous la cellule écrite dans les boutons. */
  short: string;
}

/**
 * Les codes disent la suite des figures : q noire, e croche, s double croche, r silence
 * (sa durée complète le temps), d pointée, t tenue, 3 triolet. En 6/8, le temps est une
 * noire pointée divisée en trois croches (4 positions chacune) : la noire pointée et la
 * tenue pointée remplissent le temps, comme la noire et la tenue en 4/4.
 */
export const CELLS: Readonly<Record<RhythmCell, CellDef>> = {
  q: { code: 'q', pattern: 'A-----------', name: 'Noire', short: 'Noire' },
  ee: { code: 'ee', pattern: 'A-----A-----', name: 'Deux croches', short: '2 croches' },
  r: { code: 'r', pattern: '............', name: 'Soupir', short: 'Soupir' },
  ssss: {
    code: 'ssss',
    pattern: 'A--A--A--A--',
    name: 'Quatre doubles croches',
    short: '4 doubles',
  },
  ess: {
    code: 'ess',
    pattern: 'A-----A--A--',
    name: 'Croche, deux doubles croches',
    short: 'Croche, 2 doubles',
  },
  sse: {
    code: 'sse',
    pattern: 'A--A--A-----',
    name: 'Deux doubles croches, croche',
    short: '2 doubles, croche',
  },
  re: {
    code: 're',
    pattern: '......A-----',
    name: 'Demi-soupir, croche',
    short: 'Demi-soupir, croche',
  },
  er: {
    code: 'er',
    pattern: 'A-----......',
    name: 'Croche, demi-soupir',
    short: 'Croche, demi-soupir',
  },
  des: {
    code: 'des',
    pattern: 'A--------A--',
    name: 'Croche pointée, double croche',
    short: 'Pointée, double',
  },
  ses: {
    code: 'ses',
    pattern: 'A--A-----A--',
    name: 'Double croche, croche, double croche',
    short: 'Syncopette',
  },
  e3: { code: 'e3', pattern: 'A---A---A---', name: 'Triolet de croches', short: 'Triolet' },
  t: { code: 't', pattern: '------------', name: 'Tenue', short: 'Tenue' },
  te: { code: 'te', pattern: '------A-----', name: 'Tenue, croche', short: 'Tenue, croche' },
  dq: { code: 'dq', pattern: 'A-----------', name: 'Noire pointée', short: 'Noire pointée' },
  eee: { code: 'eee', pattern: 'A---A---A---', name: 'Trois croches', short: '3 croches' },
  qe: { code: 'qe', pattern: 'A-------A---', name: 'Noire, croche', short: 'Noire, croche' },
  eq: { code: 'eq', pattern: 'A---A-------', name: 'Croche, noire', short: 'Croche, noire' },
  dr: { code: 'dr', pattern: '............', name: 'Soupir pointé', short: 'Soupir pointé' },
  dese: {
    code: 'dese',
    pattern: 'A-----A-A---',
    name: 'Croche pointée, double croche, croche',
    short: 'Sicilienne',
  },
  dt: { code: 'dt', pattern: '------------', name: 'Tenue', short: 'Tenue' },
};

const SLOT_OF: Readonly<Record<string, Slot>> = { A: 'attack', '-': 'hold', '.': 'rest' };

export function isRhythmCell(code: string): code is RhythmCell {
  return Object.hasOwn(CELLS, code);
}

export function isBinaryCell(code: string): code is BinaryCell {
  return (BINARY_CELLS as readonly string[]).includes(code);
}

export function isTernaryCell(code: string): code is TernaryCell {
  return (TERNARY_CELLS as readonly string[]).includes(code);
}

const SLOTS = new Map(
  RHYTHM_CELLS.map((cell) => [
    cell,
    [...CELLS[cell].pattern].map((char) => {
      const slot = SLOT_OF[char];
      if (!slot) throw new Error(`Position inconnue « ${char} » dans la cellule ${cell}`);
      return slot;
    }),
  ]),
);

/** Les 12 positions d'une cellule. */
export function slotsOf(cell: RhythmCell): Slot[] {
  return [...(SLOTS.get(cell) as Slot[])];
}

/** Positions des attaques, de 0 à 11. */
export function attackPositions(cell: RhythmCell): number[] {
  return slotsOf(cell).flatMap((slot, position) => (slot === 'attack' ? [position] : []));
}

/** Le temps commence sans attaque, le son du temps précédent continuant (tenue). */
export function startsHeld(cell: RhythmCell): boolean {
  return slotsOf(cell)[0] === 'hold';
}

/** Le temps commence par une attaque. */
export function startsWithAttack(cell: RhythmCell): boolean {
  return slotsOf(cell)[0] === 'attack';
}

/** Le son dure jusqu'à la fin du temps : un temps suivant peut le prolonger. */
export function endsSounding(cell: RhythmCell): boolean {
  return slotsOf(cell).at(-1) !== 'rest';
}

/** Cellule binaire qui divise le temps en trois (triolet). */
export function isTriplet(cell: RhythmCell): boolean {
  return isBinaryCell(cell) && attackPositions(cell).some((position) => position % 3 !== 0);
}

const BINARY_SYLLABLES: Readonly<Record<number, string>> = { 0: 'ta', 3: 'ka', 6: 'di', 9: 'mi' };
const TRIPLET_SYLLABLES: Readonly<Record<number, string>> = { 0: 'ta', 4: 'ki', 8: 'da' };
/** En 6/8 : ta ki da pour les croches, va, di et ma entre elles. */
const TERNARY_SYLLABLES: Readonly<Record<number, string>> = {
  0: 'ta',
  2: 'va',
  4: 'ki',
  6: 'di',
  8: 'da',
  10: 'ma',
};

/**
 * Syllabes Takadimi (§12.2) : elles nomment la place de chaque attaque dans le temps,
 * ta sur le temps, di au milieu, ka et mi entre les deux ; ta ki da en trois. Une note
 * tenue ou un silence ne se disent pas.
 */
export function syllablesOf(cell: RhythmCell): string[] {
  const names = isTernaryCell(cell)
    ? TERNARY_SYLLABLES
    : isTriplet(cell)
      ? TRIPLET_SYLLABLES
      : BINARY_SYLLABLES;
  return attackPositions(cell).map((position) => {
    const syllable = names[position];
    if (!syllable) throw new Error(`Pas de syllabe pour la position ${position} (${cell})`);
    return syllable;
  });
}

/** Cellules dans l'ordre du parcours, sans doublon. */
export function sortCells(cells: Iterable<string>): RhythmCell[] {
  const set = new Set(cells);
  return RHYTHM_CELLS.filter((cell) => set.has(cell));
}
