import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Parcours Rythme binaire (§12.7) : ajouté depuis le Parcours, découverte d'une cellule
// entre des noires, entraînement et test en mesures jugées temps par temps.

/** Cellules de la mesure jouée, une fois qu'elle diffère de la précédente. */
async function barCells(page: Page, previous: string[] | null = null): Promise<string[]> {
  const read = () =>
    page.evaluate(() => (window as unknown as { __oreilleRythme?: string[] }).__oreilleRythme);
  await expect.poll(read).toBeDefined();
  if (previous) await expect.poll(read).not.toEqual(previous);
  return (await read()) as string[];
}

/** Écrit la mesure au clavier (1 : noire, 2 : deux croches) et la valide. */
async function writeBar(page: Page, cells: readonly string[]) {
  const keys: Record<string, string> = { q: 'Digit1', ee: 'Digit2' };
  for (const cell of cells) await page.keyboard.press(keys[cell] as string);
  await page.keyboard.press('Enter');
}

async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect
    .soft(results.violations.map((v) => `${v.id} : ${v.nodes[0]?.target.join(' ')}`))
    .toEqual([]);
}

test('découvre les premières cellules, s’entraîne, puis valide l’étape au test', async ({
  page,
}) => {
  await page.goto('./#/bienvenue');
  await page.getByRole('button', { name: "C'est parti" }).click();

  // Le parcours est dans la grille, avec son test de positionnement, et s'ajoute à la séance.
  await page.goto('./#/parcours');
  const track = page.getByRole('region', { name: 'Rythme binaire' });
  await expect(track.getByText('0 / 40 étapes validées')).toBeVisible();
  await expect(track.getByRole('link', { name: /Test de positionnement/ })).toBeVisible();
  const daily = track.getByRole('checkbox', { name: /Proposer ce parcours/ });
  await expect(daily).not.toBeChecked();
  await daily.check();
  await expect(daily).toBeChecked();
  await track.getByRole('link', { name: /^Avec métronome, étape 1 / }).click();

  // Découverte : la cellule écrite, nommée, dite, puis entendue à trois tempos.
  await expect(page.getByRole('heading', { name: 'Rythme avec métronome' })).toBeVisible();
  await page.getByRole('button', { name: 'Activer le son et découvrir' }).click();
  await expect(page.getByRole('heading', { name: 'Deux croches' })).toBeVisible();
  await expect(page.getByText('Syllabes : ta di')).toBeVisible();
  await page
    .getByRole('group', { name: 'Écouter : deux croches' })
    .getByRole('button', { name: 'Lent' })
    .click();
  await expect(page.getByText(/^Deux croches, tempo lent · noire = \d+$/)).toBeVisible();
  await page.getByRole('button', { name: 'Les comparer' }).click();
  await test.step('découverte', () => audit(page));
  await page.getByRole('button', { name: 'Continuer : entraînement' }).click();

  // Entraînement : une mesure avec une erreur, puis une juste.
  const first = await barCells(page);
  const wrong = first[0] === 'q' ? 'ee' : 'q';
  await writeBar(page, [wrong, ...first.slice(1)]);
  await expect(page.getByRole('status').filter({ hasText: /3 temps justes sur 4/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Écouter la tienne/ })).toBeVisible();
  await expect(page.getByText(/Encore 16 temps avant de mesurer ta réussite/)).toBeVisible();
  await test.step('entraînement', () => audit(page));
  await page.keyboard.press('Enter');
  const second = await barCells(page, first);
  await writeBar(page, second);
  await expect(page.getByRole('status').filter({ hasText: 'Mesure juste' })).toBeVisible();
  await expect(page.getByText(/Encore 12 temps/)).toBeVisible();

  // Test : 12 temps, soit 3 mesures, sans écoutes comparées.
  await page.getByRole('button', { name: 'Je connais déjà : passer le test' }).click();
  let previous = second;
  for (let bar = 1; bar <= 3; bar++) {
    await expect(page.getByText(`Test : mesure ${bar} / 3`)).toBeVisible();
    const cells = await barCells(page, previous);
    await writeBar(page, cells);
    await expect(page.getByRole('status').filter({ hasText: 'Mesure juste' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Écouter la bonne/ })).toHaveCount(0);
    if (bar === 3) {
      await expect(page.getByRole('button', { name: /Voir le résultat/ })).toBeFocused();
    }
    await page.keyboard.press('Enter');
    previous = cells;
  }

  await expect(page.getByRole('heading', { name: /Étape validée/ })).toBeVisible();
  await expect(page.getByText('Réussite : 100 %')).toBeVisible();
  await test.step('résultat', () => audit(page));

  // L'étape suivante s'ouvre : la même au décompte seul.
  await page.goto('./#/parcours');
  await expect(track.getByText('1 / 40 étapes validées')).toBeVisible();
  await expect(
    track.getByRole('link', { name: /^Décompte seul, étape 1 .* : à faire$/ }),
  ).toBeVisible();

  // Sans syllabes, la découverte ne les montre plus.
  await page.goto('./');
  const syllables = page.getByRole('group', { name: 'Syllabes rythmiques' });
  await syllables.getByRole('button', { name: 'Aucune' }).click();
  await expect(syllables.getByRole('button', { name: 'Aucune' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.goto('./#/etape/rhy.count.01');
  await page.getByRole('button', { name: 'Activer le son et découvrir' }).click();
  await expect(page.getByText(/le métronome ne joue que le décompte/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Deux croches' })).toBeVisible();
  await expect(page.getByText(/Syllabes :/)).toHaveCount(0);
});
