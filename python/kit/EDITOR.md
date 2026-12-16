# Todo lo que sabe el editor de Recorte (la clave `editor` de la receta)

GENERADO desde el manual del editor (src/shared/manualops.ts): no lo edites a mano.

El editor de Recorte sabe mucho más que las piezas de la receta: claves de posición, tamaño, giro y opacidad con curva
(también en textos y capas), animaciones de entrada y de salida de los textos (de borroso a nítido, palabra a palabra,
las letras que se juntan…), zoom y cámara por clip, rampas de velocidad, color, transiciones, filtros, capas de ajuste,
chroma, marcadores y más. TÚ también puedes usarlo todo desde la receta: añade la clave `editor`, una lista de
operaciones del editor, y `kit.py armar` las aplica sobre lo armado antes de exportar. Lo que ves es lo que el usuario
abre y retoca en el editor.

```json
"editor": [
  {"op": "clave_texto", "texto_n": 2, "parametro": "tamano", "en": 0, "valor": 1.0},
  {"op": "clave_texto", "texto_n": 2, "parametro": "tamano", "en": 1.2, "valor": 1.5, "curva": "frena"},
  {"op": "cambiar_texto", "texto_n": 1, "animacion": "desenfoque"},
  {"op": "clave", "clip": 3, "parametro": "zoom", "en": 0, "valor": 1.0},
  {"op": "clave", "clip": 3, "parametro": "zoom", "en": 0.5, "valor": 1.3}
]
```

## Cómo se usa
1. Arma la receta con `python kit/kit.py armar receta.json` (o con `--prueba`). Deja `revision/inventario.txt`: la lista de
   lo armado con su NÚMERO (clips en la pista de video, textos, capas «Encima», sonidos). Esos números son los `clip`,
   `texto_n`, `capa_n` y `sonido_n` de las operaciones. Cambian si cambias el orden de la receta: vuelve a leer el inventario.
2. Escribe las operaciones en `"editor"` y vuelve a armar. Se aplican en orden, siempre sobre lo recién armado (nunca se
   acumulan de un armado al otro). La salida trae `editor`: cuántas se aplicaron y las que el editor no pudo (con el motivo).
3. Los tiempos de `clave*` van en segundos desde que empieza ese clip, texto o capa; los de `anadir_*` y `dividir`, en la
   timeline. Para la forma exacta de cada operación y sus límites, abajo está el manual completo.
4. Lo que ya hace la receta (`camara`, `encuadre`, `rotulo`, `titulo`, `capas`…) sigue valiendo: usa `editor` para lo que
   la receta no dice (una curva de zoom con golpe, un texto que crece con la cámara, una entrada borrosa a nítida).
5. Nada de esto sustituye al usuario: todo queda editable en el editor.

## Cortes, orden, velocidad y transiciones

TEMA «cortes» — Cortes, orden, velocidad y transiciones
- {"op":"borrar_tramo","desde":T,"hasta":T}  borra un tramo de la TIMELINE (lo de después se corre). Varios seguidos se aplican del último al primero, así que usa los tiempos de la timeline actual.
- {"op":"quitar_pausas","minimo":0.6}  quita los silencios de la voz más largos que "minimo" (Obsicut los calcula con precisión con la transcripción; úsala en vez de calcular tú las pausas).
- {"op":"dividir","en":T}  divide el clip bajo el segundo T de la timeline.
- {"op":"borrar_clip","clip":N}  borra el clip N (numerados desde 1).
- {"op":"mover_clip","clip":N,"a":M}  lleva el clip N a la posición M.
- {"op":"recortar_clip","clip":N,"entrada":F,"salida":F}  cambia los bordes del clip N en tiempo de FUENTE (uno o ambos).
- {"op":"reconstruir","cortes":[{"entrada":F,"salida":F}, …]}  rehace la pista de video con estos tramos de la FUENTE, en este orden (para resúmenes, versiones cortas o reordenar por contenido). Los clips nuevos salen sin zoom ni color.
- {"op":"velocidad","clip":N,"velocidad":V}  cámara lenta o rápida de un clip de VIDEO: 0.25 a 4 (1 normal; 0.5 la mitad de rápido, 2 el doble). El clip dura más o menos y lo que sigue se corre. En una foto no hace nada.
- {"op":"rampa","clip":N,"puntos":[{"en":F,"velocidad":V}, …]}  RAMPA DE VELOCIDAD de un clip de VIDEO (cámara lenta que acelera y vuelve): cada punto dice en el segundo F de la FUENTE a qué velocidad va (0.1 a 4); entre puntos cambia suave. Ej.: normal, lenta justo en el golpe y normal otra vez: [{"en":2,"velocidad":1},{"en":2.5,"velocidad":0.3},{"en":3.2,"velocidad":1}]. "quitar":true vuelve a la velocidad fija.
- {"op":"clip_a_encima","clip":N,"pista":1}  pasa un clip de la pista de video a «Encima» (como capa de borde a borde, en la pista 1 o más) y cierra el hueco que deja. No pasan los clips con sonido (pon antes sonido_clip false), con velocidad cambiada, con zonas tapadas o recortados; el único video que queda no se mueve. Después se mueve y se anima como cualquier capa.
- {"op":"pista","pista":"encima|video|texto|voz|sonidos|musica","oculta":true|false}  oculta (encima, texto) o silencia (video, voz, sonidos, musica) una pista entera, en el monitor y en el MP4, sin borrar lo que tiene. "bloqueada":true la protege de cambios a mano.
- {"op":"marcador","en":T,"nombre":"gancho","color":"verde|rojo|azul|amarillo|morado"}  una marca en la regla para ubicarse (no sale en el video): para dejar anotados el gancho, los cambios de tema o lo que falta. "quitar":true borra la más cercana a T.
- {"op":"transicion","clip":N,"tipo":"fundido|a-negro|destello|gris|desenfoque|nube|barrido-izquierda|barrido-derecha|barrido-arriba|barrido-abajo|tapar-izquierda|tapar-derecha|tapar-arriba|tapar-abajo|destapar-izquierda|destapar-derecha|destapar-arriba|destapar-abajo|cortina-izquierda|cortina-derecha|cortina-arriba|cortina-abajo|suave-izquierda|suave-derecha|suave-arriba|suave-abajo|reloj|circulo|circulo-cierra|abrir-vertical|cerrar-vertical|abrir-horizontal|cerrar-horizontal|iris-negro|cuadro-negro|zoom|aplastar-vertical|aplastar-horizontal|corte","duracion":0.45}  cómo entra el clip N sobre el anterior (sin "clip": en todos los cortes). Por familias: disolver (fundido: el paso suave de siempre; a-negro: cerrar un tema y abrir otro; destello: un flash, un recuerdo; gris: pierde el color y entra el siguiente; desenfoque: un salto de tiempo suave; nube: entra a manchas suaves, como humo o un recuerdo (tarda más en exportar)). deslizar (barrido-izquierda: el siguiente empuja al anterior; barrido-derecha: el siguiente empuja al anterior; barrido-arriba: el siguiente empuja al anterior; barrido-abajo: el siguiente empuja al anterior; tapar-izquierda: el siguiente entra por encima; tapar-derecha: el siguiente entra por encima; tapar-arriba: el siguiente entra por encima; tapar-abajo: el siguiente entra por encima; destapar-izquierda: el anterior se va y deja ver el siguiente; destapar-derecha: el anterior se va y deja ver el siguiente; destapar-arriba: el anterior se va y deja ver el siguiente; destapar-abajo: el anterior se va y deja ver el siguiente). barrer (cortina-izquierda: un borde recto que barre el cuadro; cortina-derecha: un borde recto que barre el cuadro; cortina-arriba: un borde recto que barre el cuadro; cortina-abajo: un borde recto que barre el cuadro; suave-izquierda: un borde difuminado que barre; suave-derecha: un borde difuminado que barre; suave-arriba: un borde difuminado que barre; suave-abajo: un borde difuminado que barre; reloj: gira como una aguja). formas (circulo: el siguiente sale del centro; circulo-cierra: el anterior se cierra hacia el centro; abrir-vertical: se abre desde el centro hacia los lados; cerrar-vertical: se cierra desde los lados; abrir-horizontal: se abre desde el centro hacia arriba y abajo; cerrar-horizontal: se cierra desde arriba y abajo; iris-negro: de cine mudo: se cierra en un círculo y abre el siguiente; cuadro-negro: se cierra en un rectángulo y abre el siguiente). movimiento (zoom: se mete en el centro y aparece el siguiente; aplastar-vertical: el anterior se aplasta hacia la línea del centro; aplastar-horizontal: el anterior se aplasta hacia el centro). corte = sin transición. Con medida: un documental rápido usa cortes secos y alguna transición en los cambios de tema.

