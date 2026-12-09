import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { RhythmPresentation } from '../../core/exercise/rendition';
import {
  BINARY_CELLS,
  CELLS,
  sortCells,
  TERNARY_CELLS,
  type RhythmCell,
} from '../../core/rhythm/cells';
import { meterOfCell, METERS, type RhythmFamily } from '../../core/rhythm/meter';
import { canPlayCells, DEFAULT_RHYTHM_SERIES_LENGTH } from '../../core/rhythm/series';
import { requestPersistentStorage } from '../../platform/storage';
import { loadingLabel, prepareAudio } from '../audio';
import { OptionGroup } from '../components/OptionGroup';
import { CellGlyph } from '../rhythm/CellGlyph';
import { isRhythmPresentation, rhythmPath } from '../rhythm/rhythmParams';
import { useSettings } from '../settings/settingsContext';
import { card, cardTitle, muted, primaryButton, toggleButton } from '../styles';

const PRESENTATIONS: readonly { value: RhythmPresentation; label: string }[] = [
  { value: 'click', label: 'Avec métronome' },
  { value: 'count', label: 'Décompte seul' },
  { value: 'melody', label: 'Mélodie' },
];

const METER_OPTIONS: readonly { value: RhythmFamily; label: string }[] = [
  { value: 'rhy', label: '4/4 · binaire' },
  { value: 'rh6', label: '6/8 · ternaire' },
];

const FIRST_CELLS: Readonly<Record<RhythmFamily, RhythmCell[]>> = {
  rhy: ['q', 'ee', 'r'],
  rh6: ['dq', 'eee', 'qe'],
};

const PRESETS: Readonly<Record<RhythmFamily, readonly { label: string; cells: RhythmCell[] }[]>> = {
  rhy: [
    { label: 'Premières cellules', cells: FIRST_CELLS.rhy },
    { label: 'Doubles croches', cells: ['q', 'ee', 'ssss', 'ess', 'sse'] },
    { label: 'Toutes', cells: [...BINARY_CELLS] },
  ],
  rh6: [
    { label: 'Premières cellules', cells: FIRST_CELLS.rh6 },
    { label: 'Noires et croches', cells: ['dq', 'eee', 'qe', 'eq'] },
    { label: 'Toutes', cells: [...TERNARY_CELLS] },
  ],
};

/** Ce qu'on entend, selon la mesure. */
const METER_HINTS: Readonly<Record<RhythmFamily, string>> = {
  rhy: 'Écoute une mesure à 4 temps, puis écris-la temps par temps avec les cellules de ton choix.',
  rh6: 'Écoute une mesure de 6/8, deux temps divisés chacun en trois croches, puis écris-la temps par temps avec les cellules de ton choix.',
};

const LAST_CHOICE_KEY = 'oreille-musicale:derniere-dictee';

interface Choice {
  presentation: RhythmPresentation;
  cells: RhythmCell[];
}

/** Dernier choix, mémorisé sur cet appareil comme pour les séries d'intervalles. */
function loadLastChoice(): Choice {
  try {
    const stored = JSON.parse(localStorage.getItem(LAST_CHOICE_KEY) ?? 'null') as Partial<Choice>;
    const cells = sortCells(Array.isArray(stored?.cells) ? stored.cells : []);
    const presentation =
      typeof stored?.presentation === 'string' && isRhythmPresentation(stored.presentation)
        ? stored.presentation
        : 'click';
    return { presentation, cells: canPlayCells(cells) ? cells : FIRST_CELLS.rhy };
  } catch {
    return { presentation: 'click', cells: FIRST_CELLS.rhy };
  }
}

function saveLastChoice(choice: Choice) {
  try {
    localStorage.setItem(LAST_CHOICE_KEY, JSON.stringify(choice));
  } catch {
    // Stockage indisponible : le choix n'est simplement pas retenu.
  }
}

/** Entraînement libre à la dictée rythmique (§12.4), avant son parcours. */
export function RhythmLauncher() {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const [initial] = useState(loadLastChoice);
  const [presentation, setPresentation] = useState(initial.presentation);
  const [family, setFamily] = useState<RhythmFamily>(() =>
    initial.cells[0] ? meterOfCell(initial.cells[0]).family : 'rhy',
  );
  const [cells, setCells] = useState(initial.cells);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const playable = canPlayCells(cells);

  function chooseMeter(next: RhythmFamily) {
    setFamily(next);
    setCells((current) =>
      current[0] && meterOfCell(current[0]).family === next ? current : FIRST_CELLS[next],
    );
  }

  function toggle(cell: RhythmCell) {
    setCells((current) =>
      current.includes(cell)
        ? current.filter((code) => code !== cell)
        : sortCells([...current, cell]),
    );
  }

  async function start() {
    if (!playable) return;
    setError(null);
    try {
      void requestPersistentStorage();
      setProgress(0);
      await prepareAudio(settings.instrument, setProgress);
      saveLastChoice({ presentation, cells });
      void navigate(rhythmPath(presentation, cells));
    } catch {
      setError(
        'Le son n’a pas pu démarrer. Vérifie ta connexion et réessaie, ou choisis le son pur.',
      );
    } finally {
      setProgress(null);
    }
  }

  return (
    <section className={card} aria-labelledby="dictee-rythmique">
      <h2 id="dictee-rythmique" className={cardTitle}>
        Dictée rythmique
      </h2>
      <p className={muted}>
        {METER_HINTS[family]} Marque la pulsation du pied ou de la main pendant le décompte.
      </p>

      <OptionGroup legend="Mesure" value={family} options={METER_OPTIONS} onChange={chooseMeter} />

      <OptionGroup
        legend="Pulsation"
        value={presentation}
        options={PRESENTATIONS}
        onChange={setPresentation}
      />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-400">
          Cellules ({cells.length})
        </legend>
        <div className="flex flex-wrap gap-2">
          {PRESETS[family].map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="min-h-11 rounded-full border border-slate-300 px-4 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              onClick={() => setCells(preset.cells)}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {METERS[family].cells.map((cell) => {
            const { name, short } = CELLS[cell];
            return (
              <button
                key={cell}
                type="button"
                aria-pressed={cells.includes(cell)}
                onClick={() => toggle(cell)}
                className={`${toggleButton} flex flex-col items-center justify-center gap-0.5 py-1.5`}
              >
                <CellGlyph cell={cell} scale={0.36} />
                <span className="text-xs">
                  {short}
                  {name !== short && <span className="sr-only"> ({name})</span>}
                </span>
              </button>
            );
          })}
        </div>
        {!playable && (
          <p className="text-sm text-red-700 dark:text-red-300">
            Choisis au moins deux cellules, dont une qui commence par une note.
          </p>
        )}
      </fieldset>

      <button
        type="button"
        className={primaryButton}
        onClick={() => void start()}
        disabled={progress !== null || !playable}
      >
        Commencer · {DEFAULT_RHYTHM_SERIES_LENGTH} mesures
      </button>
      {progress !== null && (
        <p role="status" className={muted}>
          {loadingLabel(settings.instrument, progress)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}
