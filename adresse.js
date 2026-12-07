/* StrongCAD Viewer – Adresssuche über OpenStreetMap Nominatim, gleiche Abfrage wie StrongCAD (Umgebung › Lage des Projekts):
   format=jsonv2, addressdetails, countrycodes=de, Sprache de. Auflagen des Dienstes eingehalten: Suche nur auf Knopfdruck bzw.
   Eingabe-Taste (nie beim Tippen), höchstens 1 Anfrage je Sekunde, gleiche Suche aus dem Zwischenspeicher, Quellenvermerk.
   Hinaus geht NUR der Adresstext – nie Projektname oder Bauherr. Die gefundene Lage ist grob (Genauigkeit Hausnummer). */

export const DIENST = "https://nominatim.openstreetmap.org/search";
export const QUELLE = "Adresssuche: © OpenStreetMap-Mitwirkende";
const ABSTAND_MS = 1000, HOECHSTENS = 5;
let letzte = 0;
const zwischen = new Map();

/** Abfrage-Adresse (wie StrongCAD, aber höchstens 5 Treffer) */
export function abfrage(text) {
  return DIENST + "?q=" + encodeURIComponent(String(text).trim()) + "&format=jsonv2&addressdetails=1&countrycodes=de&limit=" + HOECHSTENS + "&accept-language=de";
}

const s = (v) => (v == null ? "" : String(v).trim());
const zusammen = (t) => t.filter((x) => x).join(" ");
/** Nominatim-Antwort (Liste) → [{ anzeige, adresse, ort, lat, lon }] */
export function treffer(json) {
  if (!Array.isArray(json)) throw new Error("Antwort der Adresssuche unbekannt");
  const aus = [];
  for (const x of json) {
    const lat = parseFloat(x && x.lat), lon = parseFloat(x && x.lon);
    if (!isFinite(lat) || !isFinite(lon)) continue;
    const a = x.address || {}, g = (k) => s(a[k]);
    const ort = ["city", "town", "village", "municipality", "hamlet", "suburb"].map(g).find((t) => t) || "";
    const strasse = ["road", "pedestrian", "street", "square", "place"].map(g).find((t) => t) || "";
    aus.push({ anzeige: s(x.display_name), adresse: zusammen([strasse, g("house_number")]), ort: zusammen([g("postcode"), ort]), lat, lon });
    if (aus.length >= HOECHSTENS) break;
  }
  return aus;
}

/**
 * Suche ausführen (nur aus einem Knopfdruck/der Eingabe-Taste aufrufen).
 * → { treffer: [...] } oder { fehler: "netz" | "dienst" | "leer", text }
 */
export async function suche(text) {
  const t = s(text);
  if (t.length < 3) return { fehler: "leer", text: "Bitte mindestens Straße oder Ort eingeben." };
  const url = abfrage(t);
  if (zwischen.has(url)) return { treffer: zwischen.get(url) };
  if (typeof navigator !== "undefined" && navigator.onLine === false) return { fehler: "netz", text: "Kein Netz – Adresssuche geht nur online. Punkt von Hand setzen oder Standort übernehmen." };
  /* höchstens eine Anfrage je Sekunde */
  const warte = letzte + ABSTAND_MS - Date.now();
  if (warte > 0) await new Promise((ok) => setTimeout(ok, warte));
  letzte = Date.now();
  let antwort;
  try {
    const ab = typeof AbortController !== "undefined" ? new AbortController() : null;
    const zeit = ab ? setTimeout(() => ab.abort(), 10000) : 0;
    antwort = await fetch(url, { headers: { Accept: "application/json" }, referrerPolicy: "origin", credentials: "omit", signal: ab ? ab.signal : undefined });
    clearTimeout(zeit);
  } catch (f) {
    return { fehler: "netz", text: "Adresssuche nicht erreichbar (kein Netz oder gesperrt). Punkt von Hand setzen oder Standort übernehmen." };
  }
  if (!antwort.ok) return { fehler: "dienst", text: "Adresssuche antwortet nicht (" + antwort.status + "). Später nochmal versuchen." };
  try {
    const r = treffer(await antwort.json());
    zwischen.set(url, r);
    return { treffer: r };
  } catch (f) {
    return { fehler: "dienst", text: "Antwort der Adresssuche unlesbar." };
  }
}
