import { capasDeGrupo, parteDeGrafico, type Grafico } from '../../shared/grafico'
import { cambioProtegido, esDebajo, type CapaTL, type Timeline } from '../../shared/timeline'
import type { MedioProyecto, Project } from '../../shared/types'

/**
 * Vuelve a dibujar el gráfico de una capa con un diseño nuevo y da la timeline con la capa al día (el dibujo nuevo, a su
 * escala: si sale más ancho, la capa también). Si es una parte de un gráfico animado por partes, las otras partes se
 * dibujan también. Lo usan el panel «Gráficos» y el monitor (al mover una capa del gráfico con el ratón). Null si la capa
 * ya no está. `timeline` se lee al terminar de dibujar, para no pisar lo que se cambió mientras.
 */
export async function redibujarGrafico(o: {
  proyecto: Project
  capaId: string
  grafico: Grafico
  timeline: () => Timeline
}): Promise<{ timeline: Timeline; medios: MedioProyecto[]; grafico: Grafico } | null> {
  const { proyecto, capaId, grafico } = o
  const base = o.timeline()
  const original = base.capas?.find(c => c.id === capaId)
  if (!original) return null
  const parte = grafico.parte
  const conjunto = (tl: Timeline) => parte ? capasDeGrupo(tl.capas, parte.grupo) : tl.capas?.filter(c => c.id === capaId) ?? []
  const pendientes = conjunto(base)
  if (pendientes.some(c => c.bloqueado || base.pistas?.[esDebajo(c) ? 'debajo' : 'encima']?.bloqueada)) {
    throw new Error('El gráfico tiene una capa o una pista bloqueada. No se aplicó el cambio.')
  }
  const dibujar = (g: Grafico) => window.recorte.dibujarGrafico(proyecto.id, g, base.letras)
  const r = await dibujar(grafico)
  const dibujos = new Map([[capaId, r]])
  let medios = r.project.medios ?? []
  if (parte) {
    const { parte: _p, ...entero } = grafico
    for (const h of pendientes) {
      const i = h.grafico!.parte!.capa
      if (h.id === capaId || i >= (entero.capas?.length ?? 0)) continue
      const rh = await dibujar(parteDeGrafico(entero, parte.grupo, i))
      medios = rh.project.medios ?? medios
      dibujos.set(h.id, rh)
    }
  }
  // Leer después del último dibujo, incluso en un grupo. Conservar los cambios de otras pistas
  // y los movimientos de la propia tarjeta. Un texto modificado en paralelo tiene prioridad.
  const tl = o.timeline()
  const capa = tl.capas?.find((c) => c.id === capaId)
  if (!capa) return null
  const firma = (piezas: CapaTL[]) => JSON.stringify(piezas.map(c => [c.id, c.fuente, c.grafico]))
  if (firma(pendientes) !== firma(conjunto(tl)) || JSON.stringify(base.letras) !== JSON.stringify(tl.letras)) {
    throw new Error('El gráfico cambió mientras se dibujaba. Conservé la edición más reciente. Revisa el texto antes de repetir el cambio.')
  }
  const anchoVideo = proyecto.source.width || 1080
  const viejo = medios.find((m) => m.id === capa.fuente) ?? proyecto.medios?.find((m) => m.id === capa.fuente)
  const natural = viejo && viejo.ancho > 0 ? viejo.ancho / anchoVideo : r.ancho
  const escala = r.ancho / natural
  const capas = tl.capas!.map(c => {
    const dibujo = dibujos.get(c.id)
    if (!dibujo) return c
    const ancho = Math.min(1, Math.max(0.005, c.ancho * escala))
    return { ...c, fuente: dibujo.medio, grafico: dibujo.grafico, ancho }
  })
  const nuevo = { ...tl, capas }
  const bloqueo = cambioProtegido(tl, nuevo)
  if (bloqueo) throw new Error(bloqueo)
  return { timeline: nuevo, medios, grafico: r.grafico }
}
