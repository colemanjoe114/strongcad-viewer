/* StrongCAD Viewer – „In Dateien sichern“ und Seite „Abgleich mit StrongCAD“ (B3 Scheibe 10, Muster Entwurf 1183).
   Sichern: Aufmaß → aufnahme.json (Format 1) + fotos/<id>.jpg (+ projekt.json bei in der App angelegten Projekten) als
   ZIP ohne Packen → Teilen-Blatt (navigator.share mit Datei, am iPhone „In Dateien sichern“); Rückfall Herunterladen.
   Jedes Foto wird genau einmal gelesen (SHA-256 fürs Protokoll + CRC32 für die ZIP), die ZIP verweist nur auf die Foto-Blobs.
   Erst nach erfolgreichem Teilen/Herunterladen steht im Aufmaß `gesichert` (Zeit, Fotozahl, Datei) – „übertragen“ heißt es
   erst mit der Quittung aus StrongCAD (Scheibe 11). */
import * as Speicher from "./speicher.js";
import { IC, esc, groesseText } from "./start.js";
import { crc32, baueZip } from "./zip.js";
import { baueProtokoll, projektJson, zipName, isoZeit, pruefeFormat1, uebertragStand, projektStand, kurzDatum } from "./protokoll.js";

const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * ZIP eines Aufmaßes bauen (ohne Teilen).
 * o.onFortschritt(i, n, text)
 * Rückgabe { datei: File|Blob, name, groesse, n, protokoll, zeit }
 */
export async function baueAufmassZip(aufnahmeId, o = {}) {
  const a = await Speicher.holeAufnahme(aufnahmeId);
  if (!a) throw new Error("Dieses Aufmaß ist nicht mehr im Gerät.");
  const p = (await Speicher.holeProjekt(a.projekt)) || { id: a.projekt };
  const haeuser = await Speicher.liste(a.projekt);
  const fotos = await Speicher.fotosVon(a.id);
  const eintraege = [], mitSumme = [], jetzt = new Date();
  for (let i = 0; i < fotos.length; i++) {
    const f = fotos[i];
    if (!f.blob) throw new Error("Foto " + f.nr + " fehlt im Gerät.");
    let buf = await f.blob.arrayBuffer();
    const sha = hex(await crypto.subtle.digest("SHA-256", buf)), crc = crc32(new Uint8Array(buf)), groesse = buf.byteLength;
    buf = null;
    mitSumme.push(Object.assign({}, f, { blob: undefined, sha256: sha }));
    eintraege.push({ name: f.datei || "fotos/" + f.id + ".jpg", daten: f.blob, crc, groesse, zeit: f.zeit ? new Date(f.zeit) : jetzt });
    if (o.onFortschritt) o.onFortschritt(i + 1, fotos.length, "Prüfsummen");
  }
  const zeit = isoZeit(jetzt);
  const protokoll = baueProtokoll({ projekt: p, aufnahme: a, fotos: mitSumme, haeuser, gesichert: zeit });
  const maengel = pruefeFormat1(protokoll);
  if (maengel.length) throw new Error("Protokoll unvollständig: " + maengel.slice(0, 3).join(", "));
  const vorne = [{ name: "aufnahme.json", daten: JSON.stringify(protokoll, null, 1), zeit: jetzt }];
  if (p.quelle === "app") vorne.push({ name: "projekt.json", daten: JSON.stringify(projektJson(p), null, 1), zeit: jetzt });
  const zip = await baueZip([...vorne, ...eintraege]);
  const name = zipName(p, a);
  let datei = zip.blob;
  try { datei = new File([zip.blob], name, { type: "application/zip" }); } catch (f) { /* alter Browser: Blob */ }
  return { datei, name, groesse: zip.groesse, n: fotos.length, protokoll, zeit, eintraege: zip.eintraege };
}

/** Teilen-Blatt bzw. Herunterladen. weg: "teilen" | "laden". Ergebnis: "geteilt" | "geladen" | "abgebrochen" | "nochmal" */
export async function gibAus(z, weg) {
  if (weg === "teilen") {
    try {
      const daten = { files: [z.datei], title: z.name };
      if (navigator.share && (!navigator.canShare || navigator.canShare(daten))) {
        await navigator.share(daten);
        return "geteilt";
      }
    } catch (f) {
      if (f && f.name === "AbortError") return "abgebrochen";
      if (f && f.name === "NotAllowedError") return "nochmal";     /* Tipp zu lange her (ZIP bauen dauerte) – neuer Tipp nötig */
      /* sonst: Rückfall Herunterladen */
    }
  }
  const url = URL.createObjectURL(z.datei), l = document.createElement("a");
  l.href = url; l.download = z.name; l.rel = "noopener"; l.style.display = "none";
  document.body.appendChild(l); l.click(); l.remove();
  setTimeout(() => { try { URL.revokeObjectURL(url); } catch (f) { /* weg */ } }, 120000);
  return "geladen";
}

