import random
import sys

from PIL import Image, ImageDraw, ImageFilter

random.seed(7)


def painting(path):
    im = Image.new("RGB", (2400, 1200), (70, 96, 70))
    d = ImageDraw.Draw(im)
    for _ in range(260):
        x, y = random.randint(0, 2400), random.randint(0, 1200)
        r = random.randint(40, 260)
        c = (random.randint(30, 200), random.randint(60, 190), random.randint(30, 160))
        d.ellipse((x - r, y - r, x + r, y + r), fill=c)
    im = im.filter(ImageFilter.GaussianBlur(14))
    im.save(path, quality=88)


def obj(path):
    im = Image.new("RGB", (900, 1200), (150, 152, 156))
    d = ImageDraw.Draw(im)
    d.rectangle((300, 1000, 600, 1080), fill=(40, 40, 40))
    d.ellipse((400, 180, 500, 280), fill=(55, 60, 45))
    d.rounded_rectangle((385, 280, 515, 700), 40, fill=(55, 60, 45))
    d.rectangle((400, 700, 440, 1000), fill=(50, 54, 42))
    d.rectangle((460, 700, 500, 1000), fill=(50, 54, 42))
    im = im.filter(ImageFilter.GaussianBlur(2))
    im.save(path, quality=90)


for base in sys.argv[1:]:
    painting(f"{base}/a.jpg")
    obj(f"{base}/obj.jpg")
