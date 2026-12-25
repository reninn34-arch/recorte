"""Agrega al paquete de sonidos (python/sonidos-paquetes/) los 294 de la muestra de «SFXMint» (CC0 1.0, generados con IA).

Los ids empiezan por «m-»: se pueden regenerar sin tocar los demás. Uso: python scripts/biblioteca-sfxmint.py <carpeta «sample»
del conjunto flreey/sfxmint-cc0-sound-effects, con metadata.csv>
"""
import csv
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from concurrent.futures import ThreadPoolExecutor

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESTINO = os.path.join(RAIZ, 'python', 'sonidos-paquetes')
FUENTE = 'https://huggingface.co/datasets/flreey/sfxmint-cc0-sound-effects'

CATEGORIAS = {
    'Household & Kitchen': 'Cocina y hogar', 'Instrument Hits': 'Instrumentos', 'Mechanical Sounds': 'Mecánicos', 'Ambience & Nature': 'Ambientes',
    'Vehicle Sounds': 'Vehículos', 'music': 'Instrumentos', 'Crowd Sounds': 'Gente', 'Animal Sounds': 'Animales', 'Human Sounds': 'Voces y cuerpo',
    'Transitions & Whooshes': 'Whooshes', 'Impacts & Hits': 'Impactos', 'Office & Tech': 'Oficina y aparatos', 'Fire & Electricity': 'Fuego y electricidad',
    'Paper & Fabric': 'Papel y tela', 'foley': 'Objetos cotidianos', 'Footsteps': 'Pasos', 'Water Sounds': 'Agua', 'sport': 'Deportes',
    'UI & Notification Sounds': 'Notificaciones', 'Cartoon Sounds': 'Dibujos animados', 'Success & Feedback': 'Positivos y logros',
    'Magic & Sci-Fi': 'Magia y ciencia ficción', 'Glass & Ceramic': 'Vidrio y cerámica', 'Horror & Suspense': 'Terror y suspenso',
    'Door Sounds': 'Puertas', '8-bit & Retro Game Sounds': 'Videojuegos'
}
# id del original (o su principio, si es un código) = nombre en español.
NOMBRES = dict(x.split('=') for x in re.split(r'\s*\n\s*|\s*;\s*', '''
abacus-bead-group-01=Ábaco, cuentas que chocan; bottle-cap-close-01=Tapa de botella que se cierra; ceramic-dishes-handling-01=Platos que se mueven
chopping-01=Cortar en la tabla; cutlery-01=Cubiertos; fruit-slice-01=Cortar fruta; growth-4cd1=Comida que cae en la sartén caliente; growth-a691=Freír en la sartén
pot-break-01=Olla de barro que se rompe; sand-pour-01=Arena que cae; service-bell-01=Timbre de recepción; toothbrush-01=Cepillarse los dientes
acoustic-drum-kit-closed-hat-01=Batería, platillo cerrado; acoustic-drum-kit-high-tom-01=Batería, tambor agudo; acoustic-drum-kit-pedal-hat-01=Batería, platillo con pedal
acoustic-drum-kit-snare-cross-stick-01=Batería, golpe en el aro; coin-dropped-on-wooden-table-01=Moneda que cae en la mesa; growth-09af=Campana de escuela que se detiene
instrument-chime-bar-36=Vibráfono, una nota; instrument-whistle-08=Silbato de árbitro; piano-major-chord-01=Piano, acorde alegre; single-harp-pluck-01=Arpa, una nota
temple-bell-01=Campana de templo; war-drum-01=Tambor de guerra
air-hiss-01=Escape de aire; chainsaw-rev-01=Motosierra que acelera; fishing-reel-winding-01=Carrete de pesca que recoge; growth-73d3=Tirar de una cuerda
growth-ebc3=Linterna que se apaga; hand-saw-01=Serrucho; mechanical-engine-39=Motor que tose; mechanical-lever-36=Palanca hidráulica; mechanical-siren-02=Sirena mecánica
metronome-ticking-01=Metrónomo; rope-release-01=Soltar una cuerda; steel-spike-scrape-01=Punta de acero que raspa
airplane-cabin-ambience-01=Dentro del avión; ambience-rain-03=Lluvia; blizzard-wind-01=Viento de tormenta de nieve; cave-ambience-01=Dentro de una cueva
factory-machinery-ambience-01=Máquinas de fábrica; growth-23eb=Viento en una cueva oscura; growth-d669=Hojas que se mueven; laboratory-ambience-01=Laboratorio
night-ambience-01=Noche en el campo; owner-continuous-20260922-ocean=Mar con bocina de barco; river-ambience-05=Río largo; tension-drone-01=Fondo de tensión
airplane-engine-01=Motor de avión; bus-engine-01=Motor de autobús; car-door-opening-and-closing-01=Puerta de coche, abre y cierra; car-on-gravel-01=Coche sobre grava
cart-stops-01=Carro que se detiene; growth-95ee=Bicicleta que pasa; growth-ff53=Bocina de tren; jet-engine-01=Turbina de avión; old-car-horn-01=Bocina de coche antiguo
race-car-01=Coche de carreras; subway-train-01=Metro que pasa; truck-horn-01=Bocina de camión
angelic-choir-01=Coro de ángeles; choir-aah-03=Coro, aah; flute-note-01=Flauta, una nota; french-horn-note-01=Trompa, una nota; news-intro-02=Entrada de noticiero corta
tada-06=Tachán con orquesta; theremin-note-01=Theremín, una nota; trumpet-fanfare-05=Fanfarria de trompeta
angry-crowd-01=Multitud enojada; busy-market-crowd=Gente en el mercado; crowd-applause-01=Aplausos del público; crowd-boo-08=Público que abuchea
crowd-chant-01=Público que corea; crowd-cheer-43=Público que celebra; crowd-groan-01=Público decepcionado; crowd-laughter-22=Risas del público; crowd-ooh-01=Público asombrado, ooh
daily-20260923-hushed=Murmullo bajito de gente; growth-7143=Murmullo en el teatro; growth-8cbb=Murmullo de restaurante
animal-bird-03=Pájaro que canta; animal-owl-01=Búho; camel-grumble-01=Camello; crow-call-sequence-01=Cuervo; dolphin-01=Delfín; grasshopper-01=Saltamontes
growth-51fb=Jirafa; growth-d772=Golondrina; hyena-laugh-01=Hiena que ríe; peacock-calls-01=Pavo real; rat-squeak-01=Rata; short-dolphin-style-call-01=Delfín corto
apple-bite-01=Mordida de manzana; crying-01=Llanto; female-scream-01=Grito de mujer; growth-2070=Tos; growth-4057=Ronquidos; growth-7fa9=Risita suave
growth-9b53=Respiración agitada; growth-cf2a=Masticar; growth-edd5=Llanto bajito; hiccup-01=Hipo; laugh-01=Risa; pre-sneeze-intake-01=Aire antes del estornudo
arrow-flyby-01=Flecha que pasa; cinematic-boom-01=Boom de cine largo; dun-dun-dun-01=Chan chan chan; growth-5619=Cinta que se frena; growth-8813=Estrella ninja que pasa
growth-a673=Impacto al revés; logo-reveal-01=Aparece el logo; reuse-a2a1=Subida con pulso; short-video-impact-01=Impacto para video corto; short-video-whoosh-01=Whoosh para video corto
transition-glitch-08=Glitch digital suave; transition-riser-01=Subida oscura de cine
arrow-impact-01=Flecha que se clava; body-fall-01=Cuerpo que cae; chisel-01=Cincel; flamethrower-01=Lanzallamas; growth-8a24=Cuerpo que cae pesado; hammer-01=Martillo
impact-crate-break-08=Caja de madera que se rompe; impact-slam-35=Golpe seco; knife-stab-01=Cuchillada; reveal-impact-01=Impacto de revelación; shotgun-01=Escopeta
stylized-bone-crack-01=Hueso que cruje
backlog-adapt-editorial-tap=Toque corto en madera; camera-focus-motor-01=Motor de enfoque de cámara; empty-banknote-counter-01=Máquina de contar billetes
growth-84fc=Cajón de escritorio que se cierra; growth-de42=Tomar el micrófono; marker-writing-01=Marcador que escribe; office-camera-08=Foto de cámara
office-elevator-08=Ascensor; office-pen-17=Clic de bolígrafo; office-ringtone-01=Teléfono de oficina; pa-feedback-01=Acople de micrófono; radio-carrier-lock-01=Radio que encuentra señal
backlog-adapt-fire-burning=Chimenea corta; distant-bonfire-fire-crackling-01=Fogata a lo lejos; fire-electric-fuse-08=Mecha de bomba; fire-electric-hum-39=Zumbido de cable eléctrico
fire-electric-whoosh-flame-36=Llamarada de gas; fire-electric-zap-36=Descarga eléctrica; gentle-fire-crackling-01=Fuego suave; growth-0c4c=Mecha de petardo
lighter-flick-01=Encendedor; match-strike-01=Fósforo que se enciende; sparkler-01=Bengala; tape-hiss-01=Siseo de casete
bag-rummage-01=Buscar en el bolso; cardboard-box-close-01=Caja de cartón que se cierra; growth-2271=Plástico que cruje; growth-80b4=Frotar billetes; growth-a293=Ajustar la mochila
growth-d755=Avión de papel que vuela; growth-e9de=Levantar una bolsa; paper-fabric-card-flip-06=Voltear una carta; paper-fabric-crumple-36=Arrugar papel
paper-fabric-inventory-08=Guardar en la bolsa; paper-fabric-zipper-36=Cremallera larga; scroll-unroll-01=Pergamino que se abre
bag-rummage-02=Buscar en la mochila; chainmail-01=Cota de malla; duct-tape-peel-01=Cinta que se despega; kettle-whistle-01=Tetera que silba; keys-jingling-01=Llaves
knitting-needle-clicks-01=Agujas de tejer; mouse-scroll-wheel-01=Rueda del ratón; mud-squelch-01=Barro; rock-crumbling-01=Rocas que se desmoronan; sack-drop-01=Saco que cae
shovel-digging-earth-01=Pala que cava; stone-mill-grinding-01=Molino de piedra
boot-step-on-metal-plate-01=Pasos sobre metal; footsteps-concrete-03=Pasos en cemento; footsteps-heels-36=Pasos con tacones; footsteps-sand-01=Pasos en la arena
footsteps-stairs-36=Pasos en la escalera; footsteps-stone-01=Pasos en piedra; growth-4d31=Bota que sale del barro; growth-5e38=Pasos en la acera; growth-9510=Pasos en un puente de madera
growth-9a52=Paso en el barro; growth-fb1c=Correr en el césped; marching-footsteps-01=Pasos de marcha
bottle-pour-01=Servir de la botella; faucet-01=Grifo; flood-water-rush-01=Inundación; growth-77f1=Fuente de agua; river-ambience-01=Río; rowing-oar-stroke-01=Remar
water-bubble-36=Burbujas bajo el agua; water-drip-03=Goteo lento; water-plop-01=Algo que cae al agua; water-pour-10=Servir agua; water-stream-39=Cascada pequeña
water-swirl-36=Agua que se va por el desagüe
bowling-strike-01=Bolos, pleno; fishing-reel-01=Carrete de pesca; skateboard-roll-and-landing-01=Patineta que salta
carabiner-gate-click-01=Mosquetón; data-processing-01=Datos que se procesan; news-intro-01=Entrada de noticiero; ready-alert-04=Tono de alerta; ready-pop-01=Pop de aplicación
score-count-up-01=Puntos que suben; short-ui-modal-03=Ventana que se abre; ui-app-open-32=Aplicación que se abre; ui-drag-04=Arrastrar y soltar
ui-low-battery-04=Batería baja; ui-send-08=Enviar mensaje con burbuja; ui-toast-08=Aviso que se quita
cartoon-boing-01=Boing; cartoon-bonk-01=Bonk; cartoon-chomp-01=Mordisco de dibujos; cartoon-eye-blink-01=Parpadeo de dibujos; cartoon-fast-exit-01=Salir corriendo
cartoon-pop-01=Pop de dibujos; cartoon-run-01=Correr de dibujos; cartoon-slide-whistle-01=Silbato que resbala; cartoon-splat-01=Splat; cartoon-squeak-04=Chillido de juguete
cartoon-tiptoe-01=Andar de puntillas; clown-horn-01=Bocina de payaso
casino-jackpot-chime-01=Premio de casino; feedback-achievement-39=Logro con fanfarria; feedback-celebration-08=Celebración con confeti; feedback-checkpoint-08=Punto de control
feedback-error-01=Error triste; feedback-fail-04=Derrota digital; feedback-merge-03=Fichas que se unen; feedback-start-04=Empieza el juego; game-show-win-01=Premio de concurso
growth-e057=Caballero derrotado; owner-backlog-20260922-sparkle=Recoger un premio brillante; tada-04=Tachán
cauldron-bubbling-01=Caldero que burbujea; dub-siren-01=Sirena dub; energy-burst-01=Estallido de energía; growth-58aa=Artefacto mágico que despierta
industrial-electromagnetic-launcher-01=Lanzador electromagnético; magic-scifi-alien-36=Fondo alienígena; magic-scifi-portal-32=Portal mágico; magic-scifi-spell-17=Hechizo de curación
owner-2026-09-22-short-magic-sparkle=Destello mágico; owner-continuous-20260922-energy-pulse=Pulso de energía; sci-fi-scan-01=Escáner futurista; spaceship-flyby-01=Nave espacial que pasa
ceramic-plate-breaking-01=Plato que se rompe; glass-ceramic-43=Taza que se apoya; glass-clink-01=Brindis; glass-crack-41=Vidrio que se agrieta; glass-glass-tap-43=Tocar el vidrio
glass-shatter-01=Vidrio que se rompe; ice-crack-01=Hielo que se agrieta
choir-aah-01=Coro siniestro; dragon-roar-01=Rugido de dragón; gore-squish-01=Viscoso; growth-5b11=Garra que raspa; growth-9673=Criatura que embiste; growth-bfe3=Risa malvada
hollow-metallic-dark-horror-drone-01=Fondo metálico de terror; horror-creak-17=Crujido de terror; horror-heartbeat-34=Latidos de terror; horror-wind-whisper-04=Viento que susurra
monster-01=Monstruo; tinnitus-tone-01=Pitido en el oído
door-chest-open-01=Cofre que se abre; door-close-01=Puerta que se cierra; door-creak-01=Puerta que cruje; door-doorbell-01=Timbre de puerta; door-knock-01=Tocar la puerta
door-lock-01=Puerta con llave; door-open-01=Puerta que se abre; growth-2c25=Puerta de coche que se cierra; iron-gate-01=Reja de hierro
owner-continuous-20260922-electronic-door-lock=Cerradura electrónica; reuse-9df3=Portón en pasillo de piedra; stone-door-grind-02=Puerta de piedra que se arrastra
gem-collect-01=Recoger una gema; growth-974a=Pitido de juego de paletas; owner-continuous-20260922-arcade=Ladrillo de arcade; ready-coin-04=Moneda de videojuego
retro-game-combo-08=Combo de videojuego; retro-game-enemy-death-08=Enemigo eliminado; retro-game-explosion-31=Explosión de videojuego; retro-game-game-over-31=Fin del juego
retro-game-hit-02=Golpe de videojuego; retro-game-jump-01=Salto de videojuego; retro-game-laser-01=Láser de videojuego; retro-game-power-up-31=Mejora de videojuego
'''.strip()))


