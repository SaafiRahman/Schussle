"""Make public/flags.webp: every flag in src/flags.ts in one picture, in that order.

The flags are from https://flagcdn.com/w80.zip (public domain). Download it, then:
    python scripts/flags.py path/to/w80.zip
"""
import io, re, sys, zipfile
from PIL import Image, ImageDraw

W, H, COLUMNS = 48, 36, 16  # one flag's box, and how many in a row (COLUMNS in src/flags.ts)

source = open('src/flags.ts', encoding='utf-8').read()
block = source[source.index('export const FLAGS'):source.index(").split(' ')")]
codes = ''.join(re.findall(r"'([^']*)'", block)).split(' ')
rows = -(-len(codes) // COLUMNS)
sheet = Image.new('RGBA', (W * COLUMNS, H * rows))
with zipfile.ZipFile(sys.argv[1]) as z:
    for i, code in enumerate(codes):
        flag = Image.open(io.BytesIO(z.read(f'{code}.png'))).convert('RGBA')
        k = min((W - 2) / flag.width, (H - 2) / flag.height)  # whole flag, never stretched; 1 px clear all round
        flag = flag.resize((round(flag.width * k), round(flag.height * k)), Image.LANCZOS)
        if code != 'np':  # a thin edge, so white flags show on white (Nepal's isn't a rectangle)
            edge = Image.new('RGBA', flag.size)
            ImageDraw.Draw(edge).rectangle((0, 0, flag.width - 1, flag.height - 1), outline=(20, 33, 61, 70), width=2)
            flag = Image.alpha_composite(flag, edge)
        sheet.paste(flag, ((i % COLUMNS) * W + (W - flag.width) // 2, (i // COLUMNS) * H + (H - flag.height) // 2))
sheet.save('public/flags.webp', quality=82, method=6)
print(f'{len(codes)} flags, {rows} rows')
