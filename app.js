/* StrongCAD Viewer – Bedienung nach Entwurf A "Bühne" (teil-a.html), mit echtem 3D.
   Abläufe: 1 Start · 2 Ansicht · 3 Ebenen · 4 Bauteil · 5 Hineingehen (Raum wählen, dort gehen, Bild speichern) · 7 AR (nur iPhone/iPad).
   Die früheren „Fotos“ sind im Hineingehen aufgegangen: jeder Raum mit Vorschaubild, unten eine Leiste zum Wechseln.
   B3 (04.12.2026): Startseite B „Zwei Türen“ mit Projekten (start.js), Neues Projekt + GPS (projekt.js), Reiter „Haus | Aufmaß“,
   Aufnahme-Kamera mit Geisterbild und Messwerten (aufnahme.js, Scheibe 3); Art wählen → Bereich festlegen (bereich.js, Scheibe 6) → Aufnahme.
   Kundenlink zeigt weiter nur den Viewer. */
import { erzeugeBuehne, glbKopf, KeinHaus } from "./buehne.js";
import * as Speicher from "./speicher.js";
import { istIOS, baueUsdz, oeffneQuickLook } from "./ar.js";
import { ladeDaten, startHtml, projekteHtml, aufmassHtml, reiterHtml } from "./start.js";
import { neuesProjekt } from "./projekt.js";
import { oeffneSucher, freigabeLage, speicherZeile } from "./aufnahme.js";
import { tastaturHalten } from "./tastatur.js";
import { artenHtml, uebersichtHtml, ART } from "./aufmass.js";
import { oeffneBereich } from "./bereich.js";
import { oeffneMasse, hinweisVorFertig, stand as masseStand } from "./masse.js";
import { sichernAblauf, abgleichHtml } from "./abgleich.js";

const Q = new URLSearchParams(location.search);
/* Kundenansicht: Haus per Link (#h=…&k=… bzw. #<name>.<schlüssel>) oder Haus.html mit eingebettetem Haus → nur der Viewer,
   keine Projektliste, kein Aufmaß, kein Zurück, keine Reiter (Spec B3 1.11). */
const LINK = new URLSearchParams(location.hash.slice(1));
const KURZ = /^#([0-9a-f]{32})\.([A-Za-z0-9_-]{22,43})$/.exec(location.hash);
if (KURZ) { LINK.set("h", new URL("h/" + KURZ[1] + ".scv", location.href).href); LINK.set("k", KURZ[2]); }
const EINGEBETTET = document.getElementById("haus-glb");
const KUNDE = !!((LINK.get("h") && LINK.get("k")) || EINGEBETTET);
const app = document.getElementById("app");

/* Gerät: Handy / Tablet / Rechner (für Prüfbilder per ?geraet= erzwingbar) */
const beruehrung = (navigator.maxTouchPoints || 0) > 0 || (window.matchMedia && matchMedia("(pointer: coarse)").matches);
const kurz = Math.min(screen.width || 0, screen.height || 0) || Math.min(innerWidth, innerHeight);
const GERAET = ["handy", "tablet", "rechner"].includes(Q.get("geraet")) ? Q.get("geraet") : !beruehrung ? "rechner" : kurz < 600 ? "handy" : kurz < 1100 ? "tablet" : "rechner";
const T = GERAET !== "rechner", HY = GERAET === "handy";
const AR = istIOS();
const MESSEN = Q.get("messen");
app.dataset.geraet = GERAET;
if (KUNDE) app.dataset.kunde = "1";
/* Kein Netz: Zeile „Kein Netz – alles bleibt im Gerät“ auf Start und Aufmaß */
const netz = () => app.classList.toggle("off", navigator.onLine === false);
netz(); addEventListener("online", netz); addEventListener("offline", netz);
/* Schmales Fenster (z. B. Browser am Rechner halb breit): Handy-Anordnung, damit nichts abgeschnitten wird */
const breite = () => app.classList.toggle("schmal", GERAET !== "handy" && app.clientWidth < 700);
breite();
try { new ResizeObserver(breite).observe(app); } catch (f) { addEventListener("resize", breite); }

/* Hell/Dunkel nach dem Gerät */
try {
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const thema = () => app.classList.toggle("dk", mq.matches);
  thema(); mq.addEventListener ? mq.addEventListener("change", thema) : mq.addListener(thema);
} catch (f) { /* hell */ }

const I = (p) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + "</svg>";
const IC = {
  zur: I('<path d="m15 5-7 7 7 7"/>'), vor: I('<path d="m9 5 7 7-7 7"/>'), x: I('<path d="M6 6l12 12M18 6 6 18"/>'),
  eb: I('<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>'),
  tuer: I('<path d="M6 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17"/><path d="M4 21h16"/><path d="M13.5 12.5h.01" stroke-width="2.6"/>'),
  cam: I('<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M8.5 6 9.7 4h4.6l1.2 2"/>'),
  ar: I('<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>'),
  sich: I('<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>'),
};
const HINT = {
  modell: T ? "Ein Finger dreht, zwei Finger zoomen" : "Maus ziehen dreht, Rad zoomt",
  innen: T ? "Ziehen = umsehen · Antippen = dorthin gehen" : "Maus ziehen = umsehen · Klick = dorthin gehen · Pfeiltasten = gehen",
};
const ANS = [["aussen", "Außen", "Außen"], ["oben", "Von oben", "Oben"], ["offen", "Erdgeschoss offen", "EG offen"]];   /* lang, kurz (Handy/schmal) */
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

