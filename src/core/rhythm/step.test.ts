import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { getStep, stepsOfTrack, type StepDef } from '../curriculum';
import { createRandom } from '../random';
import { phasesOf, testLength } from '../session/step';
import { canArrangeBar, isPlayableBar, type PreviousBar } from './bar';
import {
  askedBeats,
  beatResults,
  comparisonBar,
  createRhythmTestPlan,
  discoveryBars,
  nextRhythmBar,
  rhythmChoices,
  questionBeats,
  rhythmTempo,
  stepBars,
  stepMeter,
  type RhythmPhase,
} from './step';

const step = (id: string) => getStep(id) as StepDef;

describe('cellules proposées', () => {
  it('ajoute la noire quand les cellules comparées ne font pas une mesure', () => {
    expect(rhythmChoices(step('rhy.click.02'), 'contrast')).toEqual(['q', 'r']);
    expect(rhythmChoices(step('rhy.click.11'), 'contrast')).toEqual(['q', 'r', 't']);
    expect(rhythmChoices(step('rhy.click.12'), 'contrast')).toEqual(['q', 're', 'te']);
    expect(rhythmChoices(step('rhy.click.10'), 'contrast')).toEqual(['ee', 'ssss', 'e3']);
    expect(rhythmChoices(step('rhy.count.04'), 'train')).toEqual(['q', 'ee', 'r', 'ssss', 'ess']);
    expect(phasesOf(step('rhy.click.01'))).toEqual(['discover', 'train', 'test']);
  });

  it('en 6/8, ajoute la noire pointée au soupir pointé et à la tenue', () => {
    expect(rhythmChoices(step('rh6.click.02'), 'contrast')).toEqual(['eee', 'qe']);
    expect(rhythmChoices(step('rh6.click.04'), 'contrast')).toEqual(['dq', 'dr']);
    expect(rhythmChoices(step('rh6.click.06'), 'contrast')).toEqual(['dq', 'dr', 'dt']);
    expect(rhythmChoices(step('rh6.count.06'), 'train')).toEqual([
      'dq',
      'eee',
      'qe',
      'eq',
      'dr',
      'dese',
      'dt',
    ]);
  });
});

