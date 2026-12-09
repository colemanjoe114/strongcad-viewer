/* StrongCAD Viewer – Aufnahmeprotokoll `aufnahme.json` Format 1 (Spec B3 Abschnitt 2) und Abgleich-Stand (B3 Scheibe 10).
   Reines Modul ohne Oberfläche (läuft auch in Node): baut das Protokoll aus Projekt, Aufmaß und Fotos, prüft es gegen
   Format 1 (jedes Pflichtfeld da, Wert darf null sein) und liefert die Stand-Texte je Aufmaß und Projekt.
   Regeln aus der Spec: Felder ohne Wert = null, nie weglassen; neue Felder nur hinzufügen. */
import { ANNAHME } from "./plan.js";

export const APP_STAND = "scv-19";          /* gleich wie STAND in sw.js (Prüfstand vergleicht) */
export const FORMAT = "strongcad-aufnahme", VERSION = 1;

const n = (v) => (v === undefined ? null : v);
const zahl = (v) => (typeof v === "number" && isFinite(v) ? v : null);
const r3 = (v) => (zahl(v) == null ? null : Math.round(v * 1000) / 1000);
const pkt = (p) => (Array.isArray(p) && p.length >= 2 ? [zahl(p[0]), zahl(p[1])] : null);
const pkte = (l) => (Array.isArray(l) ? l.map(pkt) : null);

/** ISO-8601 mit Zeitzone (Ortszeit), z. B. 2026-12-07T15:10:00+01:00 */
export function isoZeit(d = new Date()) {
  const z = (x) => String(Math.abs(x)).padStart(2, "0"), o = -d.getTimezoneOffset();
  return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + "T" + z(d.getHours()) + ":" + z(d.getMinutes()) + ":" + z(d.getSeconds()) +
    (o >= 0 ? "+" : "-") + z(Math.trunc(o / 60)) + ":" + z(o % 60);
}

/* Umriss-Quelle der App → Format 1 (strongcad|3d-gebaeude|hand). Die Haus-Datei kommt aus StrongCAD → „strongcad“;
   die genaue Herkunft steht zusätzlich in bereich.umriss_herkunft. */
const UMRISS_QUELLE = { projektpaket: "strongcad", "haus-datei": "strongcad", hand: "hand", "3d-gebaeude": "3d-gebaeude" };

/**
 * Protokoll bauen.
 * x: { projekt, aufnahme, fotos: [{ …Foto-Eintrag, sha256 }], haeuser: [{ name, umriss }], gesichert: ISO-Zeit | null }
 */
