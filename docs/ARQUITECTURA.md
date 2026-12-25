# Recorte · arquitectura

## Capas

- **Shell:** Electron. Ventana, diálogos, sistema de archivos, protocolo de medios y actualizaciones.
- **UI:** React + TypeScript + Vite. Inicio, creaciones con el agente, editor (monitor, línea de tiempo,
  chat), marca y ajustes.
- **Núcleo:** Node. Orquesta el pipeline, guarda el proyecto y habla con FFmpeg y Python.
- **Motor de medios:** FFmpeg para ingesta, proxies, cortes y render. Python + faster-whisper para transcripción.
- **Almacenamiento:** una carpeta por proyecto con JSON y archivos derivados. Sin base de datos todavía.

## Pipeline

```
importar
  → ffprobe (duración, resolución, fps, pistas)
  → miniatura 640 px
  → proxy 720p en segundo plano (si el video supera 720p y 30 s)
  → transcripción local con tiempos por palabra (opcional: subtítulos y limpieza de pausas y muletillas)
  → edición en la línea de tiempo, a mano o con el agente
  → exportación de la timeline (MP4 + SRT + portada)
```

Hasta la 0.6.2 la app también traía el recortador de reels de las primeras versiones (momentos
sugeridos por la transcripción, render por clip y por lote, la «receta» de edición del agente y la
creación directa con HyperFrames desde el editor). Se retiraron: todo lo que se publica sale ahora de
la línea de tiempo. `src/main/proyectos.ts` quita al abrir los campos que dejaron (`clips`, `receta`,
`recetaSalida`, `creacionSalida`, `demo`).

## Agentes y proveedores de IA

`src/main/ia.ts` habla con el modelo por dos caminos (`AjustesIA.proveedor`):

- `api`: una API de chat compatible con OpenAI. Los ajustes traen presets: plan de Kimi
  (`api.kimi.com/coding/v1`, descuenta de la membresía), Kimi API y OpenAI (pago por uso), Ollama
  (local, sin clave).
- `cli`: la suscripción del usuario a través de un agente CLI local (Claude Code, Kimi Code CLI,
  Codex, Gemini…). El prompt va por stdin y la respuesta se lee de stdout. Si el comando contiene la
  marca `{prompt}`, el prompt se escribe en un archivo temporal y la marca se sustituye por su ruta,
  para agentes que toman el prompt como argumento (`kimi -p "@{prompt}"`).

Los ajustes de IA (proveedor, servidor, modelo, clave) se guardan en `userData/ajustes.json` vía
`src/main/ajustes.ts`. La clave se cifra con `safeStorage` del sistema y nunca llega al renderer:
la interfaz solo ve `tieneClave`.

## Exportar

La exportación vive en `src/main/exportar.ts` (ver «Timeline»). `src/main/render.ts` guarda las piezas
comunes: los subtítulos desde la transcripción (bloques de 3-5 palabras, ASS y SRT), nombres de archivo
seguros y la portada JPG sacada del MP4 terminado.

## Almacenamiento

Cada proyecto vive en `app.getPath('userData')/proyectos/<id>/`:

```
proyecto.json       metadata del proyecto (sin la transcripción)
transcripcion.json  segmentos y palabras con tiempos
miniatura.jpg       primer fotograma útil
proxy.mp4           copia 720p para preview
salidas/            archivos de trabajo de la exportación
medios/             miniaturas y copias livianas de los medios agregados
```

El video original **no se copia**: `proyecto.source.path` lo referencia. La carpeta del proyecto
se puede mover o borrar sin tocar el material del creador.

`proyecto.json` se escribe con temporal + reemplazo atómico (`src/main/disco.ts`). La transcripción
se guarda aparte para que listar proyectos no cargue megabytes de palabras.

## Modelo de datos

