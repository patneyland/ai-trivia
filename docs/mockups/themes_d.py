"""Variations D1, D2, D3 on theme D (Late Edition). Imported by build.py."""
from build import Q, OPTIONS, CORRECT, PICKS, STORY, SOURCE, PLAYERS, avatar
from themes_cde import tpage, ring, GAINS

INK = "#0d0a1a"
TEXTS = [t for _, _, t in OPTIONS]


def who_row(color, size=50, border=INK):
    return "".join(ring(p, size, color, ticked=p in ("pat", "kelly")) for p in ("pat", "lauren", "kelly")).replace(
        "box-shadow:0 0 0 4px var(--night)", f"box-shadow:0 0 0 3px {border}")


def src_block(cls="src"):
    return (f'<div class="{cls}"><div class="w">{avatar("pat",40,extra_style="box-shadow:none")}Pat\'s pick: The Office</div>'
            f'<div>Source: {SOURCE}</div></div>')


def gains_rows(cls, ring_color):
    return "".join(f'<div class="{cls}">{ring(p,56,ring_color)}<div class="nm">{PLAYERS[p][0]}</div><div class="tm">{tm}</div>'
                   f'<div class="g {"z" if g=="+0" else ""}">{g}</div></div>' for p, g, tm in GAINS)


COMMON = r"""
.tk{position:absolute;left:0;right:0;top:0;height:76px;display:flex;align-items:center;gap:34px;padding:0 48px;font-family:'Archivo Black';font-size:28px;letter-spacing:2px;white-space:nowrap}
.tk .who{margin-left:auto;display:flex;gap:14px;align-items:center}
.tk .who .av .tick{box-shadow:none}
"""

# ================================================================ D1 Sunset: warm palette, story block on the left
D1_CSS = COMMON + r"""
.bg{position:absolute;inset:0;background:hsl(14 95% 57%)}
.tk{background:hsl(290 65% 16%);color:hsl(36 100% 70%)} .tk b{color:hsl(330 100% 70%)}
.kick{position:absolute;left:48px;top:108px;display:flex;align-items:center;gap:20px}
.kick .no{font-family:'Archivo Black';font-size:150px;line-height:.8;color:hsl(290 65% 16%);letter-spacing:-6px}
.kick .a{display:flex;align-items:center;gap:12px;font-family:'Archivo Black';font-size:30px;color:hsl(290 65% 16%);text-transform:uppercase}
.kick .b{font-family:'Archivo Black';font-size:26px;color:hsl(36 100% 88%);text-transform:uppercase;margin-top:6px}
.q{position:absolute;left:48px;right:310px;top:320px;font-family:'Archivo Black';font-size:56px;line-height:1.04;color:hsl(290 65% 14%);letter-spacing:-1px}
.clock{position:absolute;right:0;top:76px;width:300px;height:440px;background:hsl(290 65% 16%);display:flex;flex-direction:column;align-items:center;justify-content:center;color:hsl(42 100% 60%)}
.clock .n{font-family:'Archivo Black';font-size:190px;line-height:.9;letter-spacing:-8px}
.clock .l{font-family:'Archivo Black';font-size:26px;letter-spacing:4px;color:hsl(330 100% 75%)}
.clock .bar{position:absolute;left:0;bottom:0;height:22px;width:62%;background:hsl(330 100% 62%)}
.bands{position:absolute;left:0;right:0;bottom:0;height:564px;display:grid;grid-template-rows:repeat(4,1fr)}
.band{display:flex;align-items:center;gap:36px;padding:0 48px;font-family:'Archivo Black';font-size:54px;color:hsl(290 65% 14%)}
.band .num{font-size:84px;width:150px;letter-spacing:-4px;line-height:1}
.s0{background:hsl(42 100% 58%)} .s1{background:hsl(330 100% 70%)} .s2{background:hsl(290 60% 32%);color:#fff} .s3{background:hsl(22 100% 78%)}
/* reveal */
.story{position:absolute;left:0;top:76px;width:720px;bottom:0;background:hsl(290 65% 16%);color:#fff;padding:46px 50px}
.story .k{font-family:'Archivo Black';font-size:28px;letter-spacing:3px;background:hsl(42 100% 58%);color:hsl(290 65% 14%);display:inline-block;padding:6px 16px}
.story p{font-family:'Archivo Black';font-size:44px;line-height:1.16;margin-top:26px;color:hsl(36 100% 88%)}
.story .src{margin-top:30px;border-top:4px solid hsl(330 100% 70%);padding-top:16px;font-weight:900;font-size:24px;color:hsl(330 100% 82%);display:flex;flex-direction:column;gap:8px}
.story .src .w{display:flex;align-items:center;gap:10px;font-family:'Archivo Black';font-size:26px;color:#fff}
.pts{position:absolute;left:50px;right:50px;bottom:40px;display:flex;flex-direction:column;gap:10px}
.pr{display:flex;align-items:center;gap:18px;background:hsl(290 50% 24%);padding:8px 20px 8px 10px}
.pr .nm{font-family:'Archivo Black';font-size:32px;flex:1} .pr .tm{font-weight:900;font-size:20px;color:hsl(36 60% 75%)}
.pr .g{font-family:'Archivo Black';font-size:44px;color:hsl(42 100% 60%);width:140px;text-align:right} .pr .g.z{color:hsl(290 25% 55%)}
.rq{position:absolute;left:768px;right:48px;top:108px;font-family:'Archivo Black';font-size:40px;line-height:1.1;color:hsl(290 65% 14%)}
.rb{position:absolute;left:720px;right:0;top:262px;bottom:0;display:grid;grid-template-rows:1.5fr 1fr 1fr 1fr}
.r{display:flex;align-items:center;gap:28px;padding:0 44px 0 48px;font-family:'Archivo Black';font-size:44px;color:hsl(14 60% 30%);border-top:4px solid hsl(14 90% 68%)}
.r .num{font-size:64px;width:110px;letter-spacing:-3px} .r .t{flex:1;white-space:nowrap} .r .c{display:flex;align-items:center;gap:12px;font-size:48px}
.r.win{background:hsl(42 100% 58%);color:hsl(290 65% 14%);font-size:52px;border-top:none}
.r.win .num{font-size:90px;color:hsl(330 90% 45%)}
.stamp{font-size:22px;letter-spacing:3px;background:hsl(290 65% 16%);color:hsl(42 100% 62%);padding:6px 14px;margin-right:14px}
"""


