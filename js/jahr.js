// Jahresplanung: Raster am Laptop, Wochenliste am Handy, dazu die Dialoge.
import * as D from './datum.js';
import * as M from './modell.js';
import * as R from './rechnen.js';
import { VORLAGEN, erzeuge } from './periodisierung.js';
import { diagramm, legende, zeiger } from './diagramm.js';
import { stand } from './phasen.js';
import { dialogPhase } from './phasenseite.js';
import { $, esc, zahl, lies, schrift, wahl, rangfolge, baum } from './helfer.js';

let app, sp, sicht = null, auswahl = null, zieht = false;
const KOPF = 184;
const TERMIN = { wettkampf: 'W', test: 'T', ziel: 'Z' };

export function start(a) {
  app = a;
  const haupt = $('#inhalt');
  zeiger(haupt, $('#tipp'), () => sicht.daten);
  haupt.addEventListener('pointerdown', (e) => {
    const z = e.target.closest('td.z');
    if (!z) { if (!e.target.closest('button')) waehle(null); return; }
    if (e.button) return;
    const i = +z.dataset.i, r = z.dataset.r;
    waehle(e.shiftKey && auswahl?.r === r ? { r, a: auswahl.a, b: i } : { r, a: i, b: i });
    zieht = e.pointerType === 'mouse';
  });
  haupt.addEventListener('pointermove', (e) => {
    if (!zieht || !auswahl) return;
    const z = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('td.z');
    if (z && z.dataset.r === auswahl.r && +z.dataset.i !== auswahl.b) waehle({ ...auswahl, b: +z.dataset.i });
  });
  addEventListener('pointerup', () => { if (zieht) { zieht = false; fertigGewaehlt(); } });
  haupt.addEventListener('click', (e) => { if (e.pointerType && e.pointerType !== 'mouse' && e.target.closest('td.z')) fertigGewaehlt(); });
  document.addEventListener('keydown', taste);
  $('#leiste').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'wert') { e.preventDefault(); setzeWert(e.target.value, 1); }
    if (e.key === 'Escape') waehle(null);
  });
  let breite = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== breite && app.tab === 'jahr') { breite = innerWidth; app.zeige(); } });
}

export function wechsel() { sp = app.speicher; sicht = null; waehle(null); }

/* ---------- Daten für die Anzeige ---------- */
export const saisons = () => [...sp.alle('saison')].sort((a, b) => a.start.localeCompare(b.start));
export function aktuelleSaison() {
  const l = saisons(), heute = D.montagVon(D.heuteIso());
  return l.find((s) => s.id === app.ui.saison) ?? l.find((s) => s.start <= heute && heute < D.plusTage(s.start, s.wochen * 7)) ?? l.find((s) => s.start > heute) ?? l.at(-1) ?? null;
}
const typen = () => new Map(sp.alle('wochentyp').map((t) => [t.id, t]));

function rechne() {
  const saison = aktuelleSaison();
  if (!saison) return null;
  const wochen = M.wochenVon(saison), f = baum(sp.alle('faehigkeit'));
  const filter = f.some((x) => x.id === app.ui.filter) ? app.ui.filter : M.GESAMT;
  const gew = R.gewichte(sp.hole, 'jahr', wochen, f), t = typen();
  const einheiten = new Map(wochen.map((w) => [w, []]));
  for (const e of sp.alle('einheit')) einheiten.get(e.montag)?.push(e);
  const daten = wochen.map((montag) => {
    const s = (feld) => (filter === M.GESAMT ? R.sollGesamt(sp.hole, 'jahr', montag, feld, gew) : { wert: R.wirksam(sp.hole, 'jahr', montag, filter, feld).wert, berechnet: false });
    const v = s('volumen'), i = s('intensitaet'), ist = R.istWerte(einheiten.get(montag), filter, gew, f);
    const wt = t.get(R.wirksam(sp.hole, 'jahr', montag, M.GESAMT, 'wochentyp').wert);
    return {
      montag, soll: { volumen: v.wert, intensitaet: i.wert }, berechnet: { volumen: v.berechnet, intensitaet: i.berechnet },
      ist: { volumen: ist.volumen.wert, intensitaet: ist.intensitaet.wert }, unvollstaendig: { volumen: ist.volumen.unvollstaendig, intensitaet: ist.intensitaet.unvollstaendig },
      anzahl: ist.anzahl, typ: wt && `${wt.kuerzel}: ${wt.name}`,
    };
  });
  const im = (typ) => sp.alle(typ).filter((x) => x.von <= wochen.at(-1) && x.bis >= wochen[0]).sort((a, b) => a.von.localeCompare(b.von));
  return { saison, wochen, f, filter, gew, daten, einheiten, typen: t, phasen: im('phase'), mesos: im('mesozyklus'), inhalte: im('inhalt'), termine: sp.alle('termin') };
}

