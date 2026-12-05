"""Agrega a python/sonidos/ los efectos que genera earshot (https://github.com/Leonxlnx/earshot, licencia MIT).

earshot los fabrica con código al momento, sin grabaciones ni modelos: lo que sale no es de nadie. Se pasan a WAV mono
de 44,1 kHz, se igualan por su pico y se añaden a catalogo.json y LICENCIAS.txt (los que ya están se reemplazan).
Los ids de aquí tienen que estar también en SONIDOS_INCLUIDOS (src/shared/timeline/sonidos.ts).

Uso (en un entorno con earshot instalado): python scripts/sonidos-earshot.py
"""
import json
import os
import shutil
import subprocess
import tempfile
import wave

import numpy as np

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESTINO = os.path.join(RAIZ, 'python', 'sonidos')
EARSHOT = shutil.which('earshot') or 'earshot'
FFMPEG = shutil.which('ffmpeg') or 'ffmpeg'
SR = 44100
FUENTE = 'https://github.com/Leonxlnx/earshot'

# id, nombre, tipo, para qué sirve, sonido de earshot, pico en dB (los de fondo, más bajos).
NUEVOS = [
    ('exito', 'Éxito', 'interfaz', 'una tarea lista, un acierto, un paso que sale bien', 'success/triad', -3),
    ('error-tono', 'Error', 'interfaz', 'algo que falla, una respuesta mala, un no', 'error/fall', -3),
    ('notificacion', 'Notificación', 'interfaz', 'un aviso, un mensaje nuevo, algo que llega', 'notify/motif', -3),
    ('nivel-superado', 'Nivel superado', 'interfaz', 'un logro, subir de nivel, una meta cumplida', 'level_up/fanfare', -3),
    ('victoria', 'Victoria', 'interfaz', 'ganar, un triunfo, el final feliz', 'win/fanfare', -3),
    ('destellos', 'Destellos', 'interfaz', 'algo brillante o mágico que aparece, un tesoro, una idea', 'gem/sparkle', -3),
    ('clic-raton', 'Clic de ratón', 'interfaz', 'pulsar un botón, elegir algo en pantalla', 'click/mouse', -3),
    ('teclado', 'Tecla', 'interfaz', 'escribir en el ordenador, un comando, trabajo de oficina', 'type/mechanical', -3),
    ('obturador', 'Obturador', 'objeto', 'una foto sacada al instante, un congelado de imagen', 'camera/shutter', -3),
    ('clapperboard', 'Claqueta', 'objeto', 'empieza la toma, el inicio de una escena o de un video', 'clapperboard/clap', -3),
    ('claxon', 'Claxon', 'objeto', 'un coche que pita, tráfico, una advertencia o una broma', 'car_horn/honk', -3),
    ('rascado-disco', 'Disco rayado', 'objeto', 'frenazo cómico: algo inesperado, un «espera, ¿qué?»', 'record/scratch', -3),
    ('boom', 'Boom grave', 'impacto', 'un golpe grave y seco: una cifra grande, un título que cae', 'boom/heavy', -3),
    ('tambor-grave', 'Tambor grave', 'impacto', 'un golpe de orquesta, una revelación épica', 'bass_drum/orchestral', -3),
    ('punetazo', 'Puñetazo', 'impacto', 'un golpe de pelea, algo que pega con fuerza', 'hit/punch', -3),
    ('chapoteo', 'Chapoteo', 'impacto', 'algo que cae al agua, una zambullida', 'splash/big', -3),
    ('laser', 'Láser', 'transicion', 'un disparo de ciencia ficción, tecnología, un rayo', 'laser/pulse', -3),
    ('teletransporte', 'Teletransporte', 'transicion', 'algo que aparece o desaparece con magia, un cambio de lugar', 'teleport/in', -3),
    ('jadeo', 'Jadeo', 'tension', 'una sorpresa, algo que asusta, un momento de impacto', 'gasp/breath', -3),
    ('aplausos', 'Aplausos', 'ambiente', 'un público que aplaude, un logro, el final de una charla', 'applause/audience', -6),
    ('ovacion', 'Ovación', 'ambiente', 'una multitud que vitorea, una victoria, un estadio', 'crowd/cheer', -6),
    ('risa-publico', 'Risas del público', 'ambiente', 'un chiste, una situación cómica, un remate', 'laugh/crowd', -6),
    ('abucheo', 'Abucheo', 'ambiente', 'un público que desaprueba, un fracaso, una mala idea', 'crowd/boo', -6),
    ('sirena', 'Sirena', 'ambiente', 'una emergencia, policía o ambulancia que pasa, un peligro', 'siren/pass', -6),
]


def medir(ruta):
    with wave.open(ruta, 'rb') as w:
        n, sr = w.getnframes(), w.getframerate()
        a = np.frombuffer(w.readframes(n), '<i2').astype(np.float64) / 32768
    return a, sr


def main():
    ruta_cat = os.path.join(DESTINO, 'catalogo.json')
    with open(ruta_cat, encoding='utf-8') as f:
        catalogo = {c['id']: c for c in json.load(f)}
    with tempfile.TemporaryDirectory() as tmp:
        for id_, nombre, tipo, para, snd, pico in NUEVOS:
            crudo = os.path.join(tmp, f'{id_}.wav')
            subprocess.run([EARSHOT, 'make', '--sound', snd, '--mono', '--seed', '3', '-o', crudo], check=True, capture_output=True)
            salida = os.path.join(DESTINO, f'{id_}.wav')
            subprocess.run([FFMPEG, '-v', 'error', '-y', '-i', crudo, '-ac', '1', '-ar', str(SR), '-c:a', 'pcm_s16le', salida], check=True)
            a, _ = medir(salida)
            g = 10 ** (pico / 20) / (np.abs(a).max() or 1)
            with wave.open(salida, 'wb') as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(SR)
                w.writeframes((np.clip(a * g, -1, 1) * 32767).astype('<i2').tobytes())
            catalogo[id_] = {'id': id_, 'nombre': nombre, 'tipo': tipo, 'para': para, 'duracion': round(len(a) / SR, 2),
                             'autor': 'Recorte (generado con earshot)', 'licencia': 'CC0 1.0', 'fuente': f'{FUENTE} ({snd})'}
    lista = list(catalogo.values())
    with open(ruta_cat, 'w', encoding='utf-8') as f:
        json.dump(lista, f, ensure_ascii=False, indent=1)
        f.write('\n')
    cab = open(os.path.join(DESTINO, 'LICENCIAS.txt'), encoding='utf-8').read().split('\n\n', 1)[0]
    with open(os.path.join(DESTINO, 'LICENCIAS.txt'), 'w', encoding='utf-8') as f:
        f.write(cab + '\n\n' + '\n'.join(f"{c['id']}.wav: «{c['nombre']}» — {c['autor']} — {c['licencia']} — {c['fuente']}" for c in lista) + '\n')
    print(f'{len(NUEVOS)} sonidos agregados; el catálogo tiene {len(lista)}.')


if __name__ == '__main__':
    main()
