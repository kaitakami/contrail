"""Makes public/sky/earth.webp and public/sky/weather.webp from NASA pictures, which are in the public domain.

python3 scripts/earth.py <folder>, holding:
  big.jpg     Blue Marble with relief and sea floor, 21600 wide. assets.science.nasa.gov, bmng-topography-bathymetry, august
  night.jpg   Black Marble 2016, 13500 wide. assets.science.nasa.gov, imagerecords 144898
  clouds.jpg  A day of VIIRS true colour, 4096 wide. gibs.earthdata.nasa.gov, VIIRS_NOAA20_CorrectedReflectance_TrueColor, 2025-09-22
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = None
src, out = Path(sys.argv[1]), Path(__file__).parent.parent / 'public/sky'
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
W, H = 4096, 2048

earth = Image.open(src / 'big.jpg').resize((5400, 2700), Image.LANCZOS)
earth.save(out / 'earth.webp', quality=78, method=6)

# City lights are the only warm thing in the night picture, so what is redder than the moonlit ground is a light.
n = np.asarray(Image.open(src / 'night.jpg').convert('RGB').resize((W, H), Image.BOX)).astype(np.float32) / 255
lights = np.clip((n[..., 0] - .75 * n[..., 2] - .03) * 2.6, 0, 1) ** .8

# Clouds are what is brighter in blue than the same ground on a clear day. Ice at the poles looks the same, so it fades out there.
day = np.asarray(Image.open(src / 'clouds.jpg').convert('RGB')).astype(np.float32) / 255
clear = np.asarray(earth.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(3))).astype(np.float32) / 255
low = day.min(-1)
lat = np.abs(np.linspace(90, -90, H))[:, None]
wide = np.asarray(Image.fromarray((low * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(14))).astype(np.float32) / 255
fine = np.clip(np.abs(low - wide) * 5, 0, 1)
puff = step(.3, .92, low - .35 * clear.min(-1)) * (.55 + .45 * np.maximum(step(.55, .8, low), fine)) * (1 - step(60, 74, lat))
# A day's pictures start and end at the date line, so the last strip is faded into sky from further east.
lon = np.abs(np.linspace(-180, 180, W))[None, :]
puff += (np.roll(puff, W // 8, 1) - puff) * step(148, 176, lon)
both = np.concatenate([puff, lights])
Image.fromarray((both * 255).astype(np.uint8)).save(out / 'weather.webp', quality=72, method=6)
