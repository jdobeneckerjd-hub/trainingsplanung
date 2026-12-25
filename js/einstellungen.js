// Einstellungen: Konto, Daten, Fähigkeiten, Wochentypen, Trainingsarten.
import * as M from './modell.js';
import { heuteIso } from './datum.js';
import { SyncFehler } from './sync.js';
import { $, esc, zahl, lies, wahl, rangfolge, baum, schrift } from './helfer.js';

let app, sp, sync;
export function start(a) { app = a; sync = a.sync; }
export function wechsel() { sp = app.speicher; }

const ERFASSUNG = { kraft: 'Kraft (Sätze, Wdh., Last)', ausdauer: 'Ausdauer (Dauer, Distanz, Pace, HF)', schnelligkeit: 'Schnelligkeit (Strecke, Zeit, Pause)', frei: 'Frei (Dauer, Notiz)' };

export function seite() {
  const zeile = (id, art, text, unter, i, klasse = '', vorn = '') => `<li class="${klasse}">${vorn}<span class="text">${text}${unter ? `<br><small class="leise">${unter}</small>` : ''}</span>
    <button data-act="hoch" data-art="${art}" data-id="${esc(id)}" aria-label="Nach oben">↑</button><button data-act="${art}" data-id="${esc(id)}">Ändern</button></li>`;
  const f = sp ? baum(sp.alle('faehigkeit')) : [], name = app.kartei.eintrag(app.ui.sportler)?.name;
  return `<div class="schmal"><h1>Einstellungen</h1>
  <section class="karte"><h2>Konto und Sync</h2>${konto()}</section>
  <section class="karte"><h2>Daten</h2><p class="klein leise">Sichere regelmäßig alles, der kostenlose Supabase-Tarif macht keine automatischen Backups. Die Datei enthält Gesundheitsdaten im Klartext, bewahre sie geschützt auf.</p>
    <div class="reihe"><button data-act="exportAlles">Alles sichern</button>${sp ? `<button data-act="export">Nur ${esc(name)} exportieren</button>` : ''}<button data-act="importwahl">Datei importieren</button></div></section>${sp ? `<h2 style="margin-top:1.5rem">Konfiguration für ${esc(name)}</h2>
  <section class="karte"><h2>Fähigkeiten</h2><p class="klein leise">Der Referenzwert ist die Wochenmenge, die einem Volumen von 10 entspricht.</p>
    <ul class="liste">${f.map((x) => zeile(x.id, 'faehigkeit', esc(x.name), `${M.MASSE[x.mass].name}, 10 = ${x.referenz ? `${zahl(x.referenz)} ${M.MASSE[x.mass].kurz}` : 'noch offen'}`, 0, x.tiefe ? 'unter' : '')).join('')}</ul>
    <div><button data-act="faehigkeit">Fähigkeit hinzufügen</button></div></section>
  <section class="karte"><h2>Wochentypen</h2>
    <ul class="liste">${rangfolge(sp.alle('wochentyp')).map((x) => zeile(x.id, 'wochentyp', esc(x.name), '', 0, '', `<span class="marke" style="background:${x.farbe};color:${schrift(x.farbe)}">${esc(x.kuerzel)}</span>`)).join('')}</ul>
    <div><button data-act="wochentyp">Wochentyp hinzufügen</button></div></section>
  <section class="karte"><h2>Trainingsarten</h2><p class="klein leise">Die Erfassung bestimmt, welche Felder eine Einheit im Tagesplan bekommt (ab Etappe 3).</p>
    <ul class="liste">${rangfolge(sp.alle('trainingsart')).map((x) => zeile(x.id, 'trainingsart', esc(x.name), ERFASSUNG[x.erfassung])).join('')}</ul>
    <div><button data-act="trainingsart">Trainingsart hinzufügen</button></div></section>` : ''}</div>`;
}

