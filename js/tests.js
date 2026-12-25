import * as D from './datum.js';
import * as M from './modell.js';
import * as R from './rechnen.js';
import { erzeuge } from './periodisierung.js';
import { Speicher, speicherAblage, gleich } from './speicher.js';
import { Sync } from './sync.js';
import { Kartei } from './kartei.js';
import { EINGEBAUT, saat, alsVorlage } from './vorlagen.js';
import * as P from './phasen.js';

const tests = [];
const test = (name, tu) => tests.push([name, tu]);
const ist = (a, b, was = '') => { if (!gleich(a, b)) throw new Error(`${was} erwartet ${JSON.stringify(b)}, erhalten ${JSON.stringify(a)}`); };
const wahr = (x, was) => { if (!x) throw new Error(was); };

const W1 = '2027-01-04', W2 = '2027-01-11', W3 = '2027-01-18';
const A = 'f-ausdauer', K = 'f-kraft', G = M.GESAMT;
const START = EINGEBAUT.athletik.eintraege;
const neu = async (jetzt) => { const sp = await new Speicher(speicherAblage(), jetzt).lade(); sp.aendere(START); return sp; };
const setze = (sp, ebene, montag, f, feld, wert) => sp.aendere([{ id: M.vorgabeId(ebene, montag, f, feld), typ: 'vorgabe', daten: R.ueberschreibung(sp.hole, ebene, montag, f, feld, wert) }]);
const einheit = (anteile, werte, mehr = {}) => ({ montag: W1, name: 'E', status: 'erledigt', anteile, soll: null, ist: werte, ...mehr });
const F = START.filter((r) => r.typ === 'faehigkeit').map((r) => ({ ...r.daten, id: r.id, referenz: r.id === A ? 250 : null }));
const mitRef = F.map((f) => (f.id === K ? { ...f, referenz: 10000 } : f));

/* ---------- Kalender ---------- */
test('Kalender: KW 1/2027 beginnt am 4. Januar, 2026 hat 53 Wochen', () => {
  ist(D.ersterMontag(2027), W1); ist(D.kw('2027-01-03'), 53); ist(D.kw(W1), 1);
  ist(D.wochenImJahr(2026), 53); ist(D.wochenImJahr(2027), 52); ist(D.kw('2028-01-02'), 52);
});
test('Kalender: Sommerzeit verschiebt keine Woche', () => { ist(D.plusTage('2027-03-22', 7), '2027-03-29'); ist(D.montagVon('2027-10-31'), '2027-10-25'); });
test('Kalender: ungültige Tage werden abgelehnt', () => { wahr(!D.gueltig('2027-02-30'), '30. Februar'); wahr(!D.gueltig('4.1.2027'), 'Format'); });

