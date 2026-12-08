import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createRandom } from '../random';
import { attemptsFromBar } from './attempts';
import { isPlayableBar } from './bar';
import {
  advanceRhythm,
  answerRhythm,
  canPlayCells,
  createRhythmSeriesConfig,
  currentRhythmEntry,
  drawCells,
  rhythmSummary,
  startRhythmSeries,
} from './series';

const metrics = { responseTimeMs: 6000, replays: 0, helpUsed: false };

describe('createRhythmSeriesConfig', () => {
  it('trie les cellules et exige deux cellules, dont une qui commence par une attaque', () => {
    expect(createRhythmSeriesConfig(['r', 'q', 'ee'], 'click').cells).toEqual(['q', 'ee', 'r']);
    expect(canPlayCells(['q'])).toBe(false);
    expect(canPlayCells(['r', 't'])).toBe(false);
    expect(canPlayCells(['q', 'r'])).toBe(true);
    expect(() => createRhythmSeriesConfig(['r', 're'], 'click')).toThrow();
    expect(() => createRhythmSeriesConfig(['q', 'ee'], 'click', { length: 0 })).toThrow();
  });
});

describe('drawCells', () => {
  it('tire 4 cellules parmi les proposées, jamais 4 fois la même d’affilée', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const drawn = drawCells(['q', 'ee'], [], createRandom(seed));
        expect(drawn).toHaveLength(4);
        expect(new Set(drawn).size).toBeGreaterThan(1);
      }),
    );
  });
});

describe('série de dictées rythmiques', () => {
  it('enchaîne les mesures jusqu’au bilan, jugées temps par temps', () => {
    const random = createRandom(42);
    const config = createRhythmSeriesConfig(['q', 'ee', 'r', 'ssss'], 'count', { length: 3 });
    let state = startRhythmSeries(config, random);
    let previous: string[] | null = null;
    for (let i = 0; i < 3; i++) {
      const { bar } = currentRhythmEntry(state);
      expect(isPlayableBar(bar.cells)).toBe(true);
      expect(bar.cells).not.toEqual(previous);
      previous = bar.cells;
      // Première mesure juste, les suivantes avec un temps faux.
      const answers = bar.cells.map((cell, beat) =>
        i > 0 && beat === 0 ? (cell === 'q' ? 'ee' : 'q') : cell,
      );
      state = answerRhythm(state, answers, metrics);
      expect(state.status).toBe('feedback');
      expect(() => answerRhythm(state, answers, metrics)).toThrow();
      state = advanceRhythm(state, random);
    }
    expect(state.status).toBe('finished');
    const summary = rhythmSummary(state);
    expect(summary.bars).toBe(3);
    expect(summary.totalBeats).toBe(12);
    expect(summary.correctBeats).toBe(10);
    expect(summary.perfectBars).toBe(1);
    expect(summary.byCell.reduce((sum, cell) => sum + cell.total, 0)).toBe(12);
  });
});

describe('attemptsFromBar', () => {
  it('enregistre une réponse par temps, reliées par la mesure', () => {
    const state = startRhythmSeries(
      createRhythmSeriesConfig(['q', 'ee', 'r'], 'click'),
      createRandom(7),
    );
    const { bar } = currentRhythmEntry(state);
    const answers = bar.cells.map((cell, beat) =>
      beat === 3 ? (cell === 'q' ? 'ee' : 'q') : cell,
    );
    const answered = answerRhythm(state, answers, {
      responseTimeMs: 8002,
      replays: 2,
      helpUsed: true,
    });
    const result = currentRhythmEntry(answered).result;
    if (!result) throw new Error('Mesure sans réponse');
    let counter = 0;
    const attempts = attemptsFromBar(bar, result, {
      newId: () => `id${counter++}`,
      sessionId: 's1',
      at: 1000,
      instrument: 'piano',
    });
    expect(attempts).toHaveLength(4);
    attempts.forEach((attempt, beat) => {
      expect(attempt.questionId).toBe('id0');
      expect(attempt.id).toBe(`id${beat + 1}`);
      expect(attempt.beat).toBe(beat);
      expect(attempt.activity).toBe('free');
      expect(attempt.competenceId).toBe(`rhy:${bar.cells[beat]}:click`);
      expect(attempt.answer).toEqual({ type: 'choice', value: answers[beat] });
      expect(attempt.correct).toBe(beat !== 3);
      expect(attempt.responseTimeMs).toBe(2001);
      expect(attempt.replays).toBe(2);
      expect(attempt.helpUsed).toBe(true);
      expect(attempt.rendition).toEqual({
        midi: [bar.midi],
        spelling: [bar.note],
        presentation: 'click',
        instrument: 'piano',
        tempo: 'normal',
        bpm: bar.bpm,
        meter: '4/4',
        cells: bar.cells,
      });
      expect(attempt.choices).toEqual(['q', 'ee', 'r']);
    });
  });
});
