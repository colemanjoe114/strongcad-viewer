/* StrongCAD Viewer – Standpunkte-Rechner (B3 Scheibe 5, Spec 1.3–1.5). Reines Rechen-Modul ohne Oberfläche.
   Rechnung übernommen aus dem Entwurf „Foto-Aufmaß B+ 2“ (planHaus/planWand/planBereich/planDetail/raumBild), verallgemeinert:
   - Haus: beliebiger Umriss (Vieleck) statt festem Rechteck; Seitennamen aus der Außenrichtung (Süd/Ost/Nord/West).
   - Abstand je Seite: im Entwurf fest „Hecke oder Nachbargrund markiert → Ost 4 m“; hier allgemein (siehe abstandSeite).
   - Detail: Halbkreis zeigt von der nächsten Hauswand weg (Entwurf: immer nach Süden).
   Koordinaten in Metern wie im Entwurf: x nach Osten, y nach Süden (Luftbild-Lage). Sperrzonen:
   { name, t: "r", r: [x, y, breite, tiefe] } | { name, t: "e", c: [x, y], rx, ry } | { name, t: "p", p: [[x, y], …] }.
   Alle Werte unten sind ANNAHME (aus dem Entwurf, nicht erprobt) – die Probe am Haus entscheidet. */

export const ANNAHME = Object.freeze({
  ABSTAND: 8,                 /* ANNAHME: Haus rundum, Abstand zur Wand in m (Entwurf D0) */
  BILDBREITE_JE_M: 11 / 8,    /* ANNAHME: Bildbreite an der Wand je m Abstand – 11 m bei 8 m (Entwurf W8), ≈ 69° Bildwinkel quer */
  UEBERDECKUNG: 0.75,         /* ANNAHME: Ziel-Überdeckung zweier Nachbarfotos → Schritt = Bildbreite × (1 − 0,75) */
  UEBERDECKUNG_MIN: 0.60,     /* ANNAHME: darunter gilt der Abstand zweier Standpunkte als Lücke (Spec 1.5) */
  SCHRAEG_SCHLIESST: 0.75,    /* ANNAHME: ein schräges Foto vom Rand schließt ca. 0,75 m je Seite (Spec 1.5, geschätzt in 1181) */
  RAND_SPERR: 0.4,            /* ANNAHME: Standpunkt gilt als gesperrt, wenn er näher als 0,4 m an einer Sperrzone liegt */
  RAND_SPERR_BEREICH: 0.3,    /* ANNAHME: dasselbe für Bereich / Fläche (Entwurf 0,3 m) */
  ABSTAND_MIN: 2.5,           /* ANNAHME: kleinster Abstand, auf den eine Seite ausweicht (wie Detail-Halbkreis) */
  ABSTAND_STUFE: 0.5,         /* ANNAHME: Abstand wird in 0,5-m-Stufen verkleinert */
  SICHT_GESPERRT_MAX: 0.5,    /* ANNAHME: höchstens die Hälfte der Sichtlinien Wand → Standpunkt darf durch Sperrzonen gehen */
  ECKE_PUNKTE: 4,             /* ANNAHME: schräge Standpunkte je Hausecke im Bogen (Entwurf 4) */
  FOTOS_JE_STANDPUNKT: 2,     /* ANNAHME: 2 Reihen (Augenhöhe + hoch) */
  FOTOS_SCHRAEG: 1,           /* ANNAHME: ein schräges Zusatzfoto je Randpunkt an einer Lücke (Haus) */
  MIN_JE_FOTO: 0.35,          /* ANNAHME: Zeitschätzung „ca. x min“ */
  WAND_ABSTAND: 6,            /* ANNAHME: Wand / Fassade, Abstand vor der Wand */
  WAND_UEBERSTAND: 2,         /* ANNAHME: Reihe läuft 2 m über jedes Wandende */
  WAND_SCHRAEG_ABSTAND: 4,    /* ANNAHME: schräger Standpunkt je Ende, 4 m vor der Wand … */
  WAND_SCHRAEG_HINAUS: 1.5,   /* ANNAHME: … und 1,5 m hinter dem Reihenende */
  WAND_FOTOS_SCHRAEG: 2,      /* ANNAHME: 2 Fotos je schrägem Standpunkt */
  WAND_BODEN: [0.2, 0.5, 0.8],/* ANNAHME: 3 Fotos vom Boden davor (Gefälle) bei 20/50/80 % der Wandlänge … */
  WAND_BODEN_ABSTAND: 2.5,    /* ANNAHME: … 2,5 m vor der Wand, je 1 Foto */
  BEREICH_RING: 2.5,          /* ANNAHME: Ring 2,5 m außerhalb der Fläche */
  BEREICH_SCHRITT: 2,         /* ANNAHME: alle 2 m ein Standpunkt, mindestens 2 je Seite */
  BEREICH_FOTOS_OBEN: 2,      /* ANNAHME: 2 Fotos von oben (Stange) */
  DETAIL_RADIUS: 2.5,         /* ANNAHME: Halbkreis 2,5 m um die Stelle */
  DETAIL_PUNKTE: 7,           /* ANNAHME: 7 Standpunkte von 20° bis 160° zur Wand */
  DETAIL_WINKEL: 20,          /* ANNAHME: Randwinkel des Halbkreises zur Wand in Grad */
  DETAIL_HOEHEN: 3,           /* ANNAHME: 3 Höhen je Standpunkt */
  RAUM_WANDABSTAND: 0.45,     /* ANNAHME: Wandreihe 0,45 m vor der Wand, 3 je Längswand (Entwurf raumBild) */
  RAUM_ECKABSTAND: 0.5,       /* ANNAHME: Eckpunkte 0,5 m aus der Ecke */
  RAUM_FOTOS: 2,              /* ANNAHME: 2 Höhen */
  DACH_PUNKTE: 12,            /* ANNAHME: Dachstuhl – 12 Standpunkte im Zickzack unter den Sparrenfeldern */
  DACH_RAND: 0.8, DACH_ZICKZACK: 0.7,
});

