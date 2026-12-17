import { isDeepStrictEqual } from 'node:util'
import { aplicarOperaciones } from '../shared/chat'
import type { Creacion } from '../shared/creacion'
import { resolverAjusteLocal } from '../shared/edicionlocal'
import { duracionesDeMedios, timelineInicial } from '../shared/timeline'
import type { Project } from '../shared/types'
import type { Proyectos } from './proyectos'

/** null deja el pedido creativo al agente. Las aclaraciones también terminan el turno. */
export function ajustePuntual(c: Creacion, pedido: string, proyectos: Pick<Proyectos, 'get' | 'guardarCambioAgente'>):
  { mensaje: string; proyecto?: Project } | null {
  if (!c.agente?.resultado) return null
  const p = c.proyectoEditor ? proyectos.get(c.proyectoEditor) : null
  const tl = p?.timeline
  const local = resolverAjusteLocal(pedido, tl ?? timelineInicial(1), p?.source.fps ?? 30)
  if (!local) return null
  if (!local.ok) return { mensaje: local.error || 'Indica el elemento exacto del editor.' }
  if (!tl || !p || p.id !== c.proyectoEditor || !c.salida || c.editorSalida !== c.salida ||
      p.salidaAceptada !== c.salida || p.timelinePendiente || p.entregaPendiente) {
    return { mensaje: 'Abre el editor y confirma la versión que quieres modificar. No cambié el montaje.' }
  }
  const op = local.operaciones[0]
  const resultado = aplicarOperaciones(tl, [op], {
    duracionFuente: p.source.duration, medios: duracionesDeMedios(p.medios)
  })
  if (resultado.fallos.length) return { mensaje: resultado.fallos.join(' ') }
  const siguiente = resultado.timeline
  // Una corrección de texto o nivel no puede arrastrar una normalización de otros campos.
  if (op.op === 'cambiar_texto' && op.texto !== undefined) {
    const textos = tl.textos.map((x, i) => i === op.texto_n - 1 ? { ...x, texto: op.texto } : x)
    if (!isDeepStrictEqual(siguiente, { ...tl, textos })) {
      return { mensaje: 'Ese cambio también alteraría el estilo o los tiempos del texto. Revísalo en el editor. No cambié el montaje.' }
    }
  }
  if (op.op === 'musica' && op.volumen !== undefined && !isDeepStrictEqual(siguiente, { ...tl, musica: { ...tl.musica, volumen: op.volumen } })) {
    return { mensaje: 'No pude aislar el volumen de la música. No cambié el montaje.' }
  }
  if (isDeepStrictEqual(tl, siguiente)) return { mensaje: 'La edición ya está así. No cambié el montaje.' }
  const proyecto = { ...p, timeline: siguiente }
  try {
    proyectos.guardarCambioAgente(proyecto, p)
  } catch (error) {
    return { mensaje: error instanceof Error ? error.message : 'No pude guardar la edición. Vuelve a abrir el proyecto.' }
  }
  return { proyecto, mensaje: `${resultado.cambios.join(' ')} Guardado en el editor sin consultar al modelo. Puedes deshacerlo allí. El MP4 anterior sigue intacto hasta que exportes.` }
}
