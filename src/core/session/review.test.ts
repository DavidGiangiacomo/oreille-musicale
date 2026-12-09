import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createRandom } from '../random';
import { attackCount, canArrangeBar } from '../rhythm/bar';
import { applyReview, DAY, enterReview, type ReviewState } from '../srs';
import { longestRun } from './plan';
import {
  blockBar,
  blockQuestion,
  distractorCount,
  isRhythmBlock,
  planDuel,
  planReview,
  practicableReviews,
  RHYTHM_DUEL_BEATS,
  type QuestionBlock,
  type SessionBlock,
} from './review';

const T0 = new Date(2026, 10, 20, 10).getTime();

/** Compétences entrées en révision au jour 0 (dues au jour 3 avec « Bien »). */
function reviewsOf(ids: string[], grade: 2 | 3 = 3): Map<string, ReviewState> {
  return new Map(ids.map((id) => [id, enterReview(id, T0, grade)]));
}

const asc = ['M3', 'P5', 'P8', 'P4', 'm3'].map((item) => `int:${item}:asc`);

function asQuestion(block: SessionBlock | undefined): QuestionBlock {
  if (!block || isRhythmBlock(block)) throw new Error('Bloc de questions attendu');
  return block;
}

describe('practicableReviews', () => {
  it('garde les questions et les cellules, pas les compétences inconnues', () => {
    const reviews = reviewsOf([
      ...asc,
      'rhy:ee:click',
      'rh6:qe:count',
      'rhy:q:melody',
      'rhy:xx:click',
      'rh6:ee:click',
      'rh9:qe:click',
      'rhy:q:tap',
    ]);
    expect([...practicableReviews(reviews).keys()]).toEqual([
      ...asc,
      'rhy:ee:click',
      'rh6:qe:count',
      'rhy:q:melody',
    ]);
  });
});

