import { standText, ueberfaellig, zuAlt } from "./aktuell.js";
import { alternativen, bessererMonat, grenzen, kreise, ohneAkzente, stufe, suche, verbinde, vollerAls } from "./rechnen.js";

const $ = id => document.getElementById(id);
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const STUFEN = ["Ruhig", "Belebt", "Viel los", "Voll", "Sehr voll"];
const BELIEBT = [["Mallorca", "ES532"], ["Sylt", "DEF07"], ["Rügen", "DE80L"], ["Südtirol", "ITH10"], ["Kreta", "EL43"], ["Istrien", "HR036"]];
// Teil der Karte, in dem es Daten gibt.
const AUSSCHNITT = { x: 6, y: 20, breite: 814, hoehe: 866 };
const SVG = "http://www.w3.org/2000/svg";

const zahl = n => n > 0 && n < 0.05 ? "unter 0,1" : n.toLocaleString("de-DE", { maximumFractionDigits: n < 9.95 ? 1 : 0 });
const ganz = n => Math.round(n).toLocaleString("de-DE");
const element = (name, text, klasse) => {
  const e = document.createElement(name);
  if (text !== undefined) e.textContent = text;
  if (klasse) e.className = klasse;
  return e;
};
const svg = (name, werte) => {
  const e = document.createElementNS(SVG, name);
  for (const [k, w] of Object.entries(werte)) e.setAttribute(k, w);
  return e;
};
async function lade(datei) {
  const antwort = await fetch(`daten/${datei}.json`);
  if (!antwort.ok) throw new Error(`${datei}: HTTP ${antwort.status}`);
  return antwort.json();
}

let daten, regeln, grenze, laender, verzeichnis, jahr, karte;
// titel: der gesuchte Ort, falls er anders heißt als sein Kreis.
const zustand = { g: "ES532", titel: "", monat: 7, nah: false, raum: "" };
const land = e => laender[e.g.slice(0, 2)];
const farbe = wert => `f${stufe(wert, grenze)}`;

function waehle(g, titel = "") {
  if (!daten.has(g)) return;
  Object.assign(zustand, { g, titel });
  zeige();
}

/* Ergebnis und Monate */
function zeigeErgebnis(ort) {
  const { monat, titel } = zustand, wert = ort.gaeste[monat], s = stufe(wert, grenze);
  const andererName = titel && titel !== ort.name && !ort.name.startsWith(`${titel} (`);
  $("name").textContent = titel || ort.name;
  $("gebiet").textContent = andererName ? `Werte für ${ort.name}, ${land(ort)}` : ort.name === land(ort) ? "Ganzes Land" : land(ort);
  $("wert").textContent = zahl(wert);
  $("stufe").textContent = STUFEN[s];
  $("stufe").className = `stufe f${s}`;
  $("erklaerung").textContent = `Übernachtungsgäste kommen im ${MONATE[monat]} an einem durchschnittlichen Tag auf 100 Einwohner.${wert > 100 ? " Das sind mehr Gäste als Einheimische." : ""}`;
  const anteil = vollerAls(daten, wert, monat);
  $("rang").textContent = anteil >= 50 ? `Voller als ${anteil} Prozent der Kreise und Regionen Europas. Deutschland insgesamt: ${zahl(deutschland()[monat])}.` : `Leerer als ${100 - anteil} Prozent der Kreise und Regionen Europas. Deutschland insgesamt: ${zahl(deutschland()[monat])}.`;

  const hoechster = Math.max(...ort.gaeste);
  $("balken").replaceChildren(...ort.gaeste.map((g, i) => {
    const feld = element("label"), knopf = element("input"), balken = element("i", undefined, farbe(g));
    Object.assign(knopf, { type: "radio", name: "monat", value: i, checked: i === monat });
    knopf.setAttribute("aria-label", `${MONATE[i]}: ${zahl(g)} Gäste je 100 Einwohner`);
    balken.style.height = `${g / hoechster * 72}%`;
    feld.append(knopf, element("span", g < 9.95 ? zahl(g) : ganz(g), "zahl"), balken, element("span", MONATE[i].slice(0, 3)));
    for (const kind of [...feld.children].slice(1)) kind.setAttribute("aria-hidden", "true");
    return feld;
  }));

  const saetze = [`Daten für ${jahr}.`];
  if (ort.geschaetzt) saetze.push("Monatswerte geschätzt aus dem Jahreswert und dem Verlauf der größeren Region.");
  if (ort.vorjahr) {
    const w = (ort.naechte / ort.vorjahr - 1) * 100;
    saetze.push(Math.abs(w) < 0.5 ? "Kaum verändert gegenüber dem Vorjahr." : `${zahl(Math.abs(w))} Prozent ${w > 0 ? "mehr" : "weniger"} Übernachtungen als im Vorjahr.`);
  }
  if (ort.plattform) saetze.push(`Online-Plattformen meldeten hier ${zahl(ort.plattform / ort.einwohner)} Übernachtungen je Einwohner im Jahr, die amtliche Statistik ${zahl(ort.naechte / ort.einwohner)}. Beides überschneidet sich.`);
  $("schaetzung").textContent = saetze.join(" ");
}

