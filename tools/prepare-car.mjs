// Converts the Khronos "CarConcept" sample (CC-BY 4.0) into the compact, draw-call-friendly
// model the game ships. Usage: node tools/prepare-car.mjs <CarConcept.glb> public/models/car.glb
//
// Output nodes: Body, SteeringWheel, and for each corner Wheel_XX (spins) + Caliper_XX (doesn't).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { transformPrimitive, joinPrimitives, weld, simplifyPrimitive, prune, dedup, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [, , src, dst] = process.argv;
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const root = doc.getRoot();
const scene = root.listScenes()[0];
for (const n of ['KHR_materials_variants', 'KHR_materials_iridescence', 'KHR_materials_transmission'])
  root.listExtensionsUsed().find((e) => e.extensionName === n)?.dispose();

// Khronos logos are trademarks and not covered by the CC licence: remove them.
for (const m of root.listMaterials()) {
  if (m.getName() !== 'Dashboard') m.setEmissiveTexture(null);
  if (['Hardware', 'Mirror', 'Brake', 'Rim2', 'Rim1', ''].includes(m.getName())) m.setEmissiveFactor([0, 0, 0]);
  if (m.getName() === '') m.setName('Trim');
  if (m.getName() === 'License') m.setBaseColorTexture(null);
}

await doc.transform(weld());
const inv = (m) => { // inverse of a rigid (rotation + translation) matrix with unit scale
  const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
  r[12] = -(r[0] * m[12] + r[4] * m[13] + r[8] * m[14]);
  r[13] = -(r[1] * m[12] + r[5] * m[13] + r[9] * m[14]);
  r[14] = -(r[2] * m[12] + r[6] * m[13] + r[10] * m[14]);
  return r;
};
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };

const groups = new Map();
const add = (group, frame, node) => {
  const mesh = node.getMesh(); if (!mesh) return;
  if (!groups.has(group)) groups.set(group, { frame, mats: new Map() });
  const g = groups.get(group);
  for (const p of mesh.listPrimitives()) {
    const q = p.clone();
    for (const s of q.listSemantics()) q.setAttribute(s, q.getAttribute(s).clone());
    q.setIndices(q.getIndices().clone());
    q.listExtensions().forEach((e) => e.dispose?.());
    const name = node.getName();
    if (/Wipers$/.test(name)) simplifyPrimitive(q, { simplifier: MeshoptSimplifier, ratio: 0.08, error: 0.02 });
    else if (/BrakePad/.test(name)) simplifyPrimitive(q, { simplifier: MeshoptSimplifier, ratio: 0.25, error: 0.02 });
    else if (/SeatsFrame|InteriorSteeringCylinder/.test(name)) simplifyPrimitive(q, { simplifier: MeshoptSimplifier, ratio: 0.4, error: 0.01 });
    transformPrimitive(q, mul(inv(g.frame), node.getWorldMatrix()));
    const m = q.getMaterial();
    if (!g.mats.has(m)) g.mats.set(m, []);
    g.mats.get(m).push(q);
  }
};
const visit = (node, ctx) => {
  const n = node.getName();
  const w = /^Wheel(Front|Rear)([LR])$/.exec(n);
  if (w) ctx = { group: 'Wheel_' + w[1][0] + w[2], frame: node.getWorldMatrix(), id: w[1][0] + w[2] };
  if (n === 'InteriorSteeringCylinder') ctx = { group: 'SteeringWheel', frame: node.getWorldMatrix() };
  if (n === 'InteriorSteeringEmblem' || n === 'InteriorFloor') return;
  add(ctx.id && /BrakePad/.test(n) ? 'Caliper_' + ctx.id : ctx.group, ctx.frame, node);
  node.listChildren().forEach((c) => visit(c, ctx));
};
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const roots = scene.listChildren();
roots.forEach((c) => visit(c, { group: 'Body', frame: I }));
const out = [];
for (const [name, g] of groups) {
  const mesh = doc.createMesh(name);
  for (const [mat, prims] of g.mats) {
    const keys = prims.map((p) => p.listSemantics()).reduce((a, b) => a.filter((k) => b.includes(k)));
    for (const p of prims) for (const s of p.listSemantics()) if (!keys.includes(s)) p.setAttribute(s, null);
    mesh.addPrimitive((prims.length > 1 ? joinPrimitives(prims) : prims[0]).setMaterial(mat));
  }
  out.push(doc.createNode(name).setMatrix(g.frame).setMesh(mesh));
}
const kill = (n) => { n.listChildren().forEach(kill); n.dispose(); };
roots.forEach(kill);
out.forEach((n) => scene.addChild(n));
await doc.transform(prune({ keepAttributes: false }), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }));
let tris = 0;
for (const n of out) { const t = n.getMesh().listPrimitives().reduce((s, p) => s + p.getIndices().getCount() / 3, 0); tris += t; console.log(n.getName(), n.getTranslation().map((x) => +x.toFixed(3)), n.getMesh().listPrimitives().map((p) => p.getMaterial().getName() + ':' + p.getIndices().getCount() / 3).join(' ')); }
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(dst, doc);
console.log('triangles', tris);
