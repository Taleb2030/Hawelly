// يولّد أيقونات PWA من نفس شكل favicon.svg (سهمان ⇄ على خلفية خضراء) بدون أي مكتبة.
// الاستخدام: npm run icons
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

const TEAL = [15, 118, 110];
const WHITE = [255, 255, 255];

// نفس favicon.svg (مربع 64): "M18 26h22l-6-6 M46 38H24l6 6"
const SEGMENTS = [
  [18, 26, 40, 26], [40, 26, 34, 20],
  [46, 38, 24, 38], [24, 38, 30, 44],
].map((s) => s.map((v) => v / 64));
const STROKE = 5 / 64;

function distToSegment(px, py, [x1, y1, x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function inRoundedRect(x, y, r) {
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return Math.hypot(x - cx, y - cy) <= r;
}

/**
 * kind: 'rounded' (زوايا شفافة) | 'full' (مربع كامل) | 'badge' (أبيض على شفاف، لشارة الإشعارات)
 * scale: حجم السهمين داخل الأيقونة (الأيقونة القابلة للقص تحتاج هامش أمان)
 */
function render(size, { kind, scale = 1 }) {
  const SS = 4; // supersampling
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bg = 0, fg = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) / size;
          const v = (y + (sy + 0.5) / SS) / size;
          const inBg = kind === 'full' || (kind === 'rounded' && inRoundedRect(u, v, 14 / 64));
          // السهمان حول المركز بمقياس scale
          const au = 0.5 + (u - 0.5) / scale, av = 0.5 + (v - 0.5) / scale;
          const inFg = SEGMENTS.some((s) => distToSegment(au, av, s) <= STROKE / 2);
          if (inFg) fg++; else if (inBg) bg++;
        }
      }
      const n = SS * SS, i = (y * size + x) * 4;
      const a = (fg + (kind === 'badge' ? 0 : bg)) / n;
      if (a === 0) continue;
      const mix = (c) => Math.round((fg * WHITE[c] + (kind === 'badge' ? 0 : bg) * TEAL[c]) / (fg + (kind === 'badge' ? 0 : bg)));
      px[i] = mix(0); px[i + 1] = mix(1); px[i + 2] = mix(2); px[i + 3] = Math.round(a * 255);
    }
  }
  return encodePng(size, size, px);
}

// ── PNG encoder (RGBA, بدون فلترة) ──
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const files = {
  'icon-192.png': render(192, { kind: 'rounded', scale: 1.15 }),
  'icon-512.png': render(512, { kind: 'rounded', scale: 1.15 }),
  'icon-maskable-512.png': render(512, { kind: 'full', scale: 0.95 }),
  'apple-touch-icon.png': render(180, { kind: 'full', scale: 1.1 }),
  'badge-72.png': render(72, { kind: 'badge', scale: 1.5 }),
};
for (const [name, buf] of Object.entries(files)) {
  fs.writeFileSync(path.join(outDir, name), buf);
  console.log(name, buf.length, 'bytes');
}
