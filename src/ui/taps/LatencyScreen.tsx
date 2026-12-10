import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CALIBRATION,
  calibrationClicks,
  clockOrigins,
  evaluateCalibration,
  type ClockReading,
} from '../../core/rhythm/taps';
import type { PlaybackHandle } from '../../audio';
import { audioEngine } from '../audio';
import { OptionGroup } from '../components/OptionGroup';
import { ScreenHeader } from '../components/ScreenParts';
import { AudioGate } from '../question/AudioGate';
import { card, cardTitle, muted, primaryButton, secondaryButton } from '../styles';
import {
  exportRuns,
  formatMs,
  formatShare,
  INPUT_LABELS,
  loadDevice,
  loadRuns,
  OUTPUT_LABELS,
  saveDevice,
  saveRuns,
  suggestFromRuns,
  summarizeRun,
  TIGHTEST,
  type AudioOutput,
  type LatencyRun,
  type TapInput,
} from './latencyRuns';
import { TapPad, type Tap } from './TapPad';

const OUTPUTS = (Object.keys(OUTPUT_LABELS) as AudioOutput[]).map((value) => ({
  value,
  label: OUTPUT_LABELS[value],
}));
const TEMPOS = ['60', '80', '100'] as const;
type TempoChoice = (typeof TEMPOS)[number];

interface Measure {
  handle: PlaybackHandle;
  expected: number[];
  beat: number;
  taps: Tap[];
  readings: ClockReading[];
  frame: number;
  timer: number;
}

type Stage =
  { kind: 'idle' } | { kind: 'running' } | { kind: 'done'; run: LatencyRun } | { kind: 'failed' };

/**
 * Prototype des exercices tapés (§12.8) : mesure, sur cet appareil et avec chaque
 * sortie du son, l'écart entre un clic et la frappe qui le suit, et sa régularité.
 * Les mesures restent sur l'appareil ; on les copie pour les partager.
 */
