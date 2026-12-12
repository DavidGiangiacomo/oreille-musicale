import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Pulsation intérieure (§12.6) : calibrage des frappes, puis séries où le métronome se
// tait. Les frappes sont simulées dans la page (barre d'espace), sur l'horloge du moteur
// silencieux : on tape chaque temps, silences compris, avec un retard réglable.

declare global {
  interface Window {
    __oreilleSons?: { midi: number; start: number; instrument?: string }[][];
    __oreilleDebuts?: number[];
  }
}

const CALIBRATION_KEY = 'oreille-musicale:calibrage-frappes';

async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect
    .soft(results.violations.map((v) => `${v.id} : ${v.nodes[0]?.target.join(' ')}`))
    .toEqual([]);
}

/** Calibrage déjà fait sur cet « appareil », avant le chargement de la page. */
async function seedCalibration(page: Page, offsetMs: number, outputLatencyMs = 0) {
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
    CALIBRATION_KEY,
    JSON.stringify({ offsetMs, sdMs: 12, outputLatencyMs, at: Date.now() }),
  ] as const);
}

/** Tape `lateMs` après chacun des clics à taper du calibrage (après les 4 d'élan). */
async function tapCalibration(page: Page, lateMs: number) {
  await page.evaluate((late) => {
    const sound = window.__oreilleSons?.at(-1) ?? [];
    const start = window.__oreilleDebuts?.at(-1) ?? 0;
    sound.forEach((click, index) => {
      if (index < 4) return;
      const at = start + click.start * 1000 + late;
      window.setTimeout(
        () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space' })),
        Math.max(0, at - performance.now()),
      );
    });
  }, lateMs);
}

/**
 * Tape chacun des `beats` temps de la série, après la mesure d'élan, `lateMs` après le
 * temps, plus l'écart propre à certains temps (`shifts`, par rang).
 */
async function tapSeries(
  page: Page,
  options: { bpm: number; beats: number; lateMs: number; shifts?: Record<number, number> },
) {
  await page.evaluate(
    ({ bpm, beats, lateMs, shifts }) => {
      const start = window.__oreilleDebuts?.at(-1) ?? 0;
      const beat = 60_000 / bpm;
      for (let index = 0; index < beats; index++) {
        const at = start + (4 + index) * beat + lateMs + (shifts[index] ?? 0);
        window.setTimeout(
          () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space' })),
          Math.max(0, at - performance.now()),
        );
      }
    },
    { ...options, shifts: options.shifts ?? {} },
  );
}

test('calibre les frappes, puis réussit une série au palier 1', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('./#/bienvenue');
  await page.getByRole('button', { name: "C'est parti" }).click();
  await page.getByRole('link', { name: 'Travailler la pulsation' }).click();
  await expect(page.getByRole('heading', { name: 'Pulsation intérieure', level: 1 })).toBeVisible();
  const levels = page.getByRole('region', { name: 'Paliers' });
  await expect(levels.getByText(/^Palier en cours : 1\./)).toBeVisible();
  await expect(
    levels.getByText('80 à la noire · clic sur chaque temps · 1 mesure de silence'),
  ).toBeVisible();
  await expect(levels.getByText('Pas encore de série à ce palier, à son tempo.')).toBeVisible();
  await page.getByRole('button', { name: 'Activer le son' }).click();

  // Premier exercice tapé sur l'appareil : le calibrage d'abord, 16 clics à 100.
  const calibration = page.getByRole('region', { name: 'Calibrage des frappes' });
  await expect(calibration.getByText(/Avant la première série sur cet appareil/)).toBeVisible();
  await test.step('calibrage', () => audit(page));
  await calibration.getByRole('button', { name: 'Lancer le calibrage' }).click();
  const clicks = await page.evaluate(() => window.__oreilleSons?.at(-1) ?? []);
  expect(clicks).toHaveLength(20);
  expect(clicks[1]?.start).toBeCloseTo(0.6, 6);
  await tapCalibration(page, 40);

  // Le décalage mesuré (40 ms, aux minuteries près) est gardé sur l'appareil.
  const series = page.getByRole('region', { name: 'Série · palier 1' });
  await expect(
    series.getByText(/^Frappes calibrées sur cet appareil \(décalage de \+(39|4\d|5\d) ms\)\./),
  ).toBeVisible({ timeout: 20_000 });
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? 'null') as { offsetMs: number } | null,
    CALIBRATION_KEY,
  );
  expect(stored?.offsetMs).toBeGreaterThanOrEqual(39);
  await expect(series.getByText(/Durée : environ 42 s\./)).toBeVisible();
  await test.step('consignes', () => audit(page));

  await series.getByRole('button', { name: 'Commencer la série' }).click();
  await expect(series.getByRole('status')).toHaveText(
    'Tape chaque temps, sans t’arrêter, jusqu’au dernier clic.',
  );
  // Élan, 4 cycles (2 mesures de clic, 1 de silence), mesure finale : 4 + 4 × 8 + 4 clics,
  // et aucun pendant les silences.
  const sound = await page.evaluate(() => window.__oreilleSons?.at(-1) ?? []);
  expect(sound).toHaveLength(40);
  const starts = sound.map((event) => Math.round(event.start * 100) / 100);
  expect(starts).not.toContain(3 + 8 * 0.75);
  expect(starts).toContain(3 + 12 * 0.75);
  await tapSeries(page, { bpm: 80, beats: 52, lateMs: 45 });

  await expect(series.getByRole('status')).toHaveText(
    'Série réussie : les 4 retours tombent à moins de 75 ms.',
    { timeout: 60_000 },
  );
  const returns = series.getByRole('list', { name: 'Retours du clic' });
  await expect(returns.getByRole('listitem')).toHaveCount(4);
  await expect(returns.getByText(/· en place$/)).toHaveCount(4);
  await expect(
    series.getByText('Pendant les silences, ton tempo reste stable (80 à la noire).'),
  ).toBeVisible();
  await expect(
    series.getByRole('img', {
      name: /^Écart de chaque frappe au métronome, .* sur 52 temps dont 52 tapés\.$/,
    }),
  ).toBeVisible();
  await test.step('bilan', () => audit(page));

  // La série compte pour le palier, et reste dans l'historique.
  await expect(
    levels.getByText('1 série réussie sur 1 ; il en faut 3 sur les 4 dernières.'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Retour à l’accueil' }).click();
  await expect(page.getByText('Pulsation intérieure · palier 1')).toBeVisible();
});

