/* StrongCAD Viewer – Prüfmaße und Zielmarken (B3 Scheibe 9, Spec 1.7).
   Liste je Aufmaß-Art (Haus/Wand: feste Strecken zwischen Zielmarken; Bereich/Raum/Detail: frei benennbar),
   Eingabe in Metern (Komma oder Punkt), Werkzeug je Maß, alles im Aufmaß gespeichert (`pruefmasse`, `zielmarken`).
   Pflichthinweis vor „Fertig“: fehlen Prüfmaße, Blatt „Ohne Prüfmaß wird der Maßstab nur geschätzt“ – warnt, sperrt nicht.
   „Zielmarken drucken“ öffnet zielmarken.html (8 Blätter A4, 100 %). */
import * as Speicher from "./speicher.js";
import { IC, esc } from "./start.js";

/** Werkzeuge (Wert im Protokoll wie Spec Abschnitt 2: meterstab|laser, dazu band) */
export const WERKZEUG = [["meterstab", "Zollstock"], ["laser", "Laser"], ["band", "Band"]];
const WERKZEUG_VORGABE = "meterstab";
/** Mindestzahl Prüfmaße vor „Fertig“ (Spec 1.7, ANNAHME nach Bericht 1180: Haus 3, sonst 2) */
export const NOETIG = { haus: 3, wand: 2, bereich: 2, raum: 2, detail: 2 };

/* Zielmarken je Seite: zwei je Seite, ca. 0,6 m neben der Ecke, Sockelhöhe (Spec 1.7, zielmarken.html) */
export const MARKEN = [
  ["M1", "Nord", "westliche Ecke"], ["M2", "Nord", "östliche Ecke"],
  ["M3", "Ost", "nördliche Ecke"], ["M4", "Ost", "südliche Ecke"],
  ["M5", "Süd", "westliche Ecke"], ["M6", "Süd", "östliche Ecke"],
  ["M7", "West", "nördliche Ecke"], ["M8", "West", "südliche Ecke"]];
const SEITE_MARKEN = { Nord: ["M1", "M2"], Ost: ["M3", "M4"], Süd: ["M5", "M6"], West: ["M7", "M8"] };

/** Meter aus Text: „12,498“ / „12.498“ / „12,5 m“ → Zahl; leer → null; sonst Fehlertext */
export function liesMeter(text) {
  const t = String(text == null ? "" : text).trim().replace(/\s*m$/i, "").replace(/\s+/g, "");
  if (!t) return { ok: true, wert: null };
  if (!/^\d+([.,]\d+)?$/.test(t)) return { ok: false, fehler: "Bitte eine Zahl in Metern eingeben, z. B. 12,498" };
  const nk = (t.split(/[.,]/)[1] || "").length;
  if (nk > 3) return { ok: false, fehler: "Höchstens 3 Stellen nach dem Komma (Millimeter)" };
  const w = Number(t.replace(",", "."));
  if (!(w > 0)) return { ok: false, fehler: "Das Maß muss größer als 0 sein" };
  if (w > 500) return { ok: false, fehler: "Über 500 m – bitte in Metern eingeben, z. B. 12,498" };
  return { ok: true, wert: Math.round(w * 1000) / 1000 };
}
/** Anzeige „12,498“ */
export const meterText = (w) => (w == null ? "" : w.toLocaleString("de-DE", { minimumFractionDigits: 3, maximumFractionDigits: 3, useGrouping: false }));

/* Seite der gewählten Wand (Nord/Ost/Süd/West, y wächst nach Süden wie plan.js) aus Wandmitte gegen Umriss-Mitte */
export function wandSeite(bereich) {
  const w = bereich && bereich.wand, p = bereich && bereich.umriss && bereich.umriss.p;
  if (!w || !w.a || !w.b) return null;
  const mx = (w.a[0] + w.b[0]) / 2, my = (w.a[1] + w.b[1]) / 2;
  let dx, dy;
  if (p && p.length > 2) { const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cy = p.reduce((s, q) => s + q[1], 0) / p.length; dx = mx - cx; dy = my - cy; }
  else { dx = -(w.b[1] - w.a[1]); dy = w.b[0] - w.a[0]; }
  return Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? "Süd" : "Nord") : (dx > 0 ? "Ost" : "West");
}

