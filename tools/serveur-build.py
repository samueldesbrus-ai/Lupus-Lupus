"""Prépare le déploiement du serveur de parties :
- copie la logique de partie (host.js et dépendances) dans serveur/src/jeu, sans les ?v= des imports ;
- copie le jeu (page, styles, scripts, images, sons) dans serveur/public, servi par le même Worker.
"""
import re, pathlib, shutil
root = pathlib.Path(__file__).resolve().parent.parent
dst = root / 'serveur' / 'src' / 'jeu'
dst.mkdir(parents=True, exist_ok=True)
for name in ['host.js', 'roles.js', 'world2d.js', 'carte.js']:
    t = (root / 'js' / name).read_text(encoding='utf-8')
    t = re.sub(r"(from\s+'\./[\w-]+\.js)\?v=\w+'", r"\1'", t)
    (dst / name).write_text(t, encoding='utf-8')
pub = root / 'serveur' / 'public'
if pub.exists(): shutil.rmtree(pub)
pub.mkdir(parents=True)
for f in ['index.html', 'manifest.webmanifest']:
    shutil.copy2(root / f, pub / f)
for d in ['css', 'js', 'assets', 'vendor']:
    shutil.copytree(root / d, pub / d)
n = sum(1 for _ in pub.rglob('*') if _.is_file())
print(f'logique de partie -> {dst} ; jeu ({n} fichiers) -> {pub}')