```ts
Project
  id, name, createdAt, updatedAt
  source: { path, name, duration, width, height, fps, thumbnail? }
  transcript?: TranscriptSegment[]
  brand: BrandKit
  transcription: 'pendiente' | 'transcribiendo' | 'lista' | 'error'
  transcriptionError?, language?, proxy?, thumbnail?
  timeline?: Timeline            la edición viva (monitor y exportación)
  medios?: MedioProyecto[]       más videos e imágenes del proyecto
  timelineSalida?: string        el último MP4 exportado
  chat?, chatAjustes?            la conversación con el agente que lo edita

TranscriptSegment
  id, start, end, text, words: { text, start, end }[]

BrandKit
  name, primary, secondary, font, logo
```

## Protocolo de medios

La interfaz no recibe rutas del sistema. Los archivos se sirven con:

```
recorte-media://<projectId>/fuente        video original
recorte-media://<projectId>/proxy.mp4     proxy del proyecto
recorte-media://<projectId>/miniatura.jpg miniatura
```

El handler (`src/main/media.ts`) valida el id, impide salir de la carpeta del proyecto y soporta
rangos HTTP para que el reproductor pueda buscar.

## IPC

| Canal | Función |
|---|---|
| `dialog:open-video` | Elegir un video |
| `proyecto:crear` | ffprobe + carpeta + miniatura + proxy en segundo plano |
| `proyecto:listar` | Listado ligero, ordenado por `updatedAt` |
| `proyecto:abrir` | Proyecto completo con transcripción |
| `proyecto:guardar` | Guardado con retardo desde la interfaz |
| `proyecto:transcribir` | Ejecuta Python y guarda `transcripcion.json` |
| `ajustes:cargar` | Ajustes de IA sin la clave (solo `tieneClave`) |
| `ajustes:guardar` | Guarda ajustes y cifra la clave con safeStorage |
| `proyecto:exportar-timeline` | Exporta la timeline a MP4 (y SRT y portada) |
| `progreso` (evento) | Ingesta, transcripción, exportación y creaciones en vivo |

El proceso principal es dueño de `proxy`, `thumbnail`, `transcription`, `transcriptionError` y
`language`: al guardar desde la interfaz se conservan los valores del disco para no pisar trabajo
en curso.

## Dependencias del equipo

- **FFmpeg y ffprobe** en el `PATH`. Se pueden apuntar con `RECORTE_FFMPEG` y `RECORTE_FFPROBE`.
  La build debe incluir **libass** para quemar los subtítulos.
- **Python 3.10+** con `faster-whisper` y `numpy` (`python/requirements.txt`). Se puede apuntar con
  `RECORTE_PYTHON`.
- **Modelo de voz:** `small` por defecto; se cambia con `RECORTE_MODELO` (`tiny`, `base`, `small`,
  `medium`, `large-v3`).
- **HyperFrames** (`npm i -g hyperframes`) para los gráficos y subtítulos animados y las creaciones
  del agente. No hace falta que esté en el PATH del usuario: `src/main/binarios.ts` lo busca en las carpetas globales
  habituales de npm.

El audio se decodifica con FFmpeg a 16 kHz mono y se le pasa a Whisper como muestras. Así no se
depende de PyAV para leer el archivo y se evita la incompatibilidad de `faster-whisper` 1.2.1 con
PyAV 19.

## Decisiones

- **Sin Remotion en el MVP.** El render sale de FFmpeg + subtítulos ASS + overlays. Evita una
  dependencia con licencia propia y mantiene el instalador pequeño. Si más adelante hace falta
  motion graphics, se evalúa con su licencia.
- **Sin nube.** Los archivos no salen del equipo. Eso es parte de la propuesta y elimina costes de
  almacenamiento y egreso.
- **JSON antes que SQLite.** Un proyecto por carpeta es fácil de inspeccionar, copiar y recuperar.
  SQLite entra cuando haya consultas, historial o escrituras concurrentes que lo justifiquen.
- **Sloth.** Desde el 2026-11-09 su código es MIT: se puede usar y vender conservando su aviso, que va en
  `python/motor3d/explicativo/LICENSE-sloth.txt`. Su nombre y su logo no entran.
- **FFmpeg LGPL.** Distribuir una build LGPL y cumplir sus avisos. Revisar patentes de códecs antes
  de vender en cada país.

## Hitos

