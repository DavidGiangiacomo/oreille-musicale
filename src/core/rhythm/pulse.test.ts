import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Attempt } from '../journal';
import {
  currentPulseLevel,
  dailyPulse,
  evaluatePulse,
  parsePulseCompetence,
  PULSE,
  PULSE_LEVELS,
  pulseAttempts,
  pulseLevel,
  pulseProgress,
  pulseSeries,
  pulseSeriesOf,
  type PulseSeries,
} from './pulse';

const level = (n: number) => pulseLevel(n)!;

/** Frappes en ms depuis le début de la série : un instant par temps, `at(index)`. */
function tapsOf(series: PulseSeries, at: (index: number, time: number) => number | null) {
  return series.beats.flatMap((beat, index) => {
    const time = at(index, beat.at * 1000);
    return time === null ? [] : [time];
  });
}

describe('paliers (§12.6)', () => {
  it('reprennent le tableau du §12.6', () => {
    expect(
      PULSE_LEVELS.map(({ level, bpm, clicks, silenceBars }) => [level, bpm, clicks, silenceBars]),
    ).toEqual([
      [1, 80, 'all', 1],
      [2, 80, 'all', 2],
      [3, 80, 'all', 4],
      [4, 80, 'backbeat', 4],
      [5, 80, 'downbeat', 4],
      [6, 60, 'all', 4],
      [7, 60, 'backbeat', 8],
      [8, 50, 'downbeat', 8],
    ]);
    expect(parsePulseCompetence('pls:3')).toBe(3);
    expect(parsePulseCompetence('pls:9')).toBeNull();
    expect(parsePulseCompetence('rhy:q:click')).toBeNull();
  });
});

describe('série de pulsation', () => {
  it('palier 1 : élan, 4 cycles de 2 mesures de clic et 1 de silence, mesure finale', () => {
    const series = pulseSeries(level(1));
    expect(series.beat).toBeCloseTo(0.75);
    expect(series.firstBeat).toBeCloseTo(3);
    // 4 cycles de 3 mesures, puis la mesure finale.
    expect(series.beats).toHaveLength(4 * 12 + 4);
    expect(series.returns).toEqual([12, 24, 36, 48]);
    // L'élan, puis un clic par temps hors silence.
    expect(series.events).toHaveLength(4 + 4 * 8 + 4);
    expect(series.events.every((event) => event.instrument === 'click')).toBe(true);
    expect(series.beats.slice(8, 12).every((beat) => beat.part === 'silence')).toBe(true);
    expect(series.end).toBeCloseTo(3 + 51 * 0.75 + 0.375);
  });

  it('palier 4 : clic sur les temps 2 et 4, le retour sur le temps 2', () => {
    const series = pulseSeries(level(4));
    const cycle = 4 * (2 + 4);
    expect(series.returns).toEqual([cycle + 1, 2 * cycle + 1, 3 * cycle + 1, 4 * cycle + 1]);
    expect(series.beats[cycle + 1]?.clicked).toBe(true);
    expect(series.beats[cycle]?.clicked).toBe(false);
  });

  it('aucun clic pendant le silence, quel que soit le palier ou le tempo', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...PULSE_LEVELS),
        fc.integer({ min: 40, max: 160 }),
        (entry, bpm) => {
          const series = pulseSeries(entry, bpm);
          const silent = series.beats.filter((beat) => beat.part === 'silence');
          expect(silent).toHaveLength(PULSE.cycles * entry.silenceBars * PULSE.beatsPerBar);
          for (const event of series.events) {
            expect(silent.some((beat) => Math.abs(beat.at - event.start) < 1e-9)).toBe(false);
          }
          // Chaque retour tombe sur un clic, juste après un silence.
          for (const index of series.returns) {
            expect(series.beats[index]?.clicked).toBe(true);
            expect(
              series.events.some((e) => Math.abs(e.start - series.beats[index]!.at) < 1e-9),
            ).toBe(true);
          }
        },
      ),
    );
  });
});

