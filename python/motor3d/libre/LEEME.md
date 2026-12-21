# Crear en 3D con Three.js

Programas lo que quieras con Three.js (r181) y sale como **modelo** (.glb, en la biblioteca 3D) o como **video**. No hace falta
instalar nada. **No hay un estilo ni un catálogo**: todo Three.js está abierto (`THREE`, `three/addons/`, shaders, partículas,
posprocesado, físicas y cualquier librería). El taller de abajo es una ayuda para lo que cansa programar (huesos, animaciones,
paisajes): úsalo, mézclalo con lo tuyo o no lo uses.

Tú pones el oficio. Lo que pide el usuario manda: si quiere realismo, detalle, rareza o un mundo entero, constrúyelo; no lo
reduzcas a lo que trae el taller.

## Cómo se escribe
El código es el cuerpo de una función: `THREE` y todo el taller ya están a la mano. Puedes poner `import` arriba y usar `await`.

**Un modelo** termina con `return` y el objeto:

    const { esq, cara } = muneco({ peinado: 'rulos', ropa: '#e2574c' })
    vestir(esfera(0.05, '#ff5a5a', { en: cara(0, -0.12) }), esq, 'cabeza')      // nariz de payaso
    accion(esq, 'malabares', (u) => ({ brazos: [70 + 20 * Math.sin(u * 6.28), 15], codos: 80 }), { dura: 1 })
    return esq

- Medidas: un personaje mide 1; un objeto, lo que quieras. Mira a +z, los pies en y = 0. En un **escenario** un personaje mide
  1.4, la acción pasa en el origen y la cámara mira desde +z; `cielo('#hex')` es su fondo.
- Con `guardar` queda en la biblioteca, con su código: sirve en escena_3d, en otros videos (`await modelo('id')`) y en
  cualquier proyecto. `hacer: "codigo"` te devuelve el código de uno guardado.

**Un video** devuelve lo que pasa en el segundo `t`. Tienes además `escena`, `camara`, `renderer`, `ancho`, `alto`, `fps`,
`duracion` y `g2d` (un lienzo 2D encima de todo, limpio en cada cuadro: textos, marcos, dibujos):

    luces(escena, { cielo: '#bfe3ff' })
    const zorro = actor(animal({ color: '#e8793a', cola: 'peluda' }), { alto: 0.8 })
    escena.add(terreno(), zorro.objeto)
    return (t) => {
      actuar(zorro, t, [[0, 'correr', [0, 0, 0]], [2, 'sentarse']], { desde: [-5, 0, -2] })
      mover_camara(camara, t, [[0, [0, 1.5, 7], [0, 0.6, 0]], [4, [1, 1, 3], [0, 0.6, 0]]])
    }

- Todo sale de `t`: nada de relojes ni `Math.random()` suelto (`azar(semilla)`). Los cuadros van en orden, así que una simulación
  puede avanzar `dt` en cada uno: `(t, { dt, u }) => …`.
- Si dibujas tú (EffectComposer, varias pasadas, WebGPU a un lienzo con `g2d.drawImage`), devuelve `true`.
- Fondo transparente: `transparente: true` y no pongas `escena.background`. Sale un clip para poner encima de un video real.

## Personajes que actúan
- **Escala**: una persona o Zuno mide 1.5; un niño 1.1; un perro 0.6. Un asiento, 0.45 de alto; una mesa, 0.75; una puerta,
  2.1; un mostrador, 1.0. Pon primero al personaje y mide lo demás contra él.
- `actuar` ya hace que nunca se quede de piedra (respira, mece cabeza, brazos y antenas), que al llegar caminando se pare, y
  que cada animación ponga su cara, sus lágrimas, su vapor o sus zetas y su cara roja (enojarse). Mándalo tú con
  `zuno.cara('Triste')` (`zuno.caras` es la lista; `cara(null)` la suelta) y `zuno.rojo(0.8)`.
- **Marionetas 2.5D** (`ficha.tipo: "marioneta"`, hechas con `python kit/kit.py marioneta` desde una imagen): se usan igual,
  `modelo('<id>')`, `actuar` y `m.cara('Feliz')`; siempre miran a la cámara (son planas). Sabe quieto, caminar, correr,
  saludar, hablar (mueve la boca si tiene «Boca abierta»), senalar, celebrar, saltar, asentir, negar, enojarse, llorar,
  asustarse, sorprenderse, pensar, bailar y dormir; parpadea si tiene «Ojos cerrados».
  Solo para personajes planos (papel recortado, 2D de colores planos): uno con volumen (3D, realista) se ve mal desarmado.
