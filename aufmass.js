/* StrongCAD Viewer – Aufmaß: Art wählen („Was nimmst du auf?“, aus Spec-Scheibe 6 vorgezogen, 04.12.2026) und
   Übersicht eines Aufmaßes nach „Fertig“ (Art, Fotos, Dauer, Stand). Standpunkte/Bereich je Art kommen mit Scheibe 5–8,
   Übertragen an StrongCAD mit Scheibe 10. */
import { IC, esc, aufnahmeStand, standPunkt } from "./start.js";
import { gesichertAktuell, kurzDatum } from "./protokoll.js";
import { uebersichtZeilen } from "./masse.js";

const I = (p) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + "</svg>";
/** Arten wie Entwurf B+ Fassung 2 (Spec 1.3); hinweis = kurzer Rat für die Aufnahme */
export const ART = {
  haus: { knapp: "Haus", name: "Haus rundum", kurz: "ganzes Gebäude von außen", hinweis: "Einmal ums Haus gehen, Abstand ca. 8 m (näher, wo Hecke oder Nachbar es verlangen), Ecken schräg aufnehmen. Das Band zeigt die Überdeckung.",
    bild: I('<path d="M5 12l7-6 7 6"/><path d="M7 10.5V18h10v-7.5"/><circle cx="12" cy="12.5" r="10" stroke-dasharray="2.2 2.2"/>') },
  wand: { knapp: "Wand", name: "Wand / Fassade", kurz: "z. B. für eine Überdachung", hinweis: "Parallel zur Wand gehen, Abstand ca. 6 m, über beide Enden hinaus. Das Band zeigt die Überdeckung.",
    bild: I('<path d="M4 6h16v9H4z"/><path d="M4 19h16"/><path d="M8 19l-1.5 2M12 19v2M16 19l1.5 2"/>') },
  bereich: { knapp: "Bereich", name: "Bereich / Fläche", kurz: "Garten, Carport, Terrasse", hinweis: "Außen um die Fläche gehen, Blick leicht nach unten, Ecken schräg. Das Band zeigt die Überdeckung.",
    bild: I('<path d="M4 15l5-6h11l-5 6z"/><path d="M4 15v2M15 15v2M20 9v2"/>') },
  raum: { knapp: "Raum", name: "Raum innen", kurz: "Raum oder Dachstuhl", hinweis: "Jede Wand von der Gegenseite aufnehmen, Ecken schräg, in zwei Höhen.",
    bild: I('<path d="M4 7l8-3 8 3v11l-8 3-8-3z"/><path d="M12 4v17M4 7l8 3 8-3"/>') },
  detail: { knapp: "Detail", name: "Anschluss-Detail", kurz: "Sturz, Traufe, Sockel", hinweis: "Im Halbkreis um die Stelle, ca. 2,5 m Abstand, in drei Höhen.",
    bild: I('<path d="M4 18h16"/><path d="M7 18V9h10v9"/><circle cx="12" cy="11" r="3.2"/>') },
};
export const ART_FOLGE = ["haus", "wand", "bereich", "raum", "detail"];

/** Seite „Was nimmst du auf?“ – a = vorhandenes Aufmaß (Art ändern, nur bei 0 Fotos) oder null (neues Aufmaß) */
export function artenHtml(projekt, a) {
  const karten = ART_FOLGE.map((k) => {
    const t = ART[k], an = a && a.art === k;
    return '<button class="artkarte' + (an ? " an" : "") + '" type="button" data-a="art" data-art="' + k + '"' + (an ? ' aria-current="true"' : "") + ">" +
      '<span class="artbild">' + t.bild + '</span><span class="zt"><b>' + esc(t.name) + "</b><i>" + esc(t.kurz) + "</i></span>" + IC.vor + "</button>";
  }).join("");
  return '<div class="ap" data-s="art"><div class="ak"><div class="mitte"><button class="zur" type="button" data-a="' + (a ? "art-zurueck" : "art-abbruch") + '">' + IC.zur +
    (a ? "Zurück zur Aufnahme" : "Abbrechen") + "</button><h1>Was nimmst du auf?</h1><div class=\"sub\">" + esc(projekt ? projekt.name : "") + "</div></div></div>" +
    '<div class="ain"><div class="mitte"><div class="artliste">' + karten + "</div>" +
    '<p class="ahinw">Die Art steht im Aufmaß und geht mit an StrongCAD. Ändern geht, solange noch kein Foto aufgenommen ist. Danach den Bereich auf der Karte festlegen.</p></div></div></div>';
}

