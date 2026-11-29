// Renders build/icon.svg into build/icon.png (512px) and a multi-size build/icon.ico.
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const svg = readFileSync('build/icon.svg');
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];

const pngs = await Promise.all(
  sizes.map((size) => sharp(svg, { density: 384 }).resize(size, size).png().toBuffer()),
);
await sharp(svg, { density: 768 }).resize(512, 512).png().toFile('build/icon.png');

// ICO container holding PNG images (supported since Windows Vista).
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
const entries = [];
let offset = 6 + 16 * sizes.length;
sizes.forEach((size, i) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0);
  entry.writeUInt8(size >= 256 ? 0 : size, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngs[i].length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += pngs[i].length;
  entries.push(entry);
});
writeFileSync('build/icon.ico', Buffer.concat([header, ...entries, ...pngs]));
console.log('Wrote build/icon.png and build/icon.ico');
