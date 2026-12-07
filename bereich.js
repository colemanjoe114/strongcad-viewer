/* StrongCAD Viewer – Seite „Bereich festlegen“ (B3 Scheibe 6, Spec 1.4). Kommt nach „Was nimmst du auf?“ (aufmass.js).
   Karte mit Umriss (Projektpaket aus StrongCAD → Haus-Datei → Hand-Rechteck mit Maßen); je Art:
   Haus = Haus antippen · Wand = Wand antippen, Endpunkte ziehen · Bereich = 4 Ecken ziehen · Detail = Stelle antippen ·
   Raum = ohne Karte, Länge/Breite/Höhe eingeben. Darunter Zusammenfassung aus plan.js und „Aufnahme starten“.
   Koordinaten in Metern wie plan.js: x nach Osten, y nach Süden (Norden oben).
   Bedienung: ein Finger zieht Griffe bzw. verschiebt die Karte, zwei Finger zoomen, Mausrad zoomt. Ziehen läuft über
   Fenster-Ereignisse (Lehre 1181: sonst bricht es nach dem ersten Neuzeichnen ab). „Zurück“ speichert nichts.
   Scheibe 7 (Spec 1.5): Knopf „Hier komme ich nicht hin“ → Fläche mit einem Finger umfahren oder Rechteck ziehen; Fläche antippen =
   Name (Hecke, Nachbar, Teich, Gebäude, Sonstiges) oder entfernen. plan.js plant sofort neu (Punkte in der Fläche ✕, Abstand der
   Seite kleiner); bleibt eine Lücke, steht unten „● Lücke … – Vorschläge ›“ → Blatt mit 4 Wegen, die Wahl geht ins Aufmaß. */
import { IC, esc } from "./start.js";
import { ART } from "./aufmass.js";
import { plane, inVieleck, rechteck, ANNAHME } from "./plan.js";
import { ZONEN_NAMEN, zoneFuerPlan, zonenVieleck, zonenMitte, flaecheVon, planFuersAufmass, lueckenZeilen, lueckeBlattHtml, luecken as lueckenVon, wegName, seiteText } from "./sperre.js";

const IX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const LASSO_PX = 5;            /* Abstand der Lasso-Punkte am Bildschirm */
const ZONE_MIN_M2 = 0.5;       /* ANNAHME: kleinere Flächen gelten als versehentlich gezogen */
const RECHTECK_MIN_M = 0.3;    /* ANNAHME: kleinste Seite eines gezogenen Rechtecks */

const GRIFF_PX = 22;          /* Fangradius der Griffe: 44 px Durchmesser (Bedienregel ≥ 44 px) */
const TIPP_PX = 24;           /* Fangabstand beim Antippen einer Wand */
const HAND_VORGABE = [10, 8]; /* ANNAHME: Hand-Rechteck, bis Maße eingegeben sind */
const ZAHL = (v, n = 2) => (Math.round(v * 10 ** n) / 10 ** n).toFixed(n).replace(".", ",");
const liesZahl = (s) => { const v = parseFloat(String(s || "").trim().replace(/\s/g, "").replace(",", ".")); return isFinite(v) ? v : NaN; };

function huelle(punkte) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of punkte) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
}
function naechsteKante(p, x, y) {
  let best = null;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)), fx = a[0] + t * dx, fy = a[1] + t * dy, d = Math.hypot(x - fx, y - fy);
    if (!best || d < best.d) best = { i, d, fuss: [fx, fy] };
  }
  return best;
}
/* Hilfen für die Namenssetzung (Bildschirmpunkte) */
function kastenSchnitt(a, b, m) { return a[0] < b[2] + m && b[0] < a[2] + m && a[1] < b[3] + m && b[1] < a[3] + m; }
function fussPunkt(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return [a[0] + t * dx, a[1] + t * dy];
}
function streckenSchnitt(p1, p2, p3, p4) {
  const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]); if (Math.abs(d) < 1e-9) return false;
  const u = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d, v = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1;
}
/* Strecke a–c berührt den Kasten b (um m vergrößert) */
function streckeImKasten(a, c, b, m) {
  const x0 = b[0] - m, y0 = b[1] - m, x1 = b[2] + m, y1 = b[3] + m, drin = (p) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
  if (drin(a) || drin(c)) return true;
  const E = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  for (let i = 0; i < 4; i++) if (streckenSchnitt(a, c, E[i], E[(i + 1) % 4])) return true;
  return false;
}
/* Seitenname einer Kante (Außenrichtung), wie plan.js */
function kantenName(p, i) {
  const a = p[i], b = p[(i + 1) % p.length];
  let s = 0; for (let j = 0; j < p.length; j++) { const q = p[(j + 1) % p.length]; s += p[j][0] * q[1] - q[0] * p[j][1]; }
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  let nx = -uy, ny = ux; if (s > 0) { nx = -nx; ny = -ny; }   /* Umlauf im Uhrzeigersinn (y nach Süden) → außen rechts */
  return Math.abs(ny) >= Math.abs(nx) ? (ny > 0 ? "Süd" : "Nord") : (nx > 0 ? "Ost" : "West");
}
/* südlichste Wand (Vorgabe für „Wand“, wie Entwurf) */
function suedWand(p) {
  let best = 0, by = -Infinity;
  for (let i = 0; i < p.length; i++) { const m = (p[i][1] + p[(i + 1) % p.length][1]) / 2; if (kantenName(p, i) === "Süd" && m > by) { by = m; best = i; } }
  return best;
}

/** el = .seite; o = { geraet, projekt, art, umriss: { p, quelle } | null, alt: gespeicherter Bereich | null, toast,
 *  onZurueck(), onStart({ bereich, plan }) }. Rückgabe { stop(), esc() } */
