// Une mesure de dictée rythmique (docs/DESIGN.md §12.4) : les cellules de ses temps,
// son tempo, sa note, et les événements à jouer (décompte, clics, rythme).
import {
  DEFAULT_VELOCITY,
  type NoteEvent,
  type RhythmPresentation,
  type Tempo,
} from '../exercise/rendition';
import { pick, randomInt, type Random } from '../random';
import { midiOf, type NoteName } from '../theory';
import {
  attackPositions,
  endsSounding,
  isBinaryCell,
  POSITIONS_PER_BEAT,
  slotsOf,
  sortCells,
  startsHeld,
  startsWithAttack,
  type BinaryCell,
} from './cells';

export const BEATS_PER_BAR = 4;

export type Meter = '4/4';

/** Tempo à la noire, tiré à chaque question dans la plage du réglage de tempo. */
export const BPM_RANGES: Readonly<Record<Tempo, readonly [number, number]>> = {
  slow: [54, 66],
  normal: [66, 88],
  fast: [88, 112],
};

/** Le rythme se joue sur une seule note, une touche blanche de C4 à C5. */
export const RHYTHM_NOTES: readonly NoteName[] = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'];

/**
 * Part de la durée écrite qui sonne : les attaques répétées et les silences
 * s'entendent mieux quand chaque note est un peu détachée.
 */
export const SOUNDING_SHARE = 0.9;

/** Clic du métronome : plus aigu et plus fort sur le premier temps. */
export const CLICK = {
  accentMidi: 96,
  beatMidi: 89,
  accentVelocity: 0.9,
  beatVelocity: 0.6,
  duration: 0.05,
} as const;

export interface RhythmBar {
  family: 'rhy';
  presentation: RhythmPresentation;
  meter: Meter;
  /** Tempo à la noire. */
  bpm: number;
  /** Réglage de tempo dont la plage a donné `bpm`. */
  tempo: Tempo;
  /** Une cellule par temps. */
  cells: BinaryCell[];
  /** Compétence de chaque temps : « rhy:des:click ». */
  competenceIds: string[];
  /** Réponses proposées, dans l'ordre du parcours. */
  choices: BinaryCell[];
  note: NoteName;
  midi: number;
  /** Décompte d'une mesure, puis la mesure (avec un clic par temps si métronome). */
  events: NoteEvent[];
  /** Début de la mesure, après le décompte (s). */
  barStart: number;
}

export function rhythmCompetenceId(cell: BinaryCell, presentation: RhythmPresentation): string {
  return `rhy:${cell}:${presentation}`;
}

export const RHYTHM_PRESENTATIONS: readonly RhythmPresentation[] = ['click', 'count'];

/** « rhy:des:click » → la cellule et la présentation, ou null pour une autre compétence. */
export function parseRhythmCompetence(
  id: string,
): { cell: BinaryCell; presentation: RhythmPresentation } | null {
  const [family, cell, presentation, ...rest] = id.split(':');
  if (family !== 'rhy' || rest.length > 0 || cell === undefined || !isBinaryCell(cell)) return null;
  if (!RHYTHM_PRESENTATIONS.includes(presentation as RhythmPresentation)) return null;
  return { cell, presentation: presentation as RhythmPresentation };
}

/** Durée d'un temps, en secondes. */
export function beatSeconds(bpm: number): number {
  return 60 / bpm;
}

/** Nombre de notes attaquées dans une suite de cellules. */
export function attackCount(cells: readonly BinaryCell[]): number {
  return cells.reduce((sum, cell) => sum + attackPositions(cell).length, 0);
}

/**
 * Une mesure jouable (§12.4) : une tenue seulement après un temps qui finit sur un
 * son, donc jamais au premier temps ; au moins deux attaques.
 */
export function isPlayableBar(cells: readonly BinaryCell[]): boolean {
  const tiesOk = cells.every((cell, i) => {
    if (!startsHeld(cell)) return true;
    const previous = cells[i - 1];
    return previous !== undefined && endsSounding(previous);
  });
  return tiesOk && attackCount(cells) >= 2;
}

