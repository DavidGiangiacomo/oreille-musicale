import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Rythme ternaire (§12.2, §12.4 et §12.7) : le 6/8 en entraînement libre, puis le
// parcours, ouvert par le binaire, et son test de positionnement en mesures de deux temps.

/** Nom accessible du bouton de chaque cellule : nom court, puis nom complet s'il diffère. */
const BUTTONS: Record<string, string> = {
  q: 'Noire',
  ee: '2 croches (Deux croches)',
  r: 'Soupir',
  ssss: '4 doubles (Quatre doubles croches)',
  ess: 'Croche, 2 doubles (Croche, deux doubles croches)',
  sse: '2 doubles, croche (Deux doubles croches, croche)',
  re: 'Demi-soupir, croche',
  er: 'Croche, demi-soupir',
  dq: 'Noire pointée',
  eee: '3 croches (Trois croches)',
  qe: 'Noire, croche',
  eq: 'Croche, noire',
  dr: 'Soupir pointé',
  dese: 'Sicilienne (Croche pointée, double croche, croche)',
  dt: 'Tenue',
};

declare global {
  interface Window {
    __oreilleRythme?: string[];
    __oreilleMesure?: number;
  }
}

/** Mesures vues, pour attendre la suivante (outil de test du mode développement). */
let seen = 0;