export function LatencyScreen() {
  const [runs, setRuns] = useState<LatencyRun[]>(loadRuns);
  const [device, setDevice] = useState(loadDevice);
  const [output, setOutput] = useState<AudioOutput>('speaker');
  const [tempo, setTempo] = useState<TempoChoice>(String(CALIBRATION.bpm) as TempoChoice);
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const measure = useRef<Measure | null>(null);

  useEffect(() => saveRuns(runs), [runs]);
  useEffect(() => saveDevice(device), [device]);
  useEffect(() => () => stop(), []);

  function stop() {
    const current = measure.current;
    if (!current) return;
    cancelAnimationFrame(current.frame);
    window.clearTimeout(current.timer);
    current.handle.stop();
    measure.current = null;
  }

  function read(current: Measure) {
    const reading = audioEngine.clockReading();
    if (reading) current.readings.push(reading);
  }

  function start() {
    stop();
    const bpm = Number(tempo);
    const { events, expected, beat } = calibrationClicks(bpm);
    const handle = audioEngine.play(events);
    const current: Measure = { handle, expected, beat, taps: [], readings: [], frame: 0, timer: 0 };
    read(current);
    const origins = clockOrigins(current.readings);
    if (!origins) {
      handle.stop();
      setStage({ kind: 'failed' });
      return;
    }
    measure.current = current;
    // Relevés des horloges tout au long de la mesure : le plus juste l'emportera.
    const loop = () => {
      read(current);
      current.frame = requestAnimationFrame(loop);
    };
    current.frame = requestAnimationFrame(loop);
    const lastClick = expected[expected.length - 1] ?? 0;
    const end = origins.scheduledMs + (handle.startTime + lastClick + beat * 0.75) * 1000;
    current.timer = window.setTimeout(
      () => finish(current, bpm),
      Math.max(0, end - performance.now()) + 50,
    );
    setStage({ kind: 'running' });
  }

  function finish(current: Measure, bpm: number) {
    cancelAnimationFrame(current.frame);
    read(current);
    measure.current = null;
    const origins = clockOrigins(current.readings);
    const last = current.readings[current.readings.length - 1];
    if (!origins || !last) {
      setStage({ kind: 'failed' });
      return;
    }
    const expectedMs = current.expected.map(
      (time) => origins.scheduledMs + (current.handle.startTime + time) * 1000,
    );
    const result = evaluateCalibration(
      expectedMs,
      current.taps.map((tap) => tap.time),
      current.beat * 1000,
    );
    const round = (value: number) => Math.round(value * 10) / 10;
    const run: LatencyRun = {
      at: new Date().toISOString(),
      device: device.trim(),
      output,
      inputs: [...new Set<TapInput>(current.taps.map((tap) => tap.input))],
      bpm,
      offsetsMs: result.offsetsMs.map((offset) => (offset === null ? null : round(offset))),
      extraTaps: result.extraTaps,
      ignoredTaps: result.ignoredTaps,
      reportedMs: {
        base: round(last.baseLatency * 1000),
        output: round(last.outputLatency * 1000),
        timestamp: origins.heardMs === null ? null : round(origins.heardMs - origins.scheduledMs),
      },
      userAgent: navigator.userAgent,
    };
    setRuns((previous) => [run, ...previous]);
    setStage({ kind: 'done', run });
  }

  function onTap(tap: Tap) {
    const current = measure.current;
    if (!current) return;
    current.taps.push(tap);
    read(current);
  }

  const running = stage.kind === 'running';
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-5 px-4 py-6">
      <ScreenHeader
        backTo="/a-propos"
        backLabel="À propos"
        title="Latence des frappes"
        subtitle="Prototype des exercices tapés : l’écart entre un clic et ta frappe, sur cet appareil."
      />

      <section className={card} aria-labelledby="latence-mode-emploi">
        <h2 id="latence-mode-emploi" className={cardTitle}>
          Comment faire
        </h2>
        <ol className="flex list-decimal flex-col gap-1.5 pl-5">
          <li>Choisis la sortie du son, puis lance la mesure.</li>
          <li>
            Écoute les {CALIBRATION.countIn} premiers clics sans taper : ils donnent le tempo.
          </li>
          <li>
            Tape ensuite sur chacun des {CALIBRATION.clicks} clics suivants, du doigt sur le pavé ou
            avec la barre d’espace, en même temps que le son, sans chercher à le devancer.
          </li>
          <li>
            Refais la mesure avec chaque sortie : haut-parleur, écouteurs filaires, Bluetooth.
          </li>
        </ol>
      </section>

      <section className={card} aria-labelledby="latence-reglages">
        <h2 id="latence-reglages" className={cardTitle}>
          Mesure
        </h2>
        <div className="flex flex-col gap-2">
          <label htmlFor="latence-appareil" className="font-medium">
            Appareil
          </label>
          <input
            id="latence-appareil"
            value={device}
            onChange={(event) => setDevice(event.target.value)}
            autoComplete="off"
            placeholder="Par exemple : Galaxy A14"
            disabled={running}
            className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 placeholder:text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:placeholder:text-slate-400"
          />
        </div>
        <OptionGroup
          legend="Sortie du son"
          value={output}
          options={OUTPUTS}
          onChange={(value) => {
            if (!running) setOutput(value);
          }}
        />
        <OptionGroup
          legend="Tempo (à la noire)"
          value={tempo}
          options={TEMPOS.map((value) => ({ value, label: value }))}
          onChange={(value) => {
            if (!running) setTempo(value);
          }}
        />
        <AudioGate label="Activer le son" instruments={['click']}>
          {running ? (
            <p role="status" className="font-medium">
              Écoute les {CALIBRATION.countIn} clics d’élan, puis tape sur chaque clic.
            </p>
          ) : (
            <button type="button" className={primaryButton} onClick={start}>
              {stage.kind === 'idle' ? 'Lancer la mesure' : 'Nouvelle mesure'}
            </button>
          )}
          <TapPad
            active={running}
            onTap={onTap}
            label={running ? 'Tape ici sur chaque clic' : 'Pavé de frappe'}
          />
        </AudioGate>
        {stage.kind === 'failed' && (
          <p role="alert" className="text-red-700 dark:text-red-300">
            Le son n’a pas démarré : vérifie le volume, puis relance la mesure.
          </p>
        )}
      </section>

      {stage.kind === 'done' && (
        <section className={card} aria-labelledby="latence-resultat">
          <h2 id="latence-resultat" className={cardTitle}>
            Résultat
          </h2>
          <RunResult run={stage.run} />
        </section>
      )}

      <RunHistory runs={runs} onClear={() => setRuns([])} />
    </main>
  );
}

const VERDICTS = {
  ok: 'Frappes régulières : ce décalage pourrait servir de calibrage.',
  irregular: `Frappes trop irrégulières (écart-type au-delà de ${CALIBRATION.maxSdMs} ms) : recommence en suivant bien le son.`,
  incomplete: `Trop de clics manqués : recommence en tapant sur chacun des ${CALIBRATION.clicks} clics, après les ${CALIBRATION.countIn} d’élan.`,
} as const;

