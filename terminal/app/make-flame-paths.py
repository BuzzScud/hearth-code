#!/usr/bin/env python3
"""The flame mark as SVG paths, in a 20-unit drawing space.

The same drawing as /tmp/hearthicon/make_icon.py (the owner's flame icon, 28 Dec 2026),
kept as vector paths so the window logo, the app icon and the tab icon can all be the
one mark. Prints the three path `d` strings and the mark's bounding box.
"""

def chaikin(points, iterations=3):
    pts = points
    for _ in range(iterations):
        out = []
        n = len(pts)
        for i in range(n):
            p, q = pts[i], pts[(i + 1) % n]
            out.append((0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]))
            out.append((0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]))
        pts = out
    return pts


def flame_points(cx, base_y, w, h, lean=0.10):
    raw = [
        (0, 0),
        (-330, -60),
        (-420, -260),
        (-360, -470),
        (-180, -560),
        (-60, -780),
        (lean * 1000 - 20, -1000),
        (120, -760),
        (250, -620),
        (330, -430),
        (400, -240),
        (330, -60),
    ]
    return chaikin([(cx + x / 1000.0 * w, base_y + y / 1000.0 * h) for x, y in raw])


def scaled_points(pts, cx, base_y, k):
    return [(cx + (x - cx) * k, base_y + (y - base_y) * k) for x, y in pts]


def path(pts):
    # M then bare pairs: after an M every further pair continues as a line (SVG's implicit lineto), half the letters.
    return 'M' + ' '.join(f'{x:.2f} {y:.2f}' for x, y in pts) + 'Z'


# The mark in a 20-unit space: flame 15.5 wide, 16.4 tall, base at y 18.6, centre x 10.
cx, base_y, w, h = 10.0, 18.6, 15.5 * 0.62 / 0.66, 15.5
outer = flame_points(cx, base_y, w, h)
mid = scaled_points(outer, cx, base_y, 0.74)
inner = scaled_points(outer, cx, base_y, 0.46)

for name, pts in [('outer', outer), ('mid', mid), ('inner', inner)]:
    print(name, path(pts))
    print()

xs = [p[0] for p in outer]
ys = [p[1] for p in outer]
print('bbox', min(xs), min(ys), max(xs), max(ys))