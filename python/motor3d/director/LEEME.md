# El director: un video 3D desde `escena.json`

Con los estilos que traen director (su carpeta tiene `kit.js` y `director.json`), **no programas la escena**: escribes
`escena.json`, que dice qué cosas salen y qué pasa en cada momento, y un comando hace lo demás. El material, la luz, la
cámara, el aplastado, las letras, el sonido y el render los pone el estilo, siempre bien hechos.

**Tú pones la historia; el estilo pone el oficio.** Si el usuario dirige (una luz, un plano, un lente, un color), eso
va en `escena.json` y manda sobre el estilo. Lo que no pida, no lo pongas: el estilo ya lo resuelve.

## Los pasos

0. `node motor3d/director/hacer.mjs --hechos`: los objetos ya hechos (tiburón, ballena, pez, árbol, nube…) y los
   ambientes (mar, cielo, bosque). **Úsalos siempre que sirvan**: están bien terminados y se reconocen al instante.
1. **La historia.** Si el usuario trajo su guion o su historia, respétala tal cual. Si solo dio un tema o un título,
   escríbela tú: un gancho en el primer segundo, el problema, la explicación y el cierre. Cada idea es un momento.
2. **Escribe `escena.json`** en tu carpeta de trabajo (el formato, abajo).
3. `node motor3d/director/hacer.mjs escena.json --revisa`: dice **todo** lo que falla de una vez. Arréglalo y repite
   hasta que diga ✓.
4. `node motor3d/director/hacer.mjs escena.json --previa`: deja una imagen por momento en `previas/` y todas juntas en
   `previas/hoja.jpg` (unos segundos). **Míralas**: ¿se entiende cada momento?, ¿algo tapa a otra cosa?, ¿hay algo
   demasiado chico? Corrige `escena.json` (lugares, tamaños, planos) y vuelve a sacarlas.
5. `node motor3d/director/hacer.mjs escena.json --salida salida/video.mp4`: el video con su sonido (y la voz, si la
   pusiste). Tarda de 1 a 2 minutos por cada 10 s. Con `--rapido` sale antes y con menos calidad, para probar. Dentro
   de Recorte lo arma su editor: la escena entra como una toma con su sonido y la voz va en su pista. Si Recorte no
   responde (o con `--sin-editor`), el motor lo mezcla solo.

## El formato

```json
{
  "estilo": "plastilina",
  "formato": "9:16",
  "voz": { "archivo": "voz/voz.wav", "palabras": "voz/voz-palabras.json", "desde": 0 },
  "direccion": { "fondo": "#5fb3d9", "luz": "estudio" },
  "objetos": [ … ],
  "momentos": [ … ]
}
```

- `estilo`: el id del estilo (`plastilina`).
- `formato`: `9:16` (vertical, por defecto), `16:9` o `1:1`.
- `voz` (opcional): la narración y el json de sus palabras con su segundo. Este json es el de la transcripción de
  Recorte o de `kit.py palabras`. Con voz, los momentos se anclan a lo que se dice, el video dura lo que la voz más un
  segundo, y la música de fondo se apaga sola. Si la voz la genera Recorte, pon `"voz": { "frases": "voz/narracion.txt" }`
  (una frase por renglón, ya hechas con `kit.py voz`): el motor las junta, pone cada palabra en su segundo y en el editor
  cada frase queda suelta, para corregir solo una. `desde` es el segundo del video en que empieza la voz.
- `duracion` (opcional): en segundos. Si no la pones, sale de la voz o de los momentos.
- `ambiente` (opcional, pero casi siempre conviene): dónde pasa (`mar`, `cielo`, `bosque`). Pone el suelo, el color
  del fondo, la luz, el decorado alrededor de la acción (algas, rocas, corales, árboles, nubes…), la niebla del agua o
  las burbujas. También sirve el id de un escenario propio (de Blender o traído por el usuario; salen con `--hechos`):
  entra entero, con su cielo, y la acción pasa en su claro. Sin ambiente, el set es una cartulina de un color, lo que conviene para un producto o una idea suelta.

### `objetos`: qué cosas salen

