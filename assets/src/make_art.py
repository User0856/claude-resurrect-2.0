#!/usr/bin/env python3
"""Generates the README artwork in assets/ from pixel grids defined below.

    python3 assets/src/make_art.py            # writes assets/banner.svg, assets/demo.svg
    python3 assets/src/make_art.py --preview  # also writes PNG previews next to them (needs Pillow)

Standard library only (Pillow is optional, for previews).
"""
import math
import random
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent

# --------------------------------------------------------------------------
# Palette: black and purple, with a little lavender light
# --------------------------------------------------------------------------
C = {
    "sky0": "#07040d", "sky1": "#0b0614", "sky2": "#10091d", "sky3": "#150c27",
    "ground": "#0d0816", "ridge": "#24143d", "grass": "#3a1f63", "fog": "#1b1030",
    "K": "#05020a",            # outline
    "H": "#3b1a63", "h": "#5b2a91",   # hood
    "S": "#12081f",            # face shadow
    "E": "#f5d0fe",            # glowing eyes
    "R": "#2c1450", "r": "#47227d", "T": "#7c3aed",  # robe, highlight, trim
    "B": "#d8cdea",            # bony hand
    "W": "#5c4a72", "w": "#8a77a3",   # staff
    "P": "#6b21a8", "O": "#a855f7", "o": "#f3e8ff",  # orb
    "v": "#6d28d9", "d": "#e9b8ff",   # terminal title bar, dots
    "s": "#0a0513", "L": "#e9d5ff",   # terminal screen, text
    "G": "#3f3754", "g": "#5a5175", "n": "#221d30",  # tombstone
    "M": "#2a1a12", "m": "#3d2819",   # dirt
    "title": "#efe4ff", "shadow": "#5b21b6", "accent": "#c084fc", "sub": "#a78bfa",
    "moon": "#e6dcf7", "crater": "#c7b8e3", "halo": "#1f1433",
    "star": "#d9c9f5", "bat": "#3a2560",
}

