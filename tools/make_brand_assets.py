#!/usr/bin/env python3
"""Regenerate every raster brand asset from the lynxr guy (the logo since 2026-11-23; a circle since kit v3, 2026-11-25).

Source of the art: the owner's logo kit v2, ~/Lynxr-redesign/logo-kit-v2/lynxr-logo-kit/ (LOGO-HANDOFF.md). Its geometry
is copied below exactly (viewBox 0 0 400 400, tight logo box 50 55 300 300); nothing is redrawn by eye.

Writes into the repo root (or --out DIR):
  favicon.svg            tab icon: the bare white guy, transparent, no tile and no outline (owner 2026-11-26, 11-29);
                         every favicon is the logo itself, eyes at its 22.5 stroke (owner 2026-12-08)
  favicon.png            32x32, the same art
  favicon-192.png        192x192, the same art: the big icon Google crops into its search-result circle (owner
                         2026-12-08: "have the full circle be the outline of the lynxr circle"; without it Google took
                         the 180px apple-touch-icon, whose ink square left a dark ring round the guy). 
  favicon.ico            48, 32 and 16, the same art
  apple-touch-icon.png   180x180 opaque: the kit's app icon (full-bleed ink, white guy; iOS rounds the corners)
  icon-192.png, icon-512.png   the same app icon, for site.webmanifest
  lynxr-logo-v3.png      512x512 transparent, the white guy: the JSON-LD Organization logo (no ground, 2026-11-29)
  og-v6.png, og-agency-v6.png, og-invite-v3.png   1200x630 link previews, the night look (render_og_night; #141414 and
                         new names 2026-11-30 so social apps re-fetch)
With --social DIR (keep it OUTSIDE the repo): lynxr-profile-1024.png, the app icon at 1024, for the Instagram, TikTok
and LinkedIn profile pictures, which the owner uploads by hand.

No new dependencies: PIL (./venv) composes and sets type from the self-hosted woff2 files; macOS `sips` (CoreSVG)
rasterises the SVG art. Lives in tools/, not pipeline/: a push touching pipeline/** redeploys Fly.

    ./venv/bin/python tools/make_brand_assets.py
    ./venv/bin/python tools/make_brand_assets.py --out /private/tmp/lynxr-guy-brand-dry --social /private/tmp/lynxr-guy-brand-dry/social
"""
import argparse, math, subprocess, tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent

# ----------------------------------------------------------------- BRAND (plan section 3)
# The guy's two colours (owner decision D1, 2026-11-23). Kit: "#141414", "#FFFFFF". Site tokens: "#14122b", "#f6f4ff".
GUY_INK, GUY_WHITE = "#141414", "#F2F2F0"   # owner 2026-11-25: soft white, "doesnt hurt the average human eye"
LOGO_GROUND = GUY_INK            # the JSON-LD logo's square: opaque ink (owner 2026-11-25: the guy is always white), so it reads on any card
# The link-preview look (owner decision D5): "dark" = the kit's og-image (ink field, white guy) plus the wordmark and
# label; "light" = the pastel field below with the black guy and the ink wordmark; "bare" = the kit's og-image as is.
OG_LOOK = "dark"
LABEL_DARK = "#a3a3a3"           # the label on the dark card: 7.3:1 on #141414 (with the site ink use "#a9a5c2": 7.7:1)
BG = "#f6eefa"                                   # light --bg (light only since 2026-09-15)
FIELD = [(40, 55, 18, 28, (255, 179, 138), .60),  # the light --field / backdrop blobs: rx% ry% cx% cy% rgb alpha,
         (38, 50, 80, 20, (255, 126, 184), .40),  # a little stronger than the page (x1.2-1.3): a preview is seen
         (45, 55, 62, 88, (123, 97, 255), .26),   # small, and the lockup sits on the slab, not on the blobs
         (35, 45, 10, 92, (255, 126, 184), .32),
         (16, 22, 92, 58, (123, 97, 255), .21),
         (13, 18, 38, 60, (255, 179, 138), .50)]
