import type { Settings } from '../core/journal';
import type {
  IntervalPresentation,
  Presentation,
  RhythmPresentation,
  TimbreId,
} from '../core/exercise/rendition';
import type { RhythmFamily } from '../core/rhythm/meter';
import { formatNote, INTERVALS, type IntervalCode, type NoteName } from '../core/theory';

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** « Tierce mineure », « Triton »… */
export function intervalName(code: IntervalCode): string {
  return capitalize(INTERVALS[code].name);
}

/** Titre d'une série : « Intervalles ascendants ». */
export function presentationTitle(presentation: IntervalPresentation): string {
  return {
    asc: 'Intervalles ascendants',
    desc: 'Intervalles descendants',
    harm: 'Intervalles harmoniques',
  }[presentation];
}

/** Nom de chaque timbre, dans les réglages et pour les timbres variés. */
export const TIMBRE_LABELS: Readonly<Record<TimbreId, string>> = {
  piano: 'Piano',
  vibraphone: 'Vibraphone',
  strings: 'Cordes',
  pure: 'Son pur',
};

/** Présentation d'une dictée rythmique : « avec métronome ». */
export function rhythmPresentationLabel(presentation: RhythmPresentation): string {
  return { click: 'avec métronome', count: 'décompte seul', melody: 'en mélodie' }[presentation];
}

/**
 * Titre d'une série de dictées : « Dictée rythmique · avec métronome », ou « Dictée
 * rythmique en 6/8 · décompte seul » en ternaire.
 */
export function rhythmTitle(
  presentation: RhythmPresentation,
  family: RhythmFamily = 'rhy',
): string {
  const meter = family === 'rh6' ? ' en 6/8' : '';
  return `Dictée rythmique${meter} · ${rhythmPresentationLabel(presentation)}`;
}

/** « Tierce mineure ascendante », « Triton descendant »… */
export function describeInterval(code: IntervalCode, presentation: IntervalPresentation): string {
  const masculine = code === 'TT';
  const qualifier = {
    asc: masculine ? 'ascendant' : 'ascendante',
    desc: masculine ? 'descendant' : 'descendante',
    harm: 'harmonique',
  }[presentation];
  return `${intervalName(code)} ${qualifier}`;
}

/**
 * Notes selon les préférences : « Ré3 → Fa♯3 » (mélodique, arpégé) ou « Ré3 + Fa♯3 »
 * (harmonique, plaqué).
 */
export function formatNotes(
  notes: readonly NoteName[],
  presentation: Presentation,
  settings: Pick<Settings, 'noteNames' | 'octaveConvention'>,
): string {
  return notes
    .map((note) =>
      formatNote(note, { naming: settings.noteNames, octave: settings.octaveConvention }),
    )
    .join(
      presentation === 'asc' || presentation === 'desc' || presentation === 'arp' ? ' → ' : ' + ',
    );
}

export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`;
}
