"""D4 and D5: D2's block-grid layout with D's or D1 Sunset's palette, no background numerals."""
from string import Template

from build import Q, CORRECT, PICKS, STORY, PLAYERS
from themes_cde import tpage, ring, GAINS
from themes_d import COMMON, TEXTS, who_row, src_block

CSS = Template(COMMON + r"""
.bg{position:absolute;inset:0;background:$bg}
.tk{background:$tk_bg;color:$tk_fg} .tk b{color:$tk_dot}
.q{position:absolute;left:48px;right:370px;top:112px;font-family:'Archivo Black';font-size:60px;line-height:1.05;color:$q_fg;letter-spacing:-1px}
.q .no{color:$q_no;margin-right:18px}
.pick{position:absolute;left:48px;top:330px;display:flex;align-items:center;gap:14px;font-family:'Archivo Black';font-size:28px;color:$pick_fg;text-transform:uppercase;letter-spacing:1px}
.clock{position:absolute;right:48px;top:110px;width:280px;height:262px;background:$clk_bg;color:$clk_fg;display:flex;flex-direction:column;align-items:center;justify-content:center}
.clock .n{font-family:'Archivo Black';font-size:160px;line-height:.9;letter-spacing:-6px}
.clock .l{font-family:'Archivo Black';font-size:22px;letter-spacing:4px}
.clock .bar{position:absolute;left:0;bottom:0;height:18px;width:62%;background:$clk_bar}
.grid{position:absolute;left:48px;right:48px;top:410px;bottom:48px;display:grid;grid-template-columns:1fr 1fr;gap:20px}
.blk{position:relative;display:flex;align-items:flex-end;padding:0 36px 32px;font-family:'Archivo Black';font-size:60px;letter-spacing:-.5px}
.blk .sm{position:absolute;left:36px;top:26px;font-size:36px;letter-spacing:0;padding:2px 12px;border:4px solid currentColor}
.k0{background:$t0;color:$t0f} .k1{background:$t1;color:$t1f} .k2{background:$t2;color:$t2f} .k3{background:$t3;color:$t3f}
/* reveal */
.rq{position:absolute;left:48px;width:1150px;top:110px;font-family:'Archivo Black';font-size:38px;line-height:1.1;color:$q_fg}
.rgrid{position:absolute;left:48px;width:1190px;top:262px;bottom:48px;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:1.55fr 1fr;gap:18px}
.blk.win{grid-column:1 / span 3;font-size:70px;background:$win_bg;color:$win_fg}
.blk.out{background:transparent;border:5px solid $out_bd;color:$out_fg;font-size:34px;padding:0 20px 22px;white-space:nowrap}
.blk.out .sm{left:20px;top:18px;font-size:24px;border-width:3px}
.blk .c{position:absolute;right:30px;top:24px;display:flex;align-items:center;gap:10px;font-size:40px}
.blk.out .c{right:18px;top:16px;font-size:30px}
.stamp{font-size:24px;letter-spacing:3px;background:$stamp_bg;color:$stamp_fg;padding:6px 14px;margin-right:8px}
.story{position:absolute;right:48px;top:110px;width:600px;height:610px;background:$st_bg;color:$st_fg;padding:40px 42px}
.story .k{font-family:'Archivo Black';font-size:26px;letter-spacing:3px;background:$st_k_bg;color:$st_k_fg;display:inline-block;padding:6px 16px}
.story p{font-family:'Archivo Black';font-size:42px;line-height:1.16;margin-top:24px}
.story .src{position:absolute;left:42px;right:42px;bottom:32px;border-top:4px solid currentColor;padding-top:14px;font-weight:900;font-size:22px;display:flex;flex-direction:column;gap:8px}
.story .src .w{display:flex;align-items:center;gap:10px;font-family:'Archivo Black';font-size:25px}
.pts{position:absolute;right:48px;width:600px;top:742px;bottom:48px;display:flex;flex-direction:column;justify-content:space-between}
.pr{display:flex;align-items:center;gap:18px;border-bottom:3px solid $pr_line;padding-bottom:8px;color:$pr_fg}
.pr .nm{font-family:'Archivo Black';font-size:34px;flex:1} .pr .tm{font-weight:900;font-size:20px;opacity:.75}
.pr .g{font-family:'Archivo Black';font-size:50px;color:$gain;width:160px;text-align:right} .pr .g.z{color:$gain_z}
""")

