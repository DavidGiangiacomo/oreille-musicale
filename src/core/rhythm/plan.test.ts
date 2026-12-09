import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createRandom } from '../random';
import { canArrangeBar } from './bar';
import { BINARY_CELLS, TERNARY_CELLS, type RhythmCell } from './cells';
import { barsFromBeats, padToBars, playableChoices } from './plan';

const sorted = (cells: readonly string[]) => [...cells].sort();

describe('playableChoices', () => {
  it('ajoute la noire quand les cellules ne font pas une mesure jouable', () => {
    expect(playableChoices(['t', 'r'])).toEqual(['q', 'r', 't']);
    // Une tenue-croche ne peut suivre une croche-demi-soupir, qui finit sur un silence.
    expect(playableChoices(['te', 'er'])).toEqual(['q', 'er', 'te']);
    // Sans cellule qui commence par une note, une mesure à réarranger n'aurait pas de recours.
    expect(playableChoices(['te', 're'])).toEqual(['q', 're', 'te']);
    expect(playableChoices(['t', 'ee'])).toEqual(['ee', 't']);
    expect(playableChoices(['des', 'ess'])).toEqual(['ess', 'des']);
  });

  it('en 6/8, ajoute la noire pointée', () => {
    expect(playableChoices(['dr', 'dt'])).toEqual(['dq', 'dr', 'dt']);
    expect(playableChoices(['dt', 'eee'])).toEqual(['eee', 'dt']);
    expect(playableChoices(['dq', 'dt'])).toEqual(['dq', 'dt']);
    expect(playableChoices(['qe', 'dese'])).toEqual(['qe', 'dese']);
  });
});

describe('padToBars', () => {
  it('complète jusqu’à une mesure entière', () => {
    const counts = new Map<RhythmCell, number>([
      ['r', 3],
      ['ssss', 3],
      ['q', 3],
    ]);
    padToBars(counts, ['q', 'ee'], createRandom(1));
    expect([...counts.values()].reduce((a, b) => a + b, 0)).toBe(12);
    expect(counts.get('r')).toBe(3);
  });
});

describe('barsFromBeats', () => {
  it('garde les temps et rend chaque mesure jouable quand c’est possible', () => {
    const cell = fc.constantFrom(...BINARY_CELLS);
    fc.assert(
      fc.property(fc.array(cell, { minLength: 1, maxLength: 4 }), fc.integer(), (others, seed) => {
        // Moitié de noires : assez de notes pour que chaque mesure puisse se jouer.
        const random = createRandom(seed);
        const beats = others.flatMap((c) => [c, 'q', c, 'q'] as RhythmCell[]);
        const shuffled = [...beats].sort(() => random.next() - 0.5);
        const bars = barsFromBeats(shuffled);
        expect(sorted(bars.flat())).toEqual(sorted(beats));
        for (const bar of bars) {
          expect(bar).toHaveLength(4);
          expect(canArrangeBar(bar)).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('en 6/8, fait des mesures de deux temps, jouables', () => {
    const cell = fc.constantFrom(...TERNARY_CELLS);
    fc.assert(
      fc.property(fc.array(cell, { minLength: 1, maxLength: 6 }), fc.integer(), (others, seed) => {
        const random = createRandom(seed);
        const beats = others.flatMap((c) => [c, 'dq'] as RhythmCell[]);
        const shuffled = [...beats].sort(() => random.next() - 0.5);
        const bars = barsFromBeats(shuffled);
        expect(sorted(bars.flat())).toEqual(sorted(beats));
        for (const bar of bars) {
          expect(bar).toHaveLength(2);
          expect(canArrangeBar(bar)).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('refuse des temps qui ne font pas des mesures entières', () => {
    expect(() => barsFromBeats(['q', 'q', 'q'])).toThrow();
    expect(() => barsFromBeats(['dq', 'dq', 'dq'])).toThrow();
  });
});
