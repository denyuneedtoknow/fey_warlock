"""Експорт піксельних портретів у SVG без зовнішніх залежностей."""

from collections import defaultdict
from itertools import groupby
from math import hypot
from pathlib import Path

SOURCE = Path(__file__).resolve().parent
DESTINATION = SOURCE.parents[1] / 'runtime' / 'portraits'


def export(path):
    palette, image = path.read_text(encoding='utf-8').split('\n\n')
    glow, *inks = palette.splitlines()
    colors = dict(row.split() for row in inks)
    rows = image.splitlines()
    if len(rows) != 24 or any(len(row) > 24 for row in rows):
        raise ValueError(f'{path.name} має вміщуватись у сітку 24 × 24')

    # Один контур на колір. Сусідні пікселі одного кольору об’єднуємо.
    shapes = defaultdict(str)
    for y, row in enumerate(rows):
        pixels = []
        for x, key in enumerate(row.ljust(24)):
            radius = hypot(x - 11.5, y - 12.5)
            background = glow.split()[1 + (radius < 14) + (radius < 11)]
            pixels.append(background if key in ' .' else colors[key])
        x = 0
        for color, run in groupby(pixels):
            width = len(list(run))
            shapes[color] += f'M{x} {y}h{width}v1h-{width}z'
            x += width

    lines = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" shape-rendering="crispEdges">']
    for color, d in shapes.items():
        lines.append(f'  <path fill="#{color}" d="{d}"/>')
    lines.append('</svg>')
    (DESTINATION / f'{path.stem}.svg').write_text('\n'.join(lines) + '\n', encoding='utf-8')


if __name__ == '__main__':
    DESTINATION.mkdir(parents=True, exist_ok=True)
    for source in SOURCE.glob('*.txt'):
        export(source)
