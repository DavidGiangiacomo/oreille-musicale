import { useState, type ReactNode } from 'react';
import type { InstrumentId } from '../../core/exercise/rendition';
import { audioEngine, loadingLabel } from '../audio';
import { useSettings } from '../settings/settingsContext';
import { card, muted, primaryButton } from '../styles';

/**
 * Affiche son contenu une fois le son débloqué et les instruments chargés : celui des
 * réglages, ou ceux donnés (tous les timbres, pour les timbres variés). Si la page a
 * été ouverte directement (sans geste de l'utilisateur), propose de démarrer.
 */
export function AudioGate({
  children,
  label,
  instruments,
}: {
  children: ReactNode;
  label: string;
  instruments?: readonly InstrumentId[];
}) {
  const { settings } = useSettings();
  const needed = instruments ?? [settings.instrument];
  const [ready, setReady] = useState(
    () => audioEngine.running && needed.every((instrument) => audioEngine.isLoaded(instrument)),
  );
  const [loading, setLoading] = useState<{ instrument: InstrumentId; ratio: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setError(null);
    try {
      await audioEngine.unlock();
      for (const instrument of needed) {
        if (audioEngine.isLoaded(instrument)) continue;
        setLoading({ instrument, ratio: 0 });
        await audioEngine.load(instrument, (ratio) => setLoading({ instrument, ratio }));
      }
      setReady(true);
    } catch {
      setError('Le son n’a pas pu démarrer. Vérifie le volume et ta connexion, puis réessaie.');
    } finally {
      setLoading(null);
    }
  }

  if (ready) return children;
  return (
    <section className={card}>
      <p>Active le son pour commencer.</p>
      <button
        type="button"
        className={primaryButton}
        onClick={() => void start()}
        disabled={loading !== null}
      >
        {label}
      </button>
      {loading !== null && (
        <p role="status" className={muted}>
          {loadingLabel(loading.instrument, loading.ratio)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}
