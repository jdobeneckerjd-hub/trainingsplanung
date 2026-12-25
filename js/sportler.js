// Sportler verwalten: anlegen, wechseln, Vorlagen, archivieren, löschen.
import * as D from './datum.js';
import { neueId, wochenVon } from './modell.js';
import { EINGEBAUT, saat, alsVorlage } from './vorlagen.js';
import { aktuelleSaison } from './jahr.js';
import { stand } from './phasen.js';
import { SyncFehler } from './sync.js';
import { $, esc, wahl } from './helfer.js';

let app, bibliothek = null;
export function start(a) { app = a; }

const fuss = (text = 'Speichern', extra = '') => `<p class="fehler" role="alert" hidden></p><div class="reihe">${extra}<button type="button" class="rechts" data-dialog="zu">Abbrechen</button><button class="haupt">${text}</button></div>`;

export function seite() {
  const l = app.kartei.sportler, aktiv = l.filter((x) => !x.archiviert), archiv = l.filter((x) => x.archiviert);
  const zeile = (x) => `<li><span class="text">${esc(x.name)}${x.id === app.ui.sportler ? '<br><small class="leise">gerade geöffnet</small>' : ''}</span>
    <button data-act="sportlerDaten" data-id="${x.id}">Bearbeiten</button>${x.id === app.ui.sportler ? '' : `<button data-act="sportlerOeffnen" data-id="${x.id}">Öffnen</button>`}</li>`;
  const profil = app.speicher?.hole('profil'), offen = app.kartei.eintrag(app.ui.sportler);
  return `<div class="schmal"><div class="reihe"><h1>Sportler</h1><button class="haupt rechts" data-act="sportlerNeu">Neuer Sportler</button></div>
    ${offen ? `<section class="karte"><h2>${esc(offen.name)}</h2><p>${[profil?.sportart, profil?.anlass].filter(Boolean).map(esc).join(' · ') || '<span class="leise">Noch keine Angaben zu Sportart oder Anlass</span>'}</p>${profil?.notiz ? `<p class="klein" style="white-space:pre-wrap">${esc(profil.notiz)}</p>` : ''}
      ${phasenzeile()}<div class="reihe"><button data-act="tab" data-tab="jahr">Zur Planung</button><button data-act="vorlageSpeichern">Als Vorlage speichern</button></div></section>` : ''}
    ${l.length ? `<section class="karte"><ul class="liste">${aktiv.map(zeile).join('') || '<li class="leise">Alle Sportler sind archiviert.</li>'}</ul></section>` : '<section class="karte"><p>Lege deinen ersten Sportler an. Du wählst dabei eine Startausstattung für Athletik oder Reha, die du danach frei anpassen kannst.</p></section>'}
    ${archiv.length ? `<section class="karte"><h2>Archiv</h2><ul class="liste">${archiv.map(zeile).join('')}</ul></section>` : ''}
    <section class="karte"><h2>Eigene Vorlagen</h2><div id="vorlagen"><p class="leise">Lädt …</p></div></section></div>`;
}
function phasenzeile() {
  const heute = D.montagVon(D.heuteIso()), sp = app.speicher, p = sp.alle('phase').find((x) => x.von <= heute && heute <= x.bis);
  if (!p) return '';
  const s = stand(p, sp.alle('messung'), D.heuteIso());
  return `<p class="klein">Aktuelle Phase: <strong>${esc(p.name)}</strong>${s.gesamt ? `, ${s.fertig} von ${s.gesamt} Kriterien erfüllt` : ''}</p>`;
}
/** Vorlagen liegen in einem eigenen Speicher und werden nachgeladen. */
export async function nachZeigen() {
  bibliothek = await app.kartei.bibliothek();
  const z = $('#vorlagen'); if (!z) return;
  const l = bibliothek.alle('vorlage').sort((a, b) => a.name.localeCompare(b.name, 'de'));
  z.innerHTML = l.length ? `<ul class="liste">${l.map((v) => `<li><span class="text">${esc(v.name)}<br><small class="leise">${v.eintraege.filter((e) => e.typ === 'faehigkeit').length} Fähigkeiten, ${v.phasen?.length ?? 0} Phasen</small></span><button data-act="vorlageLoeschen" data-id="${esc(v.id)}">Löschen</button></li>`).join('')}</ul>`
    : '<p class="klein leise">Noch keine. Richte einen Sportler ein und speichere Aufbau und Phasen als Vorlage, z. B. als eigenes Reha-Protokoll.</p>';
}

async function sportlerNeu() {
  bibliothek = await app.kartei.bibliothek();
  const eigene = bibliothek.alle('vorlage'), heute = D.montagVon(D.heuteIso());
  app.dialog(`<h2>Neuer Sportler</h2><label>Name oder Kürzel <input name="name" required maxlength="100" autocomplete="off"></label>
    <div class="paar"><label>Sportart <input name="sportart" maxlength="80" autocomplete="off"></label><label>Startausstattung <select name="vorlage">${wahl([...Object.entries(EINGEBAUT).map(([k, v]) => [k, v.name]), ...eigene.map((v) => [v.id, `Eigene: ${v.name}`])], 'athletik')}</select></label></div>
    <label>Anlass oder Ziel (optional) <input name="anlass" maxlength="300" autocomplete="off" placeholder="z. B. Saisonvorbereitung, Rückkehr nach Verletzung"></label>
    <div class="paar"><label>Planbeginn <input type="date" name="start" value="${heute}" required></label><label>Wochen <input name="wochen" inputmode="numeric" value="52" required></label></div>
    <p class="klein leise">Der Plan beginnt am Montag dieser Woche. Mit einem Kürzel statt des vollen Namens sind Gesundheitsangaben schwerer einer Person zuzuordnen.</p>${fuss('Anlegen')}`, {
    async speichern(d) {
      const n = +d.wochen, name = d.name.trim();
      if (!name) return 'Bitte einen Namen oder ein Kürzel eingeben.';
      if (app.kartei.sportler.some((x) => x.name.toLowerCase() === name.toLowerCase())) return 'Diesen Namen gibt es schon. Ergänze ihn, damit du nichts verwechselst.';
      if (!D.gueltig(d.start)) return 'Bitte einen Planbeginn wählen.';
      if (!Number.isInteger(n) || n < 1 || n > 53) return 'Der Plan hat 1 bis 53 Wochen.';
      const start = D.montagVon(d.start), bis = D.plusTage(start, n * 7 - 1);
      const jahre = [...new Set([start.slice(0, 4), bis.slice(0, 4)])].join('/');
      const id = await app.kartei.neu(name, saat(EINGEBAUT[d.vorlage] ?? eigene.find((v) => v.id === d.vorlage), { sportart: d.sportart.trim(), anlass: d.anlass.trim(), start, wochen: n, saisonName: `Plan ${jahre}` }));
      app.tab = 'jahr'; await app.wechsle(id);
    },
  });
}

