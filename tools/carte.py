# Plan du grand village + sol en papier découpé (jour et nuit).
# Écrit js/carte.js (données partagées hôte/affichage) et assets/monde/sol-*.webp
import json, math, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

R = random.Random(7)
ROOT = '/home/claude/lupus-lupus/'
META = json.load(open('/tmp/work/meta.json'))
W, H = 3200, 2300
P = (1560, 1160)                    # place du puits
PLACE = dict(x=P[0], z=P[1], rx=340, rz=215)

# ---------------- rivière ----------------
BRIDGE_Z = 1300
def river_x(z):
    return 2470 + 38 * math.sin((z - BRIDGE_Z) / 230.0) + 0.035 * (z - BRIDGE_Z) - 20 * math.sin((z - 300) / 520.0) + 20 * math.sin((BRIDGE_Z - 300) / 520.0)
RIVER_HW = 72

# ---------------- bordure de forêt ----------------
C = (1600, 1180)
def edge_r(th):
    base = 1 + 0.045 * math.sin(3 * th + 1.1) + 0.03 * math.sin(7 * th + 0.4) + 0.02 * math.sin(11 * th + 2)
    # clairière au nord-ouest, rive est un peu plus large
    base += 0.13 * math.exp(-((th + 2.45) / 0.22) ** 2)
    return base
EDGE = []
for i in range(120):
    th = -math.pi + i * 2 * math.pi / 120
    k = edge_r(th)
    EDGE.append((round(C[0] + math.cos(th) * 1330 * k), round(C[1] + math.sin(th) * 900 * k)))

# ---------------- bâtiments ----------------
# pied = milieu du bas du mur de façade ; porte = décalage horizontal de la porte
DOOR = {'chaumiere-a': 32, 'chaumiere-b': -4, 'chaumiere-c': 80, 'halle': 0, 'herboristerie': 112, 'remise': 22}
SCALE = {'halle': 1.25, 'moulin': 1.12, 'puits': 0.74, 'cloche': 0.78, 'pont': 1.0}
B = [
    ('halle', 'halle', 1560, 865, False),
    ('maison-0', 'chaumiere-a', 1030, 905, False),
    ('maison-1', 'chaumiere-b', 2095, 880, False),
    ('maison-2', 'chaumiere-c', 870, 1310, False),
    ('maison-3', 'chaumiere-a', 2160, 1350, True),
    ('maison-4', 'chaumiere-b', 1180, 1700, True),
    ('maison-5', 'chaumiere-c', 1960, 1720, True),
    ('maison-6', 'chaumiere-b', 1240, 560, False),
    ('maison-7', 'chaumiere-a', 1890, 575, True),
    ('herboristerie', 'herboristerie', 610, 1690, False),
    ('remise', 'remise', 560, 990, False),
    ('moulin', 'moulin', 2330, 690, False),
    ('puits', 'puits', P[0], P[1] + 20, False),
    ('cloche', 'cloche', 1830, 1060, False),
]
buildings = []
for bid, kind, x, z, flip in B:
    m = META[kind]; s = SCALE.get(kind, 1.0)
    w, h, foot = m['w'] * s, m['h'] * s, m['foot'] * s
    door = DOOR.get(kind)
    b = dict(id=bid, kind=kind, x=x, z=z, flip=flip, s=s, w=round(w), h=round(h), foot=round(foot))
    # emprise au sol (bloque) : le corps du bâtiment, pas le socle d'herbe
    depth = {'puits': 60, 'cloche': 30, 'moulin': 110, 'halle': 95}.get(kind, 78)
    half = {'puits': 0.36, 'cloche': 0.08, 'moulin': 0.40}.get(kind, 0.43) * w
    b['rect'] = [round(x - half), round(z - depth), round(x + half), round(z - 6)]
    if kind == 'cloche':  # deux poteaux
        b['rects'] = [[round(x - 0.33 * w), round(z - 28), round(x - 0.2 * w), round(z - 6)], [round(x + 0.2 * w), round(z - 28), round(x + 0.33 * w), round(z - 6)]]
    if door is not None:
        dx = -door if flip else door
        b['door'] = dict(x=round(x + dx * s), z=round(z + 6))
    if m.get('wins'):
        b['wins'] = m['wins']
    buildings.append(b)