def question_d1():
    bands = "".join(f'<div class="band s{i}"><div class="num">0{i+1}</div>{t}</div>' for i, t in enumerate(TEXTS))
    body = f"""<div class="bg"></div>
<div class="tk"><span>AI TRIVIA NIGHT</span><b>&#9679;</b><span>QUESTION 3 OF 10</span><b>&#9679;</b><span>THE OFFICE</span><span class="who">{who_row('hsl(36 100% 80%)')}</span></div>
<div class="kick"><div class="no">Q3</div><div><div class="a">{ring('pat',50,'#fff')}Pat's pick</div><div class="b">From: The Office</div></div></div>
<div class="q">{Q}</div>
<div class="clock"><div class="n">12</div><div class="l">SECONDS</div><div class="bar"></div></div>
<div class="bands">{bands}</div>"""
    return tpage("D1 Sunset - Question", body, D1_CSS)


def reveal_d1():
    rows = []
    for i, t in enumerate(TEXTS):
        pk = PICKS[i]
        avs = "".join(ring(p, 56, "hsl(290 65% 16%)" if i == CORRECT else "hsl(14 90% 68%)") for p in pk)
        if i == CORRECT:
            rows.append(f'<div class="r win"><div class="num">0{i+1}</div><div class="t">{t}</div><div class="c"><span class="stamp">CORRECT</span>{avs}{len(pk)}</div></div>')
        else:
            rows.append(f'<div class="r"><div class="num">0{i+1}</div><div class="t">{t}</div><div class="c">{avs}{len(pk)}</div></div>')
    body = f"""<div class="bg"></div>
<div class="tk"><span>AI TRIVIA NIGHT</span><b>&#9679;</b><span>QUESTION 3 OF 10</span><b>&#9679;</b><span>THE OFFICE</span></div>
<div class="story"><div class="k">THE STORY BEHIND IT</div><p>{STORY}</p>{src_block()}
<div class="pts">{gains_rows('pr','hsl(36 100% 80%)')}</div></div>
<div class="rq">{Q}</div>
<div class="rb">{''.join(rows)}</div>"""
    return tpage("D1 Sunset - Reveal", body, D1_CSS)


