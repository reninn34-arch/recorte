# La receta del kit

Un JSON que describe el video; `python kit/kit.py armar receta.json` lo hace en una sola pasada (música incluida)
y deja `revision/hoja-final.jpg`. Con `--prueba 0.5,3,8` saca solo esos fotogramas a `revision/` en segundos:
úsalo para ajustar antes del render. Las rutas son relativas a la receta (p. ej. `entrada/01-foto.jpg`).

Dentro de Obsicut, `armar` se la pasa al editor: la convierte en su proyecto (cada foto, texto, capa y sonido en su
pista) y la exporta con su motor, así que lo que revisas es lo que el usuario abre y retoca. La salida lo dice con
`"motor": "editor de Recorte"`. Si el editor no sabe armar un tramo, el kit pinta solo esos segundos (sin textos)
y lo cuenta en `tramos_del_kit`. Si Obsicut no responde, el kit pinta el video entero él mismo y lo avisa.

```json
{
  "ancho": 1080, "alto": 1920, "fps": 30,
  "duracion": 13.3,
  "fuente": "fina",
  "color_texto": "#F5F2EC", "color_acento": "#D4AF5A", "fondo": "#0E1210",
  "transicion": 0.22,
  "fundido_final": 0.5,
  "musica": { "archivo": "entrada/07-musica.mp4", "desde": 0, "hasta": 10.8, "fundido": 0.2, "en": 0, "volumen": 1 },
  "salida": "salida/final.mp4",
  "momentos": [
    { "tipo": "foto", "archivo": "entrada/01-antes.jpg", "desde": 0.2, "hasta": 1.8, "rotulo": "Antes",
      "encuadre": { "zoom": 1.3, "cx": 0.47, "cy": 0.52 } },
    { "tipo": "foto", "archivo": "entrada/03-despues.jpg", "desde": 1.8, "hasta": 3.5, "rotulo": "Después", "brillo": true },
    { "tipo": "comparar", "antes": "entrada/01-antes.jpg", "despues": "entrada/03-despues.jpg", "desde": 3.5, "hasta": 6,
      "modo": "deslizar", "rotulos": ["Antes", "Después"], "brillo": true },
    { "tipo": "video", "archivo": "entrada/05-clip.mp4", "inicio": 2.0, "desde": 6, "hasta": 9, "rotulo": "Así se hace" },
    { "tipo": "collage", "desde": 9, "hasta": 13.3, "columnas": 3, "fotos": ["entrada/01-antes.jpg", "…"],
      "rotulos": ["antes", "…"], "brillo": [2], "tapar": { "0": [[0.8, 0, 1, 0.2]] } },
    { "tipo": "texto", "desde": 10.8, "hasta": 13.3, "lineas": ["UN PROBLEMA DE AÑOS", "NO SE RESUELVE", "EN UN DÍA"],
      "destacar": 2, "oscurecer": 0.72 }
  ]
}
```

## Todo el editor: la clave `editor` (léela: es lo que más cambia lo que puedes hacer)
Esta receta tiene las piezas más comunes, pero el editor de Recorte sabe mucho más: claves de posición, tamaño, giro y
opacidad con curva, animaciones de entrada y salida de los textos (de borroso a nítido, palabra a palabra…), zoom y cámara
por clip, rampas, color, transiciones, filtros, capas de ajuste… TODO eso lo puedes pedir desde aquí con `"editor": [ … ]`,
una lista de operaciones del editor que `armar` aplica sobre lo armado. El manual completo con cada operación y sus campos
está en `kit/EDITOR.md`; la numeración de lo armado (clip 3, texto 2, capa 5), en `revision/inventario.txt` después de
cada `armar`. Si lo que necesitas no está ni en la receta ni en el editor, mira «Si falta algo en el editor» (abajo):
nunca lo entregues como un video o una imagen ya hecha encima del video.
```json
"editor": [
  {"op": "clave_texto", "texto_n": 2, "parametro": "tamano", "en": 0, "valor": 1.0},
  {"op": "clave_texto", "texto_n": 2, "parametro": "tamano", "en": 1.2, "valor": 1.5, "curva": "frena"},
  {"op": "cambiar_texto", "texto_n": 1, "animacion": "desenfoque"}
]
```

## Si falta algo en el editor (NUNCA lo aplanes en un video)
Todo lo que se VE encima del video (textos, rótulos, tarjetas, emojis, íconos, efectos, animaciones) tiene que llegar al
editor como algo que el usuario abre y cambia: un texto con su letra y su color, una capa con su movimiento. Un video o una
imagen que hiciste tú con eso dentro (un título con efecto de cristal, un emoji que se mece, un panel animado) llega como
un bloque cerrado: el usuario no puede cambiar ni una letra, y en el editor suele verse distinto que en tu render. Por eso:
1. **Acércate con lo editable**, aunque no quede idéntico: un texto de `textos` (contorno, sombra, brillo con su color,
   `bucle`, entrada y salida), un gráfico editable (`kit.py grafico`: caja con degradado, barra de acento, sombra) o una
   imagen como capa con `animar` (respirar, balanceo, flotar…), `fin` o claves.
2. **Si algo de verdad no se puede**, déjalo lo más parecido posible con lo editable y escríbelo en tu nota así:
   «Falta en el editor: <lo que querías> (usé <lo que pusiste en su lugar>)». Esa línea es la que se usa para agregarlo
   a Obsicut; no lo resuelvas por tu cuenta con un video.
3. `armar` avisa cuando una capa es un video hecho por ti (no material del usuario, ni un recorte del kit, ni una toma):
   haz caso al aviso antes de entregar.

## Las piezas (`tipo`)
- **foto**: a pantalla completa, con acercamiento lento (`"acercar": false` lo quita). `encuadre`: `zoom` (1 = cubre
  justo; 1.3 = más cerca), `cx`/`cy` (0–1, el punto de la foto que queda al centro). `rotulo` arriba (o
  `"rotulo_pos": "abajo"`), `brillo` (barrido de luz), `tapar`: zonas a desenfocar `[x0, y0, x1, y1]` en fracciones.
- **video**: un tramo a pantalla completa desde `inicio` (segundos del original). Sin su audio.
- **comparar**: antes y después. `modo`: `deslizar` (una línea destapa el después), `lado` o `arriba`.
- **collage**: fotos enteras en rejilla (`columnas`), con `rotulos` debajo, entrando escalonadas; `brillo`: índices.
- **texto**: frase en `lineas`; `destacar` agranda una (color de acento, con línea debajo). `oscurecer` (0–1)
  oscurece y desenfoca lo de debajo; sin él, va sobre el fondo. `"brillo": false` quita el barrido sobre el texto.

## Piezas de documental (museo, archivo, títulos de revista)
Para el estilo de mini documental (una historia contada con una obra, un objeto o una persona) hay piezas propias.
Las tres primeras van ENCIMA de lo que ya se ve (ponlas en la lista después de la escena); en el editor quedan como
rótulos sueltos que el usuario mueve y cambia.
```json
{ "tipo": "titulo", "desde": 0.1, "hasta": 2.4, "x": 0.5, "y": 0.17, "entrada": "subir", "subrayado": "#D62828", "grano": false,
  "lineas": [{ "texto": "¿Y si un hombre decidiera ir a", "tam": 0.038 },
             { "texto": "Marte?", "fuente": "cursiva", "tam": 0.2, "color": "#D62828" }] },
{ "tipo": "etiqueta", "desde": 3.8, "hasta": 5, "texto": "ELON MUSK", "x": 0.64, "y": 0.56, "fondo": "#FFD60A", "giro": -4 },
{ "tipo": "palabras", "desde": 9.6, "hasta": 11.5, "palabras": ["Riesgo", "Fracaso", "Obsesión"], "destacar": [1], "fuente": "cursiva" },
{ "tipo": "objeto", "archivo": "medios/cohete.png", "fondo": "medios/pared.jpg", "desde": 5, "hasta": 7.5, "ancho": 0.55, "giro": 38, "foco": true, "marco": true },
{ "tipo": "apiladas", "fotos": ["medios/a.jpg", "medios/b.jpg", "medios/c.jpg"], "fondo": "#1A1714", "gris": true, "desde": 7.5, "hasta": 9.5 }
```
- **titulo**: varias líneas, cada una con su `fuente`, `tam` (fracción del ancho: 0.035 una frase pequeña, 0.2 una palabra
  grande, 0.3–0.35 una palabra que llena la pantalla) y `color`. `entrada`: `subir` (línea a línea), `maquina` (letra a
  letra) o `pop` (rebota). `subrayado`: una raya de color bajo la última línea. `grano`: letras gastadas, de imprenta.
  `oscurecer` (0–1): oscurece lo de debajo. `x`, `y`: el centro del bloque.