# --------------------------------------------------------------------------
# Pixel fonts
# --------------------------------------------------------------------------
FONT5x7 = {
    "C": [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
    "L": ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
    "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "U": ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    "D": ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
    "E": ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    "R": ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    "S": [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
    "T": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
    "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
    ".": [".", ".", ".", ".", ".", ".", "#"],
    " ": ["...", "...", "...", "...", "...", "...", "..."],
}
FONT3x5 = {
    "A": [".#.", "#.#", "###", "#.#", "#.#"], "C": [".##", "#..", "#..", "#..", ".##"],
    "D": ["##.", "#.#", "#.#", "#.#", "##."], "E": ["###", "#..", "##.", "#..", "###"],
    "F": ["###", "#..", "##.", "#..", "#.."], "H": ["#.#", "#.#", "###", "#.#", "#.#"],
    "I": ["###", ".#.", ".#.", ".#.", "###"], "L": ["#..", "#..", "#..", "#..", "###"],
    "M": ["#...#", "##.##", "#.#.#", "#...#", "#...#"], "N": ["#..#", "##.#", "#.##", "#..#", "#..#"],
    "O": [".#.", "#.#", "#.#", "#.#", ".#."], "P": ["##.", "#.#", "##.", "#..", "#.."],
    "R": ["##.", "#.#", "##.", "#.#", "#.#"], "S": [".##", "#..", ".#.", "..#", "##."],
    "T": ["###", ".#.", ".#.", ".#.", ".#."], "U": ["#.#", "#.#", "#.#", "#.#", "###"],
    "W": ["#...#", "#...#", "#.#.#", "##.##", "#...#"], "Y": ["#.#", "#.#", ".#.", ".#.", ".#."],
    "?": ["##.", "..#", ".#.", "...", ".#."], " ": ["..", "..", "..", "..", ".."],
}

# --------------------------------------------------------------------------
# Sprites
# --------------------------------------------------------------------------
NECROMANCER = [
    "...................PPP..",
    "..................POOOP.",
    "..................POooP.",
    "..................POOOP.",
    "...................PPP..",
    "....................W...",
    ".......KKKK.........W...",
    "......KHHHHK........W...",
    ".....KHhHHHHK.......W...",
    "....KHhHHHHHHK......W...",
    "....KHhHSSSSHK......W...",
    "....KHHSESSESK......w...",
    "....KHHSSSSSSK.....BW...",
    "...KHHHSSSSSHHK...KBW...",
    "...KRHHHHHHHHRRK.KRRW...",
    "..KRRrHHHHHHRRRRKRRKW...",
    "..KRrRRRRRRRRRRRRRK.W...",
    "..KRrRRRRTRRRRRKKK..W...",
    "..KRrRRRRTRRRRRK....W...",
    ".KRRrRRRRTRRRRRRK...W...",
    ".KRrRRRRRTRRRRRRK...W...",
    ".KRrRRRRRTRRRRRRRK..W...",
    "KRRrRRRRRTRRRRRRRK..W...",
    "KRrRRRRRRTRRRRRRRRK.W...",
    "KRrRRRRRRTRRRRRRRRK.W...",
    "KRRrrRRRRTRRRRRRRRRKW...",
    ".KKKKKKKKKKKKKKKKKKKWK..",
]

# A terminal window clawing its way out of the grave, zombie arms raised.
# "C" marks the cursor, which is drawn on its own (blinking) layer.
TERMINAL = [
    ".B..................B.",
    "BBB................BBB",
    ".B..................B.",
    ".B..KKKKKKKKKKKKKK..B.",
    ".B..KvvvvvvvvvvvvK..B.",
    ".BB.KvdvdvdvvvvvvK.BB.",
    "..BBKKKKKKKKKKKKKKBB..",
    "....KssssssssssssK....",
    "....KsLssssssssssK....",
    "....KssLsssssssssK....",
    "....KsssLssssssssK....",
    "....KssLsssssssssK....",
    "....KsLsssCCCssssK....",
    "....KssssssssssssK....",
    "....KssssssssssssK....",
    "....KKKKKKKKKKKKKK....",
]

TOMBSTONE = [
    "....GGGGGG....",
    "..GGggggggGG..",
    ".GGggggggggGG.",
    ".GggggggggggG.",
    "GGggggggggggGG",
    "GGggggggggggGG",
    "GGggggggggggGG",
    "GGggggggggggGG",
    "GGggggggggggGG",
    "GGgggggggggGGG",
    "GGggggggggGGGG",
    "GGgggggggGGGGG",
    "GGggggggGGGGGG",
    "GGGGGGGGGGGGGG",
]

SMALL_STONE = [
    "..nnnn..",
    ".nGGGGn.",
    "nGGggGGn",
    "nGGggGGn",
    "nGGGGGGn",
    "nGGGGGGn",
    "nGGGGGGn",
]

CROSS = [
    "..n..",
    "..n..",
    "nnnnn",
    "..n..",
    "..n..",
    "..n..",
]

BAT = [
    "b.....b",
    "bb.b.bb",
    ".bbbbb.",
    "..b.b..",
]


# --------------------------------------------------------------------------
# Canvas
# --------------------------------------------------------------------------
class Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.px = {}   # (x, y) -> (color, layer)

    def set(self, x, y, color, layer="base"):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.px[(x, y)] = (color, layer)

    def sprite(self, rows, x0, y0, palette=None, layer="base", skip=".", remap=None):
        width = len(rows[0])
        for r in rows:
            assert len(r) == width or len(r) <= width + 1, f"sprite row width {len(r)} != {width}: {r!r}"
        for dy, row in enumerate(rows):
            for dx, ch in enumerate(row):
                if ch == skip:
                    continue
                key = (remap or {}).get(ch, ch)
                self.set(x0 + dx, y0 + dy, (palette or C)[key], layer)

    def text(self, s, x, y, font, color, spacing=1, layer="base"):
        for ch in s:
            glyph = font[ch]
            for dy, row in enumerate(glyph):
                for dx, c in enumerate(row):
                    if c == "#":
                        self.set(x + dx, y + dy, color, layer)
            x += len(glyph[0]) + spacing
        return x

    def text_width(self, s, font, spacing=1):
        return sum(len(font[ch][0]) + spacing for ch in s) - spacing


def bezier(p0, p1, p2, t):
    return tuple((1 - t) ** 2 * a + 2 * (1 - t) * t * b + t ** 2 * c for a, b, c in zip(p0, p1, p2))


def build_banner():
    W, H = 192, 72
    cv = Canvas(W, H)
    rnd = random.Random(7)

    # Sky in bands, dithered at the seams.
    bands = [(0, "sky0"), (16, "sky1"), (32, "sky2"), (46, "sky3")]
    for y in range(H):
        color = C["sky0"]
        for start, key in bands:
            if y >= start:
                color = C[key]
        for x in range(W):
            cv.set(x, y, color, "sky")
        for start, key in bands[1:]:
            if y == start - 1:
                for x in range(y % 2, W, 2):
                    cv.set(x, y, C[key], "sky")

    # Moon with halo.
    mx, my, mr = 180, 12, 7
    for y in range(my - mr - 3, my + mr + 4):
        for x in range(mx - mr - 3, mx + mr + 4):
            d = math.hypot(x - mx, y - my)
            if d <= mr:
                cv.set(x, y, C["moon"], "moon")
            elif d <= mr + 2.5 and (x + y) % 2 == 0:
                cv.set(x, y, C["halo"], "halo")
    for cx, cy, r in [(177, 10, 1.5), (183, 15, 1.8), (184, 9, 1)]:
        for y in range(my - mr, my + mr + 1):
            for x in range(mx - mr, mx + mr + 1):
                if math.hypot(x - cx, y - cy) <= r:
                    cv.set(x, y, C["crater"], "moon")

    # Title and subtitle.
    x = cv.text("CLAUDE RESURRECT", 9, 7, FONT5x7, C["shadow"])
    cv.text("2.0", x + 4, 7, FONT5x7, C["shadow"])
    x = cv.text("CLAUDE RESURRECT", 8, 6, FONT5x7, C["title"])
    cv.text("2.0", x + 4, 6, FONT5x7, C["accent"], layer="accent")
    cv.text("RAISE YOUR CLAUDE SESSIONS FROM THE DEAD", 8, 17, FONT3x5, C["sub"])

    # Stars (avoid the title block and the moon).
    stars = []
    while len(stars) < 46:
        x, y = rnd.randrange(W), rnd.randrange(46)
        if (x < 172 and y < 25) or math.hypot(x - mx, y - my) < mr + 5:
            continue
        stars.append((x, y))
    for i, (x, y) in enumerate(stars):
        cv.set(x, y, C["star"], f"star{i % 4}")
    for x, y in stars[:5]:  # a few bigger, twinkling crosses
        for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            cv.set(x + dx, y + dy, C["sub"], f"star{(x + y) % 4}")

    # Bats.
    cv.sprite(BAT, 152, 26, layer="bat", remap={"b": "bat"})
    cv.sprite(BAT, 118, 30, layer="bat", remap={"b": "bat"})

    # Ground: a low ridge with grass and fog.
    ground_y = [60 + round(1.6 * math.sin(x / 13.0) + 0.8 * math.sin(x / 5.0 + 1)) for x in range(W)]
    for x in range(W):
        gy = ground_y[x]
        for y in range(gy, H):
            cv.set(x, y, C["ground"], "ground")
        cv.set(x, gy, C["ridge"], "ground")
        if rnd.random() < 0.35:
            cv.set(x, gy - 1, C["grass"], "ground")
    for y in range(52, 58):
        for x in range(W):
            if (x * 7 + y * 3) % 11 == 0:
                cv.set(x, y, C["fog"], "fog")

    # Background graves.
    cv.sprite(SMALL_STONE, 88, ground_y[88] - 6)
    cv.sprite(CROSS, 181, ground_y[181] - 6)
    cv.sprite(SMALL_STONE, 10, ground_y[10] - 6)

    # The grave being raised: tombstone, dirt mound, terminal.
    tx = 150
    ty = ground_y[tx + 7] - 13
    cv.sprite(TOMBSTONE, tx, ty)
    cv.text("RIP", tx + 2, ty + 4, FONT3x5, C["n"])
    gx = 116
    base = ground_y[gx + 11]
    top = base - 17
    # Faint light rising out of the grave, behind the terminal.
    for x in (gx + 3, gx + 7, gx + 14, gx + 18):
        for y in range(top - 7, top + 3):
            if (y + x) % 3 == 0:
                cv.set(x, y, C["v"], "rays")
    cv.sprite(TERMINAL, gx, top, remap={"C": "s"})
    for dy, row in enumerate(TERMINAL):
        for dx, ch in enumerate(row):
            if ch == "C":
                cv.set(gx + dx, top + dy, C["L"], "cursor")
    # Dirt mound in front of the terminal's lower edge.
    for x in range(gx - 1, gx + 23):
        h = 2 - abs(x - (gx + 11)) // 6
        for y in range(base - max(h, 0), base + 2):
            cv.set(x, y, C["m"] if (x + y) % 3 else C["M"], "dirt")

    # Speech bubble.
    label = "WHERE WAS I?"
    bw = cv.text_width(label, FONT3x5) + 6
    bx, by = W - bw - 4, 30
    for x in range(bx, bx + bw):
        for y in range(by, by + 9):
            edge = x in (bx, bx + bw - 1) or y in (by, by + 8)
            corner = (x in (bx, bx + bw - 1)) and (y in (by, by + 8))
            if corner:
                continue
            cv.set(x, y, C["L"] if edge else C["sky0"], "bubble")
    for i, (dx, dy) in enumerate([(4, 9), (3, 10), (2, 11)]):
        cv.set(bx + dx, by + dy, C["L"], "bubble")
    cv.text(label, bx + 3, by + 2, FONT3x5, C["L"], layer="bubble")

    # Necromancer.
    nx = 34
    ny = ground_y[nx + 10] - len(NECROMANCER) + 1
    cv.sprite(NECROMANCER, nx, ny)
    for dy, row in enumerate(NECROMANCER):  # eyes and orb core glow on their own layers
        for dx, ch in enumerate(row):
            if ch == "E":
                cv.set(nx + dx, ny + dy, C["E"], "eyes")
            if ch == "o":
                cv.set(nx + dx, ny + dy, C["o"], "orb")

    # Magic arc from the orb to the grave.
    p0 = (nx + 20, ny + 2)
    p2 = (gx + 11, base - 16)
    p1 = ((p0[0] + p2[0]) / 2, min(p0[1], p2[1]) - 18)
    n = 22
    for i in range(n):
        t = (i + 0.5) / n
        x, y = bezier(p0, p1, p2, t)
        x, y = round(x), round(y)
        color = [C["O"], C["accent"], C["o"]][i % 3]
        cv.set(x, y, color, f"spark{i % 6}")
        if i % 3 == 1:
            for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                cv.set(x + dx, y + dy, C["P"], f"spark{i % 6}")
    # Orb halo.
    ox, oy = nx + 20, ny + 2
    for y in range(oy - 5, oy + 6):
        for x in range(ox - 5, ox + 6):
            d = math.hypot(x - ox, y - oy)
            behind = (x, y) not in cv.px or cv.px[(x, y)][1] == "sky"
            if 3 < d <= 5 and (x + y) % 2 == 0 and behind:
                cv.set(x, y, C["P"], "halo-orb")
    return cv


# --------------------------------------------------------------------------
# SVG output
# --------------------------------------------------------------------------
ANIMATIONS = """
  @keyframes twinkle { 0%, 100% { opacity: 1 } 50% { opacity: .25 } }
  @keyframes pulse   { 0%, 100% { opacity: .55 } 50% { opacity: 1 } }
  @keyframes blink   { 0%, 49% { opacity: 1 } 50%, 100% { opacity: 0 } }
  @keyframes flow    { 0%, 100% { opacity: .15 } 30% { opacity: 1 } }
  @keyframes glow    { 0%, 100% { opacity: .35 } 50% { opacity: .9 } }
  @keyframes flap    { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(1px) } }
  .star0 { animation: twinkle 3.1s infinite }
  .star1 { animation: twinkle 4.3s infinite 1s }
  .star2 { animation: twinkle 5.2s infinite 2s }
  .star3 { animation: twinkle 3.7s infinite .5s }
  .eyes, .orb { animation: pulse 2.4s infinite }
  .halo-orb, .rays { animation: glow 2.4s infinite }
  .cursor { animation: blink 1.1s steps(1) infinite }
  .bat { animation: flap .6s infinite }
""" + "".join(f"  .spark{i} {{ animation: flow 1.8s infinite {i * 0.3:.1f}s }}\n" for i in range(6)) + """
  @media (prefers-reduced-motion: reduce) { * { animation: none !important } }
"""


def to_svg(cv, scale, title):
    by_layer = {}
    for (x, y), (color, layer) in sorted(cv.px.items(), key=lambda kv: (kv[0][1], kv[0][0])):
        by_layer.setdefault(layer, {}).setdefault(color, []).append((x, y))
    order = ["sky", "halo", "moon", "star0", "star1", "star2", "star3", "bat", "fog", "rays", "base",
             "accent", "ground", "dirt", "bubble", "cursor", "eyes", "orb", "halo-orb"] + \
            [f"spark{i}" for i in range(6)]
    parts = []
    for layer in order + [l for l in by_layer if l not in order]:
        if layer not in by_layer:
            continue
        paths = []
        for color, pts in by_layer[layer].items():
            # merge horizontal runs into one path segment
            pts = sorted(pts, key=lambda p: (p[1], p[0]))
            d, i = [], 0
            while i < len(pts):
                x, y = pts[i]
                j = i
                while j + 1 < len(pts) and pts[j + 1] == (pts[j][0] + 1, y):
                    j += 1
                d.append(f"M{x} {y}h{j - i + 1}v1h-{j - i + 1}z")
                i = j + 1
            paths.append(f'<path fill="{color}" d="{"".join(d)}"/>')
        cls = "" if layer in ("sky", "base", "ground", "dirt", "moon", "halo", "fog", "accent", "bubble") else f' class="{layer}"'
        parts.append(f"<g{cls}>{''.join(paths)}</g>")
    w, h = cv.w, cv.h
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w * scale}" height="{h * scale}" '
            f'shape-rendering="crispEdges" role="img" aria-label="{title}">\n<title>{title}</title>\n'
            f"<style>{ANIMATIONS}</style>\n" + "\n".join(parts) + "\n</svg>\n")


