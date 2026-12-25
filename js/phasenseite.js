// Phasen: Kriterien festlegen, Messwerte eintragen, abschließen und den Plan mitziehen.
import * as D from './datum.js';
import * as M from './modell.js';
import { stand, verschiebe } from './phasen.js';
import { aktuelleSaison, wochenwahl } from './jahr.js';
import { $, esc, zahl, liesMitVorzeichen, wahl } from './helfer.js';

let app, sp;
export function start(a) { app = a; }
export function wechsel() { sp = app.speicher; }

const STATUS = { geplant: 'Geplant', laeuft: 'Läuft', bereit: 'Alle Kriterien erfüllt', ueberfaellig: 'Geplantes Ende erreicht, Kriterien offen', abgeschlossen: 'Abgeschlossen', vorbei: 'Vorbei' };
const ziel = (k) => (k.vergleich === 'ja' ? 'erfüllt' : `${M.VERGLEICHE[k.vergleich]} ${zahl(k.ziel, 3)}${k.einheit ? ` ${k.einheit}` : ''}`);
const wertText = (k, m) => (k.vergleich === 'ja' ? (m.wert ? 'ja' : 'nein') : `${zahl(m.wert, 3)}${k.einheit ? ` ${k.einheit}` : ''}`);
const tag = (d) => D.zeige(d, { day: '2-digit', month: '2-digit', year: 'numeric' });
const holePhase = (id) => ({ ...sp.hole(id), id });
const fuss = (text = 'Speichern', extra = '') => `<p class="fehler" role="alert" hidden></p><div class="reihe">${extra}<button type="button" class="rechts" data-dialog="zu">Abbrechen</button><button class="haupt">${text}</button></div>`;

export function seite() {
  const s = aktuelleSaison();
  if (!s) return '<div class="schmal"><div class="karte"><p>Lege zuerst unter „Jahr“ eine Saison an.</p></div></div>';
  const ende = D.plusTage(s.start, (s.wochen - 1) * 7), messungen = sp.alle('messung');
  const l = sp.alle('phase').filter((p) => p.bis >= s.start && p.von <= ende).sort((a, b) => a.von.localeCompare(b.von));
  return `<div class="schmal"><div class="reihe"><h1>Phasen</h1><button class="haupt rechts" data-act="phaseNeu">Neue Phase</button></div>
    <p class="klein leise" style="margin-top:.5rem">${esc(s.name)}. Eine Phase endet nach Plan oder erst, wenn ihre Kriterien erfüllt sind.</p>
    ${l.length ? l.map((p) => karte(p, stand(p, messungen, D.heuteIso()))).join('') : '<div class="karte"><p>Noch keine Phasen geplant.</p></div>'}
    ${l.some((p) => p.bis > ende) ? '<p class="fehler" style="margin-top:1rem">Der Plan reicht über das Ende der Saison hinaus. Verlängere die Saison unter „Jahr“.</p>' : ''}</div>`;
}

function karte(p, s) {
  const krit = p.art === 'kriterien';
  return `<section class="karte phase-${s.status}"><div class="reihe"><h2>${esc(p.name)}</h2><span class="status rechts">${STATUS[s.status]}</span></div>
    <p class="klein leise">KW ${D.kw(p.von)}–${D.kw(p.bis)}, ${tag(p.von)} bis ${tag(D.plusTage(p.bis, 6))}${krit && !p.abschluss ? ' (Ende voraussichtlich)' : ''}</p>
    ${p.abschluss ? `<p class="klein">Abgeschlossen am ${tag(p.abschluss.datum)}${p.abschluss.offen ? `, obwohl ${p.abschluss.offen} Kriterien offen waren` : ''}.</p>` : ''}
    ${krit ? (s.gesamt ? `<p>${s.fertig} von ${s.gesamt} Kriterien erfüllt</p><ul class="liste">${s.punkte.map((k) => `<li><span class="haekchen ${k.ok === null ? 'leer' : k.ok ? 'ja' : 'nein'}" aria-hidden="true">${k.ok === null ? '–' : k.ok ? '✓' : '✗'}</span>
      <span class="text">${esc(k.text)}: ${esc(ziel(k))}<br><small class="leise">${k.messung ? `Zuletzt ${esc(wertText(k, k.messung))} am ${tag(k.messung.datum)}, ${k.ok ? 'erfüllt' : 'nicht erfüllt'}` : 'Noch nicht gemessen'}</small></span>
      <button data-act="messen" data-id="${esc(p.id)}" data-k="${esc(k.id)}">Messwerte</button></li>`).join('')}</ul>` : '<p>Noch keine Kriterien festgelegt.</p>') : ''}
    <div class="reihe">${krit && !p.abschluss && s.status !== 'geplant' ? `<button${s.alle ? ' class="haupt"' : ''} data-act="phaseEnde" data-id="${esc(p.id)}">Phase abschließen</button>` : ''}${p.abschluss ? `<button data-act="phaseOeffnen" data-id="${esc(p.id)}">Wieder öffnen</button>` : `<button data-act="phaseVerschieben" data-id="${esc(p.id)}">Ende verschieben</button>`}<button data-act="phase" data-id="${esc(p.id)}">Bearbeiten</button></div></section>`;
}

