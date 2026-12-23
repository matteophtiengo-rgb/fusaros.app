// Partitori e derivatori Fracarro: valori in banda TV 47-862 MHz dalle schede tecniche.
// [serie, nome, codice, uscite, perdita di passaggio dB, perdita di derivazione dB] — nei partitori manca la derivazione.
const F = 'PA-DE (connettore F)', M = 'PAM-DEM (morsetto)', C = 'CAD-S (morsetto)';
export const COMPONENTI = [
  [F, 'PA2', '280701', 2, 4], [F, 'PA3', '280703', 3, 8], [F, 'PA4', '280702', 4, 8.5], [F, 'PA6', '280704', 6, 11], [F, 'PA8', '280705', 8, 12.5],
  [F, 'DE1-10', '280710', 1, 1.3, 10.5], [F, 'DE1-14', '280711', 1, 0.8, 14], [F, 'DE1-18', '280712', 1, 0.7, 18.5], [F, 'DE1-22', '280713', 1, 0.5, 22],
  [F, 'DE2-10', '280714', 2, 2.5, 10], [F, 'DE2-14', '280715', 2, 1.5, 14], [F, 'DE2-18', '280716', 2, 1.2, 18], [F, 'DE2-22', '280717', 2, 1.1, 22],
  [F, 'DE4-12', '280718', 4, 3.9, 11.5], [F, 'DE4-14', '280719', 4, 2.4, 13.8], [F, 'DE4-18', '280720', 4, 1.3, 18], [F, 'DE4-22', '280721', 4, 1, 21.8],
  [F, 'DE6-16', '280722', 6, 5, 14], [F, 'DE6-20', '280723', 6, 3, 19], [F, 'DE8-16', '280725', 8, 5, 15], [F, 'DE8-20', '280726', 8, 3, 19],
  [M, 'PA2M', '287456', 2, 4.3], [M, 'PA3M', '287457', 3, 7.2], [M, 'PA4M', '287458', 4, 8.7], [M, 'PA5M', '287459', 5, 11.2],
  [M, 'DE110M', '287460', 1, 1.7, 10], [M, 'DE114M', '287461', 1, 1.3, 14], [M, 'DE118M', '287462', 1, 1.1, 18], [M, 'DE122M', '287463', 1, 1.1, 22],
  [M, 'DE210M', '287464', 2, 3.5, 10], [M, 'DE214M', '287465', 2, 2.4, 14], [M, 'DE218M', '287466', 2, 1.7, 18], [M, 'DE222M', '287467', 2, 1.3, 22],
  [M, 'DE412M', '287468', 4, 4.3, 11.5], [M, 'DE414M', '287469', 4, 4, 14], [M, 'DE418M', '287470', 4, 2.2, 18], [M, 'DE422M', '287471', 4, 1.5, 22],
  [C, 'CD1-14', '', 1, 0.8, 14.5], [C, 'CD2-10', '220830', 2, 3, 10], [C, 'CD2-14', '220834', 2, 1.5, 15], [C, 'CD4-12', '220852', 4, 3.7, 12], [C, 'CD4-18', '220858', 4, 1.5, 18],
];
// nome: [passaggio, derivazione, uscite]
export const DERIVATORI = Object.fromEntries(COMPONENTI.filter(c => c[5] !== undefined).map(c => [c[1], [c[4], c[5], c[3]]]));
// nome: [perdita, uscite]
export const PARTITORI = Object.fromEntries(COMPONENTI.filter(c => c[5] === undefined).map(c => [c[1], [c[4], c[3]]]));

