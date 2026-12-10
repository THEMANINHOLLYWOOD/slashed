"""Make the WebP copies of the card maps that the page loads (run after tools/bake_card.py).

    python3 tools/card_webp.py slashed/assets/card

normal and orm are data, not pictures (directions, cavity, roughness, metal), so they are kept
lossless: every cut and lip is exactly as baked, and mint.js reads the wordmark from orm's red.
color is a picture and mostly flat, so a near-lossless setting takes it from about 770 KB to 22 KB.
Needs Pillow.
"""
import os, sys
from PIL import Image

out = sys.argv[1] if len(sys.argv) > 1 else 'slashed/assets/card'
for name, opts in (('color', dict(quality=95)), ('normal', dict(lossless=True, quality=100)), ('orm', dict(lossless=True, quality=100))):
    src = os.path.join(out, name + '.png')
    dst = os.path.join(out, name + '.webp')
    Image.open(src).convert('RGB').save(dst, 'WEBP', method=6, **opts)
    print(f'{name}: {os.path.getsize(src) // 1024} KB png -> {os.path.getsize(dst) // 1024} KB webp')
