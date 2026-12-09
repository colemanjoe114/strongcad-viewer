/* StrongCAD Viewer – Aufnahme-Kamera (B3, Scheibe 3, nach Entwurf B+ Fassung 2 „Sucher“).
   Kamerabild füllt den Schirm (Rückkamera, 1×, höchste Auflösung angefragt), Auslöser, Foto als JPEG-Blob im Gerät
   (Ablage „fotos“, an die Aufnahme des Projekts gehängt), je Foto Zeit, GPS ±, Kompass, Neigung.
   Geisterbild: das letzte Foto halbdurchsichtig über dem Kamerabild, senkrecht wischen = Stärke 0–50 % (Vorgabe 30 %).
   Speicher: belegt/frei (estimate) + „dauerhaft“ (persist), Warnung wenn nicht dauerhaft.
   „Messwerte“: tatsächliche Kamera-Auflösung, Fotogröße, persist-Ergebnis, Speicher frei – für die Probe am iPhone
   (Spec Frage 3: reicht das Livebild?).
   Scheibe 4: Live-Prüfung je ≈ 200 ms (pruefen.js) – Band gelb/grün/rot mit kurzem Satz, Prüfpunkte, Pfeil „x m →“,
   grüner Punkt in der Bildmitte und grüner Auslöser, wenn alles passt; Geisterbild mit dem gemessenen Versatz;
   Werte je Foto ins Protokoll. Standpunkte kommen in Scheibe 8.
   Scheibe 7: „Komme nicht hin“ (Spec 1.6) – Blatt mit kleinem Plan, aktueller Standpunkt vorgewählt (bis Scheibe 8 führt:
   der erste freie), anderer Punkt antippbar; Sperren/Freigeben rechnet mit plan.js neu, speichert sofort im Aufmaß und meldet,
   ob die Überdeckung reicht – sonst Lücken-Blatt mit 4 Wegen. Kamera, Fotos und Zähler laufen dabei weiter.
   Scheibe 8 „Führen“ (fuehren.js, plan3d.js): Band „Südseite · Standpunkt 3 von 5“, kleiner Umriss unten links (grün erledigt,
   weiß offen, ✕ gesperrt, Ziel mit Ring, gestrichelter Weg vom letzten Standpunkt), dezenter Richtungspfeil zum Ziel (nur mit
   Kompass, sonst nur Text). Jedes Foto gehört zum Ziel-Standpunkt; ist dort die Fotozahl laut Plan mit grüner Prüfung erreicht,
   gilt er als erledigt und das Ziel springt zum nächsten offenen (gegen den Uhrzeiger). Umriss antippen = großer Plan
   (Karte bzw. 3D-Haus aus der Haus-Datei des Projekts), Punkt antippen = Ziel setzen.
   Kein Zwang, keine Falle: ✕ oben links führt immer zurück zum Aufmaß, Fotos bleiben im Gerät, Auslösen geht immer. */
import * as Speicher from "./speicher.js";
import { esc } from "./start.js";
import { Pruefer, bewerte, ANNAHME } from "./pruefen.js";
import { ART } from "./aufmass.js";
import { planAus, planFuersAufmass, lueckenZeilen, lueckeBlattHtml, luecken as lueckenVon, kurzName, seiteText, wegName, zonenVieleck } from "./sperre.js";
import * as F from "./fuehren.js";
import { Ausrichtung, GpsGlaetter, Pfeil, Takt, gpsPeilung, wrap180, AUSRICHTUNG } from "./ausrichtung.js";

