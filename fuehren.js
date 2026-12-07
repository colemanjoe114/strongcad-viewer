/* StrongCAD Viewer – Führen (B3 Scheibe 8, Spec 1.6): die Aufnahme hängt am Plan.
   Reines Rechen- und Zeichen-Modul ohne eigenen Zustand; der Sucher (aufnahme.js) ruft es auf.
   - Reihenfolge der Standpunkte: Haus rundum gegen den Uhrzeiger (so rechnet plan.js schon: Start Ecke SW, dann Süd nach Osten,
     Ost nach Norden …), Wand entlang der Reihe, Bereich/Raum gegen den Uhrzeiger um die Mitte, Detail im Halbkreis.
   - Ein Standpunkt gilt als erledigt, wenn so viele Fotos mit grüner Prüfung aufgenommen sind, wie der Plan dort vorsieht
     (Reihen/Höhen, siehe sollFotos). GPS und Kompass sind nur Hilfe (Richtungspfeil), nie Bedingung.
   - Im Aufmaß je Standpunkt: fotos (Anzahl), gruen (davon grün), status geplant | erledigt | gesperrt (Protokoll Abschnitt 2),
     dazu plan.ziel = Standpunkt, zu dem gerade geführt wird.
   Koordinaten wie plan.js: x nach Osten, y nach Süden (Meter). */
import { ANNAHME } from "./plan.js";
import { kurzName, seiteText, zonenVieleck } from "./sperre.js";
import { esc } from "./start.js";

const SEITE = /^(Süd|Nord|Ost|West)( \d+)?$/;

/** Fotos je Standpunkt laut Plan (gleiche Werte, mit denen plan.js „fotos“ zählt) */
export function sollFotos(art, q, A = ANNAHME) {
  if (art === "haus") return A.FOTOS_JE_STANDPUNKT + (q.schraeg ? A.FOTOS_SCHRAEG : 0);
  if (art === "wand") return q.boden ? 1 : q.schraeg ? A.WAND_FOTOS_SCHRAEG : A.FOTOS_JE_STANDPUNKT;
  if (art === "detail") return A.DETAIL_HOEHEN;
  if (art === "raum") return A.RAUM_FOTOS;
  return 1;                                    /* Bereich: 1 Foto je Standpunkt im Ring (Fotos von oben extra) */
}
export const erledigt = (q) => q.status === "erledigt";
export const offen = (q) => q.frei && !erledigt(q);

/** Standpunkte in Gehreihenfolge (alle, auch gesperrte – die werden beim Führen übersprungen) */
export function reihenfolge(art, punkte) {
  const P = punkte.slice();
  if (art === "haus" || art === "detail") return P;
  if (art === "wand") {
    const r = P.filter((q) => !q.schraeg && !q.boden), e = P.filter((q) => q.schraeg), b = P.filter((q) => q.boden);
    return (e[0] ? [e[0]] : []).concat(r, e.slice(1), b.slice().reverse());
  }
  /* Bereich, Raum: gegen den Uhrzeiger um die Mitte (Karte: Norden oben), Beginn Südwesten */
  const cx = P.reduce((s, q) => s + q.x, 0) / (P.length || 1), cy = P.reduce((s, q) => s + q.y, 0) / (P.length || 1);
  const w = (q) => { let a = Math.atan2(-(q.y - cy), q.x - cx) + 0.75 * Math.PI; while (a < 0) a += 2 * Math.PI; return a % (2 * Math.PI); };
  return P.sort((a, b) => w(a) - w(b));
}

/** Gruppe eines Standpunkts für das Band („Südseite“, „Ecke SW“, „Wand“ …) */
export function gruppe(art, q) {
  if (art === "haus") return q.seite || "";
  if (art === "wand") return q.boden ? "Boden" : q.schraeg ? "Schräg" : "Wand";
  return "";
}
export function gruppenText(art, g, artName) {
  if (art === "haus") return SEITE.test(g) ? seiteText(g) : g;
  if (art === "wand") return g === "Boden" ? "Boden vor der Wand" : g === "Schräg" ? "Wandende schräg" : "Wand";
  return artName || "Aufmaß";
}

/** Ziel: gespeichertes Ziel, solange es offen ist; sonst der nächste offene nach „von“ (ringsum); null = alles erledigt */
export function ziel(art, punkte, gewuenscht, von) {
  const R = reihenfolge(art, punkte), g = R.find((q) => q.id === gewuenscht);
  if (g && offen(g)) return g;
  const i0 = Math.max(-1, R.findIndex((q) => q.id === (von || gewuenscht)));
  for (let k = 1; k <= R.length; k++) { const q = R[(i0 + k) % R.length]; if (offen(q)) return q; }
  return null;
}

