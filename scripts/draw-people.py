#!/usr/bin/env python3
"""Vẽ hai bộ nhân vật pixel "office" (dân văn phòng) và "workers" (công nhân) rồi xuất sprite sheet PNG.
    python3 scripts/draw-people.py [--preview anh.png]
Ghi assets/characters/<bộ>/<nhân vật>.png và assets/characters/<bộ>.js. Chuẩn sheet: docs/CHARACTERS.md mục 7.
Hình là chuỗi ký tự, mỗi ký tự một màu trong bảng màu (pal); '.' trong suốt. Tọa độ (x, y) tính từ góc trên trái khung 32x32.
"""
import json, struct, sys, zlib
from pathlib import Path

N = 32
ROOT = Path(__file__).resolve().parent.parent
STATES = {'idle': (4, 8), 'think': (3, 4), 'type': (7, 4), 'wait': (4, 2), 'done': (4, 2), 'panic': (8, 2)}  # fps, số frame
INK, SKIN_INK, WOOD_INK, GOLD_INK = '#241B33', '#6B3340', '#35190F', '#5A3210'

# ---------- màu ----------
def rgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
def mix(a, b, t): return '#%02X%02X%02X' % tuple(round(u + (v - u) * t) for u, v in zip(rgb(a), rgb(b)))
FIXED = {'s': '#F2B79B', 'S': '#FFE3CC', 'p': '#FFA9A6', 'M': '#A83A55', 'X': INK, 'W': '#FFFFFF', 'i': '#D5DBEA', 'l': '#9AA4C4',
         'k': '#94582F', 'K': '#C98746', 'x': '#3A3350', 'q': '#6E6494', 'G': '#5FF0B0', 'g': '#35B38A', 'R': '#FF5C6E', 'r': '#C93A58',
         'a': '#E08F2C', 'Y': '#FFCB45', 'y': '#FFF0A8', 'o': '#7FD6FF'}
def pal(hair, top, trim, shoes, pants):
    """1-4 tóc hoặc mũ (tối → sáng), 5-8 áo, d c e điểm nhấn, t T quần, b B n giày."""
    deep, p = '#2A1650', dict(FIXED)
    for keys, c in (('1234', hair), ('5678', top)):
        p.update(zip(keys, (mix(c, deep, .42), mix(c, deep, .2), c, mix(c, '#FFFFFF', .45))))
    p.update(d=mix(trim, deep, .25), c=trim, e=mix(trim, '#FFFFFF', .6), t=mix(pants, deep, .22), T=pants,
             b=mix(shoes, deep, .4), B=shoes, n=mix(shoes, '#FFFFFF', .3), hair_ink=mix(hair, '#1A0F33', .78))
    return p
RAMPS = {'skin': 'Ssp', 'hair': '3214', 'top': '7658', 'pants': 'Tt', 'shoes': 'Bbn', 'accent': 'cde'}  # màu gốc đứng đầu

# ---------- khung vẽ ----------
class Frame:
    def __init__(s, p): s.p, s.g = p, [[None] * N for _ in range(N)]
    def put(s, art, x, y, ink=None):
        px = {(x + i, y + j): s.p[c] for j, row in enumerate(art.strip('\n').split('\n')) for i, c in enumerate(row) if c not in '. '}
        if ink:
            for a, b in px:
                for q in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
                    if q not in px: s.dot(*q, s.p.get(ink, ink))
        for (a, b), c in px.items(): s.dot(a, b, c)
    def dot(s, x, y, c):
        if 0 <= x < N and 0 <= y < N: s.g[y][x] = c
    def group(s, parts, ink):  # một viền chung quanh cả nhóm
        for q in parts: s.put(*q, ink)
        for q in parts: s.put(*q)

