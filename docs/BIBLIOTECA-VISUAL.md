# Biblioteca visual de Obsicut

La biblioteca pertenece al perfil local de la aplicación. Los chats de ese perfil comparten los recursos. No hay sincronización entre equipos.

## Desde el editor

- En **Efectos → Biblioteca visual**, selecciona textos y capas superiores con Ctrl o Mayús + clic. Pon un nombre y guarda la composición. Al insertarla en el cabezal se conservan los tiempos relativos y cada elemento tiene su propio identificador. Deshacer revierte la inserción completa.
- **Bandas de cine** añade dos capas en pistas distintas. Ajusta la duración antes de insertarlas o edita las claves de posición después.
- **Recuperar efectos del proyecto guardado** lee el último montaje guardado. Los estilos aparecen en **Estilos del texto → Míos** al volver a abrir el selector. Los objetos recuperables aparecen en la biblioteca visual.
- Para conservar un estilo de texto aprendido, aplícalo y guárdalo con nombre propio. Se conservan hasta 60 estilos automáticos y 60 manuales por separado. Los estilos de texto dejan la posición y el tamaño base del destino. Para conservar también el encuadre guarda una composición.
- Las composiciones admiten medios de hasta 80 MB por archivo. Se excluyen capas inferiores y recortes o seguimientos ligados a una toma. Quitar una entrada la retira del catálogo. Los medios se conservan en disco para poder reconstruir montajes anteriores.

## Desde un agente

MCP ofrece `plantilla_texto` y `biblioteca_visual`. Usa la acción `ver` para obtener identificadores. La segunda herramienta admite `guardar_estilo`, `aplicar_estilo`, `guardar` e `insertar`. Los números de texto y capa empiezan en 1.

En el chat de creación, el manual describe `biblioteca.json`. Para una referencia ejecuta `python kit/kit.py analizar entrada/video.mp4 --referencia`. Examina el análisis y las secuencias con `comparar-efecto`. Copia el campo `biblioteca` del resultado en la raíz de la receta. Ejemplo con opciones adicionales que se pueden omitir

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

La primera vez el agente debe recrear los efectos con piezas editables. Al finalizar el armado completo con el motor del editor se guardan estilos y se asocian a la huella el primer título y el primer subtítulo elegibles. Las pruebas de fotogramas quedan fuera. En otra receta con idéntico archivo y `aplicar` activo se reutilizan por tipo, salvo instrucciones explícitas en `textos`. Las operaciones de `editor` se ejecutan después. Recodificar el archivo cambia la huella.

El agente elige qué objetos insertar y cuándo. Se recuperan automáticamente capas independientes sin audio en WebM, PNG o WebP dentro de carpetas del trabajo como `emoji3d/`, `objetos3d/`, `stickers/` y `graficos/emoji/`. Una animación WebM permite cambiar su posición, duración y efectos de capa. Para editar sus componentes internos hacen falta los originales.

## Referencias parecidas

Si el archivo cambia, el kit y MCP pueden sugerir hasta tres conjuntos de recursos de entregas anteriores. El comparador usa los datos del analizador sobre formato, frecuencia y duración de cortes, cámara, encuadre, transición dominante, posición y movimiento estimado del texto. Los puntos ordenan las sugerencias y no representan una probabilidad de coincidencia. Las referencias antiguas sin medidas requieren un nuevo análisis y un armado completo para entrar en esta búsqueda.

Una sugerencia nunca se aplica por sí sola. Verifica los fotogramas y las tiras de movimiento antes de elegir un estilo mediante `textos` o `plantilla_texto`. El sistema no identifica la fuente exacta ni reconstruye una animación solo por su posición.

Con la salida predeterminada, el kit reutiliza el análisis de la misma huella en la carpeta de trabajo. Con `--salida` se vuelve a analizar. La biblioteca del perfil conserva las medidas y los identificadores para buscar similitudes entre chats. Los fotogramas y las tiras permanecen en la carpeta del trabajo.

## Pruebas locales

Ejecuta `npm run prueba:mcp`, `npm run prueba:edicion` y `npm run prueba:armar-editor`. Esta última usa FFmpeg y el kit Python para comprobar la apertura y el cierre de las bandas en ambas orillas del MP4 y la reutilización de una curva sobre texto nuevo en otra carpeta de trabajo.