- **etiqueta**: la tira de papel de color con un nombre (por defecto amarilla con letra negra y algo girada), entra con un «pop».
- **palabras**: palabras sueltas que aparecen una a una en distintos sitios y flotan. `destacar`: índices más grandes y en el
  color de acento. `posiciones`: `[[x, y], …]` si quieres elegir dónde cae cada una.
- **objeto**: una pieza como en un museo (un cuadro, un cohete, un producto): con `marco` (true o un color), sombra, bajo un
  `foco` de luz desde arriba y entrando con un `giro` 3D (grados) que se asienta. Sobre `fondo` (una imagen o un color).
  Usa una imagen del objeto SOLO (sin la sala): la sala la pone `fondo`.
- **apiladas**: fotos impresas con su borde blanco que caen una sobre otra, cada una algo girada; `gris` (por defecto true)
  las pasa a blanco y negro, como fotos de archivo. Pon encima un `titulo` con una palabra roja.
- Las letras: `cursiva` (Playfair Display cursiva, la serif de revista de los títulos elegantes: «Fear», «Marte?»),
  `serif` (Playfair Display recta: años, nombres), `titular` (Anton, condensada muy gruesa: «THE SCREAM», «PLAN»),
  `gruesa`, `impacto`, `normal`, `fina`. Vienen con Obsicut y el editor las tiene igual.

## Transiciones con movimiento
Cada momento puede entrar con `"transicion"`: `fundido` (por defecto), `barrido-izquierda`, `barrido-derecha`, `barrido-arriba`,
`barrido-abajo` (empuja lo de antes hacia ese lado, como un paneo rápido), `zoom`, `desenfoque`, `destello` (pasa por blanco) o
`circulo`. Dura `entra` segundos (0.45 por defecto con estas; `"entra": 0` es un corte seco). En el editor son las
transiciones de cada corte. Úsalas con medida: en los cambios de tema o de escena; lo demás, cortes y fundidos (el «whoosh»
solo si el usuario quiere efectos). El editor tiene más: `a-negro`, `gris`, `tapar-*`, `destapar-*`, `cortina-*`, `suave-*`
(cada una con `-izquierda`, `-derecha`, `-arriba` o `-abajo`), `reloj`, `circulo-cierra`, `abrir-vertical`,
`cerrar-vertical`, `abrir-horizontal`, `cerrar-horizontal`, `iris-negro`, `cuadro-negro`, `aplastar-vertical`,
`aplastar-horizontal`, `nube`, y las de redes: `giro-derecha` y `giro-izquierda` (da una vuelta encogiéndose),
`borroso-izquierda`, `borroso-derecha`, `borroso-arriba` y `borroso-abajo` (empuja con estela de movimiento) y `onda`
(ondula como agua). Todas quedan editables en el editor (tipo y duración), nunca como video.
**Con un video de referencia, copia las suyas:** `kit.py analizar` reconoce cómo entra cada toma (`entra_con` en
`analisis.json`, la columna «entra con» de `tomas.md` y «Las transiciones» de `ANALISIS.md`). Pon su `tipo` en
`"transicion"` y su `dura` en `"entra"` del momento que empieza en ese corte; un «corte seco», `"entra": 0`. Quedan como
transiciones del editor: el usuario las cambia o las quita con un clic. Si dice «dudosa» o «sin reconocer», mira ese
corte en `vistazo.jpg` antes.
Los títulos (`titulo`) también entran `"entrada": "palabras"`: palabra a palabra, como una pregunta que se va armando.

## Reglas
- **Nada dos veces.** Con subtítulos, los textos de arriba NO repiten la frase: son títulos de diseño cortos (1–3 palabras
  clave: «2002», «Marte?», «FRACASO») con su letra y su animación, o nada. Sin `rotulo` en cada momento: el rótulo simple
  es para videos sencillos; en un documental, usa `titulo`.
- **Nada encima de los subtítulos.** Etiquetas, títulos y capas fuera de su franja (su `pos` ± 0.08; por defecto y 0.70–0.86).
- `armar` (y `--prueba`) devuelven `avisos` si pasa algo de esto: corrígelos antes de entregar.
- **Movimiento de cámara.** En una `foto`, `"camara": {"zoom": 1.25, "cx": 0.6, "cy": 0.4}` lleva la cámara del `encuadre` a ese
  otro encuadre, suave (un paneo, acercarse a una cara, alejarse para revelar). Úsalo en casi todas las fotos: es lo que da la
  sensación de cámara de la referencia. Movimientos lentos y en una dirección; nada de idas y vueltas.
- Lo que va más abajo en la lista se dibuja encima. Cada momento entra con un fundido de `transicion` s y se queda
  ese mismo tiempo de más, para que lo siguiente entre encima sin hueco.
- Pon cada `desde` en un golpe de la música: `python kit/kit.py golpes <audio-o-video>` da los golpes y el tempo.
- Para elegir el encuadre de una foto: `python kit/kit.py encuadre entrada/x.jpg --zoom 1.3 --cx .45 --cy .5`.
- `fuente`: `fina`, `normal`, `negrita`, `gruesa` o la ruta de un .ttf. La letra de una referencia: `python kit/kit.py letra "Nombre"` te da su ruta (de `kit/fuentes/`, de «Mis letras» del usuario o bajada de Google Fonts, y queda en «Mis letras»); sin nombre, `kit.py letra --buscar "bold condensed"` da las parecidas. Si solo tienes el video, `kit.py letra-de` la reconoce (ver «Textos sueltos»).
- Si algo no está en el kit, escríbelo tú (Python + FFmpeg) para PREPARAR el material (medir, recortar, limpiar una
  imagen) y usa el kit para lo demás. Lo que se ve encima del video no lo entregues hecho video: mira «Si falta algo en
  el editor».

## Textos sueltos (títulos copiados de una referencia)
Un título con estilo va en `"textos"` de la receta y entra en la pista de texto del editor, con todo lo que el usuario
puede cambiar después: `{"texto": "OFERTA *HOY*", "desde": 0.2, "hasta": 2.8, "x": 0.5, "y": 0.3, "tam": 0.11,
"fuente": "bebas-neue", "color": "#ffffff", "color_clave": "#ffd60a", "contorno": 0.08, "color_contorno": "#000000",
"sombra": 0.05, "brillo": 0.3, "color_brillo": "#00e5ff", "bucle": "latido", "espaciado": 0.04, "interlineado": 1.1,
"alineacion": "izquierda", "giro": -6, "opacidad": 1, "mayusculas": true, "animacion": "pop", "salida": "fundido"}`
(los mismos valores que `cambiar_texto` en `kit/EDITOR.md`; `tam` es la altura de la letra en fracción del ancho, 0.11 ≈ 120 px en 1080). **Nunca pintes un texto en una imagen ni en un clip**, ni
aunque te falte la letra. Usa la letra libre más parecida. Para un título con fondo degradado usa `caja` y `placa` dentro de `textos`. Separa iconos y adornos en otras capas. Si una capa
parece texto pintado, `armar` suele avisarlo, pero es una detección limitada (no mira `entrada/`, los
gráficos editables ni las imágenes opacas; los videos que hiciste tú los avisa aparte): que no avise no prueba que el texto sea editable. Estos títulos los dibuja
el editor de Recorte: arma con Recorte abierto y sin `--pintar`, y comprueba que el resultado de `armar` diga
`"motor": "editor de Recorte"`. Si no lo dice (Recorte no respondió o usaste `--pintar`), ese video salió **sin** los
`textos`: abre Recorte y vuelve a armar sin `--pintar` antes de entregar.

Ejemplo de título animado editable en la pista Texto

