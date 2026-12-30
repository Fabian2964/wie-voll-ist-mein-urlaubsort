// Rechenkern ohne Bezug zur Oberfläche. Monate zählen von 0 bis 11.
export const tage = (jahr, monat) => new Date(Date.UTC(jahr, monat + 1, 0)).getUTCDate();

// Übernachtungsgäste je 100 Einwohner an einem durchschnittlichen Tag.
export const gaesteJe100 = (naechte, einwohner, anzahlTage) => (einwohner > 0 ? naechte / anzahlTage / einwohner * 100 : null);

// Führt die Quellen je Gebiet zusammen. NUTS 2 hat amtliche Monatswerte. Für NUTS 3 gibt es nur
// Jahreswerte, sie werden nach dem Monatsverlauf der übergeordneten Region verteilt (Schätzung).
export function verbinde({ gebiete, monat, jahr, einwohner, klima, plattformen, flaeche = [], monatsjahr }) {
  const nach = (liste, feld) => new Map(liste.map(e => [e.g, feld ? e[feld] : e]));
  const m = nach(monat, "n"), j = nach(jahr), ew = nach(einwohner, "n"), w = nach(klima, "w"), p = nach(plattformen, "n"), f = nach(flaeche, "n");
  const kinder = {};
  for (const e of jahr) kinder[e.g.slice(0, 4)] = (kinder[e.g.slice(0, 4)] ?? 0) + 1;
  const ergebnis = new Map();
  for (const ort of gebiete) {
    const region = ort.g.slice(0, 4), verlauf = m.get(region), kreis = ort.g.length === 5, einw = ew.get(ort.g);
    if (!verlauf || !einw) continue;
    const summe = verlauf.reduce((a, b) => a + b, 0), naechte = kreis ? j.get(ort.g)?.n : summe;
    if (naechte === undefined || !summe) continue;
    const gaeste = verlauf.map((n, i) => gaesteJe100(naechte * n / summe, einw, tage(monatsjahr, i)));
    ergebnis.set(ort.g, {
      ...ort, naechte, vorjahr: kreis ? j.get(ort.g).v : undefined, einwohner: einw, waerme: w.get(ort.g), plattform: p.get(ort.g),
      geschaetzt: kreis && kinder[region] > 1,
      gaeste, jeKm2: f.get(ort.g) > 0 ? gaeste.map(w => w * einw / 100 / f.get(ort.g)) : undefined,
    });
  }
  return ergebnis;
}

// Ziele außerhalb der Eurostat-Regionen. Türkei und Neuseeland nennen Übernachtungen je Monat, Hawaii die Zahl der
// Gäste, die an einem durchschnittlichen Tag da sind. Sie zählen nicht für Stufen, Ränge und Vorschläge.
export const verbindeFern = ({ fernziele, einwohner, flaeche, monatsjahr }) => fernziele.map(({ naechte, anwesend, ...ort }) => {
  const einw = ort.einwohner ?? einwohner.find(e => e.g === ort.g).n, km2 = flaeche.find(e => e.g === ort.g)?.n;
  const monate = naechte ?? anwesend.map((n, i) => n * tage(monatsjahr, i));
  const gaeste = monate.map((n, i) => gaesteJe100(n, einw, tage(monatsjahr, i)));
  return { ...ort, fern: true, einwohner: einw, naechte: monate.reduce((a, b) => a + b, 0), gaeste, jeKm2: km2 && gaeste.map(w => w * einw / 100 / km2) };
});

export function quantil(werte, anteil) {
  const s = [...werte].sort((a, b) => a - b), i = (s.length - 1) * anteil, u = Math.floor(i);
  return s[u] + ((s[u + 1] ?? s[u]) - s[u]) * (i - u);
}

export const kreise = daten => [...daten.values()].filter(e => e.g.length === 5 && !e.fern);

// Grenzen der Stufen aus allen Kreisen und Monaten.
export const grenzen = (daten, anteile) => {
  const alle = kreise(daten).flatMap(e => e.gaeste);
  return anteile.map(a => quantil(alle, a));
};
export const grenzenKm2 = (daten, anteile) => {
  const alle = kreise(daten).flatMap(e => e.jeKm2 ?? []);
  return anteile.map(a => quantil(alle, a));
};
export const stufe = (wert, grenze) => grenze.filter(g => wert >= g).length;