function RunResult({ run }: { run: LatencyRun }) {
  const summary = summarizeRun(run);
  const { stats } = summary;
  const extra =
    run.extraTaps > 0 ? `, ${run.extraTaps} frappe${run.extraTaps > 1 ? 's' : ''} en trop` : '';
  return (
    <>
      <p role="status" className="font-medium">
        {VERDICTS[summary.verdict]}
      </p>
      <dl className="flex flex-col text-sm">
        <Row term="Clics tapés">
          {summary.tapped} / {summary.expected}
          {extra}
        </Row>
        {stats && (
          <>
            <Row term="Décalage (écart médian)" strong>
              {formatMs(stats.medianMs, true)}
            </Row>
            <Row term="Latence annoncée">
              {run.reportedMs.timestamp === null ? 'inconnue' : formatMs(run.reportedMs.timestamp)}{' '}
              <span className={muted}>
                (base {formatMs(run.reportedMs.base)}, sortie {formatMs(run.reportedMs.output)})
              </span>
            </Row>
            {summary.afterReportedMs !== null && (
              <Row term="Hors latence annoncée">{formatMs(summary.afterReportedMs, true)}</Row>
            )}
            {summary.afterOutputLatencyMs !== null && (
              <Row term="Hors latence de sortie">
                {formatMs(summary.afterOutputLatencyMs, true)}
              </Row>
            )}
            <Row term="Régularité (écart-type)">{formatMs(stats.sdMs)}</Row>
            <Row term="90 % des frappes">à moins de {formatMs(stats.spreadMs.p90)} du décalage</Row>
            <Row term="Autour du décalage">
              {summary.within
                .map(({ toleranceMs, share }) => `±${toleranceMs} ms : ${formatShare(share)}`)
                .join(' · ')}
            </Row>
            <Row term="Dérive">{driftLabel(stats.driftMs, run.offsetsMs.length)}</Row>
          </>
        )}
      </dl>
      {stats && (
        <figure className="flex flex-col gap-1">
          <OffsetChart offsets={run.offsetsMs} median={stats.medianMs} />
          <figcaption className={`text-xs ${muted}`}>
            Un point par clic, de gauche à droite ; trait orange : l’écart médian ; plus haut, plus
            en retard ; × : clic manqué.
          </figcaption>
        </figure>
      )}
    </>
  );
}

function Row({
  term,
  strong = false,
  children,
}: {
  term: string;
  strong?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-slate-100 py-1.5 last:border-0 dark:border-slate-800">
      <dt className={muted}>{term}</dt>
      <dd className={`ml-auto text-right tabular-nums ${strong ? 'font-semibold' : ''}`}>
        {children}
      </dd>
    </div>
  );
}

/** Dérive dite en clair quand elle cumule au moins 30 ms sur la mesure. */
function driftLabel(driftMs: number, clicks: number): string {
  const perClick = `${formatMs(driftMs, true)} par clic`;
  if (Math.abs(driftMs) * (clicks - 1) < 30) return `${perClick}, stable`;
  return `${perClick} : tu ${driftMs > 0 ? 'ralentis' : 'accélères'} peu à peu`;
}

const CHART = { width: 320, height: 120, padding: 12 } as const;

/** Écart de chaque frappe, clic par clic, autour de l'écart médian. */
function OffsetChart({ offsets, median }: { offsets: readonly (number | null)[]; median: number }) {
  const values = offsets.filter((offset): offset is number => offset !== null);
  const reach = Math.max(40, ...values.map((value) => Math.abs(value - median)));
  const x = (index: number) =>
    CHART.padding + (index * (CHART.width - 2 * CHART.padding)) / Math.max(1, offsets.length - 1);
  const y = (value: number) =>
    CHART.height / 2 - ((value - median) / reach) * (CHART.height / 2 - CHART.padding);
  const low = Math.min(...values);
  const high = Math.max(...values);
  return (
    <svg
      viewBox={`0 0 ${CHART.width} ${CHART.height}`}
      role="img"
      aria-label={`Écart de chaque frappe à son clic, de ${formatMs(low, true)} à ${formatMs(high, true)} ; en haut, les frappes en retard sur l’écart médian.`}
      className="w-full rounded-xl bg-slate-50 dark:bg-slate-800/60"
    >
      <line
        x1={0}
        x2={CHART.width}
        y1={CHART.height / 2}
        y2={CHART.height / 2}
        className="stroke-amber-500"
        strokeWidth={1.5}
      />
      {offsets.map((offset, index) =>
        offset === null ? (
          <text
            key={index}
            x={x(index)}
            y={CHART.height / 2 + 4}
            textAnchor="middle"
            className="fill-red-700 text-[11px] dark:fill-red-300"
          >
            ×
          </text>
        ) : (
          <circle
            key={index}
            cx={x(index)}
            cy={y(offset)}
            r={4}
            className="fill-slate-800 dark:fill-slate-100"
          />
        ),
      )}
    </svg>
  );
}