/** Merkt „gesichert“ im Aufmaß */
async function merkeGesichert(aufnahmeId, z, weg) {
  const a = await Speicher.holeAufnahme(aufnahmeId); if (!a) return false;
  a.gesichert = { zeit: z.zeit, n: z.n, datei: z.name, groesse: z.groesse, weg };
  return Speicher.speichereAufnahme(a);
}

/**
 * Ganzer Ablauf mit Blatt: Fortschritt, Teilen, ggf. zweiter Tipp, Meldung.
 * o: { geraet, toast, onFertig(ergebnis) }. Esc/✕/daneben = abbrechen (nichts gemerkt).
 */
export function sichernAblauf(root, aufnahmeId, o = {}) {
  const hg = document.createElement("div"), b = document.createElement("div");
  hg.className = "mh-hg"; b.className = "mh zipb"; b.setAttribute("role", "dialog"); b.setAttribute("aria-label", "In Dateien sichern");
  b.innerHTML = '<div class="bk"><div class="bt">In Dateien sichern</div><button class="x" type="button" data-z="zu" aria-label="Schließen">' + IC.x + "</button></div>" +
    '<p class="mh-t zipt" role="status">ZIP wird gebaut …</p><div class="zipbalken"><i style="width:0%"></i></div><div class="kn2q zipk"></div>';
  root.appendChild(hg); root.appendChild(b);
  const t = b.querySelector(".zipt"), balken = b.querySelector(".zipbalken i"), kn = b.querySelector(".zipk");
  let aus = false, zip = null;
  const weg = o.geraet === "rechner" ? "laden" : "teilen";   /* am Computer: Herunterladen statt Windows-Teilen */
  const ende = (erg) => { if (aus) return; aus = true; removeEventListener("keydown", taste, true); hg.remove(); b.remove(); if (o.onFertig) o.onFertig(erg); };
  const taste = (ev) => { if (ev.key === "Escape") { ev.stopImmediatePropagation(); ev.preventDefault(); ende("abgebrochen"); } };
  addEventListener("keydown", taste, true);
  hg.addEventListener("pointerdown", (ev) => { ev.preventDefault(); ende("abgebrochen"); });
  const ausgeben = async () => {
    const r = await gibAus(zip, weg);
    if (aus) return;
    if (r === "nochmal") { zeigeKnopf(); return; }
    if (r === "abgebrochen") { t.textContent = "Nicht gesichert – Teilen abgebrochen."; zeigeKnopf(); return; }
    await merkeGesichert(aufnahmeId, zip, r);
    if (o.toast) o.toast(r === "geteilt" ? "Gesichert: " + zip.name : "ZIP heruntergeladen: " + zip.name + " – in StrongCAD laden.", 3600);
    ende(r);
  };
  const zeigeKnopf = () => {
    if (!/abgebrochen/.test(t.textContent)) t.textContent = "ZIP fertig · " + zip.n + (zip.n === 1 ? " Foto" : " Fotos") + " · " + groesseText(zip.groesse) + ".";
    kn.innerHTML = '<button class="knopf" type="button" data-z="los">' + (weg === "laden" ? "Herunterladen" : "Jetzt sichern") + "</button>";
    try { kn.querySelector("button").focus({ preventScroll: true }); } catch (f) { /* alt */ }
  };
  b.addEventListener("click", (ev) => {
    const k = ev.target.closest("[data-z]"); if (!k) return;
    if (k.dataset.z === "zu") ende("abgebrochen");
    else if (k.dataset.z === "los" && zip) { kn.innerHTML = ""; ausgeben(); }
  });
  const t0 = Date.now();
  baueAufmassZip(aufnahmeId, { onFortschritt: (i, n) => { if (!aus) { t.textContent = "ZIP wird gebaut … Foto " + i + " von " + n; balken.style.width = Math.round((i / Math.max(1, n)) * 100) + "%"; } } })
    .then((z) => {
      zip = z; if (aus) return;
      balken.style.width = "100%";
      /* kurz: gleich ausgeben (Tipp gilt noch); lang (iOS lässt Teilen nur kurz nach dem Tipp zu): zweiter Tipp.
         Herunterladen am Computer braucht keinen frischen Tipp – gleich los. */
      if (weg === "laden" || Date.now() - t0 < 1500) ausgeben(); else zeigeKnopf();
    })
    .catch((f) => { if (aus) return; t.textContent = "Nicht gesichert: " + (f && f.message ? f.message : f); kn.innerHTML = '<button class="knopf zw" type="button" data-z="zu">Schließen</button>'; });
  return { stop: () => ende("abgebrochen"), _zip: () => zip };
}

/* ---------- Seite „Abgleich mit StrongCAD“ ---------- */
const UMG_ARTEN = [["gelaende", "Gelände"], ["luftbild", "Luftbild"], ["gebaeude", "3D-Gebäude"], ["laser", "Laser"]];
const pk = (k) => '<span class="pk ' + k + '"></span>';

