// Public 3D asset portfolio (owner, 6 Dec): https://9jarescue.app/portfolio.html
// Hero stage with a character cycling through the motion library, a filterable
// gallery of every model (pre-rendered thumbnails), a full 3D viewer with view
// modes and motions, a motion/rig lab and the asset pipeline.
// ?shot=<id> renders one model on a transparent stage for tools/portfolio-thumbs.mjs.
import './style.css';
import { ASSETS, GROUPS, MOTIONS, byId } from './catalog.js';
import { Stage, loadGlb, loadMotions } from './stage.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const thumb = (a) => `portfolio/thumbs/${a.id}.webp`;
const params = new URLSearchParams(location.search);

if (params.has('shot')) shotMode(params.get('shot'));
else boot();

// ---------------------------------------------------------------------------
async function shotMode(id) {
  document.body.className = 'shot';
  const c = document.createElement('canvas');
  c.width = c.height = 640; c.style.cssText = 'width:640px;height:640px;display:block';
  document.body.append(c);
  const st = new Stage(c, { transparent: true, controls: false, autoRotate: false, dpr: 1 });
  st.floor.visible = false; st.shadow.material.opacity = 0.3; st.fitPad = 0.9;
  const a = byId[id];
  await st.show(a);
  if (a.rigged) { st.mixer.update(0.7); }
  st.renderOnce(0);
  const s = st.stats();
  window.__shot = { ...s };
  window.__ready = true;
}

