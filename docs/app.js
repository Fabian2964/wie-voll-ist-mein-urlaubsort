import { standText, ueberfaellig, zuAlt } from "./aktuell.js";
import { alternativen, bessererMonat, findeZiele, gaesteZwischen, grenzen, grenzenKm2, kommendeFerien, kreise, ohneAkzente, ruhigerNachbar, skisaison, stufe, stufeVon, suche, verbinde, verbindeFern, vollerAls } from "./rechnen.js";

const $ = id => document.getElementById(id);
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const STUFEN = ["Ruhig", "Belebt", "Viel los", "Voll", "Sehr voll"];
const BELIEBT = [["Mallorca", "ES532"], ["Sylt", "DEF07"], ["Rügen", "DE80L"], ["Südtirol", "ITH10"], ["Kreta", "EL43"], ["Istrien", "HR036"], ["Antalya", "TR611"]];
// Teil der Karte, in dem es Daten gibt.
const AUSSCHNITT = { x: 6, y: 20, breite: 814, hoehe: 866 };
const MERKLISTE = 5;
const FERN = {
  tuerkei: "Amtliche Monatswerte für die ganze Provinz.",
  neuseeland: "Amtliche Monatswerte für den ganzen Bezirk.",
  hawaii: "Hawaii zählt alle Besucher, auch in Privatunterkünften. Die Werte liegen deshalb etwas höher als nach europäischer Zählung.",
};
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

let daten, regeln, grenze, grenzeKm2, ferien, laender, verzeichnis, jahr, karte;
// titel: der gesuchte Ort, falls er anders heißt als sein Kreis.
const zustand = { g: "ES532", titel: "", monat: 7, nah: false, raum: "", gemerkt: [], heimat: null };
const land = e => e.land ?? laender[e.g.slice(0, 2)];
const stufeIm = (e, monat) => stufeVon(e, monat, grenze, grenzeKm2);
const farbe = (e, monat) => `f${stufeIm(e, monat)}`;

function waehle(g, titel = "") {
  if (!daten.has(g)) return;
  Object.assign(zustand, { g, titel });
  zeige();
}