/** d = ladeDaten(…) (projekt, haeuser, aufnahmen) */
export function abgleichHtml(d, o = {}) {
  const p = d.projekt, ps = projektStand(p, d.aufnahmen) || { k: "gr", t: "" };
  const zeile = (ic, titel, sub, k, st) => '<div class="zeile ruhig"><span class="th kam-th">' + ic + '</span><span class="zt"><b>' + esc(titel) + "</b><i>" + esc(sub) + (st ? " · " + pk(k) + esc(st) : "") + "</i></span></div>";
  const hin = d.haeuser.length
    ? d.haeuser.map((h) => zeile(IC.datei, "Haus-Datei " + h.name, "für den Viewer · " + groesseText(h.groesse || 0), "ok", "im Gerät")).join("")
    : zeile(IC.datei, "Haus-Datei", "kommt mit dem Projektpaket aus StrongCAD", "gr", "noch nichts da");
  const umr = p.umriss ? zeile(IC.haus, "Umriss für den Aufnahmeplan", "aus dem Projektpaket", "ok", "im Gerät")
    : d.haeuser.some((h) => Array.isArray(h.umriss)) ? zeile(IC.haus, "Umriss für den Aufnahmeplan", "aus der Haus-Datei gemessen", "ok", "im Gerät")
      : zeile(IC.haus, "Umriss für den Aufnahmeplan", "kommt mit dem Projektpaket", "gr", "noch nichts da");
  const lageS = p.lage && p.lage.quelle === "strongcad" ? zeile(IC.ort, "Baustellen-Lage", "aus StrongCAD", "ok", "aktuell") : "";
  const ausApp = p.quelle === "app";
  const zur = (ausApp ? zeile(IC.plus, "Projekt", (p.name || "") + " · " + (p.bauherr || "–"), "mi", "geht mit dem nächsten Aufmaß-ZIP mit") +
      zeile(IC.ort, "Baustellen-Lage", p.lage && p.lage.lat != null ? (p.lage.quelle === "gps" ? "vom Handy ±" + Math.round(p.lage.genau_m || 0) + " m" : p.lage.quelle === "adresse" ? "aus der Adresse" : "von Hand gesetzt") : "noch keine Lage", "mi", "noch nicht in StrongCAD") : "") +
    (d.aufnahmen.length ? d.aufnahmen.map((a) => {
      const s = uebertragStand(a), sub = (a.n || 0) + ((a.n || 0) === 1 ? " Foto" : " Fotos") + " · " + (a.fertig ? "fertig" : "in Arbeit");
      if (!(a.n > 0)) return zeile(IC.kam, a.name, sub, s.k, s.t);
      /* „sichern“ als eigene Zeile im Textblock (Handy: keine Spalte, die den Titel abschneidet) */
      return '<button class="zeile zsich" type="button" data-a="sichern" data-id="' + esc(a.id) + '"><span class="th kam-th">' + IC.kam + '</span><span class="zt"><b>' + esc(a.name) + "</b><i>" + esc(sub) + "</i><i>" + pk(s.k) + esc(s.t) + "</i>" +
        '<span class="sichern-t">' + (s.k === "ok" ? "Nochmal sichern" : "In Dateien sichern") + "</span></span>" + IC.vor + "</button>";
    }).join("") : '<div class="leer">Noch kein Aufmaß in diesem Projekt.</div>');
  const u = p.umgebung || {}, uan = u.in_strongcad_laden != null ? u.in_strongcad_laden : u.an;
  const umg = UMG_ARTEN.map(([k, t]) => zeile(IC.welt, t, uan && (!u.arten || u.arten[k] !== false) ? "kommt mit dem Projektpaket aus StrongCAD" : "nicht gewählt", "gr", uan && (!u.arten || u.arten[k] !== false) ? "noch nichts da" : "")).join("");
  return '<div class="ap" data-s="abgleich"><div class="ak"><div class="mitte"><button class="zur" type="button" data-a="start">' + IC.zur + "Start</button>" +
    '<h1>Abgleich mit StrongCAD</h1><div class="sub">' + esc(p.name) + (ps.t ? " · " + pk(ps.k) + esc(ps.t) : "") + "</div></div></div>" +
    '<div class="netz">' + IC.kein + "<span>Kein Netz – macht nichts: gesichert wird als Datei im Gerät.</span></div>" +
    '<div class="ain"><div class="mitte">' +
    '<div class="zl">Von StrongCAD in die App</div><div class="liste">' + hin + umr + lageS + "</div>" +
    '<div class="zl">Von der App nach StrongCAD</div><div class="liste">' + zur + "</div>" +
    (ausApp && p.lage && p.lage.lat != null ? '<div class="gelb">In StrongCAD steht die Lage mit dem Hinweis „Lage vom Handy – vor Ort bzw. im Luftbild bestätigen“.</div>' : "") +
    '<div class="zl">Umgebung' + (uan && u.umkreis ? " · Umkreis " + esc(u.umkreis) + " m" : "") + '</div><div class="liste">' + umg + "</div>" +
    '<p class="ahinw">So geht es zurzeit: Aufmaß antippen = als ZIP ' + (o.geraet === "rechner" ? "herunterladen" : "„In Dateien sichern“") +
    ", die Datei in StrongCAD laden. Fotos bleiben im Gerät, bis StrongCAD sie bestätigt hat.</p></div></div></div>";
}

export { uebertragStand, projektStand, kurzDatum };