- **Caras de perfil (marionetas)**: `python kit/kit.py marioneta-caras-perfil <carpeta> --cara "Feliz=feliz.png" --cara ...`
  con la figura de perfil pedida a Banana con otra expresión (mismos nombres que las caras de frente). Encaja la imagen
  (también si vino en espejo), toma solo la cara e iguala la piel; `cara()`, los gestos y el hablar cambian las dos vistas.
- **Caras del mismo tamaño (marionetas)**: al poner las caras de frente se encajan solas a la escala de la cabeza y solo
  cambia la cara; «Boca abierta» cambia solo la boca y «Ojos cerrados» solo los ojos (al hablar y parpadear no se mueve
  nada más). Cada gesto tiene además su versión hablando (`hablando` en marioneta.json): con `m.cara('Enojado')` y
  `hablar` habla enojada. Una marioneta hecha antes se arregla con `python kit/kit.py marioneta-encajar-caras <carpeta o id>`.
- **Banco de pruebas de una marioneta**: `python kit/kit.py probar-marioneta <id>` la pone a hacer todo lo que sabe (las
  acciones de fábrica, las copiadas de video, caminar y correr de frente y de lado) y la revisa cuadro por cuadro; cada
  aviso dice qué estaba haciendo en ese momento. Úsalo al armar una marioneta nueva o al cambiarle piezas o animaciones.
- **Dibujos de reemplazo, pies y perfil (marionetas)**: un títere tiene un solo dibujo por pieza, y de frente no se puede
  mostrar lo que va hacia la cámara. Como en los recortes profesionales, cada pieza puede tener otros dibujos que la
  marioneta pone sola según la pose: `kit.py marioneta-reemplazo <id> --pieza antebrazo_i --imagen mano-arriba.png --cuando
  '{"apunta": [105, 180]}'` (la palma de frente cuando el brazo sube; `--espejo` para el otro lado) o una pierna en escorzo
  con `--cuando '{"frente_i": [0.5, 9]}' --oculta pierna_i,pie_i --capa 3.5` (la rodilla delante de la falda; copiar-movimiento
  pone `frente_*` cuando la rodilla de la persona viene hacia la cámara). En una animación, `v_<pieza>: 1` fuerza el primer
  reemplazo. Los pies van sueltos con su tobillo (`marioneta-pies <id>` para una marioneta vieja): se apoyan planos y
  cuelgan cuando la rodilla sube; `tobillo_*` los gira. `marioneta-perfil <id>` arma la misma marioneta de perfil: actuar
  la muestra así cuando camina hacia un costado, mirando hacia donde va (`m.vista('perfil', -1)` / `m.vista(null)`), con
  su caminar y correr de perfil.
- **Movimiento copiado de un video**: `python kit/kit.py copiar-movimiento video.mp4 --marioneta <id> --nombre bailar` sigue el
  esqueleto de la persona (DWPose, local) y lo guarda como una animación más de la marioneta (en su marioneta.json): se usa con
  `actuar(m, t, [[0, 'bailar']])`. Las manos y los pies van a donde los tiene la persona, en proporción al títere (IK; casi
  estirado cuenta como estirado, y una rodilla que sube hacia la cámara se dobla hacia afuera con el pie debajo), y ninguna
  articulación gira más de ~390°/s, lo mismo que acepta la revisión de movimiento. Mejor un video de cuerpo entero, de frente y con cámara fija. `--partes arriba` copia
  solo brazos, torso y cabeza (gestos, alguien sentado); `--en-sitio`, sin correrse de lado; `--fuerza 0.7` lo suaviza.
- **Una animación que no tiene** (tropezar, hablar por teléfono): hazla con la herramienta `blender` e `importa: "<id>"`; queda
  en el personaje y aquí la usas con `actuar` como las demás.
- **Sentarse de verdad**: `sentar(zuno, banco, 'sentarse', 3, { desde, mira })` una vez, antes del `return`: pone el asiento bajo
  sus nalgas y le da la altura justa. **Que no atraviese nada**: `apartar(banco, [zuno, cliente])` en cada cuadro lo empuja.
- **Caras de un .glb**: el .glb no guarda expresiones. Pon junto a su ficha (`modelos-3d/<id>/ficha.json`) una imagen con todas
  las caras en rejilla y dile dónde va: `"caras": { "imagen": "caras.png", "columnas": 4, "filas": 5, "zona": [u0, v0, u1, v1],
  "material": "cuerpo_y_cara", "nombres": ["Normal", "Feliz", "Parpadeo", …], "abiertos": ["Normal", …] }` y qué cara pone
  cada animación: `"gestos": { "llorar": [[0, "Normal"], [0.8, "Llorando"]] }` (segundos de la animación).
  Los huesos de efectos sin malla (lagrima_1…, vapor_1…, zeta_1…, burbuja, susto) reciben la suya solos.

