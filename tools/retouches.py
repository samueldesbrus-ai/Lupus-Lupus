# Retouches de la carte (décembre 2026), appliquées après tools/carte.py :
#  - les lieux cachés (pierres levées, camp de chasse) partent au fond de la forêt, au bout de sentiers ;
#  - l'étang prend la place des pierres dans la clairière du nord-ouest ;
#  - le rocher posé sur la tente et la souche à la sortie du pont sont déplacés ;
#  - les objets qui bouchaient un chemin sont décalés ; la maison près du pont libère l'accès au pont ;
#  - le sol (tuiles jour/nuit) reçoit les nouvelles clairières et les sentiers de terre.
# Usage : python3 tools/retouches.py   (une seule fois : il part de js/carte.js tel que carte.py l'a écrit)
import json, math, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = '/home/claude/lupus-lupus/'
src = open(ROOT + 'js/carte.js').read()
C = json.loads(src[src.index('{'):src.rindex('}') + 1])
if C.get('trails'):
    sys.exit('déjà appliqué')
R = random.Random(12)
TREES = ('sapin', 'pin', 'chene', 'bouleau')

# ---------------- sentiers et clairières ----------------
TRAILS = [
    # vers le nord, rive est : jusqu'aux pierres levées
    dict(name='sentier-pierres', hw=30, pts=[[2775, 1150], [2835, 960], [2800, 770], [2875, 580], [2925, 440]]),
    # vers le sud-est : jusqu'au camp de chasse
    dict(name='sentier-camp', hw=30, pts=[[2805, 1250], [2835, 1430], [2925, 1610], [2895, 1800], [2945, 1950]]),
]
NEW_CLEARINGS = [dict(name='clairiere-pierres', x=2935, z=330, rx=205, rz=125),
                 dict(name='clairiere-camp', x=2955, z=2055, rx=200, rz=120)]


def seg_dist(x, z, a, b):
    ax, az = a; bx, bz = b
    vx, vz = bx - ax, bz - az
    L = vx * vx + vz * vz or 1
    t = max(0, min(1, ((x - ax) * vx + (z - az) * vz) / L))
    return math.hypot(x - ax - t * vx, z - az - t * vz)


def near_trail(x, z, m):
    for t in TRAILS:
        for a, b in zip(t['pts'], t['pts'][1:]):
            if seg_dist(x, z, a, b) < t['hw'] + m:
                return True
    return False


def in_ell(x, z, c, m=0):
    return ((x - c['x']) / (c['rx'] + m)) ** 2 + ((z - c['z']) / (c['rz'] + m * 0.6)) ** 2 < 1


# arbres : on dégage le sentier, et devant lui (vers le bas de l'écran) les grands arbres dont le feuillage le cacherait
kept = []
for p in C['props']:
    tree = p['kind'].startswith(TREES)
    x, z = p['x'], p['z']
    if tree and (near_trail(x, z, 40) or near_trail(x, z - 110, 20) or any(in_ell(x, z, c, 70) or in_ell(x, z - 120, c, 10) for c in NEW_CLEARINGS)):
        continue
    kept.append(p)
C['props'] = kept

# feuillages qui masqueraient le sentier ou les clairières (le feuillage monte d'environ 450 px au-dessus du tronc)
META = json.load(open(ROOT + 'assets/monde/meta.json'))
def trail_d(x, z):
    return min(seg_dist(x, z, a, b) for t in TRAILS for a, b in zip(t['pts'], t['pts'][1:]))
kept = []
for p in C['props']:
    if p['kind'].startswith(TREES):
        m = META[p['kind']]; w, h = m['w'] * p['s'], m['h'] * p['s']
        if any(trail_d(p['x'] + fx * w, p['z'] - fz * h) < 34 or any(in_ell(p['x'] + fx * w, p['z'] - fz * h, c, -10) for c in NEW_CLEARINGS)
               for fz in (0.3, 0.45, 0.6) for fx in (-0.18, 0, 0.18)):
            continue
    kept.append(p)
C['props'] = kept

