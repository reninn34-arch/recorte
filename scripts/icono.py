"""Genera el ícono de Obsicut a partir del dibujo de la marca (build/obsicut-glifo.png).

Salida: build/icon.png (1024), build/icon.ico (16 a 256) y build/icon.icns (Mac).
Uso (desde la raíz del repo): python scripts/icono.py
La marca: rombo negro con onda sobre cuadrado redondeado lima (#C9FA14).
"""
from PIL import Image

LIME = (201, 250, 20, 255)
INK = (13, 13, 15, 255)
SS = 2  # supersampling
T = 1024 * SS

glifo = Image.open("build/obsicut-glifo.png").convert("L")  # blanco = dibujo
gw = T * 0.70
glifo = glifo.resize((int(gw), int(gw * glifo.height / glifo.width)), Image.LANCZOS)

margen = int(T * 0.04)
radio = int(T * 0.225)
fondo = Image.new("RGBA", (T, T), (0, 0, 0, 0))
cuadro = Image.new("RGBA", (T - 2 * margen, T - 2 * margen), LIME)
from PIL import ImageDraw  # noqa: E402

mascara = Image.new("L", cuadro.size, 0)
ImageDraw.Draw(mascara).rounded_rectangle([0, 0, cuadro.width - 1, cuadro.height - 1], radius=radio, fill=255)
fondo.paste(cuadro, (margen, margen), mascara)

tinta = Image.new("RGBA", glifo.size, INK)
x = (T - glifo.width) // 2
y = int(T * 0.47 - glifo.height / 2)
fondo.paste(tinta, (x, y), glifo)

icono = fondo.resize((1024, 1024), Image.LANCZOS)
icono.save("build/icon.png")
icono.save("build/icon.ico", sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
icono.save("build/icon.icns")
print("listo: build/icon.png, build/icon.ico, build/icon.icns")
