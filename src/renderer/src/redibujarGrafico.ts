import { capasDeGrupo, parteDeGrafico, type Grafico } from '../../shared/grafico'
import { cambiarCapa, duracionesDeMedios, type Timeline } from '../../shared/timeline'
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
  const r = await window.recorte.dibujarGrafico(proyecto.id, grafico, o.timeline().letras)
  const tl = o.timeline()
  const capa = tl.capas?.find((c) => c.id === capaId)
  let medios = r.project.medios ?? []
  if (!capa) return null
  const anchoVideo = proyecto.source.width || 1080
  const viejo = medios.find((m) => m.id === capa.fuente) ?? proyecto.medios?.find((m) => m.id === capa.fuente)
  const natural = viejo && viejo.ancho > 0 ? viejo.ancho / anchoVideo : r.ancho
  const escala = r.ancho / natural
  const ancho = Math.min(1, Math.max(0.05, capa.ancho * escala))
  let nuevo = cambiarCapa(tl, capa.id, { fuente: r.medio, grafico: r.grafico, ancho }, { principal: proyecto.source.duration, ...duracionesDeMedios(medios) })
  const parte = grafico.parte
  if (parte) {
    const { parte: _p, ...entero } = grafico
    for (const h of capasDeGrupo(tl.capas, parte.grupo)) {
      if (h.id === capa.id || h.grafico!.parte!.capa >= (entero.capas?.length ?? 0)) continue
      const rh = await window.recorte.dibujarGrafico(proyecto.id, parteDeGrafico(entero, parte.grupo, h.grafico!.parte!.capa), o.timeline().letras)
      medios = rh.project.medios ?? medios
      nuevo = cambiarCapa(nuevo, h.id, { fuente: rh.medio, grafico: rh.grafico, ancho: Math.min(1, Math.max(0.05, h.ancho * escala)) }, { principal: proyecto.source.duration, ...duracionesDeMedios(medios) })
    }
  }
  return { timeline: nuevo, medios, grafico: r.grafico }
}
