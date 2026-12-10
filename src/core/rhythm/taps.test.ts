import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CLICK } from './bar';
import {
  CALIBRATION,
  calibrationClicks,
  calibrationWindow,
  clockOrigins,
  evaluateCalibration,
  matchTaps,
  shareWithin,
  tapStats,
  type ClockReading,
} from './taps';

const BEAT_MS = 750; // 80 à la noire
const expectedMs = (count = 16) => Array.from({ length: count }, (_, i) => 3000 + i * BEAT_MS);

describe('clics du calibrage (§12.5)', () => {
  it('une mesure d’élan, puis 16 clics à taper à 80 à la noire', () => {
    const { events, expected, beat } = calibrationClicks();
    expect(beat).toBe(0.75);
    expect(events).toHaveLength(CALIBRATION.countIn + CALIBRATION.clicks);
    expect(events.every((event) => event.instrument === 'click')).toBe(true);
    expect(events.map((event) => event.start)).toEqual(events.map((_, i) => i * 0.75));
    expect(expected).toEqual(events.slice(4).map((event) => event.start));
    const accents = events.filter((event) => event.midi === CLICK.accentMidi);
    expect(accents.map((event) => event.start)).toEqual([0, 3, 6, 9, 12]);
  });

  it('suit le tempo demandé', () => {
    const { expected, beat } = calibrationClicks(60, 2, 3);
    expect(beat).toBe(1);
    expect(expected).toEqual([2, 3, 4]);
  });
});

describe('appariement des frappes', () => {
  it('retrouve un décalage constant, même grand, dans la fenêtre du calibrage', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -180, max: 550, noNaN: true }),
        fc.array(fc.double({ min: -5, max: 5, noNaN: true }), { minLength: 16, maxLength: 16 }),
        fc.uniqueArray(fc.integer({ min: 0, max: 15 }), { maxLength: 6 }),
        (shift, noise, missed) => {
          const expected = expectedMs();
          const taps = expected.flatMap((at, i) =>
            missed.includes(i) ? [] : [at + shift + (noise[i] ?? 0)],
          );
          const { offsetsMs, extraTaps } = matchTaps(expected, taps, calibrationWindow(BEAT_MS));
          expect(extraTaps).toBe(0);
          offsetsMs.forEach((offset, i) => {
            if (missed.includes(i)) expect(offset).toBeNull();
            else expect(offset).toBeCloseTo(shift + (noise[i] ?? 0), 6);
          });
        },
      ),
    );
  });

  it('ne dépend pas de l’origine des horloges', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1e6, max: 1e6, noNaN: true }),
        fc.array(fc.double({ min: 2500, max: 15_000, noNaN: true }), { maxLength: 24 }),
        (origin, taps) => {
          const window = calibrationWindow(BEAT_MS);
          const here = matchTaps(expectedMs(), taps, window);
          const there = matchTaps(
            expectedMs().map((at) => at + origin),
            taps.map((time) => time + origin),
            window,
          );
          expect(there.extraTaps).toBe(here.extraTaps);
          there.offsetsMs.forEach((offset, i) => {
            const reference = here.offsetsMs[i];
            if (reference === null || reference === undefined) expect(offset).toBeNull();
            else expect(offset).toBeCloseTo(reference, 3);
          });
        },
      ),
    );
  });

  it('garde la frappe la plus proche d’un clic, et compte les autres en trop', () => {
    const { offsetsMs, extraTaps } = matchTaps([1000, 2000], [1030, 1090, 2010, 2600], {
      beforeMs: 100,
      afterMs: 300,
    });
    expect(offsetsMs).toEqual([30, 10]);
    expect(extraTaps).toBe(2);
  });

  it('chaque frappe compte pour un clic au plus', () => {
    const { offsetsMs, extraTaps } = matchTaps([1000, 1100], [1050], {
      beforeMs: 100,
      afterMs: 100,
    });
    expect(offsetsMs.filter((offset) => offset !== null)).toHaveLength(1);
    expect(extraTaps).toBe(0);
  });
});

