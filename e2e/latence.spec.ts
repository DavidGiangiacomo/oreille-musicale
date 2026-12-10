import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Prototype des exercices tapés (§12.8) : mesure de l'écart entre un clic et la frappe
// qui le suit. Les frappes sont simulées dans la page, sur l'horloge du moteur silencieux.

declare global {
  interface Window {
    __oreilleSons?: { midi: number; start: number; instrument?: string }[][];
    __oreilleDebuts?: number[];
  }
}

async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect
    .soft(results.violations.map((v) => `${v.id} : ${v.nodes[0]?.target.join(' ')}`))
    .toEqual([]);
}

/**
 * Tape à la barre d'espace `lateMs` après chaque clic à taper (après les 4 d'élan),
 * plus une frappe pendant l'élan et une deuxième sur le 3e clic à taper.
 */
async function tapAlong(page: Page, lateMs: number) {
  await page.evaluate((late) => {
    const sound = window.__oreilleSons?.at(-1) ?? [];
    const start = window.__oreilleDebuts?.at(-1) ?? 0;
    const press = (at: number) =>
      window.setTimeout(
        () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space' })),
        Math.max(0, at - performance.now()),
      );
    sound.forEach((click, index) => {
      const at = start + click.start * 1000;
      if (index === 1) press(at + late);
      if (index >= 4) press(at + late);
      if (index === 6) press(at + late + 150);
    });
  }, lateMs);
}

test('mesure l’écart entre clic et frappe, garde et copie les mesures', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./#/a-propos');
  await page.getByRole('link', { name: 'Mesurer la latence des frappes' }).click();
  await expect(page.getByRole('heading', { name: 'Latence des frappes' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Appareil' }).fill('Pixel de test');
  await page.getByRole('button', { name: 'Bluetooth' }).click();
  await page.getByRole('button', { name: '100', exact: true }).click();
  await page.getByRole('button', { name: 'Activer le son' }).click();
  await page.getByRole('button', { name: 'Lancer la mesure' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Écoute les 4 clics d’élan, puis tape sur chaque clic.',
  );
  const sound = await page.evaluate(() => window.__oreilleSons?.at(-1) ?? []);
  expect(sound).toHaveLength(20);
  expect(sound.every((event) => event.instrument === 'click')).toBe(true);
  expect(sound[1]?.start).toBeCloseTo(0.6, 6); // 100 à la noire
  await tapAlong(page, 30);

  const result = page.getByRole('region', { name: 'Résultat' });
  await expect(result.getByRole('status')).toHaveText(
    'Frappes régulières : ce décalage pourrait servir de calibrage.',
    { timeout: 20_000 },
  );
  // L'élan ne compte pas ; la deuxième frappe sur un même clic est en trop.
  await expect(result.getByText('16 / 16, 1 frappe en trop')).toBeVisible();
  // Les minuteries de la page ne partent pas en avance : 30 ms, à quelques ms près (et à
  // l'arrondi des horloges), avant comme après la latence annoncée, nulle ici.
  await expect(result.getByText(/^\+(29|3\d|4\d) ms$/)).toHaveCount(2);
  await expect(
    result.getByRole('img', { name: /^Écart de chaque frappe à son clic/ }),
  ).toBeVisible();
  await test.step('résultat', () => audit(page));

  const history = page.getByRole('region', { name: 'Mesures sur cet appareil' });
  await expect(history.getByText('Pixel de test · Bluetooth · 100 à la noire')).toBeVisible();
  // Frappes régulières : les tolérances provisoires, au plus serré, tiennent.
  await expect(
    history.getByText(
      /^Tolérances d’après 1 mesure régulière : 90 % des frappes à moins de \d+ ms, la moitié à moins de \d+ ms\. En place à 59 ms \(doubles croches à 76\) : ça tient\.$/,
    ),
  ).toBeVisible();
  await history.getByRole('button', { name: 'Copier les mesures' }).click();
  await expect(history.getByRole('status')).toHaveText(
    'Mesures copiées : colle-les dans un message.',
  );
  const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText())) as {
    kind: string;
    tolerances: {
      runs: number;
      groups: number;
      worstGroup: string;
      inPlaceFloorMs: number;
      current: { inPlaceMaxMs: number; tightestInPlaceMs: number; tightestPreciseMs: number };
    };
    runs: {
      device: string;
      output: string;
      inputs: string[];
      offsetsMs: (number | null)[];
      extraTaps: number;
      ignoredTaps: number;
      summary: { verdict: string; tapped: number; medianMs: number };
    }[];
  };
  expect(copied.kind).toBe('oreille-musicale/latence-frappes');
  expect(copied.runs).toHaveLength(1);
  expect(copied.tolerances).toMatchObject({
    runs: 1,
    groups: 1,
    worstGroup: 'Pixel de test · Bluetooth',
    current: { inPlaceMaxMs: 80, tightestInPlaceMs: 59.2, tightestPreciseMs: 29.6 },
  });
  expect(copied.tolerances.inPlaceFloorMs).toBeLessThan(59.2);
  const [run] = copied.runs;
  expect(run).toMatchObject({
    device: 'Pixel de test',
    output: 'bluetooth',
    inputs: ['keyboard'],
    extraTaps: 1,
    ignoredTaps: 1,
    summary: { verdict: 'ok', tapped: 16 },
  });
  expect(run?.offsetsMs).toHaveLength(16);
  expect(run?.summary.medianMs).toBeGreaterThanOrEqual(29);
  expect(run?.summary.medianMs).toBeLessThan(50);

  // Les mesures restent sur l'appareil, jusqu'à ce qu'on les efface.
  await page.reload();
  await expect(history.getByText('Pixel de test · Bluetooth · 100 à la noire')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Appareil' })).toHaveValue('Pixel de test');
  await history.getByRole('button', { name: 'Effacer les mesures' }).click();
  await history.getByRole('button', { name: 'Confirmer l’effacement' }).click();
  await expect(history).toHaveCount(0);
});

test('sans frappe, la mesure est à refaire', async ({ page }) => {
  await page.goto('./#/latence');
  await page.getByRole('button', { name: '100', exact: true }).click();
  await page.getByRole('button', { name: 'Activer le son' }).click();
  await page.getByRole('button', { name: 'Lancer la mesure' }).click();
  await expect(page.getByRole('region', { name: 'Résultat' }).getByRole('status')).toHaveText(
    'Trop de clics manqués : recommence en tapant sur chacun des 16 clics, après les 4 d’élan.',
    { timeout: 20_000 },
  );
  await expect(page.getByRole('button', { name: 'Nouvelle mesure' })).toBeVisible();
});
