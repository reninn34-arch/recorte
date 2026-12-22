/**
 * La timeline: la pieza central del editor. La interfaz y los agentes trabajan sobre
 * este mismo documento; el reproductor lo sigue y el render lo exporta.
 *
 * - `clips` es la pista principal, magnética: los clips van uno tras otro, sin huecos.
 *   Su posición en la timeline sale del orden, así que borrar o recortar cierra el hueco
 *   solo (ripple), como en CapCut o en la pista principal de Final Cut.
 * - `textos` es una pista libre de rótulos con posición absoluta.
 * - `capas` va encima del video: imágenes, logos, íconos o tomas de apoyo, cada una en su sitio.
 * - `sonidos` son efectos sueltos (un «whoosh» en un corte, un «pop» al entrar un rótulo).
 *
 * Todo aquí es puro y sin dependencias de Node ni del DOM: cada operación devuelve una
 * timeline nueva y nunca muta la anterior (eso hace posible deshacer).
 *
 * Este archivo solo junta las partes (timeline/): cada una se puede importar desde aquí.
 */
export * from './timeline/documento'
export * from './timeline/base'
export * from './timeline/clips'
export * from './timeline/entrepistas'
export * from './timeline/textos'
export * from './timeline/fuentesLibres'
export * from './timeline/capas'
export * from './timeline/superficie'
export * from './timeline/narracion'
export * from './timeline/musica'
export * from './timeline/unir'
export * from './timeline/sonidos'
export * from './timeline/pistas'
export * from './timeline/rampas'
export * from './timeline/claves'
export * from './timeline/color'
export * from './timeline/croma'
export * from './timeline/efectos'
export * from './timeline/crear'
export * from './timeline/leer'
export * from './timeline/editar'
export * from './timeline/finales'
export * from './timeline/rangos'
export * from './timeline/subtitulos'
export * from './timeline/subtitulosAnimados'
export * from './timeline/subtitulosEstilo'
export * from './timeline/escena25d'