const COLMAP = [1920, 1440];          /* Bildgröße, mit der die COLMAP-Probe 1184 lief (60 Bilder) */
const GEIST_VORGABE = 0.3, GEIST_MAX = 0.5, PX_JE_PROZENT = 6;
const I = (p) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + "</svg>";
const IX = I('<path d="M6 6l12 12M18 6 6 18"/>');
const zahl = (v, n = 0) => (v == null || isNaN(v) ? "–" : (+v).toFixed(n).replace(".", ",").replace(/^-/, "−"));
const r3 = (v) => (v == null || isNaN(v) ? null : Math.round(v * 1000) / 1000);
const kb = (b) => (b == null ? "–" : b >= 1e9 ? zahl(b / 1e9, 1) + " GB" : b >= 1e6 ? zahl(b / 1e6, b >= 1e8 ? 0 : 1) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB");

/** Zeit als ISO 8601 mit Zeitzone (Protokoll Abschnitt 2) */
export function isoZeit(d = new Date()) {
  const z = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0"), o = -d.getTimezoneOffset();
  return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + "T" + z(d.getHours()) + ":" + z(d.getMinutes()) + ":" + z(d.getSeconds()) +
    (o >= 0 ? "+" : "-") + z(o / 60) + ":" + z(o % 60);
}

/* ---------- Freigabe für Lage/Bewegung: iOS erlaubt die Abfrage nur direkt aus einem Tipp ---------- */
let lageFreigabe = null;          /* null = nicht nötig/unbekannt, "granted" | "denied" */
/** MUSS synchron im Klick-Ereignis aufgerufen werden (iOS-Regel). Gibt ein Versprechen zurück. */
export function freigabeLage() {
  const anf = [];
  try {
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") anf.push(DeviceOrientationEvent.requestPermission());
    if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") anf.push(DeviceMotionEvent.requestPermission());
  } catch (f) { /* alt */ }
  if (!anf.length) return Promise.resolve(lageFreigabe);
  return Promise.all(anf.map((p) => p.catch(() => "denied"))).then((r) => { lageFreigabe = r.every((x) => x === "granted") ? "granted" : "denied"; return lageFreigabe; });
}
const lageBraucht = () => { try { return typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function"; } catch (f) { return false; } };

/**
 * Sucher in el zeichnen. o = { geraet, aufnahme, projekt, reiter (HTML), toast(t), onZurueck() }.
 * Gibt { stop, esc } zurück: stop() schaltet Kamera, GPS und Sensoren ab; esc() schließt ein offenes Blatt (true) oder nichts (false).
 */
export function oeffneSucher(el, o) {
  const a = o.aufnahme;
  const s = {
    aus: false, kamera: "startet",   /* startet | an | verweigert | keine | fehlt | fehler */
    stream: null, track: null, zoom: null, caps: null,
    nr: 0, letztes: null, geistUrl: "", geist: GEIST_VORGABE, speichert: false, meldung: "Kamera startet …",
    gps: null, gpsFehler: "", watch: null,
    ori: null, oriQuelle: "", oriZeit: 0,
    sp: { belegt: null, frei: null, dauerhaft: null, angefragt: null }, warnZu: false,
    blatt: false, summe: 0, anz: 0,
    pr: new Pruefer(), m: null, erg: null, ergZeit: 0, halte: 0, richtung: 1, dreh: null, drehZeit: 0, takt: 0, versatz: [0, 0],
    /* Auftrag 1212: Ausrichtung geglättet (ausrichtung.js), GPS geglättet, sanfter Pfeil, Anzeige-Zahlen höchstens 4×/s */
    ar: new Ausrichtung(), gpsF: new GpsGlaetter(), gpsGlatt: null, gpsZeit: 0, pfeil: new Pfeil(), tAnz: new Takt(),
  };

  el.innerHTML = '<div class="su" data-s="aufnahme">' +
    '<video class="su-vid" playsinline muted autoplay></video>' +
    '<img class="su-geist" alt="" hidden>' +
    '<div class="su-rand" hidden><span>Rand letztes Foto</span></div>' +
    '<div class="su-ziel" aria-hidden="true"><i class="wl"></i><i class="wm"></i><i class="wr"></i><i class="su-punkt" hidden></i>' +
    '<div class="su-pfeil" hidden><b></b><svg viewBox="0 0 120 16"><path d="M2 8H118m-10 -7l10 7l-10 7"/></svg><span></span></div></div>' +
    '<div class="su-wisch" aria-hidden="true"></div>' +
    '<div class="su-regler" role="slider" tabindex="0" aria-label="Geisterbild – senkrecht wischen" aria-valuemin="0" aria-valuemax="50" hidden>' +
    '<i class="bahn"></i><i class="knauf"></i><span class="rt"></span></div>' +
    '<div class="su-oben"><div class="su-kopf"><button class="su-x" type="button" data-u="zurueck" aria-label="Aufnahme verlassen – Fotos bleiben">' + IX + "</button>" +
    /* Art ändern geht nur, solange noch kein Foto da ist */
    '<button class="su-art" type="button" data-u="art" aria-label="Art ändern">' + esc(ART[a.art] ? ART[a.art].knapp : "Art wählen") + ' <span aria-hidden="true">▾</span></button>' +
    '<span class="su-titel">' + esc(o.projekt ? o.projekt.name : "") + "</span>" + o.reiter + "</div>" +
    '<div class="su-band"><div class="z1"><span class="z1l">Aufmaß · ' + esc(ART[a.art] ? ART[a.art].knapp : "Art offen") + '</span><span class="z1r"></span></div><div class="z2" role="status"></div><div class="zp"></div>' +
    /* Führung und Lage in einer Zeile (Kopf wird nicht höher): „↗ Weiter zu O3 · ca. 4,2 m“ links, „GPS ±6 m · …“ rechts davon */
    '<div class="z3w"><div class="su-fz" hidden><svg class="fz-p" viewBox="0 0 24 24" aria-hidden="true" hidden><path d="M12 3v18M12 3l-5 6M12 3l5 6"/></svg><span class="fz-t"></span></div><div class="z3"></div></div></div>' +
    '<div class="su-warn" hidden><span>Speicher nicht dauerhaft – Fotos bald sichern, App vom Startbildschirm öffnen.</span>' +
    '<button type="button" data-u="warnzu" aria-label="Hinweis schließen">' + IX + "</button></div></div>" +
    '<div class="su-fuss"><div class="su-ls"><button class="su-nh" type="button" data-u="nichthin" aria-expanded="false" hidden>Komme nicht hin</button>' +
    '<button class="su-mw" type="button" data-u="mess" aria-expanded="false">Messwerte</button></div>' +
    '<button class="ausl" type="button" data-u="ausl" aria-label="Auslösen"></button><div class="su-rs"><button class="su-fertig" type="button" data-u="fertig" hidden>Fertig</button><div class="su-fr"></div></div></div>' +
    '<button class="su-mk" type="button" data-u="plan" aria-label="Plan groß" aria-expanded="false" hidden><svg role="img" aria-label="Plan mit Standpunkten" preserveAspectRatio="xMidYMid meet"></svg></button>' +
    '<div class="su-blitz"></div>' +
    '<div class="su-kein" role="alert" hidden></div>' +
    '<div class="su-blatt" role="dialog" aria-label="Messwerte" hidden></div></div>';
  const $ = (q) => el.querySelector(q);
  const vid = $(".su-vid"), geistImg = $(".su-geist"), rand = $(".su-rand"), regler = $(".su-regler"), z2 = $(".z2"), z3 = $(".z3"), z1r = $(".z1r"),
    fr = $(".su-fr"), ausl = $(".ausl"), warn = $(".su-warn"), kein = $(".su-kein"), blatt = $(".su-blatt"), mwKnopf = $(".su-mw"), blitz = $(".su-blitz"),
    zp = $(".zp"), ziel = $(".su-ziel"), randText = $(".su-rand span"), artKnopf = $(".su-art"), fertigKnopf = $(".su-fertig"), fussEl = $(".su-fuss"), punktEl = $(".su-punkt"), pfeilEl = $(".su-pfeil"),
    nhKnopf = $(".su-nh"), mkKnopf = $(".su-mk"), mkSvg = $(".su-mk svg"), fzEl = $(".su-fz"), fzPfeil = $(".fz-p"), fzText = $(".fz-t"), z1l = $(".z1l");
  let leinwand = null;

  /* ---------- Führen (Scheibe 8): Ziel, Band, kleiner Umriss, Richtungspfeil ---------- */
  const artName = ART[a.art] ? ART[a.art].knapp : "Aufmaß";
  const punktVon = (id) => (hatPlan() ? a.plan.punkte.find((q) => q.id === id) || null : null);
  /** aktuelles Ziel (offen); hält a.plan.ziel nach (gespeichert wird mit dem nächsten Foto/Sperren) */
  function fZiel() {
    if (!hatPlan()) return null;
    const z = F.ziel(a.art, a.plan.punkte, a.plan.ziel, s.posId);
    a.plan.ziel = z ? z.id : null;
    return z;
  }
  function zeigeFuehrung() {
    const da = hatPlan();
    /* solange die GPS-Hilfe in der Zeile steht, weicht die Führung (sonst passt die Hilfe nicht) */
    mkKnopf.hidden = !da; fzEl.hidden = !da || z3.classList.contains("gps-hilfe");
    if (!da) return;
    const z = fZiel(), pos = punktVon(s.posId), P = a.plan.punkte;
    const b = F.bandText(a.art, P, z, artName);
    if (z1l.textContent !== b) z1l.textContent = b;
    const fertig = P.filter(F.erledigt).length, frei = P.filter((q) => q.frei).length;
    z1r.textContent = "Foto " + s.nr + " / " + a.plan.fotos;
    /* Text und dezenter Pfeil zum Ziel: Kompass nur als Hilfe (ohne Kompass kein Pfeil, nur der Text) */
    let t = "", rot = null;
    if (!z) t = fertig ? "Alle " + frei + " Standpunkte erledigt – „Fertig“ tippen" : "Kein offener Standpunkt";
    else if (!pos) t = "Start bei " + F.anzeigeName(z);
    else if (pos.id === z.id) {
      /* gleicher Satz wie Kopfzeile und Pfeil: hier bleiben, nicht weitergehen */
      const n = Math.max(1, F.sollFotos(a.art, z) - (z.gruen || 0)), h = F.hierHinweis(a.art, z);
      t = "Noch " + (n === 1 ? "1 Foto" : n + " Fotos") + " hier · " + h.schritt + ": " + (h.hoch ? "höher" : "schräg");
    }
    else {
      /* steht der Geh-Pfeil mit seiner Meterzahl (aus der Bildüberdeckung), keine zweite Zahl */
      const gehPfeil = !pfeilEl.hidden && !pfeilEl.classList.contains("nur-text");
      const n = F.anzeigeName(z), r = richtungZiel(pos, z);
      /* Auftrag 1212: Richtungspfeil nur aus tauglichem GPS (draußen); Raum/Detail ohne GPS: „x° weiterdrehen“ relativ zum letzten Foto */
      if (r && r.art === "drehen") t = "Zu " + n + ": " + (Math.abs(r.rest) <= AUSRICHTUNG.drehen_passt_grad ? "Richtung passt" : Math.round(Math.abs(r.rest)) + "° " + (r.rest > 0 ? "rechts" : "links") + " weiterdrehen");
      else if (gehPfeil) t = "Weiter zu " + n + " – dem Pfeil folgen";
      else if (r && r.art === "gps") t = "Weiter zu " + n + " · ca. " + zahl(r.m, r.m < 10 ? 1 : 0) + " m";
      else t = "Ziel: " + n + " – im Plan antippen";
      if (r && r.art === "gps" && s.ori && s.ori.kompass != null) rot = s.pfeil.ziel(wrap180(r.grad - s.ori.kompass), Date.now());
    }
    if (fzText.textContent !== t) fzText.textContent = t;
    fzPfeil.toggleAttribute("hidden", rot == null);     /* SVG kennt die Eigenschaft hidden nicht – Attribut setzen */
    if (rot == null) s.pfeil.aus();
    else fzPfeil.style.transform = "rotate(" + rot.toFixed(1) + "deg)";     /* Winkel ohne Umbruch: nie eine 360°-Drehung */
    /* kleiner Umriss nur bei Änderung neu zeichnen */
    const key = (z ? z.id : "-") + "|" + (pos ? pos.id : "-") + "|" + P.map((q) => (q.frei ? (F.erledigt(q) ? "e" : q.gruen ? "t" : "o") : "x")).join("");
    if (mkSvg.dataset.k !== key) {
      const r = F.planSvg(a, { art: a.art, ziel: z, pos });
      mkSvg.setAttribute("viewBox", r.vb); mkSvg.innerHTML = r.g; mkSvg.dataset.k = key;
      mkKnopf.setAttribute("aria-label", "Plan groß – " + fertig + " von " + frei + " Standpunkten erledigt");
    }
  }
  /** Richtung zum Ziel (Auftrag 1212). Draußen (Haus/Wand/Bereich): aus dem geglätteten GPS, nur wenn es taugt (≤ 5 m, Abstand
      > 2 × Genauigkeit) → { art: "gps", grad, m }. Raum/Detail grundsätzlich ohne GPS: Blick zur Mitte (Raum) bzw. zur Stelle
      (Detail) am Ziel gegen den am letzten Standpunkt, abzüglich der seit dem letzten Foto gedrehten Grad (Kreisel derselben
      Sitzung, sonst geglätteter Kompass) → { art: "drehen", rest } (+ = rechts). Sonst null. */
  function richtungZiel(pos, z) {
    if (a.art === "raum" || a.art === "detail") {
      const L = s.letztes, g = L && L.ausrichtung_glatt, o2 = s.ori; if (!L || !o2) return null;
      let gedreht = null;
      if (g && g.rel_sitzung === o2.sitzung && g.rel_grad != null && o2.rel != null) gedreht = wrap180(o2.rel - g.rel_grad);
      else { const k0 = g && g.kompass_grad != null ? g.kompass_grad : L.kompass_grad; if (k0 != null && o2.kompass != null) gedreht = wrap180(o2.kompass - k0); }
      if (gedreht == null) return null;
      const P = a.plan.punkte, d = a.art === "detail" && a.bereich && Array.isArray(a.bereich.detail) ? { x: a.bereich.detail[0], y: a.bereich.detail[1] }
        : { x: P.reduce((t, q) => t + q.x, 0) / P.length, y: P.reduce((t, q) => t + q.y, 0) / P.length };
      const soll = wrap180(F.peilung(z, d).grad - F.peilung(pos, d).grad);
      return { art: "drehen", rest: wrap180(soll - gedreht) };
    }
    const g = s.gpsGlatt, um = a.bereich && a.bereich.umriss && a.bereich.umriss.p;
    if (!g || Date.now() - s.gpsZeit > 10000 || !o.projekt || !o.projekt.lage) return null;
    let mitte = null;
    if (um && um.length) { const xs = um.map((p) => p[0]), ys = um.map((p) => p[1]); mitte = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; }
    const r = gpsPeilung(g, o.projekt.lage, mitte, z);
    return r ? Object.assign({ art: "gps" }, r) : null;
  }
  /** Fuß rechts: „3 / 5 Süd“ und „Reihe 1 von 2“ */
  function fussFuehrung() {
    const z = hatPlan() ? fZiel() : null; if (!z) return "";
    const g = F.gruppe(a.art, z), G = a.plan.punkte.filter((q) => q.frei && F.gruppe(a.art, q) === g);
    const kurzG = a.art === "haus" ? g : a.art === "wand" ? F.gruppenText(a.art, g).split(" ")[0] : "";
    return "<span>" + G.filter(F.erledigt).length + " / " + G.length + (kurzG ? " " + esc(kurzG) : "") + "</span><span>" + esc(F.hierText(a.art, z, F.sollFotos(a.art, z))) + "</span>";
  }
  /** Ziel setzen (großer Plan): nur offene Standpunkte; gespeichert sofort im Aufmaß */
  async function zielSetzen(id) {
    const q = punktVon(id); if (!q) return;
    const n = F.anzeigeName(q);
    if (!q.frei) { o.toast("Standpunkt " + n + " ist gesperrt – unter „Komme nicht hin“ freigeben.", 3600); return; }
    if (F.erledigt(q)) { o.toast("Standpunkt " + n + " ist schon erledigt.", 2400); return; }
    const alt = a.plan.ziel; a.plan.ziel = id;
    if (!(await Speicher.speichereAufnahme(a))) { a.plan.ziel = alt; o.toast("Aufmaß ließ sich nicht speichern: " + (Speicher.fehler() || "Speicher gesperrt"), 4200); return; }
    /* Kopfzeile passend zum neuen Ziel (die alte Meldung „noch 1 Foto hier“ gilt nicht mehr) */
    if (s.posId !== id) s.meldung = "Zu Standpunkt " + n + " gehen";
    blattAuf(false);
    zeichne();
    o.toast("Führe zu Standpunkt " + n + " – dem Pfeil folgen.", 3200);
  }
  /* ---------- großer Plan (Blatt): Karte oder 3D-Haus ---------- */
  s.ansicht = "karte"; s.p3 = null;
  function p3Stop() { if (s.p3) { try { s.p3.stop(); } catch (f) { /* weg */ } s.p3 = null; } s.p3Laed = false; }
  function planFuellen() {
    const z = fZiel(), pos = punktVon(s.posId), drei = !!o.hausDatei;
    p3Stop();
    if (!drei) s.ansicht = "karte";
    const um = '<div class="gp-wahl" role="radiogroup" aria-label="Ansicht"><button type="button" role="radio" data-u="ansicht:karte" aria-checked="' + (s.ansicht === "karte") + '">Karte</button>' +
      '<button type="button" role="radio" data-u="ansicht:3d" aria-checked="' + (s.ansicht === "3d") + '">3D-Haus</button></div>';
    let body;
    if (s.ansicht === "3d") body = '<div class="gp-3d" data-u="p3"><div class="gp-laed">3D-Haus wird geladen …</div></div>';
    else { const r = F.planSvg(a, { art: a.art, ziel: z, pos, gross: true }); body = '<svg class="gp-karte" data-u="gplan" role="img" aria-label="Plan mit Standpunkten – Punkt antippen = dorthin führen" viewBox="' + r.vb + '" preserveAspectRatio="xMidYMid meet">' + r.g + "</svg>"; }
    blatt.innerHTML = '<div class="bk"><div class="bt">Standpunkte</div>' + (drei ? um : "") + '<button class="x" type="button" data-u="messzu" aria-label="Schließen">' + IX + "</button></div>" +
      body + '<p class="gp-z">' + F.zaehlerHtml(a.art, a.plan) + "</p>" +
      '<p class="ahinw">Grün erledigt · weiß offen · Ring = nächster · ✕ gesperrt. Punkt antippen = dorthin führen.' +
      (drei ? "" : " 3D-Haus erst mit Haus-Datei im Projekt.") + "</p>";
    if (s.ansicht === "3d") { lade3d(); return; }
    /* Seitennamen mindestens 12 px: Maßstab nachmessen, bei Bedarf mit größerer Schrift neu zeichnen (zweimal reicht) */
    for (let i = 0; i < 2; i++) {
      const sv = blatt.querySelector(".gp-karte"), vb = sv && sv.viewBox.baseVal, rb = sv && sv.getBoundingClientRect();
      if (!sv || !vb || !rb.width || !vb.width) break;
      const k = Math.min(rb.width / vb.width, rb.height / vb.height), t = sv.querySelector(".fp-t");
      if (!t || +t.getAttribute("font-size") * k >= 11.5) break;
      const r = F.planSvg(a, { art: a.art, ziel: z, pos, gross: true, fsMin: 12.5 / k });
      sv.setAttribute("viewBox", r.vb); sv.innerHTML = r.g;
    }
  }
  async function lade3d() {
    const host = blatt.querySelector(".gp-3d"); if (!host) return;
    s.p3Laed = true;
    try {
      const h = typeof o.hausDatei === "function" ? await o.hausDatei() : o.hausDatei;
      if (!h || !h.datei) throw new Error("Haus-Datei nicht im Gerät");
      const puffer = await h.datei.arrayBuffer();
      if (!s.blatt || s.blattArt !== "plan" || s.ansicht !== "3d" || !host.isConnected) return;
      const { oeffnePlan3d } = await import("./plan3d.js");
      const p3 = await oeffnePlan3d(host, { puffer, punkte: a.plan.punkte, umriss: a.bereich && a.bereich.umriss && a.bereich.umriss.p, bezug: h.umrissBezug || null,
        umrissQuelle: a.bereich && a.bereich.umriss ? a.bereich.umriss.quelle : "", ziel: (fZiel() || {}).id,
        mobil: o.geraet !== "rechner", onTipp: (id) => zielSetzen(id) });
      if (!s.blatt || s.blattArt !== "plan" || s.ansicht !== "3d" || !host.isConnected) { p3.stop(); return; }
      s.p3 = p3; host.classList.add("da");
      const l = host.querySelector(".gp-laed"); if (l) l.remove();
      /* Umriss nicht aus dieser Haus-Datei: Lage der Punkte am Haus nur geschätzt – sichtbar sagen */
      if (p3.geschaetzt) host.insertAdjacentHTML("beforeend", '<div class="gp-hinw">Lage geschätzt – Umriss nicht aus dieser Haus-Datei</div>');
    } catch (f) {
      const l = host.querySelector(".gp-laed"); if (l) l.textContent = "3D-Haus ließ sich nicht laden: " + ((f && f.message) || f);
    } finally { s.p3Laed = false; }
  }
  function gplanTipp(ev, svgEl) {
    let m; try { m = svgEl.getScreenCTM().inverse(); } catch (f) { return; }
    const p = svgEl.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; const w = p.matrixTransform(m);
    let best = null; for (const q of a.plan.punkte) { const d = Math.hypot(q.x - w.x, q.y - w.y); if (!best || d < best.d) best = { d, q }; }
    /* Tippfläche ≈ 22 px um den Punkt */
    const k = svgEl.getBoundingClientRect().width / svgEl.viewBox.baseVal.width, grenze = 22 / (k || 1);
    if (best && best.d <= grenze) zielSetzen(best.q.id);
  }

  /* ---------- „Komme nicht hin“ (Scheibe 7): Standpunkt sperren/freigeben, neu rechnen, Lücke mit 4 Wegen ---------- */
  const hatPlan = () => !!(a.bereich && a.plan && Array.isArray(a.plan.punkte) && a.plan.punkte.length);
  let rechenPlan = null;     /* plan.js-Ergebnis zum gespeicherten Stand (für Lücken-Blatt und Neuplanung) */
  const rechne = () => { rechenPlan = planAus(a.bereich, a.plan.aus || []); return rechenPlan; };
  const wegeVon = (pl) => { const w = {}; for (const l of (pl && pl.luecken) || []) if (l.weg) w[l.seite] = l.weg; return w; };
  /* aktueller Standpunkt = Ziel der Führung (Scheibe 8); ohne offenen der erste freie */
  const aktuell = () => { const z = fZiel(); if (z) return z.id; const p = a.plan.punkte.find((q) => q.frei); return p ? p.id : a.plan.punkte[0].id; };
  function sperrFuellen() {
    const pl = a.plan, P = pl.punkte, sel = P.find((q) => q.id === s.sel) || P.find((q) => q.id === aktuell()), aus = new Set(pl.aus || []);
    s.sel = sel.id;
    /* kleiner Plan: Umriss, Flächen, Standpunkte (frei ○, gesperrt ✕, gewählt grün umrandet) */
    const pk = P.map((q) => [q.x, q.y]).concat(a.bereich.umriss ? a.bereich.umriss.p : []);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pk) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const rand = Math.max(1.5, (x1 - x0) * 0.06), sp = Math.max(x1 - x0, y1 - y0) + 2 * rand, r = sp * 0.018, f = (v) => v.toFixed(2);
    const Pf = (pp) => pp.map((q) => f(q[0]) + " " + f(q[1])).join("L");
    let g = '<defs><pattern id="sumsch" patternUnits="userSpaceOnUse" width="' + f(r * 1.6) + '" height="' + f(r * 1.6) + '" patternTransform="rotate(45)"><path d="M0 0V' + f(r * 1.6) + '" stroke="#d0402e" stroke-width="' + f(r * 0.4) + '"/></pattern></defs>';
    if (a.bereich.umriss) g += '<path class="m-um" d="M' + Pf(a.bereich.umriss.p) + 'Z" stroke-width="' + f(r * 0.35) + '"/>';
    for (const z of a.bereich.gesperrt || []) g += '<path class="m-zo" d="M' + Pf(zonenVieleck(z)) + 'Z" stroke-width="' + f(r * 0.3) + '"/>';
    for (const q of P) {
      if (q.frei) g += '<circle class="m-sp' + (q.schraeg ? " sch" : "") + '" data-p="' + esc(q.id) + '" cx="' + f(q.x) + '" cy="' + f(q.y) + '" r="' + f(r) + '" stroke-width="' + f(r * 0.3) + '"/>';
      else g += '<path class="m-x' + (aus.has(q.id) ? " aus" : "") + '" data-p="' + esc(q.id) + '" d="M' + f(q.x - r) + " " + f(q.y - r) + "l" + f(2 * r) + " " + f(2 * r) + "m0 " + f(-2 * r) + "l" + f(-2 * r) + " " + f(2 * r) + '" stroke-width="' + f(r * 0.45) + '"/>';
    }
    g += '<circle class="m-sel" cx="' + f(sel.x) + '" cy="' + f(sel.y) + '" r="' + f(r * 2) + '" stroke-width="' + f(r * 0.45) + '"/>';
    const name = kurzName(sel.id), seite = sel.seite && !/^Ecke/.test(sel.seite) ? " · " + seiteText(sel.seite) : "";
    const knopf = aus.has(sel.id) ? '<button class="knopf zw" type="button" data-u="freigeben">' + esc(name) + " wieder freigeben</button>"
      : !sel.frei ? '<button class="knopf" type="button" aria-disabled="true" data-u="sperren">' + esc(name) + " liegt in gesperrter Fläche</button>"
      : '<button class="knopf" type="button" data-u="sperren">Standpunkt ' + esc(name) + " sperren</button>";
    const plan = rechenPlan || rechne();
    blatt.innerHTML = '<div class="bk"><div class="bt">Hier komme ich nicht hin</div><button class="x" type="button" data-u="messzu" aria-label="Schließen">' + IX + "</button></div>" +
      '<p class="lb-txt">Standpunkt <b>' + esc(name) + "</b>" + esc(seite) + " – anderen Punkt im Plan antippen.</p>" +
      '<svg class="su-mini" data-u="mini" role="img" aria-label="Plan mit Standpunkten" viewBox="' + f(x0 - rand) + " " + f(y0 - rand) + " " + f(x1 - x0 + 2 * rand) + " " + f(y1 - y0 + 2 * rand) + '" preserveAspectRatio="xMidYMid meet">' + g + "</svg>" +
      knopf + (plan ? lueckenZeilen(plan, wegeVon(pl), "data-u") : "") +
      '<p class="ahinw">' + pl.standpunkte + " Standpunkte · " + pl.fotos + " Fotos geplant. Die Aufnahme läuft weiter – die Fotos bleiben.</p>";
  }
  function lueckeFuellen() {
    const plan = rechenPlan || rechne();
    const h = plan ? lueckeBlattHtml(plan, s.lSeite, s.lWahl, "data-u", IX) : "";
    if (!h) { blattAuf(true, "sperr"); return; }
    blatt.innerHTML = h + '<p class="ahinw">Die Wahl steht sofort im Aufmaß.</p>';
  }
  /* Punkt im kleinen Plan antippen: nächster Standpunkt (Tippfläche größer als der Punkt) */
  function miniTipp(ev, svgEl) {
    let m; try { m = svgEl.getScreenCTM().inverse(); } catch (f) { return; }
    const p = svgEl.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; const w = p.matrixTransform(m);
    let best = null; for (const q of a.plan.punkte) { const d = Math.hypot(q.x - w.x, q.y - w.y); if (!best || d < best.d) best = { d, q }; }
    const vb = svgEl.viewBox.baseVal, grenze = Math.max(vb.width, vb.height) * 0.08;
    if (best && best.d <= grenze) { s.sel = best.q.id; sperrFuellen(); }
  }
  async function sperren(frei) {
    const id = s.sel, alt = a.plan, aus = new Set(alt.aus || []);
    if (frei) aus.delete(id); else aus.add(id);
    const neu = planAus(a.bereich, [...aus]);
    if (!neu) { o.toast("Neu rechnen ging nicht – Bereich fehlt."); return; }
    const vorher = new Set(lueckenVon(rechenPlan || rechne()).map((l) => l.seite));
    a.plan = planFuersAufmass(neu, a.bereich.gesperrt || [], wegeVon(alt), [...aus]);
    /* Führen: Fotozähler und Ziel bleiben beim Neu-Rechnen erhalten */
    F.zaehlerUebernehmen(a.art, alt.punkte, a.plan.punkte); a.plan.ziel = alt.ziel || null; fZiel();
    if (!(await Speicher.speichereAufnahme(a))) { a.plan = alt; o.toast("Aufmaß ließ sich nicht speichern: " + (Speicher.fehler() || "Speicher gesperrt"), 4200); return; }
    rechenPlan = neu; zeigeFuehrung();
    const L = lueckenVon(neu), neuL = L.find((l) => !vorher.has(l.seite)) || (!frei && L.find((l) => a.plan.punkte.some((q) => q.id === id && q.seite === l.seite)));
    const n = kurzName(id), zahlL = (m) => (Math.round(m * 10) / 10).toFixed(1).replace(".", ",");
    if (frei) o.toast("Standpunkt " + n + " wieder frei – neu gerechnet" + (L.length ? "." : ", keine Lücke."), 3600);
    else if (neuL) o.toast("Standpunkt " + n + " gesperrt – neu gerechnet: Lücke " + seiteText(neuL.seite) + ".", 2200);   /* Maß und Wege stehen im Blatt */
    else o.toast("Standpunkt " + n + " gesperrt – neu gerechnet: schräge Fotos von den Nachbarpunkten, Überdeckung reicht (geschätzt).", 4200);
    if (!frei && neuL) { s.lSeite = neuL.seite; s.lWahl = wegeVon(a.plan)[neuL.seite] || null; blattAuf(true, "luecke"); }
    else sperrFuellen();
  }
  async function wegUebernehmen(seite) {
    if (!s.lWahl) { o.toast("Erst einen Weg antippen."); return; }
    const l = (a.plan.luecken || []).find((x) => x.seite === seite); if (!l) return;
    const alt = l.weg; l.weg = s.lWahl;
    if (!(await Speicher.speichereAufnahme(a))) { l.weg = alt; o.toast("Aufmaß ließ sich nicht speichern: " + (Speicher.fehler() || "Speicher gesperrt"), 4200); return; }
    o.toast("Lücke " + seiteText(seite) + ": " + wegName(l.weg) + " – steht im Aufmaß.", 3600);
    blattAuf(false);
  }

  /* ---------- Live-Prüfung (pruefen.js): je Takt messen, bewerten, anzeigen ---------- */
  function pruefTakt() {
    if (s.aus || s.kamera !== "an" || !vid.videoWidth || document.visibilityState === "hidden") return;
    let m = null;
    try { m = s.pr.messe(vid); } catch (f) { m = null; }
    if (!m) return;
    const drehrate = s.dreh != null && Date.now() - s.drehZeit < 1000 ? s.dreh : null;
    s.m = m;
    s.erg = bewerte(m, { rollen: s.ori && s.ori.rollen != null ? s.ori.rollen : null, drehrate, richtung: s.richtung, quer: vid.videoWidth >= vid.videoHeight });
    s.richtung = s.erg.richtung; s.ergZeit = Date.now();
    /* Geisterbild-Versatz: das letzte Foto so verschieben, dass es auf dem Livebild liegt (nur bei sicherer Messung) */
    s.versatz = m.bez && m.sicher != null && m.sicher >= ANNAHME.sicher_min ? [m.dx, m.dy] : [0, 0];
    zeigePruefung();
    if (s.blatt) blattFuellen();
  }
  /** Standpunkt begonnen, aber noch nicht erledigt (z. B. Reihe 2 fehlt): dann nie „weitergehen“, kein Geh-Pfeil */
  function hierPhase() {
    if (!hatPlan()) return null;
    const z = fZiel();
    if (!z || s.posId !== z.id || F.erledigt(z) || !(z.fotos > 0)) return null;
    const n = Math.max(1, F.sollFotos(a.art, z) - (z.gruen || 0));
    return Object.assign({ z, n, nText: n === 1 ? "1 Foto" : n + " Fotos" }, F.hierHinweis(a.art, z));
  }
  /* Satz und Pfeil der Live-Prüfung für die Reihen-Phase umschreiben: Überdeckung zu groß = höher halten (bzw. schräg drehen),
     zu klein = etwas tiefer; grün und „Letztes Foto nicht gefunden“ bleiben wie sie sind */
  function fuerHier(e, hp) {
    if (!hp || !e || e.stufe === "gruen" || !/^Überdeckung/.test(e.satz) || e.werte.ueb == null) return { satz: e && e.satz, pfeil: e && e.pfeil, nurText: false };
    const pct = Math.round(e.werte.ueb * 100), zuViel = e.werte.ueb > ANNAHME.ueb_gruen_bis;
    if (zuViel) return { satz: "Noch " + hp.nText + " hier – " + hp.tun, pfeil: { text: hp.hoch ? "↑ höher" : "↷ drehen", sub: hp.schritt }, nurText: true };
    return { satz: "Überdeckung " + pct + " % – " + (hp.hoch ? "etwas tiefer" : "etwas zurückdrehen"), pfeil: { text: hp.hoch ? "↓ tiefer" : "↶ zurück", sub: hp.schritt }, nurText: true };
  }
  /** Ziel ist nicht der nächste Punkt der Reihe (im großen Plan gewählt): Überdeckungs-Pfeil führt dann nicht dorthin */
  function sprungZiel() {
    if (!hatPlan() || !s.posId) return null;
    const z = fZiel(); if (!z || z.id === s.posId) return null;
    const nach = F.ziel(a.art, a.plan.punkte, null, s.posId);
    return nach && nach.id === z.id ? null : z;
  }
  function zeigePruefung() {
    const e1 = s.kamera === "an" ? s.erg : null, hp = hierPhase(), sp = !hp && sprungZiel();
    /* Sprung: statt „Überdeckung … – noch x m“ + Geh-Pfeil nur „Zu Standpunkt N2 gehen“ (Abstand und Richtung in der Führungszeile) */
    const e0 = sp && e1 && e1.stufe !== "gruen" && /^Überdeckung/.test(e1.satz) ? Object.assign({}, e1, { satz: "Zu Standpunkt " + F.anzeigeName(sp) + " gehen", pfeil: null }) : e1;
    const fh = fuerHier(e0, hp);
    const e = e0 && (fh.satz !== e0.satz || fh.pfeil !== e0.pfeil) ? Object.assign({}, e0, { satz: fh.satz, pfeil: fh.pfeil }) : e0;
    /* nach dem Foto: weiße Meldung, bis man weitergeht (wie Entwurf: „Foto n gespeichert – weitergehen“) */
    const halten = Date.now() < s.halte || !!(e0 && s.nr > 0 && e0.werte.ueb != null && e0.werte.ueb > 0.97 && /^Überdeckung/.test(e0.satz));
    /* nur bei Änderung schreiben (Statuszeile wird sonst alle 200 ms vorgelesen) */
    const kl = "z2" + (!e || halten || s.speichert ? "" : " st-" + e.stufe), tx = !e || halten || s.speichert ? s.meldung : e.satz;
    if (z2.className !== kl) z2.className = kl;
    if (z2.textContent !== tx) z2.textContent = tx;
    /* Auftrag 1212: unruhiger Kompass (Streuung 2 s > 15° oder Genauigkeit > 25°) – vorn im Band */
    const ph = (s.ori && s.ori.unruhig ? '<span class="mi ku">Kompass unruhig – Handy kurz in einer 8 bewegen</span>' : "") +
      (e ? e.punkte.map((p) => '<span class="' + (p.ok == null ? "na" : p.ok ? "ok" : "mi") + '">' + esc(p.text) + "</span>").join("") : "");
    if (zp.innerHTML !== ph) zp.innerHTML = ph;
    const gruen = !!(e && e.punkt);
    punktEl.hidden = !gruen;
    ausl.classList.toggle("gruen", gruen && s.kamera === "an" && !s.speichert);
    ziel.classList.toggle("schief", !!(e && e.werte.waage === false));
    const p = e && !gruen && e.pfeil;
    pfeilEl.hidden = !p;
    if (p) {
      pfeilEl.querySelector("b").textContent = p.text; pfeilEl.querySelector("span").textContent = p.sub;
      pfeilEl.classList.toggle("links", /^←/.test(p.text));
    }
    /* Reihen-Phase: Neigungs-Hinweis ohne Geh-Pfeil */
    pfeilEl.classList.toggle("nur-text", !!(p && fh.nurText));
    if (hatPlan() && !s.aus) zeigeFuehrung();     /* Führungszeile passend zum Pfeil halten */
    zeigeVersatz();
  }
  /* Versatz in Bildschirmpunkten: Bild füllt den Sucher („cover“) */
  function zeigeVersatz() {
    const vw = vid.videoWidth, vh = vid.videoHeight, cw = el.clientWidth || 1, ch = el.clientHeight || 1;
    const k = vw && vh ? Math.max(cw / vw, ch / vh) : 0;
    const x = -s.versatz[0] * vw * k, y = -s.versatz[1] * vh * k;
    const t = x || y ? "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)" : "";
    geistImg.style.transform = t; rand.style.transform = t;
    /* Beschriftung bleibt auf ihrer Höhe (sonst rutscht sie bei senkrechtem Versatz unter Kopf oder Fuß) */
    randText.style.transform = y ? "translateY(" + (-y).toFixed(1) + "px)" : "";
    /* … und erscheint nur, solange die Kante im freien Bild liegt (nicht außerhalb, nicht unter der Fuß-Spalte quer) */
    const rOff = parseFloat(getComputedStyle(randText).right) || 8, sw = randText.offsetWidth || 110;
    const fu = fussEl.getBoundingClientRect(), quer = fu.height > ch * 0.8, frei = quer ? fu.left : cw;
    const rechts = cw - 3 + x - rOff;
    randText.style.visibility = rechts - sw >= 4 && rechts <= frei - 4 ? "" : "hidden";
    geistImg.dataset.versatz = rand.dataset.versatz = (s.versatz[0] * 100).toFixed(1);
  }
  function taktAn() { if (!s.takt && !s.aus) s.takt = setInterval(pruefTakt, ANNAHME.takt_ms); }

  /* ---------- Anzeige ---------- */
  function zeigeGeist() {
    const p = Math.round(s.geist * 100), da = !!s.geistUrl;
    geistImg.hidden = !da; rand.hidden = !da || s.geist <= 0; regler.hidden = !da || s.kamera !== "an";
    geistImg.style.opacity = String(s.geist);
    regler.style.setProperty("--g", String(s.geist / GEIST_MAX));
    regler.setAttribute("aria-valuenow", String(p)); regler.setAttribute("aria-valuetext", "Geisterbild " + p + " %");
    regler.querySelector(".rt").textContent = "Geisterbild " + p + " %";
  }
  /** geglättete Anzeige-Zahlen, höchstens 4× je Sekunde neu (Auftrag 1212) */
  function anzeige() {
    const o2 = s.ori;
    return s.tAnz.wert(o2 ? { k: o2.kompass != null ? Math.round(o2.kompass) % 360 : null, n: o2.nicken, r: o2.rollen,
      roh: o2.roh && o2.roh.kompass != null ? Math.round(o2.roh.kompass) % 360 : null, st: o2.streuung, q: o2.quelle } : null);
  }
  function lageText() {
    const t = [];
    t.push(s.gps ? "GPS ±" + Math.round(s.gps.genau_m) + " m" : s.gpsFehler || "GPS sucht …");
    const w = anzeige();
    if (w && w.k != null) t.push("Kompass " + w.k + "°");
    else t.push(lageFreigabe === "denied" ? "Kompass nicht freigegeben" : "Kompass –");
    if (w && w.n != null) t.push("Neigung " + zahl(w.n, 1) + "°");
    return t.join(" · ");
  }
  function zeichne() {
    if (s.aus) return;
    z1r.textContent = s.nr === 1 ? "1 Foto" : s.nr + " Fotos";
    zeigePruefung();
    zeigeLage();
    zeigeFuehrung();
    artKnopf.hidden = s.nr > 0;
    fertigKnopf.hidden = s.nr < 1;
    nhKnopf.hidden = !hatPlan();
    const ff = fussFuehrung(), frH = (ff || "<span>" + (s.nr === 1 ? "1 Foto" : s.nr + " Fotos") + "</span>") + "<span>" + (s.sp.frei != null ? kb(s.sp.frei) + " frei" : "Speicher –") + "</span>";
    if (fr.innerHTML !== frH) fr.innerHTML = frH;
    ausl.classList.toggle("bereit", s.kamera === "an" && !s.speichert);
    ausl.setAttribute("aria-disabled", String(s.kamera !== "an" || s.speichert));
    warn.hidden = s.warnZu || s.sp.dauerhaft !== false;
    zeigeGeist();
    if (s.kamera !== "an" && s.kamera !== "startet") zeigeKein(); else kein.hidden = true;
    if (s.blatt) blattFuellen();
  }
  /* Kompass/GPS ändern sich laufend – höchstens 4× je Sekunde neu schreiben */
  let lageTakt = 0;
  function lageNeu() { if (lageTakt) return; lageTakt = setTimeout(() => { lageTakt = 0; if (s.aus) return; zeigeLage(); zeigeFuehrung(); if (s.blatt) blattFuellen(); }, 250); }
  /* Lage-Zeile; ohne GPS-Freigabe antippbar → kurze Hilfe, wie man es am iPhone freigibt */
  function zeigeLage() {
    const hilfe = s.gpsFehler === "GPS nicht freigegeben";
    /* mit Hilfe nur dieser Satz (Kompass/Neigung stehen in „Messwerte“), damit er in eine Zeile passt */
    /* mit Plan steht links die Führung – dann nur die GPS-Genauigkeit (Kompass/Neigung in „Messwerte“) */
    const t = hilfe ? "GPS nicht freigegeben – so freigeben ›" : hatPlan() ? lageText().split(" · ")[0] : lageText();
    if (z3.textContent !== t) z3.textContent = t;
    z3.classList.toggle("gps-hilfe", hilfe);
    if (hilfe) { z3.dataset.u = "gpshilfe"; z3.setAttribute("role", "button"); z3.tabIndex = 0; }
    else { delete z3.dataset.u; z3.removeAttribute("role"); z3.removeAttribute("tabindex"); }
  }

  function zeigeKein() {
    const T = {
      verweigert: ["Kamera nicht freigegeben", "Für das Aufmaß braucht die App die Kamera. In den Einstellungen des Geräts die Kamera für diese App erlauben, dann „Nochmal versuchen“."],
      keine: ["Keine Kamera gefunden", "Dieses Gerät meldet keine Rückkamera, oder eine andere App benutzt sie gerade."],
      fehlt: ["Kamera hier nicht verfügbar", "Dieser Browser gibt die Kamera nicht frei (nur über die sichere Adresse https bzw. in Safari/Chrome)."],
      fehler: ["Kamera ließ sich nicht starten", s.kameraFehler || "Unbekannter Fehler."],
    }[s.kamera] || ["Kamera aus", ""];
    kein.innerHTML = "<b>" + T[0] + "</b><p>" + esc(T[1]) + "</p><p class=\"bleibt\">" + (s.nr === 1 ? "Das 1 Foto dieses Aufmaßes bleibt im Gerät." : s.nr ? "Die " + s.nr + " Fotos dieses Aufmaßes bleiben im Gerät." : "Bisher keine Fotos in diesem Aufmaß.") + "</p>" +
      '<div class="kn2"><button class="knopf" type="button" data-u="nochmal">Nochmal versuchen</button><button class="knopf zw" type="button" data-u="zurueck">Zurück zum Aufmaß</button></div>';
    kein.hidden = false;
  }

  /* ---------- Messwerte (für die iPhone-Probe) ---------- */
  function blattFuellen(neu) {
    if (s.blattArt === "gps") { gpsHilfeFuellen(); return; }
    /* „Komme nicht hin“ und Lücke: fester Inhalt, nur auf Tipp neu (nicht im Prüf-Takt – sonst gehen Tipps verloren) */
    if (s.blattArt === "sperr" || s.blattArt === "luecke" || s.blattArt === "plan") { if (neu) { if (s.blattArt === "sperr") sperrFuellen(); else if (s.blattArt === "plan") planFuellen(); else lueckeFuellen(); } return; }
    const v = vid.videoWidth ? [vid.videoWidth, vid.videoHeight] : null;
    const c = s.caps || {};
    const hoechst = c.width && c.width.max ? c.width.max + " × " + (c.height && c.height.max ? c.height.max : "?") : "nicht gemeldet";
    const reicht = v ? Math.max(v[0], v[1]) >= COLMAP[0] && Math.min(v[0], v[1]) >= COLMAP[1] : null;
    const l = s.letztes;
    const dauer = s.sp.dauerhaft === true ? '<span class="ok">ja ✓</span>' : s.sp.dauerhaft === false ? '<span class="mi">nein – das Gerät darf die Fotos löschen</span>' : "vom Browser nicht gemeldet";
    const z = (k, w) => "<div><span>" + k + "</span><b>" + w + "</b></div>", w = anzeige();
    blatt.innerHTML = '<div class="bk"><div class="bt">Messwerte</div><button class="x" type="button" data-u="messzu" aria-label="Schließen">' + IX + "</button></div>" +
      '<div class="mw">' +
      z("Kamerabild", v ? v[0] + " × " + v[1] + " (" + zahl(v[0] * v[1] / 1e6, 1) + " MP)" : "–") +
      z("Höchstes laut Kamera", hoechst) +
      z("Zoom", s.zoom != null ? zahl(s.zoom, 1) + "×" : "nicht einstellbar") +
      z("Vergleich COLMAP-Probe", COLMAP[0] + " × " + COLMAP[1] + (reicht == null ? "" : reicht ? ' – <span class="ok">reicht ✓</span>' : ' – <span class="mi">kleiner</span>')) +
      z("Letztes Foto", l ? l.breite + " × " + l.hoehe + " · " + kb(l.groesse) : "noch keins") +
      z("Fotogröße Mittel", s.anz ? kb(s.summe / s.anz) + " (" + s.anz + " in dieser Sitzung)" : "–") +
      z("Speicher dauerhaft", dauer) +
      z("Speicher", (s.sp.belegt != null ? kb(s.sp.belegt) + " belegt" : "–") + " · " + (s.sp.frei != null ? kb(s.sp.frei) + " frei" : "–")) +
      z("GPS", s.gps ? "±" + zahl(s.gps.genau_m, 1) + " m" : esc(s.gpsFehler || "sucht …")) +
      z("Kompass", w && w.k != null ? '<span class="mw-k">' + w.k + "°</span> geglättet · roh " + (w.roh != null ? w.roh + "°" : "–") + " (" + esc(w.q || s.oriQuelle) + ")" : lageFreigabe === "denied" ? "nicht freigegeben" : "keine Daten") +
      z("Kompass ruhig", w && w.st != null ? "Streuung 2 s " + zahl(w.st, 0) + "°" + (s.ori && s.ori.kompassGenau != null ? " · Genauigkeit " + zahl(s.ori.kompassGenau, 0) + "°" : "") + (s.ori && s.ori.unruhig ? ' <span class="mi">unruhig</span>' : ' <span class="ok">✓</span>') : "–") +
      z("GPS geglättet", s.gpsGlatt ? "±" + zahl(s.gpsGlatt.genau_m, 1) + " m aus " + s.gpsGlatt.n + " Lagen" + (s.gpsGlatt.verworfen ? ", " + s.gpsGlatt.verworfen + " Sprünge verworfen" : "") : "–") +
      z("Neigung", w && w.n != null ? "nicken " + zahl(w.n, 1) + "° · rollen " + zahl(w.r, 1) + "°" : "keine Daten") +
      z("Kamera-Bezeichnung", esc((s.track && s.track.label) || "–")) +
      "</div>" + pruefZeilen(z) + (lageBraucht() && lageFreigabe !== "granted" ? '<button class="knopf zw" type="button" data-u="lage">Kompass und Neigung freigeben</button>' : "") +
      '<p class="ahinw">Für die Probe: Werte ablesen oder ein Bildschirmfoto machen; „Kamerabild“ zeigt, ob das Livebild für die Auswertung reicht.</p>';
  }
  /* Live-Prüfung: gemessene Werte und die Schwellen als sichtbare ANNAHME (für die Probe am iPhone) */
  function pruefZeilen(z) {
    const m = s.m, e = s.erg, t = s.pr.zeit(), A = ANNAHME, p = (v) => (v == null ? "–" : Math.round(v * 100) + " %");
    const ja = (v) => (v == null ? "" : v ? ' <span class="ok">✓</span>' : ' <span class="mi">✗</span>');
    return '<div class="bt2">Live-Prüfung</div><div class="mw">' +
      z("Prüfung je Bild", t ? zahl(t.mittel, 1) + " ms (höchstens " + zahl(t.max, 1) + " ms, " + t.n + " Bilder)" : "–") +
      z("davon Rechnen", t ? zahl(t.rechnen, 1) + " ms" : "–") +
      z("Überdeckung", m && m.bez ? p(m.ueb) + " · Versatz " + zahl(m.dx * 100, 0) + " % · sicher " + zahl(m.sicher, 2) : "kein letztes Foto") +
      z("Schärfe", m ? zahl(m.schaerfe, 0) + ja(e && e.werte.scharf) : "–") +
      z("Helligkeit", m ? p(m.mittel) + " · überbelichtet " + p(m.ueber) + ja(e && e.werte.hell) : "–") +
      z("Unruhe Bild", m && m.unruhe != null ? zahl(m.unruhe * 100, 1) + " %" : "–") +
      z("Drehrate", s.dreh != null && Date.now() - s.drehZeit < 1000 ? zahl(s.dreh, 0) + " °/s" : "keine Daten") +
      z("Rollen", s.ori && s.ori.rollen != null ? zahl(s.ori.rollen, 1) + "°" + ja(e && e.werte.waage) : "keine Daten") +
      "</div>" +
      '<div class="bt2">Schwellen <span class="annahme">ANNAHME – am iPhone bestätigen</span></div><div class="mw">' +
      z("Überdeckung", "grün " + p(A.ueb_gruen_von) + "–" + p(A.ueb_gruen_bis) + ", Ziel " + p(A.ueb_ziel) + ", rot unter " + p(A.ueb_rot_unter)) +
      z("Pfeil (Meter)", "Bildbreite " + A.bildbreite_m + " m bei 8 m Abstand, hochkant × 0,75") +
      z("Schärfe", "mindestens " + A.schaerfe_min) +
      z("Helligkeit", "mindestens " + p(A.hell_min) + ", höchstens " + p(A.ueber_max) + " überbelichtet") +
      z("Ruhig", "Bild unter " + p(A.ruhig_bild_max) + " Änderung, Drehrate unter " + A.ruhig_drehrate_max + " °/s") +
      z("Waagerecht", "± " + A.waage_max + "°") +
      z("Takt", A.takt_ms + " ms") + "</div>";
  }
  /* Hilfe „GPS freigeben“ (iPhone) – die Aufnahme geht ohne GPS weiter */
  function gpsHilfeFuellen() {
    if (blatt.dataset.art === "gps") return;    /* fester Text – nicht im Takt neu schreiben */
    blatt.dataset.art = "gps"; blatt.setAttribute("aria-label", "GPS freigeben");
    blatt.innerHTML = '<div class="bk"><div class="bt">GPS freigeben</div><button class="x" type="button" data-u="messzu" aria-label="Schließen">' + IX + "</button></div>" +
      '<ol class="gpsschritte"><li>iPhone-<b>Einstellungen</b> öffnen</li><li><b>Datenschutz &amp; Sicherheit</b> › <b>Ortungsdienste</b> (muss an sein)</li>' +
      "<li>Ganz unten <b>Safari-Websites</b> antippen</li><li><b>Beim Verwenden der App</b> wählen, „Genauer Standort“ an</li><li>Zurück in diese App, Aufnahme neu öffnen</li></ol>" +
      '<p class="ahinw">Ohne GPS geht die Aufnahme weiter – die Fotos haben dann keinen Standort, das Aufmaß bleibt gültig.</p>';
  }
  function blattAuf(an, art = "mess") {
    if (!(an && art === "plan")) p3Stop();
    s.blatt = an; s.blattArt = an ? art : ""; blatt.hidden = !an; mwKnopf.setAttribute("aria-expanded", String(an && art === "mess"));
    nhKnopf.setAttribute("aria-expanded", String(an && (art === "sperr" || art === "luecke")));
    mkKnopf.setAttribute("aria-expanded", String(an && art === "plan"));
    blatt.dataset.art = ""; blatt.setAttribute("aria-label", art === "sperr" ? "Hier komme ich nicht hin" : art === "luecke" ? "Lücke" : art === "plan" ? "Standpunkte" : "Messwerte");
    blatt.classList.toggle("lb", an && (art === "sperr" || art === "luecke" || art === "plan"));
    blatt.classList.toggle("lb-sperr", an && art === "sperr");
    blatt.classList.toggle("gp", an && art === "plan");
    if (an && (art === "sperr" || art === "luecke" || art === "plan")) { blattFuellen(true); return; }
    if (an) { blattFuellen(); Speicher.speicherStand(false).then((r) => { if (r.dauerhaft == null && s.sp.dauerhaft != null) r.dauerhaft = s.sp.dauerhaft; s.sp = r; if (!s.aus) zeichne(); }); }
  }

  /* ---------- Kamera ---------- */
  async function kameraAn() {
    s.kamera = "startet"; s.meldung = "Kamera startet …"; zeichne();
    const md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) { s.kamera = "fehlt"; s.meldung = "Keine Kamera"; zeichne(); return; }
    let stream;
    try {
      /* Rückkamera, höchste Auflösung anfragen („ideal“ – das Gerät nimmt die größte, die es kann) */
      stream = await md.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 4032 }, height: { ideal: 3024 } } });
    } catch (f) {
      const n = f && f.name;
      s.kamera = n === "NotAllowedError" || n === "SecurityError" || n === "PermissionDeniedError" ? "verweigert" : n === "NotFoundError" || n === "OverconstrainedError" || n === "NotReadableError" ? "keine" : "fehler";
      s.kameraFehler = (f && f.message) || String(f); s.meldung = "Keine Kamera"; zeichne(); return;
    }
    if (s.aus) { stream.getTracks().forEach((t) => t.stop()); return; }
    s.stream = stream; s.track = stream.getVideoTracks()[0] || null;
    try { s.caps = s.track && s.track.getCapabilities ? s.track.getCapabilities() : null; } catch (f) { s.caps = null; }
    /* Brennweite fest 1× (Spec 1.12): Zoom auf 1, falls die Kamera Zoom kennt */
    try { if (s.caps && s.caps.zoom) await s.track.applyConstraints({ advanced: [{ zoom: Math.max(s.caps.zoom.min || 1, 1) }] }); } catch (f) { /* bleibt */ }
    try { const st = s.track.getSettings(); s.zoom = st.zoom != null ? st.zoom : null; } catch (f) { s.zoom = null; }
    if (s.track) s.track.addEventListener("ended", () => { if (!s.aus && document.visibilityState === "visible") kameraAn(); });
    vid.srcObject = stream;
    await new Promise((ok) => { if (vid.readyState >= 1) ok(); else { vid.addEventListener("loadedmetadata", ok, { once: true }); setTimeout(ok, 4000); } });
    try { await vid.play(); } catch (f) { /* stumm, läuft trotzdem */ }
    if (s.aus) return;
    s.kamera = "an"; s.meldung = s.nr ? "Weiter: nächstes Foto auslösen" : "Bereit – auslösen";
    zeichne(); taktAn();
  }
  function kameraAus() {
    if (s.stream) s.stream.getTracks().forEach((t) => { try { t.stop(); } catch (f) { /* weg */ } });
    s.stream = null; s.track = null; try { vid.srcObject = null; } catch (f) { /* alt */ }
  }

  /* ---------- Auslösen: Bild aus dem Kamerabild in voller Größe, JPEG, mit Lage ins Gerät ---------- */
  async function ausloesen() {
    if (s.kamera !== "an" || s.speichert || !vid.videoWidth) return;
    s.speichert = true; s.meldung = "Foto wird gespeichert …"; zeichne();
    blitz.classList.remove("an"); void blitz.offsetWidth; blitz.classList.add("an");
    const w = vid.videoWidth, h = vid.videoHeight, zeit = new Date();
    /* Prüfwerte des letzten Takts (höchstens ≈ 1 s alt), sonst jetzt messen */
    if (!s.m || Date.now() - s.ergZeit > 1000) pruefTakt();
    const pm = s.m, pe = s.erg, vorId = s.letztes ? s.letztes.id : null;
    const lage = { gps: s.gps ? Object.assign({}, s.gps) : null, ori: s.ori ? Object.assign({}, s.ori) : null, quelle: s.oriQuelle, gpsGlatt: s.gpsGlatt ? Object.assign({}, s.gpsGlatt) : null };
    try {
      if (!leinwand) leinwand = document.createElement("canvas");
      leinwand.width = w; leinwand.height = h;
      leinwand.getContext("2d").drawImage(vid, 0, 0, w, h);
      const blob = await new Promise((ok) => leinwand.toBlob(ok, "image/jpeg", 0.92));
      if (!blob) throw new Error("Bild ließ sich nicht umwandeln");
      const nr = s.nr + 1, o2 = lage.ori;
      /* Führen: Foto gehört zum Ziel-Standpunkt; grüne Prüfung zählt für „erledigt“ (GPS/Kompass sind keine Bedingung) */
      const planVorher = hatPlan() ? JSON.stringify(a.plan) : null, zq = hatPlan() ? fZiel() : null, gruen = !!(pe && pe.punkt);
      let fertigJetzt = false, naechster = null;
      const reihe = zq ? (zq.fotos || 0) + 1 : null;
      if (zq) {
        fertigJetzt = F.zaehleFoto(a.art, zq, gruen);
        if (fertigJetzt) { naechster = F.ziel(a.art, a.plan.punkte, null, zq.id); a.plan.ziel = naechster ? naechster.id : null; }
        else a.plan.ziel = zq.id;
      }
      const foto = {
        id: Speicher.fotoId(a.id, nr), aufnahme: a.id, nr, datei: "fotos/" + Speicher.fotoId(a.id, nr) + ".jpg", blob, typ: "image/jpeg",
        breite: w, hoehe: h, groesse: blob.size, zeit: isoZeit(zeit), standpunkt: zq ? zq.id : null, reihe,
        /* Rohwerte zum Auslösezeitpunkt (Kompass = Blickrichtung der Kamera, ungeglättet); Felder wie bisher */
        gps: lage.gps, kompass_grad: o2 && o2.roh && o2.roh.kompass != null ? Math.round(o2.roh.kompass * 10) / 10 : null, kompass_genau_grad: o2 && o2.kompassGenau != null ? o2.kompassGenau : null,
        neigung: o2 && o2.roh && o2.roh.nicken != null ? { nicken_grad: Math.round(o2.roh.nicken * 10) / 10, rollen_grad: Math.round(o2.roh.rollen * 10) / 10 } : null,
        ausrichtung_roh: o2 ? { alpha: o2.alpha, beta: o2.beta, gamma: o2.gamma, quelle: lage.quelle, bildschirm_grad: o2.schirm, webkit_kompass_grad: o2.roh ? o2.roh.webkit : null } : null,
        /* neu (Auftrag 1212): geglättete Werte (Kreis-Mittel, tau) + Kreisel-Kurs derselben Sitzung (für „weiterdrehen“) + GPS geglättet */
        ausrichtung_glatt: o2 ? { kompass_grad: o2.kompass != null ? Math.round(o2.kompass * 10) / 10 : null, nicken_grad: o2.nicken != null ? Math.round(o2.nicken * 10) / 10 : null,
          rollen_grad: o2.rollen != null ? Math.round(o2.rollen * 10) / 10 : null, streuung_grad: o2.streuung != null ? Math.round(o2.streuung * 10) / 10 : null, unruhig: !!o2.unruhig,
          quelle: o2.quelle || null, tau_s: AUSRICHTUNG.tau_s, rel_grad: o2.rel != null ? Math.round(o2.rel * 10) / 10 : null, rel_quelle: o2.relQuelle || null, rel_sitzung: o2.sitzung } : null,
        gps_glatt: lage.gpsGlatt,
        /* Live-Prüfung (Scheibe 4, Protokoll Abschnitt 2); Schwellen = ANNAHME, stehen in der Aufnahme unter „pruefung“ */
        ueberdeckung: pm && pm.bez ? { zu: vorId, wert: r3(pm.ueb), verfahren: "phase-160px", versatz_x: r3(pm.dx), versatz_y: r3(pm.dy), sicherheit: r3(pm.sicher) } : null,
        schaerfe: pm && pe ? { wert: Math.round(pm.schaerfe), ok: pe.werte.scharf, schwelle: ANNAHME.schaerfe_min } : null,
        helligkeit: pm && pe ? { mittel: r3(pm.mittel), ueber: r3(pm.ueber), ok: pe.werte.hell } : null,
        ruhig: pe ? pe.werte.ruhig : null, unruhe: pm && pm.unruhe != null ? r3(pm.unruhe) : null,
        waagerecht: pe ? pe.werte.waage : null,
        gruen_beim_ausloesen: pe ? !!pe.punkt : null, band: pe ? pe.stufe : null, pruef_ms: pm ? Math.round(pm.ms * 10) / 10 : null,
      };
      const alt = { n: a.n, kamera: a.kamera };
      a.n = nr; a.kamera = { geraet: navigator.userAgent, breite: w, hoehe: h, zoom: s.zoom != null ? s.zoom : 1, brennweite_kb_mm: null };
      a.pruefung = Object.assign({ stand: "annahme" }, ANNAHME);
      if (!(await Speicher.speichereFoto(foto, a))) { Object.assign(a, alt); if (planVorher) a.plan = JSON.parse(planVorher); throw new Error(Speicher.fehler() || "Speicher voll oder gesperrt"); }
      s.nr = nr; s.letztes = foto; s.summe += blob.size; s.anz++;
      if (zq) {
        s.posId = zq.id;
        if (fertigJetzt) o.toast("Standpunkt " + F.anzeigeName(zq) + " erledigt" + (naechster ? " – weiter zu " + F.anzeigeName(naechster) + "." : " – alle Standpunkte aufgenommen."), 2600);
        else if (!gruen) o.toast("Foto gespeichert, Prüfung nicht grün – zählt nicht für " + F.anzeigeName(zq) + ". Nochmal, wenn der Punkt grün ist.", 3600);
      }
      /* neuer Bezug für die Überdeckung = dieses Foto; Versatz zurück auf 0 */
      try { s.pr.bezug(leinwand); } catch (f) { s.pr.bezug(null); }
      s.versatz = [0, 0]; s.erg = null; s.halte = Date.now() + 1500;
      setzeGeist(blob);
      /* „weitergehen“ nur, wenn der Standpunkt erledigt ist (bzw. ohne Plan); sonst bleibt man hier */
      const hp = hierPhase();
      s.meldung = "Foto " + nr + " gespeichert – " + (hp ? "noch " + hp.nText + " hier" : "weitergehen");
      Speicher.speicherStand(false).then((r) => { if (r.dauerhaft == null) r.dauerhaft = s.sp.dauerhaft; s.sp = r; if (!s.aus) zeichne(); });
    } catch (f) {
      s.meldung = "Foto nicht gespeichert"; o.toast("Foto nicht gespeichert: " + (f && f.message ? f.message : f), 4200);
    } finally { s.speichert = false; if (!s.aus) zeichne(); }
  }
  /* „Fertig“: Aufmaß abschließen (Fotos bleiben), danach Übersicht – „Weiter aufnehmen“ öffnet es wieder */
  async function fertig() {
    if (s.nr < 1 || s.speichert) return;
    /* Pflichthinweis Prüfmaße (Scheibe 9): warnt, sperrt nicht – „Jetzt messen“ führt auf die Seite Prüfmaße */
    if (o.vorFertig && !(await o.vorFertig(a))) return;
    if (s.aus) return;
    a.fertig = true; a.beendet = isoZeit();
    if (!(await Speicher.speichereAufnahme(a))) { a.fertig = false; a.beendet = null; o.toast("Aufmaß ließ sich nicht abschließen: " + (Speicher.fehler() || "Speicher gesperrt"), 4200); return; }
    if (o.onFertig) o.onFertig(a);
  }
  function setzeGeist(blob) {
    if (s.geistUrl) try { URL.revokeObjectURL(s.geistUrl); } catch (f) { /* weg */ }
    s.geistUrl = blob ? URL.createObjectURL(blob) : "";
    if (s.geistUrl) geistImg.src = s.geistUrl; else geistImg.removeAttribute("src");
    zeigeGeist();
  }

  /* ---------- GPS und Ausrichtung ---------- */
  function lageAn() {
    try {
      if (navigator.geolocation) s.watch = navigator.geolocation.watchPosition((p) => {
        const c = p.coords;
        s.gps = { lat: c.latitude, lon: c.longitude, genau_m: Math.round((c.accuracy || 0) * 10) / 10, hoehe: c.altitude != null ? c.altitude : null };
        s.gpsGlatt = s.gpsF.neu(s.gps, Date.now()); s.gpsZeit = Date.now();     /* gleitendes Mittel, Sprünge verworfen */
        s.gpsFehler = ""; lageNeu();
      }, (f) => { s.gpsFehler = f && f.code === 1 ? "GPS nicht freigegeben" : "kein GPS"; lageNeu(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
      else s.gpsFehler = "kein GPS";
    } catch (f) { s.gpsFehler = "kein GPS"; }
    addEventListener("deviceorientationabsolute", aufAusrichtung);
    addEventListener("deviceorientation", aufAusrichtung);
    addEventListener("devicemotion", aufBewegung);
  }
  /* Drehrate (°/s) für „ruhig“ */
  function aufBewegung(ev) {
    const r = ev.rotationRate; if (!r || (r.alpha == null && r.beta == null && r.gamma == null)) return;
    s.dreh = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0); s.drehZeit = Date.now();
    s.ar.drehrate(s.dreh, s.drehZeit);
  }
  /* Auftrag 1212: Rohwerte nicht mehr direkt anzeigen – ausrichtung.js rechnet die Blickrichtung der Kamera (auch senkrecht
     gehalten), glättet Kompass/Nicken/Rollen als Kreis-Mittel und misst die Unruhe; s.ori = geglättet, s.ori.roh = Rohwerte */
  function aufAusrichtung(ev) {
    let schirm = 0; try { schirm = (screen.orientation && screen.orientation.angle) || window.orientation || 0; } catch (f) { schirm = 0; }
    const r = s.ar.ereignis(ev, schirm, Date.now());
    if (!r) return;
    s.ori = r;
    if (r.quelle) { s.oriQuelle = r.quelle; s.oriZeit = Date.now(); }
    lageNeu();
  }
  function lageAus() {
    try { if (s.watch != null) navigator.geolocation.clearWatch(s.watch); } catch (f) { /* weg */ }
    removeEventListener("deviceorientationabsolute", aufAusrichtung); removeEventListener("deviceorientation", aufAusrichtung);
    removeEventListener("devicemotion", aufBewegung);
  }

  /* ---------- Geisterbild: senkrecht wischen (über Fenster-Ereignisse, Lehre 1181) ---------- */
  let zug = null;
  const wischZiehen = (ev) => {
    if (!zug) return;
    const dx = ev.clientX - zug.x, dy = ev.clientY - zug.y;
    if (!zug.an) { if (Math.abs(dy) < 8 || Math.abs(dy) < Math.abs(dx)) return; zug.an = true; }
    ev.preventDefault();
    s.geist = Math.max(0, Math.min(GEIST_MAX, zug.g - dy / PX_JE_PROZENT / 100));
    zeigeGeist();
  };
  const wischEnde = () => { zug = null; removeEventListener("pointermove", wischZiehen); removeEventListener("pointerup", wischEnde); removeEventListener("pointercancel", wischEnde); };
  $(".su-wisch").addEventListener("pointerdown", (ev) => {
    if (s.blatt) { blattAuf(false); return; }       /* Klick daneben schließt das Blatt */
    if (!s.geistUrl) return;
    zug = { x: ev.clientX, y: ev.clientY, g: s.geist, an: false };
    addEventListener("pointermove", wischZiehen, { passive: false }); addEventListener("pointerup", wischEnde); addEventListener("pointercancel", wischEnde);
  });
  regler.addEventListener("keydown", (ev) => {
    const d = ev.key === "ArrowUp" || ev.key === "ArrowRight" ? 0.05 : ev.key === "ArrowDown" || ev.key === "ArrowLeft" ? -0.05 : 0;
    if (!d) return; ev.preventDefault(); s.geist = Math.max(0, Math.min(GEIST_MAX, Math.round((s.geist + d) * 100) / 100)); zeigeGeist();
  });

  /* ---------- Knöpfe ---------- */
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest && ev.target.closest("[data-u]"); if (!b || !el.contains(b)) return;
    switch (b.dataset.u) {
      case "zurueck": o.onZurueck(); return;
      case "ausl": ausloesen(); return;
      case "mess": blattAuf(!(s.blatt && s.blattArt === "mess")); return;
      case "gpshilfe": blattAuf(!(s.blatt && s.blattArt === "gps"), "gps"); return;
      case "art": if (s.nr === 0 && o.onArt) o.onArt(a); return;
      case "fertig": fertig(); return;
      case "messzu": blattAuf(false); return;
      case "warnzu": s.warnZu = true; zeichne(); return;
      case "nochmal": freigabeLage(); kameraAn(); return;
      case "lage": freigabeLage().then(() => { if (!s.aus) zeichne(); }); return;
      /* offen: zu; vom Lücken-Blatt aus zurück zum Plan (gewählter Punkt bleibt) */
      case "nichthin": if (hatPlan()) { const auf = s.blatt && s.blattArt === "sperr"; if (!auf && !(s.blatt && s.blattArt === "luecke")) { s.sel = null; rechne(); } blattAuf(!auf, "sperr"); } return;
      case "mini": miniTipp(ev, b); return;
      case "plan": if (hatPlan()) blattAuf(!(s.blatt && s.blattArt === "plan"), "plan"); return;
      case "gplan": gplanTipp(ev, b); return;
      case "ansicht:karte": case "ansicht:3d": { const v = b.dataset.u.slice(8); if (v !== s.ansicht) { s.ansicht = v; planFuellen(); } return; }
      case "sperren": if (b.getAttribute("aria-disabled") !== "true") sperren(false); return;
      case "freigeben": sperren(true); return;
      case "blattzu": blattAuf(false); return;
      default: {
        const [k, w] = b.dataset.u.split(":");
        if (k === "luecke") { s.lSeite = b.dataset.u.slice(7); s.lWahl = wegeVon(a.plan)[s.lSeite] || null; blattAuf(true, "luecke"); }
        else if (k === "weg") { s.lWahl = w; lueckeFuellen(); }
        else if (k === "wegok") wegUebernehmen(b.dataset.u.slice(6));
      }
    }
  });
  /* zurück aus dem Hintergrund: iOS beendet die Kamera, dann neu starten */
  const sicht = () => { if (!s.aus && document.visibilityState === "visible" && s.kamera === "an" && (!s.track || s.track.readyState === "ended")) kameraAn(); };
  document.addEventListener("visibilitychange", sicht);

  /* ---------- Start: letztes Foto (Geisterbild, Zähler), Speicher, Kamera, Lage ---------- */
  zeichne();
  (async () => {
    const [letztes, n] = await Promise.all([Speicher.letztesFoto(a.id), Speicher.fotoZahl(a.id)]);
    if (s.aus) return;
    if (letztes) { s.nr = Math.max(letztes.nr || 0, n); s.letztes = letztes; if (letztes.blob) setzeGeist(letztes.blob); if (letztes.standpunkt) s.posId = letztes.standpunkt; }
    zeichne();      /* Zähler sofort (auch in der Meldung „Kamera nicht freigegeben“) */
    /* Bezug für die Überdeckung: das letzte Foto als Graubild */
    if (letztes && letztes.blob && typeof createImageBitmap === "function") {
      try { const bm = await createImageBitmap(letztes.blob); if (!s.aus && s.nr === Math.max(letztes.nr || 0, n)) s.pr.bezug(bm); try { bm.close(); } catch (f) { /* alt */ } } catch (f) { /* ohne Bezug */ }
    }
    if (s.aus) return;
    zeichne();
  })();
  Speicher.speicherStand(true).then((r) => { s.sp = r; if (!s.aus) zeichne(); });
  lageAn();
  kameraAn();

  function stop() {
    if (s.aus) return;
    s.aus = true; p3Stop(); kameraAus(); lageAus(); wischEnde(); clearTimeout(lageTakt); clearInterval(s.takt); s.takt = 0;
    document.removeEventListener("visibilitychange", sicht);
    if (s.geistUrl) try { URL.revokeObjectURL(s.geistUrl); } catch (f) { /* weg */ }
  }
  return { stop, esc: () => { if (s.blatt) { blattAuf(false); return true; } return false; }, zustand: s };
}