1. **Esqueleto visual.** Interfaz, navegación, datos de ejemplo, diálogo de importación. (hecho)
2. **Ingesta real.** FFprobe, miniatura, proxy, transcripción local y persistencia en JSON. (hecho)
3. **Selección.** Candidatos locales, lista revisable y edición de título, gancho, subtítulo y
   encuadre. (hecho; retirado después de la 0.6.2)
4. **Render.** Reencuadre 9:16, subtítulos, marca y primer MP4 vertical con SRT. (hecho; hoy lo
   hace la exportación de la timeline)
5. **Lote.** Cola de varios clips, progreso conjunto, portada y nombres. (hecho; retirado después
   de la 0.6.2)
6. **Editor.** Timeline multipista, preview real, comandos, undo/redo y exportación WYSIWYG.
   (siguiente: es el centro del producto, no un extra)
7. **Empaquetado.** Instalador, primeros tres beta, medición de tiempos. (instalador NSIS
   generado con `npm run package`, sin firma de código; beta y medición pendientes)

## Timeline (la pieza central del editor)

`src/shared/timeline.ts` expone el documento `Timeline` que comparten la interfaz, el reproductor, los agentes y el render. Se guarda en `proyecto.json` (`Project.timeline`) y el
proceso principal lo valida con `normalizarTimeline` antes de escribirlo.

- **Pista de video magnética** (`clips`): clips de la fuente uno tras otro, sin huecos. Borrar o
  recortar cierra el hueco solo.
- **Pista de textos** (`textos`): rótulos con posición absoluta en la timeline.
- **Operaciones puras**: `dividir`, `borrarClip`, `recortarClip`, `moverClip`, `duplicarClip`,
  `borrarTramo`, `anadirTexto`, `cambiarTexto`, `borrarTexto`. Cada una devuelve una timeline nueva:
  eso da deshacer/rehacer gratis (`useHistorial`, `src/renderer/src/hooks/timeline.ts`).
- **Reproductor sin render** (`useReproductor`): un `<video>` con el proxy que salta de corte en corte;
  el reloj es la timeline. Los rótulos se dibujan encima del monitor.
- **Puente**: `timelineDesdeCortes` convierte una lista de cortes del material en clips (la usa la
  operación `reconstruir` del chat).

- **Exportar** (`src/main/exportar.ts`): cada clip entra como su propia entrada de FFmpeg
  (`-ss`/`-t` antes de `-i`), se unen con `concat` y los rótulos y, si se pide, los subtítulos de la
  voz se queman con ASS. Formato original o vertical 9:16. Sale a `salidas/timeline-*.mp4`.

## Chat con el agente

El agente edita la misma timeline que el usuario, conversando (`ChatAgente.tsx`):

- **Contrato** (`src/shared/chat.ts`): el agente responde `{"mensaje", "operaciones"}`. Las operaciones
  son las de la timeline (`borrar_tramo`, `quitar_pausas`, `dividir`, `mover_clip`, `recortar_clip`,
  `anadir_texto`, `cambiar_texto`, `borrar_texto`, `reconstruir`). `validarOperaciones` descarta lo que
  no encaja y `aplicarOperaciones` las ejecuta de forma pura.
- **Lo que ve el agente** (`describirTimelineParaAgente`): clips con tiempos de timeline y de fuente,
  rótulos, la voz dentro de la timeline y la que quedó fuera. Con el mensaje viaja dónde está el
  usuario (cabezal, clip o texto elegido).
- El IPC `agente:chat` se registra en `src/main/principal/chateditor.ts`. Las órdenes de audio
  exactas se resuelven localmente. Los agentes compatibles pueden llamar a herramientas MCP con una
  clave temporal del proyecto. El modo texto devuelve operaciones para la interfaz.
- `src/main/proyectos.ts` comprueba la revisión de la edición y conserva la copia anterior al cambio
  de agente. Cada lote MCP es un paso. `src/shared/revision.ts` compara una entrega con su base y
  con los cambios locales. Consulta [el flujo de revisión y las pruebas](EDICION-Y-RENDIMIENTO.md).
- `quitar_pausas` lo calcula Recorte con los tiempos por palabra: el agente decide, Recorte mide.
- La conversación se guarda en el proyecto (`Project.chat`, últimos 60 mensajes).