B_BY = {b['id']: b for b in buildings}
bridge = dict(id='pont', kind='pont', x=round(river_x(BRIDGE_Z)), z=BRIDGE_Z + 70, s=1.0, w=META['pont']['w'], h=META['pont']['h'], foot=META['pont']['foot'], flip=False)
bridge['deck'] = [bridge['x'] - 190, BRIDGE_Z - 52, bridge['x'] + 190, BRIDGE_Z + 34]

# ---------------- chemins ----------------
def door(bid, dz=30):
    d = B_BY[bid]['door']; return (d['x'], d['z'] + dz)
PATHS = [  # (points, largeur)
    ([(P[0], P[1] - 150), (1560, 960), door('halle', 10)], 92),
    ([(P[0] - 260, P[1] - 60), (1200, 1020), door('maison-0')], 64),
    ([(P[0] + 260, P[1] - 70), (1950, 1010), door('maison-1')], 64),
    ([(P[0] - 300, P[1] + 40), (1050, 1260), door('maison-2')], 64),
    ([(P[0] + 300, P[1] + 50), (2030, 1300), door('maison-3')], 64),
    ([(P[0] - 140, P[1] + 190), (1300, 1520), door('maison-4')], 64),
    ([(P[0] + 140, P[1] + 190), (1800, 1540), door('maison-5')], 64),
    # route est : place -> pont -> clairière
    ([(P[0] + 330, P[1] + 20), (1900, 1190), (2150, 1235), (bridge['x'] - 210, BRIDGE_Z - 6)], 80),
    ([(bridge['x'] + 200, BRIDGE_Z - 6), (2700, 1270), (2790, 1200)], 72),
    # route nord : halle -> maisons du nord -> moulin
    ([(1450, 900), (1380, 760), door('maison-6')], 60),
    ([(1680, 900), (1760, 760), door('maison-7')], 60),
    ([door('maison-6', 20), (1560, 680), door('maison-7', 20), (2120, 700), (2250, 760), (2330, 790)], 56),
    # berge : moulin -> pont (boucle longue)
    ([(2330, 790), (2350, 960), (2310, 1120), (bridge['x'] - 210, BRIDGE_Z - 6)], 52),
    # ouest : place -> remise -> herboristerie -> sud
    ([(P[0] - 330, P[1]), (1000, 1130), (760, 1060), door('remise')], 72),
    ([door('remise', 40), (520, 1250), (520, 1480), door('herboristerie')], 56),
    ([door('herboristerie', 20), (860, 1820), door('maison-4', 20), (1560, 1840), door('maison-5', 20)], 56),
    ([(P[0], P[1] + 200), (1560, 1500), (1560, 1840)], 60),
    # sentier vers la clairière du nord-ouest
    ([door('maison-0', 20), (820, 760), (620, 600), (470, 470)], 46),
]
CLEARINGS = [dict(name='clairiere-lune', x=2780, z=1190, rx=150, rz=95), dict(name='clairiere-nord', x=470, z=470, rx=170, rz=110)]

def smooth(pts, n=14):
    pts = [pts[0]] + list(pts) + [pts[-1]]
    out = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[i + 1], pts[i + 2]
        for k in range(n):
            t = k / n; t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3) for j in range(2)))
    out.append(pts[-2])
    return out

# ---------------- géométrie utilitaire ----------------
def inside_poly(x, z, poly):
    c = False; n = len(poly)
    for i in range(n):
        x1, z1 = poly[i]; x2, z2 = poly[(i + 1) % n]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1) + x1: c = not c
    return c
def near_path(x, z, margin):
    for pts, w in PATHS:
        sp = smooth(pts, 6)
        for a, b in zip(sp, sp[1:]):
            ax, az = a; bx, bz = b
            vx, vz = bx - ax, bz - az; L = vx * vx + vz * vz or 1
            t = max(0, min(1, ((x - ax) * vx + (z - az) * vz) / L))
            if math.hypot(x - ax - t * vx, z - az - t * vz) < w / 2 + margin: return True
    return False
