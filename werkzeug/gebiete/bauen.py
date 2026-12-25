"""Baut docs/daten/gebiete.json, orte.json und karte.json. Von Hand, nur bei neuem Gebietsstand (NUTS) nötig.

Aufruf: python3 werkzeug/gebiete/bauen.py <LAU-Tabelle.xlsx> <geonames.json> <land-50m.geojson>
- LAU-Tabelle: Eurostat, Gemeinden mit NUTS-3-Zuordnung (Quelle "gemeinden")
- geonames.json: Liste aus dem npm-Paket all-the-cities 3.1.0 (GeoNames), [{name,country,population,lon,lat,gemeinde}], gemeinde ist das Feld muni
- land-50m.geojson: Landflächen aus world-atlas 2.0.2 (Natural Earth, gemeinfrei)
Braucht openpyxl. Vorher `npm run daten`, denn es zählen nur Gebiete mit Übernachtungsdaten.
"""
import json, math, re, sys, unicodedata
from collections import defaultdict
from pathlib import Path
import openpyxl

HIER = Path(__file__).parent
DATEN = HIER.parent.parent / "docs/daten"
lies = lambda p: json.loads(Path(p).read_text())
namen = lies(HIER / "namen.json")
labels = lies(DATEN.parent.parent / ".cache/labels.json")
jahr = {e["g"]: e["n"] for e in lies(DATEN / "naechte-jahr.json")}
monat = {e["g"] for e in lies(DATEN / "naechte-monat.json")}
einw = {e["g"]: e["n"] for e in lies(DATEN / "einwohner.json")}


def glatt(s):
    s = unicodedata.normalize("NFD", s.lower().replace("ß", "ss").replace("ł", "l").replace("ø", "o").replace("đ", "d"))
    return re.sub(r"[^a-z0-9]+", " ", "".join(z for z in s if not unicodedata.combining(z))).strip()


def saeubern(land, national, latein):
    n = latein if land in ("EL", "BG", "CY", "RS") else national
    n = re.sub(r"^(Municipal|Local) (Commune|Community) of ", "", str(n or "")).strip()
    n = re.sub(r"\s*\((psevdo|[A-Z]{2})\)$", "", n)
    if land == "DE":
        n = re.sub(r",? (Stadt|Landeshauptstadt|Hansestadt|Universitätsstadt|Kreisstadt|gemfr\. Geb\.|M|St|GKSt)$|,.*$", "", n)
    if land == "RS":
        n = n.title()
    return n.split("/")[0].strip()


# 1. Gemeinden lesen
gemeinden, schluessel_nuts = [], defaultdict(dict)
mappe = openpyxl.load_workbook(sys.argv[1], read_only=True)
for blatt in mappe.sheetnames:
    if not re.fullmatch("[A-Z]{2}", blatt):
        continue
    for i, z in enumerate(mappe[blatt].iter_rows(values_only=True)):
        if i == 0:
            assert z[1] == "NUTS3" and "COASTAL" in z[10], f"{blatt}: Aufbau geändert {z}"
            continue
        if z[1] in jahr:
            code = str(z[2]).split(".")[0]
            schluessel_nuts[blatt][code[:5] if blatt == "DE" else code] = z[1]
            try: ew = int(float(z[7]))
            except (TypeError, ValueError): ew = 0
            gemeinden.append((blatt, z[1], saeubern(blatt, z[4], z[5]), ew, str(z[9]) == "1", str(z[10]) == "1"))

# 2. Koordinaten über eindeutige Ortsnamen je Land
geo = defaultdict(list)
for o in lies(sys.argv[2]):
    geo[({"GR": "EL"}.get(o["country"], o["country"]), glatt(o["name"]))].append(o)
anzahl = defaultdict(int)
for land, _, name, *_ in gemeinden:
    anzahl[land, glatt(name)] += 1
punkte, kueste, gross = defaultdict(list), defaultdict(lambda: [0, 0]), defaultdict(lambda: [0, 0])
orte = defaultdict(dict)
for land, g, name, ew, stadt, meer in gemeinden:
    schluessel = (land, glatt(name))
    treffer = geo.get(schluessel, [])
    if len(treffer) == 1 and anzahl[schluessel] == 1:
        punkte[g].append((treffer[0]["lon"], treffer[0]["lat"], treffer[0]["population"]))
    ew = ew or (treffer[0]["population"] if len(treffer) == 1 else 500)
    kueste[g][0] += ew * meer; kueste[g][1] += ew
    gross[g][0] += ew * stadt; gross[g][1] += ew
    dichte = jahr[g] / einw[g] if einw.get(g) else 0
    if len(name) > 1 and (ew >= 5000 or (dichte >= 10 and (meer or ew >= 700))):
        orte[g][name] = max(ew, orte[g].get(name, 0))

