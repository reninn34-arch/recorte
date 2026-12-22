import { DURACION_MINIMA, EPSILON } from './base'
import type { Timeline } from './documento'
import { duracionTimeline } from './leer'

/**
 * Lo del final de la timeline (textos, capas, voces y sonidos) durante un lote de operaciones.
 *
 * Al acortarse la pista de video, `conClips` recorta o quita lo que se pasa del final. Dentro de un lote eso pasa también
 * a medias (se acorta un clip y luego se alarga otro), y lo recortado no volvía. Esta memoria guarda cómo era cada pieza
 * y, si la timeline vuelve a alcanzar, la devuelve. Lo que el propio lote borra o cambia a propósito no se toca.
 */
type Pieza = { id: string; inicio: number; duracion: number }
const GRUPOS = ['textos', 'capas', 'voces', 'sonidos'] as const
type Grupo = (typeof GRUPOS)[number]
interface Guardada {
  pieza: Pieza
  /** Lo que le quedó de duración (null: se fue entera). */
  quedo: number | null
  /** Las piezas que iban antes en su lista, para devolverla a su sitio. */
  previas: string[]
}

const piezas = (tl: Timeline, g: Grupo): Pieza[] => (tl[g] ?? []) as Pieza[]

export class MemoriaDelFinal {
  private guardadas: Record<Grupo, Map<string, Guardada>> = { textos: new Map(), capas: new Map(), voces: new Map(), sonidos: new Map() }

  /** Mira lo que hizo una operación. `quitaTramo`: la operación borra un trozo con todo lo suyo (no hay que devolverlo). */
  paso(antes: Timeline, despues: Timeline, quitaTramo: boolean): Timeline {
    if (antes === despues) return despues
    const total = duracionTimeline(despues)
    const acorto = total < duracionTimeline(antes) - EPSILON
    let tl = despues
    for (const g of GRUPOS) {
      const memoria = this.guardadas[g]
      const ahora = new Map(piezas(despues, g).map((x) => [x.id, x]))
      const lista = piezas(antes, g)
      lista.forEach((x, i) => {
        const y = ahora.get(x.id)
        const vieja = memoria.get(x.id)
        if (!y) {
          memoria.delete(x.id)
          if (acorto && !quitaTramo && x.inicio >= total - DURACION_MINIMA / 2 - EPSILON) {
            memoria.set(x.id, { pieza: vieja ? { ...x, duracion: vieja.pieza.duracion } : x, quedo: null, previas: lista.slice(0, i).map((p) => p.id) })
          }
          return
        }
        if (Math.abs(y.duracion - x.duracion) < EPSILON) return
        const porElFinal = acorto && !quitaTramo && y.inicio === x.inicio && x.inicio + x.duracion > total && Math.abs(y.duracion - Math.max(DURACION_MINIMA, total - x.inicio)) < EPSILON
        // Si cambió su duración por otra cosa (el propio lote se la puso), ya no se devuelve la de antes.
        if (porElFinal) memoria.set(x.id, { pieza: vieja ? { ...x, duracion: vieja.pieza.duracion } : x, quedo: y.duracion, previas: [] })
        else memoria.delete(x.id)
      })
      if (quitaTramo) for (const [id, m] of memoria) if (m.quedo === null) memoria.delete(id)
      if (!memoria.size) continue
      const nueva = [...piezas(tl, g)]
      let cambio = false
      for (const [id, m] of memoria) {
        const i = nueva.findIndex((x) => x.id === id)
        if (i < 0) {
          if (m.quedo !== null || m.pieza.inicio >= total - DURACION_MINIMA / 2) continue
          let donde = 0
          nueva.forEach((x, k) => { if (m.previas.includes(x.id)) donde = k + 1 })
          // Las voces y los sonidos no se recortan al final (su archivo sigue entero); los textos y las capas, sí.
          const cabe = g === 'textos' || g === 'capas' ? Math.min(m.pieza.duracion, Math.max(DURACION_MINIMA, total - m.pieza.inicio)) : m.pieza.duracion
          nueva.splice(donde, 0, { ...m.pieza, duracion: cabe })
          cambio = true
          if (cabe >= m.pieza.duracion - EPSILON) memoria.delete(id)
          else m.quedo = cabe
          continue
        }
        const x = nueva[i]
        const cabe = Math.min(m.pieza.duracion, total - x.inicio)
        if (cabe <= x.duracion + EPSILON) continue
        nueva[i] = { ...x, duracion: cabe }
        cambio = true
        if (cabe >= m.pieza.duracion - EPSILON) memoria.delete(id)
        else m.quedo = cabe
      }
      if (cambio) tl = { ...tl, [g]: nueva }
    }
    return tl
  }

  /** Lo que al terminar el lote quedó recortado o fuera, para decirlo. Vacío si no se perdió nada. */
  aviso(): string {
    const nombres: Record<Grupo, [string, string]> = { textos: ['rótulo', 'rótulos'], capas: ['capa', 'capas'], voces: ['frase de voz', 'frases de voz'], sonidos: ['sonido', 'sonidos'] }
    const cuenta = (fuera: boolean) =>
      GRUPOS.flatMap((g) => {
        const n = [...this.guardadas[g].values()].filter((m) => (m.quedo === null) === fuera).length
        return n ? [`${n} ${nombres[g][n === 1 ? 0 : 1]}`] : []
      }).join(', ')
    const recortadas = cuenta(false)
    const fuera = cuenta(true)
    if (!recortadas && !fuera) return ''
    return `El video quedó más corto: ${[recortadas ? `recorté al nuevo final ${recortadas}` : '', fuera ? `quité lo que empezaba después del final (${fuera})` : ''].filter(Boolean).join(' y ')}`
  }
}