// In Großstädten leben so viele Menschen, dass Gäste je Einwohner wenig auffallen. Dort gilt die höhere
// der beiden Stufen, je Einwohner oder je Quadratkilometer.
export const stufeVon = (e, monat, grenze, grenzeKm2) =>
  Math.max(stufe(e.gaeste[monat], grenze), e.stadt && e.jeKm2 ? stufe(e.jeKm2[monat], grenzeKm2) : 0);

// Anteil der Kreise mit weniger Gästen je Einwohner im selben Monat, in Prozent.
export function vollerAls(daten, wert, monat) {
  const alle = kreise(daten);
  return Math.floor(alle.filter(e => e.gaeste[monat] < wert).length / alle.length * 100);
}

export function kilometer(a, b) {
  const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// Der leerste ähnlich warme Monat. Gibt es keinen, der wärmste unter den spürbar leereren, dann mit
// kuehler: true. Im Winterhalbjahr entscheidet oft der Schnee, dazu gibt es hier keine Daten: null.
export function bessererMonat(ort, monat, { waermeMonat, leerer }) {
  const sommerhalbjahr = m => m >= 3 && m <= 9;
  if (!ort.waerme || !sommerhalbjahr(monat)) return null;
  const abstand = m => Math.abs(ort.waerme[m] - ort.waerme[monat]);
  const ruhiger = ort.gaeste.map((gaeste, m) => ({ monat: m, gaeste }))
    .filter(e => e.monat !== monat && sommerhalbjahr(e.monat) && e.gaeste <= ort.gaeste[monat] * leerer);
  const aehnlich = ruhiger.filter(e => abstand(e.monat) <= waermeMonat).sort((a, b) => a.gaeste - b.gaeste)[0];
  if (aehnlich) return { ...aehnlich, kuehler: false };
  const naechster = ruhiger.filter(e => ort.waerme[e.monat] < ort.waerme[monat]).sort((a, b) => abstand(a.monat) - abstand(b.monat))[0];
  return naechster ? { ...naechster, kuehler: true } : null;
}

// Wo der Wärmevergleich nicht hilft: der leerste Monat kurz vor oder nach dem gewählten. Ohne Klimadaten
// bis zu zwei Monate, in der Skisaison von Dezember bis März nur ein Monat innerhalb der Saison.
export const skisaison = m => m === 11 || m <= 2;
export function ruhigerNachbar(ort, monat, { leerer }) {
  const winter = ort.waerme && skisaison(monat);
  const bester = (winter ? [-1, 1] : [-2, -1, 1, 2]).map(d => (monat + d + 12) % 12).filter(m => !winter || skisaison(m)).map(m => ({ monat: m, gaeste: ort.gaeste[m] })).sort((a, b) => a.gaeste - b.gaeste)[0];
  return bester.gaeste <= ort.gaeste[monat] * leerer ? bester : null;
}

// Ruhigere Kreise in der Nähe: gleiche Lage (Meer, Binnenland oder Großstadt), ähnliche Wärme im Monat und übers Jahr,
// höchstens halb so viele Gäste, aber touristisch erschlossen. Höchstens einer je Region.
export function alternativen(daten, ort, monat, { waermeOrt, halb, mindestNaechte, umkreis, grossstadt, anzahl }) {
  const inseln = !ort.waerme; // Ohne Klimadaten nur innerhalb derselben Inselgruppe.
  // Ganze Regionen (NUTS 2) können beides haben, Küste und Binnenland. Dann zählt nur die Wärme.
  const amMeer = ort.g.length === 5 ? Boolean(ort.meer) : undefined;
  const jahresabstand = e => e.waerme.reduce((s, w, i) => s + Math.abs(w - ort.waerme[i]), 0) / 12;
  const treffer = kreise(daten).filter(e =>
    e.g !== ort.g && Boolean(e.stadt) === Boolean(ort.stadt) && (ort.stadt ? e.einwohner >= grossstadt : amMeer === undefined || Boolean(e.meer) === amMeer)
    && e.gaeste[monat] <= ort.gaeste[monat] * halb && e.naechte / e.einwohner >= mindestNaechte
    && (inseln ? ort.g.length === 5 && e.g.slice(0, 4) === ort.g.slice(0, 4)
      : e.waerme && Math.abs(e.waerme[monat] - ort.waerme[monat]) <= waermeOrt && jahresabstand(e) <= waermeOrt))
    .map(e => ({ ...e, km: kilometer(ort, e) })).filter(e => e.km <= umkreis).sort((a, b) => a.km - b.km);
  const regionen = new Set();
  return treffer.filter(e => inseln || (!regionen.has(e.g.slice(0, 4)) && regionen.add(e.g.slice(0, 4)))).slice(0, anzahl);
}

// Mittlere Zahl der Gäste zwischen zwei Tagen (JJJJ-MM-TT, beide eingeschlossen), gewichtet nach Tagen je Monat.
export function gaesteZwischen(ort, von, bis) {
  let summe = 0, anzahl = 0;
  for (let t = Date.parse(von); t <= Date.parse(bis); t += 864e5) { summe += ort.gaeste[new Date(t).getUTCMonth()]; anzahl++; }
  return summe / anzahl;
}

// Ferien, die noch nicht vorbei sind und mindestens die genannte Zahl an Tagen dauern.
export const kommendeFerien = (ferien, heute, mindestTage) => ferien
  .map(([name, von, bis]) => ({ name, von, bis, tage: (Date.parse(bis) - Date.parse(von)) / 864e5 + 1 }))
  .filter(f => f.bis >= heute && f.tage >= mindestTage);

// Ziele für alle, die noch keins haben. Lage: meer, land oder stadt. Klima: warm, mild, kuehl oder leer für beliebig.
// Nach Entfernung sortiert, wenn der Wohnort bekannt ist, sonst nach Zahl der Gäste. Höchstens eines je Region.
export function findeZiele(daten, { monat, lage, klima, hoechstens, heimat, anzahl }, { warm, mild, mindestNaechte, mindestStadt, grossstadt }, grenze, grenzeKm2) {
  const artDesKlimas = w => (w >= warm ? "warm" : w >= mild ? "mild" : "kuehl");
  const regionen = new Set();
  return kreise(daten).filter(e =>
    e.g !== heimat?.g && (lage === "stadt" ? e.stadt && e.einwohner >= grossstadt : !e.stadt && Boolean(e.meer) === (lage === "meer"))
    && e.naechte / e.einwohner >= (lage === "stadt" ? mindestStadt : mindestNaechte)
    && (!klima || (e.waerme && artDesKlimas(e.waerme[monat]) === klima)) && stufeVon(e, monat, grenze, grenzeKm2) <= hoechstens)
    .map(e => ({ ...e, km: heimat && kilometer(heimat, e) })).sort((a, b) => (heimat ? a.km - b.km : a.gaeste[monat] - b.gaeste[monat]))
    .filter(e => !regionen.has(e.g.slice(0, 4)) && regionen.add(e.g.slice(0, 4))).slice(0, anzahl);
}

export const ohneAkzente = t => t.toLowerCase().replaceAll("ß", "ss").replaceAll("ł", "l").replaceAll("ø", "o").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// Treffer am Wortanfang. Bekannte Urlaubsziele stehen vor Regionen, Regionen vor Gemeinden,
// bei Gleichstand entscheidet, wie viele Übernachtungen je Einwohner das Gebiet hat.
export function suche(verzeichnis, text, anzahl = 7) {
  const t = ohneAkzente(text);
  if (t.length < 2) return [];
  const treffer = [];
  for (const e of verzeichnis) {
    const rang = e.s === t ? 0 : e.s.startsWith(t) ? 1 : e.s.includes(` ${t}`) ? 2 : -1;
    if (rang >= 0) treffer.push({ e, rang: rang * 3 + e.art });
  }
  const gesehen = new Set();
  return treffer.sort((a, b) => a.rang - b.rang || (b.e.dichte ?? 0) - (a.e.dichte ?? 0)).map(x => x.e)
    .filter(e => !gesehen.has(`${e.n}${e.g}`) && gesehen.add(`${e.n}${e.g}`)).slice(0, anzahl);
}