## Imagen: zoom y cámara, color, looks, LUT, filtros, tapar zonas y fotogramas clave del clip

TEMA «imagen» — Imagen: zoom y cámara, color, looks, LUT, filtros, tapar zonas y fotogramas clave del clip
- {"op":"zoom","clip":N,"zoom":Z}  acercamiento centrado del clip N, de 1 (nada) a 2 (el doble). Sin "clip", a todos. Para enfatizar una frase: divide antes y después y pon zoom 1.15–1.3 a ese clip (punch-in).
  La misma op mueve la CÁMARA del clip (lo que no pongas no cambia): "acercar" (acercamiento lento durante el clip, 0 a 0.3; negativo se ALEJA, hasta -0.3, con zoom 1.3 o más), "cx","cy" (hacia qué punto, 0 a 1) y "panx","pany" (paneo: cuánto se desplaza ese punto al acabar, -0.5 a 0.5; necesita zoom 1.15 o más para tener imagen de sobra). "temblor" (cámara en mano, 0 a 1; 0.3 es sutil) y "campo" + "foco" (profundidad de campo: "foco" es la distancia nítida, 0 el fondo a 1 lo más cercano; lo demás se desenfoca según "campo", 0 a 1). Con capas con profundidad encima, todo esto se ve en 3D. Ej.: {"op":"zoom","clip":3,"zoom":1.2,"acercar":0.06,"panx":0.2,"temblor":0.3,"campo":0.6,"foco":0.6}. Y transforma la imagen como en Premiere: "escala" (0.1 a 1, achica con negro alrededor; para agrandar, "zoom"), "posx","posy" (-1 a 1, la corre en fracción del cuadro), "giro" (grados) y "recorteIzq","recorteDer","recorteArr","recorteAba" (0 a 0.45, recorta ese borde a negro).
- {"op":"color","clip":N,"brillo":B,"contraste":C,"saturacion":S}  brillo -0.3 a 0.3 (0 neutro), contraste 0.5 a 1.8 (1 neutro), saturación 0 (blanco y negro) a 2 (1 neutro). Sin "clip", a todos. Pon solo lo que cambies. También corrige el color como en Lumetri: "exposicion" (-2 a 2 pasos), "altas", "sombras", "blancos", "negros" (-1 a 1; sombras +0.3 abre una cara oscura), "temperatura" (-1 frío a 1 cálido) y "tinte" (-1 verde a 1 magenta).
  La misma op pone EFECTOS al clip: "desenfoque" 0 a 1 (0.35 para un fondo bajo un texto), "sepia" 0 a 1 (foto antigua), "tono" -180 a 180 (gira los colores), "invertir" 1 (negativo; 0 lo quita), "rgb" 0 a 1 (separación RGB: el rojo y el azul se abren a los lados, look de glitch o de videoclip; 0.3 se nota, 1 es fuerte) y "resplandor" 0 a 1 (las luces brillan hacia afuera, glow; 0.4 es suave). Son perillas del clip, no un video aparte: se cambian después y se animan con claves.
  COLOR POR ZONAS (cambia solo un color, como el secundario de DaVinci): "zonaMatiz" 0 a 360 (el color que eliges: 0 rojo, 30 piel o naranja, 60 amarillo, 120 verde, 180 cian, 220 azul, 300 magenta; sin él no hace nada), "zonaAncho" 5 a 90 (cuánto tono entra), "zonaSuave" 0 a 1, y lo que le haces: "zonaGiro" -180 a 180 (cambia su tono), "zonaSat" -1 a 1 (más o menos color) y "zonaLuz" -1 a 1. Ej.: un cielo más azul = {"zonaMatiz":220,"zonaSat":0.5}.
  Y un LOOK de color completo con "look" (sustituye al color y los efectos que tuviera): natural (quitar el look: el color tal como viene), cine (más contraste y menos color, como una película), vivo (colores fuertes para redes), apagado (colores suaves, tono sobrio), bn (archivo, recuerdo, dramatismo), bn-duro (blanco y negro de mucho contraste), calido (luz de atardecer, cercanía), frio (tecnología, noche, distancia), vintage (foto vieja desteñida), sepia (documento antiguo), noche (oscuro y azulado), sueno (un recuerdo, algo imaginado). Para un flash en negativo: divide medio segundo y ponle "invertir":1.