function konto() {
  if (!sync.eingerichtet) return '<p>Der Sync ist noch nicht eingerichtet. Deine Daten liegen nur auf diesem Gerät.</p>';
  const s = sync.sitzung;
  if (!s) return '<p>Nicht angemeldet. Deine Daten liegen nur auf diesem Gerät.</p><div><button class="haupt" data-act="anmelden">Anmelden</button></div>';
  return `<p>Angemeldet als ${esc(s.email)}.<br><span class="leise">${esc(app.syncText())}</span></p><div class="reihe"><button data-act="syncJetzt">Jetzt abgleichen</button><button data-act="abmelden">Abmelden</button></div>`;
}

const fuss = (loeschbar) => `<p class="fehler" role="alert" hidden></p><div class="reihe">${loeschbar ? '<button type="button" class="gefahr" data-dialog="loeschen">Löschen</button>' : ''}<button type="button" class="rechts" data-dialog="zu">Abbrechen</button><button class="haupt">Speichern</button></div>`;
const naechsterRang = (typ) => Math.max(0, ...sp.alle(typ).map((x) => x.rang)) + 1;
const finde = (typ, id) => sp.alle(typ).find((x) => x.id === id);

/** Speichert einen Listeneintrag; `alt` null = neu. */
function sichere(typ, alt, daten) { app.aendere([{ id: alt?.id ?? M.neueId(typ[0]), typ, daten: { ...daten, rang: alt?.rang ?? naechsterRang(typ) } }]); }

function dialogFaehigkeit({ id }) {
  const x = finde('faehigkeit', id), kinder = x && sp.alle('faehigkeit').some((k) => k.gruppe === x.id);
  const gruppen = baum(sp.alle('faehigkeit')).filter((g) => !g.tiefe && g.id !== id).map((g) => [g.id, g.name]);
  app.dialog(`<h2>${x ? 'Fähigkeit ändern' : 'Neue Fähigkeit'}</h2><label>Name <input name="name" required maxlength="80" value="${esc(x?.name)}"></label>
    <label>Gehört zu <select name="gruppe"${kinder ? ' disabled' : ''}>${wahl([['', 'keiner Gruppe'], ...gruppen], x?.gruppe ?? '')}</select></label>${kinder ? '<p class="klein leise">Hat selbst Untergruppen und kann deshalb keiner Gruppe angehören.</p>' : ''}
    <div class="paar"><label>Volumen gemessen in <select name="mass">${wahl(Object.entries(M.MASSE).map(([k, v]) => [k, v.name]), x?.mass ?? 'minuten')}</select></label>
    <label>Volumen 10 = pro Woche <input name="referenz" inputmode="decimal" value="${x?.referenz ? zahl(x.referenz).replaceAll('.', '') : ''}" placeholder="noch offen"></label></div>${fuss(x)}`, {
    speichern(d) {
      const referenz = lies(d.referenz);
      if (!d.name.trim()) return 'Bitte einen Namen eingeben.';
      if (Number.isNaN(referenz) || referenz === 0) return 'Der Referenzwert muss eine Zahl über 0 sein, ohne Tausenderpunkt.';
      if (referenz > 1e7) return 'Der Referenzwert ist zu groß.';
      sichere('faehigkeit', x, { name: d.name.trim(), gruppe: kinder ? null : d.gruppe || null, mass: d.mass, referenz });
    },
    loeschen() {
      if (kinder) return 'Lösche oder verschiebe zuerst die Untergruppen.';
      const l = [...sp.alle('vorgabe'), ...sp.alle('inhalt')].filter((v) => v.faehigkeit === x.id);
      const e = sp.alle('einheit').filter((v) => v.anteile[x.id]).length;
      if (e) return `Wird in ${e} Einheiten verwendet und kann deshalb nicht gelöscht werden.`;
      if (l.length && !confirm(`„${x.name}“ mit ${l.length} Planwerten löschen?`)) return 'offen';
      app.aendere([x, ...l].map((v) => ({ id: v.id, loesche: true })), 'Fähigkeit gelöscht');
    },
  });
}

