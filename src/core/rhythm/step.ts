// Déroulé d'une étape de rythme (docs/DESIGN.md §12.7) : les phases et les seuils des
// autres étapes (§7.3), comptés en temps ; chaque question est une mesure de 4 temps.
import type { StepDef, StepPhase } from '../curriculum';
import type { RhythmPresentation, Tempo } from '../exercise/rendition';
import { selectWithFocus, type AskedItem } from '../exercise/selection';
import { pick, randomInt, type Random } from '../random';
import {
  createTestPlan,
  FOCUS_SHARE,
  itemsFor,
  testLength,
  trainingDifficulty,
  type StepResult,
} from '../session/step';
import {
  BEATS_PER_BAR,
  createRhythmBar,
  parseRhythmCompetence,
  type BarResult,
  type RhythmBar,
} from './bar';
import { sortCells, type BinaryCell } from './cells';
import { canPlayCells } from './series';

export type RhythmPhase = Exclude<StepPhase, 'discover'>;

/** Mesure précédente : la suivante n'a ni les mêmes cellules dans le même ordre, ni la même note. */
export type PreviousBar = { cells: readonly BinaryCell[]; midi: number } | null;

function presentationOf(step: StepDef): RhythmPresentation {
  if (step.family !== 'rhy') throw new Error(`Étape sans rythme : ${step.id}`);
  return step.presentation as RhythmPresentation;
}

/**
 * Cellules proposées pendant une phase. La comparaison d'une tenue et d'un soupir
 * (ou d'une tenue-croche et d'un demi-soupir-croche) ne suffit pas à faire une
 * mesure jouable : la noire s'y ajoute.
 */
export function rhythmChoices(step: StepDef, phase: RhythmPhase): BinaryCell[] {
  const cells = sortCells(itemsFor(step, phase));
  return canPlayCells(cells) ? cells : sortCells([...cells, 'q']);
}

/** Tempo d'une mesure : plus lent ou plus rapide selon l'ajustement de l'entraînement (§7.5). */
export function rhythmTempo(phase: RhythmPhase, phaseResults: readonly StepResult[]): Tempo {
  if (phase !== 'train') return 'normal';
  const difficulty = trainingDifficulty(phaseResults);
  return difficulty === 'easier' ? 'slow' : difficulty === 'harder' ? 'fast' : 'normal';
}

/** Temps déjà entendus dans une étape, lus dans le journal (les autres réponses sont ignorées). */
export function askedBeats(
  attempts: readonly { competenceId: string; correct: boolean | null }[],
): AskedItem<string>[] {
  return attempts.flatMap((attempt) => {
    const parsed = parseRhythmCompetence(attempt.competenceId);
    return parsed ? [{ item: parsed.cell, correct: attempt.correct }] : [];
  });
}

/** Un résultat par temps d'une mesure, pour les compteurs de l'étape. */
export function beatResults(bar: RhythmBar, result: BarResult): StepResult[] {
  return bar.cells.map((item, beat) => ({ item, correct: result.correct[beat] === true }));
}

/**
 * Cellules d'une mesure, tirées temps par temps comme des questions (§7.5) : les
 * nouvelles dans une part `share` des temps, et au moins une fois par mesure (§12.4).
 */
function drawStepCells(
  choices: readonly BinaryCell[],
  fresh: readonly BinaryCell[],
  share: number,
  history: readonly AskedItem<string>[],
  random: Random,
): BinaryCell[] {
  const drawn: BinaryCell[] = [];
  for (let i = 0; i < BEATS_PER_BAR; i++) {
    const known = [...history, ...drawn.map((item) => ({ item, correct: null }))];
    drawn.push(selectWithFocus(choices, fresh, share, known as AskedItem<BinaryCell>[], random));
  }
  if (fresh.length > 0 && !drawn.some((cell) => fresh.includes(cell))) {
    drawn[randomInt(random, 0, BEATS_PER_BAR - 1)] = pick(random, fresh);
  }
  return drawn;
}

