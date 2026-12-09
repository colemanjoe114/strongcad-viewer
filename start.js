/* StrongCAD Viewer – Startseite nach Entwurf B „Zwei Türen“ (B3, Scheibe 1).
   Projekt-Wähler oben, darunter „Haus ansehen“ und „Aufmaß aufnehmen“ für genau dieses Projekt, dann „In diesem Projekt“.
   Dazu das Blatt „Projekt wählen“, die Seite „Aufmaß“ und die Reiter „Haus | Aufmaß“.
   Nur HTML-Bausteine und Daten – die Knöpfe (data-a) bedient app.js. */
import * as Speicher from "./speicher.js";
import { uebertragStand, projektStand, gesichertAktuell, kurzDatum } from "./protokoll.js";

const I = (p) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + "</svg>";
export const IC = {
  zur: I('<path d="m15 5-7 7 7 7"/>'), vor: I('<path d="m9 5 7 7-7 7"/>'), x: I('<path d="M6 6l12 12M18 6 6 18"/>'),
  haus: I('<path d="M3 11l9-7 9 7"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>'),
  kam: I('<path d="M3.5 8h3.5l2-3h6l2 3h3.5v11.5h-17z"/><circle cx="12" cy="13.2" r="3.6"/>'),
  ort: I('<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
  welt: I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  sync: I('<path d="M19.5 10A8 8 0 0 0 5.6 7L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M4.5 14a8 8 0 0 0 13.9 3l1.6-1.5"/><path d="M20 20v-4.5h-4.5"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  kein: I('<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><path d="M3 3l18 18"/>'),
  haken: I('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  datei: I('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'),
};
export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const groesseText = (b) => (b >= 1e6 ? Math.round(b / 1e6) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB");
export const datumText = (t) => { try { return new Date(t).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }); } catch (f) { return ""; } };
const zahlWort = (n, eins, viele) => n + " " + (n === 1 ? eins : viele);

/** Alles, was Start, Blatt und Aufmaß-Seite brauchen. projektId unbekannt/gelöscht → „Ohne Projekt“. */
export async function ladeDaten(projektId) {
  const [projekte, haeuser] = await Promise.all([Speicher.projekte(), Speicher.liste()]);
  let projekt = projektId && projektId !== Speicher.OHNE ? projekte.find((p) => p.id === projektId) : null;
  if (!projekt) projekt = Speicher.OHNE_PROJEKT;
  const aufnahmen = projekt.virtuell ? [] : await Speicher.aufnahmen(projekt.id);
  const jeProjekt = {};
  for (const h of haeuser) { const k = h.projekt || Speicher.OHNE; (jeProjekt[k] = jeProjekt[k] || []).push(h); }
  return { projekt, projekte, haeuser: jeProjekt[projekt.id] || [], aufnahmen, jeProjekt };
}

/* Lage in einem Satz: „Lage vom Handy ±6 m“ / „von Hand gesetzt“ / „noch keine Lage“ */
export function lageText(l) {
  if (!l) return "noch keine Lage";
  if (l.quelle === "gps") return "Lage vom Handy ±" + Math.round(l.genau_m || 0) + " m" + (l.verschoben_m ? " · von Hand verschoben" : "");
  if (l.lat == null) return "Punkt von Hand gesetzt (ohne Bezug)";
  return "Lage von Hand gesetzt";
}
const vorschau = (h) => (h && h.vorschau ? ' style="background-image:url(' + h.vorschau + ')"' : "");
function thumb(haeuser) {
  const h = haeuser.find((x) => x.vorschau);
  return h ? '<span class="th"' + vorschau(h) + "></span>" : '<span class="th kam-th">' + IC.ort + "</span>";
}
const abglTextMit = (p, aufn) => { const s = projektStand(p, aufn); return s ? '<span class="pk ' + s.k + '"></span>' + esc(s.t) : ""; };
const abglText = (p) => (p.virtuell ? "" : p.abgleich === "ok" ? '<span class="pk ok"></span>abgeglichen' : '<span class="pk mi"></span>noch nicht in StrongCAD');

/** Reiter „Haus | Aufmaß“ (an = "haus" | "aufmass") */
export function reiterHtml(an, fl) {
  const k = (id, ic, t) => '<button type="button" role="tab" data-a="reiter:' + id + '" aria-selected="' + (an === id) + '"' + (an === id ? ' class="an"' : "") + ">" + ic + "<span>" + t + "</span></button>";
  return '<div class="reiter' + (fl ? " fl" : "") + '" role="tablist" aria-label="Haus oder Aufmaß">' + k("haus", IC.haus, "Haus") + k("aufmass", IC.kam, "Aufmaß") + "</div>";
}

const netzZeile = (t) => '<div class="netz">' + IC.kein + "<span>" + t + "</span></div>";

/** Startseite (Entwurf B) */
export function startHtml(d, o) {
  const p = d.projekt, h0 = d.haeuser[0], a0 = d.aufnahmen.find((a) => !a.fertig), rechner = o.geraet === "rechner";
  const wahl = '<button class="wahl" type="button" data-a="projekte">' + thumb(d.haeuser) +
    '<span class="zt"><i>Projekt</i><b>' + esc(p.name) + "</b><i>" + (p.virtuell ? "Häuser ohne Projekt" : "Bauherr: " + esc(p.bauherr || "–")) + "</i></span>" +
    '<span class="wechsel">wechseln</span></button>';
  const tuerH = h0
    ? '<button class="tuer" type="button" data-a="haus" data-id="' + esc(h0.id) + '">' + IC.haus + "<b>Haus ansehen</b><i>" + esc(h0.name) + " · " + groesseText(h0.groesse || 0) + "</i></button>"
    /* ohne Haus: erst ein kurzer Hinweis mit „Haus-Datei öffnen“ (Leitstand 04.12.), nicht gleich die Dateiwahl */
    : '<button class="tuer" type="button" data-a="keinhaus" aria-expanded="false">' + IC.haus + "<b>Haus ansehen</b><i>noch kein Haus</i></button>";
  const tuerA = '<button class="tuer haupt" type="button" data-a="aufmass">' + IC.kam + "<b>" + (rechner ? "Aufmaß" : "Aufmaß aufnehmen") + "</b><i>" +
    (a0 ? "weiter: " + esc(a0.name) + ", " + esc(aufnahmeStand(a0).replace("in Arbeit · ", "")) : rechner ? "Fotos, Stand und Ergebnis" : "neues Aufmaß beginnen") + "</i></button>";
  let stand = "";
  if (!p.virtuell) {
    const u0 = p.umgebung || {}, u = Object.assign({}, u0, { an: u0.in_strongcad_laden != null ? u0.in_strongcad_laden : u0.an });
    stand = '<div class="liste" style="margin-top:10px">' +
      '<div class="zeile ruhig"><span class="th kam-th">' + IC.ort + '</span><span class="zt"><b>Baustelle</b><i>' + esc(p.adresse || "keine Adresse") + "</i><i>" + esc(lageText(p.lage)) + "</i></span></div>" +
      /* Scheibe 10: Stand aus den Aufmaßen (Fotos noch nicht übertragen / gesichert <Datum>), Zeile öffnet die Abgleich-Seite */
      '<button class="zeile" type="button" data-a="abgleich"><span class="th kam-th">' + IC.sync + '</span><span class="zt"><b>Abgleich mit StrongCAD</b><i>' + abglTextMit(p, d.aufnahmen) + "</i></span>" + IC.vor + "</button>" +
      '<div class="zeile ruhig"><span class="th kam-th">' + IC.welt + '</span><span class="zt"><b>Umgebung' + (u.an ? " · " + u.umkreis + " m" : "") + "</b><i>" +
      (u.an ? '<span class="pk gr"></span>wird in StrongCAD geladen, kommt beim Abgleich' : '<span class="pk gr"></span>nicht gewählt') + "</i></span></div></div>";
  }
  const leer = !d.haeuser.length && !d.aufnahmen.length;
  const oeffnen = '<button class="zeile" type="button" data-a="waehlen"><span class="th kam-th">' + IC.plus + '</span><span class="zt"><b>Haus-Datei öffnen</b><i>' +
    (p.virtuell ? "landet unter „Ohne Projekt“" : "kommt in dieses Projekt") + "</i></span>" + IC.vor + "</button>";
  let inhalt;
  if (rechner && !leer) {
    const zeilen = d.haeuser.map((h) => '<tr class="zrow" data-id="' + esc(h.id) + '"><td><button type="button" data-a="haus" data-id="' + esc(h.id) + '"><b>' + esc(h.name) + "</b></button></td>" +
      '<td class="art">Haus-Datei</td><td class="art">' + esc(datumText(h.datum) + " · " + groesseText(h.groesse || 0)) + "</td>" +
      '<td class="xs"><button class="x" type="button" data-a="entfernen" aria-label="Aus dem Gerät entfernen">' + IC.x + "</button></td></tr>").join("") +
      d.aufnahmen.map((a) => '<tr><td><button type="button" data-a="aufmass"><b>' + esc(a.name) + '</b></button></td><td class="art">Aufmaß</td><td class="art">' +
        esc(aufnahmeStand(a)) + "</td><td></td></tr>").join("");
    inhalt = '<table class="tab"><thead><tr><th>Name</th><th>Art</th><th>Stand</th><th></th></tr></thead><tbody>' + zeilen + "</tbody></table>" +
      '<div class="liste" style="margin-top:8px">' + oeffnen + "</div>";
  } else {
    const zeilen = d.haeuser.map((h) => '<div class="zrow" data-id="' + esc(h.id) + '"><button class="zeile" type="button" data-a="haus" data-id="' + esc(h.id) + '">' +
      '<span class="th"' + vorschau(h) + '></span><span class="zt"><b>' + esc(h.name) + "</b><i>Haus-Datei · " + esc(datumText(h.datum) + " · " + groesseText(h.groesse || 0)) + "</i></span></button>" +
      '<button class="x" type="button" data-a="entfernen" aria-label="Aus dem Gerät entfernen">' + IC.x + "</button></div>").join("") +
      d.aufnahmen.map((a) => '<button class="zeile" type="button" data-a="aufmass"><span class="th kam-th">' + IC.kam + '</span><span class="zt"><b>' + esc(a.name) + "</b><i>" +
        standPunkt(a) + esc(aufnahmeStand(a)) + "</i></span>" + IC.vor + "</button>").join("");
    inhalt = '<div class="liste">' + (leer ? '<div class="leer">Noch nichts da – Haus kommt aus StrongCAD, Aufmaße von hier.</div>' : zeilen) + oeffnen + "</div>";
  }
  const hilfe = rechner ? '<button class="ablage" type="button" data-a="waehlen">Datei hierher ziehen</button>'
    : '<p class="ahinw">Aus WhatsApp oder Mail: Teilen › In Dateien sichern, dann hier öffnen.</p>';
  const spf = Speicher.fehler();
  return '<div class="ap" data-s="start"><div class="ak"><div class="mitte"><h1>StrongCAD</h1></div></div>' + netzZeile("Kein Netz – alles bleibt im Gerät.") +
    '<div class="ain"><div class="mitte">' + (spf ? '<div class="fehler" role="alert">' + esc(spf) + "</div>" : "") + wahl + '<div class="tueren">' + tuerH + tuerA + "</div>" +
    (h0 ? "" : '<div class="keinhaus" hidden><p class="ahinw">Noch kein Haus in diesem Projekt. Es kommt mit dem Abgleich aus StrongCAD – oder als Datei:</p>' +
      '<div class="liste">' + oeffnen + "</div></div>") +
    '<div class="ladeslot"></div>' + stand + '<div class="zl">In diesem Projekt</div>' + inhalt + hilfe + "</div></div></div>";
}

/** Blatt „Projekt wählen“ */
export function projekteHtml(d) {
  const zeile = (p, n) => '<button class="zeile' + (p.id === d.projekt.id ? " sel" : "") + '" type="button" data-a="projekt" data-id="' + esc(p.id) + '"' + (p.id === d.projekt.id ? ' aria-current="true"' : "") + ">" +
    thumb(d.jeProjekt[p.id] || []) + '<span class="zt"><b>' + esc(p.name) + "</b><i>" + (p.virtuell ? "Häuser ohne Zuordnung" : esc(p.bauherr || "–")) + " · " + zahlWort(n, "Haus", "Häuser") + "</i>" +
    (p.virtuell ? "" : "<i>" + abglText(p) + "</i>") + "</span>" + IC.vor + "</button>";
  const ohne = (d.jeProjekt[Speicher.OHNE] || []).length;
  return '<div class="bk"><div class="bt">Projekt wählen</div><button class="x" type="button" data-a="pzu" aria-label="Schließen">' + IC.x + "</button></div>" +
    '<div class="liste"><button class="zeile" type="button" data-a="neu"><span class="th kam-th">' + IC.plus + '</span><span class="zt"><b>Neues Projekt</b><i>Name, Bauherr, Baustelle</i></span>' + IC.vor + "</button></div>" +
    '<div class="zl">Projekte</div><div class="liste">' +
    (d.projekte.length ? d.projekte.map((p) => zeile(p, (d.jeProjekt[p.id] || []).length)).join("") : '<div class="leer">Noch kein Projekt angelegt.</div>') + "</div>" +
    '<div class="zl">Ohne Projekt</div><div class="liste">' + zeile(Speicher.OHNE_PROJEKT, ohne) + "</div>";
}

/** Farbpunkt zum Stand: grün nur, wenn fertig UND gesichert (bzw. bestätigt) */
export const standPunkt = (a) => '<span class="pk ' + (a.fertig && uebertragStand(a).k === "ok" ? "ok" : "mi") + '"></span>';

/** Stand eines Aufmaßes in Worten: „fertig“ / „in Arbeit · n von m“ / (ohne Plan, Scheibe 3) „in Arbeit · n Fotos“ */
export function aufnahmeStand(a) {
  /* Scheibe 10: „Fotos noch nicht übertragen“ → „gesichert <Datum>“ (ZIP in Dateien gesichert, seitdem kein neues Foto) */
  if (a.fertig) return "fertig – " + uebertragStand(a).t;
  return "in Arbeit · " + (a.von ? (a.n || 0) + " von " + a.von : zahlWort(a.n || 0, "Foto", "Fotos")) + (gesichertAktuell(a) ? " · gesichert " + kurzDatum(a.gesichert.zeit) : "");
}

/** Seite „Aufmaß“ (Reiter): Liste der Aufmaße, Speicher im Gerät, „Neues Aufmaß beginnen“ (Handy/Tablet) */
export function aufmassHtml(d, o) {
  const p = d.projekt, rechner = o.geraet === "rechner";
  const zeilen = d.aufnahmen.map((a) => {
    const inhalt = '<span class="th kam-th">' + IC.kam + '</span><span class="zt"><b>' + esc(a.name) + "</b><i>" +
      standPunkt(a) + esc(aufnahmeStand(a)) + " · " + esc(datumText(a.angelegt)) + "</i></span>";
    /* Computer: Übersicht (Fotos, Stand); Handy/Tablet: in Arbeit = weiter aufnehmen, fertig = Übersicht */
    return '<button class="zeile" type="button" data-a="' + (rechner ? "uebersicht" : "aufnahme") + '" data-id="' + esc(a.id) + '">' + inhalt + IC.vor + "</button>";
  }).join("");
  const hinw = p.virtuell ? "Ein Aufmaß gehört zu einem Projekt – erst ein Projekt wählen oder anlegen."
    : rechner ? "Aufnehmen geht am Handy oder Tablet. Hier erscheinen Fotos, Stand und Ergebnis."
      : (d.aufnahmen.length ? "Aufmaß antippen = weiter aufnehmen (fertige: Übersicht). " : "") + "Fotos bleiben im Gerät, bis sie gesichert und von StrongCAD bestätigt sind.";
  const fuss = rechner ? "" : p.virtuell
    ? '<div class="afuss"><div class="mitte"><button class="knopf" type="button" data-a="projekte-start">Projekt wählen</button></div></div>'
    : '<div class="afuss"><div class="mitte"><button class="knopf" type="button" data-a="aufnahme-neu">Neues Aufmaß beginnen</button></div></div>';
  return '<div class="ap" data-s="aufmass"><div class="ak"><div class="mitte"><div class="kzeile"><button class="zur" type="button" data-a="start">' + IC.zur + "Start</button>" +
    reiterHtml("aufmass") + "</div><h1>Aufmaß</h1><div class=\"sub\">" + esc(p.name) + "</div></div></div>" + netzZeile("Kein Netz – Fotos bleiben im Gerät.") +
    '<div class="ain"><div class="mitte"><div class="zl">Aufmaße</div><div class="liste">' + (zeilen || '<div class="leer">Noch kein Aufmaß in diesem Projekt.</div>') + "</div>" +
    '<p class="ahinw">' + hinw + "</p>" + (p.virtuell ? "" : '<div class="zl">Gerät</div><div class="spz"><div class="liste"><div class="zeile ruhig"><span class="zt"><b>Speicher im Gerät</b><i>wird gelesen …</i></span></div></div></div>') +
    "</div></div>" + fuss + "</div>";
}