test('dit la dérive pendant les silences et manque la série sur un retour trop loin', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await seedCalibration(page, 30);
  await page.goto('./#/pulsation');
  const levels = page.getByRole('region', { name: 'Paliers' });
  await levels.getByRole('button', { name: '2', exact: true }).click();
  await levels.getByRole('button', { name: '120', exact: true }).click();
  await expect(levels.getByText(/Au tempo du palier \(80\) seulement/)).toBeVisible();
  await page.getByRole('button', { name: 'Activer le son' }).click();

  const series = page.getByRole('region', { name: 'Série · palier 2' });
  await expect(
    series.getByText('120 à la noire · clic sur chaque temps · 2 mesures de silence'),
  ).toBeVisible();
  await expect(series.getByText(/décalage de \+30 ms/)).toBeVisible();
  await series.getByRole('button', { name: 'Commencer la série' }).click();

  // Cycles de 16 temps : 8 de clic, puis 8 de silence où l'on prend 15 ms d'avance de plus
  // à chaque temps ; le clic revenu, on se recale. Le 2e retour (rang 32) est 80 ms en retard.
  const shifts: Record<number, number> = { 32: 80 };
  for (let cycle = 0; cycle < 4; cycle++) {
    for (let k = 0; k < 8; k++) shifts[cycle * 16 + 8 + k] = -15 * (k + 1);
  }
  await tapSeries(page, { bpm: 120, beats: 68, lateMs: 30, shifts });

  await expect(series.getByRole('status')).toHaveText(
    'Série manquée : 3 retours sur 4 à moins de 50 ms.',
    { timeout: 60_000 },
  );
  await expect(series.getByText(/^\+(7\d|8\d|9\d) ms · trop loin$/)).toBeVisible();
  await expect(
    series.getByText('Pendant les silences, tu accélères : environ 124 à la noire au lieu de 120.'),
  ).toBeVisible();
  // Hors du tempo du palier, la série ne compte pas pour le franchir.
  await expect(levels.getByText('Pas encore de série à ce palier, à son tempo.')).toBeVisible();
  await series.getByRole('button', { name: 'Nouvelle série' }).click();
  await expect(series.getByRole('button', { name: 'Commencer la série' })).toBeVisible();
});

test('propose de recalibrer quand la sortie du son a changé', async ({ page }) => {
  // Calibré avec des écouteurs Bluetooth (300 ms annoncées) ; le moteur de test en annonce 0.
  await seedCalibration(page, 320, 300);
  await page.goto('./#/pulsation');
  await page.getByRole('button', { name: 'Activer le son' }).click();
  const series = page.getByRole('region', { name: 'Série · palier 1' });
  await expect(series.getByRole('alert')).toHaveText(
    'La sortie du son semble avoir changé depuis le calibrage : recalibre pour que tes frappes soient bien jugées.',
  );
  await series.getByRole('button', { name: 'Recalibrer' }).click();
  const calibration = page.getByRole('region', { name: 'Calibrage des frappes' });
  await expect(calibration.getByText(/quand tu changes de sortie du son/)).toBeVisible();
  await calibration.getByRole('button', { name: 'Garder le calibrage actuel' }).click();
  await expect(series.getByText(/décalage de \+320 ms/)).toBeVisible();
});

test('ouvre la séance du jour quand un parcours de rythme est actif', async ({ page }) => {
  await seedCalibration(page, 0);
  await page.goto('./#/bienvenue');
  await page.getByRole('button', { name: "C'est parti" }).click();

  // Sans parcours de rythme, pas de pulsation dans la séance du jour.
  const daily = page.getByRole('region', { name: 'Séance du jour' });
  await expect(daily.getByText(/Pulsation intérieure/)).toHaveCount(0);

  await page.goto('./#/parcours');
  await page
    .getByRole('region', { name: 'Rythme binaire' })
    .getByRole('checkbox', { name: /Proposer ce parcours/ })
    .check();
  await page.goto('./');
  await expect(daily.getByText(/^Pulsation intérieure \(palier 1\) · /)).toBeVisible();
  await daily.getByRole('button', { name: 'Commencer la séance du jour' }).click();

  await expect(page.getByRole('heading', { name: 'Pulsation intérieure', level: 1 })).toBeVisible();
  await expect(page.getByText('Séance du jour · pour commencer')).toBeVisible();
  const gate = page.getByRole('button', { name: 'Commencer la séance' });
  if (await gate.isVisible()) await gate.click();
  const series = page.getByRole('region', { name: 'Palier 1' });
  await expect(series.getByRole('button', { name: 'Commencer la série' })).toBeVisible();
  await test.step('séance du jour', () => audit(page));

  // On peut la passer : la séance continue avec l'étape du jour.
  await series.getByRole('button', { name: 'Passer pour aujourd’hui' }).click();
  await expect(page).toHaveURL(/#\/etape\//);
});
