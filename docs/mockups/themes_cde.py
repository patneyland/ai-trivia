"""Themes C, D, E (Question + Reveal) for the theme picker. Imported by build.py."""
from build import (Q, OPTIONS, CORRECT, PICKS, STORY, SOURCE, PLAYERS, avatar, page, tick)

EXTRA_FONTS = ('<link href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Anton'
               '&family=Press+Start+2P&display=swap" rel="stylesheet">')
LETTERS = "ABCD"
GAINS = [("pat", "+820", "1.9s"), ("lauren", "+640", "4.2s"), ("kelly", "+0", "6.0s")]


def tpage(title, body, css):
    return page(title, "tv", body, css).replace("</title>", "</title>" + EXTRA_FONTS, 1)


def ring(pid, size, color, ticked=False):
    return avatar(pid, size, ticked=ticked, extra_style=f"box-shadow:0 0 0 5px {color}")


# ================================================================ C. Showtime (retro game-show board)
C_CSS = r"""
.bgC{position:absolute;inset:0;background:
  radial-gradient(700px 900px at 50% -10%, hsl(38 100% 60% / .35), transparent 70%),
  radial-gradient(500px 800px at 12% -20%, hsl(30 100% 60% / .25), transparent 70%),
  radial-gradient(500px 800px at 88% -20%, hsl(30 100% 60% / .25), transparent 70%),
  radial-gradient(1400px 600px at 50% 120%, hsl(350 80% 30%), transparent 70%),
  hsl(346 65% 13%)}
.curtain{position:absolute;top:0;bottom:0;width:70px;background:repeating-linear-gradient(90deg,hsl(350 70% 26%) 0 18px,hsl(350 70% 18%) 18px 34px);box-shadow:inset -20px 0 40px rgb(0 0 0 / .5)}
.curtain.l{left:0} .curtain.r{right:0;transform:scaleX(-1)}
.bulb{position:absolute;width:16px;height:16px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#fff,hsl(45 100% 70%) 45%,hsl(36 100% 50%));box-shadow:0 0 14px 4px hsl(42 100% 60% / .75)}
.bulb.off{background:hsl(36 40% 35%);box-shadow:none}
.mq{position:absolute;border-radius:30px;background:linear-gradient(180deg,hsl(40 90% 62%),hsl(34 85% 42%));padding:26px}
.mq .in{width:100%;height:100%;border-radius:16px;background:radial-gradient(ellipse at 50% 0%,hsl(222 60% 26%),hsl(226 65% 13%));box-shadow:inset 0 6px 20px rgb(0 0 0 / .6);display:flex;align-items:center;justify-content:center;text-align:center;padding:0 24px}
.ctop{position:absolute;left:110px;right:110px;top:40px;display:flex;align-items:center;gap:22px}
.round{font-family:Fredoka;font-weight:700;font-size:40px;color:hsl(42 100% 62%);letter-spacing:4px;text-shadow:0 0 18px hsl(42 100% 55% / .6)}
.cpick{display:flex;align-items:center;gap:14px;font-family:Fredoka;font-weight:600;font-size:34px;color:hsl(40 100% 92%);background:rgb(0 0 0 / .3);border:3px solid hsl(40 80% 55%);border-radius:999px;padding:6px 26px 6px 8px}
.cwho{margin-left:auto;display:flex;gap:18px;align-items:center}
.cwho .av .tick{box-shadow:0 0 0 4px hsl(346 65% 13%)}
.ctimer{width:150px;height:150px;border-radius:50%;background:radial-gradient(circle,hsl(226 65% 16%) 58%,hsl(40 90% 55%) 59%,hsl(34 85% 40%) 70%);display:flex;align-items:center;justify-content:center;font-family:Fredoka;font-weight:700;font-size:78px;color:hsl(42 100% 64%);text-shadow:0 0 20px hsl(42 100% 55% / .7);margin-left:18px;position:relative}
.cq{font-family:Fredoka;font-weight:600;font-size:68px;line-height:1.12;color:hsl(40 100% 95%)}
.plaques{position:absolute;left:110px;right:110px;bottom:56px;display:grid;grid-template-columns:1fr 1fr;gap:30px 40px}
.plq{height:186px;border-radius:22px;background:linear-gradient(180deg,hsl(196 70% 30%),hsl(204 75% 18%));border:6px solid hsl(40 85% 55%);box-shadow:0 10px 0 hsl(30 70% 22%),inset 0 2px 0 hsl(190 70% 50%);display:flex;align-items:center;gap:28px;padding:0 34px 0 22px;font-family:Fredoka;font-weight:600;font-size:52px;color:hsl(40 100% 94%)}
.plq .let{width:118px;height:118px;border-radius:50%;flex:none;background:radial-gradient(circle at 40% 35%,hsl(45 100% 75%),hsl(38 95% 50%));color:hsl(346 65% 15%);font-family:Fredoka;font-weight:700;font-size:66px;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 5px hsl(30 70% 25%),0 0 24px hsl(42 100% 55% / .6)}
/* reveal */
.crows{position:absolute;left:110px;width:1060px;top:330px;display:flex;flex-direction:column;gap:20px}
.crow{height:128px;border-radius:20px;display:flex;align-items:center;gap:22px;padding:0 26px 0 16px;font-family:Fredoka;font-weight:600;font-size:46px;background:hsl(220 40% 14%);border:5px solid hsl(34 40% 32%);color:hsl(35 25% 60%)}
.crow .let{width:90px;height:90px;border-radius:50%;flex:none;background:hsl(34 30% 28%);color:hsl(35 25% 60%);font-weight:700;font-size:50px;display:flex;align-items:center;justify-content:center}
.crow .t{flex:1} .crow .n{display:flex;align-items:center;gap:12px;font-weight:700;font-size:50px}
.crow.win{height:164px;font-size:58px;background:linear-gradient(180deg,hsl(45 100% 68%),hsl(38 95% 50%));border-color:#fff;color:hsl(346 65% 14%);box-shadow:0 0 60px hsl(42 100% 55% / .8),0 10px 0 hsl(30 70% 25%)}
.crow.win .let{background:hsl(346 65% 16%);color:hsl(42 100% 64%);width:112px;height:112px;font-size:62px}
.cq2{position:absolute;left:110px;width:1060px;top:190px;font-family:Fredoka;font-weight:600;font-size:44px;line-height:1.15;color:hsl(40 70% 85%)}
.ticket{position:absolute;right:110px;top:190px;width:600px;background:hsl(12 92% 64%);color:hsl(346 60% 12%);border-radius:20px;padding:32px 38px 28px;box-shadow:0 12px 0 hsl(30 60% 20%)}
.ticket:before,.ticket:after{content:"";position:absolute;top:50%;width:40px;height:40px;border-radius:50%;background:hsl(346 60% 16%);transform:translateY(-50%)}
.ticket:before{left:-20px} .ticket:after{right:-20px}
.ticket .k{font-family:Fredoka;font-weight:700;font-size:28px;letter-spacing:3px;color:hsl(346 60% 14%);text-transform:uppercase;border-bottom:4px dashed hsl(346 50% 30% / .5);padding-bottom:12px}
.ticket p{font-weight:800;font-size:37px;line-height:1.3;margin-top:16px}
.ticket .src{margin-top:18px;font-weight:800;font-size:24px;color:hsl(346 50% 20%);display:flex;flex-direction:column;gap:8px}
.ticket .src .w{display:flex;align-items:center;gap:10px;color:hsl(346 60% 14%);font-size:27px}
.board{position:absolute;right:110px;width:600px;bottom:56px;display:flex;flex-direction:column;gap:14px}
.brd{display:flex;align-items:center;gap:18px;background:hsl(226 60% 13%);border:4px solid hsl(40 80% 50%);border-radius:18px;padding:10px 18px 10px 12px}
.brd .nm{font-family:Fredoka;font-weight:600;font-size:36px;flex:1;color:hsl(40 100% 92%)}
.brd .tm{font-size:22px;font-weight:800;color:hsl(40 40% 65%)}
.flip{display:flex;gap:4px}
.flip span{width:40px;height:58px;border-radius:7px;background:linear-gradient(180deg,hsl(0 0% 14%) 50%,hsl(0 0% 9%) 50%);color:hsl(42 100% 62%);font-family:Fredoka;font-weight:700;font-size:42px;display:flex;align-items:center;justify-content:center}
.flip.z span{color:hsl(40 20% 45%)}
.cnext{position:absolute;right:110px;top:46px;font-family:Fredoka;font-weight:700;font-size:32px;color:hsl(346 65% 14%);background:linear-gradient(180deg,hsl(45 100% 68%),hsl(38 95% 50%));border-radius:999px;padding:14px 34px;box-shadow:0 7px 0 hsl(30 70% 25%)}
"""


