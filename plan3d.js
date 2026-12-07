/* StrongCAD Viewer – großer Plan als 3D-Haus (B3 Scheibe 8, Spec 1.6). Nutzt die Bühne (buehne.js) mit der Haus-Datei
   des Projekts; Standpunkte als flache Scheiben auf dem Boden (Gelände unter dem Punkt per Strahl von oben gesucht),
   gesperrte als rotes ✕, Ziel mit grünem Ring. Punkt antippen = Ziel setzen (o.onTipp).
   Lage Plan → Haus: Plan-Koordinaten (x Ost, y Süd) beginnen an der Ecke des Umrisses; die Haus-Datei misst den Umriss als
   Hülle (EG, bei großem EG die OG-Hülle) und speichert deren Ecke als umrissBezug (app.js) → Welt x = Bezug.x + x,
   Welt z = Bezug.z + y (glTF z = Süden). Ältere Häuser ohne Bezug: Ecke des EG-Hüllmaßes. Bei einem Umriss aus dem
   Projektpaket gilt dieselbe Ecke als Bezug – ANNAHME, bis das Projektpaket die Lage mitbringt. */
import * as THREE from "three";
import { erzeugeBuehne } from "./buehne.js";

const FARBE = { offen: 0xffffff, ok: 0x2f7d4f, ziel: 0xffffff, ring: 0x8fc0a3, rand: 0x1c1f1b, x: 0xe0402e };

/**
 * host = leeres Element mit Größe. o = { puffer (ArrayBuffer der .glb), punkte, umriss ([[x,y]…] oder null), ziel (id),
 * onTipp(id), mobil }. Gibt ein Versprechen auf { setze(punkte, zielId), stop(), groesse(), _pruef() } zurück.
 */