/* ---------- Vererbung ---------- */
test('Vererbung: Jahreswert gilt auf Meso und Woche', async () => {
  const sp = await neu(); setze(sp, 'jahr', W1, A, 'volumen', 7);
  for (const e of M.EBENEN) ist(R.wirksam(sp.hole, e, W1, A, 'volumen'), { wert: 7, von: 'jahr' }, e);
  ist(R.wirksam(sp.hole, 'woche', W2, A, 'volumen').wert, null, 'andere Woche');
});
test('Vererbung: Änderung oben zieht mit, wo nichts überschrieben ist', async () => {
  const sp = await neu(); setze(sp, 'jahr', W1, A, 'volumen', 7); setze(sp, 'jahr', W1, A, 'volumen', 5);
  ist(R.wirksam(sp.hole, 'woche', W1, A, 'volumen').wert, 5);
});
test('Vererbung: Überschreibung bleibt bei Änderung oben stehen und meldet sie', async () => {
  const sp = await neu(); setze(sp, 'jahr', W1, A, 'volumen', 7); setze(sp, 'meso', W1, A, 'volumen', 4);
  let z = R.zustand(sp.hole, 'meso', W1, A, 'volumen');
  wahr(z.ueberschrieben && !z.obenGeaendert, 'zunächst nur überschrieben');
  setze(sp, 'jahr', W1, A, 'volumen', 6);
  z = R.zustand(sp.hole, 'meso', W1, A, 'volumen');
  ist([z.wert, z.oben, z.obenVorher, z.obenGeaendert], [4, 6, 7, true]);
  ist(R.wirksam(sp.hole, 'jahr', W1, A, 'volumen').wert, 6, 'Jahr');
});
test('Vererbung: Woche erbt vom Meso, nicht vom Jahr', async () => {
  const sp = await neu(); setze(sp, 'jahr', W1, A, 'volumen', 7); setze(sp, 'meso', W1, A, 'volumen', 4);
  ist(R.wirksam(sp.hole, 'woche', W1, A, 'volumen'), { wert: 4, von: 'meso' });
  setze(sp, 'woche', W1, A, 'volumen', 3); setze(sp, 'jahr', W1, A, 'volumen', 9);
  ist(R.zustand(sp.hole, 'woche', W1, A, 'volumen').obenGeaendert, false, 'Meso schirmt ab');
});
test('Vererbung: Zurücksetzen holt die Vorgabe zurück', async () => {
  const sp = await neu(); setze(sp, 'jahr', W1, A, 'volumen', 7); setze(sp, 'meso', W1, A, 'volumen', 4);
  sp.aendere([{ id: M.vorgabeId('meso', W1, A, 'volumen'), loesche: true }]);
  ist(R.zustand(sp.hole, 'meso', W1, A, 'volumen').wert, 7);
});
test('Vererbung: 0 ist ein Wert und keine Lücke', async () => {
  const sp = await neu(); setze(sp, 'jahr', W1, A, 'einheiten', 3); setze(sp, 'woche', W1, A, 'einheiten', 0);
  ist(R.wirksam(sp.hole, 'woche', W1, A, 'einheiten'), { wert: 0, von: 'woche' });
});
test('Vererbung: Jahr sieht, wo darunter überschrieben wurde', async () => {
  const sp = await neu(); setze(sp, 'jahr', W1, A, 'volumen', 7); setze(sp, 'woche', W1, A, 'volumen', 4);
  ist(R.ueberschriebenUnter(sp.hole, 'jahr', W1, A, 'volumen'), ['woche']);
});

/* ---------- Gesamt ---------- */
test('Gesamt-Soll: direkter Wert geht vor, sonst Mittel mit Saisongewicht', async () => {
  const sp = await neu(), wo = [W1, W2];
  for (const w of wo) { setze(sp, 'jahr', w, A, 'einheiten', 3); }
  setze(sp, 'jahr', W1, K, 'einheiten', 3);
  setze(sp, 'jahr', W1, A, 'volumen', 8); setze(sp, 'jahr', W1, K, 'volumen', 8); setze(sp, 'jahr', W2, A, 'volumen', 8);
  const g = R.gewichte(sp.hole, 'jahr', wo, F);
  ist(g, { [A]: 6, [K]: 3 });
  ist(R.sollGesamt(sp.hole, 'jahr', W1, 'volumen', g), { wert: 8, berechnet: true });
  ist(R.sollGesamt(sp.hole, 'jahr', W2, 'volumen', g).wert, 5.3, 'Woche ohne Kraft liegt tiefer');
  setze(sp, 'jahr', W1, G, 'volumen', 6);
  ist(R.sollGesamt(sp.hole, 'jahr', W1, 'volumen', g), { wert: 6, berechnet: false });
  ist(R.sollGesamt(sp.hole, 'jahr', W3, 'volumen', g).wert, null, 'leere Woche');
});

