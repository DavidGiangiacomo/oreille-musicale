import { Link } from 'react-router';
import { card, cardTitle, muted, primaryButton } from '../styles';

/** Pulsation intérieure en entraînement libre (§12.6). */
export function PulseLauncher() {
  return (
    <section className={card} aria-labelledby="pulsation-interieure">
      <h2 id="pulsation-interieure" className={cardTitle}>
        Pulsation intérieure
      </h2>
      <p className={muted}>
        Le métronome joue, puis se tait : tape chaque temps sans t’arrêter, et vois si tu es resté
        en place quand le clic revient. Huit paliers, du doigt sur l’écran ou à la barre d’espace.
      </p>
      <Link to="/pulsation" className={`${primaryButton} flex items-center justify-center`}>
        Travailler la pulsation
      </Link>
    </section>
  );
}