## Historias largas o con mucho detalle
- **Varias tomas**: devuelve una lista. Cada una tiene su escena y su cámara, se arma cuando le toca y se suelta al pasar, así
  que puedes tener todos los lugares que quieras. `pasa`: segundos de fundido con la anterior; sin él, es un corte.

      return [
        { duracion: 6, preparar({ escena, camara }) { …; return (t) => { … } } },
        { duracion: 4, pasa: 0.5, preparar({ escena, camara }) { … } }
      ]

- **Por piezas**: guarda cada cosa con su nombre (`hacer: "pieza"`, con `export function …` y sus `import { caja } from 'taller'`)
  e impórtala donde la uses: `import { ciudad } from './ciudad.js'`. Todas las del proyecto están juntas. Así un mundo grande
  se hace en varios pedidos y un cambio no obliga a reescribir lo demás.
- **Para corregir**, no mandes el código otra vez: `cambios: [{ "antes": "…", "despues": "…" }]` sobre el que ya está.
- **Para medir o depurar**: `console.log(…)` sale en la respuesta (alturas, posiciones de huesos, cuántas cosas hay).
- **Para mirar**: `previa` da 8 imágenes; con `momentos: [3.2]` una sola y grande. Con `desde` y `hasta` sacas solo un trozo.
- **Para ver el movimiento** (una foto no lo muestra): `movimiento` recorre todos los cuadros (o `desde`/`hasta`) y mide cada
  articulación de cada personaje. Avisa de latigazos (mucho giro en un cuadro), piezas planas que se cruzan a la misma
  profundidad (se mezclan y parpadean), extremidades que nunca se mueven (rodillas tiesas), golpes de imagen y personajes fuera
  de cuadro, y da una hoja: papel cebolla por cada segundo (lo tenue es antes) y la gráfica del ángulo de cada articulación.
  Úsalo **siempre antes de sacar el video** de algo con personajes animados, y otra vez tras cada arreglo, hasta que salga limpio.
- Miles de cosas (pasto, público, ventanas, estrellas): `dispersar` o `THREE.InstancedMesh`, que pesan como una.
- Si el video dura minutos, saca un clip por capítulo y únelos en la línea de tiempo: se corrigen por separado.

## Archivos y librerías
- Imágenes, letras, .glb, .hdr del equipo: pásalos en `archivos` (rutas) y ábrelos como `./archivos/foto.png`. Dentro del código,
  una ruta suelta es `new URL('./archivos/foto.png', import.meta.url).href`.
- Cualquier librería de npm: `import X from 'https://esm.sh/nombre?external=three'` (físicas: `https://esm.sh/@dimforge/rapier3d-compat`).
- El sonido no va aquí: se pone en la línea de tiempo, en el segundo en que pasa cada cosa.

## Que se vea bien
- **Mira siempre la imagen** antes de decir que está listo. Pregúntate: ¿se reconoce sin explicarlo?, ¿se ve pobre?, ¿flota o
  atraviesa algo?, ¿la cara se lee? Corrige y vuelve a mirar.
- Un objeto convence por su silueta y por sus segundas formas: bordes redondeados, piezas encajadas, variación de color, desgaste.
  Tres primitivas pegadas parecen un boceto. Para lo orgánico, `masa` y `tubo`; para lo hecho a mano, `deformar`.
- Un lugar necesita primer plano, medio y fondo, y cosas de distinto tamaño. `niebla` en `luces` separa los planos.
- La luz cuenta la hora y el ánimo: un sol bajo y cálido, un contraluz, una noche azul con ventanas prendidas.
- Nadie está tieso: peso que cambia, cabeza que mira a donde va a ir, anticipación antes del gesto. Escalona lo que pasa a la vez.
- Mueve la cámara con intención y cambia de plano (general, medio, detalle). Sigue la acción; no la dejes salir del cuadro.
- **El estilo lo decides tú**, cada video el suyo: no hay uno de fábrica. Para un dibujo con sombra de corte seco tienes
  `caricatura(escena, { sombra, piel, sol, direccion })` con tus colores; para lo demás, materiales y shaders propios.
  Si un estilo gusta, guárdalo desde el chat como tarjeta de estilo y el próximo video lo repite.
- Estilos: realista (rugosidad y texturas con `textura`), caricatura (`contorno`), low poly (`material(c, { facetas: true })`),
  plastilina (`deformar` suave), anime (`THREE.MeshToonMaterial`), neón (`brilla` y bloom), miniatura (BokehPass)… o el que inventes.