# ---------------- lieux ----------------
def prop_by(kind):
    return next(p for p in C['props'] if p['kind'] == kind)

stones = prop_by('pierres-levees')
stones.update(x=2935, z=400, s=1.0)
camp = prop_by('camp-chasse')
camp.update(x=2960, z=2120, s=1.0)
# l'étang occupe la clairière du nord-ouest (plan d'eau : on en fait le tour)
C['props'].append(dict(kind='etang', x=470, z=585, s=0.62, flip=False, solid='ovale', rx=150, rz=72, oz=108))

# rocher posé sur la tente, souche à la sortie du pont, rocher au bord de l'eau
for p in C['props']:
    if p['kind'] == 'rocher-l' and (p['x'], p['z']) == (2700, 1150):
        p.update(x=2655, z=1120)
    if p['kind'] == 'souche-l' and (p['x'], p['z']) == (2740, 1300):
        p.update(x=2690, z=1425)
    if p['kind'] == 'souche-s' and (p['x'], p['z']) == (2820, 1150):
        p.update(x=2905, z=1185)
    if p['kind'] == 'rocher-s' and (p['x'], p['z']) == (2860, 1240):
        p.update(x=2880, z=1300)

# le grand chêne qui cachait l'entrée ouest du pont recule vers le sud
for p in C['props']:
    if p['kind'] == 'chene-l' and (p['x'], p['z']) == (2300, 1560):
        p.update(x=2330, z=1830)

# arbres dont le feuillage couvrait le pont et son débouché est
kept = []
for p in C['props']:
    if p['kind'].startswith(TREES):
        m = META[p['kind']]; w, h = m['w'] * p['s'], m['h'] * p['s']
        if p['x'] + 0.3 * w > 2265 and p['x'] - 0.3 * w < 2760 and p['z'] - 0.15 * h > 1200 and p['z'] - 0.8 * h < 1342:
            continue
    kept.append(p)
C['props'] = kept

# un peu de vie autour des lieux
def add(kind, x, z, s, solid=None, flip=None):
    C['props'].append(dict(kind=kind, x=x, z=z, s=s, flip=R.random() < 0.5 if flip is None else flip, solid=solid))
add('souche-s', 2790, 2105, 0.42, 'petit')
add('fagot-l', 3100, 2070, 0.5, 'petit')
add('fougere', 2830, 1990, 0.55)
add('buisson-baies', 3085, 1985, 0.5)
add('rocher-s', 2770, 300, 0.45, 'petit')
add('fougere', 3080, 420, 0.55)
add('buisson-fleurs', 2810, 410, 0.5)
add('fougere', 2860, 1720, 0.5)
add('fougere', 2880, 820, 0.5)

# ---------------- objets qui bouchaient un chemin ----------------
moves = {
    ('etal-plein', 1335, 1085): (1405, 1065),          # étal du marché, au bord du chemin de la place
    ('bois-pile-grande', 740, 1035): (775, 990),        # tas de bois devant la remise
    ('billot-hache', 660, 1100): (650, 1130),
    ('sechoir-herbes', 800, 1715): (840, 1690),         # séchoir de l'herboristerie
    ('tonneau-l', 720, 1745): (690, 1775),
    ('panier-s', 790, 1720): (800, 1765),
}
for p in C['props']:
    k = (p['kind'], p['x'], p['z'])
    if k in moves:
        p['x'], p['z'] = moves[k]
# clôture de la ferme : on ouvre un passage là où le chemin remise -> herboristerie la traverse
C['props'] = [p for p in C['props'] if not (p['kind'] == 'cloture-rondins' and p['x'] in (458, 562))]

# maison près du pont : son emprise débordait sur l'accès au pont
for b in C['buildings']:
    if b['id'] == 'maison-3':
        b['rect'][2] = 2255
        # le coin arrière droit reste libre : le chemin du pont passe là
        b['rects'] = [[2001, 1272, 2195, 1344], [2195, 1312, 2255, 1344]]
# pont : tablier un peu plus large
C['bridge']['deck'] = [2265, 1238, 2675, 1342]

