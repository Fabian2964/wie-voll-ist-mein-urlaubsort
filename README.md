# Wie voll ist mein Urlaubsort?

Zeigt für 34 Länder Europas, wie viele Übernachtungsgäste in jedem Monat auf 100 Einwohner kommen, welcher Monat leerer ist und wo es in der Nähe ruhiger zugeht. Statische Seite in `docs/`, alle Eingaben bleiben im Browser.

## Daten

Quellen mit Lizenz, Stand und zulässigem Alter stehen in `docs/daten/quellen.json`, einzelne Rechengrößen in `docs/daten/werte.json`. Die Seite zeigt beides an.

Hauptquelle ist die Schnittstelle von Eurostat (JSON-stat, ohne Schlüssel). Sie liefert Übernachtungen in Hotels, Ferienunterkünften und auf Campingplätzen:

- je Monat für 268 Regionen (NUTS 2)
- je Jahr für 1.249 Kreise, Provinzen und Inseln (NUTS 3)

Neue Jahre erscheinen meist im Herbst. `laden.mjs` übernimmt ein Jahr erst, wenn es für 95 Prozent der Gebiete vorliegt. Es fehlen Großbritannien und Nordmazedonien, für die Kanaren, Madeira und die Azoren fehlen Klimadaten.

Monatswerte der Kreise sind geschätzt: Jahreswert mal Monatsanteil der Region. Prüfung in `recherche/datenpruefung.md`.

**Von Hand gepflegt:** `gebiete.json`, `orte.json` und `karte.json` entstehen mit `werkzeug/gebiete/bauen.py` aus der Gemeindetabelle von Eurostat, GeoNames und Natural Earth. Das ist nur bei einem neuen Gebietsstand nötig. Deutsche Namen und Urlaubsziele stehen in `werkzeug/gebiete/namen.json`. Regeln und Schwellen stehen in `docs/daten/werte.json`.

Bei einem neuen Berichtsjahr überspringt ein Test die Vergleichswerte für 2025. Dann in `tests/rechnen.test.mjs` neue eintragen und die Prozentangaben im Abschnitt Methodik der Seite prüfen.

## Befehle

| Befehl | Zweck |
|---|---|
| `npm start` | Vorschau unter http://localhost:8123 |
| `npm run daten` | neue Daten laden |
| `npm test` | Rechenkern und Datenprüfung testen |
| `npm run pruefen` | zeigt, was für den Entwurf noch fehlt |
| `npm run pruefen:veroeffentlichen` | zeigt, was vor der Veröffentlichung noch fehlt |
| `npm run test:e2e` | Bedienung und Barrierefreiheit, legt Bilder in `bilder/` ab |

## Grenzen

- Tagesausflügler, Kreuzfahrtgäste und viele kleine private Vermieter fehlen.
- Einzelne Orte können stark vom Wert ihres Kreises abweichen.
- „Ähnliches Klima“ vergleicht nur Heiz- und Kühlgradtage. Strand, Berge und Schnee sind nicht berücksichtigt.

- Großstädte: Die Stufe berücksichtigt auch Gäste je Quadratkilometer. Für Serbien und einen Teil Norwegens fehlt die Fläche.

## Ferien pflegen

`docs/daten/ferien.json` ist von Hand gepflegt. Neue Termine veröffentlicht die [Kultusministerkonferenz](https://www.kmk.org/service/ferienregelung/ferienkalender.html). Vor Ablauf des Kalenderjahrs das nächste Jahr ergänzen.

## Fernziele pflegen

`docs/daten/fernziele.json` ist von Hand gepflegt: acht türkische Provinzen (Übernachtungen je Monat, Blatt „İl“ der [Monatsbulletins](https://yigm.ktb.gov.tr/TR-394169/2025.html)) , fünf Gebiete Neuseelands (`ADP_All_Measures.csv` des [MBIE](https://teic.mbie.govt.nz/teiccategories/datareleases/adp/), Property „Total“, Measure „Total guest nights“) und vier Inselgebiete Hawaiis („average daily census“ aus den Pressemitteilungen des [DBEDT](https://dbedt.hawaii.gov/visitor/)). Einwohner und Flächen der Provinzen kommen von Eurostat. Ein neues Jahr immer für alle Ziele zugleich eintragen, dann den Stand in `quellen.json` und die Vergleichswerte im Test. Die Temperaturen sind mittlere Tageshöchstwerte 1991 bis 2020 aus Wikipedia. Türkei und Hawaii nennen keine freie Lizenz im engeren Sinn. Fabian hat die Nutzung mit Quellenangabe am 30.12.2026 freigegeben, vermerkt als `lizenz.freigabe` in `quellen.json`.

## Später

- Kurtaxen, Eintritt und Regeln einzelner Städte
- Schneelage für den Winterurlaub (bisher nur der leerere Nachbarmonat von Dezember bis März)
- Verknüpfung mit dem Urlaubsländer-Check

## Veröffentlichen

Erst wenn `freigabe` in `projekt.json` gesetzt ist, etwa `{ "von": "Fabian", "am": "2027-01-15" }`, stellt GitHub die Seite online. Diesen Eintrag gibt es nur nach Fabians ausdrücklichem Ja.
