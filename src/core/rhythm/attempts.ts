// Réponses du journal pour une mesure de dictée rythmique (docs/DESIGN.md §12.7) :
// une par temps, chacune pour la compétence de la cellule jouée.
import type { InstrumentId } from '../exercise/rendition';
import type { Activity, Attempt } from '../journal';
import type { BarResult, RhythmBar } from './bar';

export interface BarAttemptContext {
  /** Un identifiant par temps, et un pour la mesure. */
  newId: () => string;
  sessionId: string;
  at: number;
  instrument: InstrumentId;
  /** Activité : entraînement libre par défaut. */
  activity?: Activity;
  stepId?: string;
}

/**
 * Une réponse par temps. Le temps de réponse de la mesure est réparti entre ses
 * temps ; réécoutes et aides valent pour chacun.
 */
export function attemptsFromBar(
  bar: RhythmBar,
  result: BarResult,
  context: BarAttemptContext,
): Attempt[] {
  const questionId = context.newId();
  const perBeat = Math.round(result.responseTimeMs / bar.cells.length);
  return bar.cells.map((_, beat) => ({
    id: context.newId(),
    sessionId: context.sessionId,
    at: context.at,
    activity: context.activity ?? 'free',
    ...(context.stepId === undefined ? {} : { stepId: context.stepId }),
    competenceId: bar.competenceIds[beat] as string,
    questionId,
    beat,
    rendition: {
      midi: [bar.midi],
      spelling: [bar.note],
      presentation: bar.presentation,
      instrument: context.instrument,
      tempo: bar.tempo,
      bpm: bar.bpm,
      meter: bar.meter,
      cells: [...bar.cells],
    },
    choices: [...bar.choices],
    answer: { type: 'choice', value: result.answers[beat] as string },
    correct: result.correct[beat] === true,
    responseTimeMs: perBeat,
    replays: result.replays,
    helpUsed: result.helpUsed,
  }));
}
