import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { CURRICULUM_VERSION, STEPS } from '../../core/curriculum';
import type { Question } from '../../core/exercise/families';
import { attemptFromEntry, type SessionRecord } from '../../core/journal';
import { projectSteps } from '../../core/progress/projection';
import { createRandom, type Random } from '../../core/random';
import { attemptsFromBar } from '../../core/rhythm/attempts';
import { dailyPulse, rhythmTrackActive } from '../../core/rhythm/pulse';
import {
  evaluateBar,
  type BarMetrics,
  type BarResult,
  type RhythmBar,
} from '../../core/rhythm/bar';
import type { RhythmCell } from '../../core/rhythm/cells';
import { planDailySession, type DailyPlan } from '../../core/session/daily';
import { blockBar, blockLength, blockQuestion, isRhythmBlock } from '../../core/session/review';
import { evaluateAnswer, type AnswerMetrics, type QuestionResult } from '../../core/session/series';
import { projectReviews } from '../../core/srs';
import { ProgressBar, SaveFailedAlert, ScreenHeader } from '../components/ScreenParts';
import { newId, newSeed } from '../ids';
import { useJournalWriter } from '../journalWriter';
import { useJournalData, type JournalData } from '../progress/useJournalData';
import { AudioGate } from '../question/AudioGate';
import { PulseRun } from '../pulse/PulseRun';
import { QuestionPlayer } from '../question/QuestionPlayer';
import { RhythmPlayer } from '../rhythm/RhythmPlayer';
import { useSettings } from '../settings/settingsContext';
import { card, muted, primaryButton, secondaryButton } from '../styles';
import { DailySummary, type BlockOutcome } from './DailySummary';
import { blockDescription, blockTitle } from './labels';

/** Séance du jour (§8.7) : révisions dues et duels, puis l'étape du parcours. */
export function DailySessionScreen() {
  const data = useJournalData();
  if (!data) return null;
  return <DailyRun data={data} />;
}

function planFrom(data: JournalData, activeTracks: readonly string[], random: Random): DailyPlan {
  const at = Date.now();
  return planDailySession({
    reviews: projectReviews(data.events, data.attempts),
    attempts: data.attempts,
    steps: STEPS.filter((step) => activeTracks.includes(step.track)),
    stepStates: projectSteps(STEPS, data.events),
    at,
    random,
  });
}

/** Question ou mesure en cours : rang du bloc, puis rang dans le bloc. */
type Current =
  | {
      kind: 'question';
      block: number;
      index: number;
      question: Question;
      result: QuestionResult | null;
    }
  | { kind: 'bar'; block: number; index: number; bar: RhythmBar; result: BarResult | null };

/** Question ou mesure `index` du bloc `blockIndex`, après celle qui vient d'être jouée. */
function itemAt(
  plan: DailyPlan,
  blockIndex: number,
  index: number,
  random: Random,
  previous: Current | null,
): Current {
  const block = plan.blocks[blockIndex];
  if (!block) throw new Error(`Bloc ${blockIndex} absent du plan`);
  if (isRhythmBlock(block)) {
    const last =
      previous?.kind === 'bar' ? { cells: previous.bar.cells, midi: previous.bar.midi } : null;
    return {
      kind: 'bar',
      block: blockIndex,
      index,
      bar: blockBar(block, index, random, last),
      result: null,
    };
  }
  const anchor = previous?.kind === 'question' ? previous.question.anchor : null;
  const item = block.plan[index];
  if (item === undefined) throw new Error(`Question ${index} absente du bloc ${block.context}`);
  return {
    kind: 'question',
    block: blockIndex,
    index,
    question: blockQuestion(block, item, random, anchor),
    result: null,
  };
}

