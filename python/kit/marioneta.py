"""Marionetas 2.5D (solo para personajes planos: papel recortado, 2D de colores planos; uno con volumen se ve mal
desarmado y va mejor en 3D): un personaje de cuerpo entero, de frente y en pose A (brazos separados del cuerpo, piernas un poco
abiertas), recortado sin fondo, se parte en piezas con articulaciones (cabeza, torso, brazo, antebrazo, muslo, pierna) para
moverlo como un títere de recortes dentro del motor 3D (`modelo('<id>')` y `actuar`, como un personaje 3D).

Lo que decide cada corte:
- La ropa que cuelga (falda, delantal, abrigo, vestido) va con el torso: las piernas empiezan donde la silueta se parte en
  dos. Lo de la pierna que queda tapado se rellena hacia la cadera, para que al dar un paso no se vea un hueco.
- Un brazo es lo que está fuera del torso y cerca del hueso del brazo; cada pieza lleva un disco de más en su articulación
  (dibujado encima del padre), así al girar no se abre un hueco.
- Las caras: la misma imagen con otra expresión (Nano Banana, «cambia solo la expresión»); de cada una se toma la cabeza
  con la silueta de la original, alineada.
"""
import json
import re
import math
import os

import numpy as np
from PIL import Image, ImageDraw

LADOS = ('d', 'i')
# El orden de dibujo (de atrás hacia delante): las piernas detrás del torso (la falda las tapa), los brazos delante.
# la cabeza va DETRÁS del torso, como en un títere de papel: su cuello se esconde bajo el cuello de la ropa
ORDEN = {'muslo': 1, 'pierna': 2, 'pie': 2.2, 'cabeza': 2.5, 'torso': 3, 'brazo': 6, 'antebrazo': 7}
# color con que se tapan los huecos que dejó el quitar fondo dentro de una pieza (ropa verde que se llevó el croma)
RELLENO = '#2f4a7a'


