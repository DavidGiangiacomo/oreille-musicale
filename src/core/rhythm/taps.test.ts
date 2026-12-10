import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CLICK } from './bar';
import {
  attackTolerances,
  CALIBRATION,
  calibrationClicks,
  calibrationWindow,
  clockOrigins,
  evaluateCalibration,
  evaluateTaps,
  judgeAttack,
  matchTaps,
  shareWithin,
  suggestTolerances,
  TAP_TOLERANCES,
  tapStats,
  type ClockReading,
} from './taps';
import { MEASURED_RUNS } from './taps.measures';

const BEAT_MS = 750; // 80 à la noire
const expectedMs = (count = 16) => Array.from({ length: count }, (_, i) => 3000 + i * BEAT_MS);

describe('clics du calibrage (§12.5)', () => {
  it('une mesure d’élan, puis 16 clics à taper à 100 à la noire', () => {
    const { events, expected, beat } = calibrationClicks();
    expect(beat).toBe(0.6);
    expect(events).toHaveLength(CALIBRATION.countIn + CALIBRATION.clicks);
    expect(events.every((event) => event.instrument === 'click')).toBe(true);
    expect(events.map((event) => event.start)).toEqual(events.map((_, i) => i * 0.6));
    expect(expected).toEqual(events.slice(4).map((event) => event.start));
    const accents = events.filter((event) => event.midi === CLICK.accentMidi);
    expect(accents.map((event) => event.start)).toEqual([0, 4, 8, 12, 16].map((i) => i * 0.6));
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

describe('tolérances des attaques (§12.5)', () => {
  const sixteenthAt76 = 60_000 / 76 / 4;

  it('en place à min(80 ms ; 30 % de la plus courte durée), précise à la moitié', () => {
    const tight = attackTolerances(sixteenthAt76);
    expect(tight.inPlaceMs).toBeCloseTo(59.2, 1);
    expect(tight.preciseMs).toBeCloseTo(29.6, 1);
    expect(attackTolerances(750)).toEqual({ inPlaceMs: 80, preciseMs: 40 });
  });

  it('se règlent sans toucher au code qui les applique', () => {
    const tolerances = { ...TAP_TOLERANCES, inPlaceMaxMs: 100, preciseShare: 0.4 };
    expect(attackTolerances(750, tolerances)).toEqual({ inPlaceMs: 100, preciseMs: 40 });
    const { judgements } = evaluateTaps([1000], [1090], {
      tapOffsetMs: 0,
      shortestMs: 750,
      tolerances,
    });
    expect(judgements).toEqual(['inPlace']);
  });

  it('juge chaque attaque', () => {
    const tolerances = { inPlaceMs: 60, preciseMs: 30 };
    expect([0, -30, 31, -60, 61, null].map((offset) => judgeAttack(offset, tolerances))).toEqual([
      'precise',
      'precise',
      'inPlace',
      'inPlace',
      'off',
      'missed',
    ]);
  });

  it('une fois calibrée, l’évaluation ne dépend pas d’un décalage constant', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -100, max: 400, noNaN: true }),
        fc.array(fc.double({ min: -70, max: 70, noNaN: true }), { minLength: 8, maxLength: 8 }),
        (shift, noise) => {
          const expected = Array.from({ length: 8 }, (_, i) => 1000 + i * sixteenthAt76 * 2);
          const taps = expected.map((at, i) => at + (noise[i] ?? 0));
          const options = { shortestMs: sixteenthAt76 * 2, tapOffsetMs: 0 };
          const reference = evaluateTaps(expected, taps, options);
          const shifted = evaluateTaps(
            expected,
            taps.map((time) => time + shift),
            { ...options, tapOffsetMs: shift },
          );
          expect(shifted.judgements).toEqual(reference.judgements);
          expect(shifted.extraTaps).toBe(reference.extraTaps);
        },
      ),
    );
  });

  it('reste juste sur des frappes synthétiques bruitées', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: -25, max: 25, noNaN: true }), { minLength: 16, maxLength: 16 }),
        (noise) => {
          const expected = Array.from({ length: 16 }, (_, i) => 500 + i * sixteenthAt76);
          const taps = expected.map((at, i) => at + 120 + (noise[i] ?? 0));
          const { judgements, extraTaps } = evaluateTaps(expected, taps, {
            tapOffsetMs: 120,
            shortestMs: sixteenthAt76,
          });
          expect(extraTaps).toBe(0);
          expect(judgements.every((judgement) => judgement === 'precise')).toBe(true);
        },
      ),
    );
  });

  it('une frappe trop loin de toute attaque est en trop, l’attaque manquée', () => {
    const { judgements, extraTaps } = evaluateTaps([1000, 1500], [1010, 1240], {
      tapOffsetMs: 0,
      shortestMs: 500,
    });
    expect(judgements).toEqual(['precise', 'missed']);
    expect(extraTaps).toBe(1);
  });
});

describe('tolérances suggérées par les mesures', () => {
  const run = (group: string, shift: number, noise: number[]) => ({
    group,
    offsetsMs: Array.from({ length: 16 }, (_, i) => shift + (noise[i % noise.length] ?? 0)),
  });

  it('rien sans mesure régulière', () => {
    expect(suggestTolerances([])).toBeNull();
    expect(suggestTolerances([{ group: 'a', offsetsMs: Array(16).fill(null) }])).toBeNull();
    expect(suggestTolerances([run('a', 100, [-90, 90])])).toBeNull();
  });

  it('le pire groupe fixe le plancher, sans dépendre du décalage de chaque groupe', () => {
    const suggestion = suggestTolerances([
      run('filaire', 60, [-5, 5]),
      run('bluetooth', 280, [-20, 20, -10, 10]),
      run('bluetooth', 290, [-20, 20, -10, 10]),
    ]);
    expect(suggestion).toMatchObject({ runs: 3, groups: 2, worstGroup: 'bluetooth' });
    // Décalage du groupe : 285 ; écarts 5, 15, 25.
    expect(suggestion?.inPlaceFloorMs).toBe(25);
    expect(suggestion?.preciseFloorMs).toBe(15);
  });

  it('mesures réelles : les tolérances provisoires tiennent, au plus serré compris', () => {
    const suggestion = suggestTolerances(
      MEASURED_RUNS.map(({ device, output, offsetsMs }) => ({
        group: `${device} · ${output}`,
        offsetsMs,
      })),
    );
    // À 60, toutes irrégulières ; au haut-parleur du téléphone, les deux à 80 aussi.
    expect(suggestion).toMatchObject({ runs: 5, groups: 3, worstGroup: 'Fairphone 5 · bluetooth' });
    const tightest = attackTolerances(60_000 / 76 / 4);
    expect(suggestion?.inPlaceFloorMs).toBeCloseTo(42.9, 1);
    expect(suggestion?.preciseFloorMs).toBeCloseTo(17.9, 1);
    expect(suggestion?.inPlaceFloorMs).toBeLessThan(tightest.inPlaceMs);
    expect(suggestion?.preciseFloorMs).toBeLessThan(tightest.preciseMs);
  });

  it('ignore les mesures trop irrégulières', () => {
    const suggestion = suggestTolerances([run('a', 50, [-4, 4]), run('b', 50, [-120, 120])]);
    expect(suggestion).toMatchObject({ runs: 1, groups: 1, inPlaceFloorMs: 4 });
  });
});