/* ---------- Seite ---------- */
export function seite() {
  sicht = rechne();
  if (!sicht) {
    return `<div class="schmal"><div class="karte"><h1>Noch keine Saison</h1><p>Lege einen Zeitraum für die Planung an.</p>
      <div class="reihe"><button class="haupt" data-act="saisonNeu">Saison anlegen</button></div></div></div>`;
  }
  const breit = innerWidth >= 760;
  return `<div class="reihe oben">
    <label>Saison <select data-wahl="saison">${wahl(saisons().map((s) => [s.id, s.name]), sicht.saison.id)}</select></label>
    <label>Fähigkeit <select data-wahl="filter">${wahl([[M.GESAMT, 'Gesamt'], ...sicht.f.map((x) => [x.id, (x.tiefe ? '– ' : '') + x.name])], sicht.filter)}</select></label>
    <button data-act="vorlage">Periodisierung</button><button data-act="saisonBearbeiten">Saison bearbeiten</button><button data-act="saisonNeu">Neue Saison</button>
  </div>${breit ? raster() : liste()}`;
}

function raster() {
  const s = sicht, n = s.wochen.length;
  const w = Math.max(27, Math.floor((document.documentElement.clientWidth - 34 - KOPF) / n));
  const heute = D.montagVon(D.heuteIso()), z = R.zaehlung(s.wochen, s.mesos);
  const ende = s.wochen.map((m, i) => i === n - 1 || D.plusTage(m, 7).slice(0, 7) !== m.slice(0, 7));
  const me = (i) => (ende[i] ? ' monatsende' : '');
  const kopf = (text, klasse = '', titel = text) => `<th scope="row" class="${klasse}" title="${esc(titel)}">${esc(text)}</th>`;
  const einfach = (text, zelle) => `<tr>${kopf(text)}${s.wochen.map((m, i) => `<td class="${me(i)}">${zelle(m, i)}</td>`).join('')}</tr>`;
  const abschnitt = (text, extra = '') => `<tr class="abschnitt"><th scope="row">${text}</th><td colspan="${n}" style="text-align:left;padding-left:.5rem">${extra}</td></tr>`;
  const zelle = (r, i, inhalt, klasse = '', stil = '') => `<td class="z${me(i)} ${klasse}" data-r="${r}" data-i="${i}"${stil && ` style="${stil}"`}>${inhalt}</td>`;

  const messungen = sp.alle('messung'), monate = [];
  s.wochen.forEach((m, i) => { if (i && !ende[i - 1]) monate.at(-1).n++; else monate.push({ m, n: 1 }); });

  const spannen = (r, text, eintraege, klasse, beschriftung, tiefe = '') => {
    let aus = '', i = 0;
    while (i < n) {
      const e = eintraege.find((x) => x.von <= s.wochen[i] && s.wochen[i] <= x.bis);
      if (!e) { aus += zelle(r, i, ''); i++; continue; }
      let k = i; while (k < n && s.wochen[k] <= e.bis) k++;
      const t = beschriftung(e);
      aus += `<td class="spann ${klasse}${me(k - 1)}" colspan="${k - i}"><button data-act="spanne" data-id="${esc(e.id)}" title="${esc(t)}" lang="de">${esc(t)}</button></td>`;
      i = k;
    }
    return `<tr>${kopf(text, tiefe)}${aus}</tr>`;
  };
  const werte = (feld, f, text, tiefe = '') => `<tr>${kopf(text, tiefe)}${s.wochen.map((m, i) => {
    const wert = R.wirksam(sp.hole, 'jahr', m, f, feld).wert;
    return zelle(`${feld}|${f}`, i, wert === null ? '' : zahl(wert), R.ueberschriebenUnter(sp.hole, 'jahr', m, f, feld).length ? 'ue' : '');
  }).join('')}</tr>`;

  const alle = !!app.ui.alle;
  const mitEinheiten = s.f.filter((x) => alle || !x.tiefe || s.wochen.some((m) => sp.hole(M.vorgabeId('jahr', m, x.id, 'einheiten'))));
  const filterName = s.filter === M.GESAMT ? 'Gesamt' : s.f.find((x) => x.id === s.filter).name;
  const soll = (feld, text) => `<tr>${kopf(text)}${s.daten.map((d, i) => zelle(`${feld}|${s.filter}`, i, d.soll[feld] === null ? '' : zahl(d.soll[feld]),
    `${d.berechnet[feld] ? 'berechnet' : ''}${R.ueberschriebenUnter(sp.hole, 'jahr', d.montag, s.filter, feld).length ? ' ue' : ''}`)).join('')}</tr>`;
  const istZeile = (feld, text) => (s.daten.some((d) => d.anzahl) ? `<tr>${kopf(text)}${s.daten.map((d, i) =>
    `<td class="${me(i)}${d.unvollstaendig[feld] ? ' halb' : ''}"${d.unvollstaendig[feld] ? ' title="unvollständig: Angaben fehlen"' : ''}>${d.anzahl ? zahl(d.ist[feld]) + (d.unvollstaendig[feld] ? '*' : '') : ''}</td>`).join('')}</tr>` : '');

  return `<div class="rahmen" id="rahmen"><table class="jahr" style="width:${KOPF + n * w}px"><colgroup><col style="width:${KOPF}px">${`<col style="width:${w}px">`.repeat(n)}</colgroup><tbody>
    <tr>${kopf('Monat')}${monate.map((m) => `<td class="monatsende" colspan="${m.n}">${m.n > 1 ? D.zeige(m.m, m.n > 2 ? { month: 'long', year: '2-digit' } : { month: 'short' }) : D.zeige(m.m, { month: 'narrow' })}</td>`).join('')}</tr>
    <tr>${kopf('Kalenderwoche')}${s.wochen.map((m, i) => `<td class="${me(i)}"><button class="kw${m === heute ? ' heute' : ''}" data-act="woche" data-i="${i}" title="${D.spanne(m)}" aria-label="KW ${D.kw(m)}, ${D.spanne(m)}">${D.kw(m)}</button></td>`).join('')}</tr>
    ${einfach('Montag', (m) => +m.slice(8))}${einfach('Sonntag', (m) => +D.plusTage(m, 6).slice(8))}
    ${spannen('phase', 'Phasen', s.phasen, 'phase', (e) => { const x = stand(e, messungen, D.heuteIso()); return `${e.name}${x.status === 'abgeschlossen' ? ' ✓' : e.art === 'kriterien' ? ` (${x.fertig}/${x.gesamt})` : ''}`; })}
    ${spannen('mesozyklus', 'Mesozyklen', s.mesos, 'meso', (e) => `${s.mesos.indexOf(e) + 1}${e.name ? ` ${e.name}` : ''}`)}
    ${einfach('Mikrozyklus', (_, i) => z[i].mikro ?? '')}${einfach('Trainingswoche', (_, i) => i + 1)}
    <tr>${kopf('Termine', '', 'Wettkämpfe, Leistungstests, Ziele')}${s.wochen.map((m, i) => {
      const t = s.termine.filter((x) => x.montag === m);
      return t.length ? `<td class="termin${me(i)}"><button data-act="woche" data-i="${i}" title="${esc(t.map((x) => `${M.TERMINARTEN[x.art]}: ${x.name}`).join('\n'))}">${t.length > 1 ? t.length : TERMIN[t[0].art]}</button></td>` : zelle('termin', i, '');
    }).join('')}</tr>
    ${abschnitt('Trainingsinhalte', `<button data-act="inhalte">${app.ui.ohneInhalte ? 'Einblenden' : 'Ausblenden'}</button>`)}
    ${app.ui.ohneInhalte ? '' : s.f.map((x) => spannen(`inhalt|${x.id}`, x.name, s.inhalte.filter((i) => i.faehigkeit === x.id), 'inhalt', (e) => e.text, x.tiefe ? 'unter' : '')).join('')}
    ${abschnitt('Einheiten pro Woche', `<button data-act="alle">${alle ? 'Untergruppen ausblenden' : 'Alle Untergruppen zeigen'}</button>`)}
    ${mitEinheiten.map((x) => werte('einheiten', x.id, x.name, x.tiefe ? 'unter' : '')).join('')}
    ${abschnitt('Steuerung', `<span class="leise" style="font-weight:400">${esc(filterName)}${s.daten.some((d) => d.berechnet.volumen || d.berechnet.intensitaet) ? ' · kursiv = aus den Fähigkeiten berechnet' : ''}</span>`)}
    <tr>${kopf('Wochentyp')}${s.wochen.map((m, i) => {
      const id = R.wirksam(sp.hole, 'jahr', m, M.GESAMT, 'wochentyp').wert, t = s.typen.get(id);
      return zelle(`wochentyp|${M.GESAMT}`, i, id ? esc(t?.kuerzel ?? '?') : '', 'typ', t ? `background:${t.farbe};color:${schrift(t.farbe)}` : '');
    }).join('')}</tr>
    ${soll('volumen', 'Volumen Soll (1–10)')}${istZeile('volumen', 'Volumen Ist')}${soll('intensitaet', 'Intensität Soll (1–10)')}${istZeile('intensitaet', 'Intensität Ist')}
    <tr><th scope="row">${legende()}</th><td class="bild" colspan="${n}">${diagramm(s.daten, n * w, { heute })}</td></tr>
  </tbody></table></div>
  <p class="klein leise" style="margin-top:.5rem">Zellen anklicken oder ziehen, Wert tippen, Enter. Klick auf die Kalenderwoche öffnet die ganze Woche.</p>`;
}