```json
{"textos":[{"texto":"PROMOCIÓN","desde":0.2,"hasta":1.8,"x":0.5,"y":0.73,"tam":0.085,"color":"#ffffff","caja":"#f06aae","placa":{"color2":"#c8307f","angulo":0,"opacidad":0.62,"radio":0.28,"margenX":0.46,"margenY":0.09,"borde":0.033,"colorBorde":"#ffd0e6"},"animacion":"pop","dur_entrada":0.2,"salida":"fundido","dur_salida":0.12}]}
```

Si una entrada de `textos` transcribe la voz, añade `"subtitulo":true` para identificarla como subtítulo en el editor.
Los títulos independientes se quedan sin esa marca. Usa `"sombra":0` cuando la referencia no tiene sombra.

Efectos opcionales independientes en cada título

- `"confeti":19,"dur_confeti":0.92` lanza círculos y cuadrados que vuelan, giran, caen y se desvanecen. Admite de 1 a 64 partículas.
- `"barrido":0.42,"inicio_barrido":0.64,"dur_barrido":0.47` recorre la caja con luz diagonal. Intensidad de 0 a 1 y tiempos en segundos relativos al título.
- `"animacion":"cascada"` hace que las letras entren con rebote una tras otra.
- `"animacion":"ola"` curva y enfoca las letras al entrar. Ajusta `dur_entrada` (0.1–2 s), `altura_ola` (−2 a 2 em) y `desenfoque_ola` (0–0.5 em). En `"texto":"Un *detalle*"` puedes destacar la segunda palabra con `"fuente_clave":"gruesa","color_clave":"#46bcff"`. Usa fuentes integradas para el énfasis.
- Para **Puntos a tinta** usa `"texto":"este\ntexto","animacion":"trama","fuente":"coiny","fuente_clave":"normal","color_clave":"#32b5ff","densidad_puntos":15,"dur_entrada":0.9,"salida":"fundido"`. La última línea es grande. La densidad admite de 7 a 26 puntos por em.

Elige el movimiento por el pedido y la referencia. Si necesitas otra trayectoria, usa claves de posición o código.
Revisa cuadros cercanos de la entrada, el vuelo y la salida. Los puntos inmóviles no reproducen un estallido.

El radio, los márgenes y el borde se miden en em. El ángulo va en grados y la opacidad del fondo de 0 a 1.
Comprueba el movimiento al principio, durante y al final del efecto en ambos videos. Si la referencia muestra
partículas en movimiento, comprueba sus trayectorias. Si un emoji tiene volumen, indica cualquier sustitución plana.
Si se pide girarlo o cambiar su luz, conserva el modelo o código fuente con la escena. Un PNG renderizado sólo
permite transformar la imagen en el editor. Indica qué controles se pueden ajustar sin volver a renderizar.

**Copiar un título de un video de referencia: mídelo, no lo adivines.** `python kit/kit.py letra-de entrada/ref.mp4
--segundo 3.2 --texto "OFERTA HOY"` (el texto tal como se ve, renglones separados con «|») busca el texto en ese cuadro,
lo compara dibujando las letras de `kit/fuentes/`, de tu `fuentes/` y, con Obsicut abierto, de Google Fonts (bajadas
aparte, solo para comparar), y mide sus efectos: color, caja, contorno, sombra, brillo, espaciado, giro, mayúsculas y
grosor. Devuelve `"textos"` listo para la receta (añádele `desde` y `hasta`), con la letra que gana ya en `fuentes/` y en
«Mis letras» del usuario, más `confianza`, `otras` (las que siguen) y `parecido` (0 a 1, en color: con 0.8 o más va
bien). Con `--entra 2.6` (el segundo en que empieza a aparecer) también dice la animación de entrada del editor que más
se le parece; con `--sale 5.1` (el segundo en que empieza a irse), su salida (`salida`: fundido, encoger, agrandar o
desenfoque, con `dur_salida`) y `hasta` (cuándo se fue del todo). En un video mira además si, ya entero, late, respira,
se balancea o tiembla, y lo pone en `bucle` (con `--entra` y `--sale` mira todo el tramo entre las dos; si no, unos
4 s alrededor de `--segundo`). Todo queda como opciones del texto en el editor, que el usuario cambia o quita con un
clic: cópialas tal cual. Si se equivoca de texto, pasa `--zona x0,y0,x1,y1` (fracciones, con margen). Mira la hoja que deja en
`revision/letra-de.jpg` (arriba la referencia, debajo la que gana y las dos siguientes) antes de usarla. Un degradado
dentro de la letra no lo tiene el texto del editor: te avisa y te sugiere un gráfico editable para ese caso.

## Subtítulos (una pista editable)
Los subtítulos van en la receta, NUNCA quemados con un script aparte: así el usuario los ve y los edita uno a uno en el
editor de Recorte (texto, letra, color y caja). Lo mismo con los rótulos: usa `rotulo` en cada momento o un momento
`texto`; no los dibujes con código propio.
```json
"subtitulos": {
  "frases": [{ "texto": "Si en las fotos sonríes", "desde": 0.4, "hasta": 1.9 }, { "texto": "con la boca cerrada,", "desde": 1.9, "hasta": 3.1 }],
  "fuente": "negrita", "tam": 62, "color": "#FFFFFF", "caja": "#0A2540", "pos": 0.78
}
```
- Una frase cada 3–6 palabras, partiendo en la puntuación; cada una dura lo que se dice (sin huecos ni solapes).
- Con narración, saca los tiempos de las palabras (el .json de la transcripción o lo que devuelve `kit.py voz`).
- `caja`: el color de la caja (`null` = sin caja, solo la letra con borde). `pos`: la altura (0 arriba, 1 abajo).
- **Palabra por palabra** (si lo pide el estilo o el usuario): `"animacion": "pintar"` deja la frase entera y pinta cada
  palabra cuando se dice, como un karaoke (`"pintado": "#FFD400"` es ese color; amarillo si no); `"animacion": "palabras"`
  las saca una a una. Pon en cada frase `"palabras": [0.4, 0.62, 0.9, …]`: el segundo DEL VIDEO en que empieza cada
  palabra, uno por palabra (de la transcripción o de lo que devuelve `kit.py voz`); sin ellos se reparten parejo.
- Cubre TODO lo que se dice, de principio a fin: si cambias escenas, revisa que ninguna frase quede sin subtítulo.

## Capas encima y efectos de sonido (también editables)
Logos, íconos, sellos o una foto pequeña encima del video van en `"capas"`, y los efectos de sonido en `"sonidos"`.
NUNCA los pegues con un script aparte: así quedan en las pistas «Encima» y «Sonidos» del editor y el usuario los mueve.
```json
"capas": [{ "archivo": "entrada/logo.png", "desde": 2.0, "hasta": 4.5, "x": 0.5, "y": 0.32, "ancho": 0.3, "entrada": "pop" }],
"sonidos": [{ "sonido": "pop", "en": 2.0 }, { "sonido": "whoosh", "en": 6.0, "volumen": 0.5 }, { "archivo": "entrada/campana.wav", "en": 9 }]
```
- `x`, `y`: el centro de la capa (0–1 del cuadro). `ancho`: fracción del ancho (0.05–2; más de 1 sobresale del cuadro). `giro`: grados.
  `entrada`: `pop`, `fundido`, `izquierda`, `derecha`, `arriba`, `abajo` (entra deslizándose desde fuera) o `ninguna`.
- **Que se mueva**: `"fin": {"x": 1.2, "y": 0.3, "ancho": 0.3, "giro": 10}` es dónde termina (puede ser fuera del cuadro, de
  -0.5 a 1.5); va suave de un sitio al otro durante toda la capa. Así se hace el **paralaje** (varias capas recortadas, cada
  una con su deriva: el fondo se mueve poco, lo de delante más), un avión que **cruza** la pantalla, humo que **sube**, una
  foto que **se acerca** o algo que **gira**. Para una escena por capas: fondo como foto, y encima cada pieza recortada (PNG
  sin fondo) entrando en su momento, desde su lado, con un «pop» de sonido.
  Solo imágenes (un PNG con transparencia queda mejor). Que no tape caras ni subtítulos.
