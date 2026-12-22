// Intrinsic size of a local image (PNG, GIF, JPEG, WebP, SVG), so the built page can reserve its space.
import fs from 'node:fs';

export function imageSize(file) {
  let b;
  try { b = fs.readFileSync(file); } catch { return null; }
  const size = (width, height) => (width > 0 && height > 0 ? { width: Math.round(width), height: Math.round(height) } : null);
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return size(b.readUInt32BE(16), b.readUInt32BE(20));
  if (b.length > 10 && b.toString('latin1', 0, 3) === 'GIF') return size(b.readUInt16LE(6), b.readUInt16LE(8));
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let turned = false;
    for (let p = 2; p + 9 < b.length && b[p] === 0xff;) {
      const marker = b[p + 1], len = b.readUInt16BE(p + 2);
      // EXIF orientation 5-8: the browser shows the picture turned by 90 degrees
      if (marker === 0xe1 && b.toString('latin1', p + 4, p + 8) === 'Exif') {
        const t = p + 10, le = b.toString('latin1', t, t + 2) === 'II';
        const u16 = (o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
        const u32 = (o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
        const ifd = t + u32(t + 4);
        for (let i = 0; ifd + 2 <= b.length && i < u16(ifd); i++) if (u16(ifd + 2 + i * 12) === 0x0112) turned = u16(ifd + 10 + i * 12) >= 5;
      }
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        const h = b.readUInt16BE(p + 5), w = b.readUInt16BE(p + 7);
        return turned ? size(h, w) : size(w, h);
      }
      p += 2 + len;
    }
    return null;
  }
  if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const kind = b.toString('latin1', 12, 16);
    if (kind === 'VP8X') return size(b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1);
    if (kind === 'VP8 ') return size(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
    if (kind === 'VP8L') { const v = b.readUInt32LE(21); return size((v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1); }
    return null;
  }
  const tag = /<svg\b[^>]*>/i.exec(b.toString('utf8', 0, 4000))?.[0];
  if (!tag) return null;
  const attr = (n) => new RegExp(`\\s${n}\\s*=\\s*["']\\s*([\\d.]+)(px)?\\s*["']`, 'i').exec(tag)?.[1];
  if (attr('width') && attr('height')) return size(Number(attr('width')), Number(attr('height')));
  const box = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
  return box ? size(Number(box[1]), Number(box[2])) : null;
}
