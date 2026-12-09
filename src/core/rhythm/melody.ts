// Mélodie qui porte une mesure (docs/DESIGN.md §12.4, présentation `melody`) : une
// note par attaque, tirée d'une gamme majeure ou mineure, surtout par degrés
// conjoints, de la tonique à la tonique, comme les mélodies modales (§6.5).
import { pick, weightedPick, type Random } from '../random';
import { SCALES, semitonesOf, spellScale, type NoteName } from '../theory';
import { attackPositions, slotsOf, type RhythmCell } from './cells';

export const MELODY_SCALES = ['major', 'natmin'] as const;
export type MelodyScale = (typeof MELODY_SCALES)[number];

/** Toniques possibles : de C4 à G4, pour que l'octave reste sous G5. */
export const MELODY_TONICS = { low: 60, high: 67 } as const;

/**
 * Registre, en degrés : de la dominante sous la tonique (-3) à l'octave (7). La
 * mélodie peut ainsi descendre sous la tonique, comme beaucoup de mélodies simples.
 */
export const MELODY_DEGREES = { low: -3, high: 7 } as const;

/** Plus grand saut : une quinte (4 degrés). */
export const MELODY_MAX_LEAP = 4;

/** Part minimale de degrés conjoints parmi les mouvements, dès trois notes. */
export const MELODY_CONJUNCT_SHARE = 0.6;

export interface RhythmMelody {
  scale: MelodyScale;
  tonic: NoteName;
  tonicMidi: number;
  /** Degré de chaque note jouée : 0 pour la tonique, 7 pour son octave, -1 sous la tonique. */
  degrees: number[];
  /** Hauteur MIDI de chaque note jouée, une par attaque. */
  pitches: number[];
}

/** Demi-tons d'un degré par rapport à la tonique, de -3 (dominante en dessous) à 7. */
export function degreeSemitones(scale: MelodyScale, degree: number): number {
  const octave = Math.floor(degree / 7);
  const interval = SCALES[scale].intervals[degree - 7 * octave] as string;
  return 12 * octave + semitonesOf(interval);
}

/** Écarts à une mélodie de dictée : vide si elle respecte toutes les règles. */
export function rhythmMelodyIssues(degrees: readonly number[]): string[] {
  const issues: string[] = [];
  if (degrees.length === 0) issues.push('longueur');
  const { low, high } = MELODY_DEGREES;
  if (degrees.some((degree) => !Number.isInteger(degree) || degree < low || degree > high)) {
    issues.push('registre');
  }
  if (degrees[0] !== 0) issues.push('début');
  if (degrees.at(-1) !== 0 && degrees.at(-1) !== 7) issues.push('fin');
  let conjunct = 0;
  for (let i = 1; i < degrees.length; i++) {
    const move = Math.abs((degrees[i] as number) - (degrees[i - 1] as number));
    if (move === 1) conjunct += 1;
    if (move > MELODY_MAX_LEAP) issues.push('saut');
    if (i >= 2 && degrees[i] === degrees[i - 1] && degrees[i] === degrees[i - 2]) {
      issues.push('répétition');
    }
  }
  const moves = degrees.length - 1;
  if (degrees.length >= 3 && conjunct < MELODY_CONJUNCT_SHARE * moves) {
    issues.push('degrés conjoints');
  }
  return issues;
}

/** Poids d'un mouvement selon sa taille en degrés : surtout des degrés conjoints. */
const MOVE_WEIGHTS: Readonly<Record<number, number>> = { 0: 0.6, 1: 6, 2: 1.2, 3: 0.5, 4: 0.4 };

/** Degrés à parcourir pour rejoindre la tonique ou son octave. */
const distanceToTonic = (degree: number) => Math.min(Math.abs(degree), Math.abs(7 - degree));

/**
 * Poids d'un mouvement, selon le précédent : une ligne qui continue dans sa direction,
 * un saut suivi d'un retour par degré conjoint, une fin qui rejoint la tonique sans
 * sauter.
 */
