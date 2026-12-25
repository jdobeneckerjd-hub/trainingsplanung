// Vererbung nach unten und Rückfluss nach oben. Reine Rechnung ohne Speicher und Oberfläche.
import { EBENEN, GESAMT, vorgabeId } from './modell.js';

const runde = (x) => Math.round(x * 10) / 10;

/* ================= Vererbung: Jahr → Meso → Woche =================
   Gespeichert ist nur, was auf einer Ebene wirklich gesetzt wurde.
   `hole(id)` liefert die Daten einer Vorgabe oder undefined. */

/** Der Wert, der auf `ebene` gilt, und woher er kommt. */
export function wirksam(hole, ebene, montag, faehigkeit, feld) {
  for (let i = EBENEN.indexOf(ebene); i >= 0; i--) {
    const d = hole(vorgabeId(EBENEN[i], montag, faehigkeit, feld));
    if (d) return { wert: d.wert, von: EBENEN[i] };
  }
  return { wert: null, von: null };
}

/** Der Wert, den `ebene` von oben erhält. */
export function geerbt(hole, ebene, montag, faehigkeit, feld) {
  const i = EBENEN.indexOf(ebene);
  return i > 0 ? wirksam(hole, EBENEN[i - 1], montag, faehigkeit, feld) : { wert: null, von: null };
}

/** Neue Überschreibung; merkt sich, was oben zu diesem Zeitpunkt galt. */
export function ueberschreibung(hole, ebene, montag, faehigkeit, feld, wert) {
  const daten = { ebene, montag, faehigkeit, feld, wert };
  if (ebene !== 'jahr') daten.basis = geerbt(hole, ebene, montag, faehigkeit, feld).wert;
  return daten;
}

/** Zustand eines Feldes: gilt der eigene Wert, und hat sich die Vorgabe darüber seither geändert? */
export function zustand(hole, ebene, montag, faehigkeit, feld) {
  const eigen = hole(vorgabeId(ebene, montag, faehigkeit, feld));
  const oben = geerbt(hole, ebene, montag, faehigkeit, feld);
  return {
    wert: eigen ? eigen.wert : oben.wert,
    von: eigen ? ebene : oben.von,
    oben: oben.wert,
    ueberschrieben: !!eigen && ebene !== 'jahr',
    obenGeaendert: !!eigen && ebene !== 'jahr' && (eigen.basis ?? null) !== oben.wert,
    obenVorher: eigen?.basis ?? null,
  };
}

/** Auf welchen Ebenen darunter dieses Feld überschrieben ist. */
export const ueberschriebenUnter = (hole, ebene, montag, faehigkeit, feld) =>
  EBENEN.slice(EBENEN.indexOf(ebene) + 1).filter((e) => hole(vorgabeId(e, montag, faehigkeit, feld)));

/* ================= Gesamtwerte im Soll ================= */

/** Gewicht je Fähigkeit: geplante Einheiten der ganzen Saison.
    Es zählen nur Fähigkeiten mit Volumen-Soll, sonst zögen ungeplante den Schnitt nach unten. */
export function gewichte(hole, ebene, wochen, faehigkeiten) {
  const alle = {}, mitVolumen = {};
  for (const f of faehigkeiten) {
    let n = 0, vol = false;
    for (const m of wochen) {
      n += wirksam(hole, ebene, m, f.id, 'einheiten').wert ?? 0;
      vol ||= wirksam(hole, ebene, m, f.id, 'volumen').wert !== null;
    }
    if (n) alle[f.id] = n;
    if (vol) mitVolumen[f.id] = n || 1;
  }
  return Object.keys(mitVolumen).length ? mitVolumen : alle;
}

/** Soll für „Gesamt“: direkt gesetzter Wert, sonst aus den Fähigkeiten berechnet. */
export function sollGesamt(hole, ebene, montag, feld, gew) {
  const direkt = wirksam(hole, ebene, montag, GESAMT, feld);
  if (direkt.wert !== null) return { wert: direkt.wert, berechnet: false };
  let summe = 0, teiler = 0, gefunden = false;
  for (const [id, saisonGewicht] of Object.entries(gew)) {
    const { wert } = wirksam(hole, ebene, montag, id, feld);
    if (wert !== null) gefunden = true;
    // Volumen: nicht geplante Fähigkeit zählt als 0. Intensität: nur, was stattfindet.
    const g = feld === 'volumen' ? saisonGewicht : wert === null ? 0 : wirksam(hole, ebene, montag, id, 'einheiten').wert ?? 1;
    summe += g * (wert ?? 0);
    teiler += g;
  }
  return gefunden && teiler ? { wert: runde(summe / teiler), berechnet: true } : { wert: null, berechnet: false };
}

/* ================= Rückfluss: Einheit → Woche → Meso → Jahr =================
   Ist-Werte werden nie gespeichert, sondern immer aus den Einheiten berechnet. */

const erledigt = (einheiten) => einheiten.filter((e) => e.status === 'erledigt');

/** Fähigkeit samt ihrer Untergruppen. */
export const mitKindern = (id, faehigkeiten) => new Set([id, ...faehigkeiten.filter((f) => f.gruppe === id).map((f) => f.id)]);

