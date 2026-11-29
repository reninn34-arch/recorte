// El guion del explicativo: la duración y la voz, con la misma línea de tiempo que la imagen. Sin Three.js.
import DATOS from './datos.js'
import { resolver } from './linea.js'

const L = resolver(DATOS, DATOS.__palabras || [], { duracion: DATOS.__duracion })
export const DURACION = L.duracion
export const POSTER = 0.4
export const VOZ = DATOS.__voz ? { archivo: DATOS.__voz, desde: 0 } : null

// El sonido ya no se sintetiza aquí: los efectos son grabaciones reales de la biblioteca de Recorte, solo en los momentos
// que los piden ("sonido" en momentos.json; medios.mjs los mezcla)
export function sonido() {}
