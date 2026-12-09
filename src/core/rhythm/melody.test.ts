import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createRandom } from '../random';
import { midiOf, SCALES, semitonesOf } from '../theory';
import { attackCount } from './bar';
import { BINARY_CELLS, TERNARY_CELLS, type RhythmCell } from './cells';
import {
  followMelody,
  MELODY_CONJUNCT_SHARE,
  MELODY_TONICS,
  melodyDegrees,
  rhythmMelody,
  rhythmMelodyIssues,
} from './melody';

describe('rhythmMelodyIssues', () => {
  it('accepte une mélodie de la tonique à la tonique, surtout par degrés conjoints', () => {
    expect(rhythmMelodyIssues([0])).toEqual([]);
    expect(rhythmMelodyIssues([0, 0])).toEqual([]);
    expect(rhythmMelodyIssues([0, 1, 2, 1, 0])).toEqual([]);
    expect(rhythmMelodyIssues([0, 2, 3, 4, 5, 6, 7])).toEqual([]);
    expect(rhythmMelodyIssues([0, -1, -2, -3, -2, -1, 0])).toEqual([]);
  });

  it('relève chaque écart', () => {
    expect(rhythmMelodyIssues([])).toContain('longueur');
    expect(rhythmMelodyIssues([1, 0])).toContain('début');
    expect(rhythmMelodyIssues([0, 1, 2])).toContain('fin');
    expect(rhythmMelodyIssues([0, 5, 4, 3, 2, 1, 0])).toContain('saut');
    expect(rhythmMelodyIssues([0, 0, 0, 1, 0])).toContain('répétition');
    expect(rhythmMelodyIssues([0, 2, 4, 2, 0])).toContain('degrés conjoints');
    expect(rhythmMelodyIssues([0, -2, -4, -2, 0])).toContain('registre');
    expect(rhythmMelodyIssues([0, 1, 8, 7])).toContain('registre');
  });
});

describe('melodyDegrees', () => {
  it('respecte toutes les règles, quelle que soit la longueur', () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer({ min: 1, max: 24 }), (seed, length) => {
        const degrees = melodyDegrees(length, createRandom(seed));
        expect(degrees).toHaveLength(length);
        expect(rhythmMelodyIssues(degrees)).toEqual([]);
      }),
      { numRuns: 500 },
    );
  });

  it('fait bouger les hauteurs : surtout des degrés conjoints, peu de notes répétées', () => {
    const random = createRandom(7);
    let moves = 0;
    let conjunct = 0;
    let repeated = 0;
    for (let i = 0; i < 200; i++) {
      const degrees = melodyDegrees(12, random);
      for (let j = 1; j < degrees.length; j++) {
        const move = Math.abs((degrees[j] as number) - (degrees[j - 1] as number));
        moves += 1;
        if (move === 1) conjunct += 1;
        if (move === 0) repeated += 1;
      }
    }
    expect(conjunct / moves).toBeGreaterThan(MELODY_CONJUNCT_SHARE);
    expect(repeated / moves).toBeLessThan(0.15);
  });
});

describe('rhythmMelody', () => {
  it('joue les degrés de la gamme tirée, sur une tonique de C4 à G4 autre que la précédente', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.integer({ min: 1, max: 16 }),
        fc.option(fc.integer({ min: MELODY_TONICS.low, max: MELODY_TONICS.high }), { nil: null }),
        (seed, attacks, previous) => {
          const melody = rhythmMelody(attacks, createRandom(seed), previous);
          expect(melody.tonicMidi).toBeGreaterThanOrEqual(MELODY_TONICS.low);
          expect(melody.tonicMidi).toBeLessThanOrEqual(MELODY_TONICS.high);
          expect(melody.tonicMidi).not.toBe(previous);
          expect(midiOf(melody.tonic)).toBe(melody.tonicMidi);
          expect(melody.pitches).toHaveLength(attacks);
          // Degrés -3 à 7 : les trois derniers de la gamme une octave plus bas, la gamme, l'octave.
          const scale = SCALES[melody.scale].intervals.map(semitonesOf);
          const semitones = [...scale.slice(4).map((st) => st - 12), ...scale, 12];
          melody.pitches.forEach((pitch, i) => {
            expect(pitch - melody.tonicMidi).toBe(semitones[(melody.degrees[i] as number) + 3]);
          });
          expect(melody.pitches[0]).toBe(melody.tonicMidi);
          expect((melody.pitches.at(-1) as number) % 12).toBe(melody.tonicMidi % 12);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('tire des gammes majeures et mineures', () => {
    const random = createRandom(3);
    const scales = new Set(Array.from({ length: 40 }, () => rhythmMelody(4, random).scale));
    expect(scales).toEqual(new Set(['major', 'natmin']));
  });
});

describe('followMelody', () => {
  it('donne à chaque attaque la note de la mélodie qui sonne à ce moment', () => {
    // Bonne mesure : noire (60), deux croches (62, 64), noire (65), noire (67).
    const pitches = [60, 62, 64, 65, 67];
    expect(followMelody(['q', 'ee', 'q', 'q'], pitches, ['q', 'ee', 'q', 'q'])).toEqual(pitches);
    // Réponse : deux croches au premier temps (la seconde tient encore le 60),
    // un soupir, puis 4 doubles croches au dernier temps.
    expect(followMelody(['q', 'ee', 'q', 'q'], pitches, ['ee', 'r', 'q', 'ssss'])).toEqual([
      60, 60, 65, 67, 67, 67, 67,
    ]);
    // Une réponse qui commence avant la première note prend la première note.
    expect(followMelody(['r', 'q', 'q', 'q'], [62, 64, 60], ['q', 'q', 'q', 'q'])).toEqual([
      62, 62, 64, 60,
    ]);
  });

  it('rend une hauteur par attaque, prise dans la mélodie', () => {
    const bars = (cells: readonly RhythmCell[]) =>
      fc.array(fc.constantFrom(...cells), { minLength: 4, maxLength: 4 });
    const pair = (cells: readonly RhythmCell[]) =>
      fc.tuple(
        bars(cells).filter((bar) => attackCount(bar) > 0),
        bars(cells),
      );
    fc.assert(
      fc.property(fc.oneof(pair(BINARY_CELLS), pair(TERNARY_CELLS)), ([source, other]) => {
        const count = attackCount(source);
        const pitches = Array.from({ length: count }, (_, i) => 60 + i);
        const followed = followMelody(source, pitches, other);
        expect(followed).toHaveLength(attackCount(other));
        expect(followed.every((pitch) => pitches.includes(pitch))).toBe(true);
        // Les hauteurs suivent l'ordre de la mélodie.
        expect([...followed].sort((a, b) => a - b)).toEqual(followed);
      }),
    );
    expect(() => followMelody(['q', 'q', 'q', 'q'], [60, 62], ['q', 'q', 'q', 'q'])).toThrow();
  });
});
