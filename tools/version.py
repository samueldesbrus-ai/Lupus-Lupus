"""Ajoute un numéro de version (?v=...) au CSS, au JS et à chaque import de module.

À lancer avant chaque mise en ligne : les téléphones (et l'app sur l'écran d'accueil)
gardent sinon en cache les anciens fichiers pendant une dizaine de minutes.
Usage : python3 tools/version.py [racine-du-projet]
"""
import re, sys, time, pathlib

root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.')
v = time.strftime('%Y%m%d%H%M%S')

html = root / 'index.html'
s = html.read_text(encoding='utf-8')
s = re.sub(r'(href="css/style\.css)(\?v=\w+)?"', rf'\1?v={v}"', s)
s = re.sub(r'(src="js/main\.js)(\?v=\w+)?"', rf'\1?v={v}"', s)
html.write_text(s, encoding='utf-8')

for f in (root / 'js').glob('*.js'):
    t = f.read_text(encoding='utf-8')
    t2 = re.sub(r"""(from\s+'\./[\w-]+\.js)(\?v=\w+)?'""", rf"\1?v={v}'", t)
    t2 = re.sub(r"""(import\('\./[\w-]+\.js)(\?v=\w+)?'\)""", rf"\1?v={v}')", t2)
    if t2 != t:
        f.write_text(t2, encoding='utf-8')
print('version', v)