SLAB_FILL = (255, 255, 255, 184)                 # light --surface #ffffffb8
SLAB_EDGE = (20, 18, 43, 30)                     # a faint ink edge: the white glass edge vanishes on a light ground
TEXT = "#14122b"                                 # light --text
LABEL = "#544f70"                                # light --text-3
WORD = "lynxr"
WORD_FONT, WORD_WGHT, WORD_TRACK = "fonts/albert-sans-latin-wght.woff2", 700, -0.035
LABEL_FONT, LABEL_TRACK = "fonts/ibm-plex-mono-latin-400.woff2", 0.04
# ----------------------------------------------------------------- /BRAND

CIRCLE = "M50,205 A150,150 0 1 1 350,205 A150,150 0 1 1 50,205 Z"
EYES = ("108.5,227.5 142.2,182.5 176,227.5", "224,227.5 257.8,182.5 291.5,227.5")  # stroke 22.5: the logo (kit v3)
FAV_EYES = EYES                                      # the logo's eyes at the logo's 22.5 stroke (owner 2026-12-08: "the
                                                     # eyes are too thick ... have it essentially be the logo"; was 34)
BOX_W, BOX_H = 300, 300                              # the tight logo box, viewBox 50 55 300 300

def guy_g(body, eye, eyes=EYES, sw=22.5):
    pl = "".join(f'<polyline points="{p}"/>' for p in eyes)
    return (f'<path d="{CIRCLE}" fill="{body}"/><g fill="none" stroke="{eye}" stroke-width="{sw}" '
            f'stroke-linecap="round" stroke-linejoin="round">{pl}</g>')

def favicon_svg(px, sw=22.5):     # the tab icon: the bare circle (owner, 2026-11-26: "get rid of the black square around the circle")
    # No ink tile and no outline (owner, 2026-11-29: "have the outline of the lynxr gone"): the bare white guy filling
    # the box on a transparent ground, edge to edge ("make the whole circle the lynxr logo": Google crops the icon to a
    # circle, so the guy is that whole circle). Accepted trade-off: on a pure-white tab only the eyes stand out.
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 64 64">'
            f'<g transform="translate(32,32) scale(0.21333) translate(-200,-205)">'   # 300 x 0.21333 = 64: edge to edge
            f'<path d="{CIRCLE}" fill="{GUY_WHITE}"/>'
            f'<g fill="none" stroke="{GUY_INK}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">'
            + "".join(f'<polyline points="{q}"/>' for q in FAV_EYES) + '</g></g></svg>\n')

def app_icon_svg(px):    # the kit's svg/app-icon.svg: full bleed, no corner rounding
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 1024 1024">'
            f'<rect width="1024" height="1024" fill="{GUY_INK}"/>'
            f'<g transform="translate(512,512) scale(2) translate(-200,-205)">{guy_g(GUY_WHITE, GUY_INK)}</g></svg>\n')

def logo_svg(w, h, body, eye):   # the tight logo box: the kit's svg/lynxr-guy.svg and lynxr-guy-black.svg
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="50 55 300 300" width="{w}" height="{h}">{guy_g(body, eye)}</svg>\n'

def opaque(img, ground):
    flat = Image.new("RGB", img.size, ground)
    flat.paste(img, (0, 0), img)
    return flat

def field_svg(w, h):
    grads, rects = "", ""
    for i, (rx, ry, cx, cy, rgb, a) in enumerate(FIELD):
        RX, RY, CX, CY = rx / 100 * w, ry / 100 * h, cx / 100 * w, cy / 100 * h
        c = "#%02x%02x%02x" % rgb
        grads += (f'<radialGradient id="r{i}" gradientUnits="userSpaceOnUse" cx="{CX}" cy="{CY}" r="{RX}" '
                  f'gradientTransform="translate({CX} {CY}) scale(1 {RY / RX}) translate({-CX} {-CY})">'
                  f'<stop offset="0" stop-color="{c}" stop-opacity="{a}"/><stop offset=".7" stop-color="{c}" stop-opacity="0"/></radialGradient>')
        rects = f'<rect width="{w}" height="{h}" fill="url(#r{i})"/>' + rects   # first CSS layer paints on top
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"><defs>{grads}</defs>'
            f'<rect width="{w}" height="{h}" fill="{BG}"/>{rects}</svg>\n')