function RunHistory({ runs, onClear }: { runs: readonly LatencyRun[]; onClear: () => void }) {
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');
  const [confirming, setConfirming] = useState(false);
  if (runs.length === 0) return null;
  const text = exportRuns(runs, __APP_VERSION__);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('done');
    } catch {
      setCopied('failed');
    }
  }

  return (
    <section className={card} aria-labelledby="latence-historique">
      <h2 id="latence-historique" className={cardTitle}>
        Mesures sur cet appareil
      </h2>
      <ul className="flex flex-col gap-2">
        {runs.map((run) => (
          <li key={run.at} className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            <RunLine run={run} />
          </li>
        ))}
      </ul>
      <ToleranceLine runs={runs} />
      <p className={`text-sm ${muted}`}>
        Elles ne quittent pas l’appareil. « Copier les mesures » les met dans le presse-papiers,
        avec le modèle du navigateur, pour les partager.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={primaryButton} onClick={() => void copy()}>
          Copier les mesures
        </button>
        {confirming ? (
          <button
            type="button"
            className={secondaryButton}
            onClick={() => {
              setConfirming(false);
              setCopied('idle');
              onClear();
            }}
          >
            Confirmer l’effacement
          </button>
        ) : (
          <button type="button" className={secondaryButton} onClick={() => setConfirming(true)}>
            Effacer les mesures
          </button>
        )}
      </div>
      {copied === 'done' && (
        <p role="status" className={muted}>
          Mesures copiées : colle-les dans un message.
        </p>
      )}
      {copied === 'failed' && (
        <div className="flex flex-col gap-2">
          <p role="alert">Copie impossible ici : sélectionne le texte ci-dessous.</p>
          <textarea
            readOnly
            aria-label="Mesures à copier"
            value={text}
            rows={8}
            className="rounded-xl border border-slate-300 bg-white p-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
      )}
    </section>
  );
}

/**
 * Ce que les mesures régulières disent des tolérances, comparé aux tolérances actuelles
 * dans le cas le plus serré (doubles croches à 76).
 */
function ToleranceLine({ runs }: { runs: readonly LatencyRun[] }) {
  const suggestion = suggestFromRuns(runs);
  if (!suggestion) return null;
  const fits = suggestion.inPlaceFloorMs <= TIGHTEST.inPlaceMs;
  return (
    <p className="text-sm">
      Tolérances d’après {suggestion.runs} mesure{suggestion.runs > 1 ? 's' : ''} régulière
      {suggestion.runs > 1 ? 's' : ''} : 90 % des frappes à moins de{' '}
      {formatMs(suggestion.inPlaceFloorMs)}, la moitié à moins de{' '}
      {formatMs(suggestion.preciseFloorMs)}.{' '}
      {fits
        ? `En place à ${formatMs(TIGHTEST.inPlaceMs)} (doubles croches à 76) : ça tient.`
        : `En place à ${formatMs(TIGHTEST.inPlaceMs)} (doubles croches à 76) : trop serré pour ${suggestion.worstGroup}.`}
    </p>
  );
}

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function RunLine({ run }: { run: LatencyRun }) {
  const { stats, tapped, expected } = summarizeRun(run);
  const inputs = run.inputs.map((input) => INPUT_LABELS[input]).join(', ');
  return (
    <>
      <p className="font-medium">
        {[
          run.device || 'Appareil sans nom',
          OUTPUT_LABELS[run.output],
          `${run.bpm} à la noire`,
        ].join(' · ')}
      </p>
      <p className={`${muted} tabular-nums`}>
        {dateFormat.format(new Date(run.at))}
        {inputs && ` · ${inputs}`} · {tapped} / {expected} clics
        {stats &&
          ` · décalage ${formatMs(stats.medianMs, true)} · écart-type ${formatMs(stats.sdMs)}`}
        {run.reportedMs.timestamp !== null &&
          ` · latence annoncée ${formatMs(run.reportedMs.timestamp)}`}
      </p>
    </>
  );
}
