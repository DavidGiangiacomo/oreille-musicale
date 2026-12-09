// Séance de révision et duels (docs/DESIGN.md §8.4 et §8.6) : quelles questions
// poser, dans quel ordre. Les notes se déduisent ensuite du journal (core/srs).
import { STEPS } from '../curriculum';
import {
  answersFor,
  createQuestion,
  FAMILIES,
  parseCompetence,
  sortAnswers,
  type Question,
} from '../exercise/families';
import { FAMILY_IDS, type FamilyId, type Generation } from '../exercise/question';
import type { Presentation, RhythmPresentation } from '../exercise/rendition';
import { DUEL_LENGTH, type Duel } from '../progress/confusion';
import type { Random } from '../random';
import {
  createRhythmBar,
  parseRhythmCompetence,
  RHYTHM_PRESENTATIONS,
  type RhythmBar,
} from '../rhythm/bar';
import { sortCells, type RhythmCell } from '../rhythm/cells';
import { isRhythmFamily, METERS, RHYTHM_FAMILIES, type RhythmFamily } from '../rhythm/meter';
import { padToBars, planBars, playableChoices } from '../rhythm/plan';
import { ANSWERS_PER_REVIEW, dueReviews, type ReviewState } from '../srs';
import { arrange, spread } from './plan';

export const REVIEW = {
  /** Compétences dues révisées par séance au plus (§8.4). */
  maxDue: 8,
  /** Part des questions « distractrices » dans un bloc. */
  distractorShare: 0.3,
} as const;

/** Une suite de questions aux réponses homogènes : même famille, même présentation. */
export interface QuestionBlock {
  kind: 'review' | 'duel';
  /** « int:asc », « chd:block ». */
  context: string;
  family: FamilyId;
  presentation: Presentation;
  /** Réponses proposées, dans l'ordre des boutons. */
  choices: string[];
  /** Éléments à réviser (révision) ou les deux du duel. */
  focus: string[];
  /** Éléments joués, dans l'ordre. */
  plan: string[];
  generation: Generation;
}

/**
 * Une suite de mesures de dictée (§12.7) : même présentation, mêmes cellules proposées.
 * Les compteurs portent sur les temps ; la dernière mesure est complétée.
 */
export interface RhythmBlock {
  kind: 'review' | 'duel';
  /** « rhy:click », « rh6:count ». */
  context: string;
  family: RhythmFamily;
  presentation: RhythmPresentation;
  /** Cellules proposées, dans l'ordre du parcours. */
  choices: RhythmCell[];
  /** Cellules à réviser (révision) ou les deux du duel. */
  focus: RhythmCell[];
  /** Cellules de chaque mesure, dans l'ordre (l'ordre des temps peut changer à l'écoute). */
  bars: RhythmCell[][];
}

/** Un bloc de la séance du jour : des questions ou des mesures. */
export type SessionBlock = QuestionBlock | RhythmBlock;

export function isRhythmBlock(block: SessionBlock): block is RhythmBlock {
  return isRhythmFamily(block.family);
}

/** Nombre de questions d'un bloc, ou de mesures pour le rythme. */
export function blockLength(block: SessionBlock): number {
  return isRhythmBlock(block) ? block.bars.length : block.plan.length;
}

export interface ReviewPlan {
  blocks: SessionBlock[];
  /** Compétences dues dans cette séance. */
  dueIds: string[];
  /** Compétences dues reportées à une prochaine séance (retard étalé). */
  postponed: number;
}

/** Registre et tempo d'un contexte : ceux de ses étapes. */
function generationOf(family: FamilyId, presentation: Presentation): Generation {
  const step = STEPS.find((s) => s.family === family && s.presentation === presentation);
  return step?.generation ?? { range: FAMILIES[family].defaultRange, tempo: 'normal' };
}

/** Nombre de distractrices pour `focusQuestions` questions sur les compétences dues. */
export function distractorCount(focusQuestions: number): number {
  const share = REVIEW.distractorShare;
  return Math.round((focusQuestions * share) / (1 - share));
}

/** Compétence qu'une séance sait poser : une famille de questions ou une cellule rythmique. */
function practicable(id: string): boolean {
  return parseCompetence(id) !== null || parseRhythmCompetence(id) !== null;
}

/**
 * Cartes qu'une séance de révision sait poser. Les autres (celles d'une version plus
 * récente de l'appli, reçues par synchronisation) attendent la mise à jour.
 */
export function practicableReviews(
  reviews: ReadonlyMap<string, ReviewState>,
): Map<string, ReviewState> {
  return new Map([...reviews].filter(([id]) => practicable(id)));
}