# ================================================================ D2 Night Edition: black base, 2x2 block grid, oversized numerals
D2_CSS = COMMON + r"""
.bg{position:absolute;inset:0;background:#0d0a1a}
.tk{background:hsl(55 100% 58%);color:#0d0a1a} .tk b{color:hsl(330 100% 50%)}
.q{position:absolute;left:48px;right:360px;top:112px;font-family:'Archivo Black';font-size:60px;line-height:1.05;color:#fff;letter-spacing:-1px}
.q .no{color:hsl(330 100% 64%);margin-right:18px}
.pick{position:absolute;left:48px;top:330px;display:flex;align-items:center;gap:14px;font-family:'Archivo Black';font-size:28px;color:hsl(185 100% 60%);text-transform:uppercase;letter-spacing:1px}
.clock{position:absolute;right:48px;top:110px;width:270px;height:262px;background:hsl(185 100% 50%);color:#0d0a1a;display:flex;flex-direction:column;align-items:center;justify-content:center;position:absolute}
.clock .n{font-family:'Archivo Black';font-size:160px;line-height:.9;letter-spacing:-6px}
.clock .l{font-family:'Archivo Black';font-size:22px;letter-spacing:4px}
.clock .bar{position:absolute;left:0;bottom:0;height:18px;width:62%;background:#0d0a1a}
.grid{position:absolute;left:48px;right:48px;top:410px;bottom:48px;display:grid;grid-template-columns:1fr 1fr;gap:20px}
.blk{position:relative;overflow:hidden;display:flex;align-items:flex-end;padding:0 36px 30px;font-family:'Archivo Black';font-size:56px;color:#0d0a1a;letter-spacing:-.5px}
.blk .big{position:absolute;right:-10px;top:-64px;font-size:300px;line-height:1;letter-spacing:-14px;color:rgb(13 10 26 / .16)}
.blk .sm{position:absolute;left:36px;top:24px;font-size:34px;letter-spacing:0}
.k0{background:hsl(185 100% 50%)} .k1{background:hsl(330 100% 64%)} .k2{background:hsl(55 100% 58%)} .k3{background:#fff}
/* reveal */
.rq{position:absolute;left:48px;width:1100px;top:110px;font-family:'Archivo Black';font-size:38px;line-height:1.1;color:#fff}
.rgrid{position:absolute;left:48px;width:1130px;top:262px;bottom:48px;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:1.5fr 1fr;gap:20px}
.blk.out{background:transparent;border:5px solid hsl(260 20% 32%);color:hsl(260 20% 52%)}
.blk.out .big{color:rgb(255 255 255 / .05)}
.blk.win{grid-column:1 / span 3;font-size:64px}
.blk .c{position:absolute;right:30px;top:24px;display:flex;align-items:center;gap:10px;font-size:40px}
.stamp{font-size:22px;letter-spacing:3px;background:#0d0a1a;color:hsl(185 100% 60%);padding:6px 14px;margin-right:8px}
.story{position:absolute;right:48px;top:110px;width:660px;height:600px;background:hsl(330 100% 64%);color:#0d0a1a;padding:40px 44px}
.story .k{font-family:'Archivo Black';font-size:26px;letter-spacing:3px;background:#0d0a1a;color:hsl(330 100% 70%);display:inline-block;padding:6px 16px}
.story p{font-family:'Archivo Black';font-size:42px;line-height:1.16;margin-top:24px}
.story .src{position:absolute;left:44px;right:44px;bottom:32px;border-top:4px solid #0d0a1a;padding-top:14px;font-weight:900;font-size:23px;display:flex;flex-direction:column;gap:8px}
.story .src .w{display:flex;align-items:center;gap:10px;font-family:'Archivo Black';font-size:25px}
.pts{position:absolute;right:48px;width:660px;top:730px;bottom:48px;display:flex;flex-direction:column;justify-content:space-between}
.pr{display:flex;align-items:center;gap:18px;border-bottom:3px solid hsl(260 20% 26%);padding-bottom:8px;color:#fff}
.pr .nm{font-family:'Archivo Black';font-size:34px;flex:1} .pr .tm{font-weight:900;font-size:20px;color:hsl(260 20% 65%)}
.pr .g{font-family:'Archivo Black';font-size:50px;color:hsl(55 100% 60%);width:160px;text-align:right} .pr .g.z{color:hsl(260 20% 40%)}
"""


def question_d2():
    blks = "".join(f'<div class="blk k{i}"><div class="big">0{i+1}</div><div class="sm">0{i+1}</div>{t}</div>' for i, t in enumerate(TEXTS))
    body = f"""<div class="bg"></div>
<div class="tk"><span>AI TRIVIA NIGHT</span><b>&#9679;</b><span>THE OFFICE</span><span class="who">{who_row('#0d0a1a')}</span></div>
<div class="q"><span class="no">Q3.</span>{Q}</div>
<div class="pick">{ring('pat',46,'hsl(185 100% 60%)')}Pat's pick &middot; question 3 of 10</div>
<div class="clock"><div class="n">12</div><div class="l">SECONDS</div><div class="bar"></div></div>
<div class="grid">{blks}</div>"""
    return tpage("D2 Night Edition - Question", body, D2_CSS)


