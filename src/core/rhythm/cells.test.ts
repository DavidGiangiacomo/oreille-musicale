import { describe, expect, it } from 'vitest';
import {
  attackPositions,
  BINARY_CELLS,
  CELLS,
  endsSounding,
  isBinaryCell,
  isTriplet,
  POSITIONS_PER_BEAT,
  slotsOf,
  sortCells,
  startsHeld,
  startsWithAttack,
  syllablesOf,
} from './cells';

describe('cellules binaires', () => {
  it('sont les 13 du parcours, dans son ordre (§12.2)', () => {
    expect(BINARY_CELLS).toEqual([
      'q',
      'ee',
      'r',
      'ssss',
      'ess',
      'sse',
      're',
      'er',
      'des',
      'ses',
      'e3',
      't',
      'te',
    ]);
  });

  it('remplissent chacune un temps de 12 positions, toutes différentes', () => {
    const patterns = new Set<string>();
    for (const cell of BINARY_CELLS) {
      expect(slotsOf(cell)).toHaveLength(POSITIONS_PER_BEAT);
      expect(CELLS[cell].code).toBe(cell);
      patterns.add(CELLS[cell].pattern);
    }
    expect(patterns.size).toBe(BINARY_CELLS.length);
  });

  it('placent les attaques sur la grille des doubles croches ou du triolet', () => {
    for (const cell of BINARY_CELLS) {
      const positions = attackPositions(cell);
      const grid = isTriplet(cell) ? 4 : 3;
      expect(positions.every((position) => position % grid === 0)).toBe(true);
    }
    expect(attackPositions('des')).toEqual([0, 9]);
    expect(attackPositions('re')).toEqual([6]);
    expect(isTriplet('e3')).toBe(true);
    expect(isTriplet('ssss')).toBe(false);
  });

  it('disent comment le temps commence et finit', () => {
    expect(startsHeld('t')).toBe(true);
    expect(startsHeld('te')).toBe(true);
    expect(startsHeld('q')).toBe(false);
    expect(startsWithAttack('q')).toBe(true);
    expect(startsWithAttack('r')).toBe(false);
    expect(startsWithAttack('re')).toBe(false);
    expect(endsSounding('q')).toBe(true);
    expect(endsSounding('er')).toBe(false);
    expect(endsSounding('r')).toBe(false);
    expect(endsSounding('t')).toBe(true);
  });

  it('donnent les syllabes Takadimi de leurs attaques', () => {
    expect(syllablesOf('q')).toEqual(['ta']);
    expect(syllablesOf('ssss')).toEqual(['ta', 'ka', 'di', 'mi']);
    expect(syllablesOf('ess')).toEqual(['ta', 'di', 'mi']);
    expect(syllablesOf('sse')).toEqual(['ta', 'ka', 'di']);
    expect(syllablesOf('des')).toEqual(['ta', 'mi']);
    expect(syllablesOf('ses')).toEqual(['ta', 'ka', 'mi']);
    expect(syllablesOf('re')).toEqual(['di']);
    expect(syllablesOf('er')).toEqual(['ta']);
    expect(syllablesOf('e3')).toEqual(['ta', 'ki', 'da']);
    expect(syllablesOf('te')).toEqual(['di']);
    expect(syllablesOf('r')).toEqual([]);
    expect(syllablesOf('t')).toEqual([]);
  });

  it('se reconnaissent et se trient dans l’ordre du parcours', () => {
    expect(isBinaryCell('des')).toBe(true);
    expect(isBinaryCell('M3')).toBe(false);
    expect(sortCells(['te', 'q', 'zz', 'ee', 'q'])).toEqual(['q', 'ee', 'te']);
  });
});