/* feste Liste je Art (Spec 1.7); frei = Name frei benennbar */
function vorlage(a) {
  const art = a.art;
  if (art === "haus") return [
    { id: "PM1", von: "M1", bis: "M2", text: "M1 → M2 (Nord)", hilfe: "Kreuzmitte zu Kreuzmitte" },
    { id: "PM2", von: "M3", bis: "M4", text: "M3 → M4 (Ost)", hilfe: "Kreuzmitte zu Kreuzmitte" },
    { id: "PM3", von: "M5", bis: "M6", text: "M5 → M6 (Süd)", hilfe: "Kreuzmitte zu Kreuzmitte" },
    { id: "PM4", von: "M7", bis: "M8", text: "M7 → M8 (West)", hilfe: "Kreuzmitte zu Kreuzmitte" },
    { id: "PM5", von: "M1", bis: "Traufe", text: "M1 → Traufe senkrecht", hilfe: "Kreuzmitte bis Unterkante Traufe" }];
  if (art === "wand") {
    const s = wandSeite(a.bereich) || "Süd", [m1, m2] = SEITE_MARKEN[s];
    return [
      { id: "PM1", von: m1, bis: m2, text: "Wandlänge " + m1 + " → " + m2 + " (" + s + ")", hilfe: "Kreuzmitte zu Kreuzmitte" },
      { id: "PM2", von: "Boden", bis: "Sturz links", text: "Anschlusshöhe links", hilfe: "Pflaster/Boden bis OK Sturz" },
      { id: "PM3", von: "Boden", bis: "Sturz rechts", text: "Anschlusshöhe rechts", hilfe: "Pflaster/Boden bis OK Sturz" },
      { id: "PM4", von: "Boden", bis: "Stelle 1", text: "Höhe über Boden – Stelle 1", hilfe: "für das Gefälle" },
      { id: "PM5", von: "Boden", bis: "Stelle 2", text: "Höhe über Boden – Stelle 2", hilfe: "für das Gefälle" },
      { id: "PM6", von: "Boden", bis: "Stelle 3", text: "Höhe über Boden – Stelle 3", hilfe: "für das Gefälle" }];
  }
  /* Bereich/Raum/Detail: mindestens 2 Maße frei benennbar (Spec 1.7, ANNAHME) */
  return [{ id: "PM1", frei: true, text: "" }, { id: "PM2", frei: true, text: "" }];
}
const BEISPIEL = { bereich: ["Länge Terrasse", "Breite Terrasse"], raum: ["Raumlänge", "Raumbreite"], detail: ["Breite Öffnung", "Höhe Sturz"] };

/** Prüfmaß-Liste des Aufmaßes: Vorlage + gespeicherte Werte (gespeicherte Zeilen gewinnen, freie Zusatzzeilen bleiben) */
export function masseVon(a) {
  const alt = Array.isArray(a.pruefmasse) ? a.pruefmasse : [];
  const liste = vorlage(a).map((v) => { const g = alt.find((x) => x.id === v.id); return Object.assign({ gemessen_m: null, werkzeug: WERKZEUG_VORGABE, zeit: null }, v, g ? { gemessen_m: g.gemessen_m, werkzeug: g.werkzeug || WERKZEUG_VORGABE, zeit: g.zeit || null, text: v.frei ? g.text || "" : v.text } : {}); });
  alt.forEach((g) => { if (g.frei && !liste.some((x) => x.id === g.id)) liste.push(Object.assign({ werkzeug: WERKZEUG_VORGABE }, g)); });
  return liste;
}
/** Zielmarken dieses Aufmaßes (Haus alle 8, Wand die zwei der Seite, sonst M1/M2 frei gesetzt) */
export function markenVon(a) {
  const alt = Array.isArray(a.zielmarken) ? a.zielmarken : [];
  let ids;
  if (a.art === "haus") ids = MARKEN.map((m) => m[0]);
  else if (a.art === "wand") ids = SEITE_MARKEN[wandSeite(a.bereich) || "Süd"];
  else ids = ["M1", "M2"];
  return ids.map((id) => {
    const m = MARKEN.find((x) => x[0] === id), g = alt.find((x) => x.id === id);
    const lage = a.art === "haus" || a.art === "wand" ? m[2] + ", 0,6 m daneben, Sockelhöhe" : "an den Enden eines Prüfmaßes";
    return { id, seite: a.art === "haus" || a.art === "wand" ? m[1] : null, lage, geklebt: !!(g && g.geklebt) };
  });
}
/** { da, noetig, fehlen } – eingetragene Prüfmaße gegen die Mindestzahl */
export function stand(a) {
  const da = masseVon(a).filter((m) => m.gemessen_m != null).length, noetig = NOETIG[a.art] || 2;
  return { da, noetig, fehlen: Math.max(0, noetig - da) };
}
/* Liste ins Aufmaß schreiben (Format wie Spec Abschnitt 2, Felder ohne Wert = null) */
function schreibe(a, liste, marken) {
  a.pruefmasse = liste.map((m) => ({ id: m.id, von: m.von || null, bis: m.bis || null, text: m.text || "", gemessen_m: m.gemessen_m == null ? null : m.gemessen_m,
    werkzeug: m.werkzeug || WERKZEUG_VORGABE, zeit: m.zeit || null, frei: !!m.frei }));
  if (marken) a.zielmarken = marken.map((z) => ({ id: z.id, seite: z.seite, lage: z.lage, geklebt: !!z.geklebt }));
}
/** Zeile für die Übersicht */
export function uebersichtZeilen(a) {
  const s = stand(a), mk = markenVon(a), g = mk.filter((z) => z.geklebt).length;
  const pk = s.fehlen ? '<span class="pk mi"></span>' : '<span class="pk ok"></span>';
  return { masse: pk + s.da + " eingetragen" + (s.fehlen ? " – mindestens " + s.noetig + " empfohlen" : ""), marken: g + " von " + mk.length + " geklebt" };
}