function dialogWochentyp({ id }) {
  const x = finde('wochentyp', id);
  app.dialog(`<h2>${x ? 'Wochentyp ändern' : 'Neuer Wochentyp'}</h2><div class="paar"><label>Kürzel <input name="kuerzel" required maxlength="4" value="${esc(x?.kuerzel)}"></label>
    <label>Farbe <input type="color" name="farbe" value="${x?.farbe ?? '#b0b8c1'}"></label></div><label>Bedeutung <input name="name" required maxlength="80" value="${esc(x?.name)}"></label>${fuss(x)}`, {
    speichern(d) {
      const kuerzel = d.kuerzel.trim();
      if (!kuerzel || !d.name.trim()) return 'Bitte Kürzel und Bedeutung eingeben.';
      if (sp.alle('wochentyp').some((t) => t.id !== x?.id && t.kuerzel.toLowerCase() === kuerzel.toLowerCase())) return `Das Kürzel ${kuerzel} gibt es schon.`;
      sichere('wochentyp', x, { kuerzel, name: d.name.trim(), farbe: d.farbe });
    },
    loeschen() {
      const l = sp.alle('vorgabe').filter((v) => v.feld === 'wochentyp' && v.wert === x.id);
      if (l.length && !confirm(`${x.kuerzel} ist in ${l.length} Wochen gesetzt. Dort wird der Wochentyp geleert. Löschen?`)) return 'offen';
      app.aendere([x, ...l].map((v) => ({ id: v.id, loesche: true })), 'Wochentyp gelöscht');
    },
  });
}

function dialogTrainingsart({ id }) {
  const x = finde('trainingsart', id);
  app.dialog(`<h2>${x ? 'Trainingsart ändern' : 'Neue Trainingsart'}</h2><label>Name <input name="name" required maxlength="80" value="${esc(x?.name)}"></label>
    <label>Erfassung <select name="erfassung">${wahl(Object.entries(ERFASSUNG), x?.erfassung ?? 'frei')}</select></label>${fuss(x)}`, {
    speichern(d) { if (!d.name.trim()) return 'Bitte einen Namen eingeben.'; sichere('trainingsart', x, { name: d.name.trim(), erfassung: d.erfassung }); },
    loeschen() {
      const n = sp.alle('einheit').filter((e) => e.trainingsart === x.id).length;
      if (n) return `Wird in ${n} Einheiten verwendet und kann deshalb nicht gelöscht werden.`;
      app.aendere([{ id: x.id, loesche: true }], 'Trainingsart gelöscht');
    },
  });
}

/** Tauscht den Platz mit dem Vorgänger derselben Gruppe. */
function hoch({ art, id }) {
  const x = finde(art, id), l = rangfolge(sp.alle(art)).filter((y) => (y.gruppe ?? null) === (x.gruppe ?? null)), i = l.findIndex((y) => y.id === id);
  if (i < 1) return;
  const setze = ({ id: k, ...d }, rang) => ({ id: k, typ: art, daten: { ...d, rang } });
  app.aendere([setze(x, l[i - 1].rang), setze(l[i - 1], x.rang)]);
}

function dialogAnmelden() {
  app.dialog(`<h2>Anmelden</h2><label>E-Mail <input type="email" name="email" autocomplete="username" required></label><label>Passwort <input type="password" name="passwort" autocomplete="current-password" required></label>${fuss(false).replace('Speichern', 'Anmelden')}`, {
    async speichern(d) {
      try {
        await sync.anmelden(d.email.trim(), d.passwort);
        const konto = sync.sitzung.konto;
        if (app.kartei.stand.konto && app.kartei.stand.konto !== konto) {
          if (!confirm('Auf diesem Gerät liegen Daten eines anderen Kontos. Sie werden hier entfernt. Nicht abgeglichene Änderungen gehen verloren. Fortfahren?')) { await sync.abmelden(); return 'Anmeldung abgebrochen.'; }
          await app.kartei.leere(); await app.wechsle(null);
        }
        app.kartei.stand.konto = konto; app.kartei.sichere();
        app.gleicheAb({ alle: true });
      } catch (e) { if (!(e instanceof SyncFehler)) throw e; return e.message; }
    },
  });
}

