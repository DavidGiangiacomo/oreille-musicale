// Déroulé d'une étape de rythme (docs/DESIGN.md §12.7) : les phases et les seuils des
// autres étapes (§7.3), comptés en temps ; chaque question est une mesure (4 temps en
// 4/4, 2 en 6/8), ou au chapitre Expert la forme de l'étape (deux mesures de 2/4, une
// de 3/4…).
import type { StepDef, StepPhase } from '../curriculum';
import { TIMBRES, type RhythmPresentation, type Tempo } from '../exercise/rendition';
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
  createRhythmBar,
  parseRhythmCompetence,
  type BarResult,
  type PreviousBar,
  type RhythmBar,
} from './bar';
import { sortCells, type RhythmCell } from './cells';
import { isRhythmFamily, METERS, SIGNATURES, type MeterDef } from './meter';
import { barsFromBeats, playableChoices } from './plan';

export type RhythmPhase = Exclude<StepPhase, 'discover'>;

function presentationOf(step: StepDef): RhythmPresentation {
  if (!isRhythmFamily(step.family)) throw new Error(`Étape sans rythme : ${step.id}`);
  return step.presentation as RhythmPresentation;
}

/** Mesure d'une étape de rythme : celle de la grille, ou celle de l'étape Expert. */
export function stepMeter(step: StepDef): MeterDef {
  if (!isRhythmFamily(step.family)) throw new Error(`Étape sans rythme : ${step.id}`);
  return step.shape ? SIGNATURES[step.shape.signature] : METERS[step.family];
}

/** Mesures par question d'une étape (une, sauf au chapitre Expert). */
export function stepBars(step: StepDef): number {
  return step.shape?.bars ?? 1;
}

/** Temps par question d'une étape : 4 en 4/4, 3 en 3/4, 8 pour deux mesures de 4/4. */
export function questionBeats(step: StepDef): number {
  return stepMeter(step).beatsPerBar * stepBars(step);
}

/**
 * Cellules proposées pendant une phase. La comparaison d'une tenue et d'un soupir
 * (ou d'une tenue-croche et d'un demi-soupir-croche) ne suffit pas à faire une
 * mesure jouable : la noire s'y ajoute.
 */
export function rhythmChoices(step: StepDef, phase: RhythmPhase): RhythmCell[] {
  return playableChoices(itemsFor(step, phase));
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
  beats: number,
  choices: readonly RhythmCell[],
  fresh: readonly RhythmCell[],
  share: number,
  history: readonly AskedItem<string>[],
  random: Random,
): RhythmCell[] {
  const drawn: RhythmCell[] = [];
  for (let i = 0; i < beats; i++) {
    const known = [...history, ...drawn.map((item) => ({ item, correct: null }))];
    drawn.push(selectWithFocus(choices, fresh, share, known as AskedItem<RhythmCell>[], random));
  }
  if (fresh.length > 0 && !drawn.some((cell) => fresh.includes(cell))) {
    drawn[randomInt(random, 0, beats - 1)] = pick(random, fresh);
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
  previous: PreviousBar | null;
  /** En test : les cellules prévues pour cette mesure. */
  planned?: readonly RhythmCell[];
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
    signature: stepMeter(step).signature,
    bars: stepBars(step),
    ...(step.variedTimbres ? { timbres: TIMBRES } : {}),
  };
  if (phase === 'test') {
    if (!planned) throw new Error('Test : mesure prévue manquante');
    return createRhythmBar({ ...base, cells: planned });
  }
  const fresh = step.newItems.filter((cell): cell is RhythmCell =>
    choices.includes(cell as RhythmCell),
  );
  let bar: RhythmBar | null = null;
  for (let attempt = 0; attempt < FRESH_ATTEMPTS; attempt++) {
    bar = createRhythmBar({
      ...base,
      cells: drawStepCells(
        questionBeats(step),
        choices,
        fresh,
        FOCUS_SHARE[phase],
        history,
        random,
      ),
      keep: fresh,
    });
    // Une mesure réarrangée (trop de silences) peut avoir perdu la cellule nouvelle.
    if (fresh.length === 0 || bar.cells.some((cell) => fresh.includes(cell))) return bar;
  }
  return bar as RhythmBar;
}

/**
 * Plan du test, question par question : le plan des autres étapes (4 temps par cellule,
 * entre 12 et 30, ≈ 30 % sur les nouvelles), complété jusqu'à une question entière, et
 * regroupé en mesures jouables (deux par question pour les dictées de deux mesures).
 */
export function createRhythmTestPlan(step: StepDef, random: Random): RhythmCell[][] {
  const beats = sortCells(step.items);
  const plan = createTestPlan(step, random) as RhythmCell[];
  const perQuestion = questionBeats(step);
  const length = Math.ceil(testLength(step) / perQuestion) * perQuestion;
  while (plan.length < length) plan.push(pick(random, beats));
  const bars = barsFromBeats(plan, stepMeter(step).signature);
  const count = stepBars(step);
  return Array.from({ length: bars.length / count }, (_, i) =>
    bars.slice(i * count, (i + 1) * count).flat(),
  );
}

/** Tempos des exemples de découverte : la cellule s'entend lente, modérée, puis rapide. */
export const DISCOVERY_TEMPOS: readonly Tempo[] = ['slow', 'normal', 'fast'];

/**
 * Cellules d'un exemple de découverte : la noire (la noire pointée en 6/8), la
 * cellule, la noire, puis la cellule ou sa voisine. Quatre temps : une mesure en 4/4,
 * deux en 6/8.
 */
export function discoveryCells(
  step: StepDef,
  cell: RhythmCell,
  neighbor: RhythmCell = cell,
): RhythmCell[] {
  const { pulse } = stepMeter(step);
  return [pulse, cell, pulse, neighbor];
}

function discoveryBar(
  step: StepDef,
  cells: RhythmCell[],
  tempo: Tempo,
  random: Random,
  previous: PreviousBar | null,
): RhythmBar {
  return createRhythmBar({
    cells,
    choices: sortCells(cells),
    presentation: presentationOf(step),
    tempo,
    random,
    previous,
    fixedOrder: true,
    bars: cells.length / stepMeter(step).beatsPerBar,
  });
}

/**
 * Découverte (§12.7) : la nouvelle cellule alterne avec des noires (« noire,
 * nouvelle, noire, nouvelle »), à des tempos différents.
 */
export function discoveryBars(step: StepDef, cell: RhythmCell, random: Random): RhythmBar[] {
  const cells = discoveryCells(step, cell);
  let previous: PreviousBar | null = null;
  return DISCOVERY_TEMPOS.map((tempo) => {
    const bar = discoveryBar(step, cells, tempo, random, previous);
    previous = { cells: bar.cells, midi: bar.midi };
    return bar;
  });
}

/** Découverte : la nouvelle cellule puis sa voisine, chacune après une noire. */
export function comparisonBar(
  step: StepDef,
  cell: RhythmCell,
  neighbor: RhythmCell,
  random: Random,
): RhythmBar {
  return discoveryBar(step, discoveryCells(step, cell, neighbor), 'normal', random, null);
}