describe('statistiques des écarts', () => {
  it('médiane, moyenne, écart-type, dispersion et dérive', () => {
    const stats = tapStats([10, 20, 30, null]);
    expect(stats).toMatchObject({ count: 3, medianMs: 20, meanMs: 20, sdMs: 10, driftMs: 10 });
    expect(stats?.spreadMs).toEqual({ p50: 10, p90: 10, p95: 10, max: 10 });
  });

  it('la médiane d’un nombre pair d’écarts est la moyenne des deux du milieu', () => {
    expect(tapStats([0, 10, 20, 100])?.medianMs).toBe(15);
  });

  it('rien à dire avec moins de deux frappes', () => {
    expect(tapStats([null, 12, null])).toBeNull();
    expect(tapStats([])).toBeNull();
  });

  it('un décalage constant ne change ni la régularité, ni la dispersion, ni la dérive', () => {
    fc.assert(
      fc.property(
        fc.array(fc.option(fc.double({ min: -300, max: 300, noNaN: true })), {
          minLength: 2,
          maxLength: 20,
        }),
        fc.double({ min: -500, max: 500, noNaN: true }),
        (offsets, shift) => {
          const here = tapStats(offsets);
          const there = tapStats(
            offsets.map((offset) => (offset === null ? null : offset + shift)),
          );
          if (!here || !there) return;
          expect(there.medianMs).toBeCloseTo(here.medianMs + shift, 6);
          expect(there.sdMs).toBeCloseTo(here.sdMs, 6);
          expect(there.spreadMs.p90).toBeCloseTo(here.spreadMs.p90, 6);
          expect(there.driftMs).toBeCloseTo(here.driftMs, 6);
        },
      ),
    );
  });

  it('part des frappes dans une tolérance', () => {
    expect(shareWithin([0, 10, 50, null], 10, 10)).toBe(2 / 3);
    expect(shareWithin([null], 0, 10)).toBe(0);
  });
});

describe('jugement du calibrage', () => {
  const expected = expectedMs();

  it('régulier : le décalage est utilisable, l’élan ne compte pas', () => {
    const elan = [750, 1500, 2250];
    const taps = expected.map((at, i) => at + 120 + (i % 2 === 0 ? 8 : -8));
    const result = evaluateCalibration(expected, [...elan, ...taps], BEAT_MS);
    expect(result.verdict).toBe('ok');
    expect(result.ignoredTaps).toBe(3);
    expect(result.extraTaps).toBe(0);
    expect(result.stats?.medianMs).toBe(120);
  });

  it('trop irrégulier au-delà de 40 ms d’écart-type', () => {
    const taps = expected.map((at, i) => at + 100 + (i % 2 === 0 ? 60 : -60));
    expect(evaluateCalibration(expected, taps, BEAT_MS).verdict).toBe('irregular');
  });

  it('incomplet quand plus d’un quart des clics manque', () => {
    const taps = expected.slice(0, 11).map((at) => at + 100);
    expect(evaluateCalibration(expected, taps, BEAT_MS).verdict).toBe('incomplete');
    const enough = expected.slice(0, 12).map((at) => at + 100);
    expect(evaluateCalibration(expected, enough, BEAT_MS).verdict).toBe('ok');
  });
});

describe('origines des horloges', () => {
  const reading = (
    performanceTime: number,
    contextTime: number,
    output: ClockReading['output'] = null,
  ): ClockReading => ({ performanceTime, contextTime, output, baseLatency: 0, outputLatency: 0 });

  it('prend le relevé le plus tôt après un bloc, et la médiane de l’horodatage de sortie', () => {
    const origins = clockOrigins([
      reading(1012, 0.01, { contextTime: 0.005, performanceTime: 1085 }),
      reading(1021, 0.02, { contextTime: 0.015, performanceTime: 1095 }),
      reading(1035, 0.02, { contextTime: 0.025, performanceTime: 1106 }),
    ]);
    expect(origins?.scheduledMs).toBeCloseTo(1001, 6);
    expect(origins?.heardMs).toBeCloseTo(1080, 6);
  });

  it('sans horodatage de sortie (ou avant le premier son), l’instant entendu reste inconnu', () => {
    expect(clockOrigins([reading(500, 0.1)])?.heardMs).toBeNull();
    expect(
      clockOrigins([reading(500, 0.1, { contextTime: 0, performanceTime: 0 })])?.heardMs,
    ).toBeNull();
    expect(clockOrigins([])).toBeNull();
  });
});