/* Ergebnis und Monate */
function zeigeErgebnis(ort) {
  const { monat, titel } = zustand, wert = ort.gaeste[monat], s = stufeIm(ort, monat);
  const andererName = titel && titel !== ort.name && !ort.name.startsWith(`${titel} (`);
  $("name").textContent = titel || ort.name;
  $("gebiet").textContent = andererName ? `Werte für ${ort.name}, ${land(ort)}` : ort.name === land(ort) ? "Ganzes Land" : land(ort);
  $("wert").textContent = zahl(wert);
  $("stufe").textContent = STUFEN[s];
  $("stufe").className = `stufe f${s}`;
  $("erklaerung").textContent = `Übernachtungsgäste kommen im ${MONATE[monat]} an einem durchschnittlichen Tag auf 100 Einwohner.${wert > 100 ? " Das sind mehr Gäste als Einheimische." : ""}`;
  const anteil = vollerAls(daten, wert, monat);
  $("rang").textContent = anteil >= 50 ? `Voller als ${anteil === 100 ? "alle" : `${anteil} Prozent der`} Kreise und Regionen Europas. Deutschland insgesamt: ${zahl(deutschland()[monat])}.` : `Leerer als ${100 - anteil} Prozent der Kreise und Regionen Europas. Deutschland insgesamt: ${zahl(deutschland()[monat])}.`;

  if (ort.stadt && ort.jeKm2 && s > stufe(wert, grenze)) $("rang").textContent = `Je Einwohner wirkt das wenig. In der Großstadt kommen aber ${zahl(ort.jeKm2[monat])} Gäste auf jeden Quadratkilometer. Deshalb gilt sie hier als ${STUFEN[s].toLowerCase()}.`;
  zeigeZuhause(ort);
  const gemerkt = zustand.gemerkt.includes(ort.g);
  $("merken").setAttribute("aria-pressed", String(gemerkt));
  $("merken").textContent = gemerkt ? "Gemerkt" : "Merken";

  const hoechster = Math.max(...ort.gaeste);
  $("balken").replaceChildren(...ort.gaeste.map((g, i) => {
    const feld = element("label"), knopf = element("input"), balken = element("i", undefined, farbe(ort, i));
    Object.assign(knopf, { type: "radio", name: "monat", value: i, checked: i === monat });
    knopf.setAttribute("aria-label", `${MONATE[i]}: ${zahl(g)} Gäste je 100 Einwohner`);
    balken.style.height = `${g / hoechster * 72}%`;
    feld.append(knopf, element("span", g < 9.95 ? zahl(g) : ganz(g), "zahl"), balken, element("span", MONATE[i].slice(0, 3)));
    for (const kind of [...feld.children].slice(1)) kind.setAttribute("aria-hidden", "true");
    return feld;
  }));

  const saetze = [`Daten für ${jahr}.`];
  if (ort.geschaetzt) saetze.push("Monatswerte geschätzt aus dem Jahreswert und dem Verlauf der größeren Region.");
  if (ort.quelle) saetze.push(FERN[ort.quelle]);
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
  $("kartenhinweis").hidden = !ort.fern;
  const eigene = [...karte.punkte.keys()].filter(g => g.startsWith(ort.g)).map(g => daten.get(g));
  const mitte = eigene.length ? [eigene.reduce((s, e) => s + e.x, 0) / eigene.length, eigene.reduce((s, e) => s + e.y, 0) / eigene.length] : null;
  const breite = nah && mitte ? 230 : AUSSCHNITT.breite, hoehe = breite * AUSSCHNITT.hoehe / AUSSCHNITT.breite;
  const [x, y] = nah && mitte ? [mitte[0] - breite / 2, mitte[1] - hoehe / 2] : [AUSSCHNITT.x, AUSSCHNITT.y];
  karte.flaeche.setAttribute("viewBox", `${x} ${y} ${breite} ${hoehe}`);
  const radius = nah && mitte ? 2.6 : 4;
  // Volle Gebiete zuletzt zeichnen, damit sie oben liegen.
  const reihe = [...karte.punkte].sort((a, b) => daten.get(a[0]).gaeste[monat] - daten.get(b[0]).gaeste[monat]);
  for (const [g, p] of reihe) {
    p.setAttribute("class", farbe(daten.get(g), monat));
    p.setAttribute("r", radius);
  }
  karte.gruppe.append(...reihe.map(r => r[1]));
  karte.ringe.replaceChildren(...eigene.map(e => svg("circle", { cx: e.x, cy: e.y, r: radius * 2.2, class: "ring", "stroke-width": radius * 0.7 })));
}

/* Vorschläge */
function zeile(e, unter) {
  const wert = e.gaeste[zustand.monat];
  const punkt = element("li"), knopf = element("button"), rechts = element("strong", zahl(wert));
  knopf.type = "button";
  rechts.append(element("span", undefined, `punkt ${farbe(e, zustand.monat)}`));
  knopf.append(element("b", e.name), element("small", unter), rechts);
  knopf.addEventListener("click", () => { waehle(e.g); $("name").scrollIntoView({ block: "center" }); });
  punkt.append(knopf);
  return punkt;
}

const wetter = (ort, jetzt, dann) => ort.hoechst ? `Tagsüber sind es dort im Mittel ${ganz(ort.hoechst[dann])} statt ${ganz(ort.hoechst[jetzt])} Grad (${ort.messort}).`
  : ort.waerme ? (ort.meer || ort.stadt ? "" : "Wer Ski fahren will, prüft bitte vorher die Schneelage.") : "Klimadaten fehlen uns hier, bitte prüfen Sie das Wetter.";

