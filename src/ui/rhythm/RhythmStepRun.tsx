import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { CURRICULUM_VERSION, type StepDef, type StepPhase } from '../../core/curriculum';
import { TIMBRES } from '../../core/exercise/rendition';
import { competenceId } from '../../core/exercise/families';
import type { AskedItem } from '../../core/exercise/selection';
import type { Attempt, ProgressEvent, SessionRecord } from '../../core/journal';
import { createRandom } from '../../core/random';
import { attemptsFromBar } from '../../core/rhythm/attempts';
import {
  evaluateBar,
  type BarMetrics,
  type BarResult,
  type PreviousBar,
  type RhythmBar,
} from '../../core/rhythm/bar';
import type { RhythmCell } from '../../core/rhythm/cells';
import {
  askedBeats,
  beatResults,
  createRhythmTestPlan,
  nextRhythmBar,
  questionBeats,
  type RhythmPhase,
} from '../../core/rhythm/step';
import {
  contrastComplete,
  evaluateTest,
  phaseAfter,
  phasesOf,
  type StepResult,
  type TestEvaluation,
} from '../../core/session/step';
import { ProgressBar, SaveFailedAlert, ScreenHeader } from '../components/ScreenParts';
import { newId, newSeed } from '../ids';
import { answersList } from '../items';
import { useJournalWriter } from '../journalWriter';
import { expertLabel, stepSubtitle, stepTitle } from '../progress/labels';
import type { Progress } from '../progress/useProgress';
import { AudioGate } from '../question/AudioGate';
import { useSettings } from '../settings/settingsContext';
import { ContrastStatus, TrainingStatus } from '../step/PhaseStatus';
import { PhaseTracker } from '../step/PhaseTracker';
import { lastPhase, type EventInput } from '../step/stepEvents';
import { TestResultPanel } from '../step/TestResultPanel';
import { card, muted, primaryButton, secondaryButton } from '../styles';
import { RhythmDiscoveryPanel } from './RhythmDiscoveryPanel';
import { RhythmPlayer } from './RhythmPlayer';

type Stage =
  | { kind: 'overview' }
  | { kind: 'discover' }
  | {
      kind: 'bars';
      phase: RhythmPhase;
      /** Rang de la mesure dans la phase : chaque mesure remonte le lecteur. */
      index: number;
      bar: RhythmBar;
      result: BarResult | null;
      /** Temps de la phase en cours (depuis son dernier début). */
      phaseResults: StepResult[];
      /** Plan du test, mesure par mesure, ou null. */
      plan: RhythmCell[][] | null;
      notice: string | null;
    }
  | { kind: 'result'; evaluation: TestEvaluation };

/**
 * Étape d'un parcours de rythme (§12.7) : les phases des autres étapes, mais chaque
 * question est une mesure de dictée, jugée temps par temps.
 */
