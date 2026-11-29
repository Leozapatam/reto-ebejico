import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const SAT_DIR = path.join(ROOT, 'apps/reto-ebejico/public/assets/satellite');
const MANIFEST_PATH = path.join(SAT_DIR, 'manifest.json');

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
const tiles = manifest.tiles;

async function fetchScale2Tile(z, x, y, retries = 3) {
  const server = (x + y) % 4;
  const url = `https://mt${server}.google.com/vt/lyrs=s&x=${x}&y=${y}&z=${z}&scale=2`;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 1000) return buf;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250 * attempt));
  }
  return null;
}

async function main() {
  console.log(`Upgrading ${tiles.length} tiles to HD (512x512, scale=2)...`);
  const CONCURRENCY = 16;
  let idx = 0;
  let upgraded = 0;
  let failed = 0;

  async function worker() {
    while (idx < tiles.length) {
      const i = idx++;
      const t = tiles[i];
      const outPath = path.join(SAT_DIR, t.file);
      const buf = await fetchScale2Tile(t.z, t.x, t.y);
      if (buf) {
        fs.writeFileSync(outPath, buf);
        upgraded++;
      } else {
        failed++;
      }
      if ((upgraded + failed) % 100 === 0 || upgraded + failed === tiles.length) {
        console.log(`Progress: ${upgraded + failed}/${tiles.length} (upgraded: ${upgraded}, failed: ${failed})`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log('Done downloading HD scale=2 tiles!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
