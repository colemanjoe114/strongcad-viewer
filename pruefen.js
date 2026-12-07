/* StrongCAD Viewer – Live-Prüfung im Sucher (B3 Scheibe 4, Spec 1.6 „Wie die App ‚richtig‘ erkennt“).
   Je Takt (≈ 200 ms) aus dem Kamerabild:
   - Graubild 160 px breit → Überdeckung zum letzten Foto über Phasenkorrelation (Verschiebung x/y, dazu Sicherheit
     = Ähnlichkeit im gemeinsamen Teil), Helligkeit (Mittel, Anteil überbelichtet), Unruhe (Änderung zum vorigen Takt).
   - Schärfe auf einem Ausschnitt aus der Bildmitte (Viertel der Breite → 160 px, damit Unschärfe im kleinen Bild nicht
     verschwindet): Laplace-Streuung im Verhältnis zur Bildstreuung.
   Ganzes Bild und Ausschnitt werden in eine Leinwand gezeichnet und einmal ausgelesen (Auslesen kostet am meisten).
   - Neigung (Rollen) und Drehrate kommen von den Sensoren (aufnahme.js).
   bewerte() macht daraus Band (gelb/grün/rot + kurzer Satz), Prüfpunkte, Pfeil „x m →“ und den grünen Punkt.
   Alle Schwellen sind ANNAHME (nicht gemessen am iPhone) und stehen im Blatt „Messwerte“. Reines Modul ohne Bausteine. */

export const ANNAHME = Object.freeze({
  takt_ms: 200,
  ueb_ziel: 0.75, ueb_gruen_von: 0.65, ueb_gruen_bis: 0.85, ueb_rot_unter: 0.60,   /* Spec 1.6: Ziel 75 %, grün 65–85 %, rot < 60 % */
  sicher_min: 0.35,          /* Ähnlichkeit im gemeinsamen Teil, darunter gilt das letzte Foto als nicht wiedergefunden */
  bildbreite_m: 11,          /* Bildbreite an der Wand bei 8 m Abstand, Bild quer (Spec 2 „bildbreite_bei_8m“); hochkant × 3/4 */
  schaerfe_min: 30,          /* Laplace-Streuung / Bildstreuung × 100 im Mittelausschnitt (Prüfbilder: scharf 61–66, unscharf 7) */
  hell_min: 0.18, ueber_max: 0.25,   /* Mittel mindestens 18 %; höchstens 25 % der Bildpunkte überbelichtet */
  ruhig_drehrate_max: 20,    /* °/s aus dem Bewegungssensor */
  ruhig_bild_max: 0.05,      /* mittlere Änderung zum vorigen Takt (Anteil von Weiß) */
  waage_max: 3,              /* Rollen ± Grad (Spec 1.6) */
});
export const GRAU_B = 160;
const N = 256, LOG = 8;

/* ---------- FFT (Radix 2, N = 256) ---------- */
const REV = new Uint16Array(N), COS = new Float32Array(N / 2), SIN = new Float32Array(N / 2);
for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < LOG; b++) r |= ((i >> b) & 1) << (LOG - 1 - b); REV[i] = r; }
for (let k = 0; k < N / 2; k++) { COS[k] = Math.cos(2 * Math.PI * k / N); SIN[k] = Math.sin(2 * Math.PI * k / N); }
function fft(re, im, inv) {
  for (let i = 0; i < N; i++) { const j = REV[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1, step = N / size;
    for (let i = 0; i < N; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
      const c = COS[k], s = inv ? SIN[k] : -SIN[k], a = i + j, b = a + half;
      const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
}
const zr = new Float32Array(N), zi = new Float32Array(N);
/** 2D-FFT in place auf N×N; zeilen = nur so viele Zeilen sind belegt (der Rest ist 0) */
function fft2(re, im, inv, zeilen = N) {
  for (let y = 0; y < zeilen; y++) {
    const o = y * N;
    for (let x = 0; x < N; x++) { zr[x] = re[o + x]; zi[x] = im[o + x]; }
    fft(zr, zi, inv);
    for (let x = 0; x < N; x++) { re[o + x] = zr[x]; im[o + x] = zi[x]; }
  }
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) { zr[y] = re[y * N + x]; zi[y] = im[y * N + x]; }
    fft(zr, zi, inv);
    for (let y = 0; y < N; y++) { re[y * N + x] = zr[y]; im[y * N + x] = zi[y]; }
  }
}
/** Graubild → Spektrum: Mittel abziehen, Rand weich ausblenden (12 %), in N×N legen */
function spektrum(g, w, h) {
  const re = new Float32Array(N * N), im = new Float32Array(N * N);
  let m = 0; for (let i = 0; i < w * h; i++) m += g[i]; m /= w * h;
  const rx = Math.max(1, Math.round(w * 0.12)), ry = Math.max(1, Math.round(h * 0.12));
  const fx = new Float32Array(w), fy = new Float32Array(h);
  for (let x = 0; x < w; x++) { const d = Math.min(x, w - 1 - x); fx[x] = d >= rx ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * d / rx); }
  for (let y = 0; y < h; y++) { const d = Math.min(y, h - 1 - y); fy[y] = d >= ry ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * d / ry); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) re[y * N + x] = (g[y * w + x] - m) * fx[x] * fy[y];
  fft2(re, im, false, h);
  return { re, im };
}

