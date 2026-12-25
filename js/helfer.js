// Kleine Helfer für die Oberfläche.
export const $ = (sel, el = document) => el.querySelector(sel);
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const zahl = (x, stellen = 1) => (x === null || x === undefined ? '–' : x.toLocaleString('de-DE', { maximumFractionDigits: stellen }));
/** Liest eine deutsch oder englisch geschriebene Zahl; leer → null, Unsinn → NaN. */
export function lies(t) {
  const s = String(t).trim().replace(',', '.');
  return s === '' ? null : /^\d+(\.\d+)?$/.test(s) ? +s : NaN;
}
/** Wie `lies`, aber auch negative Zahlen (z. B. Beweglichkeit in Grad). */
export function liesMitVorzeichen(t) { const s = String(t ?? '').trim(), w = lies(s.replace(/^[-−]/, '')); return w !== null && /^[-−]/.test(s) ? -w : w; }
/** Schwarze oder weiße Schrift, je nachdem, was auf der Farbe besser lesbar ist. */
export function schrift(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff';
}
export const wahl = (liste, aktiv) => liste.map(([wert, text]) => `<option value="${esc(wert)}"${wert === aktiv ? ' selected' : ''}>${esc(text)}</option>`).join('');
export const rangfolge = (l) => [...l].sort((a, b) => a.rang - b.rang || a.id.localeCompare(b.id));
/** Fähigkeiten als Baum in Anzeigereihenfolge, mit `tiefe` und `kinder`. */
export function baum(faehigkeiten) {
  const s = rangfolge(faehigkeiten), ids = new Set(s.map((f) => f.id));
  return s.filter((f) => !f.gruppe || !ids.has(f.gruppe)).flatMap((f) => {
    const kinder = s.filter((k) => k.gruppe === f.id);
    return [{ ...f, tiefe: 0, kinder: kinder.length }, ...kinder.map((k) => ({ ...k, tiefe: 1, kinder: 0 }))];
  });
}
