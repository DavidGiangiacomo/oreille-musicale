// Pulsation intérieure (docs/DESIGN.md §12.6) : le métronome joue, puis se tait ; on
// tape chaque temps sans s'arrêter, et le clic revient pour vérifier. Fonctions pures :
// paliers, série à jouer, évaluation des frappes, réponses du journal et progression.
import type { TrackId } from '../curriculum';
import type { NoteEvent } from '../exercise/rendition';
import type { Attempt } from '../journal';
import { studyDay } from '../srs/time';
import { beatSeconds, CLICK } from './bar';
import { matchTaps, tapStats } from './taps';

/** Temps où le clic se fait entendre : tous, les 2 et 4, ou le premier seulement. */
export type PulseClicks = 'all' | 'backbeat' | 'downbeat';

export interface PulseLevel {
  /** Numéro du palier, de 1 à 8. */
  level: number;
  /** Tempo à la noire. */
  bpm: number;
  clicks: PulseClicks;
  /** Mesures de silence par cycle. */
  silenceBars: number;
}

/** Les 8 paliers du §12.6 : les tempos lents viennent en dernier. */
export const PULSE_LEVELS: readonly PulseLevel[] = [
  { level: 1, bpm: 80, clicks: 'all', silenceBars: 1 },
  { level: 2, bpm: 80, clicks: 'all', silenceBars: 2 },
  { level: 3, bpm: 80, clicks: 'all', silenceBars: 4 },
  { level: 4, bpm: 80, clicks: 'backbeat', silenceBars: 4 },
  { level: 5, bpm: 80, clicks: 'downbeat', silenceBars: 4 },
  { level: 6, bpm: 60, clicks: 'all', silenceBars: 4 },
  { level: 7, bpm: 60, clicks: 'backbeat', silenceBars: 8 },
  { level: 8, bpm: 50, clicks: 'downbeat', silenceBars: 8 },
];

export const PULSE = {
  beatsPerBar: 4,
  /** Mesure d'élan, clic sur chaque temps quel que soit le palier : elle donne le tempo. */
  countInBars: 1,
  /** Mesures où le métronome joue, au début de chaque cycle. */
  clickBars: 2,
  cycles: 4,
  /** Un retour est juste à moins de cette part d'un temps (75 ms à 80 à la noire). */
  returnShare: 0.1,
  /** Un palier est franchi après `passNeeded` séries réussies sur les `passWindow` dernières. */
  passWindow: 4,
  passNeeded: 3,
  /** Une fois le dernier palier franchi, une série par semaine suffit. */
  maintenanceDays: 7,
} as const;

/** Les temps de la mesure (0 = premier) où le clic se fait entendre. */
export const CLICKED_BEATS: Readonly<Record<PulseClicks, readonly number[]>> = {
  all: [0, 1, 2, 3],
  backbeat: [1, 3],
  downbeat: [0],
};

export function pulseLevel(level: number): PulseLevel | null {
  return PULSE_LEVELS.find((entry) => entry.level === level) ?? null;
}

export function pulseCompetenceId(level: number): string {
  return `pls:${level}`;
}

export function parsePulseCompetence(id: string): number | null {
  const match = /^pls:([1-8])$/.exec(id);
  return match ? Number(match[1]) : null;
}

/** Partie d'un cycle : métronome, silence ; `end` : la mesure finale, où le clic revient. */
export type PulsePart = 'click' | 'silence' | 'end';

export interface PulseBeat {
  /** Instant du temps, en secondes depuis le début de la série (élan compris). */
  at: number;
  /** Cycle du temps (0 à 3) ; la mesure finale compte dans le dernier. */
  cycle: number;
  part: PulsePart;
  /** Le clic se fait entendre sur ce temps. */
  clicked: boolean;
}