/** Ist-Volumen einer Fähigkeit im eigenen Maß. `unvollstaendig`, wenn eine Angabe fehlt. */
export function istMenge(einheiten, f, faehigkeiten) {
  const ids = mitKindern(f.id, faehigkeiten);
  let menge = 0, anzahl = 0, unvollstaendig = false;
  for (const e of erledigt(einheiten)) {
    const anteil = Object.entries(e.anteile).reduce((s, [id, p]) => s + (ids.has(id) ? p : 0), 0);
    if (!anteil) continue;
    anzahl++;
    const wert = e.ist?.[f.mass];
    if (wert === null || wert === undefined) unvollstaendig = true;
    else menge += (wert * anteil) / 100;
  }
  return { menge: runde(menge), anzahl, unvollstaendig };
}

/** Ist-Volumen auf der Skala 1–10 (10 = Referenzwert). Ohne Referenz kein Skalenwert. */
export function istVolumen(einheiten, f, faehigkeiten) {
  const m = istMenge(einheiten, f, faehigkeiten);
  if (!m.anzahl) return { ...m, wert: null };
  if (!f.referenz) return { ...m, wert: null, unvollstaendig: true };
  return { ...m, wert: m.unvollstaendig && !m.menge ? null : runde((m.menge / f.referenz) * 10) };
}

/** Ist-Intensität: Session-RPE, nach Minuten gewichtet. `ids` null = alle Fähigkeiten. */
export function istIntensitaet(einheiten, ids = null) {
  let summe = 0, minuten = 0, unvollstaendig = false;
  for (const e of erledigt(einheiten)) {
    const anteil = ids ? Object.entries(e.anteile).reduce((s, [id, p]) => s + (ids.has(id) ? p : 0), 0) / 100 : 1;
    if (!anteil) continue;
    const { minuten: min, rpe } = e.ist ?? {};
    if (!(min > 0) || rpe === null || rpe === undefined) { unvollstaendig = true; continue; }
    summe += rpe * min * anteil;
    minuten += min * anteil;
  }
  return { wert: minuten ? runde(summe / minuten) : null, unvollstaendig };
}

/** Trainingslast = Session-RPE × Minuten. */
export function last(einheiten) {
  let wert = 0, unvollstaendig = false;
  for (const e of erledigt(einheiten)) {
    const { minuten, rpe } = e.ist ?? {};
    if (!(minuten > 0) || rpe === null || rpe === undefined) unvollstaendig = true;
    else wert += rpe * minuten;
  }
  return { wert, unvollstaendig };
}

/** Ist-Volumen gesamt: Mittel der Skalenwerte mit denselben Gewichten wie im Soll. */
export function istVolumenGesamt(einheiten, gew, faehigkeiten) {
  let summe = 0, teiler = 0, unvollstaendig = false, gefunden = false;
  for (const [id, g] of Object.entries(gew)) {
    const f = faehigkeiten.find((x) => x.id === id);
    if (!f) continue;
    const v = istVolumen(einheiten, f, faehigkeiten);
    unvollstaendig ||= v.unvollstaendig;
    if (v.anzahl) gefunden = true;
    if (v.anzahl && v.wert === null) continue; // unbekannt ist nicht 0
    summe += g * (v.wert ?? 0);
    teiler += g;
  }
  return { wert: gefunden && teiler ? runde(summe / teiler) : null, unvollstaendig };
}

/** Alles Ist einer Woche (oder mehrerer) für eine Fähigkeit oder 'gesamt'. */
export function istWerte(einheiten, filter, gew, faehigkeiten) {
  if (filter === GESAMT) {
    return { volumen: istVolumenGesamt(einheiten, gew, faehigkeiten), intensitaet: istIntensitaet(einheiten), last: last(einheiten), anzahl: erledigt(einheiten).length };
  }
  const f = faehigkeiten.find((x) => x.id === filter);
  const v = istVolumen(einheiten, f, faehigkeiten);
  return { volumen: v, intensitaet: istIntensitaet(einheiten, mitKindern(filter, faehigkeiten)), anzahl: v.anzahl };
}

/** Mesozyklus oder Jahr: Wochenwerte gemittelt, nur über Wochen mit Training. */
export function istZeitraum(wochenEinheiten, filter, gew, faehigkeiten) {
  const w = wochenEinheiten.map((e) => istWerte(e, filter, gew, faehigkeiten)).filter((x) => x.anzahl);
  const mittel = (feld) => {
    const werte = w.map((x) => x[feld].wert).filter((x) => x !== null);
    return { wert: werte.length ? runde(werte.reduce((a, b) => a + b, 0) / werte.length) : null, unvollstaendig: w.some((x) => x[feld].unvollstaendig) };
  };
  return { volumen: mittel('volumen'), intensitaet: mittel('intensitaet'), anzahl: w.reduce((s, x) => s + x.anzahl, 0), wochen: w.length };
}

/* ================= Zählung ================= */

/** Nummer im Mesozyklus und Trainingswoche je Montag. */
export function zaehlung(wochen, mesos) {
  const sortiert = [...mesos].sort((a, b) => a.von.localeCompare(b.von));
  return wochen.map((montag, i) => {
    const n = sortiert.findIndex((m) => m.von <= montag && montag <= m.bis);
    const beginn = n < 0 ? -1 : wochen.findIndex((w) => w >= sortiert[n].von);
    return { montag, trainingswoche: i + 1, meso: n < 0 ? null : n + 1, mikro: n < 0 ? null : i - beginn + 1 };
  });
}
