"""Mete en el paquete de sonidos (python/sonidos-paquetes/) los 320 de «SFX Kit by Wyzowl» (CC0 1.0), con nombre en español.
No son grabaciones: su autor los sintetiza con código, y así se marcan en el catálogo.

Los ids empiezan por «w-»: se pueden regenerar sin tocar los demás. Van primero en el catálogo, así salen antes al buscar.
Conserva el estéreo y no recorta el principio (los tiempos del original son los que se pensaron para el video).

Uso: python scripts/biblioteca-wyzowl.py <carpeta del repositorio wyzowl/sfx-kit, con sounds.json>
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESTINO = os.path.join(RAIZ, 'python', 'sonidos-paquetes')
FUENTE = 'https://github.com/wyzowl/sfx-kit'

CATEGORIAS = {
    'whooshes': 'Whooshes', 'swishes-and-zips': 'Whooshes', 'swipes': 'Whooshes', 'reverse-whooshes': 'Whooshes',
    'risers-and-fallers': 'Subidas', 'bounce-spin-zoom': 'Movimiento y formas', 'impacts': 'Impactos',
    'cinematic-hits': 'Golpes de cine', 'booms-and-bass': 'Graves y booms', 'pops': 'Pops',
    'appear-and-vanish': 'Movimiento y formas', 'shape-changes': 'Movimiento y formas', 'interface': 'Botones',
    'keyboard': 'Teclado y ratón', 'writing-and-drawing': 'Escritura', 'phone': 'Teléfono', 'mechanical': 'Mecánicos',
    'foley': 'Roces y materiales', 'everyday-props': 'Objetos cotidianos', 'notifications': 'Notificaciones', 'tones': 'Campanas',
    'shimmers': 'Brillos', 'logo-stings': 'Logos y cierres', 'celebration': 'Celebración', 'time': 'Relojes y cuentas',
    'money': 'Dinero', 'digital': 'Digital', 'data': 'Gráficas y números'
}
# La primera parte del nombre (hasta la coma) → español y género (para que concuerden los adjetivos).
BASES = {
    'Whoosh': ('Whoosh', 'm'), 'Swish': ('Swish', 'm'), 'Zip in': ('Zip de entrada', 'm'), 'Zip out': ('Zip de salida', 'm'),
    'Swipe': ('Deslizar', 'm'), 'Reverse whoosh': ('Whoosh al revés', 'm'), 'Faller': ('Bajada', 'f'), 'Riser': ('Subida', 'f'),
    'Ball bouncing': ('Pelota que rebota', 'f'), 'Spin': ('Giro', 'm'), 'Spring boing': ('Resorte (boing)', 'm'),
    'Zoom in': ('Zoom que se acerca', 'm'), 'Zoom out': ('Zoom que se aleja', 'm'), 'Impact': ('Impacto', 'm'),
    'Cinematic drum hit': ('Golpe de tambor de cine', 'm'), 'Cinematic metal hit': ('Golpe de metal de cine', 'm'),
    'Cinematic slam': ('Portazo de cine', 'm'), 'Cinematic thunderclap': ('Trueno de cine', 'm'), '808-style bass': ('Bajo 808', 'm'),
    'Rumble': ('Retumbo', 'm'), 'Sub drop': ('Caída de graves', 'f'), 'Boom drop': ('Boom que cae', 'm'), 'Boom hit': ('Golpe boom', 'm'),
    'Bubble pop': ('Pop de burbuja', 'm'), 'Pop in': ('Pop de entrada', 'm'), 'Pop out': ('Pop de salida', 'm'),
    'Burst': ('Estallido', 'm'), 'Dissolve': ('Se disuelve', 'm'), 'Flip': ('Voltear', 'm'), 'Materialise': ('Se materializa', 'm'),
    'Poof': ('Puf, desaparece', 'm'), 'Deflate': ('Se desinfla', 'm'), 'Empty': ('Se vacía', 'm'), 'Fill': ('Se llena', 'm'),
    'Grow': ('Crece', 'm'), 'Inflate': ('Se infla', 'm'), 'Morph': ('Se transforma', 'm'), 'Shrink': ('Se encoge', 'm'),
    'Stretch': ('Se estira', 'm'), 'Button click': ('Clic de botón', 'm'), 'Hand clap': ('Palmada', 'f'), 'Spring clip': ('Broche', 'm'),
    'Hover tick': ('Tic al pasar por encima', 'm'), 'Push latch': ('Pestillo a presión', 'm'), 'Mouse click': ('Clic de ratón', 'm'),
    'Rocker switch': ('Interruptor basculante', 'm'), 'Finger snap': ('Chasquido de dedos', 'm'), 'Tap': ('Toque', 'm'),
    'Toggle switch': ('Interruptor', 'm'), 'Toggle off': ('Interruptor que apaga', 'm'), 'Toggle on': ('Interruptor que enciende', 'm'),
    'Letter key': ('Tecla de letra', 'f'), 'Return key': ('Tecla Intro', 'f'), 'Space bar': ('Barra espaciadora', 'f'),
    'Typing': ('Tecleo', 'm'), 'Chalk drawing': ('Dibujar con tiza', 'm'), 'Chalk tick': ('Marca de tiza', 'f'),
    'Chalk writing': ('Escribir con tiza', 'm'), 'Eraser': ('Goma de borrar', 'f'), 'Highlighter': ('Resaltador', 'm'),
    'Whiteboard marker drawing': ('Dibujar con marcador', 'm'), 'Whiteboard marker tick': ('Marca de marcador', 'f'),
    'Whiteboard marker writing': ('Escribir con marcador', 'm'), 'Pen drawing': ('Dibujar con bolígrafo', 'm'),
    'Pen tick': ('Marca de bolígrafo', 'f'), 'Pen writing': ('Escribir con bolígrafo', 'm'), 'Pencil drawing': ('Dibujar con lápiz', 'm'),
    'Pencil tick': ('Marca de lápiz', 'f'), 'Pencil writing': ('Escribir con lápiz', 'm'), 'Scribble': ('Garabato', 'm'),
    'Whiteboard wipe': ('Borrar la pizarra', 'm'), 'Keypad tones': ('Tonos al marcar el teléfono', 'm'),
    'Classic phone ring': ('Teléfono clásico sonando', 'm'), 'Ringtone': ('Tono de llamada', 'm'),
    'Phone vibrating in the hand': ('Teléfono que vibra en la mano', 'm'),
    'Phone vibrating on a table': ('Teléfono que vibra en la mesa', 'm'), 'Latch': ('Pestillo', 'm'), 'Lock': ('Cerradura', 'f'),
    'Ratchet': ('Trinquete', 'm'), 'Shutter': ('Obturador de cámara', 'm'), 'Slider': ('Corredera', 'f'), 'Switch': ('Interruptor mecánico', 'm'),
    'Card slide': ('Cartulina que se desliza', 'f'), 'Card touch': ('Toque de cartulina', 'm'), 'Fabric slide': ('Tela que se desliza', 'f'),
    'Fabric touch': ('Toque de tela', 'm'), 'Glass slide': ('Vidrio que se desliza', 'm'), 'Glass touch': ('Toque de vidrio', 'm'),
    'Paper slide': ('Papel que se desliza', 'm'), 'Paper touch': ('Toque de papel', 'm'), 'Plastic slide': ('Plástico que se desliza', 'm'),
    'Plastic touch': ('Toque de plástico', 'm'), 'Wood slide': ('Madera que se desliza', 'f'), 'Wood touch': ('Toque de madera', 'm'),
    'Book closing': ('Libro que se cierra', 'm'), 'Box opening': ('Caja que se abre', 'f'), 'Doorbell': ('Timbre de casa', 'm'),
    'Drips': ('Gotas de agua', 'f'), 'Page turn': ('Pasar la página', 'm'), 'Scissors': ('Tijeras', 'f'),
    'Shop door bell': ('Campanilla de tienda', 'f'), 'Splash': ('Chapoteo de agua', 'm'), 'Tape off the roll': ('Cinta adhesiva', 'f'),
    'Zip': ('Cremallera', 'f'), 'Alert': ('Alerta', 'f'), 'Attention': ('Atención', 'f'), 'Error': ('Error', 'm'), 'Failure': ('Fallo', 'm'),
    'Message arriving': ('Mensaje que llega', 'm'), 'Message sent': ('Mensaje enviado', 'm'), 'Success': ('Éxito', 'm'),
    'Ding': ('Ding', 'm'), 'Shimmer': ('Brillo', 'm'), 'Logo sting': ('Cierre de logo', 'm'), 'Applause': ('Aplausos', 'm'),
    'Confetti burst': ('Confeti', 'm'), 'Firework': ('Fuegos artificiales', 'm'), 'Party popper': ('Lanzaconfeti', 'm'),
    'Alarm clock': ('Despertador', 'm'), 'Clock ticking': ('Reloj, tictac', 'm'), 'Fast ticking': ('Reloj, tictac rápido', 'm'),
    '3-2-1 countdown': ('Cuenta atrás 3-2-1', 'f'), 'Stopwatch': ('Cronómetro', 'm'), 'Timer done': ('Temporizador que termina', 'm'),
    'Card payment tap': ('Pago con tarjeta', 'm'), 'Coin drop': ('Moneda que cae', 'f'), 'Coin spinning': ('Moneda que gira', 'f'),
    'Coins stacking': ('Monedas que se apilan', 'f'), 'Coins pouring': ('Lluvia de monedas', 'f'), 'Counting notes': ('Contar billetes', 'm'),
    'Cash register': ('Caja registradora', 'f'), 'Blip': ('Blip', 'm'), 'Security breach': ('Fallo de seguridad', 'm'),
    'Data corrupting': ('Datos que se corrompen', 'm'), 'Decrypted': ('Descifrado', 'm'), 'Access denied': ('Acceso denegado', 'm'),
    'Glitch': ('Glitch', 'm'), 'Hacker chatter': ('Pantalla de hacker', 'f'), 'Interference': ('Interferencia', 'f'),
    'Power down': ('Se apaga', 'm'), 'Power up': ('Se enciende', 'm'), 'Process': ('Procesando', 'm'), 'Radio tuning': ('Sintonizar la radio', 'm'),
    'Scan': ('Escaneo', 'm'), 'Scramble': ('Datos revueltos', 'm'), 'Signal drop': ('Señal que se pierde', 'f'),
    'TV static': ('Estática de televisión', 'f'), 'Bar growing': ('Barra que crece', 'f'), 'Chart reveal': ('Aparece la gráfica', 'f'),
    'Count-up': ('Números que suben', 'm'), 'Count-down': ('Números que bajan', 'm'), 'Number landing': ('Número que cae en su sitio', 'm'),
    'Progress fill': ('Barra de progreso', 'f'), 'Count tick': ('Tic de conteo', 'm')
}
# Lo que sigue a la coma: (masculino, femenino).
DETALLES = {
    'fast': ('rápido', 'rápida'), 'quick': ('rápido', 'rápida'), 'slow': ('lento', 'lenta'), 'medium': ('medio', 'media'),
    'steady': ('constante',) * 2, 'hard': ('fuerte',) * 2, 'firm': ('firme',) * 2, 'strong': ('fuerte',) * 2, 'soft': ('suave',) * 2,
    'long': ('largo', 'larga'), 'short': ('corto', 'corta'), 'deep': ('profundo', 'profunda'), 'heavy': ('pesado', 'pesada'),
    'light': ('ligero', 'ligera'), 'big': ('grande',) * 2, 'massive': ('enorme',) * 2, 'large': ('grande',) * 2, 'small': ('pequeño', 'pequeña'),
    'on a firm surface': ('sobre algo firme',) * 2, 'on a hard surface': ('sobre algo duro',) * 2, 'on a soft surface': ('sobre algo blando',) * 2,
    '1 s': ('1 s',) * 2, '2 s': ('2 s',) * 2, '4 s': ('4 s',) * 2, 'clear': ('claro', 'clara'), 'subtle': ('sutil',) * 2,
    'deflate': ('que se desinfla',) * 2, 'fall': ('que cae',) * 2, 'knock': ('de golpecito',) * 2, 'low': ('grave',) * 2, 'high': ('agudo', 'aguda'),
    'middle': ('medio', 'media'), 'minor': ('triste',) * 2, 'pluck': ('de cuerda',) * 2, 'thud': ('de golpe sordo',) * 2, 'wobble': ('que tiembla',) * 2,
    'bubble': ('de burbuja',) * 2, 'chime': ('de campanilla',) * 2, 'ding-ding': ('ding-ding',) * 2, 'fanfare': ('de fanfarria',) * 2,
    'flourish': ('con floritura',) * 2, 'sparkle': ('con destellos',) * 2, 'warm': ('cálido', 'cálida'), 'bright': ('brillante',) * 2,
    'airy': ('etéreo', 'etérea'), 'bold': ('potente',) * 2, 'minimal': ('sencillo', 'sencilla'), 'playful': ('juguetón', 'juguetona'),
    'tech': ('tecnológico', 'tecnológica'), 'a crowd': ('de mucha gente',) * 2, 'a few people': ('de poca gente',) * 2
}


def nombre_es(original):
    paso = re.fullmatch(r'Step (\d) of 5', original)
    if paso:
        return f'Nota de paso {paso[1]} de 5'
    base, *resto = [p.strip() for p in re.split(r', | and ', original)]
    es, genero = BASES[base]
    detalles = [DETALLES[d][0 if genero == 'm' else 1] for d in resto]
    if original == 'Applause, a crowd' or original == 'Applause, a few people':
        return f'{es} {detalles[0]}'
    if not detalles:
        return es
    return f'{es}, {" y ".join([", ".join(detalles[:-1]), detalles[-1]]) if len(detalles) > 1 else detalles[0]}'


def main():
    origen = os.path.abspath(sys.argv[1])
    with open(os.path.join(origen, 'sounds.json'), encoding='utf-8') as f:
        datos = json.load(f)
    if datos['license'] != 'CC0-1.0':
        sys.exit('La licencia ya no es CC0-1.0: no se agrega nada.')
    nuevos = []
    for s in datos['sounds']:
        ruta = os.path.normpath(os.path.join(origen, s['file']))
        if not ruta.startswith(origen + os.sep) or not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,38}', s['id']):
            sys.exit(f'Dato raro en el catálogo: {s["id"]}')
        nuevos.append((ruta, {'id': 'w-' + s['id'], 'nombre': nombre_es(s['name']), 'categoria': CATEGORIAS[s['category']], 'sub': 'hecho con código',
                              'duracion': 0, 'en': s['name']}))
    nombres = [n['nombre'] for _, n in nuevos]
    repetidos = {n for n in nombres if nombres.count(n) > 1}
    if repetidos:
        sys.exit(f'Nombres repetidos: {sorted(repetidos)}')
    with tempfile.TemporaryDirectory() as tmp:
        def convertir(par):
            ruta, ficha = par
            salida = os.path.join(tmp, ficha['id'] + '.mp3')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', ruta, '-vn', '-map_metadata', '-1', '-ar', '44100', '-c:a', 'libmp3lame',
                            '-q:a', '4', salida], check=True)
            ficha['duracion'] = round(float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', salida],
                                                           check=True, capture_output=True, text=True).stdout), 2)
        with ThreadPoolExecutor(4) as ex:
            list(ex.map(convertir, nuevos))
        # Todo salió bien: ahora sí se cambia el paquete.
        catalogo = os.path.join(DESTINO, 'catalogo.json')
        with open(catalogo, encoding='utf-8') as f:
            demas = [x for x in json.load(f) if not x['id'].startswith('w-')]
        for a in os.listdir(DESTINO):
            if a.startswith('w-') and a.endswith('.mp3'):
                os.remove(os.path.join(DESTINO, a))
        for _, ficha in nuevos:
            shutil.copyfile(os.path.join(tmp, ficha['id'] + '.mp3'), os.path.join(DESTINO, ficha['id'] + '.mp3'))
        with open(catalogo + '.nuevo', 'w', encoding='utf-8', newline='\n') as f:
            json.dump([n for _, n in nuevos] + demas, f, ensure_ascii=False, separators=(',', ':'))
        os.replace(catalogo + '.nuevo', catalogo)
    shutil.copyfile(os.path.join(origen, 'LICENSE'), os.path.join(DESTINO, 'LICENSE-wyzowl.txt'))
    with open(os.path.join(DESTINO, 'LICENCIAS-WYZOWL.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('Los sonidos cuyo archivo empieza por «w-» son de «SFX Kit by Wyzowl», versión ' + datos['version'] + '.\n'
                f'Licencia: CC0 1.0 (dominio público): uso comercial y redistribución permitidos, sin obligación de dar crédito.\nFuente: {FUENTE}\n'
                'Texto completo en LICENSE-wyzowl.txt. Se pasaron a MP3 (scripts/biblioteca-wyzowl.py) y se les puso nombre en español.\n\n')
        f.writelines(f'{n["id"]}.mp3 · {os.path.relpath(r, origen).replace(os.sep, "/")}\n' for r, n in nuevos)
    print(f'{len(nuevos)} sonidos agregados')


if __name__ == '__main__':
    main()