// ---------------------------------------------------------------------------
async function boot() {
  // Opened inside the installed game app (landscape), let the phone turn upright.
  try { screen.orientation?.lock?.('any')?.catch?.(() => {}); } catch { /* not supported */ }
  let meta = {};
  try { meta = await (await fetch('portfolio/meta.json')).json(); } catch { /* sizes shown when measured */ }
  const rigged = ASSETS.filter((a) => a.rigged).length;
  const totalTris = Object.values(meta).reduce((s, m) => s + (m.tris || 0), 0);
  const totalBytes = Object.values(meta).reduce((s, m) => s + (m.bytes || 0), 0);

  $('#app').innerHTML = `
  <div class="grain"></div>
  <header class="nav" id="nav">
    <a class="brand" href="#top"><img src="ui/logo.webp" alt="9ja Rescue" /><span>3D Portfolio</span></a>
    <nav class="links"><a href="#reel">Showreel</a><a href="#assets">Assets</a><a href="#lab">Motion &amp; Rig</a><a href="#pipeline">Pipeline</a></nav>
    <a class="cta small" href="./">Play the game <i>→</i></a>
  </header>

  <section class="hero" id="top">
    <canvas id="heroCanvas" aria-label="A hero character performing moves from the motion library"></canvas>
    <div class="hero-fade"></div>
    <div class="hero-copy">
      <p class="eyebrow reveal">9ja Rescue · Game-ready 3D assets</p>
      <h1 class="title">
        <span class="line"><span>Every hero.</span></span>
        <span class="line"><span>Every captive.</span></span>
        <span class="line gold"><span>Every rock.</span></span>
      </h1>
      <p class="lede reveal">Characters, rigs, motions, vehicles and two full biomes, built for a 3D rescue game that runs in a phone's browser. Tap anything to explore it live in 3D.</p>
      <div class="hero-actions reveal">
        <a class="cta" href="#assets">Explore the assets <i>↓</i></a>
        <a class="ghost" href="#lab">See the rigs move</a>
      </div>
      <dl class="stats reveal">
        <div><dt data-count="${ASSETS.length}">0</dt><dd>3D models</dd></div>
        <div><dt data-count="${rigged}">0</dt><dd>Rigged characters</dd></div>
        <div><dt data-count="${MOTIONS.length}">0</dt><dd>Motions</dd></div>
        <div><dt data-count="24">0</dt><dd>Bone skeleton</dd></div>
      </dl>
    </div>
    <div class="now-playing" id="nowPlaying" aria-live="polite">
      <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" class="track"/><circle cx="18" cy="18" r="15" class="bar" id="npRing"/></svg>
      <div><small id="npWho">Female Soldier</small><b id="npName">Idle</b></div>
    </div>
    <a class="scroll-cue" href="#assets" aria-label="Scroll to the assets"><span></span></a>
  </section>

  <div class="marquee" aria-hidden="true"><div class="track">${marquee()}</div></div>

  <section class="section reel" id="reel">
    <div class="section-head">
      <p class="eyebrow">Showreel</p>
      <h2>See it <span class="gold">move.</span></h2>
      <p class="muted">Heroes in motion, the shared rig, vehicles and scenery, then the same assets at work in the game, running in a phone's browser.</p>
    </div>
    <div class="reel-frame reveal">
      <video id="reelVideo" playsinline preload="none" poster="portfolio/reel-poster.jpg" aria-label="9ja Rescue showreel">
        <source src="portfolio/reel.mp4" type="video/mp4" />
      </video>
      <button class="reel-play" id="reelPlay" aria-label="Play the showreel"><i></i><span>Play showreel</span></button>
    </div>
  </section>

  <section class="section" id="assets">
    <div class="section-head">
      <p class="eyebrow">The collection</p>
      <h2>${ASSETS.length} models, <span class="gold">one world</span></h2>
      <p class="muted">Every asset is mobile-optimised: WebP textures, compressed geometry${totalBytes ? `, about ${(totalBytes / 1048576).toFixed(0)} MB for all ${ASSETS.length}` : ''}${totalTris ? ` and ${(totalTris / 1e6).toFixed(2)} million triangles in total` : ''}.</p>
    </div>
    <div class="filters" role="tablist" id="filters">
      <span class="pill" id="pill"></span>
      <button role="tab" class="on" data-g="all">All <em>${ASSETS.length}</em></button>
      ${GROUPS.map((g) => `<button role="tab" data-g="${g.id}">${g.name} <em>${ASSETS.filter((a) => a.group === g.id).length}</em></button>`).join('')}
    </div>
    <p class="group-blurb" id="groupBlurb">Tap a card to open it in 3D. Drag to orbit, pinch to zoom.</p>
    <div class="grid" id="grid">${ASSETS.map((a, i) => card(a, i, meta[a.id])).join('')}</div>
  </section>

  <section class="section lab" id="lab">
    <div class="section-head">
      <p class="eyebrow">Motion &amp; rig lab</p>
      <h2>One skeleton. <span class="gold">${rigged} bodies.</span> ${MOTIONS.length} moves.</h2>
      <p class="muted">Every character is auto-rigged on the same 24-bone skeleton, and each motion is retargeted onto the heroes at run time (rotations only, hip height scaled). Pick a hero, pick a move, switch on the x-ray to see the rig.</p>
    </div>
    <div class="lab-grid">
      <div class="lab-stage">
        <canvas id="labCanvas"></canvas>
        <div class="modes" id="labModes">
          <button data-m="textured" class="on">Skin</button><button data-m="clay">Clay</button><button data-m="wire">Wire</button><button data-m="rig">X-ray rig</button>
        </div>
        <div class="lab-caption"><b id="labMotion">Idle</b><span id="labWho">Female Soldier</span></div>
        <div class="loader" id="labLoader"><span></span></div>
      </div>
      <div class="lab-side">
        <h3>Body</h3>
        <div class="avatars" id="avatars">${ASSETS.filter((a) => a.animated).map((a) => `<button data-id="${a.id}" title="${a.name}" class="${a.id === 'fsoldier' ? 'on' : ''}"><img src="${thumb(a)}" alt="${a.name}" loading="lazy"/></button>`).join('')}</div>
        <h3>Motion</h3>
        <div class="motions" id="motions">${MOTIONS.map((m) => `<button data-k="${m.key}" class="${m.key === 'idle' ? 'on' : ''}"><span>${m.name}</span><small>${m.tag}</small></button>`).join('')}</div>
      </div>
    </div>
  </section>

  <section class="section" id="pipeline">
    <div class="section-head">
      <p class="eyebrow">How they were made</p>
      <h2>From sketch to <span class="gold">phone screen</span></h2>
    </div>
    <ol class="steps">
      ${[
        ['01', 'Reference sheets', 'Front, side and back turnarounds for every character, and reference photos of real Nigerian places for the scenery.'],
        ['02', 'AI 3D generation', 'Meshy turns each sheet into a textured model. Props and scenery come from written briefs, with PBR maps on the landscape pieces.'],
        ['03', 'Auto-rig', 'Every person gets the same 24-bone skeleton, plus walk and run cycles.'],
        ['04', 'Motion library', `Combat, stealth, climbing, swimming and air-drop clips are made once and shared by every hero.`],
        ['05', 'Mobile squeeze', 'Centred, measured in metres, WebP textures and compressed geometry: the whole set went from 41.6 MB to 17.3 MB, so it loads on slow phone connections.'],
      ].map(([n, h, p]) => `<li class="step"><span class="n">${n}</span><div><h3>${h}</h3><p>${p}</p></div></li>`).join('')}
    </ol>
    <div class="tools">
      <span>Meshy</span><span>Three.js</span><span>glTF-Transform</span><span>meshoptimizer</span><span>Claude Code</span>
    </div>
  </section>

  <footer class="foot">
    <img src="ui/logo.webp" alt="9ja Rescue" />
    <h2>See them in action</h2>
    <p class="muted">Free to play in your phone's browser. No download.</p>
    <a class="cta big" href="./">Play 9ja Rescue <i>→</i></a>
    <p class="fine">© 2026 9ja Rescue · <a href="./about.html">About</a> · <a href="./privacy.html">Privacy</a></p>
  </footer>

  <div class="viewer" id="viewer" role="dialog" aria-modal="true" aria-labelledby="vName" hidden>
    <div class="v-backdrop" data-close></div>
    <div class="v-panel">
      <div class="v-stage">
        <img class="v-poster" id="vPoster" alt="" />
        <canvas id="viewCanvas"></canvas>
        <div class="loader" id="vLoader"><span></span></div>
        <div class="modes" id="vModes">
          <button data-m="textured" class="on">Skin</button><button data-m="clay">Clay</button><button data-m="wire">Wire</button><button data-m="rig" class="rig-only">X-ray rig</button>
        </div>
        <button class="v-nav prev" id="vPrev" aria-label="Previous asset">‹</button>
        <button class="v-nav next" id="vNext" aria-label="Next asset">›</button>
        <div class="timeline anim-only" id="vTimeline"><button id="vPlay" aria-label="Pause">❚❚</button><div class="bar" id="vBar"><i id="vFill"></i></div><button id="vSpeed">1×</button></div>
      </div>
      <aside class="v-info">
        <button class="v-close" data-close aria-label="Close">✕</button>
        <p class="eyebrow" id="vGroup"></p>
        <h2 id="vName"></h2>
        <p class="muted" id="vRole"></p>
        <dl class="specs" id="vSpecs"></dl>
        <div class="anim-only">
          <h3>Motions</h3>
          <div class="motions compact" id="vMotions">${MOTIONS.map((m) => `<button data-k="${m.key}"><span>${m.name}</span></button>`).join('')}</div>
        </div>
        <p class="hint">Drag to orbit · pinch or scroll to zoom · ← → for next</p>
      </aside>
    </div>
  </div>`;

  heroIntro();
  setupReveal();
  setupNav();
  setupFilters();
  setupCards();
  setupViewer(meta);
  setupHero();
  setupLab();
  setupReel();
}

