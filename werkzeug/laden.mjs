// Lädt alle automatischen Quellen nach docs/daten/. Läuft täglich in GitHub Actions.
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { hole, speichere } from "./holen.mjs";

const ordner = fileURLToPath(new URL("../docs/daten/", import.meta.url));
const cache = fileURLToPath(new URL("../.cache/", import.meta.url));
const API = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/";
const MONATE = Array.from({ length: 12 }, (_, i) => `M${String(i + 1).padStart(2, "0")}`);
const labels = {};

// JSON-stat zu flachen Zeilen. Fehlende Werte bleiben weg und werden nie zu null.
export function zeilen(d, dimensionen) {
  if (!d.value || d.id?.join() !== dimensionen.join()) throw new Error(`Aufbau geändert: ${d.id ?? JSON.stringify(d.error)}`);
  const codes = d.id.map(i => Object.entries(d.dimension[i].category.index).sort((a, b) => a[1] - b[1]).map(e => e[0]));
  return Object.entries(d.value).map(([nr, wert]) => {
    const zeile = { wert };
    let rest = Number(nr);
    for (let i = d.id.length - 1; i >= 0; i--) {
      zeile[d.id[i]] = codes[i][rest % d.size[i]];
      rest = Math.floor(rest / d.size[i]);
    }
    return zeile;
  });
}

// Jüngstes Jahr, das für mindestens 95 Prozent der Gebiete des bestbesetzten Jahres vorliegt.
export function vollesJahr(liste) {
  const jahre = {};
  for (const z of liste) (jahre[z.time.slice(0, 4)] ??= new Set()).add(z.geo);
  const meiste = Math.max(...Object.values(jahre).map(m => m.size));
  return Object.keys(jahre).filter(j => jahre[j].size >= meiste * 0.95).sort().at(-1);
}

async function eurostat(datensatz, filter, dimensionen) {
  const d = await (await hole(`${API}${datensatz}?format=JSON&lang=DE&${filter}`)).json();
  Object.assign(labels, d.dimension?.geo.category.label);
  return zeilen(d, dimensionen);
}
const ab = new Date().getFullYear() - 3;
const nachGebiet = (a, b) => (a.g < b.g ? -1 : 1);

export function jahreswerte(liste, laenge) {
  const passend = liste.filter(z => laenge.includes(z.geo.length));
  const jahr = vollesJahr(passend), vor = String(jahr - 1), gebiete = {};
  for (const z of passend) if (z.time === jahr || z.time === vor) (gebiete[z.geo] ??= { g: z.geo })[z.time === jahr ? "n" : "v"] = z.wert;
  return { stand: jahr, eintraege: Object.values(gebiete).filter(e => e.n !== undefined).sort(nachGebiet) };
}

// Jüngster Wert je Gebiet. Flächen ändern sich kaum, aber nicht jedes Jahr nennt jedes Gebiet.
export function juengste(liste, laenge) {
  const gebiete = {};
  for (const z of liste) if (z.geo.length === laenge && !(gebiete[z.geo]?.time >= z.time)) gebiete[z.geo] = z;
  return { stand: Object.values(gebiete).map(z => z.time).sort().at(-1), eintraege: Object.values(gebiete).map(z => ({ g: z.geo, n: z.wert })).sort(nachGebiet) };
}

export function monatswerte(liste) {
  const passend = liste.filter(z => z.geo.length === 4 && z.month !== "TOTAL"), jahr = vollesJahr(passend), gebiete = {};
  for (const z of passend) if (z.time === jahr) (gebiete[z.geo] ??= Array(12).fill(null))[MONATE.indexOf(z.month)] = z.wert;
  return { stand: jahr, eintraege: Object.entries(gebiete).filter(([, n]) => !n.includes(null)).map(([g, n]) => ({ g, n })).sort(nachGebiet) };
}