def near_building(x, z, mx, mz=None):
    mz = mx if mz is None else mz
    for b in buildings:
        x0, z0, x1, z1 = b['rect']
        if x0 - mx < x < x1 + mx and z0 - b['h'] * 0.7 - mz < z < z1 + mz: return True
    bx0, bz0, bx1, bz1 = bridge['deck']
    return bx0 - mx < x < bx1 + mx and bz0 - mz < z < bz1 + mz
def in_river(x, z, m=0):
    return abs(x - river_x(z)) < RIVER_HW + m
def in_place(x, z, m=0):
    return ((x - P[0]) / (PLACE['rx'] + m)) ** 2 + ((z - P[1]) / (PLACE['rz'] + m * 0.65)) ** 2 < 1

# ---------------- objets du décor ----------------
props = []
def prop(kind, x, z, s=1.0, flip=None, solid=None, hw=None):
    props.append(dict(kind=kind, x=round(x), z=round(z), s=round(s, 2), flip=R.random() < 0.5 if flip is None else flip, solid=solid, **({'hw': hw} if hw else {})))

# arbres de la forêt : grille décalée hors de la bordure, jusqu'aux bords de la carte
FOREST = ['sapin-l', 'sapin-l', 'sapin-s', 'pin-l', 'sapin-l', 'pin-s', 'chene-l', 'bouleau-l']
step = 118
for gz in range(-40, H + 260, int(step * 0.62)):
    row = gz // int(step * 0.62)
    for gx in range(-80, W + 120, step):
        x = gx + (step / 2 if row % 2 else 0) + R.uniform(-40, 40)
        z = gz + R.uniform(-22, 22)
        if inside_poly(x, z, EDGE) or any(((x - c['x']) / (c['rx'] + 70)) ** 2 + ((z - c['z']) / (c['rz'] + 60)) ** 2 < 1 for c in CLEARINGS):
            continue
        # un peu de clairsemé juste derrière la lisière
        kind = R.choice(FOREST)
        prop(kind, x, z, R.uniform(1.25, 1.75), solid='tronc')
# lisière : quelques arbres et buissons isolés à l'intérieur
for th_i in range(160):
    th = -math.pi + th_i * 2 * math.pi / 160 + R.uniform(-0.01, 0.01)
    k = edge_r(th); d = R.uniform(0.86, 0.97)
    x = C[0] + math.cos(th) * 1330 * k * d; z = C[1] + math.sin(th) * 900 * k * d
    if near_path(x, z, 60) or near_building(x, z, 80) or in_river(x, z, 60) or in_place(x, z, 90): continue
    if any(math.hypot(x - c['x'], z - c['z']) < c['rx'] + 60 for c in CLEARINGS): continue
    r = R.random()
    if r < 0.45: prop(R.choice(['sapin-s', 'pin-s', 'chene-s', 'bouleau-s', 'sapin-l']), x, z, R.uniform(1.15, 1.5), solid='tronc')
    elif r < 0.8: prop(R.choice(['buisson-baies', 'buisson-fleurs', 'fougere']), x, z, R.uniform(0.5, 0.66))
# arbres et buissons dans le village (cachettes)
VILLAGE_TREES = [(1330, 1000, 'chene-l'), (1800, 1360, 'chene-s'), (760, 1480, 'bouleau-l'), (2300, 1560, 'chene-l'), (1400, 1950, 'bouleau-s'),
                 (2050, 1990, 'pin-l'), (900, 640, 'chene-s'), (1600, 430, 'sapin-s'), (2600, 900, 'bouleau-l'), (2660, 1560, 'sapin-l'), (420, 1340, 'chene-s')]
