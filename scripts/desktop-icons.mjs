// Writes the desktop shell's placeholder icons (RGBA PNG): a rounded square with an "M".
// Run: node scripts/desktop-icons.mjs
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};

function icon(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const r = size * 0.22;
  const inside = (x, y) => {
    const cx = Math.min(Math.max(x, r), size - r);
    const cy = Math.min(Math.max(y, r), size - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  // "M": two posts and a V between them, in unit coordinates.
  const stroke = 0.12;
  const onM = (u, v) => {
    if (v < 0.25 || v > 0.75 || u < 0.2 || u > 0.8) return false;
    if (u < 0.2 + stroke || u > 0.8 - stroke) return true;
    const t = (v - 0.25) / 0.5;
    const left = 0.2 + 0.3 * t;
    const right = 0.8 - 0.3 * t;
    return (Math.abs(u - left) < stroke / 1.4 || Math.abs(u - right) < stroke / 1.4) && t < 1;
  };
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const p = row + 1 + x * 4;
      if (!inside(x + 0.5, y + 0.5)) continue;
      const m = onM((x + 0.5) / size, (y + 0.5) / size);
      raw[p] = m ? 0xff : 0x4f;
      raw[p + 1] = m ? 0xff : 0x46;
      raw[p + 2] = m ? 0xff : 0xe5;
      raw[p + 3] = 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const dir = new URL('../apps/ui/src-tauri/icons/', import.meta.url);
for (const [name, size] of [
  ['32x32.png', 32],
  ['128x128.png', 128],
  ['icon.png', 512],
]) {
  writeFileSync(new URL(name, dir), icon(size));
}
console.log('icons written');
