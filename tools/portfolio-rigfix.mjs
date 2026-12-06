// Works out the arm/body separation (src/portfolio/rigfix.js) for every
// rigged portfolio character and saves it, so phones only apply it (6 Dec).
// Needs the dev server running: npx vite --port 5181 --host 127.0.0.1
// usage: node tools/portfolio-rigfix.mjs [http://127.0.0.1:5181] [id ...]
//   -> public/portfolio/rigfix/<id>.json
// Re-run it when a character model or the motion library changes.
import { createRequire } from 'module';
import { mkdirSync, writeFileSync } from 'fs';
import { ASSETS } from '../src/portfolio/catalog.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://127.0.0.1:5181';
const only = process.argv.slice(3);
const out = 'public/portfolio/rigfix';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
await page.goto(`${base}/portfolio.html?shot=rifle`);
await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
for (const a of ASSETS) {
  if (!a.rigged || (only.length && !only.includes(a.id))) continue;
  const patch = await page.evaluate(async (id) => {
    const st = await import('/src/portfolio/stage.js');
    const cat = await import('/src/portfolio/catalog.js');
    const canvas = document.createElement('canvas');
    const stage = new st.Stage(canvas, { controls: false, autoRotate: false, dpr: 1 });
    stage.computeRigfix = true;
    await stage.show(cat.byId[id], { motion: 'idle' });
    return stage.lastPatch;
  }, a.id);
  writeFileSync(`${out}/${a.id}.json`, JSON.stringify(patch));
  console.log(a.id, patch.dropped, 'triangles dropped');
}
await browser.close();