- {"op":"clave","clip":N,"parametro":"zoom|cx|cy|brillo|contraste|saturacion|escala|posx|posy|giro|exposicion|altas|sombras|blancos|negros|temperatura|tinte|desenfoque|sepia|tono|rgb|resplandor","en":S,"valor":V}  FOTOGRAMA CLAVE: ese ajuste del clip N vale V en el segundo S (contado desde que empieza el clip) y cambia suave hasta la siguiente clave. Con dos o más claves animas a mano: un zoom que entra y vuelve a salir (zoom 1 en 0, 1.4 en 1.5, 1 en 3), el encuadre que va de una cara a otra (cx, cy), un fundido a oscuro (brillo 0 → -0.3), el color que se apaga (saturacion 1 → 0), la imagen que se achica a una esquina (escala 1 → 0.4 con posx/posy) o que gira (giro), un golpe de glitch (rgb 0 → 0.8 → 0 en medio segundo) o un destello de luz (resplandor 0 → 0.9 → 0). Hasta 12 claves por ajuste. "quitar":true en vez de "valor" borra la de ese segundo.
- {"op":"lut","clip":N,"intensidad":0.6}  el LUT (.cube) que el usuario cargó en un clip: "intensidad" 0 a 1, "quitar":true lo quita, "de_clip":M copia el LUT del clip M a este (sin "clip", a todos). No puedes cargar un LUT nuevo: si lo pide, dile que lo cargue en el inspector del clip («Cargar un LUT»).
- {"op":"curva","clip":N,"canal":"rgb|r|g|b","puntos":[[x,y],…]}  CURVAS de color dibujadas, como las de Lumetri: cada punto [entrada, salida] de 0 a 1 (los extremos 0,0 y 1,1 van solos), hasta 8. "rgb" es la luz (una S suave [[0.25,0.2],[0.75,0.8]] da contraste de cine; [[0.5,0.58]] aclara los medios); "r", "g", "b" cada canal (subir el azul en las sombras [[0.25,0.3]] da un look frío). "puntos":[] la quita. Sin "clip", a todos.
- {"op":"filtros","grano":0.3,"polvo":0.2,"trama":0.4,"vineta":0.5,"parpadeo":0.1}  filtros para TODO el video, de 0 (nada) a 1 (fuerte): grano de película, polvo y rayas, trama de puntos de imprenta, viñeta (bordes oscuros) y parpadeo de proyector. Un 0 quita ese filtro. Para un aire de documental o de archivo: grano 0.3, polvo 0.2, viñeta 0.5; trama 0.4 para un aire de revista. Con "clip":N son los filtros SOLO de ese clip (mandan en su tramo sobre los de todo el video; todos en 0 = ese clip limpio): un recuerdo en blanco y negro con grano, un archivo viejo entre tomas nuevas. "clip":N con "propios":false le quita los suyos.
- {"op":"ajuste_capa","inicio":T,"duracion":S,"ajustes":{"saturacion":0.6}}  CAPA DE AJUSTE (como la de Premiere): de T a T+S, esos ajustes valen para todo lo de abajo (video y capas, no los textos): exposicion, contraste, altas, sombras, blancos, negros, saturacion, temperatura, tinte, brillo, desenfoque (los mismos rangos que "color"). Útil para un look en un tramo largo o un desenfoque bajo un título. Para cambiar una: "ajuste_n":N (en orden de aparición) con lo que cambia (inicio, duracion, ajustes); "quitar":true la borra.
- {"op":"tapar","clip":N,"x":0.5,"y":0.5,"ancho":0.2,"alto":0.2,"modo":"desenfoque|negro","fuerza":0.6}  DIFUMINA O TAPA CON NEGRO una zona del clip N (una cara, una placa, un dato privado): x, y = el CENTRO de la zona y ancho, alto lo que mide, en fracciones del cuadro (míralo antes con ver_cuadro). "fuerza" 0.1 a 1 (cuánto se difumina). Hasta 3 zonas por clip; con "zona_n" cambias una que ya existe y "quitar":true la quita (sin "zona_n", todas). La zona es fija: si lo que tapas se mueve mucho, divide el clip y pon una por tramo. Para BORRAR un objeto (no taparlo) usa borrar_objeto.
- {"op":"llenar","clip":N,"llenar":true|false}  la foto o el video del clip N llena el cuadro (se agranda y se recorta lo que sobra, sin franjas negras) o cabe entero.

## Rótulos y subtítulos animados

