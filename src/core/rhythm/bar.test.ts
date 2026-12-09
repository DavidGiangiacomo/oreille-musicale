import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  TIMBRES,
  type NoteEvent,
  type RhythmPresentation,
  type Tempo,
} from '../exercise/rendition';
import { createRandom, pick } from '../random';
import { midiOf } from '../theory';
import { BINARY_CELLS, slotsOf, startsWithAttack, TERNARY_CELLS, type RhythmCell } from './cells';
import {
  arrangeBar,
  barEvents,
  createRhythmBar,
  evaluateBar,
  isPlayableBar,
  parseRhythmCompetence,
  rhythmCompetenceId,
  RHYTHM_NOTES,
  SOUNDING_SHARE,
} from './bar';
import { METERS, SIGNATURES } from './meter';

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

  it('juge chaque mesure à part, dans la mesure donnée (2/4, 3/4)', () => {
    expect(isPlayableBar(['q', 't', 'q'], '3/4')).toBe(true);
    expect(isPlayableBar(['q', 'r', 'r'], '3/4')).toBe(false);
    expect(isPlayableBar(['q', 't'], '2/4')).toBe(true);
    // Deux mesures de 2/4 : la seconde ne commence pas par une tenue.
    expect(isPlayableBar(['q', 'q', 't', 'q'], '2/4')).toBe(false);
    expect(isPlayableBar(['q', 'q', 't', 'q'])).toBe(true);
    // Deux mesures de 4/4 : deux notes attaquées dans chacune.
    expect(isPlayableBar(['q', 'q', 'q', 'q', 'q', 't', 't', 't'])).toBe(false);
    expect(() => isPlayableBar(['dq', 'eee'], '3/4')).toThrow();
  });

  it('en 6/8, une seule note attaquée suffit', () => {
    expect(isPlayableBar(['dq', 'dt'])).toBe(true);
    expect(isPlayableBar(['dq', 'dr'])).toBe(true);
    expect(isPlayableBar(['dr', 'dr'])).toBe(false);
    expect(isPlayableBar(['dr', 'dt'])).toBe(false);
    expect(isPlayableBar(['dt', 'eee'])).toBe(false);
    // Deux mesures : une attaque par mesure.
    expect(isPlayableBar(['dq', 'dt', 'dq', 'dr'])).toBe(true);
    expect(isPlayableBar(['dq', 'dt', 'dt', 'dr'])).toBe(false);
  });
});

describe('compétences de rythme', () => {
  it('portent la mesure de leur cellule', () => {
    expect(rhythmCompetenceId('des', 'click')).toBe('rhy:des:click');
    expect(rhythmCompetenceId('dese', 'count')).toBe('rh6:dese:count');
    expect(parseRhythmCompetence('rh6:dt:click')).toEqual({
      family: 'rh6',
      cell: 'dt',
      presentation: 'click',
    });
    expect(parseRhythmCompetence('rhy:dt:click')).toBeNull();
    expect(parseRhythmCompetence('rh6:t:click')).toBeNull();
    expect(parseRhythmCompetence('rh6:dq:melody')).toEqual({
      family: 'rh6',
      cell: 'dq',
      presentation: 'melody',
    });
    expect(parseRhythmCompetence('rh6:dq:tap')).toBeNull();
  });
});