Cada objeto tiene un `id` (minúsculas, sin espacios) y **una** de estas formas de hacerlo:

- **`hecho`**: un objeto ya hecho y bien terminado (la lista sale con `--hechos`):
  `{ "id": "megalodon", "hecho": "tiburon", "real": 16, "colores": { "lomo": "#5c6f80" } }`. Es lo primero que
  tienes que mirar: un tiburón, una ballena o un árbol hechos así se reconocen al instante. Los que nadan o vuelan ya
  están a su altura y se mueven solos.
  **Proporciones**: los hechos traen su tamaño real y el director los pone en proporción entre ellos (una ballena más
  grande que un pez, sin que el pez desaparezca). Si el tuyo mide otra cosa, dilo en metros con `"real"` (un megalodón:
  `"real": 16`). `tam` lo agranda o achica encima de eso (1 = su proporción; 1,3 = un poco más grande).
- **`partes`**: lo armas con formas simples y el estilo las vuelve de su material. Es lo normal. Cada parte lleva:
  - `forma`: `cuerpo` (un cuerpo vivo a lo largo del eje x, de la cola a la nariz: `perfil` pez, tiburon, ballena,
    gota o huso, o una lista [[0, grosor], …, [1, grosor]]; `largo`, `grosor`, `alto`, `ancho`, `vientre`, `curva`),
    `aleta` (una lámina curva para aletas, alas, orejas o pétalos: `largo`, `alto`, `barrido`, `grosor`), `esfera` (`radio`), `caja` (`tam`: [ancho, alto, fondo]; `redondeo`), `cilindro` (`radio` o [arriba, abajo],
    `alto`), `disco` (`radio`, `alto`), `cono` (`radio`, `alto`), `capsula` (`radio`, `largo`), `toro` (`radio`, `grosor`),
    `gota` (`radio`), `hoja` (`largo`, `ancho`) o `tubo` (`puntos`: [[x, y, z], …], `radio`);
  - y, si hace falta, `color` (hex), `en` ([x, y, z] dentro del objeto), `giro` ([x, y, z] en grados) y `escala` ([x, y, z]).

  Unidades: 1 = el alto de una maceta. Un objeto mediano mide de 1 a 2. Las cosas largas (un tiburón, un auto) se
  arman a lo largo del eje x, con el frente hacia +x.
- **Esculpido** (`"esculpir": true` con `partes`): para un animal, un personaje o cualquier cosa orgánica que no esté
  hecha. Las partes **se funden en una sola masa**, como plastilina modelada a mano, en vez de quedar pegadas como un
  kit (así están hechos el tiburón, la ballena y el pez). Partes de la masa:
  - `espina`: una línea de puntos con su grosor, `"puntos": [[x, y, z, radio], …]`. Sirve para el cuerpo, la cola, las
    aletas, las patas o el cuello: grueso donde hay carne y fino en las puntas. Para una aleta plana, `escala` [1, 1, 0.4].
  - `elipsoide` (`radio`, `escala`), `caja` (`tam`, `redondeo`) y `toro`.
  - Con `"resta": true` la parte se hunde en la masa (una boca abierta, branquias, un ombligo), y con `color` pinta el hueco.
  - Con `"pinta": true` solo pinta su zona, con un borde irregular (la panza clara, una mancha). Lo que lleve
    `"propio": true` (las aletas) no se pinta.
  - Con `"suelta": true` va pegada encima como pieza aparte (ojos, dientes, lengua), con las formas de `partes`.
  - Del objeto: `suave` (cuánto se funden las partes, unos 0,06-0,18) y `amasado` (cuánto se nota la mano, de 0,5 a 2).
  Proporciones de caricatura: cabeza grande, cuerpo gordito, aletas y colas gruesas y redondeadas, nada fino ni afilado.
- **`modelo`**: un modelo de la biblioteca (`modelos-3d/<id>/`), que el estilo viste con su material. Con `tam` le das
  el alto que quieras.