function zeigeVorschlaege(ort) {
  const { monat } = zustand, wert = ort.gaeste[monat], nachbar = !ort.waerme || skisaison(monat), b = nachbar ? ruhigerNachbar(ort, monat, regeln) : bessererMonat(ort, monat, regeln), ziel = $("monatstipp");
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
    ziel.replaceChildren(element("p", nachbar ? `Der ruhigste Monat rund um den ${MONATE[monat]} ist der ${MONATE[b.monat]}, mit ${weniger} Prozent weniger Gästen. ${wetter(ort, monat, b.monat)}` : `Im ${MONATE[b.monat]} sind ${weniger} Prozent weniger Gäste da, ${b.kuehler ? "es ist aber spürbar kühler. Ähnlich warm und deutlich leerer ist kein Monat" : "bei ähnlicher Wärme"}.`), tausch, knopf);
  } else {
    const ruhigster = ort.gaeste.indexOf(Math.min(...ort.gaeste));
    const grund = nachbar && ort.waerme ? `Von Dezember bis März ist hier kein direkter Nachbarmonat deutlich leerer als der ${MONATE[monat]}.` : nachbar ? `Rund um den ${MONATE[monat]} ist hier kein Monat deutlich leerer.` : monat === 10 ? "Im November ist an vielen Orten Pause zwischen Sommer und Winter. Deshalb schlagen wir keinen anderen Monat vor."
        : `Kein ähnlich warmer Monat ist hier deutlich leerer als der ${MONATE[monat]}.`;
    ziel.replaceChildren(element("p", grund), element("p", ruhigster === monat ? `Der ${MONATE[monat]} ist hier der ruhigste Monat.` : `Am ruhigsten ist es im ${MONATE[ruhigster]} mit einem Wert von ${zahl(ort.gaeste[ruhigster])}.`, "grau leer"));
  }

  $("wo").textContent = ort.fern ? "Weitere Fernziele" : "Ruhiger in der Nähe";
  if (ort.fern) {
    const andere = [...daten.values()].filter(e => e.fern && e.g !== ort.g).sort((a, b) => a.gaeste[monat] - b.gaeste[monat]);
    $("wotext").textContent = `Gäste je 100 Einwohner im ${MONATE[monat]}, das leerste Ziel zuerst.`;
    return $("alternativen").replaceChildren(...andere.slice(0, 5).map(e => zeile(e, land(e))));
  }
  const liste = alternativen(daten, ort, monat, { ...regeln, anzahl: 3 });
  const lage = ort.stadt ? "Städte" : ort.g.length === 4 ? "Gegenden" : ort.meer ? "Gegenden am Meer" : "Gegenden im Binnenland";
  $("wotext").textContent = !liste.length ? `Im Umkreis von ${regeln.umkreis} Kilometern haben wir nichts Vergleichbares gefunden, das nur halb so voll ist.`
    : ort.waerme ? `${lage} mit ähnlichem Klima und höchstens halb so vielen Gästen je Einwohner im ${MONATE[monat]}.`
      : `Aus derselben Inselgruppe, mit höchstens halb so vielen Gästen je Einwohner im ${MONATE[monat]}.`;
  $("alternativen").replaceChildren(...liste.map(e => zeile(e, `${land(e)}, rund ${ganz(Math.max(1, Math.round(e.km / 10)) * 10)} km entfernt`)));
}

/* Zuhause und Ferien */
function zeigeZuhause(ort) {
  const h = zustand.heimat, ziel = $("zuhause"), { monat } = zustand;
  ziel.hidden = !h || h.g === ort.g;
  if (ziel.hidden) return;
  const mal = ort.gaeste[monat] / daten.get(h.g).gaeste[monat];
  const vergleich = mal >= 1.5 ? `${zahl(mal)}-mal so viele` : mal > 0.8 ? "etwa so viele" : "weniger";
  ziel.textContent = `Je Einwohner sind das ${vergleich} Gäste ${mal >= 1.5 || mal > 0.8 ? "wie" : "als"} bei Ihnen in ${h.name}.`;
}

