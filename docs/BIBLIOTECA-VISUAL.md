# Biblioteca visual de Obsicut

La biblioteca pertenece al perfil local de la aplicación. Los chats de ese perfil comparten los recursos. No hay sincronización entre equipos.

## Crear sin referencia

La creación individual y por equipos recibe las preferencias guardadas cuando la memoria está activa. El encargo actual tiene prioridad. El asistente recibe hasta tres coincidencias por nombre o etiqueta para el pedido. Una coincidencia de palabras por sí sola nunca añade nada al montaje.

Para guardar una composición en la entrega, usa los índices finales de la línea de tiempo desde 1. Por ejemplo, dos capas generadas y un título editable se declaran así en la receta.

```json
{"biblioteca":{"guardar":[{"nombre":"Pórtico","etiquetas":["arquitectura","geometría"],"capas":[1,2],"textos":[1]}]}}
```

Las capas independientes sin audio creadas en `trabajo/recursos/<nombre>/` se agrupan al entregar si no están declaradas. Reserva esa carpeta para material reutilizable. No copies allí tomas privadas. El editor conserva la edición de las capas y los textos nativos. Una animación ya renderizada en un archivo sigue siendo una capa, sin acceso a los elementos internos del render.

En otro proyecto, busca en **Efectos → Biblioteca visual** o mediante `biblioteca_visual` con acción `ver` y campo `buscar`. Para insertar en una receta sin referencia, usa el identificador devuelto y un rótulo por texto en el orden guardado.

```json
{"biblioteca":{"insertar":[{"id":"ID_DEL_CATALOGO","inicio":0,"rotulos":["Museo"]}]}}
```

## Generación externa en el kit de creación

Si la cuenta seleccionada falta, el manual indica qué está disponible y pide ofrecer una alternativa local. No se cambia automáticamente a otra cuenta de otro proveedor. Para imágenes y clips del kit, cada envío requiere confirmación, incluso en una tanda. La ventana muestra el proveedor, la descripción, los archivos que se enviarían y el tope si se conoce. Elegir edición local descarta también las solicitudes aún sin autorizar en ese turno. Los envíos ya autorizados pueden seguir ejecutándose. La voz, el sonido y las integraciones externas al kit tienen controles independientes.

## Desde el editor

- En **Efectos → Biblioteca visual**, selecciona textos y capas superiores con Ctrl o Mayús + clic. Pon un nombre y guarda la composición. Al insertarla en el cabezal se conservan los tiempos relativos y cada elemento tiene su propio identificador. Deshacer revierte la inserción completa.
- **Bandas de cine** añade dos capas en pistas distintas. Ajusta la duración antes de insertarlas o edita las claves de posición después.
- **Recuperar efectos del proyecto guardado** lee el último montaje guardado. Los estilos aparecen en **Estilos del texto → Míos** al volver a abrir el selector. Los objetos recuperables aparecen en la biblioteca visual.
- Para conservar un estilo de texto aprendido, aplícalo y guárdalo con nombre propio. Se conservan hasta 60 estilos automáticos y 60 manuales por separado. Los estilos de texto dejan la posición y el tamaño base del destino. Para conservar también el encuadre guarda una composición.
- Las composiciones admiten medios de hasta 80 MB por archivo. Se excluyen capas inferiores y recortes o seguimientos ligados a una toma. Quitar una entrada la retira del catálogo. Los medios se conservan en disco para poder reconstruir montajes anteriores.

## Desde un agente

MCP ofrece `plantilla_texto` y `biblioteca_visual`. Usa la acción `ver` para obtener identificadores. La segunda herramienta admite `guardar_estilo`, `aplicar_estilo`, `guardar` e `insertar`. Los números de texto y capa empiezan en 1.

En el chat de creación, el manual describe `biblioteca.json`. Para una referencia ejecuta `python kit/kit.py analizar entrada/video.mp4 --referencia`. Examina el análisis y las secuencias con `comparar-efecto`. Al armar, el kit guarda automáticamente la huella en la receta de trabajo de esa entrega. Se respeta una referencia indicada explícitamente. El plan y la producción comparten la selección. Si se analizan varias referencias con esa opción, se usa la última. Para estudiar solo la cámara o el ritmo usa `analizar` sin `--referencia`. Ejemplo con opciones adicionales que se pueden omitir

```json
{
  "biblioteca": {
    "referencia": "<SHA-256 devuelto por analizar>",
    "aplicar": true,
    "textos": { "1": "cine-apertura" },
    "capas": { "2": "Ventana flotante" },
    "insertar": [{ "id": "bandas-cine", "inicio": 0, "duracion": 3 }]
  }
}
```

La primera vez el agente debe recrear los efectos con piezas editables. Al finalizar el armado completo con el motor del editor se guardan los estilos de título y subtítulo en orden, las bandas y cada aparición de los objetos compatibles. Las pruebas de fotogramas quedan fuera. También se registra la huella del MP4 entregado para reconocerlo si posteriormente se usa como referencia.

Cuando se reconoce el mismo archivo, se mantienen las palabras del nuevo montaje. Las curvas de texto se adaptan a cada duración. Los objetos se colocan en tiempos proporcionales, con duración limitada al fragmento original. Es posible ajustar su sincronía desde la línea de tiempo. Un recurso pedido mediante `insertar` tiene prioridad sobre sus apariciones automáticas. Con `"objetos": false` se omiten objetos y bandas automáticos. Con `"aplicar": false` se desactiva la reutilización automática en esa receta. Los estilos de `textos` y las operaciones posteriores de `editor` tienen prioridad. Las referencias guardadas por la 0.9.7 sin tiempos necesitan otra entrega para aprender las apariciones.

Se recuperan automáticamente capas independientes sin audio en WebM, PNG o WebP dentro de carpetas del trabajo como `emoji3d/`, `objetos3d/`, `stickers/` y `graficos/emoji/`. Una animación WebM permite cambiar su posición, duración y efectos de capa. Para editar sus componentes internos hacen falta los originales.

## Referencias parecidas

Si el archivo cambia, el kit y MCP pueden sugerir hasta tres conjuntos de recursos de entregas anteriores. El comparador usa los datos del analizador sobre formato, frecuencia y duración de cortes, cámara, encuadre, transición dominante, posición y movimiento estimado del texto. Los puntos ordenan las sugerencias y no representan una probabilidad de coincidencia. Las referencias antiguas sin medidas requieren un nuevo análisis y un armado completo para entrar en esta búsqueda.

Una sugerencia nunca se aplica por sí sola. Verifica los fotogramas y las tiras de movimiento antes de elegir un estilo mediante `textos` o `plantilla_texto`. El sistema no identifica la fuente exacta ni reconstruye una animación solo por su posición.

Con la salida predeterminada, el kit reutiliza el análisis de la misma huella en la carpeta de trabajo. Con `--salida` se vuelve a analizar. La biblioteca del perfil conserva las medidas y los identificadores para buscar similitudes entre chats. Los fotogramas y las tiras permanecen en la carpeta del trabajo.

## Pruebas locales

Ejecuta `npm run prueba:mcp`, `npm run prueba:edicion` y `npm run prueba:armar-editor`. Esta última usa FFmpeg y el kit Python para comprobar la apertura y el cierre de las bandas en ambas orillas del MP4 y la reutilización de una curva sobre texto nuevo en otra carpeta de trabajo.
