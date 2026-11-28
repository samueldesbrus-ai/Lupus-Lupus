# Intègre les ressources HD de Samuel : bâtiments (jour, nuit, vitres, porte animable), roue du moulin,
# décor des missions, lieux hors du village, loup-garou animé. Écrit dans assets/monde et assets/loup.
import json, os, numpy as np
from PIL import Image
from scipy import ndimage
SRC = '/tmp/res/'; ROOT = '/home/claude/lupus-lupus/'; OUT = ROOT + 'assets/monde/'
DENS = 2.0   # pixels d'image par pixel du monde (net sur écran Retina)
meta = json.load(open(OUT + 'meta.json'))

def rgba(p): return Image.open(p).convert('RGBA')
def save(im, name, q=88): im.save(OUT + name + '.webp', quality=q, method=6)
def foot_of(a):
    al = a[..., 3] > 100; rows = np.nonzero(al.sum(1) > al.shape[1] * 0.2)[0]
    return int(rows.max()) if len(rows) else a.shape[0] - 1
def windows(night):
    r, g, b, al = [night[..., i].astype(int) for i in range(4)]
    em = (r > 200) & (g > 140) & (b < 150) & (al > 200) & (r - b > 90)
    em = ndimage.binary_opening(em, iterations=2)
    lab, k = ndimage.label(ndimage.binary_dilation(em, iterations=3))
    wins = []
    for s in ndimage.find_objects(lab):
        w, h = s[1].stop - s[1].start, s[0].stop - s[0].start
        if w * h < 300: continue
        wins.append([s[1].start, s[0].start, w, h])
    glow = np.zeros_like(night); m = ndimage.binary_dilation(em, iterations=1)
    glow[m] = night[m]; glow[..., 3] = np.where(m, 255, 0)
    return wins, glow

# ---------- bâtiments
for k in ['chaumiere-a', 'chaumiere-b', 'chaumiere-c', 'halle', 'herboristerie', 'remise', 'puits', 'cloche', 'pont', 'moulin']:
    Ww = meta[k]['w']
    j0 = rgba(SRC + f'batiments/{k}-jour.png')
    ow = int(round(Ww * DENS)); oh = int(round(j0.height * ow / j0.width))
    J = j0.resize((ow, oh), Image.LANCZOS); N = rgba(SRC + f'batiments/{k}-nuit.png').resize((ow, oh), Image.LANCZOS)
    a = np.array(J); n = np.array(N)
    save(J, f'{k}-jour'); save(N, f'{k}-nuit')
    m = {'w': Ww, 'h': round(oh / DENS, 1), 'foot': round(foot_of(a) / DENS, 1), 'night': True}
    wins, glow = windows(n)
    if wins:
        save(Image.fromarray(glow), f'{k}-vitres')
        m['wins'] = [[round(v / DENS, 1) for v in w] for w in wins]
    pth = SRC + f'batiments/{k}-porte.png'
    if os.path.exists(pth):
        P = rgba(pth).resize((ow, oh), Image.LANCZOS); p = np.array(P)
        diff = np.sqrt(((p[..., :3].astype(int) - a[..., :3].astype(int)) ** 2).sum(2)) > 45
        diff &= (a[..., 3] > 100)
        diff = ndimage.binary_opening(diff, iterations=2)
        lab, nn = ndimage.label(ndimage.binary_closing(diff, iterations=6))
        sizes = ndimage.sum(diff, lab, range(1, nn + 1)); i = int(np.argmax(sizes)) + 1
        sl = ndimage.find_objects(lab)[i - 1]
        y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
        pad = 3; x0, y0, x1, y1 = max(0, x0 - pad), max(0, y0 - pad), min(ow, x1 + pad), min(oh, y1 + pad)
        # côté des gonds : là où, porte ouverte, on voit encore le battant (proche du bois d'origine)
        cw = max(2, (x1 - x0) // 5)
        dl = np.abs(p[y0:y1, x0:x0 + cw, :3].astype(int) - a[y0:y1, x0:x0 + cw, :3].astype(int)).mean()
        dr = np.abs(p[y0:y1, x1 - cw:x1, :3].astype(int) - a[y0:y1, x1 - cw:x1, :3].astype(int)).mean()
        hinge = 'g' if dl < dr else 'd'
        save(J.crop((x0, y0, x1, y1)), f'{k}-battant')
        save(N.crop((x0, y0, x1, y1)), f'{k}-battant-nuit')
        save(P.crop((x0, y0, x1, y1)), f'{k}-ouverture')
        m['door'] = {'x': round(x0 / DENS, 1), 'y': round(y0 / DENS, 1), 'w': round((x1 - x0) / DENS, 1), 'h': round((y1 - y0) / DENS, 1), 'hinge': hinge}
        print(k, 'porte', m['door'])
    if k == 'moulin':
        d = int(round(0.38 * ow)); R = rgba(SRC + 'batiments/moulin-roue.png').resize((d, d), Image.LANCZOS)
        save(R, 'moulin-roue')
        m['wheel'] = {'cx': round(0.79 * ow / DENS, 1), 'cy': round(0.68 * oh / DENS, 1), 'r': round(d / 2 / DENS, 1)}
    meta[k] = m

# ---------- décor des missions et lieux (largeur dans le monde)
SIZES = {'decor': {'etal-plein': 210, 'etal-vide': 210, 'bois-pile-grande': 150, 'bois-pile-moyenne': 125, 'bois-pile-petite': 100,
                   'billot-hache': 95, 'sacs-grain': 120, 'seau-margelle': 105, 'sechoir-herbes': 160, 'filet-peche': 140},
         'lieux': {'camp-chasse': 430, 'pierres-levees': 470, 'champ-ble': 380, 'etang': 560, 'ruines': 430, 'cabane-bucheron': 430}}
for d, items in SIZES.items():
    for k, Ww in items.items():
        j0 = rgba(SRC + f'{d}/{k}-jour.png')
        ow = int(round(Ww * DENS)); oh = int(round(j0.height * ow / j0.width))
        J = j0.resize((ow, oh), Image.LANCZOS); N = rgba(SRC + f'{d}/{k}-nuit.png').resize((ow, oh), Image.LANCZOS)
        save(J, f'{k}-jour'); save(N, f'{k}-nuit')
        meta[k] = {'w': Ww, 'h': round(oh / DENS, 1), 'foot': round(foot_of(np.array(J)) / DENS, 1), 'night': True}
json.dump(meta, open(OUT + 'meta.json', 'w'), indent=1)

# ---------- loup-garou
os.makedirs(ROOT + 'assets/loup', exist_ok=True)
info = {}
import glob
for f in sorted(glob.glob(SRC + 'loup/*.png')):
    name = os.path.basename(f)[:-4]
    im = rgba(f).resize((384, 384), Image.LANCZOS); a = np.array(im).astype(int)
    im.save(ROOT + f'assets/loup/{name}.webp', quality=88, method=6)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    eye = (r > 200) & (g > 170) & (b < 140) & (a[..., 3] > 200)
    al = a[..., 3] > 100; ys, xs = np.nonzero(al)
    e = None
    if eye.sum() > 3:
        ey, ex = np.nonzero(eye); e = [round(ex.mean() / 384, 3), round(ey.mean() / 384, 3)]
    info[name] = {'eye': e, 'top': round(ys.min() / 384, 3)}
json.dump(info, open(ROOT + 'assets/loup/loup.json', 'w'))
print('loup', {k: v for k, v in list(info.items())[:4]}, 'yeux trouvés', sum(1 for v in info.values() if v['eye']))
