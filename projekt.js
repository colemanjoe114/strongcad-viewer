/* StrongCAD Viewer – „Neues Projekt“ (B3, Scheibe 2): Name, Bauherr, Adresse als Text, Baustelle auf einer einfachen
   Lagekarte (Raster 10 m + Nordpfeil, ohne Luftbild). Am Handy/Tablet „Standort übernehmen“ (GPS mit Genauigkeit ±m),
   danach Punkt verschiebbar; am Computer nur Punkt antippen. Schalter „Umgebung gleich laden“ = Merker im Projekt
   „Umgebung in StrongCAD laden“ (Spec Frage 1 entschieden 04.12.2026: Umgebung kommt mit dem Projektpaket aus StrongCAD).
   Adresssuche (entschieden 04.12.2026 „wie in StrongCAD“): OpenStreetMap Nominatim nur auf Knopfdruck „Suchen“ bzw. Eingabe-Taste,
   bis 5 Treffer zum Antippen; Treffer setzt Adresse + Punkt (Lage-Quelle „adresse“, grob). Hinaus geht nur der Adresstext. */
import * as Speicher from "./speicher.js";
import { IC, esc } from "./start.js";
import * as Adresse from "./adresse.js";
const GENAU_ADRESSE_M = 25;     /* Annahme: Lage aus der Adresse ist auf etwa Hausnummer genau */

const VB_B = 360, VB_H = 190, PRO_M = 3;            /* Karte 120 × 63 m, 3 Einheiten je Meter */
const MITTE = [VB_B / 2, VB_H / 2];
const ARTEN = [["gelaende", "Gelände", "Höhen der Umgebung"], ["luftbild", "Luftbild", "für „Bereich festlegen“ vor Ort"], ["gebaeude", "3D-Gebäude", "Nachbarhäuser als Körper"], ["laser", "Laser", "Punktwolke, wo frei"]];
const M_JE_GRAD = 111320;

function neueId() {
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  let r = ""; try { r = Array.from(crypto.getRandomValues(new Uint8Array(2)), (b) => b.toString(16).padStart(2, "0")).join(""); } catch (f) { r = Math.random().toString(16).slice(2, 6); }
  return "p-" + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + "-" + z(d.getHours()) + z(d.getMinutes()) + "-" + r;
}
const grad = (v, pos, neg) => Math.abs(v).toFixed(5).replace(".", ",") + "° " + (v >= 0 ? pos : neg);

/**
 * Formular in el zeichnen. o = { geraet, toast(t), onFertig(projekt), onAbbruch() }.
 * Gibt { abbrechen } zurück (Esc).
 */