/** „reicht für ca. N Fotos“ – grob gerundet */
function fotosPlatz(frei, mittel) {
  const n = Math.floor(frei / mittel);
  const r = n >= 10000 ? Math.round(n / 1000) * 1000 : n >= 1000 ? Math.round(n / 100) * 100 : n >= 100 ? Math.round(n / 10) * 10 : n;
  return r.toLocaleString("de-DE");
}
export const FOTO_MITTEL_ANNAHME = 650e3;   /* je Foto ≈ 650 KB (Kamerabild 1920 × 1440, gemessen im Prüfstand 1189) */
/** Speicher-Zeile für die Aufmaß-Seite (HTML) aus speicherStand(); mittel = mittlere Fotogröße im Gerät (Byte) oder null */
export function speicherZeile(r, mittel) {
  /* iPhone-Probe 04.12.: „5,7 MB von 41,2 GB frei – was heißt das?“ → klar sagen, was belegt und was noch frei ist (Werte vom Browser, ungefähr) */
  const m = mittel || FOTO_MITTEL_ANNAHME;
  const teile = [];
  if (r.belegt != null) teile.push("Fotos und Häuser: ca. " + kb(r.belegt));
  if (r.frei != null) teile.push("noch frei für die App: ca. " + kb(r.frei));
  const reicht = r.frei != null ? "reicht für ca. " + fotosPlatz(r.frei, m) + " Fotos (je Foto ca. " + kb(m) + (mittel ? "" : ", geschätzt") + ")" : "";
  const d = r.dauerhaft === true ? '<span class="pk ok"></span>dauerhaft' : r.dauerhaft === false ? '<span class="pk mi"></span>nicht dauerhaft' : "";
  return '<div class="liste"><div class="zeile ruhig"><span class="zt"><b>Speicher im Gerät</b><i>' + (teile.join(" · ") || "vom Browser nicht gemeldet") + "</i>" +
    (reicht ? "<i>" + reicht + "</i>" : "") + (d ? "<i>" + d + "</i>" : "") + "</span></div></div>" +
    (r.dauerhaft === false ? '<div class="gelb">Speicher nicht dauerhaft: das Gerät darf Fotos bei Platzmangel löschen. Die App für das Aufmaß vom Startbildschirm öffnen und Fotos bald sichern.</div>' : "");
}
