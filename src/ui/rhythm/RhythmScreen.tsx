import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CURRICULUM_VERSION } from '../../core/curriculum';
import type { SessionRecord } from '../../core/journal';
import { createRandom } from '../../core/random';
import type { BarMetrics } from '../../core/rhythm/bar';
import { CELLS, type RhythmCell } from '../../core/rhythm/cells';
import { meterOfCells } from '../../core/rhythm/meter';
import { attemptsFromBar } from '../../core/rhythm/attempts';
import {
  advanceRhythm,
  answerRhythm,
  currentRhythmEntry,
  rhythmSummary,
  startRhythmSeries,
  type RhythmSeriesConfig,
  type RhythmSeriesState,
} from '../../core/rhythm/series';
import { ProgressBar, SaveFailedAlert, ScreenHeader } from '../components/ScreenParts';
import { rhythmTitle } from '../format';
import { newId, newSeed } from '../ids';
import { useJournalWriter } from '../journalWriter';
import { AudioGate } from '../question/AudioGate';
import { useSettings } from '../settings/settingsContext';
import { card, cardTitle, muted, primaryButton, secondaryButton } from '../styles';
import { CellGlyph } from './CellGlyph';
import { rhythmConfigFromParams } from './rhythmParams';
import { RhythmPlayer } from './RhythmPlayer';

/** Série de dictées rythmiques en entraînement libre (§12.4). */
export function RhythmScreen() {
  const [params] = useSearchParams();
  const { settings } = useSettings();
  const [run, setRun] = useState(0);
  const config = rhythmConfigFromParams(params, settings.tempo);
  if (!config) {
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-8">
        <h1 className="text-2xl font-bold">Série introuvable</h1>
        <p className={muted}>L'adresse de cette série n'est pas valide.</p>
        <Link to="/" className={`${primaryButton} flex items-center justify-center`}>
          Retour à l'accueil
        </Link>
      </main>
    );
  }
  return (
    <RhythmRun
      key={`${params.toString()}#${run}`}
      config={config}
      onRestart={() => setRun((count) => count + 1)}
    />
  );
}

function RhythmRun({ config, onRestart }: { config: RhythmSeriesConfig; onRestart: () => void }) {
  const { settings } = useSettings();
  const [random] = useState(() => createRandom(newSeed()));
  const [session] = useState<SessionRecord>(() => ({
    id: newId(),
    kind: 'custom',
    startedAt: Date.now(),
    appVersion: __APP_VERSION__,
    curriculumVersion: CURRICULUM_VERSION,
    config: { presentation: config.presentation, items: [...config.cells], length: config.length },
  }));
  const [state, setState] = useState(() => startRhythmSeries(config, random));
  const writer = useJournalWriter(session);

  const { bar, result } = currentRhythmEntry(state);
  const position = state.entries.length;
  const isLast = position >= state.config.length;
  const answeredCount = state.entries.filter((entry) => entry.result !== null).length;

  function answer(answers: RhythmCell[], metrics: BarMetrics) {
    if (state.status !== 'asking') return;
    const answered = answerRhythm(state, answers, metrics);
    setState(answered);
    const entry = currentRhythmEntry(answered);
    if (!entry.result) return;
    for (const attempt of attemptsFromBar(entry.bar, entry.result, {
      newId,
      sessionId: session.id,
      at: Date.now(),
      instrument: settings.instrument,
    })) {
      writer.recordAttempt(attempt);
    }
  }

  function next() {
    if (state.status !== 'feedback') return;
    const after = advanceRhythm(state, random);
    setState(after);
    if (after.status === 'finished') writer.endSession();
  }

  if (state.status === 'finished') {
    return <RhythmSummaryView state={state} onRestart={onRestart} />;
  }

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-5 px-4 py-6">
      <ScreenHeader
        backTo="/"
        backLabel="Accueil"
        title={rhythmTitle(state.config.presentation, meterOfCells(state.config.cells).family)}
        aside={`Mesure ${position} / ${state.config.length}`}
      />
      <ProgressBar
        label="Progression de la série"
        value={answeredCount}
        max={state.config.length}
      />
      <AudioGate label="Commencer la série">
        <RhythmPlayer
          key={position}
          bar={bar}
          result={result}
          onAnswer={answer}
          onNext={next}
          announcement={`Mesure ${position} sur ${state.config.length} : écoute, puis écris chaque temps.`}
          allowAutoAdvance={!isLast}
          nextLabel={isLast ? 'Voir le bilan' : 'Mesure suivante'}
        />
      </AudioGate>
      {writer.saveFailed && <SaveFailedAlert />}
    </main>
  );
}

function encouragement(ratio: number): string {
  if (ratio >= 0.9) return 'Excellent !';
  if (ratio >= 0.7) return 'Bien joué !';
  if (ratio >= 0.5) return 'Ça progresse.';
  return 'Continue : c’est en répétant que l’oreille se forme.';
}

function RhythmSummaryView({
  state,
  onRestart,
}: {
  state: RhythmSeriesState;
  onRestart: () => void;
}) {
  const summary = rhythmSummary(state);
  const ratio = summary.totalBeats === 0 ? 0 : summary.correctBeats / summary.totalBeats;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <p className={muted}>
          {rhythmTitle(state.config.presentation, meterOfCells(state.config.cells).family)}
        </p>
        <h1 className="text-3xl font-bold">Série terminée</h1>
      </header>

      <section className={card} aria-labelledby="score">
        <p id="score" className="text-5xl font-bold">
          {summary.correctBeats} / {summary.totalBeats}
          <span className="sr-only"> temps justes</span>
        </p>
        <p className="text-lg">{encouragement(ratio)}</p>
        <p className={muted}>
          {summary.perfectBars} {summary.perfectBars > 1 ? 'mesures justes' : 'mesure juste'} sur{' '}
          {summary.bars}
        </p>
      </section>

      <section className={card}>
        <h2 className={cardTitle}>Par cellule</h2>
        <ul className="flex flex-col gap-3">
          {summary.byCell.map(({ cell, correct, total }) => (
            <li key={cell} className="flex items-center gap-3">
              <span className="flex w-12 shrink-0 justify-center">
                <CellGlyph cell={cell} scale={0.32} />
              </span>
              <div className="flex min-w-0 grow flex-col gap-1">
                <div className="flex justify-between gap-2">
                  <span>{CELLS[cell].name}</span>
                  <span className="font-semibold tabular-nums">
                    {correct} / {total}
                  </span>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${(correct / total) * 100}%` }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={primaryButton} onClick={onRestart}>
          Recommencer
        </button>
        <Link to="/" className={`${secondaryButton} flex items-center justify-center`}>
          Accueil
        </Link>
      </div>
    </main>
  );
}