export function neuesProjekt(el, o) {
  const mitGps = o.geraet !== "rechner";
  const s = {
    f: { name: "", bauherr: "", adresse: "" },
    ref: null,              /* GPS-Bezug { lat, lon, genau } */
    pt: null,               /* Punkt in Karteneinheiten */
    gps: "",                /* "" | sucht | ok | verweigert | fehlt */
    umg: { an: true, umkreis: 250, arten: { gelaende: true, luftbild: true, gebaeude: true, laser: true } },
    fertig: false,
    such: { laeuft: false, treffer: null, text: "" },   /* Adresssuche: Treffer-Liste bzw. Meldung */
  };

  /* ---------- Lage aus Punkt ---------- */
  function lage() {
    if (!s.pt) return null;
    const dx = (s.pt[0] - MITTE[0]) / PRO_M, dy = (MITTE[1] - s.pt[1]) / PRO_M;   /* Meter Ost / Nord */
    const versch = Math.round(Math.hypot(dx, dy) * 10) / 10;
    if (!s.ref) return { lat: null, lon: null, genau_m: null, quelle: "hand", bestaetigt: false, verschoben_m: null };
    const lat = s.ref.lat + dy / M_JE_GRAD, lon = s.ref.lon + dx / (M_JE_GRAD * Math.cos(s.ref.lat * Math.PI / 180));
    return { lat: +lat.toFixed(7), lon: +lon.toFixed(7), genau_m: Math.round(s.ref.genau * 10) / 10, quelle: s.ref.quelle || "gps", bestaetigt: false, verschoben_m: versch >= 0.5 ? versch : 0 };
  }

  /* ---------- Karte ---------- */
  function karteSvg() {
    let netz = "";
    for (let i = -6; i <= 6; i++) {
      const x = MITTE[0] + i * 10 * PRO_M, y = MITTE[1] + i * 10 * PRO_M, k = i % 5 === 0 ? "rs" : "r";
      if (x >= 0 && x <= VB_B) netz += '<path class="' + k + '" d="M' + x + " 0V" + VB_H + '"/>';
      if (y >= 0 && y <= VB_H) netz += '<path class="' + k + '" d="M0 ' + y + "H" + VB_B + '"/>';
    }
    const genau = s.ref && s.pt ? '<circle class="genau" r="' + Math.min(s.ref.genau * PRO_M, 400).toFixed(1) + '" cx="' + MITTE[0] + '" cy="' + MITTE[1] + '"/>' : "";
    const leer = s.pt ? "" : '<text class="lt mitte-t" x="' + MITTE[0] + '" y="' + (MITTE[1] + 4) + '" text-anchor="middle">' + (mitGps ? "Standort übernehmen oder Punkt antippen" : "Punkt antippen") + "</text>";
    return '<svg class="lageplan zieh" viewBox="0 0 ' + VB_B + " " + VB_H + '" role="img" aria-label="Lagekarte, Raster 10 m, Norden oben">' +
      '<rect class="lg" width="' + VB_B + '" height="' + VB_H + '"/><g class="raster">' + netz + "</g>" + genau +
      '<g class="nord" transform="translate(' + (VB_B - 20) + ' 26)"><path d="M0 -14 6 4 0 0 -6 4Z"/><text y="16" text-anchor="middle">N</text></g>' +
      '<g class="massstab" transform="translate(12 ' + (VB_H - 12) + ')"><path d="M0 -4V0H' + 10 * PRO_M + 'V-4"/><text x="' + (10 * PRO_M + 6) + '" y="0">10 m</text></g>' +
      leer + '<g class="lpkt"' + (s.pt ? ' transform="translate(' + s.pt[0].toFixed(1) + " " + s.pt[1].toFixed(1) + ')"' : ' style="display:none"') + '><circle r="6" class="pkt"/></g></svg>';
  }
  function lageZeile() {
    const l = lage();
    if (s.gps === "sucht") return "Standort wird gesucht …";
    if (l && l.quelle === "adresse") return "Lage aus der Adresse <b>grob, ca. ±" + GENAU_ADRESSE_M + " m</b>" + (l.verschoben_m ? " · von Hand verschoben (" + String(Math.round(l.verschoben_m)) + " m)" : " · Punkt verschiebbar") +
      '<br><span class="koord">' + grad(l.lat, "N", "S") + " · " + grad(l.lon, "O", "W") + "</span>";
    if (l && l.quelle === "gps") return "Standort vom Handy <b>±" + Math.round(l.genau_m) + " m</b>" + (l.verschoben_m ? " · von Hand verschoben (" + String(Math.round(l.verschoben_m)) + " m)" : " · Punkt verschiebbar") +
      '<br><span class="koord">' + grad(l.lat, "N", "S") + " · " + grad(l.lon, "O", "W") + "</span>";
    if (l) return "Punkt von Hand gesetzt – ohne Luftbild noch ohne Bezug";
    return mitGps ? "Vor Ort den Standort übernehmen oder Punkt antippen" : "Punkt auf der Karte antippen";
  }
  function hinweise() {
    let h = "";
    if (s.gps === "verweigert") h += '<div class="gelb" role="alert">Standort nicht freigegeben. Punkt von Hand auf der Karte setzen – oder die Freigabe für diese App in den Einstellungen des Geräts erlauben.</div>';
    if (s.gps === "fehlt") h += '<div class="gelb" role="alert">Kein Standort gefunden (kein GPS-Empfang oder Zeit abgelaufen). Punkt von Hand setzen oder nochmal versuchen.</div>';
    const l = lage();
    if (l) h += '<div class="gelb">Die Lage geht beim Abgleich an StrongCAD. Dort steht dazu: „' + (l.quelle === "gps" ? "Lage vom Handy" : l.quelle === "adresse" ? "Lage aus der Adresse" : "Lage von Hand gesetzt") + " – vor Ort bzw. im Luftbild bestätigen“.</div>";
    return h;
  }

  /* ---------- Seite ---------- */
  function zeichne() {
    const u = s.umg, w = (k) => esc(s.f[k]);
    const umgebung = '<div class="zl">Umgebung</div><div class="liste">' +
      '<button class="zeile schalt" type="button" data-x="umg" role="switch" aria-checked="' + u.an + '"><span class="th kam-th">' + IC.welt + '</span><span class="zt"><b>Umgebung gleich laden</b><i>wird in StrongCAD geladen und kommt beim Abgleich aufs Handy</i></span><span class="sw' + (u.an ? " an" : "") + '"></span></button>' +
      (u.an ? '<div class="zeile ruhig"><span class="zt"><b>Umkreis</b></span><span class="umk">' + [100, 250, 500].map((r) => '<button type="button" data-x="umk:' + r + '"' + (r === u.umkreis ? ' class="an" aria-pressed="true"' : ' aria-pressed="false"') + ">" + r + " m</button>").join("") + "</span></div>" +
        ARTEN.map(([k, t, info]) => '<button class="zeile schalt" type="button" data-x="art:' + k + '" role="checkbox" aria-checked="' + !!u.arten[k] + '"><span class="kh' + (u.arten[k] ? " an" : "") + '">' + (u.arten[k] ? IC.haken : "") + '</span><span class="zt"><b>' + t + "</b><i>" + info + "</i></span></button>").join("") : "") +
      "</div><p class=\"ahinw\">" + (u.an ? "StrongCAD lädt Gelände, Luftbild, Gebäude und Laser für die Baustelle und schickt sie beim Abgleich mit. " : "") +
      "Am Handy wird dafür nichts geladen – Luftbild und Umrisse sind nach dem Abgleich im Gerät, auch ohne Netz.</p>";
    const sr = s.such;
    const trefferListe = sr.laeuft ? '<div class="adr-meld" role="status">Suche läuft …</div>'
      : sr.treffer && sr.treffer.length ? '<div class="liste adr-liste" role="listbox" aria-label="Adressvorschläge">' + sr.treffer.map((t, i) =>
        '<button class="zeile" type="button" role="option" data-x="treffer:' + i + '"><span class="zt"><b>' + esc(t.adresse || t.anzeige.split(",")[0]) + "</b><i>" + esc(t.ort || t.anzeige) + "</i></span></button>").join("") + "</div>"
        : sr.treffer ? '<div class="adr-meld" role="status">Keine Adresse gefunden – anders schreiben (Straße Hausnummer, Ort) oder Punkt von Hand setzen.</div>'
          : sr.text ? '<div class="gelb" role="alert">' + esc(sr.text) + "</div>" : "";
    el.innerHTML = '<div class="ap" data-s="neu"><div class="ak"><div class="mitte"><button class="zur" type="button" data-x="abbruch">' + IC.zur + "Abbrechen</button><h1>Neues Projekt</h1></div></div>" +
      '<div class="ain"><div class="mitte neu2"><div>' +
      '<label class="feld"><span>Name</span><input data-f="name" value="' + w("name") + '" placeholder="z. B. Anbau Muster" autocomplete="off" enterkeyhint="next"></label>' +
      '<label class="feld"><span>Bauherr</span><input data-f="bauherr" value="' + w("bauherr") + '" placeholder="Name" autocomplete="off" enterkeyhint="next"></label>' +
      '<div class="feld"><label for="np-adresse">Adresse</label><div class="adr-zeile"><input id="np-adresse" data-f="adresse" value="' + w("adresse") + '" placeholder="Straße Hausnummer, Ort" autocomplete="off" enterkeyhint="search">' +
      '<button class="knopf zw kl" type="button" data-x="suchen"' + (sr.laeuft ? ' aria-busy="true"' : "") + ">Suchen</button></div></div>" + trefferListe +
      '<p class="adr-quelle">' + esc(Adresse.QUELLE) + " – nur die Adresse wird gesendet</p>" +
      '<div class="zl">Baustelle auf der Karte</div><div class="lagebox">' + karteSvg() + "</div>" +
      '<div class="lagezeile">' + (mitGps ? '<button class="knopf zw kl" type="button" data-x="gps"' + (s.gps === "sucht" ? ' aria-busy="true"' : "") + ">" + IC.ort + "Standort übernehmen</button>" : "") +
      '<span class="lagetext">' + lageZeile() + "</span></div>" + hinweise() +
      "</div><div>" + umgebung + "</div></div></div>" +
      '<div class="afuss"><div class="mitte"><button class="knopf" type="button" data-x="anlegen"' + (s.f.name.trim() ? "" : ' aria-disabled="true"') + ">Projekt anlegen</button></div></div></div>";
  }
  /* nur Punkt und Lage-Text neu, damit Eingabefelder den Fokus behalten */
  function punktNeu() {
    const g = el.querySelector(".lpkt"), t = el.querySelector(".lagetext");
    if (g && s.pt) { g.style.display = ""; g.setAttribute("transform", "translate(" + s.pt[0].toFixed(1) + " " + s.pt[1].toFixed(1) + ")"); }
    const m = el.querySelector(".mitte-t"); if (m && s.pt) m.remove();
    if (t) t.innerHTML = lageZeile();
  }

  /* ---------- GPS ---------- */
  function standort() {
    if (s.gps === "sucht") return;
    if (!navigator.geolocation) { s.gps = "fehlt"; zeichne(); return; }
    s.gps = "sucht"; zeichne();
    try {
      navigator.geolocation.getCurrentPosition((pos) => {
        if (s.fertig) return;
        s.ref = { lat: pos.coords.latitude, lon: pos.coords.longitude, genau: pos.coords.accuracy || 0 };
        s.pt = MITTE.slice(); s.gps = "ok"; zeichne();
      }, (f) => {
        if (s.fertig) return;
        s.gps = f && f.code === 1 ? "verweigert" : "fehlt"; zeichne();
      }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    } catch (f) { s.gps = "fehlt"; zeichne(); }
  }

  /* ---------- Punkt setzen / ziehen (über Fenster-Ereignisse, Lehre 1181) ---------- */
  function karteZu(ev, svg) {
    const r = svg.getBoundingClientRect();
    return [Math.max(0, Math.min(VB_B, (ev.clientX - r.left) / r.width * VB_B)), Math.max(0, Math.min(VB_H, (ev.clientY - r.top) / r.height * VB_H))];
  }
  let zug = null;
  const zieh = (ev) => { if (!zug) return; ev.preventDefault(); s.pt = karteZu(ev, zug); punktNeu(); };
  const los = () => {
    if (!zug) return; zug = null;
    removeEventListener("pointermove", zieh); removeEventListener("pointerup", los); removeEventListener("pointercancel", los);
    zeichne();      /* Hinweise (gelb) und Genauigkeit passen */
  };
  el.addEventListener("pointerdown", (ev) => {
    const svg = ev.target.closest && ev.target.closest(".lageplan"); if (!svg) return;
    ev.preventDefault(); zug = svg;
    s.pt = karteZu(ev, svg); punktNeu();
    addEventListener("pointermove", zieh, { passive: false }); addEventListener("pointerup", los); addEventListener("pointercancel", los);
  });

  el.addEventListener("input", (ev) => {
    const k = ev.target.dataset && ev.target.dataset.f; if (!k) return;
    s.f[k] = ev.target.value;
    const b = el.querySelector('[data-x="anlegen"]');
    if (b) { if (s.f.name.trim()) b.removeAttribute("aria-disabled"); else b.setAttribute("aria-disabled", "true"); }
  });
  el.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" || !ev.target.dataset || !ev.target.dataset.f) return;
    const felder = Array.from(el.querySelectorAll("input[data-f]")), i = felder.indexOf(ev.target);
    ev.preventDefault();
    if (ev.target.dataset.f === "adresse") { ev.target.blur(); adresseSuchen(); return; }   /* Eingabe-Taste = Suchen */
    if (felder[i + 1]) felder[i + 1].focus(); else ev.target.blur();
  });
  el.addEventListener("click", async (ev) => {
    const b = ev.target.closest && ev.target.closest("[data-x]"); if (!b || !el.contains(b)) return;
    const [a, p] = b.dataset.x.split(":");
    if (a === "abbruch") { abbrechen(); return; }
    if (a === "gps") { standort(); return; }
    if (a === "suchen") { adresseSuchen(); return; }
    if (a === "treffer") {
      const t = s.such.treffer && s.such.treffer[+p]; if (!t) return;
      s.f.adresse = t.adresse && t.ort ? t.adresse + ", " + t.ort : t.anzeige;
      s.ref = { lat: t.lat, lon: t.lon, genau: GENAU_ADRESSE_M, quelle: "adresse" }; s.pt = MITTE.slice();
      s.such = { laeuft: false, treffer: null, text: "" };
      zeichne(); return;
    }
    if (a === "umg") s.umg.an = !s.umg.an;
    else if (a === "umk") s.umg.umkreis = +p;
    else if (a === "art") s.umg.arten[p] = !s.umg.arten[p];
    else if (a === "anlegen") {
      if (!s.f.name.trim()) { o.toast("Bitte einen Namen eingeben."); const n = el.querySelector('[data-f="name"]'); if (n) n.focus(); return; }
      if (s.fertig) return;
      s.fertig = true;
      const jetzt = Date.now();
      const projekt = { id: neueId(), name: s.f.name.trim(), bauherr: s.f.bauherr.trim(), adresse: s.f.adresse.trim(), lage: lage(),
        /* Merker für StrongCAD (Umgebung über StrongCAD) – die App lädt selbst nichts */
        umgebung: { in_strongcad_laden: s.umg.an, umkreis: s.umg.umkreis, arten: Object.assign({}, s.umg.arten), stand: s.umg.an ? "wird in StrongCAD geladen, kommt beim Abgleich" : "nicht gewählt" },
        quelle: "app", abgleich: "neu", angelegt: jetzt };
      const ok = await Speicher.speichereProjekt(projekt);
      if (!ok) { s.fertig = false; o.toast("Projekt ließ sich im Gerät nicht speichern."); return; }
      o.onFertig(projekt);
      return;
    } else return;
    zeichne();
  });
  /* Adresssuche: nur aus Knopf „Suchen“ bzw. Eingabe-Taste – nie beim Tippen (Auflage OpenStreetMap) */
  async function adresseSuchen() {
    if (s.such.laeuft || s.fertig) return;
    s.such = { laeuft: true, treffer: null, text: "" }; zeichne();
    const r = await Adresse.suche(s.f.adresse);
    if (s.fertig) return;
    s.such = r.treffer ? { laeuft: false, treffer: r.treffer, text: "" } : { laeuft: false, treffer: null, text: r.text };
    zeichne();
  }
  function abbrechen() { s.fertig = true; zug = null; o.onAbbruch(); }

  zeichne();
  return { abbrechen };
}