def sips(svg, w, h, tmp, name):
    src = Path(tmp) / f"{name}.svg"; dst = src.with_suffix(".png")
    src.write_text(svg)
    subprocess.run(["sips", "-s", "format", "png", "-z", str(h), str(w), str(src), "--out", str(dst)], check=True, capture_output=True)
    return Image.open(dst).convert("RGBA")

def font(path, px, wght=None):
    f = ImageFont.truetype(str(path), px)
    if wght is not None: f.set_variation_by_axes([wght])
    return f

def tracked(d, x, y, s, f, track, fill):
    for ch in s:
        d.text((x, y), ch, font=f, fill=fill); x += d.textlength(ch, font=f) + track
    return x

def tracked_width(d, s, f, track):
    return sum(d.textlength(ch, font=f) + track for ch in s) - (track if s else 0)

def ink_left(ch, f):
    """Where a glyph's ink actually starts, measured from a render: textbbox's
    left edge did not track the real side bearing here (off by 16px at 2x)."""
    pad = 200
    probe = Image.new("L", (pad * 3, pad * 3), 0)
    ImageDraw.Draw(probe).text((pad, pad), ch, font=f, fill=255)
    return probe.getbbox()[0] - pad

def render_og(label, out, tmp, fonts):
    SS, W, H = 2, 1200, 630
    if OG_LOOK == "light":
        img = sips(field_svg(W, H), W * SS, H * SS, tmp, "field").convert("RGBA")
        body, eye, ink, muted = GUY_INK, GUY_WHITE, TEXT, LABEL
    else:
        img = Image.new("RGBA", (W * SS, H * SS), GUY_INK)
        body, eye, ink, muted = GUY_WHITE, GUY_INK, GUY_WHITE, LABEL_DARK
    if OG_LOOK == "bare":
        # the kit's svg/og-image.svg exactly: translate(600,315) scale(1.3) translate(-200,-205), no words.
        # The box's top-left (50, 55) lands at (600 - 150 * 1.3, 315 - 150 * 1.3).
        gw, gh = round(BOX_W * 1.3 * SS), round(BOX_H * 1.3 * SS)
        g = sips(logo_svg(gw, gh, body, eye), gw, gh, tmp, "guy")
        img.alpha_composite(g, (round((600 - 150 * 1.3) * SS), round((315 - 150 * 1.3) * SS)))
    else:
        WORD_PX = 158
        wf = font(fonts / Path(WORD_FONT).name, WORD_PX * SS, WORD_WGHT)
        d = ImageDraw.Draw(img)
        gw = 190 * SS; gh = round(gw * BOX_H / BOX_W); gap = 44 * SS
        track = WORD_TRACK * WORD_PX * SS
        ww = tracked_width(d, WORD, wf, track)
        total = gw + gap + ww
        asc, desc = wf.getmetrics()
        lab_h = 0
        if label:
            lf = font(fonts / Path(LABEL_FONT).name, 30 * SS); lab_h = 64 * SS
        row_h = max(gh, asc + desc)
        x0 = (W * SS - total) / 2; y0 = (H * SS - row_h - lab_h) / 2
        g = sips(logo_svg(gw, gh, body, eye), gw, gh, tmp, "guy")
        img.alpha_composite(g, (round(x0), round(y0 + (row_h - gh) / 2)))
        wx = x0 + gw + gap
        tracked(d, wx, y0 + (row_h - (asc + desc)) / 2, WORD, wf, track, ink)
        if label:
            # left-aligned to the first ink of the l (owner, 2026-09-15), both side bearings subtracted
            lt = LABEL_TRACK * 30 * SS
            lx = wx + ink_left(WORD[0], wf) - ink_left(label[0], lf)
            tracked(d, lx, y0 + row_h + 18 * SS, label, lf, lt, muted)
    img.convert("RGB").resize((W, H), Image.LANCZOS).save(out, optimize=True)
    print("wrote", out, (W, H))