for x, z, k in VILLAGE_TREES: prop(k, x, z, 1.35, solid='tronc')
HIDE = [(1270, 1250, 'buisson-baies'), (1880, 1170, 'buisson-fleurs'), (1700, 1600, 'fougere'), (980, 1550, 'buisson-fleurs'),
        (2250, 1080, 'fougere'), (2380, 1450, 'buisson-baies'), (700, 1210, 'fougere'), (1450, 700, 'buisson-fleurs'), (2700, 1380, 'fougere'),
        (2860, 1110, 'buisson-baies'), (380, 560, 'fougere'), (2100, 1560, 'buisson-baies'), (1350, 1820, 'fougere')]
for x, z, k in HIDE: prop(k, x, z, 0.58, solid=None)
# ferme : meules et clôtures près de la remise
for x, z, k, s in [(380, 1080, 'meule-l', 0.7), (450, 1130, 'meule-s', 0.7), (300, 1170, 'meule-l', 0.62)]: prop(k, x, z, s, solid='petit')
for i in range(5): prop('cloture-rondins', 250 + i * 104, 1235, 0.65, flip=False, solid='barriere')
# objets de la place et des maisons
for x, z, k, s in [                   (2200, 920, 'fagot-s', 0.75), (870, 950, 'tonneau-s', 0.7), (2060, 1390, 'panier-l', 0.6), (790, 1720, 'panier-s', 0.6),
                   (720, 1745, 'tonneau-l', 0.7), (2400, 760, 'fagot-l', 0.8), (2380, 800, 'tonneau-l', 0.75)]: prop(k, x, z, s * 0.66, solid='petit')
for x, z, k, s in [(2700, 1150, 'rocher-l', 0.9), (2860, 1240, 'rocher-s', 0.9), (2740, 1300, 'souche-l', 0.8), (2820, 1150, 'souche-s', 0.8),
                   (520, 430, 'souche-l', 0.8), (420, 520, 'rocher-s', 0.8), (1050, 1950, 'rocher-s', 0.7), (2350, 1700, 'rocher-l', 0.8), (2560, 1000, 'rocher-s', 0.8)]: prop(k, x, z, s * 0.72, solid='petit')
# palissades derrière les maisons
for bid in ['maison-4', 'maison-5']:
    b = B_BY[bid]
    prop('palissade', b['x'] + (190 if not b['flip'] else -190), b['z'] - 10, 0.55, flip=False, solid='barriere')

# décor des missions (ressources HD) : largeur fixée dans meta.json, échelle 1
for x, z, k, hw in [(1335, 1085, 'etal-plein', 90), (1795, 1275, 'etal-vide', 90), (740, 1035, 'bois-pile-grande', 65), (660, 1100, 'billot-hache', 35),
                    (2200, 800, 'sacs-grain', 50), (2350, 1470, 'filet-peche', 55), (800, 1715, 'sechoir-herbes', 70), (2045, 1440, 'bois-pile-petite', 45)]:
    prop(k, x, z, 1.0, flip=False, solid='boite', hw=hw)
# lieux dans les clairières
prop('pierres-levees', 470, 560, 1.0, flip=False)
prop('camp-chasse', 2790, 1265, 1.0, flip=False)

# lieux d'activité
SPOTS = {
    'puits': dict(x=P[0], z=P[1] + 70, label="Tirer de l'eau"),
    'cloche': dict(x=1830, z=1085, label='Cloche'),
    'moulin': dict(x=2280, z=760, label='Moudre le grain'),
    'herboristerie': B_BY['herboristerie']['door'],
    'remise': B_BY['remise']['door'],
    'halle': B_BY['halle']['door'],
    'clairiere-lune': dict(x=2780, z=1220),
}

data = dict(W=W, H=H, place=PLACE, edge=EDGE, river=dict(hw=RIVER_HW, bridgeZ=BRIDGE_Z, pts=[[round(river_x(z)), z] for z in range(-100, H + 120, 40)]),
            buildings=buildings, bridge=bridge, props=props, clearings=CLEARINGS, spots=SPOTS,
            houses=[b['id'] for b in buildings if b['id'].startswith('maison')])