def tapar_huecos(im, color=None, minimo=0.002):
    """Una pieza recortada con croma pierde lo verde que tenía dentro (una falda verde queda hueca). Los huecos cerrados
    (rodeados de la pieza) se pintan de `color` con grano de papel. Devuelve (imagen, píxeles tapados)."""
    import cv2
    a = np.array(im.convert('RGBA'))
    llena = (a[..., 3] > 127).astype(np.uint8)
    h, w = llena.shape
    fuera = np.zeros((h + 2, w + 2), np.uint8)
    lienzo = np.pad(1 - llena, 1, constant_values=1).astype(np.uint8)
    cv2.floodFill(lienzo, None, (0, 0), 2)
    hueco = (lienzo[1:-1, 1:-1] == 1).astype(np.uint8)
    n, et, st, _ = cv2.connectedComponentsWithStats(hueco, 8)
    area = max(1, int(llena.sum()))
    tapar = np.zeros_like(hueco, bool)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] >= minimo * area:
            tapar |= et == i
    if not tapar.any():
        return im, 0
    tapar = cv2.dilate(tapar.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & (a[..., 3] < 250)
    c = np.array([int((color or RELLENO).lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)], np.float32)
    ruido = np.random.default_rng(3).normal(0, 5, (h, w, 1)).astype(np.float32)
    pinta = np.clip(c + ruido, 0, 255)
    k = (a[..., 3:4] / 255.0)
    a[..., :3] = np.where(tapar[..., None], a[..., :3] * k + pinta * (1 - k), a[..., :3]).astype(np.uint8)
    a[..., 3] = np.where(tapar, 255, a[..., 3])
    return Image.fromarray(a), int(tapar.sum())
NECESARIOS = ['nariz', 'hombro_d', 'hombro_i', 'codo_d', 'codo_i', 'muneca_d', 'muneca_i', 'cadera_d', 'cadera_i',
              'rodilla_d', 'rodilla_i', 'tobillo_d', 'tobillo_i']
# Las caras que se le piden de entrada (nombre: lo que se pide). «Ojos cerrados» es su parpadeo; «Boca abierta», su habla.
CARAS = {
    'Feliz': 'una sonrisa grande y alegre',
    'Triste': 'triste, con las cejas caídas y la boca hacia abajo',
    'Enojado': 'enojado, con el ceño fruncido y los dientes apretados',
    'Sorprendido': 'sorprendido, con los ojos muy abiertos y la boca en O',
    'Asustado': 'asustado, con los ojos muy abiertos y la boca temblorosa',
    'Pensativo': 'pensativo, mirando hacia arriba, con la boca de lado',
    'Ojos cerrados': 'la misma expresión neutra pero con los ojos cerrados (un parpadeo)',
    'Boca abierta': 'la misma expresión neutra pero con la boca abierta, como a mitad de una palabra',
}
# Qué cara pone en cada animación (si la tiene): [[segundo, cara], …].
GESTOS = {
    'saludar': [[0, 'Feliz']], 'celebrar': [[0, 'Feliz']], 'bailar': [[0, 'Feliz']], 'saltar': [[0, 'Feliz']],
    'enojarse': [[0, 'Enojado']], 'llorar': [[0, 'Triste']], 'asustarse': [[0, 'Asustado'], [0.6, 'Sorprendido']],
    'pensar': [[0, 'Pensativo']], 'sorprenderse': [[0, 'Sorprendido']], 'dormir': [[0, 'Ojos cerrados']],
}


def _p(puntos, k):
    v = puntos.get(k)
    return None if v is None or (len(v) > 2 and v[2] < 0.15) else (float(v[0]), float(v[1]))


def _medio(a, b, k=0.5):
    return (a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)


def _dist_seg(xx, yy, a, b):
    vx, vy = b[0] - a[0], b[1] - a[1]
    l2 = vx * vx + vy * vy or 1e-6
    t = np.clip(((xx - a[0]) * vx + (yy - a[1]) * vy) / l2, 0, 1)
    return np.hypot(xx - (a[0] + t * vx), yy - (a[1] + t * vy))


def _ancho(mascara, a, b, k=0.5):
    """Lo ancho de la silueta de través al hueso a→b, en el punto k del hueso."""
    mx, my = _medio(a, b, k)
    vx, vy = b[0] - a[0], b[1] - a[1]
    largo = math.hypot(vx, vy) or 1
    nx, ny = -vy / largo, vx / largo
    alto, ancho = mascara.shape
    n = 1
    for s in (1, -1):
        for d in range(1, int(largo * 1.5) + 2):
            x, y = int(round(mx + s * nx * d)), int(round(my + s * ny * d))
            if not (0 <= x < ancho and 0 <= y < alto) or not mascara[y, x]:
                break
            n += 1
    return max(4, n)


def _en_silueta(mascara, p, radio=12):
    """El punto de la silueta más cercano a p (un punto del esqueleto puede caer justo fuera)."""
    x, y = int(round(p[0])), int(round(p[1]))
    alto, ancho = mascara.shape
    if 0 <= x < ancho and 0 <= y < alto and mascara[y, x]:
        return x, y
    y0, y1, x0, x1 = max(0, y - radio), min(alto, y + radio + 1), max(0, x - radio), min(ancho, x + radio + 1)
    ys, xs = np.nonzero(mascara[y0:y1, x0:x1])
    if not len(xs):
        return None
    i = np.argmin((xs + x0 - x) ** 2 + (ys + y0 - y) ** 2)
    return int(xs[i] + x0), int(ys[i] + y0)


def _reposo(a, b):
    """Hacia dónde apunta el hueso a→b: grados desde «colgando hacia abajo», positivos contra el reloj en pantalla."""
    return math.degrees(math.atan2(b[0] - a[0], b[1] - a[1]))


def armar(im, puntos, carpeta, nombre='personaje', partes=None):
    """Parte la imagen en piezas y deja en `carpeta`: piezas/*.png, marioneta.json y revision.jpg (cada pieza de un
    color, con sus articulaciones, para revisar el corte). Devuelve lo que escribió en marioneta.json.

    `partes` (lo mejor): {cabeza, torso, brazo_d, brazo_i, pierna_d, pierna_i: imagen} cada parte completa y sola, en la
    misma posición que en la imagen (Nano Banana, ver `pedido_de_partes`), con lo que la ropa o el cuerpo le tapaban ya
    dibujado. Entonces no se adivina el corte: solo se parte cada brazo en el codo y cada pierna en la rodilla."""
    import cv2
    im = im.convert('RGBA')
    a = np.asarray(im)
    alto, ancho = a.shape[:2]
    mascara = a[..., 3] > 127
    if mascara.sum() < 500:
        raise SystemExit('La imagen no tiene a nadie: hace falta el personaje recortado (sin fondo).')
    P = {k: _p(puntos, k) for k in puntos}
    faltan = [k for k in NECESARIOS if not P.get(k)]
    if faltan:
        raise SystemExit('No encontré ' + ', '.join(faltan) + ' en la imagen. Hace falta el personaje de cuerpo entero, de frente y '
                         'en pose A; o corrige el esqueleto con --puntos {"rodilla_d": [x, y], …} (en fracción de la imagen).')
    ys, xs = np.nonzero(mascara)
    arriba, suelo = int(ys.min()), int(ys.max())
    for s in LADOS:
        if not P.get(f'mano_{s}'):
            P[f'mano_{s}'] = _medio(P[f'codo_{s}'], P[f'muneca_{s}'], 1.35)
        if not P.get(f'punta_{s}'):
            P[f'punta_{s}'] = (P[f'tobillo_{s}'][0], float(suelo))
    cuello = _medio(P['hombro_d'], P['hombro_i'])
    pelvis = _medio(P['cadera_d'], P['cadera_i'])
    barbilla = _medio(P['nariz'], cuello, 0.62)
    huesos = {'torso': (cuello, pelvis), 'cabeza': (P['nariz'], (P['nariz'][0], float(arriba)))}
    for s in LADOS:
        huesos[f'brazo_{s}'] = (P[f'hombro_{s}'], P[f'codo_{s}'])
        huesos[f'antebrazo_{s}'] = (P[f'codo_{s}'], P[f'mano_{s}'])
        huesos[f'muslo_{s}'] = (P[f'cadera_{s}'], P[f'rodilla_{s}'])
        huesos[f'pierna_{s}'] = (P[f'rodilla_{s}'], _medio(P[f'tobillo_{s}'], P[f'punta_{s}']))
    largo_cuerpo = float(suelo - arriba)
    # el grueso del brazo: lo más delgado que se mide a lo largo (donde no toca el cuerpo), entre 3 % y 8 % del alto
    medidas = sorted(_ancho(mascara, *huesos[f'{p}_{s}'], k) for s in LADOS for p in ('brazo', 'antebrazo') for k in (0.3, 0.5, 0.7))
    r_brazo = float(np.clip(np.median(medidas[:4]) / 2 * 1.15, 0.03 * largo_cuerpo, 0.08 * largo_cuerpo))
    radio = {k: r_brazo for k in huesos if k.startswith(('brazo', 'antebrazo'))}
    for s in LADOS:
        for p in ('muslo', 'pierna'):
            radio[f'{p}_{s}'] = float(np.clip(_ancho(mascara, *huesos[f'{p}_{s}']) / 2, 0.025 * largo_cuerpo, 0.1 * largo_cuerpo))
    radio['torso'] = math.dist(P['hombro_d'], P['hombro_i']) / 2
    fila = mascara[int(P['nariz'][1])]
    nx_ = int(P['nariz'][0])
    izq = nx_
    while izq > 0 and fila[izq - 1]:
        izq -= 1
    der = nx_
    while der < ancho - 1 and fila[der + 1]:
        der += 1
    radio['cabeza'] = max(6.0, (der - izq) / 2)
    yy, xx = np.mgrid[0:alto, 0:ancho].astype(np.float32)
    nombres = list(huesos)
    ind = {k: i for i, k in enumerate(nombres)}
    d = {k: _dist_seg(xx, yy, *huesos[k]) for k in nombres}
    etiqueta = np.full((alto, ancho), ind['torso'], np.int32)

    # las piernas: desde donde la silueta se parte en dos (lo que cuelga junto, falda o delantal, es del torso)
    rodillas = {s: _en_silueta(mascara, P[f'rodilla_{s}']) for s in LADOS}
    tobillos = {s: _en_silueta(mascara, P[f'tobillo_{s}']) for s in LADOS}
    corte, comp = None, None
    y_desde = int(pelvis[1])
    y_hasta = int(min(P['rodilla_d'][1], P['rodilla_i'][1]))
    if all(rodillas.values()) and all(tobillos.values()):
        for y in range(y_desde, max(y_desde + 1, y_hasta), 2):
            n, cc = cv2.connectedComponents(mascara[y:].astype(np.uint8), connectivity=4)
            de = {s: {cc[q[1] - y, q[0]] for q in (rodillas[s], tobillos[s]) if q[1] >= y} for s in LADOS}
            if all(de.values()) and not (de['d'] & de['i']) and 0 not in de['d'] | de['i']:
                corte, comp = y, (cc, de)
                break
    pierna = np.zeros((alto, ancho), bool)
    if corte is not None:
        cc, de = comp
        for s in LADOS:
            m = np.zeros((alto, ancho), bool)
            m[corte:] = np.isin(cc, list(de[s]))
            etiqueta[m] = np.where(d[f'muslo_{s}'] - radio[f'muslo_{s}'] < d[f'pierna_{s}'] - radio[f'pierna_{s}'],
                                   ind[f'muslo_{s}'], ind[f'pierna_{s}'])[m]
            pierna |= m
    else:
        # piernas pegadas: cada una es su lado de la línea del medio, desde un poco bajo la cadera
        corte = int(pelvis[1] + 0.2 * (y_hasta - pelvis[1]))
        bajo = yy >= corte
        for s, lado in (('d', xx < pelvis[0]), ('i', xx >= pelvis[0])):
            m = bajo & lado & mascara
            etiqueta[m] = np.where(d[f'muslo_{s}'] < d[f'pierna_{s}'], ind[f'muslo_{s}'], ind[f'pierna_{s}'])[m]
            pierna |= m

    # la cabeza: lo que está sobre la barbilla, a lo ancho de la cabeza
    cabeza = (yy < barbilla[1]) & (np.abs(xx - P['nariz'][0]) <= radio['cabeza'] * 1.3)
    etiqueta[cabeza] = ind['cabeza']

    # los brazos: un tubo alrededor de cada hueso (más ancho en la mano); lo que no es pierna
    brazo = np.zeros((alto, ancho), bool)
    for s in LADOS:
        sup = d[f'brazo_{s}'] <= r_brazo
        mano = (xx - P[f'mano_{s}'][0]) ** 2 + (yy - P[f'mano_{s}'][1]) ** 2 <= (r_brazo * 1.7) ** 2
        ant = (d[f'antebrazo_{s}'] <= r_brazo * 1.1) | mano
        etiqueta[sup & ~pierna & ~(cabeza & ~ant)] = ind[f'brazo_{s}']
        etiqueta[ant & ~sup & ~pierna] = ind[f'antebrazo_{s}']
        brazo |= (sup | ant) & ~pierna
    etiqueta[~mascara] = -1
    # lo del torso que tapaba un brazo pegado: se rellena (al levantar el brazo, no queda un hueco)
    adentro = lambda p, q, k: (p[0] + (q[0] - p[0]) * k, p[1])
    casco = np.array([adentro(P['hombro_d'], cuello, 0.35), adentro(P['hombro_i'], cuello, 0.35),
                      (P['cadera_i'][0] + radio['muslo_i'] * 0.6, P['cadera_i'][1]),
                      (P['cadera_d'][0] - radio['muslo_d'] * 0.6, P['cadera_d'][1])], np.int32)
    dentro = np.zeros((alto, ancho), np.uint8)
    cv2.fillPoly(dentro, [casco], 1)
    tapado = (dentro > 0) & brazo & mascara
    # las piezas, con un disco de más en su articulación
    padres = {'torso': None, 'cabeza': 'torso'}
    pivotes = {'torso': pelvis, 'cabeza': _medio(barbilla, cuello, 0.5)}
    for s in LADOS:
        padres.update({f'brazo_{s}': 'torso', f'antebrazo_{s}': f'brazo_{s}', f'muslo_{s}': 'torso', f'pierna_{s}': f'muslo_{s}'})
        pivotes.update({f'brazo_{s}': P[f'hombro_{s}'], f'antebrazo_{s}': P[f'codo_{s}'],
                        f'muslo_{s}': P[f'cadera_{s}'], f'pierna_{s}': P[f'rodilla_{s}']})
    os.makedirs(os.path.join(carpeta, 'piezas'), exist_ok=True)
    piezas = []
    mascaras = {}
    for k in nombres:
        m = etiqueta == ind[k]
        padre = padres[k]
        px, py = pivotes[k]
        # sin su articulación a la vista (una pierna bajo la falda) no lleva disco: se rellena hacia arriba
        propia = m & ((xx - px) ** 2 + (yy - py) ** 2 <= (radio.get(k, 0) * 1.5) ** 2)
        if padre and k != 'cabeza' and propia.any():
            r = radio[k] * (1.05 if k.startswith(('antebrazo', 'pierna')) else 1.0)
            disco = (xx - px) ** 2 + (yy - py) ** 2 <= r * r
            m = m | (disco & mascara & ((etiqueta == ind[padre]) | (etiqueta == ind[k])))
        mascaras[k] = m
    # lo de la pierna tapado por la ropa: se rellena hacia la cadera con su primera fila visible
    piezas_img = {}
    for k in nombres:
        piezas_img[k] = np.zeros_like(a)
        piezas_img[k][mascaras[k]] = a[mascaras[k]]
    if tapado.any():
        relleno = cv2.inpaint(np.ascontiguousarray(a[..., :3]), ((etiqueta != ind['torso']) | tapado).astype(np.uint8) * 255, 9, cv2.INPAINT_TELEA)
        piezas_img['torso'][tapado, :3] = relleno[tapado]
        piezas_img['torso'][tapado, 3] = 255
        mascaras['torso'] = mascaras['torso'] | tapado
    for s in LADOS:
        k = f'muslo_{s}'
        m = mascaras[k]
        filas = np.nonzero(m.any(1))[0]
        if not len(filas):
            continue
        y0 = int(filas.min()) + 2
        y_cadera = int(P[f'cadera_{s}'][1] - radio[k] * 0.5)
        if y0 - y_cadera > 3:
            cols = np.nonzero(m[y0])[0]
            if len(cols):
                # una franja de su tela, repetida en espejo hacia arriba (no rayas estiradas)
                y1 = min(int(filas.max()), y0 + 10)
                b = max(2, min(18, int(filas.max()) - y1))
                cols = cols[m[y1:y1 + b][:, cols].all(0)]
                franja = piezas_img[k][y1:y1 + b][:, cols]
                for y in range(max(0, y_cadera), y0):
                    j = (y0 - y) % (2 * b)
                    piezas_img[k][y, cols] = franja[j if j < b else 2 * b - 1 - j]
                    mascaras[k][y, cols] = True
    if partes:
        _usar_partes(partes, (ancho, alto), nombres, d, radio, pivotes, piezas_img, mascaras, xx, yy, ref=im, huesos=huesos, mascara=mascara)
        # lo de la pierna sobre el ruedo que se saldría del torso no se ve en la imagen: fuera
        for k in ('muslo_d', 'muslo_i', 'pierna_d', 'pierna_i'):
            if k in mascaras and 'torso' in mascaras:
                # con margen bajo el ruedo: sin él queda una raya vacía entre el ruedo y la rodilla
                import cv2
                tapa = cv2.dilate(mascaras['torso'].astype(np.uint8), np.ones((15, 15), np.uint8)).astype(bool)
                fuera = (yy < corte - 12) & ~tapa
                mascaras[k] = mascaras[k] & ~fuera
                piezas_img[k][fuera] = 0
    for k in nombres:
        m = mascaras[k]
        if not m.any():
            continue
        ys_, xs_ = np.nonzero(m)
        x0, y0, x1, y1 = int(xs_.min()), int(ys_.min()), int(xs_.max()) + 1, int(ys_.max()) + 1
        Image.fromarray(piezas_img[k][y0:y1, x0:x1]).save(os.path.join(carpeta, 'piezas', f'{k}.png'))
        tipo = k.split('_')[0]
        pieza = {'nombre': k, 'archivo': f'piezas/{k}.png', 'caja': [x0, y0, x1 - x0, y1 - y0], 'padre': padres[k],
                 'pivote': [round(pivotes[k][0], 1), round(pivotes[k][1], 1)], 'orden': ORDEN[tipo]}
        if k in huesos and tipo not in ('torso', 'cabeza'):
            pieza['reposo'] = round(_reposo(*huesos[k]), 1)
            pieza['largo'] = round(math.dist(*huesos[k]), 1)
        piezas.append(pieza)
    datos = {'nombre': nombre, 'ancho_px': ancho, 'alto_px': suelo - arriba, 'arriba': arriba, 'suelo': suelo,
             'centro_x': round(pelvis[0], 1), 'piezas': piezas, 'caras': {}, 'cabeza_mascara': 'piezas/cabeza.png',
             'rodillas': True}
    with open(os.path.join(carpeta, 'marioneta.json'), 'w', encoding='utf8') as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    _revision(a, etiqueta, nombres, pivotes, os.path.join(carpeta, 'revision.jpg'), corte)
    return datos


COLORES = [(230, 80, 80), (80, 160, 230), (240, 200, 60), (120, 210, 120), (200, 110, 220), (250, 150, 70),
           (90, 220, 210), (240, 120, 170), (160, 160, 255), (180, 230, 90)]


PARTES = {
    'cabeza': 'solo la cabeza (con el pelo y el cuello hasta la barbilla)',
    'torso': 'solo el torso con su ropa, sin la cabeza, sin los brazos y sin las piernas (lo que los brazos tapaban, dibújalo completo)',
    'brazo_d': 'solo el brazo derecho del personaje (el que se ve a la izquierda de la imagen), completo desde el hombro hasta la punta de los dedos, con su manga',
    'brazo_i': 'solo el brazo izquierdo del personaje (el que se ve a la derecha de la imagen), completo desde el hombro hasta la punta de los dedos, con su manga',
    'pierna_d': 'solo la pierna derecha del personaje (la que se ve a la izquierda de la imagen), completa desde la cadera hasta el zapato, aunque la ropa la tape: dibuja la parte tapada',
    'pierna_i': 'solo la pierna izquierda del personaje (la que se ve a la derecha de la imagen), completa desde la cadera hasta el zapato, aunque la ropa la tape: dibuja la parte tapada',
}


def pedido_de_partes(imagen, nombre):
    """La lista para `medios` que pide cada parte suelta del personaje, en su misma posición, sin fondo (en paralelo)."""
    return [{'nombre': f'{nombre}-parte-{k}', 'tipo': 'imagen', 'ref': [imagen], 'recorte': True,
             'prompt': (f'Edita la primera imagen: deja {v}, exactamente en la misma posición, con el mismo tamaño y el mismo '
                        'estilo de dibujo; todo lo demás del personaje se quita. No muevas, no amplíes ni recortes nada; el '
                        'mismo lienzo. Sin texto.')}
            for k, v in PARTES.items()]


def _recortada(im):
    a = np.asarray(im.convert('RGBA'))
    ys, xs = np.nonzero(a[..., 3] > 127)
    if not len(xs):
        return None
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def buscar_en(ref, pieza, escalas=None):
    """Dónde y a qué escala calza `pieza` (RGBA, sin fondo) dentro de `ref` (RGBA): sin girarla. Devuelve la pieza puesta
    en el lienzo de la referencia (RGBA del mismo tamaño). Sirve para un torso o una cabeza sueltos, o el personaje entero
    con otra cara."""
    import cv2
    R = np.asarray(ref.convert('RGBA'))
    T = _recortada(pieza)
    if T is None:
        return None
    fondo = np.array([255, 0, 255], np.float32)
    def plano(x):
        al = x[..., 3:4].astype(np.float32) / 255
        return (x[..., :3] * al + fondo * (1 - al)).astype(np.float32)
    mejor = None
    for f, lista in ((360 / R.shape[0], escalas if escalas is not None else np.geomspace(0.2, 3.0, 48)), (None, None)):
        if f is None:
            f = min(1.0, 900 / R.shape[0])
            s0 = mejor[1]
            lista = s0 * np.linspace(0.94, 1.06, 9)
            mejor = None
        Rs = cv2.resize(R, None, fx=f, fy=f, interpolation=cv2.INTER_AREA)
        base = plano(Rs)
        for s in lista:
            tw, th = int(T.shape[1] * s * f), int(T.shape[0] * s * f)
            if tw < 6 or th < 6 or tw > Rs.shape[1] or th > Rs.shape[0]:
                continue
            Ts = cv2.resize(T, (tw, th), interpolation=cv2.INTER_AREA)
            m = (Ts[..., 3] > 127).astype(np.float32)
            if m.sum() < 20:
                continue
            res = cv2.matchTemplate(base, Ts[..., :3].astype(np.float32), cv2.TM_SQDIFF, mask=np.repeat(m[..., None], 3, 2))
            v, _, loc, _ = cv2.minMaxLoc(res)
            v /= m.sum()
            if mejor is None or v < mejor[0]:
                mejor = (v, s, loc, f)
    _, s, loc, f = mejor
    tw, th = int(round(T.shape[1] * s)), int(round(T.shape[0] * s))
    lienzo = Image.new('RGBA', (R.shape[1], R.shape[0]))
    lienzo.paste(Image.fromarray(T).resize((tw, th), Image.LANCZOS), (int(round(loc[0] / f)), int(round(loc[1] / f))))
    return lienzo


def _eje(a):
    """Los dos extremos de una pieza alargada (brazo, pierna) a lo largo de su eje; el de arriba primero."""
    ys, xs = np.nonzero(a[..., 3] > 127)
    p = np.stack([xs, ys], 1).astype(np.float64)
    c = p.mean(0)
    _, _, v = np.linalg.svd(p - c, full_matrices=False)
    e = v[0] if v[0][1] >= 0 else -v[0]
    t = (p - c) @ e
    return c + e * t.min(), c + e * t.max()


def poner_en_hueso(ref_tam, pieza, arriba, abajo, grueso=None):
    """Pone una parte alargada (como la haya dibujado Nano Banana: recta, girada, de otro tamaño) sobre su hueso: su
    extremo de arriba en `arriba` y el de abajo en `abajo` (escala, giro y lugar)."""
    import cv2
    a = np.asarray(pieza.convert('RGBA'))
    if (a[..., 3] > 127).sum() < 50:
        return None
    p0, p1 = _eje(a)
    q0, q1 = np.array(arriba, np.float64), np.array(abajo, np.float64)
    u, w = p1 - p0, q1 - q0
    s = np.linalg.norm(w) / max(1e-6, np.linalg.norm(u))
    ang = math.atan2(w[1], w[0]) - math.atan2(u[1], u[0])
    # a lo ancho, como el de la imagen (`grueso`, en píxeles de la referencia): Banana suele dibujarlo más grueso
    e = u / max(1e-6, np.linalg.norm(u))
    n = np.array([-e[1], e[0]])
    ancho_k = 1.0
    if grueso:
        ys, xs = np.nonzero(a[..., 3] > 127)
        q = np.stack([xs, ys], 1) - p0
        t, w_ = q @ e, q @ n
        tramo = (t > 0.55 * np.linalg.norm(u)) & (t < 0.8 * np.linalg.norm(u))
        if tramo.sum() > 20:
            ancho_pieza = np.percentile(w_[tramo], 95) - np.percentile(w_[tramo], 5)
            ancho_k = float(np.clip(grueso / max(1.0, ancho_pieza * s), 0.65, 1.25))
    # primero se aplasta a lo ancho de la pieza (sobre su eje), luego escala, giro y lugar
    A = np.outer(e, e) + ancho_k * np.outer(n, n)
    R = s * np.array([[math.cos(ang), -math.sin(ang)], [math.sin(ang), math.cos(ang)]])
    M = np.zeros((2, 3))
    M[:, :2] = R @ A
    M[:, 2] = q0 - M[:, :2] @ p0
    out = cv2.warpAffine(a, M, ref_tam, flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
    return Image.fromarray(out)


def _union_de_papel(a, m, cerca, pivotes, arriba, abajo, huesos):
    """Codo o rodilla como en un títere de papel: las dos piezas terminan en un círculo centrado en el pivote (del ancho del
    miembro), con su borde blanco; la de abajo va encima y gira sobre él sin que se vea el corte ni se abra una ranura."""
    import cv2
    h, w = m.shape
    px, py = pivotes[abajo]
    (x0, y0), (x1, y1) = huesos[abajo][0][:2], huesos[abajo][1][:2]
    e = np.array([x1 - x0, y1 - y0], float)
    e /= max(1e-6, np.linalg.norm(e))
    n = np.array([-e[1], e[0]])
    # el ancho del miembro en la unión, de través al hueso; el pivote va al medio
    lados = []
    for sg in (-1, 1):
        k = 0
        while k < w:
            x, y = int(round(px + sg * n[0] * (k + 1))), int(round(py + sg * n[1] * (k + 1)))
            if not (0 <= x < w and 0 <= y < h) or not m[y, x]:
                break
            k += 1
        lados.append(k)
    cx, cy = px + n[0] * (lados[1] - lados[0]) / 2, py + n[1] * (lados[1] - lados[0]) / 2
    r = max(4.0, (lados[0] + lados[1]) / 2 * 0.97)
    pivotes[abajo] = (round(float(cx), 1), round(float(cy), 1))
    yy, xx = np.mgrid[0:h, 0:w]
    disco = (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r
    # de qué lado del pivote queda cada pieza (a lo largo del hueso de abajo)
    lado = (xx - cx) * e[0] + (yy - cy) * e[1]
    sup = (m & (lado < 0) & cerca) | disco
    inf = (m & (lado >= 0) & ~(cerca & (lado < 0))) | disco
    # lo del disco que cae fuera del dibujo se pinta con lo de al lado
    a = a.copy()
    falta = (disco & ~m).astype(np.uint8)
    if falta.any():
        a[..., :3] = cv2.inpaint(np.ascontiguousarray(a[..., :3]), falta, 5, cv2.INPAINT_TELEA)
        a[..., 3] = np.where(falta > 0, 255, a[..., 3])
    # el borde blanco del papel, solo en los cortes nuevos (el de afuera ya lo trae el dibujo)
    orilla = m & ~cv2.erode(m.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    blanco = np.median(a[orilla][:, :3], axis=0) if orilla.any() else np.array([245, 240, 230])
    grosor = max(3, int(round(r * 0.12)))
    dentro = cv2.erode(m.astype(np.uint8), np.ones((2 * grosor + 3,) * 2, np.uint8)).astype(bool)
    trozos, imgs = {}, {}
    for k, mk in ((arriba, sup), (abajo, inf)):
        borde = mk & ~cv2.erode(mk.astype(np.uint8), np.ones((2 * grosor + 1,) * 2, np.uint8)).astype(bool) & (dentro | disco & ~m)
        b = a.copy()
        b[borde, :3] = blanco
        imgs[k] = b
        trozos[k] = mk
    return trozos, imgs


def _usar_partes(partes, tam, nombres, d, radio, pivotes, piezas_img, mascaras, xx, yy, ref=None, huesos=None, mascara=None):
    """Cambia las piezas cortadas por las partes que dibujó Nano Banana (cada brazo y pierna se parte en codo y rodilla).
    Cada parte se pone en su sitio: torso y cabeza buscándolos en la imagen; brazos y piernas sobre su hueso."""
    for parte, ruta in partes.items():
        # "espejo": el reflejo de la del otro lado (Banana a veces dibuja las dos manos con el pulgar del mismo lado)
        if ruta == 'espejo':
            otra = partes.get(parte[:-1] + ('i' if parte.endswith('_d') else 'd'))
            if not isinstance(otra, str) or otra == 'espejo':
                continue
            im = Image.open(otra).convert('RGBA').transpose(Image.FLIP_LEFT_RIGHT)
        else:
            im = Image.open(ruta).convert('RGBA') if isinstance(ruta, str) else ruta
        im, _ = tapar_huecos(im)
        if ref is not None and parte in ('cabeza', 'torso'):
            im = buscar_en(ref, im)
        elif ref is not None and huesos is not None:
            tipo, s_ = parte.split('_')
            sup, inf = (f'brazo_{s_}', f'antebrazo_{s_}') if tipo == 'brazo' else (f'muslo_{s_}', f'pierna_{s_}')
            a0, b0 = huesos[sup][0], huesos[inf][1]
            dx, dy = b0[0] - a0[0], b0[1] - a0[1]
            L = math.hypot(dx, dy) or 1
            ex, ey = dx / L, dy / L
            # arriba: el borde del hombro o de la cadera; abajo: la punta de la mano o la suela, medida en la silueta
            arriba = (a0[0] - ex * radio[sup] * (1.0 if tipo == 'brazo' else 0.7), a0[1] - ey * radio[sup] * (1.0 if tipo == 'brazo' else 0.7))
            cerca = (d[inf] <= radio[inf] * 1.8) & mascara
            t = ((xx - a0[0]) * ex + (yy - a0[1]) * ey)[cerca]
            largo = float(t.max()) if t.size else L
            # su grueso en la imagen: el del tramo bajo (antebrazo o pantorrilla), medido en la silueta
            k_ = 0.5
            grueso = _ancho(mascara, *huesos[inf], k_) if tipo == 'pierna' else radio[inf] * 2 / 1.15
            im = poner_en_hueso(tam, im, arriba, (a0[0] + ex * largo, a0[1] + ey * largo), grueso)
        elif im.size != tam:
            im = im.resize(tam, Image.LANCZOS)
        if im is None:
            continue
        a = np.asarray(im)
        m = a[..., 3] > 127
        if m.sum() < 50:
            continue
        if parte in ('cabeza', 'torso'):
            trozos = {parte: m}
        else:
            tipo, s = parte.split('_')
            arriba, abajo = (f'brazo_{s}', f'antebrazo_{s}') if tipo == 'brazo' else (f'muslo_{s}', f'pierna_{s}')
            trozos, a = _union_de_papel(a, m, d[arriba] < d[abajo], pivotes, arriba, abajo, huesos)
        for k, mk in trozos.items():
            if k not in nombres:
                continue
            fuente = a[k] if isinstance(a, dict) else a
            piezas_img[k] = np.zeros_like(fuente)
            piezas_img[k][mk] = fuente[mk]
            mascaras[k] = mk


def _revision(a, etiqueta, nombres, pivotes, ruta, corte=None):
    """El personaje con cada pieza de un color y sus articulaciones: para ver de un vistazo si el corte está bien."""
    base = a[..., :3].astype(np.float32)
    capa = base.copy()
    for i, k in enumerate(nombres):
        capa[etiqueta == i] = COLORES[i % len(COLORES)]
    mezcla = np.where((etiqueta >= 0)[..., None], base * 0.45 + capa * 0.55, 60).astype(np.uint8)
    im = Image.fromarray(np.concatenate([np.where((a[..., 3:] > 127), a[..., :3], 60).astype(np.uint8), mezcla], 1))
    dib = ImageDraw.Draw(im)
    ancho = a.shape[1]
    r = max(3, a.shape[0] // 160)
    for k, (x, y) in pivotes.items():
        x += ancho
        dib.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255), outline=(0, 0, 0))
    escala = min(1.0, 1400 / im.height)
    im.resize((int(im.width * escala), int(im.height * escala))).save(ruta, quality=88)


def _alinear(ref, otra):
    """Cuánto moverla (dx, dy) para que calce con la referencia (las dos, la misma imagen con otra cara)."""
    import cv2
    g = lambda x: cv2.cvtColor(np.asarray(x.convert('RGB')), cv2.COLOR_RGB2GRAY).astype(np.float32)
    a, b = g(ref), g(otra)
    if a.shape != b.shape:
        return 0.0, 0.0
    v = np.hanning(a.shape[0])[:, None] * np.hanning(a.shape[1])[None]
    (dx, dy), _ = cv2.phaseCorrelate(a * v, b * v)
    return dx, dy


def poner_caras(carpeta, original, caras):
    """Las caras de la marioneta: `caras` = {nombre: imagen} con la misma imagen de la pose y otra expresión. De cada una
    se toma la cabeza, alineada con la original y con la silueta de la cabeza de la marioneta."""
    with open(os.path.join(carpeta, 'marioneta.json'), encoding='utf8') as f:
        datos = json.load(f)
    cab = next(p for p in datos['piezas'] if p['nombre'] == 'cabeza')
    x, y, w, h = cab['caja']
    forma = np.asarray(Image.open(os.path.join(carpeta, cab['archivo'])).convert('RGBA'))[..., 3]
    ref = Image.open(original).convert('RGBA')
    os.makedirs(os.path.join(carpeta, 'caras'), exist_ok=True)
    hechas = {'Normal': cab['archivo']}
    for nombre, ruta in caras.items():
        otra = Image.open(ruta).convert('RGBA')
        if otra.size != ref.size:
            # otra toma (otro encuadre o tamaño): se busca el personaje entero dentro de la original
            otra = buscar_en(ref, otra) if otra.getextrema()[3][0] < 128 else otra.resize(ref.size, Image.LANCZOS)
        # se alinea por la zona de la cabeza (lo que cambia es la cara, el resto de la imagen debería ser igual)
        m = int(max(w, h) * 0.25)
        caja = (max(0, x - m), max(0, y - m), min(ref.width, x + w + m), min(ref.height, y + h + m))
        dx, dy = _alinear(ref.crop(caja), otra.crop(caja))
        if math.hypot(dx, dy) > max(w, h) * 0.2:
            dx = dy = 0.0
        otra = otra.transform(otra.size, Image.AFFINE, (1, 0, dx, 0, 1, dy), resample=Image.BICUBIC)
        pedazo = np.asarray(otra.crop((x, y, x + w, y + h))).copy()
        pedazo[..., 3] = forma
        archivo = f'caras/{_id(nombre)}.png'
        Image.fromarray(pedazo).save(os.path.join(carpeta, archivo))
        hechas[nombre] = archivo
    datos['caras'] = hechas
    with open(os.path.join(carpeta, 'marioneta.json'), 'w', encoding='utf8') as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    # Banana suele dibujar la cabeza a otra escala: se encaja y se cambia solo la cara (o solo la boca u los ojos)
    encajar_caras(carpeta)
    return hechas


def _id(s):
    import unicodedata
    s = unicodedata.normalize('NFD', str(s)).encode('ascii', 'ignore').decode().lower()
    return '-'.join(''.join(c if c.isalnum() else ' ' for c in s).split()) or 'cara'


def pedido_de_caras(imagen, nombre, caras=None):
    """La lista para `medios` que pide las caras (la misma imagen, solo otra expresión), en paralelo."""
    caras = caras or CARAS
    return [{'nombre': f'{nombre}-cara-{_id(k)}', 'tipo': 'imagen', 'ref': [imagen],
             'prompt': (f'Edita la primera imagen: cambia SOLO la expresión de la cara a {v}. El mismo personaje, el mismo '
                        'peinado, la misma ropa, exactamente la misma pose, posición, tamaño y encuadre, el mismo fondo; '
                        'no muevas la cabeza ni nada más. Sin texto.')}
            for k, v in caras.items()]


def _borde_zapato(a, rodilla, tobillo, suela):
    """Dónde empieza el zapato en una pantorrilla: el salto de color más fuerte entre la mitad de la pantorrilla y el
    tobillo (media → bota, piel → zapato). Sin un salto claro, el tobillo."""
    m = a[..., 3] > 127
    h = a.shape[0]
    filas = []
    y0, y1 = int(rodilla[1] + 0.45 * (suela - rodilla[1])), int(min(h - 2, tobillo[1] + 0.25 * (suela - tobillo[1])))
    for y in range(max(0, y0 - 6), min(h, y1 + 7)):
        fila = m[y]
        filas.append(a[y][fila, :3].mean(0) if fila.sum() > 3 else None)
    mejor, ym = 0.0, None
    for i in range(6, len(filas) - 6):
        arr, abj = [f for f in filas[i - 6:i] if f is not None], [f for f in filas[i:i + 6] if f is not None]
        if len(arr) < 3 or len(abj) < 3:
            continue
        salto = float(np.linalg.norm(np.mean(arr, 0) - np.mean(abj, 0)))
        if salto > mejor:
            mejor, ym = salto, max(0, y0 - 6) + i
    return ym if mejor > 25 else None


def separar_pies(carpeta):
    """Corta cada pantorrilla en el tobillo: el pie (con su zapato) queda como una pieza más, hija de la pierna, con una
    unión de papel redonda escondida dentro de la caña del zapato. Así el pie se apoya plano aunque la pierna se abra y
    cuelga cuando la rodilla sube. Cambia piezas/ y marioneta.json de una marioneta ya armada (si ya tiene pies, nada)."""
    ruta = os.path.join(carpeta, 'marioneta.json')
    with open(ruta, encoding='utf8') as f:
        M = json.load(f)
    por = {p['nombre']: p for p in M['piezas']}
    hechos = []
    for s in LADOS:
        pn = por.get(f'pierna_{s}')
        if not pn or f'pie_{s}' in por or 'largo' not in pn:
            continue
        x0, y0, w, h = pn['caja']
        a = np.asarray(Image.open(os.path.join(carpeta, pn['archivo'])).convert('RGBA'))
        rod = (pn['pivote'][0] - x0, pn['pivote'][1] - y0)
        r = math.radians(pn['reposo'])
        fin = (rod[0] + pn['largo'] * math.sin(r), rod[1] + pn['largo'] * math.cos(r))
        suela = M['suelo'] - y0
        tob = (fin[0], 2 * fin[1] - suela)
        m = a[..., 3] > 127
        borde = _borde_zapato(a, rod, tob, suela)
        # el pivote, bajo el borde del zapato a medio ancho de su caña: el círculo de la unión no se asoma por encima
        yb = borde if borde is not None else int(tob[1])
        cols = np.nonzero(m[min(h - 1, yb + 4)])[0]
        if not len(cols):
            continue
        cx = float(cols.min() + cols.max()) / 2
        radio = (cols.max() - cols.min()) / 2
        piv = (cx, float(min(suela - radio, yb + radio * 0.95)))
        pivotes = {f'pie_{s}': piv}
        huesos = {f'pie_{s}': (piv, (piv[0], float(suela)))}
        yy, xx = np.mgrid[0:h, 0:w]
        d_arr, d_abj = _dist_seg(xx, yy, rod, piv), _dist_seg(xx, yy, piv, huesos[f'pie_{s}'][1])
        trozos, imgs = _union_de_papel(a, m, d_arr < d_abj, pivotes, f'pierna_{s}', f'pie_{s}', huesos)
        piv = pivotes[f'pie_{s}']
        for k, mk in trozos.items():
            img = np.zeros_like(a)
            img[mk] = imgs[k][mk]
            ys, xs = np.nonzero(mk)
            bx0, by0, bx1, by1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
            Image.fromarray(img[by0:by1, bx0:bx1]).save(os.path.join(carpeta, 'piezas', f'{k}.png'))
            caja = [x0 + bx0, y0 + by0, bx1 - bx0, by1 - by0]
            if k == f'pierna_{s}':
                pn['caja'] = caja
                pn['archivo'] = f'piezas/{k}.png'
            else:
                M['piezas'].append({'nombre': k, 'archivo': f'piezas/{k}.png', 'caja': caja, 'padre': f'pierna_{s}',
                                    'pivote': [round(x0 + piv[0], 1), round(y0 + piv[1], 1)], 'orden': ORDEN['pie'],
                                    'reposo': 0.0, 'largo': round(float(suela - piv[1]), 1)})
        hechos.append(s)
    with open(ruta, 'w', encoding='utf8') as f:
        json.dump(M, f, ensure_ascii=False, indent=1)
    return hechos


def poner_reemplazo(carpeta, pieza, imagen, cuando, espejo=False, oculta=None, pivote_en='abajo', escala=None, nombre=None,
                    medida='largo', ancho_de=None, tramo=(0.35, 0.55), baja=0.0, orden=None,
                    largo_de=None, largo_extra=1.0):
    """Le da a una pieza otro dibujo para cuando la pose lo pide (animación de reemplazo, como en los recortes de
    South Park): una mano con la palma de frente cuando el brazo sube, una pierna en escorzo cuando la rodilla viene
    hacia la cámara… `imagen`: la pieza sola, sin fondo, recta (como la dibuje Nano Banana). `pivote_en`: qué extremo es
    la articulación ('abajo' para un antebrazo que apunta arriba, 'arriba' para una pierna). `cuando`: {param: [min, max]}
    con parámetros de la pose (`frente_d`, `brazo_i`…) o `apunta` (hacia dónde apunta la pieza en pantalla, 0 colgando a
    180 arriba). `oculta`: piezas que no se ven mientras tanto (las que el dibujo ya trae). `espejo`: la imagen es la del
    otro lado. La escala: `medida='largo'` (de la articulación a la punta, como la pieza original: un antebrazo con su
    mano), 'ancho' (el grueso en el `tramo` de la imagen nueva, como el de la pieza `ancho_de`: una pierna en escorzo
    es más corta, pero igual de gruesa que la pantorrilla), o `escala` a mano. `baja`: cuánto más abajo de la
    articulación queda el dibujo (en largos de la pieza: la rodilla en escorzo asoma bajo la falda, no en la cadera).
    `orden`: su capa, si no es la de la pieza (la rodilla que viene hacia la cámara va delante de la falda).
    `largo_de` (con medida='largo'): mide el largo con otra pieza (× `largo_extra`), y si además va `ancho_de`, el dibujo
    se ensancha o adelgaza (entre 0,6 y 2) para tener su grueso: Banana dibuja a veces una pantorrilla larga y flaca.
    Devuelve lo que guardó."""
    ruta = os.path.join(carpeta, 'marioneta.json')
    with open(ruta, encoding='utf8') as f:
        M = json.load(f)
    por = {p['nombre']: p for p in M['piezas']}
    base = por[pieza]
    im = Image.open(imagen).convert('RGBA') if isinstance(imagen, str) else imagen.convert('RGBA')
    im, _ = tapar_huecos(im)
    if espejo:
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
    a = _recortada(im)
    m = a[..., 3] > 127
    p0, p1 = _eje(a)
    e = (p1 - p0) / max(1e-6, np.linalg.norm(p1 - p0))
    # la articulación: el centro del extremo redondeado (medio ancho hacia adentro)
    ext, otro = (p1, p0) if pivote_en == 'abajo' else (p0, p1)
    r = _ancho(m, tuple(ext), tuple(otro), 0.04) / 2
    piv = ext + (otro - ext) / max(1e-6, np.linalg.norm(otro - ext)) * r
    ancho_x = 1.0
    if escala is None:
        ref = por[ancho_de or pieza]
        b = np.asarray(Image.open(os.path.join(carpeta, ref['archivo'])).convert('RGBA'))
        mb = b[..., 3] > 127
        bx, by = ref['caja'][:2]
        bp = (ref['pivote'][0] - bx, ref['pivote'][1] - by)
        if medida == 'largo':
            # de la articulación al punto más lejano de la pieza, en las dos
            lr = por[largo_de or pieza]
            bl = np.asarray(Image.open(os.path.join(carpeta, lr['archivo'])).convert('RGBA'))[..., 3] > 127
            ys, xs = np.nonzero(bl)
            largo_base = float(np.hypot(xs - (lr['pivote'][0] - lr['caja'][0]), ys - (lr['pivote'][1] - lr['caja'][1])).max()) * largo_extra
            ys, xs = np.nonzero(m)
            largo_este = float(np.hypot(xs - piv[0], ys - piv[1]).max())
            escala = largo_base / max(1.0, largo_este)
            if ancho_de:
                rr = math.radians(ref.get('reposo', 0))
                bf = (bp[0] + ref.get('largo', 100) * math.sin(rr), bp[1] + ref.get('largo', 100) * math.cos(rr))
                ab = np.median([_ancho(mb, bp, bf, k) for k in (0.35, 0.45, 0.55)])
                ae = np.median([_ancho(m, tuple(piv), tuple(otro), k) for k in np.linspace(tramo[0], tramo[1], 3)]) * escala
                ancho_x = float(np.clip(ab / max(1.0, ae), 0.6, 2.0))
        else:
            rr = math.radians(ref.get('reposo', 0))
            bf = (bp[0] + ref.get('largo', 100) * math.sin(rr), bp[1] + ref.get('largo', 100) * math.cos(rr))
            ancho_base = np.median([_ancho(mb, bp, bf, k) for k in (0.35, 0.45, 0.55)])
            ancho_este = np.median([_ancho(m, tuple(piv), tuple(otro), k) for k in np.linspace(tramo[0], tramo[1], 3)])
            escala = ancho_base / max(1.0, ancho_este)
        escala = float(np.clip(escala, 0.05, 10))
    if baja:
        piv = piv - (otro - ext) / max(1e-6, np.linalg.norm(otro - ext)) * baja * base.get('largo', 0) / escala
    os.makedirs(os.path.join(carpeta, 'piezas'), exist_ok=True)
    lista = base.setdefault('reemplazos', [])
    nombre = nombre or f'{pieza}-{len(lista) + 1}'
    Image.fromarray(a).save(os.path.join(carpeta, 'piezas', f'{nombre}.png'))
    r_ = {'nombre': nombre, 'archivo': f'piezas/{nombre}.png', 'caja': [0, 0, int(a.shape[1]), int(a.shape[0])],
          'pivote': [round(float(piv[0]), 1), round(float(piv[1]), 1)], 'reposo': round(_reposo(tuple(piv), tuple(otro)), 1),
          'escala': round(escala, 4), 'cuando': cuando, **({'oculta': oculta} if oculta else {}), **({'orden': orden} if orden is not None else {}),
          **({'ancho': round(ancho_x, 3)} if abs(ancho_x - 1) > 0.01 else {})}
    base['reemplazos'] = [x for x in lista if x.get('nombre') != nombre] + [r_]
    with open(ruta, 'w', encoding='utf8') as f:
        json.dump(M, f, ensure_ascii=False, indent=1)
    return r_


def armar_perfil(carpeta, cuerpo, brazo, pierna, hombro, cadera, largo_pierna=0.73, largo_brazo=1.2, oscuro=0.8):
    """La misma marioneta vista de perfil (mirando a la derecha), para caminar de lado: se cambia sola cuando el personaje
    va hacia un costado. `cuerpo`: la cabeza, el torso y la falda sin brazos ni piernas; `brazo` y `pierna`: uno de cada
    uno, recto, colgando (Nano Banana). `hombro` y `cadera`: dónde van en `cuerpo`, en fracción de la imagen [x, y].
    `largo_pierna`: de la cadera a la suela, en lo que hay de la coronilla a la cadera (el de la de frente, 0,73);
    `largo_brazo`: del hombro a la punta de los dedos, en lo que hay del hombro a la cadera. El brazo y la pierna del otro
    lado son los mismos, detrás del cuerpo y `oscuro` (en sombra). Guarda «perfil» en marioneta.json."""
    import cv2
    ruta = os.path.join(carpeta, 'marioneta.json')
    with open(ruta, encoding='utf8') as f:
        M = json.load(f)
    ab = lambda im: Image.open(im).convert('RGBA') if isinstance(im, str) else im.convert('RGBA')
    C = _recortada(tapar_huecos(ab(cuerpo))[0])
    full = ab(cuerpo)
    bb = full.getchannel('A').point(lambda v: 255 * (v > 127)).getbbox()
    hx, hy = hombro[0] * full.width - bb[0], hombro[1] * full.height - bb[1]
    cx, cy = cadera[0] * full.width - bb[0], cadera[1] * full.height - bb[1]
    arriba = 0
    Lp = largo_pierna * (cy - arriba)
    La = largo_brazo * (cy - hy)
    suelo = cy + Lp
    W = int(max(C.shape[1], cx + Lp * 0.6) + 20)
    H = int(suelo + 6)
    lienzo = lambda: np.zeros((H, W, 4), np.uint8)
    os.makedirs(os.path.join(carpeta, 'piezas'), exist_ok=True)
    piezas = []

    def guardar_pieza(nombre, img, mk, pivote, padre, orden, reposo=0.0, largo=None):
        ys, xs = np.nonzero(mk)
        x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
        out = np.zeros_like(img)
        out[mk] = img[mk]
        Image.fromarray(out[y0:y1, x0:x1]).save(os.path.join(carpeta, 'piezas', f'perfil-{nombre}.png'))
        p = {'nombre': nombre, 'archivo': f'piezas/perfil-{nombre}.png', 'caja': [x0, y0, x1 - x0, y1 - y0], 'padre': padre,
             'pivote': [round(float(pivote[0]), 1), round(float(pivote[1]), 1)], 'orden': orden}
        if largo:
            p['reposo'], p['largo'] = round(reposo, 1), round(float(largo), 1)
        piezas.append(p)

    t = lienzo()
    t[:C.shape[0], :C.shape[1]] = C
    guardar_pieza('torso', t, t[..., 3] > 127, (cx, cy), None, ORDEN['torso'])

    def miembro(img, arriba_n, abajo_n, pie_n, top, largo, l_arriba, orden, sombra):
        """Pone un brazo o una pierna recto colgando de `top` con su `largo` y lo parte en la articulación del medio."""
        a = _recortada(tapar_huecos(ab(img))[0])
        k = largo / a.shape[0]
        a = cv2.resize(a, (max(4, int(a.shape[1] * k)), int(largo)), interpolation=cv2.INTER_AREA)
        if sombra != 1:
            a = a.copy()
            a[..., :3] = (a[..., :3] * sombra).astype(np.uint8)
        m0 = a[..., 3] > 127
        cols = np.nonzero(m0[min(a.shape[0] - 1, int(a.shape[0] * 0.06))])[0]
        mid = (cols.min() + cols.max()) / 2 if len(cols) else a.shape[1] / 2
        x0 = int(round(top[0] - mid))
        y0 = int(round(top[1]))
        img = lienzo()
        xa, xb = max(0, x0), min(W, x0 + a.shape[1])
        ya, yb = max(0, y0), min(H, y0 + a.shape[0])
        img[ya:yb, xa:xb] = a[ya - y0:yb - y0, xa - x0:xb - x0]
        m = img[..., 3] > 127
        # el hueso de arriba arranca un poco bajo el borde (el centro del extremo redondeado)
        r0 = _ancho(m, (top[0], top[1] + 6), (top[0], top[1] + largo), 0.02) / 2
        j0 = (top[0], top[1] + r0)
        j1 = (top[0], j0[1] + l_arriba)
        fin = (top[0], top[1] + largo)
        yy, xx = np.mgrid[0:H, 0:W]
        pivotes = {abajo_n: j1}
        huesos = {arriba_n: (j0, j1), abajo_n: (j1, fin)}
        trozos, imgs = _union_de_papel(img, m, _dist_seg(xx, yy, j0, j1) < _dist_seg(xx, yy, j1, fin), pivotes, arriba_n, abajo_n, huesos)
        j1 = pivotes[abajo_n]
        tipo = arriba_n.split('_')[0]
        padre = 'torso'
        guardar_pieza(arriba_n, imgs[arriba_n], trozos[arriba_n], j0, padre, orden, 0.0, j1[1] - j0[1])
        if not pie_n:
            guardar_pieza(abajo_n, imgs[abajo_n], trozos[abajo_n], j1, arriba_n, orden + 1, 0.0, fin[1] - j1[1])
            return
        # la pierna: el pie (con su zapato) aparte, en el tobillo
        b = imgs[abajo_n].copy()
        b[~trozos[abajo_n]] = 0
        borde = _borde_zapato(b, j1, (top[0], fin[1] - 0.12 * largo), fin[1])
        mb = b[..., 3] > 127
        yb_ = borde if borde is not None else int(fin[1] - 0.14 * largo)
        cs = np.nonzero(mb[min(H - 1, yb_ + 4)])[0]
        rad = (cs.max() - cs.min()) / 2 if len(cs) else 10
        # de perfil el tobillo queda atrás en el zapato (la punta va hacia adelante)
        tob = (float(cs.min() + rad) if len(cs) else top[0], float(min(fin[1] - rad, yb_ + rad * 0.95)))
        pv = {pie_n: tob}
        hs = {pie_n: (tob, (tob[0], fin[1]))}
        tz, ims = _union_de_papel(b, mb, _dist_seg(xx, yy, j1, tob) < _dist_seg(xx, yy, tob, hs[pie_n][1]), pv, abajo_n, pie_n, hs)
        guardar_pieza(abajo_n, ims[abajo_n], tz[abajo_n], j1, arriba_n, orden + 0.5, 0.0, fin[1] - j1[1])
        guardar_pieza(pie_n, ims[pie_n], tz[pie_n], pv[pie_n], abajo_n, orden + 0.7, 0.0, fin[1] - pv[pie_n][1])

    # del lado de la cámara (d) delante de todo; el otro (i) detrás del cuerpo, en sombra
    for s, sombra, ob, op in (('d', 1.0, ORDEN['brazo'], ORDEN['pierna']), ('i', oscuro, 0.2, 0.0)):
        miembro(brazo, f'brazo_{s}', f'antebrazo_{s}', None, (hx, hy - 0.04 * La), La, 0.42 * La, ob, sombra)
        miembro(pierna, f'muslo_{s}', f'pierna_{s}', f'pie_{s}', (cx + (0 if s == 'd' else -0.06 * Lp), cy - 0.05 * Lp), Lp * 1.05, 0.47 * Lp, op, sombra)
    M['perfil'] = {'ancho_px': W, 'alto_px': round(float(suelo - arriba), 1), 'arriba': arriba, 'suelo': round(float(suelo), 1),
                   'centro_x': round(float(cx), 1), 'piezas': piezas}
    with open(ruta, 'w', encoding='utf8') as f:
        json.dump(M, f, ensure_ascii=False, indent=1)
    # para revisarla: armada, de pie
    rev = Image.new('RGBA', (W, H), (235, 235, 235, 255))
    for p in sorted(piezas, key=lambda p: p['orden']):
        im = Image.open(os.path.join(carpeta, p['archivo']))
        rev.alpha_composite(im, tuple(p['caja'][:2]))
    rev.convert('RGB').save(os.path.join(carpeta, 'perfil.jpg'), quality=88)
    return M['perfil']


def guardar(carpeta, nombre, descripcion=''):
    """Deja la marioneta lista en la biblioteca: ficha.json (tipo marioneta), modelo.js y vista.jpg."""
    import shutil
    with open(os.path.join(carpeta, 'marioneta.json'), encoding='utf8') as f:
        datos = json.load(f)
    aqui = os.path.dirname(os.path.abspath(__file__))
    plantilla = next((r for r in (os.path.join(aqui, 'marioneta.js'), os.path.join(os.path.dirname(aqui), 'motor3d', 'marioneta.js'))
                      if os.path.isfile(r)), None)
    if not plantilla:
        raise SystemExit('No encuentro marioneta.js (la plantilla de las marionetas).')
    shutil.copyfile(plantilla, os.path.join(carpeta, 'modelo.js'))
    caras = list(datos.get('caras') or {})
    gestos = {k: [[t, c] for t, c in v if c in caras] for k, v in GESTOS.items()}
    ficha = {'nombre': nombre, 'tipo': 'marioneta', 'descripcion': descripcion or f'Marioneta 2.5D de {nombre}',
             'etiquetas': ['marioneta', '2.5d', 'personaje'], 'caras': caras,
             'gestos': {k: v for k, v in gestos.items() if v}}
    with open(os.path.join(carpeta, 'ficha.json'), 'w', encoding='utf8') as f:
        json.dump(ficha, f, ensure_ascii=False, indent=1)
    return ficha


def caras_perfil(carpeta, caras, pieza=None):
    """Las caras de la marioneta de perfil: `caras` {nombre: imagen}, cada una la misma figura de perfil (la de `armar_perfil`,
    o solo su cabeza) con otra expresión (Nano Banana). Se encaja sobre la cabeza de perfil y se toma solo la cara (la piel
    y lo que hay dentro: ojos, cejas, boca), con el color igualado; el pelo y el resto quedan como estaban. Los nombres son
    los de las caras de frente («Feliz», «Boca abierta»…): así `cara()` y `hablar` las cambian en las dos vistas."""
    import cv2
    ruta = os.path.join(carpeta, 'marioneta.json')
    with open(ruta, encoding='utf8') as f:
        M = json.load(f)
    P = M.get('perfil') or {}
    por = {p['nombre']: p for p in P.get('piezas', [])}
    pz = por.get(pieza or ('cabeza' if 'cabeza' in por else 'torso'))
    if not pz:
        raise SystemExit('Esta marioneta no tiene perfil (hazlo antes con marioneta-perfil).')
    base = np.asarray(Image.open(os.path.join(carpeta, pz['archivo'])).convert('RGBA')).astype(np.float32)
    H, W = base.shape[:2]
    a0 = base[..., 3] > 127
    ys, xs = np.nonzero(a0)
    alto_fig = ys.max() - ys.min() + 1
    # la cabeza: la parte de arriba; la cara: la piel (el color más común de la cabeza que no es pelo ni papel blanco)
    tope = int(ys.min() + (alto_fig if pz['nombre'] == 'cabeza' else 0.36 * alto_fig))
    cab = a0.copy()
    cab[tope:] = False
    hsv = cv2.cvtColor(base[..., :3].astype(np.uint8), cv2.COLOR_RGB2HSV)
    piel_ref = np.median(base[..., :3][cab & (hsv[..., 0] < 20) & (hsv[..., 1] > 40) & (hsv[..., 1] < 150) & (hsv[..., 2] > 170)], axis=0)
    piel = cab & (np.linalg.norm(base[..., :3] - piel_ref, axis=2) < 38)
    n, et, st, _ = cv2.connectedComponentsWithStats(piel.astype(np.uint8))
    if n < 2:
        raise SystemExit('No encuentro la cara en el perfil.')
    piel = et == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    # lo que hay dentro de la cara (ojo, boca) también es cara; y un poco hacia fuera para tomar el borde de la nariz y la boca
    cerrada = cv2.morphologyEx(piel.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))
    rell = cerrada.copy()
    cont, _ = cv2.findContours(cerrada, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cv2.drawContours(rell, cont, -1, 1, -1)
    cara_m = cv2.dilate(rell, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))).astype(bool) & a0
    # de perfil (mirando a la derecha) los gestos están en la mitad de delante: detrás (oreja, patilla) no se toca
    px = np.nonzero(piel)[1]
    cara_m[:, :int(px.min() + 0.55 * (px.max() - px.min()))] = False
    # «Boca abierta» cambia solo la boca y «Ojos cerrados» solo los ojos (al hablar y parpadear no cambia el resto)
    py = np.nonzero(piel)[0]
    corte = int(py.min() + 0.62 * (py.max() - py.min()))

    def suave_de(nombre):
        z = cara_m.astype(np.float32)
        zona = _zona_cara(nombre)
        if zona == 'boca':
            z[:corte] = 0
        elif zona == 'ojos':
            z[corte:] = 0
        return cv2.GaussianBlur(z, (0, 0), 3)
    # para encajar: la silueta de la cabeza
    m_base = cab.astype(np.float32)
    salida = {}
    for nombre, imagen in caras.items():
        v = np.asarray(Image.open(imagen).convert('RGBA')).astype(np.float32)
        va = v[..., 3] > 127
        vy, vx = np.nonzero(va)
        v = v[vy.min():vy.max() + 1, vx.min():vx.max() + 1]
        # a la misma altura de figura y luego, probando, donde más coincide la silueta de la cabeza
        mejor = None
        # Banana a veces la dibuja mirando al otro lado: se prueba también en espejo
        for v in (v, np.ascontiguousarray(v[:, ::-1])):
          for esc in np.linspace(0.9, 1.1, 11):
              e = alto_fig / v.shape[0] * esc if pz['nombre'] != 'cabeza' else (xs.max() - xs.min() + 1) / v.shape[1] * esc
              w2, h2 = max(1, round(v.shape[1] * e)), max(1, round(v.shape[0] * e))
              vr = cv2.resize(v, (w2, h2), interpolation=cv2.INTER_AREA)
              for dy in range(-24, 25, 4):
                  for dx in range(-24, 25, 4):
                      x0, y0 = int(xs.min()) + dx, int(ys.min()) + dy
                      ma = np.zeros((H, W), np.float32)
                      xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + w2), min(H, y0 + h2)
                      if xb <= xa or yb <= ya:
                          continue
                      ma[ya:yb, xa:xb] = vr[ya - y0:yb - y0, xa - x0:xb - x0, 3] > 127
                      ma[tope:] = 0
                      iou = (ma * m_base).sum() / max(1.0, np.maximum(ma, m_base).sum())
                      if mejor is None or iou > mejor[0]:
                          mejor = (iou, vr, x0, y0)
        iou, vr, x0, y0 = mejor
        cap = np.zeros_like(base)
        h2, w2 = vr.shape[:2]
        xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + w2), min(H, y0 + h2)
        cap[ya:yb, xa:xb] = vr[ya - y0:yb - y0, xa - x0:xb - x0]
        # el mismo tono de piel que la de siempre
        pv = piel & (cap[..., 3] > 127) & (np.linalg.norm(cap[..., :3] - piel_ref, axis=2) < 70)
        if pv.sum() > 50:
            cap[..., :3] = np.clip(cap[..., :3] * (piel_ref / np.median(cap[..., :3][pv], axis=0)), 0, 255)
        k = (suave_de(nombre) * (cap[..., 3] / 255.0))[..., None]
        out = base.copy()
        out[..., :3] = base[..., :3] * (1 - k) + cap[..., :3] * k
        # si Banana la encuadró distinto (solo la cabeza, otra escala), encaja mejor por la forma de la cara
        dib = np.asarray(Image.open(imagen).convert('RGBA')).astype(np.float32)
        if espejo_de(dib):
            dib = np.ascontiguousarray(dib[:, ::-1])
        otra, iou2 = _encajar_cara(base, dib, _zona_cara(nombre), perfil=True)
        if otra is not None and iou2 > iou:
            out, iou = otra, iou2
        if _trazos(out, cara_m) >= _trazos(base, cara_m) + 3:
            print(f'{nombre}: OJO, parece dibujada de tres cuartos (otro ojo u otra nariz dentro de la cara): pídela otra vez de perfil estricto')
        arch = f"piezas/perfil-cara-{_slug(nombre)}.png"
        Image.fromarray(out.astype(np.uint8), 'RGBA').save(os.path.join(carpeta, arch))
        salida[nombre] = arch
        print(f'{nombre}: encaja {iou:.2f}')
    P['caras'] = {**P.get('caras', {}), **salida}
    with open(ruta, 'w', encoding='utf8') as f:
        json.dump(M, f, ensure_ascii=False, indent=1)
    caras_hablando(carpeta)
    return salida


