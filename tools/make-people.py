"""Builds src/assets/people.glb: eight dressed, rigged people from MakeHuman's CC0 character data.
Usage: python3 tools/make-people.py <folder holding base.pack, targets.pack, catalog.json, proxies/, textures/> src/assets/people.glb
One mesh, one 1024 px atlas and one 16-bone skeleton per person. Bones carry no rest rotation, so src/cars/person.ts can pose them directly."""
import gzip, io, json, struct, sys
import numpy as np
from PIL import Image, ImageFilter
A, OUT = sys.argv[1].rstrip('/') + '/', sys.argv[2]

def pack(f):
    b = gzip.decompress(open(A + f, 'rb').read()); n = struct.unpack('<I', b[4:8])[0]; h = json.loads(b[8:8 + n]); o = 8 + n
    T = dict(Uint32Array='<u4', Float32Array='<f4', Uint8Array='u1', Uint16Array='<u2')
    return h['meta'], {a['name']: np.frombuffer(b, T[a['type']], a['length'], o + a['offset']) for a in h['arrays']}

bm, base = pack('base.pack'); tm, tg = pack('targets.pack'); cat = json.load(open(A + 'catalog.json'))
def item(kind, i): return next(x for x in cat[kind] if x['id'] == i)
def morph(P, name, k):
    s, n, sc = tm['targets'][name]; ix = tg['idx'][s:s + n]
    for c, a in enumerate('xyz'): P[ix, c] += (tg[a + 'lo'][s:s + n].astype(np.uint16) | tg[a + 'hi'][s:s + n].astype(np.uint16) << 8).astype(np.int16) * sc * k

BONES = [('hips', None, 'root____head'), ('spine', 'hips', 'spine04____head'), ('chest', 'spine', 'spine02____head'), ('neck', 'chest', 'neck01____head'), ('head', 'neck', 'head____head')]
for s in 'LR': BONES += [('arm' + s, 'chest', f'upperarm01.{s}____head'), ('fore' + s, 'arm' + s, f'lowerarm01.{s}____head'), ('hand' + s, 'fore' + s, f'wrist.{s}____head'), ('thigh' + s, 'hips', f'upperleg01.{s}____head'), ('shin' + s, 'thigh' + s, f'lowerleg01.{s}____head'), ('foot' + s, 'shin' + s, f'foot.{s}____head')]
BN = [b[0] for b in BONES]
KEY = {'root': 'hips', 'spine04': 'spine', 'spine02': 'chest', 'neck01': 'neck', 'head': 'head'}
for s in 'LR': KEY.update({f'upperarm01.{s}': 'arm' + s, f'lowerarm01.{s}': 'fore' + s, f'wrist.{s}': 'hand' + s, f'upperleg01.{s}': 'thigh' + s, f'lowerleg01.{s}': 'shin' + s, f'foot.{s}': 'foot' + s})
par = {b['name']: b['parent'] for b in bm['bones']}
def reduced(n):
    while n and n not in KEY: n = par[n]
    return BN.index(KEY[n]) if n else 0
R = np.array([reduced(b['name']) for b in bm['bones']]); NV = bm['vertexCount']; W = np.zeros((NV, len(BN)), np.float32)
np.add.at(W, (np.repeat(np.arange(NV), np.diff(base['wOff'])), R[base['wBone']]), base['wVal'])

def tris(sizes, fv, fu):
    o = 0; V = []; U = []
    if len(sizes) * 4 == len(fv): # padded quads
        for q, u in zip(fv.reshape(-1, 4), fu.reshape(-1, 4)):
            V.append((q[0], q[1], q[2])); U.append((u[0], u[1], u[2]))
            if q[3] != q[0] and q[3] != q[2]: V.append((q[0], q[2], q[3])); U.append((u[0], u[2], u[3]))
    else:
        for n in sizes:
            for k in range(1, n - 1): V.append((fv[o], fv[o + k], fv[o + k + 1])); U.append((fu[o], fu[o + k], fu[o + k + 1]))
            o += n
    return np.array(V), np.array(U)