## Zoom, color y música

- Cada clip puede llevar `ajustes` (zoom 1–2, brillo, contraste, saturación). El monitor los aplica
  con CSS (`scale`, `filter`) y el export con `crop` centrado + `eq` de FFmpeg.
- `Timeline.musica` es una pista bajo toda la edición. El archivo se copia a `media/` del proyecto
  (`proyecto:importar-musica`) y `normalizarMusica` solo acepta rutas `media/<archivo>`. Se repite si
  es corta y se funde al final.
- **Ducking**: la música baja a la mitad (−6 dB) en los tramos con voz de la transcripción, con
  rampas de 0,15 s; el monitor (`useMusica`) y el export (`envolventeDucking`) usan los mismos tramos.
  Sin transcripción, el export cae a `sidechaincompress`.
- El grafo de filtros del export va en `filtro-timeline.txt` (`-/filter_complex`), así no choca con el
  límite de la línea de órdenes de Windows.
- El agente tiene `zoom`, `color`, `musica` y `quitar_musica`. No elige archivos de música: los pone
  el usuario.

Pendiente: biblioteca con varias fuentes, transiciones, velocidad, y que el agente pueda mirar fotogramas.

## Inicio y agentes

- La app arranca en **Inicio** (`Inicio.tsx`), como cualquier editor: proyectos recientes con
  miniatura y «Nuevo proyecto». No abre el último proyecto sola.
- En Inicio está el agente. Si no hay ninguno listo, el recuadro se resalta y pide conectarlo.
- `src/main/agentes.ts` conecta con un clic: si falta el programa lo baja de npm a
  `<userData>/agentes`; Kimi y Codex inician sesión en el navegador; Claude Code y Gemini CLI abren su
  ventana y la interfaz espera sus credenciales (`useAgentes`). El comando del agente queda interno:
  el usuario nunca lo escribe.

## Crear con IA

Inicio tiene dos puertas: **Editar un video** (importar → editor) y **Crear con IA**: una caja de
chat (`CajaCrear.tsx`) con el pedido, tus fotos, videos, audios o una carpeta, y en una fila quién lo
hace (agente y modelo), el formato, las imágenes y clips de Flow, la voz y «Pregúntame antes / Hazlo
directo».

- **Creación** (`src/shared/creacion.ts`, `src/main/creaciones.ts`): carpeta
  `<userData>/creaciones/<id>/` con `creacion.json`, la carpeta del agente en `trabajo/` (tus archivos
  tal cual en `trabajo/entrada/`) y los videos entregados en `salidas/`. El protocolo de medios la
  sirve como `recorte-media://c-<id>/…`.
- Toda creación es del **agente** (ver «Modo agente» más abajo): plan → «Hazlo» → video, todo dentro
  del chat (`EstudioAgente.tsx` + `ChatCreacion.tsx`). Hace falta un agente que trabaje con
  herramientas (Claude Code, Codex, Gemini CLI, Kimi, OpenCode o Antigravity). Con solo una llave de
  API, la caja lo explica y lleva a conectarlo; la llave sigue sirviendo para el chat del editor.
- `creacion:editor`: el video entra al editor como un proyecto, con cada recurso de la receta del
  agente en su pista. Si ya se abrió, se vuelve al mismo proyecto.
- **El modo guiado se quitó** (después de la 0.6.2): guion → voz → video con HyperFrames, una
  pantalla por paso, la fase «Estilo» (copiar un video de referencia) y poner la voz con FFmpeg.
  Las creaciones viejas siguen en la lista: abrir una que tiene video la lleva directo al editor.
  Sus campos (`guion`, `voz`, `ficha`) quedan en el tipo para poder leerlas, y «Mis estilos» guarda
  su `ficha` si la tienen.

## Ajustes

`Opciones.tsx` reúne todo lo que conecta Recorte, en una columna:

