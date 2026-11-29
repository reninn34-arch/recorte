// El guion del director: la duración y el sonido, sacados de escena.json con la misma línea de tiempo que la imagen.
// Sin Three.js (lo usa sonido-a-wav.mjs en Node). Los sonidos de cada cosa los dice el director.json del estilo.
import CONF from './estilo-director.js'
import DATOS from './datos.js'
import { resolver, sonidosDe } from './linea.js'

const L = resolver(DATOS, DATOS.__palabras || [])
export const DURACION = L.duracion
export const POSTER = Math.min(L.duracion - 0.2, L.momentos.length ? L.momentos[L.momentos.length - 1].t0 + 1.2 : L.duracion * 0.8)
export const VOZ = DATOS.voz?.archivo ? { archivo: 'voz' + (DATOS.voz.archivo.match(/\.[a-z0-9]+$/i)?.[0] || '.wav'), desde: Number(DATOS.voz.desde ?? 0) || 0 } : null

export function sonido(M) {
  const d = { ...(CONF.direccion || {}), ...(DATOS.direccion || {}) }
  M.fondo('cuarto', 0, DURACION, { vol: 0.8 })
  if (d.musica !== false && CONF.musica) M.musica('colchon', 0, DURACION, { vol: 0.45, ...CONF.musica })
  const S = sonidosDe(DATOS, L, CONF.sonidos || {})
  const muchos = S.length > 18
  for (const [nombre, t, op] of S) {
    if (muchos) M.menor(() => M.toca(nombre, t, op))
    else M.toca(nombre, t, op)
  }
}