app.innerHTML =
  '<div class="w" data-modus="start">' +
  '<div class="buehne"></div><div class="messprobe"></div>' +
  '<div class="marke" hidden></div><div class="ring" hidden></div>' +
  '<div class="karte" hidden role="dialog" aria-label="Bauteil"></div>' +
  /* Kundenansicht: nur Laden und Fehler (kein Öffnen, keine Liste). Sonst: Startseite B in .seite */
  '<section class="start" aria-label="Laden" hidden><h1>StrongCAD Viewer</h1><p class="sub">Haus wird geöffnet.</p><div class="ladebox">' +
  '<div class="laden" hidden><div class="lt"></div><div class="balken"><i></i></div></div>' +
  '<div class="fehler" role="alert" hidden></div></div></section>' +
  /* ohne accept-Filter: das iPhone kennt die Endung .glb nicht und graut solche Dateien in der Auswahl sonst aus
     (am iPhone ließ sich keine Datei öffnen). Ob es ein Haus ist, prüft glbKopf() nach der Auswahl. */
  '<input class="datei" type="file" hidden>' +
  '<div class="seite" hidden></div>' +
  '<div class="pblatt-hg" data-a="pzu" hidden></div><div class="pblatt" role="dialog" aria-label="Projekt wählen" hidden></div>' +
  '<div class="kopf" data-k="modell" hidden>' + (KUNDE ? "" : '<button class="pille" type="button" data-a="start">' + IC.zur + "<span>Start</span></button>") +
  '<span class="pille titel"></span>' + (KUNDE ? "" : '<div class="rzeile">' + reiterHtml("haus", true) + "</div>") +
  '<div class="seg" role="group" aria-label="Ansicht">' + ANS.map((a) => '<button type="button" data-a="ans:' + a[0] + '"><span class="lang">' + a[1] + '</span><span class="kurz">' + a[2] + "</span></button>").join("") + "</div></div>" +
  '<div class="kopf" data-k="innen" hidden><button class="pille" type="button" data-a="draussen">' + IC.zur + "<span>Nach draußen</span></button>" +
  '<button class="pille rechts" type="button" data-a="speichern">' + IC.sich + "<span>Bild speichern</span></button></div>" +
  '<div class="hinweis" hidden><span class="ht"></span><button class="x" type="button" data-a="hint" aria-label="Hinweis schließen">' + IC.x + "</button></div>" +
  '<div class="leiste" data-k="modell" hidden>' +
  '<button class="lk" type="button" data-a="blatt:ebenen" aria-pressed="false">' + IC.eb + "<span>Ebenen</span></button>" +
  '<button class="lk" type="button" data-a="blatt:raeume" aria-pressed="false">' + IC.tuer + "<span>Hineingehen</span></button>" +
  (AR ? '<button class="lk" type="button" data-a="blatt:ar" aria-pressed="false">' + IC.ar + "<span>AR</span></button>" : "") + "</div>" +
  '<div class="leiste fuss" data-k="innen" hidden></div>' +
  '<div class="blatt" data-b="ebenen" role="dialog" aria-label="Ebenen"><div class="bk"><div class="bt">Ebenen</div><button class="x" type="button" data-a="zu" aria-label="Schließen">' + IC.x + '</button></div><div class="chips"></div></div>' +
  '<div class="blatt" data-b="raeume" role="dialog" aria-label="Räume"><div class="bk"><div class="bt">Räume</div><button class="x" type="button" data-a="zu" aria-label="Schließen">' + IC.x + '</button></div><div class="fliste"></div></div>' +
  '<div class="blatt" data-b="ar" role="dialog" aria-label="Im Raum ansehen"><div class="bk"><div class="bt">Im Raum ansehen</div><button class="x" type="button" data-a="zu" aria-label="Schließen">' + IC.x + "</button></div>" +
  '<p class="artext">Öffnet die Kamera. Das Haus steht zuerst klein auf dem Tisch, mit zwei Fingern bis 1:1 vergrößern. Mit Möbeln und Terrasse, ohne Nebengebäude und Bäume.</p>' +
  '<button class="gross" type="button" data-a="kamera">Kamera öffnen</button></div>' +
  '<div class="toast" hidden role="status"></div></div>';

const $ = (s) => app.querySelector(s), $$ = (s) => Array.from(app.querySelectorAll(s));
const w = $(".w"), bue = $(".buehne"), marke = $(".marke"), ring = $(".ring"), karte = $(".karte"), hint = $(".hinweis"), ht = $(".ht"),
  toastEl = $(".toast"), start = $(".start"), dateiFeld = $(".datei"), laden = $(".laden"), fehlerEl = $(".fehler"), probe = $(".messprobe"),
  seite = $(".seite"), pblatt = $(".pblatt"), pblattHg = $(".pblatt-hg"), ladebox = $(".ladebox");
w.classList.toggle("mitreiter", !KUNDE);
/* Bildschirmtastatur: App-Höhe = sichtbare Höhe, Fenster bleibt oben (iPhone-Probe 04.12.: Seite sprang nach einem Vorschlag) */
tastaturHalten(app);

const B = erzeugeBuehne(bue, { mobil: T, schatten: MESSEN === "brille" || MESSEN === "handy" ? 2048 : MESSEN === "rechner" ? 4096 : undefined });
const st = { modus: "start", ans: "aussen", blatt: "", sel: null, hint: false, raum: -1, name: "", eintrag: null, fotos: {}, raeume: [], vorher: null, usdz: null, beschaeftigt: false,
  projekt: Speicher.merker("projekt") || Speicher.OHNE, daten: null, pblatt: false, formular: null, sucher: null };
window.scv = { B, st };   /* nur für die eigene Prüfung (kopfloser Edge) */

/* ---------- Hilfen ---------- */
let W = 0, H = 0, RAND = { oben: 0, unten: 0 };
function mess() {
  W = bue.clientWidth; H = bue.clientHeight;
  const cs = getComputedStyle(probe);
  RAND = { oben: parseFloat(cs.paddingTop) || 0, unten: parseFloat(cs.paddingBottom) || 0 };
}
const klemme = (v, a, b) => Math.max(a, Math.min(b, v));
let tt = 0;
function toast(t, dauer = 2800) {
  toastEl.textContent = t; toastEl.hidden = false; clearTimeout(tt);
  tt = setTimeout(() => { toastEl.hidden = true; }, dauer);
}
const mm = (x) => String(Math.round(+x || 0));
const m2 = (x) => ((+x || 0) / 1000).toFixed(2).replace(".", ",");

/* ---------- Zustand anzeigen ---------- */
function gehe(m) {
  /* Aufnahme verlassen (✕, Reiter, Esc, Start): Kamera, GPS und Sensoren sofort aus – Fotos bleiben im Gerät */
  if (st.sucher) { st.sucher.stop(); st.sucher = null; }
  if (st.bereich) { st.bereich.stop(); st.bereich = null; }
  if (st.masse) { st.masse.stop(); st.masse = null; }
  if (st.sichern) { const z = st.sichern; st.sichern = null; z.stop(); }
  /* Übersicht: Objekt-Adressen der Fotos freigeben */
  if (st.fotoUrls) { st.fotoUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (f) { /* weg */ } }); st.fotoUrls = null; }
  const seen = Speicher.merker("hint:" + m);
  st.modus = m; st.hint = !!HINT[m] && !seen && !MESSEN;
  if (st.hint) Speicher.merker("hint:" + m, 1);
  st.blatt = ""; st.pblatt = false; waehleAb(); ring.hidden = true;
}
const SEITEN = ["start", "aufmass", "neu", "aufnahme", "art", "bereich", "uebersicht", "masse", "abgleich"];
function render() {
  w.dataset.modus = st.modus;
  w.classList.toggle("leer", !B.haus && !!bue.style.backgroundImage);
  start.hidden = !(KUNDE && st.modus === "start");
  seite.hidden = KUNDE || !SEITEN.includes(st.modus);
  pblatt.hidden = pblattHg.hidden = !(st.pblatt && st.modus === "start");
  $$("[data-k]").forEach((e) => { e.hidden = e.dataset.k !== st.modus; });
  hint.hidden = !(st.hint && HINT[st.modus]); ht.textContent = HINT[st.modus] || "";
  $$(".blatt").forEach((b) => b.classList.toggle("offen", st.modus === "modell" && st.blatt === b.dataset.b));
  $$(".leiste .lk[data-a^='blatt:']").forEach((b) => b.setAttribute("aria-pressed", String(st.blatt === b.dataset.a.split(":")[1])));
  $$(".seg button").forEach((b) => b.classList.toggle("on", b.dataset.a === "ans:" + st.ans));
  $$(".chip").forEach((c) => {
    const e = B.ebenen.find((x) => x.name === c.dataset.e); if (!e) return;
    c.setAttribute("aria-pressed", String(e.an));
    c.setAttribute("aria-disabled", String(!!e.eltern && !e.eltern.an));
  });
  $$(".fuss .lk").forEach((b) => { const an = b.dataset.a === "raum:" + st.raum; b.classList.toggle("on", an); b.setAttribute("aria-current", an ? "true" : "false"); });
  const titel = $(".pille.titel"); if (titel) titel.textContent = st.name;
  const zeigeKarte = st.modus === "modell" && !!st.sel;
  karte.hidden = !zeigeKarte; marke.hidden = !zeigeKarte;
  if (zeigeKarte) ort();
}
/* Karte und Markierung an der Tippstelle; folgt beim Zoomen */
function ort() {
  if (!st.sel) return;
  mess();
  const p = B.aufBild(st.sel.punkt);
  if (!p) { marke.hidden = true; return; }
  st.sel.x = p.x; st.sel.y = p.y;
  const cw = karte.offsetWidth, ch = karte.offsetHeight;
  const l = klemme(p.x - cw / 2, 12, W - 12 - cw);
  let t = p.y > H * 0.5 ? p.y - ch - 28 : p.y + 28;
  const kopfEl = $('.kopf[data-k="modell"]'), unterKopf = kopfEl && kopfEl.offsetHeight ? kopfEl.offsetTop + kopfEl.offsetHeight + 10 : RAND.oben + 64;
  t = klemme(t, unterKopf, H - RAND.unten - 100 - ch);
  karte.style.left = l + "px"; karte.style.top = t + "px";
  marke.style.left = p.x + "px"; marke.style.top = p.y + "px";
  marke.hidden = p.x < 0 || p.y < 0 || p.x > W || p.y > H;
}
B.onBild = () => { if (st.sel && st.modus === "modell") ort(); };