function liste() {
  const s = sicht, heute = D.montagVon(D.heuteIso()), z = R.zaehlung(s.wochen, s.mesos);
  let phase = null;
  return `<div class="karte" style="padding:.75rem">${diagramm(s.daten, Math.min(900, document.documentElement.clientWidth - 56), { links: 22, heute })}${legende().replace('class="legende"', 'class="legende" style="grid-template-columns:1fr 1fr"')}</div>
  <div class="wochen">${s.daten.map((d, i) => {
    const p = s.phasen.find((x) => x.von <= d.montag && d.montag <= x.bis), id = R.wirksam(sp.hole, 'jahr', d.montag, M.GESAMT, 'wochentyp').wert, t = s.typen.get(id);
    const kopf = (p?.id ?? '') !== phase ? `<h2>${esc(p?.name ?? 'Ohne Phase')}</h2>` : ''; phase = p?.id ?? '';
    const termine = s.termine.filter((x) => x.montag === d.montag).map((x) => x.name).join(', ');
    return `${kopf}<button data-act="woche" data-i="${i}"${d.montag === heute ? ' class="heute"' : ''}><span><strong>KW ${D.kw(d.montag)}</strong><small>${z[i].meso ? `Meso ${z[i].meso}.${z[i].mikro}` : ''}</small></span>
      <span>${D.spanne(d.montag)}<small>Volumen ${zahl(d.soll.volumen)}, Intensität ${zahl(d.soll.intensitaet)}${termine ? ` · <strong style="display:inline">${esc(termine)}</strong>` : ''}</small></span>
      ${t ? `<span class="marke" style="background:${t.farbe};color:${schrift(t.farbe)}">${esc(t.kuerzel)}</span>` : '<span></span>'}</button>`;
  }).join('')}</div>`;
}

