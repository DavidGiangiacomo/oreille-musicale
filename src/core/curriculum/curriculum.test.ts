import { describe, expect, it } from 'vitest';
import { BINARY_CELLS, TERNARY_CELLS } from '../rhythm/cells';
import { phasesOf } from '../session/step';
import { INTERVAL_CODES } from '../theory';
import {
  buildSteps,
  contrastItems,
  getStep,
  INTERVALS_TRACK,
  STEPS,
  stepId,
  stepsOfTrack,
  landmarksFor,
} from './index';

const steps = stepsOfTrack('intervals');

describe('parcours Intervalles', () => {
  it('compte 30 étapes : 3 présentations × 10 colonnes, ligne par ligne', () => {
    expect(steps).toHaveLength(30);
    expect(steps[0]?.id).toBe('int.asc.01');
    expect(steps[9]?.id).toBe('int.asc.10');
    expect(steps[10]?.id).toBe('int.desc.01');
    expect(steps[29]?.id).toBe('int.harm.10');
    expect(new Set(STEPS.map((step) => step.id)).size).toBe(STEPS.length);
  });

  it('suit l’ordre du document de conception (§7.2)', () => {
    const asc = steps.filter((step) => step.presentation === 'asc');
    expect(asc.map((step) => step.newItems.join('+'))).toEqual([
      'M3+P5+P8',
      'P4',
      'm3',
      'M2',
      'm2',
      'M6',
      'm6',
      'm7',
      'M7',
      'TT',
    ]);
    expect(asc.map((step) => step.answers.length)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(asc.at(-1)?.answers).toEqual([...INTERVAL_CODES]);
    expect(getStep('int.asc.02')?.contrast).toEqual({ P4: ['P5', 'M3'] });
    expect(getStep('int.harm.07')?.contrast).toEqual({ m6: ['M6', 'P5'] });
  });

  it('a des données cohérentes pour chaque étape', () => {
    for (const step of steps) {
      const previous =
        step.column > 1 ? getStep(stepId(INTERVALS_TRACK, step.row, step.column - 1)) : undefined;
      for (const item of step.newItems) {
        expect(step.answers).toContain(item);
        expect(previous?.answers ?? []).not.toContain(item);
      }
      // Les voisins sont des éléments déjà connus, et seuls les nouveaux en ont.
      for (const [item, neighbors] of Object.entries(step.contrast)) {
        expect(step.newItems).toContain(item);
        for (const neighbor of neighbors ?? []) expect(previous?.answers).toContain(neighbor);
      }
      if (step.column > 1) expect(contrastItems(step).length).toBeGreaterThan(0);
      expect(step.answers).toEqual(INTERVAL_CODES.filter((code) => step.answers.includes(code)));
      const [low, high] = step.generation.range;
      expect(high - low).toBeGreaterThanOrEqual(12);
      expect(step.validation).toEqual({ minAccuracy: 0.9, minNewItemAccuracy: 0.75 });
    }
  });

  it('exige l’étape de gauche et celle du dessus', () => {
    expect(getStep('int.asc.01')?.requires).toEqual([]);
    expect(getStep('int.asc.04')?.requires).toEqual(['int.asc.03']);
    expect(getStep('int.desc.01')?.requires).toEqual(['int.asc.01']);
    expect(getStep('int.harm.05')?.requires).toEqual(['int.harm.04', 'int.desc.05']);
    for (const step of STEPS) for (const id of step.requires) expect(getStep(id)).toBeDefined();
  });

  it('refuse une position hors de la grille', () => {
    expect(() => stepId(INTERVALS_TRACK, 3, 1)).toThrow();
    expect(() => stepId(INTERVALS_TRACK, 0, 11)).toThrow();
    expect(buildSteps(INTERVALS_TRACK)).toEqual(steps);
  });

  it('liste les voisins à comparer, sans doublon', () => {
    expect(contrastItems(getStep('int.asc.02')!)).toEqual(['M3', 'P5']);
    expect(contrastItems(getStep('int.asc.01')!)).toEqual([]);
  });
});

describe('parcours d’accords', () => {
  it('compte 13 triades, 17 septièmes et 6 renversements', () => {
    expect(stepsOfTrack('triads')).toHaveLength(13);
    expect(stepsOfTrack('sevenths')).toHaveLength(17);
    expect(stepsOfTrack('inversions')).toHaveLength(6);
  });

  it('écarte les suspendus de la ligne renversée', () => {
    expect(getStep('tri.inv.03')?.answers).toEqual(['maj', 'min', 'dim', 'aug']);
    expect(getStep('tri.inv.04')).toBeUndefined();
    expect(getStep('tri.block.05')?.answers).toEqual(['maj', 'min', 'dim', 'aug', 'sus4', 'sus2']);
    expect(getStep('sev.inv.06')).toBeUndefined();
    expect(getStep('sev.block.06')?.answers).toEqual([
      'dom7',
      'maj7',
      'm7',
      'm7b5',
      'dim7',
      'mmaj7',
      '7sus4',
    ]);
    for (const step of [...stepsOfTrack('triads'), ...stepsOfTrack('sevenths')]) {
      if (step.presentation === 'inv') {
        expect(step.items.some((item) => item.includes('sus'))).toBe(false);
      }
    }
  });

  it('a des voisins de comparaison déjà connus', () => {
    expect(getStep('tri.arp.02')?.contrast).toEqual({ dim: ['min'] });
    expect(contrastItems(getStep('tri.block.05')!)).toEqual(['sus4']);
    expect(contrastItems(getStep('sev.arp.04')!)).toEqual(['m7b5']);
    for (const step of [...stepsOfTrack('triads'), ...stepsOfTrack('sevenths')]) {
      for (const neighbors of Object.values(step.contrast)) {
        for (const neighbor of neighbors ?? []) expect(step.items).toContain(neighbor);
      }
    }
  });

  it('débloque les septièmes et les renversements par les triades plaquées', () => {
    expect(getStep('tri.arp.01')?.requires).toEqual([]);
    expect(getStep('tri.inv.05')).toBeUndefined();
    expect(getStep('tri.block.04')?.requires).toEqual(['tri.block.03', 'tri.arp.04']);
    expect(getStep('tri.inv.03')?.requires).toEqual(['tri.inv.02', 'tri.block.03']);
    expect(getStep('sev.arp.01')?.requires).toEqual(['tri.block.02']);
    expect(getStep('inv.block.01')?.requires).toEqual(['tri.block.01']);
    expect(getStep('inv.block.05')?.requires).toEqual(['inv.block.04', 'sev.block.01']);
    expect(getStep('inv.block.06')?.requires).toEqual(['inv.block.05', 'sev.block.02']);
  });

  it('pose les renversements par étapes non cumulées', () => {
    const r = (column: number) => getStep(`inv.block.0${column}`)!;
    expect(r(1)).toMatchObject({ items: ['maj.0', 'maj.1'], answers: ['inv0', 'inv1'] });
    expect(r(2)).toMatchObject({ newItems: ['maj.2'], answers: ['inv0', 'inv1', 'inv2'] });
    expect(r(3).items).toEqual(['min.0', 'min.1', 'min.2']);
    expect(r(4)).toMatchObject({ newItems: [], answers: ['inv0', 'inv1', 'inv2'] });
    expect(r(4).items).toHaveLength(6);
    expect(r(5).answers).toEqual(['inv0', 'inv1', 'inv2', 'inv3']);
    expect(r(6).items).toHaveLength(12);
    expect(r(6).newItems).toHaveLength(8);
    for (const step of stepsOfTrack('inversions')) {
      expect(step.family).toBe('inv');
      for (const item of step.newItems) expect(step.items).toContain(item);
    }
  });

  it('a des prérequis qui existent tous', () => {
    for (const step of STEPS) for (const id of step.requires) expect(getStep(id), id).toBeDefined();
  });
});

describe('parcours Gammes et Modes', () => {
  it('compte 17 gammes et 18 modes (§7.2)', () => {
    expect(stepsOfTrack('scales')).toHaveLength(17);
    expect(stepsOfTrack('modes')).toHaveLength(18);
  });

  it('écarte la mineure mélodique de la ligne descendante', () => {
    expect(getStep('scl.desc.06')).toBeUndefined();
    expect(getStep('scl.asc.06')?.answers).toEqual([
      'major',
      'natmin',
      'harmin',
      'melmin',
      'pentmaj',
      'pentmin',
      'blues',
    ]);
    expect(getStep('scl.desc.05')?.answers).not.toContain('melmin');
  });

  it('ordonne les modes du plus lumineux au plus sombre', () => {
    expect(getStep('mod.drone.06')?.answers).toEqual([
      'lydian',
      'ionian',
      'mixolydian',
      'dorian',
      'aeolian',
      'phrygian',
      'locrian',
    ]);
    expect(getStep('mod.melody.03')?.answers).toEqual([
      'ionian',
      'mixolydian',
      'dorian',
      'aeolian',
    ]);
  });

  it('ouvre les Gammes par les tierces ascendantes, et les Modes par les Gammes', () => {
    expect(getStep('scl.updown.01')?.requires).toEqual(['int.asc.03']);
    expect(getStep('mod.drone.01')?.requires).toEqual(['scl.updown.02']);
    expect(contrastItems(getStep('scl.updown.06')!)).toEqual(['major', 'harmin']);
    expect(contrastItems(getStep('mod.plain.06')!)).toEqual(['phrygian']);
  });
});

describe('parcours Rythme binaire', () => {
  const rhythm = stepsOfTrack('rhythm');

  it('compte 36 étapes et 4 au chapitre Expert, 161 au total avec le ternaire (§12.7)', () => {
    expect(rhythm).toHaveLength(40);
    expect(rhythm.filter((step) => step.chapter === 'grid')).toHaveLength(36);
    expect(STEPS).toHaveLength(161);
    expect(rhythm.map((step) => step.id).slice(0, 3)).toEqual([
      'rhy.click.01',
      'rhy.click.02',
      'rhy.click.03',
    ]);
  });

  it('ajoute les cellules dans l’ordre du §12.2, toutes à la dernière colonne', () => {
    const added = rhythm.filter((step) => step.row === 0).flatMap((step) => step.newItems);
    expect(added).toEqual([...BINARY_CELLS]);
    expect(getStep('rhy.count.12')?.answers).toEqual([...BINARY_CELLS]);
    expect(getStep('rhy.click.03')?.answers).toEqual(['q', 'ee', 'r', 'ssss']);
    for (const step of rhythm) {
      expect(step.family).toBe('rhy');
      expect(step.answers).toEqual(step.items);
    }
  });

  it('s’ouvre dès le départ, le décompte seul après le métronome, la mélodie ensuite', () => {
    expect(getStep('rhy.click.01')?.requires).toEqual([]);
    expect(getStep('rhy.count.01')?.requires).toEqual(['rhy.click.01']);
    expect(getStep('rhy.count.05')?.requires).toEqual(['rhy.count.04', 'rhy.click.05']);
    expect(getStep('rhy.melody.01')?.requires).toEqual(['rhy.count.01']);
    expect(getStep('rhy.melody.12')?.requires).toEqual(['rhy.melody.11', 'rhy.count.12']);
    expect(getStep('rhy.melody.12')?.answers).toEqual([...BINARY_CELLS]);
    expect(contrastItems(getStep('rhy.click.10')!)).toEqual(['ee', 'ssss']);
    expect(contrastItems(getStep('rhy.click.11')!)).toEqual(['r']);
  });
});

describe('chapitre Expert du Rythme binaire (§12.7)', () => {
  const expert = stepsOfTrack('rhythm').filter((step) => step.chapter === 'expert');

  it('s’ouvre après toute la grille, une étape après l’autre', () => {
    expect(expert.map((step) => step.id)).toEqual([
      'rhy.expert.01',
      'rhy.expert.02',
      'rhy.expert.03',
      'rhy.expert.04',
    ]);
    expect(expert.map((step) => step.requires)).toEqual([
      ['rhy.melody.12'],
      ['rhy.expert.01'],
      ['rhy.expert.02'],
      ['rhy.expert.03'],
    ]);
  });

  it('reprend toutes les cellules, en 2/4, 3/4 puis deux mesures de 4/4, en timbres variés', () => {
    expect(expert.map((step) => [step.presentation, step.shape])).toEqual([
      ['count', { signature: '2/4', bars: 2 }],
      ['count', { signature: '3/4', bars: 1 }],
      ['count', { signature: '4/4', bars: 2 }],
      ['melody', { signature: '4/4', bars: 2 }],
    ]);
    for (const step of expert) {
      expect(step.items).toEqual([...BINARY_CELLS]);
      expect(step.answers).toEqual([...BINARY_CELLS]);
      expect(step.newItems).toEqual([]);
      expect(step.variedTimbres).toBe(true);
      expect(step.row).toBe(3);
      expect(phasesOf(step)).toEqual(['train', 'test']);
    }
  });
});

describe('parcours Rythme ternaire', () => {
  const ternary = stepsOfTrack('rhythm6');

  it('compte 18 étapes (3 lignes × 6 colonnes), puis 2 au chapitre Expert', () => {
    expect(ternary).toHaveLength(20);
    expect(ternary[0]?.id).toBe('rh6.click.01');
    expect(ternary[17]?.id).toBe('rh6.melody.06');
    expect(ternary.slice(18).map((step) => [step.id, step.shape, step.requires])).toEqual([
      ['rh6.expert.01', { signature: '6/8', bars: 2 }, ['rh6.melody.06']],
      ['rh6.expert.02', { signature: '6/8', bars: 2 }, ['rh6.expert.01']],
    ]);
  });

  it('ajoute les cellules du 6/8 dans l’ordre du §12.2', () => {
    const added = ternary.filter((step) => step.row === 0).flatMap((step) => step.newItems);
    expect(added).toEqual([...TERNARY_CELLS]);
    expect(getStep('rh6.click.03')?.answers).toEqual(['dq', 'eee', 'qe', 'eq']);
    for (const step of ternary) expect(step.family).toBe('rh6');
    expect(contrastItems(getStep('rh6.click.06')!)).toEqual(['dr']);
  });

  it('s’ouvre quand le binaire a fait entendre les doubles croches', () => {
    expect(getStep('rh6.click.01')?.requires).toEqual(['rhy.click.03']);
    expect(getStep('rh6.count.01')?.requires).toEqual(['rh6.click.01']);
  });
});

describe('chansons repères', () => {
  it('donne au moins un repère montant à chaque intervalle, sans doublon', () => {
    for (const code of INTERVAL_CODES) {
      expect(landmarksFor(code, 'asc', {}).length).toBeGreaterThan(0);
      for (const presentation of ['asc', 'desc']) {
        const landmarks = landmarksFor(code, presentation, {});
        expect(new Set(landmarks).size).toBe(landmarks.length);
        for (const landmark of landmarks) expect(landmark.trim()).toBe(landmark);
      }
    }
  });

  it('propose plusieurs repères, et préfère celui de l’utilisateur', () => {
    expect(landmarksFor('M2', 'desc', {})).toEqual([
      'Yesterday (Beatles)',
      'Mary Had a Little Lamb',
      'Three Blind Mice',
    ]);
    expect(landmarksFor('M2', 'harm', {})[0]).toBe('Frère Jacques');
    expect(landmarksFor('P5', 'asc', {})).toContain('In the End (Linkin Park), riff de piano');
    expect(landmarksFor('m6', 'desc', {})).toEqual([]);
    expect(landmarksFor('M3', 'asc', { 'M3:asc': ' Ma chanson ' })).toEqual(['Ma chanson']);
    expect(landmarksFor('M3', 'asc', { 'M3:asc': '  ' })[0]).toBe('When the Saints Go Marching In');
  });
});
