"""Generate the table's tiling textures into public/textures (felt, paper, wood).

Noise is shaped in the frequency domain, so every tile repeats seamlessly.
Usage: python3 scripts/make-textures.py
"""
from pathlib import Path
import numpy as np
from PIL import Image

out = Path(__file__).resolve().parent.parent / 'public' / 'textures'
out.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)


def shaped(w, h, fx, fy, power=1.0):
    """Periodic noise; fx/fy set the feature size along each axis (bigger = finer)."""
    kx = np.fft.fftfreq(w)[None, :] * w
    ky = np.fft.fftfreq(h)[:, None] * h
    r = np.sqrt((kx / fx) ** 2 + (ky / fy) ** 2)
    filt = np.exp(-(r ** 2)) * (r > 0)
    spec = np.fft.fft2(rng.standard_normal((h, w))) * filt ** power
    n = np.real(np.fft.ifft2(spec))
    return (n - n.mean()) / (n.std() + 1e-9)


def save_overlay(name, n, strength):
    """Light and dark speckle as a transparent overlay, so it works on any colour."""
    h, w = n.shape
    img = np.zeros((h, w, 4), np.uint8)
    light = n > 0
    img[..., :3] = np.where(light[..., None], 255, 0)
    img[..., 3] = np.clip(np.abs(n) * strength, 0, 255).astype(np.uint8)
    Image.fromarray(img, 'RGBA').save(out / name, optimize=True)


# Felt: fine fibres plus a faint, larger mottling of the nap.
felt = shaped(256, 256, 110, 110) * 0.9 + shaped(256, 256, 128, 40) * 0.3 + shaped(256, 256, 40, 128) * 0.3
save_overlay('felt.png', felt / felt.std(), 13)

# Paper: very fine grain with soft cloudiness, kept subtle.
paper = shaped(128, 128, 60, 60) + shaped(128, 128, 20, 20) * 0.15
save_overlay('paper.png', paper / paper.std(), 5)

# Wood: long grain (stretched noise) bent into figure, in walnut tones.
w, h = 512, 256
grain = shaped(w, h, 3, 90) * 1.0 + shaped(w, h, 6, 40) * 0.4
figure = shaped(w, h, 2, 5) * 3.2
t = np.sin((grain * 0.8 + figure) * 1.8) * 0.5 + 0.5
pores = np.clip(shaped(w, h, 40, 200), 0, None) * 0.12
v = np.clip(t * 0.75 + shaped(w, h, 4, 12) * 0.12 - pores, 0, 1)[..., None]
dark, light = np.array([64, 34, 17]), np.array([128, 76, 40])
rgb = (dark + (light - dark) * v).astype(np.uint8)
Image.fromarray(rgb, 'RGB').save(out / 'wood.png', optimize=True)
print('textures written to', out)
