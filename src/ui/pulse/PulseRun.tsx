import { useMemo, useState, type ReactNode } from 'react';
import type { Attempt } from '../../core/journal';
import {
  evaluatePulse,
  PULSE,
  pulseAttempts,
  pulseSeries,
  type PulseLevel,
  type PulseResult,
  type PulseSeries,
} from '../../core/rhythm/pulse';
import { audioEngine } from '../audio';
import { newId } from '../ids';
import { card, cardTitle, muted, primaryButton, secondaryButton } from '../styles';
import { CalibrationPanel } from '../taps/CalibrationPanel';
import {
  calibrationLabel,
  loadCalibration,
  outputChanged,
  type DeviceCalibration,
} from '../taps/deviceCalibration';
import { TapPad } from '../taps/TapPad';
import { recordingMs, useTapRecorder, type Recording } from '../taps/useTapRecorder';
import { barsLabel, durationLabel, levelDescription, seriesSeconds } from './labels';
import { PulseResultView } from './PulseResultView';

type Stage =
  | { kind: 'calibrate'; reason: string; cancellable: boolean }
  | { kind: 'ready' }
  | { kind: 'running' }
  | { kind: 'done'; series: PulseSeries; result: PulseResult }
  | { kind: 'failed' };

const FIRST_CALIBRATION =
  'Avant la première série sur cet appareil : l’appli mesure le retard entre le son et ta frappe, pour ne pas te le compter. À refaire si tu changes de sortie du son (haut-parleur, écouteurs).';
const RECALIBRATION =
  'Refais le calibrage quand tu changes de sortie du son (haut-parleur, écouteurs filaires ou Bluetooth) : le retard du son n’est plus le même.';

/**
 * Une série de pulsation intérieure (§12.6) : calibrage si besoin, consignes, série,
 * puis bilan. Pendant la série, rien à l'écran ne bat la mesure : le pavé ne s'allume
 * qu'aux frappes. Les réponses (une par cycle) sont remises à `onRecord`.
 */
export function PulseRun({
  level,
  bpm = level.bpm,
  sessionId,
  onRecord,
  title,
  readyActions,
  doneActions,
}: {
  level: PulseLevel;
  bpm?: number;
  sessionId: string;
  onRecord: (attempts: Attempt[]) => void;
  title: string;
  /** Boutons de plus avant la série (passer la série, dans la séance du jour). */
  readyActions?: ReactNode;
  /** Boutons après le bilan. */
  doneActions: (restart: () => void) => ReactNode;
}) {
  const [calibration, setCalibration] = useState<DeviceCalibration | null>(loadCalibration);
  const [stage, setStage] = useState<Stage>(() =>
    calibration
      ? { kind: 'ready' }
      : { kind: 'calibrate', reason: FIRST_CALIBRATION, cancellable: false },
  );
  const recorder = useTapRecorder();
  // La sortie du son a changé depuis le calibrage : écouteurs branchés, par exemple.
  const changed = useMemo(() => {
    const reading = calibration ? audioEngine.clockReading() : null;
    return calibration && reading
      ? outputChanged(calibration, reading.outputLatency * 1000)
      : false;
  }, [calibration]);

  if (stage.kind === 'calibrate') {
    return (
      <CalibrationPanel
        reason={stage.reason}
        onCalibrated={(value) => {
          setCalibration(value);
          setStage({ kind: 'ready' });
        }}
        onCancel={stage.cancellable ? () => setStage({ kind: 'ready' }) : undefined}
      />
    );
  }

  function start() {
    const series = pulseSeries(level, bpm);
    const started = recorder.start(series.events, series.end, (recording) =>
      finish(series, recording),
    );
    setStage(started ? { kind: 'running' } : { kind: 'failed' });
  }

  function finish(series: PulseSeries, recording: Recording | null) {
    if (!recording) {
      setStage({ kind: 'failed' });
      return;
    }
    const origin = recordingMs(recording, 0);
    const result = evaluatePulse(
      series,
      recording.taps.map((tap) => tap.time - origin),
      calibration?.offsetMs ?? 0,
    );
    // Instant de chaque retour sur l'horloge murale, pour le journal.
    const wallOffset = Date.now() - performance.now();
    onRecord(
      pulseAttempts(series, result, {
        newId,
        sessionId,
        returnAt: (cycle) =>
          wallOffset +
          recordingMs(recording, series.beats[series.returns[cycle] ?? 0]?.at ?? series.end),
      }),
    );
    setStage({ kind: 'done', series, result });
  }

  function stop() {
    recorder.stop();
    setStage({ kind: 'ready' });
  }

  const running = stage.kind === 'running';
  return (
    <section className={card} aria-labelledby="pulsation-serie">
      <h2 id="pulsation-serie" className={cardTitle}>
        {title}
      </h2>
      {stage.kind === 'done' ? (
        <>
          <PulseResultView series={stage.series} result={stage.result} />
          <div className="grid gap-2 sm:grid-cols-2">
            {doneActions(() => setStage({ kind: 'ready' }))}
          </div>
        </>
      ) : (
        <>
          <p className={muted}>{levelDescription(level, bpm)}</p>
          {running ? (
            <p role="status" className="font-medium">
              Tape chaque temps, sans t’arrêter, jusqu’au dernier clic.
            </p>
          ) : (
            <>
              <ol className="flex list-decimal flex-col gap-1.5 pl-5">
                <li>Une mesure d’élan donne le tempo : commence à taper dès le premier temps.</li>
                <li>
                  {PULSE.cycles} fois de suite, le métronome joue {PULSE.clickBars} mesures, puis se
                  tait {barsLabel(level.silenceBars)} : continue à taper chaque temps. Quand le clic
                  revient, on voit si tu es resté en place.
                </li>
                <li>
                  Pendant le silence, rien à l’écran ne bat la mesure : le pavé s’allume seulement à
                  tes frappes. Durée : environ {durationLabel(seriesSeconds(level, bpm))}.
                </li>
              </ol>
              {changed && (
                <p role="alert" className="text-amber-800 dark:text-amber-200">
                  La sortie du son semble avoir changé depuis le calibrage : recalibre pour que tes
                  frappes soient bien jugées.
                </p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" className={primaryButton} onClick={start}>
                  {stage.kind === 'failed' ? 'Relancer la série' : 'Commencer la série'}
                </button>
                {readyActions}
              </div>
              {calibration && (
                <p className={`text-sm ${muted}`}>
                  Frappes calibrées sur cet appareil ({calibrationLabel(calibration)}).{' '}
                  <button
                    type="button"
                    className="font-medium underline underline-offset-4"
                    onClick={() =>
                      setStage({ kind: 'calibrate', reason: RECALIBRATION, cancellable: true })
                    }
                  >
                    Recalibrer
                  </button>
                </p>
              )}
            </>
          )}
          <TapPad
            active={running}
            onTap={(tap) => recorder.tap(tap)}
            label={running ? 'Tape ici chaque temps' : 'Pavé de frappe'}
          />
          {running && (
            <button type="button" className={secondaryButton} onClick={stop}>
              Arrêter la série
            </button>
          )}
          {stage.kind === 'failed' && (
            <p role="alert" className="text-red-700 dark:text-red-300">
              Le son n’a pas démarré : vérifie le volume, puis relance la série.
            </p>
          )}
        </>
      )}
    </section>
  );
}
