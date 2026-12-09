import { describe, expect, it } from 'vitest';
import {
  attackPositions,
  BINARY_CELLS,
  CELLS,
  endsSounding,
  isBinaryCell,
  isRhythmCell,
  isTernaryCell,
  isTriplet,
  POSITIONS_PER_BEAT,
  slotsOf,
  sortCells,
  startsHeld,
  startsWithAttack,
  syllablesOf,
  TERNARY_CELLS,
} from './cells';
import { meterOfCell, meterOfCells, METERS } from './meter';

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

describe('cellules ternaires', () => {
  it('sont les 7 du parcours, dans son ordre (§12.2)', () => {
    expect(TERNARY_CELLS).toEqual(['dq', 'eee', 'qe', 'eq', 'dr', 'dese', 'dt']);
  });

  it('ont des positions toutes différentes, sur la grille des croches et des doubles du 6/8', () => {
    expect(new Set(TERNARY_CELLS.map((cell) => CELLS[cell].pattern)).size).toBe(7);
    for (const cell of TERNARY_CELLS) {
      expect(slotsOf(cell)).toHaveLength(POSITIONS_PER_BEAT);
      expect(attackPositions(cell).every((position) => position % 2 === 0)).toBe(true);
      expect(isTriplet(cell)).toBe(false);
    }
    expect(attackPositions('dese')).toEqual([0, 6, 8]);
  });

  it('donnent les syllabes Takadimi du 6/8', () => {
    expect(syllablesOf('dq')).toEqual(['ta']);
    expect(syllablesOf('eee')).toEqual(['ta', 'ki', 'da']);
    expect(syllablesOf('qe')).toEqual(['ta', 'da']);
    expect(syllablesOf('eq')).toEqual(['ta', 'ki']);
    expect(syllablesOf('dese')).toEqual(['ta', 'di', 'da']);
    expect(syllablesOf('dr')).toEqual([]);
    expect(syllablesOf('dt')).toEqual([]);
  });

  it('se distinguent des cellules binaires, et chacune donne sa mesure', () => {
    expect(isTernaryCell('dt')).toBe(true);
    expect(isTernaryCell('t')).toBe(false);
    expect(isRhythmCell('dese')).toBe(true);
    expect(isRhythmCell('toString')).toBe(false);
    expect(sortCells(['dt', 'eee', 'dq'])).toEqual(['dq', 'eee', 'dt']);
    expect(meterOfCell('dt')).toBe(METERS.rh6);
    expect(meterOfCell('t')).toBe(METERS.rhy);
    expect(meterOfCells(['qe', 'dq']).signature).toBe('6/8');
    expect(() => meterOfCells(['q', 'dq'])).toThrow();
  });
});

describe('mesures', () => {
  it('6/8 : deux temps, décompte de six croches accentuées sur 1 et 4', () => {
    const { beatsPerBar, countIn, bpmRanges } = METERS.rh6;
    expect(beatsPerBar).toBe(2);
    expect(countIn.map((click) => click.at * 3)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(countIn.filter((click) => click.accent).map((click) => click.at)).toEqual([0, 1]);
    expect(bpmRanges.normal).toEqual([44, 60]);
  });

  it('4/4 : quatre temps, accent sur le premier', () => {
    const { beatsPerBar, countIn } = METERS.rhy;
    expect(beatsPerBar).toBe(4);
    expect(countIn.filter((click) => click.accent).map((click) => click.at)).toEqual([0]);
  });
});
