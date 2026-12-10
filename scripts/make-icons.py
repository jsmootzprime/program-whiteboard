# Generates the Home Screen icons in public/ (needs Pillow: pip install pillow).
from PIL import Image, ImageDraw

def icon(n):
    im = Image.new("RGB", (n, n), "#1e2a44"); d = ImageDraw.Draw(im); s = n / 180
    def box(x, y, w, h, c): d.rounded_rectangle([x*s, y*s, (x+w)*s, (y+h)*s], radius=10*s, fill=c)
    box(52, 24, 76, 34, "#4f8cff"); box(18, 112, 56, 40, "#51cf66"); box(106, 112, 56, 40, "#ffa94d")
    w = max(2, int(5*s))
    d.line([90*s, 58*s, 46*s, 112*s], fill="#e8eaf0", width=w); d.line([90*s, 58*s, 134*s, 112*s], fill="#e8eaf0", width=w)
    return im

for n, name in [(180, "apple-touch-icon.png"), (192, "icon-192.png"), (512, "icon-512.png")]:
    icon(n).save("public/" + name)
