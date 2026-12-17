import { ajustesDe, duracionTimeline, timelineActiva, tramos, ubicar, zonaColorActiva, type Timeline } from './timeline'
import type { Project } from './types'

/**
 * La vista previa renderizada del monitor (como el «render de vista previa» de Premiere o el caché de DaVinci): la
 * timeline se parte en tramos de unos segundos y los que pesan (capas, piezas animadas, filtros, textos animados) se
 * renderizan en segundo plano a un MP4 liviano. Al reproducir, el monitor muestra ese video en vez de componer todo en
 * vivo. Cada tramo tiene una clave sacada de lo que contiene: si se edita, cambia la clave y se vuelve a renderizar.
 */

/** Lo que dura cada tramo, en segundos. */
export const LARGO_VISTA = 4
/** Sube si cambia cómo se renderiza (y así no se usan los tramos viejos). */
// 5: vistas mudas y cuadros directos con la matriz de la fuente.
const VERSION_VISTA = 5
export const MAXIMO_TRAMOS = 400
export type ModoFondo = 'pausa' | 'cerca' | 'completo'

/** Las vistas sólo contienen imagen. Evita invalidarlas al editar la mezcla. */
function imagenClip({ sonido: _s, mudo: _m, clavesVolumen: _v, ...imagen }: Timeline['clips'][number]) {
  return imagen
}

/** Prioriza el cabezal y limita el trabajo al espacio disponible, también en proyectos largos. */
export function zonaVista(tramos: TramoVista[], desde: number, cerca = false): TramoVista[] {
  const inicio = Math.floor(desde / LARGO_VISTA) * LARGO_VISTA
  if (cerca) return tramos.filter(t => t.pesado && t.desde >= inicio && t.desde < inicio + 3 * LARGO_VISTA)
  const pesados = tramos.filter(t => t.pesado)
  const k = pesados.findIndex(t => t.hasta > desde)
  return (k > 0 ? [...pesados.slice(k), ...pesados.slice(0, k)] : pesados).slice(0, MAXIMO_TRAMOS)
}

export interface TramoVista {
  desde: number
  hasta: number
  /** Huella de lo que hay en el tramo: es el nombre de su archivo (`vista-previa/<clave>.mp4`). */
  clave: string
  /** Tiene algo que cuesta componer en vivo: merece renderizarse. */
  pesado: boolean
}

/** Lo del proyecto que cambia el render de un tramo (el video y los medios de los que sale). */
export function firmaProyecto(p: Pick<Project, 'source' | 'medios'>): string {
  return JSON.stringify([VERSION_VISTA, p.source.path, p.source.width, p.source.height, p.source.fps, (p.medios ?? []).map((m) => [m.id, m.ruta])])
}

/** Una huella corta y estable de un texto (FNV-1a en dos carriles de 32 bits): igual en la interfaz y en el proceso principal. */
function huella(texto: string): string {
  let a = 0x811c9dc5
  let b = 0x9e3779b9 ^ texto.length
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i)
    a = Math.imul(a ^ c, 16777619)
    b = Math.imul(b ^ c, 2246822519)
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0')
}

/** Un elemento con tiempo (texto, capa, capa de ajuste) que pisa el tramo, con su inicio contado desde el tramo. */
function porTramo<T extends { inicio: number; duracion: number }>(lista: T[] | undefined, total: number) {
  const grupos: T[][] = []
  // Cada elemento visita sólo los tramos que ocupa. Mantener el orden de composición.
  for (const x of lista ?? []) {
    const fin = Math.min(total, x.inicio + x.duracion)
    for (let i = Math.max(0, Math.floor(x.inicio / LARGO_VISTA)); i * LARGO_VISTA < fin; i++) {
      ;(grupos[i] ??= []).push({ ...x, inicio: x.inicio - i * LARGO_VISTA })
    }
  }
  return grupos
}

