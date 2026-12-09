#!/usr/bin/env python3
"""Generates the PWA icons (no external dependencies).

Usage: python3 scripts/make-icons.py
Writes public/icons/icon-192.png, icon-512.png and icon-maskable-512.png
"""
import math
import os
import struct
import zlib

SS = 2  # supersampling factor


def point_in_poly(x, y, poly):
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi) + xi):
            inside = not inside
        j = i
    return inside


def dist_to_segment(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px - ax, py - ay)
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def rounded_rect(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return math.hypot(x - cx, y - cy) <= r


CAP_TOP = [(32, 14), (52, 23), (32, 32), (12, 23)]
CAP_BASE = [(20, 28), (44, 28), (44, 38), (38, 42), (32, 44), (26, 42), (20, 38)]
CHECK = [(46.2, 42.2), (48.8, 44.8), (53.8, 39.6)]


def sample(x, y, maskable):
    """Returns an (r, g, b, a) tuple for a point in the 64-unit design space."""
    # Background
    if maskable:
        bg = True
    else:
        bg = rounded_rect(x, y, 0, 0, 64, 64, 16)
    if not bg:
        return (0, 0, 0, 0)

    t = (x + y) / 128.0
    r = 0x14 + (0x0F - 0x14) * t
    g = 0xB8 + (0x76 - 0xB8) * t
    b = 0xA6 + (0x6E - 0xA6) * t
    color = (r, g, b)

    if point_in_poly(x, y, CAP_TOP):
        color = (255, 255, 255)
    elif point_in_poly(x, y, CAP_BASE):
        color = tuple(255 * 0.88 + c * 0.12 for c in (255, 255, 255))

    if math.hypot(x - 50, y - 42) <= 8:
        color = (0xF5, 0x9E, 0x0B)
        for i in range(len(CHECK) - 1):
            ax, ay = CHECK[i]
            bx, by = CHECK[i + 1]
            if dist_to_segment(x, y, ax, ay, bx, by) <= 1.2:
                color = (0x0F, 0x17, 0x2A)
                break

    return (color[0], color[1], color[2], 255)


def render(size, maskable=False):
    scale = 64.0 / size
    rows = []
    for py in range(size):
        row = bytearray()
        for px in range(size):
            acc = [0.0, 0.0, 0.0, 0.0]
            for sy in range(SS):
                for sx in range(SS):
                    x = (px + (sx + 0.5) / SS) * scale
                    y = (py + (sy + 0.5) / SS) * scale
                    if maskable:
                        # Keep the artwork inside the maskable safe zone.
                        x = (x - 32) / 0.72 + 32
                        y = (y - 32) / 0.72 + 32
                    r, g, b, a = sample(x, y, maskable)
                    acc[0] += r * a
                    acc[1] += g * a
                    acc[2] += b * a
                    acc[3] += a
            n = SS * SS
            alpha = acc[3] / n
            if acc[3] > 0:
                rr = acc[0] / acc[3]
                gg = acc[1] / acc[3]
                bb = acc[2] / acc[3]
            else:
                rr = gg = bb = 0
            row += bytes((int(rr), int(gg), int(bb), int(alpha)))
        rows.append(bytes(row))
    return rows


def write_png(path, rows, size):
    raw = b''.join(b'\x00' + row for row in rows)

    def chunk(tag, data):
        return (
            struct.pack('>I', len(data))
            + tag
            + data
            + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9))
    png += chunk(b'IEND', b'')
    with open(path, 'wb') as handle:
        handle.write(png)


def main():
    out_dir = os.path.join('public', 'icons')
    os.makedirs(out_dir, exist_ok=True)
    for size, maskable, name in [
        (192, False, 'icon-192.png'),
        (512, False, 'icon-512.png'),
        (512, True, 'icon-maskable-512.png'),
    ]:
        rows = render(size, maskable)
        write_png(os.path.join(out_dir, name), rows, size)
        print('wrote', name)


if __name__ == '__main__':
    main()
