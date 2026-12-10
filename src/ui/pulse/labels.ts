import { PULSE, type PulseClicks, type PulseLevel } from '../../core/rhythm/pulse';

/** Pulsation intérieure (§12.6) : ce que dit l'écran de chaque palier. */
export const CLICK_LABELS: Readonly<Record<PulseClicks, string>> = {
  all: 'clic sur chaque temps',
  backbeat: 'clic sur les temps 2 et 4',
  downbeat: 'clic sur le temps 1',
};

export function barsLabel(bars: number): string {
  return `${bars} mesure${bars > 1 ? 's' : ''}`;
}

export function silenceLabel(bars: number): string {
  return `${barsLabel(bars)} de silence`;
}

/** « 80 à la noire · clic sur chaque temps · 2 mesures de silence ». */
export function levelDescription(level: PulseLevel, bpm: number = level.bpm): string {
  return [`${bpm} à la noire`, CLICK_LABELS[level.clicks], silenceLabel(level.silenceBars)].join(
    ' · ',
  );
}

/** Durée d'une série, en secondes, élan compris. */
export function seriesSeconds(level: PulseLevel, bpm: number = level.bpm): number {
  const bars = PULSE.countInBars + PULSE.cycles * (PULSE.clickBars + level.silenceBars) + 1;
  return Math.round((bars * PULSE.beatsPerBar * 60) / bpm);
}

export function durationLabel(seconds: number): string {
  if (seconds < 90) return `${seconds} s`;
  const minutes = Math.round(seconds / 30) / 2;
  return `${String(minutes).replace('.', ',')} min`;
}

/** Tempo arrondi à l’unité. */
export function bpmLabel(bpm: number): string {
  return String(Math.round(bpm));
}
