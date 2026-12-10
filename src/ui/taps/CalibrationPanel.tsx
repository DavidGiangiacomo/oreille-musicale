import { useState } from 'react';
import {
  CALIBRATION,
  calibrationClicks,
  evaluateCalibration,
  type CalibrationVerdict,
} from '../../core/rhythm/taps';
import { card, cardTitle, primaryButton, secondaryButton } from '../styles';
import { saveCalibration, type DeviceCalibration } from './deviceCalibration';
import { TapPad } from './TapPad';
import { recordingMs, useTapRecorder, type Recording } from './useTapRecorder';

type Stage =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'failed'; verdict: Exclude<CalibrationVerdict, 'ok'> | 'silent' };

const FAILURES = {
  irregular: `Frappes trop irrégulières (écart-type au-delà de ${CALIBRATION.maxSdMs} ms) : recommence en suivant bien le son.`,
  incomplete: `Trop de clics manqués : recommence en tapant sur chacun des ${CALIBRATION.clicks} clics, après les ${CALIBRATION.countIn} d’élan.`,
  silent: 'Le son n’a pas démarré : vérifie le volume, puis recommence.',
} as const;

/**
 * Calibrage des frappes (§12.5) : 16 clics à taper à 100 à la noire, après 4 d'élan.
 * L'écart médian devient le décalage de l'appareil, gardé sur l'appareil.
 */
export function CalibrationPanel({
  reason,
  onCalibrated,
  onCancel,
}: {
  /** Pourquoi calibrer maintenant. */
  reason: string;
  onCalibrated: (calibration: DeviceCalibration) => void;
  onCancel?: () => void;
}) {
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const recorder = useTapRecorder();

  function start() {
    const { events, expected, beat } = calibrationClicks();
    const lastClick = expected[expected.length - 1] ?? 0;
    const started = recorder.start(events, lastClick + beat * 0.75, (recording) =>
      finish(recording, expected, beat),
    );
    setStage(started ? { kind: 'running' } : { kind: 'failed', verdict: 'silent' });
  }

  function finish(recording: Recording | null, expected: number[], beat: number) {
    const last = recording?.readings[recording.readings.length - 1];
    if (!recording || !last) {
      setStage({ kind: 'failed', verdict: 'silent' });
      return;
    }
    const result = evaluateCalibration(
      expected.map((time) => recordingMs(recording, time)),
      recording.taps.map((tap) => tap.time),
      beat * 1000,
    );
    if (result.verdict !== 'ok' || !result.stats) {
      setStage({
        kind: 'failed',
        verdict: result.verdict === 'ok' ? 'incomplete' : result.verdict,
      });
      return;
    }
    const calibration: DeviceCalibration = {
      offsetMs: Math.round(result.stats.medianMs * 10) / 10,
      sdMs: Math.round(result.stats.sdMs * 10) / 10,
      outputLatencyMs: Math.round(last.outputLatency * 1000 * 10) / 10,
      at: Date.now(),
    };
    saveCalibration(calibration);
    setStage({ kind: 'idle' });
    onCalibrated(calibration);
  }

  const running = stage.kind === 'running';
  return (
    <section className={card} aria-labelledby="calibrage-titre">
      <h2 id="calibrage-titre" className={cardTitle}>
        Calibrage des frappes
      </h2>
      <p>{reason}</p>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5">
        <li>Écoute les {CALIBRATION.countIn} premiers clics sans taper : ils donnent le tempo.</li>
        <li>
          Tape ensuite sur chacun des {CALIBRATION.clicks} clics suivants, du doigt sur le pavé ou
          avec la barre d’espace, en même temps que le son.
        </li>
      </ol>
      {running ? (
        <p role="status" className="font-medium">
          Écoute les {CALIBRATION.countIn} clics d’élan, puis tape sur chaque clic.
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" className={primaryButton} onClick={start}>
            {stage.kind === 'failed' ? 'Recommencer le calibrage' : 'Lancer le calibrage'}
          </button>
          {onCancel && (
            <button type="button" className={secondaryButton} onClick={onCancel}>
              Garder le calibrage actuel
            </button>
          )}
        </div>
      )}
      <TapPad
        active={running}
        onTap={(tap) => recorder.tap(tap)}
        label={running ? 'Tape ici sur chaque clic' : 'Pavé de frappe'}
      />
      {stage.kind === 'failed' && (
        <p role="alert" className="text-red-700 dark:text-red-300">
          {FAILURES[stage.verdict]}
        </p>
      )}
    </section>
  );
}