- **Tarjetas, palabras clave, rótulos con caja, botones: GRÁFICOS EDITABLES, nunca una imagen con el texto dentro.**
  Escribe el diseño en un .json y `python kit/kit.py grafico graficos/tarjeta-1.json --salida graficos/tarjeta-1.png
  --ancho-video 1080` (Obsicut lo dibuja). Devuelve `"capa"`: ponla en `"capas"` con su `desde`, `hasta`, `x`, `y`
  (lleva `archivo`, `grafico` y `ancho`). Así en el editor el usuario cambia sus textos, letra y colores. El diseño (px de
  un cuadro de 1080 de ancho): `{"disposicion":"columna|fila","alinear":"centro","separacion":10,"margenX":48,"margenY":30,
  "fondo":{"color":"#0a6cf0","color2":"#00c2a8","angulo":90,"radio":32},"acento":{"lado":"izquierda","color":"#ffd60a","grosor":12},
  "sombra":0.5,"elementos":[{"tipo":"texto","texto":"PALABRA","tamano":88,"peso":900,"color":"#ffffff","fuente":"fuentes/Marca.ttf",
  "mayusculas":true},{"tipo":"texto","texto":"la frase","tamano":40,"peso":400,"color":"#ffffff","caja":{"color":"#ffd60a","radio":12,"margenX":18,"margenY":4}},
  {"tipo":"imagen","medio":"entrada/logo.png","alto":120}]}`. `fuente`: `normal`, `gruesa`, `titular`… o un .ttf de tu carpeta.
- **Un look con cristal, brillos, degradados o piezas sueltas: GRÁFICO POR CAPAS, nunca un video ni una imagen con el texto
  dentro.** En vez de `elementos`, `"lienzo":{"ancho":760,"alto":220}` y `"capas"` de abajo arriba, cada una con su centro
  `x`, `y` (px del lienzo): `{"tipo":"forma","forma":"pildora","x":380,"y":110,"ancho":720,"alto":180,
  "cristal":{"tinte":"#ff4fa3","opacidad":0.4,"reflejo":0.5},"brilloDentro":0.5,"sombra":0.4}`, `{"tipo":"texto","texto":"NAVIDEÑA",
  "x":380,"y":110,"tamano":110,"peso":900,"color":"#ffffff","color2":"#ffb3d9","angulo":180,"brillo":0.6,"colorBrillo":"#ff7ac0"}`.
  Formas: `rectangulo` (con `radio`), `pildora`, `circulo`, `linea`, con `relleno` y `relleno2` (degradado, con `angulo`).
  En cualquier capa: `giro`, `opacidad`, `borde`, `colorBorde`, `sombra` (0–1), `colorSombra`, `sombraX`, `sombraY`, `brillo`
  (resplandor, 0–1), `colorBrillo`, `brilloDentro` (formas e imágenes), `desenfoque` (px), `fusion` (`multiplicar`,
  `pantalla`, `superponer`, `aclarar`, `oscurecer`, `luz-suave`) y `cristal` (formas). `{"tipo":"grupo","capas":[…]}` junta
  varias. Se pone igual que cualquier gráfico (`kit.py grafico`), y en el editor cada capa se cambia por separado.
  El cristal desenfoca el video que tiene detrás (`"desenfoque"` en `cristal`, px de diseño; 24 si no lo pones, 0 lo quita):
  `kit.py grafico` devuelve la capa con su `"cristal"` (las zonas); déjalo tal cual en la receta.
  **Animado por partes** (el cristal entra y luego la palabra): en las capas de arriba del todo pon `"entrada"` (`pop`,
  `fundido`, `izquierda`, `derecha`, `arriba`, `abajo`) y `"retraso"` (segundos). `kit.py grafico` devuelve entonces
  `"capas"`: ponlas TODAS en `"capas"` de la receta, con el mismo `desde`, `hasta`, `x` e `y`; cada una entra a su tiempo, y en
  el editor siguen siendo un solo diseño que se cambia junto.
- **Mira primero la biblioteca de estilos del usuario**: `python kit/kit.py estilos` lista sus gráficos guardados (nombre,
  para qué sirve, sus textos). Si uno sirve, ponlo con sus palabras y la marca de este video: `python kit/kit.py estilos
  --poner "Nombre" --textos "PALABRA|la frase" --marca "#ff4fa3,#ffffff" --logo entrada/logo.png --salida graficos/x.png
  --ancho-video 1080` (devuelve la capa como `kit.py grafico`, ya con su tamaño, altura y entrada; `"duracion"` es lo que
  suele durar). Si compones uno nuevo que sale bien y sirve para otros videos, guárdalo: `python kit/kit.py estilos
  --guardar graficos/x.json --nombre "Rótulo cristal rosa" --para "palabra clave" --marca "#ff4fa3,#ffffff"` (los colores
  de la marca quedan como huecos y el usuario lo ve en «Mis estilos»).
- `sonido`: uno de los 34 que trae Obsicut (`python kit/kit.py sonidos` da la lista con para qué sirve cada uno y lo que
  dura; `--tipo` filtra). O `archivo` con uno propio. `volumen` por defecto 0.6. Los hay de seis tipos:
  - **transiciones**: `whoosh` (un cambio rápido), `swish` (algo corto que pasa), `reversa` (el aire que se recoge antes de
    un corte), `glitch` (tecnología, un fallo, un salto brusco).
  - **aparece algo**: `pop`, `pop-alto` (el siguiente de una serie), `ding` (un dato), `caching` (una oferta), `campana`
    (un logro), `interruptor`.
  - **golpes**: `impacto` (grave y largo: el título, la gran cifra, el giro), `golpe`, `gong` (algo solemne), `explosion`,
    `cristal` (algo que se rompe).
  - **tensión**: `subida` (3 s que crecen hasta un corte), `tension` (zumbido de fondo, 8 s), `latido`, `alarma`.
  - **objetos y acciones**: `maquina-escribir` (un texto que se escribe), `camara-foto` (una foto que aparece), `pagina`,
    `papel`, `reloj` (el tiempo que pasa), `pasos`, `puerta`, `monedas`, `telefono`.
  - **ambientes** (de fondo, 10 s): `lluvia`, `trafico`, `obra`, `maquinas`, `multitud`, `trueno`.
- **Por defecto, SIN efectos de sonido.** Al usuario le sonaban falsos y metidos a la fuerza en casi todos sus videos (un
  «pop» en cada ícono, un «whoosh» en cada corte). Ponlos solo si:
  1. el usuario los pide («ponle efectos», «que suene la puerta»), o
  2. lo que se VE hace ese ruido en la vida real y no se oye en el material: una puerta que se cierra, una foto que cae
     con su cámara, unas monedas, una página que se pasa, pasos, lluvia o tráfico de fondo en una escena de ciudad.
  Entonces, pocos (uno cada varios segundos como mucho), bajos (0.3–0.5) y nunca encima de una frase importante de la
  voz. Nada de «pop», «swish» o «whoosh» por costumbre en cada ícono, tarjeta o corte. Si el material del usuario ya
  trae su sonido (un video con su audio), no le encimes efectos. En el resumen di qué efectos pusiste y por qué.

## Por piezas: así se hace un documental con personas (el método normal)
Como un editor con sus recursos sueltos: no pidas escenas enteras con la persona dentro; pide las PIEZAS y compón.
1. **Reparto**: cada personaje, una vez, sobre verde: `kit.py imagen "<quién es, ropa, época, estilo>, full body, standing,
   facing camera, arms slightly away from the body, legs slightly apart, feet visible, neutral pose" --recorte`. Es su
   imagen principal (la marioneta). Si en la historia camina, corre o se sienta, pide también su versión DE PERFIL con la
   principal de `--ref` y anímala como **muñeco por piezas** (`"piezas": true`, ver «Muñeco por piezas»).
2. **Decorados**: cada lugar, VACÍO: `kit.py imagen "<el lugar>, empty, no people, <estilo>"`. Un decorado sirve para
   varias escenas (otro encuadre, otra luz no). Para que tenga espacio de verdad, ármalo POR PLANOS: el fondo lejano
   (cielo, pared del fondo), el plano medio (la casa, el taller) y lo de delante (una mesa, una valla, plantas) como
   piezas sueltas sobre verde con `--recorte`, cada una en su capa con su `profundidad` (0.1 el fondo, 0.4–0.6 el medio,
   0.8–1 lo de delante, con algo de `desenfoque`). Así la cámara 3D separa los planos y el personaje queda ENTRE ellos.
   Si ya tienes el decorado entero, `kit.py separar` lo parte en planos solo.
