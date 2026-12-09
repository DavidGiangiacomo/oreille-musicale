// Suites de mesures planifiées (révision, duel, test, positionnement) : des temps
// comptés à l'avance, regroupés en mesures jouables (docs/DESIGN.md §12.7).
import { arrange } from '../session/plan';
import { pick, type Random } from '../random';
import { attackCount, canArrangeBar, meterFor, splitBars } from './bar';
import { sortCells, type RhythmCell } from './cells';
import { meterOfCells, type TimeSignature } from './meter';
import { canPlayCells } from './series';

/**
 * Cellules proposées pour des cellules à faire entendre : la noire (la noire pointée
 * en 6/8) s'y ajoute quand l'une d'elles ne trouve, parmi les autres, aucune voisine
 * avec qui faire une mesure jouable (tenue et soupir, ou tenue-croche et
 * croche-demi-soupir, par exemple).
 */
export function playableChoices(cells: Iterable<string>): RhythmCell[] {
  const sorted = sortCells(cells);
  const { beatsPerBar, pulse } = meterOfCells(sorted);
  // La cellule et une voisine, en alternance sur toute la mesure.
  const fits = (cell: RhythmCell) =>
    sorted.some((other) =>
      canArrangeBar(Array.from({ length: beatsPerBar }, (_, i) => (i % 2 === 0 ? cell : other))),
    );
  const playable = canPlayCells(sorted) && sorted.every(fits);
  return playable ? sorted : sortCells([...sorted, pulse]);
}

/** Complète un décompte de temps jusqu'à une mesure entière, avec les cellules de `fillers`. */
export function padToBars(
  counts: Map<RhythmCell, number>,
  fillers: readonly RhythmCell[],
  random: Random,
): void {
  const { beatsPerBar } = meterOfCells(fillers);
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const missing = (beatsPerBar - (total % beatsPerBar)) % beatsPerBar;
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
function improveBar(bars: RhythmCell[][], index: number, signature: TimeSignature): boolean {
  const bar = bars[index] as RhythmCell[];
  const attacks = attackCount(bar);
  let fallback: (() => void) | null = null;
  for (let i = 0; i < bar.length; i++) {
    for (let other = 0; other < bars.length; other++) {
      if (other === index) continue;
      const target = bars[other] as RhythmCell[];
      for (let j = 0; j < target.length; j++) {
        const mine = bar[i] as RhythmCell;
        const theirs = target[j] as RhythmCell;
        if (mine === theirs) continue;
        bar[i] = theirs;
        target[j] = mine;
        // Les mesures précédentes sont déjà réparées : elles doivent le rester.
        const othersKept = other > index || canArrangeBar(target, signature);
        if (othersKept && canArrangeBar(bar, signature)) return true;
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
 * Regroupe des temps (autant que de mesures entières) en mesures, dans l'ordre, dans la
 * mesure de la grille de leur parcours ou celle donnée. Une mesure qui ne peut pas se
 * jouer (trop de silences, une tenue sans note à prolonger) échange des cellules avec
 * d'autres mesures ; si rien n'y fait, elle sera réarrangée à l'écoute (§12.4).
 */
export function barsFromBeats(
  beats: readonly RhythmCell[],
  signature?: TimeSignature,
): RhythmCell[][] {
  const meter = meterFor(beats, signature);
  const { beatsPerBar } = meter;
  if (beats.length % beatsPerBar !== 0) {
    throw new Error(`${beats.length} temps ne font pas des mesures entières en ${meter.signature}`);
  }
  const bars = splitBars(beats, beatsPerBar);
  bars.forEach((bar, index) => {
    for (let round = 0; round < beatsPerBar && !canArrangeBar(bar, meter.signature); round++) {
      if (!improveBar(bars, index, meter.signature)) break;
    }
  });
  return bars;
}

/** Mesures d'une suite planifiée : temps mêlés (2 fois la même cellule d'affilée au plus), puis regroupés. */
export function planBars(counts: Map<RhythmCell, number>, random: Random): RhythmCell[][] {
  return barsFromBeats(arrange(counts, random, 2));
}
