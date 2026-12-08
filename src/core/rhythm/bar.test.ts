import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { NoteEvent, RhythmPresentation, Tempo } from '../exercise/rendition';
import { createRandom } from '../random';
import { midiOf } from '../theory';
import { BINARY_CELLS, slotsOf, startsWithAttack, type BinaryCell } from './cells';
import {
  arrangeBar,
  barEvents,
  BPM_RANGES,
  createRhythmBar,
  evaluateBar,
  isPlayableBar,
  RHYTHM_NOTES,
  SOUNDING_SHARE,
} from './bar';

const notes = (events: readonly NoteEvent[]) => events.filter((e) => e.instrument !== 'click');
const clicks = (events: readonly NoteEvent[]) => events.filter((e) => e.instrument === 'click');
const round = (value: number) => Math.round(value * 1000) / 1000;

/** Cellules proposées (dont une qui commence par une attaque) et 4 cellules tirées parmi elles. */
const barInput = fc
  .subarray([...BINARY_CELLS], { minLength: 2 })
  .filter((choices) => choices.some(startsWithAttack))
  .chain((choices) =>
    fc.tuple(
      fc.constant(choices),
      fc.array(fc.constantFrom(...choices), { minLength: 4, maxLength: 4 }),
    ),
  );

describe('isPlayableBar', () => {
  it('refuse une tenue au premier temps ou après un silence, et moins de deux attaques', () => {
    expect(isPlayableBar(['q', 'ee', 'r', 'q'])).toBe(true);
    expect(isPlayableBar(['q', 't', 'te', 'q'])).toBe(true);
    expect(isPlayableBar(['t', 'q', 'q', 'q'])).toBe(false);
    expect(isPlayableBar(['q', 'r', 't', 'q'])).toBe(false);
    expect(isPlayableBar(['q', 'er', 'te', 'q'])).toBe(false);
    expect(isPlayableBar(['q', 'r', 'r', 'r'])).toBe(false);
    expect(isPlayableBar(['re', 'r', 'r', 'r'])).toBe(false);
    expect(isPlayableBar(['re', 're', 'r', 'r'])).toBe(true);
  });
});

describe('arrangeBar', () => {
  it('garde les cellules tirées quand un ordre jouable existe', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const cells: BinaryCell[] = ['t', 'q', 'r', 'ee'];
        const arranged = arrangeBar(cells, { random: createRandom(seed), choices: cells });
        expect(isPlayableBar(arranged)).toBe(true);
        expect([...arranged].sort()).toEqual([...cells].sort());
      }),
    );
  });

  it('ne reprend pas la mesure précédente quand c’est possible', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const previous: BinaryCell[] = ['q', 'q', 'q', 'q'];
        const arranged = arrangeBar(previous, {
          random: createRandom(seed),
          choices: ['q', 'ee'],
          previous,
        });
        expect(arranged).not.toEqual(previous);
        expect(arranged.filter((cell) => cell === 'ee')).toHaveLength(1);
      }),
    );
  });

  it('remplace une cellule quand aucun ordre ne convient', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const arranged = arrangeBar(['r', 'r', 'r', 'q'], {
          random: createRandom(seed),
          choices: ['q', 'r'],
        });
        expect(isPlayableBar(arranged)).toBe(true);
        expect(arranged.filter((cell) => cell === 'q')).toHaveLength(2);
      }),
    );
  });
});

