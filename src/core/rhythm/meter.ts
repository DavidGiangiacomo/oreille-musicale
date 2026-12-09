// Mesures de la dictée rythmique (docs/DESIGN.md §12.4) : 4/4 pour le parcours Rythme
// binaire, 6/8 pour le parcours Rythme ternaire. Une cellule appartient à une seule
// mesure : ses cellules suffisent à retrouver la mesure d'une série.
import type { Tempo } from '../exercise/rendition';
import { BINARY_CELLS, isTernaryCell, TERNARY_CELLS, type RhythmCell } from './cells';

/** Famille des compétences de rythme : « rhy » en binaire, « rh6 » en ternaire. */
export type RhythmFamily = 'rhy' | 'rh6';

export const RHYTHM_FAMILIES: readonly RhythmFamily[] = ['rhy', 'rh6'];

export type TimeSignature = '4/4' | '6/8';

export interface MeterDef {
  family: RhythmFamily;
  signature: TimeSignature;
  beatsPerBar: number;
  /** Cellules, dans l'ordre du parcours et des boutons. */
  cells: readonly RhythmCell[];
  /** Cellule d'une note par temps : la noire, ou la noire pointée. */
  pulse: RhythmCell;
  /** Figure qui vaut un temps, pour dire le tempo : « noire = 76 ». */
  beatName: string;
  /** Tempo au temps, tiré à chaque question dans la plage du réglage de tempo. */
  bpmRanges: Readonly<Record<Tempo, readonly [number, number]>>;
  /** Clics du décompte d'une mesure : place en temps, et accent. */
  countIn: readonly { at: number; accent: boolean }[];
  /** Notes attaquées au moins, par mesure. */
  minAttacks: number;
}

export const METERS: Readonly<Record<RhythmFamily, MeterDef>> = {
  rhy: {
    family: 'rhy',
    signature: '4/4',
    beatsPerBar: 4,
    cells: BINARY_CELLS,
    pulse: 'q',
    beatName: 'noire',
    bpmRanges: { slow: [54, 66], normal: [66, 88], fast: [88, 112] },
    countIn: [0, 1, 2, 3].map((at) => ({ at, accent: at === 0 })),
    minAttacks: 2,
  },
  rh6: {
    family: 'rh6',
    signature: '6/8',
    beatsPerBar: 2,
    cells: TERNARY_CELLS,
    pulse: 'dq',
    beatName: 'noire pointée',
    // Les plages du 4/4, aux deux tiers environ : la croche garde un débit voisin.
    bpmRanges: { slow: [36, 44], normal: [44, 60], fast: [60, 76] },
    // Six croches, accentuées sur 1 et 4 : la division en trois s'entend avant la mesure.
    countIn: [0, 1, 2, 3, 4, 5].map((eighth) => ({ at: eighth / 3, accent: eighth % 3 === 0 })),
    // Une mesure de deux temps : une note tenue sur toute la mesure suffit.
    minAttacks: 1,
  },
};

export function isRhythmFamily(family: string): family is RhythmFamily {
  return (RHYTHM_FAMILIES as readonly string[]).includes(family);
}

/** Mesure d'une cellule. */
export function meterOfCell(cell: RhythmCell): MeterDef {
  return isTernaryCell(cell) ? METERS.rh6 : METERS.rhy;
}

/** Mesure de cellules d'une même série (la première suffit ; un mélange est une erreur). */
export function meterOfCells(cells: readonly RhythmCell[]): MeterDef {
  const [first] = cells;
  if (first === undefined) throw new Error('Aucune cellule : mesure inconnue');
  const meter = meterOfCell(first);
  const other = cells.find((cell) => meterOfCell(cell) !== meter);
  if (other !== undefined) throw new Error(`Cellules de mesures différentes : ${first}, ${other}`);
  return meter;
}
