# Librerie copiate nel sito

Prese da npm il 25/12/2026, versioni fisse: il sito non dipende da siti esterni e nulla si aggiorna da solo.

| File | Pacchetto e versione |
| --- | --- |
| supabase.js | @supabase/supabase-js 2.121.0 (`npx esbuild --bundle --format=esm --minify`, esporta `createClient`) |
| react.production.min.js, react-dom.production.min.js | react / react-dom 18.3.1 |
| lucide-react.min.js | lucide-react 0.383.0 |
| pdf-lib.min.js, pdf-lib.esm.min.js | pdf-lib 1.17.1 |
| pdf.min.js, pdf.worker.min.js | pdfjs-dist 3.11.174 |
| jspdf.umd.min.js, jspdf.plugin.autotable.min.js | jspdf 2.5.1, jspdf-autotable 3.8.2 |
| exceljs.min.js, xlsx.full.min.js, jszip.min.js | exceljs 4.4.0, xlsx 0.18.5, jszip 3.10.1 |
| three.min.js, OrbitControls.js | three 0.128.0 |

Restano esterni solo i caratteri (Google Fonts): senza rete si usano quelli del dispositivo.
Le app li usano grazie a `strumenti/correzioni.py`, che a ogni importazione sostituisce gli indirizzi esterni.