/* ---------- Rückfluss ---------- */
test('Rückfluss: RPE wird nach Minuten gewichtet', () => {
  const e = [einheit({ [A]: 100 }, { minuten: 24, rpe: 3 }), einheit({ [A]: 100 }, { minuten: 60, rpe: 10 })];
  ist(R.istIntensitaet(e), { wert: 8, unvollstaendig: false }); ist(R.last(e).wert, 672);
});
test('Rückfluss: Ausdauer 125 min = 5, geplante Einheiten zählen nicht', () => {
  const f = F.find((x) => x.id === A);
  const e = [einheit({ [A]: 100 }, { minuten: 125, rpe: 4 }), einheit({ [A]: 100 }, { minuten: 90, rpe: 4 }, { status: 'geplant' }), einheit({ [A]: 100 }, { minuten: 90 }, { status: 'ausgefallen' })];
  ist(R.istVolumen(e, f, F).wert, 5);
});
test('Rückfluss: Untergruppe zählt zur Gruppe, Anteile werden geteilt', () => {
  const f = F.find((x) => x.id === A);
  ist(R.istMenge([einheit({ 'f-aerob': 60, 'f-sportart': 40 }, { minuten: 100, rpe: 5 })], f, F).menge, 60);
});
test('Rückfluss: fehlende Angaben sind unvollständig, nicht 0', () => {
  const f = F.find((x) => x.id === A);
  ist(R.istVolumen([einheit({ [A]: 100 }, { rpe: 5 })], f, F), { menge: 0, anzahl: 1, unvollstaendig: true, wert: null });
  ist(R.istIntensitaet([einheit({ [A]: 100 }, { minuten: 50 })]), { wert: null, unvollstaendig: true });
  ist(R.istIntensitaet([einheit({ [A]: 100 }, { minuten: 50, rpe: 4 }), einheit({ [A]: 100 }, { minuten: 50 })]), { wert: 4, unvollstaendig: true });
  ist(R.istVolumen([], f, F).wert, null, 'keine Einheit');
});
test('Rückfluss: Tonnage ohne Referenzwert ergibt keinen Skalenwert', () => {
  const e = [einheit({ [K]: 100 }, { tonnage: 5000, minuten: 60, rpe: 7 })];
  ist(R.istVolumen(e, F.find((x) => x.id === K), F), { menge: 5000, anzahl: 1, unvollstaendig: true, wert: null });
  ist(R.istVolumen(e, mitRef.find((x) => x.id === K), mitRef).wert, 5);
});
test('Rückfluss: Gesamtvolumen mittelt Skalenwerte; Unbekanntes fehlt statt 0', () => {
  const e = [einheit({ [A]: 100 }, { minuten: 200, rpe: 4 }), einheit({ [K]: 100 }, { tonnage: 4000, minuten: 60, rpe: 7 })];
  const g = { [A]: 1, [K]: 1 };
  ist(R.istVolumenGesamt(e, g, mitRef), { wert: 6, unvollstaendig: false });
  ist(R.istVolumenGesamt(e, g, F), { wert: 8, unvollstaendig: true });
  ist(R.istVolumenGesamt([e[0]], g, mitRef).wert, 4, 'Kraft ausgelassen');
});
test('Rückfluss: Woche → Meso/Jahr mittelt nur Wochen mit Training', () => {
  const e = (min) => [einheit({ [A]: 100 }, { minuten: min, rpe: 4 })];
  const z = R.istZeitraum([e(100), e(200), []], A, { [A]: 1 }, F);
  ist([z.volumen.wert, z.wochen, z.anzahl], [6, 2, 2]);
});
test('Zählung: Mikrozyklus zählt je Meso, Wochen ohne Meso bleiben leer', () => {
  const z = R.zaehlung([W1, W2, W3], [{ von: W1, bis: W2 }]);
  ist(z.map((x) => [x.meso, x.mikro, x.trainingswoche]), [[1, 1, 1], [1, 2, 2], [null, null, 3]]);
});

/* ---------- Vorlagen ---------- */
test('Vorlagen: alle Werte gültig, jede 4. Woche Deload', () => {
  for (const art of ['linear', 'block', 'welle']) for (const n of [1, 2, 13, 53]) for (const r of [0, 3, 4]) {
    const w = erzeuge(art, n, r); ist(w.length, n);
    w.forEach((x, i) => {
      wahr(M.wertGueltig('volumen', x.volumen) && M.wertGueltig('intensitaet', x.intensitaet) && x.volumen >= 1, `${art} ${n}/${r}`);
      ist(x.wochentyp === 'w-d', !!r && (i + 1) % r === 0);
    });
  }
  const l = erzeuge('linear', 12, 0); wahr(l[0].volumen > l[11].volumen && l[0].intensitaet < l[11].intensitaet, 'linear');
});