# ---------- mặt ----------
FACE = 's' * 17 + '\n' + ('s' + 'S' * 16 + '\n') * 5 + 's' + 'S' * 15 + 's\n.s' + 'S' * 13 + 's.\n...ss' + 'S' * 8 + 's...'
EYES = {'open': ('XWX\nXXX\nXXX',) * 2, 'blink': ('...\n...\nXXX',) * 2, 'up': ('XWW\nXXW\nXXX',) * 2,
        'happy': ('.X.\nX.X\nX.X',) * 2, 'hard': ('XX.\nXXX\n.XX', '.XX\nXXX\nXX.'), 'squeeze': ('XX.\n..X\nXX.', '.XX\nX..\n.XX'),
        'sleepy': ('sss\nXXX\nXXX',) * 2, 'wide': ('XXX\nXWX\nXXX',) * 2}
MOUTHS = {'flat': '.MMM', 'talk': '.MM\n.MM', 'grin': 'MMMMM\n.MRM', 'wavy': 'M.M.M\n.M.M', None: None}
def face(f, eyes, mouth, ey=16, blush=True):
    f.put(FACE, 8, 14, SKIN_INK)
    if blush: f.put('ppp', 9, 19); f.put('ppp', 22, 19)
    for x, art in zip((12, 19), EYES[eyes]): f.put(art, x, ey - (eyes == 'up'))
    f.put('sS\n.s', 16, 18)
    if MOUTHS[mouth]: f.put(MOUTHS[mouth], 14, 21 if mouth == 'flat' else 20)
def ear(f): f.put('.SS\nSsS\nSsS\n.SS', 5, 16, SKIN_INK); f.put('SS\nSS', 8, 17)
def glasses(f, c):
    for x in (11, 18): f.put(f'{c * 5}\n' + f'{c}...{c}\n' * 3 + c * 5, x, 15)
    f.put(c * 2, 16, 16); f.put(c * 3, 8, 16)

# ---------- tóc, mũ ----------
CAP = '''
.........33333333
......33333333333333
.....3333333333333333
....233333444443333333
...23333443333444333333
...233333333333344333333
..2233333333333333333333
..22333333333333333333333
..22333333333333333333333
'''
SIDE = '.223334\n1223334\n122334\n12233\n.1223\n..122\n...1'
LOCK = '33\n33\n23\n23\n.2'
FRINGE = {'spike': '23344433344433332\n22334332334333322\n122332s12332s1331\nS12sSSSs12sSSs12S',
          'sweep': '23334444433333332\n22333333444333332\n1222333333333s332\n112sSs2222sSSSs22'}
def hair(f, fringe, extra=()):
    f.group([(SIDE, 2, 12), (LOCK, 25, 12), (CAP, 2, 3), *extra], 'hair_ink')
    f.put(FRINGE[fringe], 8, 12); f.put(SIDE, 2, 12); f.put(LOCK, 25, 12)
HARDHAT = '''
..........4433
.......33344333333
.....333334433333333
....23333344333333333
...2333443443333333333
..22334433443333333333
..223344334433333333333
..223333334433333333333
..223333333333333333333
.12222222222222222222222
1222233333333333333333333333
.111111111111111111111111111
'''
def hardhat(f, burn, dy=0):
    """burn: hai ký tự màu tóc mai. dy < 0: mũ nảy lên."""
    a, b = burn
    f.put(f'{a}{b * 3}\n{a}{b * 3}\n{a}{b * 2}\n.{a}{b}\n.{a}', 5, 13, INK); ear(f)
    if dy: f.put('S' * 17 + '\n' + b * 17 + '\n' + b * 17, 8, 11, INK); f.put('S' * 17, 8, 14)
    f.put(HARDHAT, 2, 1 + dy, INK)

# ---------- thân, tay ----------
PANTS = '.tTTTTTTTT\n.tTTTttTTT'
def body(f, top):
    for x in (11, 16): f.put('BBn.\nbBBn', x, 29, INK)
    f.put(top + '\n' + PANTS, 9, 23, INK)
