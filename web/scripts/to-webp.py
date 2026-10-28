# Convierte los JPG de src/assets/img a WebP (más livianos para celular).
# Uso: python scripts/to-webp.py
# Los JPG se conservan: el bot de WhatsApp solo acepta JPG/PNG; la web prefiere WebP.
# Correr después de scripts/to-jpg.ps1 cuando se regeneren imágenes.
import sys
from pathlib import Path

from PIL import Image

# Baja la calidad hasta que el WebP pese como máximo 85 % del JPG (piso 60).
QUALITY, MIN_QUALITY, TARGET = 82, 60, 0.85
keep_jpg = True
root = Path(__file__).resolve().parent.parent / 'src' / 'assets' / 'img'

total_in = total_out = 0
for jpg in sorted(root.rglob('*.jpg')):
    webp = jpg.with_suffix('.webp')
    a = jpg.stat().st_size
    with Image.open(jpg) as im:
        for q in range(QUALITY, MIN_QUALITY - 1, -4):
            im.save(webp, 'WEBP', quality=q, method=6)
            if webp.stat().st_size <= a * TARGET:
                break
    b = webp.stat().st_size
    total_in += a
    total_out += b
    print(f'{jpg.relative_to(root)}: {a // 1024} KB -> {b // 1024} KB')
    if not keep_jpg:
        jpg.unlink()

print(f'Total: {total_in // 1024} KB -> {total_out // 1024} KB')
