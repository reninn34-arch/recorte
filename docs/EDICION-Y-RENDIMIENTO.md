# Edición compartida, audio y rendimiento

Cambios locales sobre Obsicut 0.9.3, base `8349047`. Otra instalación necesita una compilación que incluya estos cambios.

## Qué queda editable

- En el chat del editor, **Cambio rápido** conserva el proyecto. Para incluir adjuntos en una petición de producción hay que elegir **Que lo rehaga el agente**. El borrador se conserva al mostrar el aviso.
- En una entrega posterior revisa lo que se puede combinar, conserva tu versión o acepta el reemplazo completo. El reemplazo explícito también puede sustituir pistas bloqueadas. Una operación ordinaria del agente que toque una pieza protegida rechaza el lote. Si cambió la edición durante un turno, vuelve a leer el proyecto.
- Cada lote aplicado por MCP tiene su propio paso de deshacer. El proyecto guarda una copia anterior al último cambio del agente. Tras cerrar y abrir, comprueba la opción de recuperar esa edición. El historial completo de la sesión y las cuotas consumidas por proveedores quedan fuera de esa recuperación.
- Una imagen renderizada puede contener rótulos o gráficos inseparables. La aplicación avisa cuando una entrega se recupera como clip o por capítulos. Guarda la receta, los archivos fuente y el proyecto.

## Audio por MCP

1. Para generar con Obsicut usa `crear_video` y luego `pasar_al_editor` sobre la creación terminada. Conserva los originales dentro de `trabajo/`. Para un render de código, `kit.py mezclar` deja una receta que identifica su MP4 por tamaño y fecha. La imagen sigue renderizada. Si falta una pieza de audio, se conserva la mezcla y aparece un aviso. Verifica el volumen y la reducción de música al hablar, que pueden variar con la mezcla del editor.
2. Al importar un vídeo externo, `crear_proyecto` intenta extraer sus flujos de audio en FLAC, uno por pista de sonidos. Conserva activo el flujo predeterminado para evitar duplicar una mezcla de referencia. Los demás arrancan con volumen cero. Para cortar con el audio ligado, indica `separar_audio: false` y luego usa `separar_audio` con el número de clip. Hay un límite de 32 flujos y cinco minutos para la extracción. Las rampas de velocidad requieren separación previa.
3. Un flujo estéreo cuenta como una pieza. Si ya contiene voz, música y efectos mezclados hacen falta sus originales para ajustarlos independientemente. Las entregas antiguas sin receta no se reconstruyen automáticamente. Si ya tienes los originales, silencia el audio combinado antes de incorporarlos para evitar duplicación.
4. Usa `poner_audio` una vez por archivo, con tipo `voz`, `musica` o `sonido`. Para mantener los silencios de sincronización de una grabación indica `limpiar: false`. Hay una base musical. Para añadir más capas musicales usa `sonido`. Para sustituir la base, el agente debe solicitar permiso e indicar `reemplazar: true`. Los efectos simultáneos usan carriles libres.
5. Consulta `ver_proyecto` con `secciones: ["sonido"]` y lee el tema `audio` de `ayuda_operaciones`. Las voces y efectos se numeran desde 1 según el estado anterior al lote. Actualiza los números después de cada lote.

Ejemplo de operaciones de `editar_timeline` para mover un efecto, bajar otro y recortar la base en un proyecto de más de ocho segundos.

```json
[
  {"op":"cambiar_sonido","sonido_n":1,"inicio":1.25},
  {"op":"cambiar_sonido","sonido_n":2,"volumen":0.25},
  {"op":"musica","tramo":1,"inicio":2,"desde":0.5,"duracion":6}
]
```

## Tiempo y consumo

El chat del editor reconoce órdenes completas como «Mueve el sonido 2 al segundo 1,25», «Pon el volumen de la música al 20 %» y «Silencia la música». Las procesa localmente con las mismas comprobaciones de edición. Un cliente MCP externo puede gastar cuota de su propio modelo al decidir qué herramienta usar.

En Ajustes → Agentes, «Preferir Sonnet» se aplica a Claude en automático y respeta la selección explícita. «Evitar reintentos automáticos de producción» frena la corrección automática tras una revisión fallida, el cambio del equipo al agente único y el segundo intento de texto cuando faltan las herramientas. Cada turno puede hacer varias llamadas. El proveedor gestiona los límites de cuenta.

La entrega muestra el tiempo desde el comienzo de la producción, turnos, tiempo de agente con herramientas y resto del proceso, incluidas esperas. Los turnos simultáneos cuentan una vez para el reloj. Los importes son los que informa el agente y pueden ser parciales. Las cifras en dólares no miden el saldo del plan de cinco horas. El registro de producción se guarda en `trabajo/equipo/medicion.jsonl`. Para comparar equipos usa la misma copia del proyecto, modelo, esfuerzo y petición. Separa primer uso y repeticiones. Conserva solo tiempos, rol y estado para compartir resultados.

En una ejecución local con 2,7 s de material sintético vertical, cinco consultas de fotograma sumaron 8,77 s antes y 3,73 s después. La revisión visual pasó de 2,11 a 1,33 s. FFmpeg genera la imagen o la hoja sin MP4 intermedio. El análisis completo sigue leyendo todo el montaje. Estas cifras varían con la caché y el equipo. La prueba excluye el tiempo de Opus.

### Retoques en el equipo

El chat del editor y **Cambio rápido** indican «Sin consultar al modelo» para órdenes reconocidas sin adjuntos. Puedes probarlas sin configurar un proveedor.

