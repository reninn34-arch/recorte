"""
Sigue una superficie plana de un video (una pared, un cartel, una pantalla, la tapa de una caja) para que una capa
vaya pegada a ella en perspectiva, como el seguidor plano de After Effects o Mocha.

Parte de las cuatro esquinas que marcó el usuario en el segundo `--en` (en orden de reloj desde arriba a la izquierda,
en fracciones del cuadro) y las sigue hacia adelante hasta `--hasta` y hacia atrás hasta `--desde`: busca puntos con
textura dentro de la superficie, los sigue cuadro a cuadro (flujo óptico de Lucas-Kanade, de ida y de vuelta para
quedarse solo con los buenos) y saca la perspectiva que los lleva de donde estaban a donde están (una homografía con
RANSAC, que no se deja engañar por lo que pasa por delante). Los puntos se comparan siempre con un cuadro de referencia,
no con el anterior, para que no se vaya corriendo; cuando quedan pocos, la referencia pasa al cuadro actual. Escribe en
JSON las cuatro esquinas en cada momento:

    { "recorrido": [{ "f": segundo_de_la_fuente, "c": [[x, y], [x, y], [x, y], [x, y]] }], "perdido": 0.0 }

`perdido` es la fracción de momentos en que no la encontró (ahí se queda donde estaba).
Solo usa OpenCV (licencia Apache 2.0) y numpy.
"""

import argparse
import json
import sys

import cv2
import numpy as np

ANCHO = 640
MIN_PUNTOS = 12
LK = dict(winSize=(21, 21), maxLevel=3, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, 0.01))


def cuadros(cap, desde, hasta, paso, escala):
    """Los cuadros del tramo en grises, uno cada `paso` segundos (más o menos), achicados a ANCHO de ancho."""
    cap.set(cv2.CAP_PROP_POS_MSEC, desde * 1000)
    siguiente = desde
    while True:
        ok = cap.grab()
        if not ok:
            return
        t = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000
        if t > hasta + 1e-3:
            return
        if t + 1e-3 < siguiente:
            continue
        ok, frame = cap.retrieve()
        if not ok:
            return
        siguiente = t + paso
        if escala < 1:
            frame = cv2.resize(frame, None, fx=escala, fy=escala, interpolation=cv2.INTER_AREA)
        yield t, cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)


def area(quad):
    x, y = quad[:, 0], quad[:, 1]
    return 0.5 * abs(float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))))


def convexo(quad):
    """Convexo, sin cruzarse y con algo de área (como esquinasValidas en la app)."""
    signo = 0
    for i in range(4):
        a, b, c = quad[i], quad[(i + 1) % 4], quad[(i + 2) % 4]
        z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
        if abs(z) < 1e-9:
            return False
        s = 1 if z > 0 else -1
        if signo and s != signo:
            return False
        signo = s
    return area(quad) > 4


def puntos_en(gris, quad):
    """Puntos con textura dentro de la superficie (un poco hacia adentro de sus bordes, que suelen ser otra cosa)."""
    mascara = np.zeros(gris.shape, np.uint8)
    centro = quad.mean(axis=0)
    adentro = centro + (quad - centro) * 0.94
    cv2.fillConvexPoly(mascara, np.round(adentro).astype(np.int32), 255)
    lado = max(4, int(np.sqrt(area(quad)) / 20))
    p = cv2.goodFeaturesToTrack(gris, maxCorners=400, qualityLevel=0.005, minDistance=lado, mask=mascara, blockSize=7)
    return None if p is None else p.reshape(-1, 2).astype(np.float32)


def flujo(a, b, pts):
    """Sigue `pts` del cuadro a al b; se queda con los que vuelven a su sitio al seguirlos de b a a."""
    p1, st1, _ = cv2.calcOpticalFlowPyrLK(a, b, pts.reshape(-1, 1, 2), None, **LK)
    p0, st0, _ = cv2.calcOpticalFlowPyrLK(b, a, p1, None, **LK)
    error = np.linalg.norm(p0.reshape(-1, 2) - pts, axis=1)
    bien = (st1.reshape(-1) == 1) & (st0.reshape(-1) == 1) & (error < 1.0)
    return p1.reshape(-1, 2), bien


