/* Speicher im Gerät (IndexedDB). Jeder Zugriff in try/catch – ohne Speicher geht die App trotzdem.
   Fassung 2 (B3, 04.12.2026): Ablagen „haeuser“ (wie bisher, Schlüssel = Hausname, neu Feld „projekt“), „projekte“,
   „aufnahmen“ (Aufmaße je Projekt), „fotos“ (je Aufnahme). Umstieg 1 → 2: vorhandene Häuser bleiben und landen im
   Projekt „Ohne Projekt“ – nichts wird gelöscht.
   Fassung 3 (Leitstand-Durchsicht 04.12.): jedes Haus hat eine eigene Kennung `id` = Projekt + „|“ + Hausname. Gleicher
   Hausname in einem zweiten Projekt ist ein eigenes Haus; im selben Projekt ersetzt eine neue Datei die alte (wie B2).
   Umstieg 1/2 → 3: alle Häuser werden in EINEM Umstiegs-Vorgang gelesen und mit Kennung in die neu angelegte Ablage
   geschrieben – geht dabei etwas schief, bricht IndexedDB den ganzen Umstieg ab und der alte Stand bleibt unverändert.
   Scheibe 3: Aufnahmen und Fotos werden gefüllt (Ablagen gab es schon ab Fassung 2, daher kein Umstieg nötig). */
const DB = "strongcad-viewer", FASSUNG = 3, ST = "haeuser", HOECHSTENS = 5;
export const OHNE = "ohne";
export const OHNE_PROJEKT = { id: OHNE, name: "Ohne Projekt", bauherr: "", adresse: "", lage: null, virtuell: true };
/** Kennung eines Hauses im Gerät */
export const schluessel = (projekt, name) => (projekt || OHNE) + "|" + name;
let dbVersprechen = null, letzterFehler = "";

function db() {
  if (!dbVersprechen) dbVersprechen = new Promise((ok, nein) => {
    let q;
    try { q = indexedDB.open(DB, FASSUNG); } catch (f) { nein(f); return; }
    q.onupgradeneeded = (ev) => {
      const d = q.result, t = q.transaction, alt = ev.oldVersion || 0;
      try {
        if (!d.objectStoreNames.contains("projekte")) d.createObjectStore("projekte", { keyPath: "id" });
        if (!d.objectStoreNames.contains("aufnahmen")) d.createObjectStore("aufnahmen", { keyPath: "id" }).createIndex("projekt", "projekt");
        if (!d.objectStoreNames.contains("fotos")) d.createObjectStore("fotos", { keyPath: "id" }).createIndex("aufnahme", "aufnahme");
        if (!d.objectStoreNames.contains(ST)) { d.createObjectStore(ST, { keyPath: "id" }); return; }
        if (alt < 3) {
          /* Häuser aus Fassung 1/2 (Schlüssel = Hausname): lesen, Ablage mit Kennung neu anlegen, alle zurückschreiben.
             Fassung 1 hatte kein Projekt → „Ohne Projekt“. */
          const g = t.objectStore(ST).getAll();
          g.onsuccess = () => {
            const alle = g.result || [];
            d.deleteObjectStore(ST);
            const neu = d.createObjectStore(ST, { keyPath: "id" });
            for (const v of alle) { v.projekt = v.projekt || OHNE; v.id = schluessel(v.projekt, v.name); neu.put(v); }
          };
        }
      } catch (f) { letzterFehler = "Umstieg des Speichers: " + (f && f.message ? f.message : f); try { t.abort(); } catch (g) { /* schon zu */ } }
    };
    q.onsuccess = () => {
      const d = q.result;
      /* ein neuerer Stand der App in einem anderen Fenster will umsteigen: Verbindung freigeben */
      d.onversionchange = () => { try { d.close(); } catch (f) { /* zu */ } dbVersprechen = null; };
      ok(d);
    };
    q.onerror = () => nein(q.error);
    q.onblocked = () => { letzterFehler = "Die App ist noch in einem anderen Fenster offen – bitte dort schließen, dann neu öffnen."; nein(new Error(letzterFehler)); };
  }).catch((f) => { dbVersprechen = null; if (!letzterFehler) letzterFehler = String(f && f.message ? f.message : f); throw f; });
  return dbVersprechen;
}