C['clearings'] += NEW_CLEARINGS
C['trails'] = TRAILS
C['spots']['pierres-levees'] = dict(x=2935, z=430)
C['spots']['camp-chasse'] = dict(x=2955, z=2140)
C['spots'].pop('clairiere-lune', None)

open(ROOT + 'js/carte.js', 'w').write('// Généré par tools/carte.py puis tools/retouches.py : plan du grand village (pixels du monde).\nexport const CARTE = '
                                      + json.dumps(C, separators=(',', ':'), ensure_ascii=False) + ';\n')
print('carte.js ok', len(C['props']), 'objets')

# =========================================================
#     Sol : nouvelles clairières et sentiers peints sur les tuiles existantes
# =========================================================
W, H = C['W'], C['H']


def load(name):
    a = np.zeros((H, W, 3), np.uint8)
    for ty in range(0, H, 800):
        for tx in range(0, W, 800):
            t = np.array(Image.open(f'{ROOT}assets/monde/sol-{name}-{tx // 800}-{ty // 800}.webp').convert('RGB'))
            a[ty:ty + t.shape[0], tx:tx + t.shape[1]] = t
    return a


day = load('jour').astype(float)
night = load('nuit').astype(float)


def noise(scale, seed):
    r = np.random.default_rng(seed)
    sw, sh = max(2, W // scale + 3), max(2, H // scale + 3)
    n = ndimage.gaussian_filter(r.random((sh, sw)), 1.0)
    im = Image.fromarray(((n - n.min()) / (n.max() - n.min()) * 255).astype(np.uint8)).resize((sw * scale, sh * scale), Image.BICUBIC)
    return np.array(im)[:H, :W].astype(float) / 255


def hexc(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


def mask_from(fn, blur=0):
    im = Image.new('L', (W, H), 0); fn(ImageDraw.Draw(im))
    if blur: im = im.filter(ImageFilter.GaussianBlur(blur))
    return np.array(im).astype(float) / 255


def jag(m, amp, seed, scale=24):
    return (m + (noise(scale, seed) - 0.5) * amp) > 0.5


def smooth(pts, n=14):
    pts = [pts[0]] + list(pts) + [pts[-1]]
    out = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[i + 1], pts[i + 2]
        for k in range(n):
            t = k / n; t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3) for j in range(2)))
    out.append(tuple(pts[-2]))
    return out


changed = np.zeros((H, W), bool)
# clairières : herbe claire, ombre de découpe en dessous (comme carte.py)
for c in NEW_CLEARINGS:
    m = jag(mask_from(lambda d: d.ellipse([c['x'] - c['rx'], c['z'] - c['rz'], c['x'] + c['rx'], c['z'] + c['rz']], fill=255), 12), 0.5, 20)
    edge = np.roll(m, 4, 0) & ~m
    lvl = noise(90, 21)
    col = np.where((lvl > 0.55)[..., None], hexc('#9dbe66'), hexc('#93bd5c'))
    day[m] = col[m]
    day[edge] *= 0.86
    changed |= m | edge


# sentiers : terre plus sombre que les chemins du village (sous-bois), bord découpé
def trail_mask(extra=0):
    def f(d):
        for t in TRAILS:
            sp = smooth(t['pts'])
            ww = int(t['hw'] * 2 + extra)
            d.line(sp, fill=255, width=ww, joint='curve')
            for p in (sp[0], sp[-1]): d.ellipse([p[0] - ww / 2, p[1] - ww / 2, p[0] + ww / 2, p[1] + ww / 2], fill=255)
    return mask_from(f, 6)


tm = jag(trail_mask(), 0.55, 33, 16)
rim = jag(trail_mask(10), 0.55, 33, 16) & ~tm
sh = np.roll(tm | rim, 5, 0) & ~(tm | rim)
day[sh] *= 0.8
day[rim] = hexc('#9a6b3c')
DI = [hexc('#c08a4c'), hexc('#cc985a'), hexc('#d6a868')]
lvl = np.clip((noise(70, 34) * 3.2 - 0.2).astype(int), 0, 2)
day[tm] = np.array(DI)[lvl][tm]
changed |= tm | rim | sh

