import os
import json
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
SAT_DIR = os.path.join(ROOT, 'apps/reto-ebejico/public/assets/satellite')
MANIFEST_PATH = os.path.join(SAT_DIR, 'manifest.json')


def rgb_to_ycbcr(arr: np.ndarray) -> np.ndarray:
    # arr: float32 HxWx3 in [0, 255]
    r = arr[..., 0]
    g = arr[..., 1]
    b = arr[..., 2]
    y = 0.299 * r + 0.587 * g + 0.114 * b
    cb = 128.0 - 0.168736 * r - 0.331264 * g + 0.5 * b
    cr = 128.0 + 0.5 * r - 0.418688 * g - 0.081312 * b
    return np.stack([y, cb, cr], axis=-1)


def ycbcr_to_rgb(arr: np.ndarray) -> np.ndarray:
    y = arr[..., 0]
    cb = arr[..., 1] - 128.0
    cr = arr[..., 2] - 128.0
    r = y + 1.402 * cr
    g = y - 0.344136 * cb - 0.714136 * cr
    b = y + 1.772 * cb
    rgb = np.stack([r, g, b], axis=-1)
    return np.clip(rgb, 0.0, 255.0)


def main():
    with open(MANIFEST_PATH, 'r', encoding='utf-8') as f:
        manifest = json.load(f)

    tiles = manifest['tiles']
    print(f'Analyzing {len(tiles)} tiles for global color & exposure target...')

    stats_z18 = []
    for t in tiles:
        if t['z'] != 18:
            continue
        p = os.path.join(SAT_DIR, t['file'])
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert('RGB')
        # Downsample slightly for fast stats
        small = im.resize((128, 128), Image.Resampling.BILINEAR)
        ycc = rgb_to_ycbcr(np.asarray(small, dtype=np.float32))
        means = ycc.mean(axis=(0, 1))
        stds = np.maximum(ycc.std(axis=(0, 1)), 1.0)
        stats_z18.append((means, stds))

    all_means = np.array([s[0] for s in stats_z18])
    all_stds = np.array([s[1] for s in stats_z18])

    target_mean = np.median(all_means, axis=0)
    target_std = np.median(all_stds, axis=0)

    # Slight lush mountain tuning: crisp contrast (+6% Y std), balanced warmth, +16% vibrance
    target_std[0] *= 1.06

    print('Target YCbCr mean:', np.round(target_mean, 2))
    print('Target YCbCr std :', np.round(target_std, 2))

    # Blend weights: Y=0.52 (preserves bright town vs dark forest), Cb/Cr=0.75 (unifies color cast across captures)
    w_mean = np.array([0.52, 0.75, 0.75], dtype=np.float32)
    w_std = np.array([0.48, 0.70, 0.70], dtype=np.float32)
    vibrance_boost = 1.18

    processed = 0
    for t in tiles:
        p = os.path.join(SAT_DIR, t['file'])
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert('RGB')
        arr = np.asarray(im, dtype=np.float32)
        ycc = rgb_to_ycbcr(arr)

        cur_mean = ycc.mean(axis=(0, 1))
        cur_std = np.maximum(ycc.std(axis=(0, 1)), 2.5)

        new_mean = cur_mean * (1.0 - w_mean) + target_mean * w_mean
        new_std = cur_std * (1.0 - w_std) + target_std * w_std

        # Reinhard-style soft channel transfer
        scale = new_std / cur_std
        ycc = (ycc - cur_mean) * scale + new_mean

        # Vibrance/saturation enhancement around neutral 128
        ycc[..., 1] = 128.0 + (ycc[..., 1] - 128.0) * vibrance_boost
        ycc[..., 2] = 128.0 + (ycc[..., 2] - 128.0) * vibrance_boost

        rgb = ycbcr_to_rgb(ycc).astype(np.uint8)
        out_im = Image.fromarray(rgb, mode='RGB')

        # HD UnsharpMask for crisp 512x512 detail
        out_im = out_im.filter(ImageFilter.UnsharpMask(radius=1.1, percent=60, threshold=3))

        out_im.save(p, format='JPEG', quality=84, optimize=True, progressive=True)
        processed += 1
        if processed % 100 == 0 or processed == len(tiles):
            print(f'Equalized & sharpened: {processed}/{len(tiles)}')

    print('All tiles equalized and enhanced to HD!')


if __name__ == '__main__':
    main()
