"""Agrega a python/musica/ 40 pistas instrumentales de «Open Lo-Fi» (CC0 1.0, hechas con Suno por su autor).

Se pueden regenerar sin tocar las demás: sus archivos se llaman «<ánimo>-lofi-…». Si se rehace la biblioteca entera con
scripts/biblioteca-musica.py, hay que volver a correr este después.

Uso: python scripts/biblioteca-lofi.py <carpeta con los MP3 de openlofi.zip>
"""
import importlib.util
import json
import os
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

AQUI = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('biblioteca_musica', os.path.join(AQUI, 'biblioteca-musica.py'))
base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(base)

FUENTE = 'https://github.com/btahir/open-lofi'
AUTOR = 'btahir (Open Lo-Fi; generada con Suno)'
# ánimo → (archivo original, estilo en español)
PISTAS = {
    'alegre': [('grandmas-kitchen-on-sunday', 'funk y soul'), ('block-party-slow-jam', 'funk y soul'), ('summer-curbside-glow', 'funk y soul'),
               ('cassette-basement-bounce', 'funk y soul'), ('roller-rink-reverie', 'funk y soul'), ('basement-groove-86', 'funk y soul'),
               ('breezy-afternoon-terrace', 'jazz'), ('linen-and-limoncello', 'jazz'), ('lemonade-film-grain', 'verano'),
               ('pancakes-in-the-sun', 'mañana en casa'), ('cafe-da-tarde', 'bossa nova'), ('savanna-slow-glow', 'afrobeat'),
               ('midnight-steam-and-mango-skin', 'tropical'), ('sunset-offbeat', 'chillhop')],
    'calma': [('first-coffee-thoughts', 'mañana en casa'), ('morning-pages', 'mañana en casa'), ('rain-on-the-boulevard', 'jazz'),
              ('stacks-of-quiet-books', 'jazz'), ('porchlight-golden-hour', 'chillhop'), ('window-seat-daydream', 'chillhop'),
              ('bamboo-shadow-waltz', 'asiático'), ('teacup-morning-fog', 'asiático'), ('snow-on-the-needle', 'invierno'),
              ('sunrise-stretch-flow', 'yoga y estiramiento'), ('2-am-debug-loop', 'estudio y trabajo'), ('pixel-quest-save-point', 'videojuego')],
    'emotiva': [('lazy-love-letter-afternoon', 'soul romántico'), ('polaroids-in-a-shoebox', 'soul romántico'), ('saxophone-in-the-rain', 'jazz'),
                ('rooftop-slow-jam', 'soul romántico'), ('quiet-credits', 'créditos finales'), ('end-scene-glow', 'créditos finales')],
    'misterio': [('deep-space-loop', 'ambiente espacial'), ('cathedral-hiss', 'ambiente'), ('drifting-through-fog', 'ambiente'),
                 ('underwater-dreamscape', 'ambiente submarino'), ('ghosts-on-the-hillside', 'ambiente'), ('vhs-heartbeat', 'synthwave'),
                 ('high-rise-haze', 'noche en la ciudad'), ('rain-off-the-neon-signs', 'noche en la ciudad')]
}


def main():
    originales = os.path.abspath(sys.argv[1])
    destino = base.DESTINO
    pistas = [(animo, slug, estilo) for animo, lista in PISTAS.items() for slug, estilo in lista]
    with tempfile.TemporaryDirectory() as tmp:
        base.DESTINO = tmp  # se convierte aparte y solo se copia si salen todas

        def hacer(p):
            animo, slug, estilo = p
            archivo = f'{animo}-lofi-{slug}.mp3'
            dur = base.preparar(os.path.join(originales, slug + '.mp3'), archivo)
            return {'archivo': archivo, 'animo': animo, 'titulo': slug.replace('-', ' ').title(), 'autor': AUTOR, 'licencia': 'CC0 1.0',
                    'fuente': FUENTE, 'duracion': dur, 'estilo': f'lofi ({estilo})'}
        with ThreadPoolExecutor(4) as ex:
            nuevas = list(ex.map(hacer, pistas))
        with open(os.path.join(destino, 'catalogo.json'), encoding='utf-8') as f:
            viejas = [c for c in json.load(f) if c['fuente'] != FUENTE]
        for a in os.listdir(destino):
            if '-lofi-' in a and a not in {c['archivo'] for c in viejas}:
                os.remove(os.path.join(destino, a))
        for c in nuevas:
            with open(os.path.join(tmp, c['archivo']), 'rb') as a, open(os.path.join(destino, c['archivo']), 'wb') as b:
                b.write(a.read())
    catalogo = sorted(viejas + nuevas, key=lambda c: (c['animo'], c['archivo']))
    with open(os.path.join(destino, 'catalogo.json'), 'w', encoding='utf-8') as f:
        json.dump(catalogo, f, ensure_ascii=False, indent=1)
    licencias = os.path.join(destino, 'LICENCIAS.txt')
    with open(licencias, encoding='utf-8') as f:
        lineas = [x for x in f.read().splitlines() if FUENTE not in x]
    with open(licencias, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lineas).rstrip() + '\n')
        f.writelines(f"{c['archivo']}: «{c['titulo']}» — {c['autor']} — {c['licencia']} — {c['fuente']}\n" for c in nuevas)
    print(f'{len(nuevas)} pistas agregadas; {len(catalogo)} en total')


if __name__ == '__main__':
    main()