# cailloux et touffes sur les nouveautés
deco = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(deco)
for (z, x) in np.argwhere(tm[::29, ::29]) * 29:
    if R.random() < 0.6: continue
    x += R.randint(-10, 10); z += R.randint(-6, 6); s = R.uniform(4, 8)
    d.polygon([(x - s, z), (x - s * 0.4, z - s * 0.7), (x + s * 0.8, z - s * 0.5), (x + s, z + s * 0.2), (x, z + s * 0.5)], fill=(161, 135, 181, 255))
clear_any = np.zeros((H, W), bool)
for c in NEW_CLEARINGS:
    clear_any |= mask_from(lambda dd: dd.ellipse([c['x'] - c['rx'] + 20, c['z'] - c['rz'] + 14, c['x'] + c['rx'] - 20, c['z'] + c['rz'] - 14], fill=255)) > 0.5
for (z, x) in np.argwhere(clear_any[::21, ::21]) * 21:
    x += R.randint(-9, 9); z += R.randint(-9, 9); r = R.random()
    if r < 0.6:
        c = (172, 208, 96, 255) if R.random() < 0.6 else (88, 140, 60, 255); s = R.uniform(0.7, 1.2)
        for a in (-0.5, 0, 0.45): d.polygon([(x - 3 * s, z), (x + 3 * s, z), (x + math.sin(a) * 16 * s, z - 15 * s)], fill=c)
    elif r < 0.75:
        c = R.choice([(250, 232, 196, 255), (220, 155, 70, 255), (161, 135, 181, 255)])
        for a in range(5):
            aa = a * 2 * math.pi / 5
            d.ellipse([x + math.cos(aa) * 4 - 3, z + math.sin(aa) * 3 - 2.5, x + math.cos(aa) * 4 + 3, z + math.sin(aa) * 3 + 2.5], fill=c)
        d.ellipse([x - 2, z - 2, x + 2, z + 2], fill=(255, 191, 98, 255))
da = np.array(deco).astype(float); a = da[..., 3:4] / 255
day = day * (1 - a) + da[..., :3] * a
changed |= a[..., 0] > 0

# grain léger sur les zones repeintes, pour ne pas trancher avec le papier d'origine
rng = np.random.default_rng(5)
fib = ndimage.gaussian_filter(rng.normal(0, 1, (H, W)), 0.7)
g2 = (noise(6, 91) - 0.5) * 0.08 + (noise(22, 92) - 0.5) * 0.06
day[changed] = np.clip(day[changed] * (1 + g2[changed][:, None] + fib[changed][:, None] * 0.035), 0, 255)

# nuit : même carte de dégradé que carte.py, seulement là où le jour a changé
lum = (0.3 * day[..., 0] + 0.55 * day[..., 1] + 0.15 * day[..., 2]) / 255
stops = [(0.0, '#191840'), (0.3, '#302868'), (0.48, '#45337e'), (0.62, '#5a3f8e'), (0.78, '#87599c'), (1.0, '#c095c2')]
xs_ = [s[0] for s in stops]; cs = np.array([hexc(s[1]) for s in stops])
gm = np.stack([np.interp(lum, xs_, cs[:, i]) for i in range(3)], -1)
tint = day * hexc('#4a46a0') / 255
nn = np.clip(gm * 0.8 + tint * 0.2, 0, 255)
night[changed] = nn[changed]

for name, arr in (('jour', day), ('nuit', night)):
    arr = arr.astype(np.uint8)
    for ty in range(0, H, 800):
        for tx in range(0, W, 800):
            if not changed[ty:ty + 800, tx:tx + 800].any():
                continue
            Image.fromarray(arr[ty:ty + 800, tx:tx + 800]).save(f'{ROOT}assets/monde/sol-{name}-{tx // 800}-{ty // 800}.webp', quality=82, method=5)
            print('tuile', name, tx // 800, ty // 800)
print('sol ok')
