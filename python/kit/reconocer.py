"""La letra y los efectos de un texto de una referencia, MEDIDOS (no a ojo), para copiarlo como texto editable.

`kit.py letra-de` usa esto. Del cuadro de la referencia recorta el texto y:
- separa el relleno de la letra del fondo (y de la caja, si la hay) por colores;
- mide el contorno (grosor y color), la sombra (hacia dónde, cuánto y su color), el brillo (lo lejos que llega y su
  color), un degradado en la letra, el giro del renglón, el espacio entre letras y entre renglones;
- dibuja el MISMO texto con cada letra candidata (las de kit/fuentes/, las de la carpeta fuentes/ y, si Obsicut está
  abierto, las más usadas de Google Fonts en el grosor medido) y las compara con la de la referencia, forma contra forma;
- con la que gana, vuelve a pintar el texto con los efectos medidos y lo compara en color con la referencia: ese número
  («parecido») dice si el resultado se parece de verdad, sin que nadie tenga que mirar.
- Si se le da cuándo empieza a aparecer, mide también cómo entra (pop, sube, palabra a palabra, de borroso a nítido…).

Las medidas salen en las unidades del editor de Recorte (`tam`, `contorno`, `sombra`, `brillo`, `espaciado`… de "textos"
en la receta): el texto queda editable, con su letra y sus efectos.
"""
import json
import math
import os
import re
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

try:
    import cv2
except Exception:  # Sin OpenCV no se puede medir: se dice en claro al usarlo.
    cv2 = None

# La eme del editor: `tam` es el tamaño de la letra en fracción del ancho del cuadro, y el contorno, la sombra, el brillo y
# el espaciado se miden en fracciones de esa eme (exportar.ts: eme = tam × ancho).
LIMITE_TRAZO = 0.25
LIMITE_BRILLO = 0.5
# El brillo del editor llega hasta ≈ 1,86 × brillo × eme (un borde de 0,9 y un difuminado de 0,8, en emes): para pasar
# lo que se mide a su valor.
ALCANCE_BRILLO = 1.86

# Las familias de Google Fonts que más se ven en videos cortos, por cómo son. Se bajan solo para comparar (no entran en
# «Mis letras»); la que gana sí se trae.
GOOGLE = {
    'palo': ['Montserrat', 'Poppins', 'Inter', 'Roboto', 'Open Sans', 'Lato', 'Raleway', 'Work Sans', 'DM Sans', 'Manrope',
             'Outfit', 'Plus Jakarta Sans', 'League Spartan', 'Rubik', 'Nunito', 'Kanit', 'Archivo', 'Barlow', 'Lexend',
             'Sora', 'Space Grotesk', 'Urbanist', 'Syne', 'Figtree'],
    'estrecha': ['Oswald', 'Bebas Neue', 'Anton', 'Barlow Condensed', 'Roboto Condensed', 'Archivo Narrow', 'Teko',
                 'Saira Condensed', 'Big Shoulders Display', 'Fjalla One', 'League Gothic', 'Antonio', 'Pathway Gothic One'],
    'serifa': ['Playfair Display', 'DM Serif Display', 'Cormorant Garamond', 'Libre Baskerville', 'Lora', 'Merriweather',
               'Abril Fatface', 'Bodoni Moda', 'Cinzel', 'Prata', 'Fraunces', 'Instrument Serif', 'EB Garamond'],
    'manuscrita': ['Dancing Script', 'Great Vibes', 'Pacifico', 'Caveat', 'Satisfy', 'Allura', 'Sacramento', 'Parisienne',
                   'Kaushan Script', 'Permanent Marker', 'Shadows Into Light', 'Alex Brush', 'Yellowtail'],
    'display': ['Bangers', 'Luckiest Guy', 'Fredoka', 'Baloo 2', 'Titan One', 'Bungee', 'Righteous', 'Lilita One',
                'Rubik Mono One', 'Bowlby One', 'Russo One', 'Chango', 'Dela Gothic One'],
}
# Las que trae Obsicut, por cómo son (para saber qué grupo de Google probar).
TIPO_KIT = {
    'manuscrita': {'allura', 'cookie', 'courgette', 'greatvibes', 'kaushanscript', 'mrdafoe', 'pacifico', 'pinyonscript',
                   'playball', 'sacramento', 'gochihand', 'handlee', 'indieflower', 'patrickhand', 'lobster', 'oleoscript',
                   'berkshireswash', 'knewave', 'amaticsc'},
    'serifa': {'abrilfatface', 'playfairdisplay', 'italiana', 'rozhaone', 'yesevaone', 'alfaslabone', 'shrikhand',
               'sonsieone'},
    'estrecha': {'bebasneue', 'anton', 'fjallaone', 'passionone', 'londrinasolid', 'amaticsc'},
    'palo': {'figtree', 'archivoblack', 'russoone', 'secularone', 'sansita'},
}


def _hex(rgb):
    return '#%02x%02x%02x' % tuple(int(max(0, min(255, round(float(v))))) for v in rgb)


