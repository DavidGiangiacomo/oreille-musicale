import { describe, expect, it } from 'vitest';
import { attackPositions, RHYTHM_CELLS, startsHeld } from '../../core/rhythm/cells';
import { cellLayout, LAYOUT_HEIGHT, LAYOUT_TOP, type Shape } from './layout';

const glyphs = (shapes: Shape[], glyph: string) =>
  shapes.filter((shape) => shape.type === 'glyph' && shape.glyph === glyph);
const rects = (shapes: Shape[]) =>
  shapes.filter((shape): shape is Extract<Shape, { type: 'rect' }> => shape.type === 'rect');

describe('mise en page des cellules', () => {
  it('dessine une tête de note par note et reste dans le cadre commun', () => {
    for (const cell of RHYTHM_CELLS) {
      const { width, shapes } = cellLayout(cell);
      const heads = glyphs(shapes, 'noteheadBlack').length;
      const attacks = attackPositions(cell).length;
      // Une tenue prolonge une note sans l'attaquer : sa tête est dessinée quand même.
      expect(heads).toBe(attacks + (startsHeld(cell) ? 1 : 0));
      expect(width).toBeGreaterThan(1);
      for (const rect of rects(shapes)) {
        expect(rect.y).toBeGreaterThanOrEqual(LAYOUT_TOP);
        expect(rect.y + rect.height).toBeLessThanOrEqual(LAYOUT_TOP + LAYOUT_HEIGHT);
        expect(rect.x + rect.width).toBeLessThanOrEqual(width);
      }
    }
  });

  it('ligature les croches et les doubles, avec un crochet pour une croche seule', () => {
    const beams = (cell: Parameters<typeof cellLayout>[0]) =>
      rects(cellLayout(cell).shapes).filter((rect) => rect.height === 0.5).length;
    expect(beams('q')).toBe(0);
    expect(beams('ee')).toBe(1);
    expect(beams('ssss')).toBe(2);
    expect(beams('ess')).toBe(2);
    expect(beams('des')).toBe(2); // ligature et tronçon de la double
    expect(beams('ses')).toBe(3); // ligature et deux tronçons
    expect(glyphs(cellLayout('re').shapes, 'flag8thUp')).toHaveLength(1);
    expect(glyphs(cellLayout('er').shapes, 'flag8thUp')).toHaveLength(1);
    expect(glyphs(cellLayout('ee').shapes, 'flag8thUp')).toHaveLength(0);
  });

  it('ajoute le point, le chiffre du triolet, les silences et la liaison entrante', () => {
    expect(glyphs(cellLayout('des').shapes, 'augmentationDot')).toHaveLength(1);
    expect(glyphs(cellLayout('e3').shapes, 'tuplet3')).toHaveLength(1);
    expect(glyphs(cellLayout('r').shapes, 'restQuarter')).toHaveLength(1);
    expect(glyphs(cellLayout('re').shapes, 'rest8th')).toHaveLength(1);
    expect(cellLayout('t').shapes.filter((shape) => shape.type === 'tie')).toHaveLength(1);
    expect(cellLayout('q').shapes.filter((shape) => shape.type === 'tie')).toHaveLength(0);
  });

  it('écrit le 6/8 : noire pointée, croches sans triolet, soupir pointé, sicilienne', () => {
    const beams = (cell: Parameters<typeof cellLayout>[0]) =>
      rects(cellLayout(cell).shapes).filter((rect) => rect.height === 0.5).length;
    expect(glyphs(cellLayout('dq').shapes, 'augmentationDot')).toHaveLength(1);
    expect(beams('eee')).toBe(1);
    expect(glyphs(cellLayout('eee').shapes, 'tuplet3')).toHaveLength(0);
    expect(glyphs(cellLayout('qe').shapes, 'flag8thUp')).toHaveLength(1);
    expect(glyphs(cellLayout('eq').shapes, 'flag8thUp')).toHaveLength(1);
    expect(glyphs(cellLayout('dr').shapes, 'restQuarter')).toHaveLength(1);
    expect(glyphs(cellLayout('dr').shapes, 'augmentationDot')).toHaveLength(1);
    expect(beams('dese')).toBe(2); // ligature et tronçon de la double
    expect(glyphs(cellLayout('dese').shapes, 'augmentationDot')).toHaveLength(1);
    expect(cellLayout('dt').shapes.filter((shape) => shape.type === 'tie')).toHaveLength(1);
  });
});