/* ---------- 4. Bauteil ---------- */
function waehleAb() { st.sel = null; B.hebeAuf(); }
function bauteilKarte(z) {
  const bt = B.haus.bauteile, T_ = bt.texte, art = bt.arten[z[3]] || "";
  const name = T_[z[1]] || "Bauteil", gruppe = T_[z[2]] || "", material = T_[z[7]] || "";
  const ebHaus = (B.haus.ebenen || [])[z[8]], eb = ebHaus ? (B.ebenen.find((e) => e.name === ebHaus.name) || { anzeige: ebHaus.name }).anzeige : "";
  const b = z[4], h = z[5], l = z[6];
  let km = "";
  if (art === "Stab") km = mm(b) + " × " + mm(h) + " mm <small>· " + m2(l) + " m</small>";
  else if (art === "Platte") km = mm(h) + " mm <small>· " + m2(l) + " × " + m2(b) + " m</small>";
  else if (art === "Fenster") km = m2(b) + " × " + m2(h) + " m <small>· B × H</small>";
  const zeilen = [["Material", material], ["Ebene", eb]];
  if (art === "Stab" || art === "Platte") zeilen.push(["Bearbeitungen", String(z[9] || 0)]);
  karte.innerHTML = '<button class="x" type="button" data-a="karte" aria-label="Schließen">' + IC.x + "</button>" +
    '<div class="kn">' + esc(name) + "</div>" + (gruppe ? '<div class="kg">' + esc(gruppe) + "</div>" : "") +
    (km ? '<div class="km">' + km + "</div>" : '<div style="height:10px"></div>') +
    '<dl class="kz">' + zeilen.filter((r) => r[1]).map((r) => "<dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd>").join("") + "</dl>";
}
function tippeBauteil(x, y) {
  const t = B.bauteilAn(x, y);
  const z = t && B.zeile(t.nr);
  if (!z) { waehleAb(); render(); return; }
  bauteilKarte(z);
  st.sel = { nr: t.nr, punkt: t.punkt, x, y }; st.blatt = "";
  B.hebeHervor(t.nr, t.netz);
  render();
}

/* ---------- 3. Ebenen ---------- */
function baueEbenen() {
  const liste = B.ebenen.map((e, i) => ({ e, i })).sort((a, b) => {
    const ha = a.e.eltern ? a.e.eltern.hoehe : a.e.hoehe, hb = b.e.eltern ? b.e.eltern.hoehe : b.e.hoehe;
    return hb - ha || a.i - b.i;
  });
  $(".chips").innerHTML = liste.map(({ e }) => '<button class="chip" type="button" data-a="eb" data-e="' + esc(e.name) + '" aria-pressed="true"><span>' + esc(e.anzeige) + '</span><i class="sw"></i></button>').join("");
}
function ansSetzen(p) {
  if (p === "aussen") B.allesUeberEGAn();
  if (p === "offen") B.egOffen();
  st.ans = p; waehleAb();
  B.ansicht(p);
}

/* ---------- 5. Hineingehen: Räume (je Raum der erste Standpunkt aus dem Projekt) ---------- */
function baueRaeume() {
  const sps = (B.haus && B.haus.standpunkte) || [], gesehen = new Set();
  st.raeume = [];
  for (const s of sps) { const r = s.raum || s.name; if (gesehen.has(r)) continue; gesehen.add(r); st.raeume.push(s); }
  /* nach Geschoss (von unten nach oben), innerhalb in der Reihenfolge des Projekts */
  const hoehe = (s) => { const e = B.ebeneVon(s); return e ? e.hoehe : 0; };
  st.raeume = st.raeume.map((s, i) => ({ s, i })).sort((a, b) => hoehe(a.s) - hoehe(b.s) || a.i - b.i).map((x) => x.s);
  /* Name ohne Geschoss-Kürzel ("EG Wohnen" → "Wohnen"); kommt ein Name in zwei Geschossen vor, bleibt das Kürzel in der Leiste */
  const kurzName = (s) => { const e = B.ebeneVon(s), r = s.raum || s.name; return e && r.startsWith(e.name + " ") ? r.slice(e.name.length + 1) : r; };
  const zahl = {}; for (const s of st.raeume) zahl[kurzName(s)] = (zahl[kurzName(s)] || 0) + 1;
  const leistenName = (s) => (zahl[kurzName(s)] > 1 ? s.raum || s.name : kurzName(s));
  let html = "", vorher = null;
  st.raeume.forEach((s, i) => {
    const e = B.ebeneVon(s);
    if (e !== vorher) { html += '<div class="zl rk">' + esc(e ? e.anzeige : "") + "</div>"; vorher = e; }
    html += '<button class="frow" type="button" data-a="raum:' + i + '"><span class="th" data-raum="' + esc(s.raum) + '"></span><span class="ft"><b>' + esc(kurzName(s)) + "</b><i>Hineingehen und umsehen</i></span>" + IC.vor + "</button>";
  });
  $(".fliste").innerHTML = st.raeume.length ? html
    : '<p class="artext">In diesem Haus sind keine Räume gespeichert.</p><button class="gross" type="button" data-a="raum:-1">Im Erdgeschoss hineingehen</button>';
  $(".fuss").innerHTML = st.raeume.map((s, i) => '<button class="lk" type="button" data-a="raum:' + i + '"><span>' + esc(leistenName(s)) + "</span></button>").join("");
  zeigeFotoVorschau();
}
function zeigeFotoVorschau() {
  $$(".fliste .th").forEach((th) => { const u = st.fotos[th.dataset.raum]; th.style.backgroundImage = u ? "url(" + u + ")" : ""; });
}
let fotosLaufen = false;
function fotosImHintergrund() {
  if (fotosLaufen) return;
  const offen = st.raeume.filter((s) => !st.fotos[s.raum]);
  if (!offen.length) return;
  fotosLaufen = true;
  const name = st.name;
  const eins = () => {
    if (st.name !== name || st.modus !== "modell") { fotosLaufen = false; return; }
    const s = offen.shift();
    if (!s) {
      fotosLaufen = false;
      if (st.eintrag && st.eintrag.id) Speicher.ergaenze(st.eintrag.id, { fotos: st.fotos });
      return;
    }
    const a = B.augeVon(s);
    st.fotos[s.raum] = B.schnappschuss(a, [s.ziel[0], a[1], s.ziel[2]], 176, 112, 62, true);
    zeigeFotoVorschau();
    requestAnimationFrame(() => setTimeout(eins, 30));
  };
  requestAnimationFrame(() => setTimeout(eins, 60));
}
/** In einen Raum gehen (i = −1: ohne gespeicherte Räume am Startpunkt im EG). Augenhöhe 1,60 m über dem Fußboden seiner Ebene.
    Drinnen sind alle Ebenen an (wie beim Gehen bisher); beim Zurück kommt der Ebenen-Zustand von vorher wieder. */
