import { describe, expect, it } from 'vitest';
import { summarizeRun, type LatencyRun } from './latencyRuns';

const run = (reportedMs: LatencyRun['reportedMs']): LatencyRun => ({
  at: '2026-12-10T18:00:00.000Z',
  device: 'Fairphone 5',
  output: 'bluetooth',
  inputs: ['touch'],
  bpm: 80,
  offsetsMs: Array.from({ length: 16 }, (_, i) => 320 + (i % 2 === 0 ? -10 : 10)),
  extraTaps: 0,
  ignoredTaps: 0,
  reportedMs,
  userAgent: 'test',
});

describe('résumé d’une mesure de latence', () => {
  it('retire la latence de sortie annoncée, que l’horodatage ne dit pas (Firefox, Bluetooth)', () => {
    const summary = summarizeRun(run({ base: 10, output: 278.6, timestamp: 6 }));
    expect(summary.stats?.medianMs).toBe(320);
    expect(summary.afterReportedMs).toBe(314);
    expect(summary.afterOutputLatencyMs).toBeCloseTo(41.4, 6);
  });

  it('rien à retirer quand le navigateur n’annonce pas de latence de sortie', () => {
    expect(summarizeRun(run({ base: 0, output: 0, timestamp: null }))).toMatchObject({
      afterReportedMs: null,
      afterOutputLatencyMs: null,
    });
  });
});
