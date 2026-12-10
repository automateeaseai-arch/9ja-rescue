// Prepares the owner's oak trees (Sketchfab "Mighty Oak Trees", 3 trees in one
// file, ~115k triangles each) for phones. For each tree it writes:
//   Oak_<A|B|C>_bark / _leaves      near copy: trunk simplified, 1 leaf card in 6 kept, scaled up
//   Oak_<A|B|C>_bark_lo / _leaves_lo far copy: much lighter
// Trees are centred on the trunk base, in metres (about 11–13 m tall), and
// each leaf card carries a random _SEED (0–1) the game uses to colour it
// (green → yellow → brown) and to sway it in the wind.
// usage: node tools/oak-prep.mjs in.glb out.glb   (in.glb from tools/redraco.mjs)
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, meshopt, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
const [,, inp, out] = process.argv;
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(inp);
const root = doc.getRoot();
const S = 0.13;   // model units → metres
let seed = 12345;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const mul = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];
const mulN = (m, v) => { const r = [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]]; const l = Math.hypot(...r) || 1; return r.map((x) => x / l); };
// World-space arrays of every primitive under a group node.
function gather(groupName) {
  const g = root.listNodes().find((n) => n.getName() === groupName);
  const parts = [];
  for (const n of g.listChildren()) {
    const w = n.getWorldMatrix();
    for (const p of n.getMesh().listPrimitives()) {
      const pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0');
      const P = [], N = [], U = [];
      for (let i = 0; i < pos.getCount(); i++) { const a = mul(w, pos.getElement(i, [])), b = mulN(w, nor.getElement(i, [])), c = uv.getElement(i, []); P.push(a[0], a[1], a[2]); N.push(b[0], b[1], b[2]); U.push(c[0], c[1]); }
      parts.push({ P, N, U, I: Array.from(p.getIndices().getArray()), mat: p.getMaterial() });
    }
  }
  // Merge into one.
  const m = { P: [], N: [], U: [], I: [], mat: parts[0].mat };
  for (const q of parts) { const o = m.P.length / 3; for (const v of q.P) m.P.push(v); for (const v of q.N) m.N.push(v); for (const v of q.U) m.U.push(v); for (const i of q.I) m.I.push(i + o); }
  return m;
}
function compact(m, I) {
  const map = new Map(), P = [], N = [], U = [], S2 = [], out = [];
  for (const i of I) {
    if (!map.has(i)) { map.set(i, P.length / 3); P.push(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]); N.push(m.N[i * 3], m.N[i * 3 + 1], m.N[i * 3 + 2]); U.push(m.U[i * 2], m.U[i * 2 + 1]); if (m.seed) S2.push(m.seed[i]); }
    out.push(map.get(i));
  }
  return { P, N, U, I: out, seed: m.seed ? S2 : null, mat: m.mat };
}
// Grid clustering: corners in the same grid cell merge and flattened
// triangles drop out (twigs vanish first; the leaves hide them). The cell is
// grown until the triangle count is under the target.
function cluster(m, cellSize) {
  const rep = new Map(), map = new Int32Array(m.P.length / 3), sum = [];
  for (let i = 0; i < map.length; i++) {
    const k = `${Math.floor(m.P[i * 3] / cellSize)},${Math.floor(m.P[i * 3 + 1] / cellSize)},${Math.floor(m.P[i * 3 + 2] / cellSize)}`;
    if (!rep.has(k)) { rep.set(k, i); sum[i] = [0, 0, 0, 0]; }
    const r = rep.get(k); map[i] = r; sum[r][0] += m.P[i * 3]; sum[r][1] += m.P[i * 3 + 1]; sum[r][2] += m.P[i * 3 + 2]; sum[r][3]++;
  }
  const I = [], seen = new Set();
  for (let t = 0; t < m.I.length; t += 3) {
    const a = map[m.I[t]], b = map[m.I[t + 1]], c = map[m.I[t + 2]];
    if (a === b || b === c || a === c) continue;
    const k = [a, b, c].sort((x, y) => x - y).join(',');
    if (seen.has(k)) continue;
    seen.add(k); I.push(a, b, c);
  }
  const P = m.P.slice();
  for (const r of rep.values()) { P[r * 3] = sum[r][0] / sum[r][3]; P[r * 3 + 1] = sum[r][1] / sum[r][3]; P[r * 3 + 2] = sum[r][2] / sum[r][3]; }
  return compact({ ...m, P }, I);
}
function simplifyBark(m, target) {
  let c = 0.3, r = cluster(m, c);
  while (r.I.length / 3 > target) { c *= 1.25; r = cluster(m, c); }
  return r;
}
// Leaf cards: triangles joined by shared corners. Keep a share of the cards,
// each grown about its own centre so the crown stays full.
function thinLeaves(m, keep, grow) {
  const nv = m.P.length / 3, parent = new Int32Array(nv).map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  const key = new Map();
  for (let i = 0; i < nv; i++) { const k = `${m.P[i * 3].toFixed(4)},${m.P[i * 3 + 1].toFixed(4)},${m.P[i * 3 + 2].toFixed(4)}`; if (key.has(k)) parent[find(i)] = find(key.get(k)); else key.set(k, i); }
  for (let t = 0; t < m.I.length; t += 3) { const a = find(m.I[t]); parent[find(m.I[t + 1])] = a; parent[find(m.I[t + 2])] = find(m.I[t]); }
  const cards = new Map();
  for (let t = 0; t < m.I.length; t += 3) { const r = find(m.I[t]); if (!cards.has(r)) cards.set(r, []); cards.get(r).push(t); }
  const P = m.P.slice(), seedArr = new Float32Array(nv), I = [];
  for (const tris of cards.values()) {
    if (rand() > keep) continue;
    const vs = new Set(); for (const t of tris) for (let k = 0; k < 3; k++) vs.add(m.I[t + k]);
    let cx = 0, cy = 0, cz = 0; for (const v of vs) { cx += m.P[v * 3]; cy += m.P[v * 3 + 1]; cz += m.P[v * 3 + 2]; }
    cx /= vs.size; cy /= vs.size; cz /= vs.size;
    const s = rand();
    for (const v of vs) { P[v * 3] = cx + (m.P[v * 3] - cx) * grow; P[v * 3 + 1] = cy + (m.P[v * 3 + 1] - cy) * grow; P[v * 3 + 2] = cz + (m.P[v * 3 + 2] - cz) * grow; seedArr[v] = s; }
    for (const t of tris) I.push(m.I[t], m.I[t + 1], m.I[t + 2]);
  }
  return { cards: cards.size, ...compact({ ...m, P, seed: seedArr }, I) };
}
// Leaves are lit as one soft crown: each normal points out from the crown's
// centre (and a little up), so no card shows its dark back to the sun.
function crownNormals(m) {
  let cx = 0, cy = 0, cz = 0; const n = m.P.length / 3;
  for (let i = 0; i < m.P.length; i += 3) { cx += m.P[i]; cy += m.P[i + 1]; cz += m.P[i + 2]; }
  cx /= n; cy /= n; cz /= n;
  for (let i = 0; i < m.P.length; i += 3) {
    const x = m.P[i] - cx, y = (m.P[i + 1] - cy) * 0.6 + 4 * S, z = m.P[i + 2] - cz, l = Math.hypot(x, y, z) || 1;
    m.N[i] = x / l; m.N[i + 1] = y / l; m.N[i + 2] = z / l;
  }
  return m;
}
function toMetres(m, base) {
  for (let i = 0; i < m.P.length; i += 3) { m.P[i] = (m.P[i] - base[0]) * S; m.P[i + 1] = (m.P[i + 1] - base[1]) * S; m.P[i + 2] = (m.P[i + 2] - base[2]) * S; }
  return m;
}
const scene = root.listScenes()[0];
const buf = root.listBuffers()[0];
function addMesh(name, m) {
  const prim = doc.createPrimitive().setMaterial(m.mat)
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(m.P)).setBuffer(buf))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(m.N)).setBuffer(buf))
    .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(m.U)).setBuffer(buf))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(m.I)).setBuffer(buf));
  if (m.seed) prim.setAttribute('_SEED', doc.createAccessor().setType('SCALAR').setArray(new Float32Array(m.seed)).setBuffer(buf));
  newNodes.push(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  return m.I.length / 3;
}
const newNodes = [];
const TREES = [['A', 'structure_2', 'foliage_3'], ['B', 'structure.001_4', 'foliage.001_5'], ['C', 'structure.002_6', 'foliage.002_7']];
for (const [id, barkG, leafG] of TREES) {
  const bark = gather(barkG), leaves = gather(leafG);
  // Trunk base: lowest bark points.
  let minY = Infinity; for (let i = 1; i < bark.P.length; i += 3) minY = Math.min(minY, bark.P[i]);
  let bx = 0, bz = 0, n = 0; for (let i = 0; i < bark.P.length; i += 3) if (bark.P[i + 1] < minY + 3) { bx += bark.P[i]; bz += bark.P[i + 2]; n++; }
  const base = [bx / n, minY, bz / n];
  const hiB = toMetres(simplifyBark(bark, 4500), base), loB = toMetres(simplifyBark(bark, 600), base);
  const hiL = crownNormals(toMetres(thinLeaves(leaves, 0.24, 1.75), base)), loL = crownNormals(toMetres(thinLeaves(leaves, 0.05, 3.2), base));
  const t = [addMesh(`Oak_${id}_bark`, hiB), addMesh(`Oak_${id}_leaves`, hiL), addMesh(`Oak_${id}_bark_lo`, loB), addMesh(`Oak_${id}_leaves_lo`, loL)];
  let h = 0; for (let i = 1; i < hiB.P.length; i += 3) h = Math.max(h, hiB.P[i]);
  console.log(`Oak_${id}: ${hiL.cards} leaf cards; triangles near ${t[0]} + ${t[1]}, far ${t[2]} + ${t[3]}; height ${h.toFixed(1)} m`);
}
for (const n of scene.listChildren()) scene.removeChild(n);
for (const n of newNodes) scene.addChild(n);
for (const m of root.listMaterials()) if (m.getName() === 'foliage') m.setAlphaMode('MASK').setAlphaCutoff(0.45);
// Textures are kept exactly as downloaded (owner, 10 Dec: realism first).
await doc.transform(prune(), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