# Ortsteile und Badeorte ohne eigene Gemeinde, etwa Westerland. GeoNames nennt je Ort den amtlichen
# Gemeindeschlüssel. Er gilt nur in Ländern, in denen er nachweislich zu Eurostats Schlüsseln passt.
eindeutig = defaultdict(set)
for land, g, name, *_ in gemeinden: eindeutig[land, glatt(name)].add(g)
passt, zugeordnet = defaultdict(lambda: [0, 0]), []
for (land, name), liste in geo.items():
    for o in liste:
        g = schluessel_nuts[land].get(o["gemeinde"][:5] if land == "DE" else o["gemeinde"])
        if not g: continue
        zugeordnet.append((land, g, o))
        if len(eindeutig[land, name]) == 1:
            passt[land][1] += 1; passt[land][0] += g in eindeutig[land, name]
gueltig = {l for l, (ja, alle) in passt.items() if alle >= 20 and ja / alle >= .96}  # Rest: gleichnamige Ortsteile in anderen Kreisen
print("Gemeindeschlüssel:", {l: f"{ja}/{alle}" for l, (ja, alle) in passt.items()}, "genutzt:", sorted(gueltig))
for land, g, o in zugeordnet:
    if land in gueltig and einw.get(g) and o["population"] >= (1000 if jahr[g] / einw[g] >= 10 else 5000) and not any(glatt(o["name"]) == glatt(n) for n in orte[g]):
        orte[g][o["name"]] = o["population"]

# Handgesetzte Mittelpunkte, wo keine Gemeinde eindeutig passt.
HAND = {"IS001": (-21.9, 64.13), "IS002": (-18.5, 64.9), "LI000": (9.52, 47.14), "CY000": (33.2, 34.9), "NO0B2": (15.6, 78.2), "NO0B1": (-8.7, 70.9),
        "AT130": (16.37, 48.21), "BE100": (4.35, 50.85), "BG411": (23.32, 42.7), "CZ010": (14.42, 50.09), "DE131": (7.85, 48.0), "DE212": (11.58, 48.14), "DE231": (11.86, 49.44),
        "DE233": (12.16, 49.68), "DE244": (11.92, 50.31), "DE253": (10.99, 49.48), "DE713": (8.77, 50.1), "DE804": (11.41, 53.63), "DE943": (8.21, 53.14), "DEA13": (7.01, 51.46),
        "DEA16": (6.88, 51.43), "DEA17": (6.86, 51.5), "DEA33": (7.63, 51.96), "DEA53": (7.47, 51.36), "DEA54": (7.82, 51.68), "DEB31": (8.35, 49.53), "DEB36": (8.14, 49.35), "DEE01": (12.24, 51.84),
        "EE004": (23.9, 58.6), "EE008": (26.7, 58.2), "EE009": (25.8, 59.0), "EE00A": (27.4, 59.3), "EL624": (20.65, 38.75), "EL643": (21.7, 38.95), "FI200": (19.95, 60.2),
        "FRY20": (-61.0, 14.65), "FRY30": (-52.6, 4.9), "FRY50": (45.2, -12.8), "HR050": (15.98, 45.81), "LT011": (25.28, 54.69), "LT021": (24.05, 54.4), "LT022": (23.9, 54.9), "LT023": (21.2, 55.7),
        "LT024": (23.35, 54.56), "LT025": (24.6, 55.85), "LT026": (23.2, 55.95), "LT027": (22.4, 55.2), "LT028": (22.3, 56.0), "LT029": (25.5, 55.5), "LV00C": (25.6, 57.3), "NL112": (6.92, 53.33),
        "NL128": (5.6, 53.0), "PL911": (21.01, 52.23), "RO321": (26.1, 44.43), "SE214": (18.4, 57.5)}


def mitte(liste):
    # Mittlerer Ort: der Punkt mit der kleinsten Entfernungssumme, unempfindlich gegen Fehltreffer.
    return min(liste, key=lambda a: sum(p[2] ** .5 * math.hypot((a[0] - p[0]) * math.cos(math.radians(a[1])), a[1] - p[1]) for p in liste))[:2]


def laea(lon, lat, lon0=10, lat0=52):
    l, p, p0 = math.radians(lon - lon0), math.radians(lat), math.radians(lat0)
    k = math.sqrt(2 / max(1e-9, 1 + math.sin(p0) * math.sin(p) + math.cos(p0) * math.cos(p) * math.cos(l)))
    return 6371 * k * math.cos(p) * math.sin(l), -6371 * k * (math.cos(p0) * math.sin(p) - math.sin(p0) * math.cos(p) * math.cos(l))


# Kartenausschnitt in Kilometern; Atlantikinseln liegen in einem eigenen Kasten links unten.
L, O, B, H, M = -2450, -2250, 4500, 4450, 5
karte = lambda lon, lat: ((laea(lon, lat)[0] - L) / M, (laea(lon, lat)[1] - O) / M)
KASTEN = {"ES70": (-18.4, 27.4), "PT30": (-18.4, 27.4), "PT20": (-31.6, 36.6)}