const zahlWort = (n, e, m) => n + " " + (n === 1 ? e : m);
function dauerText(ms) {
  if (!(ms >= 0)) return "–";
  const min = Math.round(ms / 60000);
  return min < 1 ? "unter 1 min" : min < 60 ? min + " min" : Math.floor(min / 60) + " h " + (min % 60) + " min";
}
const zeitText = (t) => { try { const d = new Date(t); return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }); } catch (f) { return "–"; } };

/** Übersicht eines Aufmaßes. fotos = [{ nr, zeit, url }] (url = Objekt-Adresse des Fotos) */
export function uebersichtHtml(projekt, a, fotos, o = {}) {
  const art = ART[a.art];
  const erstes = fotos[0], letztes = fotos[fotos.length - 1];
  const dauer = erstes && letztes ? Date.parse(letztes.zeit) - Date.parse(erstes.zeit) : NaN;
  const mz = uebersichtZeilen(a);
  const z = (k, w) => '<div class="zeile ruhig"><span class="zt"><b>' + k + "</b><i>" + w + "</i></span></div>";
  const reihe = fotos.length ? '<div class="fotoreihe">' + fotos.map((f) => '<img src="' + esc(f.url) + '" alt="Foto ' + f.nr + '" loading="lazy">').join("") + "</div>" : '<div class="leer">Noch keine Fotos.</div>';
  return '<div class="ap" data-s="uebersicht"><div class="ak"><div class="mitte"><div class="kzeile"><button class="zur" type="button" data-a="aufmass">' + IC.zur + "Aufmaße</button>" +
    (o.reiter || "") + "</div><h1>" + esc(a.name) + '</h1><div class="sub">' + esc(projekt ? projekt.name : "") + "</div></div></div>" +
    '<div class="ain"><div class="mitte">' +
    '<div class="zl">Aufmaß</div><div class="liste">' +
    z("Stand", standPunkt(a) + esc(a.fertig ? aufnahmeStand(a) : "in Arbeit" + (gesichertAktuell(a) ? " · gesichert " + kurzDatum(a.gesichert.zeit) : ""))) +
    z("Art", art ? esc(art.name) : "nicht gewählt") +
    z("Fotos", zahlWort(fotos.length, "Foto", "Fotos")) +
    z("Dauer", dauerText(dauer) + (erstes ? " · " + esc(zeitText(erstes.zeit)) + (a.beendet ? " bis " + esc(zeitText(a.beendet)) : "") : "")) + "</div>" +
    '<div class="zl">Prüfmaße und Zielmarken</div><div class="liste">' +
    '<button class="zeile" type="button" data-a="masse" data-id="' + esc(a.id) + '"><span class="zt"><b>Prüfmaße</b><i>' + mz.masse + "</i><i>Zielmarken: " + mz.marken + "</i></span>" + IC.vor + "</button></div>" +
    '<div class="zl">Fotos</div>' + reihe +
    '<p class="ahinw">„In Dateien sichern“ legt eine ZIP mit Fotos und Protokoll ab' + (o.rechner ? " (Herunterladen)" : " (Teilen › In Dateien sichern)") +
    " – die Datei in StrongCAD laden. Fotos bleiben im Gerät, bis StrongCAD sie bestätigt hat.</p></div></div>" +
    '<div class="afuss"><div class="mitte kn2q">' +
    /* Scheibe 10: ZIP-Ausgabe statt „kommt noch“ (Server-Weg erst nach Freigabe) */
    '<button class="knopf' + (o.rechner ? "" : " zw") + '" type="button" data-a="sichern" data-id="' + esc(a.id) + '"' + (fotos.length ? "" : ' aria-disabled="true"') + ">In Dateien sichern</button>" +
    (o.rechner ? "" : '<button class="knopf" type="button" data-a="weiter-aufnehmen" data-id="' + esc(a.id) + '">Weiter aufnehmen</button>') + "</div></div></div>";
}