/* ---------- Auswahl und Eingabe ---------- */
const bereich = () => [Math.min(auswahl.a, auswahl.b), Math.max(auswahl.a, auswahl.b)];
const istSpanne = (r) => /^(phase|mesozyklus|inhalt\||termin)/.test(r);

export function waehle(neu) {
  auswahl = neu;
  zeichneAuswahl();
  const l = $('#leiste');
  if (!neu || istSpanne(neu.r)) { l.hidden = true; return; }
  const [a, b] = bereich(), [feld, f] = neu.r.split('|');
  const wochen = a === b ? `KW ${D.kw(sicht.wochen[a])}` : `KW ${D.kw(sicht.wochen[a])}–${D.kw(sicht.wochen[b])}`;
  const was = { einheiten: 'Einheiten', volumen: 'Volumen', intensitaet: 'Intensität', wochentyp: 'Wochentyp' }[feld];
  const name = f === M.GESAMT ? '' : ` ${sicht.f.find((x) => x.id === f)?.name ?? ''}`;
  const kopf = `<span><strong>${wochen}</strong> ${was}${esc(name)}</span>`;
  l.innerHTML = feld === 'wochentyp'
    ? kopf + rangfolge(sp.alle('wochentyp')).map((t) => `<button class="typwahl" data-act="setzeTyp" data-id="${esc(t.id)}" title="${esc(t.name)}" style="background:${t.farbe};color:${schrift(t.farbe)}">${esc(t.kuerzel)}</button>`).join('') + '<button data-act="setzeLeer">Leeren</button>'
    : `${kopf}<input id="wert" inputmode="decimal" autocomplete="off" aria-label="Wert" placeholder="${feld === 'einheiten' ? '0–30' : '0–10'}"><button class="haupt" data-act="setzeWert">Setzen</button><button data-act="setzeLeer">Leeren</button>`;
  l.hidden = false;
}
function zeichneAuswahl() {
  document.querySelectorAll('td.wahl').forEach((z) => z.classList.remove('wahl'));
  if (!auswahl) return;
  const [a, b] = bereich();
  document.querySelectorAll(`td.z[data-r="${CSS.escape(auswahl.r)}"]`).forEach((z) => { if (+z.dataset.i >= a && +z.dataset.i <= b) z.classList.add('wahl'); });
}
function fertigGewaehlt() {
  if (!auswahl) return;
  const [a, b] = bereich(), { r } = auswahl;
  if (r === 'termin') { waehle(null); return dialogTermin(null, a); }
  if (istSpanne(r)) { waehle(null); return dialogSpanne({ typ: r.split('|')[0], faehigkeit: r.split('|')[1], von: sicht.wochen[a], bis: sicht.wochen[b] }); }
  if (matchMedia('(pointer: fine)').matches) $('#wert')?.focus();
}
function taste(e) {
  if (app.tab !== 'jahr' || $('#dialog').open) return;
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !(e.target.matches?.('input') && e.target.value)) { e.preventDefault(); return app.rueckgaengig(); }
  if (!auswahl || !sicht) return;
  const imFeld = e.target.id === 'wert', leer = imFeld && !e.target.value;
  if (e.key === 'Escape') return waehle(null);
  if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && (!imFeld || leer)) {
    e.preventDefault();
    const ziel = Math.min(sicht.wochen.length - 1, Math.max(0, auswahl.b + (e.key === 'ArrowRight' ? 1 : -1)));
    waehle(e.shiftKey ? { ...auswahl, b: ziel } : { ...auswahl, a: ziel, b: ziel }); sichtbar(); $('#wert')?.focus();
  } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && (!imFeld || leer)) {
    const zeilen = [...new Set([...document.querySelectorAll('td.z')].map((z) => z.dataset.r))].filter((r) => !istSpanne(r));
    const r = zeilen[zeilen.indexOf(auswahl.r) + (e.key === 'ArrowDown' ? 1 : -1)];
    e.preventDefault(); if (r) { waehle({ ...auswahl, r }); sichtbar(); $('#wert')?.focus(); }
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && (!imFeld || leer)) { e.preventDefault(); setze(null); }
  else if (auswahl.r.startsWith('wochentyp') && /^[\w+]$/.test(e.key) && !e.metaKey && !e.ctrlKey) {
    // Anfangsbuchstabe setzt den Typ, nochmal drücken wechselt weiter (I → I+)
    const l = rangfolge(sp.alle('wochentyp')).filter((x) => x.kuerzel.toLowerCase().startsWith(e.key.toLowerCase())).sort((x, y) => x.kuerzel.length - y.kuerzel.length);
    const jetzt = sp.hole(M.vorgabeId('jahr', sicht.wochen[auswahl.b], M.GESAMT, 'wochentyp'))?.wert;
    if (l.length) setze(l[(l.findIndex((x) => x.id === jetzt) + 1) % l.length].id);
  }
}
function sichtbar() {
  const z = $('td.wahl'), r = $('#rahmen');
  if (!z || !r) return;
  const a = z.getBoundingClientRect(), b = r.getBoundingClientRect();
  if (a.left < b.left + KOPF) r.scrollLeft -= b.left + KOPF - a.left;
  if (a.right > b.right) r.scrollLeft += a.right - b.right;
}