def hand(f, x, y, glove=False): f.put('KK\nkK' if glove else 'SS\nsS', x, y, WOOD_INK if glove else SKIN_INK)
def arm(f, x=20, y=24, sleeve='76'): f.put('.7777\n66777'.translate(str.maketrans('76', sleeve)), x, y, INK)
def arm_up(f, sleeve='76'): f.put('....77\n..7777\n.67777\n6677..'.translate(str.maketrans('76', sleeve)), 19, 21, INK)

# ---------- đồ giơ lên, dấu hiệu chung cho mọi nhân vật ----------
def sign(f, up, **k):
    arm_up(f, k.get('sleeve', '76')); f.put('kK\n' * 9 + 'kK', 27, 10 - up, WOOD_INK)
    f.put('RRRRRRRR\n' + 'RRRWWRRR\n' * 4 + 'RRRRRRRR\nRRRWWRRR\nrrrrrrrr', 23, 3 - up, INK); hand(f, 26, 19 - up, k.get('glove'))
def star(f, up, **k):
    arm_up(f, k.get('sleeve', '76')); hand(f, 26, 18 - up, k.get('glove'))
    f.put('...y...\n...Y...\n.yYYYY.\nyYYYYYa\n.YYYYa.\n.YYaYa.\n.Ya.aa.', 23, 9 - up, GOLD_INK)
def idea(f, i):  # ba chấm rồi bóng đèn
    if i > 0: f.put('YY\nYa', 27, 10, INK)
    if i == 2: f.put('.YY\nYYY\nYYa', 28, 5, INK)
    if i == 3: f.put('.YYY.\nYyyYY\nYyYYY\n.YYY.\n.lll.', 26, 3, INK)
def hands_on_face(f, i, glove=False):
    hand(f, 8 + i, 20, glove); hand(f, 23 + i, 20, glove)
    f.put('.o\noo\noW', 28, 14 + i * 2, INK); f.put('.o\noo', 1, 12 + i * 3, INK)

# mỗi nhân vật: vẽ frame i của trạng thái s. eyes/mouth mặc định theo trạng thái
MOOD = {'idle': ('open', 'flat'), 'think': ('up', 'flat'), 'type': ('hard', 'flat'), 'wait': ('open', 'talk'), 'done': ('happy', 'grin'), 'panic': ('squeeze', 'wavy')}
def mood(s, i): return ('blink', 'flat') if s == 'idle' and i == 7 else MOOD[s]
def common(f, s, i, **k):
    """Phần giống nhau của mọi nhân vật; True nếu trạng thái này không cầm đồ nghề."""
    if s == 'wait': sign(f, i, **k)
    elif s == 'done': star(f, i, **k)
    elif s == 'panic': hands_on_face(f, i, k.get('glove'))
    return s in ('wait', 'done', 'panic')

# ---------- văn phòng ----------
def dev(f, s, i):
    body(f, '.777WW77778\n.6777WW7778\n.6777777777\n.6677777777')
    e, m = mood(s, i); face(f, 'open' if s == 'type' else e, m); hair(f, 'spike'); glasses(f, 'q')
    f.put('.........qqqqqqqqqq\n......qqqxxxxxxxxxqqq\n....qqxxx\n...qxx\n..qx\n..qx\n' + '.qx\n' * 5 + '.qx', 2, 2, INK)
    f.put('.qqqq\nqxxxxx\nqxccxx\nqxccxx\nqxddxx\n.xxxx', 2, 14, INK)
    if common(f, s, i): return
    code = ['ccxeexxxx', 'xxcccxxxx', 'eexxcxxxx', 'xcccxeexx', 'xxeeexccx', 'cxxccxxxx']
    n = i if s == 'type' else 0
    f.put('iiiiiiiiiii\n' + ''.join(f'i{code[(n + r) % 6]}l\n' for r in range(4)) + 'lllllllllll', 20, 24, INK)
    if s == 'type': hand(f, 18 + i % 2, 26 + i % 2); f.put('e' if i % 2 else 'c', 29, 21 - i % 2)
    else: hand(f, 19, 26)
    if s == 'think': idea(f, i)

