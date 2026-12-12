import { isNativeApp } from './native';

/**
 * APK signé de la dernière version publiée. Le workflow « Publication » joint à
 * chaque Release une copie au nom fixe `oreille-musicale.apk` : GitHub redirige
 * alors cette adresse vers celle de la version la plus récente.
 */
export const ANDROID_APK_URL =
  'https://github.com/DavidGiangiacomo/oreille-musicale/releases/latest/download/oreille-musicale.apk';

/** Page des versions publiées (notes d'installation, empreinte SHA-256). */
export const ANDROID_RELEASES_URL = 'https://github.com/DavidGiangiacomo/oreille-musicale/releases';

/** Vrai sur la version web ouverte dans un navigateur Android. */
export function isAndroidBrowser(userAgent = navigator.userAgent): boolean {
  return !isNativeApp() && /\bAndroid\b/i.test(userAgent);
}