let mittelDE;
function deutschland() {
  if (mittelDE) return mittelDE;
  const alle = kreise(daten).filter(e => e.g.startsWith("DE")), einwohner = alle.reduce((s, e) => s + e.einwohner, 0);
  return mittelDE = MONATE.map((_, i) => alle.reduce((s, e) => s + e.gaeste[i] * e.einwohner, 0) / einwohner);
}

/* Karte */
function baueKarte(form) {
  const flaeche = $("karte"), punkte = new Map();
  flaeche.append(svg("path", { d: form.land, class: "land" }), svg("rect", { x: 14, y: 808, width: 172, height: 74, rx: 8, class: "kasten" }));
  const text = svg("text", { x: 20, y: 802, "font-size": 15 });
  text.textContent = "Kanaren, Madeira, Azoren";
  flaeche.append(text);
  const gruppe = svg("g", {});
  for (const e of kreise(daten)) if (e.x !== undefined) {
    const p = svg("circle", { cx: e.x, cy: e.y, r: 4 });
    p.dataset.g = e.g;
    punkte.set(e.g, p);
    gruppe.append(p);
  }
  const ringe = svg("g", {});
  flaeche.append(gruppe, ringe);
  // Der nächste Punkt zählt, damit auch dichte Gebiete mit dem Finger bedienbar sind.
  const naechster = ereignis => {
    const m = flaeche.getScreenCTM();
    if (!m) return null;
    const x = (ereignis.clientX - m.e) / m.a, y = (ereignis.clientY - m.f) / m.d;
    let bester = null, weite = 22 / m.a;
    for (const [g] of punkte) {
      const e = daten.get(g), d = Math.hypot(e.x - x, e.y - y);
      if (d < weite) [bester, weite] = [e, d];
    }
    return bester;
  };
  flaeche.addEventListener("click", ereignis => { const e = naechster(ereignis); if (e) waehle(e.g); });
  flaeche.addEventListener("pointermove", ereignis => {
    const e = ereignis.pointerType === "mouse" && naechster(ereignis);
    $("tipp").hidden = !e;
    if (!e) return;
    const m = flaeche.getScreenCTM(), rand = flaeche.parentElement.getBoundingClientRect();
    $("tipp").textContent = `${e.name}: ${zahl(e.gaeste[zustand.monat])}`;
    $("tipp").style.left = `${Math.min(Math.max(e.x * m.a + m.e - rand.left, 90), rand.width - 90)}px`;
    $("tipp").style.top = `${e.y * m.d + m.f - rand.top}px`;
  });
  flaeche.addEventListener("pointerleave", () => { $("tipp").hidden = true; });
  return { flaeche, punkte, gruppe, ringe };
}

function zeigeKarte(ort) {
  const { monat, nah } = zustand;
  $("kartentitel").textContent = `Europa im ${MONATE[monat]}`;
  const eigene = [...karte.punkte.keys()].filter(g => g.startsWith(ort.g)).map(g => daten.get(g));
  const mitte = eigene.length ? [eigene.reduce((s, e) => s + e.x, 0) / eigene.length, eigene.reduce((s, e) => s + e.y, 0) / eigene.length] : null;
  const breite = nah && mitte ? 230 : AUSSCHNITT.breite, hoehe = breite * AUSSCHNITT.hoehe / AUSSCHNITT.breite;
  const [x, y] = nah && mitte ? [mitte[0] - breite / 2, mitte[1] - hoehe / 2] : [AUSSCHNITT.x, AUSSCHNITT.y];
  karte.flaeche.setAttribute("viewBox", `${x} ${y} ${breite} ${hoehe}`);
  const radius = nah && mitte ? 2.6 : 4;
  // Volle Gebiete zuletzt zeichnen, damit sie oben liegen.
  const reihe = [...karte.punkte].sort((a, b) => daten.get(a[0]).gaeste[monat] - daten.get(b[0]).gaeste[monat]);
  for (const [g, p] of reihe) {
    p.setAttribute("class", farbe(daten.get(g).gaeste[monat]));
    p.setAttribute("r", radius);
  }
  karte.gruppe.append(...reihe.map(r => r[1]));
  karte.ringe.replaceChildren(...eigene.map(e => svg("circle", { cx: e.x, cy: e.y, r: radius * 2.2, class: "ring", "stroke-width": radius * 0.7 })));
}