export interface PulseSeries {
  level: PulseLevel;
  bpm: number;
  /** Durée d'un temps, en secondes. */
  beat: number;
  /** Clics à jouer, élan compris. */
  events: NoteEvent[];
  /** Temps à taper, après l'élan. */
  beats: PulseBeat[];
  /** Rang dans `beats` du retour de chaque cycle : le premier temps où le clic revient. */
  returns: number[];
  /** Instant du premier temps à taper, en secondes. */
  firstBeat: number;
  /** Instant de la fin de la série : un demi-temps après le dernier temps. */
  end: number;
}

function clickEvent(at: number, accent: boolean): NoteEvent {
  return {
    midi: accent ? CLICK.accentMidi : CLICK.beatMidi,
    start: at,
    duration: CLICK.duration,
    velocity: accent ? CLICK.accentVelocity : CLICK.beatVelocity,
    instrument: 'click',
  };
}

/**
 * Une série (§12.6) : une mesure d'élan, puis 4 cycles faits de 2 mesures de métronome
 * et des mesures de silence du palier, puis une mesure finale où le clic revient, pour
 * juger le dernier retour. Le tempo est celui du palier, ou celui choisi en entraînement libre.
 */
export function pulseSeries(level: PulseLevel, bpm: number = level.bpm): PulseSeries {
  const beat = beatSeconds(bpm);
  const perBar = PULSE.beatsPerBar;
  const clicked = CLICKED_BEATS[level.clicks];
  const countIn = PULSE.countInBars * perBar;
  const events: NoteEvent[] = Array.from({ length: countIn }, (_, i) =>
    clickEvent(i * beat, i % perBar === 0),
  );
  const beats: PulseBeat[] = [];
  const returns: number[] = [];
  const pushBar = (cycle: number, part: PulsePart) => {
    for (let i = 0; i < perBar; i++) {
      const at = (countIn + beats.length) * beat;
      const isClicked = part !== 'silence' && clicked.includes(i);
      if (isClicked) events.push(clickEvent(at, i === 0));
      beats.push({ at, cycle, part, clicked: isClicked });
    }
  };
  const markReturn = () => returns.push(beats.length + (clicked[0] ?? 0));
  for (let cycle = 0; cycle < PULSE.cycles; cycle++) {
    if (cycle > 0) markReturn();
    for (let bar = 0; bar < PULSE.clickBars; bar++) pushBar(cycle, 'click');
    for (let bar = 0; bar < level.silenceBars; bar++) pushBar(cycle, 'silence');
  }
  markReturn();
  pushBar(PULSE.cycles - 1, 'end');
  const lastBeat = beats[beats.length - 1]?.at ?? 0;
  return {
    level,
    bpm,
    beat,
    events,
    beats,
    returns,
    firstBeat: countIn * beat,
    end: lastBeat + beat / 2,
  };
}

export interface PulseCycleResult {
  /** Écart de chaque temps du cycle (métronome, silence ; la mesure finale pour le dernier). */
  offsetsMs: (number | null)[];
  extraTaps: number;
  /** Écart au retour (positif : en retard), null si la frappe manque. */
  returnMs: number | null;
  /** Retour à moins de `PULSE.returnShare` d'un temps. */
  returned: boolean;
  /** Pente des écarts pendant le silence, en ms par temps (négative : on accélère). */
  driftMs: number | null;
  /** Tempo des frappes pendant le silence, à la noire. */
  silenceBpm: number | null;
}

export interface PulseResult {
  /** Écart de chaque temps à taper, frappes corrigées du décalage de l'appareil. */
  offsetsMs: (number | null)[];
  extraTaps: number;
  cycles: PulseCycleResult[];
  /** Tolérance d'un retour, en ms. */
  returnToleranceMs: number;
  /** Chaque retour est juste. */
  success: boolean;
  /** Pente moyenne des écarts pendant les silences, en ms par temps. */
  driftMs: number | null;
}