export function RhythmStepRun({
  step,
  initial,
  validated,
  progress,
}: {
  step: StepDef;
  initial: { events: ProgressEvent[]; attempts: Attempt[] };
  validated: boolean;
  progress: Progress;
}) {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const [random] = useState(() => createRandom(newSeed()));
  const [session] = useState<SessionRecord>(() => ({
    id: newId(),
    kind: 'step',
    stepId: step.id,
    startedAt: Date.now(),
    appVersion: __APP_VERSION__,
    curriculumVersion: CURRICULUM_VERSION,
  }));
  const writer = useJournalWriter(session);
  const [history, setHistory] = useState<AskedItem<string>[]>(() => askedBeats(initial.attempts));
  const [opened, setOpened] = useState(() => initial.events.length > 0);
  // Temps par question : une mesure, ou deux au chapitre Expert.
  const beatsPerQuestion = questionBeats(step);
  const instruments = step.variedTimbres ? TIMBRES : undefined;

  function barStage(
    phase: RhythmPhase,
    phaseResults: StepResult[],
    plan: RhythmCell[][] | null,
    previous: PreviousBar | null,
    notice: string | null,
  ): Stage {
    const bar = nextRhythmBar({
      step,
      phase,
      history,
      phaseResults,
      random,
      previous,
      ...(plan ? { planned: plan[phaseResults.length / beatsPerQuestion] } : {}),
    });
    return {
      kind: 'bars',
      phase,
      index: phaseResults.length / beatsPerQuestion,
      bar,
      result: null,
      phaseResults,
      plan,
      notice,
    };
  }

  const [stage, setStage] = useState<Stage>(() => {
    if (validated) return { kind: 'overview' };
    const last = lastPhase(initial.events);
    if (!last || last.phase === 'discover') return { kind: 'discover' };
    if (last.phase === 'test') {
      // Un test interrompu recommence du début.
      return barStage('test', [], createRhythmTestPlan(step, random), null, null);
    }
    const phaseResults = askedBeats(
      initial.attempts.filter(
        (attempt) => attempt.activity === last.phase && attempt.at >= last.at,
      ),
    ).map(({ item, correct }) => ({ item, correct: correct === true }));
    return barStage(last.phase, phaseResults, null, null, 'Reprise là où tu t’étais arrêté.');
  });

  // La séance se termine quand on quitte l'étape.
  const { endSession } = writer;
  useEffect(() => endSession, [endSession]);

  function record(event: EventInput) {
    writer.recordEvent({ ...event, id: newId(), at: Date.now(), stepId: step.id } as ProgressEvent);
    setOpened(true);
  }

  function previousBar(): PreviousBar | null {
    return stage.kind === 'bars'
      ? { cells: stage.bar.cells, midi: stage.bar.midi, timbre: stage.bar.timbre }
      : null;
  }

  function startPhase(phase: StepPhase, notice: string | null = null) {
    record({ type: 'phase_started', phase });
    if (phase === 'discover') {
      setStage({ kind: 'discover' });
      return;
    }
    const plan = phase === 'test' ? createRhythmTestPlan(step, random) : null;
    setStage(barStage(phase, [], plan, previousBar(), notice));
  }

  function answer(answers: RhythmCell[], metrics: BarMetrics) {
    if (stage.kind !== 'bars' || stage.result) return;
    const { bar, phase } = stage;
    const result = evaluateBar(bar, answers, metrics);
    const beats = beatResults(bar, result);
    setStage({ ...stage, result, phaseResults: [...stage.phaseResults, ...beats] });
    setHistory((current) => [...current, ...beats]);
    for (const attempt of attemptsFromBar(bar, result, {
      newId,
      sessionId: session.id,
      at: Date.now(),
      instrument: settings.instrument,
      activity: phase,
      stepId: step.id,
    })) {
      writer.recordAttempt(attempt);
    }
  }

  function finishTest(results: StepResult[]) {
    const evaluation = evaluateTest(step, results);
    if (evaluation.passed) {
      record({
        type: 'step_validated',
        score: evaluation.accuracy,
        competenceIds: step.newItems.map((item) =>
          competenceId(step.family, item, step.presentation),
        ),
      });
    } else {
      record({ type: 'test_failed', score: evaluation.accuracy });
      // En cas d'échec, l'étape reprend à l'entraînement.
      record({ type: 'phase_started', phase: 'train' });
    }
    setStage({ kind: 'result', evaluation });
  }

  function next() {
    if (stage.kind !== 'bars' || !stage.result) return;
    const { phase, phaseResults, plan, bar } = stage;
    if (phase === 'contrast' && contrastComplete(phaseResults)) {
      startPhase('train', 'Comparaison terminée : toutes les cellules de l’étape sont proposées.');
      return;
    }
    if (phase === 'test' && plan && phaseResults.length >= plan.length * beatsPerQuestion) {
      finishTest(phaseResults);
      return;
    }
    setStage(
      barStage(
        phase,
        phaseResults,
        plan,
        { cells: bar.cells, midi: bar.midi, timbre: bar.timbre },
        null,
      ),
    );
  }

  function goToNextStep() {
    const nextStep = progress.current;
    void navigate(nextStep && nextStep.id !== step.id ? `/etape/${nextStep.id}` : '/parcours');
  }

  const currentPhase: StepPhase | null =
    stage.kind === 'discover' ? 'discover' : stage.kind === 'bars' ? stage.phase : null;
  const canSkipToTest =
    stage.kind === 'discover' || (stage.kind === 'bars' && stage.phase === 'contrast');
  const barsDone = stage.kind === 'bars' ? stage.phaseResults.length / beatsPerQuestion : 0;
  const lastTestBar = stage.kind === 'bars' && stage.plan !== null && barsDone >= stage.plan.length;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-5 px-4 py-6">
      <ScreenHeader
        backTo="/parcours"
        backLabel="Parcours"
        title={stepTitle(step)}
        subtitle={stepSubtitle(step)}
      />
      <PhaseTracker phases={phasesOf(step)} current={currentPhase} />

      {stage.kind === 'overview' && (
        <section className={card}>
          <p className="text-lg font-semibold">
            <span aria-hidden="true">✓ </span>Étape validée.
          </p>
          <p className={muted}>Tu peux t'entraîner à nouveau ou repasser le test.</p>
          <AudioGate label="Activer le son" instruments={instruments}>
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" className={primaryButton} onClick={() => startPhase('train')}>
                S'entraîner
              </button>
              <button type="button" className={secondaryButton} onClick={() => startPhase('test')}>
                Repasser le test
              </button>
            </div>
          </AudioGate>
        </section>
      )}

      {stage.kind === 'discover' && step.newItems.length === 0 && (
        <section className={card}>
          <p>
            {step.chapter === 'expert' ? `${expertLabel(step)}. ` : ''}Pas de nouvelle cellule ici :
            toutes celles du parcours sont mêlées
            {step.variedTimbres ? ', et chaque question change de timbre' : ''}. Entraîne-toi, puis
            passe le test.
          </p>
          <button type="button" className={primaryButton} onClick={() => startPhase('train')}>
            Commencer l'entraînement
          </button>
        </section>
      )}

      {stage.kind === 'discover' && step.newItems.length > 0 && (
        <AudioGate label="Activer le son et découvrir">
          <RhythmDiscoveryPanel
            step={step}
            random={random}
            nextPhase={phaseAfter(step, 'discover')}
            onListen={() => {
              if (!opened) record({ type: 'phase_started', phase: 'discover' });
            }}
            onContinue={() => startPhase(phaseAfter(step, 'discover'))}
          />
        </AudioGate>
      )}

      {stage.kind === 'bars' && (
        <AudioGate label="Activer le son et continuer" instruments={instruments}>
          {stage.notice && (
            <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm dark:bg-amber-950/40">
              {stage.notice}
            </p>
          )}
          {stage.phase === 'contrast' && <ContrastStatus results={stage.phaseResults} beats />}
          {stage.phase === 'test' && stage.plan && (
            <>
              <p className={`${muted} tabular-nums`}>
                Test : {(step.shape?.bars ?? 1) > 1 ? 'question' : 'mesure'}{' '}
                {Math.min(barsDone + (stage.result ? 0 : 1), stage.plan.length)} /{' '}
                {stage.plan.length} · il faut 90 % de temps justes
              </p>
              <ProgressBar label="Progression du test" value={barsDone} max={stage.plan.length} />
            </>
          )}
          <RhythmPlayer
            key={`${stage.phase}:${stage.index}`}
            bar={stage.bar}
            result={stage.result}
            onAnswer={answer}
            onNext={next}
            brief={stage.phase === 'test'}
            announcement={`${stage.phase === 'test' ? 'Test' : 'Mesure'} : écoute, puis écris chaque temps.`}
            allowAutoAdvance={!lastTestBar}
            nextLabel={lastTestBar ? 'Voir le résultat' : 'Mesure suivante'}
          />
          {stage.phase === 'train' && (
            <TrainingStatus
              step={step}
              results={stage.phaseResults}
              onTakeTest={() => startPhase('test')}
            />
          )}
        </AudioGate>
      )}

      {stage.kind === 'result' && (
        <TestResultPanel
          step={step}
          evaluation={stage.evaluation}
          nextLabel={
            progress.current && progress.current.id !== step.id
              ? 'Étape suivante'
              : 'Voir le parcours'
          }
          onNext={goToNextStep}
          onTrain={() => setStage(barStage('train', [], null, null, null))}
          onRetest={() => startPhase('test')}
        />
      )}

      {canSkipToTest && (
        <button
          type="button"
          className={`${secondaryButton} text-sm`}
          onClick={() => startPhase('test')}
        >
          Je connais déjà : passer directement le test
        </button>
      )}

      <p className={`text-xs ${muted}`}>
        Cellules de l’étape : {answersList(step.family, step.answers)}
      </p>
      {writer.saveFailed && <SaveFailedAlert />}
    </main>
  );
}