- **Personaje propio** (`"modelo": "<id>"` de un personaje con esqueleto que trajo el usuario; `--hechos` los lista con sus
  acciones): `{ "id": "zuno", "modelo": "zuno", "en": "centro" }`. Conserva sus colores y su cara (`"vestir": true` le pone
  el material del estilo) y `tam` es su alto (1,4 por defecto). Hace sus animaciones por su nombre, además de `va`,
  `camina`, `corre`, `quieto`, `gira`, `mira`, `salta`, `aparece` y `sale`.
- **`personaje`**: el personaje del kit, que camina, saluda, habla, señala y festeja. Por ejemplo:
  `{ "pelo": "coletas", "cara": "feliz", "colores": { "ropa": "#e2574c" } }`. `tam` es su alto (1,4 por defecto).
- **`libre`**: la ruta de un `.js` tuyo, solo si algo no se puede armar con partes y sabes programar Three.js. El
  archivo exporta `crear({ THREE, U, kit })`, que devuelve un `THREE.Object3D`. Usa `kit.material(color)` y
  `kit.forma(geometria, { tam })` para que sea del estilo. Puede exportar también `animar(objeto, t)`.

Además, cada objeto puede llevar:
- `en`: dónde está. Puede ser:
  - un lugar: `centro`, `izquierda`, `derecha`, `fondo`, `frente`, `fondo-izquierda`, `fondo-derecha`, `frente-izquierda`
    o `frente-derecha`; o en la pared: `arriba`, `arriba-izquierda` o `arriba-derecha`;
  - `[x, y, z]`;
  - `{ "sobre": "<id>" }`: encima de otro objeto, y se mueve con él;
  - `{ "junto": "<id>", "lado": "izquierda" }`.

  Si no dices `en`, el director los pone en fila. Lo que pones en un lugar con nombre se separa solo si choca con otro.
- `tam`: su tamaño (1 = como lo armaste; en un hecho, 1 = su proporción real).
- `real`: lo que mide en la realidad, en metros. Con él, el director lo pone en proporción con lo demás.
- `giro`: hacia dónde mira, en grados.
- `color`: el color de las partes que no digan el suyo.
- `vida`: lo que hace solo todo el tiempo: `nada` (como un pez), `mece` (como un alga) o `flota`.
- `altura`: a qué altura está si se pone en un lugar del suelo (lo que nada o vuela).

### `momentos`: qué pasa, en orden

Cada momento empieza en una palabra de la voz (`"palabra": "megalodón"`, de una a tres palabras seguidas, y `"vez": 2`
si se repite) o en un segundo (`"t": 4.2`). Dura hasta que empieza el siguiente. Lleva lo que pase en él:

- **`sonido`**: un efecto real de la biblioteca de Recorte (`kit.py sonidos`) en ese momento: `"puerta"` o
  `{ "sonido": "monedas", "volumen": 0.4, "desfase": 0.2 }`. **Por defecto no hay ninguno** (las acciones ya no suenan
  solas): ponlo solo si el usuario quiere efectos o si lo que se ve hace ese ruido de verdad. La música es real y la
  pone el estilo.