/* ---------- Speicher ---------- */
test('Startvorlagen: alle Einträge gültig, eindeutig und ohne Vorgabewerte', () => {
  for (const [k, v] of Object.entries(EINGEBAUT)) {
    v.eintraege.forEach((r) => wahr(M.pruefe({ ...r, geaendert: 1 }), `${k} ${r.id}`));
    ist(new Set(v.eintraege.map((r) => r.id)).size, v.eintraege.length, k);
    const ids = new Set(v.eintraege.map((r) => r.id));
    v.eintraege.filter((r) => r.daten.gruppe).forEach((r) => wahr(ids.has(r.daten.gruppe), `${k} ${r.id} Gruppe`));
    ist(v.eintraege.filter((r) => r.daten.referenz).length, 0, 'keine Referenzwerte');
  }
});
test('Speicher: übersteht Neuladen, Rückgängig stellt alles wieder her', async () => {
  const ab = speicherAblage(); let sp = await new Speicher(ab).lade();
  setze(sp, 'jahr', W1, A, 'volumen', 7);
  const zurueck = setze(sp, 'jahr', W1, A, 'volumen', 3); await sp.kette;
  sp = await new Speicher(ab).lade(); ist(R.wirksam(sp.hole, 'jahr', W1, A, 'volumen').wert, 3);
  zurueck(); ist(sp.offene().length > 0, true);
  const sp2 = await neu(); const z = setze(sp2, 'jahr', W1, A, 'volumen', 7); z(); ist(sp2.hole(M.vorgabeId('jahr', W1, A, 'volumen')), undefined);
});
test('Speicher: ungültige Eingaben werden abgelehnt und ändern nichts', async () => {
  const sp = await neu(); let fehler = 0;
  for (const wert of [11, -1, NaN, '5']) try { setze(sp, 'jahr', W1, A, 'volumen', wert); } catch { fehler++; }
  ist(fehler, 4); ist(sp.alle('vorgabe').length, 0);
});
test('Export/Import: Rundreise ohne Verlust, zweiter Import ändert nichts', async () => {
  const a = await neu(), b = await neu();
  setze(a, 'jahr', W1, A, 'volumen', 7); setze(b, 'jahr', W1, A, 'volumen', 2);
  const datei = JSON.parse(JSON.stringify(a.export()));
  let p = b.pruefeImport(datei); ist([p.neu, p.ersetzt, p.ungueltig], [0, 1, 0]);
  b.aendere(p.liste); ist(R.wirksam(b.hole, 'jahr', W1, A, 'volumen').wert, 7);
  p = b.pruefeImport(datei); ist(p.liste.length, 0);
  ist(b.pruefeImport({ foo: 1 }), null); ist(b.pruefeImport({ format: 'trainingsplanung', version: 1, datensaetze: [{ id: '<x>', typ: 'saison' }, null] }).ungueltig, 2);
});
test('Import: holt auch Gelöschtes zurück', async () => {
  const a = await neu(); setze(a, 'jahr', W1, A, 'volumen', 7); const datei = a.export();
  a.aendere([{ id: M.vorgabeId('jahr', W1, A, 'volumen'), loesche: true }]);
  a.aendere(a.pruefeImport(datei).liste); ist(R.wirksam(a.hole, 'jahr', W1, A, 'volumen').wert, 7);
});

