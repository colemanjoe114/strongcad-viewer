/* StrongCAD Viewer – ZIP ohne Packen (Verfahren „stored“) mit CRC32, selbst geschrieben, kein Baustein (B3 Scheibe 10).
   Fotos sind schon JPEG – Packen bringt nichts. Die ZIP wird als Blob aus Teilen gebaut: die Foto-Blobs werden nicht
   kopiert, nur verwiesen – Speicherspitze ≈ ein Foto (zum Prüfsummen-Rechnen) statt der ganzen ZIP.
   Grenzen: höchstens 65 535 Einträge und 4 GB (kein ZIP64) – darüber bricht baueZip mit Meldung ab.
   Läuft im Browser und in Node (Blob, TextEncoder). */

const TAB = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

/** CRC32 (wie ZIP/PNG). Fortsetzen über mehrere Stücke: crc32(b, crc32(a)). */
export function crc32(u8, vorher = 0) {
  let c = (vorher ^ 0xffffffff) >>> 0;
  for (let i = 0; i < u8.length; i++) c = TAB[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const TEXT = new TextEncoder();
const GRENZE = 0xffffffff;

/* Zeit im DOS-Format (Ortszeit, 2-s-Raster) */
function dosZeit(d) {
  const j = Math.max(1980, d.getFullYear());
  return { zeit: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), datum: ((j - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

/** Bytes eines Eintrags (für die Prüfsumme) */
async function bytesVon(daten) {
  if (daten instanceof Uint8Array) return daten;
  if (typeof daten === "string") return TEXT.encode(daten);
  return new Uint8Array(await daten.arrayBuffer());
}

/**
 * ZIP bauen.
 * eintraege: [{ name, daten: Blob|Uint8Array|string, crc?: number, groesse?: number, zeit?: Date }]
 *   – crc + groesse mitgeben, wenn schon gerechnet (dann wird der Blob nicht noch einmal gelesen).
 * o.onFortschritt(i, n) – nach jedem Eintrag.
 * Rückgabe { blob, groesse, eintraege: [{ name, crc, groesse, versatz }] }
 */
export async function baueZip(eintraege, o = {}) {
  if (eintraege.length > 0xffff) throw new Error("Zu viele Dateien für eine ZIP (höchstens 65 535).");
  const teile = [], zentral = [], liste = [];
  let versatz = 0;
  const namen = new Set();
  for (let i = 0; i < eintraege.length; i++) {
    const e = eintraege[i];
    if (namen.has(e.name)) throw new Error("Doppelter Name in der ZIP: " + e.name);
    namen.add(e.name);
    let crc = e.crc, groesse = e.groesse, daten = e.daten;
    if (crc == null || groesse == null) {
      const b = await bytesVon(daten);
      crc = crc32(b); groesse = b.length;
      if (typeof daten === "string") daten = b;
    } else if (typeof daten === "string") daten = TEXT.encode(daten);
    const name = TEXT.encode(e.name), { zeit, datum } = dosZeit(e.zeit || new Date());
    if (versatz + 30 + name.length + groesse > GRENZE) throw new Error("ZIP würde größer als 4 GB – bitte in Teilen sichern.");
    const k = new DataView(new ArrayBuffer(30));
    k.setUint32(0, 0x04034b50, true); k.setUint16(4, 20, true); k.setUint16(6, 0x0800, true); k.setUint16(8, 0, true);
    k.setUint16(10, zeit, true); k.setUint16(12, datum, true); k.setUint32(14, crc, true); k.setUint32(18, groesse, true); k.setUint32(22, groesse, true);
    k.setUint16(26, name.length, true); k.setUint16(28, 0, true);
    teile.push(k.buffer, name, daten);
    const z = new DataView(new ArrayBuffer(46));
    z.setUint32(0, 0x02014b50, true); z.setUint16(4, 20, true); z.setUint16(6, 20, true); z.setUint16(8, 0x0800, true); z.setUint16(10, 0, true);
    z.setUint16(12, zeit, true); z.setUint16(14, datum, true); z.setUint32(16, crc, true); z.setUint32(20, groesse, true); z.setUint32(24, groesse, true);
    z.setUint16(28, name.length, true); z.setUint16(30, 0, true); z.setUint16(32, 0, true); z.setUint16(34, 0, true); z.setUint16(36, 0, true);
    z.setUint32(38, 0, true); z.setUint32(42, versatz, true);
    zentral.push(z.buffer, name);
    liste.push({ name: e.name, crc, groesse, versatz });
    versatz += 30 + name.length + groesse;
    if (o.onFortschritt) o.onFortschritt(i + 1, eintraege.length);
  }
  const zLaenge = zentral.reduce((s, x) => s + (x.byteLength != null ? x.byteLength : x.length), 0);
  if (versatz + zLaenge + 22 > GRENZE) throw new Error("ZIP würde größer als 4 GB – bitte in Teilen sichern.");
  const ende = new DataView(new ArrayBuffer(22));
  ende.setUint32(0, 0x06054b50, true); ende.setUint16(4, 0, true); ende.setUint16(6, 0, true);
  ende.setUint16(8, eintraege.length, true); ende.setUint16(10, eintraege.length, true);
  ende.setUint32(12, zLaenge, true); ende.setUint32(16, versatz, true); ende.setUint16(20, 0, true);
  const blob = new Blob([...teile, ...zentral, ende.buffer], { type: "application/zip" });
  return { blob, groesse: blob.size, eintraege: liste };
}