export async function oeffnePlan3d(host, o) {
  const B = erzeugeBuehne(host, { mobil: o.mobil !== false, schatten: 1024 });
  const mass = () => B.groesse(host.clientWidth, host.clientHeight);
  mass();
  let ro = null; try { ro = new ResizeObserver(mass); ro.observe(host); } catch (f) { /* ohne */ }
  let aus = false;
  const stop = () => { if (aus) return; aus = true; if (ro) ro.disconnect(); B.entsorge(); };
  try { await B.lade(o.puffer); } catch (f) { stop(); throw f; }
  if (aus) return { setze() {}, stop, groesse() {}, _pruef: () => null };

  /* Bezug: Umriss aus dieser Haus-Datei → gespeicherte Ecke der gemessenen Hülle (o.bezug, app.js; ältere Häuser: Ecke des
     EG-Hüllmaßes) ↔ kleinste Ecke des Umrisses. Anderer Umriss (Projektpaket, Hand-Rechteck): Mitte des Umrisses auf die Mitte
     der Haus-Hülle (gleiche Regel wie app.js: OG-Hülle, wenn das EG viel größer ist) – ANNAHME, im Blatt als „Lage geschätzt“. */
  const box = B.eg && !B.eg.box.isEmpty() ? B.eg.box : B.hausBox;
  const fl = (x) => (x.max.x - x.min.x) * (x.max.z - x.min.z), og = B.ebenen.find((e) => !e.eltern && /^(OG|Obergeschoss)$/i.test(e.name) && !e.box.isEmpty());
  const huelle = og && fl(box) > 1.5 * fl(og.box) ? og.box : box;
  const U = o.umriss && o.umriss.length ? o.umriss : [[0, 0]];
  const u0 = [Math.min(...U.map((p) => p[0])), Math.min(...U.map((p) => p[1]))], u1 = [Math.max(...U.map((p) => p[0])), Math.max(...U.map((p) => p[1]))];
  const ausDatei = o.umrissQuelle === "haus-datei";
  const bz = ausDatei ? (Array.isArray(o.bezug) && o.bezug.length === 2 ? o.bezug : [box.min.x, box.min.z])
    : [(huelle.min.x + huelle.max.x) / 2 - (u1[0] - u0[0]) / 2, (huelle.min.z + huelle.max.z) / 2 - (u1[1] - u0[1]) / 2];
  const welt = (x, y) => [bz[0] + x - u0[0], bz[1] + y - u0[1]];
  const geschaetzt = !ausDatei;
  const egBoden = B.eg ? B.eg.hoehe + B.eg.fussboden : box.min.y;

  /* Boden unter einem Punkt: oberste nach oben zeigende Fläche, die nicht höher als knapp über dem EG-Fußboden liegt
     (Dach, Baumkronen, Möbel bleiben außen vor). Ohne Treffer: 0,3 m unter dem EG-Fußboden (ANNAHME Gelände). */
  const ray = new THREE.Raycaster(), nW = new THREE.Vector3(), mN = new THREE.Matrix3();
  function boden(wx, wz) {
    ray.set(new THREE.Vector3(wx, B.hausBox.max.y + 20, wz), new THREE.Vector3(0, -1, 0));
    ray.firstHitOnly = false;
    const T = ray.intersectObjects(B.netze.filter((n) => n.userData.ebene && n.userData.ebene.knoten.visible), false);
    for (const t of T) {
      if (t.point.y > egBoden + 0.35 || !t.face) continue;
      nW.copy(t.face.normal).applyMatrix3(mN.getNormalMatrix(t.object.matrixWorld)).normalize();
      if (Math.abs(nW.y) < 0.75) continue;
      return { y: t.point.y, treffer: true, netz: t.object.name || "" };
    }
    return { y: egBoden - 0.3, treffer: false, netz: "" };
  }

  /* Größe der Scheiben nach Hausgröße */
  const R = B.hausKugel.radius, rr = Math.min(0.7, Math.max(0.32, R * 0.028));
  const gr = new THREE.Group(); gr.name = "Standpunkte"; B.szene.add(gr);
  const scheibe = new THREE.CylinderGeometry(rr, rr, 0.05, 28), rand = new THREE.CylinderGeometry(rr * 1.22, rr * 1.22, 0.03, 28);
  const ring = new THREE.TorusGeometry(rr * 2.1, rr * 0.22, 8, 40), balken = new THREE.BoxGeometry(rr * 2.6, 0.06, rr * 0.45);
  const mat = (c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  const M = { offen: mat(FARBE.offen), ok: mat(FARBE.ok), rand: mat(FARBE.rand), ring: mat(FARBE.ring), x: mat(FARBE.x) };
  const marken = new Map();   /* id → { pos: Vector3, obj } */

  function setze(punkte, zielId) {
    for (const c of [...gr.children]) gr.remove(c);
    marken.clear();
    for (const q of punkte) {
      const [wx, wz] = welt(q.x, q.y), b = boden(wx, wz), y = b.y + 0.03, obj = new THREE.Group();
      obj.position.set(wx, y, wz);
      if (!q.frei) {
        for (const w of [Math.PI / 4, -Math.PI / 4]) { const m = new THREE.Mesh(balken, M.x); m.rotation.y = w; obj.add(m); }
      } else {
        const r = new THREE.Mesh(rand, M.rand); r.position.y = -0.005; obj.add(r);
        obj.add(new THREE.Mesh(scheibe, q.status === "erledigt" ? M.ok : M.offen));
        if (q.id === zielId) { const t = new THREE.Mesh(ring, M.ring); t.rotation.x = Math.PI / 2; t.position.y = 0.02; obj.add(t); obj.scale.setScalar(1.25); }
      }
      gr.add(obj);
      marken.set(q.id, { pos: obj.position.clone(), obj, boden: b, frei: q.frei });
    }
    B.neuZeichnen();
  }
  setze(o.punkte, o.ziel);

  /* Blick schräg von Südosten oben auf Haus und Ring (alle Standpunkte im Bild) */
  function blick() {
    const pts = [...marken.values()].map((m) => m.pos);
    const c = new THREE.Vector3(); for (const p of pts) c.add(p); c.divideScalar(Math.max(1, pts.length));
    c.y = Math.max(egBoden, 0) + 1;
    let r = 4; for (const p of pts) r = Math.max(r, Math.hypot(p.x - c.x, p.z - c.z) + rr * 3);
    const v = THREE.MathUtils.degToRad(B.kamera.fov) / 2, h = Math.atan(Math.tan(v) * B.kamera.aspect), d = r / Math.sin(Math.min(v, h)) * 0.98;
    B.kamera.position.copy(c).add(new THREE.Vector3(0.42, 1.05, 0.62).normalize().multiplyScalar(d));
    B.steuer.target.copy(c); B.steuer.update(); B.neuZeichnen();
  }
  blick();
  const groesse = () => { mass(); blick(); };

  /* Antippen: nächste Marke auf dem Bild (Tippfläche 28 px), nur ohne Ziehen */
  const el = B.renderer.domElement;
  let unten = null;
  el.addEventListener("pointerdown", (ev) => { unten = [ev.clientX, ev.clientY]; });
  el.addEventListener("pointerup", (ev) => {
    if (!unten || Math.hypot(ev.clientX - unten[0], ev.clientY - unten[1]) > 8) { unten = null; return; }
    unten = null;
    const rb = el.getBoundingClientRect(), x = ev.clientX - rb.left, y = ev.clientY - rb.top;
    let best = null;
    for (const [id, m] of marken) { const p = B.aufBild(m.pos); if (!p) continue; const d = Math.hypot(p.x - x, p.y - y); if (d < 28 && (!best || d < best.d)) best = { d, id }; }
    if (best && o.onTipp) o.onTipp(best.id);
  });

  /* für den Prüfstand: Lage jeder Marke (Bild, Welt, Boden) und ob sie in einem Gebäude liegt (Strahl nach oben trifft
     innerhalb von 4 m ein Bauteil, das nicht zum Garten gehört – Decke, Dach, Wand) */
  function _pruef() {
    const eg = box, L = [], hoch = new THREE.Raycaster();
    for (const [id, m] of marken) {
      const p = B.aufBild(m.pos);
      hoch.set(m.pos.clone().setY(m.pos.y + 0.1), new THREE.Vector3(0, 1, 0)); hoch.far = 4; hoch.firstHitOnly = false;
      const t = hoch.intersectObjects(B.netze.filter((n) => n.userData.ebene && n.userData.ebene.knoten.visible && !/garten/i.test(n.userData.ebene.name)), false)[0];
      L.push({ id, frei: m.frei, bild: p && [Math.round(p.x), Math.round(p.y)], y: +m.pos.y.toFixed(3), boden: +m.boden.y.toFixed(3), treffer: m.boden.treffer, netz: m.boden.netz,
        imHaus: !!t, darueber: t ? (t.object.userData.ebene.name + " " + (t.object.name || "")) : "" });
    }
    const r1 = (b) => (b.isEmpty() ? null : [b.min.x, b.min.z, b.max.x, b.max.z].map((v) => +v.toFixed(1)));
    return { egBoden, box: r1(eg), hausBox: r1(B.hausBox), ebenen: B.ebenen.map((e) => [e.name, r1(e.box)]), marken: L, breite: el.clientWidth, hoehe: el.clientHeight };
  }
  return { setze, stop, groesse, _pruef, geschaetzt };
}