describe('arrangeBar', () => {
  it('garde les cellules tirées quand un ordre jouable existe', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const cells: RhythmCell[] = ['t', 'q', 'r', 'ee'];
        const arranged = arrangeBar(cells, { random: createRandom(seed), choices: cells });
        expect(isPlayableBar(arranged)).toBe(true);
        expect([...arranged].sort()).toEqual([...cells].sort());
      }),
    );
  });

  it('ne reprend pas la mesure précédente quand c’est possible', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const previous: RhythmCell[] = ['q', 'q', 'q', 'q'];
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

  it('garde de préférence les cellules à garder', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const arranged = arrangeBar(['dr', 'dt'], {
          random: createRandom(seed),
          choices: ['dq', 'dr', 'dt'],
          previous: ['dq', 'dt'],
          keep: ['dt'],
        });
        expect(arranged).toEqual(['dq', 'dt']);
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

  it('en 6/8 : décompte de six croches accentuées sur 1 et 4, deux temps par mesure', () => {
    const { events, barStart, barEnd } = barEvents({
      cells: ['qe', 'dese'],
      bpm: 60,
      midi: 67,
      presentation: 'click',
    });
    expect(barStart).toBe(2);
    expect(barEnd).toBe(4);
    const countIn = clicks(events).filter((e) => e.start < barStart);
    expect(countIn.map((e) => round(e.start * 3))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(countIn.map((e) => e.midi)).toEqual([96, 89, 89, 96, 89, 89]);
    // Avec le métronome : un clic par temps, à la noire pointée.
    expect(
      clicks(events)
        .filter((e) => e.start >= barStart)
        .map((e) => e.start),
    ).toEqual([2, 3]);
    // Noire (2/3 de temps), croche ; croche pointée, double, croche.
    expect(notes(events).map((e) => [round(e.start), round(e.duration / SOUNDING_SHARE)])).toEqual([
      [2, 0.667],
      [2.667, 0.333],
      [3, 0.5],
      [3.5, 0.167],
      [3.667, 0.333],
    ]);
  });

  it('en 3/4 : décompte de trois temps, accent au premier de chaque mesure', () => {
    const { events, barStart } = barEvents({
      cells: ['q', 'q', 'q'],
      bpm: 60,
      midi: 60,
      presentation: 'click',
      signature: '3/4',
    });
    expect(barStart).toBe(3);
    expect(clicks(events).map((e) => [e.start, e.midi])).toEqual([
      [0, 96],
      [1, 89],
      [2, 89],
      [3, 96],
      [4, 89],
      [5, 89],
    ]);
  });

  it('en 2/4 : deux mesures de décompte, puis un accent toutes les deux noires', () => {
    const { events, barStart } = barEvents({
      cells: ['q', 'q', 'q', 'q'],
      bpm: 60,
      midi: 60,
      presentation: 'click',
      signature: '2/4',
      instrument: 'vibraphone',
    });
    expect(barStart).toBe(4);
    expect(
      clicks(events)
        .filter((e) => e.midi === 96)
        .map((e) => e.start),
    ).toEqual([0, 2, 4, 6]);
    expect(notes(events).every((e) => e.instrument === 'vibraphone')).toBe(true);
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

  it('donne à chaque attaque sa hauteur quand une mélodie porte le rythme', () => {
    const { events } = barEvents({
      cells: ['q', 't', 'ee', 'q'],
      bpm: 60,
      midi: 60,
      presentation: 'melody',
      pitches: [60, 62, 64],
    });
    expect(clicks(events)).toHaveLength(4);
    expect(notes(events).map((e) => [e.start, e.midi])).toEqual([
      [4, 60],
      [6, 62],
      [6.5, 64],
      [7, 60],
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
        fc.constantFrom<RhythmPresentation>('click', 'count', 'melody'),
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
          const [low, high] = METERS.rhy.bpmRanges[tempo];
          expect(bar.bpm).toBeGreaterThanOrEqual(low);
          expect(bar.bpm).toBeLessThanOrEqual(high);
          expect(bar.midi).toBe(midiOf(bar.note));
          expect(bar.midi).not.toBe(previousMidi);
          expect(bar.melody !== null).toBe(presentation === 'melody');
          expect(bar.barStart).toBeCloseTo((4 * 60) / bar.bpm);

          const beat = 60 / bar.bpm;
          const played = notes(bar.events);
          const attacks = bar.cells.flatMap(slotsOf).filter((slot) => slot === 'attack').length;
          expect(played).toHaveLength(attacks);
          expect(clicks(bar.events)).toHaveLength(presentation === 'click' ? 8 : 4);
          played.forEach((event, i) => {
            expect(event.midi).toBe(bar.melody?.pitches[i] ?? bar.midi);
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

  it('6/8 : deux temps, tempo à la noire pointée, compétences « rh6 »', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.array(fc.constantFrom(...TERNARY_CELLS), { minLength: 2, maxLength: 2 }),
        fc.constantFrom<Tempo>('slow', 'normal', 'fast'),
        (seed, cells, tempo) => {
          const bar = createRhythmBar({
            cells,
            choices: [...TERNARY_CELLS],
            presentation: 'count',
            tempo,
            random: createRandom(seed),
          });
          expect(bar.cells).toHaveLength(2);
          expect(isPlayableBar(bar.cells)).toBe(true);
          expect(bar).toMatchObject({ family: 'rh6', meter: '6/8', bars: 1 });
          expect(bar.competenceIds).toEqual(bar.cells.map((cell) => `rh6:${cell}:count`));
          const [low, high] = METERS.rh6.bpmRanges[tempo];
          expect(bar.bpm).toBeGreaterThanOrEqual(low);
          expect(bar.bpm).toBeLessThanOrEqual(high);
          expect(bar.barStart).toBeCloseTo((2 * 60) / bar.bpm);
        },
      ),
    );
  });

  it('au chapitre Expert : plusieurs mesures, chacune jouable, et un timbre par question', () => {
    const shapes = [
      { signature: '2/4', bars: 2 },
      { signature: '3/4', bars: 1 },
      { signature: '4/4', bars: 2 },
    ] as const;
    fc.assert(
      fc.property(
        fc.integer(),
        fc.constantFrom(...shapes),
        fc.option(fc.constantFrom(...TIMBRES), { nil: null }),
        (seed, shape, previousTimbre) => {
          const random = createRandom(seed);
          const { beatsPerBar } = SIGNATURES[shape.signature];
          const length = beatsPerBar * shape.bars;
          const cells = Array.from({ length }, () => pick(random, BINARY_CELLS));
          const bar = createRhythmBar({
            cells,
            choices: [...BINARY_CELLS],
            presentation: 'count',
            tempo: 'normal',
            random,
            signature: shape.signature,
            bars: shape.bars,
            timbres: TIMBRES,
            previous: { cells: [], midi: 60, timbre: previousTimbre },
          });
          expect(bar).toMatchObject({ meter: shape.signature, bars: shape.bars });
          expect(bar.cells).toHaveLength(length);
          for (let i = 0; i < length; i += beatsPerBar) {
            expect(isPlayableBar(bar.cells.slice(i, i + beatsPerBar), shape.signature)).toBe(true);
          }
          expect(TIMBRES).toContain(bar.timbre);
          expect(bar.timbre).not.toBe(previousTimbre);
          expect(notes(bar.events).every((e) => e.instrument === bar.timbre)).toBe(true);
          const countIn = SIGNATURES[shape.signature].countInBeats;
          expect(bar.barStart).toBeCloseTo((countIn * 60) / bar.bpm);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('refuse une cellule hors des choix ou une mesure qui n’a pas 4 temps', () => {
    const base = {
      choices: ['q', 'ee'] as RhythmCell[],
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