def boss(f, s, i):
    body(f, '.77WWRRWW78\n.677WRRW778\n.6677RR7777\n.667Y777777')
    e, m = mood(s, i); face(f, e, m if m in ('grin', 'talk', 'wavy') else None)
    f.put(CAP.translate(str.maketrans('324', 'SsW')), 2, 3, SKIN_INK); f.put(('S' * 17 + '\n') * 3, 8, 12)
    f.put('.33\n2333\n2333\n2333\n2233\n.223\n..22', 4, 11, 'hair_ink'); f.put(LOCK, 25, 12, 'hair_ink'); ear(f)
    b = {'type': 1, 'panic': -1, 'done': -1}.get(s, 0)
    f.put('3333', 11, 14 + min(b, 0)); f.put('3333', 19, 14 + min(b, 0))
    f.put('..33.33..\n.3333333.\n223323322\n2.......2', 12, 19)
    f.put('MMM', 15, 21) if m == 'flat' else f.put('MMM\nMRM', 15, 21)
    if common(f, s, i): return
    if s == 'type':  # đóng dấu
        down = i >= 2
        f.put('WWWWWWWWW\nWllllWWWi\nWWWWWWWWi\niiiiiiiii', 21, 27, INK)
        if i != 2: f.put('RR.R\nR.RR', 25, 28)
        y = 21 if down and i == 2 else 16 if i == 1 else 18
        f.put('.KK.\n.KK.\nKKKK\nRRRR\nrrrr', 25, y + 1, WOOD_INK); arm(f, 20, y + 2 if y > 18 else 23); hand(f, 26, y)
        if i == 2: f.put('Y....Y', 24, 25)
        return
    f.put('...kk..\n..k..k.', 24, 22, WOOD_INK); f.put('KKKKKKKKK\nKKKKaKKKK\nkkkkYkkkk\nKKKKKKKKK\nKKKKKKKKK\nkkkkkkkkk', 22, 25, WOOD_INK)
    arm(f, 19, 23); hand(f, 24, 23)
    if s == 'think': idea(f, i)

def acct(f, s, i):
    body(f, '.677WccW778\n.677WdcW778\n.aa7WccW7aa\n.6677cc7777')
    e, m = mood(s, i); face(f, 'open' if s == 'type' else e, m); hair(f, 'sweep'); ear(f); glasses(f, 'r')
    if common(f, s, i): return
    f.put('RRRRRRRRRR\nWWWWWWWWWr\nYYYYYYYYYY\nWWWWWWWWWa\noooooooooo\nWWWWWWWWWl\nGGGGGGGGGG\nWWWWWWWWWg', 21, 22, INK)
    if s == 'type':  # giở từng tờ
        x, y, t = [(22, 18, 'WWWWWWWW\nWllllWWW\nWWWWWWWi'), (25, 11, 'WWWWW\nWllWW\nWlllW\nWWWWi'), (28, 5, 'WWW\nWlW\nWlW\nWWi'), (30, 1, 'WW\nWl')][i]
        f.put(t, x, y, INK); hand(f, 20 + (i in (1, 2)) * 2, 25 - (i in (1, 2)) * 5)
    else: hand(f, 20, 26)
    if s == 'think': idea(f, i)

