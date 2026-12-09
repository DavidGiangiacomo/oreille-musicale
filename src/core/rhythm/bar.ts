// Une mesure de dictée rythmique (docs/DESIGN.md §12.4) : les cellules de ses temps,
// son tempo, sa note, et les événements à jouer (décompte, clics, rythme).
import {
  DEFAULT_VELOCITY,
  type NoteEvent,
  type InstrumentId,
  type RhythmPresentation,
  type Tempo,
  type TimbreId,
} from '../exercise/rendition';
import { pick, randomInt, type Random } from '../random';
import { midiOf, type NoteName } from '../theory';
import {
  attackPositions,
  endsSounding,
  isRhythmCell,
  POSITIONS_PER_BEAT,
  slotsOf,
  sortCells,
  startsHeld,
  startsWithAttack,
  type RhythmCell,
} from './cells';
import {
  isRhythmFamily,
  meterOfCell,
  meterOfCells,
  METERS,
  SIGNATURES,
  type MeterDef,
  type RhythmFamily,
  type TimeSignature,
} from './meter';
import { rhythmMelody, type RhythmMelody } from './melody';

/** Hors mélodie, le rythme se joue sur une seule note, une touche blanche de C4 à C5. */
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
  family: RhythmFamily;
  presentation: RhythmPresentation;
  meter: TimeSignature;
  /**
   * Nombre de mesures : une par question, deux pour les exemples de découverte en 6/8
   * et pour les dictées de deux mesures du chapitre Expert.
   */
  bars: number;
  /** Tempo au temps : à la noire en 4/4, à la noire pointée en 6/8. */
  bpm: number;
  /** Réglage de tempo dont la plage a donné `bpm`. */
  tempo: Tempo;
  /** Une cellule par temps. */
  cells: RhythmCell[];
  /** Compétence de chaque temps : « rhy:des:click », « rh6:dese:count ». */
  competenceIds: string[];
  /** Réponses proposées, dans l'ordre du parcours. */
  choices: RhythmCell[];
  /** Note jouée, ou tonique de la mélodie. */
  note: NoteName;
  midi: number;
  /** Mélodie qui porte le rythme (présentation `melody`), sinon null. */
  melody: RhythmMelody | null;
  /** Timbre tiré pour cette mesure (timbres variés), sinon null : celui des réglages. */
  timbre: TimbreId | null;
  /** Décompte d'une mesure, puis la mesure (avec un clic par temps si métronome). */
  events: NoteEvent[];
  /** Début de la mesure, après le décompte (s). */
  barStart: number;
}

export function rhythmCompetenceId(cell: RhythmCell, presentation: RhythmPresentation): string {
  return `${meterOfCell(cell).family}:${cell}:${presentation}`;
}

export const RHYTHM_PRESENTATIONS: readonly RhythmPresentation[] = ['click', 'count', 'melody'];

export interface RhythmCompetence {
  family: RhythmFamily;
  cell: RhythmCell;
  presentation: RhythmPresentation;
}

/** « rhy:des:click » → la mesure, la cellule et la présentation, ou null pour une autre compétence. */
export function parseRhythmCompetence(id: string): RhythmCompetence | null {
  const [family, cell, presentation, ...rest] = id.split(':');
  if (family === undefined || !isRhythmFamily(family) || rest.length > 0) return null;
  if (cell === undefined || !isRhythmCell(cell) || meterOfCell(cell) !== METERS[family]) {
    return null;
  }
  if (!RHYTHM_PRESENTATIONS.includes(presentation as RhythmPresentation)) return null;
  return { family, cell, presentation: presentation as RhythmPresentation };
}

/** Durée d'un temps, en secondes. */
export function beatSeconds(bpm: number): number {
  return 60 / bpm;
}

/** Nombre de notes attaquées dans une suite de cellules. */
export function attackCount(cells: readonly RhythmCell[]): number {
  return cells.reduce((sum, cell) => sum + attackPositions(cell).length, 0);
}

/** Cellules découpées en mesures de `beatsPerBar` temps (la dernière peut être incomplète). */
export function splitBars<T>(cells: readonly T[], beatsPerBar: number): T[][] {
  const bars: T[][] = [];
  for (let i = 0; i < cells.length; i += beatsPerBar) bars.push(cells.slice(i, i + beatsPerBar));
  return bars;
}

/** Mesure d'une suite de cellules : celle donnée, sinon celle de la grille de leur parcours. */
export function meterFor(cells: readonly RhythmCell[], signature?: TimeSignature): MeterDef {
  const meter = signature ? SIGNATURES[signature] : meterOfCells(cells);
  const other = cells.find((cell) => meterOfCell(cell).family !== meter.family);
  if (other !== undefined) throw new Error(`« ${other} » ne se joue pas en ${meter.signature}`);
  return meter;
}

/**
 * Une ou plusieurs mesures jouables (§12.4) : dans chaque mesure, une tenue seulement
 * après un temps qui finit sur un son, donc jamais au premier temps, et assez de notes
 * attaquées (deux en 4/4 et en 3/4, une en 2/4 et en 6/8).
 */