export function baueProtokoll(x) {
  const p = x.projekt || {}, a = x.aufnahme || {}, b = a.bereich || null, pl = a.plan || null;
  const l = p.lage || null, lo = p.lokal || null;
  const hausMitUmriss = (x.haeuser || []).find((h) => Array.isArray(h.umriss)) || (x.haeuser || [])[0] || null;
  const um = b && b.umriss ? b.umriss : null;
  const bereich = b ? {
    umriss_quelle: um ? n(UMRISS_QUELLE[um.quelle]) || um.quelle || null : null,
    umriss_herkunft: um ? n(um.quelle) : null,
    umriss: um ? pkte(um.p) : null,
    wand: b.wand ? [pkt(b.wand.a), pkt(b.wand.b)] : null,
    flaeche: b.flaeche ? pkte(b.flaeche) : null,
    stelle: b.detail ? pkt(b.detail) : null,
    raum: b.raum ? { name: b.raum.dach ? "Dachstuhl" : "Raum", b: zahl(b.raum.laenge), t: zahl(b.raum.breite), h: zahl(b.raum.hoehe), quelle: "hand" } : null,
    gesperrt: Array.isArray(b.gesperrt) ? b.gesperrt.map((z) => ({ name: n(z.name), form: n(z.form), punkte: pkte(z.punkte), quelle: n(z.quelle) })) : [],
  } : { umriss_quelle: null, umriss_herkunft: null, umriss: null, wand: null, flaeche: null, stelle: null, raum: null, gesperrt: [] };
  const plan = {
    regel: { abstand_m: ANNAHME.ABSTAND, ueberdeckung_ziel: ANNAHME.UEBERDECKUNG, reihen: ANNAHME.FOTOS_JE_STANDPUNKT, bildbreite_bei_8m: r3(8 * ANNAHME.BILDBREITE_JE_M), stand: "annahme" },
    standpunkte: pl && Array.isArray(pl.punkte) ? pl.punkte.map((q) => ({
      id: n(q.id), seite: n(q.seite), x: zahl(q.x), y: zahl(q.y), blick_grad: zahl(q.blick_grad), hoehen: Array.isArray(q.hoehen) ? q.hoehen : null,
      schraeg: !!q.schraeg, status: n(q.status), grund: n(q.grund), fotos: zahl(q.fotos), gruen: zahl(q.gruen), soll: zahl(q.soll),
    })) : [],
    luecken: pl && Array.isArray(pl.luecken) ? pl.luecken.map((q) => ({ seite: n(q.seite), laenge_m: zahl(q.laenge_m), zwischen: Array.isArray(q.zwischen) ? q.zwischen : null, weg: n(q.weg) })) : [],
  };
  const k = a.kamera || {};
  const fotos = (x.fotos || []).map((f) => ({
    datei: n(f.datei), sha256: n(f.sha256), standpunkt: n(f.standpunkt), reihe: zahl(f.reihe), zeit: n(f.zeit),
    gps: f.gps ? { lat: zahl(f.gps.lat), lon: zahl(f.gps.lon), genau_m: zahl(f.gps.genau_m), hoehe: zahl(f.gps.hoehe) } : null,
    kompass_grad: zahl(f.kompass_grad), kompass_genau_grad: zahl(f.kompass_genau_grad),
    neigung: f.neigung ? { nicken_grad: zahl(f.neigung.nicken_grad), rollen_grad: zahl(f.neigung.rollen_grad) } : null,
    ueberdeckung: f.ueberdeckung ? { zu: n(f.ueberdeckung.zu), wert: zahl(f.ueberdeckung.wert), verfahren: n(f.ueberdeckung.verfahren) } : null,
    schaerfe: f.schaerfe ? { wert: zahl(f.schaerfe.wert), ok: n(f.schaerfe.ok) } : null,
    helligkeit: f.helligkeit ? { mittel: zahl(f.helligkeit.mittel), ueber: zahl(f.helligkeit.ueber), ok: n(f.helligkeit.ok) } : null,
    ruhig: n(f.ruhig), gruen_beim_ausloesen: n(f.gruen_beim_ausloesen),
    breite: zahl(f.breite), hoehe: zahl(f.hoehe), groesse: zahl(f.groesse), nr: zahl(f.nr),
  }));
  return {
    format: FORMAT, version: VERSION,
    app: { name: "StrongCAD Viewer", stand: APP_STAND },
    aufnahme_id: n(a.id), name: n(a.name),
    projekt: {
      id: n(p.id), name: n(p.name), bauherr: n(p.bauherr), adresse: n(p.adresse),
      lage: l ? { lat: zahl(l.lat), lon: zahl(l.lon), genau_m: zahl(l.genau_m), quelle: n(l.quelle), bestaetigt: !!l.bestaetigt } : null,
      lokal: { lat: lo ? zahl(lo.lat) : null, lon: lo ? zahl(lo.lon) : null, drehung_grad: lo ? zahl(lo.drehung_grad) : null },
      haus_datei: hausMitUmriss ? n(hausMitUmriss.name) : null,
    },
    art: n(a.art),
    bereich, plan,
    kamera: { geraet: n(k.geraet), breite: zahl(k.breite), hoehe: zahl(k.hoehe), zoom: zahl(k.zoom), brennweite_kb_mm: zahl(k.brennweite_kb_mm) },
    fotos,
    pruefmasse: (Array.isArray(a.pruefmasse) ? a.pruefmasse : []).map((m) => ({ id: n(m.id), von: n(m.von), bis: n(m.bis), text: n(m.text), gemessen_m: zahl(m.gemessen_m), werkzeug: n(m.werkzeug), zeit: n(m.zeit) })),
    zielmarken: (Array.isArray(a.zielmarken) ? a.zielmarken : []).map((z) => ({ id: n(z.id), seite: n(z.seite), lage: n(z.lage), geklebt: !!z.geklebt })),
    pruefung: a.pruefung || null,
    status: { fertig: !!a.fertig, angelegt: a.angelegt ? isoZeit(new Date(a.angelegt)) : null, beendet: n(a.beendet), gesichert: n(x.gesichert), quittung: null },
    auswertung: null,
  };
}