3. **Acciones**: si en una escena hace algo concreto (tallar, mirar el fuego, empujar una máquina), pide al personaje
   haciéndolo, sobre verde y con su imagen principal de referencia: `kit.py imagen "the same man as in the reference,
   <acción>, full body" --ref medios/ole-recorte.png --recorte`. Misma cara, otra pose.
4. **Utilería**: los objetos que se mueven o entran solos (un juguete, un ladrillo, humo), sobre verde con `--recorte`.
5. **Componer** cada escena: `python kit/kit.py componer <decorado> <personaje.png> --x 0.4 --pies 0.93 --alto 0.62
   [--gesto peso] [--planos 2]` pone al personaje en el suelo del decorado, con el color y la luz del decorado y su sombra,
   y te da el "momento" y las "capas" listos. Varía el plano entre escenas: entero (`--pies 0.92 --alto 0.6`), medio
   (`--pies 1.3 --alto 1.05`: cortado por la cintura, sin sombra) y, para un primer plano, pide un retrato suyo con --ref.
- **Que no se repita**: la misma pose del personaje en muchas escenas se ve pegada; cambia de acción, de plano o de lado
  (`armar` avisa si la misma silueta sale en muchas capas). Lo normal: imagen principal para 1–2 escenas y una acción
  distinta para cada escena importante.
- Las piezas son gratis (Nano Banana) pero tardan un minuto cada una: reutiliza decorados y acciones.

## Escenas vivas: de una imagen plana a una escena con la persona animada (cuando ya tienes la imagen entera)
`python kit/kit.py escena medios/img-x.jpg [--gesto peso] [--planos 2] [--zoom 1.15]` hace en una orden lo que un editor
haría a mano en After Effects:
1. recorta a la persona (o al sujeto principal) de la imagen,
2. consigue el escenario SIN ella: lo pide a Obsicut editando la misma imagen (no gasta créditos; tarda un minuto) o, si
   no se puede, rellena el hueco (`--limpio otra.png` si ya tienes el escenario vacío; `--sin-flow` para no pedirlo),
3. parte el escenario en planos por distancia,
4. mira su esqueleto (marioneta),
y devuelve `"momento"` (la foto del escenario con su encuadre y cámara) y `"capas"` (los planos con su profundidad y la
persona con su gesto), calzados como en la imagen original. Cópialos a la receta con sus `desde`/`hasta`; puedes cambiar
la cámara (movimientos cortos), el gesto, una secuencia de gestos o añadir su entrada.
- El gesto por lo que hace: `peso` (por defecto: trabaja, mira, posa), `hablar` (cuenta algo a cámara), `asentir`,
  `ladear`, y con los brazos libres `senalar`, `saludar`, `explicar`.
- Úsalo con imágenes enteras que ya tengas (las del usuario, una foto de archivo). Para lo que vas a generar, mejor por
  piezas (arriba). Una sucesión de fotos con zoom se ve barata: `armar` avisa si el video es casi todo fotos planas.
- **La misma persona, la misma cara**: genera primero al protagonista (de frente, brazos algo separados) y pasa esa
  imagen con `--ref` en cada escena donde vuelva a salir ("the same man as in the reference"). Sin eso, cada imagen trae
  otra cara.

## Escena 2.5D (un paisaje por capas, con distancia)
En la referencia los escenarios no son una foto: son 4–5 recortes a distintas distancias (cielo, montañas, el lago con la
casa, la bandera, la persona). Cada uno entra a su momento y, cuando la cámara se mueve, lo cercano se desplaza más que lo
lejano. Así se arma:
1. **El fondo, lo más lejano** (el cielo con nubes, una pared): una `foto` a pantalla completa con su cámara. Para que se
   note la distancia la cámara TIENE que moverse: `"encuadre": {"zoom": 1.25, "cx": 0.45}` y `"camara": {"zoom": 1.35,
   "cx": 0.55}` (un paneo lento con un poco de acercamiento, en una dirección).
2. **Cada plano, por separado y sin fondo**: `kit.py imagen "montañas nevadas, solas" --recorte`, otra para la casa, la
   bandera y la persona (Nano Banana no gasta créditos). Pide cada pieza entera y sola, con el mismo estilo y la misma luz.
   Si solo tienes una foto del paisaje entero (en vertical, como el video), `python kit/kit.py separar <foto> --planos 3`
   la parte en planos por distancia (un modelo local de 99 MB que se baja una vez; rellena lo que queda detrás): devuelve
   `fondo` (úsalo como la `foto`, con `"encuadre": {"zoom": Z, "cx": 0.5, "cy": 0.5}` y su `camara`) y `planos`, cada uno
   un PNG para una capa en `x` 0.5, `y` 0.5, `ancho` Z × `ancho_capa` (los planos traen margen alrededor), `"entrada":
   "ninguna"` y la `profundidad` que trae. Mira `mapa` (claro = cerca) y los planos antes de usarlos: con dibujos o con
   niebla el modelo se equivoca; si un plano sale mal, mejor genera esa pieza por separado. Movimientos de cámara CORTOS
   (cx o cy no más de 0.08 por toma, zoom no más de 0.15): detrás de cada plano solo hay relleno. Puedes cortar a otro
   encuadre de la misma escena con otra `foto` del mismo `fondo`: las capas la siguen calzadas.
3. **Cada pieza como capa con `"profundidad"`** (0 a 1): sigue a la cámara de la foto de debajo; 0 se mueve pegada al fondo,
   1 (muy cerca) se mueve y crece 2,5 veces más. Una guía: montañas 0.1–0.2, una casa o un árbol a media distancia 0.4–0.5,
   la persona 0.4–0.6, algo en primer plano (una rama, una barandilla, hierba) 0.8–1 con `"desenfoque": 0.4`. Sin
   `profundidad`, la capa queda fija en la pantalla (logos, sellos, textos): no la pongas en esos.
4. **Que se arme ante los ojos**: cada pieza entra en su momento (la bandera `"entrada": "izquierda"`, la casa `"abajo"`, la
   persona con `"fundido"`), con unas décimas entre una y otra, (sin «whoosh»: efectos solo si el usuario los quiere). Anímalas
   (`"animar": "ondear"` la bandera, `"balanceo"` la persona). `"desenfoque"` (0 a 1) deja fuera de foco lo que está muy cerca.
```json
"momentos": [{ "tipo": "foto", "archivo": "medios/cielo.png", "desde": 4.0, "hasta": 7.5,
               "encuadre": { "zoom": 1.2, "cx": 0.42 }, "camara": { "zoom": 1.32, "cx": 0.58 } }],
"capas": [
  { "archivo": "medios/montanas-recorte.png", "desde": 4.0, "hasta": 7.5, "x": 0.5, "y": 0.62, "ancho": 1.0, "entrada": "fundido", "profundidad": 0.15 },
  { "archivo": "medios/casa-recorte.png", "desde": 4.3, "hasta": 7.5, "x": 0.25, "y": 0.8, "ancho": 0.45, "entrada": "abajo", "profundidad": 0.45 },
  { "archivo": "medios/bandera-recorte.png", "desde": 4.5, "hasta": 7.5, "x": 0.15, "y": 0.5, "ancho": 0.3, "entrada": "izquierda", "profundidad": 0.5, "animar": "ondear" },
  { "archivo": "medios/persona-recorte.png", "desde": 4.2, "hasta": 7.5, "x": 0.55, "y": 0.62, "ancho": 0.7, "entrada": "fundido", "profundidad": 0.6, "animar": "balanceo" }
]
```
- Lo que va después en `capas` se dibuja encima: de lo lejano a lo cercano.
- Una escena puede tener varias tomas: varias `foto` seguidas con la MISMA imagen de fondo y distinto encuadre o cámara.
  Las capas con profundidad siguen a cada una (en el corte se recolocan calzadas con el fondo y luego se mueven con su
  paralaje).