// Wärmewert je Monat: Kühlgradtage minus Heizgradtage je Tag, Mittel der letzten fünf vollen Jahre.
export function waermewerte(liste) {
  const monate = [...new Set(liste.map(z => z.time))].sort(), letztes = Number(monate.at(-1).slice(0, 4)) - (monate.at(-1).endsWith("-12") ? 0 : 1);
  const summe = {}, anzahl = {};
  for (const z of liste) {
    const [j, m] = z.time.split("-").map(Number);
    if (j > letztes || j <= letztes - 5 || ![4, 5].includes(z.geo.length)) continue;
    const s = `${z.geo} ${m - 1}`, tage = new Date(Date.UTC(j, m, 0)).getUTCDate();
    summe[s] = (summe[s] ?? 0) + (z.indic_nrg === "CDD" ? 1 : -1) * z.wert / tage;
    anzahl[s] = (anzahl[s] ?? 0) + 1;
  }
  const gebiete = {};
  for (const s in summe) if (anzahl[s] === 10) { const [g, m] = s.split(" "); (gebiete[g] ??= Array(12).fill(null))[m] = Math.round(summe[s] / 5 * 10) / 10; }
  return { stand: `${letztes}-12`, eintraege: Object.entries(gebiete).filter(([, w]) => !w.includes(null)).map(([g, w]) => ({ g, w })).sort(nachGebiet) };
}

const QUELLEN = [
  async () => ({ quelle: "naechte-monat", datei: "naechte-monat.json", ...monatswerte(await eurostat("tour_occ_nin2m", `c_resid=TOTAL&unit=NR&nace_r2=I551-I553&sinceTimePeriod=${ab}`, ["freq", "c_resid", "nace_r2", "month", "unit", "geo", "time"])) }),
  async () => ({ quelle: "naechte-jahr", datei: "naechte-jahr.json", ...jahreswerte(await eurostat("tour_occ_nin3", `c_resid=TOTAL&unit=NR&nace_r2=I551-I553&sinceTimePeriod=${ab}`, ["freq", "c_resid", "unit", "nace_r2", "geo", "time"]), [5]) }),
  async () => ({ quelle: "plattformen", datei: "plattformen.json", ...jahreswerte(await eurostat("tour_ce_oan3", `c_resid=TOTAL&indic_to=NGT_SP&sinceTimePeriod=${ab}`, ["freq", "indic_to", "c_resid", "unit", "geo", "time"]), [5]) }),
  async () => ({ quelle: "einwohner", datei: "einwohner.json", ...jahreswerte(await eurostat("demo_r_pjangrp3", `sex=T&age=TOTAL&sinceTimePeriod=${ab}`, ["freq", "sex", "unit", "age", "geo", "time"]), [2, 4, 5]) }),
  async () => ({ quelle: "flaeche", datei: "flaeche.json", ...juengste(await eurostat("reg_area3", `landuse=TOTAL&unit=KM2&sinceTimePeriod=${ab - 2}`, ["freq", "landuse", "unit", "geo", "time"]), 5) }),
  async () => ({ quelle: "klima", datei: "klima.json", ...waermewerte(await eurostat("nrg_chddr2_m", `sinceTimePeriod=${ab - 4}-01`, ["freq", "unit", "indic_nrg", "geo", "time"])) }),
];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const geladen = await Promise.all(QUELLEN.map(lade => lade()));
  // Übernachtungen und Einwohner müssen zusammenpassen, sonst nichts speichern.
  const [monat, jahr] = geladen;
  if (monat.stand !== jahr.stand) console.log(`Hinweis: Monatswerte ${monat.stand}, Jahreswerte ${jahr.stand}. Die Seite nutzt vorerst beide mit ihrem Stand.`);
  for (const daten of geladen) {
    const neu = await speichere(ordner, daten);
    console.log(`${daten.quelle}: Stand ${daten.stand}, ${daten.eintraege.length} Einträge, ${neu ? "aktualisiert" : "unverändert"}`);
  }
  await mkdir(cache, { recursive: true });
  await writeFile(`${cache}labels.json`, JSON.stringify(labels));
}