function gehInRaum(i) {
  const s = i >= 0 ? st.raeume[i] : B.startpunkt(); if (!s) return;
  if (st.modus !== "innen") { merkeEbenen(); gehe("innen"); B.alleAn(); }
  st.raum = i; B.innen(s);
  render();
  const b = $$(".fuss .lk")[i]; if (b) try { b.scrollIntoView({ inline: "center", block: "nearest" }); } catch (f) { /* alt */ }
}
function merkeEbenen() { if (!st.vorher) st.vorher = B.ebenenZustand(); }
function zurueckZumModell() {
  if (st.vorher) { B.ebenenSetzen(st.vorher); st.vorher = null; }
  gehe("modell"); B.ansicht(st.ans);
  render();
}
async function bildSpeichern() {
  const blob = await B.bildBlob(); if (!blob) { toast("Bild ließ sich nicht erzeugen"); return; }
  const s = st.raeume[st.raum], name = (st.name + " · " + (s ? s.raum : "Blick")).replace(/[\\/:*?"<>|]+/g, "-") + ".jpg";
  let datei = null; try { datei = new File([blob], name, { type: "image/jpeg" }); } catch (f) { /* altes Safari */ }
  if (T && datei && navigator.canShare && navigator.canShare({ files: [datei] })) {
    try { await navigator.share({ files: [datei], title: name }); return; } catch (f) { if (f && f.name === "AbortError") return; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  toast("Bild gespeichert");
}

/* Zielring beim Gehen */
function zielring(x, y) {
  ring.hidden = false; ring.style.left = x + "px"; ring.style.top = y + "px";
  ring.style.animation = "none"; void ring.offsetWidth; ring.style.animation = "";
}
ring.addEventListener("animationend", () => { ring.hidden = true; });

/* ---------- 7. AR ---------- */
async function kamera(knopf) {
  if (st.beschaeftigt) return;
  st.beschaeftigt = true; knopf.setAttribute("aria-busy", "true"); knopf.textContent = "Wird vorbereitet …";
  try {
    if (!st.usdz) st.usdz = await baueUsdz(B);
    oeffneQuickLook(st.usdz, st.name);
  } catch (f) { console.error(f); toast("AR ließ sich nicht vorbereiten: " + (f.message || f)); }
  finally { st.beschaeftigt = false; knopf.removeAttribute("aria-busy"); knopf.textContent = "Kamera öffnen"; }
}

/* ---------- 1. Start: öffnen, zuletzt geöffnet ---------- */
function zeigeLaden(anteil, text) {
  laden.hidden = anteil === null; fehlerEl.hidden = true;
  if (anteil !== null) { $(".laden .lt").textContent = text || ""; $(".balken i").style.width = Math.round(anteil * 100) + "%"; }
  $$(".seite .tuer, .seite [data-a='waehlen'], .seite [data-a='haus']").forEach((b) => { b.disabled = anteil !== null; });
}
function zeigeFehler(t) { zeigeLaden(null); fehlerEl.textContent = t; fehlerEl.hidden = false; }
const pause = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

async function oeffne(quelle) {
  /* quelle: {blob, eintrag?} */
  if (st.beschaeftigt) return;
  st.beschaeftigt = true;
  try {
    zeigeLaden(0.1, "Datei wird gelesen …"); await pause();
    const puffer = await quelle.blob.arrayBuffer();
    const kopf = glbKopf(puffer);
    zeigeLaden(0.25, "Haus wird entpackt …"); await pause();
    st.sel = null;
    await B.lade(puffer, (a, t) => zeigeLaden(0.2 + a * 0.75, t));
    st.name = kopf.name; st.usdz = null; st.vorher = null; st.ans = "aussen"; st.raum = -1;
    const jetzt = Date.now();
    let eintrag = quelle.eintrag;
    if (eintrag) { st.fotos = eintrag.fotos || {}; Speicher.ergaenze(eintrag.id, { geoeffnet: jetzt }); }
    else {
      st.fotos = {};
      /* neue Datei gehört zum gewählten Projekt (Kundenlink: „Ohne Projekt“) */
      eintrag = { name: kopf.name, datei: quelle.blob, groesse: quelle.blob.size, datum: quelle.blob.lastModified || jetzt, geoeffnet: jetzt, vorschau: null, fotos: {},
        projekt: KUNDE ? Speicher.OHNE : st.projekt };
      await Speicher.speichere(eintrag);
    }
    st.eintrag = eintrag;
    /* Umriss fürs Aufmaß (Bereich festlegen): Hüllmaß des Erdgeschosses, x nach Osten, y nach Süden (glTF z) – nur einmal je Haus */
    if (!eintrag.umriss && !KUNDE) {
      /* Scheibe 8: liegen im EG auch Terrasse, Carport oder Außenanlagen (EG-Fläche > 1,5 × OG-Fläche), gilt die OG-Hülle
         (ANNAHME; Entwurf 7: EG 23,2 × 44,8 m, OG 13,7 × 12,8 m = Haus). Bezug = Ecke der Hülle in Weltmaß (für den 3D-Plan). */
      const fl = (x) => (x.max.x - x.min.x) * (x.max.z - x.min.z), og = B.ebenen.find((e) => !e.eltern && /^(OG|Obergeschoss)$/i.test(e.name) && !e.box.isEmpty());
      let bx = B.eg && !B.eg.box.isEmpty() ? B.eg.box : B.hausBox;
      if (og && fl(bx) > 1.5 * fl(og.box)) bx = og.box;
      const r2 = (v) => Math.round(v * 100) / 100;
      const b = r2(bx.max.x - bx.min.x), t = r2(bx.max.z - bx.min.z);
      if (b > 1 && t > 1 && b < 120 && t < 120) {
        eintrag.umriss = [[0, 0], [b, 0], [b, t], [0, t]]; eintrag.umrissBezug = [r2(bx.min.x), r2(bx.min.z)];
        /* abwarten: sonst überschreibt das spätere Speichern des Vorschaubilds (liest den alten Eintrag) den Umriss */
        await Speicher.ergaenze(eintrag.id, { umriss: eintrag.umriss, umrissBezug: eintrag.umrissBezug });
      }
    }
    baueEbenen(); baueRaeume();
    zeigeLaden(null);
    gehe("modell"); mess(); B.groesse(W, H); B.ansicht("aussen", true);
    render();
    if (!eintrag.vorschau) {
      await pause(); await pause();
      const v = B.aussenBlick();
      const bild = B.schnappschuss(v.auge, v.ziel, 640, 480, 40, true);
      eintrag.vorschau = bild; Speicher.ergaenze(eintrag.id, { vorschau: bild });
    }
  } catch (f) {
    if (f instanceof KeinHaus) console.warn(f.message); else console.error(f);
    gehe("start"); render(); if (!KUNDE) await zeigeStart();
    zeigeFehler(f instanceof KeinHaus ? f.message : "Das Haus ließ sich nicht öffnen: " + (f && f.message ? f.message : f));
  } finally { st.beschaeftigt = false; }
}

/* ---------- B3: Startseite, Projekt wählen, Aufmaß, Neues Projekt ---------- */
async function holeDaten() {
  st.daten = await ladeDaten(st.projekt);
  if (st.daten.projekt.id !== st.projekt) { st.projekt = st.daten.projekt.id; Speicher.merker("projekt", st.projekt); }
  return st.daten;
}
async function zeigeStart() {
  if (KUNDE) return;
  const d = await holeDaten();
  if (st.modus !== "start") return;          /* inzwischen weiter (z. B. Haus geöffnet) */
  st.formular = null;
  seite.innerHTML = startHtml(d, { geraet: GERAET });
  const slot = seite.querySelector(".ladeslot"); if (slot) slot.appendChild(ladebox);
  if (st.pblatt) pblatt.innerHTML = projekteHtml(d);
  render();
}
async function zeigeAufmass() {
  if (st.vorher) { B.ebenenSetzen(st.vorher); st.vorher = null; }
  gehe("aufmass"); render();
  const d = await holeDaten();
  if (st.modus !== "aufmass") return;
  seite.innerHTML = aufmassHtml(d, { geraet: GERAET });
  render();
  const spz = seite.querySelector(".spz");
  if (spz) Promise.all([Speicher.speicherStand(false), Speicher.fotoMittel()]).then(([r, m]) => { if (st.modus === "aufmass" && spz.isConnected) spz.innerHTML = speicherZeile(r, m); });
}
/* Aufnahme (Sucher): neues Aufmaß im Projekt anlegen oder ein vorhandenes fortsetzen */
function neueAufnahmeId() {
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  let r = ""; try { r = Array.from(crypto.getRandomValues(new Uint8Array(2)), (b) => b.toString(16).padStart(2, "0")).join(""); } catch (f) { r = Math.random().toString(16).slice(2, 6); }
  return "a-" + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + "-" + z(d.getHours()) + z(d.getMinutes()) + "-" + r;
}
/* „Was nimmst du auf?“ – a = Aufmaß, dessen Art geändert wird (nur bei 0 Fotos), sonst neues Aufmaß */
async function zeigeArt(a) {
  if (GERAET === "rechner" || KUNDE) return;
  const d = st.daten || await holeDaten();
  if (d.projekt.virtuell) { toast("Ein Aufmaß gehört zu einem Projekt – erst ein Projekt wählen oder anlegen."); return; }
  st.artFuer = a || null;
  gehe("art"); seite.innerHTML = artenHtml(d.projekt, a); render();
}
/* Art gewählt → Seite „Bereich festlegen“. Gespeichert wird erst mit „Aufnahme starten“ (Zurück ändert nichts). */
async function artGewaehlt(art) {
  const a = st.artFuer;
  if (a && (await Speicher.fotoZahl(a.id)) > 0) { st.artFuer = null; toast("Art lässt sich nach dem ersten Foto nicht mehr ändern."); zeigeAufnahme(a.id); return; }
  zeigeBereich(art, a);
}
/* Umriss fürs Haus: Projektpaket aus StrongCAD (projekt.umriss) → Haus-Datei des Projekts (beim Öffnen gemessen) → keiner (Hand-Rechteck) */
function umrissFuer(d) {
  const ok = (p) => Array.isArray(p) && p.length >= 3;
  if (ok(d.projekt.umriss)) return { p: d.projekt.umriss, art: "projektpaket", quelle: "Projektpaket aus StrongCAD" };
  const h = d.haeuser.find((x) => ok(x.umriss));
  if (h) return { p: h.umriss, art: "haus-datei", quelle: "Haus-Datei „" + h.name + "“ (Hüllmaß Erdgeschoss)" };
  return null;
}
async function zeigeBereich(art, a) {
  const d = st.daten || await holeDaten();
  st.artFuer = a || null;
  gehe("bereich"); seite.innerHTML = ""; render();
  const pid = d.projekt.id; st.handMass = st.handMass || {};
  st.bereich = oeffneBereich(seite, { geraet: GERAET, projekt: d.projekt, art, umriss: umrissFuer(d), alt: a && a.bereich, altPlan: a && a.plan, toast,
    hand: st.handMass[pid] || null, onHand: (m) => { st.handMass[pid] = m; },
    onZurueck: () => zeigeArt(a || null),
    /* Freigabe für Kompass/Neigung direkt aus dem Tipp auf „Aufnahme starten“ (iOS-Regel) */
    onStart: (x) => { freigabeLage(); bereichFertig(art, a, x); } });
}
async function bereichFertig(art, a, x) {
  const d = st.daten || await holeDaten();
  if (a) {
    if ((await Speicher.fotoZahl(a.id)) > 0) { st.artFuer = null; toast("Art lässt sich nach dem ersten Foto nicht mehr ändern."); zeigeAufnahme(a.id); return; }
    a.art = art; a.bereich = x.bereich; a.plan = x.plan;
    if (!(await Speicher.speichereAufnahme(a))) { toast("Aufmaß ließ sich im Gerät nicht speichern."); return; }
  } else {
    const jetzt = new Date(), z = (n) => String(n).padStart(2, "0");
    a = { id: neueAufnahmeId(), projekt: d.projekt.id, name: "Aufmaß " + z(jetzt.getDate()) + "." + z(jetzt.getMonth() + 1) + ". " + z(jetzt.getHours()) + ":" + z(jetzt.getMinutes()),
      art, n: 0, von: 0, fertig: false, angelegt: jetzt.getTime(), kamera: null, bereich: x.bereich, plan: x.plan };
    if (!(await Speicher.speichereAufnahme(a))) { toast("Aufmaß ließ sich im Gerät nicht anlegen."); return; }
  }
  st.artFuer = null;
  zeigeAufnahme(a.id, true);
}
async function zeigeAufnahme(id, neuArt) {
  if (GERAET === "rechner" || KUNDE) return;
  const d = st.daten || await holeDaten();
  if (d.projekt.virtuell) { toast("Ein Aufmaß gehört zu einem Projekt – erst ein Projekt wählen oder anlegen."); return; }
  const a = id ? await Speicher.holeAufnahme(id) : null;
  if (!a) { if (id) toast("Dieses Aufmaß ist nicht mehr im Gerät."); else zeigeArt(null); return; }
  if (a.fertig) { zeigeUebersicht(a.id); return; }
  gehe("aufnahme"); seite.innerHTML = ""; render();
  /* großer Plan als 3D-Haus (Scheibe 8): Haus-Datei des Projekts, bevorzugt die, aus der der Umriss stammt */
  const hausDatei = d.haeuser.find((h) => h.datei && h.umriss) || d.haeuser.find((h) => h.datei) || null;
  st.sucher = oeffneSucher(seite, { geraet: GERAET, aufnahme: a, projekt: d.projekt, reiter: reiterHtml("aufmass"), toast, onZurueck: zeigeAufmass, hausDatei,
    onArt: (x) => zeigeArt(x), onFertig: (x) => zeigeUebersicht(x.id),
    /* Pflichthinweis Prüfmaße (Scheibe 9): fehlen sie, Blatt mit „Jetzt messen“ / „Trotzdem fertig“ */
    vorFertig: async (x) => {
      if (!masseStand(x).fehlen) return true;
      const w = await hinweisVorFertig(seite, x);
      if (w === "messen") { zeigeMasse(x.id, "aufnahme"); return false; }
      return w === "trotzdem";
    } });
  /* kurzer Rat je Art beim Start (nur ohne Fotos) */
  if (neuArt && ART[a.art]) toast(ART[a.art].name + ": " + ART[a.art].hinweis, 5200);
}
/* Übersicht eines Aufmaßes (nach „Fertig“ bzw. fertiges Aufmaß antippen) */
async function zeigeUebersicht(id) {
  const d = st.daten || await holeDaten();
  const a = await Speicher.holeAufnahme(id);
  if (!a) { toast("Dieses Aufmaß ist nicht mehr im Gerät."); zeigeAufmass(); return; }
  const fotos = await Speicher.fotosVon(id);
  gehe("uebersicht");
  st.fotoUrls = fotos.map((f) => (f.blob ? URL.createObjectURL(f.blob) : ""));
  seite.innerHTML = uebersichtHtml(d.projekt, a, fotos.map((f, i) => ({ nr: f.nr, zeit: f.zeit, url: st.fotoUrls[i] })), { reiter: reiterHtml("aufmass"), rechner: GERAET === "rechner" });
  render();
}
/* Seite „Prüfmaße“ (Scheibe 9): von „Fertig“ in der Aufnahme bzw. aus der Übersicht */
async function zeigeMasse(id, von) {
  const d = st.daten || await holeDaten();
  const a = await Speicher.holeAufnahme(id);
  if (!a) { toast("Dieses Aufmaß ist nicht mehr im Gerät."); zeigeAufmass(); return; }
  gehe("masse"); seite.innerHTML = ""; render();
  const zurueck = von === "aufnahme" && !a.fertig ? () => { freigabeLage(); zeigeAufnahme(id); } : () => zeigeUebersicht(id);
  st.masse = oeffneMasse(seite, { aufnahme: a, projekt: d.projekt, von, toast, onZurueck: zurueck, onFertig: (x) => zeigeUebersicht(x.id) });
  st.masseZurueck = zurueck;
}
/* Seite „Abgleich mit StrongCAD“ (Scheibe 10) */
async function zeigeAbgleich() {
  if (KUNDE) return;
  gehe("abgleich"); render();
  const d = await holeDaten();
  if (st.modus !== "abgleich") return;
  seite.innerHTML = abgleichHtml(d, { geraet: GERAET });
  render();
}
/* „In Dateien sichern“: ZIP bauen, Teilen-Blatt bzw. Herunterladen; danach die Seite neu zeichnen (Stand „gesichert <Datum>“) */
function sichern(id) {
  if (!id || st.sichern) return;
  const von = st.modus;
  st.sichern = sichernAblauf(seite, id, { geraet: GERAET, toast, onFertig: (erg) => {
    st.sichern = null;
    if (erg !== "geteilt" && erg !== "geladen") return;
    if (st.modus === "uebersicht" && von === "uebersicht") zeigeUebersicht(id);
    else if (st.modus === "abgleich") zeigeAbgleich();
  } });
}
async function weiterAufnehmen(id) {
  const a = await Speicher.holeAufnahme(id); if (!a) return;
  a.fertig = false; a.beendet = null;
  await Speicher.speichereAufnahme(a);
  zeigeAufnahme(id);
}
function zeigeNeu() {
  st.pblatt = false; gehe("neu"); seite.innerHTML = ""; render();
  st.formular = neuesProjekt(seite, {
    geraet: GERAET, toast,
    onFertig: (p) => { waehleProjekt(p.id); toast("Projekt angelegt – geht beim nächsten Abgleich an StrongCAD.", 3600); },
    onAbbruch: () => { gehe("start"); zeigeStart(); },
  });
}
function waehleProjekt(id) {
  st.projekt = id; Speicher.merker("projekt", id); st.pblatt = false;
  gehe("start"); zeigeStart();
}
/** Reiter „Haus“ bzw. Tür „Haus ansehen“: geladenes Haus dieses Projekts ohne Neuladen zeigen, sonst aus dem Gerät öffnen. */
async function zeigeHaus(id) {
  if (B.haus && st.eintrag && (!id || st.eintrag.id === id) && (st.eintrag.projekt || Speicher.OHNE) === st.projekt) {
    gehe("modell"); mess(); B.groesse(W, H); B.ansicht(st.ans); render(); return;
  }
  const d = st.daten || await holeDaten();
  const h = id ? await Speicher.hole(id) : d.haeuser[0] ? await Speicher.hole(d.haeuser[0].id) : null;
  if (!h) { toast(id ? "Dieses Haus ist nicht mehr im Gerät gespeichert. Bitte die Datei neu öffnen." : "Noch kein Haus in diesem Projekt – auf der Startseite „Haus-Datei öffnen“."); return; }
  if (st.modus !== "start") { gehe("start"); await zeigeStart(); }
  if (h.datei) oeffne({ blob: h.datei, eintrag: h });
  else zeigeFehler("Dieses Haus ist nicht mehr im Gerät gespeichert. Bitte die Datei neu öffnen.");
}
async function entferneEintrag(id, zeile) {
  if (zeile) { zeile.style.transform = "translateX(-110%)"; zeile.style.opacity = "0"; }
  await Speicher.entferne(id);
  if (st.eintrag && st.eintrag.id === id) st.eintrag = null;
  setTimeout(zeigeStart, 200);
}
/* Wischen nach links entfernt einen Eintrag */
let wisch = null;
seite.addEventListener("pointerdown", (ev) => {
  const z = ev.target.closest(".zrow"); if (!z) return;
  wisch = { z, x: ev.clientX, y: ev.clientY, dx: 0, an: false };
});
seite.addEventListener("pointermove", (ev) => {
  if (!wisch) return;
  const dx = ev.clientX - wisch.x, dy = ev.clientY - wisch.y;
  if (!wisch.an && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { wisch.an = true; wisch.z.classList.add("zieht"); }
  if (wisch.an) { wisch.dx = Math.min(0, dx); wisch.z.style.transform = "translateX(" + wisch.dx + "px)"; }
});
const wischEnde = () => {
  if (!wisch) return;
  const { z, dx, an } = wisch; wisch = null;
  z.classList.remove("zieht");
  if (an) {
    z.dataset.gewischt = "1"; setTimeout(() => { delete z.dataset.gewischt; }, 50);
    if (dx < -Math.min(120, z.offsetWidth * 0.35)) entferneEintrag(z.dataset.id, z); else z.style.transform = "";
  }
};
seite.addEventListener("pointerup", wischEnde);
seite.addEventListener("pointercancel", wischEnde);

dateiFeld.addEventListener("change", () => {
  const f = dateiFeld.files && dateiFeld.files[0];
  dateiFeld.value = "";
  if (f) oeffne({ blob: f });
});
/* Rechner: Datei hineinziehen (überall) */
if (!T) {
  let tiefe = 0;
  window.addEventListener("dragenter", (ev) => { ev.preventDefault(); tiefe++; app.classList.add("ziehen"); });
  window.addEventListener("dragleave", () => { if (--tiefe <= 0) { tiefe = 0; app.classList.remove("ziehen"); } });
  window.addEventListener("dragover", (ev) => { ev.preventDefault(); if (ev.dataTransfer) ev.dataTransfer.dropEffect = "copy"; });
  window.addEventListener("drop", (ev) => {
    ev.preventDefault(); tiefe = 0; app.classList.remove("ziehen");
    const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (!f || KUNDE || st.modus === "neu") return;
    if (st.modus !== "start") { gehe("start"); render(); zeigeStart(); }
    oeffne({ blob: f });
  });
}

/* ---------- Klicks auf Knöpfe ---------- */
app.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-a]"); if (!b || !app.contains(b)) return;
  const a = b.dataset.a.split(":"), p = a[1];
  switch (a[0]) {
    case "waehlen": if (KUNDE) return; fehlerEl.hidden = true; dateiFeld.click(); return;
    case "haus": { const z = b.closest(".zrow"); if (z && z.dataset.gewischt) return; zeigeHaus(b.dataset.id); return; }
    case "keinhaus": {
      const k = seite.querySelector(".keinhaus"); if (!k) return;
      k.hidden = !k.hidden; b.setAttribute("aria-expanded", String(!k.hidden));
      if (!k.hidden) try { k.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (f) { /* alt */ }
      return;
    }
    case "entfernen": entferneEintrag(b.closest(".zrow").dataset.id, b.closest(".zrow")); return;
    case "start": if (KUNDE) return; if (st.vorher) { B.ebenenSetzen(st.vorher); st.vorher = null; } gehe("start"); zeigeStart(); break;
    case "aufmass": zeigeAufmass(); return;
    case "reiter": if (p === "aufmass") { if (st.modus !== "aufmass" && st.modus !== "aufnahme") zeigeAufmass(); } else if (st.modus !== "modell") zeigeHaus(); return;
    /* Freigabe für Kompass/Neigung direkt aus dem Tipp (iOS-Regel), dann Sucher */
    case "aufnahme-neu": zeigeArt(null); return;
    case "aufnahme": freigabeLage(); zeigeAufnahme(b.dataset.id); return;
    /* Art wählen: Freigabe für Lage/Bewegung direkt im Tipp (iOS-Regel) */
    case "art": freigabeLage(); artGewaehlt(b.dataset.art); return;
    case "art-abbruch": zeigeAufmass(); return;
    case "uebersicht": zeigeUebersicht(b.dataset.id); return;
    case "masse": zeigeMasse(b.dataset.id, "uebersicht"); return;
    case "art-zurueck": { const a = st.artFuer; st.artFuer = null; if (a) zeigeAufnahme(a.id); else zeigeAufmass(); return; }
    case "weiter-aufnehmen": freigabeLage(); weiterAufnehmen(b.dataset.id); return;
    case "sichern": if (b.getAttribute("aria-disabled") === "true") { toast("Noch keine Fotos in diesem Aufmaß."); return; } sichern(b.dataset.id); return;
    case "abgleich": zeigeAbgleich(); return;
    case "projekte-start": gehe("start"); st.pblatt = true; zeigeStart(); return;   /* gehe() schließt Blätter, daher danach */
    case "projekte": st.pblatt = true; if (st.daten) pblatt.innerHTML = projekteHtml(st.daten); render(); holeDaten().then((d) => { if (st.pblatt) pblatt.innerHTML = projekteHtml(d); }); return;
    case "pzu": st.pblatt = false; break;
    case "projekt": waehleProjekt(b.dataset.id); return;
    case "neu": zeigeNeu(); return;
    case "ans": ansSetzen(p); break;
    case "blatt":
      st.blatt = st.blatt === p ? "" : p; waehleAb();
      if (st.blatt === "raeume") fotosImHintergrund();
      break;
    case "zu": st.blatt = ""; break;
    case "eb": {
      const e = B.ebenen.find((x) => x.name === b.dataset.e); if (!e) return;
      B.setzeEbene(e.name, !e.an); waehleAb();
      if (st.ans !== "oben") st.ans = B.istOffen() ? "offen" : "aussen";
      break;
    }
    case "draussen": zurueckZumModell(); return;
    case "raum": gehInRaum(+p); return;
    case "speichern": bildSpeichern(); return;
    case "hint": st.hint = false; break;
    case "kamera": kamera(b); return;
    case "karte": waehleAb(); break;
    default: return;
  }
  render();
});

/* ---------- Ziehen und Tippen auf der Bühne ---------- */
const finger = new Map();
let d = null;
bue.addEventListener("pointerdown", (ev) => {
  if (st.modus === "start") return;
  finger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (finger.size > 1) { if (d) d.mehr = true; return; }
  d = { x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY, m: false, mehr: false };
  if (st.modus !== "modell") try { bue.setPointerCapture(ev.pointerId); } catch (f) { /* egal */ }
});
bue.addEventListener("pointermove", (ev) => {
  if (!d || !finger.has(ev.pointerId)) return;
  finger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (!d.m && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 6) {
    d.m = true;
    if (st.hint) { st.hint = false; hint.hidden = true; }
    if (st.blatt) { st.blatt = ""; render(); }
    if (st.sel && finger.size === 1 && st.modus === "modell") { waehleAb(); render(); }
  }
  if (d.m && !d.mehr && st.modus !== "modell") B.umsehen(ev.clientX - d.lx, ev.clientY - d.ly);
  d.lx = ev.clientX; d.ly = ev.clientY;
});
const loslassen = (ev) => {
  finger.delete(ev.pointerId);
  if (!d || finger.size) return;
  const war = d.m || d.mehr; d = null;
  if (war || ev.type === "pointercancel") return;
  const r = bue.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
  if (st.hint) st.hint = false;
  if (st.modus === "modell") {
    if (st.blatt) st.blatt = "";
    else if (st.sel) waehleAb();
    else { tippeBauteil(x, y); return; }
  } else if (st.modus === "innen") {
    const z = B.geheZu(x, y);
    if (z.ziel) zielring(x, y); else toast(z.grund, 1600);
  }
  render();
};
bue.addEventListener("pointerup", loslassen);
bue.addEventListener("pointercancel", loslassen);
bue.addEventListener("wheel", () => { if (st.hint) { st.hint = false; hint.hidden = true; } }, { passive: true });

/* ---------- Tasten: Esc = einen Schritt zurück, Pfeile/WASD = gehen ---------- */
const GEHEN = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE"]);
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") {
    if (st.pblatt) st.pblatt = false;
    else if (st.modus === "neu" && st.formular) { st.formular.abbrechen(); return; }
    else if (st.modus === "aufmass" || st.modus === "abgleich") { gehe("start"); zeigeStart(); return; }
    else if (st.modus === "aufnahme") { if (!(st.sucher && st.sucher.esc())) zeigeAufmass(); return; }
    else if (st.modus === "bereich") { if (st.bereich) st.bereich.esc(); return; }
    else if (st.modus === "art") { const a = st.artFuer; st.artFuer = null; if (a) zeigeAufnahme(a.id); else zeigeAufmass(); return; }
    else if (st.modus === "uebersicht") { zeigeAufmass(); return; }
    else if (st.modus === "masse") { if (st.masseZurueck) st.masseZurueck(); return; }
    else if (st.blatt) st.blatt = "";
    else if (st.sel) waehleAb();
    else if (!hint.hidden) st.hint = false;
    else if (st.modus === "innen") { zurueckZumModell(); return; }
    else return;
    render(); return;
  }
  if (st.modus === "innen" && GEHEN.has(ev.code) && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
    ev.preventDefault(); B.taste(ev.code, true);
    if (st.hint) { st.hint = false; hint.hidden = true; }
  }
});
document.addEventListener("keyup", (ev) => { if (GEHEN.has(ev.code)) B.taste(ev.code, false); });
window.addEventListener("blur", () => { for (const c of GEHEN) B.taste(c, false); });