// Amplificatori da palo Fracarro (12 V): banda UHF, regolazione 0-15 dB. min = guadagno minimo
export const AMPLI = {
  'MAP2r3+U T2': { codice: '223753', max: 25, min: 10, uscita: 116, rumore: 4, mA: 80 },
  'MAP4rU T2+': { codice: '223752', max: 42, min: 27, uscita: 116, rumore: 3, mA: 100 },
};
// Alimentatori Fracarro 12 V 200 mA, da mettere sul cavo che scende dall'amplificatore
export const ALIM = {
  MINIPOWER12P: { codice: '270021', uscite: 1, perdita: 0.5, mA: 200 },
  PSU1202F2: { codice: '287789', uscite: 2, perdita: 4, mA: 200 },
};
export const SERIE = [F, M, C];
// Blocchi del pannello laterale, divisi per tipologia, per la serie scelta
export function blocchi(serie) {
  const di = f => COMPONENTI.filter(c => c[0] === serie && f(c)).map(c => c[1]), g = [['Testa', ['antenna', 'centrale']], ['Amplificatori da palo', Object.keys(AMPLI)], ['Alimentatori 12 V', Object.keys(ALIM)], ['Prese', ['presa']]];
  const part = di(c => c[5] === undefined); if (part.length) g.push(['Partitori', part]);
  for (const v of [1, 2, 4, 6, 8]) { const d = di(c => c[5] !== undefined && c[3] === v); if (d.length) g.push([`Derivatori ${v} ${v === 1 ? 'via' : 'vie'}`, d]); }
  return g;
}
const it = v => v.toLocaleString('it-IT');
export const dati = n => DERIVATORI[n] ? `${DERIVATORI[n][2]} ${DERIVATORI[n][2] === 1 ? 'via' : 'vie'}, passaggio ${it(DERIVATORI[n][0])} dB, derivazione ${it(DERIVATORI[n][1])} dB`
  : PARTITORI[n] ? `${PARTITORI[n][1]} vie, perdita ${it(PARTITORI[n][0])} dB`
  : AMPLI[n] ? `guadagno UHF da ${AMPLI[n].min} a ${AMPLI[n].max} dB, uscita massima ${AMPLI[n].uscita} dBµV, assorbe ${AMPLI[n].mA} mA a 12 V`
  : ALIM[n] ? `12 V ${ALIM[n].mA} mA, ${ALIM[n].uscite === 1 ? '1 uscita' : ALIM[n].uscite + ' uscite'}, perdita ${it(ALIM[n].perdita)} dB` : '';
// <option> raggruppate per serie. tipi: 'tutti' | 'der' | 'part'
export function opzioni(scelto, tipi = 'tutti', conDati = false) {
  for (const g of [AMPLI, ALIM]) if (g[scelto]) return Object.keys(g).map(n => `<option${n === scelto ? ' selected' : ''}>${n}</option>`).join('');
  const gruppo = (serie, der) => {
    const v = COMPONENTI.filter(c => c[0] === serie && (c[5] !== undefined) === der);
    return v.length ? `<optgroup label="${der ? 'Derivatori' : 'Partitori'} ${serie}">${v.map(([, n]) => `<option value="${n}"${n === scelto ? ' selected' : ''}>${n}${conDati ? ' · ' + dati(n) : ''}</option>`).join('')}</optgroup>` : '';
  };
  return (tipi === 'part' ? '' : [F, M, C].map(x => gruppo(x, true)).join('')) + (tipi === 'der' ? '' : [F, M, C].map(x => gruppo(x, false)).join(''));
}
export function tabella() {
  const riga = (n, c, ...v) => `<tr><td><b>${n}</b><small>${c}</small></td>${v.map(x => `<td>${x}</td>`).join('')}</tr>`;
  return `<h3>Amplificatori da palo 12 V</h3><table><thead><tr><th>Modello</th><th>Guad. dB</th><th>Max dBµV</th><th>mA</th></tr></thead><tbody>${Object.entries(AMPLI).map(([n, a]) => riga(n, a.codice, `${a.min}–${a.max}`, a.uscita, a.mA)).join('')}</tbody></table>
    <h3>Alimentatori 12 V</h3><table><thead><tr><th>Modello</th><th>Uscite</th><th>Perd. dB</th><th>mA</th></tr></thead><tbody>${Object.entries(ALIM).map(([n, a]) => riga(n, a.codice, a.uscite, it(a.perdita), a.mA)).join('')}</tbody></table>` + [F, M, C].map(x => `<h3>${x}</h3><table><thead><tr><th>Modello</th><th>Vie</th><th>Pass. dB</th><th>Deriv. dB</th></tr></thead><tbody>${COMPONENTI.filter(c => c[0] === x).map(c =>
    `<tr><td><b>${c[1]}</b>${c[2] ? `<small>${c[2]}</small>` : ''}</td><td>${c[3]}</td><td>${it(c[4])}</td><td>${c[5] === undefined ? '–' : it(c[5])}</td></tr>`).join('')}</tbody></table>`).join('');
}
