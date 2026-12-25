// Datenmodell: welche Datensätze es gibt und was gültig ist.
// Jeder Datensatz: { id, typ, daten, geaendert (ms), geloescht }.
import { gueltig, istMontag, montagVon, plusTage } from './datum.js';

export const GESAMT = 'gesamt';
export const EBENEN = ['jahr', 'meso', 'woche'];                 // von oben nach unten
export const FELDER = ['volumen', 'intensitaet', 'einheiten', 'wochentyp'];
export const MASSE = {
  minuten: { name: 'Minuten', kurz: 'min' },
  tonnage: { name: 'Tonnage (kg)', kurz: 'kg' },
  saetze: { name: 'Sätze', kurz: 'Sätze' },
  kontakte: { name: 'Bodenkontakte', kurz: 'Kontakte' },
};
export const TERMINARTEN = { wettkampf: 'Wettkampf', test: 'Leistungstest', ziel: 'Ziel' };
export const STATUS = ['geplant', 'erledigt', 'ausgefallen'];

/* ---------- Prüfung ---------- */
const ID = /^[A-Za-z0-9|+._-]{1,120}$/;
const zahl = (x, min, max) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const text = (x, n = 300) => typeof x === 'string' && x.length <= n;
const name = (x) => text(x, 80) && x.trim() !== '';
const oder = (x, pruefung) => x === null || x === undefined || pruefung(x);
const farbe = (x) => /^#[0-9a-f]{6}$/i.test(x);
const bereich = (d) => istMontag(d.von) && istMontag(d.bis) && d.von <= d.bis;
const ref = (x) => typeof x === 'string' && ID.test(x);
const objekt = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

export const TYPEN = {
  faehigkeit: (d) => name(d.name) && oder(d.gruppe, ref) && d.mass in MASSE && oder(d.referenz, (x) => zahl(x, 0.1, 1e7)) && zahl(d.rang, -1e6, 1e6),
  wochentyp: (d) => text(d.kuerzel, 4) && d.kuerzel.trim() !== '' && name(d.name) && farbe(d.farbe) && zahl(d.rang, -1e6, 1e6),
  trainingsart: (d) => name(d.name) && ['kraft', 'ausdauer', 'schnelligkeit', 'frei'].includes(d.erfassung) && zahl(d.rang, -1e6, 1e6),
  saison: (d) => name(d.name) && istMontag(d.start) && Number.isInteger(d.wochen) && zahl(d.wochen, 1, 53),
  phase: (d) => bereich(d) && name(d.name) && oder(d.art, (x) => ['zeit', 'kriterien'].includes(x)) && oder(d.kriterien, kriterienGueltig)
    && oder(d.abschluss, (x) => objekt(x) && gueltig(x.datum) && zahl(x.offen, 0, 30)),
  messung: (d) => ref(d.phase) && ref(d.kriterium) && gueltig(d.datum) && zahl(d.wert, -1e6, 1e6),
  profil: (d) => text(d.sportart, 80) && text(d.anlass, 300) && text(d.notiz, 2000),
  vorlage: (d) => name(d.name) && Array.isArray(d.eintraege) && d.eintraege.length <= 300
    && d.eintraege.every((x) => objekt(x) && ref(x.id) && ['faehigkeit', 'wochentyp', 'trainingsart'].includes(x.typ) && objekt(x.daten) && TYPEN[x.typ](x.daten))
    && oder(d.phasen, (l) => Array.isArray(l) && l.length <= 53 && l.every((p) => objekt(p) && Number.isInteger(p.versatz) && zahl(p.versatz, 0, 52) && Number.isInteger(p.dauer) && zahl(p.dauer, 1, 200)
      && name(p.name) && ['zeit', 'kriterien'].includes(p.art) && kriterienGueltig(p.kriterien))),
  mesozyklus: (d) => bereich(d) && oder(d.name, (x) => text(x, 80)),
  inhalt: (d) => bereich(d) && ref(d.faehigkeit) && text(d.text) && d.text.trim() !== '',
  vorgabe: (d) => EBENEN.includes(d.ebene) && istMontag(d.montag) && ref(d.faehigkeit) && FELDER.includes(d.feld) && wertGueltig(d.feld, d.wert),
  notiz: (d) => istMontag(d.montag) && text(d.text, 1000) && d.text.trim() !== '',
  termin: (d) => istMontag(d.montag) && d.art in TERMINARTEN && name(d.name) && oder(d.datum, (x) => gueltig(x) && montagVon(x) === d.montag),
  einheit: (d) => istMontag(d.montag) && name(d.name) && STATUS.includes(d.status)
    && oder(d.datum, (x) => gueltig(x) && montagVon(x) === d.montag)
    && objekt(d.anteile) && Object.entries(d.anteile).every(([k, v]) => ref(k) && zahl(v, 0, 100))
    && [d.soll, d.ist].every((w) => oder(w, (x) => objekt(x) && [...Object.keys(MASSE), 'km', 'rpe'].every((k) => oder(x[k], (y) => zahl(y, 0, k === 'rpe' ? 10 : 1e7))))),
};

export const VERGLEICHE = { max: 'höchstens', min: 'mindestens', ja: 'erfüllt (ja/nein)' };
function kriterienGueltig(l) {
  return Array.isArray(l) && l.length <= 30 && l.every((k) => objekt(k) && ref(k.id) && name(k.text) && k.vergleich in VERGLEICHE && (k.vergleich === 'ja' || zahl(k.ziel, -1e6, 1e6)) && oder(k.einheit, (x) => text(x, 20)));
}

export function wertGueltig(feld, wert) {
  if (feld === 'wochentyp') return ref(wert);
  if (feld === 'einheiten') return Number.isInteger(wert) && zahl(wert, 0, 30);
  return zahl(wert, 0, 10);
}

/** Gibt den Datensatz bereinigt zurück oder null, wenn er nicht gültig ist. */
export function pruefe(r) {
  if (!objekt(r) || typeof r.id !== 'string' || !ID.test(r.id) || !Object.hasOwn(TYPEN, r.typ)) return null;
  const geaendert = zahl(r.geaendert, 0, 1e14) ? Math.round(r.geaendert) : 0;
  if (r.geloescht) return { id: r.id, typ: r.typ, daten: {}, geaendert, geloescht: true };
  if (!objekt(r.daten) || JSON.stringify(r.daten).length > 50000 || !TYPEN[r.typ](r.daten)) return null;
  return { id: r.id, typ: r.typ, daten: structuredClone(r.daten), geaendert, geloescht: false };
}

export const neueId = (vorsilbe) => `${vorsilbe}-${crypto.randomUUID()}`;
/** Feste Kennung: Zwei Geräte, die dasselbe Feld ausfüllen, treffen denselben Datensatz. */
export const vorgabeId = (ebene, montag, faehigkeit, feld) => `v|${ebene}|${montag}|${faehigkeit}|${feld}`;
export const notizId = (montag) => `n|${montag}`;
export const messungId = (phase, kriterium, datum) => `m|${phase}|${kriterium}|${datum}`;

export const wochenVon = (saison) => Array.from({ length: saison.wochen }, (_, i) => plusTage(saison.start, 7 * i));