/* Vorschläge */
function zeile(e, unter, wert) {
  const punkt = element("li"), knopf = element("button"), rechts = element("strong", zahl(wert));
  knopf.type = "button";
  rechts.append(element("span", undefined, `punkt ${farbe(wert)}`));
  knopf.append(element("b", e.name), element("small", unter), rechts);
  knopf.addEventListener("click", () => { waehle(e.g); $("name").scrollIntoView({ block: "center" }); });
  punkt.append(knopf);
  return punkt;
}

function zeigeVorschlaege(ort) {
  const { monat } = zustand, wert = ort.gaeste[monat], b = bessererMonat(ort, monat, regeln), ziel = $("monatstipp");
  if (b) {
    const weniger = Math.round((1 - b.gaeste / wert) * 100), tausch = element("div", undefined, "tausch");
    for (const [name, w, klasse] of [[MONATE[monat], wert, ""], [MONATE[b.monat], b.gaeste, "gut"]]) {
      const kasten = element("div", undefined, klasse);
      kasten.append(name, element("b", zahl(w)));
      tausch.append(kasten);
    }
    const knopf = element("button", `${MONATE[b.monat]} ansehen`, "knopf");
    knopf.type = "button";
    knopf.addEventListener("click", () => { zustand.monat = b.monat; zeige(); });
    ziel.replaceChildren(element("p", `Im ${MONATE[b.monat]} sind ${weniger} Prozent weniger Gäste da, ${b.kuehler ? "es ist aber spürbar kühler. Ähnlich warm und deutlich leerer ist kein Monat" : "bei ähnlicher Wärme"}.`), tausch, knopf);
  } else {
    const ruhigster = ort.gaeste.indexOf(Math.min(...ort.gaeste));
    const grund = !ort.waerme ? "Für dieses Ziel fehlen Klimadaten, deshalb vergleichen wir die Monate nicht."
      : monat < 3 || monat > 9 ? "Im Winter entscheidet oft der Schnee. Dazu haben wir keine Daten und schlagen deshalb keinen anderen Monat vor."
        : `Kein ähnlich warmer Monat ist hier deutlich leerer als der ${MONATE[monat]}.`;
    ziel.replaceChildren(element("p", grund), element("p", ruhigster === monat ? `Der ${MONATE[monat]} ist hier der ruhigste Monat.` : `Am ruhigsten ist es im ${MONATE[ruhigster]} mit ${zahl(ort.gaeste[ruhigster])} Gästen je 100 Einwohner.`, "grau leer"));
  }

  const liste = alternativen(daten, ort, monat, { ...regeln, anzahl: 3 });
  const lage = ort.stadt ? "Städte" : ort.g.length === 4 ? "Gegenden" : ort.meer ? "Gegenden am Meer" : "Gegenden im Binnenland";
  $("wotext").textContent = !liste.length ? `Im Umkreis von ${regeln.umkreis} Kilometern haben wir nichts Vergleichbares gefunden, das nur halb so voll ist.`
    : ort.waerme ? `${lage} mit ähnlichem Klima und höchstens halb so vielen Gästen je Einwohner im ${MONATE[monat]}.`
      : `Aus derselben Inselgruppe, mit höchstens halb so vielen Gästen je Einwohner im ${MONATE[monat]}.`;
  $("alternativen").replaceChildren(...liste.map(e => zeile(e, `${land(e)}, rund ${ganz(Math.max(1, Math.round(e.km / 10)) * 10)} km entfernt`, e.gaeste[monat])));
}

