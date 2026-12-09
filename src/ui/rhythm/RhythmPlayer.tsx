import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { NoteEvent } from '../../core/exercise/rendition';
import { barEvents, type BarMetrics, type BarResult, type RhythmBar } from '../../core/rhythm/bar';
import { followMelody } from '../../core/rhythm/melody';
import { CELLS, type RhythmCell } from '../../core/rhythm/cells';
import { SIGNATURES } from '../../core/rhythm/meter';
import { audioEngine } from '../audio';
import { TIMBRE_LABELS } from '../format';
import { answerIndexForCode, keyHint } from '../question/keys';
import { useSettings } from '../settings/settingsContext';
import { muted, primaryButton, secondaryButton } from '../styles';
import { CellGlyph } from './CellGlyph';
import { cellSyllables } from './syllables';

/** Délai avant la mesure suivante après une mesure juste (passage automatique). */
const AUTO_ADVANCE_DELAY_MS = 1200;
/** « Réécouter plus lentement » : aux trois quarts du tempo (§12.4). */
const SLOW_FACTOR = 0.75;

export interface RhythmPlayerProps {
  bar: RhythmBar;
  /** Résultat une fois la mesure validée ; null tant qu'on l'écrit. */
  result: BarResult | null;
  onAnswer: (answers: RhythmCell[], metrics: BarMetrics) => void;
  onNext: () => void;
  /** Annonce pour les lecteurs d'écran : « Mesure 3 sur 10 ». */
  announcement: string;
  allowAutoAdvance?: boolean;
  nextLabel?: string;
  /** Test : correction sans écoutes comparées, pour garder le rythme. */
  brief?: boolean;
}

interface Draft {
  answers: (RhythmCell | null)[];
  /** Case en cours : la prochaine cellule choisie la remplit. */
  cursor: number;
}

/** Après avoir rempli une case : la prochaine case vide, de préférence plus loin. */
function nextCursor(answers: readonly (RhythmCell | null)[], from: number): number {
  const after = answers.findIndex((answer, i) => i > from && answer === null);
  if (after >= 0) return after;
  const before = answers.findIndex((answer) => answer === null);
  return before >= 0 ? before : Math.min(from + 1, answers.length - 1);
}

/**
 * Une dictée rythmique (§12.4) : décompte et mesure joués d'office, puis la mesure
 * s'écrit case par case avec les cellules proposées. Le temps de réponse court de
 * la fin de la première écoute à la validation.
 * Raccourcis : Espace réécoute, chiffres choisissent, Retour arrière efface,
 * flèches changent de case, Entrée valide puis continue.
 */