INK = "#0d0a1a"
PALETTES = {
    "d4": dict(
        bg="hsl(228 92% 52%)", tk_bg=INK, tk_fg="#fff", tk_dot="hsl(326 100% 70%)",
        q_fg="#fff", q_no="hsl(42 100% 55%)", pick_fg="hsl(228 100% 88%)",
        clk_bg="hsl(326 100% 64%)", clk_fg=INK, clk_bar=INK,
        t0="hsl(8 96% 60%)", t0f=INK, t1="hsl(42 100% 55%)", t1f=INK, t2="hsl(262 90% 80%)", t2f=INK, t3="#fff", t3f=INK,
        win_bg=INK, win_fg="#fff", out_bd="hsl(228 100% 72%)", out_fg="hsl(228 100% 88%)",
        stamp_bg="hsl(42 100% 55%)", stamp_fg=INK,
        st_bg="hsl(8 96% 60%)", st_fg=INK, st_k_bg=INK, st_k_fg="hsl(8 96% 66%)",
        pr_line="hsl(228 100% 68%)", pr_fg="#fff", gain="hsl(42 100% 58%)", gain_z="hsl(228 60% 75%)",
        ring_q="#fff", ring_win="#fff", ring_out="hsl(228 100% 80%)", ring_pr="#fff", who="#fff",
    ),
    "d5": dict(
        bg="hsl(14 95% 57%)", tk_bg="hsl(290 65% 16%)", tk_fg="hsl(36 100% 70%)", tk_dot="hsl(330 100% 70%)",
        q_fg="hsl(290 65% 14%)", q_no="#fff", pick_fg="hsl(290 65% 16%)",
        clk_bg="hsl(290 65% 16%)", clk_fg="hsl(42 100% 60%)", clk_bar="hsl(330 100% 62%)",
        t0="hsl(42 100% 58%)", t0f="hsl(290 65% 14%)", t1="hsl(330 100% 70%)", t1f="hsl(290 65% 14%)",
        t2="hsl(290 60% 32%)", t2f="#fff", t3="hsl(22 100% 78%)", t3f="hsl(290 65% 14%)",
        win_bg="hsl(290 65% 16%)", win_fg="hsl(42 100% 62%)", out_bd="hsl(14 75% 40%)", out_fg="hsl(14 70% 28%)",
        stamp_bg="hsl(42 100% 58%)", stamp_fg="hsl(290 65% 14%)",
        st_bg="hsl(42 100% 58%)", st_fg="hsl(290 65% 14%)", st_k_bg="hsl(290 65% 16%)", st_k_fg="hsl(42 100% 62%)",
        pr_line="hsl(14 75% 44%)", pr_fg="hsl(290 65% 14%)", gain="hsl(290 65% 14%)", gain_z="hsl(14 60% 36%)",
        ring_q="hsl(290 65% 16%)", ring_win="hsl(42 100% 62%)", ring_out="hsl(14 75% 40%)", ring_pr="hsl(290 65% 16%)",
        who="hsl(36 100% 80%)",
    ),
}
NAMES = {"d4": "D4 D colors + D2 layout", "d5": "D5 Sunset colors + D2 layout"}


def _question(key):
    p = PALETTES[key]
    blks = "".join(f'<div class="blk k{i}"><div class="sm">0{i+1}</div>{t}</div>' for i, t in enumerate(TEXTS))
    body = f"""<div class="bg"></div>
<div class="tk"><span>AI TRIVIA NIGHT</span><b>&#9679;</b><span>THE OFFICE</span><span class="who">{who_row(p['who'])}</span></div>
<div class="q"><span class="no">Q3.</span>{Q}</div>
<div class="pick">{ring('pat',46,p['ring_q'])}Pat's pick &middot; question 3 of 10</div>
<div class="clock"><div class="n">12</div><div class="l">SECONDS</div><div class="bar"></div></div>
<div class="grid">{blks}</div>"""
    return tpage(f"{NAMES[key]} - Question", body, CSS.substitute(p))