/** Band: „Südseite · Standpunkt 3 von 5“ */
export function bandText(art, punkte, z, artName) {
  if (!z) return "Alle Standpunkte aufgenommen";
  const g = gruppe(art, z), R = reihenfolge(art, punkte).filter((q) => q.frei && gruppe(art, q) === g);
  return gruppenText(art, g, artName) + " · Standpunkt " + (R.indexOf(z) + 1) + " von " + R.length;
}
/** Zähler je Seite für den großen Plan: [{ name, fertig, n, luecke }] */
export function seitenZaehler(art, plan) {
  const out = [], idx = {};
  for (const q of reihenfolge(art, plan.punkte)) {
    if (!q.frei) continue;
    const g = art === "haus" ? (SEITE.test(q.seite || "") ? q.seite : "Ecken") : art === "wand" ? "Wand" : "Standpunkte";
    if (!(g in idx)) { idx[g] = out.length; out.push({ name: g, fertig: 0, n: 0, luecke: false }); }
    const e = out[idx[g]]; e.n++; if (erledigt(q)) e.fertig++;
  }
  for (const l of plan.luecken || []) if (l.seite in idx) out[idx[l.seite]].luecke = true;
  return out;
}
/** „Reihe 1 von 2“ / „Höhe 2 von 3“ / „Foto 1 von 3“ für den Fuß */
export function hierText(art, q, soll) {
  if (!q) return "";
  const k = Math.min(soll, (q.gruen || 0) + 1);
  if (art === "detail") return "Höhe " + k + " von " + soll;
  if (soll === 2 && (art === "haus" || art === "wand" || art === "raum")) return "Reihe " + k + " von 2";
  return soll === 1 ? "1 Foto hier" : "Foto " + k + " von " + soll;
}

/** Was am selben Standpunkt noch fehlt (Standpunkt begonnen, nicht erledigt): { tun: „Gerät höher halten“, schritt: „Reihe 2 von 2“,
    hoch: true = Neigungs-Hinweis nach oben }. Reihen/Höhen: Reihe 1 Augenhöhe, Reihe 2 hoch (ANNAHME wie plan.js „2 Reihen“);
    das Zusatzfoto am Lückenrand (Haus) schräg zur Lücke. */
export function hierHinweis(art, q) {
  const soll = sollFotos(art, q), k = Math.min(soll, (q.gruen || 0) + 1);
  if (art === "haus" && q.schraeg && k === soll) return { tun: "schräg zur Lücke drehen", schritt: "Foto " + k + " von " + soll, hoch: false };
  if (art === "detail") return { tun: "Gerät höher halten", schritt: "Höhe " + k + " von " + soll, hoch: true };
  return { tun: "Gerät höher halten", schritt: hierText(art, q, soll), hoch: true };
}

/** Foto zählen: Standpunkt q bekommt das Foto; grün zählt für „erledigt“. Gibt true zurück, wenn q dadurch erledigt ist. */
export function zaehleFoto(art, q, gruen) {
  q.fotos = (q.fotos || 0) + 1;
  if (gruen) q.gruen = (q.gruen || 0) + 1;
  q.soll = sollFotos(art, q);
  if (q.frei && (q.gruen || 0) >= q.soll) { const neu = q.status !== "erledigt"; q.status = "erledigt"; return neu; }
  return false;
}
/** Nach Neu-Rechnen (Sperren/Freigeben): Zähler und Status vom alten Plan übernehmen */
export function zaehlerUebernehmen(art, alt, neu) {
  const m = new Map((alt || []).map((q) => [q.id, q]));
  for (const q of neu) {
    const o = m.get(q.id); if (!o) continue;
    if (o.fotos) q.fotos = o.fotos; if (o.gruen) q.gruen = o.gruen;
    if (o.fotos || o.gruen) q.soll = sollFotos(art, q);
    if (q.frei && (q.gruen || 0) >= sollFotos(art, q) && o.gruen) q.status = "erledigt";
  }
}

/** Richtung (Kompass-Grad, 0 = Norden) und Abstand von a nach b */
export function peilung(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  return { grad: ((Math.atan2(dx, -dy) * 180 / Math.PI) + 360) % 360, m: Math.hypot(dx, dy) };
}

/* ---------- Plan als SVG (klein im Fuß, groß im Blatt) ----------
   o = { art, ziel, pos (Standpunkt, an dem zuletzt fotografiert wurde), gross: Namen der Seiten + Tippflächen } → { vb, g } */