NIGHT, NIGHT_DOT, NIGHT_SUB, NIGHT_ACT = "#141414", (238, 237, 245), "#b9b7c9", "#ff9f2e"

# the invite preview (owner, 2026-12-08: "you can make the lynxr text smaller", then "make the lynxr text smaller and have
# the logo be bigger"); the other banners keep word 200, guy 132
# The invite lockup keeps og-invite-v3.png's sizes (owner, 2026-12-08, sending the v3 bubble: "for right now make the
# imessage bubble this but have the lynxr bounce and blink like its alive"); the 120/180 try (og-invite-v5) was dropped.
INVITE_WORD_PX, INVITE_GUY_PX = 200, 132

def render_og_night(label, out, tmp, fonts, guy=True, word_px=200, guy_px=132):
    """THE 2026-11 LOOK (owner, 2026-11-26: "change all the share banners too with this revamp"): the landing's night
    (#141414 since 2026-11-30, was #212227) with a scatter of faint star dots, the soft-white guy over the big lowercase "lynxr", and one line under it:
    "let's go viral", or the label (the invite's in the press orange)."""
    import random
    SS, W, H = 2, 1200, 630
    img = Image.new("RGBA", (W * SS, H * SS), NIGHT)
    d = ImageDraw.Draw(img)
    rnd = random.Random(7)
    for _ in range(90):
        x, y, r = rnd.uniform(0, W * SS), rnd.uniform(0, H * SS), rnd.choice([1.6, 2, 2.4, 3])
        a = rnd.choice([70, 100, 130, 160])
        d.ellipse((x - r, y - r, x + r, y + r), fill=NIGHT_DOT + (a,))
    gw = guy_px * SS
    g = sips(logo_svg(gw, gw, GUY_WHITE, GUY_INK), gw, gw, tmp, "nguy")
    WORD_PX = word_px
    wf = font(fonts / Path(WORD_FONT).name, WORD_PX * SS, 800)
    track = -0.05 * WORD_PX * SS
    ww = tracked_width(d, WORD, wf, track)
    asc, desc = wf.getmetrics()
    sub = label or "let's go viral"
    sf = font(fonts / Path(WORD_FONT).name, 46 * SS, 500)
    sw = tracked_width(d, sub, sf, 0)
    gap1, gap2 = 22 * SS, 18 * SS
    block = gw + gap1 + asc + desc + gap2 + 50 * SS - asc * 0.18
    y0 = (H * SS - block) / 2
    gx, gy = round((W * SS - gw) / 2), round(y0)
    if guy:
        img.alpha_composite(g, (gx, gy))
    wy = y0 + gw + gap1 - asc * 0.18
    tracked(d, (W * SS - ww) / 2, wy, WORD, wf, track, GUY_WHITE)
    sy = wy + asc + desc + gap2 * 0.2   # below the y's descender
    tracked(d, (W * SS - sw) / 2, sy, sub, sf, 0, NIGHT_ACT if label == "you're invited" else NIGHT_SUB)
    if out is None:                       # the invite video: the canvas at 2x and where the guy goes
        return img, (gx, gy, gw), SS
    img.convert("RGB").resize((W, H), Image.LANCZOS).save(out, optimize=True)
    print("wrote", out, (W, H))

def bezier(x1, y1, x2, y2):
    """CSS cubic-bezier(x1, y1, x2, y2) as a function of progress 0..1 (solved for x, then y)."""
    def at(t, a, b): return 3 * a * (1 - t) ** 2 * t + 3 * b * (1 - t) * t ** 2 + t ** 3
    def ease(x):
        if x <= 0: return 0.0
        if x >= 1: return 1.0
        lo, hi = 0.0, 1.0
        for _ in range(40):
            mid = (lo + hi) / 2
            if at(mid, x1, x2) < x: lo = mid
            else: hi = mid
        return at((lo + hi) / 2, y1, y2)
    return ease

