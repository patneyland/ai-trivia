"""Generates the static redesign mockups (self-contained HTML) in this folder.

Run:  python docs/mockups/build.py
Then: python docs/mockups/render.py   (PNGs into screens/)
Mockups only. Nothing here is imported by the app.
"""
import random
from pathlib import Path

OUT = Path(__file__).parent

FONTS = (
    '<link rel="preconnect" href="https://fonts.googleapis.com">'
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
    '<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700'
    '&family=Nunito:wght@500;700;800;900&display=swap" rel="stylesheet">'
)

BASE_CSS = r"""
:root{
  --violet:hsl(262 83% 68%); --violet-d:hsl(262 62% 46%); --violet-dd:hsl(262 60% 30%);
  --pink:hsl(326 100% 74%); --pink-d:hsl(326 80% 52%);
  --yellow:hsl(42 100% 50%); --yellow-d:hsl(36 100% 40%);
  --red:hsl(348 90% 56%); --red-d:hsl(348 75% 40%);
  --blue:hsl(211 100% 48%); --blue-d:hsl(214 90% 34%);
  --green:hsl(145 72% 36%); --green-d:hsl(145 75% 24%);
  --green-hi:hsl(141 71% 48%);
  --ink:hsl(260 50% 10%);
  --night:hsl(258 62% 14%); --night-2:hsl(262 58% 22%);
  --pat:hsl(188 95% 45%); --lauren:hsl(326 100% 66%); --kelly:hsl(24 100% 56%);
}
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;overflow:hidden;background:#0b0618}
body{font-family:Nunito,system-ui,sans-serif;color:#fff;display:flex;align-items:center;justify-content:center}
.display{font-family:Fredoka,system-ui,sans-serif}
.frame{position:relative;overflow:hidden;transform-origin:center center;flex:none}
.tv{width:1920px;height:1080px}
.phone{width:390px;height:844px}

/* stage background (direction A) */
.stageA{background:
  radial-gradient(900px 700px at 8% 110%, hsl(326 100% 60% / .55), transparent 60%),
  radial-gradient(800px 640px at 100% -10%, hsl(211 100% 55% / .45), transparent 60%),
  radial-gradient(1200px 900px at 60% 40%, hsl(262 70% 34%), transparent 70%),
  var(--night);}
.rays{position:absolute;inset:-40%;background:repeating-conic-gradient(from 0deg at 50% 50%, hsl(0 0% 100% / .035) 0 6deg, transparent 6deg 18deg);pointer-events:none;animation:spin 120s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}

.av{border-radius:50%;display:flex;align-items:center;justify-content:center;font-family:Fredoka;font-weight:600;color:#fff;flex:none;position:relative;
  box-shadow:inset 0 -6px 0 rgb(0 0 0 / .18), 0 0 0 4px rgb(255 255 255 / .9)}
.av.pat{background:var(--pat)} .av.lauren{background:var(--lauren)} .av.kelly{background:var(--kelly)}
.av .tick{position:absolute;right:-6px;bottom:-6px;border-radius:50%;background:var(--green-hi);display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 4px var(--night)}
.face{position:absolute;inset:0}

.chip{display:inline-flex;align-items:center;gap:14px;border-radius:999px;font-family:Fredoka;font-weight:600}
.pop{animation:pop .5s cubic-bezier(.2,1.6,.4,1) both}
@keyframes pop{from{transform:scale(.4);opacity:0}to{transform:scale(1);opacity:1}}

/* answer tiles */
.tile{position:relative;border-radius:28px;display:flex;align-items:center;gap:28px;font-family:Fredoka;font-weight:600;color:#fff}
.tile.red{background:var(--red);box-shadow:0 12px 0 var(--red-d)}
.tile.blue{background:var(--blue);box-shadow:0 12px 0 var(--blue-d)}
.tile.yellow{background:var(--yellow);box-shadow:0 12px 0 var(--yellow-d);color:var(--ink)}
.tile.green{background:var(--green);box-shadow:0 12px 0 var(--green-d)}
.shape{flex:none;display:flex;align-items:center;justify-content:center;border-radius:20px;background:rgb(0 0 0 / .16)}

/* confetti */
.confetti{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.confetti i{position:absolute;top:-40px;display:block;animation:fall linear infinite}
@keyframes fall{0%{transform:translateY(0) rotate(0)}100%{transform:translateY(1200px) rotate(720deg)}}
.phone .confetti i{animation-name:fallp}
@keyframes fallp{0%{transform:translateY(0) rotate(0)}100%{transform:translateY(950px) rotate(720deg)}}
"""

SCALE_JS = """<script>
(function(){var f=document.querySelector('.frame');if(location.hash=='#shot'){document.body.style.cssText='display:block';return;}function fit(){var s=Math.min(innerWidth/f.offsetWidth,innerHeight/f.offsetHeight);f.style.transform='scale('+s+')';}
addEventListener('resize',fit);fit();})();
</script>"""

PLAYERS = {
    "pat": ("Pat", "P"),
    "lauren": ("Lauren", "L"),
    "kelly": ("Kelly", "K"),
}

TICK = '<svg viewBox="0 0 24 24" width="{s}" height="{s}" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'


def tick(size):
    return TICK.format(s=size)


def shape_svg(kind, size, fill="#fff"):
    if kind == "triangle":
        p = '<path d="M50 10 L92 86 L8 86 Z"/>'
    elif kind == "diamond":
        p = '<path d="M50 4 L94 50 L50 96 L6 50 Z"/>'
    elif kind == "circle":
        p = '<circle cx="50" cy="50" r="42"/>'
    else:
        p = '<rect x="12" y="12" width="76" height="76" rx="8"/>'
    return f'<svg viewBox="0 0 100 100" width="{size}" height="{size}" fill="{fill}">{p}</svg>'


def avatar(pid, size, ticked=False, extra_style=""):
    name, initial = PLAYERS[pid]
    fs = int(size * 0.5)
    t = ""
    if ticked:
        ts = max(28, int(size * 0.38))
        t = f'<span class="tick" style="width:{ts}px;height:{ts}px">{tick(int(ts*0.62))}</span>'
    return (f'<div class="av {pid}" style="width:{size}px;height:{size}px;font-size:{fs}px;{extra_style}">'
            f'{initial}{t}</div>')


def confetti(n, w, h, seed=7, big=1.0):
    rnd = random.Random(seed)
    colors = ["var(--yellow)", "var(--pink)", "var(--blue)", "var(--green-hi)", "var(--red)", "var(--violet)", "#fff", "var(--kelly)", "var(--pat)"]
    out = []
    for _ in range(n):
        x = rnd.uniform(0, w)
        dur = rnd.uniform(4.5, 9)
        delay = -rnd.uniform(0, dur)
        c = rnd.choice(colors)
        kind = rnd.random()
        s = rnd.uniform(10, 22) * big
        if kind < 0.45:
            st = f"width:{s:.0f}px;height:{s*0.45:.0f}px;background:{c};border-radius:3px"
        elif kind < 0.75:
            st = f"width:{s*0.7:.0f}px;height:{s*0.7:.0f}px;background:{c};border-radius:50%"
        else:
            st = f"width:{s*0.5:.0f}px;height:{s*1.4:.0f}px;background:{c};border-radius:6px"
        out.append(f'<i style="left:{x:.0f}px;{st};animation-duration:{dur:.1f}s;animation-delay:{delay:.1f}s"></i>')
    return '<div class="confetti">' + "".join(out) + "</div>"


