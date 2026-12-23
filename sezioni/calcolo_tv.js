// Sezione "Calcolo impianto TV": disegno dell'impianto con livelli calcolati, salvataggio, lavoro collegato, esportazione.
// calcolo_tv_cad.js = disegno · _archivio.js = salvataggio e lavori · _report.js = PDF, Word, Excel · _componenti.js = dati Fracarro
import { tabella } from './calcolo_tv_componenti.js';
import { monta as montaDisegno } from './calcolo_tv_cad.js';

const CSS = `.tv-comp{margin-top:var(--gap)}.tv-comp summary{min-height:var(--tap);display:flex;align-items:center;cursor:pointer;font-weight:600}.tv-comp h3{margin:16px 0 8px;font-size:15px}
.tv-comp table{width:100%;max-width:560px;border-collapse:collapse;font-size:14px}.tv-comp th,.tv-comp td{padding:8px 4px;text-align:right;border-bottom:1px solid var(--line)}.tv-comp th:first-child,.tv-comp td:first-child{text-align:left}
.tv-comp small{display:block;color:var(--text-2)}.tv-comp ul{margin:0;padding-left:20px}.tv-comp li{margin:6px 0}`;

export async function monta(el, ctx) {
  if (!document.getElementById('tv-css-comp')) { const st = document.createElement('style'); st.id = 'tv-css-comp'; st.textContent = CSS; document.head.appendChild(st); }
  el.innerHTML = `<div id="tv-disegno"></div>
    <details class="card tv-comp"><summary>Dati dei componenti Fracarro</summary><p class="sotto">Valori in banda TV 47-862 MHz, dalle schede tecniche.</p>${tabella()}</details>
    <details class="card tv-comp"><summary>Formule e termini</summary><ul>
      <li>Perdita cavo = metri × (dB ogni 100 m) / 100</li>
      <li>Livello dopo un derivatore = ingresso − passaggio (uscita sotto) oppure − derivazione (uscite ai lati)</li>
      <li>Livello dopo un partitore = ingresso − perdita del partitore</li>
      <li>Uscita amplificatore da palo = segnale in ingresso + guadagno; l'alimentatore 12 V si mette sotto, sullo stesso cavo</li>
      <li>Livello alla presa = uscita di centrale o amplificatore − tutte le perdite fino alla presa − perdita presa</li>
      <li>Segnale antenna = campo in zona (dBµV/m) + guadagno antenna − 20 × log10(MHz) + 31,5 (calcolato a 694 MHz)</li>
      <li>Guadagno = uscita centrale − (segnale antenna − perdita cavo antenna)</li>
      <li>Uscita utile = uscita di targa − 7,5 × log10(mux − 1)</li>
      <li><b>mux</b>: canale digitale che trasporta più programmi TV</li>
      <li><b>dB</b>: quanto il segnale aumenta o diminuisce</li>
      <li><b>dBµV</b>: livello del segnale in un punto (0 dBµV = 1 µV)</li></ul></details>`;
  await montaDisegno(el.querySelector('#tv-disegno'), ctx);
}
