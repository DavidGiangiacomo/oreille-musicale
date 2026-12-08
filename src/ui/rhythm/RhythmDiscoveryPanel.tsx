import { useState } from 'react';
import type { StepDef, StepPhase } from '../../core/curriculum';
import type { RhythmBar } from '../../core/rhythm/bar';
import { CELLS, syllablesOf, type BinaryCell } from '../../core/rhythm/cells';
import { comparisonBar, discoveryBars, DISCOVERY_TEMPOS } from '../../core/rhythm/step';
import type { Random } from '../../core/random';
import { audioEngine } from '../audio';
import { PHASE_LABELS } from '../progress/labels';
import { useSettings } from '../settings/settingsContext';
import { card, cardTitle, muted, primaryButton, secondaryButton } from '../styles';
import { CellGlyph } from './CellGlyph';
import { cellSyllables } from './syllables';

const TEMPO_LABELS = ['Lent', 'Modéré', 'Rapide'] as const;

const lower = (text: string) => text.replace(/^./, (c) => c.toLowerCase());

/** Une mesure écrite en petit, pour montrer ce qu'on va entendre. */
function BarPreview({ cells }: { cells: readonly BinaryCell[] }) {
  return (
    <ol
      aria-hidden="true"
      className="grid grid-cols-4 gap-1 rounded-lg bg-white p-1 dark:bg-slate-900"
    >
      {cells.map((cell, beat) => (
        <li key={beat} className="flex justify-center">
          <CellGlyph cell={cell} scale={0.4} staff />
        </li>
      ))}
    </ol>
  );
}

/**
 * Découverte d'une étape de rythme (§12.7) : chaque nouvelle cellule écrite, nommée et
 * dite, puis entendue entre des noires à trois tempos, et comparée à sa voisine.
 * Rien n'est noté.
 */
export function RhythmDiscoveryPanel({
  step,
  random,
  nextPhase,
  onListen,
  onContinue,
}: {
  step: StepDef;
  random: Random;
  nextPhase: StepPhase;
  onListen: () => void;
  onContinue: () => void;
}) {
  const { settings } = useSettings();
  const [playing, setPlaying] = useState<string>('');
  const cells = step.newItems as BinaryCell[];
  const several = cells.length > 1;
  const showSyllables = settings.rhythmSyllables === 'takadimi';

  function play(bar: RhythmBar, description: string) {
    onListen();
    audioEngine.play(bar.events, { instrument: settings.instrument });
    setPlaying(`${description} · noire = ${bar.bpm}`);
  }

  return (
    <section className={card} aria-labelledby="decouverte">
      <h2 id="decouverte" className={cardTitle}>
        Découverte
      </h2>
      <p className={muted}>
        Écoute {several ? 'chaque cellule' : 'la nouvelle cellule'} entre des noires, lentement puis
        plus vite. Bats la pulsation du pied ou de la main : chaque cellule dure un temps.
        {step.presentation === 'count' &&
          ' Ici, le métronome ne joue que le décompte : à toi de garder la pulsation.'}{' '}
        Rien n'est noté : passe à la suite quand tu veux.
      </p>
      {cells.map((cell) => {
        const { name } = CELLS[cell];
        const spoken = syllablesOf(cell).length > 0;
        return (
          <div key={cell} className="flex flex-col gap-2">
            <div className="flex items-center gap-4">
              <span className="flex w-16 shrink-0 justify-center">
                <CellGlyph cell={cell} scale={0.75} staff />
              </span>
              <div className="flex flex-col">
                <h3 className="font-semibold">{name}</h3>
                {showSyllables && spoken && (
                  <p className={`text-sm italic ${muted}`}>
                    <span className="sr-only">Syllabes : </span>
                    {cellSyllables(cell)}
                  </p>
                )}
              </div>
            </div>
            <p className="text-sm">
              {cell === 'q' ? 'Quatre noires' : `Noire, ${lower(name)}, noire, ${lower(name)}`} :
            </p>
            <BarPreview cells={['q', cell, 'q', cell]} />
            <div
              role="group"
              aria-label={`Écouter : ${lower(name)}`}
              className="grid grid-cols-3 gap-2"
            >
              {DISCOVERY_TEMPOS.map((tempo, index) => (
                <button
                  key={tempo}
                  type="button"
                  className={`${secondaryButton} px-1! whitespace-nowrap`}
                  onClick={() =>
                    play(
                      discoveryBars(step, cell, random)[index] as RhythmBar,
                      `${name}, tempo ${lower(TEMPO_LABELS[index] ?? '')}`,
                    )
                  }
                >
                  <span aria-hidden="true">▶ </span>
                  {TEMPO_LABELS[index]}
                </button>
              ))}
            </div>
            {(step.contrast[cell] ?? []).map((neighbor) => {
              const other = CELLS[neighbor as BinaryCell].name;
              return (
                <button
                  key={neighbor}
                  type="button"
                  className={secondaryButton}
                  onClick={() =>
                    play(
                      comparisonBar(step, cell, neighbor as BinaryCell, random),
                      `Noire, ${lower(name)}, noire, ${lower(other)}`,
                    )
                  }
                >
                  <span aria-hidden="true">▶ </span>Comparer avec {lower(other)}
                </button>
              );
            })}
          </div>
        );
      })}
      {several && (
        <button
          type="button"
          className={secondaryButton}
          onClick={() => {
            const [first, second] = cells as [BinaryCell, BinaryCell];
            play(
              comparisonBar(step, second, first, random),
              `Noire, ${lower(CELLS[second].name)}, noire, ${lower(CELLS[first].name)}`,
            );
          }}
        >
          <span aria-hidden="true">▶ </span>Les comparer
        </button>
      )}
      <p className={`text-sm ${muted}`} aria-live="polite">
        {playing}
      </p>
      <button type="button" className={primaryButton} onClick={onContinue}>
        Continuer : {PHASE_LABELS[nextPhase].toLowerCase()}
      </button>
    </section>
  );
}
