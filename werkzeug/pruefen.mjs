// Zeigt, was für den Entwurf oder die Veröffentlichung noch fehlt. Endet mit Fehler, solange etwas offen ist.
// Aufruf: node werkzeug/pruefen.mjs [entwurf|veroeffentlichen]
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { alterMonate, ueberfaellig, zuAlt } from "../docs/aktuell.js";

const PLATZHALTER = "AUSFÜLLEN";
const ORTE = ["projekt.json", "README.md", "recherche", "docs", "tests", "e2e", "werkzeug/laden.mjs"];
const TEXT = /\.(html|js|mjs|json|md|css)$/;
const HOECHSTENS = 24; // Monate, für Hauptdaten

function dateien(pfad) {
  if (TEXT.test(pfad)) return [pfad];
  return readdirSync(pfad, { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? dateien(join(pfad, e.name)) : TEXT.test(e.name) ? [join(pfad, e.name)] : []);
}

export function pruefe(wurzel, stufe, heute = new Date()) {
  const fehler = [], hinweise = [];
  const json = pfad => JSON.parse(readFileSync(join(wurzel, pfad), "utf8"));
  const projekt = json("projekt.json"), quellen = json("docs/daten/quellen.json"), werte = json("docs/daten/werte.json");
  const vorOnline = stufe === "veroeffentlichen" ? fehler : hinweise;

  for (const ort of ORTE) for (const datei of dateien(join(wurzel, ort))) {
    const zeilen = readFileSync(datei, "utf8").split("\n").flatMap((z, i) => z.includes(PLATZHALTER) ? [i + 1] : []);
    if (zeilen.length) fehler.push(`${relative(wurzel, datei)}: noch auszufüllen in Zeile ${zeilen.join(", ")}`);
  }

  if (!quellen.some(q => q.rolle === "Hauptdaten")) fehler.push("quellen.json: keine Quelle mit der Rolle Hauptdaten");
  for (const q of quellen) {
    for (const feld of ["id", "name", "url", "rolle", "stand", "abgerufen", "rhythmus", "hoechstalterMonate"])
      if (!q[feld]) fehler.push(`Quelle ${q.id}: ${feld} fehlt`);
    if (!["Hauptdaten", "Ergänzung"].includes(q.rolle)) fehler.push(`Quelle ${q.id}: Rolle muss Hauptdaten oder Ergänzung sein`);
    if (!/^https:\/\//.test(q.url)) fehler.push(`Quelle ${q.id}: Adresse muss mit https:// beginnen`);
    if (!q.lizenz?.name || !q.lizenz.url) fehler.push(`Quelle ${q.id}: Lizenz mit Namen und Link fehlt`);
    // Ohne freie Lizenz nur mit Fabians Entscheidung für genau diese Quelle.
    if (q.lizenz?.freigabe?.von && q.lizenz.freigabe.am) hinweise.push(`Quelle ${q.id}: Lizenz ungeklärt, von ${q.lizenz.freigabe.von} am ${q.lizenz.freigabe.am} freigegeben`);
    else if (q.lizenz?.status !== "frei") vorOnline.push(`Quelle ${q.id}: Lizenz ist nicht als frei geklärt (${q.lizenz?.status ?? "ohne Angabe"})`);
    if (Number.isNaN(alterMonate(q.stand, heute))) fehler.push(`Quelle ${q.id}: Stand „${q.stand}“ ist kein Datum`);
    else if (zuAlt(q, heute)) (q.rolle === "Hauptdaten" ? fehler : hinweise).push(`Quelle ${q.id}: Stand ${q.stand} ist älter als ${q.hoechstalterMonate} Monate`);
    if (q.rolle === "Hauptdaten" && q.hoechstalterMonate > HOECHSTENS) fehler.push(`Quelle ${q.id}: Hauptdaten dürfen höchstens ${HOECHSTENS} Monate alt sein`);
  }

  const ids = new Set(quellen.map(q => q.id));
  if (ids.size !== quellen.length) fehler.push("quellen.json: eine Kennung kommt doppelt vor");
  for (const [name, w] of Object.entries(werte.werte)) {
    if (!w.quellen?.length) fehler.push(`Wert ${name}: keine Quelle`);
    for (const id of w.quellen ?? []) if (!ids.has(id)) fehler.push(`Wert ${name}: Quelle ${id} gibt es nicht`);
  }
  if (Object.keys(werte.werte).length && ueberfaellig(werte.pruefenBis, heute)) fehler.push(`werte.json: Prüftermin ${werte.pruefenBis} ist verstrichen`);

  if (!(projekt.freigabe?.von && projekt.freigabe?.am)) vorOnline.push("projekt.json: Fabians Freigabe zur Veröffentlichung fehlt");
  return { fehler, hinweise };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stufe = process.argv[2] ?? "entwurf";
  if (!["entwurf", "veroeffentlichen"].includes(stufe)) throw new Error(`Unbekannte Stufe: ${stufe}`);
  const { fehler, hinweise } = pruefe(fileURLToPath(new URL("..", import.meta.url)), stufe);
  for (const h of hinweise) console.log(`Hinweis  ${h}`);
  for (const f of fehler) console.error(`Offen    ${f}`);
  console.log(fehler.length ? `\n${fehler.length} Punkte offen (${stufe}).` : `\nBereit (${stufe}).`);
  process.exitCode = fehler.length ? 1 : 0;
}
