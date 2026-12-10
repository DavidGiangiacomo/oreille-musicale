import type { NoteEvent } from '../exercise/rendition';
import { beatSeconds, CLICK } from './bar';

/**
 * Frappes (docs/DESIGN.md §12.5, §12.8) : clics du calibrage, appariement des frappes
 * aux attaques attendues, statistiques des écarts et lecture des horloges. Les instants
 * sont en millisecondes sur une même horloge, sauf mention contraire.
 */

/**
 * Calibrage (§12.5) : 16 clics à taper à 100 à la noire, après une mesure d'élan. Sur le
 * prototype, toutes les mesures à 100 étaient régulières, la moitié à 80, aucune à 60.
 */
export const CALIBRATION = {
  bpm: 100,
  countIn: 4,
  clicks: 16,
  /** Au-delà de cet écart-type, le calibrage est à refaire. */
  maxSdMs: 40,
  /** Part des clics à taper pour que la mesure compte. */
  minShare: 0.75,
} as const;

export interface CalibrationClicks {
  /** Clics à jouer : l'élan, puis ceux à taper, le premier de chaque mesure accentué. */
  events: NoteEvent[];
  /** Instants des clics à taper, en secondes depuis le début. */
  expected: number[];
  /** Durée d'un temps, en secondes. */
  beat: number;
}

export function calibrationClicks(
  bpm: number = CALIBRATION.bpm,
  countIn: number = CALIBRATION.countIn,
  clicks: number = CALIBRATION.clicks,
): CalibrationClicks {
  const beat = beatSeconds(bpm);
  const events = Array.from({ length: countIn + clicks }, (_, i): NoteEvent => {
    const accent = i % 4 === 0;
    return {
      midi: accent ? CLICK.accentMidi : CLICK.beatMidi,
      start: i * beat,
      duration: CLICK.duration,
      velocity: accent ? CLICK.accentVelocity : CLICK.beatVelocity,
      instrument: 'click',
    };
  });
  const expected = Array.from({ length: clicks }, (_, i) => (countIn + i) * beat);
  return { events, expected, beat };
}

/** Fenêtre d'une attaque : une frappe s'y apparie de `beforeMs` avant à `afterMs` après. */
export interface TapWindow {
  beforeMs: number;
  afterMs: number;
}

/**
 * Fenêtre du calibrage : un quart de temps avant le clic, trois quarts après. Le son
 * arrive en retard (jusqu'à 300 ms avec des écouteurs Bluetooth) et la frappe le suit :
 * une fenêtre centrée l'attribuerait au clic suivant.
 */
export function calibrationWindow(beatMs: number): TapWindow {
  return { beforeMs: beatMs / 4, afterMs: (beatMs * 3) / 4 };
}

export interface TapMatch {
  /** Écart de chaque attaque attendue à sa frappe (positif : en retard), null si manquée. */
  offsetsMs: (number | null)[];
  /** Frappes appariées à aucune attaque. */
  extraTaps: number;
}

/**
 * Apparie les frappes aux attaques attendues : les paires les plus proches d'abord, une
 * frappe par attaque au plus, chacune dans la fenêtre de son attaque.
 */
export function matchTaps(
  expected: readonly number[],
  taps: readonly number[],
  window: TapWindow,
): TapMatch {
  const pairs: { attack: number; tap: number; offset: number }[] = [];
  expected.forEach((at, attack) => {
    taps.forEach((time, tap) => {
      const offset = time - at;
      if (offset >= -window.beforeMs && offset <= window.afterMs) {
        pairs.push({ attack, tap, offset });
      }
    });
  });
  pairs.sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset) || a.tap - b.tap);
  const offsetsMs: (number | null)[] = expected.map(() => null);
  const used = new Set<number>();
  for (const { attack, tap, offset } of pairs) {
    if (offsetsMs[attack] !== null || used.has(tap)) continue;
    offsetsMs[attack] = offset;
    used.add(tap);
  }
  return { offsetsMs, extraTaps: taps.length - used.size };
}