def sleepy(f, s, i):
    body(f, '.777cWWc778\n.6777cc7778\n.6677cc7777\n.667WWWW777')
    e, m = mood(s, i); face(f, {'open': 'sleepy' if s == 'idle' else 'open', 'hard': 'wide'}.get(e, e), m)
    hair(f, 'spike', [('.33....33\n..33.333.\n..3333333', 10, 1), ('33.\n.333', 2, 8), ('.3\n33', 24, 7)]); ear(f)
    if common(f, s, i): return
    if s == 'type':  # ghi chép lia lịa
        f.put('KKKKKKKKKKK\nyyyyyyyyyyy\nyllllyyyyyy\nyyyyyyyyyyy\nyyyyyyyyyyy\naaaaaaaaaaa', 20, 25, INK)
        f.put('l' * (2 + i * 2), 21, 29)
        x = 22 + i * 2; f.put('...RR\n..cc.\n.cc..\ncc...\nX....', x - 1, 24 - (i % 2), None); f.put('..Rr\n.cd\ncd', x + 1, 22 - i % 2, INK); hand(f, x, 25 - i % 2)
        return
    f.put('WWWWWW..\nWccWWWWW\nWccWWW.W\nWccWWWWW\niiiiii..', 23, 22, INK)
    n = i // 2 % 2 if s == 'idle' else i % 2
    f.put('.l\nl.\n.l' if n else 'l.\n.l\nl.', 24, 17); f.put('l.\n.l\nl.' if n else '.l\nl.\n.l', 27, 17)
    arm(f, 18, 24); hand(f, 22, 24)
    if s == 'think': idea(f, i)

# ---------- công nhân ----------
def hop(s, i): return -i if s == 'panic' else 0  # mũ nảy 1 ô; cao hơn là chóp mũ bị cắt
def builder(f, s, i):
    body(f, '.77YTTTTY78\n.77YYTTYY78\n.WWWWWWWWWW\n.67YYTTYY77')
    e, m = mood(s, i); face(f, e, m); hardhat(f, 'kK', hop(s, i)); f.put('kkk', 12, 14); f.put('kkk', 19, 14)
    if common(f, s, i, sleeve='Tt'): return
    if s == 'type' and i < 2:  # vung lên
        f.put('kK\n' * 9 + 'kK', 27, 10, WOOD_INK); f.put('.iiiii.\niWWiiil\niiiiiil\nlllllll', 24, 6 + (i == 0), INK); arm_up(f, 'Tt'); hand(f, 26, 18)
    elif s == 'type':  # nện xuống
        f.put('KKKKKKKK\nkkkkkkkk', 24, 30, WOOD_INK); f.put('KKKKKK\nkkkkkk', 21, 23, WOOD_INK)
        f.put('.ii\niWi\niWi\niii\niil\nlll', 27, 21 + (i == 3) * -1, INK); arm(f, 17, 23, 'Tt'); hand(f, 21, 23)
        f.put('ll\nll', 28, 28)
        if i == 2:
            for x, y in ((25, 28), (31, 27), (24, 26), (31, 24)): f.dot(x, y, f.p['Y'])
            f.put('y', 26, 27)
    else:
        f.put('kK\n' * 11 + 'kK', 28, 19, WOOD_INK); f.put('.iiiiii\niWWiiii\niiiiiii\nlllllll', 25, 15, INK); arm(f, 21, 24, 'Tt'); hand(f, 27, 24)
    if s == 'think': idea(f, i)

def engineer(f, s, i):
    body(f, '.777WRRW778\n.6777RR7778\n.6677RR7777\n.66W77777Y7')
    e, m = mood(s, i); face(f, 'open' if s == 'type' else e, m); hardhat(f, 'xx', hop(s, i)); f.put('cc\ncc', 14, 7 + hop(s, i)); glasses(f, 'c')
    if common(f, s, i): return
    lines = ['WWW.WWWW', 'W.W.W..W', 'W.WWW..W', 'W......W', 'WWWWWWWW']
    n = (i + 1) * 10 if s == 'type' else 99  # nét vẽ hiện dần
    done, rows = 0, []
    for row in lines:
        rows.append('d' + ''.join(c if c == 'W' and (done := done + 1) <= n * .6 else 'c' for c in row) + 'cc')
    f.put('eWWWWWWWWWe\n' + '\n'.join(rows) + '\neWWWWWWWWWe', 20, 23, INK); hand(f, 19, 26)
    if s == 'type':
        x, y = [(23, 21), (26, 23), (24, 24), (27, 25)][i]
        f.put('...Rr\n..YYa\n.YYa\nYYa\nX', x, y - 4, WOOD_INK); hand(f, x + 2, y - 1)
    if s == 'think': idea(f, i)