def qr_svg(size, seed=3):
    rnd = random.Random(seed)
    n = 29
    cell = size / n
    rects = []

    def finder(ox, oy):
        r = []
        r.append(f'<rect x="{ox*cell}" y="{oy*cell}" width="{7*cell}" height="{7*cell}" fill="#120b2a" rx="{cell*1.2}"/>')
        r.append(f'<rect x="{(ox+1)*cell}" y="{(oy+1)*cell}" width="{5*cell}" height="{5*cell}" fill="#fff" rx="{cell*0.8}"/>')
        r.append(f'<rect x="{(ox+2)*cell}" y="{(oy+2)*cell}" width="{3*cell}" height="{3*cell}" fill="#120b2a" rx="{cell*0.6}"/>')
        return r

    def in_finder(x, y):
        for fx, fy in ((0, 0), (n - 7, 0), (0, n - 7)):
            if fx - 1 <= x <= fx + 7 and fy - 1 <= y <= fy + 7:
                return True
        return False

    for y in range(n):
        for x in range(n):
            if in_finder(x, y):
                continue
            if rnd.random() < 0.5:
                rects.append(f'<rect x="{x*cell:.2f}" y="{y*cell:.2f}" width="{cell+0.4:.2f}" height="{cell+0.4:.2f}" fill="#120b2a"/>')
    rects += finder(0, 0) + finder(n - 7, 0) + finder(0, n - 7)
    return f'<svg viewBox="0 0 {size} {size}" width="{size}" height="{size}">' + "".join(rects) + "</svg>"


def page(title, kind, body, css=""):
    cls = "tv" if kind == "tv" else "phone"
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>{FONTS}
<style>{BASE_CSS}{css}</style></head>
<body><div class="frame {cls}">{body}</div>{SCALE_JS}</body></html>"""


# ---------------------------------------------------------------- data
Q = "What is the name of the convicted Scranton Strangler whose face was never shown on screen?"
OPTIONS = [
    ("red", "triangle", "George Howard Skub"),
    ("blue", "diamond", "Toby Flenderson"),
    ("yellow", "circle", "Creed Bratton"),
    ("green", "square", "Robert California"),
]
CORRECT = 0
PICKS = {0: ["pat", "lauren"], 1: ["kelly"], 2: [], 3: []}
STORY = ("Toby served on the jury that convicted him, and spent seasons insisting "
         "they got the wrong guy. The Strangler is never shown.")
SOURCE = "The Office Wiki, “Scranton Strangler”"


# ---------------------------------------------------------------- 1. lobby
def lobby():
    css = r"""
