# Cine 3D

Una escena 3D a medida, de calidad de comercial, con el texto del Explicativo encima. **La escena la programas tú**
(`escena.js`, Three.js): el objeto, el lugar, los personajes, la cámara y lo que pasa en cada segundo. Este motor pone lo
que ya está resuelto: la voz al ritmo, el titular y el texto palabra por palabra, el cierre de la marca, la mezcla y el
render. El kit `piezas.js` es ayuda opcional, no una plantilla.

```
node motor3d/cine/hacer.mjs cine --revisa                    todo lo que falla, de una vez
node motor3d/cine/hacer.mjs cine --previa                    cine/previas/hoja.jpg (un cuadro cada 2 s)
node motor3d/cine/hacer.mjs cine --salida salida/video.mp4   el video con su sonido
```

Dentro de Recorte, el video lo arma su editor: aquí se renderiza solo la escena, que entra como una toma, y el titular,
el texto, la voz, la música, los sonidos y el cierre van en sus pistas, para que el usuario los cambie a mano. Si Recorte
no responde (o con `--sin-editor`), el motor lo hace todo solo, como antes.

Ejemplo completo (un termo con corte técnico): `motor3d/cine/ejemplo/`.

## La carpeta

| archivo | qué es |
|---|---|
| `cine.json` | formato, voz, titular, color, tema del texto y, solo si van, cierre, música y sonidos |
| `escena.js` | tu escena: `export async function construir(E, D)` y, si quieres, `export const ACABADO = { … }` |
| `subtitulos.txt` | el guion, una frase por renglón, con `*negrita*`, `[caja]` y `{Icono}palabra` |
| `guion.md` | el guion (sin voz todavía, sirve para probar: las palabras salen a ritmo de voz) |
| lo demás | tus otros `.js`, imágenes y carpetas se copian junto a la escena (impórtalos con `./…`) |

## cine.json

```json
{
  "formato": "9:16",
  "voz": { "frases": "../voz/narracion.txt", "velocidad": 1.12 },
  "titular": "¿Por qué no se enfría?",
  "luz": "#4fb3ff",
  "texto": { "tema": "oscuro" },
  "cierre": { "clip": "../entrada/logo.mp4", "dura": 3 },
  "muestras": 24
}
```

- `formato`: `9:16`, `16:9`, `1:1` o `4:3`.
- `voz`: `{ "frases" }` (las de `kit.py voz`, se juntan al ritmo del estilo) o `{ "archivo", "palabras" }` (la voz del
  usuario con sus palabras de `kit.py palabras`). Sin voz, las palabras salen de `guion.md` (solo para probar).
- `titular`: el gancho, de dos a cinco palabras, enorme y en mayúsculas en el primer segundo (`false` para quitarlo; sin
  él, la primera frase). `luz`: el color de su última palabra.
- `texto.tema`: `oscuro` (letra blanca, sobre fondo oscuro) o `claro` (letra negra); si el fondo cambia,
  `"tramos": [{ "desde": 0, "tema": "oscuro" }, { "desde": 8.5, "tema": "claro" }]`. `"banda": true` pone una franja
  detrás del texto (si el fondo es muy movido).
- `cierre` (solo si el usuario trajo su logo): `{ "clip" | "imagen", "dura", "fondo", "sonido" }`. Sale después de la
  voz, a pantalla completa y sin texto.
- `musica` (**solo si el usuario la pidió o la trajo**): `"../medios/musica.mp3"` o `{ "archivo", "volumen", "desde" }`.
- `sonidos` (**solo si los pidió**): `[{ "sonido": "puerta", "en": 3.2, "volumen": 0.45 }]` de la biblioteca real
  (`kit.py sonidos`), o `{ "archivo": "…", "en": … }`.
- `duracion`: si no, la de la voz más 0,6 s. `muestras`: calidad del render (24; 8 con `--rapido`). `previas`: los
  segundos exactos de las previas, si quieres otros.

## escena.js

```js
import * as THREE from 'three'
import * as K from './piezas.js'          // opcional
import { U } from './escenario.js'

export const ACABADO = { exposicion: 1.1, vineta: 0.14 }   // opcional

export async function construir(E, D) {
  // el mundo, una vez
  const t1 = D.cuando('dos paredes')      // el segundo en que la voz dice eso (D.cuando(frase, 2): la segunda vez)
  E.alActualizar((t) => {
    // cada cuadro: la cámara y todo lo que se mueve, en función de t
    E.camara([2, 1.5, 3], [0, 1, 0], 32)
    E.enfoque([0, 1, 0], 0.01)
  })
}
```

- `E` (el escenario, `motor3d/escenario.js`): `E.scene`, `E.renderer`, `E.camara(pos, mira, fov)`, `E.enfoque(punto,
  apertura)`, `E.entorno({ arriba, horizonte, abajo, paneles })`, `E.sol(…)`, `E.cielo(…)`, `E.foco(…)`,
  `E.alActualizar(fn)`, `E.encima(fn(ctx, t, W, H))` (dibujo 2D debajo del texto: gráficos, no subtítulos).