function marquee() {
  const names = ASSETS.map((a) => a.name);
  const row = names.map((n) => `<span>${n}</span><b>✦</b>`).join('');
  return row + row;
}

function card(a, i, m) {
  const g = GROUPS.find((x) => x.id === a.group);
  return `<button class="card" data-id="${a.id}" data-g="${a.group}" style="--i:${i % 12};view-transition-name:c-${a.id}">
    <span class="card-media"><img src="${thumb(a)}" alt="" loading="lazy" decoding="async"/><span class="shine"></span></span>
    <span class="card-body">
      <span class="card-tag">${g.name}${a.rigged ? '<i class="rig">RIGGED</i>' : ''}</span>
      <span class="card-name">${a.name}</span>
      <span class="card-role">${a.role}</span>
      ${m?.tris ? `<span class="card-meta">${fmt(m.tris)} tris${m.bytes ? ` · ${(m.bytes / 1024 / 1024).toFixed(1)} MB` : ''}</span>` : ''}
    </span>
  </button>`;
}
const fmt = (n) => n.toLocaleString('en-GB');

// ---------------------------------------------------------------------------
function heroIntro() {
  requestAnimationFrame(() => document.body.classList.add('in'));
  const counters = $$('[data-count]');
  const t0 = performance.now() + 700;
  const step = (t) => {
    let done = true;
    for (const el of counters) {
      const to = +el.dataset.count; const k = Math.min(1, Math.max(0, (t - t0) / 1400));
      const e = 1 - Math.pow(1 - k, 4);
      el.textContent = Math.round(to * e);
      if (k < 1) done = false;
    }
    if (!done) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function setupReveal() {
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  $$('.card, .section-head, .step, .lab-grid, .foot, .tools').forEach((el) => io.observe(el));
}

function setupNav() {
  const nav = $('#nav');
  const onScroll = () => {
    nav.classList.toggle('solid', scrollY > 40);
    document.documentElement.style.setProperty('--scroll', Math.min(1, scrollY / innerHeight).toFixed(3));
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
}

function setupFilters() {
  const bar = $('#filters'), pill = $('#pill'), blurb = $('#groupBlurb');
  const move = (btn) => {
    pill.style.width = `${btn.offsetWidth}px`;
    pill.style.transform = `translateX(${btn.offsetLeft}px)`;
  };
  requestAnimationFrame(() => move($('button.on', bar)));
  addEventListener('resize', () => move($('button.on', bar)));
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.classList.contains('on')) return;
    $$('button', bar).forEach((x) => x.classList.toggle('on', x === b));
    move(b);
    b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    const g = b.dataset.g;
    const info = GROUPS.find((x) => x.id === g);
    const apply = () => {
      blurb.textContent = info ? info.blurb : 'Tap a card to open it in 3D. Drag to orbit, pinch to zoom.';
      let n = 0;
      for (const c of $$('.card')) {
        const show = g === 'all' || c.dataset.g === g;
        c.hidden = !show;
        if (show) { c.style.setProperty('--i', n++ % 12); c.classList.add('seen'); }
      }
    };
    if (document.startViewTransition && !reduced) document.startViewTransition(apply);
    else apply();
  });
}

