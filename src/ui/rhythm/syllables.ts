import { syllablesOf, type RhythmCell } from '../../core/rhythm/cells';

/** Syllabes Takadimi d'une cellule (§12.8) ; un tiret quand elle ne commence aucune note. */
export const cellSyllables = (cell: RhythmCell) => syllablesOf(cell).join(' ') || '—';