/* Adresse der Druckblätter: Haus = alle 8, sonst nur die Marken dieses Aufmaßes */
export function druckAdresse(a) {
  const mk = markenVon(a).map((z) => z.id);
  return "zielmarken.html" + (mk.length === 8 ? "" : "?m=" + mk.join(","));
}
export function druckeZielmarken(a) {
  const url = druckAdresse(a);
  let w = null;
  try { w = window.open(url, "_blank"); } catch (f) { w = null; }
  if (!w) location.href = url;      /* Startbildschirm-App ohne neues Fenster: in derselben Ansicht, Blatt hat „Zurück zur App“ */
}

/* ---------- Blatt „Ohne Prüfmaß wird der Maßstab nur geschätzt“ ---------- */
/** zeigt das Blatt über root; Ergebnis: "messen" | "trotzdem" | "zu" (✕, Esc, Klick daneben) */
export function hinweisVorFertig(root, a) {
  const s = stand(a);
  return new Promise((fertig) => {
    const hg = document.createElement("div"), b = document.createElement("div");
    hg.className = "mh-hg"; b.className = "mh"; b.setAttribute("role", "dialog"); b.setAttribute("aria-label", "Prüfmaße fehlen");
    b.innerHTML = '<div class="bk"><div class="bt">Ohne Prüfmaß wird der Maßstab nur geschätzt</div><button class="x" type="button" data-m="zu" aria-label="Schließen">' + IC.x + "</button></div>" +
      '<p class="mh-t">' + (s.da ? "Erst " + s.da + " von " + s.noetig + " Prüfmaßen eingetragen." : "Noch kein Prüfmaß eingetragen.") +
      " Mit Zollstock, Laser oder Band " + (s.fehlen === 1 ? "noch 1 Strecke" : "noch " + s.fehlen + " Strecken") + " messen – damit stellt StrongCAD den Maßstab der Fotos genau ein.</p>" +
      '<div class="kn2q"><button class="knopf" type="button" data-m="messen">Jetzt messen</button><button class="knopf zw" type="button" data-m="trotzdem">Trotzdem fertig</button></div>';
    root.appendChild(hg); root.appendChild(b);
    const ende = (w) => { removeEventListener("keydown", taste, true); hg.remove(); b.remove(); fertig(w); };
    const taste = (ev) => { if (ev.key === "Escape") { ev.stopImmediatePropagation(); ev.preventDefault(); ende("zu"); } };
    addEventListener("keydown", taste, true);
    hg.addEventListener("pointerdown", (ev) => { ev.preventDefault(); ende("zu"); });
    b.addEventListener("click", (ev) => { const k = ev.target.closest("[data-m]"); if (k) ende(k.dataset.m); });
    try { b.querySelector('[data-m="messen"]').focus({ preventScroll: true }); } catch (f) { /* alt */ }
  });
}