describe('barEvents', () => {
  it('joue le décompte, puis chaque note coupée à 90 % de sa durée', () => {
    const { events, barStart, barEnd } = barEvents({
      cells: ['q', 'ee', 'r', 'des'],
      bpm: 60,
      midi: 67,
      presentation: 'count',
    });
    expect(barStart).toBe(4);
    expect(barEnd).toBe(8);
    expect(clicks(events).map((e) => e.start)).toEqual([0, 1, 2, 3]);
    expect(clicks(events).map((e) => e.midi)).toEqual([96, 89, 89, 89]);
    expect(notes(events).map((e) => [e.start, round(e.duration), e.midi])).toEqual([
      [4, 0.9, 67],
      [5, 0.45, 67],
      [5.5, 0.45, 67],
      [7, 0.675, 67],
      [7.75, 0.225, 67],
    ]);
  });

  it('ajoute un clic par temps avec le métronome', () => {
    const { events } = barEvents({
      cells: ['q', 'q', 'q', 'q'],
      bpm: 60,
      midi: 60,
      presentation: 'click',
    });
    expect(clicks(events).map((e) => e.start)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(clicks(events)[4]?.midi).toBe(96);
  });

  it('prolonge une note tenue sur les temps suivants', () => {
    const { events } = barEvents({
      cells: ['q', 't', 'te', 'ee'],
      bpm: 60,
      midi: 60,
      presentation: 'count',
    });
    expect(notes(events).map((e) => [e.start, round(e.duration)])).toEqual([
      [4, 2.25],
      [6.5, 0.45],
      [7, 0.45],
      [7.5, 0.45],
    ]);
  });

  it('fait d’une tenue sans note à prolonger un silence', () => {
    const { events } = barEvents({
      cells: ['t', 'q', 'r', 'te'],
      bpm: 60,
      midi: 60,
      presentation: 'count',
    });
    expect(notes(events).map((e) => e.start)).toEqual([5, 7.5]);
  });
});

describe('createRhythmBar', () => {
  it('produit une mesure jouable, dans les choix, au tempo et dans le registre prévus', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        barInput,
        fc.constantFrom<RhythmPresentation>('click', 'count'),
        fc.constantFrom<Tempo>('slow', 'normal', 'fast'),
        fc.option(fc.constantFrom(...RHYTHM_NOTES.map(midiOf)), { nil: null }),
        (seed, [choices, cells], presentation, tempo, previousMidi) => {
          const bar = createRhythmBar({
            cells,
            choices,
            presentation,
            tempo,
            random: createRandom(seed),
            previous:
              previousMidi === null ? null : { cells: ['q', 'q', 'q', 'q'], midi: previousMidi },
          });
          expect(bar.cells).toHaveLength(4);
          expect(isPlayableBar(bar.cells)).toBe(true);
          expect(bar.cells.every((cell) => bar.choices.includes(cell))).toBe(true);
          expect(bar.competenceIds).toEqual(bar.cells.map((cell) => `rhy:${cell}:${presentation}`));
          const [low, high] = BPM_RANGES[tempo];
          expect(bar.bpm).toBeGreaterThanOrEqual(low);
          expect(bar.bpm).toBeLessThanOrEqual(high);
          expect(bar.midi).toBe(midiOf(bar.note));
          expect(bar.midi).not.toBe(previousMidi);
          expect(bar.barStart).toBeCloseTo((4 * 60) / bar.bpm);

          const beat = 60 / bar.bpm;
          const played = notes(bar.events);
          const attacks = bar.cells.flatMap(slotsOf).filter((slot) => slot === 'attack').length;
          expect(played).toHaveLength(attacks);
          expect(clicks(bar.events)).toHaveLength(presentation === 'click' ? 8 : 4);
          played.forEach((event, i) => {
            expect(event.midi).toBe(bar.midi);
            expect(event.start).toBeGreaterThanOrEqual(bar.barStart - 1e-9);
            expect(event.start + event.duration / SOUNDING_SHARE).toBeLessThanOrEqual(
              bar.barStart + 4 * beat + 1e-9,
            );
            const next = played[i + 1];
            if (next) expect(event.start + event.duration).toBeLessThan(next.start);
          });
        },
      ),
      { numRuns: 300 },
    );
  });

  it('refuse une cellule hors des choix ou une mesure qui n’a pas 4 temps', () => {
    const base = {
      choices: ['q', 'ee'] as BinaryCell[],
      presentation: 'click' as const,
      tempo: 'normal' as const,
      random: createRandom(1),
    };
    expect(() => createRhythmBar({ ...base, cells: ['q', 'q', 'q', 'r'] })).toThrow();
    expect(() => createRhythmBar({ ...base, cells: ['q', 'q', 'q'] })).toThrow();
  });
});

describe('evaluateBar', () => {
  const bar = createRhythmBar({
    cells: ['q', 'ee', 'q', 'ee'],
    choices: ['q', 'ee', 'r'],
    presentation: 'click',
    tempo: 'normal',
    random: createRandom(3),
  });

  it('juge chaque temps à part', () => {
    const answers = bar.cells.map((cell, i) => (i === 2 ? 'r' : cell));
    const result = evaluateBar(bar, answers, {
      responseTimeMs: 4321.4,
      replays: 1,
      helpUsed: false,
    });
    expect(result.correct).toEqual([true, true, false, true]);
    expect(result.answers).toEqual(answers);
    expect(result.responseTimeMs).toBe(4321);
  });

  it('exige une réponse par temps, parmi les choix', () => {
    const metrics = { responseTimeMs: 0, replays: 0, helpUsed: false };
    expect(() => evaluateBar(bar, ['q', 'q', 'q'], metrics)).toThrow();
    expect(() => evaluateBar(bar, ['q', 'q', 'q', 'des'], metrics)).toThrow();
  });
});