function shuffle<T>(items: readonly T[], random: Random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(random, 0, i);
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

/** Permutations distinctes d'une liste courte. */
function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  const seen = new Set<T>();
  const result: T[][] = [];
  items.forEach((item, i) => {
    if (seen.has(item)) return;
    seen.add(item);
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const tail of permutations(rest)) result.push([item, ...tail]);
  });
  return result;
}

/** Ces cellules peuvent-elles former une mesure jouable, dans un ordre ou un autre ? */
export function canArrangeBar(cells: readonly BinaryCell[]): boolean {
  return permutations(cells).some(isPlayableBar);
}

const sameBar = (a: readonly BinaryCell[], b: readonly BinaryCell[] | null | undefined) =>
  b !== null && b !== undefined && a.length === b.length && a.every((cell, i) => cell === b[i]);

export interface ArrangeOptions {
  random: Random;
  /** Cellules proposées : les seules qui peuvent en remplacer une autre. */
  choices: readonly BinaryCell[];
  /** Mesure précédente, à ne pas reprendre telle quelle. */
  previous?: readonly BinaryCell[] | null;
}

/**
 * Met les cellules tirées dans un ordre jouable, différent de la mesure précédente.
 * Si aucun ordre ne convient (trop de silences, une tenue sans note à prolonger), une
 * cellule est remplacée par une autre qui commence par une attaque.
 */
export function arrangeBar(cells: readonly BinaryCell[], options: ArrangeOptions): BinaryCell[] {
  const { random, choices, previous } = options;
  const firstFit = (candidates: readonly BinaryCell[][], avoidPrevious: boolean) =>
    candidates.find(
      (candidate) => isPlayableBar(candidate) && !(avoidPrevious && sameBar(candidate, previous)),
    );

  const orders = shuffle(permutations(cells), random);
  const direct = firstFit(orders, true);
  if (direct) return direct;

  const replacements = shuffle(choices.filter(startsWithAttack), random);
  if (replacements.length === 0) {
    throw new Error('Il faut au moins une cellule qui commence par une attaque');
  }
  const substituted: BinaryCell[][] = [];
  for (const index of shuffle(
    cells.map((_, i) => i),
    random,
  )) {
    for (const replacement of replacements) {
      const changed = cells.map((cell, i) => (i === index ? replacement : cell));
      substituted.push(...shuffle(permutations(changed), random));
    }
  }
  const fallback =
    firstFit(substituted, true) ?? firstFit(orders, false) ?? firstFit(substituted, false);
  if (fallback) return fallback;
  return cells.map(() => replacements[0] as BinaryCell);
}

export interface BarSound {
  events: NoteEvent[];
  barStart: number;
  barEnd: number;
}

function click(start: number, accent: boolean): NoteEvent {
  return {
    midi: accent ? CLICK.accentMidi : CLICK.beatMidi,
    start,
    duration: CLICK.duration,
    velocity: accent ? CLICK.accentVelocity : CLICK.beatVelocity,
    instrument: 'click',
  };
}

/**
 * Événements d'une mesure : décompte d'une mesure, puis le rythme sur une seule note,
 * chaque note coupée à 90 % de sa durée écrite, avec un clic par temps si métronome.
 * Une tenue sans note à prolonger (réponse impossible à jouer) devient un silence.
 */
export function barEvents(options: {
  cells: readonly BinaryCell[];
  bpm: number;
  midi: number;
  presentation: RhythmPresentation;
}): BarSound {
  const { cells, bpm, midi, presentation } = options;
  const beat = beatSeconds(bpm);
  const position = beat / POSITIONS_PER_BEAT;
  const barStart = BEATS_PER_BAR * beat;
  const events: NoteEvent[] = [];
  for (let i = 0; i < BEATS_PER_BAR; i++) events.push(click(i * beat, i === 0));
  if (presentation === 'click') {
    for (let i = 0; i < cells.length; i++) events.push(click(barStart + i * beat, i === 0));
  }

  const slots = cells.flatMap(slotsOf);
  let noteStart: number | null = null;
  const flush = (end: number) => {
    if (noteStart === null) return;
    events.push({
      midi,
      start: barStart + noteStart * position,
      duration: (end - noteStart) * position * SOUNDING_SHARE,
      velocity: DEFAULT_VELOCITY,
    });
    noteStart = null;
  };
  slots.forEach((slot, p) => {
    if (slot === 'attack') {
      flush(p);
      noteStart = p;
    } else if (slot === 'rest') {
      flush(p);
    }
  });
  flush(slots.length);

  events.sort((a, b) => a.start - b.start);
  return { events, barStart, barEnd: barStart + cells.length * beat };
}

