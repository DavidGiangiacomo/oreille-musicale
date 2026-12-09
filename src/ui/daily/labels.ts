import {
  blockLength,
  isRhythmBlock,
  type RhythmBlock,
  type SessionBlock,
} from '../../core/session/review';
import { ANSWERS_PER_REVIEW } from '../../core/srs';
import { answerLabel, contextTitle, itemShort } from '../items';

/** « demain », « dans 8 jours ». */
export function inDays(days: number): string {
  if (days <= 0) return 'aujourd’hui';
  if (days === 1) return 'demain';
  return `dans ${days} jours`;
}

/** « 6M / 7m », « Pointée, double / Syncopette ». */
export function pairLabel(block: SessionBlock): string {
  return block.focus.map((answer) => answerLabel(block.family, answer).short).join(' / ');
}

/** « Révisions · Intervalles ascendants », « Duel · 6M / 7m ». */
export function blockTitle(block: SessionBlock): string {
  return block.kind === 'duel'
    ? `Duel · ${pairLabel(block)}`
    : `Révisions · ${contextTitle(block.family, block.presentation)}`;
}

/** Ce qu'une partie de rythme demande, en une phrase (§12.7). */
function rhythmDescription(block: RhythmBlock): string {
  const bars = `${block.bars.length} mesures`;
  if (block.kind === 'duel') {
    const pulse = block.family === 'rh6' ? 'noires pointées' : 'noires';
    const helped = block.choices.length > block.focus.length ? `, avec des ${pulse}` : '';
    return `Deux cellules seulement${helped}, ${bars}. En cas d’erreur, écoute la bonne mesure et la tienne pour comparer.`;
  }
  const count = block.focus.length;
  const items = block.focus.map((cell) => itemShort(block.family, cell)).join(', ');
  const others = block.bars.flat().some((cell) => !block.focus.includes(cell));
  const mixed = others ? ', mêlées à d’autres' : '';
  return `${count} cellule${count > 1 ? 's' : ''} à réviser (${items})${mixed} : ${bars}, à écrire temps par temps.`;
}

/** Ce que la séance demande, en une phrase. */
export function blockDescription(block: SessionBlock): string {
  if (isRhythmBlock(block)) return rhythmDescription(block);
  if (block.kind === 'duel') {
    const what = {
      int: 'intervalles',
      chd: 'accords',
      inv: 'accords',
      scl: 'gammes',
      mod: 'modes',
    }[block.family];
    return `Deux réponses seulement, ${block.plan.length} questions. Après chaque réponse, les deux ${what} sont rejoués pour comparer.`;
  }
  const count = block.focus.length;
  const items = block.focus.map((item) => itemShort(block.family, item)).join(', ');
  const mixed = blockLength(block) > count * ANSWERS_PER_REVIEW ? ', mêlés à quelques autres' : '';
  const noun = {
    int: 'intervalle',
    chd: 'accord',
    inv: 'renversement',
    scl: 'gamme',
    mod: 'mode',
  }[block.family];
  return `${count} ${noun}${count > 1 ? 's' : ''} à réviser (${items})${mixed} : ${block.plan.length} questions.`;
}

export function minutes(ms: number): number {
  return Math.floor(ms / 60_000);
}