open(ROOT + 'js/carte.js', 'w').write('// Généré par tools/carte.py : plan du grand village (pixels du monde).\nexport const CARTE = ' + json.dumps(data, separators=(',', ':')) + ';\n')
print('objets', len(props), 'bâtiments', len(buildings))
if '--plan' in sys.argv: sys.exit()

# =========================================================
#                      SOL (jour)
# =========================================================
rng = np.random.default_rng(3)
def noise(scale, seed):
    r = np.random.default_rng(seed)
    sw, sh = max(2, W // scale + 3), max(2, H // scale + 3)
    n = r.random((sh, sw))
    n = ndimage.gaussian_filter(n, 1.0)
    im = Image.fromarray(((n - n.min()) / (n.max() - n.min()) * 255).astype(np.uint8)).resize((sw * scale, sh * scale), Image.BICUBIC)
    return np.array(im)[:H, :W].astype(float) / 255
def hexc(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)
def mask_from(draw_fn, blur=0):
    im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im); draw_fn(d)
    if blur: im = im.filter(ImageFilter.GaussianBlur(blur))
    return np.array(im).astype(float) / 255
def jag(m, amp, seed, scale=24):
    # bord découpé aux ciseaux : on perturbe le seuil avec du bruit
    nz = noise(scale, seed) - 0.5
    return (m + nz * amp) > 0.5

img = np.zeros((H, W, 3))
# --- herbe : trois verts en aplats découpés, plus sombre vers la forêt
dist_edge = np.zeros((H, W))
yy, xx = np.mgrid[0:H, 0:W]
th = np.arctan2(yy - C[1], xx - C[0])
kk = np.vectorize(edge_r)(th[::8, ::8])
kk = np.array(Image.fromarray(kk.astype(np.float32)).resize((W, H), Image.BILINEAR))
rr = np.sqrt(((xx - C[0]) / (1330 * kk)) ** 2 + ((yy - C[1]) / (900 * kk)) ** 2)   # 1 = lisière
n1 = noise(260, 1) * 0.6 + noise(90, 2) * 0.4
GR = [hexc('#749a48'), hexc('#82a752'), hexc('#90b35c'), hexc('#9dbe66')]
lv = np.clip((n1 * 4.2 - 0.6).astype(int), 0, 3)
img = np.array(GR)[lv]
# ombre de découpe : sous chaque aplat plus clair
for k in range(1, 4):
    m = lv >= k
    sh_ = np.roll(m, 4, 0) & ~m
    img[sh_] *= 0.9
# forêt : sous-bois sapin
forest = rr + (noise(40, 5) - 0.5) * 0.06
FO = [hexc('#3f6e46'), hexc('#2f5a4a'), hexc('#245754')]
for i, t in enumerate([0.97, 1.03, 1.12]):
    m = forest > t
    img[m] = FO[i] * (0.94 + 0.12 * noise(70, 10 + i)[m])[:, None]
    sh_ = np.roll(m, -4, 0) & ~m
    img[sh_] *= 0.88
# clairières : herbe claire
for c in CLEARINGS:
    m = jag(mask_from(lambda d: d.ellipse([c['x'] - c['rx'], c['z'] - c['rz'], c['x'] + c['rx'], c['z'] + c['rz']], fill=255), 12), 0.5, 20)
    img[m] = hexc('#93bd5c')
    img[np.roll(m, 4, 0) & ~m] *= 0.86

# --- chemins de terre
def path_mask(width_scale=1.0, extra=0):
    def f(d):
        for pts, w in PATHS:
            sp = smooth(pts)
            ww = int(w * width_scale + extra)
            d.line(sp, fill=255, width=ww, joint='curve')
            for p in (sp[0], sp[-1]): d.ellipse([p[0] - ww / 2, p[1] - ww / 2, p[0] + ww / 2, p[1] + ww / 2], fill=255)
    return mask_from(f, 6)