export const ARTEN = Object.freeze(["haus", "wand", "bereich", "raum", "detail"]);   /* gleiche Schlüssel wie aufmass.js */
const EPS = 1e-6;

/* ---------- Grundlagen ---------- */
export function bildbreite(d, A = ANNAHME) { return d * A.BILDBREITE_JE_M; }
export function rechteck(b, t, x0 = 0, y0 = 0) { return [[x0, y0], [x0 + b, y0], [x0 + b, y0 + t], [x0, y0 + t]]; }
function flaeche2(p) { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s; }
export function inVieleck(p, x, y) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function abstandStrecke(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
/* in der Zone oder näher als m daran (Rechteck/Ellipse wie Entwurf; Vieleck zusätzlich mit Randabstand) */
export function inZone(z, x, y, m) {
  if (z.t === "r") { const [a, b, w, h] = z.r; return x > a - m && x < a + w + m && y > b - m && y < b + h + m; }
  if (z.t === "e") { const dx = (x - z.c[0]) / (z.rx + m), dy = (y - z.c[1]) / (z.ry + m); return dx * dx + dy * dy <= 1; }
  if (inVieleck(z.p, x, y)) return true;
  if (m > 0) for (let i = 0; i < z.p.length; i++) if (abstandStrecke(x, y, z.p[i], z.p[(i + 1) % z.p.length]) < m) return true;
  return false;
}
function gesperrt(zonen, x, y, m) { return zonen.some((z) => inZone(z, x, y, m)); }
/* Sichtlinie von a nach b geht durch eine Zone (alle 0,1 m abgetastet) */
function sichtGesperrt(zonen, a, b, m) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 0.1));
  for (let i = 0; i <= n; i++) { const t = i / n; if (gesperrt(zonen, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, m)) return true; }
  return false;
}
function alsMenge(v) { return v instanceof Set ? v : new Set(v || []); }
function seitenName(nx, ny) { return Math.abs(ny) >= Math.abs(nx) ? (ny > 0 ? "Süd" : "Nord") : (nx > 0 ? "Ost" : "West"); }
const KURZ = { "Süd": "S", "Nord": "N", "Ost": "O", "West": "W" };
function eckName(n1, n2) { const a = [KURZ[n1], KURZ[n2]]; a.sort((p, q) => ("NS".includes(p) ? 0 : 1) - ("NS".includes(q) ? 0 : 1)); return "Ecke " + (a[0] === a[1] ? a[0] : a.join("")); }
function minuten(fotos, A) { return Math.round(fotos * A.MIN_JE_FOTO); }