function DailyRun({ data }: { data: JournalData }) {
  const { settings } = useSettings();
  const [random] = useState(() => createRandom(newSeed()));
  // Le plan est fixé à l'ouverture : les réponses de la séance ne le modifient pas.
  const [plan] = useState(() => planFrom(data, settings.activeTracks, random));
  const [session] = useState<SessionRecord>(() => ({
    id: newId(),
    kind: 'daily',
    startedAt: Date.now(),
    appVersion: __APP_VERSION__,
    curriculumVersion: CURRICULUM_VERSION,
  }));
  const writer = useJournalWriter(session);
  const [current, setCurrent] = useState<Current | null>(() => firstQuestion(plan, random));
  // Entre deux blocs : l'écran d'annonce du bloc suivant.
  const [intermission, setIntermission] = useState(false);
  const [outcomes, setOutcomes] = useState<BlockOutcome[]>([]);
  const [finished, setFinished] = useState(false);
  // La série de pulsation ouvre la séance quand un parcours de rythme est actif (§12.6).
  const [pulse] = useState(() =>
    dailyPulse(data.attempts, Date.now(), rhythmTrackActive(settings.activeTracks)),
  );
  const [pulseOpen, setPulseOpen] = useState(pulse !== null);

  if (pulse && pulseOpen) {
    const more = plan.blocks.length > 0 || plan.step !== null;
    const leave = () => {
      if (plan.blocks.length === 0) writer.endSession();
      setPulseOpen(false);
    };
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-5 px-4 py-6">
        <ScreenHeader
          backTo="/"
          backLabel="Accueil"
          title="Pulsation intérieure"
          subtitle={more ? 'Séance du jour · pour commencer' : 'Séance du jour'}
        />
        <AudioGate label="Commencer la séance" instruments={['click']}>
          <PulseRun
            level={pulse}
            sessionId={session.id}
            title={`Palier ${pulse.level}`}
            onRecord={(attempts) => attempts.forEach(writer.recordAttempt)}
            readyActions={
              <button type="button" className={secondaryButton} onClick={leave}>
                Passer pour aujourd’hui
              </button>
            }
            doneActions={() => (
              <button type="button" className={primaryButton} onClick={leave}>
                {plan.blocks.length > 0
                  ? 'Continuer la séance'
                  : plan.step
                    ? 'Passer à l’étape du jour'
                    : 'Terminer la séance'}
              </button>
            )}
          />
        </AudioGate>
        {writer.saveFailed && <SaveFailedAlert />}
      </main>
    );
  }

  if (plan.blocks.length === 0) {
    return plan.step ? (
      <Navigate to={`/etape/${plan.step.id}`} replace />
    ) : (
      <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-8">
        <ScreenHeader backTo="/" backLabel="Accueil" title="Séance du jour" />
        <p>Rien à réviser aujourd'hui, et toutes les étapes sont validées.</p>
        <Link to="/" className={`${primaryButton} flex items-center justify-center`}>
          Retour à l'accueil
        </Link>
      </main>
    );
  }

  if (finished || !current) {
    return <DailySummary plan={plan} startedAt={session.startedAt} outcomes={outcomes} />;
  }

  const block = plan.blocks[current.block]!;
  const length = blockLength(block);
  const total = plan.blocks.reduce((sum, b) => sum + blockLength(b), 0);
  const done =
    plan.blocks.slice(0, current.block).reduce((sum, b) => sum + blockLength(b), 0) +
    current.index +
    (current.result ? 1 : 0);
  const isLastQuestion = current.block === plan.blocks.length - 1 && current.index === length - 1;
  const lastOfBlock = current.index + 1 >= length;
  const activity = block.kind === 'duel' ? 'duel' : 'review';

  /** Réponses du bloc en cours : questions, ou temps pour le rythme. */
  function count(blockIndex: number, answered: number, correct: number) {
    setOutcomes((list) => {
      const next = [...list];
      const outcome = next[blockIndex] ?? { answered: 0, correct: 0 };
      next[blockIndex] = {
        answered: outcome.answered + answered,
        correct: outcome.correct + correct,
      };
      return next;
    });
  }

  function answerBar(answers: RhythmCell[], metrics: BarMetrics) {
    if (current?.kind !== 'bar' || current.result) return;
    const result = evaluateBar(current.bar, answers, metrics);
    setCurrent({ ...current, result });
    count(current.block, result.correct.length, result.correct.filter(Boolean).length);
    for (const attempt of attemptsFromBar(current.bar, result, {
      newId,
      sessionId: session.id,
      at: Date.now(),
      instrument: settings.instrument,
      activity,
    })) {
      writer.recordAttempt(attempt);
    }
  }

  function answer(item: string, metrics: AnswerMetrics) {
    if (current?.kind !== 'question' || current.result) return;
    const result = evaluateAnswer(current.question, item, metrics);
    setCurrent({ ...current, result });
    count(current.block, 1, result.correct ? 1 : 0);
    writer.recordAttempt(
      attemptFromEntry(
        { question: current.question, result },
        {
          id: newId(),
          sessionId: session.id,
          at: Date.now(),
          instrument: settings.instrument,
          activity,
        },
      ),
    );
  }

  function next() {
    if (!current?.result) return;
    if (!lastOfBlock) {
      setCurrent(itemAt(plan, current.block, current.index + 1, random, current));
      return;
    }
    if (current.block + 1 < plan.blocks.length) {
      setCurrent(itemAt(plan, current.block + 1, 0, random, null));
      setIntermission(true);
      return;
    }
    finish();
  }

  function finish() {
    writer.endSession();
    setFinished(true);
  }

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-5 px-4 py-6">
      <ScreenHeader
        backTo="/"
        backLabel="Accueil"
        title={blockTitle(block)}
        aside={`${done} / ${total}`}
        subtitle={
          plan.blocks.length > 1
            ? `Séance du jour · partie ${current.block + 1} sur ${plan.blocks.length}`
            : 'Séance du jour'
        }
      />
      <ProgressBar label="Progression de la séance" value={done} max={total} />
      {intermission ? (
        <section className={card}>
          <h2 className="text-lg font-semibold">Partie suivante : {blockTitle(block)}</h2>
          <p>{blockDescription(block)}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className={primaryButton} onClick={() => setIntermission(false)}>
              Continuer
            </button>
            <button type="button" className={secondaryButton} onClick={finish}>
              Terminer la séance
            </button>
          </div>
        </section>
      ) : (
        <>
          {current.block === 0 && current.index === 0 && !current.result && (
            <p className={muted}>{blockDescription(block)}</p>
          )}
          <AudioGate label="Commencer la séance">
            {current.kind === 'bar' ? (
              <RhythmPlayer
                key={`${current.block}:${current.index}`}
                bar={current.bar}
                result={current.result}
                onAnswer={answerBar}
                onNext={next}
                announcement={`Mesure ${current.index + 1} sur ${length} : écoute, puis écris chaque temps.`}
                allowAutoAdvance={!lastOfBlock}
                nextLabel={
                  isLastQuestion
                    ? 'Voir le bilan'
                    : lastOfBlock
                      ? 'Partie suivante'
                      : 'Mesure suivante'
                }
              />
            ) : (
              <QuestionPlayer
                question={current.question}
                result={current.result}
                onAnswer={answer}
                onNext={next}
                announcement={`Question ${done + 1} sur ${total} : écoute, puis choisis l’intervalle.`}
                allowAutoAdvance={!lastOfBlock}
                compare={block.kind === 'duel' ? 'always' : 'errors'}
                nextLabel={
                  isLastQuestion
                    ? 'Voir le bilan'
                    : lastOfBlock
                      ? 'Partie suivante'
                      : 'Question suivante'
                }
              />
            )}
          </AudioGate>
        </>
      )}
      {writer.saveFailed && <SaveFailedAlert />}
    </main>
  );
}

function firstQuestion(plan: DailyPlan, random: Random): Current | null {
  return plan.blocks.length > 0 ? itemAt(plan, 0, 0, random, null) : null;
}
