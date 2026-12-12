import type { PulseResult, PulseSeries } from '../../core/rhythm/pulse';
import { formatMs } from '../taps/latencyRuns';
import { muted } from '../styles';
import { bpmLabel } from './labels';

/** Bilan d'une série (§12.6) : les retours, la dérive pendant les silences, la courbe. */
export function PulseResultView({ series, result }: { series: PulseSeries; result: PulseResult }) {
  const tolerance = formatMs(result.returnToleranceMs);
  const returned = result.cycles.filter((cycle) => cycle.returned).length;
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="font-medium">
        {result.success
          ? `Série réussie : les ${result.cycles.length} retours tombent à moins de ${tolerance}.`
          : `Série manquée : ${returned} retour${returned > 1 ? 's' : ''} sur ${result.cycles.length} à moins de ${tolerance}.`}
      </p>
      <ul className="flex flex-col text-sm" aria-label="Retours du clic">
        {result.cycles.map((cycle, index) => (
          <li
            key={index}
            className="flex justify-between gap-3 border-b border-slate-100 py-1.5 last:border-0 dark:border-slate-800"
          >
            <span className={muted}>Retour {index + 1}</span>
            <span className="tabular-nums">
              {cycle.returnMs === null
                ? 'frappe manquée'
                : `${formatMs(cycle.returnMs, true)} ${cycle.returned ? '· en place' : '· trop loin'}`}
            </span>
          </li>
        ))}
      </ul>
      <p>{driftSentence(series, result)}</p>
      {result.extraTaps > 0 && (
        <p className={`text-sm ${muted}`}>
          {result.extraTaps} frappe{result.extraTaps > 1 ? 's' : ''} entre deux temps, sans compter.
        </p>
      )}
      <figure className="flex flex-col gap-1">
        <PulseChart series={series} result={result} />
        <figcaption className={`text-xs ${muted}`}>
          Une frappe par point, de gauche à droite ; plus haut, plus en retard sur le métronome. En
          gris, les silences ; points cerclés : les retours du clic ; bande orange : ±{tolerance} ;
          × : temps manqué.
        </figcaption>
      </figure>
    </div>
  );
}

/**
 * Dérive pendant les silences, dite en clair quand, cumulée sur un silence, elle
 * dépasse la tolérance d'un retour.
 */
function driftSentence(series: PulseSeries, result: PulseResult): string {
  if (result.driftMs === null)
    return 'Pas assez de frappes pendant les silences pour juger ton tempo.';
  const beatMs = series.beat * 1000;
  const silentBeats = series.level.silenceBars * 4;
  const tapBpm = 60_000 / (beatMs + result.driftMs);
  const reference = `${bpmLabel(series.bpm)} à la noire`;
  if (Math.abs(result.driftMs) * silentBeats < result.returnToleranceMs) {
    return `Pendant les silences, ton tempo reste stable (${reference}).`;
  }
  return `Pendant les silences, tu ${result.driftMs < 0 ? 'accélères' : 'ralentis'} : environ ${bpmLabel(tapBpm)} à la noire au lieu de ${bpmLabel(series.bpm)}.`;
}

const CHART = { width: 320, height: 140, padding: 10 } as const;

function PulseChart({ series, result }: { series: PulseSeries; result: PulseResult }) {
  const count = series.beats.length;
  const values = result.offsetsMs.filter((offset): offset is number => offset !== null);
  const reach = Math.max(result.returnToleranceMs * 2, ...values.map(Math.abs));
  const step = (CHART.width - 2 * CHART.padding) / Math.max(1, count - 1);
  const x = (index: number) => CHART.padding + index * step;
  const mid = CHART.height / 2;
  const y = (value: number) => mid - (value / reach) * (mid - CHART.padding);
  const band = (result.returnToleranceMs / reach) * (mid - CHART.padding);
  const returns = new Set(series.returns);
  // Zones de silence : suites de temps contigus.
  const silences: { from: number; to: number }[] = [];
  series.beats.forEach((beat, index) => {
    if (beat.part !== 'silence') return;
    const last = silences[silences.length - 1];
    if (last && last.to === index - 1) last.to = index;
    else silences.push({ from: index, to: index });
  });
  const low = values.length > 0 ? Math.min(...values) : 0;
  const high = values.length > 0 ? Math.max(...values) : 0;
  return (
    <svg
      viewBox={`0 0 ${CHART.width} ${CHART.height}`}
      role="img"
      aria-label={`Écart de chaque frappe au métronome, de ${formatMs(low, true)} à ${formatMs(high, true)}, sur ${count} temps dont ${values.length} tapés.`}
      className="w-full rounded-xl bg-slate-50 dark:bg-slate-800/60"
    >
      {silences.map(({ from, to }) => (
        <rect
          key={from}
          x={x(from) - step / 2}
          width={(to - from + 1) * step}
          y={0}
          height={CHART.height}
          className="fill-slate-200 dark:fill-slate-700"
        />
      ))}
      <rect
        x={0}
        width={CHART.width}
        y={mid - band}
        height={band * 2}
        className="fill-amber-500/20"
      />
      <line
        x1={0}
        x2={CHART.width}
        y1={mid}
        y2={mid}
        className="stroke-amber-500"
        strokeWidth={1}
      />
      {result.offsetsMs.map((offset, index) =>
        offset === null ? (
          <text
            key={index}
            x={x(index)}
            y={mid + 4}
            textAnchor="middle"
            className="fill-red-700 text-[10px] dark:fill-red-300"
          >
            ×
          </text>
        ) : (
          <circle
            key={index}
            cx={x(index)}
            cy={y(offset)}
            r={returns.has(index) ? 4 : 2.5}
            className={
              returns.has(index)
                ? 'fill-amber-500 stroke-slate-900 dark:stroke-slate-100'
                : 'fill-slate-800 dark:fill-slate-100'
            }
            strokeWidth={returns.has(index) ? 1.5 : 0}
          />
        ),
      )}
    </svg>
  );
}
