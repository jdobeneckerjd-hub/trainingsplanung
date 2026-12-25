// Anmeldung und Abgleich mit Supabase, direkt über dessen Web-Schnittstelle.
const PAKET = 500, SEITE = 1000, UEBERLAPP = 100;

export class SyncFehler extends Error { constructor(art, text) { super(text); this.art = art; } }

export class Sync {
  constructor({ url, schluessel, ablage = localStorage, hole = (...a) => fetch(...a) }) {
    Object.assign(this, { url: url.replace(/\/+$/, ''), schluessel, ablage, hole });
  }
  get eingerichtet() { return !!(this.url && this.schluessel); }
  get sitzung() { try { return JSON.parse(this.ablage.getItem('tp-sitzung')); } catch { return null; } }
  set sitzung(s) { s ? this.ablage.setItem('tp-sitzung', JSON.stringify(s)) : this.ablage.removeItem('tp-sitzung'); }

  async anfrage(pfad, { token, ...opt } = {}) {
    let a;
    try {
      a = await this.hole(this.url + pfad, {
        ...opt, cache: 'no-store',
        headers: { apikey: this.schluessel, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...opt.headers },
      });
    } catch { throw new SyncFehler('netz', 'Keine Verbindung zum Server. Bist du online? Nach langer Pause kann das Supabase-Projekt pausiert sein.'); }
    const text = await a.text();
    let k = null;
    try { k = text ? JSON.parse(text) : null; } catch { /* keine JSON-Antwort */ }
    if (a.ok) return k;
    throw new SyncFehler(a.status === 401 ? 'login' : a.status >= 500 ? 'netz' : 'server', k?.msg || k?.message || k?.error_description || `Serverfehler ${a.status}`);
  }

  merke(s) {
    this.sitzung = { zugriff: s.access_token, erneuern: s.refresh_token, bis: Date.now() + s.expires_in * 1000, email: s.user?.email ?? this.sitzung?.email ?? '', konto: s.user?.id ?? this.sitzung?.konto };
  }

  async anmelden(email, passwort) {
    try {
      this.merke(await this.anfrage('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password: passwort }) }));
    } catch (e) {
      if (e.art === 'server' || e.art === 'login') throw new SyncFehler('login', /invalid/i.test(e.message) ? 'E-Mail oder Passwort stimmt nicht.' : e.message);
      throw e;
    }
  }

  async abmelden() {
    const s = this.sitzung;
    this.sitzung = null;
    if (s) await this.anfrage('/auth/v1/logout?scope=local', { method: 'POST', token: s.zugriff }).catch(() => {});
  }

  async token() {
    const s = this.sitzung;
    if (!s) throw new SyncFehler('login', 'Nicht angemeldet.');
    if (s.bis > Date.now() + 60000) return s.zugriff;
    try {
      this.merke(await this.anfrage('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: s.erneuern }) }));
    } catch (e) {
      if (e.art === 'netz') throw e;
      // Ein anderer Tab kann inzwischen erneuert haben
      if (this.sitzung && this.sitzung.erneuern !== s.erneuern) return this.sitzung.zugriff;
      this.sitzung = null;
      throw new SyncFehler('login', 'Deine Anmeldung ist abgelaufen. Melde dich neu an.');
    }
    return this.sitzung.zugriff;
  }

  /** Sportler, auf die dieses Konto Zugriff hat. */
  async athleten() { return this.anfrage('/rest/v1/athlet?select=id,art,name,archiviert,geaendert', { token: await this.token() }); }
  async speichereAthlet({ id, art, name, archiviert, geaendert }) {
    return this.anfrage('/rest/v1/rpc/athlet_speichern', { method: 'POST', token: await this.token(), body: JSON.stringify({ p_id: id, p_art: art, p_name: name, p_archiviert: archiviert, p_geaendert: geaendert }) });
  }
  async loescheAthlet(id) { return this.anfrage('/rest/v1/rpc/athlet_loeschen', { method: 'POST', token: await this.token(), body: JSON.stringify({ p_id: id }) }); }

  /** Sendet Offenes eines Sportlers und holt Neues. */
  async abgleichen(sp, athlet_id) {
    const offen = structuredClone(sp.offene());
    for (let i = 0; i < offen.length; i += PAKET) {
      const paket = offen.slice(i, i + PAKET);
      await this.anfrage('/rest/v1/datensatz?on_conflict=athlet_id,id', {
        method: 'POST', token: await this.token(),
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(paket.map(({ id, typ, daten, geaendert, geloescht }) => ({ athlet_id, id, typ, daten, geaendert, geloescht }))),
      });
      sp.gesendet(paket);
    }
    // Etwas Überlappung, falls zwei Geräte gleichzeitig geschrieben haben
    let ab = Math.max(0, sp.meta.cursor - UEBERLAPP), neu = 0, verworfen = 0;
    for (;;) {
      const seite = await this.anfrage(`/rest/v1/datensatz?select=id,typ,daten,geaendert,geloescht,rev&athlet_id=eq.${athlet_id}&rev=gt.${ab}&order=rev.asc&limit=${SEITE}`, { token: await this.token() });
      if (!seite.length) break;
      ab = seite.at(-1).rev;
      const e = sp.vomServer(seite, Math.max(sp.meta.cursor, ab));
      neu += e.neu; verworfen += e.verworfen;
      if (seite.length < SEITE) break;
    }
    return { neu, verworfen };
  }
}
