"""Exploded view of the Cummins XPI injector (our own drawing), numbered like the LEAD XPI component series (No1-No16).
Each number links to its row in the table under it (#xpi-N)."""

INK, FILL, FILL2, RED = '#1d2126', '#e6e8eb', '#c9ced3', '#d32a37'


def cyl(x, y, w, h, fill=FILL, rx=None):
    """a cylinder seen from the side: body plus top and bottom ellipses"""
    e = max(3, w * 0.12) if rx is None else rx
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" stroke="{INK}" stroke-width="1.4"/>'
            f'<ellipse cx="{x + w / 2}" cy="{y + h}" rx="{w / 2}" ry="{e}" fill="{fill}" stroke="{INK}" stroke-width="1.4"/>'
            f'<rect x="{x + 0.7}" y="{y}" width="{w - 1.4}" height="{h}" fill="{fill}" stroke="none"/>'
            f'<ellipse cx="{x + w / 2}" cy="{y}" rx="{w / 2}" ry="{e}" fill="#f4f5f7" stroke="{INK}" stroke-width="1.4"/>')


def ring(cx, cy, rx, ry, w=6, fill=FILL2):
    return (f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{fill}" stroke="{INK}" stroke-width="1.4"/>'
            f'<ellipse cx="{cx}" cy="{cy}" rx="{rx - w}" ry="{max(1, ry - w * ry / rx)}" fill="#ffffff" stroke="{INK}" stroke-width="1.2"/>')


def spring(cx, y, w, h, turns=7):
    pts, step = [], h / (turns * 2)
    for i in range(turns * 2 + 1):
        pts.append(f'{cx + (w / 2 if i % 2 else -w / 2):.1f},{y + i * step:.1f}')
    return f'<polyline points="{" ".join(pts)}" fill="none" stroke="{INK}" stroke-width="2" stroke-linejoin="round"/>'


def tag(n, x, y, tx, ty):
    """numbered callout at (x, y) with a leader line to the part at (tx, ty)"""
    return (f'<a href="#xpi-{n}" aria-label="Part {n}"><line x1="{x}" y1="{y}" x2="{tx}" y2="{ty}" stroke="{RED}" stroke-width="1.2"/>'
            f'<circle cx="{x}" cy="{y}" r="13" fill="{RED}"/><text x="{x}" y="{y + 4.5}" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">{n}</text></a>')