/* Punkte einer Reihe entlang einer Strecke der Länge L, mittig verteilt, Schritt step (Entwurf: n = ⌈L / step⌉) */
function reihe(L, step) { const n = Math.ceil(L / step - EPS), s = []; for (let i = 0; i < n; i++) s.push(L / 2 + (i - (n - 1) / 2) * step); return s; }

/* ---------- Haus rundum ---------- */
/* Abstand einer Seite: ANNAHME.ABSTAND, solange höchstens die Hälfte der Sichtlinien Wand → Standpunkt durch eine Sperrzone
   geht (Teich vor der Wand: Punkte werden gestrichen, Abstand bleibt). Sonst in 0,5-m-Stufen näher an die Wand (Hecke/Nachbar-
   grund quer davor). Findet sich keine Stufe, gilt die mit den wenigsten gesperrten Sichtlinien. Wohnhaus-Fall: 8 → 4 m wie Entwurf. */
function abstandSeite(kante, zonen, A) {
  if (!zonen.length) return A.ABSTAND;
  let best = null;
  for (let d = A.ABSTAND; d >= A.ABSTAND_MIN - EPS; d -= A.ABSTAND_STUFE) {
    const s = reihe(kante.L, bildbreite(d, A) * (1 - A.UEBERDECKUNG));
    let zu = 0;
    for (const si of s) { const fuss = kante.punkt(si, 0), p = kante.punkt(si, d); if (sichtGesperrt(zonen, fuss, p, A.RAND_SPERR)) zu++; }
    if (zu <= A.SICHT_GESPERRT_MAX * s.length + EPS) return d;
    if (!best || zu / s.length < best.anteil - EPS) best = { d, anteil: zu / s.length };
  }
  return best.d;
}

function kanten(umriss) {
  /* Reihenfolge wie Entwurf: Lauf so, dass außen links liegt (x Ost, y Süd), Beginn an der Seite, die am meisten nach Süden zeigt */
  let p = umriss.map((q) => [q[0], q[1]]);
  if (flaeche2(p) > 0) p = p.reverse();
  const K = p.map((a, i) => {
    const b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = -uy, ny = ux;
    return { a, b, L, ux, uy, nx, ny, punkt: (s, d) => [a[0] + ux * s + nx * d, a[1] + uy * s + ny * d] };
  }).filter((k) => k.L > 0.05);
  let start = 0; K.forEach((k, i) => { if (k.ny > K[start].ny + EPS) start = i; });
  const R = K.slice(start).concat(K.slice(0, start));
  const zahl = {}; R.forEach((k) => { const n = seitenName(k.nx, k.ny); zahl[n] = (zahl[n] || 0) + 1; k.name = n; });
  const lauf = {}; R.forEach((k) => { if (zahl[k.name] > 1) { lauf[k.name] = (lauf[k.name] || 0) + 1; k.name += " " + lauf[k.name]; } });
  return R;
}