/* ---------- Phase bearbeiten ---------- */
let zeilen = [];
const zeile = (k, i) => `<fieldset class="kriterium"><label>Kriterium <input name="t${i}" maxlength="80" value="${esc(k.text)}" list="ideen" autocomplete="off"></label>
  <div class="paar drei"><label>Bedingung <select name="v${i}">${wahl(Object.entries(M.VERGLEICHE), k.vergleich)}</select></label><label>Zielwert <input name="z${i}" inputmode="decimal" autocomplete="off" value="${k.ziel === null || k.ziel === undefined ? '' : zahl(k.ziel, 3).replaceAll('.', '')}"></label><label>Einheit <input name="e${i}" maxlength="20" autocomplete="off" value="${esc(k.einheit)}" placeholder="%, cm, /10"></label></div>
  <button type="button" class="gefahr" data-dialog="kWeg" data-i="${i}">Kriterium entfernen</button></fieldset>`;
const IDEEN = ['Schmerz bei Belastung', 'Schmerz am nächsten Morgen', 'Schwellung', 'Beweglichkeit im Seitenvergleich', 'Kraft im Seitenvergleich', 'Einbeinsprung im Seitenvergleich', 'Freigabe durch Arzt oder Ärztin'];

export function dialogPhase(e) {
  const saison = aktuelleSaison();
  zeilen = structuredClone(e.kriterien ?? []);
  const male = () => { $('#kriterien').innerHTML = zeilen.map(zeile).join('') || '<p class="klein leise">Noch keine Kriterien.</p>'; };
  const lesen = (d) => { zeilen = zeilen.map((k, i) => ({ id: k.id, text: d[`t${i}`] ?? '', vergleich: d[`v${i}`], ziel: liesMitVorzeichen(d[`z${i}`]), einheit: (d[`e${i}`] ?? '').trim() })); };
  app.dialog(`<h2>${e.id ? 'Phase bearbeiten' : 'Neue Phase'}</h2><label>Name <input name="name" maxlength="80" required value="${esc(e.name)}"></label>
    <label>Die Phase endet <select name="art">${wahl([['zeit', 'nach Plan, zum festen Datum'], ['kriterien', 'erst, wenn Kriterien erfüllt sind']], e.art ?? 'zeit')}</select></label>
    <div class="paar"><label>Von <select name="von">${wahl(wochenwahl(saison, e.von, e.bis), e.von)}</select></label><label><span id="bistext">Bis</span> <select name="bis">${wahl(wochenwahl(saison, e.von, e.bis), e.bis)}</select></label></div>
    <div id="kblock"><h3>Kriterien</h3><datalist id="ideen">${IDEEN.map((x) => `<option value="${x}">`).join('')}</datalist><div id="kriterien"></div><button type="button" data-dialog="kNeu">Kriterium hinzufügen</button>
      <p class="klein leise">Die Zielwerte legst du fachlich fest, die App gibt keine vor.</p></div>
    ${fuss('Speichern', e.id ? '<button type="button" class="gefahr" data-dialog="loeschen">Löschen</button>' : '')}`, {
    aendern(d) { $('#kblock').hidden = d.art !== 'kriterien'; $('#bistext').textContent = d.art === 'kriterien' ? 'Voraussichtlich bis' : 'Bis'; },
    kNeu() { lesen(app.dialogDaten()); if (zeilen.length < 30) zeilen.push({ id: M.neueId('k'), text: '', vergleich: 'max', ziel: null, einheit: '' }); male(); $(`[name=t${zeilen.length - 1}]`).focus(); return 'offen'; },
    kWeg(b) { lesen(app.dialogDaten()); zeilen.splice(+b.dataset.i, 1); male(); return 'offen'; },
    speichern(d) {
      if (!d.name.trim()) return 'Bitte einen Namen eingeben.';
      if (d.von > d.bis) return 'Das Ende liegt vor dem Anfang.';
      const stoert = sp.alle('phase').find((x) => x.id !== e.id && x.von <= d.bis && x.bis >= d.von);
      if (stoert) return `Überschneidet sich mit „${stoert.name}“ (KW ${D.kw(stoert.von)}–${D.kw(stoert.bis)}). Mit „Ende verschieben“ rückt der restliche Plan automatisch mit.`;
      lesen(d);
      let kriterien = e.kriterien ?? [];
      if (d.art === 'kriterien') {
        for (const k of zeilen) {
          k.text = k.text.trim();
          if (!k.text) return 'Jedes Kriterium braucht einen Namen.';
          if (k.vergleich === 'ja') { k.ziel = null; k.einheit = ''; } else if (k.ziel === null || Number.isNaN(k.ziel)) return `„${k.text}“ braucht eine Zahl als Zielwert.`;
        }
        kriterien = zeilen;
      }
      const ids = new Set(kriterien.map((k) => k.id)), verwaist = e.id ? sp.alle('messung').filter((m) => m.phase === e.id && !ids.has(m.kriterium)) : [];
      if (verwaist.length && !confirm(`Zu entfernten Kriterien gibt es ${verwaist.length} Messwerte. Sie werden mit gelöscht. Fortfahren?`)) return 'offen';
      app.aendere([...verwaist.map((m) => ({ id: m.id, loesche: true })), { id: e.id ?? M.neueId('phase'), typ: 'phase', daten: { von: d.von, bis: d.bis, name: d.name.trim(), art: d.art, kriterien, abschluss: e.abschluss ?? null } }]);
    },
    loeschen() {
      const m = sp.alle('messung').filter((x) => x.phase === e.id);
      if (m.length && !confirm(`„${e.name}“ mit ${m.length} Messwerten löschen?`)) return 'offen';
      app.aendere([e, ...m].map((x) => ({ id: x.id, loesche: true })), 'Phase gelöscht');
    },
  });
  male();
}

