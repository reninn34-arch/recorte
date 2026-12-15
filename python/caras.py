"""
Busca las caras de un video (o una imagen) en ciertos segundos, para que los textos y las capas no las tapen.

Con OpenCV 4 usa los detectores Haar que trae (de frente y de perfil, hacia los dos lados). OpenCV 5 ya no los trae:
ahí usa YuNet (cv2.FaceDetectorYN) si está su modelo en python/modelos-caras/. No baja nada ni usa la red.
Escribe en JSON, en fracciones del cuadro de la fuente (0,0 arriba a la izquierda):

    { "ancho": 1920, "alto": 1080,
      "muestras": [{ "t": 12.5, "caras": [{ "x": 0.41, "y": 0.22, "w": 0.12, "h": 0.21 }] }] }

`x` e `y` son la esquina de arriba a la izquierda de cada cara.
"""

import argparse
import json
import os
import sys

import cv2

ANCHO = 640
IMAGENES = ('.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff')


MODELO_YUNET = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'modelos-caras', 'face_detection_yunet_2023mar.onnx')
SIN_DETECTOR = ('Este OpenCV no trae un detector de caras: OpenCV 5 quitó el de siempre y falta el modelo YuNet '
                '(python/modelos-caras/face_detection_yunet_2023mar.onnx).')


def detectores():
    """('yunet', detector) si está el modelo, o ('haar', (frente, perfil)) con OpenCV 4."""
    if hasattr(cv2, 'FaceDetectorYN') and os.path.isfile(MODELO_YUNET):
        return 'yunet', cv2.FaceDetectorYN.create(MODELO_YUNET, '', (320, 320), 0.7, 0.3, 50)
    if hasattr(cv2, 'CascadeClassifier'):
        base = getattr(getattr(cv2, 'data', None), 'haarcascades', '')
        frente = cv2.CascadeClassifier(os.path.join(base, 'haarcascade_frontalface_default.xml'))
        perfil = cv2.CascadeClassifier(os.path.join(base, 'haarcascade_profileface.xml'))
        if not frente.empty():
            return 'haar', (frente, None if perfil.empty() else perfil)
    raise RuntimeError(SIN_DETECTOR)


def solapa(a, b):
    """Cuánto se pisan dos cajas (x, y, w, h): la parte común entre la más chica."""
    ix = max(0, min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1]))
    menor = min(a[2] * a[3], b[2] * b[3]) or 1
    return ix * iy / menor


def caras_en(frame, detector):
    """Las caras de un cuadro (BGR, ya achicado), en fracciones."""
    tipo, d = detector
    h, w = frame.shape[:2]
    if tipo == 'yunet':
        d.setInputSize((w, h))
        _, halladas = d.detect(frame)
        cajas = [] if halladas is None else [(max(0, int(c[0])), max(0, int(c[1])), int(c[2]), int(c[3])) for c in halladas]
        return a_fracciones([c for c in cajas if c[2] > 0 and c[3] > 0], w, h)
    frente, perfil = d
    minimo = max(24, int(min(w, h) * 0.06))
    gris = cv2.equalizeHist(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY))
    halladas = [tuple(int(v) for v in c) for c in frente.detectMultiScale(gris, scaleFactor=1.1, minNeighbors=6, minSize=(minimo, minimo))]
    if perfil is not None:
        halladas += [tuple(int(v) for v in c) for c in perfil.detectMultiScale(gris, scaleFactor=1.1, minNeighbors=6, minSize=(minimo, minimo))]
        # El de perfil solo mira hacia un lado: con la imagen volteada, el otro.
        volteada = cv2.flip(gris, 1)
        for (x, y, cw, ch) in perfil.detectMultiScale(volteada, scaleFactor=1.1, minNeighbors=6, minSize=(minimo, minimo)):
            halladas.append((int(w - x - cw), int(y), int(cw), int(ch)))
    # Las que se pisan son la misma cara: queda la más grande.
    halladas.sort(key=lambda c: -c[2] * c[3])
    unicas = []
    for c in halladas:
        if all(solapa(c, u) < 0.4 for u in unicas):
            unicas.append(c)
    return a_fracciones(unicas, w, h)


def a_fracciones(cajas, w, h):
    return [{'x': round(x / w, 4), 'y': round(y / h, 4), 'w': round(min(cw, w - x) / w, 4), 'h': round(min(ch, h - y) / h, 4)} for (x, y, cw, ch) in cajas]


def achicar(frame):
    escala = min(1.0, ANCHO / frame.shape[1])
    return cv2.resize(frame, None, fx=escala, fy=escala) if escala < 1 else frame


def main():
    p = argparse.ArgumentParser()
    p.add_argument('fuente')
    p.add_argument('salida')
    p.add_argument('--tiempos', required=True, help='segundos de la fuente, separados por comas')
    a = p.parse_args()
    tiempos = sorted({max(0.0, float(t)) for t in a.tiempos.split(',') if t.strip()})
    detector = detectores()

    muestras = []
    if a.fuente.lower().endswith(IMAGENES):
        frame = cv2.imread(a.fuente)
        if frame is None:
            raise SystemExit(f'No pude abrir la imagen: {a.fuente}')
        alto, ancho = frame.shape[:2]
        caras = caras_en(achicar(frame), detector)
        muestras = [{'t': t, 'caras': caras} for t in tiempos]
    else:
        cap = cv2.VideoCapture(a.fuente)
        if not cap.isOpened():
            raise SystemExit(f'No pude abrir el video: {a.fuente}')
        ancho = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        alto = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        for t in tiempos:
            cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue
            alto, ancho = frame.shape[:2]
            muestras.append({'t': round(t, 3), 'caras': caras_en(achicar(frame), detector)})
        cap.release()

    with open(a.salida, 'w', encoding='utf-8') as f:
        json.dump({'ancho': ancho, 'alto': alto, 'muestras': muestras}, f)
    print(json.dumps({'muestras': len(muestras), 'caras': sum(len(m['caras']) for m in muestras)}))


if __name__ == '__main__':
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:  # noqa: BLE001
        print(str(e), file=sys.stderr)
        sys.exit(1)
