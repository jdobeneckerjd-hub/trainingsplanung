// Lokaler Speicher. Alles liegt zuerst auf dem Gerät; `offen` merkt, was der Server noch nicht hat.
import { pruefe } from './modell.js';

/** Ablage in der Browser-Datenbank (IndexedDB). */
export async function oeffneIdb(name) {
  const db = await new Promise((ok, fehler) => {
    const a = indexedDB.open(name, 1);
    a.onupgradeneeded = () => { a.result.createObjectStore('daten', { keyPath: 'id' }); a.result.createObjectStore('meta'); };
    a.onsuccess = () => ok(a.result);
    a.onerror = () => fehler(a.error);
  });
  db.onversionchange = () => db.close();
  const tx = (modus, tu) => new Promise((ok, fehler) => {
    const t = db.transaction(['daten', 'meta'], modus);
    const r = tu(t.objectStore('daten'), t.objectStore('meta'));
    t.oncomplete = () => ok(r?.result);
    t.onerror = t.onabort = () => fehler(t.error);
  });
  return {
    lies: async () => ({ daten: await tx('readonly', (d) => d.getAll()), meta: (await tx('readonly', (_, m) => m.get('meta'))) ?? {} }),
    schreibe: (daten, meta) => tx('readwrite', (d, m) => { daten.forEach((r) => d.put(r)); m.put(meta, 'meta'); }),
    schliesse: () => db.close(),
  };
}

/** Ablage nur im Arbeitsspeicher: für Tests. */
export function speicherAblage() {
  let daten = new Map(), meta = {};
  return {
    lies: async () => structuredClone({ daten: [...daten.values()], meta }),
    schreibe: async (l, m) => { structuredClone(l).forEach((r) => daten.set(r.id, r)); meta = structuredClone(m); },
  };
}

export const loescheIdb = (name) => new Promise((ok) => { const a = indexedDB.deleteDatabase(name); a.onsuccess = a.onerror = a.onblocked = () => ok(); });

export class Speicher {
  constructor(ablage, jetzt = Date.now) {
    this.ablage = ablage; this.jetzt = jetzt; this.beiAenderung = () => {}; this.beiFehler = () => {};
    this.leereArbeitsstand();
    this.kette = Promise.resolve();
  }
  leereArbeitsstand() { this.daten = new Map(); this.meta = { cursor: 0 }; this.zwischen = new Map(); }

  async lade() {
    this.leereArbeitsstand();
    const { daten, meta } = await this.ablage.lies();
    for (const r of daten) this.daten.set(r.id, r);
    this.meta = { cursor: 0, ...meta };
    return this;
  }

  /** Schreibt nacheinander, damit ein älterer Stand nie einen neueren überholt. */
  sichere(liste) {
    if (this.zu) return this.kette;
    const kopie = structuredClone(liste), meta = { ...this.meta };
    this.zwischen.clear();
    this.kette = this.kette.catch(() => {}).then(() => this.ablage.schreibe(kopie, meta));
    this.kette.catch((e) => this.beiFehler(e));
    return this.kette;
  }

  hole = (id) => { const r = this.daten.get(id); return r && !r.geloescht ? r.daten : undefined; };

  alle(typ) {
    if (!this.zwischen.has(typ)) {
      const l = [];
      for (const r of this.daten.values()) if (r.typ === typ && !r.geloescht) l.push({ ...r.daten, id: r.id });
      this.zwischen.set(typ, l);
    }
    return this.zwischen.get(typ);
  }

  offene = () => [...this.daten.values()].filter((r) => r.offen);

  /** Ändert Datensätze: [{ id, typ, daten }] oder [{ id, loesche: true }]. Gibt eine Funktion zum Rückgängigmachen zurück. */
  aendere(liste) {
    const vorher = [], neu = [];
    for (const { id, typ, daten, loesche } of new Map(liste.map((x) => [x.id, x])).values()) {
      const alt = this.daten.get(id);
      if (loesche && (!alt || alt.geloescht)) continue;
      if (!loesche && alt && !alt.geloescht && gleich(alt.daten, daten)) continue;
      const r = pruefe({ id, typ: typ ?? alt?.typ, daten, geloescht: !!loesche, geaendert: Math.max(this.jetzt(), (alt?.geaendert ?? 0) + 1) });
      if (!r) throw new Error('Ungültige Eingabe');
      vorher.push(alt && !alt.geloescht ? { id, typ: alt.typ, daten: alt.daten } : { id, loesche: true });
      neu.push({ ...r, offen: true });
    }
    if (!neu.length) return null;
    neu.forEach((r) => this.daten.set(r.id, r));
    this.sichere(neu);
    this.beiAenderung();
    return () => this.aendere(vorher);
  }

  /** Stand vom Server. Eine noch nicht gesendete, neuere eigene Änderung bleibt stehen. */
  vomServer(liste, cursor) {
    const neu = [];
    let verworfen = 0;
    for (const roh of liste) {
      const r = pruefe(roh);
      if (!r) { verworfen++; continue; }
      const alt = this.daten.get(r.id);
      if (alt?.offen && alt.geaendert > r.geaendert) continue;
      if (alt && !alt.offen && alt.geaendert === r.geaendert && alt.geloescht === r.geloescht && gleich(alt.daten, r.daten)) continue;
      this.daten.set(r.id, { ...r, offen: false });
      neu.push(this.daten.get(r.id));
    }
    this.meta.cursor = cursor;
    this.sichere(neu);
    return { neu: neu.length, verworfen };
  }

  /** Nach dem Senden: nur als erledigt markieren, was sich inzwischen nicht wieder geändert hat. */
  gesendet(liste) {
    const fertig = [];
    for (const s of liste) {
      const r = this.daten.get(s.id);
      if (r?.offen && r.geaendert === s.geaendert) { r.offen = false; fertig.push(r); }
    }
    this.sichere(fertig);
  }

  /* ---------- Export und Import ---------- */
  export() {
    return {
      format: 'trainingsplanung', version: 1, erstellt: new Date(this.jetzt()).toISOString(),
      datensaetze: [...this.daten.values()].filter((r) => !r.geloescht).map(({ id, typ, daten, geaendert }) => ({ id, typ, daten, geaendert })),
    };
  }

  /** Vergleicht eine Datei mit dem Stand hier. Ändert nichts. */
  pruefeImport(roh) {
    if (roh?.format !== 'trainingsplanung' || roh.version !== 1 || !Array.isArray(roh.datensaetze)) return null;
    const e = { liste: [], neu: 0, ersetzt: 0, gleich: 0, ungueltig: 0 };
    for (const x of roh.datensaetze) {
      const r = pruefe(x);
      if (!r || r.geloescht) { e.ungueltig++; continue; }
      const hier = this.hole(r.id);
      if (hier && gleich(hier, r.daten)) { e.gleich++; continue; }
      hier ? e.ersetzt++ : e.neu++;
      e.liste.push({ id: r.id, typ: r.typ, daten: r.daten });
    }
    return e;
  }
}

/** Inhaltlich gleich, unabhängig von der Reihenfolge der Felder (die Datenbank sortiert sie um). */
export function gleich(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every((x) => Object.hasOwn(b, x) && gleich(a[x], b[x]));
}