/**
 * Juge une série. `taps` : instants des frappes en ms depuis le début de la série, sur
 * l'horloge des clics planifiés ; `tapOffsetMs`, le décalage de l'appareil (calibrage),
 * en est retranché. Chaque frappe s'apparie au temps le plus proche, à moins d'un
 * demi-temps ; les frappes de l'élan et celles d'après la série ne comptent pas.
 */
export function evaluatePulse(
  series: PulseSeries,
  taps: readonly number[],
  tapOffsetMs: number,
): PulseResult {
  const beatMs = series.beat * 1000;
  const half = beatMs / 2;
  const corrected = taps.map((time) => time - tapOffsetMs);
  const cycles: PulseCycleResult[] = [];
  const offsetsMs: (number | null)[] = [];
  let extraTaps = 0;
  for (let cycle = 0; cycle < PULSE.cycles; cycle++) {
    const indices = series.beats.flatMap((beat, index) => (beat.cycle === cycle ? [index] : []));
    const expected = indices.map((index) => (series.beats[index]?.at ?? 0) * 1000);
    const from = (expected[0] ?? 0) - half;
    const to = (expected[expected.length - 1] ?? 0) + half;
    const inCycle = corrected.filter((time) => time >= from && time < to);
    const match = matchTaps(expected, inCycle, { beforeMs: half, afterMs: half });
    offsetsMs.push(...match.offsetsMs);
    extraTaps += match.extraTaps;
    cycles.push({
      offsetsMs: match.offsetsMs,
      extraTaps: match.extraTaps,
      returnMs: null,
      returned: false,
      driftMs: null,
      silenceBpm: null,
    });
  }
  const returnToleranceMs = PULSE.returnShare * beatMs;
  const slopes: number[] = [];
  cycles.forEach((cycle, index) => {
    const returnIndex = series.returns[index];
    const returnMs = returnIndex === undefined ? null : (offsetsMs[returnIndex] ?? null);
    const silence = series.beats.flatMap((beat, i) =>
      beat.cycle === index && beat.part === 'silence' ? [offsetsMs[i] ?? null] : [],
    );
    const drift = tapStats(silence)?.driftMs ?? null;
    if (drift !== null) slopes.push(drift);
    cycle.returnMs = returnMs;
    cycle.returned = returnMs !== null && Math.abs(returnMs) <= returnToleranceMs;
    cycle.driftMs = drift;
    cycle.silenceBpm = drift === null || beatMs + drift <= 0 ? null : 60_000 / (beatMs + drift);
  });
  return {
    offsetsMs,
    extraTaps,
    cycles,
    returnToleranceMs,
    success: cycles.every((cycle) => cycle.returned),
    driftMs: slopes.length === 0 ? null : slopes.reduce((a, b) => a + b, 0) / slopes.length,
  };
}

export interface PulseAttemptContext {
  newId: () => string;
  sessionId: string;
  /** Instant (ms depuis l'époque) du retour de chaque cycle. */
  returnAt: (cycle: number) => number;
}

/**
 * Réponses du journal : une par cycle, hors FSRS (`activity: 'pulse'`, compétence
 * `pls:<palier>`), juste quand le retour l'est. Elles partagent un `questionId` : la série.
 */
export function pulseAttempts(
  series: PulseSeries,
  result: PulseResult,
  context: PulseAttemptContext,
): Attempt[] {
  const questionId = context.newId();
  const cycleMs = Math.round(
    series.beats.filter((beat) => beat.cycle === 0).length * series.beat * 1000,
  );
  return result.cycles.map((cycle, index) => ({
    id: context.newId(),
    sessionId: context.sessionId,
    at: Math.round(context.returnAt(index)),
    activity: 'pulse',
    competenceId: pulseCompetenceId(series.level.level),
    questionId,
    rendition: {
      midi: [],
      spelling: [],
      presentation: 'click',
      instrument: 'click',
      tempo: 'normal',
      bpm: series.bpm,
      meter: '4/4',
    },
    answer: {
      type: 'pulse',
      offsetsMs: cycle.offsetsMs.map((offset) => (offset === null ? null : Math.round(offset))),
      returnMs: cycle.returnMs === null ? null : Math.round(cycle.returnMs),
      extraTaps: cycle.extraTaps,
    },
    correct: cycle.returned,
    responseTimeMs: cycleMs,
    replays: 0,
    helpUsed: false,
  }));
}