describe('évaluation d’une série', () => {
  const series = pulseSeries(level(2));

  it('frappes en place : chaque retour juste, la série réussie', () => {
    const result = evaluatePulse(
      series,
      tapsOf(series, (_, time) => time + 10),
      0,
    );
    expect(result.returnToleranceMs).toBeCloseTo(75);
    expect(result.extraTaps).toBe(0);
    expect(
      result.offsetsMs.every((offset) => offset !== null && Math.abs(offset - 10) < 1e-6),
    ).toBe(true);
    expect(result.cycles.map((cycle) => cycle.returned)).toEqual([true, true, true, true]);
    expect(result.success).toBe(true);
    expect(result.cycles[0]?.silenceBpm).toBeCloseTo(80);
  });

  it('une fois calibrée, ne dépend pas d’un décalage constant', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -100, max: 400, noNaN: true }),
        fc.array(fc.double({ min: -150, max: 150, noNaN: true }), {
          minLength: series.beats.length,
          maxLength: series.beats.length,
        }),
        (shift, noise) => {
          const taps = tapsOf(series, (index, time) => time + (noise[index] ?? 0));
          const reference = evaluatePulse(series, taps, 0);
          const shifted = evaluatePulse(
            series,
            taps.map((time) => time + shift),
            shift,
          );
          expect(shifted.cycles.map((c) => c.returned)).toEqual(
            reference.cycles.map((c) => c.returned),
          );
          expect(shifted.extraTaps).toBe(reference.extraTaps);
        },
      ),
    );
  });

  it('reste juste sur des frappes bruitées', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: -40, max: 40, noNaN: true }), {
          minLength: series.beats.length,
          maxLength: series.beats.length,
        }),
        (noise) => {
          const taps = tapsOf(series, (index, time) => time + 300 + (noise[index] ?? 0));
          const result = evaluatePulse(series, taps, 300);
          expect(result.extraTaps).toBe(0);
          expect(result.success).toBe(true);
        },
      ),
    );
  });

  it('on accélère pendant le silence : dérive négative, retour en avance', () => {
    // 20 ms d'avance de plus à chaque temps de silence, rattrapées avec le clic.
    const taps = tapsOf(series, (index, time) => {
      const beat = series.beats[index]!;
      if (beat.part !== 'silence') return time;
      const rank = series.beats
        .slice(0, index)
        .filter((b) => b.cycle === beat.cycle && b.part === 'silence').length;
      return time - 20 * (rank + 1);
    });
    const result = evaluatePulse(series, taps, 0);
    const [first] = result.cycles;
    expect(first?.driftMs).toBeCloseTo(-20);
    expect(first?.silenceBpm).toBeGreaterThan(80);
    expect(result.driftMs).toBeCloseTo(-20);
    // Le retour, sur le clic, est en place : on s'est recalé à l'oreille.
    expect(result.success).toBe(true);
  });

  it('un retour manqué ou trop loin fait manquer la série', () => {
    const late = series.returns[1]!;
    const missing = series.returns[2]!;
    const taps = tapsOf(series, (index, time) =>
      index === missing ? null : index === late ? time + 90 : time,
    );
    const result = evaluatePulse(series, taps, 0);
    expect(result.cycles.map((cycle) => cycle.returnMs)).toEqual([0, 90, null, 0]);
    expect(result.cycles.map((cycle) => cycle.returned)).toEqual([true, false, false, true]);
    expect(result.success).toBe(false);
  });

  it('les frappes de l’élan ne comptent pas ; une deuxième frappe sur un temps est en trop', () => {
    const taps = [
      500,
      1250,
      ...tapsOf(series, (_, time) => time),
      series.beats[3]!.at * 1000 + 200,
    ];
    const result = evaluatePulse(series, taps, 0);
    expect(result.extraTaps).toBe(1);
    expect(result.cycles[0]?.extraTaps).toBe(1);
    expect(result.success).toBe(true);
  });
});