/* ---------- Abgleich zwischen zwei Geräten gegen einen nachgebauten Server ---------- */
function server() {
  const daten = new Map(), athleten = new Map(); let rev = 0;
  const zeilen = { get: (id) => [...daten.values()].find((x) => x.id === id) };
  const s = { zeilen, athleten, offline: false, anfragen: 0 };
  s.hole = async (url, opt = {}) => {
    s.anfragen++;
    if (s.offline) throw new TypeError('offline');
    const u = new URL(url), antwort = (x, status = 200) => new Response(x === null ? null : JSON.stringify(x), { status });
    if (u.pathname === '/auth/v1/token') {
      const b = JSON.parse(opt.body);
      return b.password === 'falsch' ? antwort({ msg: 'Invalid login credentials' }, 400) : antwort({ access_token: 't', refresh_token: 'r', expires_in: 3600, user: { id: 'k', email: 'a@b.test' } });
    }
    if (opt.headers.Authorization !== 'Bearer t') return antwort({ message: 'JWT' }, 401);
    if (u.pathname.endsWith('/athlet')) return antwort([...athleten.values()]);
    if (u.pathname.endsWith('athlet_speichern')) {
      const b = JSON.parse(opt.body), alt = athleten.get(b.p_id);
      if (!alt && b.p_art === 'bibliothek' && [...athleten.values()].some((x) => x.art === 'bibliothek')) return antwort({ message: 'Es gibt schon eine Bibliothek.' }, 400);
      if (!alt || alt.geaendert <= b.p_geaendert) athleten.set(b.p_id, { id: b.p_id, art: alt?.art ?? b.p_art, name: b.p_name, archiviert: b.p_archiviert, geaendert: b.p_geaendert });
      return antwort(null, 204);
    }
    if (u.pathname.endsWith('athlet_loeschen')) { const b = JSON.parse(opt.body); athleten.delete(b.p_id); for (const [k, x] of daten) if (x.athlet_id === b.p_id) daten.delete(k); return antwort(null, 204); }
    if (opt.method === 'POST') {
      const l = JSON.parse(opt.body);
      if (new Set(l.map((x) => x.id)).size !== l.length) return antwort({ message: 'doppelt' }, 500);
      for (const x of l) { if (!athleten.has(x.athlet_id)) return antwort({ message: 'row-level security' }, 403); const k = x.athlet_id + x.id, alt = daten.get(k); if (alt && x.geaendert < alt.geaendert) continue; daten.set(k, { ...x, rev: ++rev }); }
      return antwort(null, 201);
    }
    const ab = +u.searchParams.get('rev').slice(3), wer = u.searchParams.get('athlet_id').slice(3);
    return antwort([...daten.values()].filter((x) => x.athlet_id === wer && x.rev > ab).sort((a, b) => a.rev - b.rev).slice(0, +u.searchParams.get('limit')));
  };
  return s;
}
const ablage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const kartei = (uhr = { t: 1000 }) => { const m = new Map(); return new Kartei({ ablage: ablage(), jetzt: () => uhr.t++, oeffne: async (id) => m.get(id) ?? (m.set(id, speicherAblage()), m.get(id)), entferne: async (id) => { m.delete(id); } }); };
/** Ein Gerät mit einem gemeinsamen Sportler. `sy.abgleichen()` gleicht alles ab. */
async function geraet(srv, uhr) {
  const ka = kartei(uhr), sy = new Sync({ url: 'https://test.invalid', schluessel: 's', ablage: ablage(), hole: srv.hole });
  await sy.anmelden('a@b.test', 'x');
  if (!srv.athleten.size) await ka.neu('Probe', START);
  await ka.abgleich(sy, { alle: true });
  const id = ka.sportler[0].id, sp = await ka.speicher(id);
  return { ka, id, sp, sy: { set hole(f) { sy.hole = f; }, sync: sy, abgleichen: () => ka.abgleich(sy, { alle: true }) }, wert: () => R.wirksam(sp.hole, 'jahr', W1, A, 'volumen').wert };
}
test('Sync: Änderung am Laptop erscheint am Handy, Startdaten doppeln sich nicht', async () => {
  const srv = server(), uhr = { t: 1000 }, l = await geraet(srv, uhr), h = await geraet(srv, uhr);
  setze(l.sp, 'jahr', W1, A, 'volumen', 7); await l.sy.abgleichen(); await h.sy.abgleichen();
  ist(h.wert(), 7); ist(h.sp.alle('faehigkeit').length, F.length); ist(l.sp.offene().length, 0);
});
test('Sync: neuere Änderung gewinnt auf beiden Geräten, egal wer zuerst sendet', async () => {
  for (const reihenfolge of [['l', 'h'], ['h', 'l']]) {
    const srv = server(), uhr = { t: 1000 }, g = { l: await geraet(srv, uhr), h: await geraet(srv, uhr) };
    setze(g.l.sp, 'jahr', W1, A, 'volumen', 3); setze(g.h.sp, 'jahr', W1, A, 'volumen', 8);
    for (const x of [...reihenfolge, ...reihenfolge]) await g[x].sy.abgleichen();
    ist([g.l.wert(), g.h.wert()], [8, 8], reihenfolge.join());
  }
});
test('Sync: Löschen kommt an und wird nicht wiederbelebt', async () => {
  const srv = server(), uhr = { t: 1000 }, l = await geraet(srv, uhr), h = await geraet(srv, uhr);
  setze(l.sp, 'jahr', W1, A, 'volumen', 7); await l.sy.abgleichen(); await h.sy.abgleichen();
  h.sp.aendere([{ id: M.vorgabeId('jahr', W1, A, 'volumen'), loesche: true }]); await h.sy.abgleichen(); await l.sy.abgleichen(); await h.sy.abgleichen();
  ist([l.wert(), h.wert()], [null, null]);
});
test('Sync: ohne Netz geht nichts verloren', async () => {
  const srv = server(), uhr = { t: 1000 }, l = await geraet(srv, uhr), h = await geraet(srv, uhr);
  srv.offline = true; setze(l.sp, 'jahr', W1, A, 'volumen', 7);
  let art; await l.sy.abgleichen().catch((e) => { art = e.art; }); ist(art, 'netz'); wahr(l.sp.offene().length === 1, 'bleibt offen');
  srv.offline = false; await l.sy.abgleichen(); await h.sy.abgleichen(); ist(h.wert(), 7);
});
test('Sync: Änderung während des Sendens bleibt offen und kommt nach', async () => {
  const srv = server(), uhr = { t: 1000 }, l = await geraet(srv, uhr), echt = srv.hole;
  setze(l.sp, 'jahr', W1, A, 'volumen', 7);
  l.sy.hole = async (u, o) => { if (u.includes('on_conflict') && l.wert() === 7) setze(l.sp, 'jahr', W1, A, 'volumen', 9); return echt(u, o); };
  await l.sy.abgleichen(); ist(l.wert(), 9); ist(l.sp.offene().length, 1); await l.sy.abgleichen();
  ist(srv.zeilen.get(M.vorgabeId('jahr', W1, A, 'volumen')).daten.wert, 9);
});
test('Sync: über 1000 Datensätze kommen vollständig an', async () => {
  const srv = server(), uhr = { t: 1000 }, l = await geraet(srv, uhr);
  l.sp.aendere(Array.from({ length: 2300 }, (_, i) => ({ id: `n|${i}`, typ: 'notiz', daten: { montag: W1, text: 'x' + i } })));
  await l.sy.abgleichen(); const h = await geraet(srv, uhr); ist(h.sp.alle('notiz').length, 2300);
});
test('Sync: geänderte Einstellung überlebt ein neues Gerät mit Startdaten', async () => {
  const srv = server(), uhr = { t: 1000 }, l = await geraet(srv, uhr);
  const f = l.sp.hole(K); l.sp.aendere([{ id: K, typ: 'faehigkeit', daten: { ...f, name: 'Krafttraining' } }]); await l.sy.abgleichen();
  const h = await geraet(srv, uhr); await l.sy.abgleichen(); ist([l.sp.hole(K).name, h.sp.hole(K).name], ['Krafttraining', 'Krafttraining']);
});
test('Login: falsches Passwort wird verständlich gemeldet', async () => {
  const sy = new Sync({ url: 'https://test.invalid', schluessel: 's', ablage: ablage(), hole: server().hole });
  let e; await sy.anmelden('a', 'falsch').catch((x) => { e = x; }); ist([e.art, e.message], ['login', 'E-Mail oder Passwort stimmt nicht.']); ist(sy.sitzung, null);
});