function setupCards() {
  const grid = $('#grid');
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (fine) {
    grid.addEventListener('pointermove', (e) => {
      const c = e.target.closest('.card'); if (!c) return;
      const r = c.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      c.style.setProperty('--rx', `${(-y * 9).toFixed(2)}deg`);
      c.style.setProperty('--ry', `${(x * 11).toFixed(2)}deg`);
      c.style.setProperty('--mx', `${((x + 0.5) * 100).toFixed(1)}%`);
      c.style.setProperty('--my', `${((y + 0.5) * 100).toFixed(1)}%`);
    });
    grid.addEventListener('pointerout', (e) => {
      const c = e.target.closest('.card'); if (!c || c.contains(e.relatedTarget)) return;
      c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg');
    });
  }
  grid.addEventListener('click', (e) => {
    const c = e.target.closest('.card'); if (c) openViewer(c.dataset.id, c);
  });
}

// ---------------------------------------------------------------------------
let viewer = null;
let openViewer = () => {};
function setupViewer(meta) {
  const el = $('#viewer'), canvas = $('#viewCanvas'), poster = $('#vPoster'), loader = $('#vLoader');
  let stage = null, list = [], idx = 0, lastCard = null;
  const ensure = () => {
    if (!stage) { stage = new Stage(canvas, { autoRotate: true }); stage.onFrame = tickTimeline; }
    return stage;
  };
  const visible = () => $$('.card').filter((c) => !c.hidden).map((c) => c.dataset.id);

  async function load(id) {
    const a = byId[id]; const st = ensure();
    el.classList.toggle('rigged', a.rigged);
    el.classList.toggle('animated', !!a.animated);
    $('#vGroup').textContent = GROUPS.find((g) => g.id === a.group).name;
    $('#vName').textContent = a.name;
    $('#vRole').textContent = a.role;
    poster.src = thumb(a); poster.classList.remove('gone');
    canvas.classList.remove('ready'); loader.classList.add('on');
    if (!a.rigged && st.mode === 'rig') setMode('textured');
    try {
      await st.show(a, { motion: 'idle' });
    } catch {
      loader.classList.remove('on'); $('#vRole').textContent = 'Could not load this model. Check your connection and try again.'; return;
    }
    if (byId[id] !== a || list[idx] !== id) return;
    loader.classList.remove('on');
    canvas.classList.add('ready'); poster.classList.add('gone');
    const s = st.stats(); const m = meta[id] || {};
    $('#vSpecs').innerHTML = [
      ['Triangles', fmt(s.tris)],
      a.rigged ? ['Bones', s.bones] : ['Height', `${st.size.y.toFixed(2)} m`],
      ['Texture', s.texture ? `${s.texture} px WebP` : '—'],
      ['File', m.bytes ? `${(m.bytes / 1024).toFixed(0)} KB` : '—'],
      ...(a.rigged ? [['Height', `${st.size.y.toFixed(2)} m`], ['Motions', a.animated ? MOTIONS.length : 'Pose + rig']] : [['Footprint', `${st.size.x.toFixed(1)} × ${st.size.z.toFixed(1)} m`]]),
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    markMotion(st.currentKey);
    // warm the neighbours
    [list[idx + 1], list[idx - 1]].filter(Boolean).forEach((n) => loadGlb(byId[n].file).catch(() => {}));
  }

  function markMotion(k) { $$('#vMotions button').forEach((b) => b.classList.toggle('on', b.dataset.k === k)); }
  function setMode(m) {
    ensure().setMode(m);
    $$('#vModes button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
  }
  function tickTimeline() {
    if (!stage?.current) return;
    $('#vFill').style.transform = `scaleX(${stage.progress().toFixed(4)})`;
  }

  openViewer = (id, cardEl) => {
    list = visible(); idx = list.indexOf(id); lastCard = cardEl;
    el.hidden = false;
    const r = cardEl?.getBoundingClientRect();
    if (r) {
      el.style.setProperty('--ox', `${r.left + r.width / 2}px`);
      el.style.setProperty('--oy', `${r.top + r.height / 2}px`);
    }
    document.documentElement.classList.add('locked');
    requestAnimationFrame(() => el.classList.add('open'));
    heroStage?.stop(); labStage?.stop();
    ensure().resize(); stage.start();
    load(id);
    history.replaceState(null, '', `#${id}`);
  };
  viewer = { close };
  function close() {
    el.classList.remove('open');
    document.documentElement.classList.remove('locked');
    setTimeout(() => { el.hidden = true; stage?.stop(); resumeStages(); }, 380);
    history.replaceState(null, '', location.pathname);
    lastCard?.focus({ preventScroll: true });
  }
  const go = (d) => { if (!list.length) return; idx = (idx + d + list.length) % list.length; load(list[idx]); history.replaceState(null, '', `#${list[idx]}`); };

  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) close();
    const mb = e.target.closest('#vModes button'); if (mb) setMode(mb.dataset.m);
    const mo = e.target.closest('#vMotions button');
    if (mo) { stage.play(mo.dataset.k); markMotion(mo.dataset.k); $('#vPlay').textContent = '❚❚'; }
  });
  $('#vPrev').onclick = () => go(-1);
  $('#vNext').onclick = () => go(1);
  $('#vPlay').onclick = () => { stage.paused = !stage.paused; $('#vPlay').textContent = stage.paused ? '▶' : '❚❚'; };
  $('#vSpeed').onclick = () => {
    const s = { 1: 0.5, 0.5: 1.5, 1.5: 1 }[stage.speed]; stage.speed = s; $('#vSpeed').textContent = `${s}×`;
  };
  const bar = $('#vBar');
  const scrub = (e) => { const r = bar.getBoundingClientRect(); stage.paused = true; $('#vPlay').textContent = '▶'; stage.seek(Math.min(0.999, Math.max(0, (e.clientX - r.left) / r.width))); tickTimeline(); };
  bar.addEventListener('pointerdown', (e) => { bar.setPointerCapture(e.pointerId); scrub(e); bar.onpointermove = scrub; });
  bar.addEventListener('pointerup', () => { bar.onpointermove = null; });
  addEventListener('keydown', (e) => {
    if (el.hidden) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  });
  // swipe between assets on the info panel
  let sx = null;
  $('.v-info', el).addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  $('.v-info', el).addEventListener('touchend', (e) => {
    if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
  });
  // deep link: portfolio.html#plane
  const hash = location.hash.slice(1);
  if (byId[hash]) setTimeout(() => openViewer(hash, $(`.card[data-id="${hash}"]`)), 600);
}