/** Los tramos de la timeline (la que se ve y suena), con su clave. */
export function tramosVista(timeline: Timeline, firma: string): TramoVista[] {
  const tl = timelineActiva(timeline)
  const total = duracionTimeline(tl)
  const lista = tramos(tl)
  // Lo que cambia la imagen de todo el video (no el sonido: la voz, la música y los efectos no van en la vista previa).
  const global = JSON.stringify([tl.filtros ?? null, tl.subtitulosHF ?? null, tl.multicam ?? null])
  const rotulos = porTramo(tl.textos, total)
  const piezas = porTramo(tl.capas, total)
  const correcciones = porTramo(tl.ajustesCapa, total)
  const salida: TramoVista[] = []
  let k = 0
  for (let i = 0; i * LARGO_VISTA < total - 0.1; i++) {
    const desde = i * LARGO_VISTA
    const hasta = Math.min(total, desde + LARGO_VISTA)
    // Los clips que se ven en el tramo (y el de antes, por la transición de entrada), donde caen dentro de él. Con los
    // clips originales: sus identificadores no cambian entre una vez y otra (cortar la timeline daría unos nuevos).
    while (k < lista.length && lista[k].fin <= desde) k++
    const clips = []
    let pesado = Boolean(tl.filtros)
    for (let j = Math.max(0, k - 1); j < lista.length && lista[j].inicio < hasta; j++) {
      const t = lista[j]
      clips.push([imagenClip(t.clip), +(t.inicio - desde).toFixed(4), +(t.fin - desde).toFixed(4)])
      if (j >= k && (t.clip.filtros || t.clip.zonas?.length || zonaColorActiva(ajustesDe(t.clip)))) pesado = true
    }
    const textos = (rotulos[i] ?? []).map(({ pista: _pista, ...t }) => t)
    const capas = piezas[i] ?? []
    const ajustes = correcciones[i] ?? []
    pesado ||= Boolean(capas.length || ajustes.length || textos.some(t => t.animacion))
    salida.push({ desde, hasta, pesado, clave: huella(JSON.stringify([firma, hasta - desde, global, clips, textos, capas, ajustes])) })
  }
  return salida
}

/**
 * El cuadro fijo del monitor en pausa, para lo que el monitor no sabe pintar en vivo (el color por zonas): la clave del
 * video de debajo en el segundo `t` (sin capas ni textos, que el monitor sigue poniendo encima), o null si no hace falta.
 */
export function claveCuadro(timeline: Timeline, t: number, firma: string, fps: number): string | null {
  const tl = timelineActiva(timeline)
  const u = ubicar(tl, t)
  if (!u || !zonaColorActiva(ajustesDe(u.clip))) return null
  const previo = u.indice > 0 ? tl.clips[u.indice - 1] : null
  const cuadro = Math.round((t - u.inicio) * fps)
  return huella(JSON.stringify([firma, 'cuadro', fps, imagenClip(u.clip), previo && imagenClip(previo), cuadro]))
}

/**
 * La clave del último cuadro del clip que sale en la transición del clip `indice` (el que queda quieto debajo, como en
 * el MP4): depende de ese clip y del anterior a él (por si aún entraba con su propia transición).
 */
export function claveSalida(timeline: Timeline, indice: number, firma: string, fps: number): string | null {
  // Las pistas pueden modificar el audio de clips, que imagenClip excluye.
  const tl = timeline
  const clip = tl.clips[indice]
  const sale = tl.clips[indice - 1]
  if (!clip?.fundido || !sale) return null
  return huella(JSON.stringify([firma, 'salida', fps, tl.multicam ?? null, imagenClip(sale), indice > 1 ? imagenClip(tl.clips[indice - 2]) : null]))
}

/** Para congelar la salida basta el clip entrante y sus dos predecesores. */
export function recorteSalida(tl: Timeline, indice: number): Timeline {
  return { version: 1, clips: tl.clips.slice(Math.max(0, indice - 2), indice + 1), textos: [], multicam: tl.multicam }
}

/** Una clave válida (para no leer ni escribir fuera de la carpeta del caché). */
export const esClaveVista = (c: string): boolean => /^[a-f0-9]{16}$/.test(c)