/* ---------- Sportlerkartei ---------- */
test('Kartei: Daten verschiedener Sportler bleiben getrennt', async () => {
  const ka = kartei(), a = await ka.neu('A', START), b = await ka.neu('B', START);
  const sa = await ka.speicher(a), sb = await ka.speicher(b);
  setze(sa, 'jahr', W1, A, 'volumen', 7);
  ist([R.wirksam(sa.hole, 'jahr', W1, A, 'volumen').wert, R.wirksam(sb.hole, 'jahr', W1, A, 'volumen').wert], [7, null]);
});
test('Kartei: Offline-Änderung an Sportler A kommt an, obwohl inzwischen B offen ist', async () => {
  const srv = server(), uhr = { t: 1000 }, l = await geraet(srv, uhr), h = await geraet(srv, uhr), b = await l.ka.neu('B', START);
  setze(l.sp, 'jahr', W1, A, 'volumen', 7);
  await l.ka.abgleich(l.sy.sync, { aktiv: b }); await h.sy.abgleichen();
  ist(h.wert(), 7); ist(h.ka.sportler.map((x) => x.name), ['B', 'Probe']); wahr(!l.ka.ungesendet, 'alles gesendet');
});
test('Kartei: Umbenennen und Archivieren kommt an, Neueres gewinnt', async () => {
  const srv = server(), uhr = { t: 1000 }, l = await geraet(srv, uhr), h = await geraet(srv, uhr);
  l.ka.aendere(l.id, { name: 'Alt' }); h.ka.aendere(h.id, { name: 'Neu', archiviert: true });
  await h.sy.abgleichen(); await l.sy.abgleichen(); await h.sy.abgleichen();
  ist([l.ka.sportler[0].name, h.ka.sportler[0].name, l.ka.sportler[0].archiviert], ['Neu', 'Neu', true]);
});
test('Kartei: Löschen entfernt den Sportler überall und er kommt nicht zurück', async () => {
  const srv = server(), uhr = { t: 1000 }, l = await geraet(srv, uhr), h = await geraet(srv, uhr);
  await l.sy.sync.loescheAthlet(l.id); await l.ka.entferneLokal(l.id);
  setze(h.sp, 'jahr', W1, A, 'volumen', 3); await h.sy.abgleichen(); await l.sy.abgleichen();
  ist([l.ka.sportler.length, h.ka.sportler.length, srv.athleten.size], [0, 0, 0]); ist(srv.zeilen.get(K), undefined);
});
test('Kartei: zwei getrennt angelegte Bibliotheken werden zusammengeführt', async () => {
  const srv = server(), uhr = { t: 1000 }, l = await geraet(srv, uhr), h = await geraet(srv, uhr);
  for (const [g, n] of [[l, 'eins'], [h, 'zwei']]) (await g.ka.bibliothek()).aendere([{ id: 'vorlage-' + n, typ: 'vorlage', daten: { name: n, eintraege: START.slice(0, 2), phasen: [] } }]);
  await l.sy.abgleichen(); await h.sy.abgleichen(); await l.sy.abgleichen();
  for (const g of [l, h]) ist((await g.ka.bibliothek()).alle('vorlage').map((v) => v.name).sort(), ['eins', 'zwei']);
  ist([...srv.athleten.values()].filter((x) => x.art === 'bibliothek').length, 1);
});
test('Kartei: Gesamtsicherung stellt alle Sportler wieder her', async () => {
  const ka = kartei(), a = await ka.neu('A', START); await ka.neu('B', START); setze(await ka.speicher(a), 'jahr', W1, A, 'volumen', 7);
  await ka.bibliothek(); const datei = JSON.parse(JSON.stringify(await ka.exportiereAlles())), z = kartei();
  await z.uebernehmeGesamt(await z.pruefeGesamt(datei));
  ist(z.sportler.map((x) => x.name), ['A', 'B']); ist(R.wirksam((await z.speicher(a)).hole, 'jahr', W1, A, 'volumen').wert, 7);
  ist((await z.pruefeGesamt(datei)).reduce((s, t) => s + t.liste.length, 0), 0, 'zweiter Import'); ist(await z.pruefeGesamt({ format: 'x' }), null);
});

