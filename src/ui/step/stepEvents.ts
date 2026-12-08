import type { StepPhase } from '../../core/curriculum';
import type { ProgressEvent } from '../../core/journal';

/** Événement à enregistrer, sans ce que l'écran ajoute lui-même (identifiant, date, étape). */
export type EventInput = ProgressEvent extends infer E
  ? E extends ProgressEvent
    ? Omit<E, 'id' | 'at' | 'stepId'>
    : never
  : never;

/** Dernière phase commencée dans l'étape, pour reprendre là où on s'était arrêté. */
export function lastPhase(
  events: readonly ProgressEvent[],
): { phase: StepPhase; at: number } | null {
  const started = events.filter((event) => event.type === 'phase_started');
  const last = started.at(-1);
  return last && last.type === 'phase_started' ? { phase: last.phase, at: last.at } : null;
}