| Petición | Alcance |
| --- | --- |
| Baja solo la música al 20 % | Volumen de la pista musical independiente. Conserva fundidos y atenuación con voz. |
| Corrige solo la tilde del subtítulo de 0:12 | Busca una coincidencia en el intervalo del subtítulo. Conserva tiempos y estilo. Si se solapan, selecciona el subtítulo. |
| Cambia el subtítulo 1 por «¡Qué año!» | Cuenta solo subtítulos en el orden del proyecto. Para la tilde automática hay un vocabulario limitado. Si la palabra es ambigua, escribe el texto completo. |
| Divide en el segundo 1,05 | Ajusta el corte a un cuadro. |
| Pon el zoom del clip 2 al 125 % | Encuadre del segundo clip. |
| Pon la exposición del clip 2 a +0,5 EV | Ajuste de color del clip. Las luces de una escena 3D requieren la fuente y otro render. |

Los pedidos reconocidos con «solo» se resuelven mediante una operación o una aclaración. Revisa el indicador antes de enviar. El reconocimiento usa frases concretas en español. Otras redacciones y los clientes MCP externos pueden recurrir a un modelo. Para una revisión creativa conserva el contexto de las tomas y comprueba el resultado.

En la prueba del chat de texto, «Baja un poco la música mientras hablo» redujo el mensaje de sistema de 42.140 a 15.118 caracteres y evita la espera del análisis inicial de tomas. Con generación desactivada el chat con herramientas anuncia 29 de las 38 definiciones. Esto mide texto y herramientas disponibles. El tiempo de respuesta, los tokens facturados y la cuota del proveedor se miden aparte.

### Monitor y exportación

Abre el menú contextual del monitor o el panel de exportación. La opción se recuerda en este equipo.

- **Cerca del cabezal** es el valor inicial. Prepara los tramos pesados del bloque actual y los dos siguientes, de cuatro segundos cada uno. La exportación se inicia al pedirla.
- **Pausado** detiene la preparación automática. Puede terminar el tramo en curso. El monitor todavía puede solicitar un cuadro para representar una corrección de color.
- **Monitor y exportación** anticipa hasta 400 tramos pesados y permite preparar una exportación compatible en reposo.

El monitor congela el último cuadro para cada fundido. Solicita el del clip actual y anticipa como máximo los dos clips siguientes. En pausa de trabajo automático sólo pide el actual. Cada solicitud lleva hasta tres clips aunque el proyecto tenga miles.

Los tramos de vídeo del monitor se guardan sin mezcla de audio. El monitor reproduce las pistas aparte. Cambiar un nivel de audio conserva la imagen preparada. En cinco pasadas con una hora sintética, 3.600 clips, 3.600 textos y 3.600 capas, la mediana para calcular las claves de 900 tramos pasó de 98 a 9 ms. La medición excluye render, exportación, reproducción y llamadas al agente.

### Prueba de monitor y exportación

En dos copias del mismo proyecto sintético de 2,7 s se comprobaron ocho instantes a 30 fps, cuadros 0, 15, 30, 35, 36, 45, 60 y 75. La interfaz compilada se ejecutó en Chrome con un puente de prueba y el cuadro de salida calculado por FFmpeg. La exportación H.264 de 1080 × 1920 con AAC duró 2,7 s en ambas pistas. Al iniciar el fundido, el monitor asumía BT.709 aun cuando la imagen de entrada usaba otra matriz. Tras respetar la entrada, la muestra de verde cambió de 214 a 254 frente a 252 en el MP4. La diferencia media absoluta por canal RGB del cuadro 36, comparando a 180 × 320, bajó de 13,30 a 6,86 sobre 255. Persisten diferencias en bordes, texto y escalado. Faltan la reproducción continua con audio, el contraste con material real y la comprobación en otras GPU.

## Verificación

- `npm run prueba:vista`, `npm run prueba:zona` y `npm run prueba:exportar` cubren la preparación de vistas, el color y las salidas.
- `npm run prueba:tarjetas` usa Chrome instalado y sin red para dibujar 24 cuadros con cifras y decimales. `npm run prueba:motor3d-editor` usa un sustituto de HyperFrames, el editor local y FFmpeg. Comprueba la reutilización de la toma y el nuevo render al cambiar una cifra. Falta verificar la escena completa con el motor y la GPU reales.

- `npm run prueba:mcp` comprueba por localhost los flujos de 440, 660 y 880 Hz, la posición de las piezas tras reabrir, el rechazo del reemplazo accidental y la detección de negro e imagen quieta.
- `npm run prueba:audio-editable` ejecuta el kit con audio sintético, publica la versión, reconstruye sus componentes y mide la salida WAV al silenciar todo salvo la voz. Requiere FFmpeg, FFprobe, Python, NumPy y Pillow disponibles.
- `npm run prueba:revision`, `npm run prueba:equipo` y `npm run prueba:mcp-ahorro` cubren bloqueos, revisiones, órdenes locales, cómputo de turnos y tamaño del manual.
- Antes de distribuir, repite el flujo en una instalación limpia y en el otro equipo. Mueve un corte, un subtítulo con tildes y una capa, cambia el nivel de un efecto, guarda y reabre. Exporta en 9:16 y coteja el monitor con el MP4 en varios instantes, incluida la sincronía del audio. Solicita otro cambio y verifica la conservación de los retoques o el aviso y la recuperación tras sustituir. Compara tiempos y cuota con autorizaciones reales del proveedor.