/* ---------- Größe ---------- */
try { new ResizeObserver(() => { mess(); B.groesse(W, H); render(); }).observe(bue); } catch (f) { window.addEventListener("resize", () => { mess(); B.groesse(W, H); render(); }); }
mess(); B.groesse(W, H);

/* ---------- Start ---------- */
/* Haus per Link (WhatsApp): …/#h=<Adresse der verschlüsselten Datei>&k=<Schlüssel>. Alles nach „#“ bleibt im Gerät – weder
   GitHub noch der Ablage-Server sehen den Schlüssel. Datei = 12 Byte IV + AES-GCM-Daten (umwandler/verschluesseln.mjs). */
async function holeVerschluesselt(url, schluessel) {
  const roh = await (await holeAdresse(url)).arrayBuffer();
  zeigeLaden(0.2, "Haus wird entschlüsselt …");
  const b64 = schluessel.replace(/-/g, "+").replace(/_/g, "/");
  const k = Uint8Array.from(atob(b64 + "=".repeat((4 - b64.length % 4) % 4)), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", k, "AES-GCM", false, ["decrypt"]);
  let klar;
  try { klar = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(roh, 0, 12) }, key, new Uint8Array(roh, 12)); }
  catch (f) { throw new Error("der Schlüssel im Link passt nicht zur Datei – bitte den ganzen Link verwenden"); }
  return new Blob([klar], { type: "model/gltf-binary" });
}