TEMA «texto» — Rótulos y subtítulos animados
- {"op":"anadir_texto","inicio":T,"duracion":S,"texto":"…","posicion":"arriba|centro|abajo"}  añade un rótulo en tiempo de timeline.
- {"op":"cambiar_texto","texto_n":N, "texto":"…", "inicio":T, "duracion":S, "posicion":"…"}  cambia el rótulo N.
- {"op":"cambiar_texto","texto_n":N,"tamano":1.5,"color":"#ffcc00","sin_caja":true,"caja":"#0a2540","fuente":"gruesa"}  también cambia el estilo del rótulo: tamano 0.5–6 (1 normal; 4–6 para una palabra que llena la pantalla), color #rrggbb, sin_caja (solo la letra con borde), caja (el color de la caja, #rrggbb), fuente: normal, gruesa, titular (condensada muy gruesa, para palabras enormes), impacto, elegante (serif de revista), cursiva (serif cursiva de revista), maquina, o una de las letras libres de Obsicut por su id (bebas-neue, bangers, pacifico, lobster, abril-fatface… con buscar_letra ves todas) o una traída con traer_letra («letra-…»). Para varias líneas usa \n en "texto". Palabras resaltadas: en "texto" pon entre asteriscos las palabras clave («No es *timidez*») y "color_clave":"#rrggbb" les da su color. "animacion": cómo aparece: "rotulo" (aparece fundiéndose y crece un poco: limpio y profesional), "palabras" (palabra a palabra), "pintar" (la frase entera y cada palabra se pinta de color cuando se dice, como un karaoke; "pintado":"#rrggbb" es ese color, amarillo si no), "maquina" (letra a letra), "pop" (rebota), "subir", "juntar" (las letras entran separadas y se juntan: un título que se arma) o "golpe" (de golpe). "tiempos": [s, s, …] dice cuándo se dice cada palabra (segundos desde que empieza el rótulo, uno por palabra): con ellos «palabras» y «pintar» van al ritmo exacto de la voz.
- {"op":"cambiar_texto","texto_n":N,"x":0.5,"y":0.3}  pone el rótulo donde quieras: x, y son su centro en fracción del cuadro (0 izquierda/arriba, 1 derecha/abajo). Para volver a arriba, centro o abajo, usa "posicion".
- {"op":"cambiar_texto","texto_n":N,"sin_caja":true,"contorno":0.08,"color_contorno":"#000000","sombra":0.05,"color_sombra":"#000000","alineacion":"izquierda","espaciado":0.05,"mayusculas":true,"opacidad":0.9,"giro":-8}  más estilo: sin caja, "contorno" (grosor 0–0.25 del tamaño de la letra; 0 sin contorno) y "sombra" (lo que se separa, 0–0.25) con sus colores, en vez del halo oscuro de siempre (null vuelve al halo). "alineacion" izquierda, derecha o centro: con x, y, x es el borde de ese lado. "espaciado" entre letras (−0.1 a 0.5), "interlineado" entre líneas (0.7 a 2.5; normal 1.2), "mayusculas", "opacidad" 0–1 y "giro" en grados a favor del reloj (−180 a 180; gira sobre su punto x, y). "brillo" 0–0.5 (sin caja: un resplandor alrededor de la letra; 0 lo quita) con "color_brillo", y "bucle":"latido|respirar|balanceo|temblor" (se mueve mientras está; "ninguno" lo quita). "salida":"fundido|encoger|desenfoque|golpe" es cómo se va al terminar y "dur_salida" lo que tarda (0.1–2 s). Más entradas en "animacion": "desenfoque" (de borroso a nítido) y "palabras-desenfoque" (palabra a palabra, cada una de borrosa a nítida, al ritmo de "tiempos").
- {"op":"borrar_texto","texto_n":N}
- {"op":"clave_texto","texto_n":N,"parametro":"x|y|tamano|giro|opacidad","en":S,"valor":V,"curva":"…"}  FOTOGRAMA CLAVE de un texto: en el segundo S (desde que aparece el texto) vale V. x, y su sitio (-0.5 a 1.5: puede entrar o salir volando), tamano 0.5 a 6, giro en grados, opacidad 0 a 1. Así un título cruza la pantalla, crece mientras se lee o gira y se desvanece. Con la misma "curva" que las capas. "quitar":true borra la de ese segundo.
- {"op":"subtitulos_animados","estilo":"subtitulos-rotulo","valores":{"colorClave":"#72f9fd"}}  SUBTÍTULOS ANIMADOS con HyperFrames: los textos de subtítulo (los que hiciste desde la voz) siguen siendo el guion y el estilo los dibuja encima, frase a frase y al ritmo de cada palabra; las palabras entre *asteriscos* van resaltadas. Estilos: subtitulos-rotulo (bloque oscuro, letra gruesa, la frase crece un poco; "colorCaja","colorTexto","colorClave","mayusculas","y","tamano"), subtitulos-pildora (palabra a palabra con la que suena sobre una píldora; "colorPildora","colorTexto","colorClave","mayusculas","y","tamano"), subtitulos-palabra (de a 1-3 palabras enormes al centro; "colorTexto","colorClave","porGrupo","y","tamano") y los que el usuario creó. "estilo":"ninguno" vuelve al texto simple. Si corriges un subtítulo con cambiar_texto, se vuelven a animar solos. Un texto que va con la voz pero no está marcado como subtítulo se marca con cambiar_texto "subtitulo":true (y anadir_texto acepta "subtitulo":true); "subtitulo":false lo saca.

## Audio: volumen del clip, música, efectos de sonido y narración con voz

