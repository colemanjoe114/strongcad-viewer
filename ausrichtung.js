/* StrongCAD Viewer – Ausrichtung beruhigen (B3, Auftrag 1212, Spec 1.6 Nachtrag).
   Reines Rechen-Modul ohne Oberfläche; der Sucher (aufnahme.js) füttert es mit den Sensor-Ereignissen.
   - Blickrichtung der KAMERA (Rückseite des Geräts = −z) aus alpha/beta/gamma über die Drehmatrix (W3C, Folge Z-X'-Y''),
     nicht die Oberkante des Geräts (webkitCompassHeading gilt für die Oberkante bei flachem Gerät und kippt beim
     Senkrecht-Halten um 180°). Schaut die Kamera fast senkrecht nach unten/oben, zählt die Bild-Oberkante.
   - iPhone: alpha ist dort relativ (Kreisel, ruhig), webkitCompassHeading magnetisch. Der Versatz zwischen beiden wird nur
     gelernt, solange die Oberkante sicher waagerecht zeigt (flach bis schräg nach unten), und langsam geglättet; beim
     Senkrecht-Halten bleibt der gelernte Versatz stehen → Kompass folgt dem ruhigen Kreisel.
   - Glätten als Kreis-Mittel (sin/cos, Tiefpass, Zeitkonstante tau_s): Sprung über 0/360 richtig.
   - Streuung der letzten 2 s (Abweichung Rohwert ↔ geglättet, nur bei ruhiger Hand) bzw. Genauigkeit > 25° = „unruhig“.
   - GPS: gleitendes Mittel, Sprünge über 3 × Genauigkeit verworfen; taugt für den Pfeil nur bei ≤ 5 m und Abstand > 2 × Genauigkeit.
   - Pfeil: sanfte Drehung auf kürzestem Weg, Winkel ohne Umbruch (keine 360°-Drehung beim Übergang).
   Alle Schwellen ANNAHME – am iPhone bestätigen. */

const R = Math.PI / 180;
export const AUSRICHTUNG = {
  tau_s: 0.3,               /* ANNAHME: Tiefpass Kompass/Nicken/Rollen */
  tau_versatz_s: 1.0,       /* ANNAHME: iPhone – Versatz Kreisel ↔ Magnet langsam nachführen */
  anzeige_ms: 250,          /* Anzeige-Zahlen höchstens 4× je Sekunde */
  unruhig_grad: 15,         /* ANNAHME: Streuung der letzten 2 s */
  unruhig_genau_grad: 25,   /* ANNAHME: webkitCompassAccuracy */
  fenster_s: 2,
  ruhig_drehrate: 30,       /* nur bei Drehrate darunter zählt die Streuung (sonst ist es echtes Drehen) */
  pfeil_tau_s: 0.35, pfeil_tot_grad: 4, pfeil_max_grad_s: 180,
  gps_genau_max_m: 5, gps_abstand_faktor: 2, gps_sprung_faktor: 3, gps_mittel_n: 5, gps_mittel_s: 15,
  drehen_passt_grad: 10,    /* ANNAHME: „Richtung passt“ */
};
export const wrap180 = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
export const norm360 = (d) => ((d % 360) + 360) % 360;
const kurs = (v) => norm360(Math.atan2(v[0], v[1]) / R);
const lang = (v) => Math.hypot(v[0], v[1]);

/** Achsen des Geräts in Erd-Koordinaten (x Ost, y Nord, z oben): R = Rz(alpha)·Rx(beta)·Ry(gamma) */
export function achsen(alpha, beta, gamma) {
  const a = (alpha || 0) * R, b = (beta || 0) * R, g = (gamma || 0) * R;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  return {
    X: [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg],
    Y: [-sa * cb, ca * cb, sb],
    Z: [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg],
  };
}

/**
 * Blickrichtung der Kamera (Grad, 0 = Norden, im Uhrzeigersinn) im Bezug von alpha.
 * schirm = Bildschirmdrehung (0 hoch, 90/270 quer) – nur für die Bild-Oberkante beim Blick fast senkrecht nach unten/oben.
 * → { kurs, oben (Kurs der Geräte-Oberkante), yh (waagerechter Anteil der Oberkante), ch (waagerechter Anteil der Blickrichtung), hoch (Höhenwinkel) }
 */
