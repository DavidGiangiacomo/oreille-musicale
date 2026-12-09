import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Rythme binaire (§12.7) : le test de positionnement valide la première étape, puis
// ses cellules reviennent en révision, en mesures, dans la séance du jour.

/** Nom accessible du bouton de chaque cellule : nom court, puis nom complet s'il diffère. */
const BUTTONS: Record<string, string> = {
  q: 'Noire',
  ee: '2 croches (Deux croches)',
  r: 'Soupir',
  ssss: '4 doubles (Quatre doubles croches)',
  ess: 'Croche, 2 doubles (Croche, deux doubles croches)',
};

/** 20 novembre 2026, 9 h (Paris) : jour 0 du scénario. */
const DAY0 = new Date('2026-11-20T09:00:00+01:00');
const dayAfter = (days: number) => new Date(DAY0.getTime() + days * 24 * 3600_000);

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

/** Écrit la mesure en cours, juste ou en se trompant à chaque temps, et la valide. */
async function writeBar(page: Page, wrong = false): Promise<string[]> {
  const cells = await nextBar(page);
  const choices = page.getByRole('group', { name: 'Cellules' });
  for (const cell of cells) {
    const written = wrong ? (cell === 'q' ? 'ee' : 'q') : cell;
    await choices.getByRole('button', { name: BUTTONS[written], exact: true }).click();
  }
  await page.getByRole('button', { name: /Valider/ }).click();
  const verdict = wrong ? /0 temps juste sur 4/ : /Mesure juste/;
  await expect(page.getByRole('status').filter({ hasText: verdict })).toBeVisible();
  return cells;
}

test('positionnement en rythme, puis révision des cellules à l’échéance', async ({ page }) => {
  seen = 0;
  await page.clock.install({ time: DAY0 });
  await page.goto('./#/bienvenue');
  await page.getByRole('button', { name: "C'est parti" }).click();

  // Le test se lance depuis la grille du parcours.
  await page.goto('./#/parcours');
  await page
    .getByRole('region', { name: 'Rythme binaire' })
    .getByRole('link', { name: /Test de positionnement/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Test : Rythme binaire' })).toBeVisible();
  await expect(page.getByText(/15 paliers au plus, de 3 mesures chacun/)).toBeVisible();
  await page.getByRole('button', { name: 'Activer le son et commencer' }).click();
  await page.getByRole('button', { name: 'Commencer le test' }).click();

  // Palier 1 réussi : 3 mesures justes.
  await expect(page.getByRole('button', { name: 'Temps 1 : vide' })).toBeVisible();
  await test.step('positionnement', () => audit(page));
  for (let bar = 0; bar < 3; bar++) {
    await writeBar(page);
    await page.keyboard.press('Enter');
  }
  await expect(page.getByText('Palier 1 réussi.')).toBeVisible();
  await page.getByRole('button', { name: 'Continuer' }).click();

  // Palier 2 manqué : chaque temps faux.
  for (let bar = 0; bar < 3; bar++) {
    await writeBar(page, true);
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('heading', { name: /1 étape validée/ })).toBeVisible();
  await expect(
    page.getByText('Palier 2 non réussi : il fallait 10 temps justes sur 12.'),
  ).toBeVisible();

  // Trois jours plus tard, la noire et les deux croches sont dues ; les erreurs du
  // palier 2 ont aussi programmé des duels de cellules.
  // Retour à l'accueil sans recharger : les dernières réponses du palier finissent de
  // s'enregistrer (un rechargement immédiat pourrait les interrompre).
  await page.clock.setSystemTime(dayAfter(3));
  await page.evaluate(() => {
    window.location.hash = '#/';
  });
  const daily = page.getByRole('region', { name: 'Séance du jour' });
  await expect(daily.getByText(/^2 révisions · 2 duels/)).toBeVisible();
  await daily.getByRole('button', { name: 'Commencer la séance du jour' }).click();
  await expect(
    page.getByRole('heading', { name: 'Révisions · Dictée rythmique · avec métronome' }),
  ).toBeVisible();
  await expect(
    page.getByText(/2 cellules à réviser \(Noire, 2 croches\) : 2 mesures/),
  ).toBeVisible();

  const finished = page.getByRole('heading', { name: 'Séance terminée' });
  const intermission = page.getByRole('button', { name: 'Continuer', exact: true });
  const empty = page.getByRole('button', { name: 'Temps 1 : vide' });
  const titles = new Set<string>();
  for (;;) {
    await expect(finished.or(intermission).or(empty)).toBeVisible();
    if (await finished.isVisible()) break;
    if (await intermission.isVisible()) {
      await intermission.click();
      continue;
    }
    const title = (await page.getByRole('heading', { level: 1 }).textContent()) ?? '';
    if (!titles.has(title)) await test.step(title, () => audit(page));
    titles.add(title);
    await writeBar(page);
    await page.keyboard.press('Enter');
  }
  expect([...titles].filter((title) => title.startsWith('Duel · '))).toHaveLength(2);
  for (const name of ['Noire (avec métronome)', 'Deux croches (avec métronome)']) {
    const item = page.getByRole('listitem').filter({ hasText: name });
    await expect(item).toContainText(/Bien|Facile|Difficile/);
    await expect(item).toContainText(/prochaine révision dans \d+ jours/);
  }
  await expect(page.getByRole('region', { name: 'Duels' }).getByRole('listitem')).toHaveCount(2);
  await test.step('bilan', () => audit(page));
});
