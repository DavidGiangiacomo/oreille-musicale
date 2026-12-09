import { describe, expect, it } from 'vitest';
import { RHYTHM_CELLS, slotsOf } from './cells';
import { figuresOf, slotsFromFigures } from './notation';

const shapes = (cell: Parameters<typeof figuresOf>[0]) =>
  figuresOf(cell).map((f) =>
    [
      f.kind === 'rest' ? 'silence' : 'note',
      f.value,
      f.dotted ? 'pointée' : '',
      f.triplet ? 'triolet' : '',
      f.tied ? 'liée' : '',
    ]
      .filter(Boolean)
      .join(' '),
  );

describe('notation des cellules', () => {
  it('redonne les mêmes positions pour chaque cellule', () => {
    for (const cell of RHYTHM_CELLS) {
      const figures = figuresOf(cell);
      expect(slotsFromFigures(figures)).toEqual(slotsOf(cell));
      expect(figures.reduce((sum, figure) => sum + figure.length, 0)).toBe(12);
    }
  });

  it('écrit chaque cellule avec les figures attendues', () => {
    expect(shapes('q')).toEqual(['note quarter']);
    expect(shapes('r')).toEqual(['silence quarter']);
    expect(shapes('ee')).toEqual(['note eighth', 'note eighth']);
    expect(shapes('ssss')).toEqual(Array(4).fill('note sixteenth'));
    expect(shapes('ess')).toEqual(['note eighth', 'note sixteenth', 'note sixteenth']);
    expect(shapes('des')).toEqual(['note eighth pointée', 'note sixteenth']);
    expect(shapes('ses')).toEqual(['note sixteenth', 'note eighth', 'note sixteenth']);
    expect(shapes('re')).toEqual(['silence eighth', 'note eighth']);
    expect(shapes('er')).toEqual(['note eighth', 'silence eighth']);
    expect(shapes('e3')).toEqual(Array(3).fill('note eighth triolet'));
    expect(shapes('t')).toEqual(['note quarter liée']);
    expect(shapes('te')).toEqual(['note eighth liée', 'note eighth']);
  });

  it('écrit les cellules du 6/8, où le temps est une noire pointée', () => {
    expect(shapes('dq')).toEqual(['note quarter pointée']);
    expect(shapes('eee')).toEqual(Array(3).fill('note eighth'));
    expect(shapes('qe')).toEqual(['note quarter', 'note eighth']);
    expect(shapes('eq')).toEqual(['note eighth', 'note quarter']);
    expect(shapes('dr')).toEqual(['silence quarter pointée']);
    expect(shapes('dese')).toEqual(['note eighth pointée', 'note sixteenth', 'note eighth']);
    expect(shapes('dt')).toEqual(['note quarter pointée liée']);
  });
});
