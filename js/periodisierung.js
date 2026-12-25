// Vorlagen für Volumen, Intensität und Wochentyp. Startpunkte aus der Trainingslehre, keine belegten Optimalwerte.
const runde = (x) => Math.round(x * 2) / 2;
const mische = (a, b, t) => a + (b - a) * t;
const typ = (i) => (i >= 9 ? 'w-hi' : i >= 8 ? 'w-iplus' : i >= 6.5 ? 'w-i' : 'w-b');

export const VORLAGEN = {
  linear: { name: 'Linear', text: 'Volumen sinkt gleichmäßig, Intensität steigt.' },
  block: { name: 'Block', text: 'Drei Abschnitte: viel Umfang, dann spezifisch, dann kurz und intensiv.' },
  welle: { name: 'Wellenförmig', text: 'Umfangreiche und intensive Wochen wechseln sich ab.' },
};
const BLOECKE = [{ bis: 0.4, vol: 8, int: 5.5 }, { bis: 0.75, vol: 6, int: 7.5 }, { bis: 1.01, vol: 4, int: 9 }];

/** Liefert je Woche { volumen, intensitaet, wochentyp }. `rhythmus`: jede n-te Woche Entlastung, 0 = keine. */
export function erzeuge(art, anzahl, rhythmus = 4) {
  return Array.from({ length: anzahl }, (_, i) => {
    const t = anzahl > 1 ? i / (anzahl - 1) : 0;
    let v, s;
    if (art === 'linear') { v = mische(8.5, 4, t); s = mische(4.5, 9, t); }
    else if (art === 'block') { const beginn = rhythmus ? i - (i % rhythmus) : i, b = BLOECKE.find((x) => beginn / anzahl < x.bis); v = b.vol; s = b.int; }
    else { const hoch = (i % (rhythmus || 4)) % 2 === 0; v = hoch ? 8 : 5.5; s = hoch ? 6 : 8.5; }
    if (rhythmus && (i + 1) % rhythmus === 0) return { volumen: runde(v * 0.5), intensitaet: runde(Math.max(1, s - 1.5)), wochentyp: 'w-d' };
    return { volumen: runde(v), intensitaet: runde(s), wochentyp: typ(runde(s)) };
  });
}