/** Verschiebung d (Bildpunkte im Graubild): live(x) = bezug(x + d). d > 0 = Inhalt nach links gewandert = Kamera nach rechts. */
export function verschiebung(bez, live) {
  const re = new Float32Array(N * N), im = new Float32Array(N * N);
  const a = bez.spek, b = live.spek;
  for (let i = 0; i < N * N; i++) {
    /* bezug · konj(live), auf Betrag 1 */
    const r = a.re[i] * b.re[i] + a.im[i] * b.im[i], q = a.im[i] * b.re[i] - a.re[i] * b.im[i];
    const n = Math.hypot(r, q) + 1e-9; re[i] = r / n; im[i] = q / n;
  }
  fft2(re, im, true);
  let best = -Infinity, bi = 0;
  for (let i = 0; i < N * N; i++) if (re[i] > best) { best = re[i]; bi = i; }
  const py = (bi / N) | 0, px = bi % N;
  const w = (v) => (v + N) % N, at = (x, y) => re[w(y) * N + w(x)];
  const fein = (l, c, r) => { const d = l - 2 * c + r; return Math.abs(d) < 1e-12 ? 0 : Math.max(-0.5, Math.min(0.5, 0.5 * (l - r) / d)); };
  let dx = px + fein(at(px - 1, py), best, at(px + 1, py)), dy = py + fein(at(px, py - 1), best, at(px, py + 1));
  if (dx >= N / 2) dx -= N; if (dy >= N / 2) dy -= N;
  return { dx, dy, sicher: aehnlich(bez, live, Math.round(dx), Math.round(dy)) };
}
/** Ähnlichkeit (Korrelation) im gemeinsamen Teil bei ganzzahliger Verschiebung */
function aehnlich(bez, live, dx, dy) {
  const w = bez.w, h = bez.h; if (live.w !== w || live.h !== h) return 0;
  const x0 = Math.max(0, -dx), x1 = Math.min(w, w - dx), y0 = Math.max(0, -dy), y1 = Math.min(h, h - dy);
  if (x1 - x0 < 8 || y1 - y0 < 8) return 0;
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const u = live.g[y * w + x], v = bez.g[(y + dy) * w + x + dx];
    sa += u; sb += v; saa += u * u; sbb += v * v; sab += u * v; n++;
  }
  const va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb / n) ** 2;
  return va <= 1e-6 || vb <= 1e-6 ? 0 : (sab / n - (sa / n) * (sb / n)) / Math.sqrt(va * vb);
}

/** Schärfe: Laplace-Streuung im Verhältnis zur Bildstreuung (× 100) */
export function schaerfeWert(g, w, h) {
  let s = 0, q = 0, n = 0, si = 0, qi = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, c = g[i], l = 4 * c - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
    s += l; q += l * l; si += c; qi += c * c; n++;
  }
  const vl = q / n - (s / n) ** 2, vi = qi / n - (si / n) ** 2;
  return vi <= 1 ? 0 : 100 * Math.sqrt(Math.max(0, vl)) / Math.sqrt(vi);
}

/* ---------- Bild holen ---------- */
const gross = (q) => [q.videoWidth || q.naturalWidth || q.width, q.videoHeight || q.naturalHeight || q.height];