- **`hace`**: una acción o una lista de acciones. Cada acción es `{ "quien": "<id>", "accion": "…", … }` y puede llevar
  `dura` (segundos) y `despues` (segundos después de que empieza el momento, para escalonar).

  | accion | qué hace | opciones |
  |---|---|---|
  | `aparece` | entra | `como`: `arma` (se arma pieza a pieza, como en stop-motion; lo normal en Plastilina), `nada` (entra nadando desde un lado: lo normal en lo que nada), `pop`, `cae`, `salta`, `crece`, `desliza` o `pega` (se pega aplastándose, para la pared); `desde`: izquierda, derecha, arriba, abajo, frente o atrás |
  | `sale` | se va | `como`: `encoge` (por defecto), `cae`, `salta`, `desliza` o `hunde`; `hacia`: un lado |
  | `nada` | nada hasta un lugar, mirando hacia donde va y batiendo la cola | `a` o `camino`, como `va` |
  | `ataca` | toma impulso, se lanza contra algo y vuelve | `a`: a quién |
  | `va` | se mueve (toma impulso, se lanza y llega pasándose un poco) | `a`: un objeto, un lugar o [x, y, z]; o `camino`: [lugares o puntos]; `arco` (alto del salto); `orienta`: true para que mire hacia donde va; `sobre`: true para quedar encima de su destino |
  | `gira` | gira | `vueltas` (1) o `grados`; `eje`: y (por defecto), x o z |
  | `escala` | crece o se achica | `a`: el tamaño final (1,5 = la mitad más grande) |
  | `salta` | salta en su lugar | `veces`, `alto` |
  | `tiembla` | tiembla (miedo, frío, un golpe) | |
  | `color` | cambia de color | `a`: "#hex" |
  | `flota` | flota (en el agua, en el aire) desde ahí hasta el final | `alto` |
  | `late` | late o respira | `cuanto`, `ritmo` |
  | `mira` | gira hacia algo | `a` |

  El personaje sabe además `camina` (`a`), `saluda`, `habla`, `senala` (`a`), `festeja`, `piensa` y `cara` (`como`:
  feliz, sorpresa, triste, enojo, piensa o neutro).

  Un personaje propio hace sus animaciones poniendo su nombre en `accion` (`"accion": "llorar"`). La que se repite sigue
  hasta que haga otra cosa; la que no (sentarse) se queda en su última pose. `veces` o `dura` la acotan y después vuelve a
  estar de pie; `velocidad` la acelera o la frena (1 = como viene). `camina` y `corre` (`a` un lugar, un objeto o [x, y, z])
  van al paso de lo que avanza, sin patinar; hacia un objeto, se para a su lado. Cada uno
  tiene su paso: si la distancia es mucha para el tiempo, el director de arte dice cuánto darle. Después de `mira` vuelve a dar la cara al hacer lo siguiente; con `"orienta": true` se
  queda mirando (dos que conversan).

  Los objetos que tienen un `aparece` no se ven hasta entonces; los demás se ven desde el principio.
- **`texto`**: la palabra clave en pantalla, de una a tres palabras (la frase ya la dice la voz): `"texto": "18 METROS"`
  o `{ "dice": "…", "donde": "pared" | "arriba" | "abajo" | "izquierda" | "derecha" | "centro", "tam": 0.6, "color": "#hex", "queda": true }`.
  Se va cuando entra el siguiente, salvo que lleve `"queda": true`. Sin `tam`, va tan ancha como lo que acompaña.
- **`camara`** (todo opcional; sin ella, el director encuadra lo que actúa):
  - `mira`: un id o una lista de ids;
  - `plano`: `detalle`, `cerca`, `medio`, `general` (todo lo que hay en escena) o `todo` (todos los objetos del video);
  - `angulo`: `frente`, `alto`, `bajo`, `izquierda`, `derecha` o `cenital`;
  - `mov`: `acerca`, `aleja`, `rodea`, `rodea-izquierda`, `sube`, `baja`, `quieta` o `sigue` (va detrás del que mira);
  - `giro` e `inclina`: grados de más.
- **`luz`**: cambia la luz desde ese momento (con medio segundo de paso). Puede ser un nombre: `estudio`, `suave`,
  `lateral`, `contraluz`, `atardecer`, `noche`, `dramatica` o `misterio`. O un objeto, para dirigirla:
  `{ "tipo": "contraluz", "desde": "derecha", "color": "#ffb36b", "fuerza": 1.2, "dureza": 0.4, "relleno": 0.3 }`.
  En él, `desde` es izquierda, derecha, arriba, frente, atrás, abajo o [x, y, z]; `dureza` va de 0 (sombra suave) a 1
  (sombra dura) y `relleno` de 0 a 1 (cuánto se ve lo que está en sombra).
- **`fondo`**: cambia el color del set (el mar que se oscurece, el cielo de noche).

### `direccion` (todo opcional: sin ella, manda el estilo)

- `fondo`: el color del set.
- `luz`: igual que en un momento.
- `lente`: en mm. 24-35 es abierto, 45-50 normal y 85 o más cerrado.
- `desenfoque`: de 0 (todo nítido) a 1 (miniatura).
- `ritmo`: `stopmotion` (a poses, como animación a mano) o `fluido`.
- `acabado`: `{ grano, vineta, saturacion, contraste, exposicion }`.
- `musica`: true **solo si el usuario pidió música** (sin pedido, el video va sin música); `{ "pista": "<nombre>" }` la elige.