/* ---------- Prüfung gegen Format 1: jedes Pflichtfeld vorhanden (null erlaubt), Grundtypen ---------- */
const PFLICHT = {
  "": ["format", "version", "app", "aufnahme_id", "projekt", "art", "bereich", "plan", "kamera", "fotos", "pruefmasse", "zielmarken", "status", "auswertung"],
  app: ["name", "stand"],
  projekt: ["id", "name", "bauherr", "lage", "lokal", "haus_datei"],
  "projekt.lage": ["lat", "lon", "genau_m", "quelle", "bestaetigt"],
  "projekt.lokal": ["lat", "lon", "drehung_grad"],
  bereich: ["umriss_quelle", "umriss", "wand", "flaeche", "stelle", "raum", "gesperrt"],
  "bereich.raum": ["name", "b", "t", "h", "quelle"],
  "bereich.gesperrt[]": ["name", "form", "punkte", "quelle"],
  plan: ["regel", "standpunkte", "luecken"],
  "plan.regel": ["abstand_m", "ueberdeckung_ziel", "reihen", "bildbreite_bei_8m"],
  "plan.standpunkte[]": ["id", "seite", "x", "y", "blick_grad", "hoehen", "schraeg", "status", "grund"],
  "plan.luecken[]": ["seite", "laenge_m", "zwischen", "weg"],
  kamera: ["geraet", "breite", "hoehe", "zoom", "brennweite_kb_mm"],
  "fotos[]": ["datei", "sha256", "standpunkt", "reihe", "zeit", "gps", "kompass_grad", "kompass_genau_grad", "neigung", "ueberdeckung", "schaerfe", "helligkeit", "ruhig", "gruen_beim_ausloesen"],
  "fotos[].gps": ["lat", "lon", "genau_m", "hoehe"],
  "fotos[].neigung": ["nicken_grad", "rollen_grad"],
  "fotos[].ueberdeckung": ["zu", "wert", "verfahren"],
  "fotos[].schaerfe": ["wert", "ok"],
  "fotos[].helligkeit": ["mittel", "ueber", "ok"],
  "pruefmasse[]": ["id", "von", "bis", "text", "gemessen_m", "werkzeug", "zeit"],
  "zielmarken[]": ["id", "seite", "lage", "geklebt"],
  status: ["fertig", "gesichert", "quittung"],
};
const LISTEN = new Set(["fotos", "pruefmasse", "zielmarken", "bereich.gesperrt", "plan.standpunkte", "plan.luecken"]);

/** Mängel gegen Format 1 (leer = in Ordnung). Auch für fremde Dateien (z. B. aus StrongCAD) nutzbar. */
export function pruefeFormat1(j) {
  const M = [];
  if (!j || typeof j !== "object" || Array.isArray(j)) return ["kein JSON-Objekt"];
  if (j.format !== FORMAT) M.push("format ist nicht „" + FORMAT + "“");
  if (j.version !== VERSION) M.push("version ist nicht " + VERSION);
  const geh = (obj, pfad, schluessel) => {
    const felder = PFLICHT[schluessel];
    if (!felder) return;
    for (const f of felder) {
      const ort = (pfad ? pfad + "." : "") + f;
      if (!(f in obj) || obj[f] === undefined) { M.push("fehlt: " + ort); continue; }
      const v = obj[f], sk = (schluessel ? schluessel + "." : "") + f;
      if (LISTEN.has(sk.replace(/\[\]/g, ""))) {
        if (!Array.isArray(v)) { M.push("keine Liste: " + ort); continue; }
        v.forEach((e, i) => { if (!e || typeof e !== "object") M.push("Eintrag kein Objekt: " + ort + "[" + i + "]"); else geh(e, ort + "[" + i + "]", sk + "[]"); });
      } else if (v !== null && typeof v === "object" && !Array.isArray(v)) geh(v, ort, sk);
    }
  };
  geh(j, "", "");
  if (Array.isArray(j.fotos)) j.fotos.forEach((f, i) => {
    if (f && f.sha256 != null && !/^[0-9a-f]{64}$/.test(f.sha256)) M.push("sha256 ungültig: fotos[" + i + "]");
    if (f && f.zeit != null && !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?([+-]\d\d:\d\d|Z)$/.test(f.zeit)) M.push("zeit nicht ISO 8601 mit Zone: fotos[" + i + "]");
  });
  return M;
}

