import fs from 'fs';
import zlib from 'zlib';

function createPNG(width, height, r, g, b) {
  // PNG Signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR Chunk
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.writeUInt8(8, 8); // bit depth: 8
  ihdr.writeUInt8(6, 9); // color type: 6 (RGBA)
  ihdr.writeUInt8(0, 10); // compression
  ihdr.writeUInt8(0, 11); // filter
  ihdr.writeUInt8(0, 12); // interlace

  function makeChunk(type, data) {
    const len = data.length;
    const buf = Buffer.alloc(len + 12);
    buf.writeUInt32BE(len, 0);
    buf.write(type, 4, 4, 'ascii');
    data.copy(buf, 8);
    // CRC calculation
    const crc = crc32(buf.subarray(4, len + 8));
    buf.writeInt32BE(crc, len + 8);
    return buf;
  }

  // Raw image scanlines: 1 filter byte (0) per row + width * 4 bytes RGBA
  const rawData = Buffer.alloc(height * (width * 4 + 1));
  let offset = 0;
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = width * 0.4;

  for (let y = 0; y < height; y++) {
    rawData[offset++] = 0; // Filter None
    for (let x = 0; x < width; x++) {
      const dx = x - centerX;
      const dy = y - centerY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < radius) {
        // Cyan and magenta vortex core
        const angle = Math.atan2(dy, dx);
        const wave = Math.sin(angle * 3 + dist * 0.1);
        if (wave > 0.2) {
          rawData[offset++] = 0;   // R
          rawData[offset++] = 240; // G
          rawData[offset++] = 255; // B
          rawData[offset++] = 255; // A
        } else {
          rawData[offset++] = 255; // R
          rawData[offset++] = 75;  // G
          rawData[offset++] = 137; // B
          rawData[offset++] = 255; // A
        }
      } else {
        // Deep background #0c0d17
        rawData[offset++] = 12;  // R
        rawData[offset++] = 13;  // G
        rawData[offset++] = 23;  // B
        rawData[offset++] = 255; // A
      }
    }
  }

  const compressed = zlib.deflateSync(rawData);
  const idatChunk = makeChunk('IDAT', compressed);
  const ihdrChunk = makeChunk('IHDR', ihdr);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

// Minimal CRC32 table
const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return crc ^ 0xffffffff;
}

if (!fs.existsSync('public')) {
  fs.mkdirSync('public');
}

fs.writeFileSync('public/pwa-192x192.png', createPNG(192, 192, 0, 240, 255));
fs.writeFileSync('public/pwa-512x512.png', createPNG(512, 512, 0, 240, 255));
fs.writeFileSync('public/pwa-maskable-512x512.png', createPNG(512, 512, 0, 240, 255));
fs.writeFileSync('public/apple-touch-icon.png', createPNG(180, 180, 0, 240, 255));
console.log('PWA PNG icons generated successfully!');