const kurz = tag => `${Number(tag.slice(8))}. ${MONATE[Number(tag.slice(5, 7)) - 1]}`;
function zeigeFerien(ort) {
  const h = zustand.heimat, bundesland = h && ferien.find(f => f.g === h.g.slice(0, 3));
  if (!bundesland) return $("ferien").replaceChildren();
  const liste = kommendeFerien(bundesland.f, new Date().toISOString().slice(0, 10), regeln.ferienTage).map(f => ({ ...f, gaeste: gaesteZwischen(ort, f.von, f.bis) }));
  const leerste = Math.min(...liste.map(f => f.gaeste));
  $("ferientext").textContent = liste.length ? `So voll ist ${$("name").textContent} in den Ferien in ${bundesland.name}, in Gästen je 100 Einwohner.` : `Für ${bundesland.name} haben wir noch keine neuen Ferientermine.`;
  $("ferien").replaceChildren(...liste.map(f => {
    const punkt = element("li"), name = element("b", f.name), unter = element("small", `${kurz(f.von)} bis ${kurz(f.bis)}`), wert = element("strong", zahl(f.gaeste));
    if (f.gaeste === leerste && liste.length > 1) unter.append(" · ", element("em", "am leersten"));
    wert.append(element("span", undefined, `punkt f${stufe(f.gaeste, grenze)}`));
    punkt.append(name, unter, wert);
    return punkt;
  }));
  $("ferienhinweis").textContent = liste.some(f => ["Ostern", "Pfingsten"].includes(f.name)) ? `Ostern und Pfingsten lagen ${jahr} später. Hier kann es voller sein als angegeben.` : "";
}

const SPEICHER = "urlaubsort:wohnort";
function merkeWohnort() {
  try {
    if ($("heimmerken").checked && zustand.heimat) localStorage.setItem(SPEICHER, JSON.stringify(zustand.heimat));
    else localStorage.removeItem(SPEICHER);
  } catch { /* Ohne Speicher gilt der Wohnort nur für diesen Besuch. */ }
}
function setzeWohnort(g, name) {
  zustand.heimat = { g, name };
  $("heim").value = name;
  merkeWohnort();
  zeige();
}

/* Merkliste */
function zeigeVergleich() {
  const { monat, gemerkt } = zustand, liste = [...new Set([...gemerkt, zustand.g])].map(g => daten.get(g)).sort((a, b) => a.gaeste[monat] - b.gaeste[monat]);
  $("vergleich").hidden = !gemerkt.length;
  $("vergleichstitel").textContent = `Ihre Ziele im ${MONATE[monat]}`;
  $("vergleichstext").textContent = liste.length > 1 ? "Gäste je 100 Einwohner, das leerste Ziel zuerst." : "Suchen Sie ein weiteres Ziel, dann stehen beide hier nebeneinander.";
  const hoechster = Math.max(...liste.map(e => e.gaeste[monat]));
  $("vergleichsliste").replaceChildren(...liste.map(e => {
    const punkt = element("li"), wahl = element("button", e.name, "wahl"), bahn = element("div", undefined, "bahn"), balken = element("i", undefined, farbe(e, monat)), weg = element("button", "×", "weg");
    wahl.type = weg.type = "button";
    balken.style.width = `${e.gaeste[monat] / hoechster * 75}%`;
    bahn.append(balken, zahl(e.gaeste[monat]));
    weg.setAttribute("aria-label", `${e.name} entfernen`);
    wahl.addEventListener("click", () => waehle(e.g));
    weg.addEventListener("click", () => { zustand.gemerkt = gemerkt.filter(g => g !== e.g); zeige(); });
    punkt.append(wahl, bahn);
    if (gemerkt.includes(e.g)) punkt.append(weg);
    return punkt;
  }));
}