/** Révisions d'une mesure et d'une présentation de rythme, en mesures (§12.7). */
function rhythmReviewBlock(
  family: RhythmFamily,
  presentation: RhythmPresentation,
  focus: readonly RhythmCell[],
  acquired: readonly RhythmCell[],
  random: Random,
  boost?: ReadonlyMap<string, number>,
): RhythmBlock {
  const counts = new Map<RhythmCell, number>();
  for (const cell of focus) counts.set(cell, ANSWERS_PER_REVIEW);
  const others = acquired.filter((cell) => !focus.includes(cell));
  if (others.length > 0) {
    const distractors = new Map<RhythmCell, number>();
    const total = distractorCount(focus.length * ANSWERS_PER_REVIEW);
    const boosted = others.filter((cell) => (boost?.get(cell) ?? 0) > 0);
    const bonus = Math.min(boosted.length, Math.ceil(total / 2));
    spread(distractors, boosted.slice(0, bonus), bonus, random);
    spread(distractors, others, total - bonus, random);
    for (const [cell, count] of distractors) counts.set(cell, count);
  }
  // La dernière mesure se complète avec des cellules acquises (§12.7).
  padToBars(counts, others.length > 0 ? others : focus, random);
  return {
    kind: 'review',
    context: `${family}:${presentation}`,
    family,
    presentation,
    choices: playableChoices([...acquired, ...counts.keys()]),
    focus: sortCells(focus),
    bars: planBars(counts, random),
  };
}

/**
 * Plan d'une séance de révision (§8.4) :
 * 1. les compétences dues, fragiles d'abord puis les plus menacées, 8 au plus ;
 * 2. regroupées par contexte de réponse ;
 * 3. 3 questions chacune, mêlées à ≈ 30 % de distractrices sur les autres compétences
 *    acquises du contexte (les plus confondues un peu plus souvent) ;
 * 4. réponses proposées : toutes les compétences acquises du contexte.
 */
export function planReview(
  reviews: ReadonlyMap<string, ReviewState>,
  at: number,
  random: Random,
  options: { maxDue?: number; boost?: (context: string) => ReadonlyMap<string, number> } = {},
): ReviewPlan {
  const { maxDue = REVIEW.maxDue, boost } = options;
  const due = dueReviews(practicableReviews(reviews), at);
  const selected = due.slice(0, maxDue);

  // Compétences acquises, par contexte : famille et présentation.
  const acquired = new Map<string, string[]>();
  for (const id of reviews.keys()) {
    const parsed = parseCompetence(id);
    if (!parsed) continue;
    const context = `${parsed.family}:${parsed.presentation}`;
    acquired.set(context, [...(acquired.get(context) ?? []), parsed.item]);
  }

  const blocks: SessionBlock[] = [];
  for (const family of FAMILY_IDS) {
    for (const presentation of FAMILIES[family].presentations) {
      const context = `${family}:${presentation}`;
      const items = acquired.get(context) ?? [];
      const focus = selected
        .map((s) => parseCompetence(s.competenceId))
        .filter((parsed) => parsed && `${parsed.family}:${parsed.presentation}` === context)
        .map((parsed) => parsed!.item);
      if (focus.length === 0) continue;
      const counts = new Map<string, number>();
      for (const item of focus) counts.set(item, ANSWERS_PER_REVIEW);

      const others = items.filter((item) => !focus.includes(item));
      if (others.length > 0) {
        const extra = boost?.(context);
        // Distractrices réparties équitablement, puis une de plus par confusion active.
        const distractors = new Map<string, number>();
        const total = distractorCount(focus.length * ANSWERS_PER_REVIEW);
        const answerOf = FAMILIES[family].answerOf;
        const boosted = others.filter((item) => (extra?.get(answerOf(item)) ?? 0) > 0);
        const bonus = Math.min(boosted.length, Math.ceil(total / 2));
        spread(distractors, boosted.slice(0, bonus), bonus, random);
        spread(distractors, others, total - bonus, random);
        for (const [item, count] of distractors) counts.set(item, count);
      }
      blocks.push({
        kind: 'review',
        context,
        family,
        presentation,
        choices: answersFor(family, items),
        focus: sortItems(family, focus),
        plan: arrange(counts, random, 2),
        generation: generationOf(family, presentation),
      });
    }
  }

  // Cellules rythmiques : une révision en mesures par mesure (4/4, 6/8) et présentation.
  for (const family of RHYTHM_FAMILIES) {
    for (const presentation of RHYTHM_PRESENTATIONS) {
      const inContext = (id: string) => {
        const parsed = parseRhythmCompetence(id);
        return parsed?.family === family && parsed.presentation === presentation;
      };
      const cellOf = (id: string) => parseRhythmCompetence(id)?.cell as RhythmCell;
      const focus = selected
        .map((s) => s.competenceId)
        .filter(inContext)
        .map(cellOf);
      if (focus.length === 0) continue;
      const owned = [...reviews.keys()].filter(inContext).map(cellOf);
      const context = `${family}:${presentation}`;
      blocks.push(rhythmReviewBlock(family, presentation, focus, owned, random, boost?.(context)));
    }
  }
  return {
    blocks,
    dueIds: selected.map((s) => s.competenceId),
    postponed: due.length - selected.length,
  };
}