MASK = '''
.qqqqqqqqqqqqqqqqq
qqllqqqqqqqqqqqqqq
qlqqqqqqqqqqqqqqqq
qqxxxxxxxxxxxxxxxq
qqxXXXXXXXXXXXXXxq
qqxXXXXXXXXXXXXXxq
qqxXXXXXXXXXXXXXxq
qqxxxxxxxxxxxxxxxq
qxqqqqqqqqqqqqqqqq
.xxqqqqlqlqlqqqqq
...xxqqqqqqqqqq
'''
def welder(f, s, i):
    body(f, '.7777777778\n.67kkkkkk78\n.67kkkkkk77\n.67kkaakk77')
    e, m = mood(s, i); face(f, e, m); hardhat(f, 'kK', hop(s, i))
    if s in ('wait', 'done', 'panic'):  # lật mặt nạ lên để thấy mặt
        f.put('.qqqqqqqqqqqqqqqqq\nqllqqqqqqqqqqqqqqq\nqqxxxxxxxxxxxxxxxq\nqqxXXXXXXXXXXXXXxq\nqqxxxxxxxxxxxxxxxq\nxqqqqqqqqqqqqqqqqx', 9, 5 + hop(s, i), INK)
        f.put('kkk', 12, 14); f.put('kkk', 19, 14)
        common(f, s, i, glove=True); return
    f.put(MASK, 8, 12, INK)
    if s == 'type':
        f.put(['aYy\n.aY', 'Yy\n.Y', 'aYyy\n.aYY', 'Y'][i], 18, 16); f.put(['.a\naY', 'a', 'aY\nYY', '.a'][i], 12, 17)
    elif not (s == 'idle' and i == 7): f.put('ooo\noo', 13, 16); f.put('ooo\noo', 19, 16)  # ánh kính, tắt khi chớp mắt
    arm(f, 19, 25); hand(f, 23, 24, True); f.put('ll...\n.lii.\n..iiY', 24, 22, INK)
    if s == 'type':
        f.put(['..e..\n.YWY.\neWWWe\n.YWY.\n..e..', '.e.e.\ne.Y.e\n.YWY.\ne.Y.e\n.e.e.', 'e.y.e\n.yWy.\nyWWWy\n.yWy.\ne.y.e', '..Y..\n..W..\nYWWWY\n..W..\n..Y..'][i].replace('e', 'a'), 27, 22)
        for x, y in [((31, 19), (26, 29)), ((29, 18), (30, 29)), ((26, 20), (31, 30)), ((30, 20), (28, 30))][i]: f.dot(x, y, f.p['Y'])
    if s == 'think': idea(f, i)

