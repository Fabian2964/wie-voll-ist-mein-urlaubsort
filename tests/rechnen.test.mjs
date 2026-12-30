import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { alternativen, bessererMonat, findeZiele, gaesteJe100, gaesteZwischen, grenzen, kilometer, kommendeFerien, kreise, quantil, ruhigerNachbar, stufe, stufeVon, suche, tage, verbinde, verbindeFern, vollerAls } from "../docs/rechnen.js";
import { jahreswerte, juengste, monatswerte, vollesJahr, waermewerte, zeilen } from "../werkzeug/laden.mjs";

const nah = (ist, soll, toleranz) => assert.ok(Math.abs(ist - soll) <= toleranz, `${ist} statt ${soll}`);
const json = datei => JSON.parse(readFileSync(new URL(`../docs/daten/${datei}.json`, import.meta.url)));

test("rechnet Gäste je 100 Einwohner und Tag", () => {
  assert.equal(tage(2024, 1), 29);
  assert.equal(tage(2025, 7), 31);
  assert.equal(gaesteJe100(31000, 10000, 31), 10);
  assert.equal(gaesteJe100(100, 0, 31), null);
});

// Fiktive Region XX11 mit zwei Kreisen, einer am Meer und voll, einer im Nachbarland ruhig.
const monate = (...w) => w;
const gleich = Array(12).fill(100);
const klima = monate(-15, -14, -10, -5, -1, 2, 3, 3, 1, -5, -10, -14);
const fiktiv = () => verbinde({
  monatsjahr: 2025,
  gebiete: [{ g: "XX11", name: "Region", lon: 10, lat: 50 }, { g: "XX111", name: "Voll", lon: 10, lat: 50, meer: 1 }, { g: "XX112", name: "Leer", lon: 10.5, lat: 50, meer: 1 }, { g: "XX113", name: "Berg", lon: 10.2, lat: 50 }, { g: "XX114", name: "Ohne Daten", lon: 10, lat: 50 }],
  monat: [{ g: "XX11", n: gleich }],
  jahr: [{ g: "XX111", n: 1000, v: 900 }, { g: "XX112", n: 100 }, { g: "XX113", n: 100 }],
  einwohner: [{ g: "XX11", n: 30 }, { g: "XX111", n: 10 }, { g: "XX112", n: 10 }, { g: "XX113", n: 10 }, { g: "XX114", n: 10 }],
  klima: ["XX11", "XX111", "XX112", "XX113"].map(g => ({ g, w: klima })), plattformen: [],
});
const regeln = { waermeMonat: 2.5, waermeOrt: 2, leerer: 0.8, halb: 0.5, mindestNaechte: 5, umkreis: 600, grossstadt: 200000, anzahl: 3 };

test("verteilt Jahreswerte der Kreise nach dem Verlauf der Region und erfindet nichts", () => {
  const d = fiktiv(), voll = d.get("XX111");
  nah(voll.gaeste.reduce((s, g, i) => s + g / 100 * 10 * tage(2025, i), 0), 1000, 1e-6);
  assert.equal(voll.geschaetzt, true);
  assert.equal(d.get("XX11").geschaetzt, false);
  assert.equal(d.has("XX114"), false);
});

test("schlägt nur vergleichbare, ruhigere Kreise vor", () => {
  const d = fiktiv();
  assert.deepEqual(alternativen(d, d.get("XX111"), 7, regeln).map(e => e.name), ["Leer"]);
  assert.deepEqual(alternativen(d, d.get("XX111"), 7, { ...regeln, umkreis: 10 }), []);
  assert.deepEqual(alternativen(d, d.get("XX112"), 7, regeln), []);
});

test("findet einen besseren Monat nur im Sommerhalbjahr und mit ähnlicher Wärme", () => {
  const ort = { waerme: klima, gaeste: monate(1, 1, 2, 5, 9, 12, 28, 30, 20, 8, 2, 1) };
  assert.deepEqual(bessererMonat(ort, 7, regeln), { monat: 5, gaeste: 12, kuehler: false });
  assert.equal(bessererMonat(ort, 0, regeln), null);
  assert.equal(bessererMonat({ ...ort, waerme: undefined }, 7, regeln), null);
  assert.deepEqual(bessererMonat({ ...ort, gaeste: monate(1, 1, 2, 5, 9, 29, 29, 30, 29, 8, 2, 1) }, 7, regeln), { monat: 4, gaeste: 9, kuehler: true });
});