export function isPlayableBar(cells: readonly RhythmCell[], signature?: TimeSignature): boolean {
  if (cells.length === 0) return false;
  const { minAttacks, beatsPerBar } = meterFor(cells, signature);
  return splitBars(cells, beatsPerBar).every(
    (bar) =>
      attackCount(bar) >= minAttacks &&
      bar.every((cell, i) => {
        if (!startsHeld(cell)) return true;
        const previous = bar[i - 1];
        return previous !== undefined && endsSounding(previous);
      }),
  );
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
export function canArrangeBar(cells: readonly RhythmCell[], signature?: TimeSignature): boolean {
  return permutations(cells).some((order) => isPlayableBar(order, signature));
}

const sameBar = (a: readonly RhythmCell[], b: readonly RhythmCell[] | null | undefined) =>
  b !== null && b !== undefined && a.length === b.length && a.every((cell, i) => cell === b[i]);

export interface ArrangeOptions {
  random: Random;
  /** Cellules proposées : les seules qui peuvent en remplacer une autre. */
  choices: readonly RhythmCell[];
  /** Mesure précédente, à ne pas reprendre telle quelle. */
  previous?: readonly RhythmCell[] | null;
  /** Cellules à garder si possible (les nouvelles d'une étape) : remplacées en dernier. */
  keep?: readonly RhythmCell[];
  /** Mesure, si ce n'est pas celle de la grille (2/4, 3/4). */
  signature?: TimeSignature;
}

/**
 * Met les cellules tirées dans un ordre jouable, différent de la mesure précédente.
 * Si aucun ordre ne convient (trop de silences, une tenue sans note à prolonger), une
 * cellule est remplacée par une autre qui commence par une attaque : de préférence
 * une cellule qui n'est pas à garder.
 */
export function arrangeBar(cells: readonly RhythmCell[], options: ArrangeOptions): RhythmCell[] {
  const { random, choices, previous, keep = [], signature } = options;
  const firstFit = (candidates: readonly RhythmCell[][], avoidPrevious: boolean) =>
    candidates.find(
      (candidate) =>
        isPlayableBar(candidate, signature) && !(avoidPrevious && sameBar(candidate, previous)),
    );

  const orders = shuffle(permutations(cells), random);
  const direct = firstFit(orders, true);
  if (direct) return direct;

  const replacements = shuffle(choices.filter(startsWithAttack), random);
  if (replacements.length === 0) {
    throw new Error('Il faut au moins une cellule qui commence par une attaque');
  }
  const substitutions = (indices: readonly number[]) =>
    indices.flatMap((index) =>
      replacements.flatMap((replacement) =>
        shuffle(permutations(cells.map((cell, i) => (i === index ? replacement : cell))), random),
      ),
    );
  const indices = shuffle(
    cells.map((_, i) => i),
    random,
  );
  const kept = (index: number) => keep.includes(cells[index] as RhythmCell);
  const keeping = substitutions(indices.filter((index) => !kept(index)));
  const losing = substitutions(indices.filter(kept));
  const fallback =
    firstFit(keeping, true) ??
    firstFit(orders, false) ??
    firstFit(keeping, false) ??
    firstFit(losing, true) ??
    firstFit(losing, false);
  if (fallback) return fallback;
  return cells.map(() => replacements[0] as RhythmCell);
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
 * Événements d'une mesure : décompte d'une mesure, puis le rythme sur une seule note
 * ou sur les hauteurs données (une par attaque), chaque note coupée à 90 % de sa durée
 * écrite, avec un clic par temps si métronome (plus aigu au premier temps de chaque
 * mesure). En 6/8, le décompte fait entendre six croches. Une tenue sans note à
 * prolonger (réponse impossible à jouer) devient un silence.
 */
export function barEvents(options: {
  cells: readonly RhythmCell[];
  bpm: number;
  midi: number;
  presentation: RhythmPresentation;
  /** Hauteur de chaque attaque (mélodie) ; `midi` pour celles qui manquent. */
  pitches?: readonly number[] | null;
  /** Mesure, si ce n'est pas celle de la grille (2/4, 3/4). */
  signature?: TimeSignature;
  /** Timbre des notes (timbres variés) ; sinon celui des réglages. */
  instrument?: InstrumentId | null;
}): BarSound {
  const { cells, bpm, midi, presentation, pitches, signature, instrument } = options;
  const beat = beatSeconds(bpm);
  const position = beat / POSITIONS_PER_BEAT;
  const { beatsPerBar, countIn, countInBeats } = meterFor(cells, signature);
  const barStart = countInBeats * beat;
  const events: NoteEvent[] = countIn.map(({ at, accent }) => click(at * beat, accent));
  if (presentation === 'click') {
    for (let i = 0; i < cells.length; i++) {
      events.push(click(barStart + i * beat, i % beatsPerBar === 0));
    }
  }

  const slots = cells.flatMap(slotsOf);
  let noteStart: number | null = null;
  let attack = 0;
  const flush = (end: number) => {
    if (noteStart === null) return;
    events.push({
      midi: pitches?.[attack - 1] ?? midi,
      start: barStart + noteStart * position,
      duration: (end - noteStart) * position * SOUNDING_SHARE,
      velocity: DEFAULT_VELOCITY,
      ...(instrument ? { instrument } : {}),
    });
    noteStart = null;
  };
  slots.forEach((slot, p) => {
    if (slot === 'attack') {
      flush(p);
      noteStart = p;
      attack += 1;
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
  cells: readonly RhythmCell[];
  choices: readonly RhythmCell[];
  presentation: RhythmPresentation;
  tempo: Tempo;
  random: Random;
  /** Mesure précédente : ni la même suite de cellules, ni la même note (ou tonique), ni le même timbre. */
  previous?: PreviousBar | null;
  /** Tempo imposé (sinon tiré dans la plage du réglage). */
  bpm?: number;
  /** Cellules jouées dans l'ordre donné, qui doit être jouable (exemples de découverte). */
  fixedOrder?: boolean;
  /** Nombre de mesures à la suite (une par défaut). */
  bars?: number;
  /** Cellules à garder si la mesure doit être réarrangée (les nouvelles d'une étape). */
  keep?: readonly RhythmCell[];
  /** Mesure, si ce n'est pas celle de la grille des cellules (2/4, 3/4 au chapitre Expert). */
  signature?: TimeSignature;
  /** Timbres variés : la mesure est jouée par l'un d'eux, autre que celui de la précédente. */
  timbres?: readonly TimbreId[];
}

/** Ce qui compte de la question précédente pour ne pas la répéter. */
export interface PreviousBar {
  cells: readonly RhythmCell[];
  midi: number;
  timbre?: TimbreId | null;
}

/** Met chaque mesure d'une suite dans un ordre jouable, différent de la mesure correspondante d'avant. */
function arrangeBars(
  cells: readonly RhythmCell[],
  meter: MeterDef,
  options: ArrangeOptions,
): RhythmCell[] {
  const previous = options.previous ? splitBars(options.previous, meter.beatsPerBar) : [];
  return splitBars(cells, meter.beatsPerBar).flatMap((bar, i) =>
    arrangeBar(bar, { ...options, previous: previous[i] ?? null, signature: meter.signature }),
  );
}

/**
 * Une question de dictée (§12.4) : une mesure (4 temps en 4/4, 2 en 6/8, 3 en 3/4), ou
 * plusieurs à la suite, chacune jouable.
 */
export function createRhythmBar(options: RhythmBarOptions): RhythmBar {
  const { presentation, tempo, random, previous = null, bars = 1 } = options;
  const choices = sortCells(options.choices);
  const meter = meterFor(choices, options.signature);
  const beats = meter.beatsPerBar * bars;
  if (options.cells.length !== beats) {
    throw new Error(
      `${bars} mesure(s) en ${meter.signature} : ${beats} temps, pas ${options.cells.length}`,
    );
  }
  const missing = options.cells.find((cell) => !choices.includes(cell));
  if (missing) throw new Error(`« ${missing} » ne fait pas partie des réponses`);

  if (options.fixedOrder && !isPlayableBar(options.cells, meter.signature)) {
    throw new Error(`Mesure impossible à jouer : ${options.cells.join(' ')}`);
  }
  const cells = options.fixedOrder
    ? [...options.cells]
    : arrangeBars(options.cells, meter, {
        random,
        choices,
        previous: previous?.cells,
        keep: options.keep,
      });
  const [low, high] = meter.bpmRanges[tempo];
  const bpm = options.bpm ?? randomInt(random, low, high);
  const melody =
    presentation === 'melody'
      ? rhythmMelody(attackCount(cells), random, previous?.midi ?? null)
      : null;
  const notes = RHYTHM_NOTES.filter((name) => midiOf(name) !== previous?.midi);
  const note = melody ? melody.tonic : pick(random, notes);
  const midi = melody ? melody.tonicMidi : midiOf(note);
  const pitches = melody?.pitches ?? null;
  const timbres = options.timbres ?? [];
  const timbre =
    timbres.length === 0
      ? null
      : pick(random, timbres.length > 1 ? timbres.filter((t) => t !== previous?.timbre) : timbres);
  const { events, barStart } = barEvents({
    cells,
    bpm,
    midi,
    presentation,
    pitches,
    signature: meter.signature,
    instrument: timbre,
  });
  return {
    family: meter.family,
    presentation,
    meter: meter.signature,
    bars,
    bpm,
    tempo,
    cells,
    competenceIds: cells.map((cell) => rhythmCompetenceId(cell, presentation)),
    choices,
    note,
    midi,
    melody,
    timbre,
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
  answers: RhythmCell[];
  /** Réussite de chaque temps. */
  correct: boolean[];
}

/** Chaque temps est jugé à part : la cellule répondue est-elle celle qui a été jouée ? */
export function evaluateBar(
  bar: RhythmBar,
  answers: readonly RhythmCell[],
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