export function planHaus(e, A = ANNAHME) {
  const zonen = e.sperr || [], aus = alsMenge(e.aus), K = kanten(e.umriss);
  const frei = (x, y, id) => !gesperrt(zonen, x, y, A.RAND_SPERR) && !aus.has(id);
  for (const k of K) k.d = abstandSeite(k, zonen, A);
  const P = [], seiten = {}, eckZahl = {};
  for (let i = 0; i < K.length; i++) {
    const k = K[i], v = K[(i + K.length - 1) % K.length];
    /* schräge Ecke am Anfang der Seite: Bogen von der Außenrichtung der vorigen zu dieser Seite, Radius = kleinerer Abstand */
    const aV = Math.atan2(v.ny, v.nx), aK = Math.atan2(k.ny, k.nx);
    let dw = aK - aV; while (dw > Math.PI) dw -= 2 * Math.PI; while (dw <= -Math.PI) dw += 2 * Math.PI;
    if (dw < -EPS) {   /* nur Außenecken; Innenecken bekommen keinen Bogen (ANNAHME) */
      let en = eckName(seitenName(v.nx, v.ny), seitenName(k.nx, k.ny));
      eckZahl[en] = (eckZahl[en] || 0) + 1; if (eckZahl[en] > 1) en += " " + eckZahl[en];   /* Winkelhaus: zweite „Ecke SO“ */
      const r = Math.min(v.d, k.d);
      for (let j = 1; j <= A.ECKE_PUNKTE; j++) {
        const t = j / (A.ECKE_PUNKTE + 1), w = aV + t * dw, x = k.a[0] + r * Math.cos(w), y = k.a[1] + r * Math.sin(w), id = en + j;
        P.push({ id, n: en, ecke: true, vs: k.name, x, y, d: r, Wd: bildbreite(r, A), frei: frei(x, y, id) });
      }
    }
    const d = k.d, Wd = bildbreite(d, A), step = Wd * (1 - A.UEBERDECKUNG), S = reihe(k.L, step), sp = [];
    S.forEach((s, j) => { const [x, y] = k.punkt(s, d), id = k.name + j, q = { id, n: k.name, ecke: false, vs: k.name, x, y, s, d, Wd, step, frei: frei(x, y, id) }; P.push(q); sp.push(q); });
    /* Lücken (Entwurf): zwei mögliche Nachbarn weiter als (1 − 0,6) × Bildbreite auseinander → beide schräg, Rest = Lücke */
    const fs = sp.filter((q) => q.frei), grenze = (1 - A.UEBERDECKUNG_MIN) * Wd;
    let luecke = 0, schraeg = 0; const luecken = [];
    for (let j = 1; j < fs.length; j++) {
      const gap = fs[j].s - fs[j - 1].s;
      if (gap > grenze + EPS) {
        fs[j - 1].schraeg = fs[j].schraeg = true; schraeg += 2;
        const rest = Math.max(0, gap - grenze - 2 * A.SCHRAEG_SCHLIESST); luecke += rest;
        luecken.push({ von: fs[j - 1].id, bis: fs[j].id, abstand: gap, rest });
      }
    }
    seiten[k.name] = { d, Wd, step, L: k.L, n: S.length, frei: fs.length, gesperrt: S.length - fs.length, luecke, schraeg, luecken };
  }
  const nFrei = P.filter((q) => q.frei).length, schr = Object.values(seiten).reduce((a, s) => a + s.schraeg, 0);
  const fotos = nFrei * A.FOTOS_JE_STANDPUNKT + schr * A.FOTOS_SCHRAEG;
  return { art: "haus", P, seiten, standpunkte: nFrei, fotos, minuten: minuten(fotos, A),
    luecken: Object.entries(seiten).filter(([, s]) => s.luecke > 0.05).map(([n, s]) => ({ seite: n, m: s.luecke })), hinweise: hinweiseFremd(e, P) };
}
/* Standpunkte in bekannten, aber nicht markierten Flächen (z. B. Nachbargrund) → gelber Hinweis (Spec 1.5) */
function hinweiseFremd(e, P) {
  const H = [];
  for (const z of e.hinweisFlaechen || []) {
    const s = [...new Set(P.filter((q) => q.frei && inZone(z, q.x, q.y, 0)).map((q) => q.n))];
    if (s.length) H.push(`Standpunkte ${s.join(", ")} liegen im ${z.name} – „Nicht begehbar“ markieren.`);
  }
  return H;
}

