// Check container bounds and dimensions before an embedded portrait reaches
// the browser decoder. Decoding the pixels is a separate asynchronous step.
const pixelLimit = 40000000;
const fits = (width, height) => width > 0 && height > 0 && width * height <= pixelLimit;
const word = (bytes, pos) => bytes.charCodeAt(pos) * 256 + bytes.charCodeAt(pos + 1);
const big32 = (bytes, pos) => word(bytes, pos) * 65536 + word(bytes, pos + 2);
const little24 = (bytes, pos) => bytes.charCodeAt(pos) + bytes.charCodeAt(pos + 1) * 256 + bytes.charCodeAt(pos + 2) * 65536;
const little32 = (bytes, pos) => little24(bytes, pos) + bytes.charCodeAt(pos + 3) * 16777216;

function validPng(bytes) {
  if (!bytes.startsWith('\x89PNG\r\n\x1a\n') || big32(bytes, 8) !== 13 || bytes.slice(12, 16) !== 'IHDR') return false;
  if (!fits(big32(bytes, 16), big32(bytes, 20))) return false;
  let pixels = false;
  for (let pos = 33; pos + 12 <= bytes.length;) {
    const size = big32(bytes, pos), tag = bytes.slice(pos + 4, pos + 8);
    pos += size + 12;
    if (pos > bytes.length) return false;
    if (tag === 'IDAT' && size) pixels = true;
    if (tag === 'IEND') return pixels && size === 0 && pos === bytes.length;
  }
  return false;
}

function validJpeg(bytes) {
  if (!bytes.startsWith('\xff\xd8') || !bytes.endsWith('\xff\xd9')) return false;
  let frame = false;
  for (let pos = 2; pos < bytes.length - 2;) {
    if (bytes.charCodeAt(pos++) !== 255) return false;
    while (bytes.charCodeAt(pos) === 255) pos++;
    const marker = bytes.charCodeAt(pos++), size = word(bytes, pos);
    if (size < 2 || pos + size > bytes.length - 2) return false;
    if (marker === 0xda) return size >= 6 && frame && pos + size < bytes.length - 2;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (size < 8 || !fits(word(bytes, pos + 5), word(bytes, pos + 3))) return false;
      frame = true;
    }
    pos += size;
  }
  return false;
}

function validWebp(bytes) {
  if (!bytes.startsWith('RIFF') || bytes.slice(8, 12) !== 'WEBP' || little32(bytes, 4) + 8 !== bytes.length) return false;
  let pixels = false;
  for (let pos = 12; pos < bytes.length;) {
    if (pos + 8 > bytes.length) return false;
    const tag = bytes.slice(pos, pos + 4), size = little32(bytes, pos + 4), data = pos + 8;
    pos = data + size + (size % 2);
    if (pos > bytes.length) return false;
    if (tag === 'VP8 ') {
      if (size < 11 || bytes.slice(data + 3, data + 6) !== '\x9d\x01\x2a'
        || !fits(little24(bytes, data + 6) & 0x3fff, little24(bytes, data + 8) & 0x3fff)) return false;
      pixels = true;
    } else if (tag === 'VP8L') {
      const dims = little32(bytes, data + 1);
      if (size <= 5 || bytes.charCodeAt(data) !== 0x2f || !fits((dims & 0x3fff) + 1, ((dims >>> 14) & 0x3fff) + 1)) return false;
      pixels = true;
    } else if (tag === 'VP8X') {
      if (size !== 10 || !fits(little24(bytes, data + 4) + 1, little24(bytes, data + 7) + 1)) return false;
    } else if (tag === 'ANMF') {
      if (size <= 24 || !fits(little24(bytes, data + 6) + 1, little24(bytes, data + 9) + 1)) return false;
      pixels = true;
    }
  }
  return pixels;
}

export function validEmbeddedPortrait(value, maxChars) {
  if (typeof value !== 'string' || value.length > maxChars) return false;
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length % 4 !== 0) return false;
  try {
    const bytes = atob(match[2]);
    return match[1] === 'png' ? validPng(bytes) : match[1] === 'jpeg' ? validJpeg(bytes) : validWebp(bytes);
  } catch { return false; }
}
