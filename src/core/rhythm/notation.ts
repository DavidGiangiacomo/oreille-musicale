// Notation d'une cellule (docs/DESIGN.md §12.2), calculée à partir de ses positions :
// chaque attaque ouvre une note qui dure tant que le son est tenu, chaque suite de
// silences devient un silence. L'interface dessine ensuite ces figures.
import { CELLS, POSITIONS_PER_BEAT, slotsOf, type BinaryCell, type Slot } from './cells';

export type FigureValue = 'quarter' | 'eighth' | 'sixteenth';

export interface Figure {
  kind: 'note' | 'rest';
  /** Position de début dans le temps, de 0 à 11. */
  start: number;
  /** Durée en positions (12 = un temps). */
  length: number;
  value: FigureValue;
  dotted: boolean;
  /** Croche de triolet. */
  triplet: boolean;
  /** Note qui prolonge celle du temps précédent (liaison entrante). */
  tied: boolean;
}

const SHAPES: Readonly<Record<number, { value: FigureValue; dotted: boolean; triplet: boolean }>> =
  {
    12: { value: 'quarter', dotted: false, triplet: false },
    9: { value: 'eighth', dotted: true, triplet: false },
    6: { value: 'eighth', dotted: false, triplet: false },
    4: { value: 'eighth', dotted: false, triplet: true },
    3: { value: 'sixteenth', dotted: false, triplet: false },
  };

function shapeOf(length: number, cell: BinaryCell) {
  const shape = SHAPES[length];
  if (!shape) throw new Error(`Durée de ${length} positions impossible à écrire (${cell})`);
  return shape;
}

/** Figures d'une cellule, de gauche à droite. */
export function figuresOf(cell: BinaryCell): Figure[] {
  const slots = slotsOf(cell);
  const figures: Figure[] = [];
  let start = 0;
  while (start < POSITIONS_PER_BEAT) {
    const slot = slots[start] as Slot;
    const kind = slot === 'rest' ? 'rest' : 'note';
    let end = start + 1;
    const continues = (next: Slot | undefined) =>
      kind === 'rest' ? next === 'rest' : next === 'hold';
    while (end < POSITIONS_PER_BEAT && continues(slots[end])) end += 1;
    figures.push({
      kind,
      start,
      length: end - start,
      ...shapeOf(end - start, cell),
      tied: slot === 'hold',
    });
    start = end;
  }
  return figures;
}

/** Positions retrouvées à partir des figures (elles doivent redonner la cellule). */
export function slotsFromFigures(figures: readonly Figure[]): Slot[] {
  return figures.flatMap((figure) =>
    Array.from({ length: figure.length }, (_, i): Slot => {
      if (figure.kind === 'rest') return 'rest';
      return i === 0 && !figure.tied ? 'attack' : 'hold';
    }),
  );
}

/** Nom d'une cellule pour les lecteurs d'écran : « Croche pointée, double croche ». */
export function cellLabel(cell: BinaryCell): string {
  return CELLS[cell].name;
}