def tex(f, size, tint=None, logo=None):
    im = Image.open(A + 'textures/' + f).convert('RGBA').resize((size, size), Image.LANCZOS); a = np.asarray(im).astype(np.float32) / 255
    if logo is not None: # paint over printed logos with the cloth around them
        for x0, y0, x1, y1 in logo:
            x0, x1, y0, y1 = [int(v * size) for v in (x0, x1, y0, y1)]; a = a.copy(); L = a[y0:y1, x0 - 6:x0, :3].mean(1, keepdims=True); Rr = a[y0:y1, x1:x1 + 6, :3].mean(1, keepdims=True); t = np.linspace(0, 1, x1 - x0)[None, :, None]; n = (np.random.default_rng(1).random((y1 - y0, x1 - x0, 1)) - .5) * .02; a[y0:y1, x0:x1, :3] = L * (1 - t) + Rr * t + n
    if tint is not None: # recolour only the blue and orange shirt cloth, not denim
        rgb = a[..., :3]; mx, mn = rgb.max(-1), rgb.min(-1); sat = (mx - mn) / np.maximum(mx, 1e-3); y0 = tint[1]; m = np.zeros(sat.shape); h = int(size * y0); m[:h] = np.clip((sat[:h] - .2) / .2, 0, 1); m[h:, int(size * .725):] = np.clip((sat[h:, int(size * .725):] - .2) / .2, 0, 1) if len(tint) > 2 else 0; lum = rgb.mean(-1) / .37; a = a.copy(); a[..., :3] = rgb * (1 - m[..., None]) + np.clip(np.array(tint[0]) * lum[..., None], 0, 1) * m[..., None]
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), 'RGBA')

CAST = [ # name, sex, age, ethnicity, weight, muscle, height, skin, hair (+dye), outfit, tint/logo, shoes, hat
  dict(n='player', s='male', a='young', e='caucasian', w=0, m=.5, h=.35, skin='young_caucasian_male', hair='short02', fit='male_casualsuit05', shoes='shoes02'),
  dict(n='mechanic', s='male', a='old', e='caucasian', w=.35, m=.2, h=.1, skin='middleage_caucasian_male', hair='short04', fit='male_worksuit01', shoes='shoes01'),
  dict(n='red', s='male', a='young', e='african', w=.1, m=.4, h=.4, skin='young_african_male', hair='afro01', fit='male_casualsuit04', tint=([.52, .13, .1], .4), logo=[(.49, .09, .66, .27)], shoes='shoes04'),
  dict(n='rust', s='female', a='young', e='asian', w=0, m=.2, h=0, skin='young_asian_female', hair='bob01', fit='female_casualsuit01', tint=([.72, .36, .16], .41, True), logo=[(.69, .13, .92, .35)], shoes='shoes02'),
  dict(n='white', s='male', a='old', e='caucasian', w=.75, m=0, h=.05, skin='old_caucasian_male', hair=None, fit='male_casualsuit06', logo=[(.14, .1, .32, .2), (.4, .1, .72, .24)], shoes='shoes04', hat='fedora01'),
  dict(n='olive', s='female', a='old', e='caucasian', w=.3, m=.1, h=0, skin='middleage_caucasian_female', hair='toigo_blunt_bob', fit='female_casualsuit01', logo=[(.69, .13, .92, .35)], tint=([.36, .42, .27], .41, True), shoes='shoes04'),
  dict(n='sand', s='female', a='young', e='african', w=.1, m=.3, h=.15, skin='young_african_female', hair='ponytail01', fit='female_casualsuit02', tint=([.85, .76, .58], .38, True), logo=[(.69, .13, .92, .35)], shoes='shoes02'),
  dict(n='stripe', s='male', a='young', e='asian', w=.15, m=.2, h=.2, skin='young_asian_male', hair='short03', fit='male_casualsuit03', shoes='shoes01'),
]
gl = dict(asset=dict(version='2.0', generator='make-people.py'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], skins=[], materials=[], textures=[], images=[], accessors=[], bufferViews=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)]); BIN = bytearray()
def view(b, target=None, stride=None):
    while len(BIN) % 4: BIN.append(0)
    v = dict(buffer=0, byteOffset=len(BIN), byteLength=len(b));
    if target: v['target'] = target
    if stride: v['byteStride'] = stride
    BIN.extend(b); gl['bufferViews'].append(v); return len(gl['bufferViews']) - 1
