"""Prepara el «Paquete de sonidos» de Recorte (python/sonidos-paquetes/) y su catálogo.

Parte de las dos carpetas de sonidos que aportó el dueño del proyecto («SFX Pack», ordenada por categorías, y «SFX Rensei uses
the most», con los sonidos de los gráficos animados). Para cada archivo de audio:
- descarta los repetidos (mismo contenido, o mismo nombre y misma duración), lo que no es un efecto (más de 30 s: temas
  musicales, recopilaciones) y lo que no es audio (video, proyectos de editor);
- le pone nombre en español y categoría (la carpeta de origen, traducida);
- lo pasa a MP3 mono de 44,1 kHz sin el silencio del principio (pesa unas cinco veces menos que el WAV).
El catálogo (catalogo.json) guarda, por sonido: id, nombre, categoria, sub (si la hay), duracion y en (el nombre original
limpio, para buscar en inglés). Es lo que usan el menú «Sonido» y las herramientas del agente.

Rehace la carpeta entera: después hay que volver a correr scripts/biblioteca-wyzowl.py («w-») y
scripts/biblioteca-sfxmint.py («m-»), los dos CC0.

Uso: python scripts/biblioteca-paquetes.py <carpeta con «SFX Pack»> <carpeta con «SFX Rensei uses the most»>
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESTINO = os.path.join(RAIZ, 'python', 'sonidos-paquetes')
# Se genera aquí y solo al terminar bien reemplaza a DESTINO (una regeneración fallida no borra lo que ya funcionaba).
TEMPORAL = DESTINO + '.nuevo'
FFMPEG = shutil.which('ffmpeg') or 'ffmpeg'
FFPROBE = shutil.which('ffprobe') or 'ffprobe'
MAX_SEG = 30.0
MIN_SEG = 0.04
EXT = {'.mp3', '.wav', '.m4a'}

CATEGORIAS = {
    'Action Sound': 'Acción', 'Alarm & Chime': 'Alarmas y avisos', 'Ambience': 'Ambientes', 'Animals': 'Animales',
    'Arcade Noises': 'Arcade', 'Beep': 'Pitidos', 'Bell': 'Campanas', 'Bugs': 'Insectos', 'Button': 'Botones',
    'Camera': 'Cámara de fotos', 'Chime': 'Campanillas', 'Construction & Tools': 'Obra y herramientas',
    'Crowd & People': 'Gente', 'Digital': 'Digital', 'Explosions': 'Explosiones', 'Fart': 'Pedos (humor)',
    'Fire & Fireworks': 'Fuego y pirotecnia', 'Firearms': 'Armas de fuego', 'Food': 'Comida', 'Games': 'Videojuegos',
    'Gear': 'Engranajes y equipo', 'Horn': 'Bocinas', 'Keyboard & Mouse': 'Teclado y ratón', 'Mechanical': 'Mecánicos',
    'Money': 'Dinero', 'Negative': 'Negativos y errores', 'Notifications': 'Notificaciones', 'Percussion': 'Percusión',
    'Phone': 'Teléfono', 'Positive': 'Positivos y logros', 'Ringtones': 'Tonos de llamada', 'Risers': 'Subidas',
    'Sci-Fi': 'Ciencia ficción', 'Sports': 'Deportes', 'Switch': 'Interruptores', 'Vehicles': 'Vehículos', 'Water': 'Agua',
    'Whoosh': 'Whooshes'
}
# Las carpetas de «z_Other» (cada una es una categoría).
OTRAS = {
    'Alien': 'Alienígenas', 'Arcade': 'Arcade', 'Ball': 'Pelotas', 'Bolt': 'Tornillos', 'Bowling': 'Bolos', 'Brick': 'Ladrillos',
    'Broom': 'Escobas', 'Bubbles': 'Burbujas', 'Cable': 'Cables', 'Cards': 'Cartas', 'Cartoon': 'Dibujos animados',
    'Cartoonish': 'Dibujos animados', 'Chain': 'Cadenas', 'Chalkboard': 'Pizarra', 'Champagne': 'Champán', 'Coin': 'Monedas',
    'Crash': 'Choques', 'Creak': 'Crujidos', 'DVD & CD': 'DVD y CD', 'Dice': 'Dados', 'Discord': 'Chat y avisos',
    'Door': 'Puertas', 'Drawer': 'Cajones', 'Duffle Bag': 'Bolsos', 'Electric Timer': 'Temporizadores', 'Golf': 'Golf',
    'Hatch': 'Escotillas', 'Hinge': 'Bisagras', 'Lego': 'Bloques', 'Lever': 'Palancas', 'Light': 'Luces', 'Magic': 'Magia',
    'Marker': 'Marcadores', 'Metal': 'Metal', 'Mud': 'Barro', 'PC Mouse': 'Ratón', 'Paper & book': 'Papel y libros',
    'Pay Phone': 'Teléfono público', 'Pen': 'Bolígrafos', 'Poker Chips': 'Fichas de póker', 'Pop': 'Pops', 'Punch': 'Puñetazos',
    'Radio': 'Radio', 'Register': 'Caja registradora', 'Roblox': 'Videojuegos en línea', 'Spongebob': 'Dibujos animados', 'Writing': 'Escritura',
    '_Unorganised': 'Variados'
}

# Palabras de los nombres de archivo (inglés → español). Lo que no está aquí se deja como viene.
PALABRAS = {
    'abstract': 'abstracto', 'acid': 'ácido', 'adding': 'sumadora', 'air': 'aire', 'alarm': 'alarma', 'alert': 'alerta',
    'amb': 'ambiente', 'ambience': 'ambiente', 'ambient': 'ambiente', 'angle': 'angular', 'animal': 'animal', 'anime': 'anime',
    'arc': 'arco', 'arcade': 'arcade', 'arpeggio': 'arpegio', 'arrow': 'flecha', 'ascend': 'sube', 'atv': 'cuatriciclo',
    'baby': 'bebé', 'back': 'atrás', 'bag': 'bolsa', 'ball': 'pelota', 'beep': 'pitido', 'bell': 'campana', 'big': 'grande',
    'bird': 'pájaro', 'blast': 'estallido', 'blip': 'blip', 'blow': 'golpe', 'boing': 'boing', 'bolt': 'tornillo', 'bomb': 'bomba',
    'bone': 'hueso', 'book': 'libro', 'boom': 'boom', 'bounce': 'rebote', 'bowling': 'bolos', 'box': 'caja', 'break': 'rotura',
    'brick': 'ladrillo', 'broken': 'roto', 'bubble': 'burbuja', 'bubbles': 'burbujas', 'buildup': 'subida', 'bug': 'insecto',
    'burn': 'quema', 'bus': 'autobús', 'button': 'botón', 'buzz': 'zumbido', 'buzzer': 'zumbador', 'cable': 'cable', 'camera': 'cámara',
    'car': 'coche', 'card': 'carta', 'cards': 'cartas', 'cartoon': 'dibujo animado', 'cartoonish': 'de dibujos', 'cash': 'dinero',
    'cat': 'gato', 'chain': 'cadena', 'chalk': 'tiza', 'chalkboard': 'pizarra', 'champagne': 'champán', 'cheer': 'vítores',
    'chime': 'campanilla', 'chip': 'ficha', 'chips': 'fichas', 'cinematic': 'de cine', 'click': 'clic', 'clock': 'reloj',
    'close': 'cierra', 'coin': 'moneda', 'coins': 'monedas', 'combo': 'combo', 'compressor': 'compresor', 'confirm': 'confirmar',
    'connect': 'conectar', 'count': 'cuenta', 'countdown': 'cuenta atrás', 'crack': 'grieta', 'crackle': 'chisporroteo',
    'crash': 'choque', 'creak': 'crujido', 'creepy': 'siniestro', 'crowd': 'multitud', 'crystal': 'cristal', 'cut': 'corte',
    'dance': 'baile', 'day': 'día', 'deep': 'grave', 'delete': 'borrar', 'device': 'aparato', 'dice': 'dados', 'digital': 'digital',
    'disconnect': 'desconectar', 'dog': 'perro', 'door': 'puerta', 'down': 'baja', 'drag': 'arrastre', 'drawer': 'cajón',
    'drill': 'taladro', 'drive': 'conduce', 'driving': 'conduciendo', 'drop': 'caída', 'drum': 'tambor', 'duck': 'pato', 'electric': 'eléctrico',
    'electronic': 'electrónico', 'enter': 'entrar', 'error': 'error', 'explosion': 'explosión', 'fail': 'fallo', 'fall': 'caída',
    'fart': 'pedo', 'fast': 'rápido', 'fire': 'fuego', 'fireworks': 'fuegos artificiales', 'flick': 'toque', 'flicker': 'parpadeo',
    'flip': 'giro', 'flute': 'flauta', 'foley': 'foley', 'footsteps': 'pasos', 'game': 'juego', 'gear': 'engranaje', 'glass': 'vidrio',
    'glitch': 'glitch', 'golf': 'golf', 'gong': 'gong', 'granular': 'granular', 'gun': 'pistola', 'gunshot': 'disparo',
    'hammer': 'martillo', 'hard': 'duro', 'heartbeat': 'latido', 'heavy': 'pesado', 'hit': 'golpe', 'hover': 'sobre', 'hum': 'zumbido',
    'human': 'humano', 'impact': 'impacto', 'in': 'en', 'insects': 'insectos', 'keyboard': 'teclado', 'knock': 'toque', 'laser': 'láser',
    'laugh': 'risa', 'level': 'nivel', 'lever': 'palanca', 'light': 'luz', 'long': 'largo', 'loop': 'bucle', 'loud': 'fuerte',
    'machine': 'máquina', 'magic': 'magia', 'marker': 'marcador', 'message': 'mensaje', 'metal': 'metal',
    'metallic': 'metálico', 'motor': 'motor', 'motorbikes': 'motos', 'mouse': 'ratón', 'move': 'movimiento', 'multimedia': 'multimedia',
    'negative': 'negativo', 'night': 'noche', 'notification': 'notificación', 'notify': 'aviso', 'number': 'número', 'numbers': 'números',
    'open': 'abre', 'pass': 'pasa', 'pen': 'bolígrafo', 'phone': 'teléfono', 'piano': 'piano', 'plastic': 'plástico', 'play': 'jugar',
    'plop': 'plop', 'pluck': 'punteo', 'poker': 'póker', 'pop': 'pop', 'positive': 'positivo', 'power': 'energía', 'press': 'pulsar',
    'punch': 'puñetazo', 'push': 'empujar', 'radio': 'radio', 'rain': 'lluvia', 'register': 'caja registradora', 'release': 'soltar',
    'reverse': 'reversa', 'ring': 'timbre', 'ringtone': 'tono de llamada', 'riser': 'subida', 'robot': 'robot', 'rock': 'roca',
    'rubber': 'goma', 'run': 'corre', 'saw': 'sierra', 'scary': 'de miedo', 'scratch': 'rascado', 'select': 'elegir', 'shake': 'sacudida',
    'shine': 'brillo', 'short': 'corto', 'shot': 'disparo', 'sizzle': 'chisporroteo', 'slam': 'portazo', 'slide': 'deslizar',
    'sliding': 'deslizando', 'slow': 'lento', 'small': 'pequeño', 'snap': 'chasquido', 'soft': 'suave', 'spark': 'chispa', 'speed': 'velocidad',
    'spin': 'giro', 'splash': 'chapoteo', 'sports': 'deportes', 'squeak': 'chirrido', 'start': 'inicio', 'step': 'paso',
    'steps': 'pasos', 'stinger': 'golpe musical', 'stop': 'parar', 'success': 'éxito', 'sub': 'grave', 'swipe': 'deslizar', 'switch': 'interruptor',
    'swoosh': 'whoosh', 'synth': 'sintetizador', 'tap': 'toque', 'text': 'texto', 'thunder': 'trueno', 'timer': 'temporizador',
    'toggle': 'palanca', 'tool': 'herramienta', 'train': 'tren', 'transform': 'transformación', 'transition': 'transición',
    'truck': 'camión', 'type': 'teclear', 'typing': 'tecleo', 'unlock': 'desbloquear', 'up': 'sube', 'vintage': 'antiguo',
    'voice': 'voz', 'warp': 'distorsión', 'warps': 'distorsiones', 'water': 'agua', 'whip': 'látigo', 'whoosh': 'whoosh', 'wipe': 'barrido',
    'wobbler': 'bamboleo', 'wood': 'madera', 'wooden': 'de madera', 'woosh': 'whoosh', 'wow': 'wow', 'writing': 'escritura', 'zap': 'zap',
    'zip': 'cremallera', 'zoom': 'zoom', 'single': 'simple', 'multi': 'múltiple', 'percussion': 'percusión',
    'percussive': 'percusivo', 'telephone': 'teléfono', 'newspaper': 'periódico', 'guitar': 'guitarra', 'pedal': 'pedal', 'bar': 'barra',
    'rotary': 'de disco', 'shutdown': 'apagado', 'startup': 'encendido', 'time': 'tiempo', 'high': 'alto', 'tech': 'tecnológico',
    'alert': 'alerta', 'sci': 'ciencia', 'fi': 'ficción', 'fire': 'fuego', 'kettle': 'timbal', 'hit': 'golpe', 'flash': 'flash',
    'steampunk': 'steampunk', 'mechanical': 'mecánico', 'mechani': 'mecánico', 'cell': 'celda', 'inquiry': 'consulta', 'wind': 'viento',
    'tone': 'tono', 'insect': 'insecto', 'producer': 'productor', 'claw': 'garra', 'typewriter': 'máquina de escribir', 'turn': 'giro',
    'crunch': 'crujido', 'signal': 'señal', 'movement': 'movimiento', 'action': 'acción', 'suspense': 'suspenso', 'monster': 'monstruo',
    'clicks': 'clics', 'mud': 'barro', 'snow': 'nieve', 'whistle': 'silbato', 'paper': 'papel', 'suction': 'succión', 'sword': 'espada',
    'ice': 'hielo', 'low': 'bajo', 'delay': 'retardo', 'set': 'puesta', 'computer': 'computadora', 'bottle': 'botella', 'humans': 'humanos',
    'scissors': 'tijeras', 'gurgle': 'gorgoteo', 'forest': 'bosque', 'handgun': 'pistola', 'roll': 'rodar', 'tape': 'cinta', 'rope': 'cuerda',
    'throw': 'lanzar', 'drip': 'goteo', 'alien': 'alienígena', 'bells': 'campanas', 'bright': 'brillante', 'player': 'reproductor',
    'accent': 'acento', 'communication': 'comunicación', 'write': 'escribir', 'record': 'disco', 'electrical': 'eléctrico', 'data': 'datos',
    'rip': 'desgarro', 'lock': 'cerradura', 'keystroke': 'tecla', 'call': 'llamada', 'body': 'cuerpo', 'wet': 'mojado', 'scrape': 'raspado',
    'chirp': 'pío', 'dial': 'marcar', 'blips': 'blips', 'special': 'especial', 'television': 'televisión', 'auto': 'auto', 'fly': 'mosca',
    'readout': 'lectura', 'telemetry': 'telemetría', 'kart': 'kart', 'strike': 'golpe', 'flesh': 'carne', 'block': 'bloque', 'smash': 'aplastar',
    'pour': 'verter', 'horse': 'caballo', 'debris': 'escombros', 'ray': 'rayo', 'crank': 'manivela', 'dramatic': 'dramático', 'bass': 'bajo',
    'axe': 'hacha', 'chop': 'tajo', 'pig': 'cerdo', 'shooting': 'disparos', 'shotgun': 'escopeta', 'erase': 'borrar', 'key': 'tecla',
    'video': 'video', 'beam': 'haz', 'tray': 'bandeja', 'ping': 'ping', 'sweep': 'barrido', 'spell': 'hechizo', 'measure': 'medir',
    'handle': 'manija', 'page': 'página', 'cover': 'tapa', 'hotel': 'hotel', 'gaming': 'juegos', 'stab': 'puñalada', 'splat': 'chafado',
    'bite': 'mordida', 'dinosaur': 'dinosaurio', 'rattle': 'traqueteo', 'pull': 'tirar', 'hand': 'mano', 'ding': 'ding', 'burst': 'ráfaga',
    'twinkle': 'destello', 'cork': 'corcho', 'apple': 'manzana', 'crumple': 'arrugar', 'shutter': 'obturador', 'for': 'para', 'evil': 'maligno',
    'swing': 'balanceo', 'grab': 'agarrar', 'pinch': 'pellizco', 'off': 'apagar', 'object': 'objeto', 'cloth': 'tela', 'rocket': 'cohete',
    'meme': 'meme', 'shock': 'descarga', 'gas': 'gas', 'locker': 'casillero', 'engine': 'motor', 'pneumatic': 'neumático', 'servo': 'servo',
    'staple': 'grapa', 'face': 'cara', 'pick': 'elegir', 'balloon': 'globo', 'drips': 'goteos', 'screech': 'chirrido', 'cow': 'vaca',
    'crickets': 'grillos', 'grunt': 'gruñido', 'race': 'carrera', 'rifle': 'rifle', 'submachine': 'subfusil', 'sting': 'aguijón',
    'party': 'fiesta', 'dry': 'seco', 'bleep': 'bip', 'jukebox': 'rocola', 'rollover': 'rodar', 'wine': 'vino', 'bonk': 'bonk', 'editing': 'edición',
    'cup': 'taza', 'pencil': 'lápiz', 'torch': 'antorcha', 'legos': 'lego', 'show': 'mostrar', 'quick': 'rápido', 'cinder': 'ceniza',
    'wrench': 'llave', 'mini': 'mini', 'manual': 'manual', 'reverb': 'reverberación', 'bongo': 'bongó', 'tympani': 'timbales', 'static': 'estática',
    'tear': 'rasgar', 'boots': 'botas', 'rev': 'acelerón', 'epic': 'épico', 'flashlight': 'linterna', 'noise': 'ruido', 'remote': 'remoto',
    'control': 'control', 'sand': 'arena', 'icy': 'helado', 'siren': 'sirena', 'what': 'qué', 'brake': 'freno', 'battle': 'batalla',
    'board': 'tablero', 'finger': 'dedo', 'pickaxe': 'pico', 'foot': 'pie', 'cave': 'cueva', 'walking': 'caminando', 'vocal': 'vocal',
    'honk': 'claxon', 'birds': 'pájaros', 'flap': 'aleteo', 'large': 'grande', 'double': 'doble', 'laptop': 'portátil', 'boxing': 'boxeo',
    'desk': 'escritorio', 'elevator': 'ascensor', 'ship': 'barco', 'store': 'tienda', 'muted': 'apagado', 'doorbell': 'timbre', 'melody': 'melodía',
    'ceramic': 'cerámica', 'film': 'película', 'projector': 'proyector', 'slate': 'claqueta', 'tire': 'neumático', 'teeth': 'dientes',
    'falling': 'cayendo', 'running': 'corriendo', 'xylophone': 'xilófono', 'tin': 'lata', 'insert': 'insertar', 'wire': 'alambre',
    'ratchet': 'matraca', 'latch': 'pestillo', 'hatch': 'escotilla', 'clown': 'payaso', 'club': 'club', 'bee': 'abeja', 'squish': 'aplastado',
    'plug': 'enchufe', 'belt': 'cinturón', 'spring': 'resorte', 'paperback': 'libro de bolsillo', 'with': 'con', 'cymbal': 'platillo',
    'jingle': 'cascabeles', 'tambourine': 'pandereta', 'snare': 'caja', 'watch': 'reloj', 'toaster': 'tostadora', 'scroll': 'desplazar',
    'footstep': 'paso', 'stretch': 'estirar', 'devil': 'diablo', 'choir': 'coro', 'the': '', 'squeeze': 'apretar', 'that': 'eso', 'remove': 'quitar',
    'pieces': 'piezas', 'printer': 'impresora', 'lighter': 'encendedor', 'mission': 'misión', 'police': 'policía', 'launch': 'lanzamiento',
    'security': 'seguridad', 'space': 'espacio', 'stone': 'piedra', 'suitcase': 'maleta', 'dispenser': 'dispensador', 'speaker': 'altavoz',
    'steam': 'vapor', 'dragster': 'dragster', 'helicopter': 'helicóptero', 'motorcycle': 'moto', 'heels': 'tacones', 'bow': 'arco',
    'crypt': 'cripta', 'dart': 'dardo', 'celery': 'apio', 'head': 'cabeza', 'helmet': 'casco', 'visor': 'visera', 'can': 'lata', 'juicy': 'jugoso',
    'gravel': 'grava', 'pile': 'montón', 'trash': 'basura', 'ninja': 'ninja', 'star': 'estrella', 'muddy': 'embarrado', 'stream': 'arroyo',
    'jungle': 'selva', 'goose': 'ganso', 'squawk': 'graznido', 'demon': 'demonio', 'bleat': 'balido', 'wings': 'alas', 'fog': 'niebla',
    'pin': 'alfiler', 'eraser': 'borrador', 'bump': 'choque', 'dark': 'oscuro', 'toy': 'juguete', 'antique': 'antiguo', 'wireless': 'inalámbrico',
    'smart': 'inteligente', 'microwave': 'microondas', 'clerk': 'empleado', 'church': 'iglesia', 'sweeper': 'barredora', 'logo': 'logo',
    'full': 'completo', 'shimmer': 'brillo', 'shuffle': 'barajar', 'playing': 'jugando', 'mix': 'mezcla', 'laboratory': 'laboratorio',
    'cannon': 'cañón', 'spacey': 'espacial', 'baseball': 'béisbol', 'chomp': 'mordisco', 'basket': 'canasta', 'hockey': 'hockey',
    'slap': 'bofetada', 'bamboo': 'bambú', 'chattering': 'castañeteo', 'dizzy': 'mareo', 'ricochet': 'rebote de bala', 'change': 'cambio',
    'mute': 'silenciar', 'phonograph': 'fonógrafo', 'globe': 'globo terráqueo', 'broom': 'escoba', 'ballpoint': 'bolígrafo', 'black': 'negro',
    'firecracker': 'petardo', 'bang': 'estruendo', 'arm': 'brazo', 'larva': 'larva', 'breaker': 'rompedor', 'cord': 'cordón', 'nail': 'clavo',
    'bathroom': 'baño', 'knob': 'perilla', 'rat': 'rata', 'together': 'juntos', 'bulb': 'bombilla', 'wand': 'varita', 'cast': 'lanzar',
    'conveyor': 'cinta transportadora', 'sparkle': 'destello', 'electro': 'electro', 'over': 'sobre', 'chisel': 'cincel', 'welder': 'soldador',
    'hydraulics': 'hidráulica', 'lawn': 'césped', 'mower': 'cortadora', 'clutch': 'embrague', 'hitting': 'golpeando', 'magazine': 'revista',
    'floor': 'suelo', 'tribal': 'tribal', 'beeps': 'pitidos', 'morse': 'morse', 'code': 'código', 'descend': 'baja', 'sonar': 'sonar',
    'mouth': 'boca', 'cap': 'tapa', 'office': 'oficina', 'out': 'fuera', 'kick': 'patada', 'sharp': 'agudo', 'pay': 'pagar', 'boulder': 'roca',
    'burp': 'eructo', 'breaking': 'rompiendo', 'faucet': 'grifo', 'cowboy': 'vaquero', 'dolphin': 'delfín', 'filter': 'filtro', 'fax': 'fax',
    'flight': 'vuelo', 'gate': 'portón', 'band': 'banda', 'handheld': 'portátil', 'counter': 'mostrador', 'get': 'conseguir', 'steady': 'constante',
    'robotic': 'robótico', 'marbles': 'canicas', 'mic': 'micrófono', 'fake': 'falso', 'gasp': 'jadeo', 'hell': 'infierno', 'popper': 'estallido',
    'pong': 'pong', 'paddle': 'pala', 'plunger': 'destapacaños', 'pool': 'piscina', 'read': 'leer', 'ticking': 'tic tac', 'river': 'río',
    'grip': 'agarre', 'twist': 'giro', 'tie': 'atar', 'knot': 'nudo', 'funny': 'gracioso', 'ski': 'esquí', 'cock': 'gallo', 'dog': 'perro',
    'horn': 'bocina', 'mechanical': 'mecánico', 'prel': 'preliminar'
}
# Palabras que algunos archivos traen cortadas («BUTTON MECHANI»): se completan para que el alias en inglés sirva al buscar.
TRUNCADAS = {'mechani': 'Mechanical', 'notifica': 'Notification', 'prel': 'Prelude'}

# Subcategorías con nombre de juego (carpetas de «Games»).
SUBS = {'Among Us': 'Juego de sospechosos', 'GTA': 'Videojuego de acción', 'Mario': 'Videojuego retro'}
# Palabras de marca que no se guardan ni como alias de búsqueda en inglés.
MARCAS = re.compile(r'\b(?:apple(?=\s+(?:mouse|keyboard))|mario|gta|zelda|minecraft|pokemon|spongebob|roblox|discord|windows|fnaf|among\s+us|amogus|microsoft|samsonite|inception|lockheed|aston|mgs|jontron|gmod|call\s+of\s+duty|fortnite|legos?|mortal\s+kombat|samsung|taco\s+bell|pac\s?man)\b', re.I)

# Expresiones que no se traducen palabra por palabra («fire truck» no es «fuego camión»).
FRASES = {
    ('fire', 'truck'): 'camión de bomberos', ('fire', 'engine'): 'autobomba', ('fire', 'alarm'): 'alarma de incendio',
    ('fire', 'extinguisher'): 'extintor', ('fire', 'department'): 'bomberos', ('police', 'car'): 'patrulla', ('police', 'siren'): 'sirena de policía',
    ('door', 'bell'): 'timbre', ('doorbell',): 'timbre', ('light', 'switch'): 'interruptor de luz', ('cell', 'phone'): 'celular',
    ('phone', 'call'): 'llamada', ('pay', 'phone'): 'teléfono público', ('time', 'bomb'): 'bomba de tiempo', ('hot', 'dog'): 'perrito caliente',
    ('video', 'game'): 'videojuego', ('game', 'over'): 'fin del juego', ('power', 'up'): 'potenciador', ('power', 'down'): 'apagado de energía',
    ('sci', 'fi'): 'ciencia ficción', ('car', 'horn'): 'claxon', ('air', 'horn'): 'bocina de aire', ('fog', 'horn'): 'sirena de niebla',
    ('foot', 'steps'): 'pasos', ('ice', 'cream'): 'helado', ('machine', 'gun'): 'ametralladora', ('hand', 'gun'): 'pistola',
    ('heart', 'beat'): 'latido', ('typing', 'machine'): 'máquina de escribir', ('cash', 'register'): 'caja registradora',
    ('slot', 'machine'): 'tragamonedas', ('washing', 'machine'): 'lavadora', ('sewing', 'machine'): 'máquina de coser',
    ('garbage', 'truck'): 'camión de basura', ('dump', 'truck'): 'camión volquete', ('ice', 'cube'): 'cubito de hielo',
    ('light', 'bulb'): 'bombilla', ('door', 'knock'): 'toque en la puerta', ('door', 'slam'): 'portazo', ('glass', 'break'): 'vidrio roto',
    ('water', 'drop'): 'gota de agua', ('rain', 'drop'): 'gota de lluvia', ('train', 'horn'): 'bocina de tren', ('ship', 'horn'): 'sirena de barco',
    ('bike', 'bell'): 'timbre de bici', ('bicycle', 'bell'): 'timbre de bici', ('wind', 'chime'): 'campanilla de viento',
    ('wind', 'chimes'): 'campanillas de viento', ('swiss', 'army'): 'navaja suiza', ('boxing', 'bell'): 'campana de boxeo'
}

# Sonidos de marcas, juegos, series o memes (por su nombre): no se incluyen (decisión del dueño del proyecto, para no infringir
# derechos de autor). La segunda columna solo indica de qué es cada patrón.
EXCLUIDOS = [
    (r'ambatu|baba ?booey|keemstar|mrbeast|idubbbz|jimmy neutron|mr\.? ?krabs|dio za warudo|law and order|pyrocynical|hells? kitchen|spiderman|ff ?7|squid game|knuckles|mutahar|edp|sickomode|skibidi|kobe|rizz|thug life|illuminati|gangsta paradise|damn son|my name is jeff|jeff|yamete|bruh|noice|yeet|why (we still|you bully)|sike|lost connection|funk|undertaker|een e subaluwa|globo boy|negro|earrape|ez easy|remember to like|hey btch|like ya|dun dunnn|oh shit|god please|qu[eé] perro|stupid (gag|joke)|you just have|sleeping mimi|wasted|prison|eshop|hunts|mintyy|scarlet|otis|chinese|how.?d (you|eso)|rata', 'meme'),
    (r'mario.*jump', 'Salto retro'), (r'mario.*di(e|es)\b', 'Derrota retro'), (r'mario.*coin', 'Moneda retro'),
    (r'gta.*(wasted|busted)|ah shit here we go', 'Derrota de videojuego'), (r'mission passed', 'Misión cumplida'),
    (r'among us.*emergency', 'Botón de emergencia'), (r'among us.*kill', 'Eliminación'), (r'among us.*report', 'Aviso de cuerpo'),
    (r'among us.*role', 'Revelación de rol'), (r'among us|amogus', 'Impostor sospechoso'),
    (r'minecraft.*cave', 'Cueva ambiente'), (r'minecraft.*damage', 'Daño de videojuego'), (r'minecraft.*death', 'Muerte de videojuego'),
    (r'minecraft.*zombie', 'Zombi bruh'), (r'chest.*minecraft|minecraft.*chest', 'Abrir cofre'),
    (r'roblox.*death|fortnite.*death', 'Muerte de videojuego'), (r'roblox', 'Grito de novato'), (r'slingshot', 'Resortera'),
    (r'fnaf.*door|fnaf.*\\bat\\b', 'Puerta de terror'), (r'fnaf.*hallway', 'Ruido de pasillo'), (r'fnaf.*ambien', 'Ambiente de terror'),
    (r'kids cheering', 'Niños vitoreando'), (r'discord.*mute', 'Aviso silenciado'), (r'discord.*join', 'Alguien entra'),
    (r'discord.*leave', 'Alguien sale'), (r'discord', 'Ping de chat'),
    (r'windows xp.*(shutdown|shut down)', 'Sistema antiguo apagado'), (r'windows xp.*start', 'Sistema antiguo inicio'),
    (r'windows xp.*error|windows.*error', 'Sistema antiguo error'), (r'windows 95|windows', 'Sistema antiguo inicio'),
    (r'spongebob.*sting', 'Aguijón decepcionado'), (r'spongebob', 'Asco de dibujo animado'), (r'vine boom', 'Boom de meme'),
    (r'inception', 'Bocina grave de cine'), (r'apple.*mouse', 'Ratón clic'), (r'apple.*keyboard', 'Teclado'),
    (r'samsonite', 'Maleta'), (r'lockheed', 'Avión pasa'), (r'aston martin', 'Coche deportivo pasa'), (r'mgs', 'Alerta de sigilo'),
    (r'legos? .*drop', 'Bloques caen'), (r'legos? .*snap', 'Bloques encajan'), (r'legos?', 'Bloques'),
    (r'call of duty.*(yell|meme)', 'Zombi gritando'), (r'call of duty', 'Zombi grito'), (r'jontron', 'Qué'), (r'nani', 'Nani'),
    (r'yoshi', 'Lengüetazo'), (r'triggered', 'Enojo'), (r'gmod|ragdoll', 'Cuerpo cayendo'), (r'nope construction', 'Nope obrero'),
    (r'extreme slurp', 'Sorbo fuerte'), (r'screamingpain', 'Grito de dolor'), (r'bass boost', 'Boom bajo'),
    (r'mortal kombat', 'Remate de pelea'), (r'samsung', 'Aviso de móvil'), (r'epic shock doom', 'Descarga épica'),
    (r'taco bell', 'Bong de campana'), (r'pac ?man', 'Muerte retro'), (r'f ck boi', 'Meme rápido'), (r'lightsaber', 'Sable de luz'),
]
# Restos de sitios de descargas al principio del nombre («y 2mate com …», «yt 1s com …»).
SITIOS = re.compile(r'^(?:y\s+2mate\s+(?:com|is)|yt\s+1s\s+com)\s+', re.I)
# Sonidos de bancos comerciales (el código del banco va en el nombre del archivo: «_S011SF.8», «_BWU11.261», «_AP1.453»,
# «S.D.Essentials»): no se incluyen (decisión del dueño del proyecto, para no infringir derechos de autor).
BANCOS = re.compile(r'[_ -][A-Z]{1,4}\d{1,3}[A-Z]{0,3}\.\d+(?:\s*\(\d+\))?\.\w+$|S\.D\.Essentials|Nikko[_ ]Hunts|^MMFX', re.I)
# Archivos bajados de YouTube con un convertidor (por el nombre del archivo): no se incluyen.
DESCARGADOS = re.compile(r'2mate|yt-?1s|ytmp3|y2mate|savefrom', re.I)

# Palabras que sobran en el nombre (de dónde se bajó, la marca del banco de sonidos…).
SOBRAN = {
    'sound', 'sounds', 'effect', 'effects', 'sfx', 'hd', 'free', 'download', 'no', 'copyright', 'mp3', 'wav', 'i', 'audio',
    'extracted', 'bwu', 'nikko', 'hunts', 'essentials', 'wyx', 'motion', 'mmfx'
}
CODIGO = re.compile(r'^(?:S\d{1,3}[A-Z]{1,3}|[A-Z]{1,4}\d{1,3}[A-Z]{0,3}|SB\d+|AP\d+)$')
# Nombres que no se incluyen (insultos en el título del archivo).
PROHIBIDO = re.compile(r'retard|nigg|fagg', re.I)


def ejecutar(args):
    return subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)


def duracion(ruta):
    r = ejecutar([FFPROBE, '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', ruta])
    try:
        return float(r.stdout.strip())
    except ValueError:
        return None  # ffprobe no pudo leerlo: no es lo mismo que un audio corto


def md5(ruta):
    h = hashlib.md5()
    with open(ruta, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def limpiar_original(archivo):
    """El nombre del archivo sin extensión, sin el código del banco de sonidos y con espacios: «GearMetal_AP1.453» → «Gear Metal»."""
    base = os.path.splitext(archivo)[0]
    base = base.replace('#U2014', ' ').replace('—', ' ')
    base = re.sub(r'\s*\(\d+\)\s*$', '', base)
    base = re.sub(r'[_]+', ' ', base)
    # Quita «S011SF.8», «BWU11.261», «AP1.453»: un código seguido de punto y número.
    base = re.sub(r'\b[A-Z]{1,4}\d{1,3}[A-Z]{0,3}\.\d+\b', ' ', base)
    base = re.sub(r'\bS\d{1,3}[A-Z]{2,3}\b', ' ', base)
    base = re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', base)  # GearMetal → Gear Metal
    base = re.sub(r'(?<=[A-Za-z])(?=\d)', ' ', base)
    base = re.sub(r'[^\w&]+', ' ', base, flags=re.UNICODE)
    palabras = [TRUNCADAS.get(p.lower(), p) for p in base.split() if p.lower() not in SOBRAN and not CODIGO.match(p)]
    return ' '.join(palabras).strip()


def traducir(original):
    palabras = []
    crudas = original.split()
    # Primero las expresiones de 2 o 3 palabras («Fire Truck» → «camión de bomberos»).
    salida = []
    i = 0
    while i < len(crudas):
        for n in (3, 2, 1):
            clave = tuple(w.lower() for w in crudas[i:i + n])
            if len(clave) == n and clave in FRASES:
                salida.append(('\0', FRASES[clave]))
                i += n
                break
        else:
            salida.append(('', crudas[i]))
            i += 1
    for marca, p in salida:
        if marca:
            palabras.append(p)
            continue
        # Lo que no se traduce conserva sus mayúsculas si son siglas (MGS, XP); si no, va en minúscula.
        t = PALABRAS.get(p.lower(), p if (p.isupper() and len(p) <= 4) or p[:1].isdigit() else p.lower())
        if t and t not in palabras[-1:]:
            palabras.append(t)
    texto = ' '.join(palabras).strip()
    return (texto[:1].upper() + texto[1:]) if texto else ''


def slug(texto):
    s = unicodedata.normalize('NFKD', texto).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')


def categoria_rensei(nombre):
    n = nombre.lower()
    if 'glitch' in n or 'flicker' in n:
        return 'Glitch y texto'
    if 'button' in n or 'select' in n or 'beatbox' in n or 'enter' in n or 'type' in n:
        return 'Botones y teclas'
    if 'count' in n or 'number' in n:
        return 'Cuentas y números'
    if 'impact' in n or 'riser' in n or 'power' in n or 'drop' in n or 'glass' in n:
        return 'Impactos y subidas'
    return 'Transformaciones y movimiento'


def recoger(carpeta_pack, carpeta_rensei):
    """Todos los audios de entrada: (ruta, categoría, sub, paquete)."""
    salida = []
    raiz = os.path.join(carpeta_pack, 'SFX Pack')
    for cat in sorted(os.listdir(raiz)):
        base = os.path.join(raiz, cat)
        if not os.path.isdir(base):
            continue
        for dirpath, _dirs, archivos in sorted(os.walk(base)):
            rel = os.path.relpath(dirpath, base)
            partes = [] if rel == '.' else rel.split(os.sep)
            if cat == 'z_Other':
                if not partes:
                    continue
                categoria = OTRAS.get(partes[0], partes[0])
                sub = ''
            else:
                categoria = CATEGORIAS.get(cat, cat)
                sub = SUBS.get(partes[0], partes[0]) if partes else ''
            for a in sorted(archivos):
                if os.path.splitext(a)[1].lower() in EXT:
                    salida.append((os.path.join(dirpath, a), categoria, sub, 'SFX Pack'))
    raiz_r = os.path.join(carpeta_rensei, 'SFX Rensei uses the most')
    for a in sorted(os.listdir(raiz_r)):
        if os.path.splitext(a)[1].lower() in EXT:
            salida.append((os.path.join(raiz_r, a), '', '', 'Rensei'))
    return salida


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    entradas = recoger(sys.argv[1], sys.argv[2])
    print(f'{len(entradas)} audios de entrada')
    with ThreadPoolExecutor(8) as pool:
        durs = list(pool.map(lambda e: duracion(e[0]), entradas))
        hashes = list(pool.map(lambda e: md5(e[0]), entradas))
    vistos_md5, vistos_nombre = set(), set()
    elegidos = []
    sin_leer = 0
    descartes = {'repetido': 0, 'largo': 0, 'corto': 0, 'nombre': 0, 'marca': 0, 'banco': 0}
    for (ruta, cat, sub, paquete), dur, h in zip(entradas, durs, hashes):
        archivo = os.path.basename(ruta)
        if PROHIBIDO.search(archivo):
            descartes['nombre'] += 1
            continue
        if dur is None:
            sin_leer += 1
            continue
        if dur > MAX_SEG:
            descartes['largo'] += 1
            continue
        if dur < MIN_SEG:
            descartes['corto'] += 1
            continue
        original = SITIOS.sub('', limpiar_original(archivo)).strip()
        if BANCOS.search(archivo):
            descartes['banco'] += 1
            continue
        if DESCARGADOS.search(archivo) or any(re.search(r'\b(?:' + rx + ')', original.lower()) for rx, _ in EXCLUIDOS):
            descartes['marca'] += 1
            continue
        if not original:
            original = 'Sonido'
        if paquete == 'Rensei':
            cat = 'Gráficos animados · ' + categoria_rensei(original)
        # Copias del mismo archivo («x.mp3» y «x (1).mp3»); los que solo se parecen en el nombre son tomas distintas.
        clave_nombre = (cat, sub, re.sub(r'\s*\(\d+\)\s*(?=\.[^.]+$)', '', archivo).lower(), round(dur, 2))
        if h in vistos_md5 or clave_nombre in vistos_nombre:
            descartes['repetido'] += 1
            continue
        vistos_md5.add(h)
        vistos_nombre.add(clave_nombre)
        elegidos.append({'ruta': ruta, 'categoria': cat, 'sub': sub, 'original': original, 'dur': dur})
    print(f'{len(elegidos)} se quedan; descartados: {descartes}')

    # Nombres: en español y, si se repite en su categoría, con número («Engranaje metal 3»).
    grupos = {}
    for e in elegidos:
        e['base'] = traducir(e['original']) or e['original']
        grupos.setdefault((e['categoria'], e['sub'], e['base'].lower()), []).append(e)
    for lista in grupos.values():
        for i, e in enumerate(lista, 1):
            e['nombre'] = e['base'] if len(lista) == 1 else f"{e['base']} {i}"
    usados = set()
    for e in elegidos:
        s = slug(e['nombre']) or 'sonido'
        id_ = ('p-' + s)[:36].rstrip('-')
        n = 2
        base = id_
        while id_ in usados:
            id_ = f'{base}-{n}'
            n += 1
        usados.add(id_)
        e['id'] = id_

    if os.path.isdir(TEMPORAL):
        shutil.rmtree(TEMPORAL)
    os.makedirs(TEMPORAL)

    def convertir(e):
        r = ejecutar([
            FFMPEG, '-v', 'error', '-y', '-i', e['ruta'], '-vn', '-ac', '1', '-ar', '44100',
            '-af', 'silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.02', '-c:a', 'libmp3lame', '-q:a', '5',
            os.path.join(TEMPORAL, e['id'] + '.mp3')
        ])
        return r.returncode == 0 and os.path.exists(os.path.join(TEMPORAL, e['id'] + '.mp3'))

    with ThreadPoolExecutor(8) as pool:
        ok = list(pool.map(convertir, elegidos))
    catalogo = []
    for e, bien in zip(elegidos, ok):
        if not bien:
            print('No se pudo convertir:', e['ruta'])
            continue
        dur = duracion(os.path.join(TEMPORAL, e['id'] + '.mp3'))
        if dur is None:
            print('No se pudo leer el MP3 convertido:', e['ruta'])
            os.remove(os.path.join(TEMPORAL, e['id'] + '.mp3'))
            continue
        dur = round(dur, 2)
        if dur < MIN_SEG:
            os.remove(os.path.join(TEMPORAL, e['id'] + '.mp3'))
            continue
        item = {'id': e['id'], 'nombre': e['nombre'], 'categoria': e['categoria']}
        if e['sub']:
            item['sub'] = e['sub']
        item['duracion'] = dur
        # El nombre original (en inglés) para buscar; sin palabras de marca. Si queda vacío o igual, no se guarda.
        en = re.sub(r'\s+', ' ', MARCAS.sub('', e['original'])).strip()
        if en and en.lower() != e['nombre'].lower():
            item['en'] = en
        catalogo.append(item)
    catalogo.sort(key=lambda x: (x['categoria'], x['sub'] if 'sub' in x else '', x['nombre']))
    with open(os.path.join(TEMPORAL, 'catalogo.json'), 'w', encoding='utf8') as f:
        json.dump(catalogo, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(TEMPORAL, 'LICENCIAS.txt'), 'w', encoding='utf8') as f:
        f.write(
            'Paquete de sonidos de Recorte: efectos aportados por el dueño del proyecto (dos carpetas: «SFX Pack» y «SFX Rensei uses the\n'
            'most»). Los archivos originales no traían licencia ni autor: su origen y sus derechos NO están verificados (a diferencia de\n'
            'los de python/sonidos/, que son todos CC0). El dueño del proyecto (erik) afirma que todos son libres de licencia; no hay documento\n'
            'que lo compruebe. Se dejaron fuera los sonidos de marcas, juegos, series y memes, los bajados de YouTube con convertidores y los\n'
            'de bancos de sonido comerciales (los que llevan el código del banco en el nombre del archivo).\n'
            'Se pasaron a MP3 mono (scripts/biblioteca-paquetes.py); los nombres y categorías están en catalogo.json.\n'
        )
    # Solo se reemplaza lo anterior si salió (casi) todo: cada conversión fallida se cuenta y más de un 2 % cancela.
    fallos = len(elegidos) - len(catalogo) + sin_leer
    base = len(elegidos) + sin_leer
    if not catalogo or fallos > base * 0.02:
        shutil.rmtree(TEMPORAL, ignore_errors=True)
        sys.exit(f'Falló la lectura o conversión de {fallos} de {base} sonidos: se conserva el paquete anterior.')
    # El anterior pasa a respaldo y solo se borra cuando el nuevo ya está en su sitio; si algo falla, se restaura.
    respaldo = DESTINO + '.anterior'
    shutil.rmtree(respaldo, ignore_errors=True)
    if os.path.isdir(DESTINO):
        os.rename(DESTINO, respaldo)
    try:
        os.rename(TEMPORAL, DESTINO)
    except OSError:
        if os.path.isdir(respaldo) and not os.path.isdir(DESTINO):
            os.rename(respaldo, DESTINO)
        raise
    shutil.rmtree(respaldo, ignore_errors=True)
    total = sum(os.path.getsize(os.path.join(DESTINO, a)) for a in os.listdir(DESTINO))
    print(f'{len(catalogo)} sonidos, {total / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
