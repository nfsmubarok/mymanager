// Bikin ikon home screen Zen (PNG) tanpa dependency: stempel hanko merah dengan koin mon di latar washi.
// Jalankan: node scripts/make-icons.js
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const PAPER = [0xF2, 0xF0, 0xEA];
const HANKO = [0xB2, 0x3A, 0x2E];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});

function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
}

// Coverage 0..1 sebuah kotak membulat (pusat cx,cy; setengah lebar h; radius r) di titik (x,y).
function roundedRect(x, y, c, h, r) {
    const dx = Math.max(Math.abs(x - c) - (h - r), 0);
    const dy = Math.max(Math.abs(y - c) - (h - r), 0);
    const d = Math.hypot(dx, dy) - r;
    return Math.min(Math.max(0.5 - d, 0), 1);
}

function mix(a, b, t) {
    return a.map((v, i) => Math.round(v + (b[i] - v) * t));
}

function makeIcon(size) {
    const c = size / 2;
    const seal = size * 0.34;        // kotak merah 68% lebar
    const monOuter = size * 0.15;    // bingkai koin mon 30% lebar
    const monInner = monOuter - size * 0.05;
    const raw = Buffer.alloc(size * (size * 3 + 1));
    let o = 0;
    for (let y = 0; y < size; y++) {
        raw[o++] = 0;
        for (let x = 0; x < size; x++) {
            const px = x + 0.5;
            const py = y + 0.5;
            const inSeal = roundedRect(px, py, c, seal, size * 0.07);
            const ring = roundedRect(px, py, c, monOuter, size * 0.015) - roundedRect(px, py, c, monInner, size * 0.005);
            let color = mix(PAPER, HANKO, inSeal);
            color = mix(color, PAPER, Math.max(ring, 0));
            raw[o++] = color[0];
            raw[o++] = color[1];
            raw[o++] = color[2];
        }
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0);
    ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8;  // bit depth
    ihdr[9] = 2;  // RGB
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0))
    ]);
}

const out = path.join(__dirname, '..', 'img');
for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
    fs.writeFileSync(path.join(out, name), makeIcon(size));
    console.log(`img/${name} ${size}px`);
}
