// Half-size copies of the background pictures, for phones: `name.webp` -> `name-s.webp`. Run after prepare-scenery.
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
const root = path.resolve(import.meta.dirname, '../public'), all = fs.readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith('.webp') && !f.endsWith('-s.webp'));
let big = 0, small = 0;
for (const f of all) {
  const from = path.join(root, f), to = from.replace(/\.webp$/, '-s.webp'), img = sharp(from), { width, height } = await img.metadata();
  await img.resize(Math.round(width / 2), Math.round(height / 2), { kernel: 'lanczos3' }).webp({ quality: 80, alphaQuality: 85, exact: true }).toFile(to);
  big += fs.statSync(from).size; small += fs.statSync(to).size;
}
console.log(`${all.length} pictures: ${(big / 1e6).toFixed(1)} MB full, ${(small / 1e6).toFixed(1)} MB small`);