async function nextBar(page: Page): Promise<string[]> {
  await page.waitForFunction((n) => (window.__oreilleMesure ?? 0) > n, seen);
  await expect(page.getByRole('button', { name: 'Temps 1 : vide' })).toBeVisible();
  seen = await page.evaluate(() => window.__oreilleMesure ?? 0);
  return page.evaluate(() => window.__oreilleRythme ?? []);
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
 * Écrit la mesure en cours, juste ou fausse à chaque temps (la noire, ou la noire
 * pointée, devient la cellule suivante ; le reste devient la noire), et la valide.
 */
async function writeBar(page: Page, wrong = false): Promise<string[]> {
  const cells = await nextBar(page);
  const ternary = cells.some((cell) =>
    ['dq', 'eee', 'qe', 'eq', 'dr', 'dese', 'dt'].includes(cell),
  );
  const [pulse, other] = ternary ? ['dq', 'eee'] : ['q', 'ee'];
  const choices = page.getByRole('group', { name: 'Cellules' });
  for (const cell of cells) {
    const written = wrong ? (cell === pulse ? other : pulse) : cell;
    await choices.getByRole('button', { name: BUTTONS[written], exact: true }).click();
  }
  await page.getByRole('button', { name: /Valider/ }).click();
  const verdict = wrong ? new RegExp(`0 temps juste sur ${cells.length}`) : /Mesure juste/;
  await expect(page.getByRole('status').filter({ hasText: verdict })).toBeVisible();
  await page.keyboard.press('Enter');
  return cells;
}

test('dictée en 6/8 : deux temps par mesure, à la noire pointée', async ({ page }) => {
  seen = 0;
  await page.goto('./#/bienvenue');
  await page.getByRole('button', { name: "C'est parti" }).click();

  // Le lanceur propose la mesure, puis les cellules de cette mesure.
  const launcher = page.getByRole('region', { name: 'Dictée rythmique' });
  await launcher.getByRole('button', { name: '6/8 · ternaire' }).click();
  await expect(launcher.getByText(/deux temps divisés chacun en trois croches/)).toBeVisible();
  await expect(launcher.getByRole('button', { name: /^Sicilienne/ })).toBeVisible();
  await expect(launcher.getByRole('button', { name: /^Syncopette/ })).toHaveCount(0);
  await expect(launcher.getByText('Cellules (3)')).toBeVisible();
  await test.step('lanceur', () => audit(page));

  await page.goto('./#/rythme?p=click&c=dq,eee,qe,dt&n=2');
  await expect(
    page.getByRole('heading', { name: 'Dictée rythmique en 6/8 · avec métronome' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Commencer la série' }).click();
  await expect(page.getByText(/^6\/8 · noire pointée = \d+$/)).toBeVisible();

  // Deux cases : une par temps. Une erreur au premier temps, puis une mesure juste.
  const cells = await nextBar(page);
  expect(cells).toHaveLength(2);
  await expect(page.getByRole('button', { name: 'Temps 2 : vide' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Temps 3/ })).toHaveCount(0);
  const choices = page.getByRole('group', { name: 'Cellules' });
  const wrong = cells[0] === 'eee' ? 'qe' : 'eee';
  await choices.getByRole('button', { name: BUTTONS[wrong], exact: true }).click();
  await choices.getByRole('button', { name: BUTTONS[cells[1] as string], exact: true }).click();
  await page.getByRole('button', { name: /Valider/ }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 temps juste sur 2' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ta réponse' })).toBeVisible();
  await test.step('feedback', () => audit(page));
  await page.keyboard.press('Enter');

  await writeBar(page);
  await expect(page.getByRole('heading', { name: 'Série terminée' })).toBeVisible();
  await expect(page.getByText('3 / 4')).toBeVisible();
});

test('le parcours s’ouvre après le binaire, et se positionne en mesures de 6/8', async ({
  page,
}) => {
  seen = 0;
  await page.goto('./#/bienvenue');
  await page.getByRole('button', { name: "C'est parti" }).click();

  await page.goto('./#/parcours');
  const ternary = page.getByRole('region', { name: 'Rythme ternaire' });
  await expect(ternary.getByText('0 / 20 étapes validées')).toBeVisible();
  await expect(ternary.getByText("S'ouvre après Rythme avec métronome, étape 3.")).toBeVisible();

  // Le binaire jusqu'à la colonne 4, par son test de positionnement.
  await page
    .getByRole('region', { name: 'Rythme binaire' })
    .getByRole('link', { name: /Test de positionnement/ })
    .click();
  await page.getByRole('button', { name: 'Activer le son et commencer' }).click();
  await page.getByRole('button', { name: 'Commencer le test' }).click();
  for (const tier of [1, 2]) {
    for (let bar = 0; bar < 3; bar++) await writeBar(page);
    await expect(page.getByText(`Palier ${tier} réussi.`)).toBeVisible();
    await page.getByRole('button', { name: 'Continuer' }).click();
  }
  for (let bar = 0; bar < 3; bar++) await writeBar(page, true);
  await expect(page.getByRole('heading', { name: /4 étapes validées/ })).toBeVisible();

  // Le ternaire est ouvert : son test compte des mesures de deux temps.
  await page.evaluate(() => {
    window.location.hash = '#/parcours';
  });
  await expect(ternary.getByText(/S'ouvre après/)).toHaveCount(0);
  await ternary.getByRole('link', { name: /Test de positionnement/ }).click();
  await expect(page.getByRole('heading', { name: 'Test : Rythme ternaire' })).toBeVisible();
  await expect(page.getByText(/9 paliers au plus, de 6 mesures chacun/)).toBeVisible();
  await page.getByRole('button', { name: 'Commencer le test' }).click();
  await expect(page.getByText(/^6\/8 · noire pointée = \d+$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Temps 1 : vide' })).toBeVisible();
  await test.step('positionnement', () => audit(page));
  for (let bar = 0; bar < 6; bar++) await writeBar(page);
  await expect(page.getByText('Palier 1 réussi.')).toBeVisible();
  await page.getByRole('button', { name: 'Continuer' }).click();
  for (let bar = 0; bar < 6; bar++) await writeBar(page, true);
  await expect(page.getByRole('heading', { name: /1 étape validée/ })).toBeVisible();
  await expect(
    page.getByText('Palier 2 non réussi : il fallait 10 temps justes sur 12.'),
  ).toBeVisible();

  // L'étape suivante se découvre entre des noires pointées, sur deux mesures.
  await page.evaluate(() => {
    window.location.hash = '#/parcours';
  });
  await expect(ternary.getByText('1 / 20 étapes validées')).toBeVisible();
  await ternary.getByRole('link', { name: /^Avec métronome, étape 2 / }).click();
  // Le son est déjà activé depuis le test : la découverte s'ouvre directement.
  await expect(page.getByRole('heading', { name: 'Noire, croche' })).toBeVisible();
  await expect(page.getByText('Syllabes : ta da')).toBeVisible();
  await expect(
    page.getByText('Noire pointée, noire, croche, noire pointée, noire, croche :'),
  ).toBeVisible();
  await page
    .getByRole('group', { name: 'Écouter : noire, croche' })
    .getByRole('button', { name: 'Lent' })
    .click();
  await expect(page.getByText(/^Noire, croche, tempo lent · noire pointée = \d+$/)).toBeVisible();
  await page.getByRole('button', { name: 'Comparer avec trois croches' }).click();
  await test.step('découverte', () => audit(page));
});
