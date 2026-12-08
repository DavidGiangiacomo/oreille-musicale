import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Dictée rythmique en entraînement libre (§12.4) : une mesure écrite temps par temps,
// jugée temps par temps, puis le bilan et l'historique.

const CELL_NAMES: Record<string, string> = { q: 'Noire', ee: '2 croches', r: 'Soupir' };

/** Cellules de la mesure jouée, une fois qu'elle diffère de la précédente. */
async function barCells(page: Page, previous: string[] | null = null): Promise<string[]> {
  const read = () =>
    page.evaluate(() => (window as unknown as { __oreilleRythme?: string[] }).__oreilleRythme);
  await expect.poll(read).toBeDefined();
  if (previous) await expect.poll(read).not.toEqual(previous);
  return (await read()) as string[];
}

async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect
    .soft(results.violations.map((v) => `${v.id} : ${v.nodes[0]?.target.join(' ')}`))
    .toEqual([]);
}

test('écrit deux mesures, l’une avec une erreur, et retrouve la série dans l’historique', async ({
  page,
}) => {
  await page.goto('./#/bienvenue');
  await page.getByRole('button', { name: "C'est parti" }).click();

  // Le lanceur de l'accueil mène à la série choisie.
  const launcher = page.getByRole('region', { name: 'Dictée rythmique' });
  await launcher.getByRole('button', { name: 'Décompte seul' }).click();
  await launcher.getByRole('button', { name: 'Premières cellules' }).click();
  await expect(launcher.getByRole('button', { name: /Commencer/ })).toBeEnabled();
  await launcher.getByRole('button', { name: /^Soupir/ }).click();
  await launcher.getByRole('button', { name: /^2 croches/ }).click();
  await expect(launcher.getByText(/Choisis au moins deux cellules/)).toBeVisible();
  await expect(launcher.getByRole('button', { name: /Commencer/ })).toBeDisabled();

  // Série courte, ouverte par son adresse : le son se débloque d'un geste.
  await page.goto('./#/rythme?p=count&c=q,ee,r&n=2');
  await expect(
    page.getByRole('heading', { name: 'Dictée rythmique · décompte seul' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Commencer la série' }).click();

  // Première mesure : réponse au clavier, avec une erreur au deuxième temps.
  const cells = await barCells(page);
  expect(cells).toHaveLength(4);
  const validate = page.getByRole('button', { name: /Valider/ });
  await expect(validate).toBeDisabled();
  const keys = { q: '1', ee: '2', r: '3' } as Record<string, string>;
  const wrong = cells[1] === 'q' ? 'ee' : 'q';
  for (const [beat, cell] of cells.entries()) {
    await page.keyboard.press(`Digit${keys[beat === 1 ? wrong : (cell as string)]}`);
  }
  await expect(
    page.getByRole('button', { name: `Temps 2 : ${wrong === 'q' ? 'Noire' : 'Deux croches'}` }),
  ).toBeVisible();
  // Retour arrière efface la dernière case, qu'on remplit de nouveau.
  await page.keyboard.press('Backspace');
  await expect(page.getByRole('button', { name: 'Temps 4 : vide' })).toBeVisible();
  await page.keyboard.press(`Digit${keys[cells[3] as string]}`);
  await test.step('question', () => audit(page));
  await page.keyboard.press('Enter');

  const verdict = page.getByRole('status').filter({ hasText: /temps juste/ });
  await expect(verdict).toHaveText(/3 temps justes sur 4/);
  await expect(page.getByRole('heading', { name: 'Bonne réponse' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ta réponse' })).toBeVisible();
  await page.getByRole('button', { name: /Écouter la tienne/ }).click();
  await test.step('feedback', () => audit(page));
  await page.getByRole('button', { name: /Mesure suivante/ }).click();

  // Deuxième mesure : juste, avec les boutons.
  await expect(page.getByText('Mesure 2 / 2')).toBeVisible();
  const second = await barCells(page, cells);
  const choices = page.getByRole('group', { name: 'Cellules' });
  for (const cell of second) {
    await choices.getByRole('button', { name: new RegExp(`^${CELL_NAMES[cell]}`) }).click();
  }
  await validate.click();
  await expect(page.getByRole('status').filter({ hasText: 'Mesure juste' })).toBeVisible();
  await page.getByRole('button', { name: /Voir le bilan/ }).click();

  await expect(page.getByRole('heading', { name: 'Série terminée' })).toBeVisible();
  await expect(page.locator('#score')).toHaveText(/7 \/ 8/);
  await expect(page.getByText('1 mesure juste sur 2')).toBeVisible();

  await page.getByRole('link', { name: 'Accueil' }).click();
  const history = page.getByRole('region', { name: 'Dernières séries' });
  const entry = history.getByRole('listitem').filter({
    hasText: 'Dictée rythmique · décompte seul · noire ; 2 croches ; soupir',
  });
  await expect(entry).toContainText('7 / 8');
});