export function planSvg(a, o = {}) {
  const P = a.plan.punkte, b = a.bereich || {}, um = b.umriss && b.umriss.p, art = o.art || a.art;
  const pk = P.map((q) => [q.x, q.y]).concat(um || []);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pk) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const span = Math.max(x1 - x0, y1 - y0, 4), r = span * (o.gross ? 0.016 : 0.03), f = (v) => v.toFixed(2);
  /* Schrift der Seitennamen: 4,5 % der Planbreite, mindestens o.fsMin (≈ 12 px auf dem Bildschirm, vom Sucher nachgemessen) */
  const fs = Math.max(span * 0.045, o.fsMin || 0);
  const rand = o.gross ? Math.max(span * 0.2, r * 3 + fs * 3.4) : r * 2.6;     /* groß: Platz für die Seitennamen außen */
  /* quadratisch um die Mitte (der kleine Plan ist ein Quadrat) */
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, h = span / 2 + rand;
  const vb = [cx - h, cy - h, 2 * h, 2 * h];
  const Pf = (pp) => pp.map((q) => f(q[0]) + " " + f(q[1])).join("L");
  let g = '<rect class="fp-bg" x="' + f(vb[0]) + '" y="' + f(vb[1]) + '" width="' + f(vb[2]) + '" height="' + f(vb[3]) + '"/>';
  if (um) g += '<path class="fp-um" d="M' + Pf(um) + 'Z" stroke-width="' + f(r * 0.35) + '"/>';
  for (const z of b.gesperrt || []) g += '<path class="fp-zo" d="M' + Pf(zonenVieleck(z)) + 'Z" stroke-width="' + f(r * 0.3) + '"/>';
  const z = o.ziel;
  /* dezenter Weg vom letzten Standpunkt zum Ziel (gestrichelt) */
  if (z && o.pos && o.pos.id !== z.id) g += '<path class="fp-weg" d="M' + f(o.pos.x) + " " + f(o.pos.y) + "L" + f(z.x) + " " + f(z.y) + '" stroke-width="' + f(r * 0.45) + '" stroke-dasharray="' + f(r * 1.2) + " " + f(r * 0.9) + '"/>';
  for (const q of P) {
    if (!q.frei) { g += '<path class="fp-x" data-p="' + esc(q.id) + '" d="M' + f(q.x - r) + " " + f(q.y - r) + "l" + f(2 * r) + " " + f(2 * r) + "m0 " + f(-2 * r) + "l" + f(-2 * r) + " " + f(2 * r) + '" stroke-width="' + f(r * 0.5) + '"/>'; continue; }
    g += '<circle class="fp-sp' + (erledigt(q) ? " ok" : q.gruen ? " teil" : "") + (z && z.id === q.id ? " ziel" : "") + '" data-p="' + esc(q.id) + '" cx="' + f(q.x) + '" cy="' + f(q.y) + '" r="' + f(z && z.id === q.id ? r * 1.5 : r) + '" stroke-width="' + f(r * 0.3) + '"/>';
  }
  if (z) g += '<circle class="fp-ring" cx="' + f(z.x) + '" cy="' + f(z.y) + '" r="' + f(r * 2.5) + '" stroke-width="' + f(r * 0.55) + '"/>';
  if (o.gross && art === "haus" && um) {
    /* Seitennamen außen vor der Reihe (von der Hausmitte weg, hinter den Standpunkten) */
    const mx = um.reduce((s, q) => s + q[0], 0) / um.length, my = um.reduce((s, q) => s + q[1], 0) / um.length;
    const grp = {};
    for (const q of P) if (SEITE.test(q.seite || "")) (grp[q.seite] = grp[q.seite] || []).push(q);
    for (const [n, L] of Object.entries(grp)) {
      const sx = L.reduce((s, q) => s + q.x, 0) / L.length, sy = L.reduce((s, q) => s + q.y, 0) / L.length, dl = Math.hypot(sx - mx, sy - my) || 1;
      const ux = (sx - mx) / dl, uy = (sy - my) / dl, wx = sx + ux * (r * 3 + fs * 1.2), wy = sy + uy * (r * 3 + fs * 1.2);
      g += '<text class="fp-t" x="' + f(wx) + '" y="' + f(wy) + '" font-size="' + f(fs) + '" text-anchor="middle" dominant-baseline="middle">' + esc(n) + "</text>";
    }
  }
  return { vb: vb.map(f).join(" "), g };
}

/** Legende und Zähler für den großen Plan */
export function zaehlerHtml(art, plan) {
  return seitenZaehler(art, plan).map((e) => '<span class="' + (e.luecke ? "rot" : e.fertig >= e.n ? "ok" : e.fertig ? "mi" : "") + '">' +
    esc(e.name) + " " + e.fertig + "/" + e.n + (e.luecke ? " Lücke" : "") + "</span>").join(" · ");
}
/** Name für Band und Meldungen: Haus wie 1200 („O5“, „Ecke SW1“), sonst aus der Kennung lesbar („Wand 3“, „Boden 1“ …) */
export function anzeigeName(q) {
  if (!q) return "";
  const id = String(q.id), m = /^(we|wb|w|d|r|bc)(\d+)$/.exec(id) || /^(b)(\d+)-(\d+)$/.exec(id);
  if (!m) return kurzName(id);
  const n = +m[2] + 1;
  return { w: "Wand " + n, we: "Ende " + n, wb: "Boden " + n, d: "D" + n, r: "R" + n, bc: "Ecke " + n, b: "B" + n + "." + (+m[3] + 1) }[m[1]];
}
