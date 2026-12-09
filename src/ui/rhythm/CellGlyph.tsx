import type { RhythmCell } from '../../core/rhythm/cells';
import { GLYPHS, UNITS_PER_SPACE } from './glyphs';
import { cellLayout, LAYOUT_HEIGHT, LAYOUT_TOP, type Shape } from './layout';

interface CellGlyphProps {
  cell: RhythmCell;
  /** Nom lu par les lecteurs d'écran ; sans lui, le dessin est décoratif. */
  label?: string;
  /** Taille d'un interligne, en em : le dessin suit la taille du texte. */
  scale?: number;
  /** Ligne de la portée rythmique sous les notes. */
  staff?: boolean;
  className?: string;
}

/** Épaisseur de la liaison en son milieu, en interlignes (Bravura : 0,22). */
const TIE_THICKNESS = 0.22;
const TIE_DEPTH = 0.6;

function tiePath(x1: number, x2: number, y: number): string {
  const span = x2 - x1;
  const c1 = x1 + span * 0.25;
  const c2 = x1 + span * 0.75;
  const outer = y + TIE_DEPTH + TIE_THICKNESS / 2;
  const inner = y + TIE_DEPTH - TIE_THICKNESS / 2;
  return `M${x1} ${y}C${c1} ${outer} ${c2} ${outer} ${x2} ${y}C${c2} ${inner} ${c1} ${inner} ${x1} ${y}Z`;
}

function ShapeView({ shape }: { shape: Shape }) {
  switch (shape.type) {
    case 'glyph': {
      const scale = 1 / UNITS_PER_SPACE;
      return (
        <path
          d={GLYPHS[shape.glyph].d}
          transform={`translate(${shape.x} ${shape.y}) scale(${scale} ${-scale})`}
        />
      );
    }
    case 'rect':
      return <rect x={shape.x} y={shape.y} width={shape.width} height={shape.height} />;
    case 'tie':
      return <path d={tiePath(shape.x1, shape.x2, shape.y)} />;
  }
}

/** Une cellule rythmique écrite : les figures d'un temps, en noir sur une portée à une ligne. */
export function CellGlyph({ cell, label, scale = 0.42, staff = false, className }: CellGlyphProps) {
  const { width, shapes } = cellLayout(cell);
  return (
    <svg
      viewBox={`0 ${LAYOUT_TOP} ${width} ${LAYOUT_HEIGHT}`}
      width={`${width * scale}em`}
      height={`${LAYOUT_HEIGHT * scale}em`}
      fill="currentColor"
      className={className}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {staff && <rect x={0} y={-0.065} width={width} height={0.13} opacity={0.35} />}
      {shapes.map((shape, i) => (
        <ShapeView key={i} shape={shape} />
      ))}
    </svg>
  );
}