ohne = []
gebiete = []
for g in sorted(jahr):
    land = g[:2]
    if not einw.get(g):
        continue
    lonlat = HAND.get(g) or (mitte(punkte[g]) if punkte[g] else None)
    if not lonlat:
        ohne.append((g, labels[g])); continue
    e = {"g": g, "name": namen["gebiete"].get(g) or labels[g].split("/")[0].strip(), "lon": round(lonlat[0], 2), "lat": round(lonlat[1], 2)}
    e["name"] = re.sub(r",? \(?(Kreisfreie Stadt|Stadtkreis|Landkreis|Hansestadt)\)?$", lambda m: " (Landkreis)" if m[1] == "Landkreis" else " (Stadt)" if m[1] != "Hansestadt" else "", e["name"])
    if g in ("IS001", "IS002", "CY000") or kueste[g][1] and kueste[g][0] / kueste[g][1] >= .25: e["meer"] = 1
    if kueste[g][1] and gross[g][0] / gross[g][1] >= .7: e["stadt"] = 1
    x, y = karte(*lonlat)
    if g[:4] == "ES70": x, y = 28 + (lonlat[0] + 18.4) * 17, 868 - (lonlat[1] - 27.4) * 17
    elif g == "PT300": x, y = 150, 838
    elif g == "PT200": x, y = 150, 868
    if 0 <= x <= B / M and 0 <= y <= H / M and g[:3] != "FRY": e["x"], e["y"] = round(x, 1), round(y, 1)
    gebiete.append(e)
# „(Stadt)“ nur, wo es auch einen gleichnamigen Landkreis gibt.
landkreise = {e["name"] for e in gebiete if e["name"].endswith("(Landkreis)")}
for e in gebiete:
    kurz = e["name"].removesuffix(" (Stadt)")
    if e["g"][:2] == "DE" and f"{kurz} (Landkreis)" not in landkreise: e["name"] = kurz
assert not ohne, f"ohne Mittelpunkt: {ohne}"
for g in sorted(monat):
    unter = [e for e in gebiete if e["g"][:4] == g]
    if len(unter) > 1:
        gebiete.append({"g": g, "name": namen["gebiete"].get(g) or labels[g].split("/")[0].strip(), "lon": round(sum(e["lon"] for e in unter) / len(unter), 2), "lat": round(sum(e["lat"] for e in unter) / len(unter), 2)})

bekannt = {e["g"] for e in gebiete}
for begriff, codes in namen["suchbegriffe"]:
    assert set(codes) <= bekannt, f"{begriff}: {set(codes) - bekannt} unbekannt"

# 3. Landflächen vereinfachen und projizieren
def duenn(p, tol=.55):
    if len(p) < 3: return p
    (x1, y1), (x2, y2) = p[0], p[-1]
    d = math.hypot(x2 - x1, y2 - y1)
    ab = [abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / d if d else math.hypot(x - x1, y - y1) for x, y in p]
    i = max(range(len(p)), key=ab.__getitem__)
    return [p[0], p[-1]] if ab[i] <= tol else duenn(p[:i + 1], tol)[:-1] + duenn(p[i:], tol)

pfad = []
for f in lies(sys.argv[3])["features"]:
    t = f["geometry"]
    for poly in t["coordinates"] if t["type"] == "MultiPolygon" else [t["coordinates"]]:
        ring = [karte(a, b) for a, b in poly[0] if -45 < a < 75 and 15 < b < 84]
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        if len(ring) < 4 or max(xs) < 0 or min(xs) > B / M or max(ys) < 0 or min(ys) > H / M: continue
        if max(max(xs) - min(xs), max(ys) - min(ys)) < 1.2: continue
        mitten = len(ring) // 2
        r = duenn(ring[:mitten + 1])[:-1] + duenn(ring[mitten:])
        pfad.append("M" + "L".join(f"{x:.0f} {y:.0f}" if not (-50 < x < B / M + 50) else f"{x:.1f} {y:.1f}" for x, y in r) + "Z")

zeilen = lambda liste: "[\n" + ",\n".join(json.dumps(e, ensure_ascii=False, separators=(",", ":")) for e in liste) + "\n]\n"
(DATEN / "gebiete.json").write_text(zeilen(gebiete))
suche = [{"n": n, "g": c} for n, c in namen["suchbegriffe"]]
(DATEN / "orte.json").write_text(json.dumps({"laender": namen["laender"], "bekannt": suche, "orte": {g: sorted(o, key=lambda n: -o[n]) for g, o in sorted(orte.items())}}, ensure_ascii=False, separators=(",", ":")).replace('],"', '],\n"') + "\n")
(DATEN / "karte.json").write_text(json.dumps({"breite": B // M, "hoehe": H // M, "land": "".join(pfad)}) + "\n")
print(len(gebiete), "Gebiete,", sum(map(len, orte.values())), "Orte,", len("".join(pfad)), "Zeichen Karte")
