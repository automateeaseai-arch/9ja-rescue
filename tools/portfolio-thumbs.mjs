// Renders a thumbnail of every portfolio model and measures it (6 Dec).
// Needs the dev server running: npx vite --port 5181 --host 127.0.0.1
// usage: node tools/portfolio-thumbs.mjs [http://127.0.0.1:5181] [id ...]
//   -> public/portfolio/thumbs/<id>.webp (640 px, transparent) and public/portfolio/meta.json
import { createRequire } from 'module';
import { statSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import sharp from 'sharp';
import { ASSETS } from '../src/portfolio/catalog.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://127.0.0.1:5181';
const only = process.argv.slice(3);
const out = 'public/portfolio/thumbs';
mkdirSync(out, { recursive: true });
const metaPath = 'public/portfolio/meta.json';
const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {};

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 640 } });
for (const a of ASSETS) {
  if (only.length && !only.includes(a.id)) continue;
  await page.goto(`${base}/portfolio.html?shot=${a.id}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
  const shot = await page.evaluate(() => window.__shot);
  const png = await page.locator('canvas').screenshot({ omitBackground: true });
  await sharp(png).webp({ quality: 82, alphaQuality: 90 }).toFile(`${out}/${a.id}.webp`);
  meta[a.id] = { ...shot, bytes: statSync(`public/models/${a.file}`).size };
  console.log(a.id, JSON.stringify(meta[a.id]));
}
writeFileSync(metaPath, JSON.stringify(meta, null, 1) + '\n');
await browser.close();
