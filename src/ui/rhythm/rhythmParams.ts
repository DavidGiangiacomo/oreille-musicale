import type { RhythmPresentation, Tempo } from '../../core/exercise/rendition';
import { RHYTHM_PRESENTATIONS } from '../../core/rhythm/bar';
import { isRhythmCell, type RhythmCell } from '../../core/rhythm/cells';
import {
  canPlayCells,
  createRhythmSeriesConfig,
  DEFAULT_RHYTHM_SERIES_LENGTH,
  type RhythmSeriesConfig,
} from '../../core/rhythm/series';

export function isRhythmPresentation(value: string): value is RhythmPresentation {
  return (RHYTHM_PRESENTATIONS as readonly string[]).includes(value);
}

/** Adresse d'une série de dictées rythmiques : `/rythme?p=click&c=q,ee,r&n=10`. */
export function rhythmPath(
  presentation: RhythmPresentation,
  cells: readonly RhythmCell[],
  length: number = DEFAULT_RHYTHM_SERIES_LENGTH,
): string {
  const params = new URLSearchParams({ p: presentation, c: cells.join(','), n: String(length) });
  return `/rythme?${params.toString()}`;
}

/** Configuration lue dans l'adresse, ou null si elle est invalide. */
export function rhythmConfigFromParams(
  params: URLSearchParams,
  tempo: Tempo,
): RhythmSeriesConfig | null {
  const presentation = params.get('p') ?? '';
  if (!isRhythmPresentation(presentation)) return null;
  const cells = [...new Set((params.get('c') ?? '').split(','))].filter(isRhythmCell);
  if (!canPlayCells(cells)) return null;
  const length = Number(params.get('n') ?? DEFAULT_RHYTHM_SERIES_LENGTH);
  if (!Number.isInteger(length) || length < 1 || length > 100) return null;
  return createRhythmSeriesConfig(cells, presentation, { length, tempo });
}