const vorgabe = (montag, f, feld, wert) => (wert === null
  ? { id: M.vorgabeId('jahr', montag, f, feld), loesche: true }
  : { id: M.vorgabeId('jahr', montag, f, feld), typ: 'vorgabe', daten: R.ueberschreibung(sp.hole, 'jahr', montag, f, feld, wert) });

function setze(wert, weiter = 0) {
  const [a, b] = bereich(), [feld, f] = auswahl.r.split('|');
  app.aendere(sicht.wochen.slice(a, b + 1).map((m) => vorgabe(m, f, feld, wert)));
  if (weiter && a === b && a < sicht.wochen.length - 1) waehle({ ...auswahl, a: a + 1, b: a + 1 });
  else waehle(auswahl);
  sichtbar();
  if (matchMedia('(pointer: fine)').matches) $('#wert')?.focus();
}
function setzeWert(t, weiter) {
  const feld = auswahl.r.split('|')[0], wert = lies(t);
  if (wert !== null && !M.wertGueltig(feld, wert)) return app.melde(feld === 'einheiten' ? 'Bitte eine ganze Zahl von 0 bis 30 eingeben.' : 'Bitte eine Zahl von 0 bis 10 eingeben.');
  if (wert !== null) setze(wert, weiter);
}
export function nachZeichnen() { if (auswahl) zeichneAuswahl(); }

/* ---------- Dialoge ---------- */
/** Auswahl der Wochen einer Saison; Wochen außerhalb kommen dazu, wenn sie schon gewählt sind. */
export const wochenwahl = (saison, von, bis) => { const w = M.wochenVon(saison); return [...new Set([...w, von, bis].filter(Boolean))].sort().map((m) => [m, `KW ${D.kw(m)} (${D.spanne(m)})`]); };
const TITEL = { mesozyklus: 'Mesozyklus', inhalt: 'Trainingsinhalt' };
const fuss = (loeschbar) => `<p class="fehler" role="alert" hidden></p><div class="reihe">${loeschbar ? '<button type="button" class="gefahr" data-dialog="loeschen">Löschen</button>' : ''}<button type="button" class="rechts" data-dialog="zu">Abbrechen</button><button class="haupt">Speichern</button></div>`;

