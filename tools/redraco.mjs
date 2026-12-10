// Converts a downloaded GLB that uses Draco compression into the game's
// format: meshopt geometry. Textures are kept exactly as downloaded unless a
// size is given (then WebP at that size; owner, 10 Dec: don't cut textures).
// Needs the draco3dgltf package (npm i draco3dgltf, not a game dependency):
//   node tools/redraco.mjs in.glb out.glb [texSize] [path/to/draco3dgltf]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress, meshopt, prune, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { createRequire } from 'module';
const [,, inp, out, size = 'keep', dracoPath = 'draco3dgltf'] = process.argv;
const draco3d = createRequire(import.meta.url)(dracoPath);
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'meshopt.encoder': MeshoptEncoder,
});
const doc = await io.read(inp);
for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'KHR_draco_mesh_compression') e.dispose();
const n = +size;
const tex = size === 'keep' ? [] : [textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [n, n], quality: 90 })];
await doc.transform(dedup(), prune(), ...tex, meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
let tris = 0;
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
console.log('triangles', tris, 'textures', doc.getRoot().listTextures().map((t) => t.getSize()?.join('x')).join(' '));
