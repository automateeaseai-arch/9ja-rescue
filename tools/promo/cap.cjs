// cap.cjs <scene> <stride> : upright 720x1280 frames of real play (30 fps; stride > 1 = quick preview)
const boot = require('./boot.cjs'), fs = require('fs');
const SCENES = require('./scenes.cjs');
(async () => { const [name, stride = '1'] = process.argv.slice(2); const sc = SCENES[name]; const { b, p } = await boot({ touch: true });
  await p.evaluate(async (sc) => { const g = window.game;
    const { loadAccount, saveAccount } = await import('/src/save.js'); const a = loadAccount(); Object.assign(a.inventory, { glider: 3, bike: 1 }); a.loadout.air = sc.air || null; a.loadout.vehicle = sc.vehicle || null; saveAccount(a); g.mission.reloadAccount();
    for (let i = 0; i < 400; i++) { const d = g.mission.prepare(), q = d.setup || d; if ((!sc.camp || q.site === 'camp') && (sc.who == null || q.captives[0].persona === sc.who)) break; g.mission.abandon(); const { clearDraft } = await import('/src/save.js'); clearDraft(); } await g.mission.startPrepared({ id: 'c1', name: 'Ada', gender: sc.g || 'female', role: sc.r || 'soldier' }); g.enterPlay();
    const w = Date.now(); while (!g.valley && Date.now() - w < 60000) await new Promise((r) => setTimeout(r, 300));
    await new Promise((r) => setTimeout(r, 2000)); g.renderer.setAnimationLoop(null); if (!sc.hurt) g.combat.stats.invulnerable = true;
    const W = 720, H = 1280; g.renderer.setPixelRatio(1); g.renderer.setSize(W, H, false);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    window.M = { moveX: 0, moveY: 0, run: false, aim: false, fire: false, firePresses: 0, weapon: 'gun' }; window.X = {}; window.CAM = null;
    window.shot = () => { const cam = g.camera; cam.aspect = W / H; const f = cam.fov; if (window.CAM) window.CAM(cam); else cam.fov = Math.min(80, f * 1.12); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); g.people(); g.reflect(); g.renderer.render(g.scene, cam);
      c.drawImage(g.renderer.domElement, 0, 0, W, H); const v = new cam.position.constructor();
      for (const el of document.querySelectorAll('#popups .popup')) { if (el.style.display === 'none') continue; const m = /translate\(([-\d.]+)px, ([-\d.]+)px/.exec(el.style.transform); if (!m) continue;
        const main = el.firstChild?.textContent || '', small = el.querySelector('small')?.textContent || ''; c.font = '800 40px Inter, sans-serif'; const w1 = c.measureText(main).width; c.font = '600 26px Inter, sans-serif'; const w = Math.max(w1, c.measureText(small).width) + 44, h = small ? 104 : 68;
        const x = Math.min(W - w / 2 - 14, Math.max(w / 2 + 14, m[1] / innerWidth * W)), y = Math.max(400, m[2] / innerHeight * H); c.globalAlpha = +el.style.opacity || 1;
        c.fillStyle = el.classList.contains('thanks') ? 'rgba(18,60,38,.92)' : 'rgba(20,14,8,.88)'; c.beginPath(); c.roundRect(x - w / 2, y - h, w, h, 18); c.fill(); c.textAlign = 'center'; c.fillStyle = '#ffe08a'; c.font = '800 40px Inter, sans-serif'; c.fillText(main, x, y - h + 48); if (small) { c.fillStyle = '#fff'; c.font = '600 26px Inter, sans-serif'; c.fillText(small, x, y - h + 84); } c.globalAlpha = 1; }
      cam.fov = f; cam.updateProjectionMatrix(); return cv.toDataURL('image/jpeg', 0.93); };
  }, { who: sc.who, camp: sc.camp, air: sc.air, vehicle: sc.vehicle, g: sc.g, r: sc.r });
  console.log(name, 'setup', await p.evaluate(sc.setup)); fs.rmSync(name, { recursive: true, force: true }); fs.mkdirSync(name);
  await p.evaluate(`window.STEP = ${sc.step.toString()}`); const t0 = Date.now(); let n = 0;
  for (let i = 0; i < sc.n; i++) { const u = await p.evaluate(([i, d]) => { STEP(i, game); game.simulate(1 / 30, M); return d ? shot() : null; }, [i, i % stride === 0]); if (u) fs.writeFileSync(`${name}/${String(n++).padStart(4, '0')}.jpg`, Buffer.from(u.split(',')[1], 'base64')); }
  console.log(name, n, 'frames', ((Date.now() - t0) / n / 1000).toFixed(2), 's each', await p.evaluate(() => JSON.stringify({ ph: game.airdrop.phase, p: game.player.position.toArray().map((v) => +v.toFixed(1)), st: game.mission.stage, drv: !!game.vehicles.driving, down: game.hostiles.units.filter((u) => u.state === 'down').length })));
  await b.close(); })();