pm = jag(path_mask(), 0.55, 30, 18)
pm_rim = jag(path_mask(1.0, 10), 0.55, 30, 18) & ~pm
DI = [hexc('#d39a55'), hexc('#dfac63'), hexc('#e8bb72')]
n2 = noise(70, 31)
dl = np.clip((n2 * 3.2 - 0.2).astype(int), 0, 2)
# ombre portée du chemin (couche posée sur l'herbe)
shadow = np.roll(pm | pm_rim, 5, 0) & ~(pm | pm_rim)
img[shadow] *= 0.8
img[pm_rim] = hexc('#b98146')
img[pm] = np.array(DI)[dl][pm]
# --- place pavée (dalles en Voronoï, lavande et grège)
pl = jag(mask_from(lambda d: d.ellipse([P[0] - PLACE['rx'], P[1] - PLACE['rz'], P[0] + PLACE['rx'], P[1] + PLACE['rz']], fill=255), 8), 0.45, 40, 20)
from scipy.spatial import cKDTree
pts = []
for _ in range(230):
    a = rng.random() * 2 * np.pi; r = np.sqrt(rng.random()) * 1.05
    pts.append((P[0] + np.cos(a) * PLACE['rx'] * r, P[1] + np.sin(a) * PLACE['rz'] * r))
pts = np.array(pts); tree = cKDTree(pts)
ys, xs = np.nonzero(pl)
dd, ii = tree.query(np.c_[xs, ys], k=2)
STONE = [hexc('#e6cb9c'), hexc('#d9b98a'), hexc('#efd6aa'), hexc('#cfae82'), hexc('#e0c6a8'), hexc('#c9a7a2')]
col = np.array(STONE)[ii[:, 0] % len(STONE)]
grout = (dd[:, 1] - dd[:, 0]) < 3.2
col[grout] = hexc('#a27a55')
edgehl = ((dd[:, 1] - dd[:, 0]) < 7) & ~grout
col[edgehl] *= 0.92
plsh = np.roll(pl, 6, 0) & ~pl
img[plsh] *= 0.78
img[ys, xs] = col
# --- rivière
rx_line = np.array([river_x(z) for z in range(H)])
dx = np.abs(xx - rx_line[:, None]) + (noise(30, 50) - 0.5) * 14
bank = dx < RIVER_HW + 16
water = dx < RIVER_HW
deep = dx < RIVER_HW * 0.45
img[bank & ~water] = hexc('#9c8aa3') * (0.9 + 0.2 * noise(12, 51)[bank & ~water])[:, None]
img[water] = hexc('#3e8fc0')
img[deep] = hexc('#3479ae')
img[np.roll(water, 6, 0) & water & ~np.roll(water, 0, 0)] *= 1  # (noop, garde la forme)
# reflets en lanières (lavande)
rip = Image.new('L', (W, H), 0); d = ImageDraw.Draw(rip)
for _ in range(240):
    z = R.uniform(0, H); x = river_x(z) + R.uniform(-RIVER_HW * 0.7, RIVER_HW * 0.7)
    L = R.uniform(18, 46); t = R.uniform(4, 8)
    d.polygon([(x - L, z), (x - L * 0.3, z - t), (x + L, z - t * 0.4), (x + L * 0.4, z + t * 0.6)], fill=255)
ripm = (np.array(rip) > 0) & water
img[ripm] = hexc('#a9dbe8')
# berge : ombre sur l'eau en haut des bords
img[np.roll(~water, 7, 1) & water & (xx < rx_line[:, None])] *= 0.82
# --- touffes d'herbe et fleurs (petites découpes)
deco = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(deco)
grassy = (~pm) & (~pl) & (~bank) & (forest < 1.0)
cand = np.argwhere(grassy[::23, ::23]) * 23
R.shuffle(cand := [tuple(c) for c in cand])
for (z, x) in cand[:2600]:
    x += R.randint(-10, 10); z += R.randint(-10, 10)
    r = R.random()
    if r < 0.7:
        c = (172, 208, 96, 255) if R.random() < 0.6 else (88, 140, 60, 255)
        s = R.uniform(0.7, 1.3)
        for a in (-0.5, 0, 0.45):
            d.polygon([(x - 3 * s, z), (x + 3 * s, z), (x + math.sin(a) * 16 * s, z - 15 * s)], fill=c)
    elif r < 0.85:
        c = R.choice([(250, 232, 196, 255), (220, 155, 70, 255), (161, 135, 181, 255)])
        for a in range(5):
            aa = a * 2 * math.pi / 5
            d.ellipse([x + math.cos(aa) * 4 - 3, z + math.sin(aa) * 3 - 2.5, x + math.cos(aa) * 4 + 3, z + math.sin(aa) * 3 + 2.5], fill=c)
        d.ellipse([x - 2, z - 2, x + 2, z + 2], fill=(255, 191, 98, 255))
