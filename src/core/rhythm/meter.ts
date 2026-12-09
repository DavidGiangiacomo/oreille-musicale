// Mesures de la dictée rythmique (docs/DESIGN.md §12.4) : 4/4 pour le parcours Rythme
// binaire, 6/8 pour le parcours Rythme ternaire, 2/4 et 3/4 au chapitre Expert. Une
// cellule appartient à une seule famille : ses cellules suffisent à retrouver la mesure
// d'une série, celle de la grille de son parcours.
import type { Tempo } from '../exercise/rendition';
import { BINARY_CELLS, isTernaryCell, TERNARY_CELLS, type RhythmCell } from './cells';

/** Famille des compétences de rythme : « rhy » en binaire, « rh6 » en ternaire. */
export type RhythmFamily = 'rhy' | 'rh6';

export const RHYTHM_FAMILIES: readonly RhythmFamily[] = ['rhy', 'rh6'];

/** Mesures : 4/4 et 6/8 pour les grilles, 2/4 et 3/4 au chapitre Expert. */
export type TimeSignature = '4/4' | '2/4' | '3/4' | '6/8';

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
  /** Durée du décompte, en temps. */
  countInBeats: number;
  /** Clics du décompte : place en temps, et accent. */
  countIn: readonly { at: number; accent: boolean }[];
  /** Notes attaquées au moins, par mesure. */
  minAttacks: number;
}

const BINARY_TEMPOS: MeterDef['bpmRanges'] = {
  slow: [54, 66],
  normal: [66, 88],
  fast: [88, 112],
};

/** Mesure binaire de `beats` temps, décomptée sur `countInBeats` temps, accent à chaque mesure. */
function binaryMeter(
  signature: TimeSignature,
  beats: number,
  countInBeats: number,
  minAttacks: number,
): MeterDef {
  return {
    family: 'rhy',
    signature,
    beatsPerBar: beats,
    cells: BINARY_CELLS,
    pulse: 'q',
    beatName: 'noire',
    bpmRanges: BINARY_TEMPOS,
    countInBeats,
    countIn: Array.from({ length: countInBeats }, (_, at) => ({ at, accent: at % beats === 0 })),
    minAttacks,
  };
}

export const SIGNATURES: Readonly<Record<TimeSignature, MeterDef>> = {
  '4/4': binaryMeter('4/4', 4, 4, 2),
  // Une mesure de deux temps se décompte deux fois : un seul « un, deux » serait trop court
  // pour prendre le tempo.
  '2/4': binaryMeter('2/4', 2, 4, 1),
  '3/4': binaryMeter('3/4', 3, 3, 2),
  '6/8': {
    family: 'rh6',
    signature: '6/8',
    beatsPerBar: 2,
    cells: TERNARY_CELLS,
    pulse: 'dq',
    beatName: 'noire pointée',
    // Les plages du 4/4, aux deux tiers environ : la croche garde un débit voisin.
    bpmRanges: { slow: [36, 44], normal: [44, 60], fast: [60, 76] },
    countInBeats: 2,
    // Six croches, accentuées sur 1 et 4 : la division en trois s'entend avant la mesure.
    countIn: [0, 1, 2, 3, 4, 5].map((eighth) => ({ at: eighth / 3, accent: eighth % 3 === 0 })),
    // Une mesure de deux temps : une note tenue sur toute la mesure suffit.
    minAttacks: 1,
  },
};

/** Mesure de chaque parcours : celle de sa grille. */
export const METERS: Readonly<Record<RhythmFamily, MeterDef>> = {
  rhy: SIGNATURES['4/4'],
  rh6: SIGNATURES['6/8'],
};

export function isRhythmFamily(family: string): family is RhythmFamily {
  return (RHYTHM_FAMILIES as readonly string[]).includes(family);
}

/** Mesure de la grille où se trouve une cellule. */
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