def _reveal(key):
    p = PALETTES[key]
    order = [CORRECT] + [i for i in range(4) if i != CORRECT]
    blks = []
    for i in order:
        pk = PICKS[i]
        win = i == CORRECT
        avs = "".join(ring(x, 56 if win else 44, p["ring_win"] if win else p["ring_out"]) for x in pk)
        cnt = f"{avs}{len(pk)}"
        if win:
            blks.append(f'<div class="blk win"><div class="sm">0{i+1}</div><div class="c"><span class="stamp">CORRECT</span>{cnt}</div>{TEXTS[i]}</div>')
        else:
            blks.append(f'<div class="blk out"><div class="sm">0{i+1}</div><div class="c">{cnt}</div>{TEXTS[i]}</div>')
    pts = "".join(f'<div class="pr">{ring(x,56,p["ring_pr"])}<div class="nm">{PLAYERS[x][0]}</div><div class="tm">{tm}</div>'
                  f'<div class="g {"z" if g=="+0" else ""}">{g}</div></div>' for x, g, tm in GAINS)
    body = f"""<div class="bg"></div>
<div class="tk"><span>AI TRIVIA NIGHT</span><b>&#9679;</b><span>QUESTION 3 OF 10</span><b>&#9679;</b><span>THE OFFICE</span></div>
<div class="rq">{Q}</div>
<div class="rgrid">{''.join(blks)}</div>
<div class="story"><div class="k">THE STORY BEHIND IT</div><p>{STORY}</p>{src_block()}</div>
<div class="pts">{pts}</div>"""
    return tpage(f"{NAMES[key]} - Reveal", body, CSS.substitute(p))


D45_SCREENS = [
    ("13d4-host-question-dcolors", "Host TV", "D4 question", lambda: _question("d4"), "tv"),
    ("14d4-host-reveal-dcolors", "Host TV", "D4 reveal", lambda: _reveal("d4"), "tv"),
    ("13d5-host-question-sunset-grid", "Host TV", "D5 question", lambda: _question("d5"), "tv"),
    ("14d5-host-reveal-sunset-grid", "Host TV", "D5 reveal", lambda: _reveal("d5"), "tv"),
]


# ---------------------------------------------------------------- D4 textures (a: rays + glow, b: sunburst + halftone, c: mix)
TEX = {
    "a": ('<div class="glow"></div><div class="rays"></div>', r"""
.glow{position:absolute;inset:0;background:
  radial-gradient(900px 700px at 4% 108%, hsl(326 100% 64% / .42), transparent 62%),
  radial-gradient(900px 640px at 100% -8%, hsl(195 100% 70% / .38), transparent 62%),
  radial-gradient(1100px 800px at 55% 45%, hsl(232 100% 62% / .5), transparent 70%)}
.rays{position:absolute;inset:-40%;background:repeating-conic-gradient(from 0deg at 50% 50%, hsl(0 0% 100% / .06) 0 6deg, transparent 6deg 18deg);animation:spin 120s linear infinite}
"""),
    "b": ('<div class="burst"></div><div class="dots"></div>', r"""
.burst{position:absolute;inset:0;background:
  radial-gradient(circle at 50% 125%, hsl(326 100% 64% / .35) 0, transparent 50%),
  repeating-conic-gradient(from 0deg at 50% 118%, hsl(228 92% 55%) 0 7deg, hsl(228 92% 47%) 7deg 14deg)}
.dots{position:absolute;inset:0;background-image:radial-gradient(hsl(260 50% 10% / .16) 3px, transparent 3.5px);background-size:26px 26px;
  -webkit-mask-image:radial-gradient(ellipse 70% 80% at 50% 55%, transparent 30%, #000 85%);mask-image:radial-gradient(ellipse 70% 80% at 50% 55%, transparent 30%, #000 85%)}
"""),
    "c": ('<div class="burst"></div><div class="glow"></div><div class="dots"></div>', r"""
.burst{position:absolute;inset:0;background:repeating-conic-gradient(from 0deg at 50% 118%, hsl(228 92% 54%) 0 7deg, hsl(228 92% 49%) 7deg 14deg)}
.glow{position:absolute;inset:0;background:
  radial-gradient(900px 700px at 4% 108%, hsl(326 100% 64% / .4), transparent 62%),
  radial-gradient(900px 640px at 100% -8%, hsl(195 100% 70% / .35), transparent 62%)}
.dots{position:absolute;inset:0;background-image:radial-gradient(hsl(0 0% 100% / .14) 2.5px, transparent 3px);background-size:24px 24px;
  -webkit-mask-image:linear-gradient(135deg,#000 0,transparent 35%,transparent 65%,#000 100%);mask-image:linear-gradient(135deg,#000 0,transparent 35%,transparent 65%,#000 100%)}
"""),
}
TEX_A_HTML, TEX_A_CSS = TEX["a"]
TEX["c"] = (TEX_A_HTML + '<div class="grid-dots"></div>', TEX_A_CSS + r"""
.grid-dots{position:absolute;inset:0;background-image:radial-gradient(hsl(0 0% 100% / .2) 3px, transparent 3.6px);background-size:26px 26px}
""")
TEX["d"] = (TEX_A_HTML + "{SPECKS}", TEX_A_CSS + r"""
.specks{position:absolute;inset:0}
.specks i{position:absolute;display:block}
""")
TEX_NAMES = {"a": "D4a rays + glow", "b": "D4b sunburst + halftone", "c": "D4c rays, glow + dot grid", "d": "D4d rays, glow + confetti"}