def constellation_svg(px, p, t, spread_to=1.9):
    """THE GUY BECOMES HIS OWN CONSTELLATION (2026-12-08), our own drawing for the invite video. BRAND.md: "the circle
    stays, the eyes come alive", "the logo is literally just the eyes", and the constellation is the brand's metaphor.
    At p=0 this is the logo; as p goes to 1 his body fades, the ^^ thin into faint lines and spread out, and their six
    points light up as stars (twinkling with t). The canvas is 500 units square around his centre (200,205), so the
    spread stays inside it; his own 300-unit box sits at (100,100) of it."""
    cx, cy = 200, 205
    body_a = max(0.0, 1 - p / 0.6)
    spread = 1 + (spread_to - 1) * p
    sw = 22.5 + (3.2 - 22.5) * p
    pts = []
    for e in EYES:
        xy = [tuple(map(float, q.split(","))) for q in e.split()]
        pts.append([(cx + (x - cx) * spread, cy + (y - cy) * spread) for x, y in xy])
    line = lambda c, a: "".join(f'<polyline points="{" ".join(f"{x:.2f},{y:.2f}" for x, y in e)}" fill="none" stroke="{c}" '
                                f'stroke-opacity="{a:.3f}" stroke-width="{sw:.2f}" stroke-linecap="round" stroke-linejoin="round"/>' for e in pts)
    import math
    stars = ""
    if p > 0:
        for i, (x, y) in enumerate(q for e in pts for q in e):
            tw = 1 + 0.18 * math.sin(t * 5.1 + i * 1.7) * p
            r = 6.5 * p * tw
            stars += (f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r * 2.6:.2f}" fill="{GUY_WHITE}" fill-opacity="{0.16 * p:.3f}"/>'
                      f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r:.2f}" fill="{GUY_WHITE}"/>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -45 500 500" width="{px}" height="{px}">'
            f'<path d="{CIRCLE}" fill="{GUY_WHITE}" fill-opacity="{body_a:.3f}"/>'
            f'{line(GUY_INK, body_a)}{line(GUY_WHITE, (1 - body_a) * 0.55)}{stars}</svg>\n')

