// BlueSense Home — basit PWA ikonları üretir (bağımlılıksız, saf Node).
// Koyu lacivert zemin + ortada açık mavi "sensör" noktası.
// Çalıştır: node scripts/gen-icons.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

const BG = [11, 18, 32]; // #0b1220
const DOT = [59, 130, 246]; // #3b82f6

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function pngSolidWithDot(size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: truecolor RGB

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.28;
  const r2 = r * r;

  const stride = size * 3 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const inside = dx * dx + dy * dy <= r2;
      const [rr, gg, bb] = inside ? DOT : BG;
      const o = y * stride + 1 + x * 3;
      raw[o] = rr;
      raw[o + 1] = gg;
      raw[o + 2] = bb;
    }
  }

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync(new URL("../public/", import.meta.url), { recursive: true });
const out = (name, size) => {
  const p = new URL(`../public/${name}`, import.meta.url);
  writeFileSync(p, pngSolidWithDot(size));
  console.log("yazıldı:", name, `(${size}x${size})`);
};

out("icon-192.png", 192);
out("icon-512.png", 512);
out("apple-touch-icon.png", 180);
