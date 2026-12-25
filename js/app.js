// Start, Navigation, Dialoge, Rückgängig und Abgleich im Hintergrund.
import { oeffneIdb, loescheIdb } from './speicher.js';
import { Kartei } from './kartei.js';
import { Sync } from './sync.js';
import { SUPABASE_URL, SUPABASE_SCHLUESSEL } from './konfig.js';
import * as Sportler from './sportler.js';
import * as Jahr from './jahr.js';
import * as Phasen from './phasenseite.js';
import * as Einst from './einstellungen.js';
import { $, esc, wahl } from './helfer.js';

const kartei = new Kartei({ ablage: localStorage, oeffne: (id) => oeffneIdb(`tp-${id}`), entferne: (id) => loescheIdb(`tp-${id}`) });
const sync = new Sync({ url: SUPABASE_URL, schluessel: SUPABASE_SCHLUESSEL });
const seiten = { sportler: Sportler, jahr: Jahr, phasen: Phasen, einstellungen: Einst };
const undo = [];
let stand = '', laufend = null, uhr = 0, meldeUhr = 0, dlg = null;

const app = {
  kartei, sync, speicher: null, tab: 'jahr',
  ui: (() => { try { return JSON.parse(localStorage.getItem('tp-ui')) ?? {}; } catch { return {}; } })(),
  merkeUi() { localStorage.setItem('tp-ui', JSON.stringify(app.ui)); },

  /** Öffnet einen Sportler; ohne gültige Kennung den ersten nicht archivierten. */
  async wechsle(id) {
    const e = kartei.eintrag(id) ?? kartei.sportler.find((x) => !x.archiviert) ?? null;
    if (e?.id !== app.ui.sportler) { app.ui.saison = null; app.ui.filter = null; }
    app.speicher = e ? await kartei.speicher(e.id) : null;
    app.ui.sportler = e?.id ?? null; app.merkeUi();
    undo.length = 0;
    Jahr.wechsel(); Phasen.wechsel(); Einst.wechsel();
    app.zeige();
    if (e) app.gleicheAb();
  },

  zeige() {
    if (!app.speicher && app.tab !== 'einstellungen') app.tab = 'sportler';
    const alt = $('#rahmen'), links = alt?.scrollLeft, oben = scrollY;
    $('#inhalt').innerHTML = seiten[app.tab].seite();
    document.querySelectorAll('#kopf nav button').forEach((b) => (b.dataset.tab === app.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    const l = kartei.sportler.filter((x) => !x.archiviert || x.id === app.ui.sportler);
    $('#wer').hidden = !l.length; $('#wer').innerHTML = wahl(l.map((x) => [x.id, x.name]), app.ui.sportler);
    if (app.tab === 'sportler') Sportler.nachZeigen();
    const neu = $('#rahmen');
    if (neu && alt) neu.scrollLeft = links;
    else if (neu) { const h = $('.kw.heute', neu); if (h) neu.scrollLeft = h.parentElement.offsetLeft - 300; }
    scrollTo(0, oben);
    Jahr.nachZeichnen(); zeigeSync();
  },

  /** Alle Änderungen des Nutzers laufen hier durch, damit sie rückgängig zu machen sind. */
  aendere(liste, text) {
    const zurueck = app.speicher.aendere(liste);
    if (zurueck) { undo.push(zurueck); if (undo.length > 100) undo.shift(); if (text) app.melde(text, true); }
    app.zeige();
  },
  rueckgaengig() { const z = undo.pop(); if (!z) return app.melde('Nichts rückgängig zu machen'); z(); app.zeige(); app.melde('Rückgängig gemacht'); },

  melde(text, mitUndo = false) {
    const m = $('#meldung');
    m.innerHTML = `<span>${esc(text)}</span>${mitUndo ? '<button data-act="undo">Rückgängig</button>' : ''}`;
    m.hidden = false; clearTimeout(meldeUhr); meldeUhr = setTimeout(() => { m.hidden = true; }, mitUndo ? 8000 : 4000);
  },

  /** `speichern` gibt nichts zurück (fertig), einen Fehlertext oder 'offen'. */
  dialog(html, aktionen) {
    const d = $('#dialog');
    dlg = aktionen; Jahr.waehle(null);
    d.innerHTML = `<form novalidate>${html}</form>`;
    if (!d.open) d.showModal();
    d.scrollTop = 0;
    aktionen.aendern?.(app.dialogDaten());
  },
  dialogDaten: () => Object.fromEntries(new FormData($('#dialog form'))),

  syncText: () => {
    if (!sync.eingerichtet || !sync.sitzung) return 'Nur auf diesem Gerät';
    return stand || (kartei.ungesendet ? 'Änderungen offen' : 'Abgeglichen');
  },
  /** Läuft nie doppelt; ein Aufruf während eines Laufs wartet auf diesen und prüft danach selbst. */
  async gleicheAb({ laut = false, alle = false } = {}) {
    clearTimeout(uhr);
    if (!sync.eingerichtet || !sync.sitzung || !kartei.stand.konto) return;
    while (laufend) await laufend;
    laufend = (async () => {
      stand = 'Gleicht ab …'; zeigeSync();
      try {
        const e = await kartei.abgleich(sync, { aktiv: app.ui.sportler, alle });
        stand = '';
        if (e.neu.size || e.listeNeu) kanal?.postMessage('neu');
        if (!kartei.eintrag(app.ui.sportler)) { if (kartei.sportler.length || app.speicher) await app.wechsle(null); }
        else if (e.neu.size || e.listeNeu) app.zeige();
        if (e.verworfen) app.melde(`${e.verworfen} Einträge vom Server sind ungültig und wurden ausgelassen.`);
        else if (laut) app.melde('Abgeglichen');
      } catch (e) {
        stand = e.art === 'netz' ? 'Offline' : e.art === 'login' ? 'Neu anmelden' : 'Sync-Fehler';
        if (laut) app.melde(e.message);
        if (!e.art) console.error(e);
      }
    })();
    await laufend; laufend = null;
    zeigeSync(); if (app.tab === 'einstellungen' && !$('#dialog').open) app.zeige();
    if (!stand && kartei.ungesendet) spaeter();
  },
};
const zeigeSync = () => { $('#sync').textContent = app.syncText(); };
const spaeter = () => { clearTimeout(uhr); uhr = setTimeout(() => app.gleicheAb(), 1500); };

async function dialogTut(name, el) {
  const d = $('#dialog'), aktiv = dlg;
  if (name === 'zu') return d.close();
  const knoepfe = d.querySelectorAll('button'); knoepfe.forEach((b) => { b.disabled = true; });
  let r;
  try { r = await aktiv[name](name === 'speichern' ? app.dialogDaten() : el); } catch (e) { console.error(e); r = 'Das hat nicht geklappt. Prüfe die Eingaben.'; }
  if (dlg !== aktiv) return; // ein neuer Dialog wurde geöffnet
  knoepfe.forEach((b) => { b.disabled = false; });
  if (r === 'offen') return;
  if (typeof r === 'string') { const f = $('.fehler[role=alert]', d); f.textContent = r; f.hidden = false; f.scrollIntoView({ block: 'nearest' }); } else d.close();
}
$('#dialog').addEventListener('submit', (e) => { e.preventDefault(); dialogTut('speichern'); });
$('#dialog').addEventListener('click', (e) => { const b = e.target.closest('[data-dialog]'); if (b) dialogTut(b.dataset.dialog, b); });
$('#dialog').addEventListener('input', () => dlg.aendern?.(app.dialogDaten()));
$('#dialog').addEventListener('close', () => { $('#dialog').innerHTML = ''; });

const aktionen = {
  ...Sportler.aktionen, ...Jahr.aktionen, ...Phasen.aktionen, ...Einst.aktionen,
  tab: (d) => { app.tab = d.tab; Jahr.waehle(null); app.zeige(); scrollTo(0, 0); },
  undo: () => app.rueckgaengig(),
  syncknopf: () => (sync.sitzung && stand !== 'Neu anmelden' ? app.gleicheAb({ laut: true, alle: true }) : aktionen.tab({ tab: 'einstellungen' })),
};
document.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (el) aktionen[el.dataset.act](el.dataset, el); });
$('#wer').addEventListener('change', (e) => app.wechsle(e.target.value));
document.addEventListener('change', (e) => { const w = e.target.dataset?.wahl; if (w) { app.ui[w] = e.target.value; app.merkeUi(); Jahr.waehle(null); app.zeige(); } });
$('#datei').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) Einst.importiere(f); e.target.value = ''; });

