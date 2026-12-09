// Série de dictées rythmiques en entraînement libre (docs/DESIGN.md §12.4) : fonctions
// pures qui font avancer l'état d'une série, mesure après mesure.
import type { RhythmPresentation, Tempo } from '../exercise/rendition';
import { selectNextItem, type AskedItem } from '../exercise/selection';
import type { Random } from '../random';
import { sortCells, startsWithAttack, type RhythmCell } from './cells';
import { meterOfCell, meterOfCells } from './meter';
import {
  createRhythmBar,
  evaluateBar,
  type BarMetrics,
  type BarResult,
  type RhythmBar,
} from './bar';

export interface RhythmSeriesConfig {
  /** Cellules proposées (au moins deux, dont une qui commence par une attaque). */
  cells: RhythmCell[];
  presentation: RhythmPresentation;
  /** Nombre de mesures. */
  length: number;
  tempo: Tempo;
}

export const DEFAULT_RHYTHM_SERIES_LENGTH = 10;

export interface RhythmEntry {
  bar: RhythmBar;
  result: BarResult | null;
}

export interface RhythmSeriesState {
  config: RhythmSeriesConfig;
  entries: RhythmEntry[];
  status: 'asking' | 'feedback' | 'finished';
}

/**
 * Une série est possible avec au moins deux cellules d'une même mesure, dont une qui
 * commence par une attaque.
 */
export function canPlayCells(cells: readonly RhythmCell[]): boolean {
  const [first] = cells;
  if (first === undefined || new Set(cells).size < 2 || !cells.some(startsWithAttack)) return false;
  const meter = meterOfCell(first);
  return cells.every((cell) => meterOfCell(cell) === meter);
}

export function createRhythmSeriesConfig(
  cells: readonly RhythmCell[],
  presentation: RhythmPresentation,
  overrides: Partial<Pick<RhythmSeriesConfig, 'length' | 'tempo'>> = {},
): RhythmSeriesConfig {
  const sorted = sortCells(cells);
  if (!canPlayCells(sorted)) {
    throw new Error(
      'Une série demande deux cellules d’une même mesure, dont une qui commence par une attaque',
    );
  }
  const length = overrides.length ?? DEFAULT_RHYTHM_SERIES_LENGTH;
  if (!Number.isInteger(length) || length < 1) throw new Error(`Longueur invalide : ${length}`);
  return { cells: sorted, presentation, length, tempo: overrides.tempo ?? 'normal' };
}

/** Temps déjà entendus, dans l'ordre, avec leur réussite (null tant que sans réponse). */
export function beatHistory(entries: readonly RhythmEntry[]): AskedItem<RhythmCell>[] {
  return entries.flatMap(({ bar, result }) =>
    bar.cells.map((item, i) => ({ item, correct: result ? (result.correct[i] ?? null) : null })),
  );
}

/**
 * Cellules d'une nouvelle mesure, tirées temps par temps comme des questions (§7.5) :
 * les cellules souvent ratées ou pas entendues depuis longtemps reviennent plus.
 */
export function drawCells(
  cells: readonly RhythmCell[],
  history: readonly AskedItem<RhythmCell>[],
  random: Random,
): RhythmCell[] {
  const drawn: RhythmCell[] = [];
  const { beatsPerBar } = meterOfCells(cells);
  for (let i = 0; i < beatsPerBar; i++) {
    const known = [...history, ...drawn.map((item) => ({ item, correct: null }))];
    drawn.push(selectNextItem(cells, known, random));
  }
  return drawn;
}

function nextEntry(
  config: RhythmSeriesConfig,
  entries: readonly RhythmEntry[],
  random: Random,
): RhythmEntry {
  const previous = entries.at(-1)?.bar;
  const bar = createRhythmBar({
    cells: drawCells(config.cells, beatHistory(entries), random),
    choices: config.cells,
    presentation: config.presentation,
    tempo: config.tempo,
    random,
    previous: previous ? { cells: previous.cells, midi: previous.midi } : null,
  });
  return { bar, result: null };
}

export function startRhythmSeries(config: RhythmSeriesConfig, random: Random): RhythmSeriesState {
  return { config, entries: [nextEntry(config, [], random)], status: 'asking' };
}

export function currentRhythmEntry(state: RhythmSeriesState): RhythmEntry {
  const entry = state.entries.at(-1);
  if (!entry) throw new Error('Série vide');
  return entry;
}

/** Enregistre la réponse à la mesure en cours et passe au feedback. */
export function answerRhythm(
  state: RhythmSeriesState,
  answers: readonly RhythmCell[],
  metrics: BarMetrics,
): RhythmSeriesState {
  if (state.status !== 'asking') throw new Error('Aucune mesure en attente de réponse');
  const entry = currentRhythmEntry(state);
  const result = evaluateBar(entry.bar, answers, metrics);
  return {
    ...state,
    entries: [...state.entries.slice(0, -1), { ...entry, result }],
    status: 'feedback',
  };
}

/** Après le feedback : mesure suivante, ou fin de la série. */
export function advanceRhythm(state: RhythmSeriesState, random: Random): RhythmSeriesState {
  if (state.status !== 'feedback') throw new Error('Pas de feedback en cours');
  if (state.entries.length >= state.config.length) return { ...state, status: 'finished' };
  return {
    ...state,
    entries: [...state.entries, nextEntry(state.config, state.entries, random)],
    status: 'asking',
  };
}

export interface CellSummary {
  cell: RhythmCell;
  correct: number;
  total: number;
}

export interface RhythmSummary {
  /** Temps justes et temps entendus. */
  correctBeats: number;
  totalBeats: number;
  /** Mesures entièrement justes. */
  perfectBars: number;
  bars: number;
  /** Par cellule jouée, dans l'ordre du parcours ; seules les cellules entendues figurent. */
  byCell: CellSummary[];
}

export function rhythmSummary(state: RhythmSeriesState): RhythmSummary {
  const answered = state.entries.filter(
    (entry): entry is RhythmEntry & { result: BarResult } => entry.result !== null,
  );
  const beats = answered.flatMap(({ bar, result }) =>
    bar.cells.map((cell, i) => ({ cell, correct: result.correct[i] === true })),
  );
  return {
    correctBeats: beats.filter((beat) => beat.correct).length,
    totalBeats: beats.length,
    perfectBars: answered.filter(({ result }) => result.correct.every(Boolean)).length,
    bars: answered.length,
    byCell: state.config.cells
      .map((cell) => {
        const heard = beats.filter((beat) => beat.cell === cell);
        return {
          cell,
          correct: heard.filter((beat) => beat.correct).length,
          total: heard.length,
        };
      })
      .filter((summary) => summary.total > 0),
  };
}