/* ---------- Messwerte ---------- */
function messen({ id, k: kid }) {
  const p = holePhase(id), k = p.kriterien.find((x) => x.id === kid), l = sp.alle('messung').filter((m) => m.phase === id && m.kriterium === kid).sort((a, b) => b.datum.localeCompare(a.datum));
  app.dialog(`<div><h2>${esc(k.text)}</h2><p class="klein leise">Ziel: ${esc(ziel(k))}. Es zählt der neueste Wert.</p></div>
    <div class="paar"><label>Datum <input type="date" name="datum" value="${D.heuteIso()}" max="${D.heuteIso()}" required></label>
    ${k.vergleich === 'ja' ? `<label>Erfüllt? <select name="wert">${wahl([['1', 'ja'], ['0', 'nein']], '1')}</select></label>` : `<label>Wert${k.einheit ? ` in ${esc(k.einheit)}` : ''} <input name="wert" inputmode="text" autocomplete="off" required></label>`}</div>
    ${l.length ? `<div><h3>Bisher</h3><ul class="liste">${l.map((m) => `<li><span class="text">${esc(wertText(k, m))} <small class="leise">am ${tag(m.datum)}</small></span><button type="button" data-dialog="weg" data-id="${esc(m.id)}">Löschen</button></li>`).join('')}</ul></div>` : ''}${fuss()}`, {
    speichern(d) {
      const wert = liesMitVorzeichen(d.wert);
      if (!D.gueltig(d.datum) || d.datum > D.heuteIso()) return 'Bitte ein Datum bis heute wählen.';
      if (wert === null || Number.isNaN(wert)) return 'Bitte eine Zahl eingeben.';
      app.aendere([{ id: M.messungId(id, kid, d.datum), typ: 'messung', daten: { phase: id, kriterium: kid, datum: d.datum, wert } }]);
    },
    weg: (b) => app.aendere([{ id: b.dataset.id, loesche: true }], 'Messwert gelöscht'),
  });
}

