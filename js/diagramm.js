// Volumen und Intensität über die Wochen; beide auf derselben Skala 0–10.
import { zahl, esc } from './helfer.js';
import { kw, spanne } from './datum.js';

const H = 190, OBEN = 10, UNTEN = 8;
const y = (w) => OBEN + (1 - Math.min(10, Math.max(0, w)) / 10) * (H - OBEN - UNTEN);
const FARBE = { volumen: 'var(--volumen)', intensitaet: 'var(--intensitaet)' };
export const NAME = { volumen: 'Volumen', intensitaet: 'Intensität' };

/** Linienzüge; Lücken bleiben Lücken. */
function linie(punkte, farbe, soll) {
  let d = '', offen = false;
  for (const [x, w] of punkte) {
    if (w === null) { offen = false; continue; }
    d += `${offen ? 'L' : 'M'}${x.toFixed(1)} ${y(w).toFixed(1)}`; offen = true;
  }
  if (!d) return '';
  const einzeln = punkte.filter(([, w], i) => w !== null && (!soll || ((punkte[i - 1]?.[1] ?? null) === null && (punkte[i + 1]?.[1] ?? null) === null)));
  return `<path d="${d}" fill="none" stroke="${farbe}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${soll ? ' stroke-dasharray="1 5"' : ''}/>`
    + einzeln.map(([x, w]) => `<circle cx="${x.toFixed(1)}" cy="${y(w).toFixed(1)}" r="4" fill="${farbe}" stroke="var(--flaeche)" stroke-width="2"/>`).join('');
}

/** daten: [{ montag, soll: {volumen, intensitaet}, ist: {volumen, intensitaet} }]; `links` = Platz für die Skala. */
export function diagramm(daten, breite, { links = 0, heute = null, skala = true } = {}) {
  const b = (breite - links) / daten.length, x = (i) => links + (i + 0.5) * b;
  const reihe = (art, feld) => daten.map((d, i) => [x(i), d[art][feld]]);
  const jetzt = daten.findIndex((d) => d.montag === heute);
  return `<svg class="diagramm" width="${breite}" height="${H}" viewBox="0 0 ${breite} ${H}" role="img" aria-label="Volumen und Intensität je Woche, Werte stehen in der Tabelle" data-links="${links}">
    ${jetzt >= 0 ? `<rect x="${x(jetzt) - b / 2}" y="0" width="${b}" height="${H}" fill="var(--akzent-hell)"/>` : ''}
    ${[0, 5, 10].map((w) => `<line x1="${links}" x2="${breite}" y1="${y(w)}" y2="${y(w)}" stroke="var(--linie)"/>${skala && links ? `<text x="${links - 6}" y="${y(w) + 4}" text-anchor="end">${w}</text>` : w ? `<text x="4" y="${y(w) + 12}">${w}</text>` : ''}`).join('')}
    ${['volumen', 'intensitaet'].map((f) => linie(reihe('soll', f), FARBE[f], true)).join('')}
    ${['volumen', 'intensitaet'].map((f) => linie(reihe('ist', f), FARBE[f], false)).join('')}
    <line class="faden" y1="0" y2="${H}" stroke="var(--leise)" visibility="hidden"/>
  </svg>`;
}

export const legende = () => `<div class="legende">${['volumen', 'intensitaet'].map((f) => `
  <span><svg width="24" height="8"><path d="M2 4H22" stroke="${FARBE[f]}" stroke-width="2" stroke-dasharray="1 5" stroke-linecap="round"/></svg>${NAME[f]} Soll</span>
  <span><svg width="24" height="8"><path d="M2 4H22" stroke="${FARBE[f]}" stroke-width="2"/><circle cx="12" cy="4" r="3" fill="${FARBE[f]}"/></svg>${NAME[f]} Ist</span>`).join('')}</div>`;

/** Fadenkreuz und Werte unter dem Zeiger. `finde` liefert die Daten zum gerade gezeigten Diagramm. */
export function zeiger(wurzel, tipp, finde) {
  const weg = () => { tipp.hidden = true; document.querySelectorAll('.faden').forEach((f) => f.setAttribute('visibility', 'hidden')); };
  const zeige = (e) => {
    const svg = e.target.closest?.('svg.diagramm');
    if (!svg) return weg();
    const daten = finde(svg), r = svg.getBoundingClientRect(), links = +svg.dataset.links;
    const b = (r.width - links) / daten.length, i = Math.floor((e.clientX - r.left - links) / b);
    if (!daten[i]) return weg();
    const d = daten[i], faden = svg.querySelector('.faden'), xx = links + (i + 0.5) * b;
    faden.setAttribute('x1', xx); faden.setAttribute('x2', xx); faden.setAttribute('visibility', 'visible');
    tipp.innerHTML = `<strong>KW ${kw(d.montag)}</strong> <span class="leise">${spanne(d.montag)}</span>${d.typ ? `<br>${esc(d.typ)}` : ''}${['volumen', 'intensitaet'].map((f) =>
      `<br>${NAME[f]}: Soll ${zahl(d.soll[f])}, Ist ${zahl(d.ist[f])}${d.unvollstaendig?.[f] ? ' (unvollständig)' : ''}`).join('')}`;
    tipp.hidden = false;
    const t = tipp.getBoundingClientRect();
    tipp.style.left = `${Math.min(innerWidth - t.width - 8, Math.max(8, e.clientX + 14))}px`;
    tipp.style.top = `${Math.max(8, e.clientY - t.height - 14)}px`;
  };
  wurzel.addEventListener('pointermove', zeige);
  wurzel.addEventListener('pointerdown', zeige);
  wurzel.addEventListener('pointerleave', weg);
  addEventListener('scroll', weg, true);
}
