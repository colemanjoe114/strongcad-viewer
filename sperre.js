/* StrongCAD Viewer – nicht begehbare Flächen und Lücken (B3 Scheibe 7, Spec 1.5/1.6). Gemeinsam für „Bereich festlegen“
   (bereich.js) und die Aufnahme (aufnahme.js): Umrechnung der gespeicherten Flächen für plan.js, Plan aus einem gespeicherten
   Bereich neu rechnen, Plan fürs Aufmaß-Protokoll (Spec Abschnitt 2: standpunkte.status/grund, luecken.weg), Lücken-Blatt.
   Flächen im Aufmaß: { name, form: "rechteck" | "poly", punkte, quelle: "rechteck" | "umfahren" } – Rechteck = zwei Ecken. */
import { plane, inZone, ANNAHME } from "./plan.js";
import { esc } from "./start.js";

/** Namen zum Antippen (Liste aus dem Auftrag) */
export const ZONEN_NAMEN = ["Hecke", "Nachbar", "Teich", "Gebäude", "Sonstiges"];
/** vier Wege bei einer Lücke (wie Entwurf B+ Fassung 2); k = Wert im Protokoll */
export const WEGE = [
  { k: "stange", t: "Teleskopstange / Stativ", i: "Fotos von oben über das Hindernis, 4–5 m hoch, ca. 6 Fotos" },
  { k: "drohne", t: "Drohne (Matrice 4E)", i: "Seite schräg von oben abfliegen – die Drohnenfotos werden mitgerechnet" },
  { k: "laser", t: "Laserpunkte / 3D-Gebäude der Länder", i: "Lücke damit füllen – gröber, im Ergebnis gekennzeichnet" },
  { k: "lassen", t: "Lücke lassen", i: "Seite gilt als unvollständig – in StrongCAD ergänzen" },
];
export const wegName = (k) => { const w = WEGE.find((x) => x.k === k); return w ? w.t : ""; };
const ZAHL = (v, n = 1) => (Math.round(v * 10 ** n) / 10 ** n).toFixed(n).replace(".", ",");
const r2 = (v) => Math.round(v * 100) / 100;

/** Fläche (Aufmaß) → Sperrzone für plan.js */
export function zoneFuerPlan(z) {
  if (z.form === "rechteck") {
    const [[ax, ay], [bx, by]] = z.punkte;
    return { name: z.name, t: "r", r: [Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)] };
  }
  return { name: z.name, t: "p", p: z.punkte };
}
/** Umriss einer Fläche als Vieleck (zum Zeichnen und Antippen) */
export function zonenVieleck(z) {
  if (z.form !== "rechteck") return z.punkte;
  const [[ax, ay], [bx, by]] = z.punkte;
  return [[ax, ay], [bx, ay], [bx, by], [ax, by]];
}
export function flaecheVon(p) { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(s) / 2; }
/** Mitte für die Beschriftung (Schwerpunkt der Fläche, sonst Mittel der Ecken) */
export function zonenMitte(z) {
  const p = zonenVieleck(z); let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length], f = x0 * y1 - x1 * y0; a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f; }
  if (Math.abs(a) < 1e-9) return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
  return [cx / (3 * a), cy / (3 * a)];
}

/** Eingabe für plan.js aus einem gespeicherten Bereich (Aufmaß) – gleiche Regeln wie bereich.js */
export function eingabeAus(b, aus) {
  if (!b || !b.art) return null;
  const e = { art: b.art, aus: aus || [] };
  if (b.art === "raum") {
    const r = b.raum || {}; if (!(r.laenge > 0 && r.breite > 0)) return null;
    e.raum = { breite: r.laenge, tiefe: r.breite, hoehe: r.hoehe, dach: !!r.dach }; return e;
  }
  if (!b.umriss || !b.umriss.p) return null;
  e.umriss = b.umriss.p; e.sperr = (b.gesperrt || []).map(zoneFuerPlan);
  if (b.art === "haus") return e;
  if (b.art === "wand" && b.wand) { e.wand = { a: b.wand.a, b: b.wand.b }; return e; }
  if (b.art === "bereich" && b.flaeche) { e.bereich = b.flaeche; return e; }
  if (b.art === "detail" && b.detail) { e.detail = { punkt: b.detail }; return e; }
  return null;
}
export function planAus(b, aus) { const e = eingabeAus(b, aus); return e ? plane(e) : null; }

