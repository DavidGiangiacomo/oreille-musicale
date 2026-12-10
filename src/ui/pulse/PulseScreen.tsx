import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CURRICULUM_VERSION } from '../../core/curriculum';
import type { SessionRecord } from '../../core/journal';
import {
  currentPulseLevel,
  pulseCompetenceId,
  pulseLevel,
  PULSE,
  PULSE_LEVELS,
  pulseProgress,
  pulseSeriesOf,
  type PulseLevelProgress,
} from '../../core/rhythm/pulse';
import { OptionGroup } from '../components/OptionGroup';
import { SaveFailedAlert, ScreenHeader } from '../components/ScreenParts';
import { newId } from '../ids';
import { useJournalWriter } from '../journalWriter';
import { useJournalData } from '../progress/useJournalData';
import { AudioGate } from '../question/AudioGate';
import { card, cardTitle, muted, primaryButton, secondaryButton } from '../styles';
import { levelDescription } from './labels';
import { PulseRun } from './PulseRun';

const TEMPOS = ['50', '60', '70', '80', '90', '100', '120'] as const;

/** Pulsation intérieure en entraînement libre (§12.6) : tous les paliers, au tempo choisi. */
export function PulseScreen() {
  const data = useJournalData();
  const progress = useMemo(
    () => (data ? pulseProgress(pulseSeriesOf(data.attempts)) : null),
    [data],
  );
  const [chosen, setChosen] = useState<number | null>(null);
  const [tempo, setTempo] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  if (!progress) return null;
  const current = currentPulseLevel(progress);
  const level = pulseLevel(chosen ?? current?.level ?? PULSE_LEVELS.length)!;
  const bpm = Number(tempo ?? level.bpm);
  const entry = progress.find((item) => item.level.level === level.level)!;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-5 px-4 py-6">
      <ScreenHeader
        backTo="/"
        backLabel="Accueil"
        title="Pulsation intérieure"
        subtitle="Garde le tempo quand le métronome se tait."
      />

      <section className={card} aria-labelledby="pulsation-paliers">
        <h2 id="pulsation-paliers" className={cardTitle}>
          Paliers
        </h2>
        <p className={`text-sm ${muted}`}>
          {current
            ? `Palier en cours : ${current.level}. Un palier est franchi après ${PULSE.passNeeded} séries réussies sur les ${PULSE.passWindow} dernières, à son tempo ; une série est réussie quand chaque retour du clic tombe à moins d’un dixième de temps.`
            : 'Tous les paliers sont franchis : une série par semaine suffit à entretenir ta pulsation.'}
        </p>
        <OptionGroup
          legend="Palier"
          value={String(level.level)}
          columns={4}
          options={PULSE_LEVELS.map((item) => ({
            value: String(item.level),
            label: String(item.level),
          }))}
          onChange={(value) => {
            setChosen(Number(value));
            setTempo(null);
          }}
        />
        <p>
          <span className="font-medium">Palier {level.level}</span> · {levelDescription(level)}
        </p>
        <p className={`text-sm ${muted}`}>{progressLabel(entry)}</p>
        <OptionGroup
          legend="Tempo (à la noire)"
          value={String(bpm)}
          columns={TEMPOS.length}
          options={TEMPOS.map((value) => ({ value, label: value }))}
          onChange={setTempo}
        />
        {bpm !== level.bpm && (
          <p className={`text-sm ${muted}`}>
            Au tempo du palier ({level.bpm}) seulement, une série compte pour le franchir.
          </p>
        )}
      </section>

      <AudioGate label="Activer le son" instruments={['click']}>
        <FreeRun
          key={`${level.level}:${bpm}:${run}`}
          level={level.level}
          bpm={bpm}
          onRestart={() => setRun((count) => count + 1)}
        />
      </AudioGate>
    </main>
  );
}

function progressLabel(entry: PulseLevelProgress): string {
  if (entry.passed) return 'Palier franchi.';
  if (entry.recentCount === 0) return 'Pas encore de série à ce palier, à son tempo.';
  const plural = entry.recentSuccesses > 1 ? 's' : '';
  return `${entry.recentSuccesses} série${plural} réussie${plural} sur ${entry.recentCount} ; il en faut ${PULSE.passNeeded} sur les ${PULSE.passWindow} dernières.`;
}

/** Une série, dans sa propre séance d'entraînement libre. */
function FreeRun({ level, bpm, onRestart }: { level: number; bpm: number; onRestart: () => void }) {
  const [session] = useState<SessionRecord>(() => ({
    id: newId(),
    kind: 'custom',
    startedAt: Date.now(),
    appVersion: __APP_VERSION__,
    curriculumVersion: CURRICULUM_VERSION,
    config: { presentation: 'click', items: [pulseCompetenceId(level)], length: 1 },
  }));
  const writer = useJournalWriter(session);
  const entry = pulseLevel(level)!;
  return (
    <>
      <PulseRun
        level={entry}
        bpm={bpm}
        sessionId={session.id}
        title={`Série · palier ${level}`}
        onRecord={(attempts) => {
          attempts.forEach(writer.recordAttempt);
          writer.endSession();
        }}
        doneActions={() => (
          <>
            <button type="button" className={primaryButton} onClick={onRestart}>
              Nouvelle série
            </button>
            <Link to="/" className={`${secondaryButton} flex items-center justify-center`}>
              Retour à l’accueil
            </Link>
          </>
        )}
      />
      {writer.saveFailed && <SaveFailedAlert />}
    </>
  );
}
