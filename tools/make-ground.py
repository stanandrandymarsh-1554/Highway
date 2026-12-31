"""Tileable surface maps. Usage: python3 tools/make-ground.py <polyhaven-models-nature folder> src/assets
gravel/rock: clean patches of Poly Haven scans (CC0), made seamless. asphalt: generated. *_n: rg = normal, b = height."""
import sys
import numpy as np
from PIL import Image
S, O = sys.argv[1].rstrip('/') + '/', sys.argv[2].rstrip('/') + '/'
def load(f, box, n): return np.asarray(Image.open(S + f).convert('RGB').crop(box).resize((n, n), Image.LANCZOS)).astype(np.float32) / 255
def blur(a, r): # periodic
    f = np.fft.fftfreq(a.shape[0])[:, None] ** 2 + np.fft.fftfreq(a.shape[1])[None] ** 2; k = np.exp(-2 * (np.pi * r) ** 2 * f)
    return np.real(np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * (k[..., None] if a.ndim == 3 else k), axes=(0, 1))).astype(np.float32)
def seamless(a, h): # cross-fade the borders with a half-shifted copy, taller stones win
    n = a.shape[0]; x = np.abs(np.linspace(-1, 1, n)); e = np.maximum(x[None], x[:, None]); m = np.clip((e - .62) / .3, 0, 1); b, hb = np.roll(a, (n // 2, n // 2), (0, 1)), np.roll(h, (n // 2, n // 2), (0, 1))
    w = np.clip((m * 2 - 1 + (hb - h) * 1.2 * (1 - np.abs(m * 2 - 1))) * 3 + .5, 0, 1); w[m <= 0] = 0; w[m >= 1] = 1; return a * (1 - w[..., None]) + b * w[..., None]
def normals(h, k):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; il = 1 / np.sqrt(1 + dx * dx + dy * dy); return -dx * il, -dy * il
def save(n, a, q=88): Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(O + n, 'WEBP', quality=q, method=6)
N = 512
for name, src, box in (('gravel', 'coast_land_rocks_02/2k/textures/coast_land_rocks_02_diff_2k.jpg', (40, 1530, 540, 2030)), ('rock', 'boulder_01/1k/textures/boulder_01_diff_1k.jpg', (425, 738, 660, 973))):
    c = load(src, box, N); l = c.mean(2); c = seamless(c, l); l = c.mean(2); flat = c / np.maximum(blur(c, 60), .02) * c.mean((0, 1)) # even out broad light and dark
    c = flat / flat.mean() * .5; l = c.mean(2); h = l - blur(l, 24); h = np.clip(blur(h, .8) * 2.4 + .5, 0, 1); nx, ny = normals(h, 3.2 if name == 'gravel' else 4.5); save(name + '.webp', c); save(name + '_n.webp', np.stack([nx * .5 + .5, ny * .5 + .5, h], -1), 92)
# asphalt: three sizes of rounded stone pressed into binder
r = np.random.default_rng(4); H = np.zeros((N, N), np.float32); tone = np.full((N, N), .3, np.float32); yy, xx = np.mgrid[0:N, 0:N]
for cnt, r0, r1 in ((2600, 2, 3.4), (2600, 3.4, 5.6), (1100, 5.5, 8.5)):
    for _ in range(cnt):
        cx, cy, a, b, t = r.random() * N, r.random() * N, r.uniform(r0, r1), r.uniform(.65, 1), r.random() * 3.14; R = int(a) + 2; ix = np.arange(int(cx) - R, int(cx) + R + 1); iy = np.arange(int(cy) - R, int(cy) + R + 1); X, Y = np.meshgrid(ix - cx, iy - cy); u = X * np.cos(t) + Y * np.sin(t); v = (Y * np.cos(t) - X * np.sin(t)) / b; q = 1 - (np.abs(u / a) ** 2.6 + np.abs(v / a) ** 2.6); top = r.uniform(.55, 1); h = np.clip(q * 2.2, 0, 1) ** .6 * top
        g = np.ix_(iy % N, ix % N); m = h > H[g]; T = tone[g]; T[m] = np.clip(r.normal(.5, .15), .2, .95); tone[g] = T; H[g] = np.maximum(H[g], h)
H = blur(H, .7); nx, ny = normals(H, 1.5); fine = r.normal(0, .03, (N, N)); save('asphalt_n.webp', np.stack([nx * .5 + .5, ny * .5 + .5, np.clip(tone * (.35 + .65 * H) + fine + .06, 0, 1)], -1), 90)