## Lo que mira el director de arte

Las previas miden cada momento y dicen si lo que actúa se ve chico o queda cortado: arréglalo antes del video.
El revisor avisa de lo que hará que se vea feo: un objeto que ya existe hecho y que armaste con bolas, un animal de dos
cápsulas o un video sin ambiente. Antes del video, mira `previas/hoja.jpg` y pregúntate:
- **¿Se reconoce cada cosa sin leer el texto?** Un tiburón tiene que verse tiburón: su silueta, su aleta, su cola, sus
  dientes. Si no, usa un `hecho` o arma mejor su silueta con `cuerpo` y `aleta`.
- **¿Se nota dónde pasa?** El mar, el cielo, el bosque: un `ambiente`.
- **¿Lo importante se ve grande?** Si queda chico, usa un plano `cerca` o un `tam` mayor.
- **¿Algo tapa a otra cosa, o un texto tapa lo que importa?** Cambia lugares o `donde` del texto.

## Un ejemplo corto

```json
{
  "estilo": "plastilina",
  "formato": "9:16",
  "ambiente": "mar",
  "objetos": [
    { "id": "megalodon", "hecho": "tiburon", "en": "centro", "real": 16 },
    { "id": "ballena", "hecho": "ballena", "en": "fondo-derecha" },
    { "id": "pez", "hecho": "pez", "en": [-0.9, 1.5, 0.3] }
  ],
  "momentos": [
    { "t": 0.3, "hace": { "quien": "megalodon", "accion": "aparece", "como": "desliza", "desde": "izquierda" }, "texto": "MEGALODÓN" },
    { "t": 2.4, "hace": { "quien": "pez", "accion": "aparece" }, "texto": "18 METROS", "camara": { "mira": ["megalodon", "pez"], "mov": "rodea" } },
    { "t": 4.6, "fondo": "#1d4f6e", "luz": "noche", "texto": "MAR FRÍO", "camara": { "plano": "general" } },
    { "t": 6.6, "hace": [ { "quien": "ballena", "accion": "aparece", "como": "desliza", "desde": "derecha" }, { "quien": "ballena", "accion": "sale", "como": "desliza", "hacia": "derecha", "despues": 1.3 } ], "texto": "SIN COMIDA" },
    { "t": 8.8, "hace": { "quien": "megalodon", "accion": "sale", "como": "hunde", "dura": 1.3 }, "luz": "dramatica", "texto": "EXTINTO" }
  ]
}
```

Más ejemplos en la carpeta del estilo (`habilidades/estilo-<id>/ejemplos/`).

## Que tenga vida

Un video vivo es uno donde **siempre se mueve algo con intención**: no un objeto que aparece y se queda quieto.
- Cada momento tiene una **acción**, no solo un texto: el tiburón `nada` hacia su presa, la `ataca`, la presa huye
  (`nada` lejos), la ballena pasa nadando, el tiburón se `hunde`. Varias acciones a la vez, escalonadas con `despues`.
- Lo que nada se mueve solo (ondula y bate la cola), y más fuerte cuando avanza o ataca: haz que avance.
- Usa `camino` con dos o tres puntos para que un animal recorra la escena en vez de ir en línea recta.
- Entradas variadas: `arma` para lo que se construye, `nada` para lo que llega nadando, `cae` o `salta` para lo que
  llega con peso.

## Lo que hace bien un video
- **El primer segundo ya engancha**: algo entra o pasa en el momento 1, no un plano vacío.
- **Una idea por momento**, y algo nuevo cada 1,5-3 s. Si un momento dura más de 4 s, pártelo en dos.
- **Objetos reconocibles**: tres o cuatro partes bien puestas valen más que veinte. Lo que identifica a la cosa (la
  aleta del tiburón, el asa de la taza) más grande de lo real, como un juguete.
- **Pocos colores**, los de la marca si la hay. Los textos, cortos.
- Revisa siempre las previas antes del video: es lo que ve el usuario.