- Usa la escena 2.5D en los momentos clave (la presentación del protagonista, el lugar donde pasa todo), no en cada foto.
- En el editor llega igual: la foto con su paneo y cada pieza en «Encima» con su profundidad (el usuario la cambia).

### Cámara 3D (tomas, cámara en mano y profundidad de campo)
La cámara de la `foto` de fondo es la de toda la escena: las capas con `profundidad` la siguen según su distancia, así
que cada toma se ve en 3D. Elige la toma por lo que cuenta la frase:
- **Acercarse (dolly in)**: `"encuadre": {"zoom": 1.1}`, `"camara": {"zoom": 1.3}`: tensión, entrar en el tema.
- **Alejarse (dolly out)**: `"encuadre": {"zoom": 1.35}`, `"camara": {"zoom": 1.05}`: revelar el lugar, cerrar una idea.
- **Travelling**: el mismo zoom (1.25) y `cx` de 0.35 a 0.65: lo cercano pasa más rápido que lo lejano.
- **Grúa**: `cy` de 0.75 a 0.3 (sube de los pies al cielo) o al revés (baja hacia el protagonista).
- **Empuje a un detalle**: de zoom 1.05 a 1.4 hacia el punto (`cx`, `cy`) que importa.
- `"temblor": 0.3` en la foto: **cámara en mano** (un vaivén suave e irregular; 0.2–0.4 da atmósfera de documental, más
  marea). Lo cercano tiembla más. No en todas: en los momentos de tensión o de «reportaje».
- `"campo": 0.6, "foco": 0.55` en la foto: **profundidad de campo**. Lo que está a la profundidad del `foco` (0 el fondo, 1 lo
  más cercano) se ve nítido y lo demás se desenfoca según `campo` (0 a 1). Enfoca al protagonista (su `profundidad`): el
  fondo se va a bokeh y la escena gana distancia. Lo hace solo; no pongas además `desenfoque` en cada capa.
- Una toma por momento, lenta y en una dirección; cambia de toma con el corte, como un operador de cámara.
- **Nada tapa un texto**: una capa que se mueve (con su recorrido, su entrada o el paralaje de la cámara) puede acabar
  encima de una etiqueta o un título. `armar` lo mira cada 0,2 s y avisa: aparta uno de los dos o baja su profundidad.
- **Nunca un cuadro vacío**: una foto que es solo un fondo (una pared, un haz de luz, una sala oscura) necesita algo
  encima TODO el rato que se ve (un título, una pieza, una capa). `armar` avisa si queda vacía.

## Revisar, ubicar y cambiar (como un editor)
- `python kit/kit.py revisar salida/x.mp4 [--referencia entrada/ref.mp4]` → en `revision/`: `revisar-ritmo.jpg` (dos
  cuadros por segundo, una fila cada 5 s), `revisar-cortes.jpg` (7 cuadros seguidos en cada corte: el movimiento),
  `revisar-referencia.jpg` (tu video a la izquierda y la referencia a la derecha, en las mismas posiciones) y
  `revisar.md` (cortes por segundo frente a la referencia, plano más largo, tramos casi vacíos, destellos y la lista de
  lo que hay que mirar). Si las medidas marcan algo, `revisar-marcados.jpg` lo enseña en grande y `revisar.md` dice
  «Mira solo esto» con sus segundos: empieza por ahí y abre las otras hojas solo si hace falta. Úsalo antes de entregar.
- `python kit/kit.py comparar salida/x.mp4 entrada/ref.mp4` → tu video contra el original TOMA POR TOMA, con números: cómo
  se mueve la cámara en cada una (cuánto zoom y si es un golpe o parejo), el paneo, el texto, el encuadre y la duración, y
  la lista de dónde NO se parecen (`revision/comparar-tomas.md`). Úsalo siempre que la tarea sea copiar o rehacer un video.
- `python kit/kit.py donde "la bandera"` → las piezas de la receta que nombra el usuario, con sus segundos y su cuadro
  del último render en `revision/donde-N.jpg`. Úsalo en cada cambio para ubicar de qué habla.
- Lo que sigue (render en paralelo y quirúrgico) vale cuando el kit pinta el video él mismo (Obsicut no responde).
- **Render en paralelo**: `armar` dibuja varios cuadros a la vez (uno por núcleo libre, sin pasarse de la memoria) y va
  diciendo cuánto falta; al final dice cuánto tardó. No lances dos `armar` a la vez: se quitan los núcleos el uno al otro.
- **Render quirúrgico**: `armar` recuerda lo último que renderizó; si armas la receta cambiada a OTRO archivo de
  salida, solo vuelve a dibujar los segundos de las piezas que cambiaron y copia el resto de aquel video (dice cuántos
  cuadros dibujó). Si cambias algo de todo el video (tamaño, filtros, la letra de los subtítulos), lo hace entero.
  `--todo` lo fuerza entero.
- **No se gasta dos veces**: `kit.py imagen`/`clip` con el mismo pedido y las mismas referencias devuelven lo que ya se
  generó (`"reutilizado": true`); `--nuevo` pide otra versión. `kit.py voz` solo pide las frases nuevas o cambiadas
  (las demás se reutilizan); `--nueva` las pide todas otra vez (si el usuario cambió de voz).

## Filtros de todo el video
`"filtros": {"grano": 0.3, "polvo": 0.2, "trama": 0.4, "vineta": 0.5, "parpadeo": 0.1}` (0 a 1): grano de película, polvo
y rayas, trama de puntos de imprenta, viñeta y parpadeo de proyector. Van encima de la escena y de las capas y debajo de los
subtítulos; en el editor quedan como sus «Filtros» y el usuario los sube, los baja o los quita. Un documental de archivo:
grano 0.3, polvo 0.25, viñeta 0.5; un aire de revista: trama 0.4. NUNCA los quemes con un script aparte.

## La música (solo si el usuario la pidió)
**Sin pedido, el video va sin música.** Si la pidió y no trajo la suya, Obsicut trae una biblioteca de música libre (CC0:
sirve para cualquier video, sin dar crédito ni pagar). Nunca sintetices música propia:
- `python kit/kit.py musica [--animo tensa|epica|emotiva|alegre|calma|misterio] [--duracion 50]` → las pistas con su
  estilo (clásica, moderna o lofi) y su duración.
- `python kit/kit.py musica --usar <archivo>` → la copia a `medios/` y te da su ruta para `"musica": {"archivo": …}`.
- Clásica para documentales, historia y relatos; lofi de fondo tranquilo para hablar encima; moderna para promociones, tecnología y redes. Pon cada cambio de escena
  en un golpe de la música (`kit.py golpes <la pista>`).

## La voz (narración)
Obsicut genera la narración con la voz que eligió el usuario; tú solo escribes qué dice.
1. Escribe `voz/narracion.txt` con UNA frase por línea (una por momento, natural y hablada, ~2,5 palabras por segundo).
2. `python kit/kit.py voz voz/narracion.txt` → devuelve cada frase con su `archivo` y su `duracion` (tarda unos segundos por frase).
3. Haz que cada momento dure lo que su frase (más un respiro de 0,2–0,4 s) y ponlas en la receta:
   `"voz": [{ "archivo": "voz/ab12cd34-01.wav", "en": 0.3 }, { "archivo": "voz/ab12cd34-02.wav", "en": 3.9 }]`
   (`en` = el segundo del video donde empieza; `volumen` opcional). Con voz, la música baja sola a 0.25 salvo que pongas su `volumen`.
- Para cambiar lo que dice UNA frase: un archivo con solo esa línea, `kit.py voz` otra vez, y reemplaza su entrada en `"voz"`.
  No vuelvas a pedir las que no cambian.
- Si `kit.py voz` responde que el usuario eligió sin voz, o falla, sigue sin narración y dilo en el resumen. No uses otra voz ni otro TTS.

