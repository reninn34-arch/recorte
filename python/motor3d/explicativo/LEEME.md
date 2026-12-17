# El explicativo: un video desde `momentos.json` (fase 1)

Como el explicativo de Sloth, rehecho para Recorte con el motor 3D. Un solo mundo que la cámara recorre de principio a
fin: cada cosa entra en la palabra que la nombra, en un hueco nuevo de la fila; lo ya dicho se queda atrás, apagado; lo
desmentido, gris; los temas (oscuro / claro) repintan el mismo mundo; al cierre, la cámara se aleja y se ve la fila
entera. Arriba, el texto palabra por palabra (el de Sloth: Figtree, *negrita*, [caja] y {Icono}palabra).

## Los pasos
1. `guion.md` (el guion), la voz y sus palabras, y `subtitulos.txt` (una frase por renglón, marcada como en Sloth).
2. `momentos.json` (abajo).
3. `node motor3d/explicativo/hacer.mjs <carpeta> --revisa`, luego `--previa` (mira `previas/hoja.jpg`) y el video
   (`--salida salida/video.mp4`). Dentro de Recorte lo arma su editor: el mundo (con sus tarjetas y sus clips) entra como
   una toma y el titular, el texto, la voz, la música, los sonidos y el cierre van en sus pistas, editables. Si Recorte
   no responde (o con `--sin-editor`), el motor lo hace todo solo.

Sin voz, las palabras salen de `guion.md` a ritmo de voz: sirve para probar.

La voz por frases (`"voz": { "frases": "../voz/narracion.txt" }`, la de `kit.py voz`) se junta al ritmo del estilo,
como en Sloth: sin el silencio de las orillas, con una pausa corta entre frases (más tras un punto) y ×1,12 más rápida
sin cambiar el tono (`"velocidad"`: 1 la deja como está). Con `"archivo"` y `"palabras"`, `"velocidad"` también la acelera.
Una frase larga se ve por páginas de dos renglones.

## momentos.json
```json
{
  "formato": "9:16",
  "paleta": { "oscuro": "#2a1d14", "claro": "#f3ead8", "luz": "#ffb347" },
  "voz": { "archivo": "voz/voz.wav", "palabras": "voz/voz-palabras.json" },
  "cosas": {
    "olla": { "icono": "CookingPot", "color": "protagonista", "tam": 1.4 },
    "escudo": { "icono": "ShieldCheck", "color": "regla" }
  },
  "momentos": [
    { "palabra": "Tu tamal", "cosa": "olla", "accion": "tiembla" },
    { "palabra": "La cal no", "cosa": "escudo", "accion": "late", "tema": "claro", "camara": { "plano": "primer", "movimiento": "orbita" } }
  ]
}
```
- `cosas`: cada una con `icono` (un ícono de Phosphor, en PascalCase: `ShieldCheck`, `Tooth`, `UserFocus`; sale sólido y
  extruido en 3D, como en Sloth; si Phosphor no lo tiene, uno de Lucide)
  o `modelo` (uno de `modelos-3d/`), `color` (`protagonista`, `segundo`, `dinero`, `pierde`, `regla`, `ajeno`,
  `apagado` o #rrggbb), `tam` (metros: 1,1 un ícono, 1,6 un modelo), `giro` y `en` ([x, z]: su sitio alrededor del
  centro de su escena). Cinco como mucho, con un protagonista que vuelve.
- `escenas` (arriba, como en Sloth): `{ "espejo": { "luz": "noche", "fondo": "#0b1f3a" }, "consultorio": { "luz": "dia",
  "fondo": "#eef5fc" } }`, y `escena` en el momento que la abre. Cada escena es un lugar de la fila con su luz (`estudio`,
  `dia`, `atardecer`, `noche`, `vela`, `neon`) y su fondo (el tema sale de lo claro del fondo); lo de esa escena se
  coloca alrededor de su centro y se queda puesto (volver a una cosa no la mueve). Sin escenas, cada cosa entra en un
  hueco nuevo de la fila. `vez` cuenta desde el principio de la voz, como en Sloth.
  Un modelo lleva además `opciones` (las de su ficha, para `crear`: colores) y `props` (cómo está en el primer cuadro).
- **La pieza central**: el protagonista mejor como un modelo que cambia con la historia que como un ícono. Si no está en
  `modelos-3d/`, se hace ahí (`<id>/modelo.js` y `ficha.json`, ver `modelos-3d/LEEME.md`) con sus `props` de 0 a 1, y
  se mira con `node motor3d/explicativo/hacer.mjs <carpeta> --modelo <id>` (`previas/modelo-<id>.jpg`: todo en 0 y
  luego cada prop en 1). Recorte la guarda en la biblioteca.
- `momentos`: `palabra` (de una a tres, tal cual se dicen) y `vez`; `cosa` (entra o vuelve aquí); `accion` (`golpea`,
  `late`, `tiembla`, `gira`, `salta`, `quieta`); `anima` (las props del modelo que cambian en esa palabra, con un
  resorte: `{ "tapa": 1 }`; lo que se anima y la cosa no trae en `props` arranca en 0); `gris: true` (lo desmentido); `tema` (`oscuro` / `claro`); `camara`
  (`plano`: general, medio, primer, detalle; `angulo`: frente, tres-cuartos, lado, picado, contrapicado, cenital;
  `lente`: angular, normal, tele; `movimiento`: fijo, dolly, alejar, orbita, grua, travelling; `corte: true`).
  Sin `camara`, el director elige un plano distinto en cada momento.