export function oeffneBereich(el, o) {
  const art = o.art, t = ART[art] || { name: art, knapp: art };
  const alt = o.alt && o.alt.art === art ? o.alt : null;
  /* Zustand – erst „Aufnahme starten“ schreibt ihn ins Aufmaß */
  const s = {
    quelle: o.umriss && o.umriss.p && o.umriss.p.length >= 3 ? "datei" : "hand",
    /* Hand-Maße: aus dem Aufmaß, sonst die zuletzt in diesem Projekt eingegebenen (nur bis die App schließt), sonst Vorgabe */
    hand: alt && alt.umriss && alt.umriss.quelle === "hand" && alt.umriss.mass ? alt.umriss.mass.slice() : o.hand ? o.hand.slice() : HAND_VORGABE.slice(),
    handGesetzt: !!((alt && alt.umriss && alt.umriss.quelle === "hand" && alt.umriss.mass) || o.hand),
    haus: alt ? !!alt.haus : false,
    wand: alt && alt.wand ? { a: alt.wand.a.slice(), b: alt.wand.b.slice() } : null,
    flaeche: alt && alt.flaeche ? alt.flaeche.map((q) => q.slice()) : null,
    detail: alt && alt.detail ? alt.detail.slice() : null,
    raum: alt && alt.raum ? { ...alt.raum } : { laenge: "", breite: "", hoehe: "", dach: false },
    sicht: null, massOffen: false,
    /* Scheibe 7: nicht begehbare Flächen, Werkzeug, Lücken-Wege, offenes Blatt */
    zonen: alt && Array.isArray(alt.gesperrt) ? alt.gesperrt.map((z) => ({ name: z.name, form: z.form, quelle: z.quelle, punkte: z.punkte.map((q) => q.slice()) })) : [],
    wege: {}, werkzeug: "wahl", form: "umfahren", lasso: null, blatt: null,
  };
  if (alt && o.altPlan && Array.isArray(o.altPlan.luecken)) for (const l of o.altPlan.luecken) if (l.weg) s.wege[l.seite] = l.weg;
  const umriss = () => (s.quelle === "datei" ? o.umriss.p : rechteck(s.hand[0], s.hand[1]));
  const quelleText = () => (s.quelle === "datei" ? o.umriss.quelle : "Hand-Rechteck " + ZAHL(s.hand[0]) + " × " + ZAHL(s.hand[1]) + " m" + (s.handGesetzt ? "" : " – Maße eingeben"));
  /* Vorgaben je Art */
  if (art === "wand" && !s.wand) { const p = umriss(), i = suedWand(p); s.wand = { a: p[i].slice(), b: p[(i + 1) % p.length].slice() }; }
  if (art === "bereich" && !s.flaeche) {
    const h = huelle(umriss()), x1 = h.x0 - 2, x0 = x1 - 6, y0 = h.y0 + 1, y1 = y0 + 5;   /* ANNAHME: 6 × 5 m westlich neben dem Haus */
    s.flaeche = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  }

  const titel = '<div class="ak"><div class="mitte"><div class="kzeile"><button class="zur" type="button" data-b="zurueck">' + IC.zur + "Art</button></div>" +
    "<h1>Bereich festlegen</h1><div class=\"sub\">" + esc(t.name) + (o.projekt ? " · " + esc(o.projekt.name) : "") + "</div></div></div>";
  const knopf = '<button class="knopf" type="button" data-b="start">Aufnahme starten</button>';
  if (art === "raum") {
    el.innerHTML = '<div class="ap bf" data-s="bereich" data-art="raum">' + titel +
      '<div class="ain"><div class="mitte"><div class="zl">Raum innen – Maße grob</div><div class="liste bf-masse">' +
      feld("laenge", "Länge", s.raum.laenge) + feld("breite", "Breite", s.raum.breite) + feld("hoehe", "Höhe", s.raum.hoehe) + "</div>" +
      '<div class="zl">Was im Raum</div><div class="bf-seg" role="group" aria-label="Raum oder Dachstuhl">' +
      '<button type="button" data-b="dach:0">Raum</button><button type="button" data-b="dach:1">Dachstuhl</button></div>' +
      '<p class="ahinw">Ohne Karte: Standpunkte als Wandreihe je Wand von gegenüber, dazu die Ecken – beim Dachstuhl im Zickzack unter den Sparrenfeldern.</p>' +
      "</div></div>" +
      '<div class="afuss bf-fuss"><div class="mitte"><div class="bf-zus" role="status"></div>' + knopf + "</div></div></div>";
  } else {
    el.innerHTML = '<div class="ap bf" data-s="bereich" data-art="' + art + '">' + titel +
      /* Werkzeugleiste ÜBER der Karte (nicht darauf), damit Knöpfe keine Standpunkte verdecken (Leitstand 1200) */
      '<div class="bf-rumpf"><div class="bf-kspalte"><div class="bf-sw"><button class="bf-nh" type="button" data-b="sperr" aria-pressed="false"></button>' +
      '<div class="bf-form" role="group" aria-label="Fläche umfahren oder Rechteck ziehen" hidden><button type="button" data-b="form:umfahren">Umfahren</button><button type="button" data-b="form:rechteck">Rechteck</button></div></div>' +
      '<div class="bf-karte"><svg class="bf-svg" role="img" aria-label="Karte"></svg>' +
      '<div class="bf-nord" aria-hidden="true">N<span>↑</span></div><div class="bf-mass" aria-hidden="true"><i></i><span></span></div></div></div>' +
      '<div class="bf-fuss"><div class="bf-wkz"></div>' +
      '<button class="bf-quelle" type="button" data-b="umriss" aria-expanded="false"><span class="zt"><b>Umriss</b><i></i></span>' + IC.vor + "</button>" +
      '<div class="bf-hand liste" hidden>' + feld("hl", "Länge Ost–West", ZAHL(s.hand[0])) + feld("ht", "Tiefe Nord–Süd", ZAHL(s.hand[1])) + "</div>" +
      '<div class="bf-zus" role="status"></div>' + knopf + "</div></div>" +
      '<div class="su-blatt bf-blatt" role="dialog" aria-label="Nicht begehbar" hidden></div></div>';
  }
  const $ = (q) => el.querySelector(q);
  const svg = $(".bf-svg"), kartenEl = $(".bf-karte"), zus = $(".bf-zus"), startKnopf = $('[data-b="start"]'), blattEl = $(".bf-blatt");

  function feld(k, name, wert) {
    return '<label class="zeile bf-feld"><span class="zt"><b>' + esc(name) + '</b></span><input type="text" inputmode="decimal" autocomplete="off" data-m="' + k +
      '" value="' + esc(wert) + '" placeholder="0,00"><span class="bf-einh">m</span></label>';
  }

  /* ---------- Rechnen ---------- */
  function eingabe() {
    const e = { art };
    if (art === "raum") {
      const l = liesZahl(s.raum.laenge), b = liesZahl(s.raum.breite), h = liesZahl(s.raum.hoehe);
      if (!(l > 0 && b > 0 && h > 0)) return null;
      e.raum = { breite: l, tiefe: b, hoehe: h, dach: !!s.raum.dach }; return e;
    }
    e.umriss = umriss();
    e.sperr = s.zonen.map(zoneFuerPlan);
    if (art === "haus") return s.haus ? e : null;
    if (art === "wand") { if (!s.wand) return null; e.wand = { a: s.wand.a, b: s.wand.b }; return e; }
    if (art === "bereich") { e.bereich = s.flaeche; return e; }
    if (art === "detail") { if (!s.detail) return null; e.detail = { punkt: s.detail }; return e; }
    return null;
  }
  let plan = null;
  function rechne() { const e = eingabe(); plan = e ? plane(e) : null; return plan; }

  /* ---------- Karte ---------- */
  let W = 0, H = 0;
  function passend() {
    const pk = [...umriss()];
    if (s.flaeche) pk.push(...s.flaeche);
    if (plan) for (const q of plan.P) pk.push([q.x, q.y]);
    else { const h = huelle(umriss()), r = art === "detail" ? ANNAHME.DETAIL_RADIUS : art === "wand" ? ANNAHME.WAND_ABSTAND : ANNAHME.ABSTAND; pk.push([h.x0 - r, h.y0 - r], [h.x1 + r, h.y1 + r]); }
    const h = huelle(pk), w = Math.max(4, h.x1 - h.x0), hh = Math.max(4, h.y1 - h.y0), k = Math.min((W - 48) / w, (H - 48) / hh);
    s.sicht = { cx: (h.x0 + h.x1) / 2, cy: (h.y0 + h.y1) / 2, k: Math.max(2, Math.min(120, k)) };
  }
  const welt = (cx, cy) => { const r = svg.getBoundingClientRect(), v = s.sicht; return [v.cx + (cx - r.left - W / 2) / v.k, v.cy + (cy - r.top - H / 2) / v.k]; };
  function zeichne() {
    if (art === "raum") return;
    const r = kartenEl.getBoundingClientRect(); W = r.width; H = r.height;
    if (!W || !H) return;
    if (!s.sicht) passend();
    const v = s.sicht, k = v.k, x0 = v.cx - W / 2 / k, y0 = v.cy - H / 2 / k;
    svg.setAttribute("viewBox", x0.toFixed(3) + " " + y0.toFixed(3) + " " + (W / k).toFixed(3) + " " + (H / k).toFixed(3));
    svg.setAttribute("width", W); svg.setAttribute("height", H);
    const px = (n) => (n / k).toFixed(3), P = (pp) => pp.map((q) => q[0].toFixed(3) + " " + q[1].toFixed(3)).join("L");
    let g = "";
    /* Raster 1 m / 5 m */
    const schritt = k < 8 ? 5 : 1;
    for (let x = Math.floor(x0 / schritt) * schritt; x < x0 + W / k; x += schritt) g += '<path class="r' + (x % 5 === 0 ? "5" : "1") + '" d="M' + x + " " + y0 + "V" + (y0 + H / k) + '"/>';
    for (let y = Math.floor(y0 / schritt) * schritt; y < y0 + H / k; y += schritt) g += '<path class="r' + (y % 5 === 0 ? "5" : "1") + '" d="M' + x0 + " " + y + "H" + (x0 + W / k) + '"/>';
    /* Umriss */
    const u = umriss();
    g += '<path class="um' + (art === "haus" && s.haus ? " gew" : "") + '" d="M' + P(u) + 'Z"/>';
    if (art === "haus" && !s.haus) { const h = huelle(u); g += '<text class="tx" x="' + ((h.x0 + h.x1) / 2).toFixed(2) + '" y="' + ((h.y0 + h.y1) / 2).toFixed(2) + '" font-size="' + px(15) + '" text-anchor="middle" dominant-baseline="middle">antippen</text>'; }
    if (art === "wand" || art === "detail") for (let i = 0; i < u.length; i++) { const a = u[i], b = u[(i + 1) % u.length]; g += '<path class="wk" d="M' + P([a, b]) + '"/>'; }
    /* nicht begehbar: rot schraffiert mit Name (Muster in Weltmaß, Strichabstand 8 px) */
    g += '<defs><pattern id="bfsch" patternUnits="userSpaceOnUse" width="' + px(8) + '" height="' + px(8) + '" patternTransform="rotate(45)"><path class="zsch" d="M0 0V' + px(8) + '" stroke-width="' + px(2) + '"/></pattern></defs>';
    s.zonen.forEach((z, i) => { g += '<path class="zo" data-z="' + i + '" d="M' + P(zonenVieleck(z)) + 'Z"/>'; });
    if (s.lasso && s.lasso.weg.length > 1) {
      if (s.lasso.form === "rechteck") { const [a, b] = [s.lasso.weg[0], s.lasso.weg[s.lasso.weg.length - 1]]; g += '<path class="la" d="M' + P([a, [b[0], a[1]], b, [a[0], b[1]]]) + 'Z"/>'; }
      else g += '<path class="la" d="M' + P(s.lasso.weg) + '"/>';
    }
    /* Standpunkte (aus plan.js) */
    if (plan) for (const q of plan.P) {
      const rr = px(q.schraeg || q.boden ? 4 : 4.5);
      g += q.frei ? '<circle class="sp' + (q.schraeg ? " sch" : q.boden ? " bo" : "") + '" cx="' + q.x.toFixed(3) + '" cy="' + q.y.toFixed(3) + '" r="' + rr + '"/>'
        : (s.zonen.length ? '<path class="spxh" d="M' + (q.x - 4 / k) + " " + (q.y - 4 / k) + "l" + px(8) + " " + px(8) + "m0 " + px(-8) + "l" + px(-8) + " " + px(8) + '"/>' : "") +
          '<path class="spx" d="M' + (q.x - 4 / k) + " " + (q.y - 4 / k) + "l" + px(8) + " " + px(8) + "m0 " + px(-8) + "l" + px(-8) + " " + px(8) + '"/>';
    }
    /* Auswahl + Griffe */
    const griff = (id, q) => '<circle class="gr" cx="' + q[0].toFixed(3) + '" cy="' + q[1].toFixed(3) + '" r="' + px(9) + '"/><circle class="gf" data-g="' + id + '" cx="' + q[0].toFixed(3) + '" cy="' + q[1].toFixed(3) + '" r="' + px(GRIFF_PX) + '"/>';
    if (art === "wand" && s.wand) g += '<path class="wa" d="M' + P([s.wand.a, s.wand.b]) + '"/>' + griff("a", s.wand.a) + griff("b", s.wand.b);
    if (art === "bereich" && s.flaeche) { g += '<path class="fl" d="M' + P(s.flaeche) + 'Z"/>'; s.flaeche.forEach((q, i) => { g += griff("f" + i, q); }); }
    if (art === "detail" && s.detail) g += '<circle class="dr" cx="' + s.detail[0].toFixed(3) + '" cy="' + s.detail[1].toFixed(3) + '" r="' + ANNAHME.DETAIL_RADIUS + '"/><circle class="dp" cx="' + s.detail[0].toFixed(3) + '" cy="' + s.detail[1].toFixed(3) + '" r="' + px(8) + '"/>';
    g += namenSetzen(k, x0, y0);
    svg.innerHTML = g;
    /* Maßstab: 1/2/5/10/20 m, ca. 60–140 px */
    const m = [1, 2, 5, 10, 20, 50].find((x) => x * k >= 60) || 50, ms = $(".bf-mass");
    ms.querySelector("i").style.width = Math.round(m * k) + "px"; ms.querySelector("span").textContent = m + " m";
  }

  /* ---------- Namen der Flächen frei setzen (Regel: Beschriftung nie übereinander, nie auf Linien oder Punkten) ----------
     Alles in Bildschirmpunkten. Zuerst in der Fläche (Raster 6 px, nächst der Mitte des sichtbaren Teils), sonst daneben mit
     kurzer Führungslinie (Ringe 18–170 px, 16 Richtungen). Abstand zu Standpunkten/✕/Griffen ≥ 4 px, keine Linie (Umriss, Wand,
     Flächenränder) im Kasten, kein Kasten über einem anderen Namen, Nordpfeil oder Maßstab. */
  let messKtx = null;
  function textBreite(t) {
    try { messKtx = messKtx || document.createElement("canvas").getContext("2d"); messKtx.font = "650 12.5px " + (getComputedStyle(svg).fontFamily || "sans-serif"); return messKtx.measureText(t).width; }
    catch (f) { return t.length * 7.6; }
  }
  const NAME_H = 16, NAME_RAND = 4;
  function namenSetzen(k, x0, y0) {
    if (!s.zonen.length) return "";
    const S = (q) => [(q[0] - x0) * k, (q[1] - y0) * k];
    const kreise = [], strecken = [], kaesten = [[W - 36, 0, W, 42], [0, H - 32, 160, H]];   /* Nordpfeil, Maßstab */
    if (plan) for (const q of plan.P) kreise.push([...S([q.x, q.y]), 6.5]);
    if (art === "wand" && s.wand) { kreise.push([...S(s.wand.a), 9], [...S(s.wand.b), 9]); strecken.push([S(s.wand.a), S(s.wand.b)]); }
    if (art === "detail" && s.detail) kreise.push([...S(s.detail), 8]);
    const ring = (p) => p.forEach((a, i) => strecken.push([a, p[(i + 1) % p.length]]));
    const uS = umriss().map(S);
    ring(uS);
    if (art === "bereich" && s.flaeche) { ring(s.flaeche.map(S)); s.flaeche.forEach((q) => kreise.push([...S(q), 9])); }
    if (art === "haus" && !s.haus) { const h = huelle(umriss()), c = S([(h.x0 + h.x1) / 2, (h.y0 + h.y1) / 2]); kaesten.push([c[0] - 38, c[1] - 12, c[0] + 38, c[1] + 12]); }
    const zonenS = s.zonen.map((z) => zonenVieleck(z).map(S));
    zonenS.forEach(ring);
    let g = "";
    s.zonen.forEach((z, i) => {
      const w = textBreite(z.name) + 8, poly = zonenS[i];
      /* Führungslinie vom nächsten Randpunkt der Fläche bis an den Namenskasten (null = Kasten berührt die Fläche) */
      const fuehrung = (pos) => {
        let best = null;
        for (let j = 0; j < poly.length; j++) { const a = poly[j], c = poly[(j + 1) % poly.length], f = fussPunkt(pos, a, c), d = Math.hypot(f[0] - pos[0], f[1] - pos[1]); if (!best || d < best.d) best = { d, f }; }
        const dx = best.f[0] - pos[0], dy = best.f[1] - pos[1], t = Math.min(w / 2 / Math.max(Math.abs(dx), 1e-6), NAME_H / 2 / Math.max(Math.abs(dy), 1e-6));
        return t < 1 ? [best.f, [pos[0] + dx * t, pos[1] + dy * t]] : null;
      };
      let linieStreng = true;      /* 1. Durchgang: Führungslinie kreuzt keinen Punkt und keinen Namen; 2. Durchgang ohne diese Bedingung */
      const pruefe = (cx, cy, innen) => {
        const b = [cx - w / 2, cy - NAME_H / 2, cx + w / 2, cy + NAME_H / 2];
        if (b[0] < 4 || b[1] < 4 || b[2] > W - 4 || b[3] > H - 4) return false;
        if (inVieleck(uS, cx, cy)) return false;      /* nie im Hausumriss */
        if (!innen && linieStreng) {
          const L = fuehrung([cx, cy]);
          if (L) {
            for (const [x, y, r] of kreise) { const f = fussPunkt([x, y], L[0], L[1]); if (Math.hypot(f[0] - x, f[1] - y) < r - 0.5) return false; }
            for (const q of kaesten.slice(2)) if (streckeImKasten(L[0], L[1], q, 1)) return false;
          }
        }
        for (const q of kaesten) if (kastenSchnitt(b, q, 2)) return false;
        for (const [x, y, r] of kreise) if (x > b[0] - r - NAME_RAND && x < b[2] + r + NAME_RAND && y > b[1] - r - NAME_RAND && y < b[3] + r + NAME_RAND) return false;
        for (const [a, c] of strecken) if (streckeImKasten(a, c, b, 2)) return false;
        const ecken = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [cx, cy]];
        if (innen) { if (!ecken.every((e) => inVieleck(poly, e[0], e[1]))) return false; for (let j = 0; j < zonenS.length; j++) if (j !== i && ecken.some((e) => inVieleck(zonenS[j], e[0], e[1]))) return false; }
        else if (zonenS.some((p) => ecken.some((e) => inVieleck(p, e[0], e[1])))) return false;
        return true;
      };
      /* sichtbarer Teil der Fläche */
      const hb = huelle(poly), vx0 = Math.max(0, hb.x0), vx1 = Math.min(W, hb.x1), vy0 = Math.max(0, hb.y0), vy1 = Math.min(H, hb.y1);
      const m = [(vx0 + vx1) / 2, (vy0 + vy1) / 2];
      let pos = null, innen = false;
      if (vx1 > vx0 && vy1 > vy0) {
        const kand = [];
        for (let x = vx0 + w / 2; x <= vx1 - w / 2; x += 6) for (let y = vy0 + NAME_H / 2; y <= vy1 - NAME_H / 2; y += 6) kand.push([x, y, Math.hypot(x - m[0], y - m[1])]);
        kand.sort((p, q) => p[2] - q[2]);
        for (const [x, y] of kand) if (pruefe(x, y, true)) { pos = [x, y]; innen = true; break; }
        const anker = [Math.max(4, Math.min(W - 4, m[0])), Math.max(4, Math.min(H - 4, m[1]))];
        for (const streng of [true, false]) {
          if (pos) break;
          linieStreng = streng;
          suche: for (const r of [18, 28, 40, 55, 72, 92, 115, 140, 170, 210]) for (let j = 0; j < 24; j++) {
            const wk = j * Math.PI / 12, x = anker[0] + r * Math.cos(wk) * (1 + w / 60), y = anker[1] + r * Math.sin(wk);
            if (pruefe(x, y, false)) { pos = [x, y]; break suche; }
          }
        }
      }
      if (!pos) return;          /* Fläche nicht sichtbar oder kein freier Platz: kein Name (lieber keiner als einer auf Punkten) */
      const welt = (q) => (x0 + q[0] / k).toFixed(3) + " " + (y0 + q[1] / k).toFixed(3);
      if (!innen) { const L = fuehrung(pos); if (L) g += '<path class="zo-f" d="M' + welt(L[0]) + "L" + welt(L[1]) + '"/>'; }
      g += '<text class="zo-t' + (innen ? "" : " aussen") + '" x="' + (x0 + pos[0] / k).toFixed(3) + '" y="' + (y0 + pos[1] / k).toFixed(3) + '" font-size="' + (12.5 / k).toFixed(3) +
        '" stroke-width="' + (3 / k).toFixed(3) + '" text-anchor="middle" dominant-baseline="middle">' + esc(z.name) + "</text>";
      kaesten.push([pos[0] - w / 2, pos[1] - NAME_H / 2, pos[0] + w / 2, pos[1] + NAME_H / 2]);
    });
    return g;
  }

  /* ---------- Text unten ---------- */
  const WKZ = { haus: "Haus antippen", wand: "Wand antippen oder Endpunkte ziehen", bereich: "Ecken ziehen", detail: "Stelle an der Wand antippen" };
  function zeigeText() {
    rechne();
    const bereit = !!plan;
    startKnopf.setAttribute("aria-disabled", String(!bereit));
    if (art !== "raum") {
      const sp = s.werkzeug === "sperr";
      $(".bf-wkz").textContent = sp ? (s.form === "rechteck" ? "Rechteck über die Fläche ziehen" : "Fläche mit einem Finger umfahren") + " · Fläche antippen = Name · zwei Finger zoomen"
        : WKZ[art] + " · zwei Finger zoomen";
      const nh = $(".bf-nh"); nh.setAttribute("aria-pressed", String(sp)); nh.textContent = sp ? "✓ Markieren fertig" : "Hier komme ich nicht hin";
      $(".bf-form").hidden = !sp;
      el.querySelectorAll(".bf-form button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.b === "form:" + s.form)));
      svg.classList.toggle("zeichnen", sp);
      $(".bf-quelle i").textContent = quelleText();
      $(".bf-quelle").setAttribute("aria-expanded", String(s.massOffen));
      $(".bf-hand").hidden = !(s.massOffen && s.quelle === "hand");
    } else el.querySelectorAll(".bf-seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.b === "dach:" + (s.raum.dach ? 1 : 0))));
    let h;
    if (!plan) h = '<div class="bf-z1">' + ({ haus: "Noch kein Haus gewählt.", wand: "Noch keine Wand gewählt.", detail: "Noch keine Stelle gewählt.", raum: "Länge, Breite und Höhe eingeben." }[art] || "") + "</div>";
    else {
      h = '<div class="bf-z1"><b>' + plan.standpunkte + " Standpunkte · " + plan.fotos + " Fotos</b> · ca. " + plan.minuten + " min (geschätzt)</div>";
      const z2 = art === "haus" ? "Ring " + ZAHL(ANNAHME.ABSTAND, 0) + " m ums Haus, Ecken schräg, 2 Reihen"
        : art === "wand" ? (kantenText() + "Wand " + ZAHL(plan.L) + " m · Abstand " + ZAHL(plan.d, 0) + " m · 2 Reihen, je Ende schräg, 3 vom Boden")
        : art === "bereich" ? "Fläche " + ZAHL(plan.flaeche, 1) + " m² · Ring " + ZAHL(ANNAHME.BEREICH_RING, 1) + " m außen, 2 von oben"
        : art === "detail" ? "Halbkreis " + ZAHL(ANNAHME.DETAIL_RADIUS, 1) + " m · " + ANNAHME.DETAIL_HOEHEN + " Höhen"
        : (s.raum.dach ? "Dachstuhl: Zickzack unter den Sparrenfeldern" : "Wandreihe je Wand von gegenüber + Ecken") + " · 2 Höhen";
      h += '<div class="bf-z2">' + esc(z2) + "</div>";
      /* Neuplanung sichtbar: Seiten mit kleinerem Abstand oder gestrichenen Punkten (Haus), sonst Zahl der gestrichenen */
      if (art === "haus" && plan.seiten) for (const [n, se] of Object.entries(plan.seiten)) {
        if (se.d < ANNAHME.ABSTAND - 0.01 || se.gesperrt) h += '<div class="bf-z2">' + esc(seiteText(n)) + ": Abstand " + ZAHL(se.d, se.d % 1 ? 1 : 0) + " m" + (se.gesperrt ? " · " + se.gesperrt + " gestrichen" : "") + (se.schraeg ? " · " + se.schraeg + " schräg vom Rand" : "") + "</div>";
      } else if (s.zonen.length) { const n = plan.P.filter((q) => !q.frei).length; if (n) h += '<div class="bf-z2">' + n + " Standpunkte in nicht begehbaren Flächen gestrichen</div>"; }
      for (const x of plan.hinweise || []) h += '<div class="bf-z2 gelbt">● ' + esc(x) + "</div>";
      h += lueckenZeilen(plan, s.wege, "data-b");
    }
    zus.innerHTML = h;
    if (s.blatt && s.blatt.art === "luecke" && !lueckenVon(plan).some((l) => l.seite === s.blatt.seite)) blattZu();
  }
  function kantenText() {
    const u = umriss();
    for (let i = 0; i < u.length; i++) {
      const a = u[i], b = u[(i + 1) % u.length], gleich = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01;
      if ((gleich(a, s.wand.a) && gleich(b, s.wand.b)) || (gleich(a, s.wand.b) && gleich(b, s.wand.a))) return kantenName(u, i) + "wand · ";
    }
    return "";
  }
  const neu = () => { zeigeText(); zeichne(); };

  /* ---------- Blatt: Fläche benennen/entfernen, Lücke mit 4 Wegen ---------- */
  function blattAuf(b) { s.blatt = b; blattFuellen(); }
  function blattZu() { s.blatt = null; if (blattEl) { blattEl.hidden = true; blattEl.innerHTML = ""; } }
  function blattFuellen() {
    if (!blattEl) return;
    const b = s.blatt; if (!b) { blattZu(); return; }
    if (b.art === "zone") {
      const z = s.zonen[b.i]; if (!z) { blattZu(); return; }
      blattEl.setAttribute("aria-label", "Nicht begehbar");
      blattEl.innerHTML = '<div class="bk"><div class="bt">' + (b.neu ? "Neue Fläche – nicht begehbar" : "Nicht begehbar") + '</div><button class="x" type="button" data-b="blattzu" aria-label="Schließen">' + IX + "</button></div>" +
        '<div class="bf-chips" role="group" aria-label="Name der Fläche">' + ZONEN_NAMEN.map((n) => '<button class="bf-chip" type="button" data-b="zname:' + esc(n) + '" aria-pressed="' + (z.name === n) + '">' + esc(n) + "</button>").join("") + "</div>" +
        '<p class="lb-txt">' + (z.quelle === "rechteck" ? "Rechteck" : "Umfahren") + " · ca. " + ZAHL(flaecheVon(zonenVieleck(z)), 1) + " m² · Standpunkte darin werden gestrichen.</p>" +
        '<button class="knopf zw" type="button" data-b="zweg">Fläche entfernen</button>';
    } else if (b.art === "luecke") {
      blattEl.setAttribute("aria-label", "Lücke");
      blattEl.innerHTML = lueckeBlattHtml(plan, b.seite, b.wahl, "data-b", IX) + '<p class="ahinw">Die Wahl wird mit „Aufnahme starten“ im Aufmaß gespeichert.</p>';
    }
    blattEl.hidden = false;
  }
  /* Klick neben das Blatt (außerhalb der Karte) schließt es */
  function daneben(ev) { if (s.blatt && blattEl && !blattEl.contains(ev.target) && !(svg && svg.contains(ev.target))) blattZu(); }
  el.addEventListener("pointerdown", daneben, true);

  /* ---------- Bedienung Karte ---------- */
  const finger = new Map(); let zug = null;
  /* oberste Fläche unter dem Finger (zuletzt gezeichnete zuerst) */
  function zoneBei(x, y) { for (let i = s.zonen.length - 1; i >= 0; i--) if (inVieleck(zonenVieleck(s.zonen[i]), x, y)) return i; return -1; }
  function tipp(x, y) {
    const u = umriss(), k = s.sicht.k, zi = zoneBei(x, y);
    if (s.werkzeug === "sperr") {
      if (zi >= 0) blattAuf({ art: "zone", i: zi });
      else o.toast(s.form === "rechteck" ? "Rechteck über die Fläche ziehen – oder eine Fläche antippen." : "Die Fläche mit einem Finger umfahren – oder eine Fläche antippen.");
      return;
    }
    if (art === "haus") {
      const nah = naechsteKante(u, x, y);
      if (inVieleck(u, x, y) || nah.d < TIPP_PX / k) { s.haus = !s.haus; neu(); }
      else if (zi >= 0) blattAuf({ art: "zone", i: zi });
      else o.toast("Das Haus antippen – innerhalb des Umrisses.");
    } else if (art === "wand") {
      const n = naechsteKante(u, x, y);
      if (n.d <= TIPP_PX / k + 0.5) { s.wand = { a: u[n.i].slice(), b: u[(n.i + 1) % u.length].slice() }; neu(); }
      else if (zi >= 0) blattAuf({ art: "zone", i: zi });
      else o.toast("Eine Wand des Umrisses antippen – oder die Endpunkte ziehen.");
    } else if (art === "detail") {
      const n = naechsteKante(u, x, y);
      if (n.d <= TIPP_PX / k + 1.5) { s.detail = n.fuss; neu(); }
      else if (zi >= 0) blattAuf({ art: "zone", i: zi });
      else o.toast("Die Stelle an der Wand antippen.");
    } else if (art === "bereich" && zi >= 0) blattAuf({ art: "zone", i: zi });
  }
  /* gezogene Fläche übernehmen: Rechteck aus zwei Ecken, Lasso als Vieleck (Punkte ausgedünnt) */
  function zoneFertig(l) {
    if (l.form === "rechteck") {
      const a = l.weg[0], b = l.weg[l.weg.length - 1];
      if (Math.abs(b[0] - a[0]) < RECHTECK_MIN_M || Math.abs(b[1] - a[1]) < RECHTECK_MIN_M) { o.toast("Rechteck zu klein – weiter ziehen."); return; }
      s.zonen.push({ name: "Sonstiges", form: "rechteck", quelle: "rechteck", punkte: [a.map(r2m), b.map(r2m)] });
    } else {
      const p = l.weg.map((q) => q.map(r2m));
      if (p.length < 3 || flaecheVon(p) < ZONE_MIN_M2) { o.toast("Fläche zu klein – mit dem Finger ganz herum fahren."); return; }
      s.zonen.push({ name: "Sonstiges", form: "poly", quelle: "umfahren", punkte: p });
    }
    neu(); blattAuf({ art: "zone", i: s.zonen.length - 1, neu: true });
  }
  const r2m = (v) => Math.round(v * 100) / 100;
  function fang(q) {   /* Endpunkt rastet an Ecken des Umrisses ein (16 px) */
    for (const e of umriss()) if (Math.hypot(e[0] - q[0], e[1] - q[1]) < 16 / s.sicht.k) return e.slice();
    return q;
  }
  function unten(ev) {
    if (art === "raum") return;
    ev.preventDefault();
    if (s.blatt && !finger.size) { blattZu(); return; }      /* Klick daneben schließt das Blatt */
    try { svg.setPointerCapture(ev.pointerId); } catch (f) { /* egal */ }
    finger.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (finger.size === 2) {
      if (s.lasso) { s.lasso = null; }      /* zweiter Finger: Zeichnen abbrechen, zoomen */
      const [p, q] = [...finger.values()]; zug = { art: "zwei", d0: Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, m0: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], sicht: { ...s.sicht } }; zug.w0 = welt(zug.m0[0], zug.m0[1]); return;
    }
    if (finger.size > 2) return;
    if (s.werkzeug === "sperr") { zug = { art: "zeichnen", x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY, m: false, weg: [welt(ev.clientX, ev.clientY)] }; return; }
    const g = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-g");
    zug = { art: g ? "griff" : "karte", g, x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY, m: false };
  }
  function bewegt(ev) {
    if (!finger.has(ev.pointerId) || !zug) return;
    finger.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (zug.art === "zwei" && finger.size >= 2) {
      const [p, q] = [...finger.values()], d = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const k = Math.max(2, Math.min(160, zug.sicht.k * d / zug.d0)), r = svg.getBoundingClientRect();
      s.sicht = { k, cx: zug.w0[0] - (m[0] - r.left - W / 2) / k, cy: zug.w0[1] - (m[1] - r.top - H / 2) / k };
      zeichne(); return;
    }
    if (!zug.m && Math.hypot(ev.clientX - zug.x, ev.clientY - zug.y) > 6) zug.m = true;
    if (!zug.m) return;
    if (zug.art === "zeichnen") {
      if (Math.hypot(ev.clientX - zug.lx, ev.clientY - zug.ly) < LASSO_PX) return;
      zug.weg.push(welt(ev.clientX, ev.clientY)); s.lasso = { form: s.form, weg: zug.weg }; zeichne();
    } else if (zug.art === "griff") {
      const q = welt(ev.clientX, ev.clientY);
      if (zug.g === "a" || zug.g === "b") s.wand[zug.g] = fang(q);
      else if (zug.g && zug.g[0] === "f") s.flaeche[+zug.g.slice(1)] = q;
      neu();
    } else if (zug.art === "karte") {
      s.sicht.cx -= (ev.clientX - zug.lx) / s.sicht.k; s.sicht.cy -= (ev.clientY - zug.ly) / s.sicht.k; zeichne();
    }
    zug.lx = ev.clientX; zug.ly = ev.clientY;
  }
  function los(ev) {
    if (!finger.has(ev.pointerId)) return;
    finger.delete(ev.pointerId);
    if (!zug) return;
    if (zug.art === "zwei") { if (!finger.size) zug = null; else zug = { art: "nichts" }; return; }
    const z = zug; zug = finger.size ? { art: "nichts" } : null;
    if (z.art === "zeichnen") {
      const l = s.lasso; s.lasso = null;
      if (z.m && l && ev.type === "pointerup") { l.weg.push(welt(ev.clientX, ev.clientY)); zoneFertig(l); }
      else if (!z.m && ev.type === "pointerup") { const [x, y] = welt(ev.clientX, ev.clientY); tipp(x, y); }
      zeichne(); return;
    }
    if (z.art === "karte" && !z.m && ev.type === "pointerup") { const [x, y] = welt(ev.clientX, ev.clientY); tipp(x, y); }
  }
  function rad(ev) {
    if (art === "raum") return;
    ev.preventDefault();
    const w0 = welt(ev.clientX, ev.clientY), k = Math.max(2, Math.min(160, s.sicht.k * Math.exp(-ev.deltaY * 0.0015))), r = svg.getBoundingClientRect();
    s.sicht = { k, cx: w0[0] - (ev.clientX - r.left - W / 2) / k, cy: w0[1] - (ev.clientY - r.top - H / 2) / k };
    zeichne();
  }
  if (svg) {
    svg.addEventListener("pointerdown", unten);
    svg.addEventListener("wheel", rad, { passive: false });
  }
  window.addEventListener("pointermove", bewegt);
  window.addEventListener("pointerup", los);
  window.addEventListener("pointercancel", los);
  let ro = null;
  if (kartenEl) try { ro = new ResizeObserver(() => { const r = kartenEl.getBoundingClientRect(); if (Math.abs(r.width - W) > 1 || Math.abs(r.height - H) > 1) { s.sicht = null; zeichne(); } }); ro.observe(kartenEl); } catch (f) { /* alt */ }

  /* ---------- Knöpfe und Eingaben ---------- */
  function starten() {
    rechne();
    if (!plan) { o.toast({ haus: "Erst das Haus antippen.", wand: "Erst eine Wand wählen.", detail: "Erst die Stelle an der Wand antippen.", raum: "Erst Länge, Breite und Höhe eingeben." }[art] || "Erst den Bereich festlegen."); return; }
    const r2 = (v) => Math.round(v * 100) / 100;
    const bereich = { art, gesetzt: new Date().toISOString() };
    if (art !== "raum") bereich.gesperrt = s.zonen.map((z) => ({ name: z.name, form: z.form, quelle: z.quelle, punkte: z.punkte.map((q) => [r2(q[0]), r2(q[1])]) }));
    if (art === "raum") bereich.raum = { laenge: liesZahl(s.raum.laenge), breite: liesZahl(s.raum.breite), hoehe: liesZahl(s.raum.hoehe), dach: !!s.raum.dach };
    else {
      bereich.umriss = { quelle: s.quelle === "hand" ? "hand" : (o.umriss.art || "datei"), text: quelleText(), p: umriss().map((q) => [r2(q[0]), r2(q[1])]) };
      if (s.quelle === "hand") bereich.umriss.mass = s.hand.slice();
      if (art === "haus") bereich.haus = true;
      if (art === "wand") bereich.wand = { a: s.wand.a.map(r2), b: s.wand.b.map(r2) };
      if (art === "bereich") bereich.flaeche = s.flaeche.map((q) => [r2(q[0]), r2(q[1])]);
      if (art === "detail") bereich.detail = s.detail.map(r2);
    }
    o.onStart({ bereich, plan: planFuersAufmass(plan, art === "raum" ? [] : s.zonen, s.wege, []) });
  }
  function klick(ev) {
    const b = ev.target.closest("[data-b]"); if (!b || !el.contains(b)) return;
    const [k, w] = b.dataset.b.split(":");
    if (k === "zurueck") o.onZurueck();
    else if (k === "start") starten();
    else if (k === "umriss") {
      if (s.quelle === "hand") { s.massOffen = !s.massOffen; zeigeText(); if (s.massOffen) { const f = $('[data-m="hl"]'); if (f) f.focus(); } }
      else o.toast("Umriss aus " + o.umriss.quelle + ".");
    } else if (k === "dach") { s.raum.dach = w === "1"; zeigeText(); }
    else if (k === "sperr") { s.werkzeug = s.werkzeug === "sperr" ? "wahl" : "sperr"; s.lasso = null; blattZu(); neu(); }
    else if (k === "form") { s.form = w === "rechteck" ? "rechteck" : "umfahren"; zeigeText(); }
    else if (k === "blattzu") blattZu();
    else if (k === "zname") { const z = s.blatt && s.zonen[s.blatt.i]; if (z) { z.name = b.dataset.b.slice(6); s.blatt.neu = false; neu(); blattFuellen(); } }
    else if (k === "zweg") { if (s.blatt && s.zonen[s.blatt.i]) { const n = s.zonen[s.blatt.i].name; s.zonen.splice(s.blatt.i, 1); blattZu(); neu(); o.toast("Fläche „" + n + "“ entfernt – neu gerechnet."); } }
    else if (k === "luecke") { const seite = b.dataset.b.slice(7); blattAuf({ art: "luecke", seite, wahl: s.wege[seite] || null }); }
    else if (k === "weg") { if (s.blatt && s.blatt.art === "luecke") { s.blatt.wahl = w; blattFuellen(); } }
    else if (k === "wegok") {
      if (!s.blatt || s.blatt.art !== "luecke") return;
      if (!s.blatt.wahl) { o.toast("Erst einen Weg antippen."); return; }
      s.wege[s.blatt.seite] = s.blatt.wahl; const t = seiteText(s.blatt.seite) + ": " + wegName(s.blatt.wahl);
      blattZu(); zeigeText(); o.toast("Lücke " + t + " – wird mit „Aufnahme starten“ gespeichert.");
    }
  }
  function tippt(ev) {
    const f = ev.target.closest("[data-m]"); if (!f) return;
    const m = f.dataset.m;
    if (m === "hl" || m === "ht") {
      const v = liesZahl(f.value); if (!(v >= 1 && v <= 200)) return;
      const alt0 = umriss();
      s.hand[m === "hl" ? 0 : 1] = v; s.handGesetzt = true;
      if (o.onHand) o.onHand(s.hand.slice());
      /* gewählte Wand bleibt dieselbe Seite */
      if (art === "wand" && s.wand) { const i = alt0.findIndex((q) => Math.hypot(q[0] - s.wand.a[0], q[1] - s.wand.a[1]) < 0.01); const u = umriss(); if (i >= 0) { const j = alt0.findIndex((q) => Math.hypot(q[0] - s.wand.b[0], q[1] - s.wand.b[1]) < 0.01); s.wand = { a: u[i].slice(), b: (j >= 0 ? u[j] : s.wand.b).slice() }; } }
      if (art === "detail" && s.detail) { const n = naechsteKante(umriss(), s.detail[0], s.detail[1]); s.detail = n.fuss; }
      s.sicht = null; neu();
    } else { s.raum[m] = f.value; zeigeText(); }
  }
  el.addEventListener("click", klick);
  el.addEventListener("input", tippt);

  zeigeText();
  requestAnimationFrame(() => { zeichne(); });

  return {
    esc() {
      if (s.blatt) { blattZu(); return true; }
      if (s.werkzeug === "sperr") { s.werkzeug = "wahl"; s.lasso = null; neu(); return true; }
      o.onZurueck(); return true;
    },
    stop() {
      el.removeEventListener("click", klick); el.removeEventListener("input", tippt); el.removeEventListener("pointerdown", daneben, true);
      window.removeEventListener("pointermove", bewegt); window.removeEventListener("pointerup", los); window.removeEventListener("pointercancel", los);
      if (ro) ro.disconnect();
    },
    /* nur für die eigene Prüfung: Weltpunkt → Bildschirmpunkt, aktueller Plan */
    _bild(x, y) { const r = svg.getBoundingClientRect(), v = s.sicht; return [r.left + W / 2 + (x - v.cx) * v.k, r.top + H / 2 + (y - v.cy) * v.k]; },
    _plan() { rechne(); return plan ? { standpunkte: plan.standpunkte, fotos: plan.fotos, minuten: plan.minuten } : null; },
    _zustand: s,
  };
}