export function kameraKurs(alpha, beta, gamma, schirm = 0) {
  const { X, Y, Z } = achsen(alpha, beta, gamma);
  const c = [-Z[0], -Z[1], -Z[2]], ch = lang(c);
  const t = (schirm || 0) * R, u = [Y[0] * Math.cos(t) + X[0] * Math.sin(t), Y[1] * Math.cos(t) + X[1] * Math.sin(t)];
  /* steiler Blick: Bild-Oberkante zeigt beim Blick nach unten nach vorn, beim Blick nach oben nach hinten */
  const w = Math.max(0, Math.min(1, (0.5 - ch) / 0.5)), sg = c[2] > 0 ? -1 : 1;
  const v = [c[0] + sg * u[0] * w, c[1] + sg * u[1] * w];
  return { kurs: lang(v) > 1e-6 ? kurs(v) : null, oben: lang(Y) > 1e-6 ? kurs(Y) : null, yh: lang(Y), ch, hoch: Math.asin(Math.max(-1, Math.min(1, c[2]))) / R };
}

/** Kreis-Tiefpass (Grad) mit Zeitkonstante tau (s) */
export class KreisGlaetter {
  constructor(tau) { this.tau = tau; this.c = null; this.s = 0; this.t = 0; }
  neu(grad, t) {
    if (grad == null || isNaN(grad)) return this.wert();
    const x = Math.cos(grad * R), y = Math.sin(grad * R), dt = (t - this.t) / 1000;
    if (this.c == null || !(dt >= 0) || dt > 1.5) { this.c = x; this.s = y; }
    else { const k = this.tau > 0 ? 1 - Math.exp(-dt / this.tau) : 1; this.c += k * (x - this.c); this.s += k * (y - this.s); }
    this.t = t; return this.wert();
  }
  wert() { return this.c == null ? null : norm360(Math.atan2(this.s, this.c) / R); }
}

