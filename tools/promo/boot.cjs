// Shared: open the game as a guest and start a mission. Returns { b, p }.
const { chromium, devices } = require('playwright');
module.exports = async function boot({ touch = false } = {}) {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = touch ? await b.newContext({ ...devices['Pixel 7 landscape'] }) : await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) console.log('CON', m.text().slice(0, 900)); });
  p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:5181/');
  await p.waitForTimeout(4000);
  await p.getByText('Play as guest').first().click();
  await p.waitForFunction(() => window.game?.enterPlay, null, { timeout: 60000 });
  return { b, p };
};
