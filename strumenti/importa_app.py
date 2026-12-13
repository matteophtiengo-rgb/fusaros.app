"""Copia un artefatto nel sito senza modificarne il codice: aggiunge solo, in cima alla <head>,
le tre righe che lo collegano al login unico e all'archivio centrale (shared/ponte.js).

Uso:  python3 strumenti/importa_app.py <codice app> <file html scaricato dall'artefatto>
Es.:  python3 strumenti/importa_app.py cavi ~/Scaricati/gestione-cavi.html

Va rilanciato ogni volta che l'app viene aggiornata nell'artefatto originale."""
import sys, re, hashlib, pathlib, datetime

APP = {   # raccolta utenti e chiave di sessione che ogni app usava negli artefatti
    'commesse':    dict(utenti='team/auth/users', sessione='dico-sessione'),
    'fv':          dict(utenti='utenti',          sessione='archivio-fv-sessione'),
    'cavi':        dict(utenti='utenti',          sessione='pp.sessione'),
    'pulsantiere': dict(utenti='utenti',          sessione='pp.sessione'),
    'luci':        dict(utenti='users',           sessione='fusaro.progettazione.luci.session'),
}
INIZIO, FINE = '<!-- FUSARO-PONTE (inizio) -->', '<!-- FUSARO-PONTE (fine) -->'

def importa(codice, sorgente):
    root = pathlib.Path(__file__).resolve().parent.parent
    html = pathlib.Path(sorgente).read_bytes().decode('utf-8')  # byte per byte, senza toccare gli a capo
    html = re.sub(re.escape(INIZIO) + r'.*?' + re.escape(FINE) + r'\n?', '', html, flags=re.S)  # se già importato
    sha = hashlib.sha256(html.encode('utf-8')).hexdigest()
    c = APP[codice]
    ponte = (f"{INIZIO}\n<script>window.FZ_PONTE={{app:'{codice}',utenti:'{c['utenti']}',sessione:'{c['sessione']}'}};</script>\n"
             f"<script src=\"../../shared/config.js\"></script>\n<script src=\"../../shared/ponte.js\"></script>\n{FINE}\n")
    m = re.search(r'<head[^>]*>', html, re.I)
    if not m: sys.exit('Nessun <head> nel file')
    out = html[:m.end()] + '\n' + ponte + html[m.end():]
    dest = root / 'app' / codice
    dest.mkdir(parents=True, exist_ok=True)
    (dest / 'index.html').write_bytes(out.encode('utf-8'))
    (dest / 'ORIGINE.txt').write_text(
        f"Copia identica dell'artefatto originale, importata il {datetime.date.today():%d/%m/%Y}.\n"
        f"SHA-256 del codice originale (senza le righe del ponte): {sha}\n"
        f"Dimensione originale: {len(html.encode('utf-8'))} byte\n", encoding='utf-8')
    print(f'{codice}: importato ({len(html)//1024} KB), sha256 {sha[:16]}…')

if __name__ == '__main__':
    importa(sys.argv[1], sys.argv[2])