// ---------------------------------------------------------------------------
let heroStage = null, labStage = null;
let heroOn = true, labOn = false;
function resumeStages() { if (heroOn) heroStage?.start(); if (labOn) labStage?.start(); }

async function setupHero() {
  const canvas = $('#heroCanvas');
  heroStage = new Stage(canvas, { autoRotate: !reduced, dpr: 1.75 });
  heroStage.controls.enableZoom = false;
  heroStage.controls.autoRotateSpeed = 0.6;
  const io = new IntersectionObserver(([e]) => {
    heroOn = e.isIntersecting;
    if ($('#viewer').hidden) heroOn ? heroStage.start() : heroStage.stop();
  });
  io.observe(canvas);
  const cast = ['fsoldier', 'mvigilante', 'scout', 'msoldier', 'fvigilante', 'hunter'];
  const reel = ['idle', 'punch', 'kick', 'slash', 'throw', 'jump', 'crouchIdle', 'shoot', 'climb'];
  let ci = 0, ri = 0, nextAt = 0;
  const ring = $('#npRing'), name = $('#npName'), who = $('#npWho');
  const label = (k) => {
    const np = $('#nowPlaying'); np.classList.remove('pop'); void np.offsetWidth; np.classList.add('pop');
    name.textContent = MOTIONS.find((m) => m.key === k).name;
  };
  const shift = () => {
    // wide screens: the character stands right of the title; phones: above it
    const wide = innerWidth > 900;
    const c = heroStage.controls, cam = heroStage.camera;
    const dir = cam.position.clone().sub(c.target).setY(0).normalize();
    if (wide) { c.target.set(-0.55, 0.95, 0); cam.position.set(c.target.x + dir.x * 5.4, 1.5, dir.z * 5.4); }
    else {
      const tall = innerHeight / innerWidth;
      const d = 4.2 + tall * 2.1;
      c.target.set(0, 0.85 - d * 0.19, 0);
      cam.position.set(dir.x * d, 1.25, dir.z * d);
    }
    c.update();
  };
  async function cast_(id) {
    const a = byId[id];
    who.textContent = a.name;
    await heroStage.show(a, { motion: 'idle' });
    heroStage.floor.scale.setScalar(4.2); heroStage.shadow.scale.setScalar(8);
    heroStage.camera.position.set(2.4, 1.5, 4.6);
    heroStage.controls.minDistance = 2; heroStage.controls.maxDistance = 14;
    shift();
    canvas.classList.add('ready');
  }
  addEventListener('resize', shift);
  heroStage.start();
  await cast_(cast[0]).catch(() => {});
  label('idle');
  loadMotions().catch(() => {});
  heroStage.onFrame = () => {
    if (!heroStage.current) return;
    const p = heroStage.progress();
    ring.style.strokeDashoffset = `${(94.25 * (1 - p)).toFixed(2)}`;
    const t = performance.now();
    if (t > nextAt && !heroStage._busy) {
      nextAt = t + 3200;
      ri++;
      if (ri >= reel.length) { ri = 0; ci = (ci + 1) % cast.length; heroStage._busy = true; cast_(cast[ci]).then(() => { label('idle'); heroStage._busy = false; }).catch(() => { heroStage._busy = false; }); return; }
      const k = reel[ri];
      heroStage.play(k, 0.35).then(() => label(k));
      if (heroStage.current) nextAt = t + Math.max(2600, Math.min(5200, (heroStage.actions[k]?.getClip().duration || 2.6) * 1000 * 1.6));
    }
  };
}