# text areas to keep clear of confetti, per screen (x1, y1, x2, y2)
KEEP_CLEAR = {
    "q": [(30, 80, 1440, 236), (30, 225, 700, 305), (20, 310, 720, 380), (62, 424, 1858, 1018), (1606, 124, 1858, 358)],
    "r": [(30, 90, 1220, 205), (1250, 725, 1890, 1045), (62, 276, 1224, 1018), (1286, 124, 1858, 706)],
}


def specks_html(screen, seed=21):
    import random
    rnd = random.Random(seed)
    cols = ["hsl(326 100% 70%)", "hsl(42 100% 58%)", "hsl(8 96% 62%)", "hsl(262 90% 82%)", "#fff"]
    out = []
    tries = 0
    while len(out) < 75 and tries < 20000:
        tries += 1
        x, y = rnd.uniform(0, 1900), rnd.uniform(80, 1070)
        if any(x1 - 14 <= x <= x2 + 14 and y1 - 14 <= y <= y2 + 14 for x1, y1, x2, y2 in KEEP_CLEAR[screen]):
            continue
        c = rnd.choice(cols)
        rot = rnd.uniform(0, 180)
        k = rnd.random()
        sz = rnd.uniform(13, 24)
        if k < 0.4:
            st = f"width:{sz:.0f}px;height:{sz*0.42:.0f}px;background:{c};border-radius:2px"
        elif k < 0.65:
            st = f"width:{sz*0.6:.0f}px;height:{sz*0.6:.0f}px;background:{c};border-radius:50%"
        elif k < 0.8:
            st = f"width:{sz*0.6:.0f}px;height:{sz*0.6:.0f}px;background:{c}"
        else:
            out.append(f'<i style="left:{x:.0f}px;top:{y:.0f}px;transform:rotate({rot:.0f}deg)">'
                       f'<svg width="30" height="14" viewBox="0 0 30 14"><path d="M2 7 Q 6 1 10 7 T 18 7 T 26 7" fill="none" stroke="{c}" stroke-width="3.5" stroke-linecap="round"/></svg></i>')
            continue
        out.append(f'<i style="left:{x:.0f}px;top:{y:.0f}px;{st};transform:rotate({rot:.0f}deg)"></i>')
    return '<div class="specks">' + "".join(out) + "</div>"


def _textured(fn, v):
    html, css = TEX[v]
    html = html.replace("{SPECKS}", specks_html("q" if fn is _question else "r"))
    out = fn("d4").replace('<div class="bg"></div>', '<div class="bg"></div>' + html, 1)
    out = out.replace("</style>", css + ".blk.out{background:hsl(228 92% 45% / .72)}</style>", 1)
    return out.replace("<title>D4 D colors + D2 layout", f"<title>{TEX_NAMES[v]}", 1)


for _v in "abcd":
    D45_SCREENS += [
        (f"15d4{_v}-host-question-texture", "Host TV", f"D4{_v} question", (lambda v=_v: _textured(_question, v)), "tv"),
        (f"16d4{_v}-host-reveal-texture", "Host TV", f"D4{_v} reveal", (lambda v=_v: _textured(_reveal, v)), "tv"),
    ]