- **Agentes** (`ListaAgentes.tsx`, la misma lista que Inicio en versión compacta): logo oficial,
  qué cuenta usa, versión instalada (`agentes:versiones`), botón «Conectar con…», el último error y,
  para Claude Code, «Paga con: Tu suscripción | Llave de API». Con llave, el proceso del agente recibe
  `ANTHROPIC_API_KEY` (`definirEntornoAgentes` en `ia.ts`); la llave se guarda cifrada.
- **Voz**: la cuenta de Google (Edge) o la llave de AI Studio.
- **Avisos**: notificación y sonido cuando termina un trabajo largo y Recorte no está a la vista.
- **Tu equipo**, **Espacio en disco** y **Herramientas de video** (`src/main/sistema.ts`): procesador,
  memoria, tarjeta gráfica, disco libre y lo que ocupa Recorte; FFmpeg, Python, sus paquetes,
  HyperFrames, Node y Edge con su versión. Los paquetes de Python y HyperFrames se instalan con un botón.
- **Avanzado · API propia**: cualquier servidor compatible con OpenAI.

Los logos están en `src/renderer/src/assets/logos/` (Lobe Icons, MIT, y Simple Icons, CC0; ver
`LICENCIAS.md`).

## Google Flow

Imágenes (Nano Banana, no gastan créditos) y videos (Veo, sí) con las cuentas de Google del usuario.
Flow no tiene API: Recorte maneja su página como lo haría la persona.

- `src/main/edgeperfil.ts`: un Edge por perfil. Para entrar con Google solo mira por CDP directo
  (sin Playwright) y usa un puerto libre ya elegido, nunca 0. La voz y Flow comparten el perfil de la
  cuenta de la voz y su turno, así no abren dos Edge sobre la misma sesión.
- `src/main/flowpagina.ts`: entrar al proyecto de Recorte en Flow (o crearlo), elegir tipo, formato,
  x1 y modelo, leer el costo, escribir la petición, esperar la tarjeta y bajarla. Los botones se
  reconocen por su icono (no cambia con el idioma); la ventana es angosta para que Flow enseñe su
  compositor directo, que dice el costo.
- `src/main/flow.ts`: cuentas (la de la voz y las agregadas en `<userData>/flow/cuentas/<id>/`),
  saldos, uso de hoy y del mes, y el reparto: hasta 3 a la vez; si Flow no empieza un pedido (no
  gastó) la cuenta descansa y el pedido pasa a otra. Nunca pasa del tope de créditos del pedido.
- «Ayudar a mejorar Flow» solo se toca si el usuario lo eligió en Ajustes; sin «Tengo los derechos»
  no se mandan imágenes de referencia. Aceptar el aviso de Flow la primera vez lo hace la persona
  («Abrir Flow»).
- En **Crear con IA**, si en la caja eliges imágenes o clips, el agente los pide mientras trabaja
  (`python kit/kit.py imagen|clip`) y Recorte los atiende con Flow o ChatGPT (`mediosagente.ts`),
  con un máximo de clips por ronda y un tope de costo por clip.

Pendiente: generar B-roll desde el editor (necesita varias fuentes en la timeline).

## Carpeta de videos, medios y borrar

- Una creación que quedó trabajando al cerrar la app se destraba sola al abrirla (`destrabar`).
- **Carpeta de tus videos** (`src/main/carpetas.ts`): por defecto `Videos\Recorte`, se elige en
  Inicio la primera vez o en Ajustes. Exportar escribe ahí (una subcarpeta por proyecto) y cada video
  creado con IA se copia ahí.
- **Medios** (`Project.medios`, `MediosPanel.tsx`): varios videos e imágenes por proyecto. Los clips
  los nombran por `fuente`; el reproductor cambia de archivo al cambiar de fuente y lleva su propio
  reloj en las imágenes; la exportación lee cada clip de su archivo, las imágenes como cuadro fijo y
  con silencio donde no hay sonido. Quitar un medio quita sus clips; la × del clip elegido lo quita.
- **Borrar** proyectos y creaciones desde Inicio: van a la Papelera (`shell.trashItem`).
- **Caja de Crear con IA** (`CajaCrear.tsx`): quién lo hace (agente y modelo), formato, imágenes y
  clips de Flow con su modelo y costo, confirmar derechos, la voz y si pregunta antes de hacerlo.