def svg():
    L, R = 150, 390          # the two columns
    p = []
    # ---- left column: shims, solenoid cap, solenoid, body, nozzle cap
    p.append(ring(L, 40, 40, 9, 7)); p.append(tag(9, 60, 40, L - 40, 40))
    p.append(ring(L, 72, 40, 9, 11)); p.append(tag(10, 60, 72, L - 40, 72))
    p.append(ring(L, 104, 40, 9, 11)); p.append(tag(11, 60, 104, L - 40, 104))
    p.append(cyl(L - 42, 130, 84, 34, '#3a4048'))                       # 1 solenoid valve cap (dark sleeve)
    p.append(tag(1, 60, 147, L - 42, 147))
    p.append(cyl(L - 34, 186, 68, 92, FILL))                            # 2 solenoid valve
    for i in range(4):
        p.append(f'<rect x="{L - 22 + i * 12}" y="176" width="6" height="12" fill="{FILL2}" stroke="{INK}" stroke-width="1.2"/>')
    for i in range(3):
        p.append(f'<line x1="{L - 34}" y1="{226 + i * 12}" x2="{L + 34}" y2="{226 + i * 12}" stroke="{INK}" stroke-width=".8" opacity=".5"/>')
    p.append(tag(2, 60, 232, L - 34, 232))
    p.append(cyl(L - 38, 300, 76, 210, '#d6b38a'))                      # injector body (reused, no number)
    p.append(f'<rect x="{L - 38}" y="372" width="76" height="16" fill="#c49a6c" stroke="{INK}" stroke-width="1"/>')
    p.append(f'<rect x="{L - 38}" y="400" width="76" height="16" fill="#c49a6c" stroke="{INK}" stroke-width="1"/>')
    p.append(f'<circle cx="{L + 22}" cy="470" r="6" fill="#8a6a45" stroke="{INK}" stroke-width="1"/>')
    p.append(f'<text x="{L}" y="530" text-anchor="middle" font-size="12" fill="#5a6169">Injector body</text>')
    p.append(f'<text x="{L}" y="545" text-anchor="middle" font-size="12" fill="#5a6169">(reused if it passes)</text>')
    p.append(cyl(L - 22, 562, 44, 70, FILL))                            # 3 nozzle cap (retaining nut)
    p.append(tag(3, 60, 596, L - 22, 596))
    # 16 copper gasket, beside the nozzle cap
    p.append(cyl(L + 52, 588, 34, 26, '#d08a55')); p.append(f'<ellipse cx="{L + 69}" cy="588" rx="10" ry="4" fill="#ffffff" stroke="{INK}" stroke-width="1"/>')
    p.append(tag(16, L + 120, 600, L + 86, 600))
    # ---- right column: valve set, control valve, springs, middle valve, guide sleeve, needle, nozzle
    p.append(f'<path d="M{R - 8} 28 L{R + 8} 28 L{R + 14} 62 L{R - 14} 62 Z" fill="{FILL}" stroke="{INK}" stroke-width="1.4"/>')
    p.append(spring(R, 66, 18, 34, 5))
    p.append(f'<circle cx="{R}" cy="110" r="5" fill="{FILL2}" stroke="{INK}" stroke-width="1.2"/>')
    p.append(f'<rect x="{R - 3}" y="120" width="6" height="44" fill="{FILL}" stroke="{INK}" stroke-width="1.2"/>')
    p.append(f'<path d="M{R - 30} 176 L{R + 30} 176 L{R + 24} 194 L{R - 24} 194 Z" fill="{FILL2}" stroke="{INK}" stroke-width="1.4"/>')
    p.append(f'<path d="M{R + 40} 28 L{R + 48} 28 L{R + 48} 194 L{R + 40} 194" fill="none" stroke="{RED}" stroke-width="1.2"/>')
    p.append(tag(4, R + 90, 110, R + 48, 110))
    p.append(cyl(R - 24, 218, 48, 22, FILL)); p.append(f'<ellipse cx="{R}" cy="218" rx="6" ry="3" fill="{INK}"/>')   # 5 control valve
    p.append(tag(5, R + 90, 228, R + 24, 228))
    p.append(spring(R, 258, 26, 34, 6)); p.append(tag(12, R + 90, 275, R + 13, 275))
    p.append(spring(R, 304, 20, 30, 6)); p.append(tag(13, R + 90, 319, R + 10, 319))
    p.append(cyl(R - 9, 346, 18, 22, FILL2)); p.append(tag(6, R + 90, 357, R + 9, 357))        # 6 middle valve
    p.append(cyl(R - 10, 382, 20, 30, FILL)); p.append(tag(14, R + 90, 397, R + 10, 397))       # 14 guide sleeve
    p.append(f'<path d="M{R - 3} 426 L{R + 3} 426 L{R + 3} 520 L{R + 5} 528 L{R + 3} 600 L{R} 612 L{R - 3} 600 L{R - 5} 528 L{R - 3} 520 Z" fill="{FILL}" stroke="{INK}" stroke-width="1.3"/>')
    p.append(tag(7, R + 90, 515, R + 5, 515))                                                  # 7 nozzle needle
    p.append(f'<path d="M{R - 16} 626 L{R + 16} 626 L{R + 16} 676 L{R + 8} 684 L{R + 6} 712 L{R} 722 L{R - 6} 712 L{R - 8} 684 L{R - 16} 676 Z" fill="{FILL}" stroke="{INK}" stroke-width="1.4"/>')
    p.append(f'<ellipse cx="{R}" cy="626" rx="16" ry="4" fill="#f4f5f7" stroke="{INK}" stroke-width="1.4"/>')
    p.append(tag(8, R + 90, 670, R + 16, 670))                                                 # 8 nozzle
    # ---- bottom: o-ring kit
    for cx, r, col in ((90, 34, INK), (170, 26, INK), (240, 22, '#e0b228'), (292, 10, INK)):
        p.append(f'<ellipse cx="{cx}" cy="700" rx="{r}" ry="{r * .9}" fill="none" stroke="{col}" stroke-width="5"/>')
    p.append(tag(15, 160, 760, 170, 726))
    body = ''.join(p)
    return (f'<svg class="xpi-svg" viewBox="0 0 520 790" role="img" aria-label="Exploded view of a Cummins XPI injector with numbered components" '
            f'font-family="BDO Grotesk, Helvetica, Arial, sans-serif" xmlns="http://www.w3.org/2000/svg">{body}</svg>')


if __name__ == '__main__':
    open('/tmp/xpi.svg', 'w').write(svg())