def _zona_cara(nombre):
    """Qué parte de la cara cambia un gesto: «Boca abierta» solo la boca, «Ojos cerrados» solo los ojos, el resto toda."""
    n = _slug(nombre)
    if re.search(r'boca|habla|talk', n):
        return 'boca'
    if re.search(r'ojos-cerrados|parpad|blink', n):
        return 'ojos'
    return None


def _mascara_cara(rgba, perfil=False):
    """La cara de una cabeza (la piel, con ojos, cejas y boca dentro), sin cuello ni orejas; y el tono de la piel."""
    import cv2
    a0 = rgba[..., 3] > 127
    hsv = cv2.cvtColor(rgba[..., :3].astype(np.uint8), cv2.COLOR_RGB2HSV)
    ref = np.median(rgba[..., :3][a0 & (hsv[..., 0] < 20) & (hsv[..., 1] > 40) & (hsv[..., 1] < 150) & (hsv[..., 2] > 170)], axis=0)
    piel = a0 & (np.linalg.norm(rgba[..., :3] - ref, axis=2) < 38)
    n, et, st, _ = cv2.connectedComponentsWithStats(piel.astype(np.uint8))
    if n < 2:
        return None, ref
    piel = (et == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))).astype(np.uint8)
    piel = cv2.morphologyEx(piel, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))
    cont, _ = cv2.findContours(piel, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cv2.drawContours(piel, cont, -1, 1, -1)
    # el cuello: debajo de lo más ancho de la cara, donde la piel se angosta
    w = piel.sum(1)
    ym = int(np.argmax(w))
    bajo = np.nonzero(w[ym:] < 0.62 * w[ym])[0]
    if len(bajo):
        piel[ym + bajo[0]:] = 0
    if not perfil:
        # las orejas (salientes finos a los lados)
        piel = cv2.morphologyEx(piel, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))
    return piel.astype(bool), ref