let sitzungNr = 0;
/** Ausrichtung aus deviceorientation(absolute)-Ereignissen: Rohwerte, geglättete Werte, Unruhe */
export class Ausrichtung {
  constructor(A = AUSRICHTUNG) {
    this.A = A; this.sitzung = Date.now().toString(36) + "-" + (++sitzungNr);
    this.gK = new KreisGlaetter(A.tau_s); this.gN = new KreisGlaetter(A.tau_s); this.gR = new KreisGlaetter(A.tau_s);
    this.gRel = new KreisGlaetter(A.tau_s); this.gVers = new KreisGlaetter(A.tau_versatz_s);
    this.versatz = null; this.versatzGeschaetzt = false;
    this.roh = { kompass: null, nicken: null, rollen: null, webkit: null };
    this.quelle = ""; this.quelleZeit = 0; this.genau = null; this.rel = null; this.relQuelle = "";
    this.res = []; this.dreh = null; this.drehZeit = 0; this.ab = null;
  }
  drehrate(v, t) { this.dreh = v; this.drehZeit = t; }
  /** ev: Sensor-Ereignis; schirm: Bildschirmdrehung; t: Zeit in ms. Gibt den neuen Zustand zurück (oder null). */
  ereignis(ev, schirm, t) {
    if (ev.beta == null && ev.alpha == null) return null;
    const A = this.A, absolut = ev.type === "deviceorientationabsolute" || ev.absolute === true;
    const k = kameraKurs(ev.alpha, ev.beta, ev.gamma, schirm);
    let roh = null, quelle = "";
    if (ev.webkitCompassHeading != null && ev.webkitCompassHeading >= 0 && k.kurs != null) {
      /* iPhone: Versatz alpha(relativ) ↔ Magnet nur lernen, wo die Oberkante sicher waagerecht zeigt und (falls nicht flach)
         in dieselbe Richtung wie die Kamera – sonst (senkrecht, Blick nach oben) Versatz halten */
      const wk = ev.webkitCompassHeading;
      const passt = k.oben != null && (k.yh >= 0.5 || (k.yh >= 0.17 && Math.abs(wrap180(k.oben - k.kurs)) < 45));
      let dJetzt = null;
      if (passt) dJetzt = wrap180(k.oben - wk);
      else if (this.versatz == null) { dJetzt = wrap180(k.kurs - wk); this.versatzGeschaetzt = true; }   /* Start senkrecht: ANNAHME iPhone meldet die Kamera */
      if (dJetzt != null) {
        if (passt && this.versatzGeschaetzt) { this.gVers = new KreisGlaetter(A.tau_versatz_s); this.versatzGeschaetzt = false; }
        this.versatz = this.gVers.neu(norm360(dJetzt), t);
      }
      roh = norm360(k.kurs - (passt ? dJetzt : this.versatz));
      quelle = this.versatzGeschaetzt ? "iPhone, senkrecht geschätzt" : passt ? "iPhone-Kompass" : "iPhone, Kreisel";
      this.roh.webkit = wk; this.genau = ev.webkitCompassAccuracy != null ? ev.webkitCompassAccuracy : null;
      this.rel = this.gRel.neu(k.kurs, t); this.relQuelle = "alpha";
    } else if (absolut && ev.alpha != null && k.kurs != null) {
      roh = k.kurs; quelle = "absolut";
      if (this.relQuelle !== "relativ") { this.rel = this.gRel.neu(k.kurs, t); this.relQuelle = "absolut"; }
    } else if (!absolut && ev.alpha != null && k.kurs != null) {
      /* relatives Ereignis (Kreisel): nur für „weiterdrehen“, nie als Kompass */
      this.rel = this.gRel.neu(k.kurs, t); this.relQuelle = "relativ";
    }
    if (roh != null) {
      this.roh.kompass = roh; const gl = this.gK.neu(roh, t); this.quelle = quelle; this.quelleZeit = t;
      /* Streuung: nur bei ruhiger Hand (sonst ist die Abweichung echtes Drehen) */
      const ruhig = !(this.dreh != null && t - this.drehZeit < 1000 && this.dreh > A.ruhig_drehrate);
      if (ruhig) this.res.push([t, wrap180(roh - gl)]);
    }
    while (this.res.length && t - this.res[0][0] > A.fenster_s * 1000) this.res.shift();
    /* Neigung: nicken = Höhenwinkel der Kamera (+ oben), rollen = Bilddrehung um die Blickrichtung je Bildschirmlage */
    const b = (ev.beta || 0) * R, g = (ev.gamma || 0) * R;
    const nicken = Math.asin(Math.max(-1, Math.min(1, -Math.cos(b) * Math.cos(g)))) / R;
    const rollen = wrap180(Math.atan2(-Math.sin(g) * Math.cos(b), Math.sin(b)) / R - (schirm || 0));
    this.roh.nicken = nicken; this.roh.rollen = rollen;
    this.gN.neu(nicken, t); this.gR.neu(rollen, t);
    return this.zustand(ev, schirm, t);
  }
  streuung() {
    const r = this.res; if (r.length < 10 || r[r.length - 1][0] - r[0][0] < 1000) return null;
    return Math.sqrt(r.reduce((s, x) => s + x[1] * x[1], 0) / r.length);
  }
  zustand(ev, schirm, t) {
    const A = this.A, st = this.streuung(), kom = this.quelleZeit && t - this.quelleZeit < 2000 ? this.gK.wert() : null;
    const unruhig = (st != null && st > A.unruhig_grad) || (this.genau != null && (this.genau > A.unruhig_genau_grad || this.genau < 0));
    return {
      alpha: ev.alpha, beta: ev.beta, gamma: ev.gamma, schirm,
      kompass: kom, nicken: this.gN.wert() == null ? null : wrap180(this.gN.wert()), rollen: this.gR.wert() == null ? null : wrap180(this.gR.wert()),
      kompassGenau: this.genau, streuung: st, unruhig, rel: this.rel, relQuelle: this.relQuelle, sitzung: this.sitzung,
      roh: { kompass: kom == null ? null : this.roh.kompass, nicken: this.roh.nicken, rollen: this.roh.rollen, webkit: this.roh.webkit },
      quelle: this.quelle,
    };
  }
}

/** Anzeige-Wert, der sich höchstens alle ms Millisekunden ändert */
export class Takt {
  constructor(ms = AUSRICHTUNG.anzeige_ms) { this.ms = ms; this.w = undefined; this.t = -Infinity; }
  wert(neu, t = Date.now()) { if (t - this.t >= this.ms || this.w === undefined || (this.w == null) !== (neu == null)) { this.w = neu; this.t = t; } return this.w; }
}