async function abmelden() {
  if (!confirm(app.kartei.ungesendet ? `Einige Änderungen sind noch nicht abgeglichen und gehen beim Abmelden verloren. Trotzdem abmelden und alle Daten von diesem Gerät entfernen?` : 'Abmelden und die Daten von diesem Gerät entfernen? In der Cloud bleiben sie erhalten.')) return;
  await sync.abmelden(); await app.kartei.leere(); await app.wechsle(null);
}

function lade(inhalt, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(inhalt, null, 1)], { type: 'application/json' }));
  a.download = `${name}-${heuteIso()}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  app.melde('Datei erstellt');
}

export async function importiere(datei) {
  let roh = null;
  try { roh = JSON.parse(await datei.text()); } catch { /* keine JSON-Datei */ }
  if (roh?.format === 'trainingsplanung-gesamt') return importiereAlles(datei, await app.kartei.pruefeGesamt(roh));
  if (!sp && roh?.format === 'trainingsplanung') return app.melde('Lege zuerst einen Sportler an, in den importiert werden soll.');
  const e = sp?.pruefeImport(roh);
  if (!e) return app.melde('Diese Datei ist kein Export der Trainingsplanung.');
  app.dialog(`<h2>Import prüfen</h2><p>${esc(datei.name)} wird in <strong>${esc(app.kartei.eintrag(app.ui.sportler).name)}</strong> übernommen.</p><ul><li>${e.neu} neue Einträge</li><li>${e.ersetzt} vorhandene Einträge werden durch die Datei ersetzt</li><li>${e.gleich} sind schon gleich</li>${e.ungueltig ? `<li class="fehler">${e.ungueltig} ungültige Einträge werden ausgelassen</li>` : ''}</ul>
    ${fuss(false).replace('Speichern', 'Übernehmen')}`, {
    speichern() {
      if (!e.liste.length) return app.melde('Nichts zu übernehmen');
      const s = e.liste.find((x) => x.typ === 'saison');
      if (s) { app.ui.saison = s.id; app.merkeUi(); }
      app.tab = 'jahr';
      app.aendere(e.liste, `${e.liste.length} Einträge übernommen`);
    },
  });
}

function importiereAlles(datei, teile) {
  if (!teile) return app.melde('Diese Sicherung ist beschädigt oder passt nicht zu dieser App.');
  app.dialog(`<h2>Sicherung einspielen</h2><p>${esc(datei.name)}</p><ul class="liste">${teile.map((t) => `<li><span class="text">${esc(t.art === 'bibliothek' ? 'Vorlagen' : t.name)}<br><small class="leise">${t.vorhanden ? `${t.neu} neue Einträge, ${t.ersetzt} werden durch die Datei ersetzt, ${t.gleich} gleich` : `neuer Sportler, ${t.neu} Einträge`}${t.ungueltig ? `, ${t.ungueltig} ungültige ausgelassen` : ''}</small></span></li>`).join('')}</ul>
    <p class="klein">Das lässt sich nicht rückgängig machen. Sichere bei Bedarf vorher den jetzigen Stand.</p>${fuss(false).replace('Speichern', 'Einspielen')}`, {
    async speichern() { await app.kartei.uebernehmeGesamt(teile); app.tab = 'sportler'; await app.wechsle(app.ui.sportler); app.melde('Sicherung eingespielt'); },
  });
}

export const aktionen = {
  faehigkeit: dialogFaehigkeit, wochentyp: dialogWochentyp, trainingsart: dialogTrainingsart, hoch,
  anmelden: dialogAnmelden, abmelden, syncJetzt: () => app.gleicheAb({ laut: true, alle: true }),
  export: () => lade(sp.export(), 'training-sportler'), exportAlles: async () => lade(await app.kartei.exportiereAlles(), 'training-sicherung'), importwahl: () => $('#datei').click(),
};