def bulbs_rect(x, y, w, h, step=46, off_every=0):
    out = []
    pts = []
    nx = int(w // step)
    ny = int(h // step)
    for i in range(nx + 1):
        pts.append((x + i * w / nx, y))
        pts.append((x + i * w / nx, y + h))
    for j in range(1, ny):
        pts.append((x, y + j * h / ny))
        pts.append((x + w, y + j * h / ny))
    for k, (px, py) in enumerate(pts):
        cls = "bulb off" if off_every and k % off_every == 0 else "bulb"
        out.append(f'<i class="{cls}" style="left:{px-8:.0f}px;top:{py-8:.0f}px"></i>')
    return "".join(out)


def c_frame():
    return '<div class="bgC"></div><div class="curtain l"></div><div class="curtain r"></div>'


def question_c():
    who = "".join(ring(p, 80, "hsl(40 85% 55%)", ticked=p in ("pat", "kelly")) for p in ("pat", "lauren", "kelly"))
    mx, my, mw, mh = 110, 210, 1700, 370
    plaques = "".join(f'<div class="plq"><div class="let">{LETTERS[i]}</div>{t}</div>' for i, (_, _, t) in enumerate(OPTIONS))
    body = f"""{c_frame()}
<div class="ctop"><div class="round">ROUND 3 OF 10</div>
<div class="cpick">{ring('pat',58,'hsl(40 100% 90%)')}Pat's pick &middot; The Office</div>
<div class="cwho">{who}</div><div class="ctimer">12</div></div>
<div class="mq" style="left:{mx}px;top:{my}px;width:{mw}px;height:{mh}px"><div class="in"><div class="cq">{Q}</div></div></div>
{bulbs_rect(mx+13, my+13, mw-26, mh-26, 48, off_every=7)}
<div class="plaques">{plaques}</div>"""
    return tpage("Theme C: Showtime - Question", body, C_CSS)


def reveal_c():
    rows = []
    for i, (_, _, t) in enumerate(OPTIONS):
        pk = PICKS[i]
        avs = "".join(ring(p, 58, "hsl(346 65% 14%)" if i == CORRECT else "hsl(34 40% 32%)") for p in pk)
        cls = "crow win" if i == CORRECT else "crow"
        mark = f'<span style="margin-left:8px">{tick(46).replace("#fff","hsl(346 65% 14%)")}</span>' if i == CORRECT else ""
        rows.append(f'<div class="{cls}"><div class="let">{LETTERS[i]}</div><div class="t">{t}</div><div class="n">{avs}{len(pk)}{mark}</div></div>')
    board = "".join(
        f'<div class="brd">{ring(p,58,"hsl(40 85% 55%)")}<div class="nm">{PLAYERS[p][0]}</div><div class="tm">{tm}</div>'
        f'<div class="flip {"z" if g=="+0" else ""}">' + "".join(f"<span>{ch}</span>" for ch in g.rjust(4)) + "</div></div>"
        for p, g, tm in GAINS)
    body = f"""{c_frame()}
<div class="ctop"><div class="round">ROUND 3 OF 10</div>
<div class="cpick">{ring('pat',58,'hsl(40 100% 90%)')}Pat's pick &middot; The Office</div></div>
<div class="cnext">Scores &rarr;</div>
<div class="cq2">{Q}</div>
<div class="crows">{''.join(rows)}</div>
<div class="ticket"><div class="k">&#9733; The story behind it</div><p>{STORY}</p>
<div class="src"><div class="w">{avatar('pat',42,extra_style='box-shadow:none')}Pat's pick: The Office</div><div>Source: {SOURCE}</div></div></div>
<div class="board">{board}</div>"""
    return tpage("Theme C: Showtime - Reveal", body, C_CSS)


# ================================================================ D. Late Edition (editorial color blocks)
D_CSS = r"""
.bgD{position:absolute;inset:0;background:hsl(228 92% 52%)}
.arch{font-family:'Archivo Black',Fredoka,sans-serif;font-weight:400}
.tickr{position:absolute;left:0;right:0;top:0;height:76px;background:#0d0a1a;display:flex;align-items:center;gap:34px;padding:0 48px;font-family:'Archivo Black';font-size:28px;letter-spacing:2px;color:#fff;white-space:nowrap;overflow:hidden}
.tickr b{color:hsl(326 100% 70%);font-weight:400} .tickr i{font-style:normal;color:hsl(42 100% 55%)}
.tickr .who{margin-left:auto;display:flex;gap:14px;align-items:center}
.tickr .who .av .tick{box-shadow:0 0 0 3px #0d0a1a}
.kicker{position:absolute;left:48px;top:112px;display:flex;align-items:center;gap:18px}
.kicker .no{font-family:'Archivo Black';font-size:150px;line-height:.8;color:hsl(42 100% 55%);letter-spacing:-6px}
.kicker .pk{display:flex;flex-direction:column;gap:6px}
.kicker .pk .a{display:flex;align-items:center;gap:12px;font-family:'Archivo Black';font-size:30px;color:#fff;text-transform:uppercase}
.kicker .pk .b{font-family:'Archivo Black';font-size:26px;color:hsl(228 100% 86%);text-transform:uppercase}
.dq{position:absolute;left:48px;right:300px;top:318px;font-family:'Archivo Black';font-size:58px;line-height:1.04;color:#fff;letter-spacing:-1px;text-transform:none}
.clock{position:absolute;right:0;top:76px;width:290px;height:440px;background:hsl(326 100% 64%);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#0d0a1a}
.clock .num{font-family:'Archivo Black';font-size:190px;line-height:.9;letter-spacing:-8px}
.clock .lab{font-family:'Archivo Black';font-size:26px;letter-spacing:4px}
.clock .bar{position:absolute;left:0;bottom:0;height:22px;width:62%;background:#0d0a1a}
.bands{position:absolute;left:0;right:0;bottom:0;height:564px;display:grid;grid-template-rows:repeat(4,1fr)}
.band{display:flex;align-items:center;gap:36px;padding:0 48px;font-family:'Archivo Black';font-size:54px;color:#0d0a1a;letter-spacing:-.5px}
.band .num{font-size:84px;width:150px;letter-spacing:-4px;line-height:1}
.b0{background:hsl(8 96% 60%)} .b1{background:hsl(42 100% 55%)} .b2{background:hsl(262 90% 80%)} .b3{background:#fff}
/* reveal */
.dq2{position:absolute;left:48px;width:1100px;top:112px;font-family:'Archivo Black';font-size:40px;line-height:1.1;color:#fff}
.rbands{position:absolute;left:0;width:1200px;bottom:0;top:262px;display:grid;grid-template-rows:1.5fr 1fr 1fr 1fr}
.rb{display:flex;align-items:center;gap:30px;padding:0 40px 0 48px;font-family:'Archivo Black';font-size:44px;color:hsl(228 100% 88%);border-top:4px solid hsl(228 100% 70%)}
.rb .num{font-size:64px;width:110px;letter-spacing:-3px}
.rb .t{flex:1;min-width:0} .rb .n{display:flex;align-items:center;gap:12px;font-size:48px}
.rb.win{background:#0d0a1a;color:#fff;font-size:50px;border-top:none}
.rb.win .num{color:hsl(141 71% 52%);font-size:90px}
.rb.win .stamp{font-size:24px;letter-spacing:3px;background:hsl(141 71% 48%);color:#0d0a1a;padding:6px 14px;margin-right:14px}
.story{position:absolute;right:0;top:76px;width:720px;height:640px;background:hsl(8 96% 60%);color:#0d0a1a;padding:44px 50px}
.story .k{font-family:'Archivo Black';font-size:28px;letter-spacing:3px;background:#0d0a1a;color:hsl(8 96% 66%);display:inline-block;padding:6px 16px}
.story p{font-family:'Archivo Black';font-size:45px;line-height:1.16;margin-top:26px;letter-spacing:-.5px}
.story .src{position:absolute;left:50px;right:50px;bottom:36px;border-top:4px solid #0d0a1a;padding-top:16px;font-weight:900;font-size:24px;display:flex;flex-direction:column;gap:8px}
.story .src .w{display:flex;align-items:center;gap:10px;font-family:'Archivo Black';font-size:26px}
.tab{position:absolute;right:0;bottom:0;width:720px;height:364px;background:hsl(42 100% 55%);color:#0d0a1a;padding:26px 50px;display:flex;flex-direction:column;justify-content:space-around}
.tr{display:flex;align-items:center;gap:20px;border-bottom:3px solid rgb(13 10 26 / .25);padding-bottom:10px}
.tr:last-child{border-bottom:none}
.tr .nm{font-family:'Archivo Black';font-size:38px;flex:1}
.tr .tm{font-weight:900;font-size:22px}
.tr .g{font-family:'Archivo Black';font-size:54px;width:170px;text-align:right;letter-spacing:-2px}
.tr .g.z{opacity:.4}
"""


def d_ticker(answered=None):
    who = ""
    if answered is not None:
        who = '<span class="who"><i>' + f"{len(answered)}/3 IN" + "</i>" + "".join(
            ring(p, 50, "#fff", ticked=p in answered) for p in ("pat", "lauren", "kelly")) + "</span>"
    return f'<div class="tickr"><span>AI TRIVIA NIGHT</span><b>&#9679;</b><span>QUESTION 3 OF 10</span><b>&#9679;</b><span>THE OFFICE</span>{who}</div>'


def question_d():
    bands = "".join(f'<div class="band b{i}"><div class="num">0{i+1}</div>{t}</div>' for i, (_, _, t) in enumerate(OPTIONS))
    body = f"""<div class="bgD"></div>{d_ticker(['pat','kelly'])}
<div class="kicker"><div class="no">Q3</div><div class="pk"><div class="a">{ring('pat',50,'#fff')}Pat's pick</div><div class="b">From: The Office</div></div></div>
<div class="dq">{Q}</div>
<div class="clock"><div class="num">12</div><div class="lab">SECONDS</div><div class="bar"></div></div>
<div class="bands">{bands}</div>"""
    return tpage("Theme D: Late Edition - Question", body, D_CSS)


def reveal_d():
    rows = []
    for i, (_, _, t) in enumerate(OPTIONS):
        pk = PICKS[i]
        avs = "".join(ring(p, 58 if i == CORRECT else 50, "#fff" if i == CORRECT else "hsl(228 100% 80%)") for p in pk)
        if i == CORRECT:
            rows.append(f'<div class="rb win"><div class="num">0{i+1}</div><div class="t" style="white-space:nowrap">{t}</div><div class="n"><span class="stamp">CORRECT</span>{avs}{len(pk)}</div></div>')
        else:
            rows.append(f'<div class="rb"><div class="num">0{i+1}</div><div class="t">{t}</div><div class="n">{avs}{len(pk)}</div></div>')
    tab = "".join(f'<div class="tr">{ring(p,58,"#0d0a1a")}<div class="nm">{PLAYERS[p][0]}</div><div class="tm">{tm}</div>'
                  f'<div class="g {"z" if g=="+0" else ""}">{g}</div></div>' for p, g, tm in GAINS)
    body = f"""<div class="bgD"></div>{d_ticker()}
<div class="dq2">{Q}</div>
<div class="rbands">{''.join(rows)}</div>
<div class="story"><div class="k">THE STORY BEHIND IT</div><p>{STORY}</p>
<div class="src"><div class="w">{avatar('pat',40,extra_style='box-shadow:none')}Pat's pick: The Office</div><div>Source: {SOURCE}</div></div></div>
<div class="tab">{tab}</div>"""
    return tpage("Theme D: Late Edition - Reveal", body, D_CSS)


# ================================================================ E. Arcade (neon cabinet)
E_CSS = r"""
.bgE{position:absolute;inset:0;background:radial-gradient(1200px 500px at 50% 100%, hsl(290 90% 30% / .7), transparent 70%),linear-gradient(180deg,#07031a,#12052e 60%,#1d0638)}
.floor{position:absolute;left:-20%;right:-20%;bottom:-40px;height:420px;background:
  repeating-linear-gradient(90deg,hsl(310 100% 60% / .55) 0 3px,transparent 3px 120px),
  repeating-linear-gradient(0deg,hsl(310 100% 60% / .55) 0 3px,transparent 3px 60px);
  transform:perspective(500px) rotateX(62deg);transform-origin:bottom;mask-image:linear-gradient(0deg,#000 30%,transparent)}
.scan{position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgb(0 0 0 / .18) 0 2px,transparent 2px 5px);pointer-events:none}
.px{font-family:'Press Start 2P',monospace}
.etop{position:absolute;left:64px;right:64px;top:46px;display:flex;align-items:center;gap:26px}
.etop .lvl{font-family:'Press Start 2P';font-size:30px;color:hsl(180 100% 60%);text-shadow:0 0 14px hsl(180 100% 50%)}
.etop .pk{display:flex;align-items:center;gap:14px;font-family:'Press Start 2P';font-size:22px;color:hsl(320 100% 75%);text-shadow:0 0 12px hsl(320 100% 55%);border:4px solid hsl(320 100% 65%);border-radius:14px;padding:10px 20px 10px 10px;box-shadow:0 0 18px hsl(320 100% 55% / .6),inset 0 0 14px hsl(320 100% 55% / .4)}
.etop .who{margin-left:auto;display:flex;gap:16px;align-items:center}
.etop .who .av .tick{box-shadow:0 0 0 4px #0b0420}
.etime{position:absolute;left:64px;right:64px;top:150px;display:flex;align-items:center;gap:20px}
.etime .l{font-family:'Press Start 2P';font-size:26px;color:hsl(55 100% 65%);text-shadow:0 0 12px hsl(55 100% 50%)}
.segs{flex:1;display:flex;gap:8px}
.segs i{flex:1;height:34px;border-radius:4px;background:hsl(55 100% 60%);box-shadow:0 0 12px hsl(55 100% 55% / .8)}
.segs i.r{background:hsl(15 100% 60%);box-shadow:0 0 12px hsl(15 100% 55% / .8)}
.segs i.o{background:hsl(260 40% 20%);box-shadow:none}
.etime .n{font-family:'Press Start 2P';font-size:48px;color:hsl(55 100% 65%);text-shadow:0 0 16px hsl(55 100% 50%);width:110px;text-align:right}
.eq{position:absolute;left:64px;right:64px;top:270px;font-family:Fredoka;font-weight:600;font-size:76px;line-height:1.1;color:#fff;text-shadow:0 0 22px hsl(200 100% 70% / .55)}
.ebtns{position:absolute;left:64px;right:64px;bottom:60px;display:grid;grid-template-columns:1fr 1fr;gap:30px 40px}
.eb{height:206px;border-radius:24px;background:rgb(10 4 30 / .82);display:flex;align-items:center;gap:30px;padding:0 34px 0 26px;font-family:Fredoka;font-weight:600;font-size:56px;color:#fff;border:5px solid var(--c);box-shadow:0 0 26px var(--g),inset 0 0 26px var(--g)}
.eb .dome{width:124px;height:124px;border-radius:50%;flex:none;background:radial-gradient(circle at 38% 30%,#fff 0,var(--c) 28%,var(--d) 75%);box-shadow:0 8px 0 var(--d),0 0 30px var(--g);display:flex;align-items:center;justify-content:center;font-family:'Press Start 2P';font-size:40px;color:#0b0420}
.e0{--c:hsl(180 100% 55%);--d:hsl(185 100% 28%);--g:hsl(180 100% 55% / .45)}
.e1{--c:hsl(320 100% 62%);--d:hsl(320 90% 32%);--g:hsl(320 100% 60% / .45)}
.e2{--c:hsl(55 100% 58%);--d:hsl(45 100% 32%);--g:hsl(55 100% 55% / .4)}
.e3{--c:hsl(270 100% 72%);--d:hsl(268 80% 40%);--g:hsl(270 100% 70% / .45)}
/* reveal */
.eq2{position:absolute;left:64px;width:1100px;top:150px;font-family:Fredoka;font-weight:600;font-size:44px;line-height:1.15;color:hsl(260 60% 88%)}
.erows{position:absolute;left:64px;width:1100px;top:300px;display:flex;flex-direction:column;gap:22px}
.er{height:126px;border-radius:20px;display:flex;align-items:center;gap:24px;padding:0 28px 0 18px;font-family:Fredoka;font-weight:600;font-size:46px;color:hsl(260 25% 55%);background:rgb(10 4 30 / .8);border:4px solid hsl(260 30% 30%)}
.er .dome{width:88px;height:88px;border-radius:50%;flex:none;background:hsl(260 30% 24%);display:flex;align-items:center;justify-content:center;font-family:'Press Start 2P';font-size:28px;color:hsl(260 25% 55%)}
.er .t{flex:1} .er .n{display:flex;align-items:center;gap:12px;font-family:'Press Start 2P';font-size:34px}
.er.win{height:176px;font-size:60px;color:#fff;border:6px solid hsl(140 100% 55%);background:hsl(140 90% 12% / .9);box-shadow:0 0 50px hsl(140 100% 50% / .7),inset 0 0 40px hsl(140 100% 50% / .35)}
.er.win .dome{width:124px;height:124px;background:radial-gradient(circle at 38% 30%,#fff 0,hsl(140 100% 55%) 28%,hsl(140 90% 26%) 75%);color:#04200e;font-size:40px;box-shadow:0 0 30px hsl(140 100% 50% / .7)}
.er.win .n{color:hsl(140 100% 70%)}
.ewin{position:absolute;left:64px;top:46px;font-family:'Press Start 2P';font-size:46px;color:hsl(140 100% 62%);text-shadow:0 0 20px hsl(140 100% 50%),0 0 40px hsl(140 100% 50%)}
.lore{position:absolute;right:64px;top:150px;width:620px;border:5px solid hsl(180 100% 55%);border-radius:22px;background:rgb(6 20 40 / .9);box-shadow:0 0 30px hsl(180 100% 55% / .5),inset 0 0 30px hsl(180 100% 55% / .2);padding:30px 34px 26px}
.lore .k{font-family:'Press Start 2P';font-size:22px;color:hsl(180 100% 65%);text-shadow:0 0 10px hsl(180 100% 50%);line-height:1.5}
.lore p{font-family:Nunito;font-weight:800;font-size:38px;line-height:1.32;color:#fff;margin-top:18px}
.lore .src{margin-top:18px;border-top:3px dashed hsl(180 60% 40%);padding-top:16px;font-weight:800;font-size:24px;color:hsl(180 50% 72%);display:flex;flex-direction:column;gap:8px}
.lore .src .w{display:flex;align-items:center;gap:10px;color:#fff;font-size:27px}
.hs{position:absolute;right:64px;width:620px;bottom:60px;border:5px solid hsl(320 100% 62%);border-radius:22px;background:rgb(30 4 30 / .85);box-shadow:0 0 26px hsl(320 100% 60% / .5);padding:20px 28px}
.hs .k{font-family:'Press Start 2P';font-size:22px;color:hsl(320 100% 75%);text-shadow:0 0 10px hsl(320 100% 55%);margin-bottom:14px}
.hr{display:flex;align-items:center;gap:18px;padding:8px 0}
.hr .nm{font-family:'Press Start 2P';font-size:26px;color:#fff;flex:1}
.hr .g{font-family:'Press Start 2P';font-size:34px;color:hsl(55 100% 65%);text-shadow:0 0 12px hsl(55 100% 50%)}
.hr .g.z{color:hsl(260 25% 50%);text-shadow:none}
.enext{position:absolute;right:64px;top:46px;font-family:'Press Start 2P';font-size:22px;color:#0b0420;background:hsl(55 100% 60%);border-radius:14px;padding:18px 26px;box-shadow:0 0 22px hsl(55 100% 55% / .7),0 6px 0 hsl(45 100% 30%)}
"""


def e_frame():
    return '<div class="bgE"></div><div class="floor"></div>'


def question_e():
    who = "".join(ring(p, 78, "hsl(180 100% 60%)", ticked=p in ("pat", "kelly")) for p in ("pat", "lauren", "kelly"))
    segs = "".join('<i class="o"></i>' if k >= 12 else ('<i class="r"></i>' if k >= 9 else "<i></i>") for k in range(20))
    btns = "".join(f'<div class="eb e{i}"><div class="dome">{LETTERS[i]}</div>{t}</div>' for i, (_, _, t) in enumerate(OPTIONS))
    body = f"""{e_frame()}
<div class="etop"><div class="lvl">LEVEL 3/10</div><div class="pk">{ring('pat',50,'hsl(320 100% 70%)')}PAT'S PICK: THE OFFICE</div>
<div class="who">{who}</div></div>
<div class="etime"><div class="l">TIME</div><div class="segs">{segs}</div><div class="n">12</div></div>
<div class="eq">{Q}</div>
<div class="ebtns">{btns}</div><div class="scan"></div>"""
    return tpage("Theme E: Arcade - Question", body, E_CSS)


def reveal_e():
    rows = []
    for i, (_, _, t) in enumerate(OPTIONS):
        pk = PICKS[i]
        avs = "".join(ring(p, 58, "hsl(140 100% 60%)" if i == CORRECT else "hsl(260 30% 35%)") for p in pk)
        cls = "er win" if i == CORRECT else "er"
        rows.append(f'<div class="{cls}"><div class="dome">{LETTERS[i]}</div><div class="t">{t}</div><div class="n">{avs}{len(pk)}</div></div>')
    hs = "".join(f'<div class="hr">{ring(p,54,"hsl(320 100% 70%)")}<div class="nm">{PLAYERS[p][0].upper()}</div>'
                 f'<div class="g {"z" if g=="+0" else ""}">{g}</div></div>' for p, g, _ in GAINS)
    body = f"""{e_frame()}
<div class="ewin">CORRECT: A!</div><div class="enext">SCORES &gt;&gt;</div>
<div class="eq2">{Q}</div>
<div class="erows">{''.join(rows)}</div>
<div class="lore"><div class="k">THE STORY BEHIND IT</div><p>{STORY}</p>
<div class="src"><div class="w">{avatar('pat',42,extra_style='box-shadow:none')}Pat's pick: The Office</div><div>Source: {SOURCE}</div></div></div>
<div class="hs"><div class="k">THIS ROUND</div>{hs}</div><div class="scan"></div>"""
    return tpage("Theme E: Arcade - Reveal", body, E_CSS)


THEME_SCREENS = [
    ("09c-host-question-showtime", "Host TV", "Question, theme C: Showtime", question_c, "tv"),
    ("10c-host-reveal-showtime", "Host TV", "Reveal, theme C: Showtime", reveal_c, "tv"),
    ("09d-host-question-editorial", "Host TV", "Question, theme D: Late Edition", question_d, "tv"),
    ("10d-host-reveal-editorial", "Host TV", "Reveal, theme D: Late Edition", reveal_d, "tv"),
    ("09e-host-question-arcade", "Host TV", "Question, theme E: Arcade", question_e, "tv"),
    ("10e-host-reveal-arcade", "Host TV", "Reveal, theme E: Arcade", reveal_e, "tv"),
]