function moveWeight(move: number, previous: number, next: number, remaining: number): number {
  let weight = MOVE_WEIGHTS[Math.abs(move)] as number;
  const sameDirection = Math.sign(move) === Math.sign(previous);
  if (move !== 0 && previous !== 0) {
    if (Math.abs(previous) >= 3) weight *= !sameDirection && Math.abs(move) === 1 ? 3 : 0.3;
    else if (Math.abs(move) === 1) weight *= sameDirection ? 2 : 0.5;
  }
  if (distanceToTonic(next) > remaining - 1) weight *= 0.02;
  return weight;
}

function tryDegrees(length: number, random: Random): number[] {
  const degrees = [0];
  for (let i = 1; i < length; i++) {
    const current = degrees[i - 1] as number;
    const previous = i >= 2 ? current - (degrees[i - 2] as number) : 0;
    const remaining = length - i;
    const candidates: number[] = [];
    const weights: number[] = [];
    for (let move = -MELODY_MAX_LEAP; move <= MELODY_MAX_LEAP; move++) {
      const next = current + move;
      // Pas trois fois la même note ; l'avant-dernière ne répète pas la note d'avant,
      // pour que la dernière puisse toujours rejoindre la tonique.
      if (next < MELODY_DEGREES.low || next > MELODY_DEGREES.high) continue;
      if (move === 0 && ((i >= 2 && previous === 0) || remaining === 2)) continue;
      // Dernière note : la tonique ou son octave.
      if (remaining === 1 && next !== 0 && next !== 7) continue;
      candidates.push(next);
      weights.push(moveWeight(move, previous, next, remaining));
    }
    degrees.push(weightedPick(random, candidates, weights));
  }
  return degrees;
}

/** Degrés d'une mélodie de `length` notes : la gamme monte puis redescend au besoin. */
export function melodyDegrees(length: number, random: Random): number[] {
  if (length < 1) throw new Error('Une mélodie a au moins une note');
  for (let attempt = 0; attempt < 2000; attempt++) {
    const degrees = tryDegrees(length, random);
    if (rhythmMelodyIssues(degrees).length === 0) return degrees;
  }
  throw new Error(`Aucune mélodie trouvée pour ${length} notes`);
}

/**
 * Mélodie d'une mesure : une note par attaque, dans une gamme majeure ou mineure
 * naturelle tirée au hasard, sur une tonique différente de `avoidTonicMidi`.
 */
export function rhythmMelody(
  attacks: number,
  random: Random,
  avoidTonicMidi: number | null = null,
): RhythmMelody {
  const scale = pick(random, MELODY_SCALES);
  const tonics: number[] = [];
  for (let midi = MELODY_TONICS.low; midi <= MELODY_TONICS.high; midi++) {
    if (midi !== avoidTonicMidi) tonics.push(midi);
  }
  const tonicMidi = pick(random, tonics);
  const degrees = melodyDegrees(attacks, random);
  return {
    scale,
    tonic: spellScale(tonicMidi, scale)[0] as NoteName,
    tonicMidi,
    degrees,
    pitches: degrees.map((degree) => tonicMidi + degreeSemitones(scale, degree)),
  };
}

/** Position (dans les 12 de chaque temps) de chaque attaque d'une suite de cellules. */
function attackStarts(cells: readonly RhythmCell[]): number[] {
  return cells.flatMap((cell, beat) =>
    attackPositions(cell).map((position) => beat * slotsOf(cell).length + position),
  );
}

/**
 * Hauteurs d'une autre suite de cellules jouée sur la même mélodie (« Écouter la
 * tienne ») : chaque attaque prend la note de la mélodie qui sonne à ce moment, ou la
 * première note si elle vient avant.
 */
export function followMelody(
  source: readonly RhythmCell[],
  pitches: readonly number[],
  cells: readonly RhythmCell[],
): number[] {
  const starts = attackStarts(source);
  if (starts.length !== pitches.length) {
    throw new Error(`Une hauteur par attaque : ${starts.length}, pas ${pitches.length}`);
  }
  return attackStarts(cells).map((position) => {
    let index = 0;
    starts.forEach((start, i) => {
      if (start <= position) index = i;
    });
    return pitches[index] as number;
  });
}