/** Lücken mit Randpunkten (aus plan.seiten) */
export function luecken(plan) {
  if (!plan || !plan.luecken) return [];
  return plan.luecken.map((l) => {
    const se = plan.seiten && plan.seiten[l.seite], L = se ? se.luecken.filter((x) => x.rest > 0.05) : [];
    return { seite: l.seite, m: l.m, zwischen: L.length ? [L[0].von, L[L.length - 1].bis] : [] };
  });
}
export const seiteText = (n) => (/^(Süd|Nord|Ost|West)$/.test(n) ? n + "seite" : "Seite " + n);
/** kurzer Name eines Standpunkts wie im Entwurf: „Ost4“ → „O5“ (gezählt ab 1), Ecken und andere Arten unverändert */
export function kurzName(id) {
  const m = /^(Süd|Nord|Ost|West)( \d+)?(\d+)$/.exec(id || "");
  if (m && !m[2]) return { "Süd": "S", "Nord": "N", "Ost": "O", "West": "W" }[m[1]] + (+m[3] + 1);
  return id;
}

/** Plan fürs Aufmaß (Protokoll): Punkte mit Status und Grund, Lücken mit gewähltem Weg */
export function planFuersAufmass(plan, zonen, wege, aus) {
  const ausM = new Set(aus || []), Z = (zonen || []).map(zoneFuerPlan);
  const punkte = plan.P.map((q) => {
    const p = { id: q.id, x: r2(q.x), y: r2(q.y), frei: !!q.frei, status: q.frei ? "geplant" : "gesperrt" };
    if (!q.frei) { const z = Z.find((zz) => inZone(zz, q.x, q.y, plan.art === "bereich" ? ANNAHME.RAND_SPERR_BEREICH : ANNAHME.RAND_SPERR)); p.grund = ausM.has(q.id) ? "hier komme ich nicht hin" : z ? "Zone " + z.name : "Haus"; }
    if (q.n) p.seite = q.n; if (q.schraeg) p.schraeg = true; if (q.boden) p.boden = true; return p;
  });
  return { standpunkte: plan.standpunkte, fotos: plan.fotos, minuten: plan.minuten, rechner: "plan.js (B3 Scheibe 5, Werte ANNAHME)", punkte,
    luecken: luecken(plan).map((l) => ({ seite: l.seite, laenge_m: r2(l.m), zwischen: l.zwischen, weg: (wege && wege[l.seite]) || null })),
    aus: [...ausM], hinweise: plan.hinweise || [] };
}

/** Zeilen „● Lücke Ostseite · ca. 1,8 m – Vorschläge ›“ (Knöpfe; attr = data-Attribut des Knopfs) */
export function lueckenZeilen(plan, wege, attr) {
  return luecken(plan).map((l) => {
    const w = wege && wege[l.seite];
    return '<button class="lkz" type="button" ' + attr + '="luecke:' + esc(l.seite) + '"><span class="lkp" aria-hidden="true">●</span><span class="lkt">Lücke ' + esc(seiteText(l.seite)) + " · ca. " + ZAHL(l.m) + " m" +
      (w ? " – <b>" + esc(wegName(w)) + "</b>" : " – Vorschläge") + '</span><span class="lkv" aria-hidden="true">›</span></button>';
  }).join("");
}
/** Inhalt des Lücken-Blatts (wahl = gerade angetippter Weg) */
export function lueckeBlattHtml(plan, seite, wahl, attr, IX) {
  const l = luecken(plan).find((x) => x.seite === seite);
  if (!l) return "";
  const se = plan.seiten && plan.seiten[seite], schraeg = se ? se.schraeg : 0;
  const z = l.zwischen.length ? "Zwischen Standpunkt " + esc(kurzName(l.zwischen[0])) + " und " + esc(kurzName(l.zwischen[1])) + " reicht die Überdeckung nicht (unter " + Math.round(ANNAHME.UEBERDECKUNG_MIN * 100) + " %)." : "Die Überdeckung reicht hier nicht.";
  return '<div class="bk"><div class="bt rot">Lücke ' + esc(seiteText(seite)) + " · ca. " + ZAHL(l.m) + ' m</div><button class="x" type="button" ' + attr + '="blattzu" aria-label="Schließen">' + IX + "</button></div>" +
    '<p class="lb-txt">' + z + (schraeg ? " Schon eingerechnet: " + schraeg + " schräge Fotos vom Rand." : "") + "</p>" +
    '<div class="lb-wege" role="radiogroup" aria-label="Weg für die Lücke">' + WEGE.map((w) => '<button class="vz" type="button" role="radio" aria-checked="' + (wahl === w.k) + '" ' + attr + '="weg:' + w.k + '"><span class="ra" aria-hidden="true"></span><span class="zt"><b>' + esc(w.t) + "</b><i>" + esc(w.i) + "</i></span></button>").join("") + "</div>" +
    '<button class="knopf" type="button" ' + attr + '="wegok:' + esc(seite) + '" aria-disabled="' + !wahl + '">Übernehmen</button>';
}