- **Parar al agente** (`ia.ts`: `empezarTrabajo`/`pararTrabajo`): cada trabajo largo tiene su clave
  (`chat:<proyecto>`, `creacion:<id>`) y una señal. Parar mata el proceso del agente con todo lo que
  lanzó (`taskkill /T` en Windows), corta la petición a la API, saca de la fila de Flow lo que aún no
  empezó y detiene el render. Lo que ya se genera en Flow termina (cortarlo no devuelve créditos).
- **Editar, reenviar y volver** en el chat del editor: cada mensaje del usuario guarda la timeline de
  antes (`MensajeChat.antes`). Volver a un mensaje borra lo que vino después y, si el agente cambió
  algo, deja la timeline como estaba en un solo paso de deshacer.

## Tu criterio: el agente propone y aprende

- `shared/gustos.ts` + `main/gustos.ts` (`<userData>/gustos.json`): gustos «dichos» (Ajustes → Tu
  criterio) y «aprendidos» (el agente los devuelve en `aprendido`), señales de lo que el usuario hace
  con las propuestas (deshace, corrige y reenvía, elige, para) y cuántas veces usa cada formato,
  duración y tipo en Crear con IA.
- Cada prompt (chat del editor, guion y composición) lleva `bloqueGustos()`. El agente responde
  también `propuestas` (botones con siguientes pasos) y `aprendido` (preferencias duraderas, no
  pedidos puntuales). Las señales no son gustos: el agente las lee y, si ve un patrón, lo aprende.
- Todo se ve, se borra y se apaga en Ajustes. La caja de Crear empieza con lo que más usa.

## Publicar una versión (instalador y actualizaciones)

- `electron-builder.yml` publica en GitHub Releases (`reninn34-arch/recorte`); la app instalada usa
  `electron-updater` (`main/actualizar.ts`): revisa al abrir y cada 4 h, baja en segundo plano y
  muestra «Recorte X está lista · Reiniciar y actualizar» (si no, se instala al cerrar).
- Para sacar una versión: `npm version patch` (o `minor`) y `git push --follow-tags`. El workflow
  `.github/workflows/release.yml` compila el instalador en Windows y crea el release con `gh`
  (instalador, `.blockmap` y `latest.yml`). No uses `--publish always` de electron-builder: sube
  los archivos en paralelo y puede crear dos releases con la misma etiqueta.
- El repositorio tiene que ser público para que la app lea los releases sin token.
- El instalador no está firmado: Windows SmartScreen avisa la primera vez («Más información →
  Ejecutar de todas formas»). Firmarlo requiere un certificado de firma de código.

## Recetas de los agentes (se actualizan sin versión nueva de la app)

- Lo que cambia cuando un agente cambia por fuera (comando, flags de modelo y esfuerzo, niveles, cómo se lanza un turno
  nuevo o retomado, archivo de sesión, nombres de las ventanas de uso, modelos de respaldo) vive en una **receta**
  (`main/recetabase.ts` es la que trae la app; `recetas/agentes.json` es la publicada). Lo que SIGNIFICA un agente
  (leer su salida, pantallas) sigue siendo código y sigue pidiendo versión.
- `main/recetasred.ts` baja `recetas/agentes.json` y `recetas/agentes.json.firma` de `master` (raw.githubusercontent.com)
  15 s después de abrir y cada 6 h, sin mandar datos de la persona. `main/recetas.ts` las comprueba: firma Ed25519 con la
  clave pública que va dentro de la app, cada campo (sin `; & | < > $` ni marcas desconocidas, binario del mismo comando,
  credenciales dentro de la carpeta personal, Antigravity con su marca fija), y la `serie` solo sube (`minApp` respeta la
  versión de la app). Lo bajado se guarda en `userData/recetas` y se vuelve a comprobar en cada arranque. Si algo falla,
  se usa la receta incluida.
