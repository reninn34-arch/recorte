import { DURACION_MINIMA } from './base'
import type { CapaTL } from './capas'
import type { Timeline } from './documento'
import { conNegroHasta, FUENTE_NEGRO, finSinNegro, insertarClip } from './editar'
import { tramos } from './leer'
import { borrarCapa } from './capas'

// ===== Pasar un medio de una pista a otra de distinto tipo: del video a «Encima» y de «Encima» al video =====

/**
 * Por qué un clip de la pista de video no puede pasar a «Encima» (una capa no lleva todo lo del clip), o `null` si
 * puede. La capa es silenciosa: el clip no puede tener sonido (que se separe antes).
 */
export function motivoClipNoPasaAEncima(tl: Timeline, clipId: string, conSonido: boolean): string | null {
  const clip = tl.clips.find((c) => c.id === clipId)
  if (!clip) return 'No encuentro ese clip.'
  if (clip.fuente === FUENTE_NEGRO) return 'El negro de relleno no puede ir encima.'
  if (clip.anidado?.length) return 'Un clip anidado no puede ir encima: sepáralo primero.'
  if (clip.velocidad && clip.velocidad !== 1) return 'Un clip con la velocidad cambiada no puede ir encima.'
  if (clip.rampa?.length) return 'Un clip con rampa de velocidad no puede ir encima.'
  if (tl.clips.filter((c) => c.fuente !== FUENTE_NEGRO).length < 2) return 'Tiene que quedar algún video abajo: este es el único.'
  if (clip.zonas?.length) return 'Un clip con zonas tapadas (difuminado o negro) no puede ir encima: las zonas no pasarían a la capa.'
  const aj = clip.ajustes
  if (aj && (aj.recorteIzq || aj.recorteDer || aj.recorteArr || aj.recorteAba)) return 'Un clip con los bordes recortados (Transformar) no puede ir encima: quita el recorte primero.'
  if (conSonido && !clip.mudo) return 'Este clip tiene sonido y «Encima» no suena: sepárale el audio antes (clic derecho › Separar el audio).'
  return null
}

/**
 * Pasa un clip de la pista de video a «Encima», como capa de borde a borde desde el segundo `inicio`, en la pista
 * `pista`. El video de abajo se cierra sobre el hueco; si la capa llega más allá del final, el negro de relleno alarga el
 * video (como al estirar una capa). Devuelve `null` si no se puede (ver `motivoClipNoPasaAEncima`).
 */
export function clipACapa(tl: Timeline, clipId: string, inicio: number, pista: number): { timeline: Timeline; id: string } | null {
  const tramo = tramos(tl).find((t) => t.clip.id === clipId)
  if (!tramo) return null
  const clip = tramo.clip
  const duracion = tramo.fin - tramo.inicio
  // Se saca el clip sin tocar lo demás: las capas, los textos y los audios de después no se recortan ni se pierden.
  const sin: Timeline = { ...tl, clips: tl.clips.filter((c) => c.id !== clipId) }
  if (!sin.clips.length) return null
  const id = `capa-${clipId}`
  const capa: CapaTL = {
    id,
    fuente: clip.fuente,
    inicio: Math.max(0, inicio),
    duracion,
    x: 0.5,
    y: 0.5,
    ancho: 1,
    ...(clip.entrada > 0 ? { desde: clip.entrada } : {}),
    ...(pista >= 2 ? { pista } : {})
  }
  const conCapa: Timeline = { ...sin, capas: [...(sin.capas ?? []), capa] }
  return { timeline: conNegroHasta(conCapa, capa.inicio + duracion), id }
}

/** Una capa visible y suelta de un medio sin más (sin animación, pieza, gráfico ni recortes de un clip) es la que puede pasar al video. */
export function capaPasaAlVideo(c: CapaTL): boolean {
  return !(c.oculto || c.bloqueado || c.grafico || c.animada || c.pieza || c.persona || c.borrado || c.cielo || c.roto) && c.fuente !== FUENTE_NEGRO
}

/**
 * Pasa una capa de «Encima» a la pista de video, como clip, en el corte más cercano al segundo `en` (no parte un clip
 * por la mitad). El clip conserva el tramo del medio que mostraba la capa; la posición, el tamaño y los efectos de la
 * capa no pasan. Devuelve `null` si no se puede.
 */
export function capaAClip(tl: Timeline, capaId: string, en: number, duracionMedio: number): { timeline: Timeline; id: string } | null {
  const capa = tl.capas?.find((c) => c.id === capaId)
  if (!capa || !capaPasaAlVideo(capa)) return null
  const entrada = capa.desde ?? 0
  const salida = Math.min(Math.max(entrada + capa.duracion, entrada + DURACION_MINIMA), Math.max(duracionMedio, entrada + DURACION_MINIMA))
  // El negro de relleno del final no cuenta para los cortes: si no, el clip podría entrar después de él y dejarlo en medio.
  // Se vuelve a poner al acabar, solo el que hagan falta lo demás de encima.
  const conRelleno = borrarCapa(tl, capaId)
  let reales = conRelleno.clips.length
  while (reales > 0 && conRelleno.clips[reales - 1].fuente === FUENTE_NEGRO) reales--
  const sin: Timeline = reales > 0 ? { ...conRelleno, clips: conRelleno.clips.slice(0, reales) } : conRelleno
  // Entra en el corte más cercano al puntero.
  const cortes = [0, ...tramos(sin).map((t) => t.fin)]
  const donde = cortes.reduce((mejor, c) => (Math.abs(c - en) < Math.abs(mejor - en) ? c : mejor), cortes[cortes.length - 1])
  const r = insertarClip(sin, { fuente: capa.fuente, entrada, salida }, donde)
  // «Encima» no suena: el clip nace mudo para que el sonido del medio no aparezca de golpe (se le quita el mudo si se quiere).
  // Si a ese clip se le había separado el sonido, el sonido suelto vuelve a quedar ligado al clip nuevo («Volver a unir al video»).
  const antes = capaId.startsWith('capa-') ? capaId.slice('capa-'.length) : null
  const sonidos = antes && r.timeline.sonidos?.some((x) => x.deClip === antes) ? r.timeline.sonidos.map((x) => (x.deClip === antes ? { ...x, deClip: r.id } : x)) : r.timeline.sonidos
  const conClip = { ...r.timeline, ...(sonidos ? { sonidos } : {}), clips: r.timeline.clips.map((c) => (c.id === r.id ? { ...c, mudo: true } : c)) }
  // El negro que la capa había alargado al salir del video sobra ahora: se queda solo el que hagan falta lo demás de encima.
  return { timeline: conNegroHasta(conClip, finSinNegro(conClip)), id: r.id }
}

