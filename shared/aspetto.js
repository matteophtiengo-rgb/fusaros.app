// Aspetto comune a pagina iniziale e app: tema, palette, vetro e tono, come in Gestione documenti commesse.
// GENERATO in parte da Gestione documenti commesse (palette): stessi nomi e stessi colori.
export const PALETTE = {"classica": {"n": "Classica", "l": {}, "d": {}}, "petrolio": {"n": "Petrolio", "l": {"bg": "#e8ecee", "surface": "#fbfcfc", "sunk": "#f0f3f4", "ink": "#162027", "muted": "#566570", "line": "#d0d8dc", "accent": "#0f5f7a", "accent-ink": "#ffffff", "accent-soft": "#d9ebf2"}, "d": {"bg": "#0f1316", "surface": "#161b1f", "sunk": "#1c2227", "ink": "#e2e8ec", "muted": "#93a0a9", "line": "#2c353c", "accent": "#5cb5d3", "accent-ink": "#10161c", "accent-soft": "#1a3340"}}, "blu": {"n": "Blu", "l": {"bg": "#e8ecee", "surface": "#fbfcfc", "sunk": "#f0f3f4", "ink": "#162027", "muted": "#566570", "line": "#d0d8dc", "accent": "#2453b3", "accent-ink": "#ffffff", "accent-soft": "#dde6f7"}, "d": {"bg": "#0f1316", "surface": "#161b1f", "sunk": "#1c2227", "ink": "#e2e8ec", "muted": "#93a0a9", "line": "#2c353c", "accent": "#7ea3f0", "accent-ink": "#10161c", "accent-soft": "#1f2b47"}}, "ambra": {"n": "Ambra", "l": {"bg": "#e8ecee", "surface": "#fbfcfc", "sunk": "#f0f3f4", "ink": "#162027", "muted": "#566570", "line": "#d0d8dc", "accent": "#a8620a", "accent-ink": "#ffffff", "accent-soft": "#f6e5cf"}, "d": {"bg": "#0f1316", "surface": "#161b1f", "sunk": "#1c2227", "ink": "#e2e8ec", "muted": "#93a0a9", "line": "#2c353c", "accent": "#f0b45a", "accent-ink": "#10161c", "accent-soft": "#3d2e17"}}, "viola": {"n": "Viola", "l": {"bg": "#e8ecee", "surface": "#fbfcfc", "sunk": "#f0f3f4", "ink": "#162027", "muted": "#566570", "line": "#d0d8dc", "accent": "#6a3fb0", "accent-ink": "#ffffff", "accent-soft": "#e8def6"}, "d": {"bg": "#0f1316", "surface": "#161b1f", "sunk": "#1c2227", "ink": "#e2e8ec", "muted": "#93a0a9", "line": "#2c353c", "accent": "#b393ef", "accent-ink": "#10161c", "accent-soft": "#322448"}}, "grafite": {"n": "Grafite", "l": {"bg": "#eceded", "surface": "#ffffff", "sunk": "#f5f5f6", "ink": "#1b1d20", "muted": "#5d6167", "line": "#d5d7da", "accent": "#3b4651", "accent-ink": "#ffffff", "accent-soft": "#e4e7ea"}, "d": {"bg": "#121314", "surface": "#1c1d1f", "sunk": "#161719", "ink": "#e7e8ea", "muted": "#9ea2a8", "line": "#313337", "accent": "#b9c3ce", "accent-ink": "#111316", "accent-soft": "#2a2f35"}}, "verde": {"n": "Verde", "l": {"bg": "#ecf1ed", "surface": "#ffffff", "sunk": "#f4f8f5", "ink": "#15241a", "muted": "#56685b", "line": "#cfdbd2", "accent": "#2d6a3e", "accent-ink": "#ffffff", "accent-soft": "#dfeee3"}, "d": {"bg": "#0f1611", "surface": "#17211a", "sunk": "#121a14", "ink": "#e2ece4", "muted": "#93a898", "line": "#29392d", "accent": "#7cc893", "accent-ink": "#0c1a10", "accent-soft": "#1b3322"}}, "rosso": {"n": "Rosso", "l": {"bg": "#f3eeed", "surface": "#ffffff", "sunk": "#faf6f5", "ink": "#2a1716", "muted": "#6e5856", "line": "#e0d3d1", "accent": "#a1232a", "accent-ink": "#ffffff", "accent-soft": "#f6e3e4"}, "d": {"bg": "#170f10", "surface": "#221718", "sunk": "#1b1213", "ink": "#f0e4e4", "muted": "#b39b9c", "line": "#3d2a2c", "accent": "#f08a92", "accent-ink": "#1e0b0d", "accent-soft": "#3a1f23"}}, "ottanio": {"n": "Ottanio", "l": {"bg": "#ebf1f1", "surface": "#ffffff", "sunk": "#f3f8f8", "ink": "#132424", "muted": "#536a6a", "line": "#cedbdb", "accent": "#1d6c70", "accent-ink": "#ffffff", "accent-soft": "#dcecec"}, "d": {"bg": "#0d1616", "surface": "#152121", "sunk": "#101a1a", "ink": "#dfeded", "muted": "#8fa8a8", "line": "#263a3a", "accent": "#6cc6c9", "accent-ink": "#08191a", "accent-soft": "#183536"}}, "sabbia": {"n": "Sabbia", "l": {"bg": "#f2efe9", "surface": "#fffdf9", "sunk": "#f8f5ef", "ink": "#26211a", "muted": "#6b6252", "line": "#ddd5c7", "accent": "#7a5a1e", "accent-ink": "#ffffff", "accent-soft": "#f1e8d6"}, "d": {"bg": "#15130f", "surface": "#1f1c16", "sunk": "#191712", "ink": "#ece6da", "muted": "#aaa08e", "line": "#38322a", "accent": "#e0b866", "accent-ink": "#1a1408", "accent-soft": "#382e1a"}}};
export const TEMI = [['light', 'Chiaro', 'sun'], ['mid', 'Penombra', 'sun-moon'], ['dark', 'Scuro', 'moon'], ['auto', 'Sistema', 'device-desktop']];
export const LOOK_BASE = { tema: 'auto', palette: 'classica', glass: true, tone: 'grigio' };
// Colori di base dei temi (tono caldo e tono grigio), presi da Gestione documenti commesse
const BASE = {
  caldo: {
    light: { bg: '#e8ecee', surface: '#fbfcfc', sunk: '#f0f3f4', ink: '#162027', muted: '#566570', line: '#d0d8dc', accent: '#a4521a', 'accent-ink': '#ffffff', 'accent-soft': '#f4e4d7', ok: '#1d7546', warn: '#8f5d00', bad: '#b0352a' },
    mid:   { bg: '#2b3238', surface: '#343c43', sunk: '#3b444c', ink: '#e4e9ec', muted: '#adb8bf', line: '#4c5760', accent: '#eba06a', 'accent-ink': '#1d1208', 'accent-soft': '#4d3b2e', ok: '#76d29b', warn: '#efc062', bad: '#f39085' },
    dark:  { bg: '#0f1316', surface: '#161b1f', sunk: '#1c2227', ink: '#e2e8ec', muted: '#93a0a9', line: '#2c353c', accent: '#e08a4c', 'accent-ink': '#1a1006', 'accent-soft': '#38251a', ok: '#5cc58a', warn: '#e7b04a', bad: '#ef7b6f' },
  },
  grigio: {
    light: { bg: '#f4f4f5', surface: '#ffffff', sunk: '#f4f4f5', ink: '#18181b', muted: '#52525b', line: '#e4e4e7' },
    mid:   { bg: '#27272a', surface: '#303034', sunk: '#3a3a3f', ink: '#f4f4f5', muted: '#b4b4bc', line: '#4a4a51' },
    dark:  { bg: '#0f0f11', surface: '#18181b', sunk: '#202024', ink: '#ececef', muted: '#a1a1aa', line: '#2e2e34' },
  },
};
const LOOK_K = 'fusaro-look';
export function leggiLook() {
  try { return { ...LOOK_BASE, ...(JSON.parse(localStorage.getItem(LOOK_K)) || {}) }; } catch { return { ...LOOK_BASE }; }
}
export function scriviLook(l) {
  try { localStorage.setItem(LOOK_K, JSON.stringify({ ...LOOK_BASE, ...l })); } catch {}
}
const scuroSistema = () => window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
// Applica l'aspetto alla pagina: variabili CSS della pagina iniziale ricavate dai colori delle app
export function applicaLook(l = leggiLook()) {
  const t = l.tema === 'auto' ? (scuroSistema() ? 'dark' : 'light') : l.tema;
  const v = { ...BASE.caldo[t], ...(l.tone === 'caldo' ? {} : BASE.grigio[t]) };
  const p = PALETTE[l.palette];
  if (p && l.palette !== 'classica') Object.assign(v, t === 'light' ? p.l : t === 'dark' ? p.d
    : { accent: p.d.accent, 'accent-ink': p.d['accent-ink'], 'accent-soft': p.d['accent-soft'] });
  const r = document.documentElement, s = r.style;
  const mix = (a, b, q) => `color-mix(in srgb, ${a} ${q}%, ${b})`;
  s.setProperty('--bg', v.bg); s.setProperty('--card', v.surface); s.setProperty('--card-2', v.sunk);
  s.setProperty('--text', v.ink); s.setProperty('--text-2', v.muted); s.setProperty('--line', v.line);
  s.setProperty('--line-2', mix(v.line, v.ink, 78)); s.setProperty('--accent', v.accent);
  s.setProperty('--accent-ink', v['accent-ink']); s.setProperty('--accent-soft', v['accent-soft']);
  s.setProperty('--ok', v.ok); s.setProperty('--warn', v.warn); s.setProperty('--err', v.bad);
  s.setProperty('--ok-soft', mix(v.ok, v.surface, 16)); s.setProperty('--warn-soft', mix(v.warn, v.surface, 16)); s.setProperty('--err-soft', mix(v.bad, v.surface, 16));
  r.dataset.tema = t === 'light' ? 'chiaro' : 'scuro';   // per le regole che distinguono chiaro e scuro (logo, ombre)
  r.dataset.vista = t;
  if (l.glass !== false) r.dataset.glass = ''; else delete r.dataset.glass;
  r.style.colorScheme = t === 'light' ? 'light' : 'dark';
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = v.bg;
}
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (leggiLook().tema === 'auto') applicaLook(); }); } catch {}
applicaLook();