def reveal_d2():
    order = [CORRECT] + [i for i in range(4) if i != CORRECT]
    blks = []
    for i in order:
        pk = PICKS[i]
        t = TEXTS[i]
        avs = "".join(ring(p, 56, "#0d0a1a" if i == CORRECT else "hsl(260 20% 40%)") for p in pk)
        if i == CORRECT:
            blks.append(f'<div class="blk k{i} win"><div class="big">0{i+1}</div><div class="sm">0{i+1}</div>'
                        f'<div class="c"><span class="stamp">CORRECT</span>{avs}{len(pk)}</div>{t}</div>')
        else:
            blks.append(f'<div class="blk out" style="font-size:34px;padding:0 24px 24px"><div class="big" style="font-size:200px;top:-30px">0{i+1}</div><div class="sm" style="font-size:28px">0{i+1}</div>'
                        f'<div class="c" style="font-size:34px">{avs}{len(pk)}</div>{t}</div>')
    body = f"""<div class="bg"></div>
<div class="tk"><span>AI TRIVIA NIGHT</span><b>&#9679;</b><span>QUESTION 3 OF 10</span><b>&#9679;</b><span>THE OFFICE</span></div>
<div class="rq">{Q}</div>
<div class="rgrid">{''.join(blks)}</div>
<div class="story"><div class="k">THE STORY BEHIND IT</div><p>{STORY}</p>{src_block()}</div>
<div class="pts">{gains_rows('pr','#fff')}</div>"""
    return tpage("D2 Night Edition - Reveal", body, D2_CSS)


# ================================================================ D3 Poster: Anton condensed type, split screen
D3_CSS = COMMON + r"""
.bg{position:absolute;inset:0;background:hsl(326 100% 64%)}
.tk{background:#0d0a1a;color:#fff;font-family:Anton;font-size:32px;letter-spacing:3px} .tk b{color:hsl(48 100% 55%)}
.left{position:absolute;left:0;top:76px;bottom:0;width:1000px;padding:44px 56px}
.pk{display:flex;align-items:center;gap:14px;font-family:Anton;font-size:36px;letter-spacing:2px;color:#0d0a1a;text-transform:uppercase}
.q{font-family:Anton;font-size:104px;line-height:1.0;color:#0d0a1a;text-transform:uppercase;margin-top:26px;letter-spacing:.5px}
.time{position:absolute;left:56px;bottom:36px;display:flex;align-items:flex-end;gap:16px;font-family:Anton;color:#fff}
.time .n{font-size:150px;line-height:.85}
.time .l{font-size:32px;letter-spacing:3px;padding-bottom:12px;color:#0d0a1a}
.time .bar{width:520px;height:24px;background:rgb(13 10 26 / .2);margin-bottom:18px;margin-left:20px}
.time .bar i{display:block;height:100%;width:62%;background:#0d0a1a}
.right{position:absolute;right:0;top:76px;bottom:0;width:920px;display:grid;grid-template-rows:repeat(4,1fr)}
.bd{position:relative;overflow:hidden;display:flex;align-items:center;padding:0 40px 0 260px;font-family:Anton;font-size:68px;text-transform:uppercase;letter-spacing:1px;line-height:1}
.bd .num{position:absolute;left:-12px;top:50%;transform:translateY(-50%);font-size:250px;line-height:1;letter-spacing:-6px;opacity:.9}
.p0{background:hsl(228 92% 52%);color:#fff} .p0 .num{color:hsl(228 100% 70%)}
.p1{background:#0d0a1a;color:#fff} .p1 .num{color:hsl(326 100% 64%)}
.p2{background:hsl(48 100% 55%);color:#0d0a1a} .p2 .num{color:hsl(36 100% 42%)}
.p3{background:#fff;color:#0d0a1a} .p3 .num{color:hsl(228 92% 52%)}
/* reveal */
.sk{display:inline-block;font-family:Anton;font-size:40px;letter-spacing:3px;background:#0d0a1a;color:hsl(48 100% 58%);padding:4px 18px}
.st{font-family:'Archivo Black';font-size:52px;line-height:1.17;color:#0d0a1a;margin-top:26px}
.src{margin-top:26px;border-top:5px solid #0d0a1a;padding-top:16px;font-weight:900;font-size:24px;color:#0d0a1a;display:flex;flex-direction:column;gap:8px}
.src .w{display:flex;align-items:center;gap:10px;font-family:Anton;font-size:30px;letter-spacing:1px}
.chips{position:absolute;left:56px;width:888px;bottom:40px;display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.ch{background:#0d0a1a;color:#fff;padding:14px 18px;display:flex;flex-direction:column;gap:2px}
.ch .h{display:flex;align-items:center;gap:12px;font-family:Anton;font-size:32px;letter-spacing:1px}
.ch .g{font-family:Anton;font-size:72px;line-height:1;color:hsl(48 100% 58%)} .ch .g.z{color:hsl(260 15% 45%)}
.ch .tm{font-weight:900;font-size:20px;color:hsl(260 15% 70%)}
.bd.out{background:hsl(326 70% 50%);color:hsl(326 100% 85%)} .bd.out .num{color:hsl(326 80% 58%)}
.bd.win{background:hsl(48 100% 55%);color:#0d0a1a;box-shadow:inset 0 0 0 10px #0d0a1a} .bd.win .num{color:hsl(36 100% 42%)}
.bd .c{position:absolute;right:30px;top:20px;display:flex;align-items:center;gap:8px;font-size:40px}
.bd .tag{position:absolute;left:260px;top:20px;font-size:28px;letter-spacing:3px;background:#0d0a1a;color:hsl(48 100% 58%);padding:2px 12px}
"""