function zeigeRangliste() {
  const { monat, raum } = zustand, alle = kreise(daten).filter(e => e.g.startsWith(raum)).sort((a, b) => b.gaeste[monat] - a.gaeste[monat]);
  const mehr = alle.filter(e => e.gaeste[monat] > 100).length;
  $("ranglistentitel").textContent = `Hier ist es im ${MONATE[monat]} am vollsten`;
  $("auffaellig").textContent = mehr > 1 ? `In ${["zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"][mehr - 2] ?? mehr} Gebieten übernachten mehr Gäste, als dort Menschen leben.` : mehr ? `In einem Gebiet übernachten mehr Gäste, als dort Menschen leben.` : "Gäste je 100 Einwohner an einem durchschnittlichen Tag.";
  $("rangliste").replaceChildren(...alle.slice(0, 10).map((e, i) => zeile(e, `Platz ${i + 1}, ${land(e)}`, e.gaeste[monat])));
}

function zeige() {
  const ort = daten.get(zustand.g), fokus = document.activeElement?.name === "monat";
  zeigeErgebnis(ort);
  zeigeKarte(ort);
  zeigeVorschlaege(ort);
  zeigeRangliste();
  for (const k of $("beliebt").children) k.setAttribute("aria-pressed", String(k.dataset.g === zustand.g && k.textContent === ($("name").textContent)));
  if (fokus) $("balken").querySelector("input:checked").focus();
  history.replaceState(null, "", `#${zustand.g}-${zustand.monat + 1}`);
}

/* Suche */
function baueSuche({ bekannt, orte }) {
  const liste = [];
  const eintrag = (n, g, art) => liste.push({ n, g, art, s: ohneAkzente(n), dichte: daten.has(g) ? daten.get(g).naechte / daten.get(g).einwohner : 0 });
  for (const { n, g } of bekannt) for (const c of g) eintrag(n, c, 0);
  for (const e of daten.values()) eintrag(e.name, e.g, 1);
  for (const [g, namen] of Object.entries(orte)) for (const n of namen) eintrag(n, g, 2);
  return liste.filter(e => daten.has(e.g));
}

function richteSucheEin() {
  const feld = $("ort"), kasten = $("vorschlaege");
  let treffer = [], aktiv = -1;
  const schliesse = () => { kasten.hidden = true; feld.setAttribute("aria-expanded", "false"); feld.removeAttribute("aria-activedescendant"); aktiv = -1; };
  const nimm = e => { feld.value = ""; $("suchhinweis").textContent = ""; schliesse(); waehle(e.g, e.n); feld.blur(); };
  const markiere = nr => {
    aktiv = nr;
    [...kasten.children].forEach((k, i) => k.setAttribute("aria-selected", String(i === nr)));
    feld.setAttribute("aria-activedescendant", `v${nr}`);
  };
  feld.addEventListener("input", () => {
    treffer = suche(verzeichnis, feld.value);
    kasten.replaceChildren(...treffer.map((e, i) => {
      const punkt = element("li", e.n), ziel = daten.get(e.g);
      punkt.id = `v${i}`;
      punkt.setAttribute("role", "option");
      punkt.setAttribute("aria-selected", "false");
      punkt.append(element("small", ziel.name === e.n ? land(ziel) : `${ziel.name}, ${land(ziel)}`));
      punkt.addEventListener("pointerdown", ereignis => ereignis.preventDefault());
      punkt.addEventListener("click", () => nimm(e));
      return punkt;
    }));
    kasten.hidden = !treffer.length;
    feld.setAttribute("aria-expanded", String(treffer.length > 0));
    if (treffer.length) markiere(0);
    $("suchhinweis").textContent = feld.value.trim().length > 1 && !treffer.length ? "Diesen Ort kennen wir nicht. Versuchen Sie die Insel, die Region oder die nächste größere Stadt." : "";
  });
  feld.addEventListener("keydown", e => {
    if (kasten.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); markiere((aktiv + (e.key === "ArrowDown" ? 1 : treffer.length - 1)) % treffer.length); }
    if (e.key === "Escape") schliesse();
  });
  feld.addEventListener("blur", schliesse);
  $("form").addEventListener("submit", e => { e.preventDefault(); if (!kasten.hidden) nimm(treffer[Math.max(0, aktiv)]); });
}