test("Stufen, Rang und Entfernung", () => {
  assert.equal(quantil([1, 2, 3, 4, 5], 0.5), 3);
  assert.equal(stufe(5, [1, 5, 9]), 2);
  assert.equal(vollerAls(fiktiv(), 1e9, 0), 100);
  nah(kilometer({ lat: 52.52, lon: 13.4 }, { lat: 48.14, lon: 11.58 }), 504, 3); // Berlin nach München
});

test("sucht ohne Akzente und stellt bekannte Ziele nach vorn", () => {
  const v = [{ n: "Porec", g: "A", art: 2, s: "porec" }, { n: "Poreč", g: "B", art: 0, s: "porec" }, { n: "Alt Porec", g: "C", art: 0, s: "alt porec" }];
  assert.deepEqual(suche(v, "PORÉČ").map(e => e.g), ["B", "A", "C"]);
  assert.deepEqual(suche(v, "p"), []);
});

test("liest JSON-stat, lässt Lücken weg und bricht bei neuem Aufbau ab", () => {
  const d = { id: ["geo", "time"], size: [2, 2], value: { 0: 5, 3: 7 }, dimension: { geo: { category: { index: { A: 0, B: 1 } } }, time: { category: { index: { 2024: 0, 2025: 1 } } } } };
  assert.deepEqual(zeilen(d, ["geo", "time"]), [{ wert: 5, geo: "A", time: "2024" }, { wert: 7, geo: "B", time: "2025" }]);
  assert.throws(() => zeilen(d, ["geo", "unit", "time"]), /Aufbau geändert/);
  assert.throws(() => zeilen({ error: [{ label: "weg" }] }, ["geo"]), /weg/);
});

test("nimmt ein neues Jahr erst, wenn es fast vollständig ist", () => {
  const jahr = (time, anzahl) => Array.from({ length: anzahl }, (_, i) => ({ geo: `XX${100 + i}`, time, wert: i }));
  assert.equal(vollesJahr([...jahr("2025", 100), ...jahr("2026", 40)]), "2025");
  assert.equal(vollesJahr([...jahr("2025", 100), ...jahr("2026", 97)]), "2026");
  assert.deepEqual(jahreswerte([{ geo: "XX111", time: "2025", wert: 3 }, { geo: "XX111", time: "2024", wert: 2 }], [5]), { stand: "2025", eintraege: [{ g: "XX111", n: 3, v: 2 }] });
  assert.equal(monatswerte([{ geo: "XX11", month: "M01", time: "2025", wert: 1 }]).eintraege.length, 0);
});

test("mittelt Gradtage über fünf volle Jahre", () => {
  const liste = [];
  for (let j = 2020; j <= 2025; j++) for (let m = 1; m <= 12; m++) for (const indic_nrg of ["HDD", "CDD"])
    liste.push({ geo: "XX11", time: `${j}-${String(m).padStart(2, "0")}`, indic_nrg, wert: indic_nrg === "HDD" ? tage(j, m - 1) * 3 : tage(j, m - 1) });
  assert.deepEqual(waermewerte(liste), { stand: "2025-12", eintraege: [{ g: "XX11", w: Array(12).fill(-2) }] });
});

// Echte Daten gegen Veröffentlichungen. Die Zahlen gelten für das Berichtsjahr 2025.
const jahr2025 = json("quellen").find(q => q.id === "naechte-jahr").stand === "2025";
test("trifft veröffentlichte Werte für 2025", { skip: !jahr2025 && "neues Berichtsjahr, Vergleichswerte aktualisieren" }, () => {
  const naechte = Object.fromEntries(json("naechte-monat").map(e => [e.g, e.n.reduce((a, b) => a + b)]));
  const einwohner = Object.fromEntries(json("einwohner").map(e => [e.g, e.n]));
  // Destatis: südliche Ägäis 128, Mecklenburg-Vorpommern 19 Übernachtungen je Einwohner
  // https://www.destatis.de/Europa/DE/Thema/Industrie-Handel-Dienstleistungen/Tourismus_Regionen.html
  assert.equal(Math.round(naechte.EL42 / einwohner.EL42), 128);
  assert.equal(Math.round(naechte.DE80 / einwohner.DE80), 19);
  // Südtirol: 38,2 Millionen Nächtigungen
  // https://www.stol.it/artikel/wirtschaft/382-millionen-naechtigungen-in-suedtirol-und-was-dahinter-steckt
  nah(naechte.ITH1 / 1e6, 38.2, 0.05);
});

