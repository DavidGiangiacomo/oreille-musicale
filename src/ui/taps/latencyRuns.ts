import {
  attackTolerances,
  calibrationVerdict,
  shareWithin,
  suggestTolerances,
  TAP_TOLERANCES,
  tapStats,
  type AttackTolerances,
  type CalibrationVerdict,
  type ToleranceSuggestion,
  type TapStats,
} from '../../core/rhythm/taps';

/**
 * Mesures de latence des frappes (prototype du §12.8) : gardées sur cet appareil
 * seulement, à copier pour les partager.
 */

export type AudioOutput = 'speaker' | 'wired' | 'bluetooth';
export type TapInput = 'touch' | 'mouse' | 'pen' | 'keyboard';

export const OUTPUT_LABELS: Readonly<Record<AudioOutput, string>> = {
  speaker: 'Haut-parleur',
  wired: 'Écouteurs filaires',
  bluetooth: 'Bluetooth',
};

export const INPUT_LABELS: Readonly<Record<TapInput, string>> = {
  touch: 'écran tactile',
  mouse: 'souris',
  pen: 'stylet',
  keyboard: 'clavier',
};

export interface LatencyRun {
  /** Date ISO de la mesure. */
  at: string;
  /** Nom de l'appareil, donné par l'utilisateur. */
  device: string;
  output: AudioOutput;
  inputs: TapInput[];
  bpm: number;
  /** Écart de chaque clic à taper à sa frappe, depuis l'instant où il est planifié (ms). */
  offsetsMs: (number | null)[];
  extraTaps: number;
  /** Frappes pendant l'élan ou après le dernier clic. */
  ignoredTaps: number;
  /**
   * Latences annoncées par le navigateur (ms) : `baseLatency`, `outputLatency`, et
   * l'écart entre son planifié et son entendu d'après `getOutputTimestamp()`.
   */
  reportedMs: { base: number; output: number; timestamp: number | null };
  userAgent: string;
}

const STORAGE_KEY = 'oreille-musicale:latence-frappes';
const DEVICE_KEY = 'oreille-musicale:latence-appareil';

export function loadRuns(): LatencyRun[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(stored) ? (stored as LatencyRun[]) : [];
  } catch {
    return [];
  }
}

export function saveRuns(runs: readonly LatencyRun[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(runs));
  } catch {
    // Stockage plein ou refusé : la mesure reste affichée, sans être gardée.
  }
}

export function loadDevice(): string {
  try {
    return localStorage.getItem(DEVICE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveDevice(device: string): void {
  try {
    localStorage.setItem(DEVICE_KEY, device);
  } catch {
    // Sans conséquence : le nom sera à redonner.
  }
}

/** Cas le plus serré du §12.5 : des doubles croches à 76 à la noire. */
export const TIGHTEST_SHORTEST_MS = 60_000 / 76 / 4;

/** Tolérances actuelles (provisoires) dans ce cas : précise, en place. */
export const TIGHTEST: AttackTolerances = attackTolerances(TIGHTEST_SHORTEST_MS);

/** Tolérances affichées : précise et en place au plus serré, puis le plafond. */
export const TOLERANCES_MS = [
  Math.round(TIGHTEST.preciseMs),
  Math.round(TIGHTEST.inPlaceMs),
  TAP_TOLERANCES.inPlaceMaxMs,
] as const;

/** Tolérances suggérées par les mesures : un groupe par appareil et sortie du son. */
export function suggestFromRuns(runs: readonly LatencyRun[]): ToleranceSuggestion | null {
  return suggestTolerances(
    runs.map((run) => ({
      group: `${run.device || 'Appareil sans nom'} · ${OUTPUT_LABELS[run.output]}`,
      offsetsMs: run.offsetsMs,
    })),
  );
}

export interface RunSummary {
  stats: TapStats | null;
  verdict: CalibrationVerdict;
  /** Clics tapés, sur ceux à taper. */
  tapped: number;
  expected: number;
  /** Écart médian, une fois retirée la latence annoncée par l'horodatage de sortie. */
  afterReportedMs: number | null;
  /**
   * Écart médian, une fois retirée la latence de sortie annoncée (`outputLatency`) : c'est
   * elle qui porte la latence Bluetooth dans Firefox, l'horodatage de sortie ne la dit pas.
   * Null si le navigateur ne l'annonce pas.
   */
  afterOutputLatencyMs: number | null;
  /** Part des frappes à moins de chaque tolérance de l'écart médian. */
  within: { toleranceMs: number; share: number }[];
}

export function summarizeRun(run: LatencyRun): RunSummary {
  const stats = tapStats(run.offsetsMs);
  const expected = run.offsetsMs.length;
  const tapped = run.offsetsMs.filter((offset) => offset !== null).length;
  return {
    stats,
    verdict: calibrationVerdict(expected, stats),
    tapped,
    expected,
    afterReportedMs:
      stats && run.reportedMs.timestamp !== null ? stats.medianMs - run.reportedMs.timestamp : null,
    afterOutputLatencyMs:
      stats && run.reportedMs.output > 0 ? stats.medianMs - run.reportedMs.output : null,
    within: TOLERANCES_MS.map((toleranceMs) => ({
      toleranceMs,
      share: stats ? shareWithin(run.offsetsMs, stats.medianMs, toleranceMs) : 0,
    })),
  };
}

const round = (value: number) => Math.round(value * 10) / 10;

function exportSuggestion(runs: readonly LatencyRun[]) {
  const suggestion = suggestFromRuns(runs);
  return (
    suggestion && {
      ...suggestion,
      inPlaceFloorMs: round(suggestion.inPlaceFloorMs),
      preciseFloorMs: round(suggestion.preciseFloorMs),
      current: {
        ...TAP_TOLERANCES,
        tightestInPlaceMs: round(TIGHTEST.inPlaceMs),
        tightestPreciseMs: round(TIGHTEST.preciseMs),
      },
    }
  );
}

/** Texte à copier : les mesures brutes et leur résumé, lisibles par un humain comme par un script. */
export function exportRuns(runs: readonly LatencyRun[], appVersion: string): string {
  return JSON.stringify(
    {
      kind: 'oreille-musicale/latence-frappes',
      appVersion,
      tolerances: exportSuggestion(runs),
      runs: runs.map((run) => {
        const summary = summarizeRun(run);
        const stats = summary.stats;
        return {
          ...run,
          summary: stats && {
            verdict: summary.verdict,
            tapped: summary.tapped,
            medianMs: round(stats.medianMs),
            afterReportedMs:
              summary.afterReportedMs === null ? null : round(summary.afterReportedMs),
            afterOutputLatencyMs:
              summary.afterOutputLatencyMs === null ? null : round(summary.afterOutputLatencyMs),
            sdMs: round(stats.sdMs),
            spreadP90Ms: round(stats.spreadMs.p90),
            spreadP95Ms: round(stats.spreadMs.p95),
            driftMsPerClick: round(stats.driftMs),
          },
        };
      }),
    },
    null,
    2,
  );
}

/** « +142 ms », « −12 ms » ; sans signe pour une durée. */
export function formatMs(value: number, signed = false): string {
  const rounded = Math.round(value);
  const sign = signed && rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${Math.abs(rounded)} ms`;
}

export function formatShare(share: number): string {
  return `${Math.round(share * 100)} %`;
}