function dialogSpanne(e) {
  if (e.typ === 'phase') return dialogPhase(e);
  const inhalt = e.typ === 'inhalt', wert = inhalt ? e.text : e.name;
  const f = inhalt && sicht.f.find((x) => x.id === e.faehigkeit);
  app.dialog(`<h2>${TITEL[e.typ]}${f ? `: ${esc(f.name)}` : ''}</h2>
    <label>${inhalt ? 'Inhalt' : 'Name (optional)'}${inhalt ? `<textarea name="text" rows="3" maxlength="300" required>${esc(wert)}</textarea>` : `<input name="text" maxlength="80" value="${esc(wert)}">`}</label>
    <div class="paar"><label>Von <select name="von">${wahl(wochenwahl(sicht.saison, e.von, e.bis), e.von)}</select></label><label>Bis <select name="bis">${wahl(wochenwahl(sicht.saison, e.von, e.bis), e.bis)}</select></label></div>${fuss(e.id)}`, {
    speichern(d) {
      if (d.von > d.bis) return 'Das Ende liegt vor dem Anfang.';
      const stoert = sp.alle(e.typ).find((x) => x.id !== e.id && x.von <= d.bis && x.bis >= d.von && (!inhalt || x.faehigkeit === e.faehigkeit));
      if (stoert) return `Überschneidet sich mit „${inhalt ? stoert.text : stoert.name || TITEL[e.typ]}“ (KW ${D.kw(stoert.von)}–${D.kw(stoert.bis)}). Kürze zuerst diesen Eintrag.`;
      const text = d.text.trim();
      if (!text && inhalt) return 'Bitte einen Text eingeben.';
      const daten = inhalt ? { von: d.von, bis: d.bis, faehigkeit: e.faehigkeit, text } : { von: d.von, bis: d.bis, name: text };
      app.aendere([{ id: e.id ?? M.neueId(e.typ), typ: e.typ, daten }]);
    },
    loeschen: () => app.aendere([{ id: e.id, loesche: true }], `${TITEL[e.typ]} gelöscht`),
  });
}

function dialogTermin(t, i) {
  const montag = t?.montag ?? sicht.wochen[i];
  app.dialog(`<h2>Termin in KW ${D.kw(montag)}</h2>
    <label>Name <input name="name" maxlength="80" required value="${esc(t?.name)}" placeholder="z. B. Testspiel, Sprungtest"></label>
    <div class="paar"><label>Art <select name="art">${wahl(Object.entries(M.TERMINARTEN), t?.art ?? 'wettkampf')}</select></label>
    <label>Tag (leer = noch offen) <input type="date" name="datum" value="${esc(t?.datum)}"></label></div>${fuss(t)}`, {
    speichern(d) {
      if (!d.name.trim()) return 'Bitte einen Namen eingeben.';
      if (d.datum && !D.gueltig(d.datum)) return 'Dieses Datum gibt es nicht.';
      app.aendere([{ id: t?.id ?? M.neueId('termin'), typ: 'termin', daten: { montag: d.datum ? D.montagVon(d.datum) : montag, datum: d.datum || null, art: d.art, name: d.name.trim() } }]);
    },
    loeschen: () => app.aendere([{ id: t.id, loesche: true }], 'Termin gelöscht'),
  });
}