describe('planReview', () => {
  it('ne propose rien avant l’échéance', () => {
    const plan = planReview(reviewsOf(asc), T0 + DAY, createRandom(1));
    expect(plan).toEqual({ blocks: [], dueIds: [], postponed: 0 });
  });

  it('pose 3 questions par compétence due, avec ≈ 30 % de distractrices', () => {
    const reviews = reviewsOf(asc);
    // Deux compétences révisées entre-temps : non dues au jour 3.
    for (const id of ['int:P4:asc', 'int:m3:asc']) {
      reviews.set(id, applyReview(reviews.get(id)!, T0 + 2 * DAY, 3));
    }
    const plan = planReview(reviews, T0 + 3 * DAY, createRandom(2));
    expect(plan.dueIds.sort()).toEqual(['int:M3:asc', 'int:P5:asc', 'int:P8:asc']);
    expect(plan.blocks).toHaveLength(1);
    const block = asQuestion(plan.blocks[0]);
    expect(block).toMatchObject({
      kind: 'review',
      context: 'int:asc',
      presentation: 'asc',
      choices: ['m3', 'M3', 'P4', 'P5', 'P8'],
      focus: ['M3', 'P5', 'P8'],
    });
    const count = (item: string) => block.plan.filter((q) => q === item).length;
    expect([count('M3'), count('P5'), count('P8')]).toEqual([3, 3, 3]);
    expect(count('P4') + count('m3')).toBe(distractorCount(9));
    expect(distractorCount(9)).toBe(4);
    expect(distractorCount(24)).toBe(10);
    expect(longestRun(block.plan)).toBeLessThanOrEqual(2);
  });

  it('limite la séance à 8 compétences, fragiles d’abord, et regroupe par contexte', () => {
    const ids = [
      ...['M3', 'P5', 'P8', 'P4', 'm3', 'M2'].map((item) => `int:${item}:asc`),
      ...['M3', 'P5', 'P8'].map((item) => `int:${item}:desc`),
      'int:M3:harm',
      'int:P5:harm',
    ];
    const reviews = reviewsOf(ids);
    // int:P8:harm : oubliée à sa dernière révision.
    const lapsed = applyReview(enterReview('int:P8:harm', T0 - 10 * DAY, 3), T0, 1);
    reviews.set('int:P8:harm', lapsed);
    const plan = planReview(reviews, T0 + 10 * DAY, createRandom(3));
    expect(plan.dueIds).toHaveLength(8);
    expect(plan.dueIds[0]).toBe('int:P8:harm');
    expect(plan.postponed).toBe(4);
    expect(plan.blocks.map((b) => b.presentation)).toEqual(
      [...new Set(plan.blocks.map((b) => b.presentation))].sort(
        (a, b) => ['asc', 'desc', 'harm'].indexOf(a) - ['asc', 'desc', 'harm'].indexOf(b),
      ),
    );
    expect(plan.blocks.find((b) => b.presentation === 'harm')?.choices).toEqual(['M3', 'P5', 'P8']);
  });

  it('renforce les paires confondues parmi les distractrices', () => {
    const reviews = reviewsOf(asc);
    for (const id of ['int:P5:asc', 'int:P8:asc', 'int:P4:asc', 'int:m3:asc']) {
      reviews.set(id, applyReview(reviews.get(id)!, T0 + 2 * DAY, 3));
    }
    const plan = planReview(reviews, T0 + 3 * DAY, createRandom(4), {
      boost: () => new Map([['m3', 1]]),
    });
    const block = asQuestion(plan.blocks[0]);
    expect(block.focus).toEqual(['M3']);
    expect(block.plan.filter((q) => q === 'm3').length).toBeGreaterThanOrEqual(1);
  });

  it('génère des questions valides pour toute graine', () => {
    const reviews = reviewsOf([...asc, 'int:M3:desc', 'int:P5:desc', 'int:P8:desc']);
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const random = createRandom(seed);
        const plan = planReview(reviews, T0 + 3 * DAY, random);
        let previous: number | null = null;
        for (const block of plan.blocks.map(asQuestion)) {
          for (const item of block.plan) {
            const question = blockQuestion(block, item, random, previous);
            expect(question.choices).toContain(question.item);
            expect(question.choices).toEqual(block.choices);
            previous = question.midi[0];
          }
        }
      }),
      { numRuns: 30 },
    );
  });
});

describe('planDuel', () => {
  it('pose 10 questions, 5 sur chaque élément, avec deux réponses', () => {
    const block = asQuestion(
      planDuel(
        { context: 'int:asc', pair: ['M6', 'm7'], reason: 'confusion', errors: 4 },
        createRandom(5),
      ),
    );
    expect(block).toMatchObject({ kind: 'duel', choices: ['M6', 'm7'], presentation: 'asc' });
    expect(block.plan).toHaveLength(10);
    expect(block.plan.filter((q) => q === 'M6')).toHaveLength(5);
    expect(longestRun(block.plan)).toBeLessThanOrEqual(3);
  });
});

describe('révisions d’accords et de renversements', () => {
  it('fait un bloc par contexte, intervalles puis accords puis renversements', () => {
    const reviews = reviewsOf([
      'int:M3:asc',
      'chd:maj:block',
      'chd:min:block',
      'chd:dim:block',
      'chd:maj:arp',
      'inv:maj.0:block',
      'inv:maj.1:block',
    ]);
    const plan = planReview(reviews, T0 + 3 * DAY, createRandom(9));
    expect(plan.blocks.map((b) => b.context)).toEqual([
      'int:asc',
      'chd:arp',
      'chd:block',
      'inv:block',
    ]);
    const chords = plan.blocks[2]!;
    expect(chords.choices).toEqual(['maj', 'min', 'dim']);
    const inversions = plan.blocks[3]!;
    expect(inversions.choices).toEqual(['inv0', 'inv1']);
    expect(inversions.focus).toEqual(['maj.0', 'maj.1']);
    const random = createRandom(1);
    for (const block of plan.blocks.map(asQuestion)) {
      for (const item of block.plan) {
        const question = blockQuestion(block, item, random, null);
        expect(question.choices).toEqual(block.choices);
        expect(block.choices).toContain(question.answer);
      }
    }
  });
});

