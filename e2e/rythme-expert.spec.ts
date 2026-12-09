import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { CELLS, type RhythmCell } from '../src/core/rhythm/cells';

// Chapitre Expert de la dictée rythmique (§12.7) : il s'ouvre quand toute la grille est
// validée, puis fait entendre d'autres mesures, des dictées de deux mesures, et un
// timbre différent à chaque question.

declare global {
  interface Window {
    __oreilleRythme?: string[];
    __oreilleMesure?: number;
    __oreilleSons?: { midi: number; start: number; instrument?: string }[][];
  }
}

/** Nom accessible du bouton d'une cellule : nom court, puis nom complet s'il diffère. */
function button(cell: string): string {
  const { name, short } = CELLS[cell as RhythmCell];
  return short === name ? name : `${short} (${name})`;
}

async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect
    .soft(results.violations.map((v) => `${v.id} : ${v.nodes[0]?.target.join(' ')}`))
    .toEqual([]);
}

/** Sauvegarde où toute la grille du Rythme binaire est validée. */
function gridBackup(): string {
  const now = Date.now();
  const stepIds = ['click', 'count', 'melody'].flatMap((row) =>
    Array.from({ length: 12 }, (_, i) => `rhy.${row}.${String(i + 1).padStart(2, '0')}`),
  );
  return JSON.stringify({
    format: 'oreille-musicale',
    version: 1,
    schemaVersion: 1,
    appVersion: 'test',
    curriculumVersion: '7',
    exportedAt: new Date(now).toISOString(),
    settings: { onboardingDone: true, activeTracks: ['rhythm'] },
    sessions: [],
    attempts: [],
    events: stepIds.map((stepId, i) => ({
      id: `validation-${i}`,
      at: now - 60_000 + i,
      type: 'step_validated',
      stepId,
      score: 1,
      competenceIds: [],
    })),
  });
}

test('le chapitre Expert s’ouvre après la grille : deux mesures de 2/4, un timbre par question', async ({
  page,
}) => {
  await page.goto('./#/bienvenue');
  await page.getByRole('button', { name: "C'est parti" }).click();
  await expect(page.getByRole('heading', { name: 'Séance du jour' })).toBeVisible();
  const backup = page.getByRole('region', { name: 'Sauvegarde' });
  await backup.getByLabel('Fichier de sauvegarde à importer').setInputFiles({
    name: 'grille-binaire.json',
    mimeType: 'application/json',
    buffer: Buffer.from(gridBackup()),
  });
  const reloaded = page.waitForEvent('load');
  await backup.getByRole('button', { name: 'Remplacer mes données' }).click();
  await reloaded;

  // La grille validée ouvre la première étape Expert, et elle seule.
  await page.goto('./#/parcours');
  const binary = page.getByRole('region', { name: 'Rythme binaire' });
  await expect(binary.getByText('36 / 40 étapes validées')).toBeVisible();
  await expect(binary.getByRole('heading', { name: 'Chapitre Expert' })).toBeVisible();
  await expect(
    binary.getByRole('img', {
      name: 'Expert, étape 2 : mesures à 3/4, décompte seul — verrouillée',
    }),
  ).toBeVisible();
  await expect(
    binary.getByRole('img', {
      name: 'Expert, étape 4 : deux mesures de 4/4, en mélodie — verrouillée',
    }),
  ).toBeVisible();
  await test.step('parcours', () => audit(page));
  await binary
    .getByRole('link', { name: 'Expert, étape 1 : mesures à 2/4, décompte seul — à faire' })
    .click();

  await expect(
    page.getByRole('heading', { name: 'Rythme binaire · Expert · étape 1' }),
  ).toBeVisible();
  await expect(
    page.getByText('Expert : Mesures à 2/4, décompte seul, timbres variés'),
  ).toBeVisible();
  await page.getByRole('button', { name: "Commencer l'entraînement" }).click();
  await page.getByRole('button', { name: 'Activer le son et continuer' }).click();

  // Deux mesures de 2/4 : quatre cases sur deux lignes, un timbre tiré pour la question.
  await expect(
    page.getByText(/^2 mesures de 2\/4 · noire = \d+ · (piano|vibraphone|cordes|son pur)$/),
  ).toBeVisible();
  await page.waitForFunction(() => (window.__oreilleMesure ?? 0) > 0);
  const cells = await page.evaluate(() => window.__oreilleRythme ?? []);
  expect(cells).toHaveLength(4);
  await expect(page.getByRole('button', { name: 'Temps 4 : vide' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Temps 5/ })).toHaveCount(0);
  const sound = await page.evaluate(() => window.__oreilleSons?.at(-1) ?? []);
  const notes = sound.filter((event) => event.instrument !== 'click');
  expect(new Set(notes.map((event) => event.instrument)).size).toBe(1);
  expect(['piano', 'vibraphone', 'strings', 'pure']).toContain(notes[0]?.instrument);
  // Décompte de deux mesures de 2/4 : quatre clics, puis plus rien (décompte seul).
  expect(sound.filter((event) => event.instrument === 'click')).toHaveLength(4);
  await test.step('question', () => audit(page));

  const choices = page.getByRole('group', { name: 'Cellules' });
  for (const cell of cells) {
    await choices.getByRole('button', { name: button(cell), exact: true }).click();
  }
  await page.getByRole('button', { name: /Valider/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Mesures justes' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Les mesures' })).toBeVisible();
});