def question_d3():
    bands = "".join(f'<div class="bd p{i}"><div class="num">0{i+1}</div>{t}</div>' for i, t in enumerate(TEXTS))
    body = f"""<div class="bg"></div>
<div class="tk"><span>AI TRIVIA NIGHT</span><b>&#9679;</b><span>QUESTION 3 OF 10</span><b>&#9679;</b><span>THE OFFICE</span><span class="who">{who_row('#fff')}</span></div>
<div class="left"><div class="pk">{ring('pat',50,'#0d0a1a')}Pat's pick &middot; The Office</div><div class="q">{Q}</div></div>
<div class="time"><div class="n">12</div><div class="l">SEC</div><div class="bar"><i></i></div></div>
<div class="right">{bands}</div>"""
    return tpage("D3 Poster - Question", body, D3_CSS)


def reveal_d3():
    bands = []
    for i, t in enumerate(TEXTS):
        pk = PICKS[i]
        avs = "".join(ring(p, 54, "#0d0a1a" if i == CORRECT else "hsl(326 100% 85%)") for p in pk)
        cnt = f'<div class="c">{avs}{len(pk) if pk else ""}</div>' if pk else ""
        if i == CORRECT:
            bands.append(f'<div class="bd win"><div class="num">0{i+1}</div><div class="tag">CORRECT</div>{cnt}{t}</div>')
        else:
            bands.append(f'<div class="bd out"><div class="num">0{i+1}</div>{cnt}{t}</div>')
    chips = "".join(f'<div class="ch"><div class="h">{ring(p,40,"#fff")}{PLAYERS[p][0].upper()}</div>'
                    f'<div class="g {"z" if g=="+0" else ""}">{g}</div><div class="tm">{tm}</div></div>' for p, g, tm in GAINS)
    body = f"""<div class="bg"></div>
<div class="tk"><span>AI TRIVIA NIGHT</span><b>&#9679;</b><span>QUESTION 3 OF 10</span><b>&#9679;</b><span>THE OFFICE</span></div>
<div class="left"><div class="sk">THE STORY BEHIND IT</div><div class="st">{STORY}</div>{src_block()}</div>
<div class="chips">{chips}</div>
<div class="right">{''.join(bands)}</div>"""
    return tpage("D3 Poster - Reveal", body, D3_CSS)


D_SCREENS = [
    ("11d1-host-question-sunset", "Host TV", "D1 Sunset: question", question_d1, "tv"),
    ("12d1-host-reveal-sunset", "Host TV", "D1 Sunset: reveal", reveal_d1, "tv"),
    ("11d2-host-question-night", "Host TV", "D2 Night Edition: question", question_d2, "tv"),
    ("12d2-host-reveal-night", "Host TV", "D2 Night Edition: reveal", reveal_d2, "tv"),
    ("11d3-host-question-poster", "Host TV", "D3 Poster: question", question_d3, "tv"),
    ("12d3-host-reveal-poster", "Host TV", "D3 Poster: reveal", reveal_d3, "tv"),
]
