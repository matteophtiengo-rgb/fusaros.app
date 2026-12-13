"""Genera shared/catalogo.js (anteprima senza archivio) dalle righe di 'sezioni' in supabase/schema.sql."""
import re, json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
s = (root / 'supabase/schema.sql').read_text()
blk = s[s.index('insert into public.sezioni'):]
blk = blk[:blk.index('on conflict')]
righe = []
for m in re.finditer(r"^\s*\((.*)\),?\s*$", blk, re.M):
    vals = re.findall(r"'((?:''|[^'])*)'|(\d+)|(null)", m.group(1))
    v = [a.replace("''", "'") if a else (int(b) if b else None) for a, b, c in vals]
    k = ['codice','app','gruppo','gruppo_ordine','nome','descrizione','icona','ordine','url_attuale','modulo','ruolo_minimo','pagina']
    righe.append(dict(zip(k, v)))
out = "// GENERATO da tests/genera_catalogo.py: non modificare a mano.\n// Usato solo per l'anteprima, quando l'archivio non è collegato.\nexport const CATALOGO = " + json.dumps(righe, ensure_ascii=False, indent=1) + ";\n"
(root / 'shared/catalogo.js').write_text(out)
print(len(righe), 'sezioni')