test("echte Daten sind in sich stimmig", () => {
  const monat = new Map(json("naechte-monat").map(e => [e.g, e.n.reduce((a, b) => a + b)])), summe = {};
  for (const e of json("naechte-jahr")) summe[e.g.slice(0, 4)] = (summe[e.g.slice(0, 4)] ?? 0) + e.n;
  for (const [g, n] of Object.entries(summe)) if (monat.has(g)) nah(n / monat.get(g), 1, 0.01);
  const d = verbinde({ gebiete: json("gebiete"), monat: json("naechte-monat"), jahr: json("naechte-jahr"), einwohner: json("einwohner"), klima: json("klima"), plattformen: json("plattformen"), monatsjahr: 2025 });
  assert.ok(d.size > 1400);
  const g = grenzen(d, json("werte").werte.stufen.wert);
  assert.deepEqual(g, [...g].sort((a, b) => a - b));
  for (const { n, g: codes } of json("orte").bekannt) for (const c of codes) assert.ok(d.has(c), `${n}: ${c} fehlt`);
});

test("zählt in Großstädten auch die Gäste je Quadratkilometer", () => {
  const leer = Array(12).fill(1), voll = Array(12).fill(50);
  assert.equal(stufeVon({ gaeste: leer, jeKm2: voll, stadt: 1 }, 7, [5], [10]), 1);
  assert.equal(stufeVon({ gaeste: leer, jeKm2: voll }, 7, [5], [10]), 0);
  assert.equal(stufeVon({ gaeste: leer, stadt: 1 }, 7, [5], [10]), 0);
});

test("mittelt Ferien nach Tagen und lässt vergangene und kurze weg", () => {
  const ort = { gaeste: [0, 0, 0, 0, 0, 10, 20, 0, 0, 0, 0, 40] };
  nah(gaesteZwischen(ort, "2027-06-29", "2027-07-02"), 15, 1e-9);
  nah(gaesteZwischen(ort, "2027-12-31", "2028-01-01"), 20, 1e-9);
  const ferien = [["Winter", "2027-02-01", "2027-02-06"], ["Pfingsten", "2027-05-18", "2027-05-18"], ["Sommer", "2027-07-01", "2027-08-14"]];
  assert.deepEqual(kommendeFerien(ferien, "2027-02-07", 4).map(f => f.name), ["Sommer"]);
  assert.deepEqual(kommendeFerien(ferien, "2027-02-06", 4).map(f => f.name), ["Winter", "Sommer"]);
});

test("findet Ziele nach Lage, Klima und Stufe", () => {
  const daten = fiktiv(), finder = { ...regeln, warm: 1, mild: -3 };
  const suche = wahl => findeZiele(daten, { monat: 7, lage: "meer", klima: "", hoechstens: 9, anzahl: 5, ...wahl }, finder, [5], [5]).map(e => e.name);
  assert.deepEqual(suche({}), ["Leer"]); // Höchstens eines je Region, das leerste zuerst.
  assert.deepEqual(suche({ lage: "land" }), ["Berg"]);
  assert.deepEqual(suche({ klima: "kuehl" }), []);
  assert.deepEqual(suche({ klima: "warm" }), ["Leer"]);
  assert.deepEqual(suche({ heimat: { g: "XX112", lon: 10.5, lat: 50 } }), ["Voll"]);
});

test("Ferientermine sind vollständig und in der richtigen Reihenfolge", () => {
  const ferien = json("ferien");
  assert.equal(ferien.length, 16);
  for (const { g, f } of ferien) {
    assert.match(g, /^DE[1-9A-G]$/);
    assert.ok(["Sommer", "Herbst"].every(n => f.some(x => x[0] === n)), g);
    const sommer = f.find(x => x[0] === "Sommer"), wochen = (Date.parse(sommer[2]) - Date.parse(sommer[1])) / 6048e5;
    assert.ok(wochen > 5 && wochen < 7, `${g}: ${wochen} Wochen`);
    f.reduce((vorher, [, von, bis]) => { assert.ok(von > vorher && bis >= von, `${g} ${von}`); return bis; }, "");
  }
});