export interface TapStats {
  /** Frappes appariées. */
  count: number;
  medianMs: number;
  meanMs: number;
  /** Écart-type (de l'échantillon). */
  sdMs: number;
  /** Écarts absolus à la médiane : la moitié, 90 % et 95 % des frappes en deçà, et le plus grand. */
  spreadMs: { p50: number; p90: number; p95: number; max: number };
  /** Pente des écarts, en ms par attaque : positive, on ralentit ; négative, on accélère. */
  driftMs: number;
}

function median(sorted: readonly number[]): number {
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** Centile au rang le plus proche, sur des valeurs triées. */
function percentile(sorted: readonly number[], share: number): number {
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
}

/** Statistiques des écarts appariés ; null avec moins de deux frappes. */
export function tapStats(offsetsMs: readonly (number | null)[]): TapStats | null {
  const points = offsetsMs.flatMap((offset, index) => (offset === null ? [] : [{ index, offset }]));
  const count = points.length;
  if (count < 2) return null;
  const values = points.map(({ offset }) => offset);
  const sorted = [...values].sort((a, b) => a - b);
  const medianMs = median(sorted);
  const meanMs = values.reduce((sum, value) => sum + value, 0) / count;
  const sdMs = Math.sqrt(
    values.reduce((sum, value) => sum + (value - meanMs) ** 2, 0) / (count - 1),
  );
  const spread = values.map((value) => Math.abs(value - medianMs)).sort((a, b) => a - b);
  const meanIndex = points.reduce((sum, { index }) => sum + index, 0) / count;
  const covariance = points.reduce(
    (sum, { index, offset }) => sum + (index - meanIndex) * (offset - meanMs),
    0,
  );
  const variance = points.reduce((sum, { index }) => sum + (index - meanIndex) ** 2, 0);
  return {
    count,
    medianMs,
    meanMs,
    sdMs,
    spreadMs: {
      p50: percentile(spread, 0.5),
      p90: percentile(spread, 0.9),
      p95: percentile(spread, 0.95),
      max: spread[spread.length - 1] ?? 0,
    },
    driftMs: variance === 0 ? 0 : covariance / variance,
  };
}

/** Part des frappes appariées à moins de `toleranceMs` de `centerMs`. */
export function shareWithin(
  offsetsMs: readonly (number | null)[],
  centerMs: number,
  toleranceMs: number,
): number {
  const values = offsetsMs.filter((offset): offset is number => offset !== null);
  if (values.length === 0) return 0;
  return values.filter((value) => Math.abs(value - centerMs) <= toleranceMs).length / values.length;
}

/** `ok` : décalage utilisable ; `incomplete` : trop de clics manqués ; `irregular` : à refaire. */
export type CalibrationVerdict = 'ok' | 'incomplete' | 'irregular';

export interface CalibrationResult extends TapMatch {
  stats: TapStats | null;
  verdict: CalibrationVerdict;
  /** Frappes hors des clics à taper (pendant l'élan, ou après le dernier). */
  ignoredTaps: number;
}

/**
 * Juge un calibrage : les frappes de l'élan et celles d'après le dernier clic sont
 * écartées, les autres appariées aux clics à taper.
 */
export function evaluateCalibration(
  expected: readonly number[],
  taps: readonly number[],
  beatMs: number,
): CalibrationResult {
  const window = calibrationWindow(beatMs);
  const first = (expected[0] ?? 0) - window.beforeMs;
  const last = (expected[expected.length - 1] ?? 0) + window.afterMs;
  const kept = taps.filter((time) => time >= first && time <= last);
  const match = matchTaps(expected, kept, window);
  const stats = tapStats(match.offsetsMs);
  return {
    ...match,
    stats,
    verdict: calibrationVerdict(match.offsetsMs.length, stats),
    ignoredTaps: taps.length - kept.length,
  };
}

/** Jugement d'un calibrage de `clicks` clics à taper, d'après les statistiques des écarts. */
export function calibrationVerdict(clicks: number, stats: TapStats | null): CalibrationVerdict {
  if (!stats || stats.count < Math.ceil(CALIBRATION.minShare * clicks)) return 'incomplete';
  return stats.sdMs > CALIBRATION.maxSdMs ? 'irregular' : 'ok';
}

/** Relevé simultané des deux horloges (§12.8). */
export interface ClockReading {
  /** `performance.now()`, en ms : l'horloge des événements de frappe. */
  performanceTime: number;
  /** Horloge audio (`currentTime`) au même instant, en secondes. */
  contextTime: number;
  /** `getOutputTimestamp()` : l'instant audio qui sort de l'appareil, et quand. */
  output: { contextTime: number; performanceTime: number } | null;
  /** Latences annoncées par le navigateur, en secondes. */
  baseLatency: number;
  outputLatency: number;
}

export interface ClockOrigins {
  /** Instant `performance.now()` (ms) où l'horloge audio marque 0 : un son y est planifié. */
  scheduledMs: number;
  /** Le même, quand le son sort de l'appareil d'après le navigateur ; null s'il ne le dit pas. */
  heardMs: number | null;
}

/**
 * Origines de l'horloge audio sur celle des frappes. L'horloge audio avance par blocs :
 * le relevé le plus tôt après un bloc est le plus juste, d'où le minimum. L'horodatage de
 * sortie, plus régulier, est pris en médiane.
 */
export function clockOrigins(readings: readonly ClockReading[]): ClockOrigins | null {
  if (readings.length === 0) return null;
  const scheduledMs = readings.reduce(
    (earliest, { performanceTime, contextTime }) =>
      Math.min(earliest, performanceTime - contextTime * 1000),
    Infinity,
  );
  const heard = readings
    .flatMap(({ output }) =>
      output && output.contextTime > 0 && output.performanceTime > 0
        ? [output.performanceTime - output.contextTime * 1000]
        : [],
    )
    .sort((a, b) => a - b);
  return { scheduledMs, heardMs: heard.length > 0 ? median(heard) : null };
}

/**
 * Tolérances des attaques tapées (§12.5) : une attaque est en place à moins de
 * min(`inPlaceMaxMs` ; `inPlaceShare` de la plus courte durée de la mesure), précise à
 * moins de `preciseShare` de cette tolérance. Fixées d'après les mesures du prototype
 * (`taps.measures.ts`) : une fois calibrées, 90 % des frappes tombent à moins de 43 ms et
 * la moitié à moins de 18 ms, sous le cas le plus serré (59 et 30 ms, doubles à 76).
 */
export interface TapTolerances {
  inPlaceMaxMs: number;
  inPlaceShare: number;
  preciseShare: number;
}

export const TAP_TOLERANCES: Readonly<TapTolerances> = {
  inPlaceMaxMs: 80,
  inPlaceShare: 0.3,
  preciseShare: 0.5,
};

export interface AttackTolerances {
  inPlaceMs: number;
  preciseMs: number;
}

/** Tolérances d'une mesure dont la plus courte durée est `shortestMs`. */
export function attackTolerances(
  shortestMs: number,
  tolerances: Readonly<TapTolerances> = TAP_TOLERANCES,
): AttackTolerances {
  const inPlaceMs = Math.min(tolerances.inPlaceMaxMs, tolerances.inPlaceShare * shortestMs);
  return { inPlaceMs, preciseMs: inPlaceMs * tolerances.preciseShare };
}

/** `precise` est aussi en place ; `off` : frappée, mais hors de la tolérance. */
export type AttackJudgement = 'precise' | 'inPlace' | 'off' | 'missed';

export function judgeAttack(
  offsetMs: number | null,
  tolerances: AttackTolerances,
): AttackJudgement {
  if (offsetMs === null) return 'missed';
  const distance = Math.abs(offsetMs);
  if (distance <= tolerances.preciseMs) return 'precise';
  return distance <= tolerances.inPlaceMs ? 'inPlace' : 'off';
}

export interface TapEvaluation extends TapMatch {
  tolerances: AttackTolerances;
  judgements: AttackJudgement[];
}

/**
 * Évalue des frappes sur des attaques attendues : chaque frappe, corrigée du décalage de
 * l'appareil (`tapOffsetMs`, issu du calibrage), est appariée à l'attaque la plus proche,
 * à moins d'une demi-durée la plus courte ; les autres sont en trop.
 */
export function evaluateTaps(
  expected: readonly number[],
  taps: readonly number[],
  options: { tapOffsetMs: number; shortestMs: number; tolerances?: Readonly<TapTolerances> },
): TapEvaluation {
  const half = options.shortestMs / 2;
  const match = matchTaps(
    expected,
    taps.map((time) => time - options.tapOffsetMs),
    { beforeMs: half, afterMs: half },
  );
  const tolerances = attackTolerances(options.shortestMs, options.tolerances);
  return {
    ...match,
    tolerances,
    judgements: match.offsetsMs.map((offset) => judgeAttack(offset, tolerances)),
  };
}

/** Une mesure du prototype : `group` réunit un appareil et une sortie du son. */
export interface ToleranceSample {
  group: string;
  offsetsMs: readonly (number | null)[];
}

export interface ToleranceSuggestion {
  /** Mesures régulières retenues, et groupes (appareil et sortie) qu'elles couvrent. */
  runs: number;
  groups: number;
  /** Plus petite tolérance qui garde 90 % des frappes en place, dans le pire groupe. */
  inPlaceFloorMs: number;
  /** La même pour la moitié des frappes : en deçà, « précise » ne dirait rien. */
  preciseFloorMs: number;
  /** Groupe qui fixe le plancher « en place ». */
  worstGroup: string;
}

/**
 * Tolérances suggérées par les mesures du prototype. Seules les mesures régulières
 * comptent (verdict du calibrage). Dans chaque groupe, le décalage de l'appareil est la
 * médiane des décalages de ses mesures, comme un calibrage fait un autre jour : l'écart
 * de chaque frappe à ce décalage réunit l'irrégularité des frappes et celle d'une mesure
 * à l'autre. Null sans mesure régulière.
 */
export function suggestTolerances(
  samples: readonly ToleranceSample[],
  clicks: number = CALIBRATION.clicks,
): ToleranceSuggestion | null {
  const groups = new Map<string, { medians: number[]; offsets: number[] }>();
  let runs = 0;
  for (const { group, offsetsMs } of samples) {
    const stats = tapStats(offsetsMs);
    if (calibrationVerdict(clicks, stats) !== 'ok' || !stats) continue;
    runs += 1;
    const entry = groups.get(group) ?? { medians: [], offsets: [] };
    entry.medians.push(stats.medianMs);
    entry.offsets.push(...offsetsMs.filter((offset): offset is number => offset !== null));
    groups.set(group, entry);
  }
  if (runs === 0) return null;
  const floors = [...groups].map(([group, { medians, offsets }]) => {
    const offset = median([...medians].sort((a, b) => a - b));
    const spread = offsets.map((value) => Math.abs(value - offset)).sort((a, b) => a - b);
    return { group, p90: percentile(spread, 0.9), p50: percentile(spread, 0.5) };
  });
  const worst = floors.reduce((a, b) => (b.p90 > a.p90 ? b : a));
  return {
    runs,
    groups: groups.size,
    inPlaceFloorMs: worst.p90,
    preciseFloorMs: Math.max(...floors.map(({ p50 }) => p50)),
    worstGroup: worst.group,
  };
}