## Imágenes y clips generados
Si el usuario eligió generar imágenes o clips (lo dice AGENTS.md), Obsicut los hace con SUS cuentas (Google Flow o ChatGPT):
- `python kit/kit.py imagen "descripción" [--ref entrada/01-foto.jpg]` → `{"archivo": "medios/img-….png"}` (unos segundos o un minuto).
- **Tomas** (otros planos de UNA imagen, la misma escena, Nano Banana 3, gratis): `python kit/kit.py tomas medios/img-….png
  [--planos "cenital, primer, contrapicado"]` → una imagen nueva por plano en `medios/` (sin `--planos`, 4: general, primer
  plano, contrapicado y detalle; hay también picado, gran-angular, sobre-hombro y lateral, o una descripción libre: «desde la
  canasta mirando hacia abajo»; hasta 6). Mismas personas, ropa, lugar y luz: solo cambia la cámara. Úsalas para variar el
  encuadre entre momentos sin cambiar de escena, o como primer cuadro de un clip.
- **Editar una imagen** (cambiar SOLO lo que pides, Nano Banana 3, gratis): `python kit/kit.py editar-imagen medios/img-….png
  "ponle un saco azul" [--conservar "el fondo y la pose"]` → una imagen nueva; la original no se toca. Para un cambio puntual
  (ropa, un objeto, un color), en vez de generar todo otra vez y que cambie la cara.
- **Cámara y efectos en clips**: `python kit/kit.py clip "ella camina hacia la puerta" --ref medios/img-….png --camara orbita
  [--velocidad lenta|normal|rapida]` anima ESA imagen con un movimiento de cámara (acercar, alejar, paneo-izquierda,
  paneo-derecha, subir, bajar, orbita, dron, fija); el prompt dice qué pasa en la escena. `python kit/kit.py clip "cielo de
  tormenta" --efecto --video medios/clip-….mp4 [--conservar "la cámara y la gente"]` EDITA un video que ya existe con Omni (hasta
  10 s; gasta créditos por segundo y cuenta como un clip de los que aprobó el usuario).
- `python kit/kit.py imagen "descripción" --recorte` → la pide sola sobre verde croma y le quita el fondo: además de `archivo`
  devuelve `recorte`, un PNG con transparencia para usarlo como capa (una persona, un avión, una bandera, un cohete). Así se
  arman las escenas por capas con paralaje: fondo como foto y cada pieza recortada encima, entrando y moviéndose.
- **Animar una imagen recortada SIN gastar créditos** (como el «Puppet» de After Effects): en la capa,
  `"animar": "respirar"` (una persona quieta), `"balanceo"` (de pie, se mece desde los pies), `"ondear"` (una bandera o
  tela, desde el asta a la izquierda), `"flotar"` (sube y baja) o `"humo"` (humo, nubes, fuego); o
  `"animar": {"tipo": "ondear", "fuerza": 0.7}` (0 a 1; 0.5 es natural). Va en bucle y se combina con su recorrido (`fin`).
  Úsalo en casi todas las piezas recortadas: la bandera ondea, el personaje respira o se balancea, el humo se agita. En el
  editor llega animada (el usuario cambia el movimiento o la deja quieta). `"flotar"` y `"balanceo"` no hacen un video: en el
  editor son un bucle en vivo de la MISMA imagen (un emoji o un logo que flota o se mece sigue siendo el emoji, editable);
  `"latido"` (crece y vuelve, como un corazón) también. Las demás deforman la imagen y llegan como video marcado «generado». `python kit/kit.py animar <png> --tipo ondear`
  la deja como WebM, pero solo para mirarla: en la receta pon siempre el PNG con `animar` (así sigue siendo editable).
- **Marioneta (una persona que se mueve por huesos, SIN créditos)**: como el «Puppet» o Duik de After Effects. Un modelo
  local (134 MB, se baja una vez) encuentra el esqueleto (cabeza, cuello, hombros, codos, muñecas, manos, caderas,
  rodillas) y la figura se deforma por huesos. En la capa, `"animar"` con un gesto:
  `"hablar"` (cabeza y manos al contar algo: el de la narración), `"asentir"`, `"ladear"` (la cabeza: duda, escucha),
  `"peso"` (pasa el peso de un pie al otro), y con los brazos separados del cuerpo `"saludar"`, `"senalar"` (a un lado) y
  `"explicar"` (abre los brazos al hablar). `{"tipo": "senalar", "lado": "derecha", "fuerza": 0.6}` elige el brazo (en
  pantalla) y la fuerza (0 a 1).
  1. Genera al personaje PARA la marioneta: `kit.py imagen "… de frente, cuerpo entero, los brazos relajados y separados
     del cuerpo (las manos a un palmo de las caderas), piernas algo abiertas, fondo liso" --recorte`. Con los brazos
     cruzados o pegados solo puede mover la cabeza, el tronco y el peso.
  2. `python kit/kit.py esqueleto medios/persona-recorte.png` → `dibujo` (el esqueleto pintado encima: MÍRALO), `puntos` y
     `gestos` (los que puede hacer). Si un punto está mal, corrígelo en la capa: `"animar": {"tipo": "hablar", "puntos":
     {"codo_d": [0.2, 0.41]}}` (en fracción de la imagen; los nombres son los de `puntos`).
  3. La capa animada es más ancha que la imagen (deja sitio a los brazos): el kit lo ajusta solo; tú pon el `ancho` de la
     persona como siempre.
  4. **Varios gestos seguidos, en UNA capa** (nunca cortes la capa para cambiar de gesto: parpadea):
     `"animar": [{"tipo": "hablar", "hasta": 1.2}, {"tipo": "senalar", "lado": "derecha"}]` (`hasta` en segundos desde que
     aparece la capa; el último sigue hasta el final). Pasa de un gesto al otro suave (0,4 s) y el brazo sube y se queda.
  5. Que el gesto quepa: con `senalar` o `saludar` hacia un lado, deja sitio a ese lado (la persona más al centro o el
     gesto hacia el otro lado); `armar` avisa si el brazo sale del cuadro.
  6. Los textos, lejos de sus brazos: con `saludar`, `senalar` o `explicar`, `armar` avisa si una palabra o un título cae
     donde se mueven (el brazo lo taparía). Ponlos por encima de la cabeza o a un lado, fuera de su alcance.
  Límites: la cabeza no gira de perfil ni los dedos se articulan, y la marioneta no mueve las piernas: para caminar,
  correr, saltar o sentarse usa el **muñeco por piezas** (abajo). Combina la marioneta con la escena 2.5D: la persona
  como capa con `profundidad` y su gesto.
- **Muñeco por piezas (el personaje ENTERO se mueve, SIN créditos)**: como un muñeco articulado o el «cut-out» de los
  animadores. El kit corta al personaje en piezas rígidas (cabeza, torso, brazos, antebrazos, manos, muslos, piernas y
  pies), cada una gira sobre su bisagra sin estirarse, y cada unión lleva una tapa redonda (al girar no se abre un hueco).
  El cuerpo sube o baja solo para que los pies sigan en el suelo. Es lo mejor para juguetes (LEGO, figuras), dibujos y
  personajes de cuerpo entero; la marioneta suave queda mejor para una persona real hablando de medio cuerpo.
  En la capa: `"piezas": true` y `"animar"` con cualquier gesto de la marioneta o uno de piernas: `"caminar"`,
  `"correr"`, `"saltar"` (se agacha, salta con los brazos arriba y cae), `"agacharse"`, `"sentarse"` (pon la silla o
  el banco en el decorado, detrás), `"patear"` y `"bailar"`. Los de piernas ya usan las piezas solos.
  1. **Dos imágenes del mismo personaje** (la segunda con la primera de `--ref`, misma cara y ropa):
     - DE FRENTE, para hablar, saludar, saltar o bailar: `kit.py imagen "<personaje>, full body, standing, facing camera,
       arms slightly away from the body, legs slightly apart, feet visible, plain background" --recorte`.
     - DE PERFIL, para caminar, correr, patear o sentarse (de frente, caminar apenas se nota): `kit.py imagen "the same
       <personaje> as in the reference, full body, side view facing right, standing straight, arms slightly away from the
       body, both legs and feet visible" --ref medios/<de-frente>.png --recorte`. Si va hacia la izquierda, `"espejo"` no
       hace falta: pide `facing left`.
     Cuerpo entero SIEMPRE (con los pies dentro de la imagen): sin pies no puede mover las piernas.
  2. `python kit/kit.py muneco medios/<personaje>.png` → `dibujo` (cada pieza en un color, con sus bisagras en círculos:
     MÍRALO), `vista` (frente o perfil), `mira_a` y `gestos`. Si una pieza quedó mal (un brazo cortado por el codo
     equivocado), corrige sus puntos como en la marioneta: `"animar": {"tipo": "caminar", "puntos": {"rodilla_d": [0.4,
     0.7]}}`. Con un juguete o un dibujo el modelo puede fallar: si `muneco` no encuentra las piernas o los puntos están
     fuera de sitio, dáselos TODOS en `puntos` (nariz, hombro_i/d, codo_i/d, muneca_i/d, mano_i/d, cadera_i/d,
     rodilla_i/d, tobillo_i/d, punta_i/d), mirando la imagen.
  3. **Que avance**: caminar y correr son en el sitio (como en una cinta); para que cruce la escena, mueve la capa con
     `"fin": {"x": …}` en la dirección en que mira. Velocidad creíble: caminando, cruza el cuadro en 5–7 s; corriendo, en
     2–3 s. Al revés (mirando a un lado y avanzando al otro) parece que patina.
     Con `componer … --gesto caminar` la capa ya sale como muñeco; si le pones `fin`, ponle el MISMO desplazamiento en
     x a su sombra (la capa anterior), o la sombra se queda atrás.
  4. Secuencias en UNA capa, como la marioneta: `"animar": [{"tipo": "caminar", "hasta": 3}, {"tipo": "hablar"}]`
     (llega caminando y se pone a hablar; para que se pare donde habla, que el `fin` de la capa llegue ahí y la capa
     siguiente empiece en ese sitio). Un personaje de perfil que habla gira la cabeza poco: para hablarle a la cámara,
     cambia a la imagen de frente en el corte siguiente.
  5. Escena 2.5D: el muñeco va como una capa más, con su `profundidad`, delante del decorado y detrás de lo que tenga
     delante (una mesa, una valla).