test("Fläche und Gäste je Quadratkilometer sind für fast alle Großstädte da", () => {
  const mit = new Set(json("flaeche").map(e => e.g)), staedte = json("gebiete").filter(e => e.stadt);
  assert.ok(staedte.filter(e => mit.has(e.g)).length / staedte.length > 0.95);
  nah(json("flaeche").find(e => e.g === "DE300").n, 891, 3); // Berlin, amtlich 891 Quadratkilometer
});

test("nimmt je Gebiet die jüngste Fläche", () => {
  const liste = [["XX111", "2020", 1], ["XX111", "2024", 2], ["XX112", "2021", 3], ["XX11", "2024", 9]].map(([geo, time, wert]) => ({ geo, time, wert }));
  assert.deepEqual(juengste(liste, 5), { stand: "2024", eintraege: [{ g: "XX111", n: 2 }, { g: "XX112", n: 3 }] });
});

test("Fernziele: rechnet Übernachtungen und Anwesende um und lässt sie aus Stufen und Rängen", () => {
  const [a, b] = verbindeFern({
    monatsjahr: 2025, einwohner: [{ g: "TR999", n: 1000 }], flaeche: [{ g: "TR999", n: 10 }],
    fernziele: [{ g: "TR999", name: "A", naechte: Array.from({ length: 12 }, (_, i) => tage(2025, i) * 200) }, { g: "US999", name: "B", einwohner: 500, anwesend: Array(12).fill(50) }],
  });
  nah(a.gaeste[7], 20, 1e-9);
  nah(a.jeKm2[7], 20, 1e-9);
  nah(b.gaeste[1], 10, 1e-9);
  assert.equal(kreise(new Map([[a.g, a], [b.g, b]])).length, 0);
});

test("Fernziele stimmen mit den Jahreswerten der Quellen überein", () => {
  const liste = json("fernziele"), summe = w => w.reduce((s, n) => s + n, 0);
  // Türkei: Jahresbulletin 2025, Blatt „İl İlçe“, Summe der Landkreise je Provinz.
  const jahr = { TR611: 111340634, TR323: 24669490, TR321: 7104919, TR310: 8407203, TR100: 40105289, TR714: 4105898, TR221: 3411872, TR222: 1902893 };
  for (const [g, soll] of Object.entries(jahr)) assert.equal(summe(liste.find(e => e.g === g).naechte), soll, g);
  for (const e of liste) assert.equal((e.naechte ?? e.anwesend).filter(n => n > 0).length, 12, e.name);
  assert.ok(liste.every(e => e.hoechst.length === 12 && e.messort));
  // Hawaii: Jahresmittel laut Pressemitteilung für Dezember 2025, dort nachträglich leicht berichtigt.
  const mittel = g => summe(liste.find(e => e.g === g).anwesend.map((n, i) => n * tage(2025, i))) / 365;
  for (const [g, soll] of [["USOAH", 108400], ["USMAU", 53643 + 412 + 437], ["USKAU", 28534], ["USBIG", 36104]]) nah(mittel(g) / soll, 1, 0.005);
});

test("nennt ohne Klimadaten den leersten Nachbarmonat, auch über den Jahreswechsel", () => {
  const ort = { gaeste: monate(9, 5, 9, 9, 9, 9, 9, 9, 9, 9, 9, 10) };
  assert.deepEqual(ruhigerNachbar(ort, 11, { leerer: 0.8 }), { monat: 1, gaeste: 5 });
  assert.equal(ruhigerNachbar(ort, 7, { leerer: 0.8 }), null);
  // In der Skisaison nur Nachbarmonate innerhalb der Saison: Der leere November zählt im Dezember nicht.
  const ski = { waerme: klima, gaeste: monate(9, 20, 12, 2, 2, 5, 9, 9, 5, 3, 1, 9) };
  assert.deepEqual(ruhigerNachbar(ski, 1, { leerer: 0.8 }), { monat: 0, gaeste: 9 });
  assert.equal(ruhigerNachbar(ski, 11, { leerer: 0.8 }), null);
});