/* ---------- Ende verschieben und abschließen ---------- */
function folgen(p, neuBis) {
  const n = D.tageZwischen(p.bis, neuBis) / 7;
  if (!n) return { liste: [], text: 'Das Ende bleibt, der restliche Plan auch.' };
  const liste = verschiebe((t) => sp.alle(t), p, neuBis), phasen = liste.filter((x) => x.typ === 'phase' && x.id !== p.id).length;
  const punkte = sp.alle('vorgabe').filter((v) => n < 0 && v.montag > neuBis && v.montag <= p.bis).length;
  const termine = sp.alle('termin').filter((t) => t.montag > (n < 0 ? neuBis : p.bis)).length;
  return { liste, text: `Der Plan danach rückt um ${Math.abs(n)} ${Math.abs(n) === 1 ? 'Woche' : 'Wochen'} nach ${n > 0 ? 'hinten' : 'vorn'}: ${phasen} weitere Phasen, dazu Mesozyklen, Inhalte und Wochenwerte.${punkte ? ` ${punkte} Wochenwerte aus den wegfallenden Wochen werden gelöscht.` : ''}${n > 0 ? ' Die zusätzlichen Wochen sind zunächst leer.' : ''}${termine ? ` ${termine} spätere Termine bleiben an ihrem Datum.` : ''}` };
}
function endeWahl(p, vorschlag) {
  const s = aktuelleSaison(), l = Array.from({ length: Math.max(60, s.wochen) }, (_, i) => D.plusTage(p.von, i * 7));
  return wahl(l.map((m) => [m, `KW ${D.kw(m)} (bis ${tag(D.plusTage(m, 6))})`]), l.includes(vorschlag) ? vorschlag : p.von);
}
function phaseVerschieben({ id }) {
  const p = holePhase(id);
  app.dialog(`<h2>Ende verschieben: ${esc(p.name)}</h2><label>Neue letzte Woche <select name="bis">${endeWahl(p, p.bis)}</select></label><p class="klein" id="folgen"></p>${fuss('Verschieben')}`, {
    aendern(d) { $('#folgen').textContent = folgen(p, d.bis).text; },
    speichern(d) { const { liste } = folgen(p, d.bis); if (liste.length) app.aendere(liste, 'Plan verschoben'); },
  });
}
function phaseEnde({ id }) {
  const p = holePhase(id), heute = D.heuteIso(), s = stand(p, sp.alle('messung'), heute), offen = s.gesamt - s.fertig, woche = D.montagVon(heute);
  app.dialog(`<h2>${esc(p.name)} abschließen</h2>
    ${s.alle ? `<p>Alle ${s.gesamt} Kriterien sind erfüllt.</p>` : `<div class="hinweis"><strong>${s.gesamt ? `${offen} von ${s.gesamt} Kriterien sind nicht erfüllt:` : 'Für diese Phase sind keine Kriterien festgelegt.'}</strong><ul>${s.punkte.filter((k) => !k.ok).map((k) => `<li>${esc(k.text)}: ${k.messung ? esc(wertText(k, k.messung)) : 'nicht gemessen'} (Ziel ${esc(ziel(k))})</li>`).join('')}</ul></div>
      <label class="haken"><input type="checkbox" name="trotzdem"> Trotzdem abschließen</label>`}
    <label>Letzte Woche dieser Phase <select name="bis">${endeWahl(p, woche)}</select></label>
    <label class="haken"><input type="checkbox" name="mit" checked> Restlichen Plan mitverschieben</label><p class="klein" id="folgen"></p>${fuss('Abschließen')}`, {
    aendern(d) { $('#folgen').textContent = d.mit ? folgen(p, d.bis).text : 'Nur das Ende dieser Phase ändert sich.'; },
    speichern(d) {
      if (!s.alle && !d.trotzdem) return 'Bestätige bitte, dass du trotz offener Kriterien abschließen willst.';
      if (!d.mit && sp.alle('phase').some((x) => x.id !== id && x.von <= d.bis && x.bis >= p.von)) return 'Ohne Mitverschieben würde sich die Phase mit der nächsten überschneiden.';
      const { id: _, ...daten } = p, liste = d.mit ? folgen(p, d.bis).liste.filter((x) => x.id !== id) : [];
      app.aendere([...liste, { id, typ: 'phase', daten: { ...daten, bis: d.bis, abschluss: { datum: heute, offen } } }], 'Phase abgeschlossen');
    },
  });
}

function phaseNeu() {
  const s = aktuelleSaison(), wochen = M.wochenVon(s), letzte = sp.alle('phase').filter((p) => p.bis >= s.start && p.bis <= wochen.at(-1)).map((p) => p.bis).sort().at(-1);
  const von = letzte ? D.plusTage(letzte, 7) : s.start;
  if (von > wochen.at(-1)) return app.melde('Die Saison ist schon voll verplant. Verlängere sie oder kürze eine Phase.');
  dialogPhase({ von, bis: wochen[Math.min(wochen.length - 1, wochen.indexOf(von) + 3)], name: '', art: 'kriterien' });
}

export const aktionen = {
  phaseNeu, messen, phaseVerschieben, phaseEnde,
  phase: (d) => dialogPhase(holePhase(d.id)),
  phaseOeffnen: ({ id }) => { const { id: _, ...d } = holePhase(id); app.aendere([{ id, typ: 'phase', daten: { ...d, abschluss: null } }], 'Phase wieder geöffnet'); },
};