TEMA «audio» — Audio: volumen del clip, música, efectos de sonido y narración con voz
- {"op":"audio_clip","clip":N,"volumen":V,"entra":S,"sale":S,"limpio":L}  el sonido de un clip de VIDEO: «volumen» 0 a 1.5 (1 como viene), «entra» y «sale» segundos de fundido de entrada y de salida (0 a 5), «limpio» 0 a 1 para quitar el ruido de fondo (zumbido, aire, siseo; 0.5 suele bastar). También: «realce» 0 a 1 (mejora la voz como «Diálogo» de Premiere: quita graves que retumban y la aclara), «graves», «medios», «agudos» (ecualizador, -12 a 12 dB) y «comprimir» 0 a 1 (empareja lo fuerte y lo suave). Solo los campos que cambian.
- {"op":"clave_volumen","clip":N,"en":F,"valor":V}  FOTOGRAMA CLAVE DE VOLUMEN del clip N: en el segundo F de la FUENTE (como recortar_clip, entre su entrada y su salida) el volumen vale V (0 a 1.5) y cambia suave hasta la siguiente clave. Con dos o más bajas la voz en un tramo o haces un fundido a mano. "quitar":true borra la de ese segundo.
- {"op":"musica","volumen":V,"ducking":true|false}  volumen 0 a 1 de la música ya puesta (bajo la voz suele ir bien 0.2–0.4); ducking hace que baje sola cuando hay voz.
- {"op":"quitar_musica"}
- {"op":"sonido_clip","clip":N,"sonido":true|false}  quita o devuelve el sonido propio del clip N.
- {"op":"anadir_sonido","sonido":"ID","inicio":T,"volumen":0.6}  un efecto de sonido de los que trae Obsicut, por su id:
  whoosh (un cambio rápido, algo que entra volando)
  swish (un movimiento corto y suave: una tarjeta que pasa, un dato que entra)
  reversa (el aire que se recoge antes de un corte)
  glitch (un fallo digital: tecnología, internet, algo que se corrompe o un salto brusco)
  laser (un disparo de ciencia ficción, tecnología, un rayo)
  teletransporte (algo que aparece o desaparece con magia, un cambio de lugar)
  pop (un logo o un ícono que aparece)
  pop-alto (otro ícono, o el siguiente de una serie)
  ding (un dato, un acierto, un precio)
  caching (una oferta, un descuento, una venta)
  campana (un logro, el inicio de algo, una buena noticia)
  interruptor (encender una idea, un cambio de escena seco)
  exito (una tarea lista, un acierto, un paso que sale bien)
  error-tono (algo que falla, una respuesta mala, un no)
  notificacion (un aviso, un mensaje nuevo, algo que llega)
  nivel-superado (un logro, subir de nivel, una meta cumplida)
  victoria (ganar, un triunfo, el final feliz)
  destellos (algo brillante o mágico que aparece, un tesoro, una idea)
  clic-raton (pulsar un botón, elegir algo en pantalla)
  teclado (escribir en el ordenador, un comando, trabajo de oficina)
  gong (una revelación solemne, un título importante)
  golpe (algo que cae, un sello, un dato que pega fuerte)
  cristal (algo que se rompe, un récord que cae)
  impacto (un golpe grave y largo: el título, la gran cifra, el giro de la historia)
  explosion (un estallido, un fracaso, algo que revienta)
  boom (un golpe grave y seco: una cifra grande, un título que cae)
  tambor-grave (un golpe de orquesta, una revelación épica)
  punetazo (un golpe de pelea, algo que pega con fuerza)
  chapoteo (algo que cae al agua, una zambullida)
  latido (un momento de nervios, algo que está en juego)
  alarma (un peligro, una urgencia, algo que falla)
  subida (la tensión que sube hasta un corte o una revelación)
  tension (de fondo bajo un momento de misterio o peligro, 8 s)
  jadeo (una sorpresa, algo que asusta, un momento de impacto)
  camara-foto (una foto que aparece, un recuerdo, un flash)
  pagina (un documento, un libro, pasar a otro capítulo)
  papel (una carta, un recorte de periódico que aparece)
  puerta (alguien que se va, un final, una etapa que se cierra)
  monedas (dinero, ganancias, un precio)
  telefono (una llamada, una notificación, un mensaje)
  maquina-escribir (un texto que se escribe letra a letra, una fecha, un expediente)
  reloj (el tiempo que pasa, una cuenta atrás, una espera)
  pasos (alguien que llega o camina)
  obturador (una foto sacada al instante, un congelado de imagen)
  clapperboard (empieza la toma, el inicio de una escena o de un video)
  claxon (un coche que pita, tráfico, una advertencia o una broma)
  rascado-disco (frenazo cómico: algo inesperado, un «espera, ¿qué?»)
  trueno (una tormenta, un giro oscuro de la historia)
  lluvia (de fondo en una escena de lluvia o tristeza)
  trafico (de fondo en la ciudad, una calle, una autopista)
  obra (de fondo cuando se construye algo, una fábrica que nace)
  maquinas (de fondo en una fábrica, un taller, un laboratorio)
  multitud (de fondo con gente: un mercado, una protesta, un estadio)
  aplausos (un público que aplaude, un logro, el final de una charla)
  ovacion (una multitud que vitorea, una victoria, un estadio)
  risa-publico (un chiste, una situación cómica, un remate)
  abucheo (un público que desaprueba, un fracaso, una mala idea)
  sirena (una emergencia, policía o ambulancia que pasa, un peligro)
  (Si el usuario tiene «Sonidos con IA», también vale el id de un sonido que se creó con crear_sonido: míralos con ver_sonidos.)
  Úsalos con medida: en lo que aparece o cambia, no en cada corte. Los ambientes (lluvia, trafico, obra, maquinas, multitud) van de fondo, más bajos (volumen 0.3). La subida y la reversa terminan en seco: ponlas para que acaben justo en el corte (inicio = corte − su duración).
- {"op":"cambiar_sonido","sonido_n":N,"inicio":T,"volumen":V}  y {"op":"borrar_sonido","sonido_n":N}
- {"op":"cambiar_voz","voz_n":N,"texto":"…","voz":"Kore","inicio":T,"volumen":V}  cambia la frase de narración N. Con "texto" o "voz", Obsicut vuelve a generar SOLO esa frase (con la voz que ya tenía si no das otra). "inicio" la mueve, "volumen" 0–1.5.
- {"op":"anadir_voz","inicio":T,"texto":"…","voz":"Kore"}  añade una frase de narración nueva en el segundo T (sin "voz", la de las demás frases).
- {"op":"borrar_voz","voz_n":N}
Las voces son de Gemini: Kore, Puck, Charon, Zephyr, Fenrir, Leda, Orus, Aoede, Callirrhoe, Autonoe, Enceladus, Iapetus, Umbriel, Algieba, Despina, Erinome, Algenib, Rasalgethi, Laomedeia, Achernar, Alnilam, Schedar, Gacrux, Pulcherrima, Achird, Zubenelgenubi, Vindemiatrix, Sadachbia, Sadaltager, Sulafat. Cambia solo las frases que el usuario pide: cada frase nueva gasta voz.