- Publicar una receta nueva: editar `recetas/agentes.json` (sube `serie`; solo hace falta lo que cambia por agente, el resto
  sigue como venía en la app), `npm run recetas:firmar -- <clave-privada.pem>` y subir los dos archivos a `master`. La
  clave privada NO va en el repositorio. Si hubiera que cambiar de clave, sale con una versión de la app (la pública va
  dentro). `npm run prueba:recetas` comprueba que la publicada está firmada con la clave de la app.

## Novedades, iconos e imágenes con ChatGPT

- `shared/novedades.ts`: lo nuevo de cada versión. La ventana `Novedades.tsx` se abre una vez tras
  actualizar (`Preferencias.novedadesVistas`) y desde Ajustes → Versión; el workflow saca de ahí las
  notas del release (`scripts/notas-version.mjs`) y el aviso de versión nueva muestra su resumen.
  **Antes de `npm version`, agrega la entrada de la versión nueva arriba del todo.**
- Iconos: `Icons.tsx` usa Lucide (ISC) con los nombres de la app.
- Imágenes con ChatGPT (`main/imagenchatgpt.ts`): con Codex conectado con la cuenta de ChatGPT, se le
  pide usar su herramienta de imágenes y se toma el archivo de `~/.codex/generated_images`. Una a la
  vez. El modelo lo pone OpenAI (no se puede elegir versión).

## Herramientas que se bajan con un botón

- `main/herramientas.ts`: FFmpeg (compilación GPL de BtbN, trae x264), Python 3.12 portátil
  (python-build-standalone, con pip) y Node.js LTS (zip de nodejs.org) se bajan a
  `<userData>/herramientas/<id>` desde su página oficial, se comprueba su SHA-256 (el `digest` de
  GitHub o el archivo de sumas) y se descomprimen con el `tar` de Windows.
- `activarHerramientas()` pone sus carpetas al frente del PATH del proceso al arrancar y tras cada
  descarga: todo lo que lanza Recorte (`ffmpeg`, `python`, `npm`, los agentes) usa la suya.
  `buscarPython()` prueba primero el Python propio.
- Ajustes → Herramientas de video: «Descargar» por herramienta (con progreso por el canal
  `herramienta`) e «Instalar todo lo que falta» (FFmpeg → Python → paquetes → Node → HyperFrames).
- Recorte no reparte FFmpeg en su instalador: el usuario lo baja de su página y la app lo llama
  como programa aparte.

## Modo agente (Crear con IA)

Es la única forma de crear (el modo guiado se quitó después de la 0.6.2). El agente conectado
trabaja como un editor con herramientas:

- `main/modoagente.ts`: cada creación tiene `trabajo/` con los archivos del usuario **tal cual** en
  `entrada/` (sin convertir), un manual (`AGENTS.md` y `CLAUDE.md`, mismo texto: lo leen Claude Code,
  Codex, Kimi y OpenCode) con las herramientas disponibles (rutas de FFmpeg, Python, HyperFrames) y
  el método: entender → mirar los archivos → medir → elegir herramienta → hacer → **comprobar con
  fotogramas** → entregar `resultado.json`.
- `comandoAgentico()` elige el adaptador. Los permisos de archivos y comandos dependen del agente
  y del sistema. En Windows, la configuración incluida de Codex puede ejecutar comandos sin
  aislamiento ni aprobación. La clave temporal limita las llamadas MCP del turno del editor.
  **Antigravity** va por ACP: Recorte le hace de «manos» (`Manos` en
  `antigravity.ts`): `fs/read_text_file`, `fs/write_text_file` y `terminal/*` (create, output,
  wait_for_exit, kill, release; ver agentclientprotocol.com), solo dentro de `trabajo/`; en vez de
  las fotos originales recibe las hojas del vistazo como imágenes en el pedido. Las API sin
  herramientas no pueden usar este modo.
- **Vistazo** (`prepararVistazo`, en segundos y una sola vez): `trabajo/vistazo/` con `fotos.jpg`
  (todas las fotos en miniatura 360×480, mismo formato de color, en hoja de hasta 4 columnas),
  `video-NN.jpg` (12 fotogramas por video), `audio-NN.wav` (16 kHz mono) y `LEEME.txt`. El manual
  pide mirar eso antes que los originales; el plan es solo un vistazo (sin medir a fondo ni
  renderizar, límite 30 min) y deja apuntes en `notas.md` que «hacer» reutiliza.