/** Prüfer je Sucher: hält das Graubild des letzten Fotos (Bezug) und das vorige Livebild */
export class Pruefer {
  constructor() { this.bez = null; this.vorher = null; this.zeiten = []; this.rechnen = []; this.lz = null; }
  /** Bezug setzen (letztes Foto): Video, Leinwand oder ImageBitmap – gleicher Weg wie das Livebild; null = kein Bezug */
  bezug(q) {
    if (!q) { this.bez = null; return; }
    const zw = this.zwei(q); if (!zw) return;
    const b = zw[0]; b.spek = spektrum(b.g, b.w, b.h); this.bez = b;
  }
  /** Livebild: ganzes Bild und Mittelausschnitt in EINE Leinwand nebeneinander zeichnen, einmal auslesen
      (das Auslesen kostet am meisten, die Verkleinerung macht die Grafikkarte) */
  zwei(q) {
    const [vw, vh] = gross(q); if (!vw || !vh) return null;
    const w = GRAU_B, h = Math.max(8, Math.round(GRAU_B * vh / vw));
    if (!this.lz || this.lz.c.width !== 2 * w || this.lz.c.height !== h) {
      let c = null;
      try { c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(2 * w, h) : null; } catch (f) { c = null; }
      if (!c) { c = document.createElement("canvas"); c.width = 2 * w; c.height = h; }
      this.lz = { c, x: c.getContext("2d") };
    }
    const x = this.lz.x, sw = vw / 4, sh = vh / 4;
    x.drawImage(q, 0, 0, w, h);
    x.drawImage(q, (vw - sw) / 2, (vh - sh) / 2, sw, sh, w, 0, w, h);
    const d = x.getImageData(0, 0, 2 * w, h).data, g = new Float32Array(w * h), m = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
      const j = (y * 2 * w + i) * 4, k = j + w * 4;
      g[y * w + i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
      m[y * w + i] = 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2];
    }
    return [{ g, w, h, vw, vh }, { g: m, w, h }];
  }
  /** Messen: { ueb, dx, dy, sicher, schaerfe, mittel, ueber, unruhe, ms, ms_rechnen } */
  messe(q) {
    const t0 = performance.now();
    const zw = this.zwei(q); if (!zw) return null;
    const [b, m] = zw;
    const t1 = performance.now();
    const n = b.w * b.h; let s = 0, u = 0;
    for (let i = 0; i < n; i++) { const v = b.g[i]; s += v; if (v > 245) u++; }
    const r = { mittel: s / n / 255, ueber: u / n, schaerfe: schaerfeWert(m.g, m.w, m.h), unruhe: null, ueb: null, dx: null, dy: null, sicher: null, bez: !!this.bez };
    if (this.vorher && this.vorher.w === b.w && this.vorher.h === b.h) {
      let d = 0; for (let i = 0; i < n; i++) d += Math.abs(b.g[i] - this.vorher.g[i]); r.unruhe = d / n / 255;
    }
    this.vorher = b;
    if (this.bez && this.bez.w === b.w && this.bez.h === b.h) {
      b.spek = spektrum(b.g, b.w, b.h);
      const v = verschiebung(this.bez, b);
      r.dx = v.dx / b.w; r.dy = v.dy / b.h; r.sicher = v.sicher;
      r.ueb = Math.max(0, 1 - Math.abs(r.dx)) * Math.max(0, 1 - Math.abs(r.dy));
    }
    const t2 = performance.now();
    r.ms = t2 - t0; r.ms_rechnen = t2 - t1;
    this.zeiten.push(r.ms); this.rechnen.push(r.ms_rechnen);
    if (this.zeiten.length > 50) { this.zeiten.shift(); this.rechnen.shift(); }
    return r;
  }
  /** Rechenzeit: Mittel und höchstens (ms) über die letzten bis zu 50 Bilder */
  zeit() {
    const z = this.zeiten, k = this.rechnen; if (!z.length) return null;
    return { n: z.length, mittel: z.reduce((a, b) => a + b, 0) / z.length, max: Math.max(...z), rechnen: k.reduce((a, b) => a + b, 0) / k.length };
  }
}

const komma = (v, n = 1) => (+v).toFixed(n).replace(".", ",");
/**
 * Bewertung für Band, Prüfpunkte, Pfeil und grünen Punkt.
 * m = messe(); o = { rollen (°|null), drehrate (°/s|null), richtung (+1 rechts / −1 links), quer (Bild breiter als hoch) }
 * → { stufe: "gruen"|"gelb"|"rot", satz, punkte: [{ k, text, ok }], pfeil: { text, sub } | null, punkt, richtung, werte }
 */