async function sportlerDaten({ id }) {
  const e = app.kartei.eintrag(id), sp = await app.kartei.speicher(id), p = sp.hole('profil');
  app.dialog(`<h2>Sportler bearbeiten</h2><label>Name oder Kürzel <input name="name" required maxlength="100" value="${esc(e.name)}"></label>
    <label>Sportart <input name="sportart" maxlength="80" value="${esc(p?.sportart)}"></label><label>Anlass oder Ziel <input name="anlass" maxlength="300" value="${esc(p?.anlass)}"></label>
    <label>Notiz <textarea name="notiz" rows="3" maxlength="2000">${esc(p?.notiz)}</textarea></label>
    <label class="haken"><input type="checkbox" name="archiviert"${e.archiviert ? ' checked' : ''}> Archiviert</label>${fuss('Speichern', '<button type="button" class="gefahr" data-dialog="loeschen">Löschen</button>')}`, {
    speichern(d) {
      const name = d.name.trim();
      if (!name) return 'Bitte einen Namen oder ein Kürzel eingeben.';
      if (app.kartei.sportler.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return 'Diesen Namen gibt es schon.';
      if (name !== e.name || !!d.archiviert !== e.archiviert) app.kartei.aendere(id, { name, archiviert: !!d.archiviert });
      sp.aendere([{ id: 'profil', typ: 'profil', daten: { sportart: d.sportart.trim(), anlass: d.anlass.trim(), notiz: d.notiz.trim() } }]);
      app.zeige();
    },
    loeschen() { loescheDialog(e); return 'offen'; },
  });
}

function loescheDialog(e) {
  app.dialog(`<h2>${esc(e.name)} endgültig löschen?</h2><p>Alle Pläne, Messwerte und Angaben werden auf allen Geräten und in der Cloud gelöscht. Das lässt sich nicht rückgängig machen. Zum Aufheben gibt es das Archiv.</p>
    <label>Zur Bestätigung den Namen eingeben <input name="name" autocomplete="off"></label>${fuss('Endgültig löschen')}`, {
    async speichern(d) {
      if (d.name.trim() !== e.name) return 'Der Name stimmt nicht überein.';
      try { if (e.bekannt) await app.sync.loescheAthlet(e.id); } catch (f) { if (f instanceof SyncFehler) return `Nicht gelöscht: ${f.message}`; throw f; }
      await app.kartei.entferneLokal(e.id);
      app.tab = 'sportler'; await app.wechsle(null); app.melde(`${e.name} gelöscht`);
    },
  });
}

function vorlageSpeichern() {
  const saison = aktuelleSaison(), n = saison ? app.speicher.alle('phase').filter((p) => p.von >= saison.start && p.von <= wochenVon(saison).at(-1)).length : 0;
  app.dialog(`<h2>Als Vorlage speichern</h2><label>Name der Vorlage <input name="name" required maxlength="80" placeholder="z. B. Reha Kreuzband"></label>
    <label class="haken"><input type="checkbox" name="phasen"${n ? ' checked' : ' disabled'}> ${n} Phasen aus „${esc(saison?.name ?? '')}“ mit Kriterien übernehmen</label>
    <p class="klein leise">Übernommen werden Fähigkeiten, Wochentypen, Trainingsarten und Phasen. Nicht übernommen werden Angaben zum Sportler, Messwerte und Wochenwerte.</p>${fuss()}`, {
    async speichern(d) {
      if (!d.name.trim()) return 'Bitte einen Namen eingeben.';
      const b = await app.kartei.bibliothek(), alt = b.alle('vorlage').find((v) => v.name.toLowerCase() === d.name.trim().toLowerCase());
      if (alt && !confirm(`„${alt.name}“ gibt es schon. Ersetzen?`)) return 'offen';
      b.aendere([{ id: alt?.id ?? neueId('vorlage'), typ: 'vorlage', daten: alsVorlage(app.speicher, saison, d.name.trim(), !!d.phasen) }]);
      app.zeige(); app.melde('Vorlage gespeichert');
    },
  });
}

export const aktionen = {
  sportlerNeu, sportlerDaten, vorlageSpeichern,
  sportlerOeffnen: (d) => { app.tab = 'jahr'; return app.wechsle(d.id); },
  vorlageLoeschen: ({ id }) => { if (confirm(`Vorlage „${bibliothek.hole(id).name}“ löschen? Bestehende Sportler bleiben unverändert.`)) { bibliothek.aendere([{ id, loesche: true }]); app.zeige(); } },
};