/** Meldung, falls der Speicher nicht ging (leer = alles gut). */
export const fehler = () => letzterFehler;

function vorgang(modus, arbeit, ablage = ST) {
  return db().then((d) => new Promise((ok, nein) => {
    let t, erg;
    try { t = d.transaction(ablage, modus); erg = arbeit(t.objectStore(ablage)); } catch (f) { nein(f); return; }
    t.oncomplete = () => ok(erg && "result" in erg ? erg.result : undefined);
    t.onerror = () => nein(t.error); t.onabort = () => nein(t.error);
  }));
}

/* ---------- Häuser ---------- */
/** Häuser, neuestes zuerst; mit projekt nur die dieses Projekts (ohne Fehler: leere Liste). */
export async function liste(projekt) {
  try {
    const alle = (await vorgang("readonly", (s) => s.getAll())) || [];
    return alle.filter((e) => !projekt || (e.projekt || OHNE) === projekt).sort((a, b) => (b.geoeffnet || 0) - (a.geoeffnet || 0));
  } catch (f) { return []; }
}

/** Haus speichern (Kennung aus Projekt + Name); gleicher Name im selben Projekt ersetzt den alten Eintrag, in einem anderen
    Projekt nicht. Nur in „Ohne Projekt“ gilt wie bisher: mehr als 5 → ältestes fällt heraus. Häuser in einem Projekt werden
    nie von selbst entfernt. */
export async function speichere(eintrag) {
  try {
    if (!eintrag.projekt) eintrag.projekt = OHNE;
    eintrag.id = schluessel(eintrag.projekt, eintrag.name);
    await vorgang("readwrite", (s) => s.put(eintrag));
    if (eintrag.projekt === OHNE) for (const alt of (await liste(OHNE)).slice(HOECHSTENS)) await entferne(alt.id);
    return true;
  } catch (f) { return false; }
}

/** Haus über seine Kennung (id) */
export async function hole(id) {
  try { return await vorgang("readonly", (s) => s.get(id)); } catch (f) { return null; }
}

export async function entferne(id) {
  try { await vorgang("readwrite", (s) => s.delete(id)); return true; } catch (f) { return false; }
}

/** Felder eines Eintrags ergänzen (Vorschaubild, Fotos, Zeitpunkt). */
export async function ergaenze(id, felder) {
  try {
    const e = await hole(id); if (!e) return false;
    Object.assign(e, felder);
    await vorgang("readwrite", (s) => s.put(e));
    return true;
  } catch (f) { return false; }
}

/* ---------- Projekte ---------- */
/** Alle angelegten Projekte, zuletzt geändert zuerst („Ohne Projekt“ ist nicht dabei – das gibt es immer). */
export async function projekte() {
  try {
    const alle = (await vorgang("readonly", (s) => s.getAll(), "projekte")) || [];
    return alle.sort((a, b) => (b.geaendert || 0) - (a.geaendert || 0));
  } catch (f) { return []; }
}
export async function holeProjekt(id) {
  if (!id || id === OHNE) return OHNE_PROJEKT;
  try { return (await vorgang("readonly", (s) => s.get(id), "projekte")) || null; } catch (f) { return null; }
}
export async function speichereProjekt(p) {
  try { p.geaendert = Date.now(); await vorgang("readwrite", (s) => s.put(p), "projekte"); return true; } catch (f) { return false; }
}

/* ---------- Aufnahmen (Aufmaße) – ab Scheibe 3 gefüllt ---------- */
export async function aufnahmen(projekt) {
  try {
    const alle = (await vorgang("readonly", (s) => s.index("projekt").getAll(projekt), "aufnahmen")) || [];
    return alle.sort((a, b) => (b.geaendert || 0) - (a.geaendert || 0));
  } catch (f) { return []; }
}
export async function holeAufnahme(id) {
  try { return (await vorgang("readonly", (s) => s.get(id), "aufnahmen")) || null; } catch (f) { return null; }
}
export async function speichereAufnahme(a) {
  try { a.geaendert = Date.now(); await vorgang("readwrite", (s) => s.put(a), "aufnahmen"); return true; } catch (f) { return false; }
}

