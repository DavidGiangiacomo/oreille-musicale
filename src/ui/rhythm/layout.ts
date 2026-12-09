// Mise en page d'une cellule rythmique (docs/DESIGN.md §12.8) : têtes de notes, hampes,
// ligatures, crochets, points, silences et liaisons, placés à partir des figures
// calculées par le cœur. Les mesures sont en interlignes, ordonnées vers le bas ; la
// ligne de la portée (rythmique, à une ligne) est à y = 0.
import { isTernaryCell, POSITIONS_PER_BEAT, type RhythmCell } from '../../core/rhythm/cells';
import { figuresOf, type Figure } from '../../core/rhythm/notation';
import { GLYPHS, UNITS_PER_SPACE } from './glyphs';

export type GlyphName = keyof typeof GLYPHS;

export type Shape =
  /** Signe de la police, placé par son origine. */
  | { type: 'glyph'; glyph: GlyphName; x: number; y: number }
  /** Hampe ou ligature. */
  | { type: 'rect'; x: number; y: number; width: number; height: number }
  /** Liaison venue du temps précédent, sous la note, jusqu'à `x2`. */
  | { type: 'tie'; x1: number; x2: number; y: number };

export interface CellLayout {
  width: number;
  shapes: Shape[];
}

/** Haut et hauteur communs à toutes les cellules : elles s'affichent à la même échelle. */
export const LAYOUT_TOP = -5.8;
export const LAYOUT_HEIGHT = 7.5;

/**
 * Largeur d'un temps entier : les figures sont espacées selon leur place dans le temps.
 * Le temps du 6/8, divisé en trois croches, est un peu plus large.
 */
const BEAT_WIDTH = 7;
const TERNARY_BEAT_WIDTH = 8.5;
const PAD = 0.4;
/** Place laissée à gauche pour la liaison qui vient du temps précédent. */
const TIE_IN = 1.8;
// Valeurs de gravure de Bravura (engravingDefaults) et ancrage de la hampe sur la tête.
const STEM_THICKNESS = 0.12;
const STEM_LENGTH = 3.5;
const STEM_ANCHOR = 0.168;
const BEAM_THICKNESS = 0.5;
const BEAM_SPACING = 0.25;
const STUB = 1;
const DOT_GAP = 0.3;
/**
 * Écart minimal entre deux figures : en 6/8, une double croche ne dure que 2 positions
 * sur 12, et sa tête toucherait sinon la suivante.
 */
const MIN_ADVANCE = 1.6;

function glyphWidth(glyph: GlyphName): number {
  return GLYPHS[glyph].bounds[2] / UNITS_PER_SPACE;
}

const NOTEHEAD_WIDTH = glyphWidth('noteheadBlack');

const REST_GLYPHS: Record<Figure['value'], GlyphName> = {
  quarter: 'restQuarter',
  eighth: 'rest8th',
  sixteenth: 'rest8th', // aucune cellule ne contient de quart de soupir
};

function shapeRight(shape: Shape): number {
  switch (shape.type) {
    case 'glyph':
      return shape.x + glyphWidth(shape.glyph);
    case 'rect':
      return shape.x + shape.width;
    case 'tie':
      return shape.x2;
  }
}

export function cellLayout(cell: RhythmCell): CellLayout {
  const figures = figuresOf(cell);
  const tiedIn = figures[0]?.tied === true;
  const left = tiedIn ? TIE_IN : PAD;
  const beatWidth = isTernaryCell(cell) ? TERNARY_BEAT_WIDTH : BEAT_WIDTH;
  // Espacement selon la place dans le temps, sans jamais coller deux figures.
  const positions = new Map<Figure, number>();
  let previousX = -Infinity;
  for (const figure of figures) {
    const x = Math.max(
      left + (figure.start / POSITIONS_PER_BEAT) * beatWidth,
      previousX + MIN_ADVANCE,
    );
    positions.set(figure, x);
    previousX = x;
  }
  const xOf = (figure: Figure) => positions.get(figure) as number;
  const shapes: Shape[] = [];

  const notes = figures.filter((figure) => figure.kind === 'note');
  for (const figure of figures) {
    const x = xOf(figure);
    if (figure.kind === 'rest') {
      const glyph = REST_GLYPHS[figure.value];
      shapes.push({ type: 'glyph', glyph, x, y: 0 });
      // Soupir pointé (6/8) : le point suit le silence, à mi-hauteur de son interligne.
      if (figure.dotted) {
        shapes.push({
          type: 'glyph',
          glyph: 'augmentationDot',
          x: x + glyphWidth(glyph) + DOT_GAP,
          y: -0.5,
        });
      }
      continue;
    }
    shapes.push({ type: 'glyph', glyph: 'noteheadBlack', x, y: 0 });
    shapes.push({
      type: 'rect',
      x: x + NOTEHEAD_WIDTH - STEM_THICKNESS,
      y: -STEM_LENGTH,
      width: STEM_THICKNESS,
      height: STEM_LENGTH - STEM_ANCHOR,
    });
    if (figure.dotted) {
      shapes.push({
        type: 'glyph',
        glyph: 'augmentationDot',
        x: x + NOTEHEAD_WIDTH + DOT_GAP,
        y: -0.5,
      });
    }
  }

  const first = figures[0];
  if (tiedIn && first) shapes.push({ type: 'tie', x1: 0.15, x2: xOf(first) + 0.2, y: 0.45 });

  // Notes plus courtes qu'une noire : ligaturées ensemble, ou avec un crochet si seules.
  const beamed = notes.filter((figure) => figure.value !== 'quarter');
  const stemX = (figure: Figure) => xOf(figure) + NOTEHEAD_WIDTH - STEM_THICKNESS;
  const [lone] = beamed;
  if (beamed.length === 1 && lone) {
    shapes.push({ type: 'glyph', glyph: 'flag8thUp', x: stemX(lone), y: -STEM_LENGTH });
  } else if (beamed.length > 1) {
    const start = stemX(beamed[0] as Figure);
    const end = stemX(beamed.at(-1) as Figure) + STEM_THICKNESS;
    shapes.push({
      type: 'rect',
      x: start,
      y: -STEM_LENGTH,
      width: end - start,
      height: BEAM_THICKNESS,
    });
    // Seconde ligature : entre doubles croches voisines, ou en tronçon pour une double isolée.
    const secondY = -STEM_LENGTH + BEAM_THICKNESS + BEAM_SPACING;
    let i = 0;
    while (i < beamed.length) {
      if (beamed[i]?.value !== 'sixteenth') {
        i += 1;
        continue;
      }
      let j = i;
      while (beamed[j + 1]?.value === 'sixteenth') j += 1;
      const from = stemX(beamed[i] as Figure);
      if (j > i) {
        const to = stemX(beamed[j] as Figure) + STEM_THICKNESS;
        shapes.push({
          type: 'rect',
          x: from,
          y: secondY,
          width: to - from,
          height: BEAM_THICKNESS,
        });
      } else {
        // Tronçon vers la droite pour la première note, vers la gauche sinon.
        const x = i === 0 ? from : from + STEM_THICKNESS - STUB;
        shapes.push({ type: 'rect', x, y: secondY, width: STUB, height: BEAM_THICKNESS });
      }
      i = j + 1;
    }
    if (beamed.some((figure) => figure.triplet)) {
      const middle = (start + end) / 2 - glyphWidth('tuplet3') / 2;
      shapes.push({ type: 'glyph', glyph: 'tuplet3', x: middle, y: -STEM_LENGTH - 0.5 });
    }
  }

  const width = Math.max(...shapes.map(shapeRight)) + PAD;
  return { width, shapes };
}