- La barra del panel es de **tiempo**: lo que lleva frente a lo habitual (plan ~5 min, hacer
  ~15 min), en ámbar y con aviso si se pasa; el avance real es la lista de lo último que hizo. La
  hora de inicio la guarda el proceso principal (`inicioCreacion`, va en cada `Progreso` como
  `desde`, y `creacion:en-curso`), así que salir y volver no reinicia el reloj; el registro va en vivo
  (`Progreso.registro`). Cada creación lleva su «trabajando» y su progreso en App.
- El agente se da por terminado al **salir** su proceso (+1,5 s), no al cerrarse su salida: un
  proceso que dejó de fondo (un render) mantenía `close` abierto hasta el límite.
- **Kit** (`python/kit/kit.py` + `RECETA.md`, se copia a `trabajo/kit/` con `rutas.json` de
  FFmpeg): el agente escribe `receta.json` (momentos `foto`, `video`, `comparar`, `collage`,
  `texto`, con rótulos, encuadre, brillo, desenfoques y la música) y `kit.py armar` lo hace en una
  pasada (NumPy + Pillow → FFmpeg) y deja `revision/hoja-final.jpg`; `--prueba` saca fotogramas
  sueltos en segundos; `golpes` mide los golpes de la música. Prueba: `npm run prueba:kit`.

## Modelos y esfuerzo por agente

`main/catalogo.ts` pregunta a cada agente qué modelos tiene (se recuerda un día en
`catalogo-modelos.json`): Claude Code con la petición de control `initialize` por stream-json
(`supportedEffortLevels`, sin mandar nada al modelo), OpenCode con `opencode models --verbose`
(precio 0 = gratis, `variants` = esfuerzos) y Antigravity con las `configOptions` de una sesión ACP
(`model` y `thought_level`; se aplican con `session/set_config_option`). Kimi y Gemini CLI llevan
los conocidos. `EleccionTarea` guarda `modelo` y `esfuerzo` (solo ids seguros, `ID_SEGURO`) y
`comandoConEleccion` (modelos.ts) los pone en el comando: `--model/--effort` (Claude), `-m/--variant`
(OpenCode), `-m` (Kimi, Gemini, Codex); Antigravity los lleva en su marca
(`antigravity:acp --model x --effort y`). En la interfaz: `ElegirModelo.tsx`, en el menú de quién lo hace.
- Pasos (IPC `agente:plan`, `agente:hacer`): primero un **plan corto** (JSON `entendi/pasos/
  preguntas/herramienta`, sin producir nada) con el botón «Hazlo»; luego **hacer**. Recorte revisa la
  entrega por su cuenta (`revisarYPublicar`: que abra, cuánto dura y mide, 5 fotogramas) y, si falla,
  el agente puede hacer una corrección si los reintentos están permitidos. El final va a `salidas/agente-vN` y a la carpeta de videos. Con el editor abierto, «Cambio rápido» edita la línea de tiempo. La opción de rehacer produce otra entrega.
- Los fallos de sesión o límite del plan se traducen (`explicarFallo` en `ia.ts`) para el usuario.
- `ChatCreacion.tsx`: plan con sus pasos marcándose, registro en vivo de lo que hace, y la entrega
  con su revisión. Prueba: `npm run prueba:modo-agente` (con un «Claude» de prueba en el PATH).
- Probado de punta a punta con el agente de prueba. Con agentes reales: pendiente (la sesión de
  Claude Code de la máquina de desarrollo estaba caducada).

## Archivos que sube el usuario: zip y HEIC

`main/archivos.ts` (`prepararArchivos`) prepara los adjuntos de Crear con IA:
los `.zip` se leen en la propia app (stored/deflate, sin ZIP64; el `tar` de Windows falla con
carpetas que terminan en espacio, como las de Google Drive) y se sacan solo fotos y videos con los
nombres limpios; las fotos HEIC/HEIF se pasan a JPG con FFmpeg. Lo que no sirve se avisa en el
primer mensaje de la creación.
