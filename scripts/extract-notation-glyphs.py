#!/usr/bin/env python3
# Extrait de la police Bravura (Steinberg, SIL Open Font License 1.1,
# https://github.com/steinbergmedia/bravura) les contours des quelques signes dont
# la notation des cellules rythmiques a besoin, et les écrit en données de chemins
# SVG dans src/ui/rhythm/glyphs.ts. L'appli dessine ainsi les figures sans charger
# de police.
#
# Usage : python3 scripts/extract-notation-glyphs.py <Bravura.otf>
# Nécessite fontTools (pip install fonttools).
#
# Les coordonnées restent en unités de la police (1000 par cadratin, 250 par
# interligne, ordonnées vers le haut) ; le composant les met à l'échelle.

import sys
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

# Noms et points de code SMuFL (https://w3c.github.io/smufl/latest/).
GLYPHS = {
    'noteheadBlack': 0xE0A4,
    'restQuarter': 0xE4E5,
    'rest8th': 0xE4E6,
    'flag8thUp': 0xE240,
    'augmentationDot': 0xE1E7,
    'tuplet3': 0xE883,
}

OUTPUT = Path(__file__).resolve().parent.parent / 'src' / 'ui' / 'rhythm' / 'glyphs.ts'


def number(value):
    return str(int(value)) if value == int(value) else f'{value:.1f}'


def main(font_path):
    font = TTFont(font_path)
    version = font['name'].getDebugName(5)
    cmap = font.getBestCmap()
    glyph_set = font.getGlyphSet()
    entries = []
    for name, code in GLYPHS.items():
        glyph = glyph_set[cmap[code]]
        pen = SVGPathPen(glyph_set, ntos=number)
        glyph.draw(pen)
        bounds = BoundsPen(glyph_set)
        glyph.draw(bounds)
        x_min, y_min, x_max, y_max = (int(v) for v in bounds.bounds)
        entries.append(
            f"  {name}: {{\n"
            f"    d: '{pen.getCommands()}',\n"
            f"    bounds: [{x_min}, {y_min}, {x_max}, {y_max}],\n"
            f"  }},"
        )

    OUTPUT.write_text(
        '// Fichier produit par scripts/extract-notation-glyphs.py : ne pas modifier à la main.\n'
        '//\n'
        f'// Contours extraits de la police Bravura ({version}),\n'
        '// Copyright © 2026, Steinberg Media Technologies GmbH (http://www.steinberg.net/),\n'
        '// avec le nom de fonte réservé « Bravura ». Ces données sont distribuées sous la\n'
        '// SIL Open Font License, version 1.1 : voir OFL.txt dans ce dossier, ou\n'
        '// https://openfontlicense.org.\n'
        '\n'
        '/** Contour d\'un signe : chemin SVG et boîte englobante, en unités de la police. */\n'
        'export interface Glyph {\n'
        '  readonly d: string;\n'
        '  /** xMin, yMin, xMax, yMax ; ordonnées vers le haut. */\n'
        '  readonly bounds: readonly [number, number, number, number];\n'
        '}\n'
        '\n'
        '/** Unités de la police par interligne. */\n'
        'export const UNITS_PER_SPACE = 250;\n'
        '\n'
        'export const GLYPHS = {\n' + '\n'.join(entries) + '\n} as const satisfies Record<string, Glyph>;\n',
        encoding='utf-8',
    )
    print(f'{OUTPUT} : {len(entries)} signes')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Usage : python3 scripts/extract-notation-glyphs.py <Bravura.otf>')
    main(sys.argv[1])