- `tarjeta` (lo 2D, clavado encima de la cosa del momento), una de:
  - `cifra`: `valor` (corto, con su unidad: «0», «$200», «69 %»), `nota`, `fuente`, `icono`, `color`; con
    `cuenta: [desde, hasta]` (y `prefijo`, `sufijo`, `decimales`) el número corre.
  - `prueba`: quién lo dijo (`logo` de logos/ o `icono`, y `fuente` con la fecha) y solo la frase que importa: `antes`,
    `frase` (subrayada en rojo cuando la voz dice `subraya`) y `despues`. Diez palabras como mucho.
  - `imagen`: `src` (la foto real, en la carpeta o en img/), `pie` (de dos a cuatro palabras) y `fuente`. De dos a tres
    por video, nunca en los dos primeros momentos.
  - `boton`: `texto`, `icono`; con `no` (una palabra del guion), ahí parpadea y se queda rojo: «no se puede».
  - `versus`: `a` ≠ `b`, dos palabras cada uno. `iconos`: `iconos` (de dos a cuatro) y `color` (`tachados: true`
    los tacha). `logos`: `logos`. `post`: `sub`, `fecha`, `titulo`, `votos`, `comentarios`.
  Lo que dice la tarjeta es lo que dice la voz: la misma cifra, en el mismo momento.

- `clip` (en un momento, sin tarjeta): un video en movimiento junto al mundo 3D (`medios.mjs`). `"src"` (desde la
  carpeta de momentos.json: `../entrada/…`, `../medios/clip-….mp4`), `"modo"`: `ventana` (una tarjeta con el video y el
  mundo alrededor), `pantalla` (ocupa todo bajo el texto; en horizontal, sobre él, fundido con el fondo) o `capa` (un
  WebM sin fondo de `kit.py clip … --recorte` encima del mundo; `"lugar"`: centro, abajo, izquierda, derecha; `"tam"`:
  la fracción del alto). `"desde"` (segundo del clip), `"velocidad"`, `"sonido": true` y `"volumen"`. Si el clip dura
  menos que el momento, su último cuadro se queda. La previa enseña su primer cuadro; el video lo pone en movimiento.
- Una cosa puede ser una `imagen` sin fondo (un PNG: `kit.py imagen "…" --recorte` o una foto recortada): se para en la
  fila como un recorte de cartón, siempre de frente a la cámara, con su sombra.
- `cierre` (arriba): el logo de la marca, en video o imagen: `{ "clip": "../entrada/logo.mp4", "dura": 3 }` (o
  `"imagen"`, y `"fondo"` para lo que no cubre, `"sonido": true` si su sonido va). Sale DESPUÉS de que termina la voz, a
  pantalla completa, sin texto ni degradado; la fila del mundo se junta justo antes. Nunca el logo como `clip` de un
  momento mientras se habla (salían los subtítulos encima).
- `accion` dura su momento: si el protagonista tiembla en una frase, deja de temblar en la siguiente.
- `sonido` (en un momento): un efecto de la biblioteca de grabaciones reales de Recorte (`kit.py sonidos`), en la
  palabra del momento: `"puerta"` o `{ "sonido": "monedas", "volumen": 0.4, "desfase": 0.2 }` (o `"archivo"`). Por
  defecto el video no lleva ninguno (nada de sintetizados): solo los que pidas, pocos y donde lo que se ve suena.
- `musica` (arriba, **solo si el usuario la pidió**): `"../medios/musica-….mp3"` o `{ "archivo", "volumen" (0,18), "desde", "fundido" }`. En bucle, se
  agacha cuando habla la voz y se va al final. De `kit.py musica --usar <pista>` o la del usuario.

- `titular` (arriba, junto a `paleta`): el gancho, enorme y en mayúsculas, entero en el primer medio segundo; la última
  palabra va del color de la luz, así que que sea la que sorprende. Sin él va la primera frase de la voz (si pasa de diez
  palabras, el revisor pide `titular`).
- `contador` (arriba: `{ "nota": "golpes", "color", "prefijo", "sufijo", "decimales" }`) y `cuenta` en los momentos: un
  número vivo bajo el texto que corre de un valor al siguiente. Uno por video, si hay algo verdadero que se cuenta.

- `personaje` (arriba): la carpeta con sus imágenes, una por pose, recortadas como sticker (sin fondo): `normal.png`
  con la boca cerrada y `normal-abierta.png` con la boca abierta (o su `personaje.json`, como en Sloth). O
  `{ "carpeta": "personaje", "borde": 8 }` para ponerle un borde blanco de sticker. Va abajo (en horizontal, a la
  derecha), habla con la voz (abre la boca en cada sílaba y rebota) y en los primeros planos se va chico a la esquina.
  En los momentos, `pose` (de las que tenga: normal, ladea, arriba, lado, reojo, lentes, pata, tapa, susto, triste,
  feliz, lupa…): cambia en esa palabra con un golpe; las de remate (`ladra`, `lentes`, `susto`, `tapa`) pegan más
  fuerte y acercan su cara. Una pose por idea, ni muy seguido.

## Repetir una salida en el editor

El motor conserva junto al directorio de render una copia muda `*.ultimo.mp4` y un registro `*.ultimo.mp4.json`. Puede reutilizar la última toma si coinciden los archivos locales preparados para la escena y la calidad. El editor vuelve a componer las pistas de la receta. Un cambio de contenido visual exige renderizar de nuevo la toma completa. Las luces y las tarjetas del mundo quedan dentro de la imagen renderizada.

Usa `--sin-cache` para descartar la referencia anterior y forzar el render, por ejemplo si ha cambiado una dependencia externa o el motor instalado. Esta optimización se aplica a la ruta del editor. La opción `--rapido` sigue siendo una elección explícita de calidad.
