import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Allgemeine Prüfungen, gelten für jede Themenseite.
for (const farbe of ["light", "dark"]) {
  test(`ist barrierefrei und zeigt keine Fehler (${farbe})`, async ({ page }) => {
    const fehler = [];
    page.on("console", m => m.type() === "error" && fehler.push(m.text()));
    page.on("pageerror", e => fehler.push(e.message));
    await page.emulateMedia({ colorScheme: farbe, reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("#quellen li").first()).toBeAttached();
    for (const auf of await page.locator("details > summary").all()) await auf.click();
    // Vor axe prüfen: Testwerkzeuge fügen eigene Stile ein, die die Inhaltsrichtlinie in WebKit meldet.
    expect(fehler).toEqual([]);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(" | ")}`)).toEqual([]);
  });

  test(`legt ein Bild ab (${farbe})`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: farbe, reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("#quellen li").first()).toBeAttached();
    await page.screenshot({ path: `bilder/${info.project.name}-${farbe}.png`, fullPage: true });
  });
}

test("passt auf 320 Pixel Breite", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await expect(page.locator("#quellen li").first()).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("sendet nichts nach außen", async ({ page }) => {
  const fremd = [];
  page.on("request", r => new URL(r.url()).origin !== "http://localhost:8123" && fremd.push(r.url()));
  await page.goto("/");
  await expect(page.locator("#quellen li").first()).toBeAttached();
  expect(fremd).toEqual([]);
});

// Vom Suchfeld bis zum Ergebnis, nur mit der Tastatur.
test("findet einen Ort und zeigt seine Werte", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#name")).toHaveText("Mallorca");
  await page.getByRole("combobox", { name: "Urlaubsort" }).fill("westerl");
  await expect(page.getByRole("option").first()).toContainText("Nordfriesland");
  await page.keyboard.press("Enter");
  await expect(page.locator("#name")).toHaveText("Westerland");
  await expect(page.locator("#gebiet")).toContainText("Nordfriesland");
  await expect(page.locator("#wert")).toHaveText(/^\d+(,\d)?$/);
  await expect(page).toHaveURL(/#DEF07-8$/);
});

test("wechselt den Monat, die Karte und die Rangliste", async ({ page }) => {
  await page.goto("/#ITH10-8");
  await expect(page.locator("#name")).toHaveText("Südtirol");
  const august = await page.locator("#wert").textContent();
  await page.getByRole("radio", { name: /^November/ }).check();
  await expect(page.locator("#wert")).not.toHaveText(august);
  await expect(page.locator("#kartentitel")).toHaveText("Europa im November");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#kartentitel")).toHaveText("Europa im Oktober");
  await page.getByLabel("Umgebung").check();
  await page.getByRole("radio", { name: "Deutschland" }).check();
  await expect(page.locator("#rangliste li")).toHaveCount(6);
  await expect(page.locator("#rangliste small").first()).toContainText("Deutschland");
});

test("öffnet eine ruhigere Alternative und den besseren Monat", async ({ page }) => {
  await page.goto("/#HR036-8");
  const name = await page.locator("#alternativen b").first().textContent();
  await page.locator("#alternativen button").first().click();
  await expect(page.locator("#name")).toHaveText(name);
  await page.goto("/#ITH10-7");
  await page.getByRole("button", { name: "Juni ansehen" }).click();
  await expect(page.locator("#kartentitel")).toHaveText("Europa im Juni");
});

test("sagt, wenn ein Ort unbekannt ist", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Urlaubsort" }).fill("xyzxyz");
  await expect(page.locator("#suchhinweis")).toContainText("kennen wir nicht");
});

test("zeigt Treffer, wenn schon vor dem Laden der Daten getippt wurde", async ({ page }) => {
  let weiter;
  const warten = new Promise(r => { weiter = r; });
  await page.route("**/daten/orte.json", async route => { await warten; await route.continue(); });
  await page.goto("/");
  await page.getByRole("combobox", { name: "Urlaubsort" }).fill("westerl");
  weiter();
  await expect(page.getByRole("option").first()).toContainText("Nordfriesland");
});

test("zeigt Ferien und den Vergleich mit zu Hause, speichert den Wohnort nur auf Wunsch", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Ihr Wohnort in Deutschland").fill("frankfurt am");
  await page.keyboard.press("Enter");
  await expect(page.locator("#zuhause")).toContainText("Frankfurt am Main");
  await expect(page.locator("#ferientext")).toContainText("Hessen");
  await expect(page).not.toHaveURL(/DE712/);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await page.getByLabel("Wohnort auf diesem Gerät merken").check();
  await page.reload();
  await expect(page.locator("#zuhause")).toContainText("Frankfurt am Main");
  await page.getByLabel("Wohnort auf diesem Gerät merken").uncheck();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("merkt Ziele, vergleicht sie und nimmt sie in den Link auf", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Merken" }).click();
  await page.getByRole("button", { name: "Kreta" }).click();
  await expect(page.locator("#vergleichsliste li")).toHaveCount(2);
  await expect(page).toHaveURL(/#EL43-8\+ES532$/);
  await page.reload();
  await expect(page.locator("#vergleichsliste li")).toHaveCount(2);
  await page.getByRole("button", { name: "Mallorca entfernen" }).click();
  await expect(page.locator("#vergleich")).toBeHidden();
});

test("findet Ziele nach Lage und Klima", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#funde li").first()).toBeVisible();
  await page.getByLabel("Klima").selectOption("warm");
  await page.getByLabel("Reisemonat").selectOption("Juli");
  await expect(page.locator("#funde li").first()).toBeVisible();
  await expect(page).toHaveURL(/-7$/);
  await page.getByLabel("Reisemonat").selectOption("Januar");
  await expect(page.locator("#findtext")).toContainText("Dazu passt nichts");
});

test("zeigt Ziele außerhalb Europas", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Urlaubsort" }).fill("bodrum");
  await page.keyboard.press("Enter");
  await expect(page.locator("#name")).toHaveText("Bodrum");
  await expect(page.locator("#gebiet")).toContainText("Türkei");
  await expect(page.locator("#kartenhinweis")).toBeVisible();
  await expect(page.locator("#wo")).toHaveText("Weitere Fernziele");
  await page.getByRole("button", { name: /Kauai/ }).or(page.locator("#alternativen button")).first().click();
  await expect(page.locator("#alternativen li")).toHaveCount(5);
  await page.goto("/#USMAU-12");
  await expect(page.locator("#gebiet")).toContainText("Hawaii, USA");
  await expect(page.locator("#monatstipp")).toContainText("Grad (Kahului)");
  await page.goto("/#AT335-2");
  await expect(page.locator("#monatstipp")).toContainText("Schneelage");
  await page.getByRole("button", { name: "Kreta" }).click();
  await expect(page.locator("#kartenhinweis")).toBeHidden();
  await expect(page.locator("#wo")).toHaveText("Ruhiger in der Nähe");
});