function zeigeTexte(quellen, werte) {
  $("quellen").replaceChildren(...quellen.map(q => {
    const punkt = element("li"), link = Object.assign(element("a", q.name), { href: q.url, rel: "noopener" }), lizenz = Object.assign(element("a", q.lizenz.name), { href: q.lizenz.url, rel: "noopener" });
    punkt.append(link, `. Stand ${standText(q.stand)}, abgerufen am ${standText(q.abgerufen)}. Lizenz: `, lizenz, ".");
    return punkt;
  }));
  $("warnung").hidden = !(quellen.some(q => q.rolle === "Hauptdaten" && zuAlt(q)) || ueberfaellig(werte.pruefenBis));
  const w = regeln, p = w.stufen.map(a => zahl(a * 100));
  $("legende").replaceChildren(...STUFEN.map((s, i) => {
    const punkt = element("li");
    punkt.append(element("span", undefined, `punkt f${i}`), i ? `${s} ab ${zahl(grenze[i - 1])}` : s);
    return punkt;
  }));
  $("stufentext").textContent = `Die Stufen vergleichen alle ${ganz(kreise(daten).length)} Gebiete und alle zwölf Monate miteinander. Belebt beginnt über ${p[0]} Prozent aller Werte, viel los über ${p[1]}, voll über ${p[2]} und sehr voll über ${p[3]} Prozent. Sie sagen nichts darüber, ob ein Ort Gäste gut verkraftet.`;
  $("vorschlagstext").textContent = `Ähnliches Klima heißt: Heiz- und Kühlgradtage weichen im Mittel um höchstens ${zahl(w.waermeOrt)} Grad je Tag ab, zwischen zwei Monaten um höchstens ${zahl(w.waermeMonat)}. Das ist ein grobes Maß für die Wärme, keine Wettervorhersage. Wir schlagen nur Gegenden mit mindestens ${zahl(w.mindestNaechte)} Übernachtungen je Einwohner im Jahr vor, höchstens ${ganz(w.umkreis)} Kilometer entfernt und nach Entfernung sortiert. Ob ein Ort zu Ihnen passt, etwa mit Strand oder Bergen, prüfen Sie bitte selbst.`;
}

try {
  const [gebiete, monat, jahreswerte, einwohner, klima, plattformen, orte, form, quellen, werte] = await Promise.all(
    ["gebiete", "naechte-monat", "naechte-jahr", "einwohner", "klima", "plattformen", "orte", "karte", "quellen", "werte"].map(lade));
  jahr = quellen.find(q => q.id === "naechte-jahr").stand;
  regeln = Object.fromEntries(Object.entries(werte.werte).map(([name, w]) => [name, w.wert]));
  daten = verbinde({ gebiete, monat, jahr: jahreswerte, einwohner, klima, plattformen, monatsjahr: Number(quellen.find(q => q.id === "naechte-monat").stand) });
  grenze = grenzen(daten, regeln.stufen);
  laender = orte.laender;
  verzeichnis = baueSuche(orte);
  karte = baueKarte(form);
  zeigeTexte(quellen, werte);
  richteSucheEin();
  $("beliebt").replaceChildren(...BELIEBT.map(([n, g]) => {
    const k = element("button", n);
    k.type = "button";
    k.dataset.g = g;
    k.addEventListener("click", () => waehle(g, n));
    return k;
  }));
  $("monate").addEventListener("change", e => { zustand.monat = Number(e.target.value); zeige(); });
  for (const r of document.getElementsByName("ausschnitt")) r.addEventListener("change", () => { zustand.nah = r.value === "nah"; zeigeKarte(daten.get(zustand.g)); });
  for (const r of document.getElementsByName("raum")) r.addEventListener("change", () => { zustand.raum = r.value; zeigeRangliste(); });
  const ausAdresse = () => {
    const [, g, m] = /^#([A-Z]{2}\w{2,3})-(\d{1,2})$/.exec(location.hash) ?? [];
    if (daten.has(g)) zustand.g = g;
    if (m >= 1 && m <= 12) zustand.monat = m - 1;
  };
  ausAdresse();
  addEventListener("hashchange", () => { ausAdresse(); zustand.titel = ""; zeige(); });
  zeige();
  // Wer schon beim Laden getippt hat, bekommt jetzt seine Treffer.
  if ($("ort").value && document.activeElement === $("ort")) $("ort").dispatchEvent(new Event("input"));
} catch (fehler) {
  console.error(fehler);
  $("erklaerung").textContent = "Die Daten konnten nicht geladen werden. Bitte laden Sie die Seite neu.";
}

// In einem iframe meldet die Seite nur ihre Höhe.
if (parent !== window) {
  new ResizeObserver(() => parent.postMessage({ typ: "urlaubsort:hoehe", hoehe: document.body.scrollHeight }, "*")).observe(document.body);
}
