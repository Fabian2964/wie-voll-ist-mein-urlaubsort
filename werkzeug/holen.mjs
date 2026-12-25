// Bausteine für werkzeug/laden.mjs: abrufen mit Wiederholung, geprüft speichern.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const warte = ms => new Promise(weiter => setTimeout(weiter, ms));

export async function hole(url, { versuche = 4, pause = 2000, ...optionen } = {}) {
  for (let nr = 1; ; nr++) {
    let grund, wartezeit = pause * 2 ** (nr - 1);
    try {
      const antwort = await fetch(url, { signal: AbortSignal.timeout(60_000), ...optionen });
      if (antwort.ok) return antwort;
      grund = `HTTP ${antwort.status}`;
      if (antwort.status !== 429 && antwort.status < 500) nr = versuche;
      const sekunden = Number(antwort.headers.get("retry-after"));
      if (sekunden > 0) wartezeit = Math.min(sekunden, 120) * 1000;
    } catch (fehler) {
      grund = fehler.cause?.code ?? fehler.message;
    }
    if (nr >= versuche) throw new Error(`${url}: ${grund}`);
    await warte(wartezeit);
  }
}

const liesJson = async datei => {
  try {
    return JSON.parse(await readFile(datei, "utf8"));
  } catch (fehler) {
    if (fehler.code === "ENOENT") return null;
    throw fehler;
  }
};
const schreibeJson = (datei, inhalt) => writeFile(datei, JSON.stringify(inhalt, null, 1) + "\n");
// Ein Eintrag je Zeile: kleine Dateien und lesbare Unterschiede in Git.
const schreibeZeilen = (datei, liste) => writeFile(datei, `[\n${liste.map(e => JSON.stringify(e)).join(",\n")}\n]\n`);

// Schreibt docs/daten/<datei> und den neuen Stand in quellen.json. Bricht ab, wenn der Stand
// zurückgeht oder mehr als ein Zehntel der Einträge fehlt.
export async function speichere(ordner, { quelle, datei, stand, eintraege, heute = new Date() }) {
  if (!eintraege.length) throw new Error(`${quelle}: keine Einträge gelesen`);
  const quellen = await liesJson(join(ordner, "quellen.json"));
  const eintrag = quellen?.find(q => q.id === quelle);
  if (!eintrag) throw new Error(`${quelle}: fehlt in quellen.json`);
  const ziel = join(ordner, datei);
  const alt = await liesJson(ziel);
  if (alt) {
    if (stand < eintrag.stand) throw new Error(`${quelle}: Stand ging von ${eintrag.stand} auf ${stand} zurück`);
    if (eintraege.length < alt.length * 0.9) throw new Error(`${quelle}: nur ${eintraege.length} statt ${alt.length} Einträge`);
    if (stand === eintrag.stand && JSON.stringify(alt) === JSON.stringify(eintraege)) return false;
  }
  await mkdir(dirname(ziel), { recursive: true });
  await schreibeZeilen(ziel, eintraege);
  eintrag.stand = stand;
  eintrag.abgerufen = heute.toISOString().slice(0, 10);
  await schreibeJson(join(ordner, "quellen.json"), quellen);
  return true;
}
