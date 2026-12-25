"""El kit de Recorte para el modo agente: piezas probadas para no programar el video desde cero.

Uso (desde la carpeta de trabajo):
  python kit/kit.py golpes <audio-o-video> [--n 16]          los golpes de la música (segundos) y el tempo
  python kit/kit.py hoja <video> [--n 12] [--salida ruta]     una hoja de fotogramas para revisar
  python kit/kit.py encuadre <foto> [--zoom 1.3 --cx .5 --cy .5] [--ancho 1080 --alto 1920]
                                                              cómo queda una foto a pantalla completa
  python kit/kit.py armar <receta.json> [--prueba 0.5,3,8]    hace el video (o solo esos fotogramas); deja revision/inventario.txt
                                                             (la numeración de lo armado, para la clave «editor»: ver kit/EDITOR.md)
  python kit/kit.py comparar <tu-video> <referencia>         tu video contra el original toma por toma, con números
  python kit/kit.py recortar <imagen> [--salida x.png]       quita un fondo liso: un PNG con transparencia para una capa
  python kit/kit.py recortar-persona <video> [--desde s --hasta s] [--salida x.webm]   separa a la persona del fondo de un
                                                             video: un WebM con transparencia para ponerlo encima

La receta está explicada en kit/RECETA.md. Todo sale en una sola pasada: los fotogramas se dibujan con
NumPy y Pillow y van por tubería a FFmpeg, con la música recortada y su fundido.
"""
import argparse
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys

import numpy as np

try:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
except ImportError:  # El Python de Recorte trae NumPy y OpenCV; Pillow se instala la primera vez.
    subprocess.run([sys.executable, '-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', 'pillow'], check=True)
    from PIL import Image, ImageDraw, ImageFilter, ImageFont

def _rutas():
    # Recorte deja junto al kit las rutas de su FFmpeg (puede no estar en el PATH del agente).
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rutas.json'), encoding='utf-8-sig') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


_R = _rutas()
FFMPEG = os.environ.get('RECORTE_FFMPEG') or _R.get('ffmpeg') or shutil.which('ffmpeg') or 'ffmpeg'
FFPROBE = os.environ.get('RECORTE_FFPROBE') or _R.get('ffprobe') or shutil.which('ffprobe') or 'ffprobe'


# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------

def ease_out(x):
    return 1 - (1 - x) ** 3


def ease_in_out(x):
    return 3 * x * x - 2 * x * x * x


def tramo(t, a, b):
    if b <= a:
        return 1.0 if t >= a else 0.0
    return min(1.0, max(0.0, (t - a) / (b - a)))


def color(c, defecto=(245, 242, 236)):
    if not c:
        return defecto
    if isinstance(c, (list, tuple)):
        return tuple(int(x) for x in c[:3])
    c = str(c).lstrip('#')
    if len(c) == 3:
        c = ''.join(x * 2 for x in c)
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


FUENTES = {
    'fina': ['segoeuil.ttf', 'segoeuisl.ttf', 'HelveticaNeue.ttc', 'DejaVuSans-ExtraLight.ttf', 'arial.ttf'],
    'normal': ['segoeui.ttf', 'Helvetica.ttc', 'DejaVuSans.ttf', 'arial.ttf'],
    'negrita': ['segoeuib.ttf', 'arialbd.ttf', 'Helvetica.ttc', 'DejaVuSans-Bold.ttf'],
    'gruesa': ['seguibl.ttf', 'ariblk.ttf', 'segoeuib.ttf', 'DejaVuSans-Bold.ttf'],
    # Serif de revista: «serif» recta y «cursiva» inclinada (los títulos elegantes de un documental).
    # Las de documental vienen con Recorte (Playfair Display y Anton, licencia OFL): kit/fuentes.
    'serif': ['PlayfairDisplay-Bold.ttf', 'georgiab.ttf', 'palab.ttf', 'timesbd.ttf', 'DejaVuSerif-Bold.ttf'],
    'cursiva': ['PlayfairDisplay-BoldItalic.ttf', 'georgiaz.ttf', 'palabi.ttf', 'timesbi.ttf', 'DejaVuSerif-BoldItalic.ttf'],
    'titular': ['Anton-Regular.ttf', 'impact.ttf', 'ariblk.ttf', 'DejaVuSans-Bold.ttf'],
    'impacto': ['impact.ttf', 'ariblk.ttf', 'DejaVuSans-Bold.ttf'],
}
CARPETAS_FUENTES = [os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fuentes'),
                    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'fuentes'),
                    os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Fonts'), '/System/Library/Fonts', '/Library/Fonts',
                    '/usr/share/fonts/truetype/dejavu', os.path.expanduser('~/.fonts')]
_fuentes = {}


def fuente(estilo, tam):
    clave = (estilo, tam)
    if clave in _fuentes:
        return _fuentes[clave]
    candidatos = []
    if estilo:
        # Una ruta de la receta es relativa a la carpeta de trabajo (como la que da `kit.py letra`), aunque se pinte desde
        # una subcarpeta; también vale desde donde se llamó.
        ruta = str(estilo)
        for r in ([ruta] if os.path.isabs(ruta) else [os.path.join(_trabajo(), ruta), ruta]):
            if os.path.isfile(r):
                candidatos.append(r)
                break
    for n in FUENTES.get(estilo, FUENTES['normal']):
        candidatos += [os.path.join(c, n) for c in CARPETAS_FUENTES]
    f = None
    for ruta in candidatos:
        if os.path.isfile(ruta):
            try:
                f = ImageFont.truetype(ruta, tam)
                break
            except OSError:
                pass
    if f is None:
        f = ImageFont.load_default(size=tam)
    _fuentes[clave] = f
    return f


def abrir_foto(ruta):
    im = Image.open(ruta)
    try:
        from PIL import ImageOps
        im = ImageOps.exif_transpose(im)
    except Exception:
        pass
    return im.convert('RGB')


def encuadrar(im, ancho, alto, zoom=1.0, cx=0.5, cy=0.5):
    """La foto cubriendo ancho×alto, ampliada `zoom` veces y centrada en (cx, cy) de la foto."""
    esc = max(ancho / im.width, alto / im.height) * max(1.0, float(zoom))
    cw, ch = ancho / esc, alto / esc
    x0 = min(max(0, cx * im.width - cw / 2), im.width - cw)
    y0 = min(max(0, cy * im.height - ch / 2), im.height - ch)
    return im.crop((round(x0), round(y0), round(x0 + cw), round(y0 + ch))).resize((ancho, alto), Image.LANCZOS)


def caber(im, ancho, alto):
    """La foto entera, en su proporción, cabiendo en ancho×alto."""
    esc = min(ancho / im.width, alto / im.height)
    return im.resize((max(1, round(im.width * esc)), max(1, round(im.height * esc))), Image.LANCZOS)


def tapar(im, zonas):
    """Desenfoca fuerte las zonas (fracciones x0, y0, x1, y1 de la foto) con bordes suaves."""
    if not zonas:
        return im
    w, h = im.size
    borroso = gauss(im, max(w, h) / 40)
    mascara = Image.new('L', im.size, 0)
    d = ImageDraw.Draw(mascara)
    for z in zonas:
        d.rounded_rectangle((z[0] * w, z[1] * h, z[2] * w, z[3] * h), radius=int(0.05 * w), fill=255)
    return Image.composite(borroso, im, gauss(mascara, w / 60))


def barrido(arr, p, fuerza=0.55, ancho=0.09, angulo=0.35):
    """Franja de luz diagonal en la posición p (0 entra por la izquierda, 1 sale por la derecha)."""
    if p <= -0.2 or p >= 1.2:
        return arr
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h:4, 0:w:4].astype(np.float32)  # a un cuarto: la luz es suave
    u = ((xx / w) + angulo * (yy / h)) / (1 + angulo)
    luz = np.exp(-((u - p) / ancho) ** 2) * fuerza + np.exp(-((u - p + 0.05) / (ancho * 0.25)) ** 2) * fuerza * 0.5
    luz = np.clip(luz, 0, 1)
    luz = np.repeat(np.repeat(luz, 4, axis=0), 4, axis=1)[:h, :w, None]
    return arr + (255 - arr) * luz


def texto_centrado(d, cx, y, txt, f, col, espacio=0):
    anchos = [d.textlength(c, font=f) for c in txt] if espacio else None
    total = (sum(anchos) + espacio * (len(txt) - 1)) if espacio else d.textlength(txt, font=f)
    x = cx - total / 2
    if espacio:
        for c, a in zip(txt, anchos):
            d.text((x, y), c, font=f, fill=col)
            x += a + espacio
    else:
        d.text((x, y), txt, font=f, fill=col)


def probar(ruta):
    r = subprocess.run([FFPROBE, '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', ruta],
                       capture_output=True, text=True)
    d = json.loads(r.stdout or '{}')
    v = next((s for s in d.get('streams', []) if s.get('codec_type') == 'video'), {})
    return {'duracion': float(d.get('format', {}).get('duration') or 0), 'ancho': v.get('width'), 'alto': v.get('height'),
            'audio': any(s.get('codec_type') == 'audio' for s in d.get('streams', []))}


# ---------------------------------------------------------------------------
# Las piezas de la receta
# ---------------------------------------------------------------------------

class Lienzo:
    def __init__(self, r):
        self.W = int(r.get('ancho', 1080))
        self.H = int(r.get('alto', 1920))
        self.fps = int(r.get('fps', 30))
        self.fondo = color(r.get('fondo'), (14, 18, 16))
        self.texto = color(r.get('color_texto'), (245, 242, 236))
        self.acento = color(r.get('color_acento'), (212, 175, 90))
        self.fuente = r.get('fuente', 'fina')
        self.transicion = float(r.get('transicion', 0.22))
        self.base = os.path.dirname(os.path.abspath(r['_ruta']))
        self.subs = leer_subtitulos(r.get('subtitulos'), self)
        self.capas = leer_capas(r.get('capas'), self)
        self.filtros = {k: min(1.0, max(0.0, float(v))) for k, v in (r.get('filtros') or {}).items()
                        if k in ('grano', 'polvo', 'trama', 'vineta', 'parpadeo') and isinstance(v, (int, float)) and v > 0}
        self._f = {}

    def ruta(self, p):
        return p if os.path.isabs(p) else os.path.join(self.base, p)


def leer_subtitulos(s, L):
    """La pista de subtítulos de la receta: frases con sus segundos y un estilo para todas.

    Van en la receta (no quemados con un script aparte) para que el usuario los edite uno a uno
    en el editor de Recorte, con su letra, su color y su caja.
    """
    if not isinstance(s, dict):
        return None
    anim = s.get('animacion') if s.get('animacion') in ('pintar', 'palabras') else None
    frases = []
    for f in s.get('frases') or []:
        try:
            texto = str(f.get('texto', '')).strip()
            desde, hasta = float(f['desde']), float(f['hasta'])
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
        if texto and hasta > desde:
            fr = {'texto': texto, 'desde': desde, 'hasta': hasta}
            if anim:
                fr['inicios'] = inicios_palabras(texto, desde, hasta, f.get('palabras'), anim)
            frases.append(fr)
    if not frases:
        return None
    caja = s.get('caja', '#000000')
    return {
        'frases': sorted(frases, key=lambda x: x['desde']),
        'fuente': s.get('fuente', L.fuente),
        'tam': int(s.get('tam', L.W * 0.058)),
        'color': color(s.get('color'), (255, 255, 255)),
        'caja': color(caja) if caja else None,
        'pos': min(0.95, max(0.05, float(s.get('pos', 0.78)))),
        'animacion': anim,
        'pintado': color(s.get('pintado'), (255, 225, 77)),
    }


def inicios_palabras(texto, desde, hasta, segundos, anim):
    """Cuándo empieza cada palabra de un subtítulo (segundos desde que empieza la frase), igual que el editor
    (`tiemposPalabras`): con los segundos de la voz (`palabras`, uno por palabra, del video), esos; sin ellos, «palabras»
    con su paso de siempre y «pintar» repartiendo las palabras en el 85 % de lo que dura."""
    n = len(texto.replace('*', '').split())
    dur = hasta - desde
    if isinstance(segundos, list) and len(segundos) == n:
        try:
            return [min(dur, max(0.0, float(x) - desde)) for x in segundos]
        except (TypeError, ValueError):
            pass
    paso = min(0.22, 1.4 / max(1, n)) if anim == 'palabras' else min(0.5, dur * 0.85 / max(1, n))
    return [k * paso for k in range(n)]


def subtitulo(lienzo, L, t):
    """Dibuja la frase de subtítulo que toca en `t`, partida en líneas que caben, con su caja."""
    s = L.subs
    if not s:
        return lienzo
    fr = next((x for x in s['frases'] if x['desde'] <= t < x['hasta']), None)
    if not fr:
        return lienzo
    f = fuente(s['fuente'], s['tam'])
    capa = Image.new('RGBA', lienzo.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(capa)
    lineas, actual = [], ''
    for w in fr['texto'].split():
        prueba = (actual + ' ' + w).strip()
        if actual and d.textlength(prueba, font=f) > L.W * 0.84:
            lineas.append(actual)
            actual = w
        else:
            actual = prueba
    if actual:
        lineas.append(actual)
    sube, baja = f.getmetrics()
    pad = s['tam'] * 0.32
    alto = int(sube + baja + pad * 0.9)
    y0 = L.H * s['pos'] - alto * len(lineas) / 2
    inicios = fr.get('inicios')
    dicho = t - fr['desde']
    k = 0  # la palabra por la que va, contando todas las líneas
    for i, ln in enumerate(lineas):
        ancho = d.textlength(ln, font=f)
        x = (L.W - ancho) / 2
        y = y0 + i * alto
        borde = {} if s['caja'] else {'stroke_width': max(2, s['tam'] // 14), 'stroke_fill': (0, 0, 0)}
        if s['caja']:
            d.rounded_rectangle((x - pad, y - pad * 0.35, x + ancho + pad, y + sube + baja + pad * 0.35), radius=pad * 0.6, fill=s['caja'] + (235,))
        if not inicios:
            d.text((x, y), ln, font=f, fill=s['color'], **borde)
            continue
        # Palabra por palabra: «pintar» deja la frase entera y pinta cada palabra cuando se dice; «palabras» solo
        # deja ver las que ya se dijeron (en su sitio final, así la línea no baila).
        espacio = d.textlength(' ', font=f)
        for w in ln.split():
            dicha = k >= len(inicios) or inicios[k] <= dicho
            if s['animacion'] == 'pintar':
                d.text((x, y), w, font=f, fill=s['pintado'] if dicha else s['color'], **borde)
            elif dicha:
                d.text((x, y), w, font=f, fill=s['color'], **borde)
            x += d.textlength(w, font=f) + espacio
            k += 1
    lienzo.alpha_composite(capa)
    return lienzo


def carpeta_sonidos():
    """Dónde están los efectos de sonido de Recorte: la carpeta apuntada en kit/biblioteca.json, o kit/sonidos (las
    creaciones viejas los tenían copiados), o junto al kit (pruebas)."""
    aqui = os.path.dirname(os.path.abspath(__file__))
    try:
        with open(os.path.join(aqui, 'biblioteca.json'), encoding='utf-8') as f:
            ruta = json.load(f).get('sonidos')
        if ruta and os.path.isdir(ruta):
            return ruta
    except (OSError, ValueError):
        pass
    for r in (os.path.join(aqui, 'sonidos'), os.path.join(os.path.dirname(aqui), 'sonidos')):
        if os.path.isdir(r):
            return r
    return os.path.join(aqui, 'sonidos')


def sonido_incluido(nombre):
    """La ruta de un efecto de sonido que trae Recorte (`kit.py sonidos` da la lista)."""
    return os.path.join(carpeta_sonidos(), f'{nombre}.wav')


def sonidos(tipo=None):
    """Los efectos de sonido que trae Recorte, con para qué sirve cada uno y lo que dura."""
    base = carpeta_sonidos()
    ruta = os.path.join(base, 'catalogo.json')
    if not os.path.isfile(ruta):
        lista = [{'id': n[:-4]} for n in sorted(os.listdir(base)) if n.endswith('.wav')] if os.path.isdir(base) else []
    else:
        with open(ruta, encoding='utf-8') as f:
            lista = [{k: c[k] for k in ('id', 'nombre', 'tipo', 'para', 'duracion')} for c in json.load(f)]
    lista = [c for c in lista if not tipo or c.get('tipo') == tipo]
    return {'sonidos': lista,
            'uso': 'En la receta: "sonidos": [{"sonido": "<id>", "en": <segundo>, "volumen": 0.6}]. Con medida: en lo que '
                   'aparece o cambia, no en cada corte. Los ambientes van de fondo y bajos (0.3) y se pueden repetir '
                   'seguidos. subida y reversa terminan en seco: "en" = el corte menos su duración.'}


def leer_capas(lista, L):
    """Imágenes encima del video (logos, íconos, sellos): cada una con su sitio, su ancho y su entrada.

    Van en la receta (no pegadas con un script aparte) para que en el editor de Recorte queden en la
    pista «Encima» y el usuario las mueva, las agrande o las quite.
    """
    capas = []
    for i, c in enumerate(lista or []):
        try:
            ruta = L.ruta(c['archivo'])
            desde, hasta = float(c['desde']), float(c['hasta'])
            # Una parte de un gráfico animado por partes (`kit.py grafico` con "entrada"/"retraso" en sus capas): entra
            # `retraso` segundos después que el gráfico.
            desde += max(0.0, float(c.get('retraso') or 0))
        except (KeyError, TypeError, ValueError):
            raise SystemExit(f'Capa {i + 1}: necesita "archivo", "desde" y "hasta".')
        if not os.path.isfile(ruta):
            raise SystemExit(f'Capa {i + 1}: no encuentro «{c["archivo"]}».')
        ext = os.path.splitext(ruta)[1].lower()
        if ext not in ('.png', '.jpg', '.jpeg', '.webp', '.webm', '.mp4', '.mov'):
            raise SystemExit(f'Capa {i + 1}: una imagen (png, jpg, webp) o un video (webm con transparencia, mp4).')
        if hasta <= desde:
            continue
        video = VideoCapa(ruta, L) if ext in ('.webm', '.mp4', '.mov') else None
        im = video.cuadro(0) if video else Image.open(ruta).convert('RGBA')
        ancho = min(2.0, max(0.05, float(c.get('ancho', 0.3))))
        w = max(1, round(L.W * ancho))
        h = max(1, round(im.height * w / im.width))
        entrada = c.get('entrada', 'pop')
        fin = c.get('fin') if isinstance(c.get('fin'), dict) else None
        x, y, giro = min(1.0, max(0.0, float(c.get('x', 0.5)))), min(1.0, max(0.0, float(c.get('y', 0.5)))), float(c.get('giro', 0))
        capas.append({
            'archivo': c['archivo'],
            # Un gráfico editable (`kit.py grafico`): su texto sigue siendo texto en el editor.
            'grafico': isinstance(c.get('grafico'), dict),
            # La imagen al tamaño más grande que llegue a tener (crece sin perder nitidez).
            'im': im.resize((max(w, round(L.W * float(fin.get('ancho', ancho)))) if fin else w,
                             max(1, round(im.height * (max(w, round(L.W * float(fin.get('ancho', ancho)))) if fin else w) / im.width))), Image.LANCZOS),
            'desde': desde, 'hasta': hasta, 'x': x, 'y': y, 'ancho': ancho, 'giro': giro,
            'fin': {'x': float(fin.get('x', x)), 'y': float(fin.get('y', y)), 'ancho': float(fin.get('ancho', ancho)),
                    'giro': float(fin.get('giro', giro))} if fin else None,
            'entrada': entrada if entrada in ('pop', 'fundido', 'ninguna', 'izquierda', 'derecha', 'arriba', 'abajo') else 'pop',
            'video': video, 'desde_video': float(c.get('inicio', 0)),
            # Animar una imagen recortada (respirar, balanceo, ondear, flotar, humo), sin gastar créditos.
            'animada': (animacion_capa(im.resize((max(w, round(L.W * float(fin.get('ancho', ancho)))) if fin else w,
                                           max(1, round(im.height * (max(w, round(L.W * float(fin.get('ancho', ancho)))) if fin else w) / im.width))), Image.LANCZOS),
                                *((c['animar'], 0.5) if isinstance(c.get('animar'), (str, list)) else (c['animar'].get('tipo'), c['animar'].get('fuerza', 0.5))),
                                {**(c['animar'] if isinstance(c.get('animar'), dict) else {}), **({'piezas': True} if c.get('piezas') else {})})
                        if c.get('animar') and not video else None),
            # Escena 2.5D: a qué distancia está (0 pegada al fondo, 1 muy cerca); sin ella, fija en la pantalla.
            'profundidad': min(1.0, max(0.0, float(c['profundidad']))) if isinstance(c.get('profundidad'), (int, float)) else None,
            'desenfoque': min(1.0, max(0.0, float(c.get('desenfoque') or 0))),
            # Los cristales de un gráfico (`kit.py grafico` los da): lo de detrás se ve desenfocado ahí.
            'cristal': leer_cristal(c.get('cristal')),
            'base': None,
        })
    return capas


def leer_cristal(lista):
    """Las zonas de cristal de una capa (fracciones de su imagen, como las da `kit.py grafico`), o None."""
    zonas = []
    for z in lista if isinstance(lista, list) else []:
        try:
            zona = {k: float(z[k]) for k in ('x', 'y', 'w', 'h', 'desenfoque')}
            zona.update({'rx': float(z.get('rx') or 0), 'ry': float(z.get('ry') or 0), 'giro': float(z.get('giro') or 0), 'elipse': bool(z.get('elipse'))})
        except (KeyError, TypeError, ValueError):
            continue
        if zona['w'] > 0 and zona['h'] > 0 and 0 < zona['desenfoque'] <= 1:
            zonas.append(zona)
    return zonas[:20] or None


# ---------------------------------------------------------------------------
# Animar una imagen recortada (como el «Puppet» o las deformaciones de After Effects, sin gastar créditos)
# ---------------------------------------------------------------------------

TIPOS_ANIMAR = ('respirar', 'balanceo', 'ondear', 'flotar', 'humo', 'latido')
# Lo que dura un ciclo: todo vuelve a como empezó, así el bucle no se nota.
CICLO_S = 4.0


class Animada:
    """Una imagen RGBA que se deforma suavemente con el tiempo. Se le deja margen alrededor para que el
    movimiento no se corte en los bordes. `fuerza` de 0 a 1 (0.5 es natural)."""

    def __init__(self, im, tipo, fuerza=0.5):
        import cv2
        self.cv2 = cv2
        self.tipo = tipo if tipo in TIPOS_ANIMAR else 'respirar'
        self.f = max(0.0, min(1.5, float(fuerza)))
        m = 0.08
        w, h = im.size
        self.mx, self.my = round(w * m), round(h * m)
        base = Image.new('RGBA', (w + 2 * self.mx, h + 2 * self.my), (0, 0, 0, 0))
        base.paste(im, (self.mx, self.my))
        self.a = np.asarray(base, dtype=np.uint8)
        H, W = self.a.shape[:2]
        self.W, self.H, self.w, self.h = W, H, w, h
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        self.xx, self.yy = xx, yy
        # Coordenadas dentro de la imagen: u de 0 (izquierda) a 1, v de 0 (arriba) a 1 (abajo, los pies).
        self.u = (xx - self.mx) / max(1, w)
        self.v = (yy - self.my) / max(1, h)

    def cuadro(self, t):
        cv2 = self.cv2
        f, w, h = self.f, self.w, self.h
        fase = 2 * math.pi * (t % CICLO_S) / CICLO_S
        sx, sy = self.xx.copy(), self.yy.copy()
        luz = None
        arriba = np.clip(1 - self.v, 0, 1)  # 1 en la cabeza, 0 en los pies
        if self.tipo == 'respirar':
            # El cuerpo se estira hacia arriba al inspirar (los pies no se mueven) y se ensancha un poco el pecho.
            k = math.sin(fase)
            sy += 0.014 * f * h * k * arriba
            pecho = np.exp(-((self.v - 0.35) / 0.18) ** 2)
            sx += 0.006 * f * w * k * pecho * (0.5 - self.u) * 2
        elif self.tipo == 'balanceo':
            # Se mece desde los pies, más arriba más (como alguien de pie que cambia el peso).
            sx += 0.022 * f * w * math.sin(fase) * arriba ** 1.5
            sy += 0.004 * f * h * math.sin(2 * fase) * arriba
        elif self.tipo == 'ondear':
            # Ondea desde el asta (a la izquierda): la onda corre hacia la derecha y crece con la distancia.
            onda = 2 * math.pi * (self.u / 0.55) - 2 * fase
            lejos = np.clip(self.u, 0, 1)
            sy += 0.035 * f * h * np.sin(onda) * lejos
            sx += 0.010 * f * w * np.cos(onda) * lejos
            luz = 1 + 0.14 * f * np.cos(onda) * lejos
        elif self.tipo == 'flotar':
            sy += 0.025 * f * h * math.sin(fase)
            sx += 0.006 * f * w * math.sin(fase * 0.5 + 1)
        elif self.tipo == 'latido':
            # Crece y vuelve desde el centro, una vez por segundo (en el editor es el bucle en vivo «Late»).
            k = 1 + 0.12 * f * (1 - math.cos(4 * fase)) / 2
            cx, cy = self.W / 2, self.H / 2
            sx = cx + (self.xx - cx) / k
            sy = cy + (self.yy - cy) / k
        elif self.tipo == 'humo':
            # Se agita y sube: ondas lentas que se cruzan, más arriba más.
            sx += 0.03 * f * w * np.sin(2 * math.pi * self.v / 0.4 + fase) * np.sin(2 * math.pi * self.u / 0.7 + fase) * (0.4 + arriba)
            sy += 0.02 * f * h * np.sin(2 * math.pi * self.u / 0.5 - fase) * (0.3 + arriba)
        out = cv2.remap(self.a, sx, sy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
        if luz is not None:
            rgb = out[..., :3].astype(np.float32) * luz[..., None]
            out = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), out[..., 3]])
        return Image.fromarray(out, 'RGBA')


def animacion_capa(im, tipo, fuerza=0.5, extra=None):
    """La animación de una capa: deformación (respirar, ondear…) o marioneta por huesos (hablar, saludar…)."""
    if isinstance(tipo, list) or tipo in GESTOS + GESTOS_PIERNAS:
        e = extra or {}
        clase = Muneco if e.get('piezas') or _pide_piernas(tipo) else Marioneta
        return clase(im, tipo, fuerza, e.get('puntos'), e.get('lado'))
    return Animada(im, tipo, fuerza)


def _pide_piernas(tipo):
    """Si un gesto (o una secuencia) mueve las piernas: solo lo hace el muñeco por piezas."""
    lista = tipo if isinstance(tipo, list) else [tipo]
    return any((x.get('tipo') if isinstance(x, dict) else x) in GESTOS_PIERNAS for x in lista)


def animar_imagen(ruta, tipo, fuerza=0.5, salida=None, duracion=CICLO_S, fps=30, puntos=None, lado=None, piezas=False):
    """La imagen recortada, animada en bucle (un WebM con transparencia): para usarla como capa en el editor."""
    im = Image.open(ruta).convert('RGBA')
    # Hasta 1080 de lado: suficiente para una capa y rápido de animar.
    if max(im.size) > 1080:
        im.thumbnail((1080, 1080), Image.LANCZOS)
    marioneta = isinstance(tipo, list) or tipo in GESTOS + GESTOS_PIERNAS
    clase = Muneco if piezas or _pide_piernas(tipo) else Marioneta
    an = clase(im, tipo, fuerza, puntos, lado) if marioneta else Animada(im, tipo, fuerza)
    W, H = an.W - an.W % 2, an.H - an.H % 2
    salida = salida or os.path.splitext(ruta)[0] + (f'-{an.gesto if marioneta else an.tipo}{"-secuencia" if isinstance(tipo, list) else ""}'
                                                     f'{"-piezas" if marioneta and isinstance(an, Muneco) else ""}.webm')
    escribe = subprocess.Popen([FFMPEG, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-',
                                '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '26', '-row-mt', '1', '-auto-alt-ref', '0',
                                salida], stdin=subprocess.PIPE)
    n = max(1, round(duracion * fps))
    for i in range(n):
        escribe.stdin.write(np.asarray(an.cuadro(i / fps), dtype=np.uint8)[:H, :W].tobytes())
    escribe.stdin.close()
    if escribe.wait() != 0:
        raise SystemExit('No pude escribir la animación.')
    return {'archivo': salida, 'ancho': W, 'alto': H, 'tipo': an.gesto if marioneta else an.tipo, 'duracion': round(n / fps, 2),
            # El margen que se le dejó a cada lado (fracción del ancho) y cuánto más ancha es la capa que la imagen:
            # un 16 % al deformar; con la marioneta depende del gesto (un brazo que saluda necesita sitio).
            'margen': round(an.mx / an.w, 4) if marioneta else 0.08, 'escala': round(W / an.w, 4),
            **({'avisos': an.avisos} if marioneta and an.avisos else {})}


# >>> marioneta
# ---------------------------------------------------------------------------
# Marioneta: el personaje recortado se mueve por huesos (como el «Puppet» o Duik de After Effects), sin créditos
# ---------------------------------------------------------------------------

# DWPose (cuerpo, cara y manos, 133 puntos), local. Se baja una vez.
MODELO_POSE = ('dwpose-ll-ucoco-384.onnx', 'https://huggingface.co/yzd-v/DWPose/resolve/main/dw-ll_ucoco_384.onnx', 134399116)
GESTOS = ('hablar', 'asentir', 'ladear', 'saludar', 'senalar', 'peso', 'explicar')
# Los puntos del cuerpo que usa (los del formato COCO).
PUNTOS = {'nariz': 0, 'ojo_i': 1, 'ojo_d': 2, 'oreja_i': 3, 'oreja_d': 4, 'hombro_i': 5, 'hombro_d': 6, 'codo_i': 7, 'codo_d': 8,
          'muneca_i': 9, 'muneca_d': 10, 'cadera_i': 11, 'cadera_d': 12, 'rodilla_i': 13, 'rodilla_d': 14, 'tobillo_i': 15,
          'tobillo_d': 16, 'punta_i': 17, 'talon_i': 19, 'punta_d': 20, 'talon_d': 22}
# Los gestos que levantan un brazo: la imagen necesita margen a los lados del largo del brazo para que no se corte.
GESTOS_BRAZO = ('saludar', 'senalar', 'explicar')
# Los del muñeco por piezas: mueven las piernas (y con ellas todo el cuerpo, con los pies en el suelo).
GESTOS_PIERNAS = ('caminar', 'correr', 'saltar', 'agacharse', 'sentarse', 'patear', 'bailar')


def esqueleto(im):
    """Los puntos del cuerpo de una persona recortada (RGBA), en píxeles, con su confianza (0 a 1); y la
    punta de cada mano (de los puntos de los dedos)."""
    import cv2
    sesion = sesion_modelo(MODELO_POSE, 'para ver el esqueleto de los personajes')
    a = np.asarray(im.convert('RGBA'), dtype=np.float32)
    al = a[..., 3:4] / 255
    ys, xs = np.nonzero(a[..., 3] > 128)
    if not len(xs):
        raise SystemExit('La imagen no tiene a nadie: hace falta una persona recortada (sin fondo).')
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    w, h = (xs.max() - xs.min()) * 1.25 + 1, (ys.max() - ys.min()) * 1.25 + 1
    W, H = 288, 384
    if w / h > W / H:
        h = w * H / W
    else:
        w = h * W / H
    # Sobre gris neutro (el modelo conoce fotos, no transparencias).
    rgb = a[..., :3] * al + 127 * (1 - al)
    M = np.array([[W / w, 0, W / 2 - cx * W / w], [0, H / h, H / 2 - cy * H / h]], np.float32)
    x = cv2.warpAffine(rgb, M, (W, H), flags=cv2.INTER_LINEAR, borderValue=(127, 127, 127))
    x = (x - np.array([123.675, 116.28, 103.53])) / np.array([58.395, 57.12, 57.375])
    sx, sy = sesion.run(None, {sesion.get_inputs()[0].name: x.transpose(2, 0, 1)[None].astype(np.float32)})
    px, py = sx[0].argmax(1) / 2, sy[0].argmax(1) / 2
    conf = np.minimum(sx[0].max(1), sy[0].max(1))
    kx, ky = (px - M[0, 2]) / M[0, 0], (py - M[1, 2]) / M[1, 1]
    puntos = {n: (float(kx[i]), float(ky[i]), float(conf[i])) for n, i in PUNTOS.items()}
    # La punta de cada mano: el promedio de los dedos que se ven (91–111 izquierda, 112–132 derecha).
    for lado, ini in (('i', 91), ('d', 112)):
        sel = [j for j in range(ini, ini + 21) if conf[j] > 0.3]
        if len(sel) >= 5:
            puntos[f'mano_{lado}'] = (float(np.mean(kx[sel])), float(np.mean(ky[sel])), float(np.mean(conf[sel])))
    return puntos


def _mezclar_poses(a, b, k):
    """Una pose entre dos (k de 0 = la primera a 1 = la segunda): giros y ajustes de cada hueso."""
    ga, ea = a
    gb, eb = b
    g = {n: ga.get(n, 0.0) + (gb.get(n, 0.0) - ga.get(n, 0.0)) * k for n in set(ga) | set(gb)}
    neutro = {'sx': 1.0, 'sy': 1.0, 'dx': 0.0, 'dy': 0.0}
    e = {}
    for n in set(ea) | set(eb):
        x, y = ea.get(n, {}), eb.get(n, {})
        e[n] = {c: x.get(c, v) + (y.get(c, v) - x.get(c, v)) * k for c, v in neutro.items()}
    return g, e


def _rot(ang, px, py, sx=1.0, sy=1.0, dx=0.0, dy=0.0):
    """Matriz 3×3: escala y giro (grados, a favor del reloj en pantalla) alrededor de (px, py), y luego un desplazamiento."""
    a = math.radians(ang)
    c, s = math.cos(a), math.sin(a)
    return np.array([[c * sx, -s * sy, px - (c * sx) * px + s * sy * py + dx],
                     [s * sx, c * sy, py - s * sx * px - (c * sy) * py + dy],
                     [0, 0, 1]], dtype=np.float64)


def _dentro(p, poligono):
    """Si el punto p cae dentro del polígono (lista de puntos)."""
    import cv2
    return cv2.pointPolygonTest(np.array(poligono, np.float32), (float(p[0]), float(p[1])), False) >= 0


class Marioneta:
    """Una persona recortada que se mueve por huesos: la cabeza asiente o se ladea, los brazos saludan o
    señalan, el cuerpo respira y cambia el peso de un pie al otro. Cada píxel sigue a sus huesos con pesos
    suaves que van por dentro de la silueta (la mano no se queda pegada a la cadera). `puntos` corrige o
    da el esqueleto ({"hombro_d": [x, y], …} en fracción de la imagen); si no, lo detecta un modelo local."""

    VALIDOS = GESTOS

    def __init__(self, im, gesto='hablar', fuerza=0.5, puntos=None, lado=None):
        import cv2
        self.cv2 = cv2
        # Un gesto, o una secuencia de gestos en la misma capa: [{"tipo": "hablar", "hasta": 1.2}, {"tipo": "senalar"}]
        # («hasta», en segundos desde que aparece la capa; el último sigue hasta el final). Pasa de uno a otro suave.
        lista = gesto if isinstance(gesto, list) else [{'tipo': gesto}]
        self.secuencia = []
        for x in lista:
            x = x if isinstance(x, dict) else {'tipo': x}
            self.secuencia.append({'tipo': x.get('tipo') if x.get('tipo') in self.VALIDOS else 'hablar',
                                   'hasta': float(x['hasta']) if isinstance(x.get('hasta'), (int, float)) else None,
                                   'fuerza': max(0.0, min(1.5, float(x.get('fuerza', fuerza)))), 'lado': x.get('lado', lado)})
        if not self.secuencia:
            self.secuencia = [{'tipo': 'hablar', 'hasta': None, 'fuerza': float(fuerza), 'lado': lado}]
        self.gesto = self.secuencia[0]['tipo']
        self.f = self.secuencia[0]['fuerza']
        w, h = im.size
        # El esqueleto, en píxeles de la imagen.
        det = esqueleto(im) if not puntos or len(puntos) < 8 else {}
        P0 = {n: np.array([x, y]) for n, (x, y, c) in det.items() if c > 0.3}
        for n, v in (puntos or {}).items():
            if isinstance(v, (list, tuple)) and len(v) >= 2:
                P0[n] = np.array([float(v[0]) * w, float(v[1]) * h])
        # El margen alrededor: con un gesto de brazo, lo que mide el brazo (estirado no se sale); si no, poco.
        brazo = max([np.linalg.norm(P0[f'mano_{l}' if f'mano_{l}' in P0 else f'muneca_{l}'] - P0[f'hombro_{l}'])
                     for l in ('i', 'd') if f'hombro_{l}' in P0 and (f'mano_{l}' in P0 or f'muneca_{l}' in P0)] or [0.3 * h])
        self.mx, self.my = self._margen(P0, w, h, brazo)
        base = Image.new('RGBA', (w + 2 * self.mx, h + 2 * self.my), (0, 0, 0, 0))
        base.paste(im, (self.mx, self.my))
        self.W, self.H, self.w, self.h = base.width, base.height, w, h
        a = np.asarray(base, dtype=np.float32)
        self.alfa = a[..., 3] / 255
        # El color se extiende un poco fuera de la silueta: al deformar, el borde no se ensucia de negro.
        pre = a[..., :3] * self.alfa[..., None]
        bp, ba = cv2.GaussianBlur(pre, (0, 0), 6), cv2.GaussianBlur(self.alfa, (0, 0), 6)[..., None]
        relleno = bp / np.maximum(ba, 1e-4)
        k = np.clip(self.alfa * 4, 0, 1)[..., None]
        self.rgb = (a[..., :3] * k + relleno * (1 - k)).astype(np.float32)
        # El esqueleto en píxeles del lienzo con margen.
        P = {n: v + np.array([self.mx, self.my]) for n, v in P0.items()}
        if not all(n in P for n in ('hombro_i', 'hombro_d')):
            raise SystemExit('No encuentro los hombros del personaje: usa una persona de frente, entera o de medio cuerpo.')
        cuello_base = (P['hombro_i'] + P['hombro_d']) / 2
        cara = [P[n] for n in ('nariz', 'ojo_i', 'ojo_d', 'oreja_i', 'oreja_d') if n in P]
        cabeza = np.mean(cara, axis=0) if cara else cuello_base - np.array([0, 0.6 * np.linalg.norm(P['hombro_i'] - P['hombro_d'])])
        P['cuello'] = cuello_base + 0.3 * (cabeza - cuello_base)
        P['cabeza'] = cabeza + 0.6 * (cabeza - P['cuello'])
        caderas = [P[n] for n in ('cadera_i', 'cadera_d') if n in P]
        P['pelvis'] = np.mean(caderas, axis=0) if caderas else cuello_base + np.array([0, 1.6 * np.linalg.norm(P['hombro_i'] - P['hombro_d'])])
        for lado_ in ('i', 'd'):
            # La mano: hasta la punta de los dedos, o un poco más allá de la muñeca.
            if f'muneca_{lado_}' in P and f'mano_{lado_}' not in P and f'codo_{lado_}' in P:
                P[f'mano_{lado_}'] = P[f'muneca_{lado_}'] + 0.35 * (P[f'muneca_{lado_}'] - P[f'codo_{lado_}'])
        self.P = P
        self.ancho_hombros = float(np.linalg.norm(P['hombro_i'] - P['hombro_d']))
        # Los huesos: (nombre, de, a, padre). El orden es el de dibujo: lo de atrás primero, los brazos al final.
        huesos = [('torso', 'pelvis', 'cuello', None), ('cabeza', 'cuello', 'cabeza', 'torso')]
        for l in ('i', 'd'):
            if f'rodilla_{l}' in P and f'cadera_{l}' in P:
                huesos.append((f'muslo_{l}', f'cadera_{l}', f'rodilla_{l}', None))
                if f'tobillo_{l}' in P:
                    huesos.append((f'pierna_{l}', f'rodilla_{l}', f'tobillo_{l}', f'muslo_{l}'))
        for l in ('i', 'd'):
            if f'codo_{l}' in P:
                huesos.append((f'brazo_{l}', f'hombro_{l}', f'codo_{l}', 'torso'))
                if f'mano_{l}' in P:
                    huesos.append((f'antebrazo_{l}', f'codo_{l}', f'mano_{l}', f'brazo_{l}'))
        self.huesos = huesos
        # Por dónde pasa cada hueso para repartir los pesos: el tronco también por sus costados (hombro → cadera)
        # y la cintura; así el costado del saco no se va con el brazo.
        self.segmentos = {n: [(P[a], P[b])] for n, a, b, _ in huesos}
        for l in ('i', 'd'):
            if f'cadera_{l}' in P:
                self.segmentos['torso'].append((P[f'hombro_{l}'] + 0.15 * (P['cuello'] - P[f'hombro_{l}']), P[f'cadera_{l}']))
        if 'cadera_i' in P and 'cadera_d' in P:
            self.segmentos['torso'].append((P['cadera_i'], P['cadera_d']))
        # Un brazo está libre si el codo y la muñeca quedan fuera del tronco (si no, va cruzado delante del cuerpo
        # y moverlo dejaría un hueco): los gestos con brazo solo usan los libres.
        tronco = [P[n] for n in ('hombro_i', 'hombro_d', 'cadera_d', 'cadera_i') if n in P]
        self.libres = []
        for l in ('i', 'd'):
            if f'antebrazo_{l}' in [b[0] for b in huesos]:
                pts = [P[f'codo_{l}'], P.get(f'muneca_{l}', P[f'mano_{l}'])]
                if len(tronco) < 4 or not any(_dentro(p, tronco) for p in pts):
                    self.libres.append(l)
        # El lado que hace el gesto: el que se pida, si no el de la derecha de la pantalla (si está libre).
        derecha_pantalla = 'i' if P['hombro_i'][0] > P['hombro_d'][0] else 'd'
        def elegir(lado_):
            quiero = {'izquierda': 'd' if derecha_pantalla == 'i' else 'i', 'derecha': derecha_pantalla}.get(lado_ or '', derecha_pantalla)
            return quiero if quiero in self.libres else (self.libres[0] if self.libres else None)
        self.lado = elegir(lado)
        self.avisos = []
        for x in self.secuencia:
            x['lado'] = elegir(x['lado'])
            if x['tipo'] in GESTOS_BRAZO and not x['lado']:
                self.avisos.append(f'Con los brazos pegados o cruzados delante del cuerpo no puede «{x["tipo"]}»: hace «hablar».')
                x['tipo'] = 'hablar'
        self.gesto = self.secuencia[0]['tipo']
        self._pesos()

    def _margen(self, P0, w, h, brazo):
        """El margen alrededor de la imagen (x, y): con un gesto de brazo, lo que mide el brazo; si no, poco."""
        if any(x['tipo'] in GESTOS_BRAZO for x in self.secuencia):
            hombros_x = [P0[f'hombro_{l}'][0] for l in ('i', 'd') if f'hombro_{l}' in P0] or [w / 2]
            sobra = max(brazo * 1.12 - min(hombros_x), brazo * 1.12 - (w - max(hombros_x)), 0.1 * w)
            hombro_y = min([P0[f'hombro_{l}'][1] for l in ('i', 'd') if f'hombro_{l}' in P0] or [0.25 * h])
            return round(sobra), round(max(0.06 * h, brazo * 1.05 - hombro_y))
        return round(0.12 * w), round(0.06 * h)

    def _pesos_suaves(self):
        """Los pesos de cada hueso a poca resolución (y la escala a la que están)."""
        cv2 = self.cv2
        k = 220 / max(self.W, self.H)
        cw, ch = max(8, round(self.W * k)), max(8, round(self.H * k))
        masc = (cv2.resize(self.alfa, (cw, ch), interpolation=cv2.INTER_AREA) > 0.2).astype(np.uint8)
        masc = cv2.dilate(masc, np.ones((3, 3), np.uint8))
        crucero = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], np.uint8)
        dists = []
        rectas = []
        yy, xx = np.mgrid[0:ch, 0:cw].astype(np.float32)
        for nombre, a, b, _ in self.huesos:
            sem = np.zeros((ch, cw), np.uint8)
            for pa, pb in self.segmentos[nombre]:
                cv2.line(sem, tuple(int(round(v)) for v in pa * k), tuple(int(round(v)) for v in pb * k), 1, 1)
            d = np.full((ch, cw), np.inf, np.float32)
            frente = sem.copy()
            d[frente > 0] = 0
            # Distancia geodésica aproximada: crece paso a paso, solo por dentro de la silueta.
            paso = 0
            while frente.any() and paso < 400:
                paso += 1
                nuevo = cv2.dilate(frente, crucero) & masc
                nuevo[np.isfinite(d)] = 0
                if not nuevo.any():
                    break
                d[nuevo > 0] = paso
                frente = nuevo
            # Fuera de la silueta (o donde no llegó): la distancia en línea recta, más lejos.
            recta = np.full((ch, cw), np.inf, np.float32)
            for pa, pb in self.segmentos[nombre]:
                pa, pb = pa * k, pb * k
                v = pb - pa
                t = np.clip(((xx - pa[0]) * v[0] + (yy - pa[1]) * v[1]) / max(1e-6, float(v @ v)), 0, 1)
                recta = np.minimum(recta, np.hypot(xx - (pa[0] + t * v[0]), yy - (pa[1] + t * v[1])))
            d = np.where(np.isfinite(d), d, recta * 1.5 + 4)
            dists.append(d)
            rectas.append(recta)
        s = self.ancho_hombros * k
        w = np.stack([(d / max(1.0, s) + 0.05) ** -7 for d in dists])
        # El brazo se lleva solo lo que es brazo: lo que queda a su grosor de su hueso. Lo de más allá (el borde de una
        # falda ancha junto a la mano) es del cuerpo; si no, al moverse el brazo lo arrastra como una raya.
        grosor = self._grosor_brazo() * k
        for i, (n, *_r) in enumerate(self.huesos):
            if n.startswith(('brazo', 'antebrazo', 'mano')):
                w[i] *= np.clip((1.1 * grosor - rectas[i]) / max(1.0, 0.2 * grosor), 0, 1)
        # Dentro del tronco (entre hombros y caderas) los brazos no se llevan nada: si un brazo se roza con el
        # costado, al levantarlo deja el saco entero en vez de un hueco.
        # El tronco: de hombro a hombro y hacia abajo, recto, hasta un poco más allá de las caderas (el saco cuelga
        # de los hombros, más ancho que la cadera).
        tronco = []
        if all(n in self.P for n in ('hombro_i', 'hombro_d', 'cadera_i', 'cadera_d')):
            hi, hd = self.P['hombro_i'], self.P['hombro_d']
            baja = (self.P['cadera_i'][1] + self.P['cadera_d'][1]) / 2 + 0.25 * ((self.P['cadera_i'][1] + self.P['cadera_d'][1]) / 2 - (hi[1] + hd[1]) / 2)
            hacia = lambda p: p + 0.06 * (self.P['cuello'] - p)
            tronco = [hacia(hi) * k, hacia(hd) * k, np.array([hacia(hd)[0], baja]) * k, np.array([hacia(hi)[0], baja]) * k]
        if len(tronco) == 4:
            dentro = np.zeros((ch, cw), np.uint8)
            cv2.fillPoly(dentro, [np.round(np.array(tronco)).astype(np.int32)], 1)
            dentro = cv2.GaussianBlur(dentro.astype(np.float32), (5, 5), 0)
            for i, (n, *_r) in enumerate(self.huesos):
                if n.startswith(('brazo', 'antebrazo', 'mano')):
                    w[i] *= 1 - dentro
        w /= w.sum(0, keepdims=True)
        # Lejos del hombro, cada píxel es del brazo o del cuerpo, no un poco de cada uno: si no, el borde de la falda
        # junto a la mano se reparte entre los dos y al moverse el brazo se estira como una raya. En el hombro sí se
        # mezclan (la unión se dobla sin abrirse).
        for l in ('i', 'd'):
            idx = [i for i, (n, *_r) in enumerate(self.huesos) if n.startswith(('brazo', 'antebrazo', 'mano')) and n.endswith('_' + l)]
            if not idx or f'hombro_{l}' not in self.P:
                continue
            A = w[idx].sum(0)
            hx, hy = self.P[f'hombro_{l}'] * k
            lejos = np.clip((np.hypot(xx - hx, yy - hy) - grosor) / max(1.0, grosor), 0, 1)
            duro = np.clip((A - 0.4) / 0.2, 0, 1)
            duro = duro * duro * (3 - 2 * duro)
            nuevo = A * (1 - lejos) + duro * lejos
            w[idx] *= (nuevo / np.maximum(A, 1e-6))[None]
            otros = [i for i in range(len(w)) if i not in idx]
            w[otros] *= ((1 - nuevo) / np.maximum(1 - A, 1e-6))[None]
        return w

    def _pesos(self):
        """El peso de cada hueso en cada píxel, por la distancia por DENTRO de la silueta a cada hueso."""
        cv2 = self.cv2
        w = self._pesos_suaves()
        # A tamaño completo, y por la transparencia: lo que cada hueso «lleva» de la imagen.
        self.peso = [cv2.resize(x.astype(np.float32), (self.W, self.H), interpolation=cv2.INTER_LINEAR) * self.alfa for x in w]
        self._detras_de_brazos()
        self._cajas()

    def _grosor_brazo(self):
        """Hasta dónde llega el brazo desde su hueso (píxeles del lienzo): la mitad de su ancho, medida a lo largo del
        antebrazo y del brazo (lo más fino, que es donde no toca el cuerpo), con holgura para la manga y la mano."""
        cv2 = self.cv2
        dt = cv2.distanceTransform((self.alfa > 0.5).astype(np.uint8), cv2.DIST_L2, 5)
        medidas = []
        for l in ('i', 'd'):
            for a, b in ((f'codo_{l}', f'muneca_{l}'), (f'hombro_{l}', f'codo_{l}')):
                if a in self.P and b in self.P:
                    for t in (0.3, 0.5, 0.7):
                        x, y = self.P[a] + t * (self.P[b] - self.P[a])
                        xi, yi = int(round(min(self.W - 1, max(0, x)))), int(round(min(self.H - 1, max(0, y))))
                        if dt[yi, xi] > 0:
                            medidas.append(float(dt[yi, xi]))
        r = float(np.median(medidas)) if medidas else 0.1 * self.ancho_hombros
        return 1.15 * min(max(r, 0.04 * self.ancho_hombros), 0.14 * self.ancho_hombros) + 2

    def _detras_de_brazos(self):
        """Lo que tapan los brazos sobre el cuerpo (la falda o el saco junto a la mano): se rellena con lo que lo rodea
        y se lo queda el cuerpo, debajo del brazo. Quieto se ve igual (el brazo lo tapa); al moverse el brazo, asoma
        la tela en vez de un hueco. Solo cuenta lo del brazo que tiene cuerpo a los dos lados en su fila: el brazo
        que cuelga por fuera del cuerpo (con fondo al otro lado) no deja nada que rellenar."""
        cv2 = self.cv2
        self.rgb_lleno = self.rgb
        es_brazo = [n.startswith(('brazo_', 'antebrazo_', 'mano_')) for n, *_r in self.huesos]
        if not any(es_brazo) or all(es_brazo):
            return
        pesos = np.stack(self.peso)
        etiqueta = pesos.argmax(0)
        solido = self.alfa > 0.5
        brazo = np.isin(etiqueta, [i for i, b in enumerate(es_brazo) if b]) & solido
        cuerpo = solido & ~brazo
        izq = np.maximum.accumulate(cuerpo, axis=1)
        der = np.maximum.accumulate(cuerpo[:, ::-1], axis=1)[:, ::-1]
        hueco = brazo & izq & der
        # Lo que queda entre el brazo y el cuerpo en esas filas tampoco es un hueco de verdad si es muy poco.
        if hueco.sum() < 0.002 * solido.sum():
            return
        hueco = cv2.dilate(hueco.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & solido
        # El relleno: se tapa el brazo entero (su color no se cuela) y se pinta con la tela de alrededor.
        ys, xs = np.nonzero(hueco)
        pad = round(0.15 * self.ancho_hombros)
        x0, y0 = max(0, xs.min() - pad), max(0, ys.min() - pad)
        x1, y1 = min(self.W, xs.max() + pad + 1), min(self.H, ys.max() + pad + 1)
        parte = np.clip(self.rgb[y0:y1, x0:x1], 0, 255).astype(np.uint8)
        tapar = (cv2.dilate(brazo[y0:y1, x0:x1].astype(np.uint8), np.ones((5, 5), np.uint8)) * 255)
        lleno = None
        if os.path.exists(os.path.join(carpeta_modelos(), MODELO_LAMA[0])):
            lleno = rellenar_lama(cv2.cvtColor(parte, cv2.COLOR_RGB2BGR), tapar)
            lleno = cv2.cvtColor(lleno, cv2.COLOR_BGR2RGB) if lleno is not None else None
        if lleno is None:
            lleno = cv2.inpaint(parte, tapar, max(5, round(0.03 * self.ancho_hombros)), cv2.INPAINT_TELEA)
        self.rgb_lleno = self.rgb.copy()
        self.rgb_lleno[y0:y1, x0:x1] = np.where(tapar[..., None] > 0, lleno.astype(np.float32), self.rgb[y0:y1, x0:x1])
        # El hueco es del hueso del cuerpo que más pesa ahí (el tronco, o el muslo si la falda va con la pierna).
        otros = pesos.copy()
        otros[[i for i, b in enumerate(es_brazo) if b]] = -1
        dueno = otros.argmax(0)
        suave = cv2.GaussianBlur(hueco.astype(np.float32), (0, 0), 0.8) * self.alfa
        for i, b in enumerate(es_brazo):
            if not b:
                self.peso[i] = np.maximum(self.peso[i], np.where(dueno == i, suave, 0).astype(np.float32))

    def _cajas(self):
        # La zona que ocupa cada hueso (donde pesa algo): al dibujar, cada uno se calcula solo ahí.
        self.cajas = []
        for p in self.peso:
            ys, xs = np.nonzero(p > 1e-3)
            self.cajas.append((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1) if len(xs) else None)
        self.yy, self.xx = np.mgrid[0:self.H, 0:self.W].astype(np.float32)

    def _angulo_reposo(self, a, b):
        """Hacia dónde apunta un hueso en reposo: grados, 0 = hacia abajo, a favor del reloj en pantalla."""
        v = self.P[b] - self.P[a]
        return math.degrees(math.atan2(-v[0], v[1]))

    def _hacia(self, hueso, abs_deg, padre_deg=0.0):
        """El giro que lleva un hueso a apuntar a `abs_deg` (0 abajo, a favor del reloj), sabiendo cuánto giró su padre."""
        a, b = {h[0]: (h[1], h[2]) for h in self.huesos}[hueso]
        g = abs_deg - self._angulo_reposo(a, b) - padre_deg
        return (g + 180) % 360 - 180

    def poses(self, t):
        """Los giros (grados) y ajustes de cada hueso en el segundo t. Con una secuencia de gestos, el de ese
        momento; al cambiar de gesto, 0,4 s de paso suave del anterior al siguiente."""
        sec = self.secuencia
        if len(sec) == 1 and sec[0]['hasta'] is None:
            return self._pose(sec[0]['tipo'], t, None, sec[0]['lado'], sec[0]['fuerza'])
        inicio = 0.0
        for i, x in enumerate(sec):
            fin = x['hasta'] if x['hasta'] is not None and i < len(sec) - 1 else float('inf')
            if t < fin or i == len(sec) - 1:
                ahora = self._pose(x['tipo'], t, t - inicio, x['lado'], x['fuerza'])
                if i == 0 or t - inicio >= 0.4:
                    return ahora
                p = sec[i - 1]
                antes = self._pose(p['tipo'], t, t - inicio_previo, p['lado'], p['fuerza'])
                return _mezclar_poses(antes, ahora, ease_in_out((t - inicio) / 0.4))
            inicio_previo, inicio = inicio, fin
        return self._pose(sec[-1]['tipo'], t, t - inicio, sec[-1]['lado'], sec[-1]['fuerza'])

    def _pose(self, gesto, t, local, lado, f):
        """La pose de un gesto en el segundo t (`local`: segundos desde que empezó ese gesto en una secuencia; sin
        él, el gesto va en bucle de CICLO_S)."""
        fase = 2 * math.pi * (t % CICLO_S) / CICLO_S
        g = {}
        extra = {}
        # Siempre: respira (el pecho sube y los hombros con él) y la cabeza no está nunca del todo quieta.
        resp = math.sin(fase * 2)
        extra['torso'] = {'sy': 1 + 0.008 * f * resp}
        g['cabeza'] = 1.2 * f * math.sin(fase + 0.7)
        for l in ('i', 'd'):
            g[f'brazo_{l}'] = 0.8 * f * resp * (1 if l == 'i' else -1)
        # Hacia fuera para cada brazo (en pantalla): el de la izquierda gira a favor del reloj.
        fuera = {l: (1 if self.P[f'hombro_{l}'][0] < self.P['cuello'][0] else -1) for l in ('i', 'd')}
        if gesto == 'hablar':
            # Como alguien que cuenta algo: la cabeza acompaña las frases (se ladea, asiente un poco), el tronco se
            # mece y las manos suben y bajan con lo que dice. Se tiene que notar en un plano entero.
            g['cabeza'] += 6 * f * (math.sin(fase * 2 + 0.3) + 0.5 * math.sin(fase * 5 + 1.1))
            golpe = max(0.0, math.sin(fase * 4)) ** 2
            extra['cabeza'] = {'dy': 0.04 * f * self.ancho_hombros * golpe, 'sy': 1 - 0.025 * f * golpe}
            g['torso'] = 2.4 * f * math.sin(fase)
            for l in self.libres:
                mano = 0.5 + 0.5 * math.sin(fase * 3 + (0 if l == 'i' else 2))
                g[f'brazo_{l}'] = g.get(f'brazo_{l}', 0) + 6 * f * fuera[l] * mano
                g[f'antebrazo_{l}'] = 22 * f * fuera[l] * mano
        elif gesto == 'asentir':
            # De perfil no se puede: en 2D, asentir es bajar la cabeza y acortarla un poco, dos veces por ciclo.
            k = max(0.0, math.sin(fase * 2)) ** 2
            extra['cabeza'] = {'dy': 0.06 * f * self.ancho_hombros * k, 'sy': 1 - 0.05 * f * k}
        elif gesto == 'ladear':
            g['cabeza'] += 9 * f * ease_in_out(min(1, 0.5 + 0.5 * math.sin(fase))) - 4 * f
            g['torso'] = -1.5 * f * math.sin(fase)
        elif gesto == 'peso':
            # El peso de un pie al otro: el tronco se mece desde la cadera y la cabeza compensa.
            g['torso'] = 3 * f * math.sin(fase)
            g['cabeza'] -= 2.2 * f * math.sin(fase)
            extra['torso']['dx'] = 0.03 * f * self.ancho_hombros * math.sin(fase)
        elif gesto in ('saludar', 'senalar', 'explicar'):
            l = lado or self.lado
            fu = fuera[l]
            if local is None:
                # En bucle: sube en 0,7 s, aguanta y baja al final del ciclo (vuelve a empezar quieto).
                ct = t % CICLO_S
                sube = ease_in_out(tramo(ct, 0.15, 0.85)) * (1 - ease_in_out(tramo(ct, CICLO_S - 0.9, CICLO_S - 0.15)))
            else:
                # En una secuencia: sube nada más empezar el gesto (0,5 s) y se queda arriba.
                sube = ease_in_out(tramo(local, 0.05, 0.55))
            if gesto == 'saludar':
                brazo = self._hacia(f'brazo_{l}', fu * (40 + 25 * f))
                g[f'brazo_{l}'] = g.get(f'brazo_{l}', 0) + brazo * sube
                ante = self._hacia(f'antebrazo_{l}', fu * (150 + 15 * math.sin(fase * 6)), brazo) * sube
                g[f'antebrazo_{l}'] = ante
                g['cabeza'] += 3 * f * sube * fu
            elif gesto == 'senalar':
                brazo = self._hacia(f'brazo_{l}', fu * (50 + 12 * f))
                g[f'brazo_{l}'] = g.get(f'brazo_{l}', 0) + brazo * sube
                g[f'antebrazo_{l}'] = self._hacia(f'antebrazo_{l}', fu * (68 + 12 * f), brazo) * sube
                g['cabeza'] += 4 * f * sube * fu
            else:
                # Explicar: los antebrazos libres suben al frente y se mueven como al hablar con las manos.
                for m in self.libres:
                    fm = fuera[m]
                    ante = fm * (35 + 20 * f + 12 * math.sin(fase * 3 + (0 if m == l else 1.6)))
                    g[f'brazo_{m}'] = g.get(f'brazo_{m}', 0) + self._hacia(f'brazo_{m}', fm * 12) * sube
                    g[f'antebrazo_{m}'] = self._hacia(f'antebrazo_{m}', ante, self._hacia(f'brazo_{m}', fm * 12) * sube) * sube
                g['cabeza'] += 2.5 * f * math.sin(fase * 2)
        return g, extra

    def transformaciones(self, t):
        """La matriz de cada hueso (de la imagen en reposo a la pose del momento t), padres primero."""
        giros, extra = self.poses(t)
        T = {}
        for nombre, a, b, padre in self.huesos:
            e = extra.get(nombre, {})
            local = _rot(giros.get(nombre, 0.0), *self.P[a], e.get('sx', 1.0), e.get('sy', 1.0), e.get('dx', 0.0), e.get('dy', 0.0))
            T[nombre] = (T[padre] @ local) if padre in T else local
        return T

    def cuadro(self, t):
        cv2 = self.cv2
        T = self.transformaciones(t)
        quietos, moviles = [], []
        for i, (nombre, *_r) in enumerate(self.huesos):
            (quietos if np.allclose(T[nombre], np.eye(3), atol=1e-4) else moviles).append((i, nombre))
        rgb_acc = np.zeros((self.H, self.W, 3), np.float32)
        a_acc = np.zeros((self.H, self.W), np.float32)
        total = np.zeros((self.H, self.W), np.float32)
        capas = []
        # El cuerpo se pinta con lo que hay detrás de los brazos ya relleno (el brazo, encima, lo tapa si no se movió).
        brazo = lambda n: n.startswith(('brazo_', 'antebrazo_', 'mano_'))
        lleno = getattr(self, 'rgb_lleno', self.rgb)
        # Los huesos quietos, juntos y en su sitio (sin deformar): solo la zona que ocupan.
        cq = [self.cajas[i] for i, _ in quietos if self.cajas[i]]
        if cq:
            x0, y0, x1, y1 = min(c[0] for c in cq), min(c[1] for c in cq), max(c[2] for c in cq), max(c[3] for c in cq)
            p = np.minimum(sum(self.peso[i][y0:y1, x0:x1] for i, _ in quietos), self.alfa[y0:y1, x0:x1])
            fuente = self.rgb if any(brazo(n) for _, n in quietos) else lleno
            capas.append((min(self._rango(i) for i, _ in quietos), (x0, y0, x1, y1), fuente[y0:y1, x0:x1], p))
        for i, nombre in moviles:
            caja = self.cajas[i]
            if not caja:
                continue
            # Dónde cae su zona después de moverse (las cuatro esquinas, con margen), dentro del lienzo.
            esq = T[nombre] @ np.array([[caja[0], caja[2], caja[0], caja[2]], [caja[1], caja[1], caja[3], caja[3]], [1, 1, 1, 1]], np.float64)
            x0, y0 = max(0, int(esq[0].min()) - 3), max(0, int(esq[1].min()) - 3)
            x1, y1 = min(self.W, int(esq[0].max()) + 4), min(self.H, int(esq[1].max()) + 4)
            if x1 <= x0 or y1 <= y0:
                continue
            inv = np.linalg.inv(T[nombre])
            M = np.float32([[inv[0, 0], inv[0, 1], inv[0, 0] * x0 + inv[0, 1] * y0 + inv[0, 2]],
                            [inv[1, 0], inv[1, 1], inv[1, 0] * x0 + inv[1, 1] * y0 + inv[1, 2]]])
            col = cv2.warpAffine(self.rgb if brazo(nombre) else lleno, M, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
            p = cv2.warpAffine(self.peso[i], M, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
                               borderMode=cv2.BORDER_CONSTANT, borderValue=0)
            capas.append((self._rango(i), (x0, y0, x1, y1), col, p))
        # Cada hueso es una capa: lo de delante (los brazos, al final) tapa lo de atrás; la opacidad es la suma.
        for _, (x0, y0, x1, y1), col, p in sorted(capas, key=lambda x: x[0]):
            pp = p[..., None]
            r = rgb_acc[y0:y1, x0:x1]
            r *= 1 - pp
            r += col * pp
            a = a_acc[y0:y1, x0:x1]
            a *= 1 - p
            a += p
            total[y0:y1, x0:x1] += p
        rgb = rgb_acc / np.maximum(a_acc, 1e-4)[..., None]
        alfa = np.clip(total, 0, 1)
        return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alfa * 255]).astype(np.uint8), 'RGBA')

    def _rango(self, i):
        """En qué orden se dibuja el hueso i (lo de atrás primero)."""
        return i

    def dibujo(self):
        """La imagen con el esqueleto encima, para revisar que los huesos están bien puestos."""
        d = Image.new('RGBA', (self.W, self.H), (70, 70, 70, 255))
        d.alpha_composite(Image.fromarray(np.dstack([self.rgb, self.alfa * 255]).astype(np.uint8), 'RGBA'))
        g = ImageDraw.Draw(d)
        r = max(3, round(self.ancho_hombros / 30))
        for nombre, a, b, _ in self.huesos:
            col = (255, 80, 60) if nombre.startswith(('brazo', 'antebrazo', 'mano')) else (60, 200, 255)
            g.line([tuple(self.P[a]), tuple(self.P[b])], fill=col, width=r)
            for p in (self.P[a], self.P[b]):
                g.ellipse((p[0] - r * 1.4, p[1] - r * 1.4, p[0] + r * 1.4, p[1] + r * 1.4), fill=(255, 255, 255))
        return d.crop((self.mx, self.my, self.mx + self.w, self.my + self.h))


class Muneco(Marioneta):
    """El personaje por PIEZAS rígidas, como un muñeco articulado (un LEGO, un títere de recortes, Cut-out de
    After Effects): cabeza, torso, brazos, antebrazos, manos, muslos, piernas y pies, cada uno girando sobre su
    bisagra sin estirarse. Las piezas salen de UNA imagen del personaje entero: cada píxel va a su pieza, y cada
    unión lleva una tapa redonda que comparten las dos piezas (al girar no se abre un hueco). Además de los
    gestos de la marioneta, mueve las piernas (caminar, correr, saltar, agacharse, sentarse, patear, bailar), y el
    cuerpo baja o sube solo para que los pies sigan en el suelo. De frente o de perfil (se ve solo)."""

    VALIDOS = GESTOS + GESTOS_PIERNAS

    def _margen(self, P0, w, h, brazo):
        mx, my = Marioneta._margen(self, P0, w, h, brazo)
        tipos = {x['tipo'] for x in self.secuencia}
        pierna = max([np.linalg.norm(P0[f'tobillo_{l}'] - P0[f'cadera_{l}']) for l in ('i', 'd')
                      if f'tobillo_{l}' in P0 and f'cadera_{l}' in P0] or [0.45 * h])
        if tipos & {'patear', 'correr', 'caminar', 'bailar', 'sentarse'}:
            mx = max(mx, round(0.7 * pierna))
        if tipos & {'saltar', 'bailar'}:
            my = max(my, round(0.45 * pierna))
        if tipos & {'saltar', 'bailar', 'correr'}:
            # Los brazos arriba (y al saltar, además, todo el cuerpo sube).
            my = max(my, round(brazo * 0.9 + (0.4 * pierna if 'saltar' in tipos else 0)))
            mx = max(mx, round(brazo * 0.6))
        return mx, my

    def _pesos(self):
        cv2 = self.cv2
        P = self.P
        # Los huesos del muñeco: la mano y el pie aparte, y las piernas cuelgan de la cadera (del cuerpo entero).
        huesos = [('torso', 'pelvis', 'cuello', None), ('cabeza', 'cuello', 'cabeza', 'torso')]
        for l in ('i', 'd'):
            if f'rodilla_{l}' in P and f'cadera_{l}' in P:
                huesos.append((f'muslo_{l}', f'cadera_{l}', f'rodilla_{l}', None))
                if f'tobillo_{l}' in P:
                    huesos.append((f'pierna_{l}', f'rodilla_{l}', f'tobillo_{l}', f'muslo_{l}'))
                    if f'punta_{l}' in P:
                        huesos.append((f'pie_{l}', f'tobillo_{l}', f'punta_{l}', f'pierna_{l}'))
            if f'codo_{l}' in P:
                huesos.append((f'brazo_{l}', f'hombro_{l}', f'codo_{l}', 'torso'))
                if f'muneca_{l}' in P:
                    huesos.append((f'antebrazo_{l}', f'codo_{l}', f'muneca_{l}', f'brazo_{l}'))
                    if f'mano_{l}' in P and np.linalg.norm(P[f'mano_{l}'] - P[f'muneca_{l}']) > 2:
                        huesos.append((f'mano_{l}', f'muneca_{l}', f'mano_{l}', f'antebrazo_{l}'))
                elif f'mano_{l}' in P:
                    huesos.append((f'antebrazo_{l}', f'codo_{l}', f'mano_{l}', f'brazo_{l}'))
        self.huesos = huesos
        self._nombres = {h[0] for h in huesos}
        self.segmentos = {n: [(P[a], P[b])] for n, a, b, _ in huesos}
        for l in ('i', 'd'):
            if f'cadera_{l}' in P:
                self.segmentos['torso'].append((P[f'hombro_{l}'] + 0.15 * (P['cuello'] - P[f'hombro_{l}']), P[f'cadera_{l}']))
        if 'cadera_i' in P and 'cadera_d' in P:
            self.segmentos['torso'].append((P['cadera_i'], P['cadera_d']))
        # De frente o de perfil: de perfil los hombros casi se juntan.
        largo_torso = float(np.linalg.norm(P['cuello'] - P['pelvis'])) or 1.0
        self.perfil = self.ancho_hombros < 0.45 * largo_torso
        mira = (P['nariz'][0] - P['cuello'][0]) if 'nariz' in P else 0.0
        self.adelante = 1 if mira >= 0 else -1
        # De perfil, el lado de atrás (el más lejos de la cámara): mirando a la derecha se ve el lado izquierdo.
        self.atras = ('d' if self.adelante > 0 else 'i') if self.perfil else None
        # El orden de dibujo (lo de atrás primero): de frente, las piernas detrás del torso y los brazos delante;
        # de perfil, el brazo y la pierna de atrás detrás de todo.
        def rango(n):
            l = n[-1] if n[-2:] in ('_i', '_d') else None
            parte = n[:-2] if l else n
            sub = {'muslo': 0, 'pierna': 1, 'pie': 2, 'brazo': 0, 'antebrazo': 1, 'mano': 2}.get(parte, 0)
            if self.perfil:
                if l == self.atras:
                    return (0 if parte in ('brazo', 'antebrazo', 'mano') else 10) + sub
                if parte in ('muslo', 'pierna', 'pie'):
                    return 30 + sub
                if parte in ('brazo', 'antebrazo', 'mano'):
                    return 50 + sub
                return {'torso': 20, 'cabeza': 40}[parte]
            if parte in ('muslo', 'pierna', 'pie'):
                return (0 if l == 'i' else 5) + sub
            if parte in ('brazo', 'antebrazo', 'mano'):
                return (30 if l == 'i' else 35) + sub
            return {'torso': 20, 'cabeza': 25}[parte]
        self.rangos = [rango(n) for n, *_r in huesos]
        # Cada píxel, a UNA pieza: la de más peso (a tamaño completo, para que el corte no salga en escalera).
        w = self._pesos_suaves()
        grande = np.stack([cv2.resize(x.astype(np.float32), (self.W, self.H), interpolation=cv2.INTER_LINEAR) for x in w])
        etiqueta = grande.argmax(0)
        del grande
        masc = [(etiqueta == i).astype(np.float32) for i in range(len(huesos))]
        # Las tapas de cada unión: un círculo del ancho de la pieza en la bisagra, en las dos piezas que se tocan.
        dentro = (self.alfa > 0.5).astype(np.uint8)
        hasta_borde = cv2.distanceTransform(dentro, cv2.DIST_L2, 5)
        padre_visual = {n: (p or 'torso') for n, a, b, p in huesos if n != 'torso'}
        indice = {n: i for i, (n, *_r) in enumerate(huesos)}
        self.tapas = {}
        for n, a, b, _ in huesos:
            if n not in padre_visual:
                continue
            x, y = P[a]
            xi, yi = int(round(min(self.W - 1, max(0, x)))), int(round(min(self.H - 1, max(0, y))))
            r = float(hasta_borde[max(0, yi - 2):yi + 3, max(0, xi - 2):xi + 3].max()) * 1.15
            # Con tope: en el cuello o la cadera la distancia al borde es la del tronco (un saco, un mandil), no la del hueso.
            tope = {'cabeza': 0.2, 'muslo': 0.24, 'brazo': 0.2}.get(n[:-2] if n[-2:] in ('_i', '_d') else n)
            r = max(3.0, min(r, 0.5 * np.linalg.norm(P[b] - P[a]) + 2, tope * self.ancho_hombros if tope else 1e9))
            self.tapas[n] = r
            disco = np.zeros((self.H, self.W), np.float32)
            cv2.circle(disco, (xi, yi), int(round(r)), 1.0, -1, cv2.LINE_AA)
            for m in (n, padre_visual[n]):
                if m in indice:
                    masc[indice[m]] = np.maximum(masc[indice[m]], disco)
        # Un borde de un píxel suave (sin escalones) y solo donde hay personaje.
        self.peso = [cv2.GaussianBlur(m, (0, 0), 0.7) * self.alfa for m in masc]
        # Dónde están los pies en reposo (para mantenerlos en el suelo).
        self.suelo_reposo = max([P[f'{q}_{l}'][1] for l in ('i', 'd') for q in ('tobillo', 'punta', 'talon') if f'{q}_{l}' in P] or [0])
        self._detras_de_brazos()
        self._cajas()

    def _rango(self, i):
        return self.rangos[i]

    def transformaciones(self, t):
        """Como la marioneta, y además el cuerpo entero (la raíz, en la pelvis): sube, baja, se mece; y lo justo
        para que el pie más bajo siga en el suelo."""
        giros, extra = self.poses(t)
        T = {}
        for nombre, a, b, padre in self.huesos:
            e = extra.get(nombre, {})
            local = _rot(giros.get(nombre, 0.0), *self.P[a], e.get('sx', 1.0), e.get('sy', 1.0), e.get('dx', 0.0), e.get('dy', 0.0))
            T[nombre] = (T[padre] @ local) if padre in T else local
        # Los pies en el suelo: el punto más bajo de los pies vuelve a la altura que tenía.
        bajo = None
        for l in ('i', 'd'):
            for q in ('tobillo', 'punta', 'talon'):
                n = f'{q}_{l}'
                hueso = f'pie_{l}' if f'pie_{l}' in T else f'pierna_{l}'
                if n in self.P and hueso in T:
                    y = (T[hueso] @ np.array([*self.P[n], 1.0]))[1]
                    bajo = y if bajo is None else max(bajo, y)
        suelo = (self.suelo_reposo - bajo) if bajo is not None and self.suelo_reposo else 0.0
        r = extra.get('raiz', {})
        raiz = _rot(giros.get('raiz', 0.0), *self.P['pelvis'], 1.0, 1.0, r.get('dx', 0.0), suelo + r.get('dy', 0.0))
        return {n: raiz @ m for n, m in T.items()}

    def _pierna(self, g, extra, l, avance, rodilla, levanta=0.0):
        """Una pierna: `avance` grados hacia delante desde la cadera, `rodilla` grados de rodilla doblada (hacia
        atrás). De frente, avanzar es acortarse (la pierna viene hacia la cámara) y `levanta` (0 a 1) la sube."""
        if f'muslo_{l}' not in self._nombres:
            return
        if self.perfil:
            # A ángulos fijos (no sumados a la pose de la imagen: puede venir a medio paso): el muslo a `avance`
            # grados de la vertical y la pierna, `rodilla` grados más atrás; el pie vuelve a quedar como estaba.
            fw = -self.adelante
            gm = self._hacia(f'muslo_{l}', fw * avance)
            gp = self._hacia(f'pierna_{l}', fw * (avance - rodilla), gm) if f'pierna_{l}' in self._nombres else 0.0
            g[f'muslo_{l}'] = gm
            g[f'pierna_{l}'] = gp
            g[f'pie_{l}'] = -(gm + gp) + fw * 0.25 * max(0.0, rodilla - avance)
        else:
            muslo = math.cos(math.radians(min(85.0, abs(avance))))
            pierna = math.cos(math.radians(min(85.0, max(0.0, rodilla - abs(avance)) * 0.6)))
            extra[f'muslo_{l}'] = {**extra.get(f'muslo_{l}', {}), 'sy': muslo * (1 - 0.35 * levanta)}
            extra[f'pierna_{l}'] = {**extra.get(f'pierna_{l}', {}), 'sy': pierna}

    def _brazo_vaiven(self, g, extra, l, k, codo=12.0):
        """El brazo que va y viene al caminar: k de -1 (atrás) a 1 (adelante)."""
        if f'brazo_{l}' not in self._nombres:
            return
        if self.perfil:
            fw = -self.adelante
            g[f'brazo_{l}'] = g.get(f'brazo_{l}', 0.0) + fw * 28 * k
            g[f'antebrazo_{l}'] = g.get(f'antebrazo_{l}', 0.0) + fw * (codo + 10 * max(0.0, k))
        else:
            fuera = 1 if self.P[f'hombro_{l}'][0] < self.P['cuello'][0] else -1
            g[f'brazo_{l}'] = g.get(f'brazo_{l}', 0.0) + fuera * 3 * abs(k)
            extra[f'brazo_{l}'] = {**extra.get(f'brazo_{l}', {}), 'sy': 1 - 0.12 * max(0.0, k)}
            g[f'antebrazo_{l}'] = g.get(f'antebrazo_{l}', 0.0) - fuera * codo * 0.4 * max(0.0, k)

    def _pose(self, gesto, t, local, lado, f):
        if gesto not in GESTOS_PIERNAS:
            return Marioneta._pose(self, gesto, t, local, lado, f)
        g, extra = {}, {}
        alto = self.suelo_reposo - self.P['cabeza'][1] if self.suelo_reposo else self.h
        f2 = 0.5 + f
        fw = -self.adelante if self.perfil else 0
        g['cabeza'] = 1.2 * f * math.sin(2 * math.pi * t / CICLO_S + 0.7)
        if gesto in ('caminar', 'correr'):
            # Un paso por pierna en cada ciclo; el ciclo divide al bucle de 4 s (se repite sin salto).
            periodo = CICLO_S / round(CICLO_S / (1.1 if gesto == 'caminar' else 0.66))
            fase = 2 * math.pi * t / periodo
            corre = gesto == 'correr'
            for l, off in (('i', 0.0), ('d', math.pi)):
                s_ = math.sin(fase + off)
                adelante = max(0.0, math.cos(fase + off))
                self._pierna(g, extra, l, (34 if corre else 22) * f2 * s_, (80 if corre else 38) * f2 * adelante ** 1.5,
                             levanta=adelante * (1.0 if corre else 0.6) * min(1.0, f2))
                self._brazo_vaiven(g, extra, l, -s_ * min(1.0, f2), codo=70 if corre else 12)
            # El cuerpo sube en cada paso y se inclina hacia delante (corriendo, más).
            extra['raiz'] = {'dy': -(0.02 if corre else 0.008) * alto * f2 * abs(math.sin(fase))}
            if self.perfil:
                g['torso'] = fw * (9 if corre else 3) * f2
                g['cabeza'] -= fw * (5 if corre else 1.5) * f2
            else:
                g['raiz'] = 1.6 * f2 * math.sin(fase)
                g['cabeza'] -= 1.2 * f2 * math.sin(fase)
        elif gesto in ('agacharse', 'sentarse'):
            ct = (t % CICLO_S) if local is None else local
            baja = ease_in_out(tramo(ct, 0.1, 0.7))
            if local is None:
                baja *= 1 - ease_in_out(tramo(ct, CICLO_S - 0.8, CICLO_S - 0.1))
            av, rod = (85, 85) if gesto == 'sentarse' else (55, 100)
            for l in ('i', 'd'):
                self._pierna(g, extra, l, av * baja, rod * baja)
            if self.perfil:
                g['torso'] = fw * (8 if gesto == 'sentarse' else 22) * baja
                g['cabeza'] -= fw * (4 if gesto == 'sentarse' else 14) * baja
            elif gesto == 'agacharse':
                extra['torso'] = {'sy': 1 - 0.04 * baja}
            for l in self.libres:
                self._brazo_vaiven(g, extra, l, 0.5 * baja, codo=40 * baja)
        elif gesto == 'saltar':
            # Se agacha, salta con los brazos arriba, cae flexionando y se queda quieto: en 1,7 s (en bucle, cada 4 s).
            ct = (t % CICLO_S) if local is None else (local % CICLO_S)
            agacha = ease_in_out(tramo(ct, 0.0, 0.35)) * (1 - ease_in_out(tramo(ct, 0.35, 0.5))) \
                + ease_in_out(tramo(ct, 1.15, 1.3)) * (1 - ease_in_out(tramo(ct, 1.3, 1.7)))
            vuelo = tramo(ct, 0.45, 1.25)
            arriba = math.sin(math.pi * vuelo) if 0 < vuelo < 1 else 0.0
            for l in ('i', 'd'):
                self._pierna(g, extra, l, 45 * agacha + 15 * arriba, 85 * agacha + 30 * arriba)
            extra['raiz'] = {'dy': -0.32 * alto * f2 * arriba}
            brazos = ease_in_out(min(1.0, arriba * 1.6))
            for l in self.libres:
                fuera = 1 if self.P[f'hombro_{l}'][0] < self.P['cuello'][0] else -1
                giro = self._hacia(f'brazo_{l}', (fw or fuera) * 150 if not self.perfil else -self.adelante * 160)
                g[f'brazo_{l}'] = giro * brazos
            if self.perfil:
                g['torso'] = fw * 14 * agacha
        elif gesto == 'patear':
            l = lado or ('i' if self.atras == 'd' else 'd') if self.perfil else (lado or self.lado or 'd')
            if l not in ('i', 'd'):
                l = 'd'
            ct = (t % CICLO_S) if local is None else (local % CICLO_S)
            prepara = ease_in_out(tramo(ct, 0.1, 0.55)) * (1 - ease_in_out(tramo(ct, 0.55, 0.7)))
            patada = ease_in_out(tramo(ct, 0.55, 0.75)) * (1 - ease_in_out(tramo(ct, 1.1, 1.7)))
            self._pierna(g, extra, l, -25 * prepara + 75 * f2 * patada, 70 * prepara + 5 * patada, levanta=patada)
            otra = 'i' if l == 'd' else 'd'
            self._pierna(g, extra, otra, 0, 12 * (prepara + patada))
            for m in self.libres:
                self._brazo_vaiven(g, extra, m, (0.6 if m == otra else -0.6) * patada, codo=30)
            if self.perfil:
                g['torso'] = -fw * 10 * patada + fw * 6 * prepara
        elif gesto == 'bailar':
            periodo = CICLO_S / round(CICLO_S / 0.8)
            fase = 2 * math.pi * t / periodo
            for l, off in (('i', 0.0), ('d', math.pi)):
                sube = max(0.0, math.sin(fase + off))
                self._pierna(g, extra, l, 20 * sube, 45 * sube, levanta=sube)
            extra['raiz'] = {'dy': -0.025 * alto * f2 * abs(math.sin(fase)), 'dx': 0.02 * alto * f2 * math.sin(fase / 2)}
            g['raiz'] = 4 * f2 * math.sin(fase / 2)
            g['cabeza'] += 7 * f2 * math.sin(fase / 2 + 0.6)
            for l in self.libres:
                fuera = 1 if self.P[f'hombro_{l}'][0] < self.P['cuello'][0] else -1
                arriba = 0.5 + 0.5 * math.sin(fase + (0 if l == 'i' else math.pi))
                g[f'brazo_{l}'] = self._hacia(f'brazo_{l}', fuera * (60 + 70 * arriba)) * min(1.0, f2)
                g[f'antebrazo_{l}'] = fuera * 40 * arriba
        # Respira siempre un poco.
        extra.setdefault('torso', {})
        extra['torso'] = {**extra['torso'], 'sy': extra['torso'].get('sy', 1.0) * (1 + 0.006 * f * math.sin(4 * math.pi * t / CICLO_S))}
        return g, extra

    def piezas(self):
        """Las piezas separadas un poco (vista explotada) y en colores, para revisar el corte."""
        cv2 = self.cv2
        fondo = Image.new('RGBA', (self.W, self.H), (60, 60, 60, 255))
        base = np.zeros((self.H, self.W, 3), np.float32)
        tinta = [(230, 80, 70), (80, 160, 240), (90, 200, 120), (240, 190, 60), (180, 110, 230), (60, 210, 210), (240, 140, 60)]
        a = np.zeros((self.H, self.W), np.float32)
        for k, i in enumerate(sorted(range(len(self.huesos)), key=self._rango)):
            p = self.peso[i][..., None]
            col = self.rgb * 0.55 + np.array(tinta[k % len(tinta)], np.float32) * 0.45
            base = base * (1 - p) + col * p
            a = a * (1 - self.peso[i]) + self.peso[i]
        g = Image.fromarray(np.dstack([np.clip(base / np.maximum(a, 1e-4)[..., None], 0, 255), a * 255]).astype(np.uint8), 'RGBA')
        fondo.alpha_composite(g)
        d = ImageDraw.Draw(fondo)
        for n, r in self.tapas.items():
            x, y = self.P[{h[0]: h[1] for h in self.huesos}[n]]
            d.ellipse((x - r, y - r, x + r, y + r), outline=(255, 255, 255), width=2)
        return fondo.crop((self.mx, self.my, self.mx + self.w, self.my + self.h))


def info_muneco(ruta, salida=None, puntos=None):
    """Para revisar un muñeco por piezas: cada pieza en un color con sus bisagras, si está de frente o de perfil y
    qué gestos puede hacer."""
    im = Image.open(ruta).convert('RGBA')
    if max(im.size) > 1080:
        im.thumbnail((1080, 1080), Image.LANCZOS)
    m = Muneco(im, 'hablar', 0.5, puntos)
    salida = salida or os.path.splitext(ruta)[0] + '-piezas.png'
    m.piezas().convert('RGB').save(salida)
    nombres = [h[0] for h in m.huesos]
    faltan = [n for n in ('muslo_i', 'muslo_d', 'pierna_i', 'pierna_d') if n not in nombres]
    gestos = ['hablar', 'asentir', 'ladear', 'peso'] + (['saludar', 'senalar', 'explicar'] if m.libres else [])
    if not faltan:
        gestos += list(GESTOS_PIERNAS)
    avisos = []
    if faltan:
        avisos.append('No veo las piernas enteras: solo puede mover la parte de arriba. Genera al personaje de cuerpo '
                      'entero, de pie, con los pies en la imagen.')
    if not m.libres:
        avisos.append('Los brazos van pegados al cuerpo: no puede saludar ni señalar (al moverlos dejarían un hueco). '
                      'Genéralo con los brazos un poco separados.')
    return {'dibujo': salida, 'piezas': nombres, 'vista': 'perfil' if m.perfil else 'frente',
            **({'mira_a': 'derecha' if m.adelante > 0 else 'izquierda'} if m.perfil else {}),
            'gestos': gestos, **({'avisos': avisos} if avisos else {})}


def hacer_marioneta(imagen, nombre, partes=None, caras=None, puntos=None, descripcion='', relleno=None):
    """Arma una marioneta 2.5D en modelos-3d/<nombre>/ (ver marioneta.py). Con «pedir» en partes o caras, deja la lista
    para `medios` que las genera con Nano Banana y dice cómo seguir."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from PIL import Image
    import marioneta as mar
    leer = lambda v: json.loads(open(v, encoding='utf-8').read() if os.path.isfile(v) else v) if v and v != 'pedir' else None
    if partes == 'pedir' or caras == 'pedir':
        lista = (mar.pedido_de_partes(imagen, nombre) if partes == 'pedir' else []) + (mar.pedido_de_caras(imagen, nombre) if caras == 'pedir' else [])
        ruta = f'marioneta-{nombre}-pedido.json'
        with open(ruta, 'w', encoding='utf-8') as f:
            json.dump(lista, f, ensure_ascii=False, indent=1)
        return {'pedido': ruta, 'siguiente': f'python kit/kit.py medios {ruta}; luego esta misma orden con --partes y/o --caras '
                '{"nombre": "medios/…"} (las partes, sus -recorte.png).'}
    if relleno:
        mar.RELLENO = relleno
    im, tapados = mar.tapar_huecos(Image.open(imagen).convert('RGBA'))
    pts = leer(puntos)
    if pts:
        pts = {k: (v[0] * im.width, v[1] * im.height, 1.0) for k, v in pts.items()}
    base = esqueleto(im)
    if pts:
        base.update(pts)
    carpeta = os.path.join('modelos-3d', nombre)
    os.makedirs(carpeta, exist_ok=True)
    datos = mar.armar(im, base, carpeta, nombre, partes=leer(partes))
    # los pies sueltos, con su tobillo: se apoyan planos aunque la pierna se abra
    mar.separar_pies(carpeta)
    if caras and caras != 'pedir':
        mar.poner_caras(carpeta, imagen, leer(caras))
    ficha = mar.guardar(carpeta, nombre, descripcion)
    im.thumbnail((512, 512))
    fondo = Image.new('RGB', im.size, (235, 235, 235))
    fondo.paste(im, mask=im.split()[3])
    fondo.save(os.path.join(carpeta, 'vista.jpg'), quality=88)
    return {'carpeta': carpeta.replace('\\', '/'), 'revision': f'{carpeta}/revision.jpg'.replace('\\', '/'),
            'piezas': [p['nombre'] for p in datos['piezas']], 'caras': ficha['caras'],
            **({'huecos': f'tapé {tapados} px huecos (ropa del color del croma) con {mar.RELLENO}; otro color: --relleno "#hex"'} if tapados else {}),
            'acciones': ['quieto', 'caminar', 'correr', 'saludar', 'hablar', 'senalar', 'celebrar', 'saltar', 'asentir', 'negar',
                         'enojarse', 'llorar', 'asustarse', 'sorprenderse', 'pensar', 'bailar', 'dormir'],
            'uso': f"Mira revision.jpg (cada pieza de un color). En crear3d: const p = await modelo('{nombre}', {{ alto: 1.7 }}); "
                   "escena.add(p.objeto); actuar(p, t, [[0, 'saludar'], [2, 'caminar', [3, 0, 0]]]); p.cara('Feliz')."}


def info_esqueleto(ruta, salida=None):
    """Para revisar una marioneta antes de usarla: el esqueleto dibujado, los puntos y qué gestos puede hacer."""
    im = Image.open(ruta).convert('RGBA')
    if max(im.size) > 1080:
        im.thumbnail((1080, 1080), Image.LANCZOS)
    m = Marioneta(im, 'hablar')
    salida = salida or os.path.splitext(ruta)[0] + '-esqueleto.png'
    m.dibujo().convert('RGB').save(salida)
    puntos = {n: [round((p[0] - m.mx) / m.w, 3), round((p[1] - m.my) / m.h, 3)] for n, p in m.P.items()}
    con_brazo = ['saludar', 'senalar', 'explicar'] if m.libres else []
    return {'dibujo': salida, 'puntos': puntos, 'brazos_libres': len(m.libres),
            'gestos': ['hablar', 'asentir', 'ladear', 'peso'] + con_brazo,
            **({'aviso': 'Los brazos van pegados o cruzados delante del cuerpo: solo cabeza, respiración y peso. Para '
                         'saludar o señalar, genera al personaje con los brazos separados del cuerpo.'} if not m.libres else {})}
# <<< marioneta


class VideoCapa:
    """Un video encima (un personaje recortado que se mueve): lee sus cuadros en orden, con su transparencia
    si es un WebM con canal alfa, y vuelve a empezar si la capa dura más que el clip."""

    def __init__(self, ruta, L):
        self.ruta, self.L = ruta, L
        r = subprocess.run([FFPROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,codec_name',
                            '-show_entries', 'format=duration', '-of', 'json', ruta], capture_output=True, text=True)
        d = json.loads(r.stdout or '{}')
        st = (d.get('streams') or [{}])[0]
        self.w, self.h = int(st.get('width', 0)), int(st.get('height', 0))
        self.dur = max(0.1, float((d.get('format') or {}).get('duration') or 1))
        self.vp9 = st.get('codec_name') == 'vp9'
        # A lo más del ancho del cuadro (más grande no gana nada y gasta memoria).
        if self.w > L.W:
            self.h, self.w = round(self.h * L.W / self.w), L.W
        self.h += self.h % 2
        self.proc, self.leido, self.ultimo = None, -1, None

    def _abrir(self, desde):
        if self.proc:
            self.proc.kill()
        # El decodificador de libvpx es el que entrega el canal alfa de un WebM.
        orden = [FFMPEG, '-v', 'error', *(['-c:v', 'libvpx-vp9'] if self.vp9 else []), '-ss', f'{desde:.3f}', '-i', self.ruta,
                 '-vf', f'fps={self.L.fps},scale={self.w}:{self.h}', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']
        self.proc = subprocess.Popen(orden, stdout=subprocess.PIPE)
        self.leido = round(desde * self.L.fps) - 1

    def cuadro(self, t):
        n = round((t % self.dur) * self.L.fps)
        if self.proc is None or n < self.leido or n > self.leido + self.L.fps * 2:
            self._abrir(n / self.L.fps)
        tam = self.w * self.h * 4
        while self.leido < n:
            datos = self.proc.stdout.read(tam)
            if len(datos) < tam:
                break
            self.ultimo = Image.frombytes('RGBA', (self.w, self.h), datos)
            self.leido += 1
        return self.ultimo or Image.new('RGBA', (self.w, self.h), (0, 0, 0, 0))


def gauss(im, radio):
    """Desenfoque gaussiano de una imagen de Pillow con OpenCV (varias veces más rápido; el mismo `radio`, que en Pillow es
    la desviación del desenfoque)."""
    import cv2
    if radio <= 0.05:
        return im
    a = np.asarray(im)
    return Image.fromarray(cv2.GaussianBlur(a, (0, 0), float(radio), borderType=cv2.BORDER_REPLICATE), im.mode)


# Mover, escalar y girar imágenes con OpenCV (usa todos los núcleos y es mucho más rápido que Pillow), con decimales.
_ARRAYS = {}


def _arr(im):
    """La imagen como array (sin copiarla cada cuadro si es la misma imagen)."""
    clave = id(im)
    hit = _ARRAYS.get(clave)
    if hit is not None and hit[0] is im:
        return hit[1]
    a = np.asarray(im)
    if len(_ARRAYS) > 256:
        _ARRAYS.clear()
    _ARRAYS[clave] = (im, a)
    return a


def afin(im, ancho, alto, datos):
    """Como `im.transform((ancho, alto), Image.AFFINE, datos, BICUBIC)` de Pillow (`datos`: de cada píxel de la salida
    al de la imagen), pero con OpenCV. Pillow mide desde el borde del píxel y OpenCV desde su centro: se corrige."""
    import cv2
    a, b, c, d, e, f = datos
    M = np.float32([[a, b, a * 0.5 + b * 0.5 + c - 0.5], [d, e, d * 0.5 + e * 0.5 + f - 0.5]])
    out = cv2.warpAffine(_arr(im), M, (int(ancho), int(alto)), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP,
                         borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    return out


def pegar_suave(lienzo, im, cx, cy, ancho, giro=0.0, alfa=1.0):
    """Pega `im` (RGBA) centrada en (cx, cy), con `ancho` píxeles y girada `giro` grados (a favor del
    reloj), todo con decimales: una capa que se mueve o crece despacio no tiembla."""
    s = ancho / im.width
    if s <= 0:
        return
    ang = math.radians(giro)
    co, si = math.cos(ang), math.sin(ang)
    hw, hh = ancho / 2, im.height * s / 2
    ex, ey = abs(hw * co) + abs(hh * si), abs(hw * si) + abs(hh * co)
    x0, y0 = math.floor(cx - ex) - 1, math.floor(cy - ey) - 1
    bw, bh = math.ceil(cx + ex) + 2 - x0, math.ceil(cy + ey) + 2 - y0
    # Solo la parte de la caja que cae dentro del cuadro (una capa grande que sobresale no se calcula entera).
    vx0, vy0 = max(x0, 0), max(y0, 0)
    vx1, vy1 = min(x0 + bw, lienzo.width), min(y0 + bh, lienzo.height)
    if vx1 <= vx0 or vy1 <= vy0:
        return
    # De cada píxel de esa zona al de la imagen: deshacer el giro y la escala.
    dx, dy = vx0 - cx, vy0 - cy
    datos = (co / s, si / s, (dx * co + dy * si) / s + im.width / 2,
             -si / s, co / s, (-dx * si + dy * co) / s + im.height / 2)
    pieza = afin(im.convert('RGBA') if im.mode != 'RGBA' else im, vx1 - vx0, vy1 - vy0, datos)
    if alfa < 0.999:
        pieza = pieza.copy()
        pieza[..., 3] = (pieza[..., 3].astype(np.float32) * alfa + 0.5).astype(np.uint8)
    lienzo.alpha_composite(Image.fromarray(pieza, 'RGBA'), (vx0, vy0))


# Escena 2.5D (igual que en el editor): una capa muy cercana (profundidad 1) se mueve 1 + PARALAJE veces
# lo que el fondo; el desenfoque más fuerte es esta fracción del ancho del cuadro.
PARALAJE = 1.5
DESENFOQUE_MAX = 0.012
# Cámara en mano: cuánto se mueve el encuadre (fracción del cuadro con temblor 1) y el zoom de más que le deja sitio.
TEMBLOR_AMPLITUD = 0.007
TEMBLOR_ZOOM = 0.04


def vaiven(s):
    """El vaivén de la cámara en mano en el segundo `s`, de -1 a 1 en cada eje (igual que en el editor)."""
    P = 2 * math.pi
    return (0.6 * math.sin(P * 0.53 * s) + 0.3 * math.sin(P * 1.37 * s + 1.3) + 0.1 * math.sin(P * 3.1 * s + 2.1),
            0.6 * math.sin(P * 0.41 * s + 0.7) + 0.3 * math.sin(P * 1.13 * s + 2.4) + 0.1 * math.sin(P * 2.7 * s + 0.4))


def desenfoque_de_campo(m, p):
    """Con profundidad de campo en una foto («campo» y «foco»), cuánto se desenfoca lo que está a la profundidad p."""
    campo = float(m.get('campo') or 0)
    return min(1.0, campo * abs(p - float(m.get('foco', 0.5))) * 1.5) if campo > 0 else 0.0


def ventana_fraccion(foto, t):
    """La ventana de una foto en `t` en fracción de su imagen (igual para dos fotos de la misma imagen)."""
    x0, y0, cw, ch = foto.ventana_en(t)
    iw, ih = foto.img.size
    return x0 / iw, y0 / ih, cw / iw, ch / ih


def paralaje(c, t, x, y, ancho, momentos=None):
    """Dónde se ve una capa con profundidad: la cámara de la foto de debajo (su encuadre, acercamiento y
    paneo) va del encuadre de cuando apareció la capa al de ahora, y la capa hace lo mismo multiplicado
    por su cercanía. Así un paisaje hecho de recortes se siente con distancia. Si la escena sigue con otra
    foto de la MISMA imagen (otro encuadre), la capa sigue a esa: el fondo cambia de toma y ella con él."""
    base = c.get('base')
    if c.get('profundidad') is None or base is None:
        return x, y, ancho
    ahora = base
    if momentos:
        otra = foto_de_fondo(momentos, t)
        if otra is not None and otra is not base and otra.m.get('archivo') == base.m.get('archivo'):
            ahora = otra
    def mover(a, b, f, x, y, ancho):
        A = a[2] / b[2]
        bx, by = (a[0] - b[0]) / b[2], (a[1] - b[1]) / b[3]
        return x + f * (A * x + bx - x), y + f * (A * y + by - y), ancho * A ** f

    m = 1 + PARALAJE * c['profundidad']
    r = ventana_fraccion(base, c['desde'])
    k = ventana_fraccion(ahora, t)
    if ahora is base:
        return mover(r, k, m, x, y, ancho)
    # Corte a otro encuadre de la misma escena: la capa se recoloca calzada con el fondo al empezar la toma (sin
    # multiplicar el salto) y luego se mueve con paralaje.
    s = ventana_fraccion(ahora, ahora.desde)
    return mover(s, k, m, *mover(r, s, 1, x, y, ancho))


def desenfocar(c, im, ancho_px, L, fija):
    """La capa fuera de foco, con margen transparente para que el borde se difumine sin cortarse."""
    if not c.get('desenfoque'):
        return im, ancho_px
    if fija and c.get('_borrosa'):
        return c['_borrosa']
    sigma = c['desenfoque'] * DESENFOQUE_MAX * L.W * im.width / max(1.0, ancho_px)
    mg = max(1, math.ceil(sigma * 3))
    lienzo = Image.new('RGBA', (im.width + 2 * mg, im.height + 2 * mg), (0, 0, 0, 0))
    lienzo.paste(im, (mg, mg))
    # Con el color premultiplicado, para que el borde no se ensucie de negro.
    a = np.asarray(lienzo, dtype=np.float32)
    al = a[..., 3:4] / 255
    pre = gauss(Image.fromarray(np.clip(np.dstack([a[..., :3] * al, a[..., 3:4]]), 0, 255).astype(np.uint8), 'RGBA'), sigma)
    b = np.asarray(pre, dtype=np.float32)
    rgb = b[..., :3] / np.maximum(b[..., 3:4] / 255, 1e-3)
    sale = Image.fromarray(np.clip(np.dstack([rgb, b[..., 3:4]]), 0, 255).astype(np.uint8), 'RGBA')
    r = (sale, ancho_px * lienzo.width / im.width)
    if fija:
        c['_borrosa'] = r
    return r


def foto_de_fondo(momentos, t):
    """La foto que se ve de fondo en `t` (la última que empezó): su cámara es la de la escena."""
    base = None
    for m in momentos:
        if isinstance(m, Foto) and m.desde <= t + 1e-3:
            base = m
    return base


def estado_capa(c, dt):
    """Dónde está una capa `dt` s después de aparecer: igual que estadoCapa del editor (recorrido suave
    hasta `fin` y entrada desde un lado en 0,45 s)."""
    f = c['fin']
    p = ease_in_out(tramo(dt, 0, max(0.1, c['hasta'] - c['desde']))) if f else 0
    x = c['x'] + (f['x'] - c['x']) * p if f else c['x']
    y = c['y'] + (f['y'] - c['y']) * p if f else c['y']
    ancho = c['ancho'] + (f['ancho'] - c['ancho']) * p if f else c['ancho']
    giro = c['giro'] + (f['giro'] - c['giro']) * p if f else c['giro']
    k = 1 - (1 - tramo(dt, 0, 0.45)) ** 3
    lado = {'izquierda': ('x', -ancho / 2 - 0.02), 'derecha': ('x', 1 + ancho / 2 + 0.02), 'arriba': ('y', -0.35), 'abajo': ('y', 1.35)}.get(c['entrada'])
    if lado and lado[0] == 'x':
        x = lado[1] + (x - lado[1]) * k
    elif lado:
        y = lado[1] + (y - lado[1]) * k
    return x, y, ancho, giro


def aplicar_filtros(lienzo, L, t):
    """Los filtros de todo el video (como los del editor): trama de imprenta, polvo, grano, viñeta y
    parpadeo. Van encima de la escena y las capas, y debajo de los subtítulos. Lo que no cambia de un cuadro a otro
    (la trama, la viñeta) se calcula una vez; el resto, en float32 y sin copias de más."""
    import cv2
    f = L.filtros
    if not f:
        return lienzo
    a = np.asarray(lienzo.convert('RGB'), dtype=np.float32)
    cache = L._f
    if f.get('trama'):
        if 'trama' not in cache:
            k = 2 * math.pi / max(3, L.W / 180)
            yy, xx = np.mgrid[0:L.H, 0:L.W].astype(np.float32)
            b = (0.5 + 0.5 * np.sin(xx * k) * np.sin(yy * k))[..., None]
            cache['trama'] = (2 * b, 2 * (1 - b))
        dos_b, dos_nb = cache['trama']
        # Mezcla «overlay», como en el MP4.
        sup = np.where(a < 128, a * dos_b, 255 - (255 - a) * dos_nb)
        sup -= a
        sup *= 0.45 * f['trama']
        a += sup
    if f.get('polvo'):
        rng = np.random.default_rng(int(t * L.fps) + 3)
        w3, h3 = max(16, L.W // 3), max(16, L.H // 3)
        motas = (rng.random((h3, w3)) > 1 - 0.0016 * f['polvo']).astype(np.float32) * 255
        n = int(round(t * L.fps))
        if n % 7 > 4:
            motas[:, (n * 97) % w3] = np.maximum(motas[:, (n * 97) % w3], 170)
        motas = cv2.resize(motas.astype(np.uint8), (L.W, L.H), interpolation=cv2.INTER_LINEAR).astype(np.float32)[..., None]
        # Mezcla «screen»: lo claro de las motas aclara.
        sup = (255 - a) * (255 - motas)
        sup *= -1 / 255
        sup += 255 - a
        sup *= 0.7 * f['polvo']
        a += sup
    if f.get('grano'):
        rng = np.random.default_rng(int(t * L.fps) * 7 + 1)
        ruido = rng.standard_normal((L.H // 2 + 1, L.W // 2 + 1)).astype(np.float32)
        ruido = cv2.resize(ruido, (ruido.shape[1] * 2, ruido.shape[0] * 2), interpolation=cv2.INTER_NEAREST)[:L.H, :L.W, None]
        ruido *= 30 * f['grano'] * 0.6
        a += ruido
    if f.get('vineta'):
        ang = 0.2 + 0.6 * f['vineta']
        clave = ('vineta', round(ang, 4))
        if clave not in cache:
            yy, xx = np.mgrid[0:L.H, 0:L.W].astype(np.float32)
            r = np.sqrt(((xx / L.W - 0.5) * 2) ** 2 + ((yy / L.H - 0.5) * 2) ** 2) / math.sqrt(2)
            cache[clave] = np.clip(1 - (r * ang * 1.6) ** 2, 0, 1).astype(np.float32)[..., None]
        a *= cache[clave]
    if f.get('parpadeo'):
        a += 255 * 0.045 * f['parpadeo'] * math.sin(t * 31) * math.sin(t * 7.3)
    np.clip(a, 0, 255, out=a)
    return Image.fromarray(cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2RGBA), 'RGBA')


def mascara_cristal(zonas, W, H):
    """Dónde desenfoca el cristal de un gráfico (0 a 255), del tamaño de su imagen: rectángulos con esquinas redondeadas
    o elipses, girados sobre su centro, con medio píxel de suavizado. Igual que la máscara del MP4 (exportar.ts)."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xx += 0.5
    yy += 0.5
    m = np.zeros((H, W), np.float32)
    for z in zonas:
        a = math.radians(z['giro'])
        dx, dy = xx - z['x'] * W, yy - z['y'] * H
        u = dx * math.cos(a) + dy * math.sin(a)
        v = dy * math.cos(a) - dx * math.sin(a)
        hw, hh = z['w'] * W / 2, z['h'] * H / 2
        if z['elipse']:
            k = (1 - np.hypot(u / max(0.5, hw), v / max(0.5, hh))) * max(0.5, min(hw, hh)) + 0.5
        else:
            r = max(0.5, min(z['rx'] * W, hw, hh))
            k = r - np.hypot(np.maximum(np.abs(u) - (hw - r), 0), np.maximum(np.abs(v) - (hh - r), 0)) + 0.5
        np.maximum(m, np.clip(k, 0, 1), out=m)
    return (m * 255 + 0.5).astype(np.uint8)


def cristal_detras(lienzo, c, cx, cy, ancho_px, giro, alfa):
    """Desenfoca lo que ya está en `lienzo` donde caen los cristales de la capa (antes de pegarla encima), como el
    backdrop-filter del editor. La máscara sigue a la capa: el mismo sitio, tamaño, giro y transparencia."""
    if c.get('_cristal') is None:
        im = c['im']
        a = mascara_cristal(c['cristal'], im.width, im.height)
        blanco = np.full_like(a, 255)
        c['_cristal'] = Image.fromarray(np.dstack([blanco, blanco, blanco, a]), 'RGBA')
    sigma = max(z['desenfoque'] for z in c['cristal']) * ancho_px
    if sigma <= 0.05:
        return
    capa = Image.new('RGBA', lienzo.size, (0, 0, 0, 0))
    pegar_suave(capa, c['_cristal'], cx, cy, ancho_px, giro, alfa)
    m = np.asarray(capa)[..., 3]
    ys, xs = np.nonzero(m)
    if not len(xs):
        return
    # Solo la zona del cristal (con margen para el desenfoque), no el cuadro entero.
    mg = math.ceil(sigma * 3) + 1
    x0, x1 = max(0, int(xs.min()) - mg), min(lienzo.width, int(xs.max()) + 1 + mg)
    y0, y1 = max(0, int(ys.min()) - mg), min(lienzo.height, int(ys.max()) + 1 + mg)
    trozo = lienzo.crop((x0, y0, x1, y1))
    o = np.asarray(trozo, dtype=np.float32)
    b = np.asarray(gauss(trozo, min(200.0, sigma)), dtype=np.float32)
    k = m[y0:y1, x0:x1, None].astype(np.float32) / 255
    lienzo.paste(Image.fromarray(np.clip(o + (b - o) * k + 0.5, 0, 255).astype(np.uint8), 'RGBA'), (x0, y0))


def capas_encima(lienzo, L, t):
    """Dibuja las capas visibles en `t`. El «pop» rebota como en el editor (45 % → 117 % → 100 % en 0,24 s)."""
    for c in L.capas:
        if not (c['desde'] <= t < c['hasta']):
            continue
        dt = t - c['desde']
        x, y, ancho, giro = estado_capa(c, dt)
        x, y, ancho = paralaje(c, t, x, y, ancho, getattr(L, 'momentos', None))
        escala, alfa = ancho / c['ancho'], 1.0
        if c['entrada'] == 'pop':
            escala *= pop(dt)
            alfa = min(1.0, dt / 0.08)
        elif c['entrada'] == 'fundido':
            alfa = min(1.0, dt / 0.35)
        alfa *= 1 - tramo(t, c['hasta'] - 0.12, c['hasta'])
        if alfa <= 0.01:
            continue
        if c['video']:
            im, ancho_px = c['video'].cuadro(c['desde_video'] + dt), L.W * c['ancho'] * escala
        elif c['animada']:
            # La animada trae margen alrededor: se agranda en la misma proporción para que la imagen mida lo mismo.
            an = c['animada']
            im, ancho_px = an.cuadro(dt), L.W * c['ancho'] * escala * an.W / an.w
        else:
            im, ancho_px = c['im'], L.W * c['ancho'] * escala
        if c.get('cristal'):
            cristal_detras(lienzo, c, L.W * x, L.H * y, L.W * c['ancho'] * escala, giro, alfa)
        if c.get('desenfoque'):
            fija = not c['video'] and not c['animada']
            im, factor = desenfocar(c, im, L.W * c['ancho'], L, fija)
            ancho_px *= factor / (L.W * c['ancho'])
        pegar_suave(lienzo, im, L.W * x, L.H * y, ancho_px, giro, alfa)
    return lienzo


class Momento:
    """Algo que se ve entre `desde` y `hasta`. Lo que va después en la lista se dibuja encima."""

    def __init__(self, m, L):
        self.m, self.L = m, L
        self.desde = float(m.get('desde', 0))
        self.hasta = float(m.get('hasta', self.desde + 2))
        # Con una transición con movimiento (barrido, zoom…), su entrada dura más que un fundido.
        self.tipo_entrada = m.get('transicion') if m.get('transicion') in TRANSICIONES_KIT else None
        self.entra = float(m.get('entra', 0.45 if self.tipo_entrada and self.tipo_entrada != 'fundido' else L.transicion))

    def visible(self, t):
        # Se queda un poco más para que lo siguiente entre encima sin dejar un hueco (un barrido lo empuja 0,45 s).
        return self.desde - 1e-6 <= t < self.hasta + max(self.L.transicion, 0.5)

    def opacidad(self, t):
        return ease_in_out(tramo(t, self.desde, self.desde + self.entra)) if self.entra > 0 else 1.0

    def rotulo(self, capa, t):
        txt = self.m.get('rotulo')
        if not txt:
            return
        k = ease_out(tramo(t, self.desde + 0.06, self.desde + 0.32)) * (1 - tramo(t, self.hasta - 0.12, self.hasta))
        if k <= 0.01:
            return
        L = self.L
        f = fuente(self.m.get('fuente_rotulo', L.fuente), int(self.m.get('tam_rotulo', L.W * 0.104)))
        y = L.H * (0.105 if self.m.get('rotulo_pos', 'arriba') == 'arriba' else 0.82) + (1 - k) * 18
        col = color(self.m.get('color_rotulo'), L.texto) + (round(255 * k),)
        # Primero una sombra suave (para leerse sobre cualquier foto) y encima el texto.
        sombra = Image.new('RGBA', capa.size, (0, 0, 0, 0))
        texto_centrado(ImageDraw.Draw(sombra), L.W / 2, y + 3, txt, f, (0, 0, 0, round(120 * k)))
        capa.alpha_composite(gauss(sombra, 8))
        texto_centrado(ImageDraw.Draw(capa), L.W / 2, y, txt, f, col)


def ventana(iw, ih, W, H, zoom, cx, cy):
    """La parte de una imagen (x0, y0, ancho, alto, con decimales) que llena W×H con ese zoom y centro."""
    esc = max(W / iw, H / ih) * max(1.0, zoom)
    cw, ch = W / esc, H / esc
    x0 = min(max(0.0, cx * iw - cw / 2), iw - cw)
    y0 = min(max(0.0, cy * ih - ch / 2), ih - ch)
    return x0, y0, cw, ch


def recorte_suave(im, W, H, x0, y0, cw, ch):
    """Esa parte de la imagen llevada a W×H con posición y escala con decimales: sin el temblor de
    redondear a píxeles enteros en cada cuadro (un acercamiento lento o un paneo quedan como de cámara)."""
    return Image.fromarray(afin(im, W, H, (cw / W, 0, x0, 0, ch / H, y0)), im.mode)


class Foto(Momento):
    """Una foto a pantalla completa, encuadrada, con acercamiento lento, rótulo y brillo opcional.
    Con `camara` ({"zoom", "cx", "cy"}) la cámara va del `encuadre` a ese otro encuadre, suave: un paneo
    o un acercamiento a un detalle. Todo con decimales, sin temblor."""

    def __init__(self, m, L):
        super().__init__(m, L)
        im = tapar(abrir_foto(L.ruta(m['archivo'])), m.get('tapar'))
        e = m.get('encuadre') or {}
        cam = m.get('camara') if isinstance(m.get('camara'), dict) else None
        self.ini = (float(e.get('zoom', 1)), float(e.get('cx', 0.5)), float(e.get('cy', 0.5)))
        self.fin = (float(cam.get('zoom', self.ini[0])), float(cam.get('cx', self.ini[1])), float(cam.get('cy', self.ini[2]))) if cam else None
        self.margen = 1.06 if m.get('acercar', True) and not cam else 1.0
        # Cámara en mano (0 a 1) y profundidad de campo (el fondo está a profundidad 0).
        self.temblor = min(1.0, max(0.0, float(m.get('temblor') or 0)))
        self.borroso = desenfoque_de_campo(m, 0)
        # La foto, al tamaño justo para el zoom más grande (más grande no gana nitidez y es más lenta).
        zmax = max(self.ini[0], self.fin[0] if self.fin else 0) * self.margen * (1 + TEMBLOR_ZOOM * self.temblor)
        esc = max(L.W / im.width, L.H / im.height) * zmax
        if esc < 1:
            im = im.resize((max(1, round(im.width * esc)), max(1, round(im.height * esc))), Image.LANCZOS)
        self.img = im

    def ventana_en(self, t):
        """La parte de la foto que se ve en `t` (x0, y0, ancho, alto en píxeles de la foto, con decimales)."""
        L = self.L
        p = tramo(t, self.desde, self.hasta)
        if self.fin:
            k = ease_in_out(p)
            zoom, cx, cy = (a + (b - a) * k for a, b in zip(self.ini, self.fin))
        else:
            zoom, cx, cy = self.ini
            zoom *= 1 + (self.margen - 1) * ease_out(p)
        if not self.temblor:
            return ventana(self.img.width, self.img.height, L.W, L.H, zoom, cx, cy)
        # La cámara en mano: un poco de zoom de más para tener sitio y el encuadre que va y viene.
        x0, y0, cw, ch = ventana(self.img.width, self.img.height, L.W, L.H, zoom * (1 + TEMBLOR_ZOOM * self.temblor), cx, cy)
        vx, vy = vaiven(min(max(0.0, t - self.desde), self.hasta - self.desde))
        x0 = min(max(0.0, x0 + TEMBLOR_AMPLITUD * self.temblor * vx * cw), self.img.width - cw)
        y0 = min(max(0.0, y0 + TEMBLOR_AMPLITUD * self.temblor * vy * ch), self.img.height - ch)
        return x0, y0, cw, ch

    def cuadro(self, t):
        L = self.L
        im = recorte_suave(self.img, L.W, L.H, *self.ventana_en(t))
        if self.borroso > 0.005:
            im = gauss(im, self.borroso * DESENFOQUE_MAX * L.W)
        a = np.asarray(im, dtype=np.float32)
        if self.m.get('brillo'):
            a = barrido(a, (t - self.desde - 0.15) / 0.8 * 1.4 - 0.2)
        capa = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert('RGBA')
        self.rotulo(capa, t)
        return capa


class Video(Momento):
    """Un tramo de video a pantalla completa (cubre el cuadro), con rótulo opcional."""

    def __init__(self, m, L):
        super().__init__(m, L)
        e = m.get('encuadre') or {}
        dur = self.hasta + L.transicion - self.desde
        filtro = (f"fps={L.fps},scale={L.W}:{L.H}:force_original_aspect_ratio=increase,"
                  f"crop={L.W}:{L.H}:(iw-{L.W})*{e.get('cx', 0.5)}:(ih-{L.H})*{e.get('cy', 0.5)},format=rgb24")
        # El lector se abre cuando hace falta el primer cuadro y se cierra al acabar el tramo: con muchos clips y varios
        # trabajadores, abrirlos todos de entrada (un FFmpeg decodificando por clip y por trabajador) agota la memoria.
        self.orden = [FFMPEG, '-v', 'error', '-ss', str(m.get('inicio', 0)), '-t', f'{dur:.3f}', '-i', L.ruta(m['archivo']),
                      '-vf', filtro, '-f', 'rawvideo', '-']
        self.proc = None
        self.acabado = False
        self.leidos = 0
        self.ultimo = Image.new('RGB', (L.W, L.H), L.fondo)

    def cerrar(self):
        if self.proc is not None:
            try:
                self.proc.kill()
                self.proc.stdout.close()
            except OSError:
                pass
            self.proc = None
        self.acabado = True

    def cuadro(self, t):
        L = self.L
        quiero = int((t - self.desde) * L.fps)
        if self.proc is None and not self.acabado and self.leidos <= quiero:
            self.proc = subprocess.Popen(self.orden, stdout=subprocess.PIPE)
        while self.proc is not None and self.leidos <= quiero:
            datos = self.proc.stdout.read(L.W * L.H * 3)
            if len(datos) < L.W * L.H * 3:
                self.cerrar()  # se acabó el tramo: se queda el último cuadro
                break
            self.ultimo = Image.frombytes('RGB', (L.W, L.H), datos)
            self.leidos += 1
        capa = self.ultimo.convert('RGBA')
        self.rotulo(capa, t)
        return capa


class Comparar(Momento):
    """Antes y después: «deslizar» (una línea que destapa el después), «lado» o «arriba»."""

    def __init__(self, m, L):
        super().__init__(m, L)
        self.modo = m.get('modo', 'deslizar')
        e = m.get('encuadre') or {}
        a, d = abrir_foto(L.ruta(m['antes'])), abrir_foto(L.ruta(m['despues']))
        if self.modo == 'deslizar':
            self.a = encuadrar(a, L.W, L.H, e.get('zoom', 1), e.get('cx', .5), e.get('cy', .5))
            self.d = encuadrar(d, L.W, L.H, e.get('zoom', 1), e.get('cx', .5), e.get('cy', .5))
        elif self.modo == 'lado':
            self.a, self.d = encuadrar(a, L.W // 2, L.H), encuadrar(d, L.W - L.W // 2, L.H)
        else:
            self.a, self.d = encuadrar(a, L.W, L.H // 2), encuadrar(d, L.W, L.H - L.H // 2)
        self.rotulos = m.get('rotulos', ['Antes', 'Después'])

    def cuadro(self, t):
        L = self.L
        lienzo = Image.new('RGB', (L.W, L.H), L.fondo)
        if self.modo == 'deslizar':
            p = ease_in_out(tramo(t, self.desde + 0.3, self.desde + 0.3 + (self.hasta - self.desde) * 0.55))
            x = round(L.W * p)
            lienzo.paste(self.a, (0, 0))
            if x > 0:
                lienzo.paste(self.d.crop((0, 0, x, L.H)), (0, 0))
            a = np.asarray(lienzo, dtype=np.float32)
            if self.m.get('brillo') and p >= 1:
                a = barrido(a, (t - self.desde - 0.3 - (self.hasta - self.desde) * 0.55) / 0.8 * 1.4 - 0.2)
            lienzo = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
            d = ImageDraw.Draw(lienzo)
            if 0 < x < L.W:
                d.rectangle((x - 2, 0, x + 2, L.H), fill=L.acento)
            f = fuente(L.fuente, int(L.W * 0.07))
            y = L.H * 0.06
            if x < L.W * 0.85:
                d.text((L.W - d.textlength(self.rotulos[0], font=f) - L.W * 0.06, y), self.rotulos[0], font=f, fill=L.texto)
            if x > L.W * 0.15:
                d.text((L.W * 0.06, y), self.rotulos[1], font=f, fill=L.texto)
        else:
            lado = self.modo == 'lado'
            lienzo.paste(self.a, (0, 0))
            lienzo.paste(self.d, (L.W // 2, 0) if lado else (0, L.H // 2))
            a = np.asarray(lienzo, dtype=np.float32)
            if self.m.get('brillo'):
                parte = a[:, L.W // 2:] if lado else a[L.H // 2:]
                parte[:] = barrido(parte, (t - self.desde - 0.3) / 0.8 * 1.4 - 0.2)
            lienzo = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
            d = ImageDraw.Draw(lienzo)
            d.rectangle((L.W // 2 - 2, 0, L.W // 2 + 2, L.H) if lado else (0, L.H // 2 - 2, L.W, L.H // 2 + 2), fill=L.acento)
            f = fuente(L.fuente, int(L.W * (0.06 if lado else 0.07)))
            for i, (cx, y) in enumerate([(L.W / 4, L.H * 0.05), (L.W * 3 / 4, L.H * 0.05)] if lado else [(L.W / 2, L.H * 0.04), (L.W / 2, L.H * 0.54)]):
                texto_centrado(d, cx, y, self.rotulos[i], f, L.texto)
        return lienzo.convert('RGBA')


class Collage(Momento):
    """Varias fotos enteras en rejilla, con su rótulo debajo, entrando escalonadas."""

    def __init__(self, m, L):
        super().__init__(m, L)
        fotos = m['fotos']
        self.cols = int(m.get('columnas', 3))
        filas = math.ceil(len(fotos) / self.cols)
        hueco = int(L.W * 0.025)
        self.cw = (L.W - hueco * (self.cols + 1)) // self.cols
        alto_rotulo = int(L.W * 0.06) if m.get('rotulos') else 0
        self.ch = min(int(self.cw * 1.4), (int(L.H * 0.8) - filas * alto_rotulo) // filas - hueco)
        self.alto_rotulo = alto_rotulo
        zonas = m.get('tapar') or {}
        self.fotos = [caber(tapar(abrir_foto(L.ruta(f)), zonas.get(str(i))), self.cw, self.ch) for i, f in enumerate(fotos)]
        total = filas * (self.ch + alto_rotulo + hueco)
        self.y0 = (L.H - total) // 2
        self.hueco = hueco

    def cuadro(self, t):
        L = self.L
        capa = Image.new('RGBA', (L.W, L.H), L.fondo + (255,))
        d = ImageDraw.Draw(capa)
        rotulos = self.m.get('rotulos') or []
        brillo = set(self.m.get('brillo') or [])
        f = fuente(L.fuente, int(L.W * 0.04))
        for i, im in enumerate(self.fotos):
            fila, col = divmod(i, self.cols)
            e = ease_out(tramo(t, self.desde + i * 0.07, self.desde + i * 0.07 + 0.45))
            if e <= 0:
                continue
            x = self.hueco + col * (self.cw + self.hueco) + (self.cw - im.width) // 2
            y = self.y0 + fila * (self.ch + self.alto_rotulo + self.hueco) + (self.ch - im.height) + round((1 - e) * 50)
            a = np.asarray(im, dtype=np.float32)
            if i in brillo:
                a = barrido(a, (t - self.desde - 0.35) / 0.8 * 1.4 - 0.2, fuerza=0.5)
            pieza = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert('RGBA')
            pieza.putalpha(round(255 * e))
            capa.alpha_composite(pieza, (x, y))
            if i < len(rotulos) and rotulos[i]:
                col_txt = L.texto + (round(255 * e),)
                texto_centrado(d, self.hueco + col * (self.cw + self.hueco) + self.cw / 2, y + im.height + 8, rotulos[i], f, col_txt)
        return capa


class Texto(Momento):
    """Una frase en líneas, entrando escalonada; `destacar` agranda una línea con el color de acento.
    Con `oscurecer` (0 a 1) oscurece y desenfoca lo que hay debajo en vez de tapar con fondo."""

    def __init__(self, m, L):
        super().__init__(m, L)
        self.entra = 0  # la frase entra línea a línea, sin fundido de conjunto

    def cuadro(self, t, debajo=None):
        L = self.L
        oscurecer = self.m.get('oscurecer')
        if oscurecer is not None and debajo is not None:
            k = ease_in_out(tramo(t, self.desde, self.desde + 0.6))
            base = debajo.convert('RGB')
            if k > 0.02:
                base = gauss(base, 10 * k)
            a = np.asarray(base, dtype=np.float32) * (1 - float(oscurecer) * k)
            capa = Image.fromarray(a.astype(np.uint8)).convert('RGBA')
        else:
            capa = Image.new('RGBA', (L.W, L.H), L.fondo + (255,))
        lineas = self.m.get('lineas') or []
        destacar = self.m.get('destacar')
        tams = [int(L.W * (0.12 if i == destacar else 0.054)) for i in range(len(lineas))]
        alto = sum(int(s * 1.45) for s in tams)
        y = L.H * float(self.m.get('y', 0.5)) - alto / 2
        texto = Image.new('RGBA', (L.W, L.H), (0, 0, 0, 0))
        d = ImageDraw.Draw(texto)
        for i, (txt, s) in enumerate(zip(lineas, tams)):
            k = ease_out(tramo(t, self.desde + 0.4 + i * 0.18, self.desde + 0.95 + i * 0.18))
            if k > 0.01:
                f = fuente('normal' if i == destacar else L.fuente, s)
                col = (L.acento if i == destacar else L.texto) + (round(255 * k),)
                texto_centrado(d, L.W / 2, y + (1 - k) * 30, txt, f, col, espacio=0 if i == destacar else int(s * 0.18))
            y += int(s * 1.45)
        k = ease_out(tramo(t, self.desde + 1.0, self.desde + 1.6))
        if k > 0 and destacar is not None:
            d.line((L.W / 2 - L.W * 0.15 * k, y + 8, L.W / 2 + L.W * 0.15 * k, y + 8), fill=L.acento + (255,), width=3)
        if self.m.get('brillo', True):
            a = np.asarray(texto, dtype=np.float32)
            hay = a[..., 3:4] > 20
            for t0 in (self.desde + 0.95, self.desde + 1.9):
                p = (t - t0) / 0.9 * 1.4 - 0.2
                if -0.2 < p < 1.2:
                    yy, xx = np.mgrid[0:L.H, 0:L.W].astype(np.float32)
                    u = ((xx / L.W) + 0.35 * (yy / L.H)) / 1.35
                    luz = np.exp(-((u - p) / 0.06) ** 2)[..., None]
                    a[..., :3] = np.where(hay, a[..., :3] + (255 - a[..., :3]) * luz, a[..., :3])
            texto = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')
        capa.alpha_composite(texto)
        return capa


# ---------------------------------------------------------------------------
# Piezas encima (títulos, etiquetas, palabras) y piezas de documental (objeto, apiladas)
# ---------------------------------------------------------------------------

def coef_perspectiva(destino, origen):
    """Los 8 coeficientes de PIL para llevar los 4 puntos `destino` (salida) a `origen` (entrada)."""
    a, b = [], []
    for (x, y), (X, Y) in zip(destino, origen):
        a.append([x, y, 1, 0, 0, 0, -X * x, -X * y])
        b.append(X)
        a.append([0, 0, 0, x, y, 1, -Y * x, -Y * y])
        b.append(Y)
    return np.linalg.solve(np.array(a, dtype=np.float64), np.array(b, dtype=np.float64)).tolist()


def pop(dt):
    """El rebote de entrada (45 % → 117 % → 100 % en 0,24 s), el mismo de las capas del editor."""
    if dt < 0:
        return 0.0
    return 0.45 + dt / 0.13 * 0.72 if dt < 0.13 else (1.17 - (dt - 0.13) / 0.11 * 0.17 if dt < 0.24 else 1.0)


def con_sombra(capa, texto, fuerza=140, radio=10, baja=4):
    """Pega `texto` (RGBA) en `capa` con una sombra suave debajo, para leerse sobre cualquier imagen."""
    caja = texto.getchannel('A').getbbox()
    if not caja:
        return
    # Solo la zona con texto (más el desenfoque): desenfocar el cuadro entero en cada fotograma es lento.
    m = radio * 3 + baja
    x0, y0 = max(0, caja[0] - m), max(0, caja[1] - m)
    x1, y1 = min(texto.width, caja[2] + m), min(texto.height, caja[3] + m)
    trozo = texto.crop((x0, y0, x1, y1))
    if fuerza > 0:
        sombra = Image.new('RGBA', trozo.size, (0, 0, 0, 0))
        sombra.putalpha(trozo.getchannel('A').point(lambda a: round(a * fuerza / 255)))
        capa.alpha_composite(gauss(sombra, radio), (x0, min(capa.height - 1, y0 + baja)))
    capa.alpha_composite(trozo, (x0, y0))


_GRANO = {}


def grano(capa, fuerza=0.22):
    """Textura de imprenta sobre lo que tenga color en `capa` (RGBA): letras gastadas, no planas."""
    clave = capa.size
    if clave not in _GRANO:
        rng = np.random.default_rng(7)
        ruido = rng.random((capa.size[1] // 2 + 1, capa.size[0] // 2 + 1)).astype(np.float32)
        ruido = np.repeat(np.repeat(ruido, 2, axis=0), 2, axis=1)[:capa.size[1], :capa.size[0]]
        _GRANO[clave] = ruido[..., None]
    a = np.asarray(capa, dtype=np.float32).copy()
    a[..., :3] *= 1 - fuerza * 0.35 + fuerza * 0.35 * _GRANO[clave]
    a[..., 3:4] *= (1 - fuerza * 0.35) + fuerza * 0.35 * (_GRANO[clave] > 0.12)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')


def lineas_titulo(m, L):
    """Las líneas de un título: cada una con su texto, letra, tamaño (fracción del ancho) y color."""
    out = []
    for i, x in enumerate(m.get('lineas') or []):
        if isinstance(x, str):
            x = {'texto': x}
        txt = str(x.get('texto', '')).strip()
        if not txt:
            continue
        tam = float(x.get('tam', 0.06))
        estilo = x.get('fuente', m.get('fuente', L.fuente))
        f = fuente(estilo, max(8, int(L.W * tam)))
        # Si no cabe, la línea se encoge hasta el 90 % del ancho.
        ancho = ImageDraw.Draw(Image.new('L', (1, 1))).textlength(txt, font=f)
        if ancho > L.W * 0.9:
            f = fuente(estilo, max(8, int(L.W * tam * L.W * 0.9 / ancho)))
        out.append({'texto': txt, 'f': f, 'color': color(x.get('color'), L.texto)})
    return out


class Encima(Momento):
    """Algo que se dibuja ENCIMA de lo que ya hay (no tapa la escena): títulos, etiquetas, palabras."""

    def __init__(self, m, L):
        super().__init__(m, L)
        self.entra = 0

    def visible(self, t):
        return self.desde - 1e-6 <= t < self.hasta

    def salida(self, t):
        return 1 - tramo(t, self.hasta - 0.15, self.hasta)

    def cuadro(self, t, debajo=None):
        capa = (debajo if debajo is not None else Image.new('RGBA', (self.L.W, self.L.H), self.L.fondo + (255,))).copy()
        if capa.mode != 'RGBA':
            capa = capa.convert('RGBA')
        k = self.salida(t)
        if k > 0.01:
            self.dibujar(capa, t, k)
        return capa


class Titulo(Encima):
    """Un título de varias líneas, cada una con su letra, tamaño y color (p. ej. una pregunta pequeña
    en blanco y una palabra enorme en serif cursiva roja). Entra línea a línea («subir»), letra a letra
    («maquina») o rebotando («pop»); `subrayado` traza una raya bajo la última línea; `grano` la gasta."""

    def __init__(self, m, L):
        super().__init__(m, L)
        self.lineas = lineas_titulo(m, L)
        d = ImageDraw.Draw(Image.new('L', (1, 1)))
        for ln in self.lineas:
            sube, baja = ln['f'].getmetrics()
            ln['alto'] = sube + baja
            ln['ancho'] = d.textlength(ln['texto'], font=ln['f'])
        self.alto = sum(ln['alto'] * 1.08 for ln in self.lineas)

    def dibujar(self, capa, t, k):
        L, m = self.L, self.m
        if m.get('oscurecer'):
            o = float(m['oscurecer']) * ease_in_out(tramo(t, self.desde, self.desde + 0.4)) * k
            capa.alpha_composite(Image.new('RGBA', capa.size, (0, 0, 0, round(255 * o))))
        cx, cy = L.W * float(m.get('x', 0.5)), L.H * float(m.get('y', 0.5))
        entrada = m.get('entrada', 'subir')
        texto = Image.new('RGBA', capa.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(texto)
        y = cy - self.alto / 2
        for i, ln in enumerate(self.lineas):
            t0 = self.desde + i * float(m.get('paso', 0.14))
            x = cx - ln['ancho'] / 2
            if entrada == 'maquina':
                n = int(len(ln['texto']) * tramo(t, t0, t0 + max(0.2, len(ln['texto']) * 0.035)))
                if n:
                    d.text((x, y), ln['texto'][:n], font=ln['f'], fill=ln['color'] + (round(255 * k),))
            elif entrada == 'palabras':
                # Palabra a palabra, cada una fundiéndose a su tiempo (como «What if… Fear… could be…»).
                palabras = ln['texto'].split(' ')
                paso = min(0.22, 1.4 / max(1, len(palabras)))
                px = x
                for j, w in enumerate(palabras):
                    e = tramo(t, t0 + j * paso, t0 + j * paso + 0.15)
                    if e > 0.01:
                        d.text((px, y), w, font=ln['f'], fill=ln['color'] + (round(255 * e * k),))
                    px += d.textlength(w + ' ', font=ln['f'])
            elif entrada == 'pop':
                e = pop(t - t0)
                if e > 0:
                    pieza = Image.new('RGBA', (int(ln['ancho']) + 8, ln['alto'] + 8), (0, 0, 0, 0))
                    ImageDraw.Draw(pieza).text((4, 4), ln['texto'], font=ln['f'], fill=ln['color'] + (round(255 * k),))
                    pieza = pieza.resize((max(1, round(pieza.width * e)), max(1, round(pieza.height * e))), Image.BILINEAR)
                    texto.alpha_composite(pieza, (round(cx - pieza.width / 2), round(y + ln['alto'] / 2 - pieza.height / 2)))
            else:
                e = ease_out(tramo(t, t0, t0 + 0.45))
                if e > 0.01:
                    d.text((x, y + (1 - e) * L.H * 0.025), ln['texto'], font=ln['f'], fill=ln['color'] + (round(255 * e * k),))
            y += ln['alto'] * 1.08
        if m.get('subrayado') and self.lineas:
            ult = self.lineas[-1]
            t0 = self.desde + len(self.lineas) * float(m.get('paso', 0.14)) + 0.15
            e = ease_out(tramo(t, t0, t0 + 0.4))
            if e > 0:
                media = ult['ancho'] / 2 * e
                grueso = max(3, int(L.W * 0.008))
                d.rectangle((cx - media, y + grueso, cx + media, y + grueso * 2), fill=color(m['subrayado'], L.acento) + (round(255 * k),))
        if m.get('grano'):
            texto = grano(texto)
        con_sombra(capa, texto, fuerza=0 if m.get('sombra') is False else 150, radio=max(4, L.W // 110))


class Etiqueta(Encima):
    """La tira de color con un nombre, como un recorte de papel pegado encima (entra con un «pop»)."""

    def __init__(self, m, L):
        super().__init__(m, L)
        f = fuente(m.get('fuente', 'gruesa'), max(8, int(L.W * float(m.get('tam', 0.05)))))
        txt = str(m.get('texto', '')).strip()
        d = ImageDraw.Draw(Image.new('L', (1, 1)))
        ancho = int(d.textlength(txt, font=f))
        sube, baja = f.getmetrics()
        px, py = int(f.size * 0.55), int(f.size * 0.32)
        w, h = ancho + px * 2, sube + baja + py * 2
        pieza = Image.new('RGBA', (w + 20, h + 20), (0, 0, 0, 0))
        dp = ImageDraw.Draw(pieza)
        # Bordes de papel recortado: los lados con pequeños dientes al azar (siempre los mismos).
        rng = np.random.default_rng(len(txt) * 31 + 5)
        arriba = [(10 + x, 10 + rng.uniform(0, 4)) for x in np.linspace(0, w, 14)]
        abajo = [(10 + x, 10 + h - rng.uniform(0, 4)) for x in np.linspace(w, 0, 14)]
        dp.polygon(arriba + abajo, fill=color(m.get('fondo'), (255, 214, 10)) + (255,))
        dp.text((10 + px, 10 + py), txt, font=f, fill=color(m.get('color'), (17, 17, 17)) + (255,))
        self.pieza = pieza.rotate(float(m.get('giro', -4)), resample=Image.BICUBIC, expand=True)

    def dibujar(self, capa, t, k):
        e = pop(t - self.desde)
        if e <= 0:
            return
        L = self.L
        im = self.pieza.resize((max(1, round(self.pieza.width * e)), max(1, round(self.pieza.height * e))), Image.BILINEAR)
        if k < 0.999:
            im.putalpha(im.getchannel('A').point(lambda a: round(a * k)))
        x = round(L.W * float(self.m.get('x', 0.5)) - im.width / 2)
        y = round(L.H * float(self.m.get('y', 0.5)) - im.height / 2)
        lienzo = Image.new('RGBA', capa.size, (0, 0, 0, 0))
        lienzo.paste(im, (x, y), im)
        con_sombra(capa, lienzo, fuerza=110, radio=8, baja=6)


# Dónde caen las palabras sueltas si la receta no lo dice (centro de cada una, en fracciones).
SITIOS_PALABRAS = [(0.3, 0.3), (0.68, 0.24), (0.5, 0.42), (0.24, 0.55), (0.72, 0.5), (0.42, 0.66), (0.66, 0.74), (0.3, 0.8),
                   (0.55, 0.18), (0.8, 0.62)]


def sitios_palabras(m):
    dados = m.get('posiciones') or []
    return [tuple(dados[i]) if i < len(dados) else SITIOS_PALABRAS[i % len(SITIOS_PALABRAS)] for i in range(len(m.get('palabras') or []))]


class Palabras(Encima):
    """Palabras sueltas que aparecen una a una en distintos sitios y flotan despacio (fear… isolation…).
    `destacar`: índices que van más grandes y en el color de acento."""

    def __init__(self, m, L):
        super().__init__(m, L)
        self.palabras = [str(x) for x in (m.get('palabras') or [])]
        self.sitios = sitios_palabras(m)
        n = max(1, len(self.palabras))
        self.paso = float(m.get('paso', min(0.4, max(0.12, (self.hasta - self.desde - 0.6) / n))))
        destacar = set(m.get('destacar') or [])
        tam = float(m.get('tam', 0.05))
        self.estilos = [(fuente(m.get('fuente', L.fuente), int(L.W * tam * (1.5 if i in destacar else 1))),
                         L.acento if i in destacar else color(m.get('color'), L.texto)) for i in range(n)]

    def dibujar(self, capa, t, k):
        L = self.L
        texto = Image.new('RGBA', capa.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(texto)
        for i, w in enumerate(self.palabras):
            t0 = self.desde + i * self.paso
            e = ease_out(tramo(t, t0, t0 + 0.35))
            if e <= 0.01:
                continue
            f, col = self.estilos[i]
            x, y = self.sitios[i]
            deriva = (t - t0) * L.H * 0.008
            ancho = d.textlength(w, font=f)
            d.text((L.W * x - ancho / 2, L.H * y - f.size / 2 - deriva + (1 - e) * 14), w, font=f, fill=col + (round(255 * e * k),))
        con_sombra(capa, texto, fuerza=150, radio=max(4, L.W // 120))


def fondo_de(m, L, clave='fondo'):
    """El fondo de una pieza: una imagen que cubre el cuadro o un color liso."""
    f = m.get(clave)
    if isinstance(f, str) and not f.startswith('#') and os.path.isfile(L.ruta(f)):
        return encuadrar(abrir_foto(L.ruta(f)), L.W, L.H)
    return Image.new('RGB', (L.W, L.H), color(f, L.fondo))


def foco_de(L, cx=0.5, fuerza=0.7):
    """Un cono de luz desde arriba y lo demás en penumbra (como una obra colgada bajo su lámpara)."""
    yy, xx = np.mgrid[0:L.H:2, 0:L.W:2].astype(np.float32)
    u, v = xx / L.W - cx, yy / L.H
    ancho = 0.12 + v * 0.42
    cono = np.exp(-(u / ancho) ** 2 * 2.2) * np.clip(1.15 - v * 0.75, 0, 1)
    luz = 1 - fuerza + fuerza * np.clip(cono * 1.25, 0, 1.25)
    luz = np.repeat(np.repeat(luz, 2, axis=0), 2, axis=1)[:L.H, :L.W]
    return luz[..., None]


class Objeto(Momento):
    """Una pieza (un cuadro, un cohete, un producto) presentada como en un museo: con marco, sombra,
    bajo un foco y entrando con un giro 3D que se asienta. Sobre `fondo` (imagen o color)."""

    def __init__(self, m, L):
        super().__init__(m, L)
        im = abrir_foto(L.ruta(m['archivo'])).convert('RGBA')
        ancho = round(L.W * float(m.get('ancho', 0.62)))
        im = im.resize((ancho, max(1, round(im.height * ancho / im.width))), Image.LANCZOS)
        marco = m.get('marco', True)
        if marco:
            g = max(6, ancho // 30)
            con = Image.new('RGBA', (im.width + g * 2, im.height + g * 2), color(marco if isinstance(marco, str) else None, (176, 132, 62)) + (255,))
            ImageDraw.Draw(con).rectangle((g // 2, g // 2, con.width - g // 2 - 1, con.height - g // 2 - 1), outline=(60, 40, 20, 255), width=max(2, g // 4))
            con.paste(im, (g, g))
            im = con
        self.pieza = im
        self.fondo = fondo_de(m, L)
        self.luz = foco_de(L, float(m.get('x', 0.5))) if m.get('foco', True) else None
        self.giro = float(m.get('giro', 38))
        self.giro_final = float(m.get('giro_final', 0))

    def cuadro(self, t):
        L, m = self.L, self.m
        p = tramo(t, self.desde, self.desde + float(m.get('entrada', 1.1)))
        ang = math.radians(self.giro_final + (self.giro - self.giro_final) * (1 - ease_out(p)))
        # Al final se acerca un poco (como una cámara que respira).
        escala = (0.88 + 0.12 * ease_out(p)) * (1 + 0.04 * tramo(t, self.desde, self.hasta))
        w, h = self.pieza.width * escala, self.pieza.height * escala
        dist = w * 2.2
        esquinas = []
        for x, y in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)):
            z = x * math.sin(ang)
            f = dist / (dist + z)
            esquinas.append((x * math.cos(ang) * f, y * f))
        x0, y0 = min(e[0] for e in esquinas), min(e[1] for e in esquinas)
        x1, y1 = max(e[0] for e in esquinas), max(e[1] for e in esquinas)
        bw, bh = max(1, int(x1 - x0) + 2), max(1, int(y1 - y0) + 2)
        destino = [(e[0] - x0, e[1] - y0) for e in esquinas]
        origen = [(0, 0), (self.pieza.width, 0), (self.pieza.width, self.pieza.height), (0, self.pieza.height)]
        lienzo = self.fondo.copy().convert('RGBA')
        cx, cy = L.W * float(m.get('x', 0.5)), L.H * float(m.get('y', 0.47))
        # La parte decimal de la posición va dentro de la deformación (así no salta de píxel en píxel).
        fx, fy = (cx - (x1 - x0) / 2) % 1, (cy - (y1 - y0) / 2) % 1
        pieza = self.pieza.transform((bw, bh), Image.PERSPECTIVE, coef_perspectiva([(d[0] + fx, d[1] + fy) for d in destino], origen), Image.BICUBIC)
        pos = (math.floor(cx - (x1 - x0) / 2), math.floor(cy - (y1 - y0) / 2))
        sombra = Image.new('RGBA', (bw + 80, bh + 80), (0, 0, 0, 0))
        sombra.paste(Image.new('RGBA', (bw, bh), (0, 0, 0, 170)), (40, 40), pieza)
        lienzo.alpha_composite(gauss(sombra, 22), (pos[0] - 40 + 10, pos[1] - 40 + 24))
        lienzo.alpha_composite(pieza, pos)
        if self.luz is not None:
            a = np.asarray(lienzo.convert('RGB'), dtype=np.float32) * self.luz
            lienzo = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert('RGBA')
        if m.get('brillo'):
            a = barrido(np.asarray(lienzo.convert('RGB'), dtype=np.float32), (t - self.desde - 1.0) / 0.9 * 1.4 - 0.2, fuerza=0.35)
            lienzo = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert('RGBA')
        self.rotulo(lienzo, t)
        return lienzo


class Apiladas(Momento):
    """Fotos impresas (con su borde blanco) que caen una sobre otra, cada una algo girada.
    `gris`: en blanco y negro, como archivo. Sobre `fondo` (imagen o color)."""

    def __init__(self, m, L):
        super().__init__(m, L)
        self.fondo = fondo_de(m, L)
        if m.get('oscurecer_fondo'):
            a = np.asarray(self.fondo, dtype=np.float32) * (1 - float(m['oscurecer_fondo']))
            self.fondo = Image.fromarray(a.astype(np.uint8))
        rng = np.random.default_rng(11)
        ancho = round(L.W * float(m.get('ancho', 0.66)))
        self.fotos = []
        for f in m.get('fotos') or []:
            im = abrir_foto(L.ruta(f))
            if m.get('gris', True):
                im = im.convert('L').convert('RGB')
            im = caber(im, ancho, round(L.H * 0.42))
            b = max(6, ancho // 28)
            impresa = Image.new('RGBA', (im.width + b * 2, im.height + b * 2), (244, 241, 234, 255))
            impresa.paste(im, (b, b))
            self.fotos.append({'im': impresa, 'giro': float(rng.uniform(-11, 11)),
                               'dx': float(rng.uniform(-0.07, 0.07)), 'dy': float(rng.uniform(-0.05, 0.05))})
        n = max(1, len(self.fotos))
        self.paso = float(m.get('paso', min(0.5, max(0.18, (self.hasta - self.desde - 0.5) / n))))

    def cuadro(self, t):
        L = self.L
        lienzo = self.fondo.copy().convert('RGBA')
        for i, f in enumerate(self.fotos):
            t0 = self.desde + i * self.paso
            e = ease_out(tramo(t, t0, t0 + 0.35))
            if e <= 0:
                continue
            escala = 1.25 - 0.25 * e
            giro = f['giro'] + (1 - e) * 14
            im = f['im'].resize((round(f['im'].width * escala), round(f['im'].height * escala)), Image.BILINEAR).rotate(giro, Image.BICUBIC, expand=True)
            if e < 1:
                im.putalpha(im.getchannel('A').point(lambda a: round(a * min(1, e * 2))))
            cx = L.W * (0.5 + f['dx'])
            cy = L.H * (0.47 + f['dy']) - (1 - e) * L.H * 0.12
            pos = (round(cx - im.width / 2), round(cy - im.height / 2))
            sombra = Image.new('RGBA', im.size, (0, 0, 0, 0))
            sombra.putalpha(im.getchannel('A').point(lambda a: round(a * 0.55)))
            lienzo.alpha_composite(gauss(sombra, 14), (pos[0] + 8, pos[1] + 14))
            lienzo.alpha_composite(im, pos)
        self.rotulo(lienzo, t)
        return lienzo


PIEZAS = {'foto': Foto, 'video': Video, 'comparar': Comparar, 'collage': Collage, 'texto': Texto,
          'objeto': Objeto, 'apiladas': Apiladas, 'titulo': Titulo, 'etiqueta': Etiqueta, 'palabras': Palabras}


# ---------------------------------------------------------------------------
# Armar
# ---------------------------------------------------------------------------

def cargar(ruta):
    with open(ruta, encoding='utf-8-sig') as f:
        r = json.load(f)
    r['_ruta'] = ruta
    L = Lienzo(r)
    momentos = []
    for i, m in enumerate(r.get('momentos', [])):
        tipo = m.get('tipo')
        if tipo not in PIEZAS:
            raise SystemExit(f'Momento {i + 1}: tipo «{tipo}» no existe (usa: {", ".join(PIEZAS)}).')
        for clave in ('archivo', 'antes', 'despues'):
            if clave in m and not os.path.isfile(L.ruta(m[clave])):
                raise SystemExit(f'Momento {i + 1}: no encuentro «{m[clave]}».')
        for f in (m.get('fotos') or []) if tipo == 'apiladas' else []:
            if not os.path.isfile(L.ruta(f)):
                raise SystemExit(f'Momento {i + 1}: no encuentro «{f}».')
        momentos.append(PIEZAS[tipo](m, L))
    # Las capas con profundidad siguen a la cámara de la foto que tienen debajo al aparecer (y a las que siguen
    # con la misma imagen).
    L.momentos = momentos
    for c in L.capas:
        if c['profundidad'] is not None:
            c['base'] = foto_de_fondo(momentos, c['desde'])
            # Con profundidad de campo en esa foto, lo que está lejos del foco se desenfoca.
            if c['base'] is not None:
                c['desenfoque'] = min(1.0, c['desenfoque'] + desenfoque_de_campo(c['base'].m, c['profundidad']))
    fin = max([m.hasta for m in momentos] or [1.0])
    dur = float(r.get('duracion', fin))
    return r, L, momentos, dur


TRANSICIONES_KIT = ('fundido', 'barrido-izquierda', 'barrido-derecha', 'barrido-arriba', 'barrido-abajo', 'zoom', 'desenfoque',
                    'destello', 'circulo')


def transicion(lienzo, capa, tipo, k, L, dk=0.0):
    """Cómo entra `capa` sobre `lienzo` (k de 0 a 1), igual que las transiciones del editor (xfade de FFmpeg).
    `dk`: lo que avanza k en un cuadro (para el desenfoque de movimiento de los barridos)."""
    capa = capa if capa.mode == 'RGBA' else capa.convert('RGBA')
    e = 1 - (1 - k) ** 3
    if tipo and tipo.startswith('barrido-'):
        # Empuja: lo de antes sale por un lado y lo nuevo entra por el otro. Como un paneo rápido de cámara,
        # con desenfoque de movimiento: varias posiciones dentro del mismo cuadro, promediadas.
        dx = {'barrido-izquierda': -1, 'barrido-derecha': 1}.get(tipo, 0)
        dy = {'barrido-arriba': -1, 'barrido-abajo': 1}.get(tipo, 0)

        def empuje(ee):
            out = Image.new('RGBA', lienzo.size, (0, 0, 0, 255))
            ox, oy = round(dx * ee * L.W), round(dy * ee * L.H)
            out.paste(lienzo, (ox, oy))
            out.paste(capa, (ox - dx * L.W, oy - dy * L.H))
            return out

        if dk <= 0:
            return empuje(e)
        muestras = [1 - (1 - max(0.0, k - dk * f)) ** 3 for f in (0.0, 0.25, 0.5, 0.75)]
        if abs(muestras[0] - muestras[-1]) * max(L.W, L.H) < 3:
            return empuje(e)
        suma = np.zeros((L.H, L.W, 4), dtype=np.float32)
        for ee in muestras:
            suma += np.asarray(empuje(ee), dtype=np.float32)
        return Image.fromarray((suma / len(muestras)).astype(np.uint8), 'RGBA')
    if tipo == 'zoom':
        # Lo de antes se acerca mientras se funde con lo nuevo.
        s = 1 + 0.35 * e
        w, h = round(L.W / s), round(L.H / s)
        viejo = lienzo.crop(((L.W - w) // 2, (L.H - h) // 2, (L.W - w) // 2 + w, (L.H - h) // 2 + h)).resize(lienzo.size, Image.BILINEAR)
        return Image.blend(viejo, capa, k)
    if tipo == 'desenfoque':
        r = 18 * (1 - abs(2 * k - 1))
        mezcla = Image.blend(lienzo, capa, k)
        return gauss(mezcla, r) if r > 0.5 else mezcla
    if tipo == 'destello':
        blanco = Image.new('RGBA', lienzo.size, (255, 255, 255, 255))
        return Image.blend(lienzo, blanco, min(1, k * 2)) if k < 0.5 else Image.blend(blanco, capa, (k - 0.5) * 2)
    if tipo == 'circulo':
        mascara = Image.new('L', lienzo.size, 0)
        r = e * math.hypot(L.W, L.H) / 2
        ImageDraw.Draw(mascara).ellipse((L.W / 2 - r, L.H / 2 - r, L.W / 2 + r, L.H / 2 + r), fill=255)
        return Image.composite(capa, lienzo, mascara)
    return Image.blend(lienzo, capa, k)


def cuadro(L, momentos, t, dur, fundido_final):
    lienzo = Image.new('RGBA', (L.W, L.H), L.fondo + (255,))
    for m in momentos:
        if not m.visible(t):
            # Un video que ya pasó suelta su lector (y su memoria).
            if isinstance(m, Video) and m.proc is not None and t > m.hasta + L.transicion:
                m.cerrar()
            continue
        capa = m.cuadro(t, lienzo) if isinstance(m, (Texto, Encima)) else m.cuadro(t)
        tipo = getattr(m, 'tipo_entrada', None)
        k = tramo(t, m.desde, m.desde + m.entra) if tipo and m.entra > 0 else m.opacidad(t)
        if k >= 0.999:
            lienzo = capa if capa.mode == 'RGBA' else capa.convert('RGBA')
        elif k > 0.001:
            lienzo = transicion(lienzo, capa, tipo, k, L, 1 / (L.fps * max(0.05, m.entra))) if tipo else Image.blend(lienzo, capa, k)
    if lienzo.mode != 'RGBA':
        lienzo = lienzo.convert('RGBA')
    lienzo = capas_encima(lienzo, L, t)
    lienzo = aplicar_filtros(lienzo, L, t)
    lienzo = subtitulo(lienzo, L, t)
    if fundido_final > 0:
        k = tramo(t, dur - fundido_final, dur)
        if k > 0:
            lienzo = Image.blend(lienzo, Image.new('RGBA', lienzo.size, (0, 0, 0, 255)), k)
    return lienzo.convert('RGB')


def _palabras(t):
    import re
    return [w for w in re.findall(r"[a-záéíóúüñ0-9]+", str(t).lower()) if len(w) > 2]


def avisos_escena(r, L, momentos):
    """Dos cosas que en la v4 se vieron mal: una foto que es un fondo casi vacío (una pared, un haz de luz) sin
    nada encima un buen rato, y un texto donde se mueven los brazos de una marioneta (el brazo lo tapa)."""
    import cv2
    avisos = []
    # Lo que va encima en cada momento: títulos, etiquetas, palabras, textos, objetos y capas.
    encima = [(m.desde, m.hasta) for m in momentos if m.m.get('tipo') in ('titulo', 'etiqueta', 'palabras', 'texto', 'objeto', 'apiladas')]
    encima += [(c['desde'], c['hasta']) for c in L.capas if c['ancho'] >= 0.12]
    for i, m in enumerate(momentos):
        if not isinstance(m, Foto):
            continue
        g = cv2.resize(np.asarray(m.img.convert('L'), dtype=np.float32), (135, 240), interpolation=cv2.INTER_AREA)
        if float(np.abs(cv2.Laplacian(g, cv2.CV_32F)).mean()) >= 4.5:
            continue
        # Cuánto rato de este momento no tiene nada encima (a pasos de 0,1 s).
        vacio = [t for t in np.arange(m.desde, m.hasta, 0.1) if not any(a <= t < b for a, b in encima)]
        if len(vacio) * 0.1 >= 0.4:
            avisos.append(f'Momento {i + 1} ({m.desde:.1f}–{m.hasta:.1f} s): «{os.path.basename(m.m.get("archivo", ""))}» es un fondo casi vacío '
                          f'y no tiene nada encima entre {vacio[0]:.1f} y {vacio[-1] + 0.1:.1f} s: se ve un cuadro vacío. Pon un título, '
                          'una pieza o una capa encima en todo el momento, o usa una foto con sujeto.')
    # Textos donde se mueven los brazos de una marioneta que saluda, señala o explica.
    for j, c in enumerate(L.capas):
        an = c.get('animada')
        # (Cualquier gesto de la secuencia que mueva brazos o piernas lejos del cuerpo.)
        amplios = GESTOS_BRAZO + ('saltar', 'patear', 'bailar', 'correr')
        if not isinstance(an, Marioneta) or not any(x['tipo'] in amplios for x in an.secuencia):
            continue
        # Por dónde pasan los brazos: lo que la animación cubre en algún momento y en reposo no (unos cuadros del ciclo).
        reposo = an.alfa > 0.5
        paso = np.zeros_like(reposo)
        for t in np.arange(0.4, CICLO_S, 0.45):
            paso |= (np.asarray(an.cuadro(float(t)).getchannel('A')) > 128) & ~reposo
        ys, xs = np.nonzero(paso)
        if len(xs) < 50:
            continue
        # De píxeles de la animación a fracciones del cuadro (la capa va centrada en x, y con su ancho de animación).
        ancho_px = L.W * c['ancho'] * an.W / an.w
        k = ancho_px / an.W
        a_x = lambda px: (L.W * c['x'] + (px - an.W / 2) * k) / L.W
        a_y = lambda py: (L.H * c['y'] + (py - an.H / 2) * k) / L.H
        zona = (a_x(np.percentile(xs, 1)) - 0.05, a_y(np.percentile(ys, 1)) - 0.04, a_x(np.percentile(xs, 99)) + 0.05, a_y(np.percentile(ys, 99)) + 0.04)
        # El brazo que sale del cuadro (la persona está muy a un lado para su gesto).
        fuera_x = a_x(np.percentile(xs, 99.5)) > 1.0 or a_x(np.percentile(xs, 0.5)) < 0.0
        if fuera_x or a_y(np.percentile(ys, 0.5)) < 0.0:
            avisos.append(f'Capa {j + 1} («{an.gesto}»): el brazo sale del cuadro al hacer el gesto. Acerca la persona al centro '
                          '(su "x"), hazla un poco más pequeña o que el gesto vaya hacia el otro lado ("lado").')
        for i, m in enumerate(momentos):
            d = m.m
            if m.hasta <= c['desde'] or m.desde >= c['hasta']:
                continue
            sitios = []
            if d.get('tipo') == 'palabras':
                sitios = list(zip(d.get('palabras') or [], sitios_palabras(d)))
            elif d.get('tipo') in ('titulo', 'etiqueta'):
                sitios = [(d.get('texto') or ' '.join(str(x if isinstance(x, str) else x.get('texto', '')) for x in d.get('lineas') or []),
                           (float(d.get('x', 0.5)), float(d.get('y', 0.5))))]
            for texto, (x, y) in sitios:
                if zona[0] < x < zona[2] and zona[1] < y < zona[3]:
                    avisos.append(f'Momento {i + 1}: «{str(texto)[:30]}» (x {x:.2f}, y {y:.2f}) cae donde se mueven los brazos de la '
                                  f'persona de la capa {j + 1} («{an.gesto}»): el brazo lo tapa. Ponlo por encima de su cabeza o '
                                  f'fuera de x {zona[0]:.2f}–{zona[2]:.2f}.')
    avisos += avisos_tapados(L, momentos)
    # Un video que es casi todo fotos planas (sin capas con profundidad ni personajes animados) se ve barato.
    fotos = [m for m in momentos if isinstance(m, Foto)]
    total_fotos = sum(m.hasta - m.desde for m in fotos)
    vivas = [(c['desde'], c['hasta']) for c in L.capas if c.get('profundidad') is not None or c.get('animada') or c.get('video')]
    if total_fotos > 12 and len(fotos) >= 5:
        con_vida = sum(0.1 for m in fotos for t in np.arange(m.desde, m.hasta, 0.1) if any(a <= t < b for a, b in vivas))
        if con_vida / total_fotos < 0.3:
            avisos.append(f'El video es casi todo fotos planas: solo el {round(100 * con_vida / total_fotos)} % de las fotos tiene capas '
                          'con profundidad o un personaje animado. En las escenas con personas usa `kit.py escena <imagen>` (la persona '
                          'recortada y animada delante de su escenario en 3D); deja como foto sola solo objetos y detalles.')
    # La misma pose del personaje en muchas escenas (aunque sean archivos distintos): se ve pegado y repetido. Se compara
    # la silueta (la transparencia) de las capas grandes, a un tamaño fijo.
    siluetas = []
    for j, c in enumerate(L.capas):
        if c['video'] or c['ancho'] < 0.2:
            continue
        a = np.asarray(c['im'].getchannel('A').resize((48, 96)), dtype=np.uint8) > 128
        if a.mean() < 0.08 or a.mean() > 0.9:
            continue
        siluetas.append((j, c, a))
    grupos = []
    for j, c, a in siluetas:
        for g in grupos:
            b = g[0][2]
            if (a & b).sum() / max(1, (a | b).sum()) > 0.82:
                g.append((j, c, a))
                break
        else:
            grupos.append([(j, c, a)])
    for g in grupos:
        # Cuántas escenas distintas (capas que no se tocan en el tiempo).
        tramos_ = sorted((c['desde'], c['hasta']) for _, c, _ in g)
        escenas = 1 + sum(1 for k in range(1, len(tramos_)) if tramos_[k][0] > tramos_[k - 1][1] + 0.05)
        if escenas >= 4:
            avisos.append(f'La misma pose del personaje sale en {escenas} escenas (capas {", ".join(str(j + 1) for j, _, _ in g[:8])}): '
                          'se ve pegado y repetido. Pídelo haciendo otras cosas (kit.py imagen "the same man as in the reference, '
                          '<acción>" --ref <su imagen> --recorte) o cambia el plano (medio, primer plano) o el lado.')
    # La misma imagen en dos capas seguidas que vuelve a entrar con fundido o pop: parpadea en el corte.
    for j, c in enumerate(L.capas):
        for k2, d in enumerate(L.capas):
            if (k2 != j and d['archivo'] == c['archivo'] and abs(d['desde'] - c['hasta']) < 0.08 and d['entrada'] in ('fundido', 'pop')):
                avisos.append(f'Capas {j + 1} y {k2 + 1}: la misma imagen sigue en otra capa que vuelve a entrar con «{d["entrada"]}» a los '
                              f'{d["desde"]:.1f} s: parpadea. Si es para cambiar de gesto, usa UNA capa con "animar": [{{"tipo": "hablar", '
                              '"hasta": 1.2}, {"tipo": "senalar"}] (pasa de un gesto a otro sin cortar); si no, "entrada": "ninguna".')
    return avisos


def avisos_tapados(L, momentos):
    """Una capa que en algún momento tapa un texto (una etiqueta, un título, una palabra): con la cámara, el paralaje o
    su recorrido se mueve y puede acabar encima. Se mira cada 0,2 s si la parte visible de la capa cae sobre el texto."""
    avisos = []
    textos = []
    for i, m in enumerate(momentos):
        d = m.m
        if d.get('tipo') == 'palabras':
            for p, (x, y) in zip(d.get('palabras') or [], sitios_palabras(d)):
                textos.append((i, str(p), x, y, m.desde, m.hasta))
        elif d.get('tipo') in ('titulo', 'etiqueta'):
            t = d.get('texto') or ' '.join(str(x if isinstance(x, str) else x.get('texto', '')) for x in d.get('lineas') or [])
            textos.append((i, t, float(d.get('x', 0.5)), float(d.get('y', 0.5)), m.desde, m.hasta))
    if not textos:
        return avisos
    vistos = set()
    for j, c in enumerate(L.capas):
        an = c.get('animada')
        im = c['im'] if not c['video'] else None
        if im is None:
            continue
        alfa = np.asarray(im.getchannel('A'))
        ih, iw = alfa.shape
        for (i, texto, x, y, a, b) in textos:
            if (i, j) in vistos:
                continue
            for t in np.arange(max(a, c['desde']) + 0.3, min(b, c['hasta']), 0.2):
                cx, cy, ancho, giro = estado_capa(c, t - c['desde'])
                cx, cy, ancho = paralaje(c, t, cx, cy, ancho, getattr(L, 'momentos', None))
                # El punto del texto (y un poco a cada lado), en la imagen de la capa (sin contar su margen de animación).
                k = iw / (L.W * ancho)
                tocado = False
                # El texto ocupa algo de alto y de ancho: se miran su centro, sus lados y su parte de arriba y de abajo.
                for dx, dy in ((-0.06, 0.0), (0.0, 0.0), (0.06, 0.0), (-0.04, 0.018), (0.04, 0.018), (0.0, -0.018)):
                    px = ((x + dx) - cx) * L.W * k + iw / 2
                    py = ((y + dy) - cy) * L.H * k + ih / 2
                    if 0 <= px < iw and 0 <= py < ih and alfa[int(py), int(px)] > 128:
                        tocado = True
                        break
                if tocado:
                    vistos.add((i, j))
                    avisos.append(f'Capa {j + 1} ({os.path.basename(c.get("archivo", "") or "")}) tapa «{texto[:30]}» (momento {i + 1}) '
                                  f'hacia los {t:.1f} s: con la cámara o su recorrido acaba encima. Aparta el texto o la capa, o '
                                  'baja su profundidad.')
                    break
    return avisos


def parece_texto(im):
    """¿Es un texto pintado en una imagen? Un PNG casi todo transparente con varias manchas sueltas del mismo alto, en
    fila, como letras. Una persona u objeto recortado es una o dos manchas grandes; un logo del usuario va en entrada/ y
    no se mira. Solo es una sospecha: el agente mira la imagen y decide."""
    try:
        import cv2
    except ImportError:
        return False
    if im.mode != 'RGBA':
        return False
    alfa = np.asarray(im.getchannel('A'))
    h, w = alfa.shape
    if h < 8 or w < 8:
        return False
    k = min(1.0, 800 / max(h, w))
    if k < 1:
        alfa = cv2.resize(alfa, (max(1, round(w * k)), max(1, round(h * k))), interpolation=cv2.INTER_AREA)
        h, w = alfa.shape
    lleno = alfa > 128
    if lleno.mean() > 0.55 or lleno.mean() < 0.005:
        return False
    n, _, st, _ = cv2.connectedComponentsWithStats(lleno.astype(np.uint8), 8)
    # Las manchas que cuentan: ni polvo ni una figura que ocupa casi toda la imagen.
    manchas = [st[i] for i in range(1, n) if st[i][4] >= 0.0003 * h * w and st[i][2] < 0.35 * w]
    if len(manchas) < 4:
        return False
    altos = np.array([m[3] for m in manchas], float)
    med = float(np.median(altos))
    parecidas = [m for m in manchas if 0.55 * med <= m[3] <= 1.6 * med]
    if len(parecidas) < 4:
        return False
    # En fila: sus centros caen en pocas bandas del alto de una letra.
    centros = sorted(m[1] + m[3] / 2 for m in parecidas)
    filas, actual = 1, centros[0]
    for c in centros[1:]:
        if c - actual > med:
            filas += 1
            actual = c
    return filas <= max(1, len(parecidas) // 3)


def avisos_letras_en_imagen(L):
    """Una capa hecha por el agente que parece un texto pintado en una imagen: en el editor no se puede cambiar."""
    avisos = []
    for j, c in enumerate(L.capas):
        if c.get('grafico') or c.get('video'):
            continue
        archivo = str(c.get('archivo') or '')
        entrada = os.path.realpath(os.path.join(L.base, 'entrada'))
        if os.path.realpath(L.ruta(archivo)).startswith(entrada + os.sep):
            continue
        try:
            im = Image.open(L.ruta(archivo)).convert('RGBA')
        except Exception:
            continue
        if parece_texto(im):
            avisos.append(f'Capa {j + 1} ({os.path.basename(archivo)}): parece un texto convertido en imagen, y así el usuario no '
                          'puede cambiarlo. Ponlo como texto (en "textos" de la receta o con anadir_texto, con su letra, contorno, '
                          'sombra, brillo y animación) o como gráfico editable (kit.py grafico). Si te falta la letra, NO la pintes: '
                          'usa la letra libre más parecida de Obsicut. Si es una figura y no un texto, ignora este aviso.')
    return avisos


# Lo que el kit mismo deja como video y SÍ es material (no un diseño aplanado): recortes de persona u objeto y tomas.
_VIDEO_DEL_KIT = ('-recorte.webm', '-persona.webm', '-objeto.webm')


def avisos_video_propio(L):
    """Una capa que es un video hecho por el agente (no material del usuario ni un recorte del kit): en el editor se ve
    como un bloque que nadie puede cambiar (ni su texto, ni sus colores, ni su movimiento) y suele no verse igual."""
    avisos = []
    # El material del usuario está en entrada/ de la carpeta de trabajo (la receta puede estar en una subcarpeta).
    entradas = {os.path.realpath(os.path.join(b, 'entrada')) + os.sep for b in (L.base, os.getcwd())}
    animables = '|'.join(TIPOS_ANIMAR + GESTOS + GESTOS_PIERNAS)
    for j, c in enumerate(L.capas):
        if not c.get('video') or c.get('grafico'):
            continue
        archivo = str(c.get('archivo') or '')
        nombre = os.path.basename(archivo).lower()
        if any(os.path.realpath(L.ruta(archivo)).startswith(e) for e in entradas):
            continue
        # Antes que la excepción de las tomas: `animar medios/clip-x.png` también deja un «clip-x-respirar.webm».
        m = re.search(rf'-({animables})(-secuencia)?(-piezas)?\.webm$', nombre)
        if m:
            como = ('"animar": [ … ] con la misma secuencia de gestos que usaste (el nombre solo lleva el primero)' if m.group(2)
                    else f'"animar": "{m.group(1)}"') + (' y "piezas": true' if m.group(3) else '')
            avisos.append(f'Capa {j + 1} ({os.path.basename(archivo)}): es una imagen animada como video. Pon en la capa la imagen '
                          f'(el PNG) con {como}: así llega al editor como imagen con su movimiento, y el usuario lo cambia o '
                          'la deja quieta.')
            continue
        if nombre.endswith(_VIDEO_DEL_KIT) or nombre.startswith('clip-'):
            continue
        avisos.append(f'Capa {j + 1} ({os.path.basename(archivo)}): es un video que hiciste tú, y en el editor el usuario no '
                      'puede cambiar lo que tiene dentro (textos, colores, movimiento); además suele verse distinto. Hazlo con '
                      'lo editable: un texto en "textos" (con contorno, brillo, sombra, "bucle" y animación), un gráfico '
                      'editable (kit.py grafico) o una imagen como capa con "animar", "fin" o claves. Si de verdad no se puede, déjalo lo más parecido con lo editable y escribe '
                      'en tu nota «Falta en el editor: …» (qué querías y qué usaste). Si es una toma grabada o generada '
                      '(material, no un diseño), ignora este aviso.')
    return avisos


def avisos_receta(r, L, momentos):
    """Lo que suele salir mal y se ve feo: un texto que repite lo que dice el subtítulo (dos veces lo
    mismo, arriba y abajo) y algo encima en la franja de los subtítulos (una etiqueta tapada)."""
    avisos = avisos_escena(r, L, momentos) + avisos_letras_en_imagen(L) + avisos_video_propio(L)
    subs = (L.subs or {}).get('frases') or []
    if not subs:
        return avisos
    pos = L.subs['pos']
    # Dos líneas de subtítulo más media etiqueta o título por cada lado.
    alto = 2 * L.subs['tam'] * 1.35 / L.H
    franja = (pos - alto / 2 - 0.07, pos + alto / 2 + 0.08)

    def frases_en(a, b):
        return [f for f in subs if f['desde'] < b and f['hasta'] > a]

    def repite(texto, a, b):
        ws = _palabras(texto)
        if len(ws) < 3:
            return False
        dichas = set(w for f in frases_en(a - 0.5, b + 0.5) for w in _palabras(f['texto']))
        return sum(w in dichas for w in ws) / len(ws) >= 0.6

    for i, m in enumerate(momentos):
        d = m.m
        textos = []
        if d.get('rotulo'):
            textos.append(d['rotulo'])
        if d.get('tipo') == 'titulo':
            textos += [x if isinstance(x, str) else x.get('texto', '') for x in d.get('lineas') or []]
        if d.get('tipo') == 'texto':
            textos += d.get('lineas') or []
        for t in textos:
            if repite(t, m.desde, m.hasta):
                avisos.append(f'Momento {i + 1} ({m.desde:.1f} s): «{str(t)[:50]}» repite lo que dice el subtítulo. Quítalo o déjalo en 1–3 '
                              'palabras clave con diseño: el mismo texto arriba y abajo se ve doble.')
        y = None
        if d.get('tipo') in ('etiqueta', 'titulo'):
            y = float(d.get('y', 0.5))
        if y is not None and franja[0] < y < franja[1] and frases_en(m.desde, m.hasta):
            avisos.append(f'Momento {i + 1} ({m.desde:.1f} s): la {d.get("tipo")} está en la franja de los subtítulos (y {y:.2f}): '
                          f'súbela por encima de y {franja[0] - 0.05:.2f} para que no se tapen.')
    for j, c in enumerate(L.capas):
        ys = [c['y']] + ([c['fin']['y']] if c['fin'] else [])
        if any(franja[0] < y < franja[1] for y in ys) and c['ancho'] < 0.35 and frases_en(c['desde'], c['hasta']):
            avisos.append(f'Capa {j + 1} ({c["desde"]:.1f} s): está en la franja de los subtítulos; muévela para que no se tapen.')
    return avisos


# ---------------------------------------------------------------------------
# Render quirúrgico: en un cambio, solo se vuelven a dibujar los segundos que cambiaron
# ---------------------------------------------------------------------------

# Lo de la receta que cambia la imagen entera (si cambia, se rehace todo).
_GLOBAL_EXCLUIR = ('momentos', 'capas', 'subtitulos', 'voz', 'musica', 'sonidos', 'salida', 'preset', 'crf', '_ruta')
_CLAVES_ARCHIVO = ('archivo', 'antes', 'despues', 'fondo', 'fotos')


def _firmar(x, L):
    """Una pieza de la receta con la huella de sus archivos (si se rehace una imagen con el mismo nombre, cuenta como cambio)."""
    if not isinstance(x, dict):
        return x
    f = dict(x)
    for k in _CLAVES_ARCHIVO:
        v = x.get(k)
        for p in (v if isinstance(v, list) else [v]):
            if isinstance(p, str) and not p.startswith('#'):
                try:
                    st = os.stat(L.ruta(p))
                    f[f'_{k}_{p}'] = [st.st_size, int(st.st_mtime)]
                except OSError:
                    pass
    return f


def huella_receta(r, L):
    """Lo que define la imagen del video, para comparar con el render anterior."""
    subs = dict(r.get('subtitulos') or {})
    frases = subs.pop('frases', []) or []
    return {
        'global': json.dumps({k: v for k, v in r.items() if k not in _GLOBAL_EXCLUIR} | {'_subs': subs}, sort_keys=True, ensure_ascii=False),
        'momentos': [json.dumps(_firmar(m, L), sort_keys=True, ensure_ascii=False) for m in r.get('momentos') or []],
        'capas': [json.dumps(_firmar(c, L), sort_keys=True, ensure_ascii=False) for c in r.get('capas') or []],
        'frases': [json.dumps(f, sort_keys=True, ensure_ascii=False) for f in frases],
    }


def tramos_cambiados(antes, ahora, transicion):
    """Los segundos que hay que volver a dibujar: los de cada pieza que está en una receta y no en la otra (con lo que
    dura su transición). None si cambió algo de todo el video (tamaño, filtros, letra de los subtítulos…)."""
    if antes.get('global') != ahora.get('global'):
        return None
    tramos = []
    for clave, extra in (('momentos', max(transicion, 0.5) + 0.15), ('capas', 0.15), ('frases', 0.15)):
        a, b = antes.get(clave) or [], ahora.get(clave) or []
        for x in [m for m in a if m not in b] + [m for m in b if m not in a]:
            d = json.loads(x)
            try:
                desde, hasta = float(d.get('desde', d.get('en', 0))), float(d.get('hasta', d.get('desde', 0)))
            except (TypeError, ValueError):
                return None
            tramos.append((max(0.0, desde - 0.15), hasta + extra))
    tramos.sort()
    juntos = []
    for a, b in tramos:
        if juntos and a <= juntos[-1][1] + 0.3:
            juntos[-1] = (juntos[-1][0], max(juntos[-1][1], b))
        else:
            juntos.append((a, b))
    return juntos


# ---------------------------------------------------------------------------
# Render en paralelo: varios cuadros a la vez, uno por núcleo
# ---------------------------------------------------------------------------

_TRABAJADOR = {}


def _memoria_libre_gb():
    """La memoria libre del equipo, en GB (None si no se puede saber)."""
    try:
        if os.name == 'nt':
            import ctypes

            class Estado(ctypes.Structure):
                _fields_ = [('dwLength', ctypes.c_ulong), ('dwMemoryLoad', ctypes.c_ulong), ('ullTotalPhys', ctypes.c_ulonglong),
                            ('ullAvailPhys', ctypes.c_ulonglong), ('ullTotalPageFile', ctypes.c_ulonglong),
                            ('ullAvailPageFile', ctypes.c_ulonglong), ('ullTotalVirtual', ctypes.c_ulonglong),
                            ('ullAvailVirtual', ctypes.c_ulonglong), ('ullAvailExtendedVirtual', ctypes.c_ulonglong)]
            e = Estado()
            e.dwLength = ctypes.sizeof(Estado)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(e))
            return e.ullAvailPhys / 1e9
        return os.sysconf('SC_AVPHYS_PAGES') * os.sysconf('SC_PAGE_SIZE') / 1e9
    except Exception:
        return None


def hilos_render(receta_peso_gb=1.5):
    """Cuántos cuadros dibujar a la vez: los núcleos menos uno (para el codificador y el equipo), sin pasarse de la
    memoria libre (cada uno carga la receta entera). KIT_HILOS lo fija a mano."""
    try:
        fijo = int(os.environ.get('KIT_HILOS', '0'))
    except ValueError:
        fijo = 0
    if fijo > 0:
        return fijo
    nucleos = max(1, (os.cpu_count() or 2) - 1)
    libre = _memoria_libre_gb()
    por_memoria = max(1, int((libre - 1.5) / receta_peso_gb)) if libre else nucleos
    return max(1, min(nucleos, por_memoria, 12))


def _iniciar_trabajador(ruta, fundido_final):
    # Si un trabajador no puede arrancar, no se deja morir: Python lo relanzaría sin fin y el render no acabaría
    # nunca. Se guarda el error y el primer cuadro que se le pida lo devuelve (el render falla al momento, con causa).
    try:
        import cv2
        # Cada trabajador usa un núcleo: el paralelismo está en los cuadros, no dentro de cada uno.
        cv2.setNumThreads(1)
        _r, L, momentos, dur = cargar(ruta)
        _TRABAJADOR.update(L=L, momentos=momentos, dur=dur, ff=fundido_final)
    except BaseException as e:  # noqa: BLE001
        _TRABAJADOR['error'] = f'{type(e).__name__}: {e}'


def _dibujar(i):
    w = _TRABAJADOR
    if 'error' in w:
        raise RuntimeError(f'Un trabajador del render no pudo arrancar: {w["error"]}')
    return np.asarray(cuadro(w['L'], w['momentos'], i / w['L'].fps, w['dur'], w['ff']), dtype=np.uint8).tobytes()


# ---------------------------------------------------------------------------
# Codificar con la tarjeta gráfica (AMD AMF, NVIDIA NVENC o Intel Quick Sync), si la hay; si no, el procesador
# ---------------------------------------------------------------------------

_CODIFICADOR = None


def codificador_video():
    """El codificador H.264 que funciona en este equipo: el de la tarjeta gráfica si hay uno que de verdad codifique
    (se prueba una vez y se recuerda), o libx264. KIT_CODIFICADOR=cpu fuerza el del procesador."""
    global _CODIFICADOR
    if _CODIFICADOR is not None:
        return _CODIFICADOR
    if os.environ.get('KIT_CODIFICADOR', '').lower() in ('cpu', 'libx264'):
        _CODIFICADOR = 'libx264'
        return _CODIFICADOR
    memoria = os.path.join(carpeta_modelos(), 'codificador.json')
    try:
        st = os.stat(shutil.which(FFMPEG) or FFMPEG)
        firma = f'{st.st_size}-{int(st.st_mtime)}'
    except OSError:
        firma = '?'
    try:
        with open(memoria, encoding='utf-8') as f:
            m = json.load(f)
        if m.get('ffmpeg') == firma:
            _CODIFICADOR = m['codificador']
            return _CODIFICADOR
    except (OSError, ValueError, KeyError):
        pass
    import tempfile
    _CODIFICADOR = 'libx264'
    for nombre in ('h264_nvenc', 'h264_amf', 'h264_qsv'):
        prueba = os.path.join(tempfile.gettempdir(), f'kit-codif-{nombre}.mp4')
        try:
            r = subprocess.run([FFMPEG, '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:d=0.3:r=30', '-pix_fmt',
                                'yuv420p', *args_codificador(nombre, 16, 'veryfast'), prueba], capture_output=True, timeout=60)
            if r.returncode == 0 and os.path.isfile(prueba) and os.path.getsize(prueba) > 1000:
                _CODIFICADOR = nombre
                break
        except (OSError, subprocess.TimeoutExpired):
            pass
        finally:
            try:
                os.remove(prueba)
            except OSError:
                pass
    try:
        os.makedirs(os.path.dirname(memoria), exist_ok=True)
        with open(memoria, 'w', encoding='utf-8') as f:
            json.dump({'ffmpeg': firma, 'codificador': _CODIFICADOR}, f)
    except OSError:
        pass
    return _CODIFICADOR


def args_codificador(nombre, crf, preset):
    """Los argumentos de FFmpeg de cada codificador, con una calidad parecida a la de libx264 con ese `crf`."""
    crf = int(crf)
    if nombre == 'h264_nvenc':
        return ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', str(crf + 2), '-b:v', '0']
    if nombre == 'h264_amf':
        return ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', str(crf), '-qp_p', str(crf + 2), '-qp_b', str(crf + 4)]
    if nombre == 'h264_qsv':
        return ['-c:v', 'h264_qsv', '-global_quality', str(crf + 2)]
    return ['-c:v', 'libx264', '-preset', preset, '-crf', str(crf)]


def memoria_render(base, receta):
    """Dónde se recuerda el último render de una receta: una memoria por receta (la copia «limpia» que Recorte arma
    para el editor, con otra receta, no pisa la del video)."""
    nombre = os.path.splitext(os.path.basename(receta))[0]
    return os.path.join(base, 'salida', '.ultimo-render.json' if nombre == 'receta' else f'.ultimo-render-{nombre}.json')


def _armar_en_recorte(ruta, prueba=None):
    """Pide a Recorte que arme la receta con el motor de su editor (el mismo que usa el usuario al abrir y exportar el
    proyecto). Devuelve su respuesta, o None si Recorte no está (entonces el kit lo pinta él, como antes)."""
    import urllib.request
    import urllib.error
    datos = _R.get('armar') or {}
    if not datos.get('url') or not datos.get('token') or os.environ.get('RECORTE_KIT_PINTA'):
        return None
    cuerpo = json.dumps({'receta': os.path.abspath(ruta), 'base': _trabajo(), **({'prueba': prueba} if prueba else {})}).encode('utf-8')
    pedido = urllib.request.Request(datos['url'], data=cuerpo, method='POST',
                                    headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + datos['token']})
    try:
        r = urllib.request.urlopen(pedido, timeout=3600)
    except urllib.error.HTTPError as e:
        try:
            motivo = json.loads(e.read().decode('utf-8')).get('error')
        except Exception:
            motivo = str(e)
        raise SystemExit(f'Recorte no pudo armar el video: {motivo}')
    except (urllib.error.URLError, OSError):
        print('Recorte no responde: el kit pinta el video él mismo (puede verse distinto en el editor).', file=sys.stderr, flush=True)
        return None
    # Recorte va diciendo cómo va (una línea JSON por paso) y al final da el resultado.
    fin = None
    with r:
        for linea in r:
            try:
                d = json.loads(linea.decode('utf-8'))
            except ValueError:
                continue
            if 'progreso' in d:
                print(f"armando con el editor: {round(d['progreso'] * 100)} %" + (f" · {d['texto']}" if d.get('texto') else ''), file=sys.stderr, flush=True)
            elif 'fin' in d:
                fin = d['fin']
    if not fin:
        raise SystemExit('Recorte cortó el armado a medias: vuelve a armar.')
    if not fin.get('ok'):
        raise SystemExit(f"Recorte no pudo armar el video: {fin.get('error') or 'sin motivo'}")
    return fin


def _vincular_referencia(ruta):
    """Fija la referencia del turno en la receta para que se reabra sin depender del chat."""
    _, activa = _memoria('analisis/activa.json')
    if not _R.get('turno') or not isinstance(activa, dict) or activa.get('turno') != _R['turno']:
        return
    if not re.fullmatch('[a-f0-9]{64}', str(activa.get('referencia', ''))):
        return
    raiz = os.path.realpath(_trabajo())
    destino = os.path.realpath(ruta)
    if not destino.startswith(raiz + os.sep) or destino.startswith(os.path.join(raiz, 'entrada') + os.sep):
        return
    with open(destino, encoding='utf-8-sig') as f:
        receta = json.load(f)
    opciones = receta.get('biblioteca', {})
    if not isinstance(opciones, dict) or 'referencia' in opciones or opciones.get('aplicar') is False:
        return
    receta['biblioteca'] = {'referencia': activa['referencia'], 'aplicar': True, **opciones}
    import tempfile
    with tempfile.NamedTemporaryFile(dir=os.path.dirname(destino), delete=False) as temporal:
        nombre = temporal.name
    try:
        _guardar_memoria(nombre, receta)
        os.replace(nombre, destino)
    finally:
        if os.path.exists(nombre):
            os.unlink(nombre)


def armar(ruta, prueba=None, todo=False, pintar=False, tramos=None):
    if not pintar and _R.get('armar') and not os.environ.get('RECORTE_KIT_PINTA'):
        _vincular_referencia(ruta)
    r, L, momentos, dur = cargar(ruta)
    avisos = avisos_receta(r, L, momentos)
    fundido_final = float(r.get('fundido_final', 0.5))
    revision = os.path.join(L.base, 'revision')
    os.makedirs(revision, exist_ok=True)
    # Dentro de Recorte, el video lo dibuja su editor: lo que ve el agente es lo que el usuario abre y exporta.
    hecho = None if pintar else _armar_en_recorte(ruta, prueba)
    if hecho is None and not pintar and r.get('biblioteca'):
        raise SystemExit('La receta usa la biblioteca de Obsicut. Abre el editor y vuelve a armar para conservar los efectos.')
    if hecho is None and r.get('editor'):
        print('Aviso: la receta trae «editor», pero esas operaciones solo las aplica el editor de Recorte; el kit las ignora.', file=sys.stderr, flush=True)
    if hecho is not None:
        for m in momentos:
            if isinstance(m, Video):
                m.cerrar()
        avisos.extend(hecho.get('avisos') or [])
        extra = {**({'avisos': avisos} if avisos else {}), 'motor': 'editor de Recorte',
                 **({'tramos_del_kit': hecho['fijos']} if hecho.get('fijos') else {})}
        # Las operaciones de «editor» de la receta (kit/EDITOR.md) y la numeración de lo armado, para escribirlas.
        if hecho.get('editor'):
            extra['editor'] = hecho['editor']
        if hecho.get('inventario'):
            try:
                with open(os.path.join(revision, 'inventario.txt'), 'w', encoding='utf-8', newline='\n') as f:
                    f.write(hecho['inventario'] + '\n')
                extra['inventario'] = 'revision/inventario.txt'
            except OSError:
                pass
        if prueba:
            print(json.dumps({'pruebas': [os.path.relpath(p, L.base) for p in hecho.get('pruebas') or []], **extra}, ensure_ascii=False))
            return
        salida = hecho['salida']
        hoja_ruta = hoja(salida, 12, os.path.join(revision, 'hoja-final.jpg'))
        info = probar(salida)
        # Para `donde` (el cuadro del último render). Sin huella: si un día el kit lo pinta él, lo hace entero.
        try:
            with open(memoria_render(L.base, ruta), 'w', encoding='utf-8') as f:
                json.dump({'salida': os.path.relpath(salida, L.base), 'ancho': L.W, 'alto': L.H, 'fps': L.fps, 'motor': 'editor'}, f, ensure_ascii=False)
        except OSError:
            pass
        print(json.dumps({'salida': os.path.relpath(salida, L.base), 'duracion': round(info['duracion'], 2), 'ancho': info['ancho'],
                          'alto': info['alto'], 'audio': info['audio'], 'hoja': os.path.relpath(hoja_ruta, L.base), **extra},
                         ensure_ascii=False))
        return
    if prueba:
        # Solo unos fotogramas, para mirar antes del render (segundos, no minutos).
        rutas = []
        hay_video = any(isinstance(m, Video) for m in momentos)
        for i, t in enumerate(sorted(prueba)):
            # Los momentos de video leen en orden: si hay video, cada fotograma suelto los vuelve a abrir.
            if hay_video and i:
                for m in momentos:
                    if isinstance(m, Video):
                        m.cerrar()
                _, L, momentos, dur = cargar(ruta)
            p = os.path.join(revision, f'prueba-{t:05.2f}.jpg')
            cuadro(L, momentos, t, dur, fundido_final).save(p, quality=88)
            rutas.append(os.path.relpath(p, L.base))
        for m in momentos:
            if isinstance(m, Video):
                m.cerrar()
        print(json.dumps({'pruebas': rutas, **({'avisos': avisos} if avisos else {})}, ensure_ascii=False))
        return
    salida = L.ruta(r.get('salida', 'salida/final.mp4'))
    os.makedirs(os.path.dirname(salida), exist_ok=True)
    # El audio: la música (una) y la voz (una frase por archivo, cada una en su segundo).
    entrada_audio, filtro_audio, partes, pistas = [], [], [], []
    musica = r.get('musica')
    frases = r.get('voz') or []
    if musica:
        desde, hasta = float(musica.get('desde', 0)), musica.get('hasta')
        en = float(musica.get('en', 0))
        fade = float(musica.get('fundido', 0.2))
        # Con voz encima, la música baja sola si la receta no dice otra cosa.
        vol = float(musica.get('volumen', 0.25 if frases else 1))
        fin = (float(hasta) - desde) if hasta is not None else dur - en
        entrada_audio += ['-i', L.ruta(musica['archivo'])]
        n = len(entrada_audio) // 2
        partes.append(f'[{n}:a]aresample=48000,atrim={desde}:{desde + fin},asetpts=PTS-STARTPTS,volume={vol},'
                      f'afade=t=out:st={max(0, fin - fade):.3f}:d={fade},adelay={int(en * 1000)}:all=1[m]')
        pistas.append('[m]')
    for i, f in enumerate(frases):
        entrada_audio += ['-i', L.ruta(f['archivo'])]
        n = len(entrada_audio) // 2
        partes.append(f'[{n}:a]aresample=48000,aformat=channel_layouts=stereo,volume={float(f.get("volumen", 1))},'
                      f'adelay={int(float(f.get("en", 0)) * 1000)}:all=1[v{i}]')
        pistas.append(f'[v{i}]')
    # Los efectos de sonido: uno de los que trae Recorte (`"sonido": "pop"`) o un archivo, en su segundo.
    for i, s in enumerate(r.get('sonidos') or []):
        # Ojo: no se llama `ruta` (esa es la receta, que luego leen los trabajadores del render).
        ruta_sonido = sonido_incluido(s['sonido']) if s.get('sonido') else L.ruta(s.get('archivo', ''))
        if not os.path.isfile(ruta_sonido):
            raise SystemExit(f'Sonido {i + 1}: no encuentro «{s.get("sonido") or s.get("archivo")}».')
        entrada_audio += ['-i', ruta_sonido]
        n = len(entrada_audio) // 2
        partes.append(f'[{n}:a]aresample=48000,aformat=channel_layouts=stereo,volume={float(s.get("volumen", 0.6))},'
                      f'adelay={int(float(s.get("en", 0)) * 1000)}:all=1[s{i}]')
        pistas.append(f'[s{i}]')
    if pistas:
        mezcla = (f'{"".join(pistas)}amix=inputs={len(pistas)}:normalize=0:dropout_transition=0,apad[a]'
                  if len(pistas) > 1 else f'{pistas[0]}apad[a]')
        filtro_audio = ['-filter_complex', ';'.join(partes + [mezcla]),
                        '-map', '0:v', '-map', '[a]', '-c:a', 'aac', '-b:a', '192k', '-shortest']
    orden = [FFMPEG, '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{L.W}x{L.H}', '-r', str(L.fps), '-i', '-',
             *entrada_audio, *filtro_audio,
             # El color, en BT.709 y etiquetado: la tarjeta AMD siempre lo marca así, y sin convertirlo los colores vivos
             # salían cambiados (un rojo 200 pasaba a 213).
             '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
             *args_codificador(codificador_video(), r.get('crf', 16), r.get('preset', 'veryfast')),
             '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
             # La duración exacta: con la tarjeta gráfica el video llega con retraso al final y el silencio de relleno
             # (apad) seguiría creciendo mientras tanto (el MP4 duraba medio segundo de más).
             '-t', f'{round(dur * L.fps) / L.fps:.3f}', '-movflags', '+faststart', salida]
    # Render quirúrgico: si hay un render anterior de esta misma receta con otros cambios, solo se vuelven a dibujar los
    # segundos que cambiaron; el resto se copia de aquel video (minutos en vez de media hora).
    memoria = memoria_render(L.base, ruta)
    huella = huella_receta(r, L)
    anterior, rehacer = None, None
    if not todo and not tramos:
        try:
            with open(memoria, encoding='utf-8') as f:
                m = json.load(f)
            previo = L.ruta(m['salida'])
            if (os.path.isfile(previo) and os.path.abspath(previo) != os.path.abspath(salida) and m.get('ancho') == L.W
                    and m.get('alto') == L.H and m.get('fps') == L.fps):
                rehacer = tramos_cambiados(m.get('huella') or {}, huella, L.transicion)
                if rehacer is not None and sum(b - a for a, b in rehacer) < dur * 0.7:
                    anterior = previo
        except (OSError, ValueError, KeyError):
            anterior = None
    lector = None
    if anterior:
        lector = subprocess.Popen([FFMPEG, '-v', 'error', '-i', anterior, '-f', 'rawvideo', '-pix_fmt', 'rgb24',
                                   '-vf', f'scale={L.W}:{L.H}', '-'], stdout=subprocess.PIPE)
        print(f'render quirúrgico: rehago {", ".join(f"{a:.1f}–{b:.1f} s" for a, b in rehacer) or "nada"}; '
              f'el resto sale de {os.path.relpath(anterior, L.base)}', file=sys.stderr, flush=True)
    ff = subprocess.Popen(orden, stdin=subprocess.PIPE)
    total = int(round(dur * L.fps))
    tam = L.W * L.H * 3
    # Qué cuadros hay que dibujar: todos, o en un render quirúrgico solo los de los segundos que cambiaron (y los que
    # el video anterior no tenga).
    cuadros_viejos = int(round(probar(anterior)['duracion'] * L.fps)) - 1 if anterior else 0
    hay_que = [i for i in range(total) if not anterior or i >= cuadros_viejos or any(a <= i / L.fps < b for a, b in rehacer)]
    # Solo unos tramos (los que Recorte no sabe armar): el resto va en negro, sin dibujarlo.
    if tramos:
        hay_que = [i for i in hay_que if any(a - 1e-6 <= i / L.fps < b for a, b in tramos)]
    negro = bytes(L.W * L.H * 3) if tramos else None
    # Varios a la vez (uno por núcleo libre), en orden; con pocos cuadros no compensa arrancar los trabajadores.
    hilos = hilos_render() if len(hay_que) >= 48 else 1
    piscina = None
    pendientes = None
    if hilos > 1:
        import multiprocessing
        piscina = multiprocessing.get_context('spawn').Pool(hilos, _iniciar_trabajador, (os.path.abspath(ruta), fundido_final))
        # Solo unos pocos cuadros por delante de lo que el codificador ya guardó: si los trabajadores van más rápido que
        # él, no se acumulan en memoria (cada cuadro de 1080×1920 ocupa 6 MB).
        from collections import deque
        cola = deque()
        siguiente = iter(hay_que)

        def _rellenar():
            while len(cola) < hilos * 3:
                j = next(siguiente, None)
                if j is None:
                    return
                cola.append(piscina.apply_async(_dibujar, (j,)))

        def _proximo():
            _rellenar()
            # Con tope: si un trabajador muere (sin memoria, por ejemplo) el pool no avisa y esto esperaría para siempre.
            try:
                r = cola.popleft().get(timeout=300)
            except multiprocessing.TimeoutError:
                raise SystemExit('El render se trabó: un cuadro tardó más de 5 minutos (¿se quedó sin memoria el equipo?). '
                                 'Prueba con menos núcleos: KIT_HILOS=2.')
            _rellenar()
            return r
        pendientes = True
        print(f'dibujando {len(hay_que)} cuadros con {hilos} núcleos a la vez', file=sys.stderr, flush=True)
    import time as _tiempo
    empezo = _tiempo.time()
    dibujar = set(hay_que)
    dibujados = 0
    try:
        for i in range(total):
            t = i / L.fps
            viejo = lector.stdout.read(tam) if lector else b''
            if i in dibujar:
                ff.stdin.write(_proximo() if pendientes is not None else
                               np.asarray(cuadro(L, momentos, t, dur, fundido_final), dtype=np.uint8).tobytes())
                dibujados += 1
            elif len(viejo) == tam:
                ff.stdin.write(viejo)
            elif negro is not None:
                ff.stdin.write(negro)
            else:
                ff.stdin.write(np.asarray(cuadro(L, momentos, t, dur, fundido_final), dtype=np.uint8).tobytes())
                dibujados += 1
            if i % (L.fps * 2) == 0:
                pasado = _tiempo.time() - empezo
                falta = pasado / max(1, dibujados) * (len(hay_que) - dibujados) if dibujados else 0
                print(f'cuadro {i}/{total}' + (f' (faltan ~{falta / 60:.1f} min)' if dibujados > 10 else ''), file=sys.stderr, flush=True)
    finally:
        if piscina is not None:
            piscina.terminate()
    segundos_render = round(_tiempo.time() - empezo, 1)
    if lector:
        lector.kill()
    ff.stdin.close()
    if ff.wait() != 0:
        raise SystemExit('FFmpeg falló al codificar.')
    for m in momentos:
        if isinstance(m, Video):
            m.cerrar()
    hoja_ruta = hoja(salida, 12, os.path.join(revision, 'hoja-final.jpg'))
    info = probar(salida)
    try:
        if not tramos:
            with open(memoria, 'w', encoding='utf-8') as f:
                json.dump({'salida': os.path.relpath(salida, L.base), 'ancho': L.W, 'alto': L.H, 'fps': L.fps, 'huella': huella}, f, ensure_ascii=False)
    except OSError:
        pass
    print(json.dumps({'salida': os.path.relpath(salida, L.base), 'duracion': round(info['duracion'], 2), 'ancho': info['ancho'],
                      'alto': info['alto'], 'audio': info['audio'], 'hoja': os.path.relpath(hoja_ruta, L.base),
                      'dibujados': f'{dibujados} de {total} cuadros' + (' (el resto, del render anterior)' if anterior else ''),
                      'tardo': f'{segundos_render} s con {hilos} núcleo{"s" if hilos > 1 else ""}',
                      **({'avisos': avisos} if avisos else {})}, ensure_ascii=False))


# ---------------------------------------------------------------------------
# Medir y revisar
# ---------------------------------------------------------------------------

def analizar_video(video, salida=None, referencia=False):
    """El video toma por toma (analizar.py, junto a este kit): deja ANALISIS.md, tomas.md y un fotograma por toma."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import analizar as _an
    if not os.path.isfile(video):
        raise SystemExit(f'No existe: {video}')
    nombre = re.sub(r'[^\w.-]+', '-', os.path.splitext(os.path.basename(video))[0]).strip('-') or 'video'
    clave = None
    if referencia:
        h = hashlib.sha256()
        with open(video, 'rb') as f:
            for bloque in iter(lambda: f.read(1024 * 1024), b''):
                h.update(bloque)
        clave = h.hexdigest()
    carpeta = os.path.join(_trabajo(), 'analisis', clave or nombre)
    salida = salida or carpeta
    os.makedirs(salida, exist_ok=True)
    datos = None
    if clave and salida == carpeta:
        try:
            with open(os.path.join(salida, 'analisis.json'), encoding='utf-8') as f:
                previo = json.load(f)
            archivos = ['ANALISIS.md', 'tomas.md'] + [t['foto'] for t in previo['tomas'] if t.get('foto')]
            if previo['version'] == _an.VERSION and all(os.path.isfile(os.path.join(salida, a)) for a in archivos):
                datos = previo
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            pass
    reutilizado = datos is not None
    if not reutilizado:
        datos = _an.analizar(video, salida, FFMPEG, FFPROBE)
    r = _an.breve(datos)
    r['archivo'] = os.path.basename(video)
    if clave:
        r['reutilizado'] = reutilizado
        r['biblioteca'] = {'referencia': clave, 'aplicar': True}
        try:
            with open(os.path.join(_trabajo(), 'biblioteca.json'), encoding='utf-8') as f:
                r['recursos_previos'] = json.load(f)['referencias'].get(clave, {})
        except (OSError, ValueError, KeyError):
            r['recursos_previos'] = {}
        if not r['recursos_previos'] and _R.get('estilos'):
            try:
                r['sugerencias'] = _pedir_estilos({'accion': 'sugerir', 'resumen': r['resumen']})
            except SystemExit:
                r['aviso'] = 'No se pudo consultar la biblioteca de estilos similares.'
        os.makedirs(carpeta, exist_ok=True)
        with open(os.path.join(carpeta, 'referencia.json'), 'w', encoding='utf-8') as f:
            json.dump(r, f, ensure_ascii=False, default=float)
        if _R.get('turno'):
            _guardar_memoria(os.path.join(_trabajo(), 'analisis', 'activa.json'),
                             {'turno': _R['turno'], 'referencia': clave})
    r['carpeta'] = os.path.relpath(salida, _trabajo()).replace(os.sep, '/')
    r['siguiente'] = (f"Lee {r['carpeta']}/ANALISIS.md y {r['carpeta']}/tomas.md; abre el fotograma de cada toma "
                      '(tomas/toma-NN.jpg) antes de decidir algo de ella: lo que dice «míralo» o «pista» hay que confirmarlo.')
    return r


def comparar_efecto(video, referencia, desde, desde_ref, duracion, zona=None, salida=None):
    """Dos secuencias de ocho muestras con el mismo reloj relativo, incluso si cambia el montaje."""
    if not (0.25 <= duracion <= 5 and all(math.isfinite(t) and t >= 0 for t in (desde, desde_ref))):
        raise SystemExit('Los inicios deben ser segundos positivos o cero y la duración de 0.25 a 5 s.')
    filtro = ''
    if zona:
        try:
            x, y, fin_x, fin_y = map(float, zona.split(','))
            if not (0 <= x < fin_x <= 1 and 0 <= y < fin_y <= 1):
                raise ValueError()
        except ValueError:
            raise SystemExit('Usa --zona x0,y0,x1,y1 con fracciones de 0 a 1.')
        filtro = f'crop=iw*{fin_x-x}:ih*{fin_y-y}:iw*{x}:ih*{y},'
    ancho, alto = 176, 314
    filas = []
    for archivo, inicio, nombre in [(referencia, desde_ref, 'Referencia'), (video, desde, 'Edicion')]:
        if not os.path.isfile(archivo):
            raise SystemExit(f'No existe: {archivo}')
        vf = (f"select='gte(t,selected_n*{duracion/8})',{filtro}scale={ancho}:{alto}:force_original_aspect_ratio=decrease,"
              f'pad={ancho}:{alto}:(ow-iw)/2:(oh-ih)/2')
        p = subprocess.run([FFMPEG, '-v', 'error', '-ss', str(inicio), '-t', str(duracion), '-i', archivo, '-frames:v', '8', '-fps_mode', 'passthrough',
                            '-vf', vf, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], capture_output=True)
        if p.returncode or len(p.stdout) != 8 * ancho * alto * 3:
            raise SystemExit(f'{nombre}: faltan cuadros. Revisa el inicio, la zona y la duración. ' +
                             p.stderr.decode('utf-8', errors='replace')[:180])
        fotos = np.frombuffer(p.stdout, np.uint8).reshape(8, alto, ancho, 3)
        fila = Image.new('RGB', (8 * ancho, alto + 24), '#17171c')
        dib = ImageDraw.Draw(fila)
        for i, foto in enumerate(fotos):
            fila.paste(Image.fromarray(foto), (i * ancho, 24))
            dib.text((i * ancho + 4, 4), f'{nombre}  {inicio + duracion*i/8:.2f} s', fill='white')
        filas.append(fila)
    imagen = Image.new('RGB', (8 * ancho, 2 * (alto + 24)))
    for i, fila in enumerate(filas):
        imagen.paste(fila, (0, i * (alto + 24)))
    destino = salida or os.path.join(_trabajo(), 'revision', f'efecto-{desde:.3f}.jpg')
    if os.path.splitext(destino)[1].lower() not in ('.jpg', '.jpeg', '.png'):
        raise SystemExit('La hoja debe ser JPG o PNG.')
    os.makedirs(os.path.dirname(os.path.abspath(destino)), exist_ok=True)
    imagen.save(destino, quality=92)
    return {'hoja': destino, 'revisar': 'Compara trayectoria, volumen, aceleración, letras y reflejos columna por columna.'}


def comparar_tomas(video, referencia, salida=None):
    """Compara TU video con el original toma por toma, con números (no a ojo): duración, cámara (el zoom total y su forma:
    golpe o parejo; el paneo), encuadre y texto en cada toma. Corre `analizar` en los dos (el de la referencia se reutiliza
    si ya se hizo) y deja `revision/comparar-tomas.md` con la tabla y la lista de diferencias. No decide por ti qué importa:
    dice dónde NO se parecen."""
    def datos_de(ruta):
        nombre = re.sub(r'[^\w.-]+', '-', os.path.splitext(os.path.basename(ruta))[0]).strip('-') or 'video'
        # La ruta completa va en el nombre: entrada/final.mp4 y salida/final.mp4 no comparten análisis.
        nombre += '-' + hashlib.sha1(os.path.abspath(ruta).encode('utf-8')).hexdigest()[:6]
        carpeta = os.path.join(_trabajo(), 'analisis', nombre)
        j = os.path.join(carpeta, 'analisis.json')
        if not (os.path.isfile(j) and os.path.getmtime(j) >= os.path.getmtime(ruta)):
            analizar_video(ruta, carpeta)
        with open(j, encoding='utf-8') as f:
            return json.load(f)
    a, b = datos_de(referencia), datos_de(video)
    ta, tb = a['tomas'], b['tomas']
    dur_a = ta[-1]['fin'] if ta else 0
    dur_b = tb[-1]['fin'] if tb else 0
    esc = dur_b / dur_a if dur_a and dur_b else 1.0
    filas, difs = [], []
    for t in tb:
        mid = (t['inicio'] + t['fin']) / 2
        r = min(ta, key=lambda x: abs((x['inicio'] + x['fin']) / 2 * esc - mid), default=None)
        if r is None:
            continue
        cr, cv = r['camara'], t['camara']
        zr, zv = cr.get('zoom') or 1.0, cv.get('zoom') or 1.0
        fr, fv = cr.get('forma_zoom') or '—', cv.get('forma_zoom') or '—'
        txr, txv = r.get('texto') or [], t.get('texto') or []
        n = t['n']
        fila_dif = []
        if abs(math.log(max(zv, 1e-3)) - math.log(max(zr, 1e-3))) > 0.05:
            fila_dif.append(f'zoom x{zv} (original x{zr})')
        if fr != fv and fr != 'sin zoom' and fv != 'sin zoom':
            fila_dif.append(f'forma del zoom «{fv}» (original «{fr}»)')
        elif (fr == 'sin zoom') != (fv == 'sin zoom'):
            fila_dif.append(f'zoom: «{fv}» (original «{fr}»)')
        pr, pv = cr.get('paneo') or [0, 0], cv.get('paneo') or [0, 0]
        if max(abs(pr[0] - pv[0]), abs(pr[1] - pv[1])) > 0.1:
            fila_dif.append(f'paneo {pv[0]:+.2f},{pv[1]:+.2f} (original {pr[0]:+.2f},{pr[1]:+.2f})')
        if bool(txr) != bool(txv):
            fila_dif.append('texto: ' + ('falta' if txr else 'sobra') + ' en esta toma')
        if abs(r['duracion'] - t['duracion']) > 0.35:
            fila_dif.append(f"dura {t['duracion']:.1f} s (original {r['duracion']:.1f} s)")
        if r['encuadre']['tipo'] != t['encuadre']['tipo']:
            fila_dif.append(f"encuadre «{t['encuadre']['tipo']}» (original «{r['encuadre']['tipo']}»)")
        filas.append(f"{n} | {t['inicio']:.2f}–{t['fin']:.2f} ↔ {r['inicio'] * esc:.2f}–{r['fin'] * esc:.2f} | "
                     f"x{zv} {fv} | x{zr} {fr} | {', '.join(txv) or '—'} | {', '.join(txr) or '—'} | {'; '.join(fila_dif) or 'igual'}")
        if fila_dif:
            difs.append({'toma': n, 'diferencias': fila_dif})
    cab = ['# Tu video contra la referencia, toma por toma', '',
           f"Tomas: tu video {len(tb)}, referencia {len(ta)}. Cortes por minuto: {b['resumen'].get('cortes_por_minuto')} contra {a['resumen'].get('cortes_por_minuto')}.", '',
           'toma | tiempo (tuyo ↔ original) | tu cámara | cámara original | tu texto | texto original | diferencias',
           '---|---|---|---|---|---|---']
    cola = ['', f'Tomas con diferencias: {len(difs)} de {len(tb)}.', '',
            'Las diferencias son AVISOS medidos, no órdenes: si el usuario pidió copiar la edición, una diferencia en lo que pidió copiar '
            'es un fallo a corregir; lo que no pidió copiar no cuenta.']
    carpeta = salida or os.path.join(_trabajo(), 'revision')
    os.makedirs(carpeta, exist_ok=True)
    md = os.path.join(carpeta, 'comparar-tomas.md')
    with open(md, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(cab + filas + cola) + '\n')
    return {'informe': os.path.relpath(md, _trabajo()).replace(os.sep, '/'), 'tomas': len(tb), 'tomas_referencia': len(ta),
            'tomas_con_diferencias': len(difs), 'diferencias': difs[:20]}


def golpes(ruta, n=16):
    """Los golpes más marcados de la música (inicio de notas fuertes), con el tempo estimado."""
    r = subprocess.run([FFMPEG, '-v', 'error', '-i', ruta, '-vn', '-ac', '1', '-ar', '22050', '-f', 'f32le', '-'], capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.float32)
    if not len(x):
        raise SystemExit('No hay audio en ese archivo.')
    sr, hop, win = 22050, 512, 1024
    marcos = 1 + max(0, (len(x) - win) // hop)
    ventana = np.hanning(win).astype(np.float32)
    espectro = np.abs(np.fft.rfft(np.stack([x[i * hop:i * hop + win] * ventana for i in range(marcos)]), axis=1))
    flujo = np.maximum(0, np.diff(np.log1p(espectro), axis=0)).sum(axis=1)
    flujo = (flujo - flujo.mean()) / (flujo.std() + 1e-9)
    tiempos = (np.arange(len(flujo)) + 1) * hop / sr
    distancia = int(0.25 * sr / hop)
    picos = [i for i in range(1, len(flujo) - 1) if flujo[i] > 1.0 and flujo[i] == flujo[max(0, i - distancia):i + distancia + 1].max()]
    fuertes = sorted(sorted(picos, key=lambda i: -flujo[i])[:n])
    # Tempo: la autocorrelación del flujo entre 60 y 180 golpes por minuto.
    ac = np.correlate(flujo, flujo, 'full')[len(flujo) - 1:]
    lo, hi = int(60 / 180 * sr / hop), int(60 / 60 * sr / hop)
    periodo = lo + int(np.argmax(ac[lo:hi])) if hi < len(ac) else 0
    print(json.dumps({'duracion': round(len(x) / sr, 2), 'tempo': round(60 * sr / hop / periodo, 1) if periodo else None,
                      'golpes': [round(float(tiempos[i]), 2) for i in fuertes],
                      'fuerza': [round(float(flujo[i]), 1) for i in fuertes]}, ensure_ascii=False))


def hoja(video, n=12, salida=None):
    info = probar(video)
    salida = salida or os.path.join('revision', 'hoja.jpg')
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    fps = max(0.05, n / max(0.5, info['duracion']))
    columnas = 6 if n > 6 else n
    filas = math.ceil(n / columnas)
    subprocess.run([FFMPEG, '-y', '-v', 'error', '-i', video, '-vf', f'fps={fps:.4f},scale=240:-2,tile={columnas}x{filas}:padding=4:color=white',
                    '-frames:v', '1', '-q:v', '4', salida], check=True)
    return salida


def vista_encuadre(foto, zoom, cx, cy, ancho, alto):
    im = encuadrar(abrir_foto(foto), ancho, alto, zoom, cx, cy)
    os.makedirs('revision', exist_ok=True)
    salida = os.path.join('revision', f'encuadre-{os.path.splitext(os.path.basename(foto))[0]}.jpg')
    im.resize((ancho // 3, alto // 3)).save(salida, quality=85)
    print(json.dumps({'vista': salida}, ensure_ascii=False))


# ---------------------------------------------------------------------------
# Recortes: quitar un fondo liso (para usar personas y objetos como capas)
# ---------------------------------------------------------------------------

# Lo que se añade al pedir una imagen «para recortar»: el sujeto solo, sobre verde croma liso.
PARA_RECORTAR = (' Aislado sobre un fondo verde croma liso y uniforme (#00B140), sin degradados, sin sombras ni suelo en el '
                 'fondo, el sujeto entero dentro del encuadre con un poco de margen, sin texto.')


# El modelo para quitar el fondo de cualquier foto: ISNet (DIS, Apache 2.0), el que usa rembg. Se baja una vez.
MODELO_FONDO = ('isnet-general-use.onnx', 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx', 178648008)


def carpeta_modelos():
    """Donde viven los modelos: la de Recorte (la misma para el editor y para el agente)."""
    if _R.get('modelos'):
        return _R['modelos']
    base = os.environ.get('APPDATA') or os.path.join(os.path.expanduser('~'), '.config')
    return os.path.join(base, 'recorte', 'modelos')


def modelo_fondo():
    """La sesión del modelo de fondos (lo baja y prepara onnxruntime la primera vez)."""
    return sesion_modelo(MODELO_FONDO, 'para quitar fondos')


# Depth Anything V2 (pequeño): cuánto de cerca está cada píxel de una foto, sin gastar créditos.
MODELO_PROFUNDIDAD = ('depth-anything-v2-small.onnx',
                      'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model.onnx', 99060839)
# LaMa (Apache 2.0, de Carve/LaMa-ONNX): rellena zonas grandes con textura de lo que las rodea (el borrado de objetos).
MODELO_LAMA = ('lama-fp32.onnx', 'https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx', 208044816)


_ORT_REVISADO = False
_SESIONES = {}


def _preparar_onnxruntime():
    """onnxruntime, con la tarjeta gráfica si se puede: en Windows, la versión DirectML (cualquier tarjeta: AMD, NVIDIA o
    Intel; los modelos van de 3 a 15 veces más rápido). Se cambia una sola vez; si no se puede, la del procesador."""
    from importlib import metadata

    def instalado(n):
        try:
            metadata.version(n)
            return True
        except metadata.PackageNotFoundError:
            return False

    pip = [sys.executable, '-m', 'pip', '--disable-pip-version-check', '--quiet']
    # Solo se apunta si NO se pudo: así no se reintenta en cada uso, pero si algo la pisa (faster-whisper trae la del
    # procesador y comparten módulo), se vuelve a poner.
    fallo = os.path.join(carpeta_modelos(), 'directml-no-funciona')
    quiere_dml = os.name == 'nt' and os.environ.get('KIT_SIN_GPU') != '1' and not os.path.isfile(fallo)
    if quiere_dml and instalado('onnxruntime') and not _ORT_REVISADO:
        # ¿Ya funciona con la tarjeta? (se mira en otro proceso: aquí el módulo aún no está cargado)
        r = subprocess.run([sys.executable, '-c', 'import onnxruntime as o; print("Dml" in str(o.get_available_providers()))'],
                           capture_output=True, text=True)
        if 'True' not in r.stdout:
            print('Preparando los modelos para usar la tarjeta gráfica (una vez)…', file=sys.stderr, flush=True)
            # Las dos versiones comparten el mismo módulo: primero se quita la del procesador y se pone la de la tarjeta.
            subprocess.run([*pip, 'uninstall', '-y', 'onnxruntime', 'onnxruntime-directml'], capture_output=True)
            if subprocess.run([*pip, 'install', '--force-reinstall', '--no-deps', 'onnxruntime-directml'], capture_output=True).returncode != 0:
                os.makedirs(carpeta_modelos(), exist_ok=True)
                open(fallo, 'w').close()
                subprocess.run([*pip, 'install', 'onnxruntime'], capture_output=True)
    globals()['_ORT_REVISADO'] = True
    if not instalado('onnxruntime') and not instalado('onnxruntime-directml'):
        print('Preparando los modelos (una vez)…', file=sys.stderr, flush=True)
        subprocess.run([*pip, 'install', 'onnxruntime-directml' if quiere_dml else 'onnxruntime'], check=False)
        if not instalado('onnxruntime') and not instalado('onnxruntime-directml'):
            subprocess.run([*pip, 'install', 'onnxruntime'], check=True)
    import onnxruntime as ort
    return ort


def proveedores_onnx(ort):
    """La tarjeta gráfica (DirectML o CUDA) si está, y el procesador detrás por si un paso no se puede en ella."""
    disponibles = ort.get_available_providers()
    if os.environ.get('KIT_SIN_GPU') == '1':
        return ['CPUExecutionProvider']
    return [p for p in ('CUDAExecutionProvider', 'DmlExecutionProvider') if p in disponibles][:1] + ['CPUExecutionProvider']


def sesion_modelo(modelo, para):
    """La sesión de un modelo ONNX del kit: lo baja la primera vez (y prepara onnxruntime, con la tarjeta si se puede).
    Una vez cargado, se reutiliza en el mismo proceso (cargarlo cuesta casi un segundo)."""
    if modelo[0] in _SESIONES:
        return _SESIONES[modelo[0]]
    ort = _preparar_onnxruntime()
    nombre, url, tam = modelo
    ruta = os.path.join(carpeta_modelos(), nombre)
    if not os.path.isfile(ruta) or os.path.getsize(ruta) != tam:
        import urllib.request
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        temporal = ruta + '.bajando'
        print(f'Bajando el modelo {para} ({tam // 1_000_000} MB, una sola vez)…', file=sys.stderr, flush=True)
        with urllib.request.urlopen(url, timeout=60) as r, open(temporal, 'wb') as f:
            hecho, aviso = 0, 0
            while True:
                trozo = r.read(1 << 20)
                if not trozo:
                    break
                f.write(trozo)
                hecho += len(trozo)
                if hecho - aviso > tam // 10:
                    aviso = hecho
                    print(f'  {hecho * 100 // tam} %', file=sys.stderr, flush=True)
        if os.path.getsize(temporal) != tam:
            os.remove(temporal)
            raise SystemExit(f'El modelo {para} no se bajó entero. Revisa la conexión y vuelve a probar.')
        os.replace(temporal, ruta)
    try:
        sesion = ort.InferenceSession(ruta, providers=proveedores_onnx(ort))
    except Exception:
        # Si la tarjeta no puede con este modelo, el procesador.
        sesion = ort.InferenceSession(ruta, providers=['CPUExecutionProvider'])
    _SESIONES[modelo[0]] = sesion
    return sesion


def mascara_modelo(im):
    """La silueta del sujeto principal de una foto (0 a 1), con el modelo: personas, objetos, animales."""
    sesion = modelo_fondo()
    a = np.asarray(im.convert('RGB').resize((1024, 1024), Image.LANCZOS), dtype=np.float32)
    a = a / max(float(a.max()), 1e-6)
    a = (a - np.array([0.485, 0.456, 0.406], dtype=np.float32)) / 1.0
    entrada = a.transpose(2, 0, 1)[None].astype(np.float32)
    salida = sesion.run(None, {sesion.get_inputs()[0].name: entrada})[0][0, 0]
    salida = (salida - salida.min()) / max(float(salida.max() - salida.min()), 1e-6)
    m = Image.fromarray((salida * 255).astype(np.uint8), 'L').resize(im.size, Image.LANCZOS)
    m = np.asarray(m, dtype=np.float32) / 255
    # Lo dudoso, decidido: sin zonas a medias (humo, reflejos) que dejan ver el fondo a través del sujeto,
    # pero con la orilla suave (un par de píxeles) para que no se vea recortado a tijera.
    duro = np.clip((m - 0.35) / 0.3, 0, 1)
    import cv2
    r = max(1, round(min(im.size) / 600))
    return cv2.GaussianBlur(duro.astype(np.float32), (2 * r + 1, 2 * r + 1), 0)


def profundidad_foto(im):
    """Lo cerca que está cada píxel de la foto, de 0 (lo más lejano) a 1 (lo más cercano)."""
    sesion = sesion_modelo(MODELO_PROFUNDIDAD, 'para ver la profundidad de las fotos')
    w, h = im.size
    k = 518 / min(w, h)
    # El modelo trabaja en múltiplos de 14 (sus parches).
    tw, th = max(14, round(w * k / 14) * 14), max(14, round(h * k / 14) * 14)
    a = np.asarray(im.convert('RGB').resize((tw, th), Image.BICUBIC), dtype=np.float32) / 255
    a = (a - np.array([0.485, 0.456, 0.406], dtype=np.float32)) / np.array([0.229, 0.224, 0.225], dtype=np.float32)
    salida = sesion.run(None, {sesion.get_inputs()[0].name: a.transpose(2, 0, 1)[None].astype(np.float32)})[0]
    d = np.asarray(salida, dtype=np.float32).reshape(salida.shape[-2], salida.shape[-1])
    lo, hi = np.percentile(d, 1), np.percentile(d, 99)
    d = np.clip((d - lo) / max(float(hi - lo), 1e-6), 0, 1)
    import cv2
    return cv2.resize(d, (w, h), interpolation=cv2.INTER_CUBIC).clip(0, 1)


def rellenar(rgb, hueco):
    """Rellena lo que queda tapado (`hueco`, 0/1) con lo que hay alrededor: lo que se descubre al moverse la cámara.
    El hueco se agranda bastante (que no quede el contorno de lo que tapaba, que se vería como un fantasma) y el
    relleno se suaviza: un color de ambiente sin formas, que al asomar por un borde no llama la atención."""
    import cv2
    h, w = hueco.shape
    k = min(1.0, 360 / max(w, h))
    cw, ch = max(1, round(w * k)), max(1, round(h * k))
    chico = cv2.resize(rgb, (cw, ch), interpolation=cv2.INTER_AREA)
    m = (cv2.resize(hueco.astype(np.float32), (cw, ch), interpolation=cv2.INTER_AREA) > 0.02).astype(np.uint8) * 255
    g = max(3, round(min(cw, ch) * 0.025)) * 2 + 1
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (g, g)))
    lleno = cv2.inpaint(chico, m, max(5, g), cv2.INPAINT_NS)
    lleno = cv2.GaussianBlur(lleno, (0, 0), max(2.0, g / 3))
    lleno = cv2.resize(lleno, (w, h), interpolation=cv2.INTER_CUBIC)
    suave = cv2.resize(cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), g / 4), (w, h), interpolation=cv2.INTER_LINEAR)[..., None]
    return (rgb * (1 - suave) + lleno * suave).astype(np.uint8)


# Lo que se le agrega a cada plano por lado (fracción del ancho), para que su orilla no asome al moverse.
MARGEN_PLANO = 0.15


def separar(ruta, planos=3, salida=None):
    """Parte una foto en planos por distancia (escena 2.5D): el más lejano entero (con lo de delante
    rellenado) para usarlo de fondo y cada plano más cercano como PNG sin fondo, con su profundidad."""
    import cv2
    planos = max(2, min(5, int(planos)))
    im = Image.open(ruta).convert('RGB')
    if max(im.size) > 2048:
        im.thumbnail((2048, 2048), Image.LANCZOS)
    rgb = np.asarray(im, dtype=np.uint8)
    d = profundidad_foto(im)
    # Los cortes entre planos: agrupa las distancias (k-medias) y corta a medio camino entre grupos. Por partes
    # iguales no sirve: el cielo, todo a la misma distancia, se queda con medio plano y los demás vacíos.
    import cv2
    muestra = d.reshape(-1, 1)[:: max(1, d.size // 60000)].astype(np.float32)
    _, _, centros = cv2.kmeans(muestra, planos, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 50, 1e-4), 4,
                               cv2.KMEANS_PP_CENTERS)
    c = sorted(float(x) for x in centros.ravel())
    cortes = [(c[i] + c[i + 1]) / 2 for i in range(planos - 1)]
    base = salida or os.path.splitext(ruta)[0]
    r = max(1, round(min(im.size) / 400))
    hechos = []
    for i in range(planos):
        cerca = d >= cortes[i] if i < planos - 1 else np.zeros_like(d, dtype=bool)
        # Lo que tapa este plano (lo más cercano), rellenado: es lo que se descubre al moverse.
        color = rellenar(rgb, cerca.astype(np.float32)) if cerca.any() else rgb
        if i == 0:
            alfa = np.ones_like(d, dtype=np.float32)
        else:
            dentro = (d >= cortes[i - 1]).astype(np.float32)
            # Un poco más ancho que su silueta (con el color rellenado), para que al moverse no deje rendija.
            dentro = cv2.dilate(dentro, np.ones((2 * r + 1, 2 * r + 1), np.uint8))
            # Borde suave (el mapa de profundidad es más basto que la foto: un corte duro se vería escalonado).
            alfa = cv2.GaussianBlur(dentro, (4 * r + 1, 4 * r + 1), 0)
        archivo = f'{base}-plano{i + 1}.png'
        rgba = np.dstack([color, (alfa * 255).astype(np.uint8)])
        if i > 0:
            # Un margen alrededor que prolonga el borde y se va difuminando: al moverse con paralaje (más que el fondo),
            # su orilla no entra en el cuadro y lo que asoma es un color sin formas. La capa va más ancha (`ancho_capa`).
            mg = round(im.width * MARGEN_PLANO)
            ext = cv2.copyMakeBorder(rgba, mg, mg, mg, mg, cv2.BORDER_REPLICATE).astype(np.float32)
            bor = cv2.GaussianBlur(ext, (0, 0), mg / 2.5)
            hh, ww = ext.shape[:2]
            yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32)
            fuera = np.maximum(np.maximum(mg - xx, xx - (ww - 1 - mg)), np.maximum(mg - yy, yy - (hh - 1 - mg)))
            w = np.clip(fuera / mg, 0, 1)[..., None] ** 0.5
            rgba = np.clip(ext * (1 - w) + bor * w, 0, 255).astype(np.uint8)
        Image.fromarray(rgba, 'RGBA').save(archivo)
        # La profundidad que se le sugiere: el más lejano es el fondo (0); el más cercano, 0.4 (los planos de una sola
        # foto no aguantan mucho paralaje: detrás solo hay relleno).
        hechos.append({'archivo': archivo, 'profundidad': round(0.4 * i / (planos - 1), 2)})
    mapa = f'{base}-profundidad.png'
    Image.fromarray((d * 255).astype(np.uint8), 'L').save(mapa)
    extra = round((1 + 2 * MARGEN_PLANO) * 1000) / 1000
    return {'fondo': hechos[0]['archivo'], 'planos': hechos[1:], 'mapa': mapa, 'ancho': im.width, 'alto': im.height,
            'ancho_capa': extra,
            'uso': f'el fondo como foto con "encuadre" {{"zoom": Z, "cx": 0.5, "cy": 0.5}} y su "camara"; cada plano como capa '
                   f'x 0.5, y 0.5, "ancho" Z × {extra} (traen margen alrededor; la foto en vertical como el video), con su '
                   'profundidad y "entrada": "ninguna". Puedes cortar a otro encuadre de la MISMA foto (otra foto con otro '
                   '"encuadre"): las capas la siguen calzadas. Movimientos CORTOS (cx o cy no más de 0.08 en una toma, zoom no '
                   'más de 0.15): detrás de cada plano solo hay relleno.'}


def guardar_recorte(rgb, alfa, salida, extra):
    """El PNG con transparencia, recortado a lo que se ve (con 2 px de margen)."""
    h, w = alfa.shape
    ys, xs = np.where(alfa > 0.03)
    if not len(ys):
        raise SystemExit('No encontré ningún sujeto en la imagen.')
    m = 2
    y0, y1, x0, x1 = max(0, ys.min() - m), min(h, ys.max() + m + 1), max(0, xs.min() - m), min(w, xs.max() + m + 1)
    rgba = np.dstack([rgb, alfa * 255]).clip(0, 255).astype(np.uint8)
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    Image.fromarray(rgba[y0:y1, x0:x1], 'RGBA').save(salida, optimize=True)
    return {'archivo': salida, 'ancho': int(x1 - x0), 'alto': int(y1 - y0), **extra}


def huecos_de_fondo(etiquetas, en_borde, dist, dist_borde):
    """Los huecos encerrados donde se ve el fondo: el interior de una «a», una «o» o un «6».

    No tocan el borde de la imagen, así que se reconocen por el color: la mitad de sus píxeles es tan igual al fondo
    como lo es el borde mismo (un blanco con sombra dentro de un sujeto sobre blanco no llega). Los muy chicos (un
    brillo) y los muy grandes (una cara de un empaque) se dejan.
    """
    import numpy as np
    huecos = np.zeros(etiquetas.shape, dtype=bool)
    areas = np.bincount(etiquetas.ravel())
    areas[0] = 0
    areas[en_borde] = 0
    minimo, maximo = max(12, etiquetas.size // 100_000), etiquetas.size * 0.08
    candidatos = np.flatnonzero((areas >= minimo) & (areas <= maximo))
    if not len(candidatos):
        return huecos
    limite = max(4.0, float(np.percentile(dist_borde, 75)))
    orden = np.argsort(etiquetas, axis=None, kind='stable')
    inicio = np.concatenate([[0], np.cumsum(np.bincount(etiquetas.ravel()))])
    plano, dist_plana = huecos.ravel(), dist.ravel()
    for i in candidatos:
        pixeles = orden[inicio[i]:inicio[i + 1]]
        if float(np.median(dist_plana[pixeles])) <= limite:
            plano[pixeles] = True
    return huecos


def recortar(ruta, salida=None, tolerancia=None, modo='auto'):
    """Quita el fondo de una imagen y la deja en un PNG con transparencia, recortado al sujeto.

    - Fondo liso (verde croma, blanco o un color): es fondo lo que se parece al color de los bordes Y toca los
      bordes (más los huecos encerrados del mismo color, como el interior de las letras). Borde suave y sin halo verde. Rápido.
    - Cualquier otra foto (una sala, la calle): con el modelo ISNet, que encuentra al sujeto principal.
    `modo`: «auto» (liso si el fondo lo es; si no, el modelo), «liso» o «modelo».
    """
    import cv2
    im = abrir_foto(ruta)
    salida = salida or os.path.splitext(ruta)[0] + '-recorte.png'
    if modo == 'modelo':
        alfa = mascara_modelo(im)
        return guardar_recorte(np.asarray(im, dtype=np.float32), alfa, salida, {'metodo': 'modelo', 'quitado': round(float(1 - alfa.mean()), 3)})
    a = np.asarray(im, dtype=np.uint8)
    h, w = a.shape[:2]
    lab = cv2.cvtColor(a, cv2.COLOR_RGB2LAB).astype(np.float32)
    g = max(2, min(h, w) // 100)
    borde = np.concatenate([lab[:g].reshape(-1, 3), lab[-g:].reshape(-1, 3), lab[:, :g].reshape(-1, 3), lab[:, -g:].reshape(-1, 3)])
    fondo = np.median(borde, axis=0)
    dist = np.linalg.norm(lab - fondo, axis=2)
    dist_borde = np.linalg.norm(borde - fondo, axis=1)
    tol = float(tolerancia) if tolerancia else max(14.0, float(np.percentile(dist_borde, 92)) * 1.6 + 6)
    # Un fondo liso es parejo en todo el borde; si no lo es (una foto de una sala, la calle), el modelo.
    if float(np.percentile(dist_borde, 70)) > 30 or float(np.percentile(dist_borde, 95)) > 55:
        if modo == 'liso':
            raise SystemExit('Esta imagen no tiene un fondo liso. Quita «--liso» para usar el modelo, o pide la imagen '
                             '«para recortar» (kit.py imagen … --recorte).')
        return recortar(ruta, salida, modo='modelo')
    r_, g_, b_ = (float(x) for x in cv2.cvtColor(np.uint8([[fondo]]), cv2.COLOR_LAB2RGB)[0, 0])
    if g_ > r_ + 40 and g_ > b_ + 40:
        return recortar_croma(a, (r_, g_, b_), salida)
    parecido = (dist < tol).astype(np.uint8)
    _, etiquetas = cv2.connectedComponents(parecido, connectivity=4)
    en_borde = np.unique(np.concatenate([etiquetas[0], etiquetas[-1], etiquetas[:, 0], etiquetas[:, -1]]))
    en_borde = en_borde[en_borde != 0]
    es_fondo = np.isin(etiquetas, en_borde) & (parecido > 0)
    sin_huecos = float(es_fondo.mean())  # el fondo de verdad, antes de vaciar los huecos de letras
    es_fondo |= huecos_de_fondo(etiquetas, en_borde, dist, dist_borde)
    # Lo que quede suelto y diminuto dentro del fondo (motas del croma) también es fondo.
    es_fondo = cv2.morphologyEx(es_fondo.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    quitado = float(es_fondo.mean())
    # Que no haya sujeto se juzga sin contar los huecos recién vaciados: un marco con un hueco grande sigue siendo un sujeto.
    if quitado < 0.04 or sin_huecos > 0.985:
        if sin_huecos <= 0.985 and modo == 'auto':
            return recortar(ruta, salida, modo='modelo')
        raise SystemExit(f'No encontré un fondo que quitar (salía el {quitado * 100:.0f} % de la imagen).')
    # Borde suave: en la franja que toca el fondo, la transparencia sigue a cuánto se parece al fondo.
    franja = cv2.dilate(es_fondo.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    suave = np.clip((dist - tol * 0.75) / (tol * 0.9), 0, 1)
    alfa = np.where(es_fondo, 0.0, np.where(franja, suave, 1.0))
    alfa = cv2.GaussianBlur(alfa.astype(np.float32), (3, 3), 0)
    rgb = a.astype(np.float32)
    r_, g_, b_ = (float(x) for x in cv2.cvtColor(np.uint8([[fondo]]), cv2.COLOR_LAB2RGB)[0, 0])
    if g_ > r_ + 40 and g_ > b_ + 40:
        # Sin halo verde: en el borde, el verde no pasa del mayor de rojo y azul.
        tope = np.maximum(rgb[..., 0], rgb[..., 2])
        borde_suave = (alfa < 0.98)[..., None] | franja[..., None]
        rgb[..., 1] = np.where(borde_suave[..., 0], np.minimum(rgb[..., 1], tope), rgb[..., 1])
    return guardar_recorte(rgb, alfa, salida, {'metodo': 'liso', 'fondo': '#%02x%02x%02x' % (round(r_), round(g_), round(b_)), 'quitado': round(quitado, 3)})


def croma_rgba(a, fondo):
    """La clave de croma de un cuadro (array RGB): devuelve el color limpio y la transparencia (0 a 1)."""
    import cv2
    rgb = a.astype(np.float32)
    bg = np.array(fondo, dtype=np.float32)
    dif_fondo = max(1.0, bg[1] - max(bg[0], bg[2]))
    dif = rgb[..., 1] - np.maximum(rgb[..., 0], rgb[..., 2])
    alfa = 1 - np.clip((dif - dif_fondo * 0.22) / (dif_fondo * 0.40), 0, 1)
    alfa = cv2.morphologyEx(alfa, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    alfa = np.minimum(alfa, cv2.erode(alfa, np.ones((3, 3), np.uint8)) * 0.5 + alfa * 0.5)
    alfa = cv2.GaussianBlur(alfa, (3, 3), 0)
    k = alfa[..., None]
    medio = (k > 0.02) & (k < 0.98)
    rgb = np.where(medio, np.clip((rgb - (1 - k) * bg) / np.maximum(k, 0.05), 0, 255), rgb)
    tope = np.maximum(rgb[..., 0], rgb[..., 2])
    reflejo = (rgb[..., 1] > tope + 6) & ((alfa < 0.999) | (dif > dif_fondo * 0.12))
    rgb[..., 1] = np.where(reflejo, tope + np.clip((rgb[..., 1] - tope) * 0.15, 0, 6), rgb[..., 1])
    return rgb, alfa


def recortar_video(ruta, salida=None):
    """Quita el verde croma de un clip (un personaje que se mueve, pedido sobre verde) y lo deja en un WebM
    con transparencia (VP9 con canal alfa): se usa como capa encima, en el kit y en el editor."""
    info = probar(ruta)
    w, h = int(info['ancho']), int(info['alto'])
    if w > 1080:
        h, w = round(h * 1080 / w), 1080
    w -= w % 2
    h -= h % 2
    salida = salida or os.path.splitext(ruta)[0] + '-recorte.webm'
    lee = subprocess.Popen([FFMPEG, '-v', 'error', '-i', ruta, '-vf', f'scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                           stdout=subprocess.PIPE)
    r = subprocess.run([FFPROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', ruta],
                       capture_output=True, text=True)
    fps = (r.stdout.strip() or '24/1').split(',')[0]
    escribe = subprocess.Popen([FFMPEG, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{w}x{h}', '-r', fps, '-i', '-',
                                '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '28', '-row-mt', '1',
                                '-auto-alt-ref', '0', salida], stdin=subprocess.PIPE)
    fondo, n, visible = None, 0, 0.0
    while True:
        datos = lee.stdout.read(w * h * 3)
        if len(datos) < w * h * 3:
            break
        a = np.frombuffer(datos, np.uint8).reshape(h, w, 3)
        if fondo is None:
            # El color del croma, del borde del primer cuadro.
            g = max(2, min(h, w) // 100)
            borde = np.concatenate([a[:g].reshape(-1, 3), a[-g:].reshape(-1, 3), a[:, :g].reshape(-1, 3), a[:, -g:].reshape(-1, 3)])
            fondo = tuple(float(x) for x in np.median(borde, axis=0))
            if not (fondo[1] > fondo[0] + 40 and fondo[1] > fondo[2] + 40):
                lee.kill()
                escribe.kill()
                raise SystemExit('Este clip no está sobre verde croma: pídelo con «--recorte» para poder quitarle el fondo.')
        rgb, alfa = croma_rgba(a, fondo)
        visible = max(visible, float(alfa.mean())) if n else float(alfa.mean())
        escribe.stdin.write(np.dstack([rgb, alfa * 255]).clip(0, 255).astype(np.uint8).tobytes())
        n += 1
    escribe.stdin.close()
    if escribe.wait() != 0 or not n:
        raise SystemExit('No pude escribir el clip sin fondo.')
    if visible < 0.01:
        os.remove(salida)
        raise SystemExit('No quedó nada al quitar el verde: el clip no tiene un sujeto sobre el croma.')
    return {'archivo': salida, 'ancho': w, 'alto': h, 'cuadros': n}


def recortar_persona(ruta, salida=None, desde=None, hasta=None, tolerante=False):
    """Separa del fondo a la persona (o al sujeto principal) de un video cualquiera, cuadro a cuadro con el modelo, y la
    deja en un WebM con transparencia del mismo tamaño y duración: puesto como capa encima del mismo video, lo que quede
    entre los dos (un título, un logo) se ve DETRÁS de la persona; y desenfocando o cambiando lo de abajo, cambia el fondo.

    La silueta se estabiliza en el tiempo (donde la imagen no cambió entre un cuadro y el siguiente, se parece a la del
    cuadro anterior) para que el borde no tiemble. Va diciendo «PROGRESO 0.42» por stderr."""
    import cv2
    info = probar(ruta)
    if not info.get('ancho'):
        raise SystemExit('Ese archivo no tiene imagen.')
    w, h = int(info['ancho']), int(info['alto'])
    if max(w, h) > 1920:
        k = 1920 / max(w, h)
        w, h = round(w * k), round(h * k)
    w -= w % 2
    h -= h % 2
    salida = salida or os.path.splitext(ruta)[0] + '-persona.webm'
    r = subprocess.run([FFPROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', ruta],
                       capture_output=True, text=True)
    fps = (r.stdout.strip() or '30/1').split(',')[0]
    try:
        num, den = (float(x) for x in (fps.split('/') + ['1'])[:2])
        fps_n = num / max(den, 1e-6)
    except ValueError:
        fps_n = 30.0
    tramo_ = []
    if desde:
        tramo_ += ['-ss', f'{float(desde):.3f}']
    if hasta:
        tramo_ += ['-t', f'{float(hasta) - float(desde or 0):.3f}']
    dur = (float(hasta) if hasta else info['duracion']) - float(desde or 0)
    total = max(1, round(dur * fps_n))
    sesion = modelo_fondo()
    nombre_entrada = sesion.get_inputs()[0].name
    lee = subprocess.Popen([FFMPEG, '-v', 'error', *tramo_, '-i', ruta, '-vf', f'scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                           stdout=subprocess.PIPE)
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    escribe = subprocess.Popen([FFMPEG, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{w}x{h}', '-r', fps, '-i', '-',
                                '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '24', '-row-mt', '1', '-cpu-used', '4',
                                '-auto-alt-ref', '0', salida], stdin=subprocess.PIPE)
    media = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    borde = max(1, round(min(w, h) / 500))
    previa, gris_previo, n, visibles, cubre = None, None, 0, 0, 0.0
    try:
        while True:
            datos = lee.stdout.read(w * h * 3)
            if len(datos) < w * h * 3:
                break
            a = np.frombuffer(datos, np.uint8).reshape(h, w, 3)
            chico = cv2.resize(a, (1024, 1024), interpolation=cv2.INTER_AREA).astype(np.float32)
            chico = chico / max(float(chico.max()), 1e-6) - media
            m = sesion.run(None, {nombre_entrada: chico.transpose(2, 0, 1)[None]})[0][0, 0]
            m = (m - m.min()) / max(float(m.max() - m.min()), 1e-6)
            m = cv2.resize(m, (w, h), interpolation=cv2.INTER_LINEAR)
            # Decidido (sin zonas a medias que dejan ver el fondo a través de la persona) pero con la orilla suave.
            alfa = cv2.GaussianBlur(np.clip((m - 0.3) / 0.4, 0, 1).astype(np.float32), (2 * borde + 1, 2 * borde + 1), 0)
            gris = cv2.cvtColor(cv2.resize(a, (w // 4, h // 4), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2GRAY).astype(np.float32)
            if previa is not None:
                # Donde la imagen casi no cambió, la silueta tampoco debería: se mezcla con la anterior (quita el temblor
                # del borde). Donde hay movimiento, manda la nueva (sin estela).
                quieto = np.clip(1 - cv2.GaussianBlur(np.abs(gris - gris_previo), (9, 9), 0) / 12, 0, 1) * 0.55
                quieto = cv2.resize(quieto, (w, h), interpolation=cv2.INTER_LINEAR)
                alfa = alfa * (1 - quieto) + previa * quieto
            previa, gris_previo = alfa, gris
            parte = float(alfa.mean())
            cubre += parte
            visibles += parte > 0.004
            escribe.stdin.write(np.dstack([a, (alfa * 255).astype(np.uint8)]).tobytes())
            n += 1
            if n % 10 == 0:
                print(f'PROGRESO {min(0.99, n / total):.3f}', file=sys.stderr, flush=True)
    finally:
        lee.kill()
    escribe.stdin.close()
    if escribe.wait() != 0 or not n:
        raise SystemExit('No pude escribir el video de la persona.')
    if visibles < n * 0.2 and not tolerante:
        os.remove(salida)
        raise SystemExit('No encontré a una persona (ni un sujeto claro) en ese tramo del video.')
    return {'archivo': salida, 'ancho': w, 'alto': h, 'cuadros': n, 'duracion': round(n / fps_n, 3), 'cubre': round(cubre / n, 3)}


def rellenar_lama(parte, mascara):
    """Rellena con LaMa lo marcado (mascara > 0) de un recorte BGR: textura de lo que lo rodea, también en zonas grandes.
    Devuelve el recorte relleno, o None si el modelo no está o no se pudo (entonces se usa Telea)."""
    import cv2
    try:
        sesion = _SESIONES.get('lama-cpu')
        if sesion is None:
            # Se baja (o se toma) como los demás modelos, pero corre en el procesador: la tarjeta (DirectML) no puede con
            # una de sus operaciones (la parte de Fourier) y fallaba en cada cuadro.
            sesion_modelo(MODELO_LAMA, 'para borrar objetos grandes')
            ort = _preparar_onnxruntime()
            sesion = ort.InferenceSession(os.path.join(carpeta_modelos(), MODELO_LAMA[0]), providers=['CPUExecutionProvider'])
            _SESIONES['lama-cpu'] = sesion
    except (Exception, SystemExit):
        return None
    h, w = parte.shape[:2]
    # Cuadrado (con borde reflejado) para no deformar la imagen al llevarla a 512 × 512.
    lado = max(h, w)
    abajo, derecha = lado - h, lado - w
    img = cv2.copyMakeBorder(parte, 0, abajo, 0, derecha, cv2.BORDER_REFLECT)
    msk = cv2.copyMakeBorder(mascara, 0, abajo, 0, derecha, cv2.BORDER_CONSTANT, value=0)
    x = cv2.resize(cv2.cvtColor(img, cv2.COLOR_BGR2RGB), (512, 512), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    m = (cv2.resize(msk, (512, 512), interpolation=cv2.INTER_NEAREST) > 0).astype(np.float32)
    try:
        y = sesion.run(None, {'image': x.transpose(2, 0, 1)[None], 'mask': m[None, None]})[0][0]
    except Exception:
        return None
    if float(y.max()) <= 1.5:
        y = y * 255
    y = np.clip(y.transpose(1, 2, 0), 0, 255).astype(np.uint8)
    y = cv2.resize(cv2.cvtColor(y, cv2.COLOR_RGB2BGR), (lado, lado), interpolation=cv2.INTER_CUBIC)[:h, :w]
    # Fuera de lo marcado queda la imagen tal cual (LaMa la toca un poco al pasar por 512).
    dentro = (mascara > 0)[:, :, None]
    return np.where(dentro, y, parte)


def borrar_objeto(ruta, zona, salida=None, hasta_zona=None, recorrido=None, desde=None, hasta=None, preciso=True, caja_archivo=None, tolerante=False, lama=True):
    """Borra un objeto (un logo, una marca de agua, un cartel, algo que se coló) de un video: lo rellena con lo que lo
    rodea, cuadro a cuadro. `zona` es la caja del objeto como x,y,ancho,alto en fracciones del cuadro (x,y = el centro);
    si el objeto se mueve de una punta a otra del clip, `hasta_zona` es donde termina y la caja va de una a otra.

    El relleno se hace con el borde de la caja (Telea), se le suma el mismo grano que tiene la imagen alrededor para que no
    se note un parche liso, y donde la imagen no cambió entre un cuadro y el siguiente se mezcla con el anterior (sin
    parpadeo). Deja un MP4 (sin sonido) del mismo tamaño y duración. Va diciendo «PROGRESO 0.42» por stderr."""
    import cv2
    info = probar(ruta)
    if not info.get('ancho'):
        raise SystemExit('Ese archivo no tiene imagen.')
    w, h = int(info['ancho']), int(info['alto'])
    if max(w, h) > 1920:
        k = 1920 / max(w, h)
        w, h = round(w * k), round(h * k)
    w -= w % 2
    h -= h % 2

    def caja(z):
        v = [float(x) for x in (z.split(',') if isinstance(z, str) else z)]
        if len(v) != 4 or v[2] <= 0 or v[3] <= 0:
            raise SystemExit('La zona va como x,y,ancho,alto (fracciones del cuadro, x,y = el centro).')
        return v
    z0 = caja(zona)
    z1 = caja(hasta_zona) if hasta_zona else z0
    # Con un recorrido (el objeto que se mueve, cuadro a cuadro): [[segundo, x, y, ancho, alto], ...].
    pasos = None
    if recorrido:
        pasos = np.array(json.load(open(recorrido, encoding='utf-8')), dtype=np.float64)
        if pasos.ndim != 2 or pasos.shape[1] != 5 or not len(pasos):
            raise SystemExit('El recorrido va como [[segundo, x, y, ancho, alto], ...].')
    # Preciso: SAM 2 saca la forma del objeto (y lo sigue) y se rellena solo esa forma, no toda la caja. Si el modelo no
    # está o no carga, se rellena la caja como antes.
    seg = None
    if preciso:
        try:
            if caja_archivo and os.path.isfile(caja_archivo):
                inicio = json.load(open(caja_archivo, encoding='utf-8'))
            else:
                inicio = [float(v) for v in pasos[0][1:]] if pasos is not None else z0
            seg = _SeguidorSam(inicio, w, h)
        except (Exception, SystemExit):
            seg = None
    salida = salida or os.path.splitext(ruta)[0] + '-sin-objeto.mp4'
    r = subprocess.run([FFPROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', ruta],
                       capture_output=True, text=True)
    fps = (r.stdout.strip() or '30/1').split(',')[0]
    try:
        num, den = (float(x) for x in (fps.split('/') + ['1'])[:2])
        fps_n = num / max(den, 1e-6)
    except ValueError:
        fps_n = 30.0
    t0 = float(desde or 0)
    dur = (float(hasta) if hasta else info['duracion']) - t0
    total = max(1, round(dur * fps_n))
    tramo_ = (['-ss', f'{t0:.3f}'] if desde else []) + (['-t', f'{dur:.3f}'] if hasta else [])
    lee = subprocess.Popen([FFMPEG, '-v', 'error', *tramo_, '-i', ruta, '-vf', f'scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE)
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    escribe = subprocess.Popen([FFMPEG, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{w}x{h}', '-r', fps, '-i', '-',
                                '-c:v', 'libx264', '-crf', '15', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', salida],
                               stdin=subprocess.PIPE)
    rng = np.random.default_rng(7)
    previo, n, no_hallado = None, 0, False
    # El último relleno de LaMa (su recorte, el relleno y cómo era lo de alrededor): con la cámara y el objeto quietos se
    # reutiliza (LaMa tarda segundos por cuadro en el procesador).
    cache_lama = None
    try:
        while True:
            datos = lee.stdout.read(w * h * 3)
            if len(datos) < w * h * 3:
                break
            a = np.frombuffer(datos, np.uint8).reshape(h, w, 3).copy()
            t_abs = t0 + n / fps_n
            t = t_abs / max(info['duracion'], 1e-6)
            if pasos is not None:
                cx, cy, cw, ch = (float(np.interp(t_abs, pasos[:, 0], pasos[:, 1 + i])) for i in range(4))
            else:
                cx, cy, cw, ch = (z0[i] + (z1[i] - z0[i]) * t for i in range(4))
            # La caja con un poco de aire (el borde de un logo casi nunca cae justo en su caja).
            mx, my = max(3, round(cw * w * 0.1)), max(3, round(ch * h * 0.1))
            x0 = max(0, round((cx - cw / 2) * w) - mx)
            x1 = min(w, round((cx + cw / 2) * w) + mx)
            y0 = max(0, round((cy - ch / 2) * h) - my)
            y1 = min(h, round((cy + ch / 2) * h) + my)
            m_full = None
            if seg is not None:
                grande, hay = seg.paso(cv2.cvtColor(a, cv2.COLOR_BGR2RGB))
                if n == 0 and not hay and not tolerante and not (caja_archivo and os.path.isfile(caja_archivo)):
                    no_hallado = True
                    break
                if hay:
                    m = (grande > 0).astype(np.uint8)
                    g = max(3, round(min(w, h) / 150)) * 2 + 1
                    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (g, g)))
                    ys, xs = np.where(m > 0)
                    if len(xs) and float(m.sum()) >= 0.15 * max(1.0, (seg.bb[2] - seg.bb[0]) * (seg.bb[3] - seg.bb[1])):
                        m_full = m
                        x0, x1, y0, y1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1
                if m_full is None:
                    # Sin una forma fiable, la caja donde está ahora el objeto.
                    bw, bh = seg.bb[2] - seg.bb[0], seg.bb[3] - seg.bb[1]
                    x0, x1 = max(0, int(seg.bb[0] - bw * 0.1)), min(w, int(seg.bb[2] + bw * 0.1) + 1)
                    y0, y1 = max(0, int(seg.bb[1] - bh * 0.1)), min(h, int(seg.bb[3] + bh * 0.1) + 1)
            if x1 - x0 >= 2 and y1 - y0 >= 2:
                # Se trabaja sobre un recorte con contexto alrededor (es mucho más rápido que el cuadro entero).
                pad = max(16, (x1 - x0) // 2, (y1 - y0) // 2)
                X0, X1, Y0, Y1 = max(0, x0 - pad), min(w, x1 + pad), max(0, y0 - pad), min(h, y1 + pad)
                parte = a[Y0:Y1, X0:X1].copy()
                mascara = np.zeros(parte.shape[:2], np.uint8)
                if m_full is not None:
                    mascara = (m_full[Y0:Y1, X0:X1] * 255).astype(np.uint8)
                else:
                    mascara[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0] = 255
                radio = int(max(3, min(12, min(x1 - x0, y1 - y0) / 4)))
                # Un objeto grande se rellena con LaMa (inventa la textura que falta); uno chico, con Telea (más rápido).
                lleno = None
                if lama and max(x1 - x0, y1 - y0) >= 48:
                    caja_lama = (X0, Y0, X1, Y1)
                    fuera = mascara == 0
                    if cache_lama is not None and cache_lama[0] == caja_lama and fuera.any() and float(np.abs(parte[fuera].astype(np.float32) - cache_lama[2][fuera]).mean()) < 4:
                        lleno = np.where((mascara > 0)[:, :, None], cache_lama[1], parte)
                    else:
                        lleno = rellenar_lama(parte, mascara)
                        if lleno is not None:
                            cache_lama = (caja_lama, lleno, parte.astype(np.float32))
                con_lama = lleno is not None
                if lleno is None:
                    lleno = cv2.inpaint(parte, mascara, radio, cv2.INPAINT_TELEA)
                # El grano de lo que rodea (la caja liso se nota como un parche; LaMa ya trae su textura).
                anillo = cv2.dilate(mascara, np.ones((2 * pad // 2 + 1,) * 2, np.uint8)) - mascara
                gris = cv2.cvtColor(parte, cv2.COLOR_BGR2GRAY).astype(np.float32)
                fino = gris - cv2.GaussianBlur(gris, (0, 0), 2.0)
                ruido = float(fino[anillo > 0].std()) if (anillo > 0).any() else 0.0
                if ruido > 0.4 and not con_lama:
                    lleno = np.clip(lleno.astype(np.float32) + rng.normal(0, ruido, lleno.shape[:2])[:, :, None] * 0.9, 0, 255).astype(np.uint8)
                # Orilla suave: el parche se funde con lo de alrededor.
                suave = cv2.GaussianBlur(mascara.astype(np.float32) / 255, (0, 0), max(1.5, radio / 3))[:, :, None]
                nuevo = parte.astype(np.float32) * (1 - suave) + lleno.astype(np.float32) * suave
                if previo is not None and previo[0].shape == nuevo.shape:
                    quieto = float(np.abs(parte.astype(np.float32) - previo[1]).mean())
                    if quieto < 6:
                        nuevo = nuevo * 0.45 + previo[0] * 0.55
                previo = (nuevo, parte.astype(np.float32))
                a[Y0:Y1, X0:X1] = np.clip(nuevo, 0, 255).astype(np.uint8)
            escribe.stdin.write(a.tobytes())
            n += 1
            if n % 10 == 0:
                print(f'PROGRESO {min(0.99, n / total):.3f}', file=sys.stderr, flush=True)
    finally:
        lee.kill()
    escribe.stdin.close()
    codigo = escribe.wait()
    if no_hallado:
        if os.path.exists(salida):
            os.remove(salida)
        raise SystemExit(MENSAJE_CAJA)
    if codigo != 0 or not n:
        raise SystemExit('No pude escribir el video sin el objeto.')
    if seg is not None:
        json.dump(seg.caja_final(), open(salida + '.caja.json', 'w', encoding='utf-8'))
    return {'archivo': salida, 'ancho': w, 'alto': h, 'cuadros': n, 'duracion': round(n / fps_n, 3)}


CIELOS = {
    # nombre: [(posición 0 arriba a 1 horizonte, (r, g, b)), ...]
    'azul': [(0, (38, 110, 208)), (0.55, (96, 170, 234)), (1, (196, 226, 248))],
    'atardecer': [(0, (46, 52, 120)), (0.35, (182, 92, 120)), (0.7, (250, 140, 84)), (1, (255, 206, 124))],
    'nublado': [(0, (120, 128, 138)), (0.5, (160, 166, 174)), (1, (206, 210, 214))],
    'noche': [(0, (6, 10, 30)), (0.6, (16, 24, 58)), (1, (40, 52, 96))],
    'amanecer': [(0, (92, 118, 190)), (0.45, (244, 170, 170)), (1, (255, 226, 170))],
}


def _cielo_imagen(cielo, w, h):
    """El cielo nuevo del tamaño del cuadro, algo más ancho (para que se corra despacio): una imagen o un cielo de la lista."""
    import cv2
    ancho = int(w * 1.25)
    if cielo in CIELOS:
        paso = CIELOS[cielo]
        ys = np.linspace(0, 1, h)
        col = np.stack([np.interp(ys, [p for p, _ in paso], [c[i] for _, c in paso]) for i in range(3)], axis=1)
        im = np.repeat(col[:, None, :], ancho, axis=1)
        # Nubes suaves: ruido de baja frecuencia, más claro, sin formas duras.
        rng = np.random.default_rng(11)
        ruido = cv2.resize(rng.random((max(3, h // 90), max(4, ancho // 90))).astype(np.float32), (ancho, h), interpolation=cv2.INTER_CUBIC)
        ruido = cv2.GaussianBlur(ruido, (0, 0), 18)
        nubes = np.clip((ruido - 0.5) * 2.2, 0, 1)[..., None] * (0.25 if cielo != 'noche' else 0.08)
        im = im * (1 - nubes) + 255 * nubes
        return np.clip(im, 0, 255).astype(np.uint8)[..., ::-1].copy()
    a = cv2.imread(cielo)
    if a is None:
        raise SystemExit(f'No pude abrir el cielo «{cielo}» (una imagen, o: {", ".join(CIELOS)}).')
    k = max(ancho / a.shape[1], h / a.shape[0])
    a = cv2.resize(a, (max(ancho, round(a.shape[1] * k)), max(h, round(a.shape[0] * k))), interpolation=cv2.INTER_CUBIC)
    return a[:h, :ancho].copy()


def _mascara_cielo(bgr, d):
    """Qué es cielo en un cuadro (0 a 1): lejos (profundidad baja), claro o azulado, liso, y pegado al borde de arriba."""
    import cv2
    h, w = d.shape
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV).astype(np.float32)
    H, S, V = hsv[..., 0], hsv[..., 1] / 255, hsv[..., 2] / 255
    gris = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    textura = cv2.GaussianBlur(np.abs(gris - cv2.GaussianBlur(gris, (0, 0), 3)), (0, 0), 5)
    azul = (H > 85) & (H < 135) & (S > 0.12)           # azul (H de OpenCV va de 0 a 180)
    claro = (V > 0.62) & (S < 0.30)                     # blanco o gris claro: nubes, cielo pálido
    amanecer = (V > 0.55) & (S > 0.25) & ((H < 25) | (H > 160))   # naranjas y rosas del horizonte
    color = azul | claro | amanecer
    candidato = color & (d < 0.5) & (textura < 9)
    m = cv2.morphologyEx(candidato.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    # Solo lo que está conectado con el borde de arriba (un techo azul o una camisa clara no son cielo).
    n, etiquetas, _est, _c = cv2.connectedComponentsWithStats(m, connectivity=4)
    arriba = max(2, h // 60)
    sirve = np.zeros(n, bool)
    sirve[np.unique(etiquetas[:arriba][m[:arriba] > 0])] = True
    sirve[0] = False
    cielo = sirve[etiquetas].astype(np.float32)
    cielo = cv2.morphologyEx(cielo, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    # La textura de un borde se desparrama unos píxeles: el cielo crece hacia lo que todavía tiene su color (no entra en lo demás).
    r = max(5, round(min(h, w) / 30)) * 2 + 1
    crece = cv2.dilate(cielo, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r, r)))
    cielo = np.maximum(cielo, crece * cv2.dilate(color.astype(np.float32), np.ones((3, 3), np.uint8)))
    # Un poco más grande: el borde del cielo viejo (azul pálido) no debe asomar como un halo.
    g = max(3, round(min(h, w) / 120)) * 2 + 1
    return cv2.dilate(cielo, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (g, g)))


def cambiar_cielo(ruta, cielo, salida=None, desde=None, hasta=None, tolerante=False):
    """Cambia el cielo de un video: encuentra el cielo en cada cuadro (modelo de profundidad + color + lo que toca el borde de
    arriba), pone el nuevo (una imagen o «azul», «atardecer», «nublado», «noche», «amanecer») que se corre despacio y le
    pasa a la orilla algo del color nuevo para que no quede un halo. Deja un MP4 (sin sonido) del mismo tamaño y duración.
    Va diciendo «PROGRESO 0.42» por stderr. Si no hay cielo en el video, avisa."""
    import cv2
    info = probar(ruta)
    if not info.get('ancho'):
        raise SystemExit('Ese archivo no tiene imagen.')
    w, h = int(info['ancho']), int(info['alto'])
    if max(w, h) > 1920:
        k = 1920 / max(w, h)
        w, h = round(w * k), round(h * k)
    w -= w % 2
    h -= h % 2
    salida = salida or os.path.splitext(ruta)[0] + '-cielo.mp4'
    r = subprocess.run([FFPROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', ruta],
                       capture_output=True, text=True)
    fps = (r.stdout.strip() or '30/1').split(',')[0]
    try:
        num, den = (float(x) for x in (fps.split('/') + ['1'])[:2])
        fps_n = num / max(den, 1e-6)
    except ValueError:
        fps_n = 30.0
    t0 = float(desde or 0)
    dur = (float(hasta) if hasta else info['duracion']) - t0
    total = max(1, round(dur * fps_n))
    tramo_ = (['-ss', f'{t0:.3f}'] if desde else []) + (['-t', f'{dur:.3f}'] if hasta else [])
    nuevo = _cielo_imagen(cielo, w, h)
    sobra = nuevo.shape[1] - w
    sesion = sesion_modelo(MODELO_PROFUNDIDAD, 'para ver la profundidad del video')
    entrada = sesion.get_inputs()[0].name
    tw, th = max(14, round(w * (518 / min(w, h)) / 14) * 14), max(14, round(h * (518 / min(w, h)) / 14) * 14)
    media, desv = np.array([0.485, 0.456, 0.406], np.float32), np.array([0.229, 0.224, 0.225], np.float32)
    lee = subprocess.Popen([FFMPEG, '-v', 'error', *tramo_, '-i', ruta, '-vf', f'scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE)
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    escribe = subprocess.Popen([FFMPEG, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{w}x{h}', '-r', fps, '-i', '-',
                                '-c:v', 'libx264', '-crf', '15', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', salida],
                               stdin=subprocess.PIPE)
    previa, gris_previo, n, con_cielo, d = None, None, 0, 0, None
    try:
        while True:
            datos = lee.stdout.read(w * h * 3)
            if len(datos) < w * h * 3:
                break
            a = np.frombuffer(datos, np.uint8).reshape(h, w, 3).copy()
            if n % 3 == 0 or d is None:
                x = (cv2.resize(cv2.cvtColor(a, cv2.COLOR_BGR2RGB), (tw, th), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255 - media) / desv
                s = np.asarray(sesion.run(None, {entrada: x.transpose(2, 0, 1)[None].astype(np.float32)})[0], np.float32)
                d = s.reshape(s.shape[-2], s.shape[-1])
                lo, hi = np.percentile(d, 1), np.percentile(d, 99)
                d = cv2.resize(np.clip((d - lo) / max(float(hi - lo), 1e-6), 0, 1), (w, h), interpolation=cv2.INTER_LINEAR)
            m = _mascara_cielo(a, d)
            gris = cv2.cvtColor(cv2.resize(a, (w // 4, h // 4), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32)
            if previa is not None:
                quieto = np.clip(1 - cv2.GaussianBlur(np.abs(gris - gris_previo), (9, 9), 0) / 14, 0, 1) * 0.6
                quieto = cv2.resize(quieto, (w, h), interpolation=cv2.INTER_LINEAR)
                m = m * (1 - quieto) + previa * quieto
            previa, gris_previo = m, gris
            alfa = cv2.GaussianBlur(m, (0, 0), max(1.5, min(w, h) / 360))[..., None]
            con_cielo += float(m.mean()) > 0.02
            # El cielo nuevo se corre despacio de un lado a otro.
            desp = int(sobra * min(1.0, (t0 + n / fps_n) / max(info['duracion'], 1e-6)))
            c = nuevo[:, desp:desp + w].astype(np.float32)
            # Una orilla sin halo: donde la máscara es parcial, lo viejo se tiñe del cielo nuevo.
            borde = 4 * alfa * (1 - alfa)
            base = a.astype(np.float32) * (1 - 0.35 * borde) + c * 0.35 * borde
            fuera = base * (1 - alfa) + c * alfa
            escribe.stdin.write(np.clip(fuera, 0, 255).astype(np.uint8).tobytes())
            n += 1
            if n % 10 == 0:
                print(f'PROGRESO {min(0.99, n / total):.3f}', file=sys.stderr, flush=True)
    finally:
        lee.kill()
    escribe.stdin.close()
    if escribe.wait() != 0 or not n:
        raise SystemExit('No pude escribir el video con el cielo nuevo.')
    if con_cielo < n * 0.2 and not tolerante:
        os.remove(salida)
        raise SystemExit('No encontré un cielo claro en ese tramo del video (tiene que tocar el borde de arriba).')
    return {'archivo': salida, 'ancho': w, 'alto': h, 'cuadros': n, 'duracion': round(n / fps_n, 3)}


SAM2_BASE = 'https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/main/onnx/'
SAM2_ARCHIVOS = [('vision_encoder.onnx', 354238), ('vision_encoder.onnx_data', 134084864),
                 ('prompt_encoder_mask_decoder.onnx', 213114), ('prompt_encoder_mask_decoder.onnx_data', 20958208)]


def sesiones_sam2():
    """SAM 2 (tiny): el codificador de imagen y el decodificador de máscaras. Los baja la primera vez (156 MB) a la carpeta de
    modelos y usa la tarjeta gráfica si se puede (si no, el procesador)."""
    if 'sam2' in _SESIONES:
        return _SESIONES['sam2']
    ort = _preparar_onnxruntime()
    carpeta = os.path.join(carpeta_modelos(), 'sam2-tiny')
    os.makedirs(carpeta, exist_ok=True)
    for nombre, tam in SAM2_ARCHIVOS:
        ruta = os.path.join(carpeta, nombre)
        if os.path.isfile(ruta) and os.path.getsize(ruta) == tam:
            continue
        import urllib.request
        print(f'Bajando el modelo para recortar objetos (156 MB, una sola vez)…', file=sys.stderr, flush=True)
        temporal = ruta + '.bajando'
        with urllib.request.urlopen(SAM2_BASE + nombre, timeout=60) as r, open(temporal, 'wb') as f:
            while True:
                trozo = r.read(1 << 20)
                if not trozo:
                    break
                f.write(trozo)
        if os.path.getsize(temporal) != tam:
            os.remove(temporal)
            raise SystemExit('El modelo para recortar objetos no se bajó entero. Revisa la conexión y vuelve a probar.')
        os.replace(temporal, ruta)

    def abrir(nombre, proveedores):
        return ort.InferenceSession(os.path.join(carpeta, nombre), providers=proveedores)
    for proveedores in (proveedores_onnx(ort), ['CPUExecutionProvider']):
        try:
            enc = abrir('vision_encoder.onnx', proveedores)
            dec = abrir('prompt_encoder_mask_decoder.onnx', ['CPUExecutionProvider'])
            # Una pasada de prueba: algunas tarjetas cargan el modelo pero fallan al correrlo.
            enc.run(None, {'pixel_values': np.zeros((1, 3, 1024, 1024), np.float32)})
            _SESIONES['sam2'] = (enc, dec)
            return _SESIONES['sam2']
        except Exception:
            continue
    raise SystemExit('No pude cargar el modelo para recortar objetos.')


def _mascara_sam2(enc, dec, rgb, caja_px, punto_px, area_previa=None):
    """La máscara (logits, 256×256) del objeto que encierra `caja_px` (x0, y0, x1, y1) en un cuadro RGB, con un punto dentro.
    Devuelve (logits, puntaje de que hay un objeto, bbox de lo que cubre en fracciones, o None)."""
    import cv2
    h, w = rgb.shape[:2]
    x = cv2.resize(rgb, (1024, 1024), interpolation=cv2.INTER_LINEAR).astype(np.float32) / 255
    x = (x - np.array([0.485, 0.456, 0.406], np.float32)) / np.array([0.229, 0.224, 0.225], np.float32)
    e0, e1, e2 = enc.run(None, {'pixel_values': x.transpose(2, 0, 1)[None].astype(np.float32)})
    sx, sy = 1024 / w, 1024 / h
    caja = np.array([[[caja_px[0] * sx, caja_px[1] * sy, caja_px[2] * sx, caja_px[3] * sy]]], np.float32)
    punto = np.array([[[[punto_px[0] * sx, punto_px[1] * sy]]]], np.float32)
    iou, masks, obj = dec.run(None, {'input_points': punto, 'input_labels': np.array([[[1]]], np.int64), 'input_boxes': caja,
                                     'image_embeddings.0': e0, 'image_embeddings.1': e1, 'image_embeddings.2': e2})
    candidatas = [masks[0, 0, k] for k in range(masks.shape[2])]
    if area_previa:
        # Con el cuadro anterior de referencia, la máscara que más se le parece en tamaño (no un pedazo ni todo el fondo).
        areas = [float((c > 0).mean()) for c in candidatas]
        k = int(np.argmin([abs(np.log((a + 1e-4) / (area_previa + 1e-4))) - 0.5 * float(iou[0, 0, i]) for i, a in enumerate(areas)]))
    else:
        k = int(np.argmax(iou[0, 0]))
    return candidatas[k], float(obj[0, 0, 0]), float(iou[0, 0, k])


class _SeguidorSam:
    """Sigue un objeto con SAM 2 cuadro a cuadro: la máscara de antes (su caja, un poco más grande, y un punto en su centro) es la
    pista del cuadro siguiente. `caja` = x,y,ancho,alto en fracciones (x,y = el centro) al empezar."""

    def __init__(self, caja, w, h):
        self.enc, self.dec = sesiones_sam2()
        self.w, self.h = w, h
        self.bb = [(caja[0] - caja[2] / 2) * w, (caja[1] - caja[3] / 2) * h, (caja[0] + caja[2] / 2) * w, (caja[1] + caja[3] / 2) * h]
        self.area_caja = max(1.0, (self.bb[2] - self.bb[0]) * (self.bb[3] - self.bb[1]))
        self.area = None
        self.n = 0
        self.visibles = 0
        self.ultimo = list(self.bb)

    def paso(self, rgb):
        """(logits del tamaño del cuadro, hay objeto). Actualiza dónde está el objeto para el cuadro que sigue."""
        import cv2
        w, h = self.w, self.h
        ancho_b, alto_b = self.bb[2] - self.bb[0], self.bb[3] - self.bb[1]
        g = 0.12 if self.n else 0.0
        caja_px = [max(0, self.bb[0] - ancho_b * g), max(0, self.bb[1] - alto_b * g), min(w, self.bb[2] + ancho_b * g), min(h, self.bb[3] + alto_b * g)]
        punto = [(self.bb[0] + self.bb[2]) / 2, (self.bb[1] + self.bb[3]) / 2]
        logits, objeto, _iou = _mascara_sam2(self.enc, self.dec, rgb, caja_px, punto, self.area)
        grande = cv2.resize(logits, (w, h), interpolation=cv2.INTER_LINEAR)
        cubre = float((grande > 0).mean())
        hay = objeto > -0.5 and cubre > 0.0005
        # En el primer cuadro: si la máscara es enorme frente a la caja (se llevó el fondo), la caja no rodea bien al objeto.
        if self.n == 0 and hay and cubre * w * h > 3.5 * self.area_caja:
            hay = False
        if hay:
            ys, xs = np.where(grande > 0)
            self.bb = [float(xs.min()), float(ys.min()), float(xs.max()), float(ys.max())]
            self.ultimo = list(self.bb)
            self.area = cubre
            self.visibles += 1
        self.n += 1
        return grande, hay

    def caja_final(self):
        x0, y0, x1, y1 = self.ultimo
        return [round((x0 + x1) / 2 / self.w, 4), round((y0 + y1) / 2 / self.h, 4), round((x1 - x0) / self.w, 4), round((y1 - y0) / self.h, 4)]


MENSAJE_CAJA = 'No encontré ese objeto en el primer cuadro: ajusta la caja para que lo rodee bien (un poco más grande que él, sin otras cosas dentro).'


def rotoscopia(ruta, caja, salida=None, desde=None, hasta=None, tolerante=False, caja_archivo=None):
    """Recorta un objeto de un video (rotoscopia por clic): SAM 2 saca su máscara en el primer cuadro a partir de la caja
    (x,y,ancho,alto en fracciones, x,y = el centro) y lo sigue cuadro a cuadro usando lo que cubría antes como pista. Deja un
    WebM con transparencia del mismo tamaño y duración (el objeto con bordes suaves y lo demás transparente): puesto encima
    del mismo video, lo que quede entre los dos se ve detrás del objeto. Escribe al lado (`.caja.json`) dónde terminó el
    objeto, para seguir en el tramo siguiente de un clip largo. Si no lo encuentra en el primer cuadro, avisa enseguida
    (que ajustes la caja). Va diciendo «PROGRESO 0.42» por stderr."""
    import cv2
    info = probar(ruta)
    if not info.get('ancho'):
        raise SystemExit('Ese archivo no tiene imagen.')
    w, h = int(info['ancho']), int(info['alto'])
    if max(w, h) > 1920:
        k = 1920 / max(w, h)
        w, h = round(w * k), round(h * k)
    w -= w % 2
    h -= h % 2
    seguimos = bool(caja_archivo and os.path.isfile(caja_archivo))
    if seguimos:
        caja = json.load(open(caja_archivo, encoding='utf-8'))
    c = [float(v) for v in (caja.split(',') if isinstance(caja, str) else caja)]
    if len(c) != 4 or c[2] <= 0 or c[3] <= 0:
        raise SystemExit('La caja va como x,y,ancho,alto (fracciones del cuadro, x,y = el centro).')
    salida = salida or os.path.splitext(ruta)[0] + '-objeto.webm'
    r = subprocess.run([FFPROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', ruta],
                       capture_output=True, text=True)
    fps = (r.stdout.strip() or '30/1').split(',')[0]
    try:
        num, den = (float(x) for x in (fps.split('/') + ['1'])[:2])
        fps_n = num / max(den, 1e-6)
    except ValueError:
        fps_n = 30.0
    t0 = float(desde or 0)
    dur = (float(hasta) if hasta else info['duracion']) - t0
    total = max(1, round(dur * fps_n))
    tramo_ = (['-ss', f'{t0:.3f}'] if desde else []) + (['-t', f'{dur:.3f}'] if hasta else [])
    seg = _SeguidorSam(c, w, h)
    lee = subprocess.Popen([FFMPEG, '-v', 'error', *tramo_, '-i', ruta, '-vf', f'scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    escribe = subprocess.Popen([FFMPEG, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{w}x{h}', '-r', fps, '-i', '-',
                                '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '24', '-row-mt', '1', '-cpu-used', '4',
                                '-auto-alt-ref', '0', salida], stdin=subprocess.PIPE)
    previa, gris_previo, n, no_hallado = None, None, 0, False
    try:
        while True:
            datos = lee.stdout.read(w * h * 3)
            if len(datos) < w * h * 3:
                break
            a = np.frombuffer(datos, np.uint8).reshape(h, w, 3)
            grande, hay = seg.paso(a)
            if n == 0 and not hay and not seguimos and not tolerante:
                no_hallado = True
                break
            # Bordes suaves: el logit llevado a 0-1 (en vez de un corte duro).
            alfa = (1 / (1 + np.exp(-np.clip(grande * 1.6, -20, 20)))).astype(np.float32)
            if not hay:
                alfa = alfa * 0
            gris = cv2.cvtColor(cv2.resize(a, (w // 4, h // 4), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2GRAY).astype(np.float32)
            if previa is not None:
                quieto = np.clip(1 - cv2.GaussianBlur(np.abs(gris - gris_previo), (9, 9), 0) / 12, 0, 1) * 0.5
                quieto = cv2.resize(quieto, (w, h), interpolation=cv2.INTER_LINEAR)
                alfa = alfa * (1 - quieto) + previa * quieto
            previa, gris_previo = alfa, gris
            escribe.stdin.write(np.dstack([a, (alfa * 255).astype(np.uint8)]).tobytes())
            n += 1
            if n % 5 == 0:
                print(f'PROGRESO {min(0.99, n / total):.3f}', file=sys.stderr, flush=True)
    finally:
        lee.kill()
    escribe.stdin.close()
    codigo = escribe.wait()
    if no_hallado:
        if os.path.exists(salida):
            os.remove(salida)
        raise SystemExit(MENSAJE_CAJA)
    if codigo != 0 or not n:
        raise SystemExit('No pude escribir el video del objeto.')
    if seg.visibles < n * 0.2 and not tolerante:
        os.remove(salida)
        raise SystemExit('Perdí el objeto al seguirlo: ajusta la caja para que lo rodee bien.')
    json.dump(seg.caja_final(), open(salida + '.caja.json', 'w', encoding='utf-8'))
    return {'archivo': salida, 'ancho': w, 'alto': h, 'cuadros': n, 'duracion': round(n / fps_n, 3), 'visible': round(seg.visibles / max(n, 1), 3)}


def recortar_croma(a, fondo, salida):
    """Verde croma, como lo hacen los programas de efectos: la transparencia sale de cuánto domina el verde
    en cada píxel (clave por diferencia de color). Así el humo y el pelo quedan semitransparentes y sin verde,
    y los huecos (entre los brazos, bajo una pierna) se vacían. Después se «desmezcla» el color del borde
    (se le quita la parte de verde que traía) y se le baja el verde que sobre."""
    import cv2
    rgb = a.astype(np.float32)
    bg = np.array(fondo, dtype=np.float32)
    dif_fondo = max(1.0, bg[1] - max(bg[0], bg[2]))
    dif = rgb[..., 1] - np.maximum(rgb[..., 0], rgb[..., 2])
    # Menos de un 22 % del verde del fondo: sujeto opaco; más de un 62 %: fondo. En medio, a medias.
    alfa = 1 - np.clip((dif - dif_fondo * 0.22) / (dif_fondo * 0.40), 0, 1)
    # Motas sueltas del fondo fuera; el borde, un píxel más adentro (sin aro verde).
    alfa = cv2.morphologyEx(alfa, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    alfa = np.minimum(alfa, cv2.erode(alfa, np.ones((3, 3), np.uint8)) * 0.5 + alfa * 0.5)
    alfa = cv2.GaussianBlur(alfa, (3, 3), 0)
    quitado = float((alfa < 0.5).mean())
    if quitado < 0.04 or quitado > 0.985:
        raise SystemExit(f'No encontré un fondo que quitar (salía el {quitado * 100:.0f} % de la imagen).')
    # Desmezclar: lo semitransparente era sujeto + fondo verde; se queda solo con el sujeto.
    k = alfa[..., None]
    medio = (k > 0.02) & (k < 0.98)
    limpio = np.clip((rgb - (1 - k) * bg) / np.maximum(k, 0.05), 0, 255)
    rgb = np.where(medio, limpio, rgb)
    # Y donde aún sobre verde (reflejos del croma en el sujeto), el verde no pasa del mayor de rojo y azul.
    tope = np.maximum(rgb[..., 0], rgb[..., 2])
    reflejo = (rgb[..., 1] > tope + 6) & ((alfa < 0.999) | (dif > dif_fondo * 0.12))
    rgb[..., 1] = np.where(reflejo, tope + np.clip((rgb[..., 1] - tope) * 0.15, 0, 6), rgb[..., 1])
    return guardar_recorte(rgb, alfa, salida, {'metodo': 'croma', 'fondo': '#%02x%02x%02x' % tuple(round(x) for x in fondo), 'quitado': round(quitado, 3)})


def _dejar_pedido(buzon, datos):
    """Deja un pedido en `<trabajo>/<buzon>/` para Recorte y devuelve su identificador (no espera)."""
    import uuid
    carpeta = os.path.join(_trabajo(), buzon)
    os.makedirs(carpeta, exist_ok=True)
    ident = uuid.uuid4().hex[:8]
    temporal = os.path.join(carpeta, f'_pedido-{ident}.tmp')
    with open(temporal, 'w', encoding='utf-8') as f:
        json.dump(datos, f, ensure_ascii=False)
    os.replace(temporal, os.path.join(carpeta, f'pedido-{ident}.json'))
    return ident


def _leer_respuesta(buzon, ident):
    """La respuesta de Recorte a un pedido, o None si aún no llegó."""
    import time
    ruta = os.path.join(_trabajo(), buzon, f'respuesta-{ident}.json')
    if not os.path.exists(ruta):
        return None
    time.sleep(0.2)
    with open(ruta, encoding='utf-8-sig') as f:
        return json.load(f)


def pedir_a_recorte(buzon, datos, espera, que, imprimir=True):
    """Deja un pedido en `<trabajo>/<buzon>/` y espera a que Recorte lo atienda (él tiene las cuentas del usuario).

    Devuelve la respuesta; si no salió, termina con el motivo, para que el agente siga sin ello y lo diga.
    """
    import time
    ident = _dejar_pedido(buzon, datos)
    limite = time.time() + espera
    while time.time() < limite:
        r = _leer_respuesta(buzon, ident)
        if r is not None:
            if imprimir or not r.get('ok'):
                print(json.dumps(r, ensure_ascii=False))
            if not r.get('ok'):
                raise SystemExit(r.get('error') or f'Recorte no pudo generar {que}.')
            return r
        time.sleep(1)
    raise SystemExit(f'Recorte no respondió al pedido de {que}. Sigue sin ello y dilo en el resumen.')


def _trabajo():
    """La carpeta de trabajo (la que tiene kit/ dentro)."""
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _memoria(nombre):
    ruta = os.path.join(_trabajo(), nombre)
    try:
        with open(ruta, encoding='utf-8') as f:
            return ruta, json.load(f)
    except (OSError, ValueError):
        return ruta, {}


def _guardar_memoria(ruta, datos):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, 'w', encoding='utf-8') as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)


def voz(archivo, espera=900, nueva=False):
    """Pide a Recorte la narración con la voz que eligió el usuario: una frase por línea del archivo.

    Devuelve cada frase con su archivo y lo que dura, para poner cada momento en su frase. Las frases que ya se
    generaron antes (el mismo texto) se reutilizan sin volver a gastar cuota: solo se piden las nuevas o cambiadas.
    Con `nueva`, se piden todas otra vez (si el usuario cambió de voz).
    """
    with open(archivo, encoding='utf-8-sig') as f:
        frases = [l.strip() for l in f if l.strip()]
    if not frases:
        raise SystemExit('El archivo no tiene frases (una por línea).')
    ruta, memoria = _memoria(os.path.join('voz', '.frases.json'))
    hechas = {} if nueva else {t: e for t, e in memoria.items() if os.path.isfile(os.path.join(_trabajo(), e.get('archivo', '')))}
    faltan = [t for t in frases if t not in hechas]
    voz_elegida = next((e.get('voz') for e in hechas.values() if e.get('voz')), None)
    if faltan:
        r = pedir_a_recorte('voz', {'frases': faltan}, espera, 'la voz', imprimir=False)
        voz_elegida = r.get('voz') or voz_elegida
        for f in r.get('frases') or []:
            hechas[f['texto']] = {**f, 'voz': r.get('voz')}
            memoria[f['texto']] = {**f, 'voz': r.get('voz')}
        _guardar_memoria(ruta, memoria)
    salida = [{k: v for k, v in hechas[t].items() if k != 'voz'} for t in frases if t in hechas]
    print(json.dumps({'ok': True, 'voz': voz_elegida, 'frases': salida, 'total': round(sum(f['duracion'] for f in salida), 2),
                      'nuevas': len(faltan), 'reutilizadas': len(frases) - len(faltan)}, ensure_ascii=False))


def _clave_medio(tipo, prompt, referencias, para_recortar, video=None, exige_ref=False):
    """Lo que identifica un pedido de imagen o clip: mismo texto y mismas referencias = lo mismo (no se genera dos veces)."""
    import hashlib
    firma_refs = []
    for ref in list(referencias or []) + ([video] if video else []):
        try:
            st = os.stat(ref)
            firma_refs.append([ref, st.st_size, int(st.st_mtime)])
        except OSError:
            firma_refs.append([ref])
    # `exige_ref` solo entra en la clave cuando está activo: un pedido que parte de una imagen no reutiliza uno que no la tuvo.
    partes = [tipo, prompt.strip(), bool(para_recortar), firma_refs] + ([True] if exige_ref else [])
    return hashlib.sha1(json.dumps(partes, ensure_ascii=False).encode()).hexdigest()[:16]


def _ya_generado(previo, para_recortar):
    existe = lambda p: bool(p) and (os.path.isfile(p) or os.path.isfile(os.path.join(_trabajo(), p)))
    return existe(previo.get('archivo')) and (not para_recortar or existe(previo.get('recorte')))


def _quitar_fondo(r, tipo):
    """Le quita el fondo verde a lo generado con --recorte: añade `recorte` (o `recorte_error`) a la respuesta."""
    base = os.path.join('medios', os.path.basename(r['archivo'])) if not os.path.isabs(r['archivo']) else r['archivo']
    ruta = r['archivo'] if os.path.isfile(r['archivo']) else base
    try:
        hecho = recortar_video(ruta) if tipo == 'clip' else recortar(ruta)
        r['recorte'] = os.path.relpath(hecho['archivo']).replace('\\', '/')
        r['recorte_tam'] = [hecho['ancho'], hecho['alto']]
    except SystemExit as e:
        r['recorte_error'] = str(e)


def medios(archivo, espera=1800, sin_esperar=False):
    """Pide a Recorte VARIAS imágenes y clips a la vez: Flow los genera en paralelo (mucho antes que de uno en uno).

    `archivo`: JSON con una lista de pedidos, cada uno {"nombre": "escena3", "tipo": "imagen"|"clip", "prompt": "…",
    "ref": ["entrada/foto.jpg"], "recorte": false, "nuevo": false} (solo `prompt` es obligatorio; tipo imagen por defecto).
    Con `sin_esperar` los deja pedidos y vuelve al momento: sigue trabajando (guion, voz, montaje) y vuelve a correr la
    misma orden sin --sin-esperar para recogerlos (lo ya listo sale al instante; no se pide dos veces).
    Devuelve cada pedido con su `archivo` (y `recorte`), o su `error`; lo ya generado antes con el mismo pedido se reutiliza.
    """
    import time
    with open(archivo, encoding='utf-8-sig') as f:
        lista = json.load(f)
    if isinstance(lista, dict):
        lista = lista.get('medios') or lista.get('pedidos') or []
    if not isinstance(lista, list) or not lista:
        raise SystemExit('El archivo tiene que ser una lista de pedidos: [{"tipo": "imagen", "prompt": "…"}, …]')
    ruta_mem, memoria = _memoria(os.path.join('medios', '.generados.json'))
    ruta_pend, pendientes = _memoria(os.path.join('medios', '.pendientes.json'))
    items = []
    for i, it in enumerate(lista):
        if isinstance(it, str):
            it = {'prompt': it}
        tipo = 'clip' if it.get('tipo') in ('clip', 'video') else 'imagen'
        prompt = str(it.get('prompt') or '').strip()
        refs = it.get('ref') or it.get('referencias') or []
        refs = [refs] if isinstance(refs, str) else list(refs)
        para_recortar = bool(it.get('recorte'))
        item = {'nombre': str(it.get('nombre') or i + 1), 'tipo': tipo, 'prompt': prompt[:80]}
        items.append(item)
        if not prompt:
            item['error'] = 'Sin prompt: describe qué generar.'
            continue
        clave = _clave_medio(tipo, prompt, refs, para_recortar, exige_ref=bool(it.get('exige_ref')))
        item.update(clave=clave, recortar=para_recortar)
        previo = memoria.get(clave)
        if previo and not it.get('nuevo') and _ya_generado(previo, para_recortar):
            item.update({k: v for k, v in previo.items() if k in ('archivo', 'recorte', 'recorte_tam', 'hecho')}, reutilizado=True)
            continue
        ident = pendientes.get(clave)
        # Un pedido que ya respondió con error (o se pidió con --nuevo) se vuelve a pedir.
        if ident:
            previa = _leer_respuesta('medios', ident)
            if previa is not None and (not previa.get('ok') or it.get('nuevo')):
                ident = None
        if not ident:
            ident = _dejar_pedido('medios', {'tipo': tipo, 'prompt': prompt + (PARA_RECORTAR if para_recortar else ''), 'referencias': refs,
                                             **({'exigeReferencia': True} if it.get('exige_ref') else {})})
            pendientes[clave] = ident
        item['ident'] = ident
    _guardar_memoria(ruta_pend, pendientes)
    en_marcha = [it for it in items if it.get('ident')]
    if sin_esperar:
        print(json.dumps({'ok': True, 'pedidos': len(en_marcha), 'ya_estaban': sum(1 for it in items if it.get('reutilizado')),
                          'nota': 'Pedidos en marcha: Flow los genera a la vez. Sigue con lo demás y luego corre la misma orden sin '
                                  '--sin-esperar para recogerlos.'}, ensure_ascii=False))
        return
    limite = time.time() + espera
    while en_marcha and time.time() < limite:
        for it in list(en_marcha):
            r = _leer_respuesta('medios', it['ident'])
            if r is None:
                continue
            en_marcha.remove(it)
            pendientes.pop(it['clave'], None)
            if not r.get('ok'):
                it['error'] = r.get('error') or 'Recorte no pudo generarlo.'
                continue
            if it['recortar']:
                _quitar_fondo(r, it['tipo'])
            it.update({k: v for k, v in r.items() if k in ('archivo', 'recorte', 'recorte_tam', 'recorte_error', 'hecho', 'creditos')})
            if not it['recortar'] or r.get('recorte'):
                memoria[it['clave']] = {k: v for k, v in r.items() if k not in ('creditos',)}
        _guardar_memoria(ruta_mem, memoria)
        _guardar_memoria(ruta_pend, pendientes)
        if en_marcha:
            time.sleep(1)
    for it in en_marcha:
        it['error'] = 'Aún no llegó: vuelve a correr la misma orden más tarde para recogerlo (no se pide dos veces).'
    salida = [{k: v for k, v in it.items() if k not in ('clave', 'ident', 'recortar')} for it in items]
    print(json.dumps({'ok': all(not it.get('error') for it in salida), 'medios': salida,
                      'creditos': sum(it.get('creditos') or 0 for it in salida)}, ensure_ascii=False))


# Los planos de «tomas», los movimientos de cámara y el pedido de efecto: los mismos de la app (src/shared/tomasimagen.ts y
# efectos.ts; scripts/prueba-equipo.mjs comprueba que no se separen).
PLANOS_TOMA = {
    'general': ('Plano general', 'un plano general abierto, que muestre todo el lugar y a los sujetos pequeños dentro de él'),
    'primer': ('Primer plano', 'un primer plano del rostro o del sujeto principal, con fondo desenfocado'),
    'detalle': ('Plano detalle', 'un plano detalle muy cerrado de un objeto o una parte importante de la escena'),
    'contrapicado': ('Contrapicado', 'un contrapicado marcado: la cámara pegada al suelo, muy por debajo de los sujetos, mirando hacia arriba en un ángulo pronunciado, de modo que se ve el cielo o el techo detrás y los sujetos se ven altos y de abajo hacia arriba'),
    'picado': ('Picado', 'un picado: cámara alta mirando hacia abajo'),
    'cenital': ('Cenital', 'una toma cenital verdadera: la cámara en lo alto, exactamente encima de la escena y mirando recto hacia abajo a 90 grados, como un dron; los sujetos se ven desde arriba de sus cabezas y hombros, con el suelo ocupando todo el fondo'),
    'gran-angular': ('Gran angular', 'una toma con lente gran angular muy cerca del sujeto, con perspectiva exagerada'),
    'sobre-hombro': ('Sobre el hombro', 'una toma por encima del hombro de uno de los sujetos, mirando lo que él mira'),
    'lateral': ('Perfil', 'una toma de perfil, con la cámara al costado del sujeto'),
}
PLANOS_PREDETERMINADOS = ['general', 'primer', 'contrapicado', 'detalle']
MOVIMIENTOS_CAMARA = {
    'acercar': 'The camera slowly pushes in toward the subject',
    'alejar': 'The camera slowly pulls back to reveal the surroundings',
    'paneo-izquierda': 'The camera pans smoothly to the left',
    'paneo-derecha': 'The camera pans smoothly to the right',
    'subir': 'The camera tilts and rises upward',
    'bajar': 'The camera tilts and moves downward',
    'orbita': 'The camera orbits around the subject in a smooth arc',
    'dron': 'An aerial drone shot: the camera rises and flies forward over the scene',
    'fija': 'The camera stays completely still on a tripod',
}
VELOCIDADES_CAMARA = {'lenta': 'very slow and gentle', 'normal': 'at a natural, steady pace', 'rapida': 'fast and dynamic'}


def prompt_camara(movimiento, velocidad='normal', escena=''):
    """El pedido para animar una imagen con un movimiento de cámara (la imagen va con --ref)."""
    if movimiento not in MOVIMIENTOS_CAMARA:
        raise SystemExit(f"Movimiento de cámara desconocido «{movimiento}». Los hay: {', '.join(MOVIMIENTOS_CAMARA)}.")
    if velocidad not in VELOCIDADES_CAMARA:
        raise SystemExit(f"Velocidad desconocida «{velocidad}». Las hay: {', '.join(VELOCIDADES_CAMARA)}.")
    vel = '' if movimiento == 'fija' else f', {VELOCIDADES_CAMARA[velocidad]}'
    accion = (escena or '').strip()[:600]
    return ('Animate the reference image into a realistic video, keeping the same subject, composition, colors and lighting. '
            f'{MOVIMIENTOS_CAMARA[movimiento]}{vel}.' + (f' In the scene: {accion}.' if accion else ' The scene comes alive with subtle natural motion.')
            + ' No text, no watermarks, no cuts.')


def prompt_efecto(cambio, conservar=''):
    """El pedido para que Omni edite un video que ya existe: qué cambiar, qué conservar y que no toque lo demás."""
    return (f'Edit this video. Change: {cambio}. Keep: ' +
            (conservar.strip() or 'everything else exactly as it is: the camera movement, the framing, the timing and the motion of the people')
            + '. Do not change anything that was not asked for.')


def tomas(foto, planos=None, extra='', espera=1800):
    """«Tomas»: de UNA imagen, Nano Banana 3 saca otros planos de cámara de la MISMA escena (mismas personas, ropa, luz y lugar).

    `planos`: nombres separados por coma (general, primer, detalle, contrapicado, picado, cenital, gran-angular, sobre-hombro,
    lateral) o una descripción libre («desde la canasta mirando hacia abajo»); sin ellos salen 4. Hasta 6. Cada plano es una
    imagen nueva en medios/ (gratis, pero tarda): úsalas como primer cuadro de clips, o para variar los encuadres sin cambiar de escena.
    """
    clave = lambda t: re.sub(r'\s+', ' ', t.lower().translate(str.maketrans('áéíóúü', 'aeiouu'))).strip()
    pedidos = []
    for t in [x.strip()[:400] for x in re.split(r'[,;\n]', planos or '') if x.strip()][:6]:
        ok = next(((n, d) for i, (n, d) in PLANOS_TOMA.items() if clave(t) in (clave(i), clave(n))), None)
        pedidos.append(ok or (t, f'una toma con este encuadre: {t}'))
    if not pedidos:
        pedidos = [PLANOS_TOMA[i] for i in PLANOS_PREDETERMINADOS]
    lista = []
    for nombre, pedido in pedidos:
        texto = (f'A partir de la primera imagen, haz {pedido}. Es exactamente la misma escena y el mismo momento: las mismas personas con '
                 'el mismo rostro, la misma ropa, los mismos objetos, el mismo lugar, la misma hora del día y la misma luz y color. Solo cambia '
                 'la posición y la lente de la cámara, como en una toma real de cine, con calidad fotográfica y sin texto ni marcas.'
                 + (f' {extra.strip()[:300]}' if extra.strip() else ''))
        lista.append({'nombre': nombre, 'tipo': 'imagen', 'prompt': texto, 'ref': [foto], 'exige_ref': True})
    ruta = os.path.join(_trabajo(), 'medios', '.tomas-pedido.json')
    _guardar_memoria(ruta, lista)
    medios(ruta, espera=espera)


def editar_imagen(foto, cambio, conservar='', espera=900, nuevo=False):
    """«Editar con IA»: cambia SOLO lo que pides de una imagen (Nano Banana 3) y deja todo lo demás igual: misma gente, mismo
    encuadre, misma luz. Sale una imagen nueva en medios/; la original no se toca."""
    if not cambio.strip():
        raise SystemExit('Di qué cambiar de la imagen.')
    prompt = (f'Edita la primera imagen: {cambio.strip()}. Conserva ' + (conservar.strip() or 'todo lo demás exactamente igual')
              + ', con el mismo encuadre, las mismas personas con el mismo rostro, la misma ropa, la misma luz y el mismo lienzo. '
              'No cambies nada que no se haya pedido; sin texto ni marcas de agua.')
    medio('imagen', prompt, [foto], espera, nuevo=nuevo, exige_ref=True)


def medio(tipo, prompt, referencias, espera, para_recortar=False, nuevo=False, video=None, exige_ref=False):
    """Pide a Recorte una imagen o un clip generado (Google Flow o ChatGPT, con las cuentas del usuario).

    Las referencias (fotos de entrada/ o de medios/) hacen que lo generado se parezca a ellas. Devuelve el archivo en medios/.
    Con `para_recortar` (solo imágenes) la pide sobre verde croma y le quita el fondo: devuelve también `recorte`, el PNG
    con transparencia listo para usar como capa.
    """
    if not prompt.strip():
        raise SystemExit('Describe qué generar.')
    # Lo mismo pedido otra vez (mismo texto, mismas referencias): se reutiliza lo que ya se generó, sin gastar.
    clave = _clave_medio(tipo, prompt, referencias, para_recortar, video, exige_ref)
    ruta_mem, memoria = _memoria(os.path.join('medios', '.generados.json'))
    previo = memoria.get(clave)
    if previo and not nuevo:
        if _ya_generado(previo, para_recortar):
            print(json.dumps({**previo, 'reutilizado': True,
                              'nota': 'Ya lo habías generado con este mismo pedido: no se volvió a generar ni gastó. Usa --nuevo para otra versión.'},
                             ensure_ascii=False))
            return
    pedido = {'tipo': tipo, 'prompt': prompt + (PARA_RECORTAR if para_recortar else ''), 'referencias': referencias or []}
    if video:
        pedido['video'] = video
    if exige_ref:
        pedido['exigeReferencia'] = True
    r = pedir_a_recorte('medios', pedido,
                        espera, 'la imagen' if tipo == 'imagen' else 'el clip', imprimir=not para_recortar)
    if not para_recortar:
        memoria[clave] = {k: v for k, v in r.items() if k not in ('creditos',)}
        _guardar_memoria(ruta_mem, memoria)
    if para_recortar:
        _quitar_fondo(r, tipo)
        if r.get('recorte'):
            memoria[clave] = {k: v for k, v in r.items() if k not in ('creditos',)}
            _guardar_memoria(ruta_mem, memoria)
        print(json.dumps(r, ensure_ascii=False))


# ---------------------------------------------------------------------------
# Revisar como un editor: hojas, comparación con la referencia, cortes y medidas
# ---------------------------------------------------------------------------

LISTA_REVISION = [
    'Cuadros vacíos, grises o negros sin querer (un fondo sin nada encima, una transición que deja un hueco).',
    'Textos: ¿alguno repite lo que dice el subtítulo?, ¿alguno queda tapado (por un brazo, una capa, el subtítulo) o '
    'cortado por el borde?, ¿se leen?',
    'Recortes: amplía los bordes de cada persona u objeto recortado: ¿quedan restos de verde, halos, siluetas fantasma '
    'o trozos de fondo?',
    'Movimiento (tiras de los cortes): ¿algo tiembla, salta, se descuadra en un corte o deja una estela?',
    'Ritmo: ¿cada cuánto cambia la imagen frente a la referencia (cortes por segundo)?, ¿hay tramos donde la misma '
    'imagen dura demasiado?',
    'Estilo frente a la referencia: letras, tamaños, colores, filtros, cómo entran las cosas, la jerarquía.',
    'Cada momento tiene un sujeto claro y se entiende qué cuenta.',
    'El pedido: repasa CADA cosa que pidió el usuario y comprueba en los cuadros que está hecha.',
]


def _cuadros(video, fps, ancho=180):
    """Los cuadros de un video a `fps`, en gris y en color pequeño (para medir), con su segundo."""
    info = probar(video)
    alto = round(ancho * info['alto'] / max(1, info['ancho']) / 2) * 2
    p = subprocess.run([FFMPEG, '-v', 'error', '-i', video, '-vf', f'fps={fps},scale={ancho}:{alto}', '-f', 'rawvideo',
                        '-pix_fmt', 'rgb24', '-'], capture_output=True)
    a = np.frombuffer(p.stdout, np.uint8)
    n = a.size // (ancho * alto * 3)
    return a[:n * ancho * alto * 3].reshape(n, alto, ancho, 3), info


def _cortes(video):
    """Los segundos donde cambia la imagen (cambios de plano, también con fundidos o barridos): picos de la diferencia
    entre cuadros seguidos (a 8 por segundo), al menos 0,4 s entre uno y otro."""
    p = subprocess.run([FFMPEG, '-v', 'error', '-i', video, '-vf', 'fps=8,scale=96:170', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                       capture_output=True)
    a = np.frombuffer(p.stdout, np.uint8)
    n = a.size // (96 * 170 * 3)
    if n < 3:
        return []
    a = a[:n * 96 * 170 * 3].reshape(n, 170, 96, 3).astype(np.float32)
    d = np.abs(np.diff(a, axis=0)).mean(axis=(1, 2, 3))
    umbral = max(10.0, 2.2 * float(np.median(d)))
    cortes = []
    for i in range(len(d)):
        if d[i] > umbral and d[i] == d[max(0, i - 2):i + 3].max():
            t = (i + 1) / 8
            if not cortes or t - cortes[-1] >= 0.4:
                cortes.append(round(t, 3))
    return cortes


def _a_proposito(receta):
    """Los segundos de las transiciones de la receta (destellos, fundidos, barridos…): ahí un salto de luz o un cuadro
    con poco detalle es lo que se quiso, no un fallo."""
    try:
        with open(receta, encoding='utf-8-sig') as f:
            r = json.load(f)
    except (OSError, ValueError):
        return []
    base = float(r.get('transicion', 0.3))
    return [(float(m['desde']) - 0.15, float(m['desde']) + float(m.get('entra', base)) + 0.35)
            for m in r.get('momentos') or [] if isinstance(m.get('desde'), (int, float))]


def _marcados(vacios, destellos, cortes, dur, tope=8):
    """Los segundos que vale la pena mirar de cerca, con el porqué: el medio de cada tramo casi vacío, cada destello y,
    si el ritmo es raro, el plano más largo. Como mucho `tope`, por orden de tiempo."""
    marcas = [{'segundo': round((a + b) / 2, 2), 'por': f'tramo casi vacío ({a}–{b} s)'} for a, b in vacios]
    marcas += [{'segundo': t, 'por': 'salto brusco de luz'} for t in destellos]
    if dur > 0:
        bordes = [0.0] + list(cortes) + [dur]
        largos = sorted(((b - a, a, b) for a, b in zip(bordes, bordes[1:])), reverse=True)
        if largos and largos[0][0] > 4.5:
            d, a, b = largos[0]
            marcas.append({'segundo': round((a + b) / 2, 2), 'por': f'el plano más largo ({round(d, 1)} s, de {round(a, 1)} a {round(b, 1)} s)'})
    vistos, salida = set(), []
    for m in sorted(marcas, key=lambda m: m['segundo']):
        clave = round(m['segundo'] * 2)
        if clave not in vistos:
            vistos.add(clave)
            salida.append(m)
    return salida[:tope]


def _hoja_marcados(video, info, segundos, ruta, ancho=360):
    """Un cuadro grande por cada segundo marcado, en una sola imagen (dos por fila)."""
    alto = round(ancho * info['alto'] / max(1, info['ancho']) / 2) * 2
    cuadros = []
    for t in segundos:
        p = subprocess.run([FFMPEG, '-v', 'error', '-ss', f'{max(0.0, t):.3f}', '-i', video, '-frames:v', '1', '-vf',
                            f'scale={ancho}:{alto}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True)
        a = np.frombuffer(p.stdout, np.uint8)
        cuadros.append(a[:ancho * alto * 3].reshape(alto, ancho, 3) if a.size >= ancho * alto * 3 else np.zeros((alto, ancho, 3), np.uint8))
    if len(cuadros) % 2:
        cuadros.append(np.zeros((alto, ancho, 3), np.uint8))
    filas = [np.hstack([cuadros[i], np.full((alto, 6, 3), 255, np.uint8), cuadros[i + 1]]) for i in range(0, len(cuadros), 2)]
    Image.fromarray(np.vstack(filas)).save(ruta, quality=88)


def revisar(video, referencia=None, salida=None, receta=None):
    """Mira un video como lo haría un editor: hojas para el ritmo, la referencia al lado, tiras de cada corte para
    el movimiento y medidas (cortes por segundo, tramos vacíos, destellos). Deja las imágenes en revision/ y un
    informe con lo que hay que mirar en cada una."""
    import cv2
    carpeta = salida or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(video))) if os.path.basename(
        os.path.dirname(os.path.abspath(video))) == 'salida' else os.path.dirname(os.path.abspath(video)), 'revision')
    os.makedirs(carpeta, exist_ok=True)
    rutas = {}
    cuadros, info = _cuadros(video, 4)
    dur = info['duracion']
    # 1. El ritmo: dos cuadros por segundo, una fila cada 5 s.
    rutas['ritmo'] = os.path.join(carpeta, 'revisar-ritmo.jpg')
    subprocess.run([FFMPEG, '-v', 'error', '-y', '-i', video, '-vf', f'fps=2,scale=160:-2,tile=10x{max(1, math.ceil(dur / 5))}',
                    '-frames:v', '1', rutas['ritmo']], check=False)
    # 2. Los cortes: una tira de 7 cuadros (a 12 por segundo) alrededor de cada cambio de plano.
    cortes = _cortes(video)
    elegidos = cortes[:16]
    if elegidos:
        filas = []
        for t in elegidos:
            p = subprocess.run([FFMPEG, '-v', 'error', '-ss', f'{max(0, t - 0.25):.3f}', '-t', '0.6', '-i', video, '-vf',
                                'fps=12,scale=120:-2', '-frames:v', '7', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True)
            h = round(120 * info['alto'] / info['ancho'] / 2) * 2
            a = np.frombuffer(p.stdout, np.uint8)
            n = a.size // (120 * h * 3)
            if n:
                tira = a[:n * 120 * h * 3].reshape(n, h, 120, 3)
                fila = np.zeros((h, 120 * 7, 3), np.uint8)
                for i in range(n):
                    fila[:, i * 120:(i + 1) * 120] = tira[i]
                filas.append(fila)
        if filas:
            rutas['cortes'] = os.path.join(carpeta, 'revisar-cortes.jpg')
            Image.fromarray(np.vstack(filas)).save(rutas['cortes'], quality=85)
    # 3. Medidas: tramos casi vacíos (mucho menos detalle que lo normal del video) y destellos (saltos de luz).
    gris = np.stack([cv2.cvtColor(c, cv2.COLOR_RGB2GRAY) for c in cuadros]).astype(np.float32) if len(cuadros) else np.zeros((0, 1, 1))
    franja = slice(0, int(gris.shape[1] * 0.68)) if len(gris) else slice(0, 1)
    detalle = np.array([np.abs(cv2.Laplacian(g[franja], cv2.CV_32F)).mean() for g in gris]) if len(gris) else np.zeros(0)
    vacios = []
    if len(detalle):
        # Casi vacío: poco detalle Y casi sin contraste (un fondo oscuro con un título grande o un objeto no lo es).
        contraste = np.array([g[franja].std() for g in gris])
        bajo = (detalle < np.median(detalle) * 0.4) & (contraste < 22)
        i = 0
        while i < len(bajo):
            if bajo[i]:
                j = i
                while j < len(bajo) and bajo[j]:
                    j += 1
                if (j - i) / 4 >= 0.5:
                    vacios.append([round(i / 4, 2), round(j / 4, 2)])
                i = j
            else:
                i += 1
    luz = gris.mean(axis=(1, 2)) if len(gris) else np.zeros(0)
    destellos = [round(i / 4, 2) for i in range(1, len(luz) - 1) if abs(luz[i] - luz[i - 1]) > 55 and abs(luz[i] - luz[i + 1]) > 55]
    # Lo que cae en una transición de la receta (un destello, un fundido) es a propósito: no se avisa.
    if receta is None:
        cerca = os.path.join(os.path.dirname(carpeta), 'receta.json')
        receta = cerca if os.path.isfile(cerca) else None
    intencion = _a_proposito(receta) if receta else []
    if intencion:
        destellos = [t for t in destellos if not any(a <= t <= b for a, b in intencion)]
        vacios = [v for v in vacios if not any(a <= v[0] and v[1] <= b + 0.25 for a, b in intencion)]
    resumen = {'video': video, 'duracion': round(dur, 2), 'cortes': len(cortes),
               'cortes_por_segundo': round(len(cortes) / max(dur, 0.1), 2),
               'plano_mas_largo': round(max(np.diff([0.0] + cortes + [dur])) if dur else 0, 2),
               'tramos_casi_vacios': vacios, 'destellos': destellos}
    # 4. La referencia: su ritmo y, al lado, el video en las mismas posiciones.
    if referencia and os.path.isfile(referencia):
        rc = _cortes(referencia)
        rd = probar(referencia)['duracion']
        resumen['referencia'] = {'cortes_por_segundo': round(len(rc) / max(rd, 0.1), 2),
                                 'plano_mas_largo': round(max(np.diff([0.0] + rc + [rd])) if rd else 0, 2)}
        pares = []
        for k in range(8):
            f = (k + 0.5) / 8
            fila = []
            for v, d in ((video, dur), (referencia, rd)):
                p = subprocess.run([FFMPEG, '-v', 'error', '-ss', f'{f * d:.2f}', '-i', v, '-frames:v', '1', '-vf', 'scale=200:356:force_original_aspect_ratio=decrease,pad=200:356:(ow-iw)/2:(oh-ih)/2',
                                    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True)
                fila.append(np.frombuffer(p.stdout, np.uint8)[:200 * 356 * 3].reshape(356, 200, 3) if len(p.stdout) >= 200 * 356 * 3 else np.zeros((356, 200, 3), np.uint8))
            pares.append(np.hstack([fila[0], np.full((356, 6, 3), 255, np.uint8), fila[1]]))
        rutas['referencia'] = os.path.join(carpeta, 'revisar-referencia.jpg')
        Image.fromarray(np.vstack([np.hstack(pares[:4]), np.hstack(pares[4:])])).save(rutas['referencia'], quality=85)
    avisos = []
    if vacios:
        avisos.append('Tramos casi vacíos en ' + ', '.join(f'{a}–{b} s' for a, b in vacios) + ': mira si es a propósito.')
    if destellos:
        avisos.append('Saltos bruscos de luz (un cuadro negro o blanco suelto) en ' + ', '.join(f'{t} s' for t in destellos) + '.')
    ref = resumen.get('referencia')
    if ref and resumen['cortes_por_segundo'] < ref['cortes_por_segundo'] * 0.75:
        avisos.append(f"Ritmo: {resumen['cortes_por_segundo']} cortes/s frente a {ref['cortes_por_segundo']} de la referencia: va más lento.")
    if not ref and dur > 15 and (resumen['cortes_por_segundo'] < 0.4 or resumen['plano_mas_largo'] > 4.5):
        avisos.append(f"Ritmo (sin referencia): {resumen['cortes_por_segundo']} cambios de imagen por segundo y el plano más largo dura "
                      f"{resumen['plano_mas_largo']} s. En un video para redes se espera un cambio cada 1–2 s: parte las escenas largas "
                      'en dos o tres momentos (otro encuadre, un detalle, un título encima) si no es un estilo lento a propósito.')
    if ref and resumen['plano_mas_largo'] > ref['plano_mas_largo'] * 1.5 and resumen['plano_mas_largo'] > 2.5:
        avisos.append(f"El plano más largo dura {resumen['plano_mas_largo']} s (en la referencia, {ref['plano_mas_largo']} s).")
    resumen['avisos'] = avisos
    resumen['mira'] = LISTA_REVISION
    # 5. Lo marcado: solo los segundos donde las medidas ven algo, en grande, para que el agente no abra todas las hojas.
    marcados = _marcados(vacios, destellos, cortes, dur)
    hoja_marcados = os.path.join(carpeta, 'revisar-marcados.jpg')
    if marcados:
        rutas['marcados'] = hoja_marcados
        _hoja_marcados(video, info, [m['segundo'] for m in marcados], hoja_marcados)
    elif os.path.exists(hoja_marcados):
        # La de una revisión anterior ya no vale: que no se confunda con lo de este video.
        os.remove(hoja_marcados)
    resumen['marcados'] = marcados
    resumen['imagenes'] = {k: os.path.relpath(v) for k, v in rutas.items()}
    with open(os.path.join(carpeta, 'revisar.md'), 'w', encoding='utf-8') as f:
        f.write('# Revisión de ' + os.path.basename(video) + '\n\n')
        f.write('Imágenes: ' + ', '.join(f'{k}: {os.path.relpath(v, carpeta)}' for k, v in rutas.items()) + '\n')
        f.write('(ritmo: cada fila son 5 s, cada cuadro 0,5 s · cortes: una fila por cambio de plano, 7 cuadros seguidos · '
                'referencia: tu video a la izquierda y la referencia a la derecha, en las mismas posiciones)\n\n')
        f.write('Medidas: ' + json.dumps({k: v for k, v in resumen.items() if k not in ('mira', 'imagenes', 'avisos')}, ensure_ascii=False) + '\n\n')
        f.write('Avisos:\n' + ''.join(f'- {a}\n' for a in avisos or ['ninguno']) + '\n')
        if marcados:
            f.write('## Mira solo esto\nLas medidas marcaron estos segundos: están en grande, en orden, en revisar-marcados.jpg. '
                    'Abre esa imagen; las demás hojas, solo si una medida o el pedido lo piden.\n')
            f.write(''.join(f"- {m['segundo']} s: {m['por']}\n" for m in marcados) + '\n')
        else:
            f.write('## Mira solo esto\nLas medidas no marcaron nada. Una mirada a revisar-ritmo.jpg basta para el pedido y '
                    'los textos; no abras las tiras de cortes ni amplíes cuadros sin un motivo.\n\n')
        f.write('Mira y responde, uno por uno:\n')
        f.write(''.join(f'{i + 1}. {x}\n' for i, x in enumerate(LISTA_REVISION)))
    return resumen


def _normal(t):
    import unicodedata
    return ''.join(c for c in unicodedata.normalize('NFD', str(t).lower()) if unicodedata.category(c) != 'Mn')


def donde(receta, consulta):
    """Encuentra en la receta lo que nombra el usuario («la bandera», «el título 2002», «cuando dice órbita»): cada
    pieza con su tipo, sus segundos y su texto o archivo, y saca su cuadro del último render a revision/."""
    with open(receta, encoding='utf-8-sig') as f:
        r = json.load(f)
    base = os.path.dirname(os.path.abspath(receta))
    palabras = [w for w in re.findall(r'\w+', _normal(consulta)) if len(w) > 2]
    if not palabras:
        raise SystemExit('Dime qué buscar (una palabra del texto, del archivo o de lo que se dice).')
    hallados = []

    def mira(donde_, i, d, desde, hasta):
        texto = ' '.join(str(d.get(k, '')) for k in ('archivo', 'texto', 'rotulo', 'tipo', 'animar', 'sonido'))
        for k in ('lineas', 'palabras', 'fotos'):
            for x in d.get(k) or []:
                texto += ' ' + (x if isinstance(x, str) else str(x.get('texto', '')) if isinstance(x, dict) else '')
        n = _normal(texto)
        tino = sum(w in n for w in palabras)
        if tino:
            hallados.append({'donde': donde_, 'n': i + 1, 'tipo': d.get('tipo', donde_[:-1]), 'desde': desde, 'hasta': hasta,
                             'que': texto.strip()[:90], 'coincide': tino})

    for i, m in enumerate(r.get('momentos') or []):
        mira('momentos', i, m, m.get('desde'), m.get('hasta'))
    for i, c in enumerate(r.get('capas') or []):
        mira('capas', i, c, c.get('desde'), c.get('hasta'))
    for i, s in enumerate((r.get('subtitulos') or {}).get('frases') or []):
        mira('subtitulos', i, s, s.get('desde'), s.get('hasta'))
    hallados.sort(key=lambda h: (-h['coincide'], h['desde'] or 0))
    # El cuadro de cada una en el último render (si lo hay), para verla antes de tocarla.
    try:
        with open(memoria_render(base, receta), encoding='utf-8') as f:
            video = os.path.join(base, json.load(f)['salida'])
    except (OSError, ValueError, KeyError):
        video = None
    if video and os.path.isfile(video):
        os.makedirs(os.path.join(base, 'revision'), exist_ok=True)
        for k, h in enumerate(hallados[:6]):
            try:
                t = (float(h['desde']) + float(h['hasta'])) / 2
            except (TypeError, ValueError):
                continue
            ruta = os.path.join(base, 'revision', f'donde-{k + 1}.jpg')
            subprocess.run([FFMPEG, '-v', 'error', '-y', '-ss', f'{t:.2f}', '-i', video, '-frames:v', '1', '-vf', 'scale=360:-2', ruta], check=False)
            if os.path.isfile(ruta):
                h['cuadro'] = os.path.relpath(ruta, base)
    return {'buscado': consulta, 'hallados': hallados[:12], **({} if hallados else {'nota': 'No lo encuentro en la receta: mira revision/revisar-ritmo.jpg para ubicarlo por la imagen.'})}


# ---------------------------------------------------------------------------
# Escena viva: una imagen plana → fondo limpio en planos + el personaje recortado y animado
# ---------------------------------------------------------------------------

SIN_PERSONA = ('Edita esta imagen: déjala EXACTAMENTE igual (mismo encuadre, misma cámara, misma luz, mismos colores, mismo '
               'estilo y mismos objetos en el mismo sitio) pero SIN {quien}: el lugar vacío, con lo que había detrás '
               'completado de forma natural. No añadas nada nuevo ni muevas nada.')


def _generar_silencioso(prompt, referencias, espera=420):
    """Pide una imagen a Recorte (con la memoria de lo ya generado) y devuelve su ruta, o None si no se pudo."""
    import hashlib
    firma = []
    for ref in referencias:
        try:
            st = os.stat(ref)
            firma.append([ref, st.st_size, int(st.st_mtime)])
        except OSError:
            firma.append([ref])
    clave = hashlib.sha1(json.dumps(['imagen', prompt.strip(), False, firma], ensure_ascii=False).encode()).hexdigest()[:16]
    ruta_mem, memoria = _memoria(os.path.join('medios', '.generados.json'))
    previo = memoria.get(clave)
    if previo:
        p = previo.get('archivo')
        for x in (p, os.path.join(_trabajo(), p or '')):
            if p and os.path.isfile(x):
                return x
    try:
        r = pedir_a_recorte('medios', {'tipo': 'imagen', 'prompt': prompt, 'referencias': referencias}, espera, 'la imagen', imprimir=False)
    except SystemExit:
        return None
    memoria[clave] = {k: v for k, v in r.items() if k not in ('creditos',)}
    _guardar_memoria(ruta_mem, memoria)
    p = r.get('archivo')
    for x in (p, os.path.join(_trabajo(), p or '')):
        if p and os.path.isfile(x):
            return x
    return None


def escena(ruta, salida=None, planos=2, zoom=1.15, limpio=None, sin_flow=False, gesto=None):
    """Convierte una imagen plana en una escena viva, como en un documental hecho a mano:
    1. recorta al personaje principal (el modelo de fondos, ayudado por el esqueleto si es una persona),
    2. consigue el fondo limpio, SIN la persona: lo pide a Recorte (la misma imagen editada; no gasta créditos) o, si no
       se puede, rellena el hueco,
    3. parte ese fondo en planos por distancia,
    4. si es una persona, mira su esqueleto para la marioneta,
    y devuelve el trozo de receta listo: la foto de fondo con su cámara, los planos con su profundidad y el personaje como
    capa con su gesto, todo calzado como en la imagen original (para una foto con "encuadre" zoom `zoom`, centrada)."""
    import cv2
    im = abrir_foto(ruta)
    if max(im.size) > 2048:
        im.thumbnail((2048, 2048), Image.LANCZOS)
    w, h = im.size
    base = salida or os.path.splitext(ruta)[0]
    rgb = np.asarray(im, dtype=np.float32)
    alfa = mascara_modelo(im)
    # ¿Es una persona? Con el esqueleto: si lo hay, el recorte se queda con lo que está unido a ella.
    persona = False
    puntos = {}
    try:
        tmp = Image.fromarray(np.dstack([rgb, alfa * 255]).clip(0, 255).astype(np.uint8), 'RGBA')
        puntos = esqueleto(tmp)
        persona = sum(1 for n in ('hombro_i', 'hombro_d', 'cadera_i', 'cadera_d', 'nariz') if puntos.get(n, (0, 0, 0))[2] > 0.4) >= 3
    except SystemExit:
        persona = False
    if persona:
        xs = [p[0] for p in puntos.values() if p[2] > 0.3]
        ys = [p[1] for p in puntos.values() if p[2] > 0.3]
        caja = np.zeros((h, w), np.uint8)
        mx, my = (max(xs) - min(xs)) * 0.35 + w * 0.03, (max(ys) - min(ys)) * 0.15 + h * 0.03
        cv2.rectangle(caja, (int(min(xs) - mx), int(min(ys) - my * 2)), (int(max(xs) + mx), int(max(ys) + my)), 1, -1)
        n, etiquetas = cv2.connectedComponents((alfa > 0.5).astype(np.uint8))
        dentro = set(np.unique(etiquetas[(caja > 0) & (alfa > 0.5)])) - {0}
        alfa = alfa * np.isin(etiquetas, list(dentro)).astype(np.float32) if dentro else alfa
    if float((alfa > 0.5).mean()) < 0.01:
        raise SystemExit('No encontré a nadie ni nada destacado que separar en esta imagen.')
    recorte = guardar_recorte(rgb, alfa, f'{base}-personaje.png', {})
    ys_, xs_ = np.nonzero(alfa > 0.03)
    x0, x1, y0, y1 = xs_.min(), xs_.max() + 1, ys_.min(), ys_.max() + 1
    # El fondo limpio: lo pedido a Recorte, el que se dio o, si no, rellenando el hueco.
    metodo = 'dado'
    if not limpio and not sin_flow:
        quien = 'la persona' if persona else 'el sujeto principal'
        limpio = _generar_silencioso(SIN_PERSONA.format(quien=quien), [ruta])
        metodo = 'generado' if limpio else 'relleno'
    if limpio and os.path.isfile(limpio):
        plato = abrir_foto(limpio).resize((w, h), Image.LANCZOS)
    else:
        metodo = 'relleno'
        g = max(9, round(min(w, h) * 0.02)) | 1
        hueco = cv2.dilate((alfa > 0.1).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (g, g))).astype(np.float32)
        plato = Image.fromarray(rellenar(rgb.astype(np.uint8), hueco))
    ruta_plato = f'{base}-fondo.png'
    plato.save(ruta_plato)
    capas = []
    fondo = ruta_plato
    extra = 1.0
    if planos and planos >= 2:
        partes = separar(ruta_plato, planos, f'{base}-fondo')
        fondo = partes['fondo']
        extra = partes['ancho_capa']
        for p in partes['planos']:
            capas.append({'archivo': p['archivo'], 'x': 0.5, 'y': 0.5, 'ancho': round(zoom * extra, 3), 'entrada': 'ninguna',
                          'profundidad': p['profundidad']})
    # El personaje en su sitio: su centro y su ancho en la imagen, llevados al cuadro con el zoom de la foto.
    cx, cy = (x0 + x1) / 2 / w, (y0 + y1) / 2 / h
    pers = {'archivo': recorte['archivo'], 'x': round(0.5 + (cx - 0.5) * zoom, 3), 'y': round(0.5 + (cy - 0.5) * zoom, 3),
            'ancho': round((x1 - x0) / w * zoom, 3), 'entrada': 'ninguna', 'profundidad': 0.45 if capas else 0.3}
    libres = 0
    if persona:
        try:
            info = info_esqueleto(recorte['archivo'])
            libres = info['brazos_libres']
        except SystemExit:
            info = None
        # Por defecto, «peso» (el cuerpo se mece, los brazos quietos): vale para quien trabaja, mira o posa. «hablar» es para
        # quien cuenta algo a cámara; con lo que tiene en las manos, moverlas lo arrastra.
        pers['animar'] = gesto or 'peso'
    capas.append(pers)
    momento = {'tipo': 'foto', 'archivo': fondo, 'encuadre': {'zoom': zoom, 'cx': 0.5, 'cy': 0.5},
               'camara': {'zoom': round(zoom + 0.08, 3), 'cx': 0.5, 'cy': 0.5}}
    avisos = []
    if metodo == 'relleno':
        avisos.append('No pude pedir el fondo sin la persona: rellené el hueco (borroso). Muévelo poco o pon otra pieza delante; '
                      'si puedes, pídelo con kit.py imagen "…sin la persona…" --ref <imagen> y pásalo con --limpio.')
    if persona and not libres:
        avisos.append('Sus brazos van pegados o cruzados: la marioneta solo mueve cabeza, tronco y peso ("hablar", "asentir", '
                      '"ladear", "peso").')
    return {'fondo': fondo, 'personaje': recorte['archivo'], 'es_persona': persona, 'brazos_libres': libres, 'fondo_limpio': metodo,
            'momento': momento, 'capas': capas, **({'avisos': avisos} if avisos else {}),
            'uso': 'Pon "momento" en la receta (con su desde/hasta) y "capas" (con los mismos desde/hasta), en ese orden: '
                   'los planos y luego el personaje. Calza con la imagen original si la foto va con ese encuadre. Cámara: '
                   'movimientos cortos. Elige el gesto por lo que hace: "peso" (por defecto: trabaja, mira, posa), "hablar" '
                   '(cuenta algo a cámara), "asentir", "ladear", "senalar"/"saludar"/"explicar" (con los brazos libres), o una '
                   'secuencia de gestos.'}


# ---------------------------------------------------------------------------
# Componer por piezas: el personaje (recortado) dentro de un decorado vacío, de forma creíble
# ---------------------------------------------------------------------------

def igualar_color(persona, fondo_zona, fuerza=0.6):
    """Lleva el color y la luz del personaje (RGBA) hacia los del fondo que tendrá detrás (en Lab: media y contraste
    de cada canal), con `fuerza` de 0 a 1. Así no parece pegado de otra foto."""
    import cv2
    a = np.asarray(persona, dtype=np.uint8)
    alfa = a[..., 3] > 128
    if alfa.sum() < 50:
        return persona
    lab = cv2.cvtColor(a[..., :3], cv2.COLOR_RGB2LAB).astype(np.float32)
    ref = cv2.cvtColor(np.asarray(fondo_zona.convert('RGB'), dtype=np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32).reshape(-1, 3)
    m1, s1 = lab[alfa].mean(0), lab[alfa].std(0) + 1e-3
    m2, s2 = ref.mean(0), ref.std(0) + 1e-3
    # La luz (L) se acerca menos que el color: un personaje claro sobre un fondo oscuro sigue siendo claro, pero con su tono.
    peso = np.array([0.45, 1.0, 1.0], np.float32) * fuerza
    escala = 1 + (np.clip(s2 / s1, 0.6, 1.6) - 1) * peso
    nuevo = (lab - m1) * escala + m1 + (m2 - m1) * peso
    rgb = cv2.cvtColor(np.clip(nuevo, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB)
    return Image.fromarray(np.dstack([rgb, a[..., 3]]), 'RGBA')


def sombra_contacto(ancho_px, alto_px, fuerza=0.55):
    """Una sombra suave y alargada en el suelo, para que lo que se apoya no flote."""
    import cv2
    w, h = max(8, int(ancho_px)), max(4, int(alto_px))
    lienzo = np.zeros((h * 3, w * 2), np.float32)
    cv2.ellipse(lienzo, (w, int(h * 1.5)), (int(w * 0.45), int(h * 0.5)), 0, 0, 360, 1.0, -1)
    lienzo = cv2.GaussianBlur(lienzo, (0, 0), max(2.0, h * 0.35))
    a = (lienzo / max(1e-3, lienzo.max()) * 255 * fuerza).astype(np.uint8)
    return Image.fromarray(np.dstack([np.zeros_like(a), np.zeros_like(a), np.zeros_like(a), a]), 'RGBA')


def componer(fondo, persona, x=0.5, pies=0.9, alto=0.6, zoom=1.15, ancho_video=1080, alto_video=1920, igualar=0.6,
             sombra=True, planos=0, gesto=None, salida=None, piezas=False):
    """Pone un personaje recortado (PNG sin fondo, p. ej. de `kit.py imagen … --recorte`) dentro de un decorado vacío:
    de pie en el suelo (`pies`: a qué altura del cuadro van sus pies, 0 arriba a 1 abajo; más de 1 = cortado por abajo,
    un plano medio), con su tamaño (`alto`: lo que mide, en fracción del alto del cuadro), con el color y la luz del
    decorado y con una sombra en el suelo. Devuelve el «momento» (el decorado con su cámara) y las «capas» (la sombra y
    el personaje, con su profundidad y su gesto) listos para la receta."""
    base = salida or os.path.splitext(persona)[0]
    pers = Image.open(persona).convert('RGBA')
    bbox = pers.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
    if not bbox:
        raise SystemExit('El personaje no tiene nada visible (¿es un PNG sin fondo?).')
    pers = pers.crop(bbox)
    W, H = ancho_video, alto_video
    alto_px = alto * H
    ancho_px = alto_px * pers.width / pers.height
    ancho = ancho_px / W
    cy = pies - alto / 2
    # El trozo del decorado que tendrá detrás (como se verá con el encuadre de la foto), para igualar su color.
    deco = abrir_foto(fondo)
    esc = max(W / deco.width, H / deco.height) * zoom
    vw, vh = W / esc, H / esc
    ox, oy = (deco.width - vw) / 2, (deco.height - vh) / 2
    caja = (ox + (x - ancho / 2) * vw, oy + max(0.0, cy - alto / 2) * vh, ox + (x + ancho / 2) * vw, oy + min(1.0, pies) * vh)
    caja = tuple(int(v) for v in (max(0, caja[0]), max(0, caja[1]), min(deco.width, caja[2]), min(deco.height, caja[3])))
    if igualar and caja[2] - caja[0] > 4 and caja[3] - caja[1] > 4:
        pers = igualar_color(pers, deco.crop(caja), float(igualar))
    ruta_pers = f'{base}-compuesto.png'
    pers.save(ruta_pers)
    momento = {'tipo': 'foto', 'archivo': fondo, 'encuadre': {'zoom': zoom, 'cx': 0.5, 'cy': 0.5},
               'camara': {'zoom': round(zoom + 0.08, 3), 'cx': 0.5, 'cy': 0.5}}
    capas = []
    archivo_fondo = fondo
    if planos and planos >= 2:
        partes = separar(fondo, planos, os.path.splitext(fondo)[0] + '-deco')
        momento['archivo'] = archivo_fondo = partes['fondo']
        for p in partes['planos']:
            capas.append({'archivo': p['archivo'], 'x': 0.5, 'y': 0.5, 'ancho': round(zoom * partes['ancho_capa'], 3),
                          'entrada': 'ninguna', 'profundidad': p['profundidad']})
    prof = 0.45
    if sombra and pies <= 1.02:
        s = sombra_contacto(ancho_px * 1.1, max(6, ancho_px * 0.14))
        ruta_s = f'{base}-sombra.png'
        s.save(ruta_s)
        capas.append({'archivo': ruta_s, 'x': round(x, 3), 'y': round(pies - 0.004, 3), 'ancho': round(ancho * 2.2, 3),
                      'entrada': 'ninguna', 'profundidad': prof})
    capa = {'archivo': ruta_pers, 'x': round(x, 3), 'y': round(cy, 3), 'ancho': round(ancho, 3), 'entrada': 'ninguna',
            'profundidad': prof}
    if gesto:
        capa['animar'] = gesto
    if piezas or gesto in GESTOS_PIERNAS:
        capa['piezas'] = True
    capas.append(capa)
    return {'momento': momento, 'capas': capas, 'personaje': ruta_pers, 'fondo': archivo_fondo,
            'uso': 'Pon "momento" (con su desde/hasta) y las "capas" en ese orden (planos, sombra, personaje) con los mismos '
                   'desde/hasta. "pies" > 1 es un plano medio (cortado por abajo, sin sombra); "alto" más grande, más cerca.'}


# ---------------------------------------------------------------------------
# Medir este equipo: cuánto tardaría en renderizar un documental de 50 s
# ---------------------------------------------------------------------------

# Cuánto más pesado es un cuadro de un documental completo (escena 2.5D, marioneta, profundidad de campo, filtros) que el
# cuadro de prueba de `medir_equipo`. Calibrado con el video de SpaceX en un Xeon E3-1281 v3 (7 núcleos: 7,7 min).
PESO_DOCUMENTAL = 4.0


def medir_equipo():
    """Dibuja unos cuadros de prueba (1080×1920, con foto en movimiento, capas con profundidad, una capa animada y
    filtros) en un solo núcleo y calcula cuánto tardaría aquí un documental de 50 s con todos los núcleos que se usarían."""
    import cv2
    import tempfile
    import time
    cv2.setNumThreads(1)
    carpeta = tempfile.mkdtemp(prefix='kit-medir-')
    try:
        rng = np.random.default_rng(1)
        Image.fromarray((rng.random((1366, 768, 3)) * 255).astype(np.uint8)).save(os.path.join(carpeta, 'fondo.jpg'))
        capa = np.zeros((900, 500, 4), np.uint8)
        cv2.ellipse(capa, (250, 450), (200, 420), 0, 0, 360, (200, 150, 120, 255), -1)
        Image.fromarray(capa, 'RGBA').save(os.path.join(carpeta, 'capa.png'))
        receta = {'ancho': 1080, 'alto': 1920, 'fps': 30, 'duracion': 3, 'fundido_final': 0,
                  'momentos': [{'tipo': 'foto', 'archivo': 'fondo.jpg', 'desde': 0, 'hasta': 3, 'encuadre': {'zoom': 1.2},
                                'camara': {'zoom': 1.3, 'cx': 0.55}, 'campo': 0.4, 'foco': 0.5}],
                  'capas': [{'archivo': 'capa.png', 'desde': 0, 'hasta': 3, 'x': 0.5, 'y': 0.6, 'ancho': 1.3, 'entrada': 'ninguna', 'profundidad': 0.3},
                            {'archivo': 'capa.png', 'desde': 0, 'hasta': 3, 'x': 0.4, 'y': 0.6, 'ancho': 0.5, 'entrada': 'ninguna',
                             'profundidad': 0.6, 'animar': 'respirar'}],
                  'filtros': {'grano': 0.3, 'polvo': 0.2, 'vineta': 0.5}}
        ruta = os.path.join(carpeta, 'receta.json')
        with open(ruta, 'w', encoding='utf-8') as f:
            json.dump(receta, f)
        _r, L, momentos, dur = cargar(ruta)
        cuadro(L, momentos, 0.5, dur, 0)
        a = time.time()
        for k in range(6):
            cuadro(L, momentos, 1 + k / 10, dur, 0)
        por_cuadro = (time.time() - a) / 6
    finally:
        shutil.rmtree(carpeta, ignore_errors=True)
    hilos = hilos_render()
    codif = codificador_video()
    minutos = 1470 * por_cuadro * PESO_DOCUMENTAL / max(1, hilos) / 60
    try:
        import onnxruntime as ort
        modelos_gpu = any(p in ort.get_available_providers() for p in ('DmlExecutionProvider', 'CUDAExecutionProvider'))
    except Exception:
        modelos_gpu = False
    return {'por_cuadro': round(por_cuadro, 3), 'hilos': hilos, 'codificador': codif, 'modelos_gpu': modelos_gpu,
            'minutos_documental': round(minutos, 1), 'memoria_libre_gb': round(_memoria_libre_gb() or 0, 1)}


# ---------------------------------------------------------------------------
# Para los videos hechos con código (las plantillas 3D): las palabras con su tiempo, el ritmo de la voz,
# la mezcla del sonido y la biblioteca de modelos 3D
# ---------------------------------------------------------------------------

def _sin_tildes(p):
    import unicodedata
    p = unicodedata.normalize('NFD', str(p).lower())
    return re.sub(r'[^a-z0-9]+', '', ''.join(ch for ch in p if unicodedata.category(ch) != 'Mn'))


def leer_palabras(ruta):
    """Las palabras con su tiempo, de la transcripción de Recorte (vistazo/narracion-NN.json), de una lista
    [{"w", "s", "e"}] o de lo que deja `kit.py palabras` ({"palabras": [{"p", "desde", "hasta"}]})."""
    with open(ruta, encoding='utf-8-sig') as f:
        d = json.load(f)
    if isinstance(d, dict) and 'segments' in d:
        return [{'p': w['text'].strip(), 'desde': float(w['start']), 'hasta': float(w['end'])}
                for s in d['segments'] for w in s.get('words') or [] if str(w.get('text', '')).strip()]
    lista = d.get('palabras', []) if isinstance(d, dict) else d
    salida = []
    for w in lista:
        p = w.get('p') or w.get('w') or w.get('text') or w.get('word')
        a = w.get('desde', w.get('s', w.get('start')))
        b = w.get('hasta', w.get('e', w.get('end')))
        if p and a is not None and b is not None:
            salida.append({'p': str(p).strip(), 'desde': float(a), 'hasta': float(b)})
    return salida


def _frases(lista, pausa=0.55, largo=14):
    """Agrupa las palabras en frases: corta en el punto, en una pausa larga o, si la frase ya es larga, en la coma."""
    frases, ini = [], 0
    for i, w in enumerate(lista):
        fin = i == len(lista) - 1
        hueco = 0 if fin else lista[i + 1]['desde'] - w['hasta']
        n = i - ini + 1
        if fin or re.search(r'[.?!…:;]["»”)]*$', w['p']) or hueco > pausa or (n >= largo and w['p'].endswith(',')):
            trozo = lista[ini:i + 1]
            frases.append({'texto': ' '.join(x['p'] for x in trozo), 'desde': trozo[0]['desde'],
                           'hasta': trozo[-1]['hasta'], 'palabras': [ini, i]})
            ini = i + 1
    return frases


def palabras(ruta, guion=None, desde=0.0, salida=None, pausa=0.55):
    """Cada palabra con su segundo, lista para animar texto palabra por palabra al ritmo de la voz.

    Con `guion` (el texto bien escrito, en un .txt/.md o entre comillas) se quedan SUS palabras, con su ortografía y
    sus signos, y los tiempos de lo que se oye: la transcripción se equivoca en nombres y marcas, el guion no. Las
    palabras del guion que no se oyen toman el hueco entre sus vecinas. `desde`: lo que se recortó del principio.
    """
    import difflib
    oidas = leer_palabras(ruta)
    if not oidas:
        raise SystemExit(f'No hay palabras con tiempo en {ruta}.')
    coinciden = len(oidas)
    if guion:
        texto = open(guion, encoding='utf-8-sig').read() if os.path.isfile(guion) else guion
        texto = '\n'.join(l for l in texto.splitlines() if not l.lstrip().startswith('#'))
        escritas = texto.split()
        a = [_sin_tildes(w['p']) for w in oidas]
        b = [_sin_tildes(w) for w in escritas]
        tiempos = [None] * len(escritas)
        # Alineación palabra a palabra (como la de dos secuencias de ADN): una palabra oída y una escrita se emparejan
        # si se parecen («odontohaus» ~ «OdontoHouse»); las que sobran del guion quedan sin pareja.
        n, m = len(a), len(b)
        hueco_ = -0.5
        cache = {}

        def parecido(x, y):
            if x == y:
                return 2.0
            k = (x, y)
            if k not in cache:
                cache[k] = 2.4 * difflib.SequenceMatcher(None, x, y).ratio() - 1.2
            return cache[k]

        puntos = [[0.0] * (m + 1) for _ in range(n + 1)]
        for i in range(1, n + 1):
            puntos[i][0] = i * hueco_
        for j in range(1, m + 1):
            puntos[0][j] = j * hueco_
        for i in range(1, n + 1):
            fila_, previa = puntos[i], puntos[i - 1]
            for j in range(1, m + 1):
                fila_[j] = max(previa[j - 1] + parecido(a[i - 1], b[j - 1]), previa[j] + hueco_, fila_[j - 1] + hueco_)
        i, j, iguales = n, m, 0
        while i > 0 and j > 0:
            if puntos[i][j] == puntos[i - 1][j - 1] + parecido(a[i - 1], b[j - 1]):
                tiempos[j - 1] = (oidas[i - 1]['desde'], oidas[i - 1]['hasta'])
                iguales += a[i - 1] == b[j - 1]
                i, j = i - 1, j - 1
            elif puntos[i][j] == puntos[i - 1][j] + hueco_:
                i -= 1
            else:
                j -= 1
        # Un trozo largo del guion que no se oye (una nota, un título, una frase que no grabó) no va al video.
        fuera, no_se_oyen, j = set(), [], 0
        while j < m:
            if tiempos[j] is None:
                k = j
                while k < m and tiempos[k] is None:
                    k += 1
                if k - j > 3:
                    fuera.update(range(j, k))
                    no_se_oyen.append(' '.join(escritas[j:k]))
                j = k
            else:
                j += 1
        escritas = [w for j, w in enumerate(escritas) if j not in fuera]
        tiempos = [t for j, t in enumerate(tiempos) if j not in fuera]
        n = len(escritas)
        for j in range(n):
            if tiempos[j] is not None:
                continue
            k = j
            while k < n and tiempos[k] is None:
                k += 1
            t0 = tiempos[j - 1][1] if j > 0 else (tiempos[k][0] if k < n else 0.0)
            t1 = tiempos[k][0] if k < n else t0 + 0.3 * (k - j)
            paso = max(0.0, t1 - t0) / (k - j)
            for m in range(j, k):
                tiempos[m] = (t0 + paso * (m - j), t0 + paso * (m - j + 1))
        lista = [{'p': w, 'desde': t[0], 'hasta': t[1]} for w, t in zip(escritas, tiempos)]
        coinciden = iguales
    else:
        lista = oidas
    for w in lista:
        w['desde'] = round(max(0.0, w['desde'] - desde), 3)
        w['hasta'] = round(max(w['desde'], w['hasta'] - desde), 3)
    frases = _frases(lista, pausa)
    if salida:
        os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
        with open(salida, 'w', encoding='utf-8') as f:
            json.dump({'palabras': lista, 'frases': frases}, f, ensure_ascii=False, indent=1)
    return {'salida': salida, 'palabras': len(lista), 'frases': len(frases),
            **({'del_guion_que_se_oyen': f'{coinciden} de {len(lista)}'} if guion else {}),
            **({'del_guion_no_se_oye': [t[:120] for t in no_se_oyen]} if guion and no_se_oyen else {}),
            'primeras': [f'[{f["desde"]:.2f}–{f["hasta"]:.2f}] {f["texto"]}' for f in frases[:4]],
            'uso': 'Cada palabra aparece en su "desde"; cada frase es un momento de la animación (su texto arriba, '
                   'con la palabra clave resaltada). Léelo desde la plantilla, no copies los tiempos a mano.'}


def _silencios(audio, umbral_db=-35, minimo=0.2):
    r = subprocess.run([FFMPEG, '-hide_banner', '-i', audio, '-af', f'silencedetect=n={umbral_db}dB:d={minimo}', '-f', 'null', '-'],
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    inicios = [float(x) for x in re.findall(r'silence_start: (-?[\d.]+)', r.stderr)]
    finales = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', r.stderr)]
    return list(zip(inicios, finales + [None] * (len(inicios) - len(finales))))


def ritmo(audio, ruta_palabras=None, pausa_max=0.35, velocidad='auto', objetivo=2.6, salida=None, salida_palabras=None):
    """La voz grabada con un ritmo natural de video: acorta las pausas largas (sin tocar las palabras) y, si habla
    lento, la acelera un poco sin cambiar el tono (como mucho ×1,15). Con las palabras, devuelve sus tiempos nuevos."""
    info = probar(audio)
    total = info['duracion']
    if total <= 0:
        raise SystemExit(f'No puedo leer el audio {audio}.')
    lista = leer_palabras(ruta_palabras) if ruta_palabras else []
    # Los tramos con voz: de las palabras si las hay (más fino), si no, de los silencios.
    # Tras un punto se respira más que tras una coma: esa pausa queda en medio segundo.
    pausa_frase = max(pausa_max, 0.5)
    if lista:
        habla = []  # [desde, hasta, ¿acaba una frase?]
        for w in sorted(lista, key=lambda x: x['desde']):
            permitida = pausa_frase if habla and habla[-1][2] else pausa_max
            fin = bool(re.search(r'[.?!…]["»”)]*$', w['p']))
            if habla and w['desde'] - habla[-1][1] <= permitida:
                habla[-1][1] = max(habla[-1][1], w['hasta'])
                habla[-1][2] = fin
            else:
                habla.append([w['desde'], w['hasta'], fin])
    else:
        habla, t = [], 0.0
        for a, b in _silencios(audio, minimo=pausa_max):
            if a > t:
                habla.append([t, a, False])
            t = b if b is not None else total
        if t < total:
            habla.append([t, total, False])
    if not habla:
        raise SystemExit('No oigo voz en ese audio.')
    # Lo que se conserva: cada tramo de voz con aire a cada lado (la pausa larga queda en su medida).
    tramos = []
    for i, (a, b, _) in enumerate(habla):
        antes = 0.15 if i == 0 else (pausa_frase if habla[i - 1][2] else pausa_max) / 2
        despues = 0.35 if i == len(habla) - 1 else (pausa_frase if habla[i][2] else pausa_max) / 2
        a = max(0.0, a - antes)
        b = min(total, b + despues)
        if tramos and a <= tramos[-1][1]:
            tramos[-1][1] = max(tramos[-1][1], b)
        else:
            tramos.append([a, b])
    dura_habla = sum(b - a for a, b, _ in habla)
    por_seg = len(lista) / dura_habla if lista and dura_habla > 0 else None
    if velocidad == 'auto':
        # Solo se acelera una voz de verdad lenta, y poco: acelerada se oye apurada y falsa. Nunca se frena sola.
        tempo = min(1.12, objetivo / por_seg) if por_seg and por_seg < objetivo - 0.3 else 1.0
    else:
        tempo = min(1.5, max(0.8, float(velocidad)))
    salida = salida or os.path.splitext(audio)[0] + '-ritmo.wav'
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    partes = [f'[0:a]asplit={len(tramos)}' + ''.join(f'[e{i}]' for i in range(len(tramos)))] if len(tramos) > 1 else []
    for i, (a, b) in enumerate(tramos):
        fuente_ = f'[e{i}]' if len(tramos) > 1 else '[0:a]'
        # Fundidos de 8 ms en cada unión: sin chasquidos.
        partes.append(f'{fuente_}atrim={a:.4f}:{b:.4f},asetpts=PTS-STARTPTS,afade=t=in:d=0.008,'
                      f'afade=t=out:st={max(0, b - a - 0.008):.4f}:d=0.008[t{i}]')
    partes.append(''.join(f'[t{i}]' for i in range(len(tramos))) + f'concat=n={len(tramos)}:v=0:a=1'
                  + (f',atempo={tempo:.4f}' if abs(tempo - 1) > 0.005 else '') + '[a]')
    guion_filtro = os.path.splitext(salida)[0] + '.filtro.txt'
    with open(guion_filtro, 'w', encoding='utf-8') as f:
        f.write(';\n'.join(partes))
    # FFmpeg 7+ lee el filtro de un archivo con `-/filter_complex`; los anteriores, con `-filter_complex_script`.
    for opcion in ('-/filter_complex', '-filter_complex_script'):
        r = subprocess.run([FFMPEG, '-y', '-v', 'error', '-i', audio, opcion, guion_filtro, '-map', '[a]',
                            '-ar', '48000', salida], capture_output=True, text=True, encoding='utf-8', errors='replace')
        if r.returncode == 0 or 'nrecognized option' not in r.stderr:
            break
    os.remove(guion_filtro)
    if r.returncode != 0:
        raise SystemExit(f'FFmpeg no pudo ajustar la voz: {r.stderr[-600:]}')

    def nuevo(t):
        acumulado = 0.0
        for a, b in tramos:
            if t < a:
                return acumulado / tempo
            if t <= b:
                return (acumulado + t - a) / tempo
            acumulado += b - a
        return acumulado / tempo

    res = {'salida': salida, 'antes': round(total, 2), 'despues': round(probar(salida)['duracion'], 2),
           'pausas_acortadas': len(habla) - 1,
           'tempo': round(tempo, 3)}
    if por_seg:
        res['palabras_por_segundo'] = f'{por_seg:.2f} → {por_seg * tempo:.2f}'
    if lista:
        for w in lista:
            w['desde'], w['hasta'] = round(nuevo(w['desde']), 3), round(nuevo(w['hasta']), 3)
        salida_palabras = salida_palabras or os.path.splitext(salida)[0] + '-palabras.json'
        with open(salida_palabras, 'w', encoding='utf-8') as f:
            json.dump({'palabras': lista, 'frases': _frases(lista)}, f, ensure_ascii=False, indent=1)
        res['palabras'] = salida_palabras
    res['uso'] = ('Esta es la voz del video y estos sus tiempos. Si pasaste un guion a `palabras`, vuelve a correrlo con '
                  'las palabras nuevas para tener la ortografía del guion con los tiempos de esta voz.')
    return res


def mezclar(ruta_mezcla):
    """Pone el sonido a un video hecho con código (HyperFrames, Three.js…): la voz, la música que baja sola cuando
    hay voz y los efectos de sonido de Recorte, cada uno en su segundo. La imagen no se vuelve a codificar.

    mezcla.json: {"video": "salida/render.mp4", "salida": "salida/final.mp4",
                  "voz": {"archivo": "voz/voz-ritmo.wav", "en": 0},
                  "musica": {"archivo": "medios/x.mp3", "volumen": 0.18},
                  "sonidos": [{"sonido": "pop", "en": 1.2, "volumen": 0.5}],
                  "audio_del_video": false}
    """
    with open(ruta_mezcla, encoding='utf-8-sig') as f:
        m = json.load(f)
    base = os.path.dirname(os.path.abspath(ruta_mezcla))
    ruta = lambda p: p if os.path.isabs(p) else os.path.join(base, p)
    video = ruta(m['video'])
    info = probar(video)
    dur = info['duracion']
    if dur <= 0:
        raise SystemExit(f'No puedo leer el video {m["video"]}.')
    salida = ruta(m.get('salida', 'salida/final.mp4'))
    if os.path.abspath(salida) == os.path.abspath(video):
        raise SystemExit('La salida tiene que ser otro archivo que el video.')
    os.makedirs(os.path.dirname(salida), exist_ok=True)
    entradas, partes, pistas = ['-i', video], [], []
    voz = m.get('voz')
    musica_ = m.get('musica')
    if voz:
        entradas += ['-i', ruta(voz['archivo'])]
        n = sum(1 for x in entradas if x == '-i') - 1
        partes.append(f'[{n}:a]aresample=48000,aformat=channel_layouts=stereo,volume={float(voz.get("volumen", 1))},'
                      f'adelay={int(float(voz.get("en", 0)) * 1000)}:all=1' + (',asplit=2[voz][vozsc]' if musica_ else '[voz]'))
        pistas.append('[voz]')
    if musica_:
        entradas += ['-stream_loop', '-1', '-i', ruta(musica_['archivo'])]
        n = sum(1 for x in entradas if x == '-i') - 1
        en = float(musica_.get('en', 0))
        fundido = float(musica_.get('fundido', 1.5))
        largo = max(0.1, dur - en)
        partes.append(f'[{n}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{largo:.3f},asetpts=PTS-STARTPTS,'
                      f'volume={float(musica_.get("volumen", 0.18 if voz else 0.8))},'
                      f'afade=t=out:st={max(0, largo - fundido):.3f}:d={fundido},adelay={int(en * 1000)}:all=1[mus0]')
        if voz:
            # La música se agacha cuando habla la voz y vuelve en las pausas.
            partes.append('[mus0][vozsc]sidechaincompress=threshold=0.04:ratio=5:attack=30:release=450[mus]')
        else:
            partes.append('[mus0]anull[mus]')
        pistas.append('[mus]')
    for i, s in enumerate(m.get('sonidos') or []):
        archivo = sonido_incluido(s['sonido']) if s.get('sonido') else ruta(s.get('archivo', ''))
        if not os.path.isfile(archivo):
            raise SystemExit(f'Sonido {i + 1}: no encuentro «{s.get("sonido") or s.get("archivo")}» (mira `kit.py sonidos`).')
        entradas += ['-i', archivo]
        n = sum(1 for x in entradas if x == '-i') - 1
        partes.append(f'[{n}:a]aresample=48000,aformat=channel_layouts=stereo,volume={float(s.get("volumen", 0.5))},'
                      f'adelay={int(float(s.get("en", 0)) * 1000)}:all=1[s{i}]')
        pistas.append(f'[s{i}]')
    original = None
    if m.get('audio_del_video') and info['audio']:
        # Conservar también el audio directo, separado del resto, en la misma pasada.
        original = os.path.join(base, 'audio-original-' + os.urandom(8).hex() + '.flac')
        partes.append('[0:a]aresample=48000,aformat=channel_layouts=stereo[orig]')
        pistas.append('[orig]')
    if not pistas:
        raise SystemExit('La mezcla no tiene voz, música ni sonidos.')
    partes.append(''.join(pistas) + f'amix=inputs={len(pistas)}:normalize=0:dropout_transition=0,'
                  'alimiter=limit=0.95:level=false,apad[a]')
    r = subprocess.run([FFMPEG, '-y', '-v', 'error', *entradas, '-filter_complex', ';'.join(partes), '-map', '0:v', '-map', '[a]',
                        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', f'{dur:.3f}', '-movflags', '+faststart', salida,
                        *(['-map', '0:a:0', '-c:a', 'flac', '-compression_level', '1', original] if original else [])],
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode != 0:
        raise SystemExit(f'FFmpeg no pudo mezclar: {r.stderr[-800:]}')

    # El editor toma la imagen ya renderizada sin sonido y reconstruye las piezas originales.
    def pieza(x, volumen):
        copia = dict(x, volumen=float(x.get('volumen', volumen)))
        if x.get('archivo'):
            copia['archivo'] = os.path.abspath(ruta(x['archivo']))
        return copia

    estado = os.stat(salida)
    receta = {'mezclaEditor': 1, 'tamano': estado.st_size, 'fechaMs': estado.st_mtime_ns // 1000000,
              'momentos': [{'tipo': 'mezcla', 'desde': 0}],
              'voz': [pieza(voz, 1)] if voz else [],
              'sonidos': [pieza(x, 0.5) for x in m.get('sonidos') or []]}
    if original:
        receta['sonidos'].append({'archivo': original, 'en': 0, 'volumen': 1})
    if musica_:
        receta['musica'] = pieza(musica_, 0.18 if voz else 0.8)
    marca = os.path.join(os.path.dirname(salida), '.' + os.path.basename(salida) + '.mezcla.json')
    with open(marca, 'w', encoding='utf-8') as f:
        json.dump(receta, f, ensure_ascii=False)
    return {'salida': os.path.relpath(salida, base), 'duracion': round(probar(salida)['duracion'], 2),
            'pistas': len(pistas), 'sonidos': len(m.get('sonidos') or [])}


def carpeta_modelos_3d():
    """La biblioteca de modelos 3D que Recorte dejó en la carpeta de trabajo (los de videos anteriores)."""
    aqui = os.path.dirname(os.path.abspath(__file__))
    try:
        with open(os.path.join(aqui, 'biblioteca.json'), encoding='utf-8') as f:
            ruta = json.load(f).get('modelos')
        if ruta and os.path.isdir(ruta):
            return ruta
    except (OSError, ValueError):
        pass
    for r in (os.path.join(os.path.dirname(aqui), 'modelos-3d'), os.path.join(aqui, 'modelos-3d')):
        if os.path.isdir(r):
            return r
    return None


def modelos(buscar=None):
    """Los modelos 3D guardados de videos anteriores: antes de modelar algo, mira si ya está."""
    base = carpeta_modelos_3d()
    lista = []
    for n in sorted(os.listdir(base)) if base else []:
        ficha = os.path.join(base, n, 'ficha.json')
        if not os.path.isfile(ficha) or not os.path.isfile(os.path.join(base, n, 'modelo.js')):
            continue
        try:
            with open(ficha, encoding='utf-8-sig') as f:
                d = json.load(f)
        except (OSError, ValueError):
            continue
        item = {'id': n, 'nombre': d.get('nombre', n), 'que_es': d.get('descripcion', ''), 'etiquetas': d.get('etiquetas', []),
                'opciones': d.get('opciones', {}), 'estados': d.get('estados', []),
                'archivo': os.path.relpath(os.path.join(base, n, 'modelo.js'), os.getcwd())}
        vista = os.path.join(base, n, 'vista.jpg')
        if os.path.isfile(vista):
            item['vista'] = os.path.relpath(vista, os.getcwd())
        lista.append(item)
    if buscar:
        q = _sin_tildes(buscar)
        lista = [x for x in lista if q in _sin_tildes(' '.join([x['id'], x['nombre'], x['que_es'], *map(str, x['etiquetas'])]))]
    return {'modelos': lista,
            'uso': 'Copia el modelo.js a tu composición e impórtalo: `crear(THREE, opciones)` devuelve el grupo y '
                   '`animar(grupo, t, estado)` lo mueve. Si lo mejoras o haces uno nuevo, déjalo en modelos-3d/<id>/ con su '
                   'ficha.json y una vista.jpg: Recorte lo guarda para los siguientes videos (lee modelos-3d/LEEME.md).'}


# ---------------------------------------------------------------------------
# La biblioteca de música libre que trae Recorte (CC0: se puede usar en cualquier video, sin dar crédito)
# ---------------------------------------------------------------------------

ANIMOS_MUSICA = ('tensa', 'epica', 'emotiva', 'alegre', 'calma', 'misterio')


def carpeta_musica():
    """Dónde está la biblioteca: la que dejó Recorte apuntada en kit/biblioteca.json, o junto al kit (pruebas)."""
    aqui = os.path.dirname(os.path.abspath(__file__))
    try:
        with open(os.path.join(aqui, 'biblioteca.json'), encoding='utf-8') as f:
            ruta = json.load(f).get('musica')
        if ruta and os.path.isfile(os.path.join(ruta, 'catalogo.json')):
            return ruta
    except (OSError, ValueError):
        pass
    for r in (os.path.join(aqui, 'musica'), os.path.join(os.path.dirname(aqui), 'musica')):
        if os.path.isfile(os.path.join(r, 'catalogo.json')):
            return r
    return None


def musica(animo=None, duracion=None, usar=None):
    """Sin `usar`: la lista de pistas (filtradas por ánimo), con su estilo, ritmo, energía y duración. Con `usar` (el
    nombre del archivo): la copia a medios/ y devuelve su ruta para la receta ("musica": {"archivo": …})."""
    base = carpeta_musica()
    if not base:
        raise SystemExit('No encuentro la biblioteca de música de Recorte. Sigue sin música o con la que traiga el usuario.')
    with open(os.path.join(base, 'catalogo.json'), encoding='utf-8') as f:
        catalogo = json.load(f)
    if usar:
        elegida = next((c for c in catalogo if c['archivo'] == usar or c['archivo'].rsplit('.', 1)[0] == usar), None)
        if not elegida:
            raise SystemExit(f'No hay una pista «{usar}» en la biblioteca: mira la lista con `kit.py musica`.')
        destino = os.path.join(_trabajo(), 'medios', 'musica-' + elegida['archivo'])
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        shutil.copyfile(os.path.join(base, elegida['archivo']), destino)
        return {'archivo': os.path.relpath(destino, _trabajo()).replace(os.sep, '/'), 'duracion': elegida['duracion'],
                'titulo': elegida['titulo'], 'licencia': elegida['licencia'],
                'nota': 'Si el video dura más que la pista, ponla dos veces seguidas o elige otra más larga.'}
    lista = [c for c in catalogo if not animo or c['animo'] == animo]
    if duracion:
        # Primero las que alcanzan para todo el video.
        lista.sort(key=lambda c: c['duracion'] < float(duracion))
    return {'animos': list(ANIMOS_MUSICA), 'pistas': [{k: c[k] for k in ('archivo', 'animo', 'titulo', 'estilo', 'duracion')
                                                          if k in c} for c in lista],
            'uso': 'Elige por el ánimo de la historia y su estilo (clásica para documentales y relatos; lofi de '
                   'fondo tranquilo para hablar encima; moderna para '
                   'promociones, tecnología o redes); `kit.py musica --usar <archivo>` la deja en medios/.'}


def grafico(diseno, salida, ancho_video=1080):
    """Un gráfico editable (tarjeta, rótulo con su caja, botón) dibujado por Recorte a un PNG con transparencia, para
    ponerlo en "capas" con su diseño ("grafico"): así en el editor sus textos se pueden cambiar. `diseno` es un .json o el
    JSON mismo. Recorte lo dibuja con Chromium (el mismo motor que su editor), así que se ve igual en los dos."""
    import urllib.request
    import urllib.error
    datos = _R.get('grafico') or {}
    if not datos.get('url') or not datos.get('token'):
        raise SystemExit('Recorte no está abierto (o es una versión sin gráficos): no puedo dibujar el gráfico.')
    texto = diseno
    if os.path.isfile(diseno):
        with open(diseno, encoding='utf-8-sig') as f:
            texto = f.read()
    try:
        g = json.loads(texto)
    except ValueError as e:
        raise SystemExit(f'El diseño no es un JSON válido: {e}')
    if isinstance(g, dict) and isinstance(g.get('grafico'), dict):
        g = g['grafico']
    destino = os.path.abspath(salida)
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    cuerpo = json.dumps({'grafico': g, 'salida': destino, 'base': os.path.abspath(os.getcwd()), 'ancho_video': ancho_video}).encode('utf-8')
    pedido = urllib.request.Request(datos['url'], data=cuerpo, method='POST', headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + datos['token']})
    try:
        with urllib.request.urlopen(pedido, timeout=60) as r:
            res = json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        try:
            motivo = json.loads(e.read().decode('utf-8')).get('error')
        except Exception:
            motivo = str(e)
        raise SystemExit(f'No pude dibujar el gráfico: {motivo}')
    except urllib.error.URLError:
        raise SystemExit('Recorte no responde (¿se cerró?): no puedo dibujar el gráfico.')
    rel = os.path.relpath(destino, os.getcwd()).replace(os.sep, '/')
    # Con cristales que desenfocan lo de detrás, sus zonas van en la capa ("cristal"): el kit desenfoca ahí al armar.
    cristal = {'cristal': res['zonas']} if res.get('zonas') else {}
    hecho = {'archivo': rel, 'ancho_px': res.get('ancho'), 'alto_px': res.get('alto'), 'ancho': res.get('ancho_capa'),
             'capa': {'archivo': rel, 'grafico': res.get('grafico'), 'ancho': res.get('ancho_capa'), **cristal}}
    # Animado por partes (capas con "entrada"/"retraso"): una capa por parte, todas en el mismo sitio.
    partes = res.get('partes') or []
    if partes:
        hecho['capas'] = [{'archivo': os.path.relpath(p['salida'], os.getcwd()).replace(os.sep, '/'), 'grafico': p.get('grafico'),
                           'ancho': res.get('ancho_capa'), 'entrada': p.get('entrada') or 'pop',
                           **({'retraso': p['retraso']} if p.get('retraso') else {}),
                           **({'cristal': p['zonas']} if p.get('zonas') else {})} for p in partes]
        hecho['nota'] = ('Animado por partes: pon TODAS las de "capas" en "capas" de la receta (en vez de "capa"), con el mismo '
                         '"desde", "hasta", "x" e "y". Cada una entra con su "entrada", "retraso" segundos después del "desde".')
    return hecho


def _pedir_estilos(cuerpo):
    """Un pedido a la biblioteca de estilos de gráfico de Obsicut (la de «Mis estilos» del editor)."""
    import urllib.request
    import urllib.error
    datos = _R.get('estilos') or {}
    if not datos.get('url') or not datos.get('token'):
        raise SystemExit('Este Obsicut no trae la biblioteca de estilos (o no está abierto): compón el gráfico con capas.')
    pedido = urllib.request.Request(datos['url'], data=json.dumps(cuerpo).encode('utf-8'), method='POST',
                                    headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + datos['token']})
    try:
        with urllib.request.urlopen(pedido, timeout=60) as r:
            return json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        try:
            motivo = json.loads(e.read().decode('utf-8')).get('error')
        except Exception:
            motivo = str(e)
        raise SystemExit(f'Estilos: {motivo}')
    except urllib.error.URLError:
        raise SystemExit('Obsicut no responde (¿se cerró?): no puedo usar la biblioteca de estilos.')


def blender(guion=None, nombre=None, tipo=None, descripcion=None, guardar=False, reemplazar=False, continuar=False,
            importa=None, threejs=None, video=False, previa=False, formato=None):
    """Crea algo en 3D con el Blender del equipo, a través de Obsicut (solo si el usuario lo permitió). Sin nada, la guía."""

    def leer(ruta):
        with open(ruta, encoding='utf-8-sig') as f:
            return f.read()
    return _pedir_3d('blender', {'codigo': leer(guion) if guion else '', 'nombre': nombre, 'tipo': tipo, 'descripcion': descripcion,
              'guardar': guardar, 'reemplazar': reemplazar, 'continuar': continuar, 'importa': importa,
              'threejs': leer(threejs) if threejs else None, 'hacer': 'video' if video else 'previa' if previa else 'modelo', 'formato': formato})


def _pedir_3d(que, cuerpo):
    """Le pide algo a Obsicut (blender o crear3d) y cuenta cómo quedó."""
    import urllib.request
    import urllib.error
    datos = _R.get(que) or {}
    titulo = {'blender': 'Blender', 'crear3d': 'Crear en 3D'}[que]
    if not datos.get('url') or not datos.get('token'):
        raise SystemExit(f'{titulo}: este Obsicut no lo trae para el kit (o no está abierto).')
    cuerpo = {'base': _trabajo(), **{k: v for k, v in cuerpo.items() if v is not None}}
    pedido = urllib.request.Request(datos['url'], data=json.dumps(cuerpo).encode('utf-8'), method='POST',
                                    headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + datos['token']})
    fin = None
    try:
        with urllib.request.urlopen(pedido, timeout=3600) as r:
            for linea in r:
                d = json.loads(linea.decode('utf-8'))
                if 'fin' in d:
                    fin = d['fin']
                elif d.get('texto'):
                    print(f"{que}: {round(d['progreso'] * 100)} % · {d['texto']}", file=sys.stderr, flush=True)
    except urllib.error.HTTPError as e:
        try:
            motivo = json.loads(e.read().decode('utf-8')).get('error')
        except Exception:
            motivo = str(e)
        raise SystemExit(f'{titulo}: {motivo}')
    except (urllib.error.URLError, OSError, ValueError):
        raise SystemExit(f'{titulo}: Obsicut no responde (¿se cerró?).')
    if not fin or not fin.get('ok'):
        raise SystemExit(f"{titulo}: {(fin or {}).get('error') or 'se cortó a medias'}")
    partes = [fin['texto']]
    for clave, que in (('hoja', 'Míralo antes de seguir'), ('video', 'El video')):
        if fin.get(clave):
            partes.append(f"{que}: {os.path.relpath(fin[clave], _trabajo()).replace(os.sep, '/')}")
    return '\n'.join(partes)


def crear3d(guion=None, **pedido):
    """Crea en 3D con Three.js (un modelo o un video), a través de Obsicut. Sin nada, la guía."""
    if guion:
        with open(guion, encoding='utf-8-sig') as f:
            pedido['codigo'] = f.read()
        pedido['nombre'] = pedido.get('nombre') or os.path.splitext(os.path.basename(guion))[0]
    return _pedir_3d('crear3d', pedido)


def _colores(marca):
    return [c.strip() for c in (marca or '').split(',') if re.match(r'^#[0-9a-fA-F]{6}$', c.strip())][:2]


def estilos(poner=None, guardar=None, textos=None, marca=None, logo=None, nombre=None, para=None, salida=None, ancho_video=1080):
    """La biblioteca de estilos de gráfico del usuario. Sin nada: la lista (nombre, para qué sirve, sus textos). Con
    `poner`: ese estilo con estos textos, los colores de esta marca y este logo, dibujado como `kit.py grafico` (devuelve
    la capa lista para la receta, con su altura y su entrada). Con `guardar`: un diseño que salió bien queda en la
    biblioteca (el usuario lo ve en «Mis estilos» y lo usa en cualquier proyecto)."""
    if guardar:
        texto = guardar
        if os.path.isfile(guardar):
            with open(guardar, encoding='utf-8-sig') as f:
                texto = f.read()
        try:
            g = json.loads(texto)
        except ValueError as e:
            raise SystemExit(f'El diseño no es un JSON válido: {e}')
        if isinstance(g, dict) and isinstance(g.get('grafico'), dict):
            g = g['grafico']
        if not nombre:
            raise SystemExit('Dale un nombre al estilo (--nombre).')
        cuerpo = {'accion': 'guardar', 'grafico': g, 'nombre': nombre, 'base': os.path.abspath(os.getcwd()), 'marca': _colores(marca)}
        if para:
            cuerpo['para'] = para
        if logo:
            cuerpo['logo'] = logo
        return _pedir_estilos(cuerpo)
    if not poner:
        return _pedir_estilos({'accion': 'ver'})
    if not salida:
        raise SystemExit('Dime dónde dejar el PNG (--salida graficos/x.png).')
    cuerpo = {'accion': 'poner', 'estilo': poner, 'marca': _colores(marca)}
    if textos:
        cuerpo['textos'] = [t.strip() for t in textos.split('|')]
    if logo:
        cuerpo['logo'] = logo
    res = _pedir_estilos(cuerpo)
    g = res['grafico']
    # Sus letras de «Mis letras» van a fuentes/ y el diseño las usa por archivo (así el editor las encuentra).
    ids = {}
    for l in res.get('letras') or []:
        archivo = os.path.basename(l.get('archivo') or '')
        if not archivo or not os.path.isfile(l.get('ruta') or ''):
            continue
        os.makedirs('fuentes', exist_ok=True)
        destino = os.path.join('fuentes', archivo)
        if not os.path.exists(destino):
            shutil.copyfile(l['ruta'], destino)
        ids[l['id']] = 'fuentes/' + archivo

    def cambiar(capas):
        for c in capas or []:
            if c.get('tipo') == 'texto' and c.get('fuente') in ids:
                c['fuente'] = ids[c['fuente']]
            cambiar(c.get('capas'))
    cambiar(g.get('capas'))
    cambiar(g.get('elementos'))
    # El diseño queda al lado del PNG, por si hay que retocarlo y volver a dibujarlo con `kit.py grafico`.
    diseno = os.path.splitext(salida)[0] + '.json'
    os.makedirs(os.path.dirname(os.path.abspath(diseno)), exist_ok=True)
    with open(diseno, 'w', encoding='utf-8') as f:
        json.dump(g, f, ensure_ascii=False, indent=1)
    hecho = grafico(diseno, salida, ancho_video)
    capa = res.get('capa') or {}
    escala = capa.get('escala') or 1
    for c in [hecho.get('capa')] + list(hecho.get('capas') or []):
        if not c:
            continue
        if c.get('ancho'):
            c['ancho'] = round(min(1.0, c['ancho'] * escala), 3)
        if 'y' in capa:
            c.setdefault('y', capa['y'])
        if capa.get('entrada') and not hecho.get('capas'):
            c.setdefault('entrada', capa['entrada'])
    hecho['estilo'] = res.get('nombre')
    hecho['diseno'] = diseno.replace(os.sep, '/')
    if capa.get('duracion'):
        hecho['duracion'] = capa['duracion']
    return hecho


def _norm_letra(s):
    import unicodedata
    s = unicodedata.normalize('NFD', str(s)).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '', s)


_norm_txt = _norm_letra


def _secciones_md(ruta):
    """Un .md en (cabecera, [(título, texto)]): lo de antes del primer «## » y cada sección «## »."""
    try:
        with open(ruta, encoding='utf-8') as f:
            lineas = f.read().split('\n')
    except OSError as e:
        # Sin el manual, un índice a medias engaña al agente: mejor un error que diga cuál falta.
        raise SystemExit(f'No pude leer el manual {ruta}: {e}. Repón ese archivo en kit/ o empieza otro turno del agente '
                         '(Obsicut vuelve a copiar el kit al preparar cada turno).')
    cabecera, secciones, actual = [], [], None
    for ln in lineas:
        if ln.startswith('## '):
            actual = (ln[3:].strip(), [ln])
            secciones.append(actual)
        elif actual:
            actual[1].append(ln)
        else:
            cabecera.append(ln)
    return '\n'.join(cabecera).strip(), [(t, '\n'.join(x).strip()) for t, x in secciones]


# Las partes que valen para cualquier video: van siempre con el índice.
ESENCIAL = ('laspiezas', 'reglas', 'comoseusa', 'sifaltaalgoeneleditor')


def manual(partes=None):
    """El manual por partes, para no leerlo entero: sin nada, lo esencial de RECETA.md (el formato de la receta), cómo se
    usa EDITOR.md y el índice de las dos; con palabras, solo las secciones cuyo título las lleva («voz», «2.5D», «texto»)."""
    aqui = os.path.dirname(os.path.abspath(__file__))
    libros = [(n, _secciones_md(os.path.join(aqui, n))) for n in ('RECETA.md', 'EDITOR.md')]
    if partes:
        buscadas = [_norm_txt(p) for p in partes if _norm_txt(p)]
        todas = [(nombre, titulo, texto) for nombre, (_, secciones) in libros for titulo, texto in secciones]
        # Primero por el título y los temas; si ninguno la nombra (`comparar`, `donde`), por lo que dice cada parte.
        fuera = [f'<!-- kit/{nombre} -->\n{texto}' for nombre, titulo, texto in todas
                 if any(b in _norm_txt(titulo + ' ' + ' '.join(re.findall(r'TEMA «([^»]+)»', texto))) for b in buscadas)]
        if not fuera:
            fuera = [f'<!-- kit/{nombre} -->\n{texto}' for nombre, titulo, texto in todas if any(b in _norm_txt(texto) for b in buscadas)]
        return '\n\n'.join(fuera) if fuera else 'No hay ninguna parte con esas palabras. `python kit/kit.py manual` da el índice.'
    trozos = []
    for nombre, (cabecera, secciones) in libros:
        uso = [texto for titulo, texto in secciones if _norm_txt(titulo).startswith(ESENCIAL)]
        trozos.append('\n\n'.join([f'# kit/{nombre}', cabecera, *uso]))
        if nombre == 'RECETA.md':
            trozos.append('**Si la tarea es copiar o rehacer un video**: antes de entregar, `python kit/kit.py comparar salida/x.mp4 '
                          'entrada/ref.mp4` (toma por toma, con números; detalle en `python kit/kit.py manual comparar`).')
        trozos.append('Partes (lee con `python kit/kit.py manual "<palabra del título>"` solo las que vayas a usar):\n' +
                      '\n'.join(f'- {titulo}' + ''.join(f' [«{t}»]' for t in re.findall(r'TEMA «([^»]+)»', texto)) +
                                f' ({texto.count(chr(10)) + 1} líneas)' for titulo, texto in secciones
                                if not _norm_txt(titulo).startswith(ESENCIAL)))
    return '\n\n'.join(trozos)
def _pedir_letra(cuerpo):
    """Le pide a Obsicut una letra (POST /letra): de «Mis letras» o de Google Fonts."""
    import urllib.request
    import urllib.error
    datos = _R.get('letra') or {}
    if not datos.get('url') or not datos.get('token'):
        return None
    # La base es la carpeta de trabajo de esta creación (la contraseña de rutas.json solo vale para ella), aunque el
    # agente esté en otra carpeta.
    pedido = urllib.request.Request(datos['url'], data=json.dumps({**cuerpo, 'base': _trabajo()}).encode('utf-8'),
                                    method='POST', headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + datos['token']})
    # Obsicut está en esta misma máquina: sin el proxy del sistema, que vería la contraseña.
    directo = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with directo.open(pedido, timeout=90) as r:
            return json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        try:
            return {'error': json.loads(e.read().decode('utf-8')).get('error')}
        except Exception:
            return {'error': str(e)}
    except urllib.error.URLError:
        return {'error': 'Obsicut no responde (¿se cerró?).', 'sin_conexion': True}
    except OSError:  # El plazo de espera de la respuesta (no es URLError).
        return {'error': 'Obsicut no respondió a tiempo.', 'sin_conexion': True}


_PESOS_LETRA = (('extralight', 200), ('ultralight', 200), ('semibold', 600), ('demibold', 600), ('extrabold', 800),
                ('ultrabold', 800), ('thin', 100), ('hairline', 100), ('light', 300), ('regular', 400), ('book', 400),
                ('normal', 400), ('medium', 500), ('bold', 700), ('black', 900), ('heavy', 900))


def _estilo_archivo_letra(archivo):
    """De «PlayfairDisplay-BoldItalic.ttf»: (familia normalizada, 700, True). Las variables («Figtree[wght].ttf») valen como 400."""
    tallo = re.sub(r'\[[^\]]*\]', '', os.path.splitext(archivo)[0])
    familia, _, estilo = tallo.partition('-')
    e = estilo.lower()
    cursiva = 'italic' in e or 'oblique' in e
    e = e.replace('italic', '').replace('oblique', '')
    peso = next((p for nombre, p in _PESOS_LETRA if e.startswith(nombre)), 400)
    return _norm_letra(familia), peso, cursiva


def letra(nombre=None, buscar=None, peso=None, cursiva=False):
    """La letra de una referencia, para que el texto siga siendo texto. Sin nada: las que hay (las libres que trae Obsicut
    en kit/fuentes/ y «Mis letras» del usuario). Con un nombre: la ruta para "fuente" (de kit/fuentes/, de «Mis letras» o
    bajada de Google Fonts, que queda en «Mis letras»). Con --buscar: familias de Google Fonts por cómo se ven."""
    propias = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fuentes')
    libres = sorted(n for n in (os.listdir(propias) if os.path.isdir(propias) else []) if n.lower().endswith(('.ttf', '.otf')))
    # Relativa a la carpeta de trabajo (como todas las rutas de la receta), no a donde se haya llamado el kit.
    def rel(n):
        return os.path.relpath(os.path.join(propias, n), _trabajo()).replace(os.sep, '/')
    if buscar:
        r = _pedir_letra({'consulta': buscar})
        if r is None:
            raise SystemExit('Obsicut no está abierto (o es una versión sin letras): no puedo buscar en Google Fonts.')
        return {**r, 'uso': 'Elige la más parecida a la de la referencia y tráela con `kit.py letra "Nombre"`.'}
    if not nombre:
        r = _pedir_letra({}) or {}
        return {'en_kit': [re.sub(r'-(Regular|Book)$', '', os.path.splitext(n)[0], flags=re.I) for n in libres], 'mis_letras': r.get('mis_letras', []),
                'uso': 'Con `kit.py letra "Nombre"` te doy la ruta para "fuente" (en "textos", rótulos, subtítulos o gráficos).'}
    clave = _norm_letra(nombre)
    # Las libres que trae Obsicut: el archivo se llama como la familia y su estilo («PlayfairDisplay-BoldItalic.ttf»).
    pedido_peso = int(round((peso or 400) / 100.0) * 100)
    variantes = [(n, *_estilo_archivo_letra(n)) for n in libres]
    de_familia = [v for v in variantes if v[1] == clave]
    # El nombre completo que muestra el listado («PlayfairDisplay-BoldItalic», «Figtree[wght]»): sin --peso ni --cursiva,
    # ese archivo ya fija el estilo.
    if not de_familia and not peso and not cursiva:
        por_nombre = [n for n in libres if _norm_letra(os.path.splitext(n)[0]) == clave]
        if por_nombre:
            return {'fuente': rel(por_nombre[0]), 'familia': nombre, 'de': 'Obsicut'}
    exacta = next((n for n, _f, p_, c in de_familia if p_ == pedido_peso and c == bool(cursiva)), None)
    if exacta:
        return {'fuente': rel(exacta), 'familia': nombre, 'de': 'Obsicut'}
    r = _pedir_letra({'familia': nombre, **({'peso': peso} if peso else {}), **({'cursiva': True} if cursiva else {})})
    # Obsicut cerrado (o sin responder) cuenta como sin servidor: misma alternativa local. Un rechazo del servidor, no.
    if r is not None and r.get('sin_conexion'):
        r = None
    if r is None:
        if de_familia:
            # Sin Obsicut para traer el grosor pedido: la variante que hay de esa familia, dicha en claro.
            n = de_familia[0][0]
            return {'fuente': rel(n), 'familia': nombre, 'de': 'Obsicut',
                    'aviso': f'No hay ese grosor o estilo en kit/fuentes/ y Obsicut no está abierto para traerlo: te doy {n}.'}
        raise SystemExit(f'«{nombre}» no está en kit/fuentes/ y Obsicut no está abierto para traerla. Usa la más parecida de kit/fuentes/.')
    if r.get('error'):
        return {**r, 'uso': 'No la pude traer. Usa la más parecida de `parecidas` (o `kit.py letra --buscar "rasgos"`), nunca '
                            'el texto pintado en una imagen.'}
    return {**r, 'uso': 'Pon "fuente" con esta ruta en el texto, el rótulo, los subtítulos o el gráfico. Ya quedó en «Mis letras».'}


def letra_de(video, segundo, texto, zona=None, entra=None, sale=None, sin_red=False, cuantas=30):
    """La letra y los efectos de un texto de la referencia, MEDIDOS: recorta el texto del cuadro, lo dibuja con cada letra
    candidata (kit/fuentes/, tu carpeta fuentes/ y, con Obsicut abierto, las más usadas de Google Fonts en el grosor
    medido) y mide el contorno, la sombra, el brillo, el degradado, el giro y el espaciado. Devuelve la entrada de
    "textos" lista para la receta (texto editable, con su letra en «Mis letras») y un «parecido» en color con la
    referencia. Con --entra (el segundo en que empieza a aparecer) dice también cómo entra; con --sale (el segundo en
    que empieza a irse), cómo se va. En un video mira además si, ya quieto, late, respira, se balancea o tiembla."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import reconocer as rc
    if not os.path.isfile(video):
        raise SystemExit(f'No existe: {video}')
    if not texto or not texto.strip():
        raise SystemExit('Pasa --texto con lo que dice, tal cual se ve (mayúsculas incluidas; renglones separados por « | »).')
    cuadro = rc.fotograma(FFMPEG, video, segundo)
    if zona:
        try:
            z = tuple(float(v) for v in zona.split(','))
            assert len(z) == 4 and 0 <= z[0] < z[2] <= 1 and 0 <= z[1] < z[3] <= 1
        except Exception:
            raise SystemExit('--zona va como x0,y0,x1,y1 en fracciones del cuadro (p. ej. 0.1,0.2,0.9,0.35).')
    else:
        if rc.cv2 is None:
            raise SystemExit('Falta OpenCV en el Python de Obsicut (opencv-python): no puedo medir la letra.')
        z = rc.zona_sola(cuadro)
        if not z:
            raise SystemExit('No encontré texto en ese cuadro. Pasa --zona x0,y0,x1,y1 (fracciones) con margen alrededor.')
    base = os.path.abspath(os.getcwd())
    propias = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fuentes')
    # Las rutas de la receta son de la carpeta de trabajo (aunque se corra desde una subcarpeta).
    rel = lambda ruta: os.path.relpath(ruta, _trabajo()).replace(os.sep, '/')
    candidatas = []
    for carpeta, de in ((propias, 'Obsicut'), (os.path.join(base, 'fuentes'), 'tu carpeta fuentes/')):
        if not os.path.isdir(carpeta):
            continue
        for n in sorted(os.listdir(carpeta)):
            if n.lower().endswith(('.ttf', '.otf')):
                familia, _p, _c = _estilo_archivo_letra(n)
                candidatas.append({'ruta': os.path.join(carpeta, n), 'archivo': n, 'clave': familia, 'de': de,
                                   'familia': re.sub(r'-(Regular|Book)$', '', re.sub(r'\[[^\]]*\]', '', os.path.splitext(n)[0]), flags=re.I)})
    figtree = next((c['ruta'] for c in candidatas if c['clave'] == 'figtree'), None)
    servidor = bool((_R.get('letra') or {}).get('url'))
    probar = None
    if not sin_red and servidor:
        hechas = set()

        def probar(grupos, peso, cursiva, familias=False):
            nombres = list(grupos) if familias else [f for g in grupos for f in rc.GOOGLE.get(g, [])]
            salen = []
            for fam in nombres:
                clave = (fam, int(round(peso / 100.0) * 100), bool(cursiva))
                if clave in hechas or (not familias and len(hechas) >= cuantas):
                    continue
                hechas.add(clave)
                r = _pedir_letra({'familia': fam, 'peso': clave[1], 'probar': True, **({'cursiva': True} if cursiva else {})})
                if r and r.get('fuente') and not r.get('error'):
                    # La ruta que responde Obsicut es relativa a la carpeta de trabajo (la que se le mandó), no a donde se corre.
                    # Se guarda también el grosor que se pidió: es la clave del archivo que se bajó y se midió.
                    salen.append({'ruta': os.path.join(_trabajo(), r['fuente']), 'familia': fam, 'peso': r.get('peso', clave[1]),
                                  'pedido': clave[1], 'cursiva': bool(r.get('cursiva')), 'de': 'Google Fonts'})
            return salen
    medido = rc.reconocer(cuadro, z, texto, candidatas, peso_ref=lambda m, t: rc.peso_parecido(m, t, figtree), probar=probar,
                          carpeta_hoja=os.path.join(_trabajo(), 'revision'))
    gana = medido['gana']
    estilo = dict(medido['estilo'])
    avisos = list(medido['avisos'])
    # La que gana queda como letra del texto: de Google, se trae de verdad (entra en «Mis letras» y en fuentes/).
    if gana.get('de') == 'Google Fonts':
        # El mismo archivo que se midió (no otra de «Mis letras» con la misma familia y grosor).
        r = _pedir_letra({'familia': gana['familia'], 'peso': gana.get('pedido', gana.get('peso', 400)), 'incorporar': True,
                          **({'cursiva': True} if gana.get('cursiva') else {})})
        if r and r.get('fuente'):
            estilo['fuente'] = r['fuente']
        else:
            estilo['fuente'] = rel(gana['ruta'])
            avisos.append('No pude dejarla en «Mis letras»: trae la letra con `kit.py letra "' + gana['familia'] + '"` antes de armar.')
    else:
        estilo['fuente'] = rel(gana['ruta'])
    if entra is not None and entra < segundo and video.lower().endswith(('.mp4', '.mov', '.webm', '.mkv', '.m4v')):
        x0, y0, x1, y1 = medido['recorte_px']
        frames = rc.cuadros(FFMPEG, video, entra, min(segundo, entra + 1.2), (x0, y0, x1, y1))
        final = np.ascontiguousarray(cuadro[y0:y1, x0:x1])
        sep = medido['separado']
        anim = rc.como_entra(frames, final, sep['fondo'], sep['umbral'], len(texto.split()))
        if anim:
            if anim.get('animacion'):
                estilo['animacion'] = anim['animacion']
            estilo['desde'] = round(entra, 2)
            medido['entrada'] = anim
    if video.lower().endswith(('.mp4', '.mov', '.webm', '.mkv', '.m4v')) and rc.cv2 is not None:
        # Para la salida y el bucle, el recorte con más margen: un texto que crece o se gira sale de su caja.
        x0, y0, x1, y1 = medido['recorte_px']
        H, W = cuadro.shape[:2]
        mx, my = int((x1 - x0) * 0.2), int((y1 - y0) * 0.4)
        ancho = (max(0, x0 - mx), max(0, y0 - my), min(W, x1 + mx), min(H, y1 + my))
        final = np.ascontiguousarray(cuadro[ancho[1]:ancho[3], ancho[0]:ancho[2]])
        fondo = medido['separado']['fondo']
        if sale is not None and sale > segundo:
            frames = rc.cuadros(FFMPEG, video, sale, sale + 1.2, ancho, fps=30)
            fuera = rc.como_sale(frames, final, fondo, 30, sale)
            if fuera:
                medido['salida'] = fuera
                if fuera.get('salida'):
                    estilo['salida'] = fuera['salida']
                    estilo['dur_salida'] = fuera['dur_salida']
                if fuera.get('hasta'):
                    estilo['hasta'] = fuera['hasta']
        # El bucle: el texto ya entero, entre que termina de entrar y empieza a irse (o unos 4 s alrededor de --segundo).
        lo = max(0.0, entra + 0.8 if entra is not None and entra < segundo else segundo - 2.0)
        hi = sale if sale is not None and sale > segundo else segundo + 2.0
        if hi - lo >= 0.8:
            late = rc.como_late(rc.cuadros(FFMPEG, video, lo, hi, ancho, fps=30), final, fondo, 30)
            if late:
                medido['bucle'] = late
                if late.get('bucle'):
                    estilo['bucle'] = late['bucle']
    def ficha(x):
        return {'familia': x.get('familia'), **({'peso': x['peso']} if x.get('peso') else {}), 'de': x.get('de'),
                'puntos': x['puntos'], **({'parecido': x['parecido']} if x.get('parecido') is not None else {})}
    salida = {
        'letra': {**ficha(gana), 'fuente': estilo['fuente'], 'confianza': medido['confianza']},
        'textos': [estilo],
        'parecido': medido['parecido'],
        'otras': [ficha(x) for x in medido['otras']],
        'medido_px': {k: v for k, v in medido['efectos_px'].items()},
        **({'entrada': medido['entrada']} if medido.get('entrada') else {}),
        **({'salida': medido['salida']} if medido.get('salida') else {}),
        **({'bucle': medido['bucle']} if medido.get('bucle') else {}),
        'zona': medido['zona'],
        **({'hoja': os.path.relpath(medido['hoja'], _trabajo()).replace(os.sep, '/')} if medido.get('hoja') else {}),
        **({'avisos': avisos} if avisos else {}),
        'uso': ('Pon "textos" en la receta (con "desde" y "hasta"): es texto editable, con su letra y sus efectos. '
                'Su "animacion", "salida", "dur_salida" y "bucle" (si los trae) son opciones del texto en el editor: déjalos. '
                '"parecido" (0 a 1) compara en color el texto pintado así con el de la referencia: con 0.8 o más va bien; '
                'entre 0.5 y 0.8 la letra suele estar bien y algún efecto no del todo (un brillo, un degradado); con menos, '
                'mira la hoja (arriba la referencia, debajo la que gana y las dos siguientes) y prueba con --zona más '
                'ajustada o con el texto exacto, renglones separados con «|».' +
                ('' if servidor and not sin_red else ' Sin Obsicut abierto solo comparé las letras del kit y de fuentes/.')),
    }
    # Los números de numpy, como números de JSON (redondeados: son medidas, no hace falta más).
    def limpio(o):
        if isinstance(o, dict):
            return {k: limpio(v) for k, v in o.items()}
        if isinstance(o, (list, tuple)):
            return [limpio(v) for v in o]
        if isinstance(o, (np.floating, float)):
            return round(float(o), 3)
        if isinstance(o, np.integer):
            return int(o)
        return o
    return limpio(salida)


def main():
    # En Windows la consola no es UTF-8: sin esto, las tildes de lo que se imprime llegan rotas al agente.
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(encoding='utf-8')
        except Exception:
            pass
    p = argparse.ArgumentParser(description='El kit de Recorte para el modo agente.')
    sub = p.add_subparsers(dest='orden', required=True)
    g = sub.add_parser('golpes')
    g.add_argument('archivo')
    g.add_argument('--n', type=int, default=16)
    h = sub.add_parser('hoja')
    h.add_argument('video')
    h.add_argument('--n', type=int, default=12)
    h.add_argument('--salida')
    e = sub.add_parser('encuadre')
    e.add_argument('foto')
    e.add_argument('--zoom', type=float, default=1)
    e.add_argument('--cx', type=float, default=0.5)
    e.add_argument('--cy', type=float, default=0.5)
    e.add_argument('--ancho', type=int, default=1080)
    e.add_argument('--alto', type=int, default=1920)
    a = sub.add_parser('armar')
    a.add_argument('receta')
    a.add_argument('--prueba', help='segundos separados por coma: solo esos fotogramas, a revision/')
    a.add_argument('--todo', action='store_true', help='dibujar el video entero aunque haya un render anterior que aprovechar')
    a.add_argument('--pintar', action='store_true', help='pintarlo con el kit aunque Recorte esté abierto (sin su editor)')
    a.add_argument('--tramos', help='solo estos segundos (desde-hasta separados por coma); el resto en negro (lo usa Recorte)')
    v = sub.add_parser('voz')
    v.add_argument('archivo', help='texto con una frase por línea')
    v.add_argument('--nueva', action='store_true', help='pedir todas las frases otra vez (si el usuario cambió de voz)')
    for nombre in ('imagen', 'clip'):
        m = sub.add_parser(nombre)
        m.add_argument('prompt', help='qué tiene que verse, bien descrito (sujeto, encuadre, luz, estilo)')
        m.add_argument('--ref', action='append', help='foto de referencia (entrada/… o medios/…); se puede repetir')
        m.add_argument('--recorte', action='store_true',
                       help='sobre verde croma y sin fondo: un PNG (imagen) o un WebM con transparencia (clip) para usar como capa')
        m.add_argument('--nuevo', action='store_true', help='generar otra versión aunque ya exista una con el mismo pedido')
        if nombre == 'clip':
            m.add_argument('--camara', choices=list(MOVIMIENTOS_CAMARA),
                           help='anima la imagen de --ref con este movimiento de cámara (el prompt dice qué pasa en la escena)')
            m.add_argument('--velocidad', choices=list(VELOCIDADES_CAMARA), default='normal', help='con --camara: lenta, normal o rapida')
            m.add_argument('--efecto', action='store_true',
                           help='EDITA un video que ya existe (--video) con Omni: el prompt es lo que hay que cambiar (hasta 10 s; cobra por segundo)')
            m.add_argument('--video', help='con --efecto: el video a editar (dentro de la carpeta de trabajo)')
            m.add_argument('--conservar', help='con --efecto: lo que no debe cambiar (por defecto, todo lo demás)')
    tm = sub.add_parser('tomas', help='otros planos de cámara de UNA imagen, la misma escena (Nano Banana 3, gratis)')
    tm.add_argument('foto', help='la imagen (entrada/… o medios/…)')
    tm.add_argument('--planos', help='general, primer, detalle, contrapicado, picado, cenital, gran-angular, sobre-hombro, lateral; o una descripción libre; separados por coma (hasta 6; sin esto, 4)')
    tm.add_argument('--extra', default='', help='algo más que pedirles a todas')
    ei = sub.add_parser('editar-imagen', help='cambia solo lo que pides de una imagen y deja todo lo demás igual (Nano Banana 3, gratis)')
    ei.add_argument('foto', help='la imagen a editar (entrada/… o medios/…)')
    ei.add_argument('cambio', help='qué cambiar, concreto («ponle un saco azul», «quita el letrero de atrás»)')
    ei.add_argument('--conservar', default='', help='lo que no debe cambiar (por defecto, todo lo demás)')
    ei.add_argument('--nuevo', action='store_true', help='otra versión aunque ya exista una con el mismo pedido')
    md = sub.add_parser('medios', help='varias imágenes y clips a la vez (Flow los genera en paralelo)')
    md.add_argument('archivo', help='JSON con la lista: [{"nombre": "escena1", "tipo": "imagen", "prompt": "…", "ref": […], "recorte": false}]')
    md.add_argument('--sin-esperar', action='store_true', help='dejarlos pedidos y seguir; la misma orden sin esto los recoge')
    an = sub.add_parser('animar')
    an.add_argument('imagen')
    an.add_argument('--tipo', choices=TIPOS_ANIMAR + GESTOS + GESTOS_PIERNAS, default='respirar')
    an.add_argument('--piezas', action='store_true', help='el muñeco por piezas rígidas (un LEGO, un títere): también mueve las piernas')
    an.add_argument('--puntos', help='JSON con el esqueleto corregido: {"hombro_d": [x, y], …} en fracción de la imagen')
    an.add_argument('--lado', choices=['izquierda', 'derecha'], help='qué brazo hace el gesto (en pantalla)')
    an.add_argument('--secuencia', help='JSON (o archivo) con gestos seguidos: [{"tipo": "hablar", "hasta": 1.2}, {"tipo": "senalar"}]')
    mr = sub.add_parser('marioneta', help='un personaje 2.5D por piezas con articulaciones y caras, para modelo()/actuar en crear3d')
    mr.add_argument('imagen', help='el personaje de cuerpo entero, de frente, en pose A, sin fondo (medios/…-recorte.png)')
    mr.add_argument('--nombre', required=True, help='su id en modelos-3d/ (minúsculas, con guiones)')
    mr.add_argument('--partes', help='JSON {"cabeza": ruta, "torso": …, "brazo_d", "brazo_i", "pierna_d", "pierna_i"}, o «pedir»')
    mr.add_argument('--caras', help='JSON {"Feliz": ruta, …} (la misma imagen con otra expresión), o «pedir»')
    mr.add_argument('--puntos', help='JSON con el esqueleto corregido: {"rodilla_d": [x, y], …} en fracción de la imagen')
    mr.add_argument('--descripcion', default='')
    mr.add_argument('--relleno', help='color de los huecos que dejó el croma dentro de la ropa (por defecto azul marino)')
    mp_ = sub.add_parser('marioneta-pies', help='corta los pies de una marioneta ya armada (tobillo articulado)')
    mp_.add_argument('carpeta', help='su id en modelos-3d/ o la ruta de su carpeta')
    mz_ = sub.add_parser('marioneta-reemplazo', help='otro dibujo para una pieza, que la marioneta pone sola según la pose')
    mz_.add_argument('carpeta', help='su id en modelos-3d/ o la ruta de su carpeta')
    mz_.add_argument('--pieza', required=True, help='antebrazo_d, muslo_i…')
    mz_.add_argument('--imagen', required=True, help='la pieza nueva sola, sin fondo, recta')
    mz_.add_argument('--cuando', required=True, help='JSON {"apunta": [105, 180]} o {"frente_i": [0.5, 9]}…')
    mz_.add_argument('--espejo', action='store_true', help='la imagen es la del otro lado')
    mz_.add_argument('--oculta', help='piezas que no se ven mientras tanto, separadas por comas (pierna_i,pie_i)')
    mz_.add_argument('--pivote-en', choices=['abajo', 'arriba'], default='abajo', help='qué extremo de la imagen es la articulación')
    mz_.add_argument('--medida', choices=['largo', 'ancho'], default='largo')
    mz_.add_argument('--ancho-de', help='pieza con la que se iguala el grueso')
    mz_.add_argument('--largo-de', help='pieza con la que se iguala el largo')
    mz_.add_argument('--largo-extra', type=float, default=1.0)
    mz_.add_argument('--tramo', default='0.35,0.55', help='dónde se mide el grueso en la imagen nueva (fracciones del largo)')
    mz_.add_argument('--baja', type=float, default=0.0, help='cuánto más abajo de la articulación va el dibujo (en largos)')
    mz_.add_argument('--capa', type=float, help='su capa (3,5: delante del torso; brazos 6)')
    mz_.add_argument('--nombre')
    mpf = sub.add_parser('marioneta-perfil', help='la marioneta vista de perfil, para caminar de lado (se cambia sola)')
    mpf.add_argument('carpeta', help='su id en modelos-3d/ o la ruta de su carpeta')
    mpf.add_argument('--cuerpo', required=True, help='cabeza, torso y falda de perfil, sin brazos ni piernas, sin fondo')
    mpf.add_argument('--brazo', required=True, help='un brazo de perfil, recto, colgando, sin fondo')
    mpf.add_argument('--pierna', required=True, help='una pierna de perfil, recta, con su zapato, sin fondo')
    mpf.add_argument('--hombro', required=True, help='x,y del hombro en --cuerpo (fracción de la imagen)')
    mpf.add_argument('--cadera', required=True, help='x,y de la cadera en --cuerpo (fracción de la imagen)')
    mpf.add_argument('--largo-pierna', type=float, default=0.73)
    mpf.add_argument('--largo-brazo', type=float, default=1.2)
    cen = sub.add_parser('marioneta-encajar-caras', help='arregla las caras de frente de una marioneta hecha antes: la cabeza del mismo tamaño en todas, y al hablar o parpadear cambia solo la boca o los ojos')
    cen.add_argument('carpeta', help='la carpeta de la marioneta (o su id en la biblioteca)')
    cpf = sub.add_parser('marioneta-caras-perfil', help='las caras de la marioneta de perfil (otra expresión de la misma figura de perfil, de Banana)')
    cpf.add_argument('carpeta')
    cpf.add_argument('--cara', action='append', required=True, help='Nombre=imagen, con el nombre de la cara de frente («Feliz=feliz.png»); repítelo')
    pb_ = sub.add_parser('probar-marioneta', help='banco de pruebas: la marioneta hace todo lo que sabe y se revisa cuadro por cuadro')
    pb_.add_argument('marioneta', help='su id en modelos-3d/ (o en la biblioteca)')
    pb_.add_argument('--acciones', help='solo estas, separadas por comas (por defecto todas, y caminar y correr de frente y de lado)')
    cm_ = sub.add_parser('copiar-movimiento', help='copia el movimiento de una persona de un video a una marioneta (como una animación más)')
    cm_.add_argument('video')
    cm_.add_argument('--nombre', required=True, help='cómo se llama la animación (bailar, paso-lado…)')
    cm_.add_argument('--marioneta', help='su id en modelos-3d/ o la ruta de su carpeta; sin ella, solo devuelve la animación')
    cm_.add_argument('--desde', type=float, default=0.0)
    cm_.add_argument('--hasta', type=float)
    cm_.add_argument('--en-sitio', action='store_true', help='sin correrse de lado (lo que camina lo pone actuar)')
    cm_.add_argument('--una-vez', action='store_true', help='no se repite en bucle')
    cm_.add_argument('--fuerza', type=float, default=1.0, help='menos de 1 suaviza el movimiento; más de 1 lo exagera')
    cm_.add_argument('--salida', help='la hoja con el esqueleto que vio')
    cm_.add_argument('--partes', choices=['todo', 'arriba', 'abajo'], default='todo', help='«arriba»: solo brazos, torso y cabeza (gestos, alguien sentado)')
    es = sub.add_parser('esqueleto')
    es.add_argument('imagen')
    es.add_argument('--salida')
    mu_ = sub.add_parser('muneco', help='revisa un personaje para usarlo por piezas: sus piezas, bisagras y gestos')
    mu_.add_argument('imagen')
    mu_.add_argument('--salida')
    mu_.add_argument('--puntos', help='JSON (o archivo) con los puntos que haya que corregir o dar, en fracción de la imagen')
    an.add_argument('--fuerza', type=float, default=0.5)
    an.add_argument('--duracion', type=float, default=CICLO_S)
    an.add_argument('--salida')
    rv = sub.add_parser('recortar-video')
    rv.add_argument('clip')
    rv.add_argument('--salida')
    rpe = sub.add_parser('recortar-persona')
    rpe.add_argument('video')
    rpe.add_argument('--salida')
    rpe.add_argument('--desde', type=float)
    rpe.add_argument('--hasta', type=float)
    rpe.add_argument('--tolerante', action='store_true')
    bo = sub.add_parser('borrar-objeto')
    bo.add_argument('video')
    bo.add_argument('--zona', required=True)
    bo.add_argument('--recorrido')
    bo.add_argument('--desde', type=float)
    bo.add_argument('--hasta', type=float)
    bo.add_argument('--caja-archivo', dest='caja_archivo')
    bo.add_argument('--rapido', action='store_true')
    bo.add_argument('--sin-lama', dest='sin_lama', action='store_true')
    bo.add_argument('--hasta-zona', dest='hasta_zona')
    bo.add_argument('--salida')
    ci = sub.add_parser('cambiar-cielo')
    ci.add_argument('video')
    ci.add_argument('--cielo', required=True)
    ci.add_argument('--salida')
    ci.add_argument('--desde', type=float)
    ci.add_argument('--hasta', type=float)
    ci.add_argument('--tolerante', action='store_true')
    ro = sub.add_parser('rotoscopia')
    ro.add_argument('video')
    ro.add_argument('--caja')
    ro.add_argument('--caja-archivo', dest='caja_archivo')
    ro.add_argument('--salida')
    ro.add_argument('--desde', type=float)
    ro.add_argument('--hasta', type=float)
    ro.add_argument('--tolerante', action='store_true')
    anz = sub.add_parser('analizar', help='un video toma por toma: cortes, cámara, encuadre, origen, color, texto y ritmo')
    anz.add_argument('video')
    anz.add_argument('--referencia', action='store_true', help='buscar estilos y objetos de esta referencia en la biblioteca local')
    anz.add_argument('--salida', help='por defecto analisis/<nombre del video>/')
    fx = sub.add_parser('comparar-efecto', help='dos tiras sincronizadas para comprobar un movimiento corto')
    fx.add_argument('video')
    fx.add_argument('referencia')
    fx.add_argument('--desde', type=float, required=True)
    fx.add_argument('--desde-ref', type=float, required=True)
    fx.add_argument('--duracion', type=float, default=1.2)
    fx.add_argument('--zona', help='x0,y0,x1,y1 en fracciones del cuadro')
    fx.add_argument('--salida')
    cmp_ = sub.add_parser('comparar', help='tu video contra la referencia, toma por toma y con números (zoom, cámara, texto, duración)')
    cmp_.add_argument('video')
    cmp_.add_argument('referencia')
    cmp_.add_argument('--salida')
    rv2 = sub.add_parser('revisar')
    rv2.add_argument('video')
    rv2.add_argument('--referencia', help='el video de referencia, para comparar ritmo y estilo')
    rv2.add_argument('--receta', help='la receta del video (por defecto receta.json junto a salida/): sus transiciones no se avisan')
    dn = sub.add_parser('donde')
    dn.add_argument('consulta', help='lo que nombra el usuario: «la bandera», «el título 2002», «cuando dice órbita»')
    dn.add_argument('--receta', default='receta.json')
    sub.add_parser('medir', help='cuánto tardaría este equipo en renderizar un documental de 50 s')
    so = sub.add_parser('sonidos', help='los efectos de sonido de Recorte (transiciones, golpes, tensión, objetos, ambientes)')
    so.add_argument('--tipo', choices=('transicion', 'interfaz', 'impacto', 'tension', 'objeto', 'ambiente'))
    mu = sub.add_parser('musica', help='la biblioteca de música libre (CC0) de Recorte')
    mu.add_argument('--animo', choices=ANIMOS_MUSICA)
    mu.add_argument('--duracion', type=float, help='lo que dura el video (primero las pistas que alcanzan)')
    mu.add_argument('--usar', help='el archivo elegido: se copia a medios/')
    co = sub.add_parser('componer')
    co.add_argument('fondo', help='el decorado vacío (una foto sin gente)')
    co.add_argument('persona', help='el personaje sin fondo (PNG)')
    co.add_argument('--x', type=float, default=0.5, help='dónde va, de izquierda (0) a derecha (1)')
    co.add_argument('--pies', type=float, default=0.9, help='a qué altura del cuadro van sus pies (más de 1: plano medio)')
    co.add_argument('--alto', type=float, default=0.6, help='lo que mide, en fracción del alto del cuadro')
    co.add_argument('--zoom', type=float, default=1.15)
    co.add_argument('--igualar', type=float, default=0.6, help='cuánto se lleva su color al del decorado (0 a 1)')
    co.add_argument('--sin-sombra', action='store_true')
    co.add_argument('--planos', type=int, default=0, help='partir el decorado en planos (2 o 3)')
    co.add_argument('--gesto', choices=GESTOS + GESTOS_PIERNAS)
    co.add_argument('--piezas', action='store_true', help='animarlo como muñeco por piezas rígidas (con caminar, correr… ya lo hace solo)')
    co.add_argument('--salida')
    es2 = sub.add_parser('escena')
    es2.add_argument('imagen')
    es2.add_argument('--planos', type=int, default=2, help='en cuántos planos partir el fondo (0: sin partir)')
    es2.add_argument('--zoom', type=float, default=1.15, help='el zoom de la foto de fondo en la receta')
    es2.add_argument('--limpio', help='el fondo sin la persona, si ya lo tienes')
    es2.add_argument('--sin-flow', action='store_true', help='no pedir el fondo limpio: rellenar el hueco')
    es2.add_argument('--gesto', choices=GESTOS, help='el gesto de la marioneta (por defecto «hablar»)')
    es2.add_argument('--salida')
    sp = sub.add_parser('separar')
    sp.add_argument('imagen')
    sp.add_argument('--planos', type=int, default=3)
    sp.add_argument('--salida')
    rc = sub.add_parser('recortar')
    rc.add_argument('imagen')
    rc.add_argument('--salida')
    rc.add_argument('--tolerancia', type=float)
    rc.add_argument('--modo', choices=['auto', 'liso', 'modelo'], default='auto',
                    help='auto: fondo liso si lo es y si no el modelo (se baja una vez, 178 MB)')
    pa = sub.add_parser('palabras', help='cada palabra de la voz con su segundo (con la ortografía del guion)')
    pa.add_argument('transcripcion', help='vistazo/narracion-NN.json o el -palabras.json de `ritmo`')
    pa.add_argument('--guion', help='el texto bien escrito (.txt/.md o entre comillas)')
    pa.add_argument('--desde', type=float, default=0.0, help='segundos recortados del principio')
    pa.add_argument('--salida', default='plantilla/palabras.json')
    ri = sub.add_parser('ritmo', help='la voz grabada con ritmo de video: pausas cortas y, si va lenta, un poco más rápida')
    ri.add_argument('audio')
    ri.add_argument('--palabras', help='sus palabras con tiempo (vistazo/narracion-NN.json): mide mejor y las reajusta')
    ri.add_argument('--pausa', type=float, default=0.35, help='la pausa más larga que se deja (s)')
    ri.add_argument('--velocidad', default='auto', help='auto (≈2,6 palabras/s) o un factor: 1.08')
    ri.add_argument('--salida', default='voz/voz-ritmo.wav')
    mz = sub.add_parser('mezclar', help='voz, música y efectos de sonido sobre un video hecho con código')
    mz.add_argument('mezcla', help='mezcla.json (lee la ayuda: `kit.py mezclar --help` o RECETA.md)')
    mo = sub.add_parser('modelos', help='los modelos 3D guardados de videos anteriores')
    mo.add_argument('--buscar')
    ma = sub.add_parser('manual', help='el manual por partes: sin nada, lo esencial y el índice; con palabras, esas partes')
    ma.add_argument('partes', nargs='*')
    le = sub.add_parser('letra', help='la letra de una referencia: de kit/fuentes/, de «Mis letras» o de Google Fonts')
    le.add_argument('nombre', nargs='?')
    le.add_argument('--buscar')
    le.add_argument('--peso', type=int)
    le.add_argument('--cursiva', action='store_true')
    ld = sub.add_parser('letra-de', help='la letra y los efectos de un texto de la referencia, medidos, como "textos" editables')
    ld.add_argument('video', help='el video (o una imagen) de la referencia')
    ld.add_argument('--segundo', type=float, required=True, help='un segundo en que el texto se ve entero y quieto')
    ld.add_argument('--texto', required=True, help='lo que dice, tal cual se ve; renglones separados por " | "')
    ld.add_argument('--zona', help='x0,y0,x1,y1 en fracciones del cuadro, con margen; sin ella, la busca sola')
    ld.add_argument('--entra', type=float, help='el segundo en que empieza a aparecer: mide cómo entra')
    ld.add_argument('--sale', type=float, help='el segundo en que empieza a irse: mide cómo se va (y cuándo termina)')
    ld.add_argument('--sin-red', action='store_true', help='solo las letras del kit y de fuentes/ (sin Google Fonts)')
    gr = sub.add_parser('grafico', help='un gráfico editable (tarjeta, rótulo con caja, botón) a PNG, dibujado por Recorte')
    gr.add_argument('diseno', help='un .json con el diseño (o el JSON mismo)')
    gr.add_argument('--salida', required=True, help='el PNG, dentro de la carpeta de trabajo (p. ej. graficos/tarjeta-1.png)')
    gr.add_argument('--ancho-video', type=int, default=1080, help='el ancho del video (1080 en vertical; 1920 en horizontal)')
    es = sub.add_parser('estilos', help='la biblioteca de estilos de gráfico del usuario: verlos, poner uno o guardar uno nuevo')
    es.add_argument('--poner', help='el nombre (o id) del estilo que pones')
    es.add_argument('--guardar', help='un .json (o el JSON mismo) con un diseño que salió bien, para la biblioteca')
    es.add_argument('--textos', help='sus textos en orden, separados por "|" (el principal, el secundario…)')
    es.add_argument('--marca', help='los colores de la marca: "#principal,#secundario"')
    es.add_argument('--logo', help='el logo de la marca en tu carpeta (p. ej. entrada/logo.png)')
    es.add_argument('--nombre', help='al guardar: su nombre')
    es.add_argument('--para', help='al guardar: para qué sirve, en una frase')
    es.add_argument('--salida', help='al poner: el PNG, dentro de la carpeta de trabajo (p. ej. graficos/titulo-1.png)')
    es.add_argument('--ancho-video', type=int, default=1080, help='el ancho del video (1080 en vertical; 1920 en horizontal)')
    bl = sub.add_parser('blender', help='crea personajes, escenarios y objetos 3D con Blender (sin nada, da la guía)')
    bl.add_argument('guion', nargs='?', help='un .py con lo que hace Blender (la guía trae las funciones ya hechas)')
    bl.add_argument('--nombre', help='cómo se llama')
    bl.add_argument('--tipo', choices=['personaje', 'escenario', 'objeto'], default='personaje')
    bl.add_argument('--descripcion', help='al guardar: cómo es, en una frase')
    bl.add_argument('--guardar', action='store_true', help='lo guarda en la biblioteca 3D y en modelos-3d/')
    bl.add_argument('--reemplazar', action='store_true', help='al guardar: cambia el que ya hay con ese nombre')
    bl.add_argument('--continuar', action='store_true', help='sigue con la escena de la última vez (mismo --nombre)')
    bl.add_argument('--importa', help='un archivo 3D de tu carpeta del que partir, o el id de uno de modelos-3d/')
    bl.add_argument('--threejs', help='un .js que exporta crear(THREE): llega convertido a la escena')
    bl.add_argument('--video', action='store_true', help='renderiza un video con Blender')
    bl.add_argument('--previa', action='store_true', help='del video, solo cuatro cuadros para mirar')
    bl.add_argument('--formato', choices=['9:16', '16:9', '1:1'], help='del video')
    c3 = sub.add_parser('crear3d', help='crea en 3D desde cero con Three.js: modelos o videos (sin nada, da la guía)')
    c3.add_argument('guion', nargs='?', help='un .js con tu código; sin él, sigue con el que ya está guardado con ese --nombre')
    c3.add_argument('--nombre', help='cómo se llama (por defecto, el del archivo)')
    c3.add_argument('--tipo', choices=['personaje', 'escenario', 'objeto'], default='personaje')
    c3.add_argument('--descripcion', help='al guardar: cómo es, en una frase')
    c3.add_argument('--guardar', action='store_true', help='lo guarda en la biblioteca 3D y en modelos-3d/')
    c3.add_argument('--reemplazar', action='store_true', help='al guardar: cambia el que ya hay con ese nombre')
    c3.add_argument('--pieza', action='store_true', help='solo guarda el código, para importarlo desde otro')
    c3.add_argument('--previa', action='store_true', help='del video, ocho imágenes (o las de --momentos)')
    c3.add_argument('--movimiento', action='store_true', help='revisa el movimiento de todos los cuadros: latigazos, piezas que se mezclan, partes quietas, golpes de imagen; con papel cebolla y gráficas')
    c3.add_argument('--video', action='store_true', help='saca el video')
    c3.add_argument('--archivos', nargs='+', help='imágenes, letras, .glb… de tu carpeta que usa el código')
    c3.add_argument('--formato', choices=['9:16', '16:9', '1:1', '4:5'])
    c3.add_argument('--ancho', type=int)
    c3.add_argument('--alto', type=int)
    c3.add_argument('--fps', type=float)
    c3.add_argument('--duracion', type=float)
    c3.add_argument('--momentos', type=float, nargs='+', help='segundos')
    c3.add_argument('--desde', type=float)
    c3.add_argument('--hasta', type=float)
    c3.add_argument('--transparente', action='store_true', help='sin fondo, para ponerlo encima de otro video')
    x = p.parse_args()
    if x.orden == 'palabras':
        print(json.dumps(palabras(x.transcripcion, x.guion, x.desde, x.salida), ensure_ascii=False))
    elif x.orden == 'ritmo':
        print(json.dumps(ritmo(x.audio, x.palabras, x.pausa, x.velocidad, salida=x.salida), ensure_ascii=False))
    elif x.orden == 'mezclar':
        print(json.dumps(mezclar(x.mezcla), ensure_ascii=False))
    elif x.orden == 'modelos':
        print(json.dumps(modelos(x.buscar), ensure_ascii=False))
    elif x.orden == 'manual':
        print(manual(x.partes))
    elif x.orden == 'letra':
        print(json.dumps(letra(x.nombre, x.buscar, x.peso, x.cursiva), ensure_ascii=False, indent=1))
    elif x.orden == 'letra-de':
        print(json.dumps(letra_de(x.video, x.segundo, x.texto, x.zona, entra=x.entra, sale=x.sale, sin_red=x.sin_red), ensure_ascii=False, indent=1))
    elif x.orden == 'grafico':
        print(json.dumps(grafico(x.diseno, x.salida, x.ancho_video), ensure_ascii=False))
    elif x.orden == 'estilos':
        print(json.dumps(estilos(x.poner, x.guardar, x.textos, x.marca, x.logo, x.nombre, x.para, x.salida, x.ancho_video), ensure_ascii=False, indent=1))
    elif x.orden == 'crear3d':
        print(crear3d(x.guion, nombre=x.nombre, tipo=x.tipo, descripcion=x.descripcion, guardar=x.guardar, reemplazar=x.reemplazar,
                      hacer='pieza' if x.pieza else 'video' if x.video else 'movimiento' if x.movimiento else 'previa' if x.previa else 'modelo', archivos=x.archivos, formato=x.formato,
                      ancho=x.ancho, alto=x.alto, fps=x.fps, duracion=x.duracion, momentos=x.momentos, desde=x.desde, hasta=x.hasta, transparente=x.transparente))
    elif x.orden == 'blender':
        print(blender(x.guion, x.nombre, x.tipo, x.descripcion, x.guardar, x.reemplazar, x.continuar, x.importa, x.threejs, x.video, x.previa, x.formato))
    elif x.orden == 'voz':
        voz(x.archivo, nueva=x.nueva)
    elif x.orden == 'medios':
        medios(x.archivo, sin_esperar=x.sin_esperar)
    elif x.orden == 'tomas':
        tomas(x.foto, x.planos, x.extra)
    elif x.orden == 'editar-imagen':
        editar_imagen(x.foto, x.cambio, x.conservar, nuevo=x.nuevo)
    elif x.orden in ('imagen', 'clip'):
        prompt, refs, video = x.prompt, x.ref, None
        if x.orden == 'clip' and getattr(x, 'camara', None):
            if not refs:
                raise SystemExit('--camara anima una imagen: pásala con --ref (y en el prompt, qué pasa en la escena).')
            prompt = prompt_camara(x.camara, x.velocidad, x.prompt)
        elif x.orden == 'clip' and getattr(x, 'efecto', False):
            if not x.video:
                raise SystemExit('--efecto edita un video que ya existe: pásalo con --video.')
            prompt, video = prompt_efecto(x.prompt, x.conservar or ''), x.video
        # Un clip puede tardar varios minutos en Flow.
        medio(x.orden, prompt, refs, 900 if x.orden == 'imagen' else 1500, para_recortar=getattr(x, 'recorte', False),
              nuevo=getattr(x, 'nuevo', False), video=video)
    elif x.orden == 'animar':
        puntos = json.loads(open(x.puntos, encoding='utf-8').read() if os.path.isfile(x.puntos) else x.puntos) if x.puntos else None
        secuencia = json.loads(open(x.secuencia, encoding='utf-8').read() if os.path.isfile(x.secuencia) else x.secuencia) if x.secuencia else None
        print(json.dumps(animar_imagen(x.imagen, secuencia or x.tipo, x.fuerza, x.salida, x.duracion, puntos=puntos, lado=x.lado,
                                       piezas=x.piezas), ensure_ascii=False))
    elif x.orden == 'muneco':
        puntos = json.loads(open(x.puntos, encoding='utf-8').read() if os.path.isfile(x.puntos) else x.puntos) if x.puntos else None
        print(json.dumps(info_muneco(x.imagen, x.salida, puntos), ensure_ascii=False))
    elif x.orden == 'marioneta-encajar-caras':
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import marioneta as mar
        import movimiento
        c = movimiento.carpeta_marioneta(x.carpeta)
        hechas = mar.encajar_caras(c)
        print(json.dumps({'carpeta': c, 'encajadas': hechas}, ensure_ascii=False))
    elif x.orden == 'marioneta-caras-perfil':
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import marioneta as mar
        import movimiento
        c = movimiento.carpeta_marioneta(x.carpeta)
        hechas = mar.caras_perfil(c, dict(v.split('=', 1) for v in x.cara))
        print(f"Caras de perfil: {', '.join(hechas)}. Míralas en {c}/piezas/perfil-cara-*.png")
    elif x.orden == 'probar-marioneta':
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import movimiento
        M = None
        for c in (x.marioneta, os.path.join('modelos-3d', x.marioneta)):
            if os.path.isfile(os.path.join(c, 'marioneta.json')):
                with open(os.path.join(c, 'marioneta.json'), encoding='utf-8') as f:
                    M = json.load(f)
                break
        if M is None:
            # en la biblioteca: el motor la encuentra por su id; sin su json, solo las acciones de fábrica
            M = {}
        codigo, tabla, dura = movimiento.codigo_banco(M, os.path.basename(os.path.normpath(x.marioneta)),
                                                      x.acciones.split(',') if x.acciones else None)
        ruta = f'banco-{os.path.basename(os.path.normpath(x.marioneta))}.js'
        with open(ruta, 'w', encoding='utf-8') as f:
            f.write(codigo)
        r = crear3d(ruta, hacer='movimiento', formato='1:1', duracion=dura)
        print(movimiento.anotar_banco(r, tabla))
    elif x.orden in ('marioneta-pies', 'marioneta-reemplazo', 'marioneta-perfil'):
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import marioneta as mar
        import movimiento
        c = movimiento.carpeta_marioneta(x.carpeta)
        if x.orden == 'marioneta-pies':
            r = {'pies': mar.separar_pies(c)}
        elif x.orden == 'marioneta-reemplazo':
            r = mar.poner_reemplazo(c, x.pieza, x.imagen, json.loads(x.cuando), x.espejo, x.oculta.split(',') if x.oculta else None,
                                    x.pivote_en, None, x.nombre, x.medida, x.ancho_de, tuple(float(v) for v in x.tramo.split(',')),
                                    x.baja, x.capa, x.largo_de, x.largo_extra)
        else:
            r = mar.armar_perfil(c, x.cuerpo, x.brazo, x.pierna, [float(v) for v in x.hombro.split(',')], [float(v) for v in x.cadera.split(',')],
                                 x.largo_pierna, x.largo_brazo)
            r = {'perfil': f'{c}/perfil.jpg', 'piezas': [p['nombre'] for p in r['piezas']]}
        # el modelo.js de la carpeta, al día
        import shutil
        shutil.copyfile(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'motor3d', 'marioneta.js'), os.path.join(c, 'modelo.js'))
        print(json.dumps(r, ensure_ascii=False, indent=1))
    elif x.orden == 'marioneta':
        print(json.dumps(hacer_marioneta(x.imagen, x.nombre, x.partes, x.caras, x.puntos, x.descripcion, x.relleno), ensure_ascii=False, indent=1))
    elif x.orden == 'copiar-movimiento':
        import movimiento
        print(json.dumps(movimiento.copiar_movimiento(sesion_modelo(MODELO_POSE, 'para ver el esqueleto de las personas'), x.video, x.nombre, x.marioneta,
                                                      x.desde, x.hasta, x.en_sitio, not x.una_vez, x.fuerza, x.salida, x.partes), ensure_ascii=False, indent=1))
    elif x.orden == 'esqueleto':
        print(json.dumps(info_esqueleto(x.imagen, x.salida), ensure_ascii=False))
    elif x.orden == 'recortar-video':
        print(json.dumps(recortar_video(x.clip, x.salida), ensure_ascii=False))
    elif x.orden == 'revisar':
        print(json.dumps(revisar(x.video, x.referencia, receta=x.receta), ensure_ascii=False))
    elif x.orden == 'donde':
        print(json.dumps(donde(x.receta, x.consulta), ensure_ascii=False))
    elif x.orden == 'sonidos':
        print(json.dumps(sonidos(x.tipo), ensure_ascii=False))
    elif x.orden == 'musica':
        print(json.dumps(musica(x.animo, x.duracion, x.usar), ensure_ascii=False))
    elif x.orden == 'medir':
        print(json.dumps(medir_equipo(), ensure_ascii=False))
    elif x.orden == 'componer':
        print(json.dumps(componer(x.fondo, x.persona, x.x, x.pies, x.alto, x.zoom, igualar=x.igualar, sombra=not x.sin_sombra,
                                  planos=x.planos, gesto=x.gesto, salida=x.salida, piezas=x.piezas), ensure_ascii=False))
    elif x.orden == 'escena':
        print(json.dumps(escena(x.imagen, x.salida, x.planos, x.zoom, x.limpio, x.sin_flow, x.gesto), ensure_ascii=False))
    elif x.orden == 'separar':
        print(json.dumps(separar(x.imagen, x.planos, x.salida), ensure_ascii=False))
    elif x.orden == 'recortar':
        print(json.dumps(recortar(x.imagen, x.salida, x.tolerancia, x.modo), ensure_ascii=False))
    elif x.orden == 'recortar-persona':
        print(json.dumps(recortar_persona(x.video, x.salida, x.desde, x.hasta, x.tolerante), ensure_ascii=False))
    elif x.orden == 'borrar-objeto':
        print(json.dumps(borrar_objeto(x.video, x.zona, x.salida, x.hasta_zona, x.recorrido, x.desde, x.hasta, preciso=not x.rapido, caja_archivo=x.caja_archivo, lama=not x.sin_lama), ensure_ascii=False))
    elif x.orden == 'cambiar-cielo':
        print(json.dumps(cambiar_cielo(x.video, x.cielo, x.salida, x.desde, x.hasta, x.tolerante), ensure_ascii=False))
    elif x.orden == 'rotoscopia':
        print(json.dumps(rotoscopia(x.video, x.caja, x.salida, x.desde, x.hasta, x.tolerante, x.caja_archivo), ensure_ascii=False))
    elif x.orden == 'analizar':
        print(json.dumps(analizar_video(x.video, x.salida, x.referencia), ensure_ascii=False, default=float))
    elif x.orden == 'comparar-efecto':
        print(json.dumps(comparar_efecto(x.video, x.referencia, x.desde, x.desde_ref, x.duracion, x.zona, x.salida), ensure_ascii=False))
    elif x.orden == 'comparar':
        print(json.dumps(comparar_tomas(x.video, x.referencia, x.salida), ensure_ascii=False, default=float))
    elif x.orden == 'golpes':
        golpes(x.archivo, x.n)
    elif x.orden == 'hoja':
        print(json.dumps({'hoja': hoja(x.video, x.n, x.salida)}, ensure_ascii=False))
    elif x.orden == 'encuadre':
        vista_encuadre(x.foto, x.zoom, x.cx, x.cy, x.ancho, x.alto)
    else:
        tramos = [tuple(float(v) for v in t.split('-', 1)) for t in x.tramos.split(',')] if x.tramos else None
        armar(x.receta, [float(v) for v in x.prueba.split(',')] if x.prueba else None, todo=x.todo, pintar=x.pintar or bool(tramos), tramos=tramos)


if __name__ == '__main__':
    main()
