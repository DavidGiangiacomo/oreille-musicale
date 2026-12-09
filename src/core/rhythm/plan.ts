// Suites de mesures planifiées (révision, duel, test, positionnement) : des temps
// comptés à l'avance, regroupés en mesures jouables (docs/DESIGN.md §12.7).
import { arrange } from '../session/plan';
import { pick, type Random } from '../random';
import { attackCount, BEATS_PER_BAR, canArrangeBar } from './bar';
import { sortCells, type BinaryCell } from './cells';
import { canPlayCells } from './series';

/**
 * Cellules proposées pour des cellules à faire entendre : la noire s'y ajoute quand
 * elles ne suffisent pas à faire une mesure jouable où chacune figure (tenue et
 * soupir, ou tenue-croche et croche-demi-soupir, par exemple).
 */
export function playableChoices(cells: Iterable<string>): BinaryCell[] {
  const sorted = sortCells(cells);
  const sample = Array.from({ length: BEATS_PER_BAR }, (_, i) => sorted[i % sorted.length]);
  const playable = canPlayCells(sorted) && canArrangeBar(sample as BinaryCell[]);
  return playable ? sorted : sortCells([...sorted, 'q']);
}

/** Complète un décompte de temps jusqu'à une mesure entière, avec les cellules de `fillers`. */
export function padToBars(
  counts: Map<BinaryCell, number>,
  fillers: readonly BinaryCell[],
  random: Random,
): void {
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const missing = (BEATS_PER_BAR - (total % BEATS_PER_BAR)) % BEATS_PER_BAR;
  for (let i = 0; i < missing; i++) {
    const cell = pick(random, fillers);
    counts.set(cell, (counts.get(cell) ?? 0) + 1);
  }
}

/**
 * Échange une cellule de la mesure `index` avec une cellule d'une autre mesure : de
 * préférence un échange qui la rend jouable sans défaire une mesure déjà réparée,
 * sinon un échange qui lui donne plus de notes attaquées. Faux si rien n'aide.
 */
function improveBar(bars: BinaryCell[][], index: number): boolean {
  const bar = bars[index] as BinaryCell[];
  const attacks = attackCount(bar);
  let fallback: (() => void) | null = null;
  for (let i = 0; i < bar.length; i++) {
    for (let other = 0; other < bars.length; other++) {
      if (other === index) continue;
      const target = bars[other] as BinaryCell[];
      for (let j = 0; j < target.length; j++) {
        const mine = bar[i] as BinaryCell;
        const theirs = target[j] as BinaryCell;
        if (mine === theirs) continue;
        bar[i] = theirs;
        target[j] = mine;
        // Les mesures précédentes sont déjà réparées : elles doivent le rester.
        const othersKept = other > index || canArrangeBar(target);
        if (othersKept && canArrangeBar(bar)) return true;
        if (othersKept && !fallback && attackCount(bar) > attacks) {
          fallback = () => {
            bar[i] = theirs;
            target[j] = mine;
          };
        }
        bar[i] = mine;
        target[j] = theirs;
      }
    }
  }
  if (!fallback) return false;
  (fallback as () => void)();
  return true;
}

/**
 * Regroupe des temps (en nombre multiple de 4) en mesures, dans l'ordre. Une mesure qui
 * ne peut pas se jouer (trop de silences, une tenue sans note à prolonger) échange des
 * cellules avec d'autres mesures ; si rien n'y fait, elle sera réarrangée à l'écoute
 * (§12.4).
 */
export function barsFromBeats(beats: readonly BinaryCell[]): BinaryCell[][] {
  if (beats.length % BEATS_PER_BAR !== 0) {
    throw new Error(`${beats.length} temps ne font pas des mesures entières`);
  }
  const bars: BinaryCell[][] = [];
  for (let i = 0; i < beats.length; i += BEATS_PER_BAR) {
    bars.push(beats.slice(i, i + BEATS_PER_BAR));
  }
  bars.forEach((bar, index) => {
    for (let round = 0; round < BEATS_PER_BAR && !canArrangeBar(bar); round++) {
      if (!improveBar(bars, index)) break;
    }
  });
  return bars;
}

/** Mesures d'une suite planifiée : temps mêlés (2 fois la même cellule d'affilée au plus), puis regroupés. */
export function planBars(counts: Map<BinaryCell, number>, random: Random): BinaryCell[][] {
  return barsFromBeats(arrange(counts, random, 2));
}