function setupReel() {
  const v = $('#reelVideo'), play = $('#reelPlay');
  if (!v) return;
  play.addEventListener('click', () => {
    v.controls = true; play.classList.add('gone');
    v.muted = false; v.volume = 0.8;
    v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
  });
  v.addEventListener('ended', () => { play.classList.remove('gone'); v.controls = false; v.load(); });
  // pause when scrolled away
  new IntersectionObserver(([e]) => { if (!e.isIntersecting && !v.paused) v.pause(); }, { threshold: 0.2 }).observe(v);
}

function setupLab() {
  const canvas = $('#labCanvas'), loader = $('#labLoader');
  let started = false, who = 'fsoldier', motion = 'idle';
  const run = async () => {
    loader.classList.add('on');
    await labStage.show(byId[who], { motion }).catch(() => {});
    loader.classList.remove('on'); canvas.classList.add('ready');
    $('#labWho').textContent = `${byId[who].name} · ${byId[who].role}`;
  };
  const io = new IntersectionObserver(([e]) => {
    labOn = e.isIntersecting;
    if (labOn && !started) {
      started = true;
      labStage = new Stage(canvas, { autoRotate: !reduced, dpr: 1.75 });
      labStage.setMode('rig');
      $$('#labModes button').forEach((b) => b.classList.toggle('on', b.dataset.m === 'rig'));
      run();
    }
    if (!labStage || !$('#viewer').hidden) return;
    labOn ? labStage.start() : labStage.stop();
  }, { rootMargin: '200px' });
  io.observe(canvas);
  $('#avatars').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !labStage) return;
    $$('#avatars button').forEach((x) => x.classList.toggle('on', x === b));
    who = b.dataset.id; run();
  });
  $('#motions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !labStage) return;
    $$('#motions button').forEach((x) => x.classList.toggle('on', x === b));
    motion = b.dataset.k; labStage.play(motion);
    const cap = $('#labMotion'); cap.textContent = b.querySelector('span').textContent;
    cap.classList.remove('pop'); void cap.offsetWidth; cap.classList.add('pop');
  });
  $('#labModes').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !labStage) return;
    $$('#labModes button').forEach((x) => x.classList.toggle('on', x === b));
    labStage.setMode(b.dataset.m);
  });
}
