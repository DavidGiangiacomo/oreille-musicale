import { ANDROID_APK_URL } from '../../platform/androidApp';
import { card, cardTitle, muted, primaryButton } from '../styles';

/** Carte de téléchargement de l'APK, montrée sur le site ouvert dans un navigateur Android. */
export function AndroidAppCard() {
  return (
    <section className={card} aria-labelledby="appli-android">
      <h2 id="appli-android" className={cardTitle}>
        Appli Android
      </h2>
      <p>
        L’appli fonctionne sans connexion et peut te rappeler ta séance chaque jour. Ouvre le
        fichier téléchargé, puis autorise l’installation depuis ton navigateur.
      </p>
      <a
        className={`${primaryButton} inline-flex items-center justify-center`}
        href={ANDROID_APK_URL}
      >
        Télécharger l’APK
      </a>
      <p className={`text-sm ${muted}`}>
        Ta progression sur ce site ne passe pas toute seule dans l’appli : relie-les par la
        synchronisation, ou exporte une sauvegarde ici et importe-la là-bas.
      </p>
    </section>
  );
}
