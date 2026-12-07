/* StrongCAD Viewer – Zielmarken-Blätter (B3 Scheibe 9), Inhalt wie Entwurf B+ (zielmarken.html aus 1181).
   Eigene Datei statt eingebettetem Skript: die Sicherheitsregel des Servers erlaubt nur Skripte aus Dateien.
   ?m=M5,M6 druckt nur diese Marken (Wand); ohne Angabe alle 8. */
"use strict";
(function () {
  /* Lage: je Seite zwei Marken, ca. 0,6 m neben der Ecke auf Sockelhöhe (Unterkante ca. 0,4 m über Gelände) */
  const M = [
    ["M1", "Nordseite", "westliche Ecke"], ["M2", "Nordseite", "östliche Ecke"],
    ["M3", "Ostseite", "nördliche Ecke"], ["M4", "Ostseite", "südliche Ecke"],
    ["M5", "Südseite", "westliche Ecke"], ["M6", "Südseite", "östliche Ecke"],
    ["M7", "Westseite", "nördliche Ecke"], ["M8", "Westseite", "südliche Ecke"]];
  const PM = { M1: "M1 → M2", M2: "M1 → M2", M3: "M3 → M4", M4: "M3 → M4", M5: "M5 → M6", M6: "M5 → M6", M7: "M7 → M8", M8: "M7 → M8" };
  /* Kennring: je Marke ein anderes Muster aus 8 Feldern, damit die Nummer auch auf dem Foto lesbar bleibt (Bit k = Feld k schwarz) */
  function ziel(i) {
    let s = '<svg viewBox="0 0 160 160" xmlns="http://www.w3.org/2000/svg">';
    s += '<rect x="0" y="0" width="160" height="160" fill="#fff"/>';
    /* Kennring außen (Radius 66–78 mm), 8 Felder à 45°, Feld 0 immer schwarz = Lesebeginn */
    const code = [1, 0, 0, 0, 0, 0, 0, 0].map((b, k) => (k === 0 ? 1 : ((i + 1) >> (k - 1)) & 1));
    for (let k = 0; k < 8; k++) {
      if (!code[k]) continue;
      const a0 = (k * 45 - 90 + 2) * Math.PI / 180, a1 = ((k + 1) * 45 - 90 - 2) * Math.PI / 180, r0 = 66, r1 = 78;
      const P = (r, a) => (80 + r * Math.cos(a)).toFixed(3) + " " + (80 + r * Math.sin(a)).toFixed(3);
      s += '<path d="M' + P(r0, a0) + " L" + P(r1, a0) + " A" + r1 + " " + r1 + " 0 0 1 " + P(r1, a1) + " L" + P(r0, a1) + " A" + r0 + " " + r0 + " 0 0 0 " + P(r0, a0) + 'Z" fill="#000"/>';
    }
    /* Schachbrett-Kreuz innen: 4 Viertel im Kreis r=60, oben links und unten rechts schwarz */
    s += '<circle cx="80" cy="80" r="60" fill="#fff" stroke="#000" stroke-width=".6"/>';
    s += '<path d="M80 80 L80 20 A60 60 0 0 0 20 80 Z" fill="#000"/><path d="M80 80 L80 140 A60 60 0 0 0 140 80 Z" fill="#000"/>';
    /* feines Kreuz zum Anhalten des Meterstabs */
    s += '<path d="M80 6V20M80 140V154M6 80H20M140 80H154" stroke="#000" stroke-width=".5"/>';
    s += '<circle cx="80" cy="80" r="1.2" fill="none" stroke="#e00" stroke-width=".4"/>';
    return s + "</svg>";
  }
  /* Kontrollstrich 100 mm: Endmarken 0,4 mm breit, außen bündig bei 0 und 100 mm */
  function strich() {
    let s = '<svg viewBox="0 0 100 12" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="4" width="100" height="1.2" fill="#000"/>';
    for (let x = 0; x <= 100; x += 1) {
      const h = x % 10 === 0 ? 6 : x % 5 === 0 ? 4 : 2.2;
      s += '<rect x="' + (x === 100 ? 99.8 : x).toFixed(1) + '" y="5.2" width=".2" height="' + h + '" fill="#000"/>';
    }
    return s + '<rect x="0" y="0" width=".4" height="12" fill="#000"/><rect x="99.6" y="0" width=".4" height="12" fill="#000"/></svg>';
  }
  let wahl = M;
  try {
    const q = new URLSearchParams(location.search).get("m");
    if (q) { const ids = q.split(",").map((x) => x.trim().toUpperCase()); const w = M.filter((m) => ids.includes(m[0])); if (w.length) wahl = w; }
  } catch (f) { /* alle */ }
  const n = wahl.length;
  document.getElementById("anzahl").textContent = n === 1 ? "1 Seite A4" : n + " Seiten A4";
  document.getElementById("blaetter").innerHTML = wahl.map(([nr, seite, ecke], j) => {
    const i = M.findIndex((m) => m[0] === nr);
    return '<section class="blatt">' +
      '<div class="oben"><div class="nr">' + nr + '</div><div class="wo"><b>' + seite + "</b><br>" + ecke + ", ca. 0,6 m daneben<br>Sockelhöhe · Prüfmaß " + PM[nr] + "</div></div>" +
      '<div class="ziel">' + ziel(i) + "</div>" +
      '<div class="strich">' + strich() + "<div>Kontrollstrich 100 mm – mit dem Meterstab nachmessen</div></div>" +
      '<div class="anl"><ol>' +
      "<li><b>Kleben:</b> " + seite + ", ca. 0,6 m neben der " + ecke.replace(" Ecke", "n Ecke") + ", Sockelhöhe – flach, Kreuzmitte frei.</li>" +
      "<li><b>Druck prüfen:</b> Kontrollstrich muss 100 mm (± 1 mm) messen, sonst mit 100 % neu drucken.</li>" +
      "<li><b>Prüfmaß " + PM[nr] + ":</b> Kreuzmitte zu Kreuzmitte messen und in der App eintragen.</li>" +
      "</ol></div>" +
      '<div class="fuss"><span>Foto-Aufmaß · Zielmarke ' + nr + " · Kennring " + (i + 1) + "</span><span>Blatt " + (j + 1) + " von " + n + "</span></div></section>";
  }).join("");
  document.getElementById("drucken").addEventListener("click", () => window.print());
  document.getElementById("zurueck").addEventListener("click", () => {
    /* eigenes Fenster schließen; ging es in derselben Ansicht auf, zurück zur App */
    if (window.opener) { try { window.close(); } catch (f) { /* weiter */ } }
    setTimeout(() => { if (history.length > 1) history.back(); else location.href = "./"; }, 150);
  });
})();