def seguir(lista, quad0):
    """Sigue la superficie por la lista de (t, gris) desde el primero. Devuelve [(t, quad 4×2, encontrada)]."""
    if not lista:
        return []
    quad = quad0.astype(np.float64).copy()
    salida = [(lista[0][0], quad.copy(), True)]
    ref_quad = quad.copy()
    ref = puntos_en(lista[0][1], quad)
    if ref is None or len(ref) < MIN_PUNTOS:
        # Sin textura no hay nada que seguir: se queda quieta todo el tramo.
        return salida + [(t, quad.copy(), False) for t, _ in lista[1:]]
    actuales = ref.copy()
    n0 = len(ref)
    previo = lista[0][1]
    for t, gris in lista[1:]:
        encontrada = False
        if len(actuales) >= MIN_PUNTOS:
            nuevos, bien = flujo(previo, gris, actuales)
            ref, actuales = ref[bien], nuevos[bien]
        if len(actuales) >= MIN_PUNTOS:
            H, dentro = cv2.findHomography(ref, actuales, cv2.RANSAC, 2.0)
            if H is not None and dentro is not None and int(dentro.sum()) >= MIN_PUNTOS:
                candidato = cv2.perspectiveTransform(ref_quad.reshape(-1, 1, 2), H).reshape(4, 2)
                # Un salto de tamaño de golpe es un error de la cuenta, no la superficie.
                cambio = area(candidato) / max(1e-6, area(quad))
                if convexo(candidato) and 0.6 < cambio < 1.6:
                    quad = candidato
                    encontrada = True
                    dentro = dentro.reshape(-1).astype(bool)
                    ref, actuales = ref[dentro], actuales[dentro]
        salida.append((t, quad.copy(), encontrada))
        # Quedan pocos puntos (se taparon o salieron del cuadro): la referencia pasa a este cuadro.
        # Sin ella del todo, se vuelve a buscar textura donde estaba la última vez (si algo la tapó y se fue).
        if (encontrada and len(actuales) < max(MIN_PUNTOS * 2, n0 * 0.5)) or (not encontrada and len(actuales) < MIN_PUNTOS):
            nuevos = puntos_en(gris, quad)
            if nuevos is not None and len(nuevos) >= MIN_PUNTOS:
                ref_quad, ref, actuales, n0 = quad.copy(), nuevos, nuevos.copy(), len(nuevos)
        previo = gris
    return salida


def suavizar(puntos, ventana=1):
    """Promedia cada esquina con sus vecinos (quita el temblor sin que se atrase)."""
    salida = []
    for i, p in enumerate(puntos):
        vecinos = [v[1] for v in puntos[max(0, i - ventana): i + ventana + 1]]
        salida.append((p[0], np.mean(vecinos, axis=0), p[2]))
    return salida


def main():
    p = argparse.ArgumentParser()
    p.add_argument('video')
    p.add_argument('salida')
    p.add_argument('--desde', type=float, required=True)
    p.add_argument('--hasta', type=float, required=True)
    p.add_argument('--en', type=float, required=True)
    p.add_argument('--esquinas', required=True, help='JSON: [[x, y] ×4] en fracciones del cuadro, de arriba-izq en sentido del reloj')
    p.add_argument('--paso', type=float, default=1 / 15)
    a = p.parse_args()

    esquinas = np.array(json.loads(a.esquinas), dtype=np.float64)
    if esquinas.shape != (4, 2):
        raise SystemExit('Hacen falta las cuatro esquinas.')
    cap = cv2.VideoCapture(a.video)
    if not cap.isOpened():
        raise SystemExit(f'No pude abrir el video: {a.video}')
    w0 = cap.get(cv2.CAP_PROP_FRAME_WIDTH) or ANCHO
    h0 = cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or ANCHO
    escala = min(1.0, ANCHO / w0)
    W, H = w0 * escala, h0 * escala
    quad0 = esquinas * np.array([W, H])
    if not convexo(quad0):
        raise SystemExit('Las cuatro esquinas tienen que formar una superficie (sin cruzarse).')
    en = min(max(a.en, a.desde), a.hasta)

    adelante = seguir(list(cuadros(cap, en, a.hasta, a.paso, escala)), quad0)
    atras = []
    if en - a.desde > a.paso / 2:
        previos = list(cuadros(cap, a.desde, en, a.paso, escala))
        atras = seguir(list(reversed(previos)), quad0)[1:]
        atras.reverse()
    cap.release()

    puntos = suavizar(atras + adelante)
    if not puntos:
        raise SystemExit('No pude leer cuadros de ese tramo.')
    perdidos = sum(1 for x in puntos if not x[2]) / len(puntos)
    recorrido = [
        {'f': round(t, 3), 'c': [[round(float(x) / W, 4), round(float(y) / H, 4)] for x, y in quad]}
        for t, quad, _ in puntos
    ]
    with open(a.salida, 'w', encoding='utf-8') as f:
        json.dump({'recorrido': recorrido, 'perdido': round(perdidos, 3)}, f)
    print(json.dumps({'puntos': len(recorrido), 'perdido': round(perdidos, 3)}))


if __name__ == '__main__':
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:  # noqa: BLE001
        print(str(e), file=sys.stderr)
        sys.exit(1)
