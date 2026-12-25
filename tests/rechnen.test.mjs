import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { alternativen, bessererMonat, gaesteJe100, grenzen, kilometer, quantil, stufe, suche, tage, verbinde, vollerAls } from "../docs/rechnen.js";
import { jahreswerte, monatswerte, vollesJahr, waermewerte, zeilen } from "../werkzeug/laden.mjs";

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