/* Ziel finden */
function zeigeFunde() {
  const { monat, heimat } = zustand, lage = document.querySelector("input[name=lage]:checked").value, klima = $("findklima").value, hoechstens = Number($("findstufe").value);
  $("findmonat").value = monat;
  const h = heimat && { ...daten.get(heimat.g) };
  const liste = findeZiele(daten, { monat, lage, klima, hoechstens, heimat: h, anzahl: 5 }, regeln, grenze, grenzeKm2);
  $("findtext").textContent = !liste.length ? "Dazu passt nichts. Wählen Sie ein anderes Klima, einen anderen Monat oder eine höhere Stufe."
    : heimat ? `Die nächsten passenden Ziele von ${heimat.name} aus.` : "Die ruhigsten passenden Ziele. Mit Ihrem Wohnort zeigen wir die nächsten.";
  $("funde").replaceChildren(...liste.map(e => zeile(e, heimat ? `${land(e)}, rund ${ganz(Math.max(1, Math.round(e.km / 10)) * 10)} km entfernt` : land(e))));
}

function zeigeRangliste() {
  const { monat, raum } = zustand, alle = kreise(daten).filter(e => e.g.startsWith(raum)).sort((a, b) => b.gaeste[monat] - a.gaeste[monat]);
  const mehr = alle.filter(e => e.gaeste[monat] > 100).length;
  $("ranglistentitel").textContent = `Hier ist es im ${MONATE[monat]} am vollsten`;
  $("auffaellig").textContent = mehr > 1 ? `In ${["zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"][mehr - 2] ?? mehr} Gebieten übernachten mehr Gäste, als dort Menschen leben.` : mehr ? `In einem Gebiet übernachten mehr Gäste, als dort Menschen leben.` : "Gäste je 100 Einwohner an einem durchschnittlichen Tag.";
  $("rangliste").replaceChildren(...alle.slice(0, 6).map((e, i) => zeile(e, `Platz ${i + 1}, ${land(e)}`)));
}

function zeige() {
  const ort = daten.get(zustand.g), fokus = document.activeElement?.name === "monat";
  zeigeErgebnis(ort);
  zeigeKarte(ort);
  zeigeVorschlaege(ort);
  zeigeRangliste();
  zeigeFerien(ort);
  zeigeVergleich();
  zeigeFunde();
  for (const k of $("beliebt").children) k.setAttribute("aria-pressed", String(k.dataset.g === zustand.g && k.textContent === ($("name").textContent)));
  if (fokus) $("balken").querySelector("input:checked").focus();
  history.replaceState(null, "", `#${[`${zustand.g}-${zustand.monat + 1}`, ...zustand.gemerkt].join("+")}`);
}

/* Suche */
function baueSuche({ bekannt, orte }) {
  const liste = [];
  const eintrag = (n, g, art) => liste.push({ n, g, art, s: ohneAkzente(n), dichte: daten.has(g) ? daten.get(g).naechte / daten.get(g).einwohner : 0 });
  for (const { n, g } of bekannt) for (const c of g) eintrag(n, c, 0);
  for (const e of daten.values()) {
    eintrag(e.name, e.g, 1);
    for (const n of e.orte ?? []) eintrag(n, e.g, 0);
  }
  for (const [g, namen] of Object.entries(orte)) for (const n of namen) eintrag(n, g, 2);
  return liste.filter(e => daten.has(e.g));
}

