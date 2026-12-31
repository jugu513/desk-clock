"""生成桌面时钟图标（PNG + ICO）。用法：python3 dev/make_icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "src-tauri" / "icons"
ICONS.mkdir(parents=True, exist_ok=True)

SIZE = 512
SS = 2  # 超采样，缩小时更平滑
W = SIZE * SS
img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
d = ImageDraw.Draw(img)


def s(*vals):
    return [int(v * SS) for v in vals]


# 阴影
d.rounded_rectangle(s(34, 44, 478, 488), radius=104 * SS, fill=(80, 60, 30, 55))
# 暖纸底板
d.rounded_rectangle(s(28, 28, 484, 484), radius=100 * SS, fill=(246, 236, 214, 255))
d.rounded_rectangle(s(28, 28, 484, 484), radius=100 * SS, outline=(214, 193, 154, 255), width=10 * SS)
# 表盘
cx, cy, r = 256, 256, 172
d.ellipse(s(cx - r, cy - r, cx + r, cy + r), fill=(255, 252, 244, 255), outline=(185, 139, 74, 255), width=18 * SS)
# 刻度：12、3、6、9
for i in range(12):
    import math

    ang = math.radians(i * 30 - 90)
    r1 = r - 34
    r2 = r - 14 if i % 3 == 0 else r - 24
    x1, y1 = cx + math.cos(ang) * r1, cy + math.sin(ang) * r1
    x2, y2 = cx + math.cos(ang) * r2, cy + math.sin(ang) * r2
    d.line(s(x1, y1, x2, y2), fill=(140, 112, 70, 255), width=(9 if i % 3 == 0 else 5) * SS)


def hand(angle_deg, length, width, color, cap_round=True):
    import math

    ang = math.radians(angle_deg - 90)
    x, y = cx + math.cos(ang) * length, cy + math.sin(ang) * length
    d.line(s(cx, cy, x, y), fill=color, width=width * SS)
    if cap_round:
        rr = width * SS / 2
        d.ellipse([int(x * SS - rr), int(y * SS - rr), int(x * SS + rr), int(y * SS + rr)], fill=color)
        d.ellipse([int(cx * SS - rr), int(cy * SS - rr), int(cx * SS + rr), int(cy * SS + rr)], fill=color)


# 时针 10 点方向、分针 2 点方向、秒针（番茄红）7 点方向
hand(300, 92, 20, (74, 59, 42, 255))
hand(60, 128, 14, (74, 59, 42, 255))
hand(210, 118, 7, (217, 83, 79, 255))
# 中心轴
d.ellipse(s(cx - 18, cy - 18, cx + 18, cy + 18), fill=(217, 83, 79, 255))
d.ellipse(s(cx - 7, cy - 7, cx + 7, cy + 7), fill=(255, 252, 244, 255))

img = img.resize((SIZE, SIZE), Image.LANCZOS)
img.save(ICONS / "icon.png")
for size, name in ((32, "32x32.png"), (128, "128x128.png"), (256, "128x128@2x.png"), (256, "256x256.png"), (512, "512x512.png")):
    img.resize((size, size), Image.LANCZOS).save(ICONS / name)
img.resize((256, 256), Image.LANCZOS).save(
    ICONS / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
)
print("icons written to", ICONS)
