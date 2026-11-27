import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZE = 512;
const OUTPUT_PATH = path.resolve(process.cwd(), 'electron-resources', 'icon.png');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const crc = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crc, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  }
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function roundedRectSdf(px, py, cx, cy, halfW, halfH, r) {
  const qx = Math.abs(px - cx) - (halfW - r);
  const qy = Math.abs(py - cy) - (halfH - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function blendPixel(buf, idx, r, g, b, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  if (a <= 0) return;
  const inv = 1 - a;
  buf[idx] = Math.round(r * a + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * a + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * a + buf[idx + 2] * inv);
  buf[idx + 3] = Math.min(255, Math.round(255 * (a + (buf[idx + 3] / 255) * inv)));
}

function generatePng() {
  const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));

  for (let y = 0; y < SIZE; y++) {
    const rowStart = y * (SIZE * 4 + 1);
    raw[rowStart] = 0; // filter none

    for (let x = 0; x < SIZE; x++) {
      const idx = rowStart + 1 + x * 4;
      const bgSdf = roundedRectSdf(x, y, 256, 256, 256, 256, 108);
      if (bgSdf > 1) continue;

      const bgAlpha = Math.max(0, Math.min(1, 0.5 - bgSdf));
      // Deep slate background (#0F172A)
      raw[idx] = 15;
      raw[idx + 1] = 23;
      raw[idx + 2] = 42;
      raw[idx + 3] = Math.round(bgAlpha * 255);

      // Subtle inner precision frame (#334155)
      const frameSdf = Math.abs(roundedRectSdf(x, y, 256, 256, 220, 220, 82)) - 3;
      if (frameSdf < 1) {
        blendPixel(raw, idx, 51, 65, 85, Math.max(0, Math.min(1, 0.5 - frameSdf)));
      }

      // Crosshair ticks (#475569)
      const dTicks = Math.min(
        distToSegment(x, y, 256, 68, 256, 118),
        distToSegment(x, y, 256, 394, 256, 444),
        distToSegment(x, y, 68, 256, 118, 256),
        distToSegment(x, y, 394, 256, 444, 256)
      );
      if (dTicks < 4.5) {
        blendPixel(raw, idx, 71, 85, 105, Math.max(0, Math.min(1, 3.5 - dTicks)));
      }

      // Bold geometric V laser path (#F8FAFC)
      const dV = Math.min(
        distToSegment(x, y, 142, 148, 256, 372),
        distToSegment(x, y, 256, 372, 370, 148)
      );
      if (dV < 18.5) {
        blendPixel(raw, idx, 248, 250, 252, Math.max(0, Math.min(1, 17.5 - dV)));
      }

      // Blue endpoint nodes (#38BDF8)
      const dNodeTop = Math.min(
        Math.hypot(x - 142, y - 148),
        Math.hypot(x - 370, y - 148)
      );
      if (dNodeTop < 15.5) {
        blendPixel(raw, idx, 56, 189, 248, Math.max(0, Math.min(1, 14.5 - dNodeTop)));
      }

      // Red laser-cut focal vertex (#EF4444)
      const dApex = Math.hypot(x - 256, y - 372);
      if (dApex < 23.5) {
        blendPixel(raw, idx, 239, 68, 68, Math.max(0, Math.min(1, 22.5 - dApex)));
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, png);
  console.log(`Generated ${OUTPUT_PATH} (${png.length} bytes)`);
}

generatePng();