describe('révisions de gammes et de modes', () => {
  it('ajoute un bloc par contexte, après les autres familles', () => {
    const reviews = reviewsOf([
      'int:M3:asc',
      'scl:major:updown',
      'scl:natmin:updown',
      'mod:dorian:drone',
    ]);
    const plan = planReview(reviews, T0 + 3 * DAY, createRandom(3));
    expect(plan.blocks.map((b) => b.context)).toEqual(['int:asc', 'scl:updown', 'mod:drone']);
    expect(plan.blocks[1]?.choices).toEqual(['major', 'natmin']);
    const question = blockQuestion(asQuestion(plan.blocks[2]), 'dorian', createRandom(1), null);
    expect(question.events.some((e) => e.instrument === 'drone')).toBe(true);
  });
});

describe('révisions et duels de cellules rythmiques (§12.7)', () => {
  const click = ['q', 'ee', 'r', 'ssss'].map((cell) => `rhy:${cell}:click`);

  it('fait des mesures entières : 3 temps par cellule due, complétées par des cellules acquises', () => {
    const reviews = reviewsOf([...click, 'int:M3:asc']);
    for (const id of ['rhy:q:click', 'rhy:ee:click']) {
      reviews.set(id, applyReview(reviews.get(id)!, T0 + 2 * DAY, 3));
    }
    const plan = planReview(reviews, T0 + 3 * DAY, createRandom(6));
    expect(plan.dueIds.sort()).toEqual(['int:M3:asc', 'rhy:r:click', 'rhy:ssss:click']);
    expect(plan.blocks.map((b) => b.context)).toEqual(['int:asc', 'rhy:click']);
    const block = plan.blocks[1]!;
    if (block.family !== 'rhy') throw new Error('Bloc de rythme attendu');
    expect(block).toMatchObject({
      kind: 'review',
      presentation: 'click',
      choices: ['q', 'ee', 'r', 'ssss'],
      focus: ['r', 'ssss'],
    });
    const beats = block.bars.flat();
    const count = (cell: string) => beats.filter((beat) => beat === cell).length;
    expect([count('r'), count('ssss')]).toEqual([3, 3]);
    // 6 temps dus, 3 distractrices, 3 temps pour compléter la mesure.
    expect(beats).toHaveLength(12);
    expect(block.bars.every((bar) => bar.length === 4)).toBe(true);
  });

  it('fait des mesures jouables, même avec des tenues et des soupirs dus', () => {
    const reviews = reviewsOf(['q', 'ee', 'r', 't'].map((cell) => `rhy:${cell}:count`));
    for (const id of ['rhy:q:count', 'rhy:ee:count']) {
      reviews.set(id, applyReview(reviews.get(id)!, T0 + 2 * DAY, 3));
    }
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const plan = planReview(reviews, T0 + 3 * DAY, createRandom(seed));
        const block = plan.blocks[0]!;
        if (block.family !== 'rhy') throw new Error('Bloc de rythme attendu');
        expect(block.focus).toEqual(['r', 't']);
        for (const bar of block.bars) {
          expect(canArrangeBar(bar)).toBe(true);
          for (const cell of bar) expect(block.choices).toContain(cell);
        }
      }),
      { numRuns: 50 },
    );
  });

  it('fait des duels de mesures faites des deux cellules, la noire en plus si besoin', () => {
    const duel = planDuel(
      { context: 'rhy:click', pair: ['des', 'ess'], reason: 'confusion', errors: 3 },
      createRandom(7),
    );
    if (duel.family !== 'rhy') throw new Error('Duel de rythme attendu');
    expect(duel).toMatchObject({ kind: 'duel', choices: ['ess', 'des'], focus: ['ess', 'des'] });
    expect(duel.bars.flat()).toHaveLength(RHYTHM_DUEL_BEATS);
    expect(duel.bars.flat().filter((cell) => cell === 'des')).toHaveLength(6);

    const silent = planDuel(
      { context: 'rhy:count', pair: ['t', 'r'], reason: 'lapse', errors: 0 },
      createRandom(8),
    );
    if (silent.family !== 'rhy') throw new Error('Duel de rythme attendu');
    expect(silent.choices).toEqual(['q', 'r', 't']);
    expect(silent.focus).toEqual(['r', 't']);
    for (const bar of silent.bars) expect(canArrangeBar(bar)).toBe(true);
  });

  it('révise la ligne mélodie dans son propre bloc, en mesures portées par une mélodie', () => {
    const melody = ['q', 'ee', 'r', 'ssss'].map((cell) => `rhy:${cell}:melody`);
    const reviews = reviewsOf([...click, ...melody]);
    for (const id of ['rhy:q:click', 'rhy:ee:click', 'rhy:r:click', 'rhy:q:melody']) {
      reviews.set(id, applyReview(reviews.get(id)!, T0 + 2 * DAY, 3));
    }
    const plan = planReview(reviews, T0 + 3 * DAY, createRandom(12));
    expect(plan.blocks.map((b) => b.context)).toEqual(['rhy:click', 'rhy:melody']);
    const block = plan.blocks[1]!;
    if (!isRhythmBlock(block)) throw new Error('Bloc de rythme attendu');
    expect(block).toMatchObject({ presentation: 'melody', focus: ['ee', 'r', 'ssss'] });
    const bar = blockBar(block, 0, createRandom(13), null);
    expect(bar.competenceIds.every((id) => id.endsWith(':melody'))).toBe(true);
    expect(bar.melody?.pitches).toHaveLength(attackCount(bar.cells));
  });

  it('révise le 6/8 à part, en mesures de deux temps', () => {
    const ternary = ['dq', 'eee', 'qe', 'eq'].map((cell) => `rh6:${cell}:click`);
    const reviews = reviewsOf([...click, ...ternary]);
    for (const id of ['rhy:q:click', 'rhy:ee:click', 'rhy:r:click', 'rh6:dq:click']) {
      reviews.set(id, applyReview(reviews.get(id)!, T0 + 2 * DAY, 3));
    }
    const plan = planReview(reviews, T0 + 3 * DAY, createRandom(9));
    expect(plan.blocks.map((b) => b.context)).toEqual(['rhy:click', 'rh6:click']);
    const block = plan.blocks[1]!;
    if (!isRhythmBlock(block)) throw new Error('Bloc de rythme attendu');
    expect(block).toMatchObject({
      family: 'rh6',
      choices: ['dq', 'eee', 'qe', 'eq'],
      focus: ['eee', 'qe', 'eq'],
    });
    expect(block.bars.every((bar) => bar.length === 2)).toBe(true);
    for (const bar of block.bars) expect(canArrangeBar(bar)).toBe(true);
  });

  it('fait des duels de 6/8 avec la noire pointée quand il le faut', () => {
    const duel = planDuel(
      { context: 'rh6:count', pair: ['dt', 'dr'], reason: 'confusion', errors: 3 },
      createRandom(10),
    );
    if (!isRhythmBlock(duel)) throw new Error('Duel de rythme attendu');
    expect(duel).toMatchObject({ family: 'rh6', choices: ['dq', 'dr', 'dt'], focus: ['dr', 'dt'] });
    expect(duel.bars).toHaveLength(8);
    expect(duel.bars.flat().filter((cell) => cell === 'dq')).toHaveLength(8);
    for (const bar of duel.bars) expect(canArrangeBar(bar)).toBe(true);

    const plain = planDuel(
      { context: 'rh6:click', pair: ['qe', 'eq'], reason: 'confusion', errors: 3 },
      createRandom(11),
    );
    if (!isRhythmBlock(plain)) throw new Error('Duel de rythme attendu');
    expect(plain.choices).toEqual(['qe', 'eq']);
    expect(plain.bars).toHaveLength(6);
  });
});
