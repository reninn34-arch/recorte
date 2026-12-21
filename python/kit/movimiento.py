"""Copiar el movimiento de una persona de un video a una marioneta 2.5D (ver marioneta.py y motor3d/marioneta.js).

En cada cuadro busca el esqueleto (DWPose, local) siguiendo a la persona, lo limpia (huecos y temblores) y lo traduce a la
pose del títere: cuánto se abre cada brazo y cada pierna, cuánto se dobla cada codo y rodilla, cómo se ladean el torso y la
cabeza, cuánto sube el cuerpo y cuánto se levanta cada pie. Todo en el plano de la pantalla, que es como se mueve un títere
de papel: lo que pasa hacia la cámara (una rodilla que viene de frente) se ve como un pie que sube.

    python kit/kit.py copiar-movimiento baile.mp4 --marioneta papel --nombre bailar [--desde 2 --hasta 6] [--en-sitio]

Deja la animación en modelos-3d/<marioneta>/marioneta.json (la usa actuar como cualquier otra) y una hoja para revisar el
esqueleto que vio en el video.
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

# Lo que hace falta del cuerpo (COCO): índices en la salida de DWPose.
P = {'nariz': 0, 'ojo_i': 1, 'ojo_d': 2, 'hombro_i': 5, 'hombro_d': 6, 'codo_i': 7, 'codo_d': 8, 'muneca_i': 9, 'muneca_d': 10,
     'cadera_i': 11, 'cadera_d': 12, 'rodilla_i': 13, 'rodilla_d': 14, 'tobillo_i': 15, 'tobillo_d': 16}
HUESOS = [('hombro_d', 'codo_d'), ('codo_d', 'muneca_d'), ('hombro_i', 'codo_i'), ('codo_i', 'muneca_i'), ('hombro_d', 'hombro_i'),
          ('cadera_d', 'cadera_i'), ('hombro_d', 'cadera_d'), ('hombro_i', 'cadera_i'), ('cadera_d', 'rodilla_d'), ('rodilla_d', 'tobillo_d'),
          ('cadera_i', 'rodilla_i'), ('rodilla_i', 'tobillo_i'), ('ojo_d', 'ojo_i')]
W, H = 288, 384


def _pose(sesion, rgb, caja):
    """Los 133 puntos de DWPose dentro de la caja (x0, y0, x1, y1) de un cuadro RGB: (x, y, confianza) en píxeles."""
    import cv2
    x0, y0, x1, y1 = caja
    cx, cy, w, h = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0), (y1 - y0)
    if w / h > W / H:
        h = w * H / W
    else:
        w = h * W / H
    M = np.array([[W / w, 0, W / 2 - cx * W / w], [0, H / h, H / 2 - cy * H / h]], np.float32)
    x = cv2.warpAffine(rgb.astype(np.float32), M, (W, H), flags=cv2.INTER_LINEAR, borderValue=(127, 127, 127))
    x = (x - np.array([123.675, 116.28, 103.53])) / np.array([58.395, 57.12, 57.375])
    sx, sy = sesion.run(None, {sesion.get_inputs()[0].name: x.transpose(2, 0, 1)[None].astype(np.float32)})
    px, py = sx[0].argmax(1) / 2, sy[0].argmax(1) / 2
    conf = np.minimum(sx[0].max(1), sy[0].max(1))
    return np.stack([(px - M[0, 2]) / M[0, 0], (py - M[1, 2]) / M[1, 1], conf], 1)


def _caja_de(k, ancho, alto, margen=0.35):
    """La caja de la persona según sus puntos buenos, con margen (para buscarla en el cuadro siguiente)."""
    buenos = k[:17][k[:17, 2] > 0.3]
    if len(buenos) < 5:
        return None
    x0, y0 = buenos[:, :2].min(0)
    x1, y1 = buenos[:, :2].max(0)
    m = max(x1 - x0, y1 - y0) * margen
    return (max(0, x0 - m), max(0, y0 - m * 1.2), min(ancho, x1 + m), min(alto, y1 + m))


def leer_esqueletos(sesion, video, desde=0.0, hasta=None, fps=None):
    """El esqueleto en cada cuadro del trozo: (tiempos, puntos [n, 17, 3], fps, (ancho, alto), cuadros chicos para la hoja)."""
    import cv2
    cap = cv2.VideoCapture(video)
    if not cap.isOpened():
        raise SystemExit(f'No pude abrir el video «{video}».')
    fps_v = cap.get(cv2.CAP_PROP_FPS) or 30
    total = cap.get(cv2.CAP_PROP_FRAME_COUNT) / fps_v
    hasta = min(hasta or total, total)
    if hasta - desde > 30:
        raise SystemExit('Copia trozos de hasta 30 s (un paso, un baile, un gesto): usa --desde y --hasta.')
    paso = max(1, round(fps_v / (fps or min(fps_v, 30))))
    cap.set(cv2.CAP_PROP_POS_MSEC, desde * 1000)
    tiempos, puntos, chicos, caja, i = [], [], [], None, 0
    while True:
        ok, bgr = cap.read()
        t = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000
        if not ok or t > hasta + 1e-3:
            break
        i += 1
        if (i - 1) % paso:
            continue
        rgb = bgr[..., ::-1]
        alto, ancho = rgb.shape[:2]
        if caja is None:
            # primero en todo el cuadro, y luego otra vez alrededor de lo que vio
            k = _pose(sesion, rgb, (0, 0, ancho, alto))
            c = _caja_de(k, ancho, alto)
            k = _pose(sesion, rgb, c) if c else k
        else:
            k = _pose(sesion, rgb, caja)
        caja = _caja_de(k, ancho, alto) or caja
        tiempos.append(t - desde)
        puntos.append(k[:17].copy())
        if len(puntos) % 3 == 1:  # para la hoja, en chico
            f = 360 / max(ancho, alto)
            chicos.append((cv2.resize(np.ascontiguousarray(rgb), (round(ancho * f), round(alto * f)), interpolation=cv2.INTER_AREA), k[:17] * [f, f, 1]))
    cap.release()
    if len(puntos) < 4:
        raise SystemExit('Casi no hay cuadros en ese trozo del video.')
    return np.array(tiempos), np.array(puntos), fps_v / paso, (ancho, alto), chicos


def _limpiar(serie, conf, minimo=0.3, sigma=1.2):
    """Llena lo que no se vio bien (interpolando) y quita el temblor del detector (suavizado gaussiano)."""
    s = serie.astype(float).copy()
    bien = conf >= minimo
    if bien.sum() < 2:
        return None
    idx = np.arange(len(s))
    s[~bien] = np.interp(idx[~bien], idx[bien], s[bien])
    r = max(1, int(3 * sigma))
    g = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    g /= g.sum()
    return np.convolve(np.pad(s, r, mode='edge'), g, mode='valid')


def _giro(a):
    """Un ángulo entre -180 y 180."""
    return (np.asarray(a) + 180) % 360 - 180


def _desenrollar(a):
    return np.degrees(np.unwrap(np.radians(a)))


def _ik(hombro, codo, muneca, L1, L2, s, alcance, afuera_siempre=False, recto=0.95):
    """Dos huesos de largo L1 y L2 que llevan la mano a donde la tiene la persona, en proporción a su brazo (`alcance`):
    así un antebrazo que va hacia la cámara (corto en la imagen) no hace que la mano del títere se pase de largo. El codo
    se dobla hacia el mismo lado que el de la persona. Devuelve los vectores del brazo y del antebrazo (en pantalla)."""
    tx, ty = (muneca[0] - hombro[0]) * (L1 + L2) / alcance, (muneca[1] - hombro[1]) * (L1 + L2) / alcance
    # casi estirado cuenta como estirado: con dos huesos rígidos, unos píxeles de ruido doblarían la rodilla 30°
    d = np.clip(np.hypot(tx, ty) / recto, abs(L1 - L2) + 1e-3, (L1 + L2) * 0.999)
    base = np.arctan2(ty, tx)
    alfa = np.arccos(np.clip((L1 ** 2 + d ** 2 - L2 ** 2) / (2 * L1 * d), -1, 1))
    # de qué lado de la línea hombro→muñeca está el codo de la persona (si va casi recto, hacia afuera del cuerpo)
    cruz = (muneca[0] - hombro[0]) * (codo[1] - hombro[1]) - (muneca[1] - hombro[1]) * (codo[0] - hombro[0])
    cruz = cruz / np.maximum(1e-6, np.hypot(muneca[0] - hombro[0], muneca[1] - hombro[1]) * np.hypot(codo[0] - hombro[0], codo[1] - hombro[1]))
    # el codo se queda de su lado y solo cambia si la persona lo dobla claramente al otro (si no, salta de golpe)
    lado, actual = np.empty(len(cruz)), (1.0 if s == 'd' else -1.0)
    for j, c in enumerate(cruz):
        if abs(c) > 0.2 and not afuera_siempre:
            actual = float(np.sign(c))
        lado[j] = actual
    # y cuando cambia, pasa poco a poco (en un dibujo plano, cambiar el codo de lado es un salto)
    r = 10
    g = np.exp(-0.5 * (np.arange(-r, r + 1) / 4.0) ** 2)
    lado = np.convolve(np.pad(lado, r, mode='edge'), g / g.sum(), mode='valid')
    ang = base + lado * alfa
    ex, ey = L1 * np.cos(ang), L1 * np.sin(ang)
    wx, wy = d * np.cos(base), d * np.sin(base)
    return (ex, ey), (wx - ex, wy - ey)


def a_marioneta(tiempos, puntos, en_sitio=False, fuerza=1.0, largos=None):
    """Las poses del títere (grados, y alturas en «altos» del personaje) de cada cuadro."""
    n = len(tiempos)
    C = {nombre: puntos[:, i] for nombre, i in P.items()}
    X = {k: _limpiar(v[:, 0], v[:, 2]) for k, v in C.items()}
    Y = {k: _limpiar(v[:, 1], v[:, 2]) for k, v in C.items()}
    falta = [k for k in ('hombro_d', 'hombro_i', 'cadera_d', 'cadera_i') if X[k] is None]
    if falta:
        raise SystemExit(f'No se ve bien a la persona en ese trozo (faltan {", ".join(falta)}). Usa un video de cuerpo entero.')
    vec = lambda a, b: (X[b] - X[a], Y[b] - Y[a]) if X[a] is not None and X[b] is not None else None
    # el alto de la persona: de la nariz (o los hombros) a los tobillos
    pies = [Y[k] for k in ('tobillo_d', 'tobillo_i') if Y[k] is not None]
    arriba = Y['nariz'] if Y['nariz'] is not None else (Y['hombro_d'] + Y['hombro_i']) / 2 - 0.0
    alto = float(np.percentile((np.max(pies, 0) if pies else (Y['cadera_d'] + Y['cadera_i']) / 2 * 1.9) - arriba, 90)) * 1.12
    alto = max(alto, 1.0)

    def fuera(v, s):
        """Cuánto se abre un hueso hacia afuera del cuerpo (0 colgando, 90 horizontal, 180 arriba)."""
        o = -1 if s == 'd' else 1  # su derecha está a la izquierda de la pantalla
        return _desenrollar(np.degrees(np.arctan2(o * v[0], v[1])))

    hm = ((X['hombro_d'] + X['hombro_i']) / 2, (Y['hombro_d'] + Y['hombro_i']) / 2)
    cm = ((X['cadera_d'] + X['cadera_i']) / 2, (Y['cadera_d'] + Y['cadera_i']) / 2)
    torso = _desenrollar(np.degrees(np.arctan2(-(hm[0] - cm[0]), -(hm[1] - cm[1]))))
    poses = [dict() for _ in range(n)]
    pon = lambda nombre, v: [p.__setitem__(nombre, float(x)) for p, x in zip(poses, v)]
    pon('torso', np.clip(torso * fuerza, -35, 35))
    e = vec('ojo_d', 'ojo_i')
    if e is not None:
        pon('cabeza', np.clip((_desenrollar(np.degrees(np.arctan2(-e[1], e[0]))) - torso) * fuerza, -30, 30))
    for s in ('d', 'i'):
        brazo, ante = vec(f'hombro_{s}', f'codo_{s}'), vec(f'codo_{s}', f'muneca_{s}')
        if brazo is not None and ante is not None and largos and f'brazo_{s}' in largos:
            # con las medidas del títere: la mano va donde la de la persona
            L1, L2 = largos[f'brazo_{s}']
            pt = lambda k: (X[k], Y[k])
            # el brazo estirado de verdad: la distancia del hombro a la muñeca cuando está recto (la suma de los dos huesos
            # siempre es algo mayor y dejaría el codo doblado para siempre)
            alcance = float(np.percentile(np.hypot(X[f'muneca_{s}'] - X[f'hombro_{s}'], Y[f'muneca_{s}'] - Y[f'hombro_{s}']), 95))
            brazo, ante = _ik(pt(f'hombro_{s}'), pt(f'codo_{s}'), pt(f'muneca_{s}'), L1, L2, s, max(alcance, 1e-3))
        if brazo is not None:
            a = fuera(brazo, s)
            pon(f'brazo_{s}', (a + (torso if s == 'd' else -torso)) * fuerza)
            if ante is not None:
                pon(f'codo_{s}', np.clip(_desenrollar(_giro(a - fuera(ante, s))) * fuerza, -270, 270))
        muslo, pierna = vec(f'cadera_{s}', f'rodilla_{s}'), vec(f'rodilla_{s}', f'tobillo_{s}')
        if muslo is not None and pierna is not None and largos and f'muslo_{s}' in largos:
            # el pie va donde el de la persona, en proporción a su pierna: una rodilla que sube hacia la cámara se ve como
            # una rodilla que se dobla (no como la pierna entera, tiesa, subiendo)
            L1, L2 = largos[f'muslo_{s}']
            pt = lambda k: (X[k], Y[k])
            alcance = float(np.percentile(np.hypot(X[f'tobillo_{s}'] - X[f'cadera_{s}'], Y[f'tobillo_{s}'] - Y[f'cadera_{s}']), 95))
            # de frente, una rodilla que sube hacia la cámara se dibuja doblada hacia afuera, con el pie debajo (el detector
            # la ve encima de la cadera y no sabe de qué lado va)
            m0 = muslo
            muslo, pierna = _ik(pt(f'cadera_{s}'), pt(f'rodilla_{s}'), pt(f'tobillo_{s}'), L1, L2, s, max(alcance, 1e-3), afuera_siempre=True, recto=0.88)
            a = fuera(muslo, s)
            rod = _desenrollar(_giro(fuera(pierna, s) - a))
            # la rodilla viene hacia la cámara: el muslo se ve corto y el pie sube (no es agacharse, ahí el pie no sube).
            # Con `frente_*` la marioneta pone su dibujo de la pierna en escorzo, si lo tiene, colgando de la cadera
            o = 'i' if s == 'd' else 'd'
            corto = np.hypot(*m0) / max(1e-3, float(np.percentile(np.hypot(*m0), 92)))
            sube = (Y[f'tobillo_{o}'] - Y[f'tobillo_{s}']) / max(1e-3, alcance) if Y[f'tobillo_{o}'] is not None else np.zeros(n)
            frente, on = np.zeros(n), False
            for j in range(n):
                on = (corto[j] < 0.8 and sube[j] > 0.08) if not on else (corto[j] < 0.88 and sube[j] > 0.05)
                frente[j] = 1.0 if on else 0.0
            if largos.get(f'_frente_{s}') and frente.any():
                pon(f'frente_{s}', frente)
                a = np.where(frente > 0, fuera((X[f'tobillo_{s}'] - X[f'cadera_{s}'], Y[f'tobillo_{s}'] - Y[f'cadera_{s}']), s) * 0.5, a)
                rod = np.where(frente > 0, 0.0, rod)
            pon(f'muslo_{s}', np.clip(a * fuerza, -40, 130))
            pon(f'rodilla_{s}', np.clip(rod * fuerza, -270, 270))
            continue
        if muslo is not None:
            a = fuera(muslo, s)
            pon(f'muslo_{s}', np.clip(a * fuerza, -40, 120))
            if pierna is not None:
                pon(f'rodilla_{s}', np.clip(_desenrollar(_giro(fuera(pierna, s) - a)) * fuerza, -270, 270))
                # lo que la pierna se acorta (una rodilla que viene hacia la cámara): el pie sube
                largo = np.hypot(*muslo) + np.hypot(*pierna)
                pon(f'sube_{s}', np.clip((np.percentile(largo, 90) - largo) / alto * 0.9 * fuerza, 0, 0.25))
    # el cuerpo sube y baja (y se corre, si no es en el sitio)
    y0, x0 = float(np.percentile(cm[1], 70)), float(np.median(cm[0]))
    # en «altos» del títere: medido con el largo de la pierna (la del títere no tiene las proporciones de la persona)
    escala = 1 / alto
    if largos and largos.get('_pierna_altos'):
        piernas = [np.hypot(X[f'rodilla_{s}'] - X[f'cadera_{s}'], Y[f'rodilla_{s}'] - Y[f'cadera_{s}']) + np.hypot(X[f'tobillo_{s}'] - X[f'rodilla_{s}'], Y[f'tobillo_{s}'] - Y[f'rodilla_{s}'])
                   for s in ('d', 'i') if X[f'tobillo_{s}'] is not None and X[f'rodilla_{s}'] is not None]
        if piernas:
            escala = largos['_pierna_altos'] / max(1e-3, float(np.percentile(np.concatenate(piernas), 92)))
    pon('y', np.clip(-(cm[1] - y0) * escala * fuerza, -0.3, 0.6))
    if not en_sitio:
        pon('x', np.clip((cm[0] - x0) * escala * fuerza, -2, 2))
    # tope de velocidad: ninguna articulación gira más de ~390°/s (lo mismo que acepta la revisión de movimiento) (un antebrazo que apunta a la cámara no tiene dirección
    # clara en la imagen y bailaría de un cuadro a otro), y un último suavizado
    dt = float(np.median(np.diff(tiempos))) if n > 1 else 1 / 30
    for nombre in ('brazo_d', 'brazo_i', 'codo_d', 'codo_i', 'muslo_d', 'muslo_i', 'rodilla_d', 'rodilla_i', 'torso', 'cabeza'):
        if nombre in poses[0]:
            v = np.array([p[nombre] for p in poses], float)
            tope = 390 * dt
            for j in range(1, n):
                v[j] = v[j - 1] + np.clip(v[j] - v[j - 1], -tope, tope)
            pon(nombre, _limpiar(v, np.ones(n), sigma=1.0))
    return poses, alto


def a_claves(tiempos, poses, cada=1 / 15):
    """Claves cada `cada` segundos (la curva de la marioneta pasa por todas sin frenar)."""
    k, ult = [], -1e9
    for t, p in zip(tiempos, poses):
        if t - ult >= cada - 1e-6 or t == tiempos[-1]:
            k.append([round(float(t), 3), {n: round(v, 4 if n in ('y', 'x') or n.startswith('sube') else 1) for n, v in p.items()}])
            ult = t
    return k


def hoja(chicos, salida, cuantos=12):
    """Cuadros del video con el esqueleto que vio, para revisar que lo siguió bien."""
    sel = [chicos[round(i * (len(chicos) - 1) / max(1, cuantos - 1))] for i in range(min(cuantos, len(chicos)))]
    fotos = []
    for rgb, k in sel:
        im = Image.fromarray(np.ascontiguousarray(rgb))
        d = ImageDraw.Draw(im)
        g = max(2, im.width // 200)
        idx = {n: i for n, i in P.items()}
        for a, b in HUESOS:
            pa, pb = k[idx[a]], k[idx[b]]
            if pa[2] > 0.3 and pb[2] > 0.3:
                color = (255, 90, 60) if a.endswith('_d') or b.endswith('_d') else (60, 170, 255)
                d.line([tuple(pa[:2]), tuple(pb[:2])], fill=color, width=g * 2)
        for i in range(17):
            if k[i, 2] > 0.3:
                d.ellipse([k[i, 0] - g * 2, k[i, 1] - g * 2, k[i, 0] + g * 2, k[i, 1] + g * 2], fill=(255, 255, 0))
        fotos.append(im)
    col = min(6, len(fotos))
    w, h = max(f.width for f in fotos), max(f.height for f in fotos)
    out = Image.new('RGB', (col * w, math.ceil(len(fotos) / col) * h), 'white')
    for i, f in enumerate(fotos):
        out.paste(f, ((i % col) * w, (i // col) * h))
    out.save(salida, quality=88)
    return salida


def carpeta_marioneta(m):
    for c in (m, os.path.join('modelos-3d', m)):
        if c and os.path.isfile(os.path.join(c, 'marioneta.json')):
            return c
    raise SystemExit(f'No encuentro la marioneta «{m}»: pon su id de modelos-3d/ o la ruta de su carpeta.')


def copiar_movimiento(sesion, video, nombre, marioneta=None, desde=0.0, hasta=None, en_sitio=False, repite=True, fuerza=1.0, salida=None, partes='todo'):
    """Copia el movimiento de la persona del video. Con `marioneta`, lo guarda como una animación más suya."""
    import re
    if not re.match(r'^[a-z0-9_-]{2,40}$', nombre or ''):
        raise SystemExit('El --nombre de la animación: minúsculas, números, guiones (bailar, paso-lado, saludo-2…).')
    tiempos, puntos, fps, tam, chicos = leer_esqueletos(sesion, video, desde or 0.0, hasta)
    largos = None
    if marioneta:
        with open(os.path.join(carpeta_marioneta(marioneta), 'marioneta.json'), encoding='utf-8') as f:
            M = json.load(f)
        pz = {p['nombre']: p for p in M['piezas']}
        tiene = lambda a, b: pz.get(a, {}).get('largo') and pz.get(b, {}).get('largo')
        # del hombro al codo y del codo a la muñeca (el antebrazo llega a la punta de la mano); de la cadera a la rodilla y
        # de la rodilla al tobillo (la pierna llega a la suela)
        largos = {f'brazo_{s}': (pz[f'brazo_{s}']['largo'], pz[f'antebrazo_{s}']['largo'] * 0.78) for s in ('d', 'i') if tiene(f'brazo_{s}', f'antebrazo_{s}')}
        largos.update({f'muslo_{s}': (pz[f'muslo_{s}']['largo'], pz[f'pierna_{s}']['largo'] * 0.88) for s in ('d', 'i') if tiene(f'muslo_{s}', f'pierna_{s}')})
        # ¿tiene dibujo de la pierna en escorzo (rodilla hacia la cámara)?
        for s in ('d', 'i'):
            if any('frente_' + s in (r.get('cuando') or {}) for r in pz.get(f'muslo_{s}', {}).get('reemplazos', [])):
                largos[f'_frente_{s}'] = True
        alto_px = (M.get('suelo') or 0) - (M.get('arriba') or 0)
        if alto_px > 0 and 'muslo_d' in largos:
            largos['_pierna_altos'] = sum(largos['muslo_d']) / alto_px
    poses, alto = a_marioneta(tiempos, puntos, en_sitio, fuerza, largos)
    if partes == 'arriba':  # gestos: brazos, torso y cabeza (la persona puede estar sentada); las piernas quedan como estén
        poses = [{n: v for n, v in p.items() if n.split('_')[0] in ('brazo', 'codo', 'torso', 'cabeza')} for p in poses]
    elif partes == 'abajo':
        poses = [{n: v for n, v in p.items() if n.split('_')[0] in ('muslo', 'rodilla', 'sube', 'frente', 'y', 'x')} for p in poses]
    anim = {'d': round(float(tiempos[-1]), 3), 'repite': bool(repite), 'curva': True, 'copiada_de': os.path.basename(video), 'k': a_claves(tiempos, poses)}
    vista = hoja(chicos, salida or f'esqueleto-{nombre}.jpg')
    vis = {n: round(float(np.ptp([p.get(n, 0) for p in poses])), 1) for n in sorted(poses[0])}
    r = {'animacion': nombre, 'dura': anim['d'], 'claves': len(anim['k']), 'cuadros': len(tiempos), 'hoja_esqueleto': os.path.abspath(vista),
         'cuanto_se_mueve': vis}
    if marioneta:
        c = carpeta_marioneta(marioneta)
        ruta = os.path.join(c, 'marioneta.json')
        with open(ruta, encoding='utf-8') as f:
            M = json.load(f)
        M.setdefault('animaciones', {})[nombre] = anim
        with open(ruta, 'w', encoding='utf-8') as f:
            json.dump(M, f, ensure_ascii=False)
        # el modelo.js de la carpeta, al día (es la copia de motor3d/marioneta.js)
        plantilla = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'motor3d', 'marioneta.js')
        if os.path.isfile(plantilla):
            with open(plantilla, encoding='utf-8') as f, open(os.path.join(c, 'modelo.js'), 'w', encoding='utf-8') as g:
                g.write(f.read())
        r['guardada_en'] = os.path.abspath(ruta)
        r['uso'] = f"actuar(m, t, [[0, '{nombre}']]) o m.accion('{nombre}'). Revísala con crear_3d hacer:'movimiento' antes del video."
    else:
        r['animacion_json'] = anim
    return r


# >>> banco de pruebas de una marioneta
ACCIONES_MARIONETA = ['quieto', 'caminar', 'correr', 'saludar', 'hablar', 'senalar', 'celebrar', 'saltar', 'asentir', 'negar',
                      'enojarse', 'llorar', 'asustarse', 'sorprenderse', 'pensar', 'bailar', 'dormir']
# lo que dura cada una de las de fábrica (marioneta.js) y si se repite
_DURA = {'quieto': (3.2, 1), 'caminar': (0.9, 1), 'correr': (0.5, 1), 'saludar': (1.2, 1), 'hablar': (2.4, 1), 'senalar': (1, 0),
         'celebrar': (0.8, 1), 'saltar': (1.1, 0), 'asentir': (1, 1), 'negar': (1, 1), 'enojarse': (1.4, 1), 'llorar': (2, 1),
         'asustarse': (1, 0), 'sorprenderse': (0.8, 0), 'pensar': (2.4, 1), 'bailar': (1, 1), 'dormir': (3, 1)}


def codigo_banco(M, id_, acciones=None):
    """La escena que pone a la marioneta a hacer todo lo que sabe, una cosa tras otra (y, si tiene perfil, caminar y correr
    de lado, de ida y de vuelta). Devuelve (código, tabla [(desde, hasta, qué)], duración)."""
    propias = list((M.get('animaciones') or {}).keys())
    lista = acciones or [a for a in ACCIONES_MARIONETA if a not in ('caminar', 'correr')] + propias
    pasos, tabla, t, x = [], [], 0.0, 0.0
    for a in lista:
        d, rep = _DURA.get(a, (None, 1))
        if d is None:
            an = M['animaciones'][a]
            d, rep = float(an['d']), 1 if an.get('repite', True) else 0
        largo = max(1.6, d * (2 if rep and d < 1.5 else 1)) if rep else d + 0.7
        largo = round(min(largo, 9.0), 2)
        pasos.append(f"[{t:.2f}, '{a}']")
        tabla.append((t, t + largo, a))
        t += largo
    # caminar y correr: de frente (hacia la cámara y de vuelta) y, si tiene perfil, de lado
    for a, d, dx, dz in (('caminar', 2.4, 0, 0.9), ('caminar', 2.4, 0, -0.9), ('caminar', 2.6, 1.6, 0), ('caminar', 2.6, -1.6, 0), ('correr', 1.6, 1.6, 0), ('correr', 1.6, -1.6, 0)):
        if dx and not M.get('perfil') and a == 'correr':
            continue
        lado = 'de lado' if dx else 'de frente'
        x2 = x + dx
        z2 = dz if dz > 0 else 0
        pasos.append(f"[{t:.2f}, '{a}', [{x2:.2f}, 0, {z2:.2f}]]")
        tabla.append((t, t + d, f'{a} {lado}'))
        t += d
        x = x2
    pasos.append(f"[{t:.2f}, 'quieto', null]")
    tabla.append((t, t + 1.0, 'quieto (al llegar)'))
    t += 1.0
    codigo = ("luces(escena, { cielo: '#efe6d6' })\n"
              "const suelo = new THREE.Mesh(new THREE.PlaneGeometry(40, 12), new THREE.MeshBasicMaterial({ color: '#ddd0b6' })); suelo.rotation.x = -Math.PI / 2; escena.add(suelo)\n"
              f"const m = await modelo({json.dumps(id_)}, {{ alto: 1.4 }}); escena.add(m.objeto)\n"
              "return (t) => {\n"
              f"  actuar(m, t, [{', '.join(pasos)}])\n"
              "  const p = m.objeto.position; camara.position.set(p.x, 0.85, p.z + 3.2); camara.lookAt(p.x, 0.72, p.z)\n"
              "}\n")
    return codigo, tabla, round(t, 2)


def anotar_banco(informe, tabla):
    """Pone al lado de cada momento del informe qué estaba haciendo («3.5–3.8 s» → «3.5–3.8 s: saludar»)."""
    import re as _re

    def que(t):
        for a, b, n in tabla:
            if a <= t < b:
                return n
        return tabla[-1][2] if tabla else ''

    def pon(m):
        a = float(m.group(1))
        b = float(m.group(2)) if m.group(2) else a
        n1, n2 = que(a), que(b)
        return f"{m.group(0)} [{n1}{'' if n1 == n2 else ' → ' + n2}]"
    texto = _re.sub(r'(\d+(?:\.\d+)?)(?:–(\d+(?:\.\d+)?))? s\b', pon, informe)
    guia = '\n'.join(f'  {a:5.1f}–{b:5.1f} s  {n}' for a, b, n in tabla)
    return texto + '\n\nQué hace en cada momento:\n' + guia
# <<< banco de pruebas
