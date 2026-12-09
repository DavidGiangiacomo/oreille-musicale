// Séance du jour (docs/DESIGN.md §8.7) : révisions dues, duels en attente, puis
// l'étape d'un parcours actif. L'appli décide quoi travailler.
import type { StepDef } from '../curriculum';
import type { Attempt } from '../journal';
import { activeConfusions, confusionBoost, pendingDuels } from '../progress/confusion';
import { currentStep, type StepState } from '../progress/projection';
import type { Random } from '../random';
import type { ReviewState } from '../srs';
import { isRhythmFamily } from '../rhythm/meter';
import {
  blockLength,
  isRhythmBlock,
  planDuel,
  planReview,
  type ReviewPlan,
  type SessionBlock,
} from './review';

export const DAILY = {
  /** Duels par séance au plus. */
  maxDuels: 2,
  /** Durée moyenne d'une question, écoute et feedback compris (s). */
  reviewQuestionSeconds: 9,
  /** Un duel prend plus de temps : écoute comparée après chaque réponse. */
  duelQuestionSeconds: 14,
  /** Une mesure de dictée : décompte, écoute et feedback (s)… */
  rhythmBarSeconds: 9,
  /** … plus l'écriture de chaque temps : 25 s pour une mesure de 4/4, 17 s en 6/8. */
  rhythmBeatSeconds: 4,
} as const;

export interface DailyPlan {
  review: ReviewPlan;
  duels: SessionBlock[];
  /** Blocs de questions ou de mesures, dans l'ordre : révisions puis duels. */
  blocks: SessionBlock[];
  /** Étape à travailler ensuite, ou null si tout est validé. */
  step: StepDef | null;
  /** Durée estimée des révisions et des duels, en minutes. */
  estimatedMinutes: number;
}

export interface DailyInput {
  reviews: ReadonlyMap<string, ReviewState>;
  /** Réponses récentes (60 jours au moins), pour les confusions. */
  attempts: readonly Attempt[];
  /** Étapes des parcours actifs. */
  steps: readonly StepDef[];
  stepStates: ReadonlyMap<string, StepState>;
  at: number;
  random: Random;
}

export function planDailySession(input: DailyInput): DailyPlan {
  const { reviews, attempts, steps, stepStates, at, random } = input;
  const confusions = activeConfusions(attempts, at);
  const review = planReview(reviews, at, random, {
    boost: (context) => confusionBoost(confusions, context),
  });
  const duels = pendingDuels(attempts, reviews, at)
    .slice(0, DAILY.maxDuels)
    .map((duel) => planDuel(duel, random));
  const blocks = [...review.blocks, ...duels];
  const seconds = blocks.reduce((sum, block) => sum + blockSeconds(block), 0);
  return {
    review,
    duels,
    blocks,
    step: dailyStep(steps, stepStates),
    estimatedMinutes: Math.ceil(seconds / 60),
  };
}

function blockSeconds(block: SessionBlock): number {
  if (isRhythmBlock(block)) {
    const beats = block.bars.reduce((sum, bar) => sum + bar.length, 0);
    return block.bars.length * DAILY.rhythmBarSeconds + beats * DAILY.rhythmBeatSeconds;
  }
  const unit = block.kind === 'duel' ? DAILY.duelQuestionSeconds : DAILY.reviewQuestionSeconds;
  return blockLength(block) * unit;
}

/**
 * Étape de la séance du jour (§8.7). Les parcours de rythme alternent avec les autres
 * (§12.7) : l'étape vient du groupe travaillé le moins récemment, les autres parcours
 * d'abord à égalité.
 */
export function dailyStep(
  steps: readonly StepDef[],
  states: ReadonlyMap<string, StepState>,
): StepDef | null {
  const rhythm = steps.filter((step) => isRhythmFamily(step.family));
  const others = steps.filter((step) => !isRhythmFamily(step.family));
  const fromOthers = currentStep(others, states);
  const fromRhythm = currentStep(rhythm, states);
  if (!fromOthers || !fromRhythm) return fromOthers ?? fromRhythm;
  const lastActivity = (group: readonly StepDef[]) =>
    Math.max(0, ...group.map((step) => states.get(step.id)?.lastActivityAt ?? 0));
  return lastActivity(rhythm) < lastActivity(others) ? fromRhythm : fromOthers;
}