async function holeAdresse(url) {
  zeigeLaden(0.02, "Haus wird geladen …");
  const r = await fetch(url);
  if (!r.ok) throw new Error("Datei nicht gefunden (" + r.status + ")");
  const gesamt = +r.headers.get("Content-Length") || 0;
  if (!r.body || !gesamt) return new Blob([await r.arrayBuffer()]);
  const leser = r.body.getReader(), teile = []; let n = 0;
  for (;;) {
    const { done, value } = await leser.read(); if (done) break;
    teile.push(value); n += value.length;
    zeigeLaden(0.02 + 0.18 * n / gesamt, "Haus wird geladen … " + Math.round(n / 1e6) + " von " + Math.round(gesamt / 1e6) + " MB");
  }
  return new Blob(teile);
}

if (MESSEN) {
  const pre = document.createElement("pre"); pre.className = "messung"; pre.textContent = "Messung " + MESSEN + " …"; w.appendChild(pre);
  (async () => {
    try {
      const blob = await holeAdresse(Q.get("datei") || "haeuser/entwurf7.glb");
      await B.lade(await blob.arrayBuffer(), (a, t) => { pre.textContent = "Messung " + MESSEN + ": " + t; });
      st.name = B.haus.name; gehe("modell"); render();
      start.hidden = true; $$("[data-k]").forEach((e) => { e.hidden = true; });
      const { messe } = await import("./messen.js");
      const erg = await messe(B, MESSEN, (t) => { pre.textContent = t; });
      pre.textContent = JSON.stringify(erg, null, 1);
      window.__messErgebnis = erg;
    } catch (f) { console.error(f); pre.textContent = "Messung fehlgeschlagen: " + (f.message || f); window.__messErgebnis = { fehler: String(f.message || f) }; }
  })();
} else {
  render(); zeigeStart();
  /* Haus.html (Viewer + Haus in einer Datei, umwandler/haus_html.py): das Haus steckt als Base64 in <script id="haus-glb">.
     Kurzform des Links (Haus liegt neben dem Viewer): …/#<32 Hex-Zeichen Name>.<Schlüssel> → Datei /h/<Name>.scv (oben: LINK/KURZ) */
  const eingebettet = EINGEBETTET;
  if (LINK.get("h") && LINK.get("k")) {
    holeVerschluesselt(LINK.get("h"), LINK.get("k")).then((blob) => oeffne({ blob }))
      .catch((f) => zeigeFehler("Das Haus aus dem Link ließ sich nicht öffnen: " + (f && f.message ? f.message : f) + ". Vielleicht wurde es entfernt oder der Link ist unvollständig."));
  } else if (eingebettet) {
    zeigeLaden(0.05, "Haus wird gelesen …");
    fetch("data:model/gltf-binary;base64," + eingebettet.textContent.trim())
      .then((r) => r.blob())
      .then((blob) => oeffne({ blob }))
      .catch((f) => zeigeFehler("Das Haus in dieser Datei ließ sich nicht lesen: " + (f && f.message ? f.message : f)));
  } else if (Q.get("datei")) {
    holeAdresse(Q.get("datei")).then((blob) => oeffne({ blob })).catch((f) => zeigeFehler("Das Haus ließ sich nicht laden: " + f.message));
  }
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    /* erst wenn die Seite steht, damit das Laden nicht gebremst wird */
    setTimeout(() => navigator.serviceWorker.register("sw.js").catch(() => { /* ohne Offline-Speicher */ }), 4000);
  }
}
