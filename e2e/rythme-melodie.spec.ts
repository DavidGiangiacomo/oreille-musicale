import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Ligne Mélodie de la dictée rythmique (§12.4) : le rythme porté par une courte
// mélodie, après le seul décompte, en entraînement libre et dans les deux parcours.

interface Sound {
  midi: number;
  start: number;
  instrument?: string;
}

declare global {
  interface Window {
    __oreilleRythme?: string[];
    __oreilleMesure?: number;
    __oreilleSons?: Sound[][];
  }
}

const BUTTONS: Record<string, string> = {
  q: 'Noire',
  ee: '2 croches (Deux croches)',
  ssss: '4 doubles (Quatre doubles croches)',
};
const ATTACKS: Record<string, number> = { q: 1, ee: 2, ssss: 4 };

async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect
    .soft(results.violations.map((v) => `${v.id} : ${v.nodes[0]?.target.join(' ')}`))
    .toEqual([]);
}

/** Dernier son joué : ses notes (sans les clics) et le nombre de clics. */
async function lastSound(page: Page) {
  const sound = await page.evaluate(() => window.__oreilleSons?.at(-1) ?? []);
  return {
    notes: sound.filter((event) => event.instrument !== 'click').map((event) => event.midi),
    clicks: sound.filter((event) => event.instrument === 'click').length,
  };
}

async function nextBar(page: Page, seen: number): Promise<string[]> {
  await page.waitForFunction((n) => (window.__oreilleMesure ?? 0) > n, seen);
  await expect(page.getByRole('button', { name: 'Temps 1 : vide' })).toBeVisible();
  return page.evaluate(() => window.__oreilleRythme ?? []);
}

test('dictée en mélodie : une note par attaque, la tienne rejouée sur la même mélodie', async ({
  page,
}) => {
  await page.goto('./#/bienvenue');
  await page.getByRole('button', { name: "C'est parti" }).click();

  const launcher = page.getByRole('region', { name: 'Dictée rythmique' });
  await launcher.getByRole('button', { name: 'Mélodie', exact: true }).click();
  await expect(launcher.getByRole('button', { name: 'Mélodie', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.goto('./#/rythme?p=melody&c=q,ee,ssss&n=2');
  await expect(page.getByRole('heading', { name: 'Dictée rythmique · en mélodie' })).toBeVisible();
  await page.getByRole('button', { name: 'Commencer la série' }).click();

  // La mesure : le décompte seul, puis une note par attaque, de la tonique à la tonique.
  const cells = await nextBar(page, 0);
  const attacks = cells.reduce((sum, cell) => sum + (ATTACKS[cell] as number), 0);
  await expect.poll(async () => (await lastSound(page)).notes.length).toBe(attacks);
  const melody = await lastSound(page);
  expect(melody.clicks).toBe(4);
  expect(new Set(melody.notes).size).toBeGreaterThan(1);
  expect((melody.notes.at(-1) as number) % 12).toBe((melody.notes[0] as number) % 12);

  // Une erreur au premier temps : « Écouter la tienne » suit la même mélodie.
  const wrong = cells[0] === 'ssss' ? 'q' : 'ssss';
  const answer = [wrong, ...cells.slice(1)];
  const choices = page.getByRole('group', { name: 'Cellules' });
  for (const cell of answer) {
    await choices.getByRole('button', { name: BUTTONS[cell], exact: true }).click();
  }
  await page.getByRole('button', { name: /Valider/ }).click();
  await expect(page.getByRole('status').filter({ hasText: '3 temps justes sur 4' })).toBeVisible();
  await page.getByRole('button', { name: /Écouter la tienne/ }).click();
  const yours = await lastSound(page);
  expect(yours.notes).toHaveLength(
    answer.reduce((sum, cell) => sum + (ATTACKS[cell] as number), 0),
  );
  for (const note of yours.notes) expect(melody.notes).toContain(note);
  await test.step('feedback', () => audit(page));
  await page.keyboard.press('Enter');

  const second = await nextBar(page, 1);
  for (const cell of second) {
    await choices.getByRole('button', { name: BUTTONS[cell], exact: true }).click();
  }
  await page.getByRole('button', { name: /Valider/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Mesure juste' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Série terminée' })).toBeVisible();
});

test('les deux parcours de rythme ont une ligne Mélodie, après le décompte seul', async ({
  page,
}) => {
  await page.goto('./#/bienvenue');
  await page.getByRole('button', { name: "C'est parti" }).click();
  await page.goto('./#/parcours');

  const binary = page.getByRole('region', { name: 'Rythme binaire' });
  await expect(binary.getByText('0 / 36 étapes validées')).toBeVisible();
  await expect(
    binary.getByRole('cell', { name: /^Mélodie, étape 1 .* : verrouillée$/ }),
  ).toBeVisible();
  await expect(binary.getByRole('cell', { name: /^Mélodie, étape 12 / })).toBeVisible();

  const ternary = page.getByRole('region', { name: 'Rythme ternaire' });
  await expect(ternary.getByText('0 / 18 étapes validées')).toBeVisible();
  await expect(ternary.getByRole('cell', { name: /^Mélodie, étape 6 / })).toBeVisible();
  await test.step('parcours', () => audit(page));
});