/** Sanfter Pfeil: Winkel ohne Umbruch, kürzester Weg, Totzone gegen Zittern, höchstens pfeil_max_grad_s */
export class Pfeil {
  constructor(A = AUSRICHTUNG) { this.A = A; this.w = null; this.t = 0; this.laeuft = false; }
  aus() { this.w = null; }
  ziel(grad, t) {
    const A = this.A;
    if (this.w == null || t - this.t > 2000) { this.w = grad; this.t = t; this.laeuft = false; return this.w; }
    const dt = Math.max(0, (t - this.t) / 1000), d = wrap180(grad - this.w);
    this.t = t;
    if (!this.laeuft && Math.abs(d) <= A.pfeil_tot_grad) return this.w;
    this.laeuft = Math.abs(d) > 1;
    let s = d * (1 - Math.exp(-dt / A.pfeil_tau_s));
    const max = A.pfeil_max_grad_s * dt; if (Math.abs(s) > max) s = Math.sign(s) * max;
    this.w += s; return this.w;
  }
}

/* ---------- GPS ---------- */
const M_JE_GRAD = 111320;
/** GPS glätten: gleitendes Mittel der letzten Lagen, Sprünge über 3 × Genauigkeit verwerfen (3 Sprünge hintereinander = neue Lage) */
export class GpsGlaetter {
  constructor(A = AUSRICHTUNG) { this.A = A; this.L = []; this.sprung = 0; this.verworfen = 0; }
  neu(g, t) {
    if (!g || g.lat == null) return this.wert();
    const A = this.A, m = this.wert();
    this.L = this.L.filter((x) => t - x.t <= A.gps_mittel_s * 1000);
    if (m && this.L.length) {
      const d = abstandM(m, g), grenze = A.gps_sprung_faktor * Math.max(g.genau_m || 0, m.genau_m || 0, 1);
      if (d > grenze) { this.sprung++; this.verworfen++; if (this.sprung < 3) return m; this.L = []; }
    }
    this.sprung = 0;
    /* deutlich genauere Lage (z. B. aus dem Haus ins Freie): alte, ungenaue Lagen nicht mitmitteln */
    const gn = Math.max(g.genau_m || 0, 0.5);
    this.L = this.L.filter((x) => x.genau_m <= 2 * gn);
    this.L.push({ lat: g.lat, lon: g.lon, genau_m: gn, t });
    if (this.L.length > A.gps_mittel_n) this.L.shift();
    return this.wert();
  }
  /* Mittel gewichtet nach 1/Genauigkeit²; Genauigkeit = die der letzten angenommenen Lage (nicht schöngerechnet) */
  wert() {
    const L = this.L; if (!L.length) return null;
    let sw = 0, la = 0, lo = 0; for (const x of L) { const w = 1 / (x.genau_m * x.genau_m); sw += w; la += w * x.lat; lo += w * x.lon; }
    return { lat: la / sw, lon: lo / sw, genau_m: Math.round(L[L.length - 1].genau_m * 10) / 10, n: L.length, verworfen: this.verworfen };
  }
}
export function abstandM(a, b) {
  const dy = (b.lat - a.lat) * M_JE_GRAD, dx = (b.lon - a.lon) * M_JE_GRAD * Math.cos(a.lat * R);
  return Math.hypot(dx, dy);
}
/** GPS-Lage → Plan-Meter (x Ost, y Süd). bezug = Projekt-Lage { lat, lon }, mitte = Plan-Punkt dieser Lage.
    ANNAHME: Projekt-Lage = Mitte des Umrisses, Plan genordet (magnetische Missweisung ≈ 3° vernachlässigt). */
export function gpsZuPlan(g, bezug, mitte) {
  return [mitte[0] + (g.lon - bezug.lon) * M_JE_GRAD * Math.cos(bezug.lat * R), mitte[1] - (g.lat - bezug.lat) * M_JE_GRAD];
}
/** Pfeil aus GPS nur, wo es taugt: Genauigkeit ≤ 5 m und Abstand zum Ziel > 2 × Genauigkeit. → { grad, m } oder null */
export function gpsPeilung(g, bezug, mitte, ziel, A = AUSRICHTUNG) {
  if (!g || !bezug || bezug.lat == null || bezug.lon == null || !mitte || !ziel) return null;
  if (!(g.genau_m <= A.gps_genau_max_m)) return null;
  const [x, y] = gpsZuPlan(g, bezug, mitte), dx = ziel.x - x, dy = ziel.y - y, m = Math.hypot(dx, dy);
  if (!(m > A.gps_abstand_faktor * Math.max(g.genau_m, 0.5))) return null;
  return { grad: norm360(Math.atan2(dx, -dy) / R), m };
}