/** Éléments dans l'ordre des boutons de leurs réponses. */
function sortItems(family: FamilyId, items: readonly string[]): string[] {
  const def = FAMILIES[family];
  const rank = (item: string) => def.answerOrder.indexOf(def.answerOf(item));
  return [...items].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/**
 * Temps d'un duel de rythme : les 10 réponses d'un duel, complétées en mesures entières
 * (3 mesures de 4/4, 6 de 6/8).
 */
export const RHYTHM_DUEL_BEATS = 12;
/** Avec la noire en plus : 16 temps, dont la moitié sur les deux cellules. */
export const RHYTHM_HELPED_DUEL_BEATS = 16;

/**
 * Duel de rythme (§12.7) : des mesures faites des deux cellules seulement, la noire (la
 * noire pointée en 6/8) en plus quand elles ne suffisent pas à faire une mesure jouable.
 */
function planRhythmDuel(
  duel: Duel,
  family: RhythmFamily,
  presentation: RhythmPresentation,
  random: Random,
): RhythmBlock {
  const pair = sortCells(duel.pair);
  const choices = playableChoices(pair);
  const counts = new Map<RhythmCell, number>();
  if (choices.length === pair.length) {
    spread(counts, pair, RHYTHM_DUEL_BEATS, random);
  } else {
    // Une noire sur deux temps porte les cellules du duel.
    spread(counts, pair, RHYTHM_HELPED_DUEL_BEATS / 2, random);
    counts.set(METERS[family].pulse, RHYTHM_HELPED_DUEL_BEATS / 2);
  }
  return {
    kind: 'duel',
    context: duel.context,
    family,
    presentation,
    choices,
    focus: pair,
    bars: planBars(counts, random),
  };
}

/**
 * Plan d'un duel (§8.6) : 10 questions, 5 sur chaque élément. Seulement pour les
 * familles où l'élément joué est la réponse (intervalles, accords, cellules).
 */
export function planDuel(duel: Duel, random: Random): SessionBlock {
  const [prefix = '', rhythm] = duel.context.split(':');
  if (isRhythmFamily(prefix) && RHYTHM_PRESENTATIONS.includes(rhythm as RhythmPresentation)) {
    return planRhythmDuel(duel, prefix, rhythm as RhythmPresentation, random);
  }
  const [family, presentation] = duel.context.split(':') as [FamilyId, Presentation];
  if (family === 'inv' || !FAMILIES[family]) {
    throw new Error(`Duel non pris en charge : ${duel.context}`);
  }
  const pair = sortAnswers(family, duel.pair);
  const counts = new Map<string, number>();
  spread(counts, pair, DUEL_LENGTH, random);
  return {
    kind: 'duel',
    context: duel.context,
    family,
    presentation,
    choices: pair,
    focus: pair,
    plan: arrange(counts, random),
    generation: generationOf(family, presentation),
  };
}

/** Question d'un bloc planifié. */
export function blockQuestion(
  block: QuestionBlock,
  item: string,
  random: Random,
  previousAnchor: number | null,
): Question {
  return createQuestion(block.family, {
    item,
    presentation: block.presentation,
    choices: block.choices,
    range: block.generation.range,
    tempo: block.generation.tempo,
    previousAnchor,
    random,
  });
}

/** Mesure d'un bloc de rythme planifié, au tempo modéré, sur une autre note que la précédente. */
export function blockBar(
  block: RhythmBlock,
  index: number,
  random: Random,
  previous: { cells: readonly RhythmCell[]; midi: number } | null,
): RhythmBar {
  const cells = block.bars[index];
  if (!cells) throw new Error(`Mesure ${index} absente du bloc ${block.context}`);
  return createRhythmBar({
    cells,
    choices: block.choices,
    presentation: block.presentation,
    tempo: 'normal',
    random,
    previous,
  });
}