## Capas encima: imágenes y videos, chroma key, gráficos editables y piezas animadas

TEMA «capas» — Capas encima: imágenes y videos, chroma key, gráficos editables y piezas animadas
- {"op":"anadir_capa","medio":"ID","inicio":T,"duracion":S,"x":0.5,"y":0.5,"ancho":0.25,"giro":0,"entrada":"pop|fundido|izquierda|derecha|arriba|abajo|corte"}  pone encima del video un medio de la biblioteca (un logo, un ícono, una foto, una toma de apoyo), por su id. x, y = su centro y ancho = su ancho, en fracción del cuadro; giro en grados. "pop" (por defecto) entra rebotando; úsalo para logos e íconos que aparecen cuando se nombran. "izquierda/derecha/arriba/abajo" entra deslizándose desde fuera. No tapes caras ni manos que importan.
  Para que SE MUEVA mientras está, di dónde termina: "fin_x","fin_y","fin_ancho","fin_giro" (lo que no pongas, igual que al empezar; se puede terminar fuera del cuadro, de -0.5 a 1.5). Va suave de un sitio al otro durante toda su duración. Ejemplos: un avión que cruza ("x":-0.2 → "fin_x":1.2), paralaje (un fondo que se desliza 0.04 y crece 1.05), una foto que se acerca ("fin_ancho" 1.3 veces el ancho), algo que gira ("fin_giro":15). Con "quieta":true deja de moverse.
  ESCENA 2.5D: "profundidad" de 0 a 1 hace que la capa siga a la cámara del clip de debajo (su zoom, acercamiento y paneo): 0 se mueve pegada al fondo, 1 (muy cerca) se mueve y crece 2,5 veces más. Así un paisaje armado con recortes (montañas 0.2, una casa 0.5, una bandera 0.6, la persona 0.4) se siente con distancia cuando la cámara se mueve. "profundidad":"fija" la vuelve a pegar a la pantalla (para logos y textos). "desenfoque" de 0 a 1: fuera de foco, para lo que está muy cerca (un primer plano) o muy lejos.
  FUSIÓN: "fusion" mezcla la capa con lo de debajo, como en Premiere: multiplicar (oscurece: lo blanco desaparece (una textura de papel, una sombra)), pantalla (aclara: lo negro desaparece (luz, fuego, destellos, polvo sobre negro)), superponer (más contraste: una textura que se funde con la imagen), aclarar (se queda lo más claro de las dos), oscurecer (se queda lo más oscuro de las dos), diferencia (invierte donde hay luz: un efecto llamativo), sumar (suma la luz: brillos muy intensos); "normal" lo quita. Así una textura de papel con multiplicar, o luz, fuego y polvo sobre fondo negro con pantalla, se funden sin recortarlos.
  PISTAS: "pista" (1 en adelante, sin límite) es en qué pista de video de «Encima» va la capa (sin ella, la 1): las de una pista más alta tapan a las de abajo. "pista" 0 o negativa (0, -1, -2…) es «Debajo»: va por detrás del video principal y solo se ve donde este deja hueco (un clip achicado, girado o movido con Transformar), como el fondo en CapCut. Úsalo para apilar varias cosas a la vez (una toma de apoyo en la 1, un marco en la 2 y el logo en la 3).
