"""Rigenera shared/icone.css con le sole icone Tabler usate nelle pagine (al posto del font completo).
Va rilanciato quando si usa un'icona nuova: python3 tests/genera_icone.py"""
import re, json, glob, urllib.request, urllib.parse, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
nomi = set()
for f in [root/'index.html', *root.glob('shared/*.js'), *root.glob('sezioni/*.js')]:
    nomi |= set(re.findall(r'ti-([a-z0-9-]+)', f.read_text()))
cat = json.loads(re.search(r'CATALOGO = (\[.*\]);', (root/'shared/catalogo.js').read_text(), re.S).group(1))
nomi |= {z['icona'] for z in cat if z['icona']} | {'alert-circle', 'circle-check', 'info-circle', 'apps', 'user', 'building', 'chevron-up', 'chevron-down'}
out = ['/* GENERATO da tests/genera_icone.py: icone Tabler (licenza MIT) usate dalle app, al posto del font completo. */',
       '.ti{display:inline-block;width:1em;height:1em;flex:none;vertical-align:-.125em;background:currentColor;-webkit-mask:var(--i) center/contain no-repeat;mask:var(--i) center/contain no-repeat}']
for n in sorted(nomi):
    try:
        s = urllib.request.urlopen(f'https://cdn.jsdelivr.net/npm/@tabler/icons@3/icons/outline/{n}.svg').read().decode()
    except Exception:
        print('icona non trovata:', n); continue
    s = re.sub(r'<!--.*?-->', '', s, flags=re.S); s = re.sub(r'\s*class="[^"]*"', '', s)
    s = re.sub(r'>\s+<', '><', s).strip().replace('stroke="currentColor"', 'stroke="black"')
    out.append(f'.ti-{n}{{--i:url("data:image/svg+xml,{urllib.parse.quote(s, safe=" /=:;,-.()")}")}}')
(root/'shared/icone.css').write_text('\n'.join(out) + '\n')
print(len(out) - 2, 'icone')