def _encajar_cara(base, dibujo, zona=None, perfil=False, borde=6):
    """Pone la cara de `dibujo` (la misma cabeza con otra expresión, quizá a otra escala o corrida) sobre `base`, del
    mismo tamaño: se encaja por la forma de la cara y se cambia solo lo de dentro (o solo la boca u los ojos, por
    `zona`), con el tono de piel igualado. Devuelve la imagen y cuánto encajó."""
    import cv2
    H, W = base.shape[:2]
    fb, ref = _mascara_cara(base, perfil)
    fd, ref_d = _mascara_cara(dibujo, perfil)
    if fb is None or fd is None:
        return None, 0.0
    yb, xb = np.nonzero(fb)
    yd, xd = np.nonzero(fd)
    e0 = (yb.max() - yb.min() + 1) / (yd.max() - yd.min() + 1)
    mb = fb.astype(np.float32)
    mejor = None
    for e in e0 * np.linspace(0.9, 1.1, 11):
        M = np.float32([[e, 0, 0], [0, e, 0]])
        # centro con centro, luego un poco alrededor
        M[0, 2] = xb.mean() - e * xd.mean()
        M[1, 2] = yb.mean() - e * yd.mean()
        for dy in range(-8, 9, 2):
            for dx in range(-8, 9, 2):
                Mi = M.copy(); Mi[0, 2] += dx; Mi[1, 2] += dy
                md = cv2.warpAffine(fd.astype(np.float32), Mi, (W, H), flags=cv2.INTER_NEAREST)
                iou = (md * mb).sum() / max(1.0, np.maximum(md, mb).sum())
                if mejor is None or iou > mejor[0]:
                    mejor = (iou, Mi)
    iou, Mi = mejor
    cap = cv2.warpAffine(dibujo, Mi, (W, H), flags=cv2.INTER_AREA if Mi[0, 0] < 1 else cv2.INTER_CUBIC)
    cap[..., :3] = np.clip(cap[..., :3] * (ref / np.maximum(ref_d, 1)), 0, 255)
    # lo que cambia: dentro de la cara, sin tocar su borde
    z = cv2.erode(fb.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * borde + 1, 2 * borde + 1))).astype(np.float32)
    if perfil:
        # de perfil, la oreja y la patilla (la mitad de atrás) no se tocan
        z[:, :int(xb.min() + 0.55 * (xb.max() - xb.min()))] = 0
    if zona:
        # entre la nariz y la boca, a ~62 % de la cara desde arriba
        corte = int(yb.min() + 0.62 * (yb.max() - yb.min()))
        if zona == 'boca':
            z[:corte] = 0
        else:
            z[corte:] = 0
    z = cv2.GaussianBlur(z, (0, 0), 3)
    k = (z * (cap[..., 3] / 255.0))[..., None]
    out = base.copy()
    out[..., :3] = base[..., :3] * (1 - k) + cap[..., :3] * k
    return out, iou


