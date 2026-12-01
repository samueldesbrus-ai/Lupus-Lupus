"""Copie la logique de partie (host.js et ses dépendances) dans serveur/src/jeu, sans les ?v= des imports."""
import re, pathlib, shutil
root = pathlib.Path(__file__).resolve().parent.parent
dst = root / 'serveur' / 'src' / 'jeu'
dst.mkdir(parents=True, exist_ok=True)
for name in ['host.js', 'roles.js', 'world2d.js', 'carte.js']:
    t = (root / 'js' / name).read_text(encoding='utf-8')
    t = re.sub(r"(from\s+'\./[\w-]+\.js)\?v=\w+'", r"\1'", t)
    (dst / name).write_text(t, encoding='utf-8')
print('logique de partie copiée dans', dst)
