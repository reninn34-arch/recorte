import type { Timeline } from './timeline'

/**
 * Lo que el agente cambió en los clips entre dos versiones de la timeline: los nuevos (verde), los que cambiaron (amarillo) y
 * cuántos quitó (rojo). Idea tomada de WeftCut (MIT, © 2026 UncleChair).
 */
export interface DiferenciaAgente {
  nuevos: string[]
  cambiados: string[]
  quitados: number
}

export function diferenciaClips(antes: Timeline, despues: Timeline): DiferenciaAgente {
  // El contenido y el lugar: mover un clip (A,B pasa a B,A) también es un cambio.
  const previos = new Map(antes.clips.map((c, i) => [c.id, `${i}|${JSON.stringify(c)}`]))
  const nuevos: string[] = []
  const cambiados: string[] = []
  for (const [i, c] of despues.clips.entries()) {
    const previo = previos.get(c.id)
    if (previo === undefined) nuevos.push(c.id)
    else if (previo !== `${i}|${JSON.stringify(c)}`) cambiados.push(c.id)
  }
  const siguen = new Set(despues.clips.map((c) => c.id))
  const quitados = antes.clips.filter((c) => !siguen.has(c.id)).length
  return { nuevos, cambiados, quitados }
}