/* ---------- Fotos (Scheibe 3): je Foto ein Eintrag mit JPEG-Blob, Kennung = Aufnahme + „-“ + Nummer (5-stellig) ---------- */
export const fotoId = (aufnahme, nr) => aufnahme + "-" + String(nr).padStart(5, "0");
/** Foto und Zähler der Aufnahme in EINEM Vorgang schreiben – entweder beides oder nichts. */
export async function speichereFoto(foto, aufnahme) {
  try {
    const d = await db();
    await new Promise((ok, nein) => {
      const t = d.transaction(["fotos", "aufnahmen"], "readwrite");
      t.objectStore("fotos").put(foto);
      aufnahme.geaendert = Date.now(); t.objectStore("aufnahmen").put(aufnahme);
      t.oncomplete = () => ok(); t.onerror = () => nein(t.error); t.onabort = () => nein(t.error || new Error("abgebrochen"));
    });
    return true;
  } catch (f) { letzterFehler = "Foto ließ sich nicht speichern: " + (f && f.message ? f.message : f); return false; }
}
/** Zahl der Fotos einer Aufnahme (gezählt im Speicher, nicht aus dem Zähler). */
export async function fotoZahl(aufnahme) {
  try { return (await vorgang("readonly", (s) => s.index("aufnahme").count(aufnahme), "fotos")) || 0; } catch (f) { return 0; }
}
/** Letztes Foto einer Aufnahme (höchste Nummer) – für das Geisterbild. */
export async function letztesFoto(aufnahme) {
  try {
    const d = await db();
    return await new Promise((ok, nein) => {
      const t = d.transaction("fotos"), q = t.objectStore("fotos").openCursor(IDBKeyRange.bound(aufnahme + "-", aufnahme + "-￿"), "prev");
      q.onsuccess = () => ok(q.result ? q.result.value : null); q.onerror = () => nein(q.error);
    });
  } catch (f) { return null; }
}
/** Alle Fotos einer Aufnahme, nach Nummer (für die Übersicht) */
export async function fotosVon(aufnahme) {
  try {
    const r = (await vorgang("readonly", (s) => s.index("aufnahme").getAll(aufnahme), "fotos")) || [];
    return r.sort((a, b) => (a.nr || 0) - (b.nr || 0));
  } catch (f) { return []; }
}
/** Mittlere Fotogröße (Byte) über alle Fotos im Gerät; null = noch keine Fotos */
export async function fotoMittel() {
  try {
    const d = await db();
    return await new Promise((ok, nein) => {
      let n = 0, summe = 0;
      const q = d.transaction("fotos").objectStore("fotos").openCursor();
      q.onsuccess = () => { const c = q.result; if (!c) { ok(n ? summe / n : null); return; } n++; summe += c.value.groesse || 0; c.continue(); };
      q.onerror = () => nein(q.error);
    });
  } catch (f) { return null; }
}

/* ---------- Gerätespeicher: belegt/frei und „dauerhaft“ (persist) ---------- */
/** { belegt, frei, dauerhaft: true|false|null, angefragt: true|false|null } – null = vom Browser nicht unterstützt. */
export async function speicherStand(anfragen) {
  const r = { belegt: null, frei: null, dauerhaft: null, angefragt: null };
  try {
    const sm = navigator.storage;
    if (sm && sm.estimate) { const e = await sm.estimate(); r.belegt = e.usage || 0; r.frei = e.quota != null ? Math.max(0, e.quota - (e.usage || 0)) : null; }
    if (sm && sm.persisted) r.dauerhaft = await sm.persisted();
    if (anfragen && sm && sm.persist && !r.dauerhaft) { r.angefragt = await sm.persist(); r.dauerhaft = r.angefragt; }
  } catch (f) { /* Browser ohne Speicher-Schnittstelle */ }
  return r;
}

/** kleine Merker (Hinweis schon gesehen, letztes Projekt) – localStorage nur in try/catch */
export function merker(schluessel, wert) {
  try {
    if (wert === undefined) return localStorage.getItem("scv:" + schluessel);
    localStorage.setItem("scv:" + schluessel, String(wert));
  } catch (f) { /* ohne Speicher */ }
  return null;
}
