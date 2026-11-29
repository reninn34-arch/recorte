// El guion del director: la duración y el sonido, sacados de escena.json con la misma línea de tiempo que la imagen.
// Sin Three.js (lo usa sonido-a-wav.mjs en Node). Los sonidos de cada cosa los dice el director.json del estilo.
import CONF from './estilo-director.js'
import DATOS from './datos.js'
import { resolver, sonidosDe } from './linea.js'

const L = resolver(DATOS, DATOS.__palabras || [])
export const DURACION = L.duracion
export const POSTER = Math.min(L.duracion - 0.2, L.momentos.length ? L.momentos[L.momentos.length - 1].t0 + 1.2 : L.duracion * 0.8)
export const VOZ = DATOS.voz?.archivo ? { archivo: 'voz' + (DATOS.voz.archivo.match(/\.[a-z0-9]+$/i)?.[0] || '.wav'), desde: Number(DATOS.voz.desde ?? 0) || 0 } : null

// la música, solo si el usuario la pidió ("direccion": { "musica": true } en escena.json); la del estilo ya no va sola
export const MUSICA = Boolean(DATOS.direccion?.musica)

export function sonido(M) {
  const d = { ...(CONF.direccion || {}), ...(DATOS.direccion || {}) }
  M.fondo('cuarto', 0, DURACION, { vol: 0.8 })
  if (MUSICA) M.musica('colchon', 0, DURACION, { vol: 0.45, ...(CONF.musica || {}), ...(typeof d.musica === 'object' ? d.musica : {}) })
  // los efectos: solo los que pide un momento ("sonido": "puerta" o { "sonido", "volumen", "desfase" }), grabaciones
  // reales de la biblioteca; los de cada acción del director.json ya no suenan (eran sintetizados y por costumbre)
  void sonidosDe
  for (const m of L.momentos) {
    const s = m.datos?.sonido
    if (s == null) continue
    const c = typeof s === 'string' ? { sonido: s } : s
    if (c.sonido) M.efecto(c.sonido, m.t0 + (Number(c.desfase) || 0), { vol: c.volumen })
  }
}