def nombre_es(id_):
    if id_ in NOMBRES:
        return NOMBRES[id_]
    pref = [v for k, v in NOMBRES.items() if id_.startswith(k) and re.match(r'growth-|reuse-|owner-|daily-|busy-', k)]
    if len(pref) != 1:
        sys.exit(f'Falta el nombre en español de {id_}')
    return pref[0]


def main():
    origen = os.path.abspath(sys.argv[1])
    with open(os.path.join(origen, 'metadata.csv'), encoding='utf-8') as f:
        filas = list(csv.DictReader(f))
    nuevos = []
    for r in filas:
        if not re.fullmatch(r'[A-Za-z0-9-]+\.mp3', r['file_name']):
            sys.exit(f'Archivo raro: {r["file_name"]}')
        nombre = nombre_es(r['id'])
        slug = re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFD', nombre).encode('ascii', 'ignore').decode().lower()).strip('-')
        en = re.sub(r'\s*\((No Reverb)\)|\s+\d+(?=\s|$)', '', r['title']).strip()
        nuevos.append((os.path.join(origen, r['file_name']), {'id': 'm-' + slug[:39].strip('-'), 'nombre': nombre,
                       'categoria': CATEGORIAS[r['category']], 'sub': 'hecho con IA', 'duracion': 0, 'en': en}, r))
    for campo in ('id', 'nombre'):
        v = [n[1][campo] for n in nuevos]
        rep = {x for x in v if v.count(x) > 1}
        if rep:
            sys.exit(f'{campo} repetido: {sorted(rep)}')
    with tempfile.TemporaryDirectory() as tmp:
        def convertir(par):
            ruta, ficha, _ = par
            salida = os.path.join(tmp, ficha['id'] + '.mp3')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', ruta, '-vn', '-map_metadata', '-1', '-ar', '44100', '-af',
                            'silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.02', '-c:a', 'libmp3lame', '-q:a', '5', salida], check=True)
            ficha['duracion'] = round(float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', salida],
                                                           check=True, capture_output=True, text=True).stdout), 2)
        with ThreadPoolExecutor(4) as ex:
            list(ex.map(convertir, nuevos))
        catalogo = os.path.join(DESTINO, 'catalogo.json')
        with open(catalogo, encoding='utf-8') as f:
            demas = [x for x in json.load(f) if not x['id'].startswith('m-')]
        for a in os.listdir(DESTINO):
            if a.startswith('m-') and a.endswith('.mp3'):
                os.remove(os.path.join(DESTINO, a))
        for _, ficha, _ in nuevos:
            shutil.copyfile(os.path.join(tmp, ficha['id'] + '.mp3'), os.path.join(DESTINO, ficha['id'] + '.mp3'))
        # Los que tienen licencia van antes que los antiguos («p-»).
        orden = [x for x in demas if x['id'].startswith('w-')] + [n[1] for n in nuevos] + [x for x in demas if not x['id'].startswith('w-')]
        with open(catalogo + '.nuevo', 'w', encoding='utf-8', newline='\n') as f:
            json.dump(orden, f, ensure_ascii=False, separators=(',', ':'))
        os.replace(catalogo + '.nuevo', catalogo)
    with open(os.path.join(DESTINO, 'LICENCIAS-SFXMINT.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('Los sonidos cuyo archivo empieza por «m-» son de la muestra de «SFXMint CC0 Sound Effects».\n'
                'Licencia: CC0 1.0 (dominio público): uso comercial y redistribución permitidos, sin obligación de dar crédito.\n'
                'https://creativecommons.org/publicdomain/zero/1.0/\n'
                f'Fuente: {FUENTE}\nGenerados con inteligencia artificial por SFXMint (casi todos con Stable Audio 3 de Stability AI).\n'
                'Se les quitó el silencio del principio y se les puso nombre en español (scripts/biblioteca-sfxmint.py).\n\n')
        f.writelines(f'{n["id"]}.mp3 · {r["page_url"]}\n' for _, n, r in nuevos)
    print(f'{len(nuevos)} sonidos agregados')


if __name__ == '__main__':
    main()