- **Un personaje que se mueve de verdad** (gesticula, camina; solo si el usuario acepta gastar créditos): `python kit/kit.py clip
  "descripción del movimiento" --ref medios/personaje.png --recorte` pide a Flow un clip de 8 s sobre verde croma a partir
  de su imagen y le quita el verde: devuelve `recorte`, un WebM con transparencia. Úsalo como cualquier capa
  (`"capas": [{"archivo": "medios/clip-…-recorte.webm", …}]`, con su recorrido y su entrada); si la capa dura más, el clip
  vuelve a empezar. GASTA créditos (como cualquier clip): solo para el personaje principal o un momento clave.
- `python kit/kit.py recortar-video <clip>` quita el verde de un clip que ya tengas sobre croma.
- `python kit/kit.py recortar-persona <video> [--desde 3 --hasta 8]` separa del fondo a la persona de un video cualquiera
  (el del usuario, sin croma), cuadro a cuadro con el modelo (la primera vez se baja, 178 MB): devuelve un WebM con
  transparencia del mismo tamaño. Puesto como capa encima del MISMO tramo del video (`x` 0.5, `y` 0.5, `ancho` 1), lo que
  pongas entre los dos (un título, un logo) queda DETRÁS de la persona. Tarda: úsalo solo en los planos que lo piden.
- `python kit/kit.py recortar <imagen>` quita el fondo de una imagen que ya tengas: si es liso (verde, blanco, un color), al
  momento; si no (una sala, la calle), con un modelo que encuentra al sujeto principal (la primera vez se baja, 178 MB).
  Mira el resultado antes de usarlo: si se coló algo del fondo, pide la pieza con `--recorte`.
- `python kit/kit.py clip "descripción" [--ref …]` → `{"archivo": "medios/clip-….mp4"}` (varios minutos; GASTA créditos: solo los del guion gráfico que aprobó el usuario).
- **Varias a la vez (lo normal en un video)**: `python kit/kit.py medios lista.json --sin-esperar`, con `lista.json` así:
  `[{"nombre": "escena1", "tipo": "imagen", "prompt": "…", "ref": ["entrada/01.jpg"], "recorte": false}, {"nombre": "escena4", "tipo": "clip", "prompt": "…"}]`.
  Flow las genera EN PARALELO (8 imágenes tardan lo que una). Pídelas en cuanto tengas el guion, sigue con la voz y la receta,
  y recógelas con `python kit/kit.py medios lista.json` (sin `--sin-esperar`): devuelve cada una con su `archivo` (y `recorte`)
  o su `error`. Lo ya generado sale al instante y no se pide dos veces. Lo que necesita otra cosa hecha antes (el clip con `--ref`
  de la imagen de su escena) va en una segunda tanda.
- Describe bien: sujeto, acción, encuadre (vertical u horizontal ya va solo), luz y estilo. Sin texto escrito dentro de la imagen:
  los rótulos los pones tú en la receta (así el usuario los edita).
- `--ref` usa fotos del usuario como referencia (que se parezca a su producto, su local, su cara); hasta 3.
- Pide varias a la vez con `&` o en paralelo si las necesitas todas: Obsicut las reparte entre sus cuentas.
- Úsalas en la receta como cualquier archivo: `{"tipo": "foto", "archivo": "medios/img-….png", …}` o `{"tipo": "video", "archivo": "medios/clip-….mp4", …}`.
- Si responde que el usuario no eligió generar, o falla, sigue con lo que tienes y dilo en el resumen.

## Videos hechos con código (plantillas 3D, HyperFrames, Three.js)
Cuando el video no sale de una receta (el «Explicativo 3D», por ejemplo), el kit igual pone las piezas finas:
- `python kit/kit.py ritmo <voz.wav> --palabras <transcripción.json>`: la voz grabada con ritmo de video. Deja las
  pausas en 0,35 s (0,5 s tras un punto) sin tocar las palabras y, solo si habla muy lento, la acelera un poco sin
  cambiar el tono. Deja `voz/voz-ritmo.wav` y `voz/voz-ritmo-palabras.json` (los tiempos nuevos).
- `python kit/kit.py palabras <json de palabras> --guion guion.txt [--salida plantilla/palabras.json]`: cada palabra
  con su `desde`/`hasta` y las `frases` (texto, desde, hasta y qué palabras abarca). Las palabras son las del guion
  (bien escritas); los tiempos, los de la voz. Lo que el guion tiene y no se oye se avisa y no entra.
- `python kit/kit.py modelos [--buscar diente]`: los modelos 3D guardados (lee `modelos-3d/LEEME.md`).
- `python kit/kit.py crear3d`: crea en 3D desde cero con Three.js, sin Blender: personajes con animaciones, lugares, objetos y
  videos enteros, en cualquier estilo (sin nada, la guía).
- `python kit/kit.py blender`: crea personajes, escenarios y objetos 3D con Blender, si el usuario lo permitió (sin nada,
  da la guía). Con `guion.py --nombre X --tipo personaje|escenario|objeto --guardar` quedan en `modelos-3d/`.
- `python kit/kit.py mezclar mezcla.json`: el sonido sobre el video ya renderizado (la imagen no se toca):

      {"video": "salida/render.mp4", "salida": "salida/final.mp4",
       "voz": {"archivo": "voz/voz-ritmo.wav", "en": 0},
       "musica": {"archivo": "medios/<pista>.mp3", "volumen": 0.18},
       "sonidos": [{"sonido": "pop", "en": 2.4, "volumen": 0.5}, {"sonido": "whoosh", "en": 9.8, "volumen": 0.4}],
       "audio_del_video": false}

  Conserva cada audio original dentro de `trabajo/` y entrega exactamente el archivo de `salida`.
  El kit escribe junto a él una receta oculta como `.final.mp4.mezcla.json`. Obsicut la guarda con
  esa versión para reconstruir voz, música y efectos. Con `audio_del_video`, también guarda el sonido
  original en FLAC. Conserva esos archivos. Si vuelves a codificar la salida se pierde la asociación.

  La música (solo si el usuario la pidió) baja sola mientras habla la voz y se funde al final; los efectos (solo si el usuario los quiere o lo que se ve hace ese ruido: ver «Capas encima y efectos de sonido») son los de `kit.py sonidos` (o
  `"archivo"`). Pon cada efecto en el segundo en que entra lo que suena (el `desde` de su palabra en palabras.json).
