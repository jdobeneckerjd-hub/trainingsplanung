// Phasen mit Kriterien: wann eine Phase fertig ist und was sich verschiebt. Reine Rechnung.
import { plusTage, tageZwischen, montagVon } from './datum.js';
import { vorgabeId, notizId } from './modell.js';

/** Letzter Messwert eines Kriteriums, null = noch nicht gemessen. */
export function letzte(messungen, phase, kriterium) {
  return messungen.filter((m) => m.phase === phase && m.kriterium === kriterium).reduce((a, b) => (!a || b.datum > a.datum ? b : a), null);
}

/** true/false, oder null, wenn nichts gemessen wurde: Fehlendes gilt nie als erfüllt. */
export function erfuellt(k, messung) {
  if (!messung) return null;
  if (k.vergleich === 'ja') return messung.wert === 1;
  return k.vergleich === 'max' ? messung.wert <= k.ziel : messung.wert >= k.ziel;
}

/** Stand einer Phase am Tag `heute`. */
export function stand(p, messungen, heute) {
  const punkte = (p.kriterien ?? []).map((k) => { const m = letzte(messungen, p.id, k.id); return { ...k, messung: m, ok: erfuellt(k, m) }; });
  const fertig = punkte.filter((x) => x.ok).length, montag = montagVon(heute);
  const kriterien = p.art === 'kriterien';
  const alle = kriterien && punkte.length > 0 && fertig === punkte.length;
  let status;
  if (p.abschluss) status = 'abgeschlossen';
  else if (montag < p.von) status = 'geplant';
  else if (kriterien) status = alle ? 'bereit' : montag > p.bis ? 'ueberfaellig' : 'laeuft';
  else status = montag > p.bis ? 'vorbei' : 'laeuft';
  return { punkte, fertig, gesamt: punkte.length, alle, status };
}

/**
 * Phase endet in Woche `neuBis` statt wie geplant. Alles Geplante danach rückt mit:
 * bei Verlängerung nach hinten, bei Verkürzung nach vorn (dazwischen Liegendes entfällt).
 * Termine und Einheiten bleiben stehen. `alle(typ)` liefert die Daten; Ergebnis ist eine Änderungsliste.
 */
export function verschiebe(alle, phase, neuBis) {
  const alt = phase.bis, n = tageZwischen(alt, neuBis), danach = plusTage(neuBis, 7);
  if (!n) return [];
  const weg = (w) => w > neuBis && w <= alt;            // nur bei Verkürzung möglich
  const neu = (w) => (w > alt ? plusTage(w, n) : w);
  const loeschen = [], setzen = [];
  for (const typ of ['phase', 'mesozyklus', 'inhalt']) for (const { id, ...d } of alle(typ)) {
    if (id === phase.id) { setzen.push({ id, typ, daten: { ...d, bis: neuBis } }); continue; }
    if (d.bis <= neuBis && d.bis <= alt) continue;
    if (d.abschluss) continue;
    const von = weg(d.von) ? danach : neu(d.von), bis = weg(d.bis) ? neuBis : neu(d.bis);
    if (von > bis) loeschen.push({ id, loesche: true });
    else if (von !== d.von || bis !== d.bis) setzen.push({ id, typ, daten: { ...d, von, bis } });
  }
  for (const typ of ['vorgabe', 'notiz']) for (const { id, ...d } of alle(typ)) {
    if (d.montag <= neuBis && d.montag <= alt) continue;
    loeschen.push({ id, loesche: true });
    if (weg(d.montag)) continue;
    const montag = neu(d.montag);
    setzen.push({ id: typ === 'notiz' ? notizId(montag) : vorgabeId(d.ebene, montag, d.faehigkeit, d.feld), typ, daten: { ...d, montag } });
  }
  return [...loeschen, ...setzen]; // Reihenfolge zählt: Gesetztes gewinnt gegen Gelöschtes mit derselben Kennung
}