- `U`: `U.tramo(t, a, b, curva)` (0→1 entre a y b), `U.curva.entraSale`, `U.camino(claves)`, `U.mezcla`, `U.limitar`,
  `U.resorte`, `U.azar` (al azar con semilla), `U.lienzo` (texturas en un canvas).
- `D`: lo de cine.json más `D.duracion`, `D.palabras` (cada palabra con `inicio` y `fin`), `D.cierre` y
  `D.cuando(frase, vez)`. **Ata todo a la voz con `D.cuando`**, nunca con segundos a mano: si cambia la voz, la escena la
  sigue.
- Todo depende solo de `t` (el render pide cuadros sueltos, en cualquier orden): nada de `Date.now()`, `Math.random()`
  sin semilla ni estados que se acumulan de un cuadro al siguiente.
- **Deja libre el tercio de arriba del cuadro**: ahí van el titular y las frases (el ejemplo mira un poco más arriba del
  centro del objeto para que quede abajo).
- Un modelo de la biblioteca (`modelos-3d/<id>/modelo.js`): `import { crear, animar } from './modelos-3d/<id>/modelo.js'`,
  `const g = crear(THREE, opciones)` y en cada cuadro `animar(g, t, { prop: 0..1 })`. No le cambies los materiales.

## El kit (piezas.js), todo opcional

```js
const tex = K.texturas()                       // aceroPerforado, aceroCepillado, madera, azulejo, tela, concreto, halo
const c = K.corte(E, { normal: [-1, 0, 0], desde: 0.5, hasta: 0 })   // el corte técnico; en cada cuadro c.abrir(0..1)
const mat = K.materiales({ tex, planos: c.planos })                  // esmalte, plastico, plasticoMate, cromo, acero,
                                                                     // aceroCepillado, goma, vidrio, negro, madera,
                                                                     // tela, ceramica, cobre, oro, emisor(color), M({…})
const luz = K.luces(E, 'producto')             // producto, hogar, noche, dramatica, exterior; luz.mirar(p) en cada cuadro,
                                               // luz.poner('noche', k) para pasar de una a otra
K.estudio(E, { fondo: '#0b1f3a' })             // estudio infinito sin horizonte (piso del color del fondo + su sombra)
K.cuarto(E, { piso: 'madera', pared: '#e9e4da', azulejos: 1.2 })     // cocina, baño, lavandería, consultorio…
K.exterior(E, { suelo: 'cesped' })             // cielo de degradado y suelo que se pierde en la niebla
const cam = K.recorrido([[0, pos, mira, fov], [D.cuando('…'), pos, mira, fov], …])   // y K.plano(E, cam(t), 0.01)
const o = K.orbita({ centro, radio, alto, desde, hasta, t0, t1 })
const m = K.marca(E, { color: '#4fb3ff', en: [x, y, z], tam: 0.2 })  // un halo que late; m.poner(fuerza, t)
new THREE.Mesh(new K.RoundedBoxGeometry(w, h, d, 6, radio), mat.esmalte)
```

## Para que se vea de comercial

- **El objeto, detallado**: su forma de verdad (tornos con `LatheGeometry`, extrusiones, cajas redondeadas, bordes con
  bisel), con sus partes (botones, juntas, tornillos, etiquetas, pantallas con `emisor`). Cientos de líneas; nunca tres
  primitivas.
- **La cámara siempre se mueve un poco** y cambia de plano con cada idea: general → acercamiento a lo que se nombra →
  dentro (con el corte) → de vuelta. Profundidad de campo en lo que se mira.
- **Luz**: una de `K.luces` y `luz.mirar(lo que se mira)`; el contraluz del color de la marca recorta el objeto.
- **Personajes e historias**: cuerpo y cara con su forma, ojos que miran a lo que pasa, gestos que acompañan lo que se
  dice. Escena tras escena: cambia de lugar (`estudio` → `cuarto` → `exterior`), de luz (`luz.poner`) y de color.
- Mira la hoja de previas: que cada cuadro enseñe lo que se dice en ese segundo, que el texto no tape el objeto y que se
  entienda sin sonido.

## Repetir una salida en el editor

El motor conserva junto al directorio de render una copia muda `*.ultimo.mp4` y un registro `*.ultimo.mp4.json`. Puede reutilizar la última toma si coinciden los archivos locales preparados para la escena y la calidad. El editor vuelve a componer las pistas de la receta. Un cambio de contenido visual exige renderizar de nuevo la toma completa. Las luces quedan dentro de la imagen renderizada.

Usa `--sin-cache` para descartar la referencia anterior y forzar el render, por ejemplo si ha cambiado una dependencia externa o el motor instalado. Esta optimización se aplica a la ruta del editor. La opción `--rapido` sigue siendo una elección explícita de calidad.
