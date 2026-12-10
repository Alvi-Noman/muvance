// Renders the Muvance logo into the extension's icons.
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const svg = readFileSync('src/pages/logo.svg');
for (const size of [16, 32, 48, 128]) {
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(`public/icons/${size}.png`);
}