describe('mesures d’une étape', () => {
  const rhythmSteps = [...stepsOfTrack('rhythm'), ...stepsOfTrack('rhythm6')];

  it('jouables, dans les cellules de la phase, avec une cellule nouvelle à chaque mesure', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.constantFrom(...rhythmSteps),
        fc.constantFrom<RhythmPhase>('contrast', 'train'),
        (seed, current, asked) => {
          // Le chapitre Expert n'a pas de comparaison : rien de nouveau.
          const phase = current.newItems.length === 0 ? 'train' : asked;
          const random = createRandom(seed);
          const choices = rhythmChoices(current, phase);
          let previous: PreviousBar | null = null;
          for (let i = 0; i < 5; i++) {
            const bar = nextRhythmBar({
              step: current,
              phase,
              history: [],
              phaseResults: [],
              random,
              previous,
            });
            const meter = stepMeter(current);
            expect(isPlayableBar(bar.cells, meter.signature)).toBe(true);
            expect(bar.cells).toHaveLength(questionBeats(current));
            expect(bar).toMatchObject({ meter: meter.signature, bars: stepBars(current) });
            expect(bar.timbre !== null).toBe(current.variedTimbres === true);
            expect(bar.family).toBe(current.family);
            expect(bar.cells.every((cell) => choices.includes(cell))).toBe(true);
            expect(bar.choices).toEqual(choices);
            expect(bar.presentation).toBe(current.presentation);
            expect(bar.melody !== null).toBe(current.presentation === 'melody');
            if (current.newItems.length > 0) {
              expect(bar.cells.some((cell) => current.newItems.includes(cell))).toBe(true);
            }
            if (previous?.timbre) expect(bar.timbre).not.toBe(previous.timbre);
            previous = { cells: bar.cells, midi: bar.midi, timbre: bar.timbre };
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('ralentit ou accélère l’entraînement selon les 10 derniers temps', () => {
    const results = (correct: number) =>
      Array.from({ length: 10 }, (_, i) => ({ item: 'q', correct: i < correct }));
    expect(rhythmTempo('train', results(5))).toBe('slow');
    expect(rhythmTempo('train', results(8))).toBe('normal');
    expect(rhythmTempo('train', results(10))).toBe('fast');
    expect(rhythmTempo('test', results(10))).toBe('normal');
  });

  it('joue au test les mesures prévues, en mesures entières', () => {
    fc.assert(
      fc.property(fc.integer(), fc.constantFrom(...rhythmSteps), (seed, current) => {
        const random = createRandom(seed);
        const plan = createRhythmTestPlan(current, random);
        const { beatsPerBar, signature } = stepMeter(current);
        expect(plan.length).toBe(Math.ceil(testLength(current) / questionBeats(current)));
        expect(plan.every((bar) => bar.length === questionBeats(current))).toBe(true);
        for (const question of plan) {
          for (let i = 0; i < question.length; i += beatsPerBar) {
            expect(canArrangeBar(question.slice(i, i + beatsPerBar), signature)).toBe(true);
          }
        }
        const planned = plan.flat();
        for (const cell of current.newItems) {
          expect(planned.filter((c) => c === cell).length).toBeGreaterThanOrEqual(2);
        }
        const bar = nextRhythmBar({
          step: current,
          phase: 'test',
          history: [],
          phaseResults: [],
          random,
          previous: null,
          planned: plan[0]!,
        });
        expect(bar.choices).toEqual(current.answers);
      }),
      { numRuns: 100 },
    );
  });
});

describe('découverte', () => {
  it('alterne la nouvelle cellule avec des noires, lente puis modérée puis rapide', () => {
    const bars = discoveryBars(step('rhy.click.11'), 't', createRandom(3));
    expect(bars.map((bar) => bar.cells)).toEqual(Array(3).fill(['q', 't', 'q', 't']));
    expect(bars.map((bar) => bar.tempo)).toEqual(['slow', 'normal', 'fast']);
    expect(bars[0]!.bpm).toBeLessThan(bars[2]!.bpm);
    expect(comparisonBar(step('rhy.count.11'), 't', 'r', createRandom(4)).cells).toEqual([
      'q',
      't',
      'q',
      'r',
    ]);
  });

  it('en mélodie : les exemples sont portés par une mélodie, une note par attaque', () => {
    const bars = discoveryBars(step('rhy.melody.03'), 'ssss', createRandom(5));
    for (const bar of bars) {
      expect(bar.presentation).toBe('melody');
      expect(bar.melody?.pitches).toHaveLength(10);
      expect(bar.competenceIds[1]).toBe('rhy:ssss:melody');
    }
    expect(new Set(bars.map((bar) => bar.midi)).size).toBeGreaterThan(1);
  });

  it('en 6/8 : noire pointée et nouvelle cellule, sur deux mesures', () => {
    const bars = discoveryBars(step('rh6.click.06'), 'dt', createRandom(3));
    expect(bars.map((bar) => bar.cells)).toEqual(Array(3).fill(['dq', 'dt', 'dq', 'dt']));
    expect(bars.every((bar) => bar.bars === 2 && bar.meter === '6/8')).toBe(true);
    expect(comparisonBar(step('rh6.click.06'), 'dt', 'dr', createRandom(4)).cells).toEqual([
      'dq',
      'dt',
      'dq',
      'dr',
    ]);
  });
});

describe('journal d’une étape', () => {
  it('relit les temps entendus et compte une réponse par temps', () => {
    expect(
      askedBeats([
        { competenceId: 'rhy:des:click', correct: true },
        { competenceId: 'int:M3:asc', correct: false },
        { competenceId: 'rhy:zz:click', correct: true },
      ]),
    ).toEqual([{ item: 'des', correct: true }]);
    const bar = discoveryBars(step('rhy.click.02'), 'r', createRandom(1))[0]!;
    expect(
      beatResults(bar, {
        answers: ['q', 'r', 'q', 'q'],
        correct: [true, true, true, false],
        responseTimeMs: 0,
        replays: 0,
        helpUsed: false,
      }),
    ).toEqual([
      { item: 'q', correct: true },
      { item: 'r', correct: true },
      { item: 'q', correct: true },
      { item: 'r', correct: false },
    ]);
  });
});