export interface RhythmStepBarOptions {
  step: StepDef;
  phase: RhythmPhase;
  /** Temps déjà joués dans l'étape (toutes phases), du plus ancien au plus récent. */
  history: readonly AskedItem<string>[];
  /** Temps de la phase en cours, pour l'ajustement de la difficulté. */
  phaseResults: readonly StepResult[];
  random: Random;
  previous: PreviousBar;
  /** En test : les cellules prévues pour cette mesure. */
  planned?: readonly BinaryCell[];
}

/** Tentatives pour garder une cellule nouvelle quand la mesure tirée doit être réarrangée. */
const FRESH_ATTEMPTS = 8;

/** Mesure suivante d'une étape, selon la phase. */
export function nextRhythmBar(options: RhythmStepBarOptions): RhythmBar {
  const { step, phase, history, phaseResults, random, previous, planned } = options;
  const choices = rhythmChoices(step, phase);
  const base = {
    choices,
    presentation: presentationOf(step),
    tempo: rhythmTempo(phase, phaseResults),
    random,
    previous,
  };
  if (phase === 'test') {
    if (!planned) throw new Error('Test : mesure prévue manquante');
    return createRhythmBar({ ...base, cells: planned });
  }
  const fresh = step.newItems.filter((cell): cell is BinaryCell =>
    choices.includes(cell as BinaryCell),
  );
  let bar: RhythmBar | null = null;
  for (let attempt = 0; attempt < FRESH_ATTEMPTS; attempt++) {
    bar = createRhythmBar({
      ...base,
      cells: drawStepCells(choices, fresh, FOCUS_SHARE[phase], history, random),
    });
    // Une mesure réarrangée (trop de silences) peut avoir perdu la cellule nouvelle.
    if (fresh.length === 0 || bar.cells.some((cell) => fresh.includes(cell))) return bar;
  }
  return bar as RhythmBar;
}

/**
 * Plan du test, mesure par mesure : le plan des autres étapes (4 temps par cellule,
 * entre 12 et 30, ≈ 30 % sur les nouvelles), complété jusqu'à une mesure entière.
 */
export function createRhythmTestPlan(step: StepDef, random: Random): BinaryCell[][] {
  const beats = sortCells(step.items);
  const plan = createTestPlan(step, random) as BinaryCell[];
  const length = Math.ceil(testLength(step) / BEATS_PER_BAR) * BEATS_PER_BAR;
  while (plan.length < length) plan.push(pick(random, beats));
  const bars: BinaryCell[][] = [];
  for (let i = 0; i < plan.length; i += BEATS_PER_BAR) bars.push(plan.slice(i, i + BEATS_PER_BAR));
  return bars;
}

/** Tempos des exemples de découverte : la cellule s'entend lente, modérée, puis rapide. */
export const DISCOVERY_TEMPOS: readonly Tempo[] = ['slow', 'normal', 'fast'];

/**
 * Découverte (§12.7) : la nouvelle cellule alterne avec des noires (« noire,
 * nouvelle, noire, nouvelle »), à des tempos différents.
 */
export function discoveryBars(step: StepDef, cell: BinaryCell, random: Random): RhythmBar[] {
  const cells: BinaryCell[] = ['q', cell, 'q', cell];
  let previous: PreviousBar = null;
  return DISCOVERY_TEMPOS.map((tempo) => {
    const bar = createRhythmBar({
      cells,
      choices: sortCells(cells),
      presentation: presentationOf(step),
      tempo,
      random,
      previous,
      fixedOrder: true,
    });
    previous = { cells: bar.cells, midi: bar.midi };
    return bar;
  });
}

/** Découverte : la nouvelle cellule puis sa voisine, chacune après une noire. */
export function comparisonBar(
  step: StepDef,
  cell: BinaryCell,
  neighbor: BinaryCell,
  random: Random,
): RhythmBar {
  const cells: BinaryCell[] = ['q', cell, 'q', neighbor];
  return createRhythmBar({
    cells,
    choices: sortCells(cells),
    presentation: presentationOf(step),
    tempo: 'normal',
    random,
    fixedOrder: true,
  });
}
