// Sportlerkartei: welche Sportler es gibt und wo ihre Daten liegen. Jeder Sportler hat einen eigenen Speicher.
// Die „Bibliothek“ ist ein unsichtbarer Eintrag für alles, was sportlerübergreifend gilt (Vorlagen, später Übungen).
import { Speicher } from './speicher.js';

export class Kartei {
  /** oeffne(id) liefert eine Ablage, entferne(id) löscht sie; `ablage` hält die Liste (localStorage). */
  constructor({ ablage, oeffne, entferne, jetzt = Date.now }) {
    Object.assign(this, { ablage, oeffne, entferneAblage: entferne, jetzt });
    this.offen = new Map(); this.beiAenderung = () => {}; this.beiFehler = () => {};
    this.lies();
  }
  lies() { try { this.stand = { konto: null, liste: [], ...JSON.parse(this.ablage.getItem('tp-kartei')) }; } catch { this.stand = { konto: null, liste: [] }; } }
  sichere() { this.ablage.setItem('tp-kartei', JSON.stringify(this.stand)); }

  eintrag = (id) => this.stand.liste.find((x) => x.id === id);
  get sportler() { return this.stand.liste.filter((x) => x.art === 'sportler').sort((a, b) => a.name.localeCompare(b.name, 'de')); }

  /** Öffnet den Speicher eines Sportlers (einmal je Sportler). */
  speicher(id) {
    if (!this.offen.has(id)) {
      this.offen.set(id, (async () => {
        const sp = await new Speicher(await this.oeffne(id), this.jetzt).lade();
        sp.beiAenderung = () => { this.merkeOffen(id, true); this.beiAenderung(id, sp); };
        sp.beiFehler = (e) => this.beiFehler(e);
        return sp;
      })().catch((e) => { this.offen.delete(id); throw e; }));
    }
    return this.offen.get(id);
  }
  merkeOffen(id, offen) { const e = this.eintrag(id); if (e && !!e.offen !== offen) { e.offen = offen; this.sichere(); } }

  async neu(name, saat = [], { art = 'sportler', id = crypto.randomUUID(), archiviert = false } = {}) {
    this.stand.liste.push({ id, art, name, archiviert, geaendert: this.jetzt(), bekannt: false, offen: true });
    this.sichere();
    const sp = await this.speicher(id);
    if (saat.length) sp.aendere(saat);
    return id;
  }
  async bibliothek() {
    const da = this.stand.liste.find((x) => x.art === 'bibliothek');
    return this.speicher(da?.id ?? await this.neu('Bibliothek', [], { art: 'bibliothek' }));
  }
  aendere(id, was) { const e = this.eintrag(id); Object.assign(e, was, { geaendert: Math.max(this.jetzt(), e.geaendert + 1) }); this.sichere(); this.beiAenderung(id); }

  async entferneLokal(id) {
    this.stand.liste = this.stand.liste.filter((x) => x.id !== id); this.sichere();
    const sp = await this.offen.get(id)?.catch(() => null);
    this.offen.delete(id);
    if (sp) { sp.zu = true; await sp.kette.catch(() => {}); sp.ablage.schliesse?.(); }
    await this.entferneAblage(id);
  }
  async leere() { for (const { id } of [...this.stand.liste]) await this.entferneLokal(id); this.stand = { konto: null, liste: [] }; this.sichere(); }

  /** Ungesendetes über alle Sportler, für Hinweise vor dem Abmelden. */
  get ungesendet() { return this.stand.liste.some((x) => x.offen || !x.bekannt); }

  /** Gleicht Liste und Daten ab. `alle` = jeden Sportler, sonst nur `aktiv` und solche mit offenen Änderungen. */
  async abgleich(sync, { aktiv = null, alle = false } = {}) {
    const server = new Map((await sync.athleten()).map((x) => [x.id, x]));
    const e = { neu: new Set(), listeNeu: false, verworfen: 0 };
    // Zwei Geräte können je eine Bibliothek angelegt haben: in die des Servers überführen
    const sBib = [...server.values()].find((x) => x.art === 'bibliothek'), lBib = this.stand.liste.find((x) => x.art === 'bibliothek');
    if (sBib && lBib && sBib.id !== lBib.id) {
      const daten = (await this.speicher(lBib.id)).export().datensaetze;
      this.uebernimm(sBib);
      if (daten.length) (await this.speicher(sBib.id)).aendere(daten);
      await this.entferneLokal(lBib.id);
    }
    for (const x of [...this.stand.liste]) {
      const s = server.get(x.id);
      if (!s && x.bekannt) { await this.entferneLokal(x.id); e.listeNeu = true; continue; } // anderswo gelöscht
      if (!s || x.geaendert > s.geaendert) { await sync.speichereAthlet(x); x.bekannt = true; }
      else if (s.geaendert > x.geaendert) { Object.assign(x, { name: s.name, archiviert: s.archiviert, geaendert: s.geaendert, bekannt: true }); e.listeNeu = true; }
      else x.bekannt = true;
    }
    for (const s of server.values()) if (!this.eintrag(s.id)) { this.uebernimm(s); e.listeNeu = true; }
    this.sichere();
    for (const x of [...this.stand.liste]) {
      if (!alle && x.id !== aktiv && !x.offen && !x.frisch) continue;
      const sp = await this.speicher(x.id);
      const r = await sync.abgleichen(sp, x.id);
      delete x.frisch;
      this.merkeOffen(x.id, sp.offene().length > 0); this.sichere();
      if (r.neu) e.neu.add(x.id);
      e.verworfen += r.verworfen;
    }
    return e;
  }
  uebernimm(s) { this.stand.liste.push({ id: s.id, art: s.art, name: s.name, archiviert: s.archiviert, geaendert: s.geaendert, bekannt: true, offen: false, frisch: true }); }

  /* ---------- Gesamtsicherung ---------- */
  async exportiereAlles() {
    const sportler = [];
    for (const x of this.stand.liste) sportler.push({ id: x.id, art: x.art, name: x.name, archiviert: x.archiviert, datensaetze: (await this.speicher(x.id)).export().datensaetze });
    return { format: 'trainingsplanung-gesamt', version: 1, erstellt: new Date(this.jetzt()).toISOString(), sportler };
  }
  /** Vorschau einer Gesamtsicherung; ändert nichts. null = falsche Datei. */
  async pruefeGesamt(roh) {
    if (roh?.format !== 'trainingsplanung-gesamt' || roh.version !== 1 || !Array.isArray(roh.sportler)) return null;
    const teile = [];
    for (const s of roh.sportler) {
      if (!s || typeof s.name !== 'string' || !s.name.trim() || s.name.length > 100 || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s.id) || !['sportler', 'bibliothek'].includes(s.art)) return null;
      const ziel = s.art === 'bibliothek' ? await this.bibliothek() : this.eintrag(s.id) ? await this.speicher(s.id) : new Speicher(null);
      const p = ziel.pruefeImport({ format: 'trainingsplanung', version: 1, datensaetze: s.datensaetze });
      if (!p) return null;
      teile.push({ id: s.id, art: s.art, name: s.name.trim(), archiviert: !!s.archiviert, vorhanden: s.art === 'bibliothek' || !!this.eintrag(s.id), ...p });
    }
    return teile;
  }
  async uebernehmeGesamt(teile) {
    for (const t of teile) {
      if (t.art === 'bibliothek') (await this.bibliothek()).aendere(t.liste);
      else if (this.eintrag(t.id)) (await this.speicher(t.id)).aendere(t.liste);
      else await this.neu(t.name, t.liste, { id: t.id, archiviert: t.archiviert });
    }
  }
}