/* ---------- Wand / Fassade ---------- */
export function planWand(e, A = ANNAHME) {
  const [ax, ay] = e.wand.a, [bx, by] = e.wand.b, L = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / L, uy = (by - ay) / L;
  let nx = -uy, ny = ux;
  const innen = e.innen || (e.umriss ? mitte(e.umriss) : null);   /* Reihe auf der Seite weg vom Haus (Entwurf: Hausmitte) */
  if (innen && nx * ((ax + bx) / 2 - innen[0]) + ny * ((ay + by) / 2 - innen[1]) < 0) { nx = -nx; ny = -ny; }
  const zonen = e.sperr || [], aus = alsMenge(e.aus), d = A.WAND_ABSTAND, Wd = bildbreite(d, A), step = Wd * (1 - A.UEBERDECKUNG), ext = A.WAND_UEBERSTAND;
  const pos = (s, dd) => [ax + ux * s + nx * dd, ay + uy * s + ny * dd], fr = (x, y, id) => !gesperrt(zonen, x, y, A.RAND_SPERR) && !aus.has(id);
  const P = [];
  reihe(L + 2 * ext, step).forEach((s0, i) => { const s = s0 - ext, [x, y] = pos(s, d), id = "w" + i; P.push({ id, x, y, s, d, Wd, frei: fr(x, y, id) }); });
  [-ext - A.WAND_SCHRAEG_HINAUS, L + ext + A.WAND_SCHRAEG_HINAUS].forEach((s, i) => { const [x, y] = pos(s, A.WAND_SCHRAEG_ABSTAND), id = "we" + i; P.push({ id, x, y, s, schraeg: true, frei: fr(x, y, id) }); });
  A.WAND_BODEN.forEach((f, i) => { const [x, y] = pos(L * f, A.WAND_BODEN_ABSTAND), id = "wb" + i; P.push({ id, x, y, s: L * f, boden: true, frei: fr(x, y, id) }); });
  const nR = P.filter((q) => q.frei && !q.schraeg && !q.boden).length, nS = P.filter((q) => q.frei && q.schraeg).length, nB = P.filter((q) => q.frei && q.boden).length;
  const fotos = nR * A.FOTOS_JE_STANDPUNKT + nS * A.WAND_FOTOS_SCHRAEG + nB;
  return { art: "wand", P, L, d, n: P.filter((q) => !q.schraeg && !q.boden).length, standpunkte: P.filter((q) => q.frei).length, fotos, minuten: minuten(fotos, A),
    luecken: [], hinweise: [], achse: [[ax, ay], [bx, by]] };
}
function mitte(p) { return [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length]; }