BEARD = '''
kk
kkK.............
kkKK.........KKK
kkKKKKKKKKKKKKK
kkKKKKKKKKKKKKKKK
.kkKKKKKKKKKKKKK
.kkKKKKKKKKKKKK
..kkKKKKKKKKKKK
...kkKKKKKKKKK
.....kkKKKKK
'''
def miner(f, s, i):
    body(f, '.7T7777T778\n.6TT777T778\n.6TTTTTTT77\n.6TTYTTYT77')
    e, m = mood(s, i); face(f, e, None, blush=False); f.put(BEARD, 8, 16, WOOD_INK)
    f.put('SSSSSSSSSSSSS\nSSSSSSSSSSSS\n.SSSSSSSSSS', 12, 15); f.put('pp', 11, 18)
    for x, art in zip((13, 19), EYES[e]): f.put(art, x, 15)
    f.put('SS\nsS', 16, 17); f.put({'flat': 'MMM', 'talk': 'MMM\nMRM', 'grin': 'MMMMM\n.MRM', 'wavy': 'M.M.M\n.M.M'}[m], 15 if m in ('flat', 'talk') else 14, 20)
    hardhat(f, 'kK', hop(s, i)); f.put('kkkk', 12, 14); f.put('kkkk', 19, 14)
    lit = s in ('type', 'done') or (s == 'think' and i == 3) or (s == 'wait' and i)
    f.put('.iii.\niYYyi\niYyWi\niYYyi\n.lll.' if lit else '.iii.\niaaYi\niaYYi\niaaai\n.lll.', 14, 3 + hop(s, i), INK)
    if common(f, s, i): return
    if s == 'type':
        f.put('..qqq..\n.qlqcqq\nqqqqqqx', 25, 29, INK)
        if i < 2:
            f.put('kK\n' * 9 + 'kK', 27, 10, WOOD_INK); f.put('..iiiii.\n.iWWiiii\niiil..il\nil.....l', 23, 6 + (i == 0), INK); arm_up(f); hand(f, 26, 18)
        else:
            f.put('KKKKKKK\nkkkkkkk', 21, 22, WOOD_INK); f.put('il\n.il\n.iil\n.iWi\n.iWi\n.iii\n.iil\niil\nil', 27, 19 + (i == 2), INK); arm(f, 17, 23); hand(f, 21, 22)
            if i == 2:
                for x, y, c in ((24, 27, 'l'), (31, 26, 'c'), (25, 25, 'e'), (31, 29, 'l')): f.dot(x, y, f.p[c])
    else:
        f.put('kK\n' * 13 + 'kK', 27, 17, WOOD_INK); f.put('..iiiii.\n.iWWiiii\niiil..il\nil.....l', 24, 14, INK); arm(f, 21, 24); hand(f, 26, 24)
    if s == 'think' and i < 3: idea(f, i)

PACKS = {
    'office': ('Dân văn phòng', [
        ('dev', 'Lập trình viên', 'Bin', dev, pal('#4C4680', '#4F78E8', '#5FEFB0', '#EEF1FA', '#3E4470')),
        ('boss', 'Sếp', 'Sếp Hòa', boss, pal('#B9BECF', '#46507E', '#E8475F', '#2E2B48', '#363E66')),
        ('acct', 'Kế toán', 'Tín', acct, pal('#6B4632', '#8FB4E8', '#E8475F', '#6B4433', '#4A4E78')),
        ('sleepy', 'Nhân viên thiếu ngủ', 'Gà Gật', sleepy, pal('#D08A45', '#8FA3D9', '#46C3B0', '#F2F4FA', '#5B4A3E'))]),
    'workers': ('Công nhân', [
        ('builder', 'Thợ xây', 'Gạch', builder, pal('#FFC93C', '#FF7A33', '#5FE0F0', '#7A4E2E', '#3E5A9A')),
        ('engineer', 'Kỹ sư công trình', 'Thước', engineer, pal('#F1F3FA', '#4F9BD9', '#3F8FE8', '#5B4A3E', '#4A4E78')),
        ('welder', 'Thợ hàn', 'Lửa', welder, pal('#E85A4A', '#8A6A4A', '#FFB03A', '#3A3757', '#3E4470')),
        ('miner', 'Thợ mỏ', 'Than', miner, pal('#4FA36B', '#C9504A', '#5FE0F0', '#5B3F2E', '#4A6FB8'))]),
}

# ---------- xuất ----------
def png(path, px):  # px: hàng × cột, mỗi ô '#RRGGBB' hoặc None (trong suốt)
    raw = b''.join(b'\0' + b''.join(bytes((*rgb(c), 255)) if c else b'\0' * 4 for c in row) for row in px)
    part = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + part(b'IHDR', struct.pack('>IIBBBBB', len(px[0]), len(px), 8, 6, 0, 0, 0)) + part(b'IDAT', zlib.compress(raw, 9)) + part(b'IEND', b''))
