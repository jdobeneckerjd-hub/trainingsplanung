// Kalenderrechnung. Ein Datum ist immer ein Text 'JJJJ-MM-TT', eine Woche ihr Montag.
const zuTag = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / 864e5);
const zuIso = (tag) => new Date(tag * 864e5).toISOString().slice(0, 10);

export const gueltig = (d) =>
  typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && zuIso(zuTag(d)) === d;
export const plusTage = (iso, n) => zuIso(zuTag(iso) + n);
export const tageZwischen = (a, b) => zuTag(b) - zuTag(a);
export const montagVon = (iso) => plusTage(iso, -((zuTag(iso) + 3) % 7));
export const istMontag = (iso) => gueltig(iso) && montagVon(iso) === iso;

/** ISO-Kalenderwoche: Die Woche gehört zu dem Jahr, in dem ihr Donnerstag liegt. */
export function kw(iso) {
  const donnerstag = plusTage(montagVon(iso), 3);
  return 1 + Math.floor(tageZwischen(donnerstag.slice(0, 4) + '-01-01', donnerstag) / 7);
}
export const kwJahr = (iso) => +plusTage(montagVon(iso), 3).slice(0, 4);
/** Montag der KW 1 eines Jahres (Woche mit dem 4. Januar). */
export const ersterMontag = (jahr) => montagVon(`${jahr}-01-04`);
export const wochenImJahr = (jahr) => tageZwischen(ersterMontag(jahr), ersterMontag(jahr + 1)) / 7;

export function heuteIso(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export const zeige = (iso, opt = { day: 'numeric', month: 'numeric' }) =>
  new Intl.DateTimeFormat('de-DE', { ...opt, timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
export const spanne = (montag) =>
  `${zeige(montag, { day: '2-digit', month: '2-digit' })}–${zeige(plusTage(montag, 6), { day: '2-digit', month: '2-digit', year: 'numeric' })}`;