def encajar_caras(carpeta):
    """Arregla las caras de frente de una marioneta hecha antes: si Banana dibujó la cabeza a otra escala, al cambiar de
    cara (hablar, parpadear) la cara crecía y cambiaba entera. Guarda el dibujo como `caras/<cara>-dibujo.png` y deja en
    su lugar la cabeza de siempre con solo la cara nueva (o solo la boca, u los ojos)."""
    ruta = os.path.join(carpeta, 'marioneta.json')
    with open(ruta, encoding='utf8') as f:
        M = json.load(f)
    cab = next(p for p in M['piezas'] if p['nombre'] == 'cabeza')
    base = np.asarray(Image.open(os.path.join(carpeta, cab['archivo'])).convert('RGBA')).astype(np.float32)
    hechas = {}
    for nombre, arch in (M.get('caras') or {}).items():
        if arch == cab['archivo']:
            continue
        dib = os.path.join(carpeta, arch[:-4] + '-dibujo.png')
        if not os.path.exists(dib):
            os.replace(os.path.join(carpeta, arch), dib)
        out, iou = _encajar_cara(base, np.asarray(Image.open(dib).convert('RGBA')).astype(np.float32), _zona_cara(nombre))
        if out is None:
            print(f'{nombre}: no encuentro la cara, queda como estaba')
            Image.open(dib).save(os.path.join(carpeta, arch))
            continue
        Image.fromarray(out.astype(np.uint8), 'RGBA').save(os.path.join(carpeta, arch))
        hechas[nombre] = iou
        print(f'{nombre}: encaja {iou:.2f}')
    caras_hablando(carpeta)
    return hechas


