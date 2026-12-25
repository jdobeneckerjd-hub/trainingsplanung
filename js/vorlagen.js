// Startausstattungen für neue Sportler: eingebaute und selbst gespeicherte.
import { neueId, wochenVon } from './modell.js';
import { plusTage, tageZwischen } from './datum.js';

const f = (id, name, gruppe, mass) => ({ id: `f-${id}`, typ: 'faehigkeit', daten: { name, gruppe: gruppe && `f-${gruppe}`, mass, referenz: null } });
const w = (id, kuerzel, name, farbe) => ({ id: `w-${id}`, typ: 'wochentyp', daten: { kuerzel, name, farbe } });
const a = (id, name, erfassung) => ({ id: `a-${id}`, typ: 'trainingsart', daten: { name, erfassung } });
const mitRang = (l) => l.map((r, i) => ({ ...r, daten: { ...r.daten, rang: i } }));

const WOCHENTYPEN = [
  w('hi', 'HI', 'Max. Intensität', '#ff0000'), w('iplus', 'I+', 'Intensität+', '#ffc000'), w('i', 'I', 'Intensität', '#ffff00'),
  w('b', 'B', 'Basis', '#92d050'), w('d', 'D', 'Deload', '#00b0f0'),
];

export const EINGEBAUT = {
  athletik: {
    name: 'Athletik',
    eintraege: mitRang([
      f('ausdauer', 'Ausdauer', null, 'minuten'), f('aerob', 'Aerob', 'ausdauer', 'minuten'), f('mischbereich', 'Mischbereich', 'ausdauer', 'minuten'), f('schnellkraftausdauer', 'Schnellkraftausdauer', 'ausdauer', 'minuten'),
      f('kraft', 'Kraft', null, 'tonnage'), f('maximalkraft', 'Maximalkraft', 'kraft', 'tonnage'), f('schnellkraft', 'Schnellkraft', 'kraft', 'tonnage'), f('sprungkraft', 'Sprungkraft', 'kraft', 'kontakte'), f('stabilitaet', 'Stabilität', 'kraft', 'saetze'), f('rotation', 'Rotation', 'kraft', 'saetze'),
      f('schnelligkeit', 'Schnelligkeit', null, 'minuten'), f('beschleunigung', 'Lineare Beschleunigung', 'schnelligkeit', 'minuten'), f('richtungswechsel', 'Richtungswechsel', 'schnelligkeit', 'minuten'),
      f('sportart', 'Sportart / Wettkampf', null, 'minuten'),
      ...WOCHENTYPEN,
      a('kraft', 'Krafttraining', 'kraft'), a('ausdauer', 'Ausdauertraining', 'ausdauer'), a('sprint', 'Sprint und Sprung', 'schnelligkeit'), a('sportart', 'Sportarttraining', 'frei'),
    ]),
  },
  reha: {
    name: 'Reha',
    eintraege: mitRang([
      f('beweglichkeit', 'Beweglichkeit', null, 'minuten'), f('kontrolle', 'Motorische Kontrolle', null, 'saetze'),
      f('kraft', 'Kraft', null, 'tonnage'), f('kraftausdauer', 'Kraftausdauer', 'kraft', 'tonnage'), f('maximalkraft', 'Maximalkraft', 'kraft', 'tonnage'), f('schnellkraft', 'Schnellkraft', 'kraft', 'tonnage'),
      f('sprung', 'Sprung und Landung', null, 'kontakte'), f('ausdauer', 'Ausdauer', null, 'minuten'), f('laufen', 'Laufen und Richtungswechsel', null, 'minuten'), f('sportart', 'Sportartspezifisch', null, 'minuten'),
      ...WOCHENTYPEN,
      a('uebungen', 'Übungstherapie', 'kraft'), a('kraft', 'Krafttraining', 'kraft'), a('ausdauer', 'Ausdauertraining', 'ausdauer'), a('sprint', 'Lauf und Sprung', 'schnelligkeit'), a('sportart', 'Sportartspezifisch', 'frei'),
    ]),
  },
  leer: { name: 'Leer', eintraege: [] },
};

/** Baut aus einem Sportler eine Vorlage: Konfiguration und Phasen, ohne Personenbezug, Messwerte und Wochenwerte. */
export function alsVorlage(sp, saison, name, mitPhasen) {
  const nimm = (typ) => sp.alle(typ).map(({ id, ...daten }) => ({ id, typ, daten }));
  const phasen = !mitPhasen || !saison ? [] : sp.alle('phase').filter((p) => p.von >= saison.start && p.von <= wochenVon(saison).at(-1)).sort((x, y) => x.von.localeCompare(y.von))
    .map((p) => ({ versatz: tageZwischen(saison.start, p.von) / 7, dauer: tageZwischen(p.von, p.bis) / 7 + 1, name: p.name, art: p.art ?? 'zeit', kriterien: p.kriterien ?? [] }));
  return { name, eintraege: ['faehigkeit', 'wochentyp', 'trainingsart'].flatMap(nimm), phasen };
}

/** Alle Datensätze für einen neuen Sportler. */
export function saat(vorlage, { sportart = '', anlass = '', start, wochen, saisonName }) {
  return [
    ...structuredClone(vorlage.eintraege),
    { id: 'profil', typ: 'profil', daten: { sportart, anlass, notiz: '' } },
    { id: neueId('saison'), typ: 'saison', daten: { name: saisonName, start, wochen } },
    ...(vorlage.phasen ?? []).map((p) => ({
      id: neueId('phase'), typ: 'phase',
      daten: { von: plusTage(start, p.versatz * 7), bis: plusTage(start, (p.versatz + p.dauer - 1) * 7), name: p.name, art: p.art, kriterien: structuredClone(p.kriterien), abschluss: null },
    })),
  ];
}