# cailloux sur les chemins
cp = np.argwhere(pm[::31, ::31]) * 31
for (z, x) in [tuple(c) for c in cp]:
    if R.random() < 0.55: continue
    x += R.randint(-12, 12); z += R.randint(-8, 8); s = R.uniform(4, 9)
    d.polygon([(x - s, z), (x - s * 0.4, z - s * 0.7), (x + s * 0.8, z - s * 0.5), (x + s, z + s * 0.2), (x, z + s * 0.5)], fill=(161, 135, 181, 255))
da = np.array(deco).astype(float)
a = da[..., 3:4] / 255
# ombre des décos
sha = np.roll(np.roll(da[..., 3], 2, 0), 1, 1) / 255
img = img * (1 - 0.25 * sha[..., None])
img = img * (1 - a) + da[..., :3] * a

# --- grain de papier/feutre
tex = np.array(Image.open('/tmp/work/tex-papier.png').convert('L')).astype(float)
tex = tex[20:-20, 20:-20]
tile = np.block([[tex, tex[:, ::-1]], [tex[::-1], tex[::-1, ::-1]]])
hp = tile - ndimage.gaussian_filter(tile, 6)
reps = (H // hp.shape[0] + 1, W // hp.shape[1] + 1)
grain = np.tile(hp, reps)[:H, :W]
fib = rng.normal(0, 1, (H, W)); fib = ndimage.gaussian_filter(fib, 0.7)
g2 = (noise(6, 91) - 0.5) * 0.08 + (noise(22, 92) - 0.5) * 0.06
img = img * (1 + g2[..., None] + fib[..., None] * 0.035)
img = np.clip(img, 0, 255)
day = img.astype(np.uint8)

# =========================================================
#                      SOL (nuit) : carte de dégradé
# =========================================================
lum = (0.3 * img[..., 0] + 0.55 * img[..., 1] + 0.15 * img[..., 2]) / 255
stops = [(0.0, '#191840'), (0.3, '#302868'), (0.48, '#45337e'), (0.62, '#5a3f8e'), (0.78, '#87599c'), (1.0, '#c095c2')]
xs_ = [s[0] for s in stops]; cs = np.array([hexc(s[1]) for s in stops])
gm = np.stack([np.interp(lum, xs_, cs[:, i]) for i in range(3)], -1)
tint = img * hexc('#4a46a0') / 255
night = np.clip(gm * 0.8 + tint * 0.2, 0, 255)
night[water] = night[water] * 0.4 + hexc('#25307c') * 0.6
night = night.astype(np.uint8)

# tuiles de 800 px
os_ = __import__('os')
for name, arr in (('jour', day), ('nuit', night)):
    for ty in range(0, H, 800):
        for tx in range(0, W, 800):
            Image.fromarray(arr[ty:ty + 800, tx:tx + 800]).save(f'{ROOT}assets/monde/sol-{name}-{tx // 800}-{ty // 800}.webp', quality=82, method=5)
Image.fromarray(day).resize((W // 4, H // 4), Image.LANCZOS).save('/tmp/work/sol-jour-mini.png')
Image.fromarray(night).resize((W // 4, H // 4), Image.LANCZOS).save('/tmp/work/sol-nuit-mini.png')
Image.fromarray(day[900:1500, 1200:2100]).save('/tmp/work/sol-zoom.png')
print('sol ok')