/* ---------- Bereich / Fläche ---------- */
export function planBereich(e, A = ANNAHME) {
  const R = e.bereich, [cx, cy] = mitte(R), zonen = e.sperr || [], aus = alsMenge(e.aus), haus = e.umriss || null, P = [];
  const fr = (x, y, id) => !gesperrt(zonen, x, y, A.RAND_SPERR_BEREICH) && !(haus && inVieleck(haus, x, y)) && !aus.has(id);
  for (let i = 0; i < R.length; i++) {
    const [ax, ay] = R[i], [bx, by] = R[(i + 1) % R.length], L = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / L, uy = (by - ay) / L;
    let nx = -uy, ny = ux; if (nx * ((ax + bx) / 2 - cx) + ny * ((ay + by) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
    const n = Math.max(2, Math.ceil(L / A.BEREICH_SCHRITT - EPS));
    for (let j = 0; j < n; j++) { const s = L / 2 + (j - (n - 1) / 2) * A.BEREICH_SCHRITT, x = ax + ux * s + nx * A.BEREICH_RING, y = ay + uy * s + ny * A.BEREICH_RING, id = "b" + i + "-" + j; P.push({ id, x, y, frei: fr(x, y, id) }); }
    const ex = R[i][0] - cx, ey = R[i][1] - cy, el = Math.hypot(ex, ey) || 1, x = R[i][0] + ex / el * A.BEREICH_RING, y = R[i][1] + ey / el * A.BEREICH_RING, id = "bc" + i;
    P.push({ id, x, y, schraeg: true, frei: fr(x, y, id) });
  }
  const nFrei = P.filter((q) => q.frei).length, fotos = nFrei + A.BEREICH_FOTOS_OBEN;
  return { art: "bereich", P, flaeche: Math.abs(flaeche2(R)) / 2, standpunkte: nFrei, fotos, minuten: minuten(fotos, A), luecken: [], hinweise: [] };
}

/* ---------- Anschluss-Detail ---------- */
export function planDetail(e, A = ANNAHME) {
  const [px, py] = e.detail.punkt, zonen = e.sperr || [], aus = alsMenge(e.aus);
  let nr = e.detail.normale;
  if (!nr && e.umriss) {   /* Außenrichtung der nächsten Hauswand */
    const K = kanten(e.umriss); let best = null;
    for (const k of K) { const a = abstandStrecke(px, py, k.a, k.b); if (!best || a < best.a) best = { a, k }; }
    nr = [best.k.nx, best.k.ny];
  }
  nr = nr || [0, 1];
  const a0 = Math.atan2(nr[1], nr[0]), w0 = A.DETAIL_WINKEL * Math.PI / 180, P = [];
  for (let i = 0; i < A.DETAIL_PUNKTE; i++) {
    const w = a0 - (Math.PI / 2 - w0) + i * (Math.PI - 2 * w0) / (A.DETAIL_PUNKTE - 1), x = px + A.DETAIL_RADIUS * Math.cos(w), y = py + A.DETAIL_RADIUS * Math.sin(w), id = "d" + i;
    P.push({ id, x, y, frei: !gesperrt(zonen, x, y, A.RAND_SPERR) && !aus.has(id) });
  }
  const nFrei = P.filter((q) => q.frei).length, fotos = nFrei * A.DETAIL_HOEHEN;
  return { art: "detail", P, standpunkte: nFrei, fotos, minuten: minuten(fotos, A), luecken: [], hinweise: [] };
}

/* ---------- Raum innen (Raum-Koordinaten: x entlang Breite, y entlang Tiefe) ---------- */
export function planRaum(e, A = ANNAHME) {
  const { breite: B, tiefe: T, dach } = e.raum, aus = alsMenge(e.aus), p = [];
  if (!dach) {
    const w = A.RAUM_WANDABSTAND, c = A.RAUM_ECKABSTAND;
    for (let i = 1; i <= 3; i++) p.push([B * i / 4, T - w], [B * i / 4, w]);
    p.push([w, T / 2], [B - w, T / 2], [c, c], [B - c, c], [B - c, T - c], [c, T - c]);
  } else {
    for (let i = 0; i < A.DACH_PUNKTE; i++) p.push([A.DACH_RAND + i * (B - 2 * A.DACH_RAND) / (A.DACH_PUNKTE - 1), T / 2 + (i % 2 ? A.DACH_ZICKZACK : -A.DACH_ZICKZACK)]);
  }
  const P = p.map(([x, y], i) => ({ id: "r" + i, x, y, frei: !aus.has("r" + i) }));
  const nFrei = P.filter((q) => q.frei).length, fotos = nFrei * A.RAUM_FOTOS;
  return { art: "raum", P, standpunkte: nFrei, fotos, minuten: minuten(fotos, A), luecken: [], hinweise: [] };
}

/* ---------- Eingang ---------- */
export function plane(e, A = ANNAHME) {
  switch (e.art) {
    case "wand": return planWand(e, A);
    case "bereich": return planBereich(e, A);
    case "detail": return planDetail(e, A);
    case "raum": return planRaum(e, A);
    case "haus": return planHaus(e, A);
    default: throw new Error("Unbekannte Art: " + e.art);
  }
}