def sheet(draw, p):
    cols = max(n for _, n in STATES.values()); out = []
    for s, (_, n) in STATES.items():
        fr = []
        for i in range(n): f = Frame(p); draw(f, s, i); fr.append(f.g)
        out += [[c for g in fr for c in g[y]] + [None] * N * (cols - n) for y in range(N)]
    return out
def swap(p, px):  # dải màu đổi được: chỉ màu có thật trong hình, mỗi màu thuộc một dải
    used, seen, out = {c for row in px for c in row if c}, set(), {}
    fixed = {c for k, c in p.items() if k in FIXED and k not in 'Ssp'} | {INK, SKIN_INK, WOOD_INK, GOLD_INK}
    for field, keys in RAMPS.items():
        ramp = [c for c in dict.fromkeys(p[k] for k in keys) if c in used and c not in seen and c not in fixed]
        if ramp and ramp[0] == p[keys[0]]: out[field] = ramp; seen |= set(ramp)
    return out
def main():
    rows = []
    for pid, (name, people) in PACKS.items():
        folder = ROOT / 'assets/characters' / pid; folder.mkdir(exist_ok=True)
        sheets, presets = [], []
        for cid, label, nick, draw, p in people:
            px = sheet(draw, p); png(folder / f'{cid}.png', px); rows.append(px); sw = swap(p, px)
            sheets.append(f"  {cid}: {{ label: '{label}', src: sheet('{cid}.png'),\n    swap: {json.dumps(sw)} }},")
            presets.append('  ' + json.dumps({'id': cid, 'name': nick, 'sheet': cid, **{k: v[0] for k, v in sw.items()}}, ensure_ascii=False) + ',')
        states = '\n'.join(f'  {s}: {{ fps: {fps}, row: {r}, frames: {n} }},' for r, (s, (fps, n)) in enumerate(STATES.items()))
        (ROOT / f'assets/characters/{pid}.js').write_text(f"""// Bộ nhân vật "{name}": sprite sheet PNG 32×32, tự vẽ cho DeskPocket. Sinh bởi scripts/draw-people.py, đừng sửa tay.
const sheet = f => new URL('./{pid}/' + f, import.meta.url).href;

const SHEETS = {{
{chr(10).join(sheets)}
}};

const STATES = {{
{states}
}};

const LABELS = {{ state: {{ idle: 'Rảnh', think: 'Nghĩ', type: 'Làm', wait: 'Gọi', done: 'Xong', panic: 'Hoảng' }} }};

const PRESETS = [
{chr(10).join(presets)}
];

export default {{ id: '{pid}', name: '{name}', kind: 'sheet', SCALE: 2, SEAT: 29, GRID: {{ w: 32, h: 32 }}, SHEETS, STATES, LABELS, PRESETS }};
""")
        print(f'✓ {name}: {len(people)} sheet → assets/characters/{pid}/')
    if '--preview' in sys.argv:  # mọi frame khác nhau, phóng 5 lần, mỗi nhân vật một hàng
        k, pick = 5, [(0, 0), (0, 7), (1, 1), (1, 3), (2, 0), (2, 1), (2, 2), (2, 3), (3, 0), (3, 1), (4, 0), (5, 0), (5, 1)]
        big = []
        for n, px in enumerate(rows):
            for y in range(N + 1):
                line = []
                for m, (r, c) in enumerate(pick):
                    bg = '#262235' if (n + m) % 2 else '#F4F1EA'
                    line += [(px[r * N + y][c * N + x] if y < N and x < N else None) or bg for x in range(N + 1) for _ in range(k)]
                big += [line] * k
        png(Path(sys.argv[sys.argv.index('--preview') + 1]), big)
main()