export function RhythmPlayer({
  bar,
  result,
  onAnswer,
  onNext,
  announcement,
  allowAutoAdvance = true,
  nextLabel = 'Mesure suivante',
  brief = false,
}: RhythmPlayerProps) {
  const { settings } = useSettings();
  const [draft, setDraft] = useState<Draft>(() => ({
    answers: bar.cells.map(() => null),
    cursor: 0,
  }));
  const firstPlaybackEnd = useRef<number | null>(null);
  const replays = useRef(0);
  const helpUsed = useRef(false);
  const replayButton = useRef<HTMLButtonElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const asking = result === null;
  const complete = draft.answers.every((answer) => answer !== null);
  const correctBeats = result?.correct.filter(Boolean).length ?? 0;
  const perfect = result !== null && correctBeats === bar.cells.length;
  const autoAdvancing = perfect && settings.autoAdvance && allowAutoAdvance;
  const showSyllables = settings.rhythmSyllables === 'takadimi';
  const several = bar.bars > 1;

  function play(events: readonly NoteEvent[]) {
    return audioEngine.play(events, { instrument: settings.instrument });
  }

  /**
   * Une mesure jouée comme la question : même note (ou même mélodie, que les attaques
   * suivent dans le temps), même présentation, décompte compris.
   */
  function eventsOf(cells: readonly RhythmCell[], bpm = bar.bpm) {
    const pitches = bar.melody ? followMelody(bar.cells, bar.melody.pitches, cells) : null;
    return barEvents({
      cells,
      bpm,
      midi: bar.midi,
      presentation: bar.presentation,
      pitches,
      signature: bar.meter,
      instrument: bar.timbre,
    }).events;
  }

  function replay() {
    play(bar.events);
    if (asking) replays.current += 1;
  }

  function replaySlowly() {
    play(eventsOf(bar.cells, Math.round(bar.bpm * SLOW_FACTOR)));
    if (asking) helpUsed.current = true;
  }

  function choose(cell: RhythmCell) {
    if (!asking) return;
    setDraft(({ answers, cursor }) => {
      const filled = answers.map((answer, i) => (i === cursor ? cell : answer));
      return { answers: filled, cursor: nextCursor(filled, cursor) };
    });
  }

  function erase() {
    if (!asking) return;
    setDraft(({ answers, cursor }) => {
      // Case vide : on revient effacer la précédente.
      const target = answers[cursor] === null && cursor > 0 ? cursor - 1 : cursor;
      return {
        answers: answers.map((answer, i) => (i === target ? null : answer)),
        cursor: target,
      };
    });
  }

  function moveCursor(cursor: number) {
    if (!asking) return;
    setDraft((current) => ({
      ...current,
      cursor: Math.max(0, Math.min(current.answers.length - 1, cursor)),
    }));
  }

  function validate() {
    if (!asking || !complete) return;
    const end = firstPlaybackEnd.current;
    onAnswer(draft.answers as RhythmCell[], {
      // Valider avant la fin du son compte pour un temps nul.
      responseTimeMs: end === null ? 0 : Math.max(0, performance.now() - end),
      replays: replays.current,
      helpUsed: helpUsed.current,
    });
  }

  // Lecture d'office de chaque nouvelle mesure (le parent remonte le composant).
  const playBar = useEffectEvent(() => {
    firstPlaybackEnd.current = play(bar.events).notesEndAt;
    replays.current = 0;
    helpUsed.current = false;
    replayButton.current?.focus({ preventScroll: true });
  });
  useEffect(() => {
    playBar();
  }, [bar]);

  // Outil de test de bout en bout, absent de la version publiée.
  useEffect(() => {
    if (import.meta.env.DEV) {
      const debug = window as unknown as { __oreilleRythme?: string[]; __oreilleMesure?: number };
      debug.__oreilleRythme = bar.cells;
      debug.__oreilleMesure = (debug.__oreilleMesure ?? 0) + 1;
    }
  }, [bar]);

  useEffect(() => {
    if (!asking) nextButton.current?.focus({ preventScroll: true });
  }, [asking]);

  const advance = useEffectEvent(() => onNext());
  useEffect(() => {
    if (!autoAdvancing) return;
    const timer = window.setTimeout(advance, AUTO_ADVANCE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [autoAdvancing]);

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.code) {
      case 'Space':
        // Empêche aussi l'activation du bouton qui a le focus.
        event.preventDefault();
        if (!event.repeat) replay();
        return;
      case 'Enter':
      case 'NumpadEnter':
        event.preventDefault();
        if (event.repeat) return;
        if (asking) validate();
        else onNext();
        return;
      case 'Backspace':
        if (!asking) return;
        event.preventDefault();
        erase();
        return;
      case 'ArrowLeft':
      case 'ArrowRight':
        if (!asking) return;
        event.preventDefault();
        moveCursor(draft.cursor + (event.code === 'ArrowLeft' ? -1 : 1));
        return;
    }
    if (!asking || event.repeat) return;
    const index = answerIndexForCode(event.code);
    const cell = index === null ? undefined : bar.choices[index];
    if (cell) {
      event.preventDefault();
      choose(cell);
    }
  });
  const onKeyUp = useEffectEvent((event: KeyboardEvent) => {
    if (event.code === 'Space') event.preventDefault();
  });
  useEffect(() => {
    const down = (event: KeyboardEvent) => onKeyDown(event);
    const up = (event: KeyboardEvent) => onKeyUp(event);
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
    };
  }, []);

  return (
    <>
      <p className="text-lg font-semibold tabular-nums">
        {bar.bars > 1 && `${bar.bars} mesures de `}
        {bar.meter} · {SIGNATURES[bar.meter].beatName} = {bar.bpm}
        {bar.timbre && ` · ${TIMBRE_LABELS[bar.timbre].toLowerCase()}`}
      </p>
      <div className="grid grid-cols-[3fr_2fr] gap-2">
        <button
          ref={replayButton}
          type="button"
          onClick={replay}
          aria-keyshortcuts="Space"
          className={`${secondaryButton} min-h-14 text-lg`}
        >
          <span aria-hidden="true">↻ </span>Réécouter
          <kbd className="ml-2 font-sans text-xs opacity-60">Espace</kbd>
        </button>
        <button
          type="button"
          onClick={replaySlowly}
          className={`${secondaryButton} min-h-14 px-2 text-sm leading-tight`}
        >
          Plus lentement
          {asking && <span className={`block text-xs ${muted}`}>(aide)</span>}
        </button>
      </div>
      <p className="sr-only" aria-live="polite">
        {asking ? announcement : ''}
      </p>

      {asking ? (
        <>
          <div
            role="group"
            aria-label={several ? 'Tes mesures' : 'Ta mesure'}
            className={`grid ${beatColumns(bar)} gap-1.5`}
          >
            {draft.answers.map((cell, beat) => {
              const current = beat === draft.cursor;
              return (
                <button
                  key={beat}
                  type="button"
                  aria-label={`Temps ${beat + 1} : ${cell ? CELLS[cell].name : 'vide'}`}
                  aria-current={current ? 'true' : undefined}
                  onClick={() => moveCursor(beat)}
                  className={`flex min-h-20 items-center justify-center rounded-xl border-2 px-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 ${
                    current
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/60'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {cell ? (
                    <CellGlyph cell={cell} scale={0.6} staff />
                  ) : (
                    <span aria-hidden="true" className={`text-2xl font-bold ${muted}`}>
                      ?
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div role="group" aria-label="Cellules" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {bar.choices.map((cell, index) => {
              const hint = keyHint(index);
              const { name, short } = CELLS[cell];
              return (
                <button
                  key={cell}
                  type="button"
                  onClick={() => choose(cell)}
                  aria-keyshortcuts={hint ?? undefined}
                  className="relative flex min-h-24 flex-col items-center justify-center gap-1 rounded-xl border-2 border-slate-300 px-1 py-2 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <CellGlyph cell={cell} scale={0.5} />
                  <span className="text-xs leading-tight font-medium">
                    {short}
                    {name !== short && <span className="sr-only"> ({name})</span>}
                  </span>
                  {hint && (
                    <kbd
                      aria-hidden="true"
                      className="absolute top-1 right-1.5 font-sans text-[10px] text-slate-500 dark:text-slate-400"
                    >
                      {hint}
                    </kbd>
                  )}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className={secondaryButton}
              onClick={erase}
              aria-keyshortcuts="Backspace"
            >
              Effacer
            </button>
            <button
              type="button"
              className={primaryButton}
              onClick={validate}
              disabled={!complete}
              aria-keyshortcuts="Enter"
            >
              Valider
              <kbd className="ml-2 font-sans text-xs opacity-70">Entrée</kbd>
            </button>
          </div>
        </>
      ) : (
        <section
          className={`flex flex-col gap-3 rounded-2xl border-2 p-4 ${
            perfect
              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40'
              : 'border-red-500 bg-red-50 dark:bg-red-950/40'
          }`}
        >
          <p role="status" className="text-xl font-bold">
            {perfect ? (
              <>
                <span aria-hidden="true">✓ </span>
                {several ? 'Mesures justes' : 'Mesure juste'}
              </>
            ) : (
              <>
                <span aria-hidden="true">✗ </span>
                {correctBeats} {correctBeats > 1 ? 'temps justes' : 'temps juste'} sur{' '}
                {bar.cells.length}
              </>
            )}
          </p>

          <BarRow
            title={perfect ? (several ? 'Les mesures' : 'La mesure') : 'Bonne réponse'}
            cells={bar.cells}
            columns={beatColumns(bar)}
            showSyllables={showSyllables}
          />
          {!perfect && (
            <BarRow
              title="Ta réponse"
              cells={result.answers}
              columns={beatColumns(bar)}
              correct={result.correct}
              showSyllables={showSyllables}
            />
          )}

          {!perfect && !brief && (
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" className={secondaryButton} onClick={() => play(bar.events)}>
                <span aria-hidden="true">▶ </span>Écouter la bonne
              </button>
              <button
                type="button"
                className={secondaryButton}
                onClick={() => play(eventsOf(result.answers))}
              >
                <span aria-hidden="true">▶ </span>Écouter la tienne
              </button>
            </div>
          )}

          {autoAdvancing && <p className={`text-sm ${muted}`}>Mesure suivante dans un instant…</p>}

          <button ref={nextButton} type="button" className={primaryButton} onClick={onNext}>
            {nextLabel}
            <kbd className="ml-2 font-sans text-xs opacity-70">Entrée</kbd>
          </button>
        </section>
      )}
    </>
  );
}

const BEAT_COLUMNS: Readonly<Record<number, string>> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
};

/** Une case par temps, une ligne par mesure : 4 colonnes en 4/4, 3 en 3/4, 2 en 2/4 et 6/8. */
function beatColumns(bar: RhythmBar): string {
  return BEAT_COLUMNS[SIGNATURES[bar.meter].beatsPerBar] ?? 'grid-cols-4';
}

/** Une mesure écrite, temps par temps, avec ses syllabes et, pour une réponse, le verdict. */
function BarRow({
  title,
  cells,
  columns,
  correct,
  showSyllables,
}: {
  title: string;
  cells: readonly RhythmCell[];
  columns: string;
  correct?: readonly boolean[];
  showSyllables: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ol className={`grid ${columns} gap-1.5`}>
        {cells.map((cell, beat) => {
          const verdict = correct?.[beat];
          return (
            <li
              key={beat}
              className={`flex flex-col items-center gap-0.5 rounded-lg bg-white px-1 py-1.5 dark:bg-slate-900 ${
                verdict === false ? 'ring-2 ring-red-500' : ''
              }`}
            >
              <CellGlyph cell={cell} scale={0.45} staff />
              <span className="text-center text-xs leading-tight">
                <span className="sr-only">Temps {beat + 1} : </span>
                {CELLS[cell].short}
                {verdict !== undefined && (
                  <span
                    className={
                      verdict
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-red-700 dark:text-red-300'
                    }
                  >
                    {' '}
                    <span aria-hidden="true">{verdict ? '✓' : '✗'}</span>
                    <span className="sr-only">{verdict ? ', juste' : ', faux'}</span>
                  </span>
                )}
              </span>
              {showSyllables && (
                <span className={`text-xs italic ${muted}`}>
                  <span className="sr-only">syllabes : </span>
                  {cellSyllables(cell)}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