// Ein Suchfeld mit Vorschlägen. gewaehlt bekommt den Treffer, unbekannt ist der Hinweis ohne Treffer.
function richteSucheEin({ feld, kasten, hinweis, formular, kennung, eintraege, gewaehlt, unbekannt }) {
  let treffer = [], aktiv = -1;
  const schliesse = () => { kasten.hidden = true; feld.setAttribute("aria-expanded", "false"); feld.removeAttribute("aria-activedescendant"); aktiv = -1; };
  const nimm = e => { feld.value = ""; hinweis.textContent = ""; schliesse(); gewaehlt(e); feld.blur(); };
  const markiere = nr => {
    aktiv = nr;
    [...kasten.children].forEach((k, i) => k.setAttribute("aria-selected", String(i === nr)));
    feld.setAttribute("aria-activedescendant", `${kennung}${nr}`);
  };
  feld.addEventListener("input", () => {
    treffer = suche(eintraege, feld.value);
    kasten.replaceChildren(...treffer.map((e, i) => {
      const punkt = element("li", e.n), ziel = daten.get(e.g);
      punkt.id = `${kennung}${i}`;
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
    hinweis.textContent = feld.value.trim().length > 1 && !treffer.length ? unbekannt : "";
  });
  feld.addEventListener("keydown", e => {
    if (kasten.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); markiere((aktiv + (e.key === "ArrowDown" ? 1 : treffer.length - 1)) % treffer.length); }
    if (e.key === "Escape") schliesse();
  });
  feld.addEventListener("blur", schliesse);
  formular.addEventListener("submit", e => { e.preventDefault(); if (!kasten.hidden) nimm(treffer[Math.max(0, aktiv)]); });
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
  $("stadttext").textContent = `Bei Großstädten vergleichen wir zusätzlich die Gäste je Quadratkilometer, nach denselben Anteilen. Es gilt die höhere Stufe.`;
  $("findmethode").textContent = `„Noch kein Ziel?“ nutzt dieselben Daten. Warm heißt: Kühlgradtage minus Heizgradtage ergeben mindestens ${zahl(w.warm)} Grad je Tag, wie im Sommer am Mittelmeer. Mild reicht bis ${zahl(w.mild)}, darunter ist es kühl. Je Region erscheint höchstens ein Ziel.`;
  $("vorschlagstext").textContent = `Ähnliches Klima heißt: Heiz- und Kühlgradtage weichen im Mittel um höchstens ${zahl(w.waermeOrt)} Grad je Tag ab, zwischen zwei Monaten um höchstens ${zahl(w.waermeMonat)}. Das ist ein grobes Maß für die Wärme, keine Wettervorhersage. Von Dezember bis März vergleichen wir nur mit den Nachbarmonaten innerhalb dieser Zeit, denn zur Schneelage haben wir keine Daten. Wir schlagen nur Gegenden mit mindestens ${zahl(w.mindestNaechte)} Übernachtungen je Einwohner im Jahr vor, höchstens ${ganz(w.umkreis)} Kilometer entfernt und nach Entfernung sortiert. Ob ein Ort zu Ihnen passt, etwa mit Strand oder Bergen, prüfen Sie bitte selbst.`;
}

try {
  const [gebiete, monat, jahreswerte, einwohner, klima, plattformen, flaeche, fernziele, termine, orte, form, quellen, werte] = await Promise.all(
    ["gebiete", "naechte-monat", "naechte-jahr", "einwohner", "klima", "plattformen", "flaeche", "fernziele", "ferien", "orte", "karte", "quellen", "werte"].map(lade));
  jahr = quellen.find(q => q.id === "naechte-jahr").stand;
  regeln = Object.fromEntries(Object.entries(werte.werte).map(([name, w]) => [name, w.wert]));
  const monatsjahr = Number(quellen.find(q => q.id === "naechte-monat").stand);
  daten = verbinde({ gebiete, monat, jahr: jahreswerte, einwohner, klima, plattformen, flaeche, monatsjahr });
  for (const e of verbindeFern({ fernziele, einwohner, flaeche, monatsjahr: Number(quellen.find(q => q.id === "tuerkei").stand) })) daten.set(e.g, e);
  grenze = grenzen(daten, regeln.stufen);
  grenzeKm2 = grenzenKm2(daten, regeln.stufen);
  ferien = termine;
  laender = orte.laender;
  verzeichnis = baueSuche(orte);
  karte = baueKarte(form);
  zeigeTexte(quellen, werte);
  richteSucheEin({
    feld: $("ort"), kasten: $("vorschlaege"), hinweis: $("suchhinweis"), formular: $("form"), kennung: "v", eintraege: verzeichnis, gewaehlt: e => waehle(e.g, e.n),
    unbekannt: "Diesen Ort kennen wir nicht. Versuchen Sie die Insel, die Region oder die nächste größere Stadt.",
  });
  richteSucheEin({
    feld: $("heim"), kasten: $("heimvorschlaege"), hinweis: $("heimhinweis"), formular: $("heimform"), kennung: "h", gewaehlt: e => setzeWohnort(e.g, e.n),
    eintraege: verzeichnis.filter(e => e.g.startsWith("DE") && e.g.length === 5 && e.art),
    unbekannt: "Diesen Ort kennen wir nicht. Versuchen Sie die nächste größere Stadt oder Ihren Kreis.",
  });
  $("zumfinder").addEventListener("click", () => { $("findetitel").scrollIntoView({ block: "start" }); $("findmonat").focus({ preventScroll: true }); });
  $("heimmerken").addEventListener("change", merkeWohnort);
  $("findmonat").append(...MONATE.map((m, i) => new Option(m, i)));
  $("findstufe").append(...STUFEN.slice(0, 4).map((name, i) => new Option(name, i, i === 2, i === 2)));
  $("findmonat").addEventListener("change", e => { zustand.monat = Number(e.target.value); zeige(); });
  $("finder").addEventListener("submit", e => e.preventDefault());
  $("finder").addEventListener("change", e => { if (e.target !== $("findmonat")) zeigeFunde(); });
  $("merken").addEventListener("click", () => {
    const { g, gemerkt } = zustand;
    zustand.gemerkt = gemerkt.includes(g) ? gemerkt.filter(x => x !== g) : [...gemerkt, g].slice(-MERKLISTE);
    zeige();
  });
  $("teilen").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(location.href); $("teilen").textContent = "Kopiert"; } catch { $("teilen").textContent = "Link steht in der Adresszeile"; }
    setTimeout(() => { $("teilen").textContent = "Link kopieren"; }, 3000);
  });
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
    const [, g, m, liste = ""] = /^#([A-Z]{2}\w{2,3})-(\d{1,2})((?:\+\w{4,5})*)$/.exec(location.hash) ?? [];
    if (daten.has(g)) zustand.g = g;
    if (m >= 1 && m <= 12) zustand.monat = m - 1;
    if (g) zustand.gemerkt = [...new Set(liste.split("+"))].filter(x => daten.has(x)).slice(0, MERKLISTE);
  };
  ausAdresse();
  try {
    const wohnort = JSON.parse(localStorage.getItem(SPEICHER));
    if (daten.has(wohnort?.g)) { zustand.heimat = wohnort; $("heim").value = wohnort.name; $("heimmerken").checked = true; }
  } catch { /* Kein oder kein lesbarer Eintrag. */ }
  addEventListener("hashchange", () => { ausAdresse(); zustand.titel = ""; zeige(); });
  // Vorbelegt ist warm, wenn es im gewählten Monat warme Ziele gibt.
  $("findmonat").value = zustand.monat;
  if (kreise(daten).some(e => e.waerme?.[zustand.monat] >= regeln.warm && e.meer && e.naechte / e.einwohner >= regeln.mindestNaechte && stufeIm(e, zustand.monat) <= 2)) $("findklima").value = "warm";
  zeige();
  // Wer schon beim Laden getippt hat, bekommt jetzt seine Treffer.
  if (document.activeElement?.role === "combobox" && document.activeElement.value) document.activeElement.dispatchEvent(new Event("input"));
} catch (fehler) {
  console.error(fehler);
  $("erklaerung").textContent = "Die Daten konnten nicht geladen werden. Bitte laden Sie die Seite neu.";
}

// In einem iframe meldet die Seite nur ihre Höhe.
if (parent !== window) {
  new ResizeObserver(() => parent.postMessage({ typ: "urlaubsort:hoehe", hoehe: document.body.scrollHeight }, "*")).observe(document.body);
}