def _lab(rgb):
    """Lab de OpenCV (8 bits) en float: L 0–255, a y b centrados en 128. Las distancias valen como «cuánto se nota»."""
    return cv2.cvtColor(np.ascontiguousarray(rgb, dtype=np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)


def _de(a, b):
    return float(np.linalg.norm(np.asarray(a, np.float32) - np.asarray(b, np.float32)))


# ---------------------------------------------------------------------------
# Leer el video
# ---------------------------------------------------------------------------

def fotograma(ffmpeg, ruta, segundo):
    """El cuadro de ese segundo (o la imagen, si es una foto), en RGB."""
    if ruta.lower().endswith(('.png', '.jpg', '.jpeg', '.webp', '.bmp')):
        return np.asarray(Image.open(ruta).convert('RGB'))
    r = subprocess.run([ffmpeg, '-v', 'error', '-ss', f'{max(0.0, segundo):.3f}', '-i', ruta, '-frames:v', '1',
                        '-f', 'image2pipe', '-vcodec', 'png', '-'], capture_output=True)
    if r.returncode != 0 or not r.stdout:
        raise SystemExit(f'No pude sacar el cuadro del segundo {segundo} de {ruta}.')
    import io
    return np.asarray(Image.open(io.BytesIO(r.stdout)).convert('RGB'))


def cuadros(ffmpeg, ruta, desde, hasta, caja_px, fps=20):
    """Los cuadros de la zona entre dos segundos (para ver cómo entra el texto)."""
    x0, y0, x1, y1 = caja_px
    w, h = x1 - x0, y1 - y0
    r = subprocess.run([ffmpeg, '-v', 'error', '-ss', f'{max(0.0, desde):.3f}', '-t', f'{max(0.05, hasta - desde):.3f}',
                        '-i', ruta, '-vf', f'fps={fps},crop={w}:{h}:{x0}:{y0}:exact=1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'],
                       capture_output=True)
    n = len(r.stdout) // (w * h * 3)
    return [np.frombuffer(r.stdout, np.uint8, w * h * 3, i * w * h * 3).reshape(h, w, 3) for i in range(n)]


def zona_sola(rgb):
    """La zona con texto del cuadro (x0, y0, x1, y1 en fracciones): los bordes nítidos y apretados de las letras,
    juntados en renglones; gana el bloque con más letra. Si no se ve claro, se prueba la detección de `analizar`."""
    H, W = rgb.shape[:2]
    w = 360
    h = max(1, int(round(H * w / W)))
    chico = cv2.resize(rgb, (w, h), interpolation=cv2.INTER_AREA)
    lab = _lab(chico).astype(np.float32)
    cambio = np.sqrt(sum(cv2.Sobel(lab[..., i], cv2.CV_32F, 1, 0) ** 2 + cv2.Sobel(lab[..., i], cv2.CV_32F, 0, 1) ** 2
                         for i in range(3)))
    corte = max(60.0, float(np.median(cambio)) * 6)
    bordes = (cambio > corte).astype(np.uint8)
    unido = cv2.morphologyEx(bordes, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (max(9, w // 30), 5)))
    n, comp, est, _ = cv2.connectedComponentsWithStats(unido, 8)
    cajas = []
    for i in range(1, n):
        x, y, cw, ch, area = est[i]
        if ch < h * 0.012 or ch > h * 0.25 or cw < max(w * 0.08, ch * 1.5):
            continue
        densidad = float(bordes[y:y + ch, x:x + cw].mean())
        if not 0.08 < densidad < 0.7:
            continue
        cajas.append([x, y, x + cw, y + ch, densidad * cw * ch])
    if not cajas:
        import analizar
        gris = cv2.cvtColor(chico, cv2.COLOR_RGB2GRAY)
        return analizar.caja_texto(analizar.renglones(gris))
    cajas.sort(key=lambda c: -c[4])
    x0, y0, x1, y1, _ = cajas[0]
    # Los renglones de arriba y abajo del mismo bloque (se tocan casi y se cruzan a lo ancho).
    cambiado = True
    while cambiado:
        cambiado = False
        for c in cajas[1:]:
            alto = max(y1 - y0, c[3] - c[1])
            junto = c[1] < y1 + alto * 0.8 and c[3] > y0 - alto * 0.8
            cruza = min(x1, c[2]) - max(x0, c[0]) > 0.3 * min(x1 - x0, c[2] - c[0])
            if junto and cruza and not (c[0] >= x0 and c[2] <= x1 and c[1] >= y0 and c[3] <= y1):
                x0, y0, x1, y1 = min(x0, c[0]), min(y0, c[1]), max(x1, c[2]), max(y1, c[3])
                cambiado = True
    mx, my = 0.04 * w, (y1 - y0) * 0.6
    return (max(0.0, (x0 - mx) / w), max(0.0, (y0 - my) / h), min(1.0, (x1 + mx) / w), min(1.0, (y1 + my) / h))


# ---------------------------------------------------------------------------
# Separar la letra
# ---------------------------------------------------------------------------

def _fondo(rgb, lab):
    """El color del fondo: lo que hay en el borde del recorte (el texto no lo toca si la zona tiene margen)."""
    borde = np.concatenate([lab[:2].reshape(-1, 3), lab[-2:].reshape(-1, 3), lab[:, :2].reshape(-1, 3), lab[:, -2:].reshape(-1, 3)])
    borde_rgb = np.concatenate([rgb[:2].reshape(-1, 3), rgb[-2:].reshape(-1, 3), rgb[:, :2].reshape(-1, 3), rgb[:, -2:].reshape(-1, 3)])
    fondo = np.median(borde, axis=0)
    ruido = float(np.percentile(np.linalg.norm(borde - fondo, axis=1), 90))
    return fondo, np.median(borde_rgb, axis=0), ruido


def _grupos(lab, mascara, k=4):
    """Los colores de lo que no es fondo, agrupados (k-medias); los muy parecidos se juntan. Devuelve etiquetas (−1 fondo)."""
    px = lab[mascara]
    etiquetas = np.full(mascara.shape, -1, np.int32)
    if len(px) < 20:
        return etiquetas, []
    muestra = px if len(px) <= 30000 else px[np.random.default_rng(1).choice(len(px), 30000, replace=False)]
    k = min(k, len(muestra))
    criterio = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5)
    cv2.setRNGSeed(1)
    _, _, centros = cv2.kmeans(muestra.astype(np.float32), k, None, criterio, 3, cv2.KMEANS_PP_CENTERS)
    # Juntar los centros que casi no se distinguen (la letra no se parte en dos por el antialias).
    union = list(range(len(centros)))
    for i in range(len(centros)):
        for j in range(i):
            if _de(centros[i], centros[j]) < 14:
                union[i] = union[j]
    finales = sorted(set(union))
    centros_f = np.array([centros[[u == f for u in union]].mean(axis=0) for f in finales], np.float32)
    d = np.linalg.norm(px[:, None, :] - centros_f[None], axis=2)
    etiquetas[mascara] = d.argmin(axis=1)
    return etiquetas, centros_f


def _rellena_rect(m):
    ys, xs = np.nonzero(m)
    if not len(xs):
        return 0.0, None
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    return m[y0:y1, x0:x1].mean(), (x0, y0, x1, y1)


def separar(rgb):
    """El relleno de la letra (máscara), el fondo detrás del texto y la caja si la hay."""
    lab = _lab(rgb)
    fondo, fondo_rgb, ruido = _fondo(rgb, lab)
    dist = np.linalg.norm(lab - fondo, axis=2)
    umbral = max(20.0, ruido * 1.5)
    primer = dist > umbral
    if primer.mean() < 0.004:
        raise SystemExit('No veo texto en esa zona: el texto tiene que contrastar con lo de alrededor. Pasa --zona con '
                         'margen alrededor del texto (x0,y0,x1,y1 en fracciones del cuadro).')
    caja = None
    etiquetas, centros = _grupos(lab, primer)
    # Una caja detrás del texto: un grupo grande que llena casi todo su rectángulo. Lo de dentro se mide contra ella.
    for g in range(len(centros)):
        m = etiquetas == g
        lleno, rect = _rellena_rect(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0)
        if rect and lleno > 0.85 and m.sum() > primer.sum() * 0.35:
            x0, y0, x1, y1 = rect
            if (x1 - x0) * (y1 - y0) < rgb.shape[0] * rgb.shape[1] * 0.97:
                caja = {'color': _hex(np.median(rgb[m], axis=0)), 'rect': rect}
                fondo = centros[g]
                fondo_rgb = np.median(rgb[m], axis=0)
                dentro = np.zeros_like(primer)
                dentro[y0:y1, x0:x1] = True
                dist = np.linalg.norm(lab - fondo, axis=2)
                primer = (dist > max(20.0, float(np.percentile(dist[m], 90)) * 1.5)) & dentro
                etiquetas, centros = _grupos(lab, primer)
                break
    profundo = cv2.distanceTransform(primer.astype(np.uint8), cv2.DIST_L2, 3)
    # El relleno es de un solo color (por dentro casi no cambia; un brillo, en cambio, se va apagando), no toca el fondo
    # en casi todo su borde (lo envuelven el contorno o el brillo) y, entre los que quedan, es el que va más adentro.
    lab32 = lab.astype(np.float32)
    cambio = np.sqrt(sum(cv2.Sobel(lab32[..., i], cv2.CV_32F, 1, 0) ** 2 + cv2.Sobel(lab32[..., i], cv2.CV_32F, 0, 1) ** 2
                         for i in range(3)))
    validos = [g for g in range(len(centros)) if (etiquetas == g).sum() >= primer.sum() * 0.08]
    datos = {}
    for g in validos:
        m = etiquetas == g
        anillo = (cv2.dilate(m.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & ~m
        datos[g] = (float((~primer[anillo]).mean()) if anillo.any() else 1.0, float(np.median(cambio[m])),
                    float(profundo[m].mean()))
    parejos = [g for g in validos if datos[g][1] <= 5.0] or validos
    adentro = [g for g in parejos if datos[g][0] < 0.3] or parejos
    relleno = max(adentro, key=lambda g: datos[g][2]) if adentro else None
    if relleno is None:
        raise SystemExit('No pude separar la letra del fondo en esa zona.')
    letra = etiquetas == relleno
    # Sin motas sueltas.
    n, comp, est, _ = cv2.connectedComponentsWithStats(letra.astype(np.uint8), 8)
    minimo = max(4, letra.sum() * 0.002)
    limpia = np.isin(comp, [i for i in range(1, n) if est[i, cv2.CC_STAT_AREA] >= minimo])
    return {'letra': limpia, 'algo': primer, 'lab': lab, 'fondo': fondo, 'fondo_rgb': fondo_rgb, 'umbral': umbral, 'caja': caja}


def giro(mascara):
    """El giro del renglón en grados, a favor del reloj (0 si va derecho). Se busca el ángulo que deja más marcados los
    renglones (las filas de la letra se juntan en bandas nítidas: la línea base y la altura de las minúsculas), que no se
    deja engañar por las colas de una letra manuscrita como el eje largo de los puntos."""
    ys, xs = np.nonzero(mascara)
    if len(xs) < 30:
        return 0.0
    m = mascara[ys.min():ys.max() + 1, xs.min():xs.max() + 1].astype(np.float32)
    lado = int(max(m.shape) * 1.2) + 4
    lienzo = np.zeros((lado, lado), np.float32)
    oy, ox = (lado - m.shape[0]) // 2, (lado - m.shape[1]) // 2
    lienzo[oy:oy + m.shape[0], ox:ox + m.shape[1]] = m

    def nitidez(ang):
        rot = cv2.warpAffine(lienzo, cv2.getRotationMatrix2D((lado / 2, lado / 2), ang, 1.0), (lado, lado))
        filas = rot.sum(axis=1)
        return float((np.diff(filas) ** 2).sum())

    angulos = np.arange(-20, 20.01, 1.0)
    notas = [nitidez(a) for a in angulos]
    mejor = float(angulos[int(np.argmax(notas))])
    finos = np.arange(mejor - 1, mejor + 1.01, 0.25)
    notas_f = [nitidez(a) for a in finos]
    mejor = float(finos[int(np.argmax(notas_f))])
    # Solo si de verdad marca más que derecho: un texto recto da casi lo mismo en ángulos chicos.
    if abs(mejor) < 1.0 or max(notas_f) < nitidez(0.0) * 1.15:
        return 0.0
    # Girar en contra del reloj `mejor` grados lo endereza: el texto estaba girado eso mismo a favor del reloj.
    return mejor


def enderezar(rgb, grados):
    h, w = rgb.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), grados, 1.0)
    return cv2.warpAffine(rgb, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def renglones_de(letra, cuantos):
    """Las bandas de filas de cada renglón (de arriba abajo). Si se esperan `cuantos`, se toman los mayores huecos."""
    filas = letra.any(axis=1)
    ys = np.nonzero(filas)[0]
    if not len(ys):
        return []
    bandas, ini = [], ys[0]
    for a, b in zip(ys[:-1], ys[1:]):
        if b - a > 1:
            bandas.append((ini, a + 1))
            ini = b
    bandas.append((ini, ys[-1] + 1))
    # Las motas de acentos o puntos sueltos se juntan con su renglón: quedan los `cuantos` más altos, unidos por cercanía.
    while len(bandas) > max(1, cuantos):
        huecos = [bandas[i + 1][0] - bandas[i][1] for i in range(len(bandas) - 1)]
        i = int(np.argmin(huecos))
        bandas[i:i + 2] = [(bandas[i][0], bandas[i + 1][1])]
    return bandas


# ---------------------------------------------------------------------------
# Dibujar una letra candidata
# ---------------------------------------------------------------------------

def abrir_letra(ruta, tam, peso=None):
    f = ImageFont.truetype(ruta, tam)
    if peso:
        try:
            f.set_variation_by_axes([peso])
        except Exception:
            pass
    return f


def dibujar(f, texto, espaciado=0.0, tam=None):
    """El texto en blanco sobre negro (máscara 0–1), recortado a lo que se ve. `espaciado` en emes, como el editor."""
    tam = tam or f.size
    ancho = int(f.getlength(texto) + abs(espaciado) * tam * len(texto) + tam * 2)
    im = Image.new('L', (max(8, ancho), int(tam * 2.4)), 0)
    d = ImageDraw.Draw(im)
    if abs(espaciado) < 0.005:
        d.text((tam, tam * 0.4), texto, font=f, fill=255)
    else:
        for i, ch in enumerate(texto):
            d.text((tam + f.getlength(texto[:i]) + i * espaciado * tam, tam * 0.4), ch, font=f, fill=255)
    a = np.asarray(im, np.float32) / 255
    caja = im.getbbox()
    if not caja:
        return None
    x0, y0, x1, y1 = caja
    return a[y0:y1, x0:x1]


def _suave(a, sigma):
    return cv2.GaussianBlur(a.astype(np.float32), (0, 0), sigma)


def _ncc(a, b):
    a = a - a.mean()
    b = b - b.mean()
    den = math.sqrt(float((a * a).sum()) * float((b * b).sum()))
    return float((a * b).sum()) / den if den > 0 else 0.0


def grosor(m):
    """El grosor medio del trazo (px): el doble de la distancia al borde en la cresta de cada trazo."""
    d = cv2.distanceTransform((m > 0.5).astype(np.uint8), cv2.DIST_L2, 3)
    cresta = (d >= cv2.dilate(d, np.ones((3, 3), np.uint8))) & (d > 0.5)
    return float(d[cresta].mean() * 2) if cresta.any() else 0.0


def comparar_forma(objetivo, f, texto, alto_max=72):
    """Qué tanto se parece la letra `f` escribiendo `texto` a la máscara `objetivo` (−1 a 1), con el espaciado que
    hace falta para el mismo ancho (en emes) y el tamaño de la eme en px del objetivo."""
    h_t, w_t = objetivo.shape
    escala_t = min(1.0, alto_max / h_t)
    obj = cv2.resize(objetivo.astype(np.float32), (max(4, int(round(w_t * escala_t))), max(4, int(round(h_t * escala_t)))),
                     interpolation=cv2.INTER_AREA)
    r = dibujar(f, texto)
    if r is None or r.shape[0] < 3:
        return None
    k = obj.shape[0] / r.shape[0]
    huecos = max(1, len(texto) - 1)
    esp = (obj.shape[1] - r.shape[1] * k) / (huecos * f.size * k)
    esp = float(np.clip(esp, -0.08, 0.5))
    if abs(esp) > 0.015:
        r2 = dibujar(f, texto, esp)
        if r2 is not None:
            r = r2
            k = obj.shape[0] / r.shape[0]
    rr = cv2.resize(r, (obj.shape[1], obj.shape[0]), interpolation=cv2.INTER_AREA)
    s = max(1.0, obj.shape[0] * 0.035)
    forma = _ncc(_suave(obj, s), _suave(rr, s))
    tinta = abs(float(rr.mean()) - float(obj.mean())) / max(0.05, float(obj.mean()))
    puntos = forma - 0.5 * min(1.0, tinta) - 1.2 * max(0.0, abs(esp) - 0.06)
    eme = f.size * h_t / r.shape[0]  # la eme en px del objetivo
    return {'puntos': puntos, 'forma': forma, 'espaciado': round(esp, 3) if abs(esp) > 0.015 else 0.0, 'eme': eme}


def grosor_relativo(objetivo):
    return grosor(objetivo) / max(1, objetivo.shape[0])


def peso_parecido(objetivo, texto, figtree):
    """El grosor (100–900) que más se parece al del texto, medido con una letra variable de referencia (Figtree)."""
    meta = grosor_relativo(objetivo)
    if not figtree or not os.path.isfile(figtree):
        return 700 if meta > 0.12 else 400
    mejor, peso = 9e9, 400
    for p in range(300, 1000, 100):
        f = abrir_letra(figtree, 120, p)
        r = dibujar(f, texto)
        if r is None:
            continue
        r = cv2.resize(r, (max(4, int(r.shape[1] * objetivo.shape[0] / r.shape[0])), objetivo.shape[0]))
        d = abs(grosor_relativo(r) - meta)
        if d < mejor:
            mejor, peso = d, p
    return peso


def inclinacion(m):
    """Lo inclinada que va la letra (grados; > 0 a la derecha, como una cursiva): el corte que deja los trazos más rectos."""
    h, w = m.shape
    mejor, ang = -1.0, 0.0
    for a in range(-6, 26, 2):
        t = math.tan(math.radians(a))
        M = np.float32([[1, t, -t * h / 2], [0, 1, 0]])
        r = cv2.warpAffine(m.astype(np.float32), M, (w, h))
        col = r.sum(axis=0)
        v = float(np.var(col))
        if v > mejor:
            mejor, ang = v, float(a)
    return ang


# ---------------------------------------------------------------------------
# Los efectos
# ---------------------------------------------------------------------------

def efectos(rgb, sep, eme):
    """Contorno, brillo, sombra, degradado y color de la letra, medidos alrededor del relleno. Tamaños en px."""
    lab, letra, fondo = sep['lab'], sep['letra'], sep['fondo']
    adentro = cv2.distanceTransform(letra.astype(np.uint8), cv2.DIST_L2, 3)
    nucleo = letra & (adentro >= 1.5)
    if nucleo.sum() < 20:
        nucleo = letra
    color = np.median(rgb[nucleo], axis=0)
    color_lab = np.median(lab[nucleo], axis=0)
    r = {'color': _hex(color)}
    # Degradado: arriba contra abajo y izquierda contra derecha de la letra.
    ys, xs = np.nonzero(nucleo)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    partes = {
        'de arriba abajo': (ys < y0 + (y1 - y0) * 0.3, ys > y1 - (y1 - y0) * 0.3),
        'de izquierda a derecha': (xs < x0 + (x1 - x0) * 0.25, xs > x1 - (x1 - x0) * 0.25),
    }
    mayor = None
    for nombre, (a, b) in partes.items():
        if a.sum() > 10 and b.sum() > 10:
            ca, cb = np.median(lab[ys[a], xs[a]], axis=0), np.median(lab[ys[b], xs[b]], axis=0)
            d = _de(ca, cb)
            if d > 18 and (not mayor or d > mayor[0]):
                mayor = (d, nombre, _hex(np.median(rgb[ys[a], xs[a]], axis=0)), _hex(np.median(rgb[ys[b], xs[b]], axis=0)))
    if mayor:
        r['degradado'] = {'direccion': mayor[1], 'de': mayor[2], 'a': mayor[3]}
    fuera = cv2.distanceTransform((~letra).astype(np.uint8), cv2.DIST_L2, 3)
    alcance = int(max(6, min(eme * 0.9, 120)))
    perfil, colores, cols_rgb = [], [], []
    for d in range(1, alcance + 1):
        anillo = (fuera > d - 1) & (fuera <= d)
        if anillo.sum() < 8:
            break
        # Lo que hay todo alrededor (percentil 30): un contorno o un brillo rodean la letra; una sombra va de un lado.
        de = np.linalg.norm(lab[anillo] - fondo, axis=1)
        perfil.append(float(np.percentile(de, 30)))
        lejos = de >= np.percentile(de, 30)
        colores.append(np.median(lab[anillo][lejos], axis=0))
        cols_rgb.append(np.median(rgb[anillo][lejos], axis=0))
    perfil = np.array(perfil)
    usado = 0
    # Contorno: los anillos de justo afuera tienen un color propio (ni la letra ni el fondo), parejo, y se acaba de golpe.
    if len(perfil) >= 3 and perfil[1] > max(25.0, sep['umbral']) and _de(colores[1], color_lab) > 14:
        base = colores[1]
        w = 1
        while w < len(perfil) and _de(colores[w], base) < 22 and perfil[w] > perfil[1] * 0.6:
            w += 1
        resto = perfil[w:w + max(3, int(w * 0.6) + 2)]
        de_golpe = len(resto) == 0 or resto.min() < perfil[1] * 0.35
        if de_golpe and w >= 1:
            r['contorno_px'] = float(w)
            r['color_contorno'] = _hex(np.median(np.array(cols_rgb[1:max(2, w)]), axis=0))
            usado = w
    # Brillo: después (del contorno o de la letra), un halo que se apaga poco a poco.
    if len(perfil) > usado + 3:
        p0 = perfil[usado] if usado < len(perfil) else 0
        if p0 > max(12.0, sep['umbral'] * 0.6):
            fin = usado
            while fin < len(perfil) and perfil[fin] > p0 * 0.15:
                fin += 1
            if fin - usado >= 3 and (fin >= len(perfil) or perfil[min(fin, len(perfil) - 1)] < p0 * 0.3):
                c = np.array(cols_rgb[usado])
                fondo_rgb = np.asarray(sep['fondo_rgb'], np.float32)
                c = np.clip(fondo_rgb + (c - fondo_rgb) / 0.75, 0, 255)  # el primer anillo ya viene mezclado con el fondo
                r['brillo_px'] = float(fin - usado)
                r['color_brillo'] = _hex(c)
                usado_brillo = fin
            else:
                usado_brillo = usado
        else:
            usado_brillo = usado
    else:
        usado_brillo = usado
    # Sombra: lo que sobra (ni letra, ni contorno, ni brillo) y queda corrido hacia un lado de la letra.
    cuerpo = letra | (fuera <= usado + 1)
    sobra = sep['algo'] & ~cuerpo & ~((fuera <= usado_brillo + 1) & ('brillo_px' in r))
    if sobra.sum() > cuerpo.sum() * 0.04:
        esc = min(1.0, 90.0 / max(1, letra.shape[0]))
        cu = cv2.resize(cuerpo.astype(np.uint8), None, fx=esc, fy=esc, interpolation=cv2.INTER_NEAREST) > 0
        so = cv2.resize(sobra.astype(np.uint8), None, fx=esc, fy=esc, interpolation=cv2.INTER_NEAREST) > 0
        lim = int(max(2, min(30, eme * esc * 0.35)))
        mejor = (0.0, 0, 0)
        h, w = cu.shape
        for dy in range(-lim, lim + 1):
            for dx in range(-lim, lim + 1):
                if dx == 0 and dy == 0:
                    continue
                corrido = np.zeros_like(cu)
                corrido[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)] = cu[max(0, -dy):h - max(0, dy), max(0, -dx):w - max(0, dx)]
                visible = corrido & ~cu
                inter = (visible & so).sum()
                union = (visible | so).sum()
                if union and inter / union > mejor[0]:
                    mejor = (inter / union, dx, dy)
        if mejor[0] > 0.3:
            _, dx, dy = mejor
            r['sombra_px'] = (dx / esc, dy / esc)
            r['color_sombra'] = _hex(np.median(rgb[sobra], axis=0))
            r['sombra_parecido'] = round(mejor[0], 2)
    # Un «brillo» que es el borde de la sombra (mismo color) o de un par de px no es brillo.
    if 'brillo_px' in r:
        if r['brillo_px'] < max(3.0, eme * 0.04) or ('color_sombra' in r and _de(_lab(np.array([[[int(r['color_brillo'][i:i + 2], 16) for i in (1, 3, 5)]]], np.uint8))[0, 0],
                                                                                      _lab(np.array([[[int(r['color_sombra'][i:i + 2], 16) for i in (1, 3, 5)]]], np.uint8))[0, 0]) < 30):
            r.pop('brillo_px')
            r.pop('color_brillo')
    return r


# ---------------------------------------------------------------------------
# Pintar el resultado y compararlo en color
# ---------------------------------------------------------------------------

def pintar(f, texto, estilo, eme, espaciado, tam_lienzo, fondo_rgb, pos):
    """El texto con sus efectos, como lo haría el editor, sobre el color del fondo (para comparar)."""
    W, H = tam_lienzo
    lienzo = Image.new('RGB', (W, H), tuple(int(v) for v in fondo_rgb))
    capa_m = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(capa_m)
    x, y = pos

    def escribir(dib, dx=0, dy=0, **kw):
        if abs(espaciado) < 0.005:
            dib.text((x + dx, y + dy), texto, font=f, **kw)
        else:
            for i, ch in enumerate(texto):
                dib.text((x + dx + f.getlength(texto[:i]) + i * espaciado * eme, y + dy), ch, font=f, **kw)

    def col(h):
        return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

    if estilo.get('brillo'):
        b = estilo['brillo'] * eme  # como el editor: un borde de 0,9 y un difuminado de 0,8 (en brillo × eme)
        m = Image.new('L', (W, H), 0)
        escribir(ImageDraw.Draw(m), fill=255, stroke_width=max(1, int(round(b * 0.9))), stroke_fill=255)
        m = m.filter(ImageFilter.GaussianBlur(max(1.0, b * 0.8 / 2)))
        lienzo.paste(Image.new('RGB', (W, H), col(estilo.get('color_brillo', '#ffd23f'))), (0, 0), m.point(lambda v: int(v * 0.75)))
    if estilo.get('sombra'):
        s = estilo['sombra'] * eme
        m = Image.new('L', (W, H), 0)
        escribir(ImageDraw.Draw(m), dx=s, dy=s, fill=255, stroke_width=int(round(estilo.get('contorno', 0) * eme)), stroke_fill=255)
        lienzo.paste(Image.new('RGB', (W, H), col(estilo.get('color_sombra', '#000000'))), (0, 0), m)
    if estilo.get('contorno'):
        m = Image.new('L', (W, H), 0)
        escribir(ImageDraw.Draw(m), fill=255, stroke_width=max(1, int(round(estilo['contorno'] * eme))), stroke_fill=255)
        lienzo.paste(Image.new('RGB', (W, H), col(estilo.get('color_contorno', '#000000'))), (0, 0), m)
    escribir(d, fill=255)
    lienzo.paste(Image.new('RGB', (W, H), col(estilo.get('color', '#ffffff'))), (0, 0), capa_m)
    return np.asarray(lienzo), np.asarray(capa_m) > 127


def parecido_color(ref, nuestro, zona):
    """0–1: la parte de los píxeles con texto (en cualquiera de los dos) que tienen casi el mismo color (1 = igual)."""
    if not zona.any():
        return 0.0
    a, b = _lab(ref)[zona], _lab(nuestro)[zona]
    return float((np.linalg.norm(a - b, axis=1) < 25).mean())


# ---------------------------------------------------------------------------
# Cómo entra
# ---------------------------------------------------------------------------

def como_entra(frames, final, fondo_lab, umbral, palabras):
    """De los cuadros de la entrada, la animación del editor que más se le parece, con lo medido."""
    if not frames:
        return None
    lab_f = _lab(final)
    d_f = np.linalg.norm(lab_f - fondo_lab, axis=2)
    m_f = d_f > umbral
    if m_f.sum() < 20:
        return None
    zona = cv2.dilate(m_f.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0

    def caja(m):
        ys, xs = np.nonzero(m)
        return (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1) if len(xs) > 10 else None

    def forma(d, donde=None):
        """Cuánto se parece al final quitando el contraste: un fundido da casi 1 (es la misma letra, más tenue); un
        desenfoque o una letra que se mueve, menos. Con `donde`, solo en ese trozo (lo que ya se ve)."""
        z = zona if donde is None else zona & donde
        if z.sum() < 20:
            return 0.0
        a, b = d[z] - d[z].mean(), d_f[z] - d_f[z].mean()
        den = float(np.sqrt((a * a).sum() * (b * b).sum()))
        return float((a * b).sum()) / den if den else 0.0

    cf = caja(m_f)
    wf, hf = cf[2] - cf[0], cf[3] - cf[1]
    cxf, cyf = (cf[0] + cf[2]) / 2, (cf[1] + cf[3]) / 2
    medidas = []
    for fr in frames:
        d = np.linalg.norm(_lab(fr) - fondo_lab, axis=2)
        m = d > umbral
        c = caja(m)
        if not c:
            medidas.append(None)
            continue
        trozo = np.zeros_like(m)
        trozo[c[1]:c[3], c[0]:c[2]] = True
        medidas.append({'area': m.sum() / m_f.sum(), 'w': (c[2] - c[0]) / wf, 'h': (c[3] - c[1]) / hf,
                        'cx': ((c[0] + c[2]) / 2 - cxf) / wf, 'cy': ((c[1] + c[3]) / 2 - cyf) / hf,
                        'x0': (c[0] - cf[0]) / wf, 'forma': forma(d), 'en_su_sitio': forma(d, trozo)})
    vistos = [x for x in medidas if x and x['area'] > 0.05]
    if len(vistos) < 2:
        return {'animacion': None, 'nota': 'El texto aparece de golpe (o entra antes de --entra).'}
    p = vistos[0]
    anchos = [x['w'] for x in vistos]
    saltos = sum(1 for a, b in zip(anchos[:-1], anchos[1:]) if b - a > 0.04)
    dicho = {'primer_cuadro': {k: round(v, 2) for k, v in p.items()}, 'cuadros': len(vistos)}
    if p['w'] < 0.75 and p['h'] > 0.8 and abs(p['x0']) < 0.08 and p['en_su_sitio'] >= 0.35:
        # Aparece por partes, de izquierda a derecha, cada parte ya en su sitio (si se moviera, sería una que entra).
        anim = 'palabras' if palabras > 1 and saltos <= palabras + 1 else 'maquina'
        if palabras > 1 and p['en_su_sitio'] < 0.75:
            anim = 'palabras-desenfoque'
    elif p['cy'] > 0.15:
        anim = 'subir'
    elif p['cx'] < -0.15:
        anim = 'izquierda'
    elif p['cx'] > 0.15:
        anim = 'derecha'
    elif p['w'] > 1.2 and p['h'] < 1.15:
        anim = 'juntar'
    elif p['h'] > 1.2:
        anim = 'zoom'
    elif p['h'] < 0.8:
        anim = 'pop'
    elif p['h'] < 0.97:
        anim = 'rotulo'
    elif p['forma'] < 0.85:
        anim = 'desenfoque'
    else:
        anim = None
        dicho['nota'] = 'Aparece sin moverse (fundido o de golpe): sin animación, o "rotulo" si quieres que crezca un poco.'
    dicho['animacion'] = anim
    return dicho


def _ruido(d_f):
    """Lo que se aleja del color de fondo el fondo mismo (su degradado y su grano), fuera de la letra del cuadro final."""
    letra = d_f > np.percentile(d_f, 75)
    fuera = ~cv2.dilate(letra.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool) if cv2 is not None else ~letra
    return float(np.percentile(d_f[fuera], 90)) if fuera.sum() > 50 else float(np.percentile(d_f, 25))


def _perfil(d, ruido):
    """El texto de un cuadro medido por su «masa» (lo que se aleja del fondo, sin el ruido): cuánta hay, su ancho y su
    alto (del 5 al 95 % de la masa, así no cambian si el texto se funde), su centro, su giro y su nitidez."""
    w = np.maximum(0.0, d - ruido).astype(np.float32)
    masa = float(w.sum())
    if masa < 50:
        return None
    px, py = w.sum(axis=0), w.sum(axis=1)

    def ancho(perfil):
        c = np.cumsum(perfil) / perfil.sum()
        return float(np.searchsorted(c, 0.95) - np.searchsorted(c, 0.05) + 1)

    ys, xs = np.indices(w.shape, dtype=np.float32)
    cx, cy = float((w * xs).sum() / masa), float((w * ys).sum() / masa)
    sxx = float((w * (xs - cx) ** 2).sum() / masa)
    syy = float((w * (ys - cy) ** 2).sum() / masa)
    sxy = float((w * (xs - cx) * (ys - cy)).sum() / masa)
    lap = cv2.Laplacian(w, cv2.CV_32F) if cv2 is not None else w - np.roll(w, 1, 0)
    return {'masa': masa, 'w': ancho(px), 'h': ancho(py), 'cx': cx, 'cy': cy,
            'giro': math.degrees(0.5 * math.atan2(2 * sxy, sxx - syy)), 'nitidez': float(np.abs(lap).sum()) / masa}


def _relativos(frames, final, fondo_lab, plato=None):
    """Cada cuadro comparado con el final (el texto entero y quieto): escala, opacidad, giro de más, nitidez y
    desplazamiento. None en los cuadros sin texto. Con `plato` (un cuadro del mismo sitio sin el texto), cada cuadro se
    compara con él píxel a píxel, no con el color de fondo: así un texto que se funde sobre un degradado se mide bien."""
    ref = _lab(plato) if plato is not None else fondo_lab
    d_f = np.linalg.norm(_lab(final) - ref, axis=2)
    ruido = _ruido(d_f)
    f0 = _perfil(d_f, ruido)
    if not f0:
        return None, []
    salida = []
    b = d_f - d_f.mean()
    nb = float(np.sqrt((b * b).sum())) or 1.0
    for fr in frames:
        d = np.linalg.norm(_lab(fr) - ref, axis=2)
        p = _perfil(d, ruido)
        if not p:
            salida.append(None)
            continue
        # Cuánto se parece al final sin contar el contraste: un fundido sigue en 1; un desenfoque, no.
        a = d - d.mean()
        forma = float((a * b).sum()) / (float(np.sqrt((a * a).sum())) * nb or 1.0)
        ew, eh = p['w'] / f0['w'], p['h'] / f0['h']
        salida.append({'escala': ew, 'alto': eh, 'opacidad': p['masa'] / f0['masa'] / max(0.05, ew * eh),
                       'giro': p['giro'] - f0['giro'], 'nitidez': p['nitidez'] / f0['nitidez'], 'forma': forma,
                       'dx': (p['cx'] - f0['cx']) / f0['w'], 'dy': (p['cy'] - f0['cy']) / f0['h']})
    return f0, salida


def como_sale(frames, final, fondo_lab, fps, desde):
    """Cómo se va el texto (los cuadros desde que empieza a irse; `desde` es el segundo del primero): la salida del
    editor que más se le parece (fundido, encoger, agrandar, desenfoque), cuánto dura y cuándo se fue del todo."""
    f0, m = _relativos(frames, final, fondo_lab)
    if not f0 or not m:
        return None
    op = [x['opacidad'] if x else 0.0 for x in m]
    fuera = next((i for i, v in enumerate(op) if v < 0.08), None)
    if fuera is None:
        return {'salida': None, 'nota': 'No se va en el segundo y pico después de --sale: pasa el segundo en que empieza a irse.'}
    # Lo que queda cuando ya se fue es el fondo de verdad (un degradado, una foto): se mide otra vez contra él.
    despues = frames[fuera + 2:fuera + 8] or frames[fuera:fuera + 1]
    plato = np.median(np.stack(despues), axis=0).astype(np.uint8)
    f1, m1 = _relativos(frames, final, fondo_lab, plato)
    if f1 and m1:
        f0, m = f1, m1
        op = [x['opacidad'] if x else 0.0 for x in m]
        fuera = next((i for i, v in enumerate(op) if v < 0.05), fuera)
    entero = max([i for i in range(fuera) if op[i] >= 0.9] or [-1])
    if entero < 0:
        return {'salida': None, 'nota': 'Ya se estaba yendo en --sale: pasa un segundo un poco antes.'}
    if fuera - entero <= 1:
        return {'salida': None, 'dur_salida': 0.0, 'hasta': round(desde + fuera / fps, 2),
                'nota': 'Se va de golpe, sin salida.'}
    medio = [x for x in m[entero + 1:fuera] if x and 0.2 <= x['opacidad'] <= 0.85] or [x for x in m[entero + 1:fuera] if x]
    esc = float(np.median([x['escala'] for x in medio]))
    # La forma, en los cuadros en que aún se ve (casi transparente, el grano pesa más que la letra): un fundido sigue
    # en ~1 hasta el final; un desenfoque baja a medida que se va.
    claros = [x for x in m[entero + 1:fuera] if x and x['opacidad'] >= 0.2]
    forma = float(min([x['forma'] for x in claros] or [x['forma'] for x in medio]))
    lado = max(abs(x['dx']) for x in medio)
    dicho = {'cuadros': fuera - entero - 1, 'escala': round(esc, 2), 'forma': round(forma, 2)}
    if lado > 0.25:
        dicho.update(salida=None, nota='Se va moviéndose de lado: el editor no tiene esa salida para un texto; usa "fundido" '
                                     'o anímalo con fotogramas clave de posición.')
    elif esc > 1.06:
        dicho['salida'] = 'agrandar'
    elif esc < 0.94:
        dicho['salida'] = 'encoger'
    elif forma < 0.93:
        dicho['salida'] = 'desenfoque'
    else:
        dicho['salida'] = 'fundido'
    # Cuánto dura: la opacidad baja en línea recta de 1 a 0 (así la dibuja el editor); su pendiente da la duración.
    t = np.array([i / fps for i in range(entero, fuera + 1)])
    o = np.clip(np.array(op[entero:fuera + 1]), 0, 1)
    dura, empieza = (fuera - entero) / fps, desde + entero / fps
    if len(t) >= 3:
        pend, corte = np.polyfit(t, o, 1)
        if pend < 0:
            dura = float(np.clip(-1 / pend, 0.1, 2.0))
            empieza = desde + float(np.clip((1 - corte) / pend, t[0] - 1 / fps, t[-1]))
    dicho['dur_salida'] = round(dura, 2)
    dicho['hasta'] = round(empieza + dura, 2)
    return dicho


# Los bucles del editor (BUCLES_TEXTO de src/shared/timeline/textos.ts): cuánto crece o gira y cada cuánto.
BUCLES = {'latido': (0.8, 0.04, 0.0), 'respirar': (2.0, 0.02, 0.0), 'balanceo': (1.4, 0.0, 4.0), 'temblor': (0.16, 0.0, 1.5)}


def como_late(frames, final, fondo_lab, fps):
    """Si el texto, ya quieto en su sitio, late (crece y vuelve), respira, se balancea o tiembla: el bucle del editor
    que más se le parece, con lo medido. Mira el tramo seguido en que el texto se ve entero."""
    f0, m = _relativos(frames, final, fondo_lab)
    if not f0:
        return None
    visto = [x is not None and 0.6 <= x['opacidad'] <= 1.6 and abs(x['dx']) < 0.2 for x in m]
    # El tramo seguido más largo en que se ve entero.
    mejor, ini = (0, 0), None
    for i, v in enumerate(visto + [False]):
        if v and ini is None:
            ini = i
        elif not v and ini is not None:
            if i - ini > mejor[1] - mejor[0]:
                mejor = (ini, i)
            ini = None
    tramo = m[mejor[0]:mejor[1]]
    if len(tramo) < max(8, int(0.8 * fps)):
        return {'bucle': None, 'nota': 'Se ve entero muy poco tiempo para saber si late o tiembla.'}

    def oscila(v, minimo):
        """Amplitud (media del 5 al 95 %) y periodo (por las veces que cruza su mitad, con margen) de una serie."""
        v = np.asarray(v, np.float64)
        v = v - np.median(v)
        amp = float(np.percentile(v, 95) - np.percentile(v, 5)) / 2
        if amp < minimo:
            return amp, None
        margen, lado, cruces, primero, ultimo = 0.35 * amp, 0, 0, None, None
        for i, x in enumerate(v):
            s = 1 if x > margen else -1 if x < -margen else 0
            if s and s != lado:
                if lado:
                    cruces += 1
                    primero = i if primero is None else primero
                    ultimo = i
                lado = s
        if cruces < 3:
            return amp, None
        return amp, 2 * (ultimo - primero) / (cruces - 1) / fps

    amp_e, per_e = oscila([x['escala'] for x in tramo], 0.008)
    amp_g, per_g = oscila([x['giro'] for x in tramo], 0.4)
    dicho = {'cuadros': len(tramo), 'escala': round(amp_e, 3), 'giro': round(amp_g, 2)}
    gira = per_g is not None and (per_e is None or amp_g / 4.0 >= amp_e / 0.04)
    if gira:
        dicho['periodo'] = round(per_g, 2)
        dicho['bucle'] = 'temblor' if per_g < 0.5 else 'balanceo'
    elif per_e is not None:
        dicho['periodo'] = round(per_e, 2)
        dicho['bucle'] = 'latido' if per_e < 1.3 else 'respirar'
    else:
        dicho['bucle'] = None
        if amp_e >= 0.012 or amp_g >= 0.6:
            dicho['nota'] = ('Crece o gira un poco, pero no se repite en este tramo: si late lento, pasa --entra y --sale '
                             'para mirar un tramo más largo, o míralo en el video.')
    if dicho['bucle']:
        periodo, crece, grados = BUCLES[dicho['bucle']]
        dicho['nota'] = (f"En el editor, «{dicho['bucle']}» va cada {periodo} s y " +
                         (f"crece un {round(crece * 200)} %" if crece else f"gira ±{grados}°") +
                         '; si la referencia late más o menos, ajústalo a mano en el editor.')
    return dicho


# ---------------------------------------------------------------------------
# Todo junto
# ---------------------------------------------------------------------------

def reconocer(rgb_cuadro, zona, texto, candidatas, peso_ref=None, probar=None, carpeta_hoja=None):
    """Mide la letra y los efectos del texto de `zona` (fracciones) en `rgb_cuadro`. `candidatas`: lista de dict con
    `ruta` (y `peso` para una variable, `familia`, `de`). `probar(grupo, peso, cursiva)` trae más (de Google) si hace falta."""
    if cv2 is None:
        raise SystemExit('Falta OpenCV en el Python de Obsicut (opencv-python): no puedo medir la letra.')
    H, W = rgb_cuadro.shape[:2]
    x0, y0, x1, y1 = zona
    px = (int(x0 * W), int(y0 * H), max(int(x0 * W) + 4, int(x1 * W)), max(int(y0 * H) + 4, int(y1 * H)))
    recorte = np.ascontiguousarray(rgb_cuadro[px[1]:px[3], px[0]:px[2]])
    avisos = []
    sep = separar(recorte)
    grados = giro(sep['letra'])
    if grados:
        recorte = enderezar(recorte, grados)
        sep = separar(recorte)
    lineas = [l.strip() for l in re.split(r'\n|\s\|\s', texto) if l.strip()]
    bandas = renglones_de(sep['letra'], len(lineas))
    if len(bandas) != len(lineas):
        avisos.append(f'Veo {len(bandas)} renglón(es) y el texto trae {len(lineas)}: separa los renglones con «|» como se ven.')
        lineas = [' '.join(lineas)]
        bandas = [(bandas[0][0], bandas[-1][1])] if bandas else []
    objetivos = []
    for (a, b), linea in zip(bandas, lineas):
        m = sep['letra'][a:b]
        xs = np.nonzero(m.any(axis=0))[0]
        objetivos.append({'m': m[:, xs.min():xs.max() + 1].astype(np.float32), 'texto': linea, 'y': (a, b),
                          'x': (int(xs.min()), int(xs.max()) + 1)})
    if not objetivos:
        raise SystemExit('No encontré los renglones del texto en esa zona.')
    total = sum(o['m'].sum() for o in objetivos)
    principal = max(objetivos, key=lambda o: o['m'].sum())

    def puntuar(c):
        try:
            f = abrir_letra(c['ruta'], 120, c.get('peso_variable'))
        except Exception:
            return None
        suma, emes, esps = 0.0, [], []
        for o in objetivos:
            r = comparar_forma(o['m'], f, o['texto'])
            if r is None:
                return None
            peso = o['m'].sum() / total
            suma += r['puntos'] * peso
            emes.append(r['eme'])
            esps.append(r['espaciado'])
        return {**c, 'puntos': round(suma, 4), 'eme': float(np.median(emes)), 'espaciado': float(np.median(esps))}

    resultados = [x for x in (puntuar(c) for c in candidatas) if x]
    resultados.sort(key=lambda x: -x['puntos'])
    cursiva = inclinacion(principal['m']) >= 8
    peso_medido = peso_ref(principal['m'], principal['texto']) if peso_ref else None
    if probar:
        # Los grupos de Google que tocan: los de las tres mejores del kit (y siempre las de palo, las más usadas).
        grupos = []
        for x in resultados[:3]:
            g = next((g for g, s in TIPO_KIT.items() if x.get('clave') in s), 'display')
            if g not in grupos:
                grupos.append(g)
        if 'palo' not in grupos:
            grupos.append('palo')
        nuevas = probar(grupos, peso_medido or 700, cursiva)
        resultados += [x for x in (puntuar(c) for c in nuevas) if x]
        resultados.sort(key=lambda x: -x['puntos'])
        # El grosor de al lado, para las tres mejores de Google.
        vecinas = []
        for x in [r for r in resultados if r.get('de') == 'Google Fonts'][:3]:
            for p in (x.get('peso', 400) - 100, x.get('peso', 400) + 100):
                if 100 <= p <= 900:
                    vecinas += probar([x['familia']], p, cursiva, familias=True)
        resultados += [x for x in (puntuar(c) for c in vecinas) if x]
        resultados.sort(key=lambda x: -x['puntos'])
    if not resultados:
        raise SystemExit('No pude dibujar el texto con ninguna letra candidata.')
    gana = resultados[0]
    eme = gana['eme']
    ef = efectos(recorte, sep, eme)
    estilo = {'texto': '\n'.join(lineas) if len(lineas) > 1 else lineas[0]}
    # Dónde: el centro del bloque de texto, de vuelta al cuadro sin enderezar.
    ys = [o['y'] for o in objetivos]
    xs = [o['x'] for o in objetivos]
    cx_r, cy_r = (min(a for a, _ in xs) + max(b for _, b in xs)) / 2, (min(a for a, _ in ys) + max(b for _, b in ys)) / 2
    hc, wc = recorte.shape[:2]
    if grados:
        t = math.radians(grados)
        dx, dy = cx_r - wc / 2, cy_r - hc / 2
        # Al revés de `enderezar` (que gira `grados` en contra del reloj alrededor del centro del recorte).
        cx_r, cy_r = wc / 2 + dx * math.cos(t) - dy * math.sin(t), hc / 2 + dx * math.sin(t) + dy * math.cos(t)
    estilo['x'] = round((px[0] + cx_r) / W, 3)
    estilo['y'] = round((px[1] + cy_r) / H, 3)
    estilo['tam'] = round(eme / W, 4)
    estilo['color'] = ef['color']
    if sep['caja']:
        estilo['caja'] = sep['caja']['color']
    if ef.get('contorno_px'):
        estilo['contorno'] = round(min(LIMITE_TRAZO, ef['contorno_px'] / eme), 3)
        estilo['color_contorno'] = ef['color_contorno']
    if ef.get('sombra_px'):
        dx, dy = ef['sombra_px']
        estilo['sombra'] = round(min(LIMITE_TRAZO, (abs(dx) + abs(dy)) / 2 / eme), 3)
        estilo['color_sombra'] = ef['color_sombra']
        if dx <= 0 or dy <= 0:
            lado = ('arriba' if dy < 0 else 'abajo') + ' a la ' + ('izquierda' if dx < 0 else 'derecha')
            avisos.append(f'La sombra va hacia {lado}; el editor la pone abajo a la derecha (misma distancia).')
    if ef.get('brillo_px'):
        estilo['brillo'] = round(min(LIMITE_BRILLO, ef['brillo_px'] / (ALCANCE_BRILLO * eme)), 3)
        estilo['color_brillo'] = ef['color_brillo']
    if ef.get('degradado'):
        g = ef['degradado']
        avisos.append(f"La letra lleva un degradado {g['direccion']} ({g['de']} → {g['a']}). El texto del editor es de un "
                      'color: va el del medio. Si el degradado es la gracia del diseño, hazlo como gráfico editable '
                      '(`kit.py grafico`, con el texto en "elementos") en vez de "textos".')
    if gana['espaciado']:
        estilo['espaciado'] = round(gana['espaciado'], 3)
    if len(objetivos) > 1:
        centros = [(a + b) / 2 for a, b in ys]
        estilo['interlineado'] = round(float(np.median(np.diff(centros))) / eme, 2)
    if grados:
        estilo['giro'] = round(grados, 1)
    letras = re.sub(r'[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]', '', texto)
    if letras and letras == letras.upper() and letras != letras.lower():
        estilo['mayusculas'] = True
    # Comprobación: el texto pintado con la que gana y los efectos medidos, contra la referencia, en color.
    hoja = None
    parecido = None
    try:
        f = abrir_letra(gana['ruta'], max(8, int(round(eme))), gana.get('peso_variable'))
        o = principal
        ref = recorte[o['y'][0]:o['y'][1], o['x'][0]:o['x'][1]]
        margen = int(eme * 0.5)
        ref_m = np.ascontiguousarray(recorte[max(0, o['y'][0] - margen):o['y'][1] + margen,
                                             max(0, o['x'][0] - margen):o['x'][1] + margen])
        hR, wR = ref_m.shape[:2]
        ox, oy = min(margen, o['x'][0]), min(margen, o['y'][0])  # dónde empieza la letra de la referencia en ref_m

        def alineado(fx, esp, eme_x):
            # Se pinta una vez, se mide dónde quedó la letra y se corre hasta que su caja coincide con la de la referencia.
            pos = (ox, oy)
            for _ in range(2):
                img, m = pintar(fx, o['texto'], estilo, eme_x, esp, (wR, hR), sep['fondo_rgb'], pos)
                yy, xx = np.nonzero(m)
                if not len(xx):
                    break
                pos = (pos[0] + ox - xx.min(), pos[1] + oy - yy.min())
            return pintar(fx, o['texto'], estilo, eme_x, esp, (wR, hR), sep['fondo_rgb'], pos)

        nuestro, m_nuestro = alineado(f, gana['espaciado'], eme)
        lab_ref = _lab(ref_m)
        m_ref = np.linalg.norm(lab_ref - sep['fondo'], axis=2) > sep['umbral']
        # Con una caja detrás, el «fondo» es la caja: lo de fuera de ella (el fondo de verdad) no es letra ni se pinta en
        # la prueba, así que no se compara (si no, una ventana que pasa el borde de la caja bajaría el parecido sin culpa
        # de la letra).
        en_caja = np.ones((hR, wR), bool)
        if sep['caja']:
            cx0, cy0, cx1, cy1 = sep['caja']['rect']
            bx, by = max(0, o['x'][0] - margen), max(0, o['y'][0] - margen)
            en_caja[:] = False
            en_caja[max(0, cy0 - by):max(0, cy1 - by), max(0, cx0 - bx):max(0, cx1 - bx)] = True
            m_ref &= en_caja
        zona_c = (cv2.dilate((m_ref | m_nuestro).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & en_caja
        parecido = round(parecido_color(ref_m, nuestro, zona_c), 3)
        if carpeta_hoja:
            os.makedirs(carpeta_hoja, exist_ok=True)
            filas = [Image.fromarray(ref_m)]
            filas.append(Image.fromarray(nuestro))
            for x in resultados[1:3]:
                try:
                    f2 = abrir_letra(x['ruta'], max(8, int(round(x['eme']))), x.get('peso_variable'))
                    n2, m2 = alineado(f2, x['espaciado'], x['eme'])
                    z2 = (cv2.dilate((m_ref | m2).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & en_caja
                    x['parecido'] = round(parecido_color(ref_m, n2, z2), 3)
                    filas.append(Image.fromarray(n2))
                except Exception:
                    pass
            alto = sum(i.height for i in filas) + 6 * len(filas)
            hoja_im = Image.new('RGB', (max(i.width for i in filas), alto), (255, 255, 255))
            yy = 0
            for i in filas:
                hoja_im.paste(i, (0, yy))
                yy += i.height + 6
            destino = os.path.join(carpeta_hoja, 'letra-de.jpg')
            hoja_im.save(destino, quality=88)
            hoja = destino  # Solo si se guardó.
    except Exception as e:  # La comprobación no frena el resultado.
        avisos.append(f'No pude pintar la comprobación: {e}')
    segunda = resultados[1]['puntos'] if len(resultados) > 1 else 0.0
    confianza = 'alta' if gana['puntos'] > 0.8 and gana['puntos'] - segunda > 0.03 else \
        'media' if gana['puntos'] > 0.65 else 'baja'
    return {
        'gana': gana, 'otras': resultados[1:6], 'estilo': estilo, 'efectos_px': ef, 'confianza': confianza,
        'parecido': parecido, 'peso_medido': peso_medido, 'cursiva': cursiva, 'avisos': avisos, 'hoja': hoja,
        'zona': [round(v, 3) for v in zona], 'recorte_px': px, 'separado': sep,
    }