/** Une série du journal. */
export interface PulseSeriesRecord {
  id: string;
  /** Instant du dernier retour. */
  at: number;
  level: number;
  bpm: number;
  /** Les 4 retours sont justes. */
  success: boolean;
}

/** Séries de pulsation du journal, dans l'ordre chronologique. */
export function pulseSeriesOf(attempts: readonly Attempt[]): PulseSeriesRecord[] {
  const groups = new Map<string, Attempt[]>();
  for (const attempt of attempts) {
    if (attempt.activity !== 'pulse' || !attempt.questionId) continue;
    if (parsePulseCompetence(attempt.competenceId) === null) continue;
    groups.set(attempt.questionId, [...(groups.get(attempt.questionId) ?? []), attempt]);
  }
  return [...groups]
    .map(([id, list]) => ({
      id,
      at: Math.max(...list.map((attempt) => attempt.at)),
      level: parsePulseCompetence(list[0]!.competenceId)!,
      bpm: list[0]!.rendition.bpm ?? 0,
      success: list.length === PULSE.cycles && list.every((attempt) => attempt.correct),
    }))
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

export interface PulseLevelProgress {
  level: PulseLevel;
  passed: boolean;
  /** Séries réussies parmi les 4 dernières au tempo du palier. */
  recentSuccesses: number;
  recentCount: number;
}

/**
 * Progression par palier. Seules comptent les séries au tempo du palier (l'entraînement
 * libre permet d'en changer) ; un palier franchi le reste.
 */
export function pulseProgress(series: readonly PulseSeriesRecord[]): PulseLevelProgress[] {
  return PULSE_LEVELS.map((level) => {
    const own = series.filter((entry) => entry.level === level.level && entry.bpm === level.bpm);
    let passed = false;
    own.forEach((_, index) => {
      const window = own.slice(Math.max(0, index + 1 - PULSE.passWindow), index + 1);
      if (window.filter((entry) => entry.success).length >= PULSE.passNeeded) passed = true;
    });
    const recent = own.slice(-PULSE.passWindow);
    return {
      level,
      passed,
      recentSuccesses: recent.filter((entry) => entry.success).length,
      recentCount: recent.length,
    };
  });
}

/** Palier en cours : le premier non franchi, ou null quand tous le sont. */
export function currentPulseLevel(progress: readonly PulseLevelProgress[]): PulseLevel | null {
  return progress.find((entry) => !entry.passed)?.level ?? null;
}

/** Parcours de rythme : l'un d'eux actif, la séance du jour commence par la pulsation. */
export function rhythmTrackActive(activeTracks: readonly TrackId[]): boolean {
  return activeTracks.includes('rhythm') || activeTracks.includes('rhythm6');
}

/**
 * Série de la séance du jour (§12.6), quand un parcours de rythme est actif : au palier
 * en cours, si aucune série n'a été faite ce jour-là ; une fois tous les paliers
 * franchis, au dernier, si aucune ne l'a été depuis une semaine. Null sinon.
 */
export function dailyPulse(
  attempts: readonly Attempt[],
  at: number,
  rhythmActive: boolean,
): PulseLevel | null {
  if (!rhythmActive) return null;
  const series = pulseSeriesOf(attempts);
  const current = currentPulseLevel(pulseProgress(series));
  const today = studyDay(at);
  if (current) return series.some((entry) => studyDay(entry.at) === today) ? null : current;
  const since = at - PULSE.maintenanceDays * 86_400_000;
  const recent = series.some((entry) => entry.at > since);
  return recent ? null : (PULSE_LEVELS[PULSE_LEVELS.length - 1] ?? null);
}