/* Mehrere Fenster desselben Browsers auf einem Stand halten */
const kanal = 'BroadcastChannel' in window ? new BroadcastChannel('trainingsplanung') : null;
if (kanal) kanal.onmessage = async () => {
  kartei.lies();
  for (const p of kartei.offen.values()) await (await p).lade();
  if ($('#dialog').open) return;
  kartei.eintrag(app.ui.sportler) ? app.zeige() : app.wechsle(null);
};
kartei.beiAenderung = (_, sp) => { (sp?.kette ?? Promise.resolve()).then(() => kanal?.postMessage('neu')).catch(() => {}); spaeter(); };
kartei.beiFehler = (e) => { console.error(e); app.melde('Speichern auf diesem Gerät ist fehlgeschlagen. Exportiere deine Daten.'); };

for (const s of [Sportler, Jahr, Phasen, Einst]) s.start(app);
await app.wechsle(app.ui.sportler).catch((e) => {
  $('#inhalt').textContent = 'Der Browser lässt kein Speichern zu (vielleicht ein privates Fenster). Öffne die App in einem normalen Fenster.';
  throw e;
});
app.gleicheAb({ alle: true });
addEventListener('online', () => app.gleicheAb());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') app.gleicheAb(); });
setInterval(() => { if (document.visibilityState === 'visible') app.gleicheAb(); }, 60000);
navigator.storage?.persist?.();

const lokal = ['localhost', '127.0.0.1'].includes(location.hostname) && !location.search.includes('sw');
if ('serviceWorker' in navigator && !lokal) {
  const vorher = navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js');
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (vorher) app.melde('Neue Version geladen. Öffne die App noch einmal, um sie zu nutzen.'); });
}