export interface RhythmBarOptions {
  /** Cellules tirées pour les temps ; leur ordre peut changer (§12.4). */
  cells: readonly BinaryCell[];
  choices: readonly BinaryCell[];
  presentation: RhythmPresentation;
  tempo: Tempo;
  random: Random;
  /** Mesure précédente : ni la même suite de cellules, ni la même note. */
  previous?: { cells: readonly BinaryCell[]; midi: number } | null;
  /** Tempo imposé (sinon tiré dans la plage du réglage). */
  bpm?: number;
  /** Cellules jouées dans l'ordre donné, qui doit être jouable (exemples de découverte). */
  fixedOrder?: boolean;
}

/** Une mesure de 4 temps (§12.4). */
export function createRhythmBar(options: RhythmBarOptions): RhythmBar {
  const { presentation, tempo, random, previous = null } = options;
  if (options.cells.length !== BEATS_PER_BAR) {
    throw new Error(`Une mesure compte ${BEATS_PER_BAR} temps, pas ${options.cells.length}`);
  }
  const choices = sortCells(options.choices);
  const missing = options.cells.find((cell) => !choices.includes(cell));
  if (missing) throw new Error(`« ${missing} » ne fait pas partie des réponses`);

  if (options.fixedOrder && !isPlayableBar(options.cells)) {
    throw new Error(`Mesure impossible à jouer : ${options.cells.join(' ')}`);
  }
  const cells = options.fixedOrder
    ? [...options.cells]
    : arrangeBar(options.cells, { random, choices, previous: previous?.cells });
  const [low, high] = BPM_RANGES[tempo];
  const bpm = options.bpm ?? randomInt(random, low, high);
  const notes = RHYTHM_NOTES.filter((name) => midiOf(name) !== previous?.midi);
  const note = pick(random, notes);
  const midi = midiOf(note);
  const { events, barStart } = barEvents({ cells, bpm, midi, presentation });
  return {
    family: 'rhy',
    presentation,
    meter: '4/4',
    bpm,
    tempo,
    cells,
    competenceIds: cells.map((cell) => rhythmCompetenceId(cell, presentation)),
    choices,
    note,
    midi,
    events,
    barStart,
  };
}

export interface BarMetrics {
  /** Temps entre la fin de la première écoute et la validation. */
  responseTimeMs: number;
  replays: number;
  /** Aide utilisée (« Réécouter plus lentement »). */
  helpUsed: boolean;
}

export interface BarResult extends BarMetrics {
  /** Cellule répondue pour chaque temps. */
  answers: BinaryCell[];
  /** Réussite de chaque temps. */
  correct: boolean[];
}

/** Chaque temps est jugé à part : la cellule répondue est-elle celle qui a été jouée ? */
export function evaluateBar(
  bar: RhythmBar,
  answers: readonly BinaryCell[],
  metrics: BarMetrics,
): BarResult {
  if (answers.length !== bar.cells.length) {
    throw new Error(`Il faut une réponse par temps (${bar.cells.length})`);
  }
  const outside = answers.find((answer) => !bar.choices.includes(answer));
  if (outside) throw new Error(`Réponse « ${outside} » hors des choix proposés`);
  return {
    answers: [...answers],
    correct: bar.cells.map((cell, i) => answers[i] === cell),
    responseTimeMs: Math.max(0, Math.round(metrics.responseTimeMs)),
    replays: metrics.replays,
    helpUsed: metrics.helpUsed,
  };
}