.lobby{position:absolute;inset:0;padding:64px 80px;display:grid;grid-template-columns:760px 1fr;gap:80px}
.brand{font-family:Fredoka;font-weight:700;font-size:44px;letter-spacing:.5px;display:flex;align-items:center;gap:16px}
.brand b{background:var(--yellow);color:var(--ink);border-radius:16px;padding:2px 18px;transform:rotate(-4deg);display:inline-block;box-shadow:0 6px 0 var(--yellow-d)}
.joinbox{margin-top:40px;background:#fff;color:var(--ink);border-radius:40px;padding:44px 48px;box-shadow:0 18px 0 var(--violet-dd);display:flex;flex-direction:column;align-items:center}
.joinbox .lbl{font-family:Fredoka;font-weight:600;font-size:34px;color:var(--violet-d)}
.joinbox .url{font-family:Fredoka;font-weight:600;font-size:38px;margin-top:4px}
.code{display:flex;gap:12px;margin:22px 0 28px}
.code span{width:92px;height:118px;border-radius:20px;background:var(--violet-d);color:#fff;font-family:Fredoka;font-weight:700;font-size:84px;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 0 var(--violet-dd)}
.code .dash{background:none;box-shadow:none;color:var(--violet-d);width:36px}
.qrwrap{display:flex;gap:28px;align-items:center}
.qrwrap .or{font-family:Fredoka;font-weight:600;font-size:30px;color:#8a7fb0}
.right h2{font-family:Fredoka;font-weight:700;font-size:72px;line-height:1}
.right h2 em{font-style:normal;color:var(--yellow)}
.right .sub{font-size:30px;font-weight:800;color:hsl(262 60% 85%);margin-top:12px}
.grid{margin-top:48px;display:grid;grid-template-columns:repeat(3,1fr);gap:32px}
.more{margin-top:36px;display:flex;align-items:center;gap:24px;border:5px dashed hsl(262 50% 50%);border-radius:36px;padding:18px 28px;font-family:Fredoka;font-weight:600;font-size:34px;color:hsl(262 50% 78%)}
.more .ghost{width:76px;height:76px;font-size:48px}
.pcard{border-radius:36px;padding:44px 20px 36px;display:flex;flex-direction:column;align-items:center;gap:18px;position:relative}
.pcard .nm{font-family:Fredoka;font-weight:700;font-size:48px}
.pcard .st{font-size:24px;font-weight:900;border-radius:999px;padding:8px 20px;background:rgb(0 0 0 / .22)}
.pcard.pat{background:linear-gradient(160deg,hsl(188 95% 50%),hsl(200 90% 38%))}
.pcard.lauren{background:linear-gradient(160deg,hsl(326 100% 68%),hsl(330 80% 48%))}
.pcard.kelly{background:linear-gradient(160deg,hsl(30 100% 60%),hsl(18 95% 48%))}
.pcard .av{box-shadow:inset 0 -8px 0 rgb(0 0 0 / .18),0 0 0 8px rgb(255 255 255 / .95)}
.pcard.empty{border:5px dashed hsl(262 50% 50%);background:hsl(262 60% 20% / .5)}
.pcard.empty .nm{font-size:34px;color:hsl(262 50% 70%)}
.ghost{width:150px;height:150px;border-radius:50%;border:5px dashed hsl(262 50% 50%);display:flex;align-items:center;justify-content:center;font-family:Fredoka;font-size:80px;color:hsl(262 50% 60%)}
.host{position:absolute;top:-18px;right:24px;background:var(--yellow);color:var(--ink);font-family:Fredoka;font-weight:700;font-size:24px;border-radius:999px;padding:6px 18px;box-shadow:0 5px 0 var(--yellow-d)}
.foot{position:absolute;left:920px;right:80px;bottom:64px;display:flex;align-items:center;justify-content:space-between}
.meta{display:flex;gap:16px}
.meta span{font-family:Fredoka;font-weight:600;font-size:30px;background:hsl(262 60% 30%);border-radius:999px;padding:14px 28px}
.start{font-family:Fredoka;font-weight:700;font-size:52px;background:var(--yellow);color:var(--ink);border-radius:999px;padding:24px 64px;box-shadow:0 12px 0 var(--yellow-d);display:flex;align-items:center;gap:18px}
"""
    code = "KTR94M"
    code_html = "".join(f"<span>{c}</span>" for c in code[:3]) + '<span class="dash">-</span>' + "".join(f"<span>{c}</span>" for c in code[3:])
    cards = []
    for pid, status, host in (("pat", "3 interests in", True), ("lauren", "3 interests in", False), ("kelly", "Still picking...", False)):
        name = PLAYERS[pid][0]
        cards.append(f'<div class="pcard {pid} pop">{"<div class=host>HOST</div>" if host else ""}{avatar(pid,170)}'
                     f'<div class="nm">{name}</div><div class="st">{"&#10003; " if "in" in status and "..." not in status else ""}{status}</div></div>')
    body = f"""<div class="stageA" style="position:absolute;inset:0"></div><div class="rays"></div>
<div class="lobby">
  <div>
    <div class="brand"><b>AI</b> Trivia Night</div>
    <div class="joinbox">
      <div class="lbl">Join on your phone</div>
      <div class="url">trivia.neylandsolutions.com</div>
      <div class="code">{code_html}</div>
      <div class="qrwrap"><div style="background:#fff;border-radius:24px;padding:14px;box-shadow:0 0 0 6px var(--violet)">{qr_svg(400)}</div></div>
    </div>
  </div>
  <div class="right">
    <h2>Who's <em>playing?</em></h2>
    <div class="sub">Scan the code, add 3 things you love, and we'll write the quiz around you.</div>
    <div class="grid">{''.join(cards)}</div>
    <div class="more"><div class="ghost">+</div>Anyone else? Scan in any time before Start.</div>
  </div>
</div>
<div class="foot">
  <div class="meta"><span>10 questions</span><span>20 sec each</span></div>
  <div class="start">Start game {shape_svg('triangle',40,'var(--ink)').replace('M50 10 L92 86 L8 86 Z','M20 8 L90 50 L20 92 Z')}</div>
</div>"""
    return page("Host - Lobby", "tv", body, css)


# ---------------------------------------------------------------- 2A. question (stage)
QA_CSS = r"""
.drain{position:absolute;left:0;top:0;height:22px;width:100%;background:hsl(262 60% 10% / .6)}
.drain b{display:block;height:100%;width:62%;background:linear-gradient(90deg,var(--yellow),hsl(30 100% 55%));border-radius:0 12px 12px 0;box-shadow:0 0 24px hsl(42 100% 50% / .7)}
.top{position:absolute;left:64px;right:64px;top:54px;display:flex;align-items:center;gap:20px}
.qnum{font-family:Fredoka;font-weight:700;font-size:38px;background:#fff;color:var(--violet-d);border-radius:999px;padding:12px 30px;box-shadow:0 7px 0 var(--violet-dd)}
.pick{font-family:Fredoka;font-weight:600;font-size:36px;background:var(--pat);color:#04252c;border-radius:999px;padding:8px 30px 8px 10px;display:flex;align-items:center;gap:16px;box-shadow:0 7px 0 hsl(195 90% 28%)}
.pick small{font-size:36px;opacity:.75;font-weight:500}
.spacer{flex:1}
.who{display:flex;align-items:center;gap:22px;margin-right:22px}
.who .lab{font-family:Fredoka;font-weight:600;font-size:30px;color:hsl(262 60% 86%);margin-right:4px}
.timer{width:168px;height:168px;border-radius:50%;background:conic-gradient(var(--yellow) 0 62%, hsl(262 50% 30%) 62% 100%);display:flex;align-items:center;justify-content:center;box-shadow:0 10px 0 hsl(262 60% 10% / .5)}
.timer span{width:132px;height:132px;border-radius:50%;background:var(--night);display:flex;align-items:center;justify-content:center;font-family:Fredoka;font-weight:700;font-size:84px;color:var(--yellow)}
.qtext{position:absolute;left:64px;right:64px;top:250px;font-family:Fredoka;font-weight:600;font-size:80px;line-height:1.1;text-shadow:0 6px 0 rgb(0 0 0 / .25)}
.answers{position:absolute;left:64px;right:64px;bottom:64px;display:grid;grid-template-columns:1fr 1fr;gap:34px 34px}
.answers .tile{height:212px;padding:0 40px 0 32px;font-size:60px}
.answers .shape{width:128px;height:128px}
"""


def topbar(answered, show_timer=True, timer_txt="12"):
    who = "".join(avatar(p, 84, ticked=(p in answered)) for p in ("pat", "lauren", "kelly"))
    timer = f'<div class="timer"><span>{timer_txt}</span></div>' if show_timer else ""
    return f"""<div class="top">
  <div class="qnum">3 / 10</div>
  <div class="pick">{avatar('pat',64,extra_style='box-shadow:0 0 0 4px #fff')}Pat's pick <small>&middot; The Office</small></div>
  <div class="spacer"></div>
  <div class="who"><span class="lab">{len(answered)} of 3 in</span>{who}</div>
  {timer}
</div>"""


def question_a():
    tiles = "".join(
        f'<div class="tile {c}"><div class="shape">{shape_svg(s, 78, "var(--ink)" if c=="yellow" else "#fff")}</div>{t}</div>'
        for c, s, t in OPTIONS)
    body = f"""<div class="stageA" style="position:absolute;inset:0"></div><div class="rays"></div>
<div class="drain"><b></b></div>
{topbar(['pat','kelly'])}
<div class="qtext">{Q}</div>
<div class="answers">{tiles}</div>"""
    return page("Host - Question (A: Stage)", "tv", body, QA_CSS)


# ---------------------------------------------------------------- 3A. reveal (stage)
RA_CSS = QA_CSS + r"""
.qsmall{position:absolute;left:64px;width:1080px;top:200px;font-family:Fredoka;font-weight:600;font-size:46px;line-height:1.15;color:hsl(262 60% 90%)}
.rows{position:absolute;left:64px;width:1080px;top:340px;display:flex;flex-direction:column;gap:22px}
.row{height:132px;border-radius:26px;display:flex;align-items:center;gap:24px;padding:0 28px 0 22px;font-family:Fredoka;font-weight:600;font-size:46px;position:relative;overflow:hidden}
.row .shape{width:88px;height:88px;border-radius:16px}
.row .bar{position:absolute;left:0;top:0;bottom:0;background:rgb(255 255 255 / .16)}
.row .txt{position:relative;flex:1}
.row .cnt{position:relative;display:flex;align-items:center;gap:12px}
.row .cnt b{font-size:52px;min-width:44px;text-align:right}
.row.dim{background:hsl(262 40% 26%);color:hsl(262 30% 70%);box-shadow:none}
.row.dim .shape{background:hsl(262 40% 20%)}
.row.win{background:var(--green-hi);color:#032411;height:172px;font-size:56px;white-space:nowrap;box-shadow:0 12px 0 var(--green-d),0 0 0 6px #fff,0 0 70px hsl(141 71% 48% / .6);transform:scale(1.02);transform-origin:left center}
.row.win .shape{width:116px;height:116px;background:rgb(0 0 0 / .14)}
.row.win .bar{background:rgb(255 255 255 / .28)}
.okb{width:72px;height:72px;border-radius:50%;background:#032411;display:flex;align-items:center;justify-content:center;margin-left:10px}
.badge{position:absolute;right:26px;top:-22px;background:var(--yellow);color:var(--ink);font-family:Fredoka;font-weight:700;font-size:26px;padding:6px 18px;border-radius:999px;box-shadow:0 5px 0 var(--yellow-d);z-index:2}
.side{position:absolute;right:64px;top:200px;width:620px;bottom:64px;display:flex;flex-direction:column;gap:26px}
.story{background:#fff;color:var(--ink);border-radius:36px;padding:34px 38px 30px;box-shadow:0 14px 0 var(--violet-dd);position:relative}
.story .hd{display:flex;align-items:center;gap:14px;font-family:Fredoka;font-weight:700;font-size:30px;color:var(--violet-d);text-transform:uppercase;letter-spacing:1.5px}
.story .hd i{width:52px;height:52px;border-radius:14px;background:var(--yellow);display:flex;align-items:center;justify-content:center;font-style:normal;font-size:34px;transform:rotate(-8deg);box-shadow:0 4px 0 var(--yellow-d)}
.story p{font-size:35px;line-height:1.32;font-weight:800;margin-top:18px}
.story .src{margin-top:20px;padding-top:18px;border-top:3px dashed hsl(262 30% 85%);display:flex;flex-direction:column;gap:10px;font-size:25px;font-weight:800;color:hsl(262 25% 40%)}
.story .src .whose{display:flex;align-items:center;gap:12px;color:var(--ink);font-size:27px}
.pts{display:flex;flex-direction:column;gap:14px}
.pt{display:flex;align-items:center;gap:20px;background:hsl(262 55% 26%);border-radius:24px;padding:12px 26px 12px 14px}
.pt .nm{font-family:Fredoka;font-weight:600;font-size:38px;flex:1}
.pt .gain{font-family:Fredoka;font-weight:700;font-size:48px;color:var(--yellow)}
.pt .gain.zero{color:hsl(262 30% 62%)}
.pt .tm{font-size:24px;font-weight:800;color:hsl(262 40% 75%);width:78px;text-align:right}
.next{position:absolute;right:64px;top:54px;font-family:Fredoka;font-weight:700;font-size:34px;background:var(--yellow);color:var(--ink);border-radius:999px;padding:18px 36px;box-shadow:0 8px 0 var(--yellow-d)}
"""


def reveal_rows(win_cls="win"):
    rows = []
    for i, (c, s, t) in enumerate(OPTIONS):
        pickers = PICKS[i]
        pct = int(len(pickers) / 3 * 100)
        avs = "".join(avatar(p, 64 if i == CORRECT else 56) for p in pickers)
        if i == CORRECT:
            rows.append(f'<div class="row {win_cls}"><div class="bar" style="width:{pct}%"></div>'
                        f'<div class="shape" style="position:relative">{shape_svg(s,70,"#032411")}</div><div class="txt">{t}</div>'
                        f'<div class="cnt">{avs}<b>{len(pickers)}</b><span class="okb">{tick(40)}</span></div></div>')
        else:
            rows.append(f'<div class="row dim"><div class="bar" style="width:{pct}%"></div>'
                        f'<div class="shape" style="position:relative">{shape_svg(s,52,"hsl(262 30% 62%)")}</div><div class="txt">{t}</div>'
                        f'<div class="cnt">{avs}<b>{len(pickers)}</b></div></div>')
    return "".join(rows)


def story_panel():
    return f"""<div class="story">
  <div class="hd"><i>?</i>The story behind it</div>
  <p>{STORY}</p>
  <div class="src">
    <div class="whose">{avatar('pat',44,extra_style='box-shadow:none')}Pat's pick: The Office</div>
    <div>Source: {SOURCE}</div>
  </div>
</div>"""


def points_list():
    data = [("pat", "+820", "1.9s"), ("lauren", "+640", "4.2s"), ("kelly", "+0", "6.0s")]
    return '<div class="pts">' + "".join(
        f'<div class="pt">{avatar(p,64)}<div class="nm">{PLAYERS[p][0]}</div><div class="tm">{tm}</div>'
        f'<div class="gain {"zero" if g=="+0" else ""}">{g}</div></div>' for p, g, tm in data) + "</div>"


def reveal_a():
    body = f"""<div class="stageA" style="position:absolute;inset:0"></div><div class="rays"></div>
<div class="top"><div class="qnum">3 / 10</div>
<div class="pick">{avatar('pat',64,extra_style='box-shadow:0 0 0 4px #fff')}Pat's pick <small>&middot; The Office</small></div></div>
<div class="next">Leaderboard &rarr;</div>
<div class="qsmall">{Q}</div>
<div class="rows">{reveal_rows()}</div>
<div class="side">{story_panel()}{points_list()}</div>"""
    return page("Host - Reveal (A: Stage)", "tv", body, RA_CSS)


# ---------------------------------------------------------------- 2B / 3B. pop sticker direction
B_CSS = r"""
.stageB{position:absolute;inset:0;background:
  radial-gradient(circle at 50% 120%, hsl(326 100% 70%) 0, transparent 55%),
  repeating-conic-gradient(from 0deg at 50% 115%, hsl(42 100% 56%) 0 7deg, hsl(36 100% 52%) 7deg 14deg);}
.dots{position:absolute;inset:0;background-image:radial-gradient(hsl(260 50% 10% / .13) 3px, transparent 3.5px);background-size:26px 26px}
.ink{border:6px solid var(--ink);box-shadow:12px 12px 0 var(--ink)}
.btop{position:absolute;left:60px;right:60px;top:46px;display:flex;align-items:center;gap:22px}
.bq{font-family:Fredoka;font-weight:700;font-size:40px;background:var(--ink);color:var(--yellow);border-radius:20px;padding:10px 28px;transform:rotate(-3deg)}
.bpick{font-family:Fredoka;font-weight:700;font-size:36px;background:#fff;color:var(--ink);border-radius:999px;padding:8px 28px 8px 10px;display:flex;align-items:center;gap:14px}
.bpick .av{box-shadow:0 0 0 4px var(--ink)}
.bwho{display:flex;gap:18px;align-items:center;margin-left:auto;margin-right:26px}
.bwho .av{box-shadow:0 0 0 5px var(--ink)}
.bwho .tick{box-shadow:0 0 0 4px var(--ink)}
.btimer{width:170px;height:170px;border-radius:50%;border:7px solid var(--ink);background:conic-gradient(var(--red) 0 38%, #fff 38% 100%);display:flex;align-items:center;justify-content:center;box-shadow:9px 9px 0 var(--ink);transform:rotate(6deg)}
.btimer span{font-family:Fredoka;font-weight:700;font-size:86px;color:var(--ink);background:#fff;border:6px solid var(--ink);border-radius:50%;width:122px;height:122px;display:flex;align-items:center;justify-content:center;transform:rotate(-6deg)}
.bcard{position:absolute;left:60px;right:60px;top:240px;background:#fff;color:var(--ink);border-radius:36px;padding:38px 48px;font-family:Fredoka;font-weight:600;font-size:74px;line-height:1.1;transform:rotate(-.8deg)}
.banswers{position:absolute;left:60px;right:72px;bottom:72px;display:grid;grid-template-columns:1fr 1fr;gap:34px 40px}
.btile{height:190px;border-radius:30px;display:flex;align-items:center;gap:26px;padding:0 36px 0 26px;font-family:Fredoka;font-weight:700;font-size:58px;color:#fff;border:6px solid var(--ink);box-shadow:10px 10px 0 var(--ink)}
.btile .let{width:120px;height:120px;border-radius:24px;background:#fff;border:5px solid var(--ink);display:flex;align-items:center;justify-content:center;flex:none}
.btile.red{background:var(--red)} .btile.blue{background:var(--blue)} .btile.yellow{background:#fff3c4;color:var(--ink)} .btile.green{background:var(--green)}
.btile:nth-child(1){transform:rotate(-1deg)} .btile:nth-child(2){transform:rotate(.8deg)} .btile:nth-child(3){transform:rotate(.6deg)} .btile:nth-child(4){transform:rotate(-.9deg)}
/* reveal */
.bq2{position:absolute;left:60px;top:190px;width:1110px;font-family:Fredoka;font-weight:600;font-size:44px;line-height:1.15;color:var(--ink)}
.bcol{position:absolute;left:60px;width:1110px;top:330px;display:flex;flex-direction:column;gap:26px}
.brow{height:128px;border-radius:26px;border:6px solid var(--ink);display:flex;align-items:center;gap:22px;padding:0 26px 0 18px;font-family:Fredoka;font-weight:700;font-size:46px;background:#fff;color:var(--ink);box-shadow:8px 8px 0 var(--ink);position:relative}
.brow .let{width:86px;height:86px;border-radius:18px;border:5px solid var(--ink);display:flex;align-items:center;justify-content:center;flex:none}
.brow.out{background:hsl(42 60% 86%);color:hsl(260 15% 45%);box-shadow:4px 4px 0 hsl(260 50% 10% / .5);border-color:hsl(260 20% 35%)}
.brow.out .let{border-color:hsl(260 20% 35%);opacity:.6}
.brow.out .txt{text-decoration:line-through;text-decoration-thickness:5px}
.brow.win{background:var(--green-hi);height:168px;font-size:62px;transform:rotate(-1.2deg) scale(1.02)}
.brow .txt{flex:1}
.brow .cnt{display:flex;align-items:center;gap:10px;font-size:50px}
.brow .cnt .av{box-shadow:0 0 0 4px var(--ink)}
.stamp{position:absolute;right:-26px;top:-38px;background:var(--red);color:#fff;font-family:Fredoka;font-weight:700;font-size:34px;padding:8px 22px;border:5px solid var(--ink);border-radius:16px;transform:rotate(8deg);box-shadow:5px 5px 0 var(--ink)}
.bside{position:absolute;right:66px;top:200px;width:600px;bottom:66px;display:flex;flex-direction:column;gap:30px}
.note{background:var(--pink);color:var(--ink);border:6px solid var(--ink);box-shadow:12px 12px 0 var(--ink);border-radius:30px;padding:30px 34px;transform:rotate(1.5deg)}
.note .hd{font-family:Fredoka;font-weight:700;font-size:34px;background:var(--ink);color:var(--pink);display:inline-block;border-radius:12px;padding:4px 16px;transform:rotate(-3deg)}
.note p{font-size:34px;line-height:1.3;font-weight:900;margin-top:18px}
.note .src{margin-top:18px;font-size:24px;font-weight:900;display:flex;flex-direction:column;gap:8px}
.note .src .whose{display:flex;align-items:center;gap:10px;font-size:27px}
.tix{display:flex;flex-direction:column;gap:16px}
.tik{display:flex;align-items:center;gap:18px;background:#fff;color:var(--ink);border:5px solid var(--ink);border-radius:22px;padding:10px 24px 10px 12px;box-shadow:7px 7px 0 var(--ink)}
.tik .av{box-shadow:0 0 0 4px var(--ink)}
.tik .nm{font-family:Fredoka;font-weight:700;font-size:38px;flex:1}
.tik .g{font-family:Fredoka;font-weight:700;font-size:46px}
.tik .g.zero{color:hsl(260 15% 55%)}
"""


def question_b():
    tiles = "".join(
        f'<div class="btile {c}"><div class="let">{shape_svg(s,70,("var(--"+c+")") if c!="yellow" else "var(--yellow)")}</div>{t}</div>'
        for c, s, t in OPTIONS)
    who = "".join(avatar(p, 84, ticked=(p in ("pat", "kelly")), extra_style="") for p in ("pat", "lauren", "kelly"))
    body = f"""<div class="stageB"></div><div class="dots"></div>
<div class="btop"><div class="bq ink" style="box-shadow:8px 8px 0 #fff;border-color:var(--ink)">Q3 of 10</div>
<div class="bpick ink" style="box-shadow:8px 8px 0 var(--ink)">{avatar('pat',62)}Pat's pick: The Office</div>
<div class="bwho">{who}</div>
<div class="btimer"><span>8</span></div></div>
<div class="bcard ink">{Q}</div>
<div class="banswers">{tiles}</div>"""
    return page("Host - Question (B: Pop sticker)", "tv", body, B_CSS)


def reveal_b():
    rows = []
    for i, (c, s, t) in enumerate(OPTIONS):
        pickers = PICKS[i]
        avs = "".join(avatar(p, 60) for p in pickers)
        fill = "var(--yellow)" if c == "yellow" else f"var(--{c})"
        if i == CORRECT:
            rows.append(f'<div class="brow win"><div class="stamp">CORRECT!</div><div class="let" style="background:#fff">{shape_svg(s,56,fill)}</div>'
                        f'<div class="txt">{t}</div><div class="cnt">{avs}{len(pickers)}</div></div>')
        else:
            rows.append(f'<div class="brow out"><div class="let">{shape_svg(s,46,fill)}</div>'
                        f'<div class="txt">{t}</div><div class="cnt">{avs}{len(pickers)}</div></div>')
    tix = "".join(
        f'<div class="tik">{avatar(p,62)}<div class="nm">{PLAYERS[p][0]}</div><div class="g {"zero" if g=="+0" else ""}">{g}</div></div>'
        for p, g in (("pat", "+820"), ("lauren", "+640"), ("kelly", "+0")))
    body = f"""<div class="stageB"></div><div class="dots"></div>
<div class="btop"><div class="bq ink" style="box-shadow:8px 8px 0 #fff">Q3 of 10</div>
<div class="bpick ink" style="box-shadow:8px 8px 0 var(--ink)">{avatar('pat',62)}Pat's pick: The Office</div></div>
<div class="bq2">{Q}</div>
<div class="bcol">{''.join(rows)}</div>
<div class="bside">
  <div class="note"><div class="hd">THE STORY BEHIND IT</div><p>{STORY}</p>
  <div class="src"><div class="whose">{avatar('pat',42,extra_style='box-shadow:0 0 0 3px var(--ink)')}Pat's pick: The Office</div><div>Source: {SOURCE}</div></div></div>
  <div class="tix">{tix}</div>
</div>"""
    return page("Host - Reveal (B: Pop sticker)", "tv", body, B_CSS)


# ---------------------------------------------------------------- 4. leaderboard
def leaderboard():
    css = r"""
.lb{position:absolute;inset:0;padding:70px 100px}
.lb h1{font-family:Fredoka;font-weight:700;font-size:96px;line-height:1;display:flex;align-items:baseline;gap:28px}
.lb h1 small{font-size:40px;color:hsl(262 60% 85%);font-weight:600}
.lbrows{margin-top:64px;display:flex;flex-direction:column;gap:34px}
.lbr{display:flex;align-items:center;gap:30px;height:170px}
.rank{width:120px;font-family:Fredoka;font-weight:700;font-size:110px;text-align:center;color:hsl(262 60% 85%)}
.lbr:first-child .rank{color:var(--yellow)}
.track{flex:1;height:150px;position:relative}
.fill{position:absolute;left:0;top:0;bottom:0;border-radius:36px;display:flex;align-items:center;gap:26px;padding:0 36px 0 14px;box-shadow:0 12px 0 rgb(0 0 0 / .3);animation:grow 1s cubic-bezier(.2,1.1,.3,1) both}
@keyframes grow{from{width:12%!important}}
.fill.pat{background:linear-gradient(90deg,hsl(195 90% 38%),var(--pat))}
.fill.lauren{background:linear-gradient(90deg,hsl(330 80% 46%),var(--lauren))}
.fill.kelly{background:linear-gradient(90deg,hsl(18 95% 44%),var(--kelly))}
.fill .nm{font-family:Fredoka;font-weight:700;font-size:64px;flex:1}
.fill .sc{font-family:Fredoka;font-weight:700;font-size:72px}
.gainc{font-family:Fredoka;font-weight:700;font-size:40px;background:var(--yellow);color:var(--ink);border-radius:999px;padding:10px 26px;box-shadow:0 6px 0 var(--yellow-d);margin-left:24px;white-space:nowrap}
.gainc.zero{background:hsl(262 40% 34%);color:hsl(262 30% 78%);box-shadow:none}
.move{font-family:Fredoka;font-weight:700;font-size:32px;color:var(--green-hi);margin-left:14px;width:90px}
.upnext{position:absolute;left:100px;right:100px;bottom:70px;display:flex;align-items:center;gap:26px;background:hsl(262 60% 24% / .85);border-radius:999px;padding:18px 22px 18px 40px}
.upnext .l{font-family:Fredoka;font-weight:600;font-size:36px;color:hsl(262 60% 85%)}
.upnext .t{font-family:Fredoka;font-weight:700;font-size:44px;display:flex;align-items:center;gap:16px;flex:1}
.upnext .go{font-family:Fredoka;font-weight:700;font-size:40px;background:var(--yellow);color:var(--ink);border-radius:999px;padding:16px 42px;box-shadow:0 8px 0 var(--yellow-d)}
.streak{display:inline-flex;align-items:center;gap:6px;font-family:Fredoka;font-weight:700;font-size:30px;background:rgb(0 0 0 / .22);border-radius:999px;padding:6px 18px}
"""
    data = [("pat", 2140, "+820", "&#9650;1", 100, "3 in a row"), ("lauren", 1980, "+640", "&#9660;1", 92, ""), ("kelly", 1120, "+0", "", 52, "")]
    rows = []
    for i, (p, sc, g, mv, w, st) in enumerate(data):
        mvhtml = f'<div class="move" style="color:{"var(--green-hi)" if "9650" in mv else "hsl(348 100% 70%)"}">{mv}</div>' if mv else '<div class="move"></div>'
        sthtml = f'<span class="streak">&#128293; {st}</span>' if st else ""
        rows.append(f'<div class="lbr"><div class="rank">{i+1}</div><div class="track"><div class="fill {p}" style="width:{w}%">'
                    f'{avatar(p,122)}<div class="nm">{PLAYERS[p][0]} {sthtml}</div><div class="sc">{sc:,}</div></div></div>'
                    f'<div class="gainc {"zero" if g=="+0" else ""}">{g}</div>{mvhtml}</div>')
    body = f"""<div class="stageA" style="position:absolute;inset:0"></div><div class="rays"></div>
<div class="lb">
  <h1>Leaderboard <small>after question 3 of 10</small></h1>
  <div class="lbrows" style="margin-right:0">{''.join(rows)}</div>
</div>
<div class="upnext"><span class="l">Up next</span><span class="t">{avatar('lauren',64)}Lauren's pick &middot; Harry Potter</span><span class="go">Next question &rarr;</span></div>"""
    return page("Host - Leaderboard", "tv", body, css)


# ---------------------------------------------------------------- 5. podium
def podium():
    css = r"""
.title{position:absolute;left:0;right:0;top:60px;text-align:center}
.title .k{font-family:Fredoka;font-weight:600;font-size:40px;color:hsl(262 60% 88%);letter-spacing:3px;text-transform:uppercase}
.title h1{font-family:Fredoka;font-weight:700;font-size:124px;line-height:1;margin-top:4px;color:var(--yellow);text-shadow:0 10px 0 hsl(36 100% 32%),0 0 60px hsl(42 100% 50% / .5)}
.pod{position:absolute;left:50%;transform:translateX(-50%);bottom:190px;display:flex;align-items:flex-end;gap:28px}
.col{width:390px;display:flex;flex-direction:column;align-items:center}
.col .nm{font-family:Fredoka;font-weight:700;font-size:56px;margin-top:16px}
.col .sc{font-family:Fredoka;font-weight:600;font-size:40px;color:hsl(262 60% 90%);margin-bottom:18px}
.block{width:100%;border-radius:30px 30px 0 0;display:flex;justify-content:center;padding-top:14px;font-family:Fredoka;font-weight:700;font-size:116px;line-height:1;color:rgb(255 255 255 / .92);text-shadow:0 8px 0 rgb(0 0 0 / .2)}
.block.pat{background:linear-gradient(180deg,var(--pat),hsl(200 90% 32%));height:250px}
.block.lauren{background:linear-gradient(180deg,var(--lauren),hsl(330 80% 40%));height:200px}
.block.kelly{background:linear-gradient(180deg,var(--kelly),hsl(18 95% 40%));height:150px}
.crown{position:absolute;top:-78px;left:50%;transform:translateX(-50%) rotate(-8deg)}
.awards{position:absolute;left:80px;right:80px;bottom:56px;display:flex;gap:24px;justify-content:center}
.aw{display:flex;align-items:center;gap:16px;background:#fff;color:var(--ink);border-radius:999px;padding:10px 30px 10px 12px;box-shadow:0 8px 0 var(--violet-dd)}
.aw .t{font-family:Fredoka;font-weight:700;font-size:30px;line-height:1.05}
.aw .t small{display:block;font-family:Nunito;font-weight:800;font-size:22px;color:hsl(262 30% 45%)}
.again{position:absolute;right:70px;top:70px;font-family:Fredoka;font-weight:700;font-size:36px;background:var(--yellow);color:var(--ink);border-radius:999px;padding:16px 36px;box-shadow:0 8px 0 var(--yellow-d)}
.floor{position:absolute;left:0;right:0;bottom:0;height:190px;background:linear-gradient(180deg,hsl(262 60% 22%),hsl(262 60% 12%))}
"""
    crown = '<svg class="crown" width="120" height="96" viewBox="0 0 120 96"><path d="M8 30 L34 56 L60 8 L86 56 L112 30 L102 88 L18 88 Z" fill="hsl(42 100% 50%)" stroke="hsl(36 100% 32%)" stroke-width="6" stroke-linejoin="round"/><circle cx="60" cy="8" r="8" fill="hsl(326 100% 74%)"/><circle cx="8" cy="30" r="7" fill="hsl(211 100% 60%)"/><circle cx="112" cy="30" r="7" fill="hsl(141 71% 48%)"/></svg>'

    def col(p, place, sc, size):
        c = crown if place == 1 else ""
        return (f'<div class="col pop"><div style="position:relative">{c}{avatar(p,size,extra_style="box-shadow:inset 0 -10px 0 rgb(0 0 0 / .18),0 0 0 10px #fff")}</div>'
                f'<div class="nm">{PLAYERS[p][0]}</div><div class="sc">{sc:,} pts</div><div class="block {p}">{place}</div></div>')
    awards = [
        ("lauren", "Fastest finger", "1.6s average"),
        ("pat", "Office oracle", "3 of 3 on The Office"),
        ("kelly", "Bravest guess", "Robert California, Q7"),
    ]
    aw = "".join(f'<div class="aw">{avatar(p,58,extra_style="box-shadow:none")}<div class="t">{t}<small>{s}</small></div></div>' for p, t, s in awards)
    body = f"""<div class="stageA" style="position:absolute;inset:0"></div><div class="rays"></div>
<div class="floor"></div>
{confetti(130, 1920, 1080, seed=11, big=1.5)}
<div class="title"><div class="k">Final results</div><h1>Pat wins!</h1></div>
<div class="again">Play again</div>
<div class="pod">{col('lauren',2,6980,140)}{col('pat',1,7460,170)}{col('kelly',3,4310,124)}</div>
<div class="awards">{aw}</div>"""
    return page("Host - Final podium", "tv", body, css)


# ---------------------------------------------------------------- phone screens
PHONE_CSS = r"""
.pbg{position:absolute;inset:0;background:
  radial-gradient(420px 380px at 0% 105%, hsl(326 100% 60% / .5), transparent 60%),
  radial-gradient(380px 360px at 110% -5%, hsl(211 100% 55% / .45), transparent 60%),
  var(--night)}
.phd{position:absolute;left:18px;right:18px;top:18px;display:flex;align-items:center;gap:10px}
.phd .q{font-family:Fredoka;font-weight:700;font-size:20px;background:#fff;color:var(--violet-d);border-radius:999px;padding:6px 16px;box-shadow:0 4px 0 var(--violet-dd)}
.phd .me{margin-left:auto;display:flex;align-items:center;gap:8px;font-family:Fredoka;font-weight:600;font-size:20px}
.phd .t{width:56px;height:56px;border-radius:50%;background:conic-gradient(var(--yellow) 0 62%, hsl(262 50% 30%) 62%);display:flex;align-items:center;justify-content:center}
.phd .t span{width:44px;height:44px;border-radius:50%;background:var(--night);display:flex;align-items:center;justify-content:center;font-family:Fredoka;font-weight:700;font-size:24px;color:var(--yellow)}
.pdrain{position:absolute;left:0;right:0;top:0;height:8px;background:hsl(262 60% 10%)}
.pdrain b{display:block;height:100%;width:62%;background:var(--yellow)}
"""


def phone_answer():
    css = PHONE_CSS + r"""
.pq{position:absolute;left:20px;right:20px;top:92px;font-family:Fredoka;font-weight:600;font-size:22px;line-height:1.2}
.ptag{display:inline-flex;align-items:center;gap:8px;font-family:Fredoka;font-weight:600;font-size:16px;background:var(--pat);color:#04252c;border-radius:999px;padding:3px 12px 3px 4px;margin-bottom:10px}
.pgrid{position:absolute;left:16px;right:16px;bottom:22px;top:262px;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:16px 14px}
.pgrid .tile{flex-direction:column;justify-content:center;gap:14px;padding:12px;font-size:23px;line-height:1.1;text-align:center;border-radius:24px;box-shadow-offset:0}
.pgrid .tile.red{box-shadow:0 8px 0 var(--red-d)} .pgrid .tile.blue{box-shadow:0 8px 0 var(--blue-d)}
.pgrid .tile.yellow{box-shadow:0 8px 0 var(--yellow-d)} .pgrid .tile.green{box-shadow:0 8px 0 var(--green-d)}
.pgrid .shape{width:76px;height:76px;border-radius:18px}
"""
    tiles = "".join(
        f'<div class="tile {c}"><div class="shape">{shape_svg(s,46,"var(--ink)" if c=="yellow" else "#fff")}</div>{t}</div>'
        for c, s, t in OPTIONS)
    body = f"""<div class="pbg"></div><div class="pdrain"><b></b></div>
<div class="phd"><div class="q">3 / 10</div><div class="me">{avatar('lauren',34,extra_style='box-shadow:0 0 0 3px #fff;font-size:18px')}1,340</div><div class="t"><span>12</span></div></div>
<div class="pq"><div class="ptag">{avatar('pat',24,extra_style='box-shadow:none;font-size:13px')}Pat's pick &middot; The Office</div><div>{Q}</div></div>
<div class="pgrid">{tiles}</div>"""
    return page("Phone - Answer", "phone", body, css)


def phone_locked():
    css = PHONE_CSS + r"""
.lk{position:absolute;inset:0;background:radial-gradient(500px 500px at 50% 35%, hsl(348 100% 66%), var(--red-d) 75%)}
.lkrays{position:absolute;inset:-60%;background:repeating-conic-gradient(from 0deg at 50% 50%, rgb(255 255 255 / .07) 0 8deg, transparent 8deg 20deg);animation:spin 60s linear infinite}
.lkc{position:absolute;left:0;right:0;top:150px;display:flex;flex-direction:column;align-items:center;text-align:center;padding:0 24px}
.big{width:190px;height:190px;border-radius:44px;background:rgb(0 0 0 / .16);display:flex;align-items:center;justify-content:center;transform:rotate(-6deg);box-shadow:0 10px 0 rgb(0 0 0 / .18)}
.lkc h1{font-family:Fredoka;font-weight:700;font-size:58px;margin-top:34px;line-height:1;text-shadow:0 5px 0 rgb(0 0 0 / .2)}
.lkc .ans{font-family:Fredoka;font-weight:600;font-size:28px;margin-top:14px;background:rgb(0 0 0 / .2);border-radius:999px;padding:8px 22px}
.lkc .tm{font-weight:800;font-size:20px;margin-top:12px;opacity:.9}
.wait{position:absolute;left:20px;right:20px;bottom:34px;background:rgb(0 0 0 / .22);border-radius:26px;padding:18px 20px;display:flex;flex-direction:column;align-items:center;gap:14px}
.wait .l{font-family:Fredoka;font-weight:600;font-size:21px}
.wait .r{display:flex;gap:18px}
.wait .av .tick{box-shadow:0 0 0 3px var(--red-d)}
.lock{position:absolute;right:-14px;top:-14px;width:62px;height:62px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;transform:rotate(10deg);box-shadow:0 5px 0 rgb(0 0 0 / .2)}
"""
    lock = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="hsl(348 75% 40%)" stroke-width="3" stroke-linecap="round"><rect x="4" y="11" width="16" height="10" rx="2.5" fill="hsl(348 75% 40%)"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
    who = "".join(avatar(p, 54, ticked=(p != "kelly"), extra_style="box-shadow:0 0 0 3px #fff;font-size:24px") for p in ("pat", "lauren", "kelly"))
    body = f"""<div class="lk"></div><div class="lkrays"></div>
<div class="pdrain" style="background:rgb(0 0 0 / .25)"><b style="width:48%;background:#fff"></b></div>
<div class="phd"><div class="q" style="color:var(--red-d);box-shadow:0 4px 0 rgb(0 0 0 / .25)">3 / 10</div><div class="me">{avatar('lauren',34,extra_style='box-shadow:0 0 0 3px #fff;font-size:18px')}1,340</div></div>
<div class="lkc"><div class="big pop" style="position:relative">{shape_svg('triangle',120)}<div class="lock">{lock}</div></div>
<h1>Locked in!</h1><div class="ans">George Howard Skub</div><div class="tm">Answered in 4.2s &middot; no take-backs</div></div>
<div class="wait"><div class="l">Waiting on Kelly&hellip;</div><div class="r">{who}</div></div>"""
    return page("Phone - Locked in", "phone", body, css)


def phone_reveal():
    css = PHONE_CSS + r"""
.rv{position:absolute;inset:0;background:radial-gradient(520px 520px at 50% 25%, hsl(141 71% 50%), hsl(145 75% 26%) 80%)}
.rvc{position:absolute;left:0;right:0;top:78px;display:flex;flex-direction:column;align-items:center;text-align:center}
.chk{width:120px;height:120px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 0 hsl(145 75% 20%)}
.rvc h1{font-family:Fredoka;font-weight:700;font-size:50px;margin-top:18px;line-height:1;text-shadow:0 4px 0 rgb(0 0 0 / .18)}
.gain{font-family:Fredoka;font-weight:700;font-size:84px;line-height:1;margin-top:12px;color:var(--yellow);text-shadow:0 6px 0 hsl(36 100% 28%)}
.gain small{font-size:36px}
.stand{display:flex;gap:10px;margin-top:18px}
.stand span{font-family:Fredoka;font-weight:600;font-size:22px;background:rgb(0 0 0 / .22);border-radius:999px;padding:8px 18px}
.stand span.hi{background:#fff;color:var(--green-d)}
.ctx{position:absolute;left:16px;right:16px;bottom:22px;background:#fff;color:var(--ink);border-radius:26px;padding:18px 20px 16px;box-shadow:0 8px 0 hsl(145 75% 18%)}
.ctx .hd{font-family:Fredoka;font-weight:700;font-size:15px;color:var(--violet-d);letter-spacing:1px;text-transform:uppercase;display:flex;align-items:center;gap:8px}
.ctx .hd i{font-style:normal;width:26px;height:26px;border-radius:8px;background:var(--yellow);display:flex;align-items:center;justify-content:center;font-size:17px;transform:rotate(-8deg)}
.ctx p{font-weight:800;font-size:18px;line-height:1.35;margin-top:10px}
.ctx .ans{font-family:Fredoka;font-weight:600;font-size:17px;margin-top:10px;color:hsl(262 25% 40%)}
.ctx .ans b{color:var(--green-d)}
"""
    body = f"""<div class="rv"></div>{confetti(40, 390, 844, seed=5, big=0.8)}
<div class="phd"><div class="q" style="color:var(--green-d);box-shadow:0 4px 0 rgb(0 0 0 / .25)">3 / 10</div><div class="me">{avatar('lauren',34,extra_style='box-shadow:0 0 0 3px #fff;font-size:18px')}1,980</div></div>
<div class="rvc"><div class="chk pop">{TICK.format(s=74).replace('stroke="#fff"','stroke="hsl(145 75% 30%)"')}</div>
<h1>Correct!</h1><div class="gain">+640 <small>pts</small></div>
<div class="stand"><span class="hi">2nd of 3</span><span>160 behind Pat</span></div></div>
<div class="ctx"><div class="hd"><i>?</i>The story behind it</div>
<p>Toby was on the jury that convicted him, and spent seasons insisting they got the wrong guy.</p>
<div class="ans">Answer: <b>George Howard Skub</b> &middot; Pat's pick</div></div>"""
    return page("Phone - Reveal result", "phone", body, css)


# ---------------------------------------------------------------- index
SCREENS = [
    ("01-host-lobby", "Host TV", "1. Lobby", lobby, "tv"),
    ("02a-host-question-stage", "Host TV", "2. Question, direction A: Stage", question_a, "tv"),
    ("02b-host-question-pop", "Host TV", "2. Question, direction B: Pop sticker", question_b, "tv"),
    ("03a-host-reveal-stage", "Host TV", "3. Reveal + story, direction A: Stage", reveal_a, "tv"),
    ("03b-host-reveal-pop", "Host TV", "3. Reveal + story, direction B: Pop sticker", reveal_b, "tv"),
    ("04-host-leaderboard", "Host TV", "4. Leaderboard", leaderboard, "tv"),
    ("05-host-podium", "Host TV", "5. Final podium", podium, "tv"),
    ("06-phone-answer", "Phone", "6. Answer", phone_answer, "phone"),
    ("07-phone-locked", "Phone", "7. Locked in", phone_locked, "phone"),
    ("08-phone-reveal", "Phone", "8. Reveal result", phone_reveal, "phone"),
]


def card(slug, label, kind="tv"):
    return f'<a class="c {kind}" href="{slug}.html"><img src="screens/{slug}.png" alt="{label}"><span>{label}</span></a>'


def section(num, title, question, body, cards, note=""):
    note_html = f'<p class="note">{note}</p>' if note else ""
    return f"""<section><div class="hd"><span class="n">{num}</span><div><h2>{title}</h2><p class="q">{question}</p></div></div>
<div class="body">{body}</div><div class="g">{''.join(cards)}</div>{note_html}</section>"""


THEMES = [
    ("D4a", "D4a, rays and glow", "Slow light rays plus a pink glow bottom-left and a pale blue glow top-right. The version you liked.",
     "15d4a-host-question-texture", "16d4a-host-reveal-texture", "Baseline"),
    ("D4c", "+ dot grid from B", "D4a with B's even dot grid across the whole cobalt background, in light dots instead of dark.",
     "15d4c-host-question-texture", "16d4c-host-reveal-texture", "+ dot grid"),
    ("D4d", "+ confetti specks", "D4a with scattered tilted confetti (bars, dots, squares, squiggles in pink, gold, tomato, lilac, white), kept off the text.",
     "15d4d-host-question-texture", "16d4d-host-reveal-texture", "+ confetti"),
]


def index():
    rows = []
    for letter, name, desc, q, r, label in THEMES:
        tag = f'<span class="tag">{label}</span>' if label else ""
        rows.append(f"""<section><div class="hd"><div class="n">{letter}</div><div><h2>{name} {tag}</h2><p class="d">{desc}</p></div></div>
<div class="g"><a class="c" href="{q}.html"><img src="screens/{q}.png" alt="{name} question"><span>Question</span></a>
<a class="c" href="{r}.html"><img src="screens/{r}.png" alt="{name} reveal"><span>Reveal + story behind it</span></a></div></section>""")
    return f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>AI Trivia: D4 textures</title>{FONTS}
<style>
body{{margin:0;font-family:Nunito,sans-serif;background:hsl(258 40% 10%);color:#fff;padding:48px 56px;max-width:1400px}}
h1{{font-family:Fredoka;font-size:48px;margin:0 0 8px}} .lead{{color:hsl(262 40% 82%);font-size:19px;margin:0 0 36px}}
section{{background:hsl(258 35% 16%);border-radius:24px;padding:28px 34px;margin-bottom:30px}}
.hd{{display:flex;gap:20px;align-items:center}}
.n{{flex:none;min-width:64px;padding:0 10px;box-sizing:border-box;height:64px;border-radius:50%;background:hsl(42 100% 50%);color:hsl(258 62% 12%);font:700 34px Fredoka;display:flex;align-items:center;justify-content:center}}
h2{{font-family:Fredoka;font-size:34px;margin:0;display:flex;align-items:center;gap:14px}}
.tag{{font-size:16px;font-weight:600;background:hsl(326 100% 70%);color:hsl(258 62% 12%);border-radius:999px;padding:4px 14px}}
.d{{margin:4px 0 0;color:hsl(262 30% 86%);font-size:18px}}
.g{{display:flex;flex-wrap:nowrap;gap:24px;margin-top:22px}}
.c{{display:flex;flex-direction:column;gap:8px;text-decoration:none;color:#fff;font-family:Fredoka;font-size:19px}}
.c img{{width:560px;height:315px;border-radius:14px;box-shadow:0 8px 0 hsl(262 60% 6%);display:block}}
.c:hover img{{outline:4px solid hsl(42 100% 50%)}}
</style></head><body>
<h1>AI Trivia: D4 background texture</h1>
<p class="lead">Same D4 layout and colors; only the cobalt background texture changes. Tiles and the story block stay flat. Click a screen to open it full size. Story text and source are placeholders, not fact-checked.</p>
{''.join(rows)}</body></html>"""


if __name__ == "__main__":
    from themes_cde import THEME_SCREENS
    from themes_d import D_SCREENS
    from themes_d45 import D45_SCREENS
    for slug, _, _, fn, _ in SCREENS + THEME_SCREENS + D_SCREENS + D45_SCREENS:
        (OUT / f"{slug}.html").write_text(fn(), encoding="utf-8")
    (OUT / "index.html").write_text(index(), encoding="utf-8")
    print("wrote", len(SCREENS) + 1, "files")