def acc(a, ct, ty, target=None, norm=False, stride=None):
    d = dict(bufferView=view(a.tobytes(), target, stride), componentType=ct, count=len(a), type=ty)
    if norm: d['normalized'] = True
    if ty == 'VEC3' and ct == 5126: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
    gl['accessors'].append(d); return len(gl['accessors']) - 1

for c in CAST:
    P = base['positions'].reshape(-1, 3).astype(np.float64).copy(); s, a = c['s'], c['a']; morph(P, f'macrodetails/{c["e"]}-{s}-{a}', 1)
    for mu, mk in (('averagemuscle', 1 - c['m']), ('maxmuscle', c['m'])):
        for we, wk in (('averageweight', 1 - c['w']), ('maxweight', c['w'])):
            if mk * wk <= 0: continue
            morph(P, f'macrodetails/universal-{s}-{a}-{mu}-{we}', mk * wk); morph(P, f'macrodetails/height/{s}-{a}-{mu}-{we}-maxheight', mk * wk * c['h']); morph(P, f'macrodetails/proportions/{s}-{a}-{mu}-{we}-idealproportions', mk * wk * .5)
    hidden = np.zeros(NV, bool); parts = [] # outermost first, so what it covers can be dropped
    want = [('hats', c.get('hat')), ('shoes', c['shoes']), ('outfits', c['fit']), ('hair', c['hair']), ('eyes', None), ('body', None)]
    atlas = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0)); slot = dict(body=(0, 0, 512), outfits=(512, 0, 512), hair=(0, 512, 512), shoes=(512, 512, 256), hats=(768, 512, 256), eyes=(512, 768, 128))
    pos = []; uv = []; wt = []; idx = []; nb = 0
    for kind, i in want:
        if kind == 'body': f = f'proxies/body_{"male1591" if s == "male" else "female1605"}.pack'; t = tex(item('skins', c['skin'])['material']['diffuse'], 512)
        elif kind == 'eyes': f = 'proxies/eyes_low-poly.pack'; t = tex('eyes_brown.png', 128)
        elif i is None: continue
        else: it = item(kind, i); f = it['file']; t = tex(it['material']['diffuse'], slot[kind][2], c.get('tint') if kind == 'outfits' else None, c.get('logo') if kind == 'outfits' else None)
        m, p = pack(f); rf = p['refs'].reshape(-1, 3); w = p['weights'].reshape(-1, 3); sc = [abs(P[x, k] - P[y, k]) / d for k, (x, y, d) in enumerate(m['scale'])] if m.get('scale') else [1, 1, 1]
        V = (P[rf] * w[..., None]).sum(1) + p['offsets'].reshape(-1, 3) * sc; WV = (W[rf] * w[..., None]).sum(1)
        fv, fu = tris(p['faceSizes'], p['faceVerts'], p['faceUVs']); keep = ~hidden[rf].all(1); ok = keep[fv].any(1) if kind == 'body' else np.ones(len(fv), bool); fv, fu = fv[ok], fu[ok]
        if kind == 'shoes': hidden |= P[:, 1] < V[:, 1].max() - .25
        if len(p['deleteVerts']): hidden[p['deleteVerts']] = True
        x, y, S = slot[kind]
        if kind != 'hair': t.putalpha(255)
        else: # give clear texels the strand colour so edges don't fringe when minified
            q = np.asarray(t).astype(np.float32); al = q[..., 3:] / 255; mean = (q[..., :3] * al).sum((0, 1)) / max(1, al.sum()); q = q.copy(); q[..., :3] = q[..., :3] * al + mean * (1 - al); t = Image.fromarray(q.astype(np.uint8), 'RGBA')
        atlas.paste(t, (x, y)); UV = p['uvs'].reshape(-1, 2)
        pair = np.stack([fv.ravel(), fu.ravel()], 1); un, inv = np.unique(pair, axis=0, return_inverse=True); q = np.clip(UV[un[:, 1]], .001, .999)
        pos.append(V[un[:, 0]]); wt.append(WV[un[:, 0]]); uv.append(np.stack([(x + q[:, 0] * S) / 1024, (y + (1 - q[:, 1]) * S) / 1024], 1)); idx.append(inv.reshape(-1) + nb); nb += len(un)
    pos = np.concatenate(pos); uv = np.concatenate(uv).astype('<f4'); wt = np.concatenate(wt); idx = np.concatenate(idx)
    J = np.array([P[bm['joints'][b[2]]].mean(0) for b in BONES]); floor = pos[:, 1].min(); pos = (pos - [0, floor, 0]) * .1; J = (J - [0, floor, 0]) * .1
    _, weld = np.unique(np.round(pos * 2e4).astype(int), axis=0, return_inverse=True); weld = weld.reshape(-1); T = idx.reshape(-1, 3); fn = np.cross(pos[T[:, 1]] - pos[T[:, 0]], pos[T[:, 2]] - pos[T[:, 0]]); N = np.zeros((weld.max() + 1, 3))
    for k in range(3): np.add.at(N, weld[T[:, k]], fn)
    N = N[weld]; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    top = np.argsort(-wt, 1)[:, :4]; tw = np.take_along_axis(wt, top, 1); tw /= np.maximum(tw.sum(1, keepdims=True), 1e-6); q = np.round(tw * 255).astype(int); q[:, 0] += 255 - q.sum(1)
    b0 = len(gl['nodes'])
    for k, (n, p, _) in enumerate(BONES): gl['nodes'].append(dict(name=n, translation=(J[k] - (J[BN.index(p)] if p else 0)).tolist(), children=[b0 + j for j, b in enumerate(BONES) if b[1] == n]))
    for n in gl['nodes'][b0:]:
        if not n['children']: del n['children']
    ib = np.tile(np.eye(4), (len(BN), 1, 1)); ib[:, 3, :3] = -J; gl['skins'].append(dict(joints=list(range(b0, b0 + len(BN))), inverseBindMatrices=acc(ib.astype('<f4').reshape(-1, 16), 5126, 'MAT4'), skeleton=b0))
    im = io.BytesIO(); atlas.save(im, 'WEBP', quality=80, alpha_quality=80, exact=True); gl['images'].append(dict(bufferView=view(im.getvalue()), mimeType='image/webp')); k = len(gl['images']) - 1; gl['textures'].append(dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=k)))); gl['materials'].append(dict(name=c['n'], alphaMode='MASK', alphaCutoff=.45, doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=k), metallicFactor=0, roughnessFactor=.8)))
    gl['meshes'].append(dict(primitives=[dict(attributes=dict(POSITION=acc(pos.astype('<f4'), 5126, 'VEC3', 34962), NORMAL=acc(np.pad(np.round(N * 127), ((0, 0), (0, 1))).astype('i1'), 5120, 'VEC3', 34962, True, 4), TEXCOORD_0=acc(np.round(uv * 65535).astype('<u2'), 5123, 'VEC2', 34962, True), JOINTS_0=acc(top.astype('u1'), 5121, 'VEC4', 34962), WEIGHTS_0=acc(q.astype('u1'), 5121, 'VEC4', 34962, True)), indices=acc(idx.astype('<u2'), 5123, 'SCALAR', 34963), material=k)]))
    gl['nodes'].append(dict(name='mesh', mesh=k, skin=k)); gl['nodes'].append(dict(name=c['n'], children=[b0, len(gl['nodes']) - 1])); gl['scenes'][0]['nodes'].append(len(gl['nodes']) - 1); print(c['n'], 'height', round(pos[:, 1].max(), 2), 'verts', len(pos), 'tris', len(T), 'image', len(im.getvalue()))
gl['extensionsUsed'] = gl['extensionsRequired'] = ['EXT_texture_webp', 'KHR_mesh_quantization']
while len(BIN) % 4: BIN.append(0)
gl['buffers'] = [dict(byteLength=len(BIN))]; j = json.dumps(gl, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
open(OUT, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(BIN)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(BIN), 0x004E4942) + BIN); print(28 + len(j) + len(BIN))