/** projekt.json (nur für in der App angelegte Projekte) */
export function projektJson(p) {
  return { format: "strongcad-projekt", version: 1, id: n(p.id), name: n(p.name), bauherr: n(p.bauherr), adresse: n(p.adresse),
    lage: p.lage ? { lat: zahl(p.lage.lat), lon: zahl(p.lage.lon), genau_m: zahl(p.lage.genau_m), quelle: n(p.lage.quelle), bestaetigt: !!p.lage.bestaetigt } : null,
    umgebung: p.umgebung || null, quelle: n(p.quelle), angelegt: p.angelegt ? isoZeit(new Date(p.angelegt)) : null };
}

/** Dateiname der ZIP: Projekt + Aufmaß-Kennung, nur sichere Zeichen */
export function zipName(p, a) {
  const s = (t) => String(t || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return (s(p && p.name) || "Projekt") + "_" + (s(a && a.id) || "aufmass") + ".zip";
}

/* ---------- Stand je Aufmaß und Projekt ---------- */
/** gesichert und seitdem kein neues Foto */
export const gesichertAktuell = (a) => !!(a && a.gesichert && a.gesichert.zeit && (a.gesichert.n || 0) === (a.n || 0) && (a.n || 0) > 0);
export function kurzDatum(t) {
  try { const d = new Date(t); return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) + " " + d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }); } catch (f) { return ""; }
}
/** Übertragungs-Stand eines Aufmaßes: { k: ok|mi|gr, t } */
export function uebertragStand(a) {
  if (!a || !(a.n > 0)) return { k: "gr", t: "noch keine Fotos" };
  if (a.quittung) return { k: "ok", t: "in StrongCAD ✓" };
  if (gesichertAktuell(a)) return { k: "ok", t: "gesichert " + kurzDatum(a.gesichert.zeit) };
  if (a.gesichert && a.gesichert.zeit) return { k: "mi", t: "Fotos noch nicht übertragen · " + ((a.n || 0) - (a.gesichert.n || 0)) + " neu seit " + kurzDatum(a.gesichert.zeit) };
  return { k: "mi", t: "Fotos noch nicht übertragen" };
}
/** Stand eines Projekts aus seinen Aufmaßen: abgeglichen · Fotos noch nicht übertragen · gesichert <Datum> · noch nicht in StrongCAD */
export function projektStand(p, aufnahmen) {
  if (!p || p.virtuell) return null;
  const mit = (aufnahmen || []).filter((a) => a.n > 0);
  if (mit.some((a) => !a.quittung && !gesichertAktuell(a))) return { k: "mi", t: "Fotos noch nicht übertragen" };
  if (mit.length && mit.every((a) => a.quittung)) return { k: "ok", t: "abgeglichen" };
  if (mit.length) {
    const z = mit.map((a) => a.gesichert && a.gesichert.zeit).filter(Boolean).sort().pop();
    return { k: "ok", t: "gesichert " + kurzDatum(z) + " – in StrongCAD laden" };
  }
  if (p.abgleich === "ok") return { k: "ok", t: "abgeglichen" };
  return { k: "mi", t: "noch nicht in StrongCAD" };
}