/* ---------- Seite „Prüfmaße“ ---------- */
/** o: { aufnahme, projekt, von: "aufnahme"|"uebersicht", toast, onZurueck(), onFertig(a) } */
export function oeffneMasse(el, o) {
  const a = o.aufnahme;
  let liste = masseVon(a), marken = markenVon(a), offen = null;
  const vonAufnahme = o.von === "aufnahme";
  const seg = (m) => '<div class="pm-seg" role="radiogroup" aria-label="Werkzeug für ' + esc(m.text || "dieses Maß") + '">' +
    WERKZEUG.map(([k, t]) => '<button type="button" role="radio" data-w="' + k + '" aria-checked="' + (m.werkzeug === k) + '"' + (m.werkzeug === k ? ' class="on"' : "") + ">" + t + "</button>").join("") + "</div>";
  const zeile = (m, i) => {
    const bsp = BEISPIEL[a.art] || ["Maß 1", "Maß 2"];
    const kopf = m.frei
      ? '<label class="pm-nl"><span class="vh">Was wird gemessen?</span><input class="pm-name" type="text" maxlength="60" autocomplete="off" placeholder="Was? z. B. ' + esc(bsp[i] || "Maß " + (i + 1)) + '" value="' + esc(m.text) + '"></label>'
      : '<span class="zt"><b>' + esc(m.text) + "</b><i>" + esc(m.hilfe || "") + "</i></span>";
    return '<div class="pm" data-id="' + esc(m.id) + '">' + kopf +
      '<div class="pm-ein"><label class="pm-wert"><input type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="0,000" aria-label="' + esc((m.text || "Maß " + (i + 1)) + " in Metern") + '" value="' + esc(meterText(m.gemessen_m)) + '"><span>m</span></label>' + seg(m) + "</div>" +
      '<div class="pm-f" role="alert" hidden></div></div>';
  };
  function html() {
    const s = stand(a), g = marken.filter((z) => z.geklebt).length;
    return '<div class="ap" data-s="masse"><div class="ak"><div class="mitte"><button class="zur" type="button" data-m="zurueck">' + IC.zur + (vonAufnahme ? "Zurück zur Aufnahme" : "Übersicht") + "</button>" +
      "<h1>Prüfmaße</h1><div class=\"sub\">" + esc(a.name || "") + (o.projekt ? " · " + esc(o.projekt.name) : "") + "</div></div></div>" +
      '<div class="ain"><div class="mitte">' +
      '<div class="zl">Zielmarken</div><div class="liste"><div class="zeile ruhig"><span class="zt"><b>Vor den Fotos kleben</b><i>' +
      (a.art === "haus" ? "Je Seite zwei Marken, ca. 0,6 m neben der Ecke, auf Sockelhöhe." : a.art === "wand" ? "Zwei Marken an den Enden der Wand, ca. 0,6 m neben der Ecke, auf Sockelhöhe." : "Zwei Marken an den Enden eines Prüfmaßes.") +
      ' Drucken mit „Tatsächliche Größe / 100 %“, Kontrollstrich 100 mm nachmessen.</i></span></div>' +
      '<div class="mk-reihe" role="group" aria-label="Zielmarken geklebt">' + marken.map((z) => '<label class="mk"><input type="checkbox" data-mk="' + z.id + '"' + (z.geklebt ? " checked" : "") + "><span><b>" + z.id + "</b>" + (z.seite ? "<i>" + esc(z.seite) + "</i>" : "") + "</span></label>").join("") + "</div>" +
      '<div class="mk-fuss"><span class="mk-z">' + g + " von " + marken.length + ' geklebt</span><button class="knopf kl zw" type="button" data-m="drucken">' + IC.datei + "Zielmarken drucken</button></div></div>" +
      '<div class="zl">Prüfmaße · ' + s.da + " von mindestens " + s.noetig + "</div>" +
      '<div class="liste pm-liste">' + liste.map(zeile).join("") + "</div>" +
      (liste.some((m) => m.frei) ? '<button class="knopf kl zw pm-plus" type="button" data-m="plus">' + IC.plus + "Weiteres Maß</button>" : "") +
      '<p class="ahinw">In Metern mit Komma, z. B. 12,498. Mit den Prüfmaßen stellt StrongCAD den Maßstab der Fotos ein – ohne Prüfmaß wird er nur geschätzt.</p>' +
      "</div></div>" +
      '<div class="afuss"><div class="mitte">' + (vonAufnahme && !a.fertig ? '<button class="knopf" type="button" data-m="fertig">Aufmaß fertig</button>' : '<button class="knopf" type="button" data-m="zurueck">Zurück zur Übersicht</button>') + "</div></div></div>";
  }
  function zeichne() {
    const ain = el.querySelector(".ain"), y = ain ? ain.scrollTop : 0;
    el.innerHTML = html();
    const n = el.querySelector(".ain"); if (n) n.scrollTop = y;
  }
  const $z = (id) => el.querySelector('.pm[data-id="' + id + '"]');
  async function speichere() {
    schreibe(a, liste, marken);
    if (!(await Speicher.speichereAufnahme(a))) { o.toast("Prüfmaß ließ sich im Gerät nicht speichern: " + (Speicher.fehler() || "Speicher gesperrt"), 4200); return false; }
    return true;
  }
  function kopfZahl() {
    const s = stand(a), z = el.querySelectorAll(".zl")[1]; if (z) z.textContent = "Prüfmaße · " + s.da + " von mindestens " + s.noetig;
    const g = marken.filter((x) => x.geklebt).length, k = el.querySelector(".mk-z"); if (k) k.textContent = g + " von " + marken.length + " geklebt";
  }
  /* Wert übernehmen: falsche Eingabe → Meldung, nichts gespeichert */
  async function wertAus(inp) {
    const zl = inp.closest(".pm"), m = liste.find((x) => x.id === zl.dataset.id), f = zl.querySelector(".pm-f");
    const r = liesMeter(inp.value);
    if (!r.ok) { f.textContent = r.fehler; f.hidden = false; inp.setAttribute("aria-invalid", "true"); zl.classList.add("falsch"); return; }
    f.hidden = true; inp.removeAttribute("aria-invalid"); zl.classList.remove("falsch");
    inp.value = meterText(r.wert);
    if (r.wert === m.gemessen_m) return;
    m.gemessen_m = r.wert; m.zeit = r.wert == null ? null : new Date().toISOString();
    if (await speichere()) kopfZahl();
  }
  el.addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.matches(".pm-wert input")) wertAus(t);
    else if (t.matches(".pm-name")) { const m = liste.find((x) => x.id === t.closest(".pm").dataset.id); m.text = t.value.trim(); speichere(); }
    else if (t.matches("[data-mk]")) { const z = marken.find((x) => x.id === t.dataset.mk); z.geklebt = t.checked; speichere().then(kopfZahl); }
  });
  el.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.matches(".pm-wert input, .pm-name")) { ev.preventDefault(); ev.target.blur(); } });
  el.addEventListener("click", async (ev) => {
    const w = ev.target.closest("[data-w]");
    if (w && el.contains(w)) {
      const zl = w.closest(".pm"), m = liste.find((x) => x.id === zl.dataset.id);
      m.werkzeug = w.dataset.w;
      zl.querySelectorAll("[data-w]").forEach((k) => { const an = k === w; k.classList.toggle("on", an); k.setAttribute("aria-checked", String(an)); });
      speichere(); return;
    }
    const k = ev.target.closest("[data-m]"); if (!k || !el.contains(k)) return;
    switch (k.dataset.m) {
      case "zurueck": o.onZurueck(); return;
      case "drucken": druckeZielmarken(a); return;
      case "plus": {
        const n = liste.reduce((h, x) => Math.max(h, +String(x.id).replace(/\D/g, "") || 0), 0) + 1;
        liste.push({ id: "PM" + n, frei: true, text: "", gemessen_m: null, werkzeug: WERKZEUG_VORGABE, zeit: null });
        zeichne(); const z = $z("PM" + n); if (z) try { z.querySelector(".pm-name").focus(); } catch (f) { /* alt */ }
        return;
      }
      case "fertig": return fertigTipp();
    }
  });
  async function fertigTipp() {
    /* offene Eingabe zuerst übernehmen (Tipp auf „fertig“ ohne vorheriges Verlassen des Feldes) */
    const akt = document.activeElement; if (akt && el.contains(akt) && akt.matches(".pm-wert input")) await wertAus(akt);
    if (el.querySelector(".pm.falsch")) { o.toast("Ein Prüfmaß ist keine Zahl – bitte korrigieren oder leeren.", 3200); return; }
    if (stand(a).fehlen) {
      offen = hinweisVorFertig(el.querySelector(".ap") || el, a);
      const w = await offen; offen = null;
      if (w === "messen") { const leer = [...el.querySelectorAll(".pm-wert input")].find((i) => !i.value); if (leer) { try { leer.scrollIntoView({ block: "center" }); leer.focus(); } catch (f) { /* alt */ } } return; }
      if (w !== "trotzdem") return;
    }
    a.fertig = true; a.beendet = new Date().toISOString();
    if (!(await speichere())) { a.fertig = false; a.beendet = null; return; }
    o.onFertig(a);
  }
  schreibe(a, liste, marken);     /* Struktur sofort im Aufmaß (gespeichert erst mit der ersten Eingabe) */
  zeichne();
  return { stop() {}, esc: () => false, offen: () => !!offen };
}
