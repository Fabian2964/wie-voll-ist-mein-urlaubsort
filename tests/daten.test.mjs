import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { alterMonate, standText, ueberfaellig, zuAlt } from "../docs/aktuell.js";
import { hole, speichere } from "../werkzeug/holen.mjs";

const heute = new Date(2026, 11, 22);

test("Alter zählt ab dem Ende des Zeitraums", () => {
  assert.equal(alterMonate("2026-10", heute), 2);
  assert.equal(alterMonate("2025", heute), 12);
  assert.ok(Number.isNaN(alterMonate("Oktober", heute)));
  assert.equal(zuAlt({ stand: "2024-12", hoechstalterMonate: 24 }, heute), false);
  assert.equal(zuAlt({ stand: "2024-11", hoechstalterMonate: 24 }, heute), true);
  assert.equal(zuAlt({ stand: "unklar", hoechstalterMonate: 24 }, heute), true);
  assert.equal(ueberfaellig("2026-12-22", heute), false);
  assert.equal(ueberfaellig("2026-12-21", heute), true);
  assert.equal(standText("2026-10"), "Oktober 2026");
});

async function ordner() {
  const pfad = await mkdtemp(join(tmpdir(), "daten-"));
  await writeFile(join(pfad, "quellen.json"), JSON.stringify([{ id: "a", stand: "2026-09" }]));
  return pfad;
}
const zehn = Array.from({ length: 10 }, (_, i) => i);

test("speichert Neues und führt den Stand nach", async () => {
  const pfad = await ordner(), satz = { quelle: "a", datei: "a.json", stand: "2026-10", eintraege: zehn, heute };
  assert.equal(await speichere(pfad, satz), true);
  assert.equal(await speichere(pfad, satz), false);
  assert.deepEqual(JSON.parse(await readFile(join(pfad, "quellen.json"), "utf8")), [{ id: "a", stand: "2026-10", abgerufen: "2026-12-22" }]);
});

test("behält die alte Fassung bei Einbruch, Rückschritt oder leeren Daten", async () => {
  const pfad = await ordner(), satz = { quelle: "a", datei: "a.json", stand: "2026-10", eintraege: zehn, heute };
  await speichere(pfad, satz);
  await assert.rejects(speichere(pfad, { ...satz, eintraege: zehn.slice(0, 8) }), /nur 8 statt 10/);
  await assert.rejects(speichere(pfad, { ...satz, stand: "2026-09" }), /zurück/);
  await assert.rejects(speichere(pfad, { ...satz, eintraege: [] }), /keine Einträge/);
  await assert.rejects(speichere(pfad, { ...satz, quelle: "b" }), /fehlt in quellen/);
  assert.deepEqual(JSON.parse(await readFile(join(pfad, "a.json"), "utf8")), zehn);
});

test("wiederholt bei Überlastung, nicht bei falscher Adresse", async t => {
  let anfragen = 0;
  const server = createServer((anfrage, antwort) => {
    anfragen++;
    antwort.writeHead(anfrage.url === "/weg" ? 404 : anfragen < 3 ? 429 : 200).end("ok");
  }).listen(0, "127.0.0.1");
  await new Promise(bereit => server.once("listening", bereit));
  t.after(() => server.close());
  const basis = `http://127.0.0.1:${server.address().port}`;
  assert.equal(await (await hole(`${basis}/`, { pause: 1 })).text(), "ok");
  assert.equal(anfragen, 3);
  await assert.rejects(hole(`${basis}/weg`, { pause: 1 }), /404/);
  assert.equal(anfragen, 4);
});