def render_og_invite_bounce(out, tmp, fonts, cycles=4, fps=60, word_px=INVITE_WORD_PX, guy_px=INVITE_GUY_PX):
    """THE INVITE BUBBLE IS ALIVE AND EXCITED (owner, 2026-12-08: "for the imessage bubble, just have the lynxr bounce a
    bit and blink like its alive and excited", "make it a loop that looks smooth", then, sending the og-invite-v3 bubble:
    "for right now make the imessage bubble this but have the lynxr bounce and blink like its alive and excited").
    og-invite-v3.png's frame with only the guy moving: three quick hops that settle (26, 20, 10px at 1x), his ^^ lifting
    while he is up and a happy side-to-side wiggle through them (up to 8 degrees, biggest on the middle hop), then he
    lands, blinks and rests. Smooth: 60fps, every hop a raised cosine (leaves and touches down at zero speed) and the
    wiggle starts and ends at zero speed too, so nothing jolts; the loop's seam sits in his rest. He stays a perfect
    circle the whole time: no squash or stretch, the tilt only turns his eyes (BRAND.md: "the circle stays, the eyes
    come alive"). One cycle is 2.4 s; `cycles` of them in the file. Messages plays it in the bubble (Apple TN3156)."""
    base, (gx, gy, gw), SS = render_og_night("you're invited", None, tmp, fonts, guy=False, word_px=word_px, guy_px=guy_px)
    W, H = base.size
    guys = {}
    def guy_at(k, lift, ang):
        key = (round(k, 2), round(lift), round(ang * 4) / 4)
        if key not in guys:
            eyes = []
            for pts in EYES:
                xy = [tuple(map(float, q.split(","))) for q in pts.split()]
                cy = sum(y for _, y in xy) / len(xy)
                eyes.append(" ".join(f"{x},{cy + (y - cy) * key[0] - key[1]:.2f}" for x, y in xy))
            svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="50 55 300 300" width="{gw}" height="{gw}">'
                   f'<g transform="rotate({key[2]:.2f} 200 205)">{guy_g(GUY_WHITE, GUY_INK, tuple(eyes))}</g></svg>\n')
            guys[key] = sips(svg, gw, gw, tmp, f"b{int(key[0] * 100)}_{key[1]}_{int(key[2] * 4 + 400)}")
        return guys[key]
    CYCLE, HOP, TILT = 2.4, 0.30, 8.0                                    # seconds, seconds a hop, degrees
    HEIGHTS = (26, 20, 10)                                              # 1x pixels: excited, then settling
    ACTIVE = HOP * len(HEIGHTS)
    BLINK = (1.30, 1.54)
    def state(t):
        """(rise in 1x px, eye squash, eye lift in logo units, tilt in degrees) at time t within a cycle"""
        rise = lift = ang = 0.0
        if t < ACTIVE:
            i = int(t // HOP); u = (t - i * HOP) / HOP
            rise = HEIGHTS[i] * (1 - math.cos(2 * math.pi * u)) / 2        # up and down, zero speed at both ends
            lift = 9 * rise / HEIGHTS[0]                                 # his eyes go up with him
            ang = TILT * math.sin(math.pi * t / HOP) * math.sin(math.pi * t / ACTIVE) ** 2   # left, right, left
        k = 1.0
        if BLINK[0] <= t <= BLINK[1]:
            u = (t - BLINK[0]) / (BLINK[1] - BLINK[0])
            k = 1 - 0.88 * (1 - math.cos(2 * math.pi * u)) / 2             # eases shut and open
        return rise, k, lift, ang
    ff = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
                           "-s", f"{W // SS}x{H // SS}", "-r", str(fps), "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                           "-preset", "slow", "-crf", "24", "-movflags", "+faststart", "-an", str(out)], stdin=subprocess.PIPE)
    n = round(CYCLE * fps)
    frames = []
    for f in range(n):
        rise, k, lift, ang = state(f / fps)
        img = base.copy()
        img.alpha_composite(guy_at(k, lift, ang), (gx, round(gy - rise * SS)))   # half-pixel steps once downsampled
        frames.append(img.convert("RGB").resize((W // SS, H // SS), Image.LANCZOS).tobytes())
    for _ in range(cycles):
        for fr in frames:
            ff.stdin.write(fr)
    ff.stdin.close()
    if ff.wait() != 0:
        raise SystemExit("ffmpeg failed")
    print("wrote", out, f"{n * cycles} frames, {CYCLE * cycles:.1f} s")

def render_og_invite_video(out, tmp, fonts, meme, cycles=3, fps=30, word_px=INVITE_WORD_PX, guy_px=INVITE_GUY_PX):
    """THE INVITE PREVIEW MOVES (owner, 2026-12-08: "the only thing i want to be animated is the lynxr and have it blink
    and then also morph and morph back so its like a loop"; "i like the imessage thing, lets do it"). Messages downloads
    an og:video MP4 in a link preview and plays it (Apple TN3156); every other app keeps the still og-invite-v3.png, drawn
    from the same frame. Everything is still except the guy: he blinks, then becomes his own constellation
    (constellation_svg) and forms back. A clip to morph into instead (`meme`) must be one we have the rights to: the
    owner's first pick was an NBC clip, kept out because re-encoding it into our own promo copies their footage. With a
    `meme` he MORPHS into it
    exactly as on the landing (home.js landingFirst THE MORPH: the meme laid over him at his height, at its own shape;
    one 640ms ease-in-out from his circle to its square corners, the crossfade over its first 40%), holds while it plays,
    and morphs back 1.5x faster. One cycle is 4.2 s and ends where it starts, so it loops seamlessly; `cycles` of them in
    one file in case a player plays it once."""
    base, (gx, gy, gw), SS = render_og_night("you're invited", None, tmp, fonts, guy=False, word_px=word_px, guy_px=guy_px)
    W, H = base.size
    # the guy: the logo itself, with the ^^ squashed toward their middle for the blink (one raster per squash)
    def eyes_at(k):
        out_ = []
        for pts in EYES:
            xy = [tuple(map(float, q.split(","))) for q in pts.split()]
            cy = sum(y for _, y in xy) / len(xy)
            out_.append(" ".join(f"{x},{cy + (y - cy) * k:.2f}" for x, y in xy))
        return tuple(out_)
    guys = {}
    def guy_at(k):
        k = round(k, 2)
        if k not in guys:
            svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="50 55 300 300" width="{gw}" height="{gw}">{guy_g(GUY_WHITE, GUY_INK, eyes_at(k))}</svg>\n'
            guys[k] = sips(svg, gw, gw, tmp, f"blink{int(k * 100)}")
        return guys[k]
    # the meme: at his height and its own shape, frame by frame with its own timing. No meme: his constellation instead.
    frames, times, loop_len, mw, mh = [], [], 1.0, gw, gw
    if meme:
        src = Image.open(meme)
        mw, mh = round(gw * src.width / src.height), gw
        t_ = 0.0
        for i in range(getattr(src, "n_frames", 1)):
            src.seek(i)
            frames.append(src.convert("RGBA").resize((mw, mh), Image.LANCZOS))
            times.append(t_); t_ += (src.info.get("duration", 40) or 40) / 1000
        loop_len = t_
    def meme_at(t):
        t %= loop_len
        i = max(j for j, s0 in enumerate(times) if s0 <= t)
        return frames[i]
    mx, my = gx + gw // 2 - mw // 2, gy                                 # centred on him, his top
    SHAPE, FADE = bezier(.45, 0, .2, 1), bezier(.33, 0, .2, 1)
    BLINK = (0.55, 0.80)                                                # eyes close and open
    IN, HOLD_END, BACK = (1.20, 0.64), 3.10, 0.43                       # morph in, hold, morph back (1.5x)
    CYCLE = 4.2
    def state(t):
        """(eye squash, morph progress x 0..1) at time t within a cycle"""
        k = 1.0
        if BLINK[0] <= t <= BLINK[1]:
            u = (t - BLINK[0]) / (BLINK[1] - BLINK[0])
            k = 1 - 0.88 * (1 - abs(1 - 2 * u)) ** 0.7                   # down to 12% and back
        if IN[0] <= t < IN[0] + IN[1]: x = (t - IN[0]) / IN[1]
        elif IN[0] + IN[1] <= t < HOLD_END: x = 1.0
        elif HOLD_END <= t < HOLD_END + BACK: x = 1 - (t - HOLD_END) / BACK
        else: x = 0.0
        return k, x
    ff = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
                           "-s", f"{W // SS}x{H // SS}", "-r", str(fps), "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                           "-preset", "slow", "-crf", "24", "-movflags", "+faststart", "-an", str(out)], stdin=subprocess.PIPE)
    n = round(CYCLE * fps)
    cpx = round(gw * 500 / 300)                                       # the constellation's canvas, 500 units to his 300
    cache = {}
    for f in range(n * cycles):
        t = (f % n) / fps
        k, x = state(t)
        if not meme and x > 0:
            if f % n not in cache:
                c = sips(constellation_svg(cpx, SHAPE(x), t), cpx, cpx, tmp, "con")
                cache[f % n] = c
            img = base.copy()
            img.alpha_composite(cache[f % n], (gx - round(gw / 3), gy - round(gw / 3)))
            ff.stdin.write(img.convert("RGB").resize((W // SS, H // SS), Image.LANCZOS).tobytes())
            continue
        img = base.copy()
        fade = 0.0 if x <= 0 else (1.0 if x >= 0.4 else FADE(x / 0.4))
        if fade < 1:
            g = guy_at(k)
            if fade > 0:
                a = g.getchannel("A").point(lambda v: round(v * (1 - fade)))
                g = g.copy(); g.putalpha(a)
            img.alpha_composite(g, (gx, gy))
        if x > 0:
            p = SHAPE(x)
            h, r = (mw - mh) / 2 * (1 - p), (mh / 2) * (1 - p)          # his circle inside the meme's box, opening out
            mask = Image.new("L", (mw, mh), 0)
            ImageDraw.Draw(mask).rounded_rectangle((h, 0, mw - h, mh - 1), radius=r, fill=round(255 * fade))
            m = meme_at(t - IN[0]).copy()
            m.putalpha(mask)
            img.alpha_composite(m, (mx, my))
        ff.stdin.write(img.convert("RGB").resize((W // SS, H // SS), Image.LANCZOS).tobytes())
    ff.stdin.close()
    if ff.wait() != 0:
        raise SystemExit("ffmpeg failed")
    print("wrote", out, f"{n * cycles} frames, {CYCLE * cycles:.1f} s")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT))
    ap.add_argument("--fonts", default=str(ROOT / "fonts"))
    ap.add_argument("--social", default="", help="a directory OUTSIDE the repo for the profile picture")
    ap.add_argument("--invite-video", action="store_true", help="only render the invite bubble's video, og-invite-v6.mp4 (needs ffmpeg); its still is og-invite-v3.png from the full run")
    ap.add_argument("--style", choices=("bounce", "constellation", "meme"), default="bounce",
                    help="the invite video: he bounces and blinks (live), becomes his constellation, or morphs into --meme")
    ap.add_argument("--meme", default="",
                    help="a clip for him to morph into in the invite video instead of his constellation (only one we have the rights to)")
    a = ap.parse_args(); out = Path(a.out); fonts = Path(a.fonts); out.mkdir(parents=True, exist_ok=True)
    if a.invite_video:
        with tempfile.TemporaryDirectory() as tmp:
            if a.style == "bounce":
                render_og_invite_bounce(out / "og-invite-v6.mp4", tmp, fonts)
            else:
                render_og_invite_video(out / f"og-invite-{a.style}.mp4", tmp, fonts, Path(a.meme) if a.style == "meme" and a.meme else None)
        return
    with tempfile.TemporaryDirectory() as tmp:
        (out / "favicon.svg").write_text(favicon_svg(64))
        print("wrote", out / "favicon.svg")
        sips(favicon_svg(32), 32, 32, tmp, "f32").save(out / "favicon.png", optimize=True)
        print("wrote", out / "favicon.png")
        sips(favicon_svg(192), 192, 192, tmp, "f192").save(out / "favicon-192.png", optimize=True)
        print("wrote", out / "favicon-192.png")
        f48, f32, f16 = (sips(favicon_svg(n), n, n, tmp, f"i{n}") for n in (48, 32, 16))
        f48.save(out / "favicon.ico", format="ICO", sizes=[(48, 48), (32, 32), (16, 16)], append_images=[f32, f16])
        print("wrote", out / "favicon.ico")
        for name, n in (("apple-touch-icon.png", 180), ("icon-192.png", 192), ("icon-512.png", 512)):
            opaque(sips(app_icon_svg(n), n, n, tmp, f"app{n}"), GUY_INK).save(out / name, optimize=True)
            print("wrote", out / name)
        # The Organization logo for search engines (JSON-LD "logo"): square, on our own domain. NO GROUND (owner,
        # 2026-11-29, of Google's result card: "remove the background"): the white guy on transparency, 440 of 512 wide.
        # v3 is a new URL so Google drops its cached ink-square copy.
        lw, lh = 440, round(440 * BOX_H / BOX_W)
        logo = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        g = sips(logo_svg(lw, lh, GUY_WHITE, GUY_INK), lw, lh, tmp, "logo")
        logo.alpha_composite(g, ((512 - lw) // 2, (512 - lh) // 2))
        logo.save(out / "lynxr-logo-v3.png", optimize=True)
        print("wrote", out / "lynxr-logo-v3.png")
        render_og_night("", out / "og-v6.png", tmp, fonts)
        render_og_night("agency", out / "og-agency-v6.png", tmp, fonts)
        # The share link's preview (/join/, owner 2026-11-21): the same lockup, labelled for the friend who opens it.
        render_og_night("you're invited", out / "og-invite-v3.png", tmp, fonts, word_px=INVITE_WORD_PX, guy_px=INVITE_GUY_PX)
        if a.social:
            s = Path(a.social); s.mkdir(parents=True, exist_ok=True)
            opaque(sips(app_icon_svg(1024), 1024, 1024, tmp, "app1024"), GUY_INK).save(s / "lynxr-profile-1024.png", optimize=True)
            print("wrote", s / "lynxr-profile-1024.png")

if __name__ == "__main__":
    main()
