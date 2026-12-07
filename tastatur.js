/* StrongCAD Viewer – Bildschirmtastatur (iPhone/iPad). Die App ist fest auf den Bildschirm gelegt (html/body ohne Rollen).
   Öffnet sich die Tastatur, schiebt iOS das ganze Fenster nach oben, um das Feld zu zeigen – und setzt es nicht immer zurück
   (iPhone-Probe 04.12.: „nach einem Vorschlag springt die Seite nach unten“). Deshalb:
   - Höhe der App = sichtbare Höhe (visualViewport): Tastatur offen → App kleiner, nur der innere Bereich (.ain) rollt;
   - das Fenster selbst bleibt immer oben (window.scrollTo(0, 0), sobald es verschoben ist);
   - das aktive Feld wird im inneren Bereich sichtbar gehalten (scrollIntoView „nearest“ – der innere Bereich springt nicht). */

const feld = (e) => !!e && e.nodeType === 1 && (e.tagName === "INPUT" || e.tagName === "TEXTAREA" || e.isContentEditable);

/** an das App-Element hängen; gibt eine Funktion zum Lösen zurück */
export function tastaturHalten(app) {
  const vv = window.visualViewport || null;
  let takt = 0;
  function oben() { if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0); }
  function hoehe() {
    const h = vv ? vv.height : window.innerHeight;
    /* nur kleiner machen, wenn die sichtbare Höhe wirklich kleiner ist als das Fenster (Tastatur) */
    if (h > 0 && h < window.innerHeight - 1) { app.style.height = Math.round(h) + "px"; app.style.bottom = "auto"; }
    else { app.style.height = ""; app.style.bottom = ""; }
  }
  function zeige() {
    const a = document.activeElement;
    if (!feld(a) || !app.contains(a)) return;
    try { a.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (f) { /* alt */ }
    oben();     /* scrollIntoView darf nur den inneren Bereich bewegen, nicht das Fenster */
  }
  function richte() { hoehe(); oben(); }
  /* nach der Tastatur-Bewegung (≈ 250 ms) nochmal – iOS meldet die Endhöhe erst danach */
  function spaeter(mitFeld) {
    clearTimeout(takt);
    richte(); if (mitFeld) zeige();
    takt = setTimeout(() => { richte(); if (mitFeld) zeige(); }, 320);
  }
  const ein = (ev) => { if (feld(ev.target)) spaeter(true); };
  const aus = (ev) => { if (feld(ev.target)) spaeter(false); };
  const vvNeu = () => { richte(); zeige(); };
  const fensterRollt = () => oben();
  document.addEventListener("focusin", ein);
  document.addEventListener("focusout", aus);
  window.addEventListener("scroll", fensterRollt, { passive: true });
  window.addEventListener("resize", richte);
  if (vv) { vv.addEventListener("resize", vvNeu); vv.addEventListener("scroll", fensterRollt); }
  richte();
  return () => {
    clearTimeout(takt);
    document.removeEventListener("focusin", ein); document.removeEventListener("focusout", aus);
    window.removeEventListener("scroll", fensterRollt); window.removeEventListener("resize", richte);
    if (vv) { vv.removeEventListener("resize", vvNeu); vv.removeEventListener("scroll", fensterRollt); }
  };
}