describe('journal et progression', () => {
  const DAY = 86_400_000;
  const T0 = new Date('2026-12-01T10:00:00+01:00').getTime();
  let ids = 0;
  const newId = () => `id${++ids}`;

  function seriesAttempts(n: number, success: boolean, at: number, bpm?: number): Attempt[] {
    const series = pulseSeries(level(n), bpm);
    const taps = tapsOf(series, (index, time) =>
      !success && index === series.returns[0] ? time + 200 : time,
    );
    return pulseAttempts(series, evaluatePulse(series, taps, 0), {
      newId,
      sessionId: 's',
      returnAt: (cycle) => at + cycle * 1000,
    });
  }

  it('une réponse par cycle, hors révisions, reliées par la série', () => {
    const attempts = seriesAttempts(3, false, T0);
    expect(attempts).toHaveLength(4);
    expect(new Set(attempts.map((a) => a.questionId)).size).toBe(1);
    expect(attempts.every((a) => a.activity === 'pulse' && a.competenceId === 'pls:3')).toBe(true);
    expect(attempts.map((a) => a.correct)).toEqual([false, true, true, true]);
    expect(attempts[0]?.answer).toMatchObject({ type: 'pulse', returnMs: 200, extraTaps: 0 });
    expect(attempts[1]?.answer).toMatchObject({ type: 'pulse', returnMs: 0, extraTaps: 0 });
    expect(attempts[0]?.rendition).toMatchObject({ bpm: 80, instrument: 'click' });
    const [record] = pulseSeriesOf(attempts);
    expect(record).toMatchObject({ level: 3, bpm: 80, success: false, at: T0 + 3000 });
  });

  it('un palier est franchi après 3 séries réussies sur les 4 dernières, et le reste', () => {
    const history = [
      ...seriesAttempts(1, true, T0),
      ...seriesAttempts(1, false, T0 + 1 * DAY),
      ...seriesAttempts(1, true, T0 + 2 * DAY),
    ];
    let progress = pulseProgress(pulseSeriesOf(history));
    expect(progress[0]).toMatchObject({ passed: false, recentSuccesses: 2, recentCount: 3 });
    expect(currentPulseLevel(progress)?.level).toBe(1);

    history.push(...seriesAttempts(1, true, T0 + 3 * DAY));
    progress = pulseProgress(pulseSeriesOf(history));
    expect(progress[0]?.passed).toBe(true);
    expect(currentPulseLevel(progress)?.level).toBe(2);

    // Des échecs ensuite ne reprennent pas le palier franchi.
    for (let i = 0; i < 4; i++) history.push(...seriesAttempts(1, false, T0 + (4 + i) * DAY));
    expect(pulseProgress(pulseSeriesOf(history))[0]?.passed).toBe(true);
  });

  it('les séries à un autre tempo que celui du palier ne comptent pas', () => {
    const history = [0, 1, 2].flatMap((day) => seriesAttempts(1, true, T0 + day * DAY, 100));
    expect(pulseProgress(pulseSeriesOf(history))[0]).toMatchObject({
      passed: false,
      recentCount: 0,
    });
  });

  it('une série incomplète (abandonnée) n’est pas réussie', () => {
    const attempts = seriesAttempts(1, true, T0).slice(0, 3);
    expect(pulseSeriesOf(attempts)[0]?.success).toBe(false);
  });

  it('séance du jour : au palier en cours, une fois par jour, si un parcours de rythme est actif', () => {
    expect(dailyPulse([], T0, false)).toBeNull();
    expect(dailyPulse([], T0, true)?.level).toBe(1);
    const today = seriesAttempts(1, false, T0);
    expect(dailyPulse(today, T0 + 3600_000, true)).toBeNull();
    expect(dailyPulse(today, T0 + DAY, true)?.level).toBe(1);
  });

  it('séance du jour : une fois tous les paliers franchis, une série par semaine', () => {
    const history = PULSE_LEVELS.flatMap((entry, index) =>
      [0, 1, 2].flatMap((day) => seriesAttempts(entry.level, true, T0 + (index * 3 + day) * DAY)),
    );
    const last = Math.max(...history.map((a) => a.at));
    expect(currentPulseLevel(pulseProgress(pulseSeriesOf(history)))).toBeNull();
    expect(dailyPulse(history, last + 3 * DAY, true)).toBeNull();
    expect(dailyPulse(history, last + 8 * DAY, true)?.level).toBe(8);
  });
});
