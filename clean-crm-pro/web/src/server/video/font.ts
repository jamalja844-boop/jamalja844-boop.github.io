import { inflateSync } from "node:zlib";
/** De ondertiteling heeft een gewoon TrueType-bestand nodig. Dit pakt het meegeleverde WOFF-lettertype uit. */
export function woffToTtf(b: Buffer): Buffer {
  if (b.toString("latin1", 0, 4) !== "wOFF") throw new Error("Geen WOFF-lettertype"); const n = b.readUInt16BE(12), p = Math.floor(Math.log2(n)), head = Buffer.alloc(12 + 16 * n); b.copy(head, 0, 4, 8); head.writeUInt16BE(n, 4); head.writeUInt16BE(16 * 2 ** p, 6); head.writeUInt16BE(p, 8); head.writeUInt16BE(n * 16 - 16 * 2 ** p, 10); let off = head.length; const parts: Buffer[] = [head];
  for (let i = 0; i < n; i++) { const o = 44 + i * 20, start = b.readUInt32BE(o + 4), comp = b.readUInt32BE(o + 8), len = b.readUInt32BE(o + 12); let d: Buffer = b.subarray(start, start + comp); if (comp < len) d = inflateSync(d); const h = 12 + 16 * i; b.copy(head, h, o, o + 4); head.writeUInt32BE(b.readUInt32BE(o + 16), h + 4); head.writeUInt32BE(off, h + 8); head.writeUInt32BE(len, h + 12); const pad = Buffer.alloc((4 - (d.length % 4)) % 4); parts.push(d, pad); off += d.length + pad.length; } return Buffer.concat(parts);
}