export function bewerte(m, o = {}, A = ANNAHME) {
  const P = [];
  const waage = o.rollen == null ? null : Math.abs(o.rollen) <= A.waage_max;
  const dunkel = m.mittel < A.hell_min, zuHell = m.ueber > A.ueber_max, hell = !dunkel && !zuHell;
  /* im dunklen Bild ist die Schärfe nicht messbar (kaum Kontrast) → unbekannt statt „unscharf“ */
  const scharf = dunkel ? null : m.schaerfe >= A.schaerfe_min;
  const ruhigBild = m.unruhe == null ? null : m.unruhe <= A.ruhig_bild_max, ruhigDreh = o.drehrate == null ? null : o.drehrate <= A.ruhig_drehrate_max;
  const ruhig = ruhigBild === false || ruhigDreh === false ? false : ruhigBild == null && ruhigDreh == null ? null : true;
  P.push({ k: "waagerecht", text: waage == null ? "waagerecht ?" : waage ? "waagerecht" : "schief " + Math.round(Math.abs(o.rollen)) + "°", ok: waage });
  P.push({ k: "scharf", text: scharf == null ? "scharf ?" : scharf ? "scharf" : "unscharf", ok: scharf });
  P.push({ k: "hell", text: dunkel ? "zu dunkel" : zuHell ? "zu hell" : "hell genug", ok: hell });
  P.push({ k: "ruhig", text: ruhig === false ? "unruhig" : "ruhig", ok: ruhig });
  const gut = hell && scharf && ruhig !== false && waage !== false;

  let richtung = o.richtung || 1;
  let lage = null;     /* null = kein Bezug (erstes Foto) */
  let pfeil = null;
  if (m.bez) {
    const sicher = m.sicher != null && m.sicher >= A.sicher_min;
    if (sicher && Math.abs(m.dx) >= 0.03) richtung = m.dx > 0 ? 1 : -1;
    const breite = A.bildbreite_m * (o.quer === false ? 0.75 : 1);
    const pct = Math.round((m.ueb || 0) * 100);
    const vor = (t) => (richtung > 0 ? t + " m →" : "← " + t + " m"), zur = (t) => (richtung > 0 ? "← " + t + " m" : t + " m →");
    if (!sicher) { lage = ["rot", "Letztes Foto nicht gefunden – zurück"]; pfeil = { text: richtung > 0 ? "← zurück" : "zurück →", sub: "zum letzten Foto" }; }
    else {
      const rest = (m.ueb - A.ueb_ziel) * breite, t = komma(Math.abs(rest));
      if (m.ueb > A.ueb_gruen_bis) { lage = ["gelb", "Überdeckung " + pct + " % – noch " + t + " m"]; pfeil = { text: vor(t), sub: m.ueb > 0.97 ? "weitergehen" : "noch weiter" }; }
      else if (m.ueb < A.ueb_rot_unter) { lage = ["rot", "Überdeckung " + pct + " % – zu weit"]; pfeil = { text: zur(t), sub: "zu weit – zurück" }; }
      else if (m.ueb < A.ueb_gruen_von) { lage = ["gelb", "Überdeckung " + pct + " % – " + t + " m zurück"]; pfeil = { text: zur(t), sub: "etwas zurück" }; }
      else lage = ["gruen", "Richtig – Überdeckung " + pct + " %, auslösen"];
    }
  }
  let stufe, satz;
  if (!hell) { stufe = "gelb"; satz = dunkel ? "Zu dunkel – mehr Licht nötig" : "Zu hell – Gegenlicht meiden"; }
  else if (!scharf) { stufe = "gelb"; satz = "Bild unscharf – ruhig halten, kurz warten"; }
  else if (lage && lage[0] !== "gruen") { stufe = lage[0]; satz = lage[1]; }
  else if (ruhig === false) { stufe = "gelb"; satz = "Nicht ruhig – Gerät still halten"; }
  else if (waage === false) { stufe = "gelb"; satz = "Nicht waagerecht – Gerät gerade halten"; }
  else { stufe = "gruen"; satz = lage ? lage[1] : "Richtig – erstes Foto, auslösen"; }
  const punkt = gut && (!lage || lage[0] === "gruen");
  return { stufe, satz, punkte: P, pfeil, punkt, richtung,
    werte: { scharf, hell, ruhig, waage, ueb: m.ueb, sicher: m.sicher } };
}
