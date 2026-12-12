import { formatMs } from './latencyRuns';

/**
 * Décalage de l'appareil (§12.5) : l'écart médian entre clic et frappe, mesuré par le
 * calibrage, retranché ensuite de chaque frappe. Il dépend de l'appareil et de la sortie
 * du son : il reste sur l'appareil, hors synchronisation et hors sauvegarde.
 */
export interface DeviceCalibration {
  offsetMs: number;
  sdMs: number;
  /** Latence de sortie annoncée par le navigateur au calibrage (ms). */
  outputLatencyMs: number;
  /** Horodatage du calibrage. */
  at: number;
}

const STORAGE_KEY = 'oreille-musicale:calibrage-frappes';

/**
 * Écart de latence annoncée au-delà duquel l'appli propose de recalibrer : le passage du
 * haut-parleur à des écouteurs Bluetooth l'augmente de plus de 200 ms sur le prototype.
 */
export const RECALIBRATION_THRESHOLD_MS = 50;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export function loadCalibration(): DeviceCalibration | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return null;
    const { offsetMs, sdMs, outputLatencyMs, at } = raw as Record<string, unknown>;
    if (!isNumber(offsetMs) || !isNumber(sdMs) || !isNumber(outputLatencyMs) || !isNumber(at)) {
      return null;
    }
    return { offsetMs, sdMs, outputLatencyMs, at };
  } catch {
    return null;
  }
}

export function saveCalibration(calibration: DeviceCalibration): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(calibration));
  } catch {
    // Stockage refusé : le calibrage vaut pour cette fois, il sera à refaire.
  }
}

/** La sortie du son semble avoir changé depuis le calibrage (§12.5). */
export function outputChanged(calibration: DeviceCalibration, outputLatencyMs: number): boolean {
  return Math.abs(outputLatencyMs - calibration.outputLatencyMs) > RECALIBRATION_THRESHOLD_MS;
}

/** Le décalage, dit en clair. */
export function calibrationLabel(calibration: DeviceCalibration): string {
  return `décalage de ${formatMs(calibration.offsetMs, true)}`;
}