- {"op":"cambiar_capa","capa_n":N, …los mismos campos…}  y {"op":"borrar_capa","capa_n":N}. "ancla_x" y "ancla_y" (0 a 1 dentro de la capa; 0.5 es el centro) ponen el PUNTO DE ANCLAJE: la capa gira y crece desde él, no desde su centro (un brazo gira desde el hombro: ancla_x 0.5, ancla_y 0; una puerta, desde su bisagra). x e y siguen siendo donde va el centro; no vale con redondeo, borde o sombra. También "recorte":{"izq":0.1,"der":0,"arriba":0.2,"abajo":0} (lo que se oculta de cada lado del medio, en fracción; la capa no se mueve ni cambia de tamaño; null lo quita), "voltear_h":true (espejo) y "voltear_v":true. "salida":"fundido|encoger|izquierda|derecha|arriba|abajo|corte" es cómo se va al terminar (corte: de golpe), y "dur_entrada" / "dur_salida" lo que duran la entrada y la salida (0.1–2 s). "orden":"frente|atras|subir|bajar" la pone encima o debajo de las demás de su pista. "redondeo" 0–1 (esquinas redondeadas; 1 = un círculo o una píldora: ideal para una foto de perfil), "borde" 0–0.2 (grosor por dentro, en fracción de su ancho) con "color_borde", y "sombra" 0–1 con "color_sombra". "oculto":true la esconde sin borrarla y "bloqueado":true evita que el usuario la mueva sin querer (también en cambiar_texto). Respeta lo que el usuario dejó bloqueado: no lo cambies salvo que te lo pida.
- {"op":"clave_capa","capa_n":N,"parametro":"x|y|ancho|giro|opacidad","en":S,"valor":V}  FOTOGRAMA CLAVE de una capa encima: en el segundo S (desde que aparece la capa) vale V, y cambia suave hasta la siguiente. x, y de -0.5 a 1.5 (fuera del cuadro para entrar o salir volando), ancho 0.05 a 2, giro en grados, opacidad 0 a 1. Así se hace un recorrido con curvas (varias claves de x e y), algo que crece y se encoge, un logo que aparece y se desvanece (opacidad 0 → 1 → 0). Mandan sobre "fin_x"… de anadir_capa. "quitar":true borra la de ese segundo. "curva" dice cómo va de esa clave a la siguiente: "suave" (la de siempre), "lineal", "acelera" (para salir), "frena" (para entrar) o "rebote" (llega, se pasa un poco y vuelve). O una curva libre con "bezier":[x1,y1,x2,y2] (como cubic-bezier de CSS: x de 0 a 1, y de -1 a 2; [0.34,1.56,0.64,1] se pasa y vuelve, [0.1,0.9,0.2,1] frena fuerte al final).
- {"op":"croma","capa_n":N,"color":"#00ff00","tolerancia":0.35,"suavizado":0.25,"derrame":0.5}  CHROMA KEY de una capa encima (pantalla verde o azul): quita ese "color" (#rrggbb; mídelo con ver_cuadro, no supongas) y deja transparente. "tolerancia" 0 a 1 (cuánto se parece al color), "suavizado" 0 a 1 (borde suave) y "derrame" 0 a 1 (quita el reflejo verde de los bordes). La primera vez hace falta "color"; después puedes ajustar solo lo que cambia. "quitar":true lo quita.
- {"op":"anadir_grafico","inicio":T,"duracion":S,"x":0.5,"y":0.5,"grafico":{…}}  pone un GRÁFICO EDITABLE: una tarjeta con palabra clave, un rótulo con su caja, un botón de llamada a la acción, un dato, el logo con un texto. Es TEXTO DE VERDAD con su caja diseñada (como los gráficos de Premiere o los textos de CapCut): el usuario cambia después las palabras, la letra y los colores en la pestaña «Gráficos». Úsalo en vez de una imagen hecha con el texto dentro. Entra con pop; lleva "entrada", "salida", "ancho" (sin él, su tamaño de diseño), claves… como cualquier capa.
- {"op":"anadir_grafico","inicio":T,"estilo":"NOMBRE","textos":["PALABRA","la frase"]}  pone uno de los GRÁFICOS GUARDADOS del usuario («Mis estilos», si los hay te los digo con su nombre) con sus palabras: un texto por cada texto del estilo, en su orden (los que no pongas quedan como estaban). Lleva los colores de la marca del proyecto, y su tamaño, altura, entrada y duración (pon "x", "y", "ancho", "duracion" o "entrada" solo para cambiarlos). Si uno encaja, úsalo antes que componer otro.
  "grafico": {"disposicion":"columna|fila","alinear":"izquierda|centro|derecha","separacion":12,"margenX":40,"margenY":28,"ancho":PX opcional,
    "fondo":{"color":"#rrggbb","color2":"#rrggbb" (degradado, opcional),"angulo":90,"radio":24,"opacidad":1,"borde":0,"colorBorde":"#ffffff"} (sin fondo, solo los textos),
    "acento":{"lado":"izquierda|arriba|abajo","color":"#rrggbb","grosor":12} (una barra de color, como en un rótulo de nombre),
    "sombra":0.5,
    "elementos":[{"tipo":"texto","texto":"PALABRA","tamano":84,"peso":900,"color":"#ffffff","fuente":"normal|gruesa|titular|… o el id de una letra propia","mayusculas":true,"espaciado":0.02,"contorno":3,"colorContorno":"#000000","caja":{"color":"#ffd60a","radio":12,"margenX":18,"margenY":4},"anchoMax":PX},
                 {"tipo":"imagen","medio":"ID de una imagen de la biblioteca o logo","alto":120}]}
  Las medidas van en píxeles de un cuadro de 1080 de ancho (un texto grande, 80–110; uno chico, 36–48). Usa los colores y la letra de la marca.
  POR CAPAS (un look con cristal, brillos, degradados o piezas sueltas, como un gráfico esencial de Premiere): en vez de "elementos", "lienzo":{"ancho":PX,"alto":PX} y "capas" de abajo arriba, cada una con su centro "x","y" (px del lienzo) y su aspecto:
    {"tipo":"forma","forma":"rectangulo|pildora|circulo|linea","ancho":PX,"alto":PX,"radio":PX,"relleno":"#rrggbb","relleno2":"#rrggbb" (degradado),"angulo":90},
    {"tipo":"texto",…lo de un texto…,"color2":"#rrggbb" (letra con degradado),"angulo":90}, {"tipo":"imagen","medio":"ID o logo","alto":PX}, {"tipo":"grupo","capas":[…]};
    y en cualquiera: "nombre","giro","opacidad","borde","colorBorde","sombra":0-1,"colorSombra","sombraX","sombraY","brillo":0-1 (resplandor),"colorBrillo","brilloDentro":0-1 (formas e imágenes),"colorBrilloDentro","desenfoque":PX,"fusion":"multiplicar|pantalla|superponer|aclarar|oscurecer|luz-suave","cristal":{"tinte":"#rrggbb","opacidad":0.35,"reflejo":0.5,"desenfoque":24} (vidrio tintado con su reflejo que desenfoca el video de detrás, "desenfoque" en px, 0 sin desenfocar; en formas). Una capa con "bloqueada":true la bloqueó el usuario: no la cambies salvo que te lo pida.
    Ej. un cristal rosado con texto brillante: {"lienzo":{"ancho":760,"alto":220},"capas":[{"tipo":"forma","forma":"pildora","x":380,"y":110,"ancho":720,"alto":180,"cristal":{"tinte":"#ff4fa3","opacidad":0.4},"brilloDentro":0.5,"sombra":0.4},{"tipo":"texto","texto":"NAVIDEÑA","x":380,"y":110,"tamano":110,"peso":900,"color":"#ffffff","color2":"#ffb3d9","angulo":180,"brillo":0.6,"colorBrillo":"#ff7ac0"}]}.
  Un look así va SIEMPRE como gráfico por capas, nunca como un video o una imagen con el texto dentro: así el usuario cambia cada parte en el editor.
  ANIMADO POR PARTES (el cristal entra y luego la palabra): en las capas de arriba del todo pon "entrada":"pop|fundido|izquierda|derecha|arriba|abajo" y "retraso":S (segundos después de que empiece el gráfico). Obsicut pone cada una como su capa del video, en el mismo sitio, con su entrada; cambiar_grafico en cualquiera de ellas cambia el diseño de todas. Ej.: la forma sin retraso y el texto con {"entrada":"abajo","retraso":0.3}.
- {"op":"cambiar_grafico","capa_n":N,"textos":["NUEVA","Otra línea"]}  cambia los textos de un gráfico ya puesto, en orden; o "grafico":{…} con solo lo que cambia (fondo, acento, sombra, alinear… o "elementos" o "capas" enteros; los textos van en el orden de la lista de capas). Se vuelve a dibujar y queda en su sitio y a su escala.
- {"op":"anadir_pieza","pieza":"ID","inicio":T,"duracion":S,"valores":{…}}  pone una PIEZA ANIMADA de diseño en movimiento (con los colores y el logo de la marca; se anima sola en unos segundos). Es lo que hace que un video se vea hecho por un editor de motion: úsalas con criterio, una por momento importante. "valores" cambia sus datos (colores #rrggbb, "marca" o "marca2"; sin ellos, los de la marca). Las piezas:
  titulo-impacto (2.6 s: abrir o cambiar de tema; "texto", "etiqueta" arriba opcional, "conFondo" true/false)
  rotulo-inferior (4 s: presentar a alguien o un lugar; "nombre", "cargo")
  frase-pildora (3 s: una frase clave, cada palabra marcada en una píldora; "texto", "tiempos" "0,0.4,0.9" con cuándo se dice cada palabra)
  lista-checks (4 s: lo que se ofrece; "titulo", "item1".."item4")
  dato-contador (3 s: un número que sube; "numero", "prefijo", "sufijo", "texto")
  sello-oferta (2.6 s: precio, descuento o «¡Nuevo!»; "texto", "subtexto")
  llamado-accion (3.2 s: que hagan algo, antes del final; "texto" del botón, "subtexto" con @usuario o dirección)
  barrido-marca (1.1 s: transición; ponla con su centro justo en un corte, inicio = corte − 0.55)
  destellos (2 s: celebrar un momento; "x","y" en % desde dónde salen)
  cierre-logo (2.4 s: el final, con el logo; "texto" eslogan opcional, "conFondo" true para tapar el video)

## Efectos del equipo sobre un clip: quitar fondo, rotoscopia, cielo y borrar objetos

TEMA «ia» — Efectos del equipo sobre un clip: quitar fondo, rotoscopia, cielo y borrar objetos
- {"op":"rotoscopiar","clip":N,"x":0.5,"y":0.5,"ancho":0.3,"alto":0.5}  RECORTA UN OBJETO del clip (una persona, un coche, un producto, una mano: lo que sea) con bordes finos y lo sigue por todo el clip; queda encima del mismo clip, así un texto «detrás» (cambiar_texto con "detras":true) o lo que pongas en las pistas 1 y 2 se ve por detrás del objeto, o le cambias el fondo. La caja va en fracciones del cuadro al EMPEZAR el clip (x,y = el CENTRO del objeto, ancho y alto lo que mide, un poco más grande que él); míralo antes con ver_cuadro. Tarda (unos 0,4 s por cuadro). Con más de un objeto, pídelos uno por uno. Si cambias el recorte o el color del clip después, vuelve a pedirlo.
- {"op":"cambiar_cielo","clip":N,"cielo":"atardecer"}  CAMBIA EL CIELO del clip: "azul", "atardecer", "amanecer", "nublado", "noche" o la ruta de una imagen de cielo. Busca el cielo (lo claro o azul que toca el borde de arriba, lejos de la cámara) y lo reemplaza; se corre despacio. Sirve en tomas de exterior con el cielo bien visible; no en interiores ni con árboles muy encima del horizonte (el follaje fino queda con orillas). Tarda (unos 4 s por segundo de clip). Si cambias el recorte o el color del clip después, vuelve a pedirlo.
- {"op":"borrar_objeto","clip":N,"x":0.85,"y":0.9,"ancho":0.2,"alto":0.1}  BORRA UN OBJETO del clip (un logo, una marca de agua, un cartel, algo que se coló): la caja va en fracciones del cuadro (x,y = el CENTRO del objeto, 0 a 1; ancho y alto, lo que mide). Mira antes un cuadro (ver_cuadro) para medir bien la caja, un poco más grande que el objeto. La caja es la del objeto AL EMPEZAR el clip: Obsicut saca su forma exacta (SAM 2) y lo sigue solo aunque se mueva, así que no hace falta decir hacia dónde va (si aun así quieres, "hasta_x" y "hasta_y" son su centro al final). Rellena con lo que lo rodea, así que va bien con objetos chicos o medianos sobre fondos parejos; algo muy grande (una persona de cerca) queda borroso. Si no lo encuentra en el primer cuadro, dice que ajustes la caja. Tarda (unos 3 s por segundo de clip). Después de esto no cambies el recorte ni el color del clip: se vuelve a pedir.
- {"op":"recortar_persona","clip":N}  SEPARA A LA PERSONA DEL FONDO en ese clip (tarda: unos 10 s por segundo de clip) y la pone encima de él, calzada. Con eso: (1) TEXTO DETRÁS DE LA PERSONA: un cambiar_texto o anadir_texto con "detras":true se ve por detrás de su cabeza y su cuerpo (el título grande que la persona tapa: úsalo con letra gruesa y grande, "tamano" 2 o más, sin caja, donde la persona lo tape en parte); (2) lo que pongas en las pistas 1 y 2 (anadir_pieza, anadir_capa) también queda detrás de ella; (3) FONDO DESENFOCADO O CAMBIADO: desenfoca el clip, o pon una imagen a pantalla completa en la pista 1, y la persona sigue nítida encima. Hazlo en clips donde se ve bien a la persona (no de muy lejos ni saliendo del cuadro). Si después cambias el recorte, el zoom o el color del clip, vuelve a pedirlo.