/* ---------- Reha-Phasen ---------- */
const k = (id, vergleich, ziel) => ({ id, text: id, vergleich, ziel, einheit: '' });
const phase = (mehr = {}) => ({ id: 'p1', von: W1, bis: W2, name: 'Phase 1', art: 'kriterien', kriterien: [k('a', 'max', 2), k('b', 'min', 90), k('c', 'ja', null)], abschluss: null, ...mehr });
const m = (kriterium, datum, wert) => ({ phase: 'p1', kriterium, datum, wert });
test('Kriterien: nicht gemessen heißt nicht erfüllt', () => {
  const s = P.stand(phase(), [m('a', W1, 1)], W1);
  ist([s.punkte.map((x) => x.ok), s.fertig, s.status], [[true, null, null], 1, 'laeuft']);
  ist(P.stand(phase({ kriterien: [] }), [], W1).status, 'laeuft', 'ohne Kriterien nie automatisch bereit');
});
test('Kriterien: Grenzwerte zählen als erfüllt, der letzte Messwert entscheidet', () => {
  const g = [m('a', W1, 2), m('b', W1, 90), m('c', W1, 1)];
  ist(P.stand(phase(), g, W1).status, 'bereit');
  ist(P.stand(phase(), [m('a', '2027-01-06', 5), ...g], W1).status, 'laeuft', 'Rückschritt');
});
test('Kriterien: Zeitablauf allein beendet keine Kriterienphase', () => {
  ist([P.stand(phase(), [], W3).status, P.stand(phase({ art: 'zeit' }), [], W3).status, P.stand(phase(), [], '2026-12-30').status], ['ueberfaellig', 'vorbei', 'geplant']);
  ist(P.stand(phase({ abschluss: { datum: W1, offen: 0 } }), [], W3).status, 'abgeschlossen');
});
const W4 = '2027-01-25', W5 = '2027-02-01';
async function mitPlan() {
  const sp = await neu(), ph = (id, von, bis) => ({ id, typ: 'phase', daten: { von, bis, name: id, art: 'zeit', kriterien: [], abschluss: null } });
  sp.aendere([ph('p1', W1, W2), ph('p2', W3, W4), { id: 'i1', typ: 'inhalt', daten: { von: W1, bis: W3, faehigkeit: K, text: 'x' } }, { id: 't1', typ: 'termin', daten: { montag: W3, datum: null, art: 'test', name: 'T' } }]);
  [W1, W2, W3, W4].forEach((w, i) => setze(sp, 'jahr', w, A, 'volumen', i + 1)); setze(sp, 'woche', W3, A, 'volumen', 9);
  return { sp, werte: () => [W1, W2, W3, W4, W5].map((w) => R.wirksam(sp.hole, 'jahr', w, A, 'volumen').wert), schiebe: (bis) => sp.aendere(P.verschiebe((t) => sp.alle(t), { ...sp.hole('p1'), id: 'p1' }, bis)) };
}
test('Verschieben: Verlängerung rückt alles Spätere nach hinten, Termine bleiben', async () => {
  const { sp, werte, schiebe } = await mitPlan(), zurueck = schiebe(W3);
  ist([sp.hole('p1').bis, sp.hole('p2').von, sp.hole('p2').bis], [W3, W4, W5]); ist(werte(), [1, 2, null, 3, 4]);
  ist(R.zustand(sp.hole, 'woche', W4, A, 'volumen'), { wert: 9, von: 'woche', oben: 3, ueberschrieben: true, obenGeaendert: false, obenVorher: 3 }, 'Überschreibung wandert mit');
  ist(sp.hole('i1').bis, W4); ist(sp.hole('t1').montag, W3);
  zurueck(); ist([werte(), sp.hole('p2').von, sp.hole('i1').bis], [[1, 2, 3, 4, null], W3, W3], 'Rückgängig');
});
test('Verschieben: früherer Abschluss rückt alles Spätere nach vorn', async () => {
  const { sp, werte, schiebe } = await mitPlan(); schiebe(W1);
  ist([sp.hole('p1').bis, sp.hole('p2').von, sp.hole('p2').bis], [W1, W2, W3]); ist(werte(), [1, 3, 4, null, null]); ist(sp.hole('i1').bis, W2);
});
test('Vorlage: übernimmt Aufbau und Kriterien, aber nichts Persönliches', async () => {
  const sp = await neu(); sp.aendere(saat({ eintraege: [], phasen: [] }, { sportart: 'Judo', anlass: 'geheim', start: W1, wochen: 10, saisonName: 'S' }));
  sp.aendere([{ id: 'p1', typ: 'phase', daten: (({ id, ...d }) => d)(phase({ von: W2, bis: W3 })) }, { id: M.messungId('p1', 'a', W1), typ: 'messung', daten: m('a', W1, 4) }]);
  const v = alsVorlage(sp, sp.alle('saison')[0], 'Knie', true);
  wahr(!/geheim|Judo/.test(JSON.stringify(v)), 'kein Personenbezug'); wahr(M.pruefe({ id: 'v', typ: 'vorlage', daten: v, geaendert: 1 }), 'gültig');
  const z = await new Speicher(speicherAblage()).lade(); z.aendere(saat(v, { start: '2027-03-01', wochen: 10, saisonName: 'S2' }));
  const p = z.alle('phase')[0]; ist([p.von, p.bis, p.kriterien.length, z.alle('messung').length, z.alle('faehigkeit').length], ['2027-03-08', '2027-03-15', 3, 0, F.length]);
});

let fehler = 0;
for (const [name, tu] of tests) {
  const li = document.createElement('li');
  try { await tu(); li.className = 'ok'; li.textContent = '✓ ' + name; } catch (e) { fehler++; li.className = 'fehler'; li.textContent = `✗ ${name}: ${e.message}`; }
  document.querySelector('#liste').append(li);
}
document.querySelector('#summe').textContent = fehler ? `${fehler} von ${tests.length} Tests fehlgeschlagen` : `Alle ${tests.length} Tests bestanden`;