function dialogWoche(i) {
  const s = sicht, m = s.wochen[i], z = R.zaehlung(s.wochen, s.mesos)[i], p = s.phasen.find((x) => x.von <= m && m <= x.bis);
  const wert = (f, feld) => sp.hole(M.vorgabeId('jahr', m, f, feld))?.wert ?? null;
  const einheitenF = s.f.filter((x) => !x.tiefe || wert(x.id, 'einheiten') !== null);
  const termine = s.termine.filter((x) => x.montag === m), geplant = s.einheiten.get(m), inhalte = s.inhalte.filter((x) => x.von <= m && m <= x.bis);
  const fName = s.filter === M.GESAMT ? 'gesamt' : s.f.find((x) => x.id === s.filter).name;
  const feld = (name, text, w, extra = '') => `<label>${esc(text)}<input name="${esc(name)}" inputmode="decimal" autocomplete="off" value="${w === null ? '' : zahl(w)}"${extra}></label>`;
  const d = s.daten[i], ph = (x) => (d.berechnet[x] ? ` placeholder="${zahl(d.soll[x])} (berechnet)"` : '');
  const speichern = (w) => {
      const l = [vorgabe(m, M.GESAMT, 'wochentyp', w.wochentyp || null)];
      for (const [name, f, x] of [['volumen', s.filter, 'volumen'], ['intensitaet', s.filter, 'intensitaet'], ...einheitenF.map((y) => [`e:${y.id}`, y.id, 'einheiten'])]) {
        const n = lies(w[name]);
        if (n !== null && !M.wertGueltig(x, n)) return x === 'einheiten' ? 'Einheiten: bitte ganze Zahlen von 0 bis 30.' : 'Volumen und Intensität: bitte Zahlen von 0 bis 10.';
        l.push(vorgabe(m, f, x, n));
      }
      l.push(w.notiz.trim() ? { id: M.notizId(m), typ: 'notiz', daten: { montag: m, text: w.notiz.trim() } } : { id: M.notizId(m), loesche: true });
      app.aendere(l);
  };
  app.dialog(`<div><h2>KW ${D.kw(m)}, ${D.spanne(m)}</h2><p class="klein leise">${[p?.name, z.meso && `Meso ${z.meso}, Mikrozyklus ${z.mikro}`, `Trainingswoche ${z.trainingswoche}`].filter(Boolean).map(esc).join(' · ')}</p></div>
    <label>Wochentyp <select name="wochentyp">${wahl([['', '–'], ...rangfolge(sp.alle('wochentyp')).map((t) => [t.id, `${t.kuerzel} – ${t.name}`])], wert(M.GESAMT, 'wochentyp') ?? '')}</select></label>
    <div class="paar">${feld('volumen', `Volumen ${fName} (0–10)`, wert(s.filter, 'volumen'), ph('volumen'))}${feld('intensitaet', `Intensität ${fName} (0–10)`, wert(s.filter, 'intensitaet'), ph('intensitaet'))}</div>
    ${d.anzahl ? `<p class="klein">Ist: Volumen ${zahl(d.ist.volumen)}, Intensität ${zahl(d.ist.intensitaet)}${d.unvollstaendig.volumen || d.unvollstaendig.intensitaet ? ' (unvollständig)' : ''}</p>` : ''}
    <h3>Einheiten pro Woche</h3><div class="paar">${einheitenF.map((x) => feld(`e:${x.id}`, x.name, wert(x.id, 'einheiten'))).join('')}</div>
    <label>Hinweis <textarea name="notiz" rows="2" maxlength="1000">${esc(sp.hole(M.notizId(m))?.text)}</textarea></label>
    ${inhalte.length ? `<div><h3>Inhalte</h3><ul class="klein">${inhalte.map((x) => `<li><strong>${esc(s.f.find((y) => y.id === x.faehigkeit)?.name)}:</strong> ${esc(x.text)}</li>`).join('')}</ul></div>` : ''}
    <div><h3>Termine</h3><ul class="liste">${termine.map((t) => `<li><span class="text">${esc(t.name)}<br><small class="leise">${M.TERMINARTEN[t.art]}, ${t.datum ? D.zeige(t.datum, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Tag offen'}</small></span><button type="button" data-dialog="termin" data-id="${esc(t.id)}">Ändern</button></li>`).join('')}</ul>
      <button type="button" data-dialog="termin">Termin hinzufügen</button></div>
    ${geplant.length ? `<div><h3>Geplante Einheiten</h3><ul class="liste">${geplant.map((e) => `<li><span class="text">${esc(e.name)}<br><small class="leise">${[e.beschreibung, e.soll?.minuten && `${zahl(e.soll.minuten)} min`, e.soll?.km && `ca. ${zahl(e.soll.km)} km`].filter(Boolean).map(esc).join(' · ')}</small></span></li>`).join('')}</ul></div>` : ''}${fuss(false)}`, {
    speichern,
    termin: (b) => { const fehler = speichern(app.dialogDaten()); return fehler ?? (dialogTermin(termine.find((t) => t.id === b.dataset.id), i), 'offen'); },
  });
}

function dialogVorlage() {
  const s = sicht, fName = s.filter === M.GESAMT ? 'Gesamt' : s.f.find((x) => x.id === s.filter).name;
  const w = wochenwahl(s.saison);
  app.dialog(`<h2>Periodisierung für ${esc(fName)}</h2>
    <label>Vorlage <select name="art">${wahl(Object.entries(VORLAGEN).map(([k, v]) => [k, v.name]), 'linear')}</select></label><p class="klein leise" id="vtext"></p>
    <div class="paar"><label>Von <select name="von">${wahl(w, s.wochen[0])}</select></label><label>Bis <select name="bis">${wahl(w, s.wochen.at(-1))}</select></label></div>
    <label>Entlastung <select name="rhythmus">${wahl([['4', 'jede 4. Woche'], ['3', 'jede 3. Woche'], ['5', 'jede 5. Woche'], ['0', 'keine']], '4')}</select></label>
    <label class="haken"><input type="checkbox" name="typen" checked> Wochentypen mitsetzen</label>
    <label class="haken"><input type="checkbox" name="mesos"> Mesozyklen in diesem Rhythmus anlegen</label>
    <div id="vorschau"></div><p class="klein leise">Die Kurven sind übliche Muster aus der Trainingslehre, keine für dich belegten Optimalwerte. Danach kannst du jede Woche ändern.</p>
    ${fuss(false).replace('Speichern', 'Anwenden')}`, {
    aendern(d) {
      const { fehler, plan, vorhanden, uebersprungen } = berechne(d);
      $('#vtext').textContent = VORLAGEN[d.art].text;
      $('#vorschau').innerHTML = fehler ? '' : `${diagramm(plan.map((x) => ({ montag: x.montag, soll: x, ist: { volumen: null, intensitaet: null } })), Math.min(500, $('#dialog').clientWidth - 40), { links: 22 })}
        <p class="klein">${plan.length} Wochen. ${vorhanden ? `<strong>${vorhanden} vorhandene Werte werden ersetzt.</strong>` : 'Keine vorhandenen Werte betroffen.'}${uebersprungen ? ` ${uebersprungen} Mesozyklen entfallen, weil dort schon einer liegt.` : ''}</p>`;
    },
    speichern(d) { const { fehler, liste, plan } = berechne(d); if (fehler) return fehler; app.aendere(liste, `Vorlage auf ${plan.length} Wochen angewendet`); },
  });
  function berechne(d) {
    const wochen = s.wochen.filter((m) => m >= d.von && m <= d.bis), r = +d.rhythmus;
    if (!wochen.length) return { fehler: 'Das Ende liegt vor dem Anfang.' };
    const plan = erzeuge(d.art, wochen.length, r).map((x, i) => ({ ...x, montag: wochen[i] }));
    const liste = plan.flatMap((x) => [vorgabe(x.montag, s.filter, 'volumen', x.volumen), vorgabe(x.montag, s.filter, 'intensitaet', x.intensitaet), ...(d.typen ? [vorgabe(x.montag, M.GESAMT, 'wochentyp', x.wochentyp)] : [])]);
    const vorhanden = liste.filter((x) => { const alt = sp.hole(x.id); return alt && alt.wert !== x.daten.wert; }).length;
    let uebersprungen = 0;
    if (d.mesos && r) for (let i = 0; i < wochen.length; i += r) {
      const von = wochen[i], bis = wochen[Math.min(i + r, wochen.length) - 1];
      if (sp.alle('mesozyklus').some((x) => x.von <= bis && x.bis >= von)) uebersprungen++;
      else liste.push({ id: M.neueId('mesozyklus'), typ: 'mesozyklus', daten: { von, bis, name: '' } });
    }
    return { plan, liste, vorhanden, uebersprungen };
  }
}

function dialogSaison(s) {
  const jahr = D.kwJahr(D.plusTage(D.heuteIso(), 21)), start = s?.start ?? D.ersterMontag(jahr);
  app.dialog(`<h2>${s ? 'Saison bearbeiten' : 'Neue Saison'}</h2>
    <label>Name <input name="name" required maxlength="80" value="${esc(s?.name ?? `Saison ${jahr}`)}"></label>
    <div class="paar"><label>Beginn <input type="date" name="start" required value="${start}"></label><label>Anzahl Wochen <input name="wochen" inputmode="numeric" required value="${s?.wochen ?? D.wochenImJahr(jahr)}"></label></div>
    <p class="klein leise" id="ende"></p>${fuss(s)}`, {
    aendern(d) { const m = D.gueltig(d.start) && D.montagVon(d.start), n = +d.wochen; $('#ende').textContent = m && n >= 1 && n <= 53 ? `Montag, ${D.zeige(m, { day: 'numeric', month: 'long', year: 'numeric' })} (KW ${D.kw(m)}) bis Sonntag, ${D.zeige(D.plusTage(m, n * 7 - 1), { day: 'numeric', month: 'long', year: 'numeric' })}` : ''; },
    speichern(d) {
      const n = +d.wochen;
      if (!d.name.trim()) return 'Bitte einen Namen eingeben.';
      if (!D.gueltig(d.start)) return 'Bitte ein Startdatum wählen.';
      if (!Number.isInteger(n) || n < 1 || n > 53) return 'Eine Saison hat 1 bis 53 Wochen.';
      const id = s?.id ?? M.neueId('saison');
      app.ui.saison = id; app.merkeUi();
      app.aendere([{ id, typ: 'saison', daten: { name: d.name.trim(), start: D.montagVon(d.start), wochen: n } }]);
    },
    loeschen() {
      const w = M.wochenVon(s), von = w[0], bis = w.at(-1);
      const drin = ['vorgabe', 'notiz', 'termin', 'einheit'].flatMap((t) => sp.alle(t).filter((x) => x.montag >= von && x.montag <= bis));
      const spannen = ['phase', 'mesozyklus', 'inhalt'].flatMap((t) => sp.alle(t).filter((x) => x.von >= von && x.bis <= bis));
      const phasen = new Set(spannen.map((x) => x.id)), l = [...drin, ...spannen, ...sp.alle('messung').filter((x) => phasen.has(x.phase))];
      if (!confirm(`„${s.name}“ mit ${l.length} Einträgen löschen? Direkt danach kannst du es noch rückgängig machen.`)) return 'offen';
      app.aendere([s, ...l].map((x) => ({ id: x.id, loesche: true })), 'Saison gelöscht');
    },
  });
}

export const aktionen = {
  woche: (d) => dialogWoche(+d.i),
  spanne: (d) => { const typ = sp.daten.get(d.id).typ; dialogSpanne({ ...sp.hole(d.id), id: d.id, typ }); },
  alle: () => { app.ui.alle = !app.ui.alle; app.merkeUi(); app.zeige(); },
  inhalte: () => { app.ui.ohneInhalte = !app.ui.ohneInhalte; app.merkeUi(); app.zeige(); },
  vorlage: dialogVorlage,
  saisonNeu: () => dialogSaison(null),
  saisonBearbeiten: () => dialogSaison(sicht.saison),
  setzeTyp: (d) => setze(d.id, 1),
  setzeLeer: () => setze(null),
  setzeWert: () => setzeWert($('#wert').value, 1),
};