def caras_hablando(carpeta):
    """Cada gesto (Feliz, Enojado…) con la boca de «Boca abierta»: así habla sin quitarse el gesto. Va en `hablando` (y en
    `perfil.hablando`), {gesto: imagen}; el motor las alterna con el gesto al hablar."""
    import cv2
    ruta = os.path.join(carpeta, 'marioneta.json')
    with open(ruta, encoding='utf8') as f:
        M = json.load(f)
    leer = lambda a: np.asarray(Image.open(os.path.join(carpeta, a)).convert('RGBA')).astype(np.float32)

    def hacer(caras, base_arch, prefijo):
        boca = next((n for n in caras if _zona_cara(n) == 'boca'), None)
        if not boca or not base_arch:
            return {}
        base, b = leer(base_arch), leer(caras[boca])
        # dónde cambia «Boca abierta»: la parte de abajo de la cara (lo demás es la cabeza de siempre)
        d = (np.abs(b[..., :3] - base[..., :3]).max(2) > 3).astype(np.uint8)
        d = cv2.morphologyEx(d, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
        cont, _ = cv2.findContours(d, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        if not cont:
            return {}
        z = np.zeros_like(d)
        cv2.drawContours(z, [max(cont, key=cv2.contourArea)], -1, 1, -1)
        z = z.astype(bool)
        # solo los trazos: la boca del gesto se tapa con la piel de siempre y encima va la boca abierta (sin costuras de tono)
        trazo = lambda x: cv2.dilate(((np.abs(x[..., :3] - base[..., :3]).max(2) > 28) & z).astype(np.uint8),
                                     cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))).astype(np.float32)
        kb = cv2.GaussianBlur(trazo(b), (0, 0), 1.5)[..., None]
        hechas = {}
        for n, a in caras.items():
            if a == base_arch or _zona_cara(n):
                continue
            e = leer(a)
            ke = cv2.GaussianBlur(trazo(e), (0, 0), 1.5)[..., None]
            out = e.copy()
            out[..., :3] = e[..., :3] * (1 - ke) + base[..., :3] * ke
            out[..., :3] = out[..., :3] * (1 - kb) + b[..., :3] * kb
            arch = f'{prefijo}{_slug(n)}-hablando.png'
            Image.fromarray(out.astype(np.uint8), 'RGBA').save(os.path.join(carpeta, arch))
            hechas[n] = arch
        return hechas

    cab = next((p['archivo'] for p in M['piezas'] if p['nombre'] == 'cabeza'), None)
    M['hablando'] = hacer(M.get('caras') or {}, cab, 'caras/')
    P = M.get('perfil') or {}
    if P.get('caras'):
        por = {p['nombre']: p['archivo'] for p in P.get('piezas', [])}
        P['hablando'] = hacer(P['caras'], por.get('cabeza') or por.get('torso'), 'piezas/perfil-cara-')
    with open(ruta, 'w', encoding='utf8') as f:
        json.dump(M, f, ensure_ascii=False, indent=1)
    return M['hablando'], P.get('hablando', {})


def espejo_de(rgba):
    """¿La cabeza mira a la izquierda? (la cara, que es piel, queda a la izquierda del centro de la figura)."""
    m, _ = _mascara_cara(rgba, perfil=True)
    if m is None:
        return False
    xs = np.nonzero(rgba[..., 3] > 127)[1]
    return np.nonzero(m)[1].mean() < xs.mean() - 0.05 * (xs.max() - xs.min())


def _trazos(img, zona):
    """Cuántos trazos oscuros (ojo, ceja, nariz, boca) hay dentro de la cara."""
    import cv2
    d = ((img[..., :3].mean(2) < 120) & zona).astype(np.uint8)
    n, _, st, _ = cv2.connectedComponentsWithStats(d)
    return int(((st[1:, cv2.CC_STAT_AREA] > 15) & (st[1:, cv2.CC_STAT_AREA] < 2000)).sum())


def _slug(t):
    import unicodedata
    t = unicodedata.normalize('NFKD', t).encode('ascii', 'ignore').decode().lower()
    return ''.join(c if c.isalnum() else '-' for c in t).strip('-')