def build_demo_svg():
    lines = [
        [("prompt", "~ "), ("cmd", "claude-resurrect")],
        [("dim", "Snapshot #12 of 12 (last snapshot before this boot), saved 3h ago, last confirmed 2m ago.")],
        [("skip", "  skip    "), ("txt", " window 2, tab 2: "), ("name", "docs-site"), ("dim", "  (~/code/docs): already running")],
        [("ok", "  resume  "), ("txt", " window 1, tab 1: "), ("name", "api-refactor"), ("dim", "  (~/code/shop-api)"), ("arrow", " -> same tab")],
        [("ok", "  resume  "), ("txt", " window 1, tab 2: "), ("name", "flaky-tests"), ("dim", "  (~/code/shop-api)"), ("arrow", " -> same tab")],
        [("ok", "  resume  "), ("txt", " window 1, tab 3: "), ("name", "landing-page"), ("dim", "  (~/code/website)"), ("arrow", " -> same tab")],
        [("ok", "  resume  "), ("txt", " window 2, tab 1: "), ("name", "data-pipeline"), ("dim", "  (~/code/etl)"), ("arrow", " -> same tab")],
        [("done", "Restored 4 of 4 session(s).")],
    ]
    colors = {"prompt": "#c084fc", "cmd": "#f3e8ff", "dim": "#8b7fa8", "ok": "#c084fc", "skip": "#6b6185",
              "txt": "#d9cdf0", "name": "#f3e8ff", "arrow": "#a78bfa", "done": "#e9d5ff"}
    W, lh, top = 860, 22, 52
    H = top + lh * len(lines) + 20
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" '
           f'aria-label="Example output of claude-resurrect restoring four sessions">',
           "<title>Example output of claude-resurrect</title>",
           f'<rect x="0.5" y="0.5" width="{W - 1}" height="{H - 1}" rx="10" fill="#0c0716" stroke="#3b1f63"/>',
           f'<path d="M10.5 0.5h{W - 21}a10 10 0 0 1 10 10v20h-{W - 1}v-20a10 10 0 0 1 10-10z" fill="#1a0f2e"/>',
           '<circle cx="22" cy="16" r="6" fill="#ff5f57"/><circle cx="42" cy="16" r="6" fill="#febc2e"/>'
           '<circle cx="62" cy="16" r="6" fill="#28c840"/>',
           f'<text x="{W / 2}" y="20" text-anchor="middle" fill="#8b7fa8" '
           'font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12">iTerm2 — after a reboot</text>',
           '<g font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13.5" xml:space="preserve">']
    for i, segs in enumerate(lines):
        spans = "".join(f'<tspan fill="{colors[k]}">{t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")}</tspan>' for k, t in segs)
        out.append(f'<text x="20" y="{top + i * lh}">{spans}</text>')
    out.append("</g></svg>\n")
    return "\n".join(out)


def preview(cv, path, scale):
    from PIL import Image
    img = Image.new("RGB", (cv.w * scale, cv.h * scale))
    pix = img.load()
    for (x, y), (color, _) in cv.px.items():
        rgb = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
        for dy in range(scale):
            for dx in range(scale):
                pix[x * scale + dx, y * scale + dy] = rgb
    img.save(path)


def main():
    banner = build_banner()
    (OUT / "banner.svg").write_text(to_svg(banner, 5, "Claude Resurrect 2.0: a pixel-art necromancer raising a terminal from its grave"))
    (OUT / "demo.svg").write_text(build_demo_svg())
    if "--preview" in sys.argv:
        preview(banner, Path(sys.argv[sys.argv.index("--preview") + 1]) if len(sys.argv) > sys.argv.index("--preview") + 1 else OUT / "banner-preview.png", 6)
    print("wrote", OUT / "banner.svg", OUT / "demo.svg")


if __name__ == "__main__":
    main()
