import { devices, expect, test } from '@playwright/test';

// Lien vers l'APK de la dernière version publiée (copie au nom fixe jointe à la Release).
const APK =
  'https://github.com/DavidGiangiacomo/oreille-musicale/releases/latest/download/oreille-musicale.apk';

// Le projet émule un Pixel 7 : navigateur Android par défaut.
test('dans un navigateur Android, une carte propose de télécharger l’APK', async ({ page }) => {
  await page.goto('./#/bienvenue');
  await page.getByRole('button', { name: "C'est parti" }).click();
  const card = page.getByRole('region', { name: 'Appli Android' });
  await expect(card.getByRole('link', { name: 'Télécharger l’APK' })).toHaveAttribute('href', APK);
});

test.describe('sur ordinateur', () => {
  test.use({ userAgent: devices['Desktop Chrome'].userAgent });

  test('un lien discret en bas de l’accueil, et dans « À propos »', async ({ page }) => {
    await page.goto('./#/bienvenue');
    await page.getByRole('button', { name: "C'est parti" }).click();
    await expect(page.getByRole('region', { name: 'Appli Android' })).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Télécharger l’appli Android (APK)' }),
    ).toHaveAttribute('href', APK);
    await page.getByRole('link', { name: /À propos/ }).click();
    const about = page.getByRole('region', { name: 'Appli Android' });
    await expect(about.getByRole('link', { name: 'Télécharger l’APK' })).toHaveAttribute(
      'href',
      APK,
    );
  });
});
