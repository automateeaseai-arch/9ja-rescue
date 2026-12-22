#!/usr/bin/env python3
# Prepares generated pictures for the game: g_*/b_* become seamless tiles,
# f_* become tight cut-outs with solid edges and colour bled under the
# transparent parts (no halos). usage: tools/tex-prep.py indir outdir
import sys, glob, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd
src, dst = sys.argv[1:3]; os.makedirs(dst, exist_ok=True)
def seamless(a, m=160):
    # Cross-fade opposite edges with a copy rolled by half, along each axis.
    for ax in (0, 1):
        n = a.shape[ax]; r = np.roll(a, n // 2, ax)
        d = np.minimum(np.arange(n), n - 1 - np.arange(n)) / m
        w = np.clip(d, 0, 1); w = w * w * (3 - 2 * w)
        w = w.reshape([-1 if i == ax else 1 for i in range(3)])
        a = a * w + r * (1 - w)
    return a
def flatten(a, s=150):
    # Evens out large light/dark patches so the repeat isn't visible.
    low = np.stack([nd.gaussian_filter(a[..., c], s, mode='wrap') for c in range(3)], -1)
    return np.clip(a - (low - a.mean((0, 1))) * 0.8, 0, 255)
for f in sorted(glob.glob(src + '/[gbf]_*.png')):
    n = os.path.basename(f)[:-4]
    if n[0] in 'gb':
        a = np.asarray(Image.open(f).convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype(float)
        a = flatten(seamless(a)) if n[0] == 'g' else seamless(a)
        im = Image.fromarray(a.astype('uint8')); print(n, 'mean', (a.mean((0, 1)) / 255).round(3))
        im.save(f'{dst}/{n}.webp', quality=82, method=6)
    else:
        a = np.asarray(Image.open(f).convert('RGBA')).astype(float)
        al = np.clip((a[..., 3] / 255 - 0.12) * 2.6, 0, 1)
        lab, k = nd.label(al > 0.4)              # drop specks away from the plant
        if k > 1:
            sz = nd.sum(al > 0.4, lab, range(1, k + 1)); al[np.isin(lab, 1 + np.where(sz < 30)[0])] = 0
        ys, xs = np.where(al > 0.4); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        if n == 'f_grassgreen': y1 = y0 + int((y1 - y0) * 0.72)   # its roots fade away: cut where it is still dense
        rgb, al = a[y0:y1, x0:x1, :3], al[y0:y1, x0:x1]
        solid = al > 0.6
        i = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
        rgb = rgb[i[0], i[1]]
        im = Image.fromarray(np.dstack([rgb, al * 255]).astype('uint8'), 'RGBA')
        w, h = (1024, 512) if n in ('f_palmfrond', 'f_banana') else (1024, 1024)
        im = im.resize((w, h), Image.LANCZOS)
        im.save(f'{dst}/{n}.webp', quality=82, method=6, exact=True)
        print(n, 'aspect', round((x1 - x0) / (y1 - y0), 2), 'mean', (rgb[solid].mean(0) / 255).round(3))
