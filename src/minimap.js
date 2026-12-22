// Round map, top left: the land around you (roads, grass, water, rock) turned
// the way you face, with the objective (always shown, at the rim when far),
// supplies, freed captives, the DSS point, and hostiles who are after you.
const SIZE = 92, RANGE = 62, TILE = 128, M_PER_PX = 2.2;

// opts: mixAt, waterAt, groundAt, get state() -> see game.js
export function createMinimap({ mixAt, waterAt, groundAt }) {
  const el = document.createElement('canvas');
  el.id = 'minimap';
  const dpr = Math.min(2, devicePixelRatio || 1);
  el.width = el.height = SIZE * dpr;
  el.hidden = true;
  document.getElementById('hud').appendChild(el);
  const g = el.getContext('2d');
  // Two land pictures: the one shown and the next being painted a few rows a time.
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = TILE; return { c, g: c.getContext('2d'), x: 1e9, z: 1e9 }; };
  let shown = mk(), next = mk(), row = -1, img = null;
  function paintRows(n) {
    for (; n > 0 && row < TILE; n--, row++) {
      for (let i = 0; i < TILE; i++) {
        const x = next.x + (i - TILE / 2) * M_PER_PX, z = next.z + (row - TILE / 2) * M_PER_PX;
        const m = mixAt(x, z), h = groundAt(x, z), w = waterAt(x, z), s = 1 + Math.max(-0.25, Math.min(0.25, (h - groundAt(x + 9, z + 9)) * 0.05));
        const b = Math.max(0, 1 - m[0] - m[1] - m[2] - m[3]);
        let r = 168 * b + 118 * m[0] + 196 * m[1] + 62 * m[2] + 140 * m[3];
        let gr = 146 * b + 126 * m[0] + 112 * m[1] + 84 * m[2] + 136 * m[3];
        let bl = 104 * b + 66 * m[0] + 72 * m[1] + 48 * m[2] + 128 * m[3];
        if (w && w.level > h) { r = 62; gr = 128; bl = 158; }
        img.data.set([r * s, gr * s, bl * s, 255], (row * TILE + i) * 4);
      }
    }
    if (row >= TILE) { next.g.putImageData(img, 0, 0); [shown, next] = [next, shown]; row = -1; }
  }
  let t = 0;
  function update(dt, s) {
    el.hidden = !s;
    if (!s) return;
    const px = s.player.x, pz = s.player.z;
    if (row < 0 && Math.hypot(px - shown.x, pz - shown.z) > 45) { next.x = px; next.z = pz; img = next.g.createImageData(TILE, TILE); row = 0; }
    if (row >= 0) paintRows(Math.hypot(px - shown.x, pz - shown.z) > 200 ? 24 : 4);
    if ((t -= dt) > 0) return;
    t = 0.066;
    const c = SIZE / 2, k = (c - 3) / RANGE;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    g.save();
    g.beginPath(); g.arc(c, c, c - 3, 0, 7); g.clip();
    g.fillStyle = '#6b6046'; g.fillRect(0, 0, SIZE, SIZE);
    g.translate(c, c); g.rotate(s.yaw);   // up = the way you look
    const w = TILE * M_PER_PX * k;
    g.globalAlpha = 0.92;
    g.drawImage(shown.c, (shown.x - px) * k - w / 2, (shown.z - pz) * k - w / 2, w, w);
    g.globalAlpha = 1;
    g.restore();
    const cos = Math.cos(s.yaw), sin = Math.sin(s.yaw);
    const at = (x, z) => { const dx = (x - px) * k, dz = (z - pz) * k; return [dx * cos - dz * sin, dx * sin + dz * cos]; };
    const dot = (x, z, col, r) => { const [a, b] = at(x, z); if (Math.hypot(a, b) > c - 5) return; g.beginPath(); g.arc(c + a, c + b, r, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.6)'; g.stroke(); };
    for (const o of s.supplies) dot(o.x, o.z, o.kind === 'health' ? '#54d27a' : '#e8c04a', 2.6);
    for (const o of s.friends) dot(o.x, o.z, '#7fd0ff', 3);
    for (const o of s.hostiles) dot(o.x, o.z, '#ff4a33', 3.4);
    if (s.target) {
      let [a, b] = at(s.target.x, s.target.z);
      const d = Math.hypot(a, b), lim = c - 8;
      if (d > lim) { a *= lim / d; b *= lim / d; }
      g.save(); g.translate(c + a, c + b); g.rotate(Math.PI / 4);
      g.fillStyle = '#ffd34d'; g.strokeStyle = '#3a2a06'; g.lineWidth = 1.4; g.fillRect(-3.6, -3.6, 7.2, 7.2); g.strokeRect(-3.6, -3.6, 7.2, 7.2); g.restore();
    }
    // You: an arrow in the middle, turned to where the body faces.
    g.save(); g.translate(c, c); g.rotate(s.yaw + Math.PI - s.facing);
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 6); g.lineTo(0, 3); g.lineTo(-5, 6); g.closePath();
    g.fillStyle = '#fff'; g.strokeStyle = '#14251b'; g.lineWidth = 1.5; g.fill(); g.stroke(); g.restore();
    // Rim and north.
    g.beginPath(); g.arc(c, c, c - 2, 0, 7); g.lineWidth = 2.5; g.strokeStyle = 'rgba(20,37,27,.9)'; g.stroke();
    g.beginPath(); g.arc(c, c, c - 1, 0, 7); g.lineWidth = 1; g.strokeStyle = 'rgba(255,215,90,.75)'; g.stroke();
    const nx = c + sin * (c - 9), ny = c - cos * (c - 9);
    g.font = '800 9px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText('N', nx, ny); g.fillStyle = '#fff6d8'; g.fillText('N', nx, ny);
  }
  return { update, el };
}
