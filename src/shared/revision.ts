import type { MensajeChat } from './chat'
import type { Project } from './types'
import { cambioProtegido, tramos, type Timeline } from './timeline'

export type DecisionEntrega = { id: string; accion: 'mantener' | 'combinar' | 'reemplazar' }

// Una receta reconstruida genera nuevos ids de elemento. El orden y las referencias a
// medios sí importan. Nunca se ignoran ids anidados (por ejemplo, los de las fuentes).
function comparable(v: unknown): string | undefined {
  return JSON.stringify(Array.isArray(v) ? v.map(x => {
    if (!x || typeof x !== 'object') return x
    const { id: _, ...datos } = x
    return datos
  }) : v, (_k, x) => x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x)
}

// Agrupar dependencias: no separar el render de subtítulos de sus frases, ni las
// capas de un gráfico entre sí. Si ambos tocaron una pista prevalece la humana.
const grupos: [string, (keyof Timeline)[]][] = [
  ['montaje', ['clips', 'multicam']], ['textos y capas', ['textos', 'subtitulosHF', 'capas', 'letras']],
  ['voz', ['voces']], ['música', ['musica']], ['sonidos', ['sonidos']], ['mezclador', ['pistas']],
  ['color', ['ajustesCapa']], ['marcadores', ['marcadores']], ['portada', ['portada']]
]

export function compararEntrega(base: Timeline, actual: Timeline, nueva: Timeline) {
  const combinada = { ...actual }
  const aplicar: string[] = []
  const conservar: string[] = []
  const conflictos: string[] = []
  const tiempos = (t: Timeline) => tramos(t).map(c => Math.round(c.fin * 1000)).join(',')
  const difierenCortes = tiempos(actual) !== tiempos(nueva)
  // Si el agente acorta el montaje, normalizarlo podría recortar una frase o una
  // capa manual. Conservamos juntas las pistas sincronizadas en ambas direcciones.
  const protegerTiempos = difierenCortes && grupos.some(([, campos]) =>
    campos.some(k => comparable(actual[k]) !== comparable(base[k])))
  for (const [nombre, campos] of grupos) {
    const cambia = (a: Timeline, b: Timeline) => campos.some(k => comparable(a[k]) !== comparable(b[k]))
    if (!cambia(actual, nueva)) continue
    const agente = cambia(base, nueva)
    // Un montaje retocado cambia el tiempo de todas las pistas. No insertar audio
    // ni capas de la otra versión sobre cortes que ya no tienen los mismos tiempos.
    if (cambia(base, actual) || protegerTiempos) {
      conservar.push(nombre)
      if (agente) conflictos.push(nombre)
    } else if (agente) {
      const propuesta = { ...combinada }
      for (const k of campos) Object.assign(propuesta, { [k]: nueva[k] })
      if (cambioProtegido(actual, propuesta)) {
        conservar.push(nombre)
        conflictos.push(nombre)
      } else {
        aplicar.push(nombre)
        Object.assign(combinada, propuesta)
      }
    }
  }
  // Los filtros globales son independientes del tiempo y entre sí.
  const filtros = { ...actual.filtros }
  for (const k of new Set([...Object.keys(base.filtros ?? {}), ...Object.keys(nueva.filtros ?? {}), ...Object.keys(filtros)] as (keyof typeof filtros)[])) {
    const a = actual.filtros?.[k], b = base.filtros?.[k], n = nueva.filtros?.[k]
    if (a === n) continue
    const nombre = k === 'vineta' ? 'viñeta' : k
    if (a !== b) {
      conservar.push(nombre)
      if (b !== n) conflictos.push(nombre)
    } else {
      aplicar.push(nombre)
      if (n == null) delete filtros[k]
      else filtros[k] = n
    }
  }
  if (Object.keys(filtros).length) combinada.filtros = filtros
  else delete combinada.filtros
  return { combinada, aplicar, conservar, conflictos }
}

/** Los índices del chat sólo son válidos sobre la edición que vio al recibir el pedido. */
export function respuestaDesfasada(id: string, antes: Timeline, actual?: { proyecto?: { id: string }; timeline: Timeline } | null) {
  return !actual || actual.proyecto?.id !== id ||
    (actual.timeline !== antes && JSON.stringify(actual.timeline) !== JSON.stringify(antes))
}

export const AVISO_DESFASE = 'La edición cambió mientras trabajaba. Dejé sin aplicar las operaciones de esta respuesta para proteger tus cambios. Revisa la selección y vuelve a pedírmelas.'

/** Las pistas recuperadas vuelven a disponer de su material antes de validar o reproducir. */
export function recuperarMedios(p: Project, t: Timeline): Project {
  if (!p.mediosRetirados?.length) return p
  const fuentes = new Set([...t.clips.map(c => c.fuente), ...(t.capas ?? []).map(c => c.fuente), t.subtitulosHF?.medio])
  const restaurar = p.mediosRetirados.filter(m => fuentes.has(m.id))
  if (!restaurar.length) return p
  const presentes = new Set(p.medios?.map(m => m.id))
  return {
    ...p,
    medios: [...(p.medios ?? []), ...restaurar.filter(m => !presentes.has(m.id))],
    mediosRetirados: p.mediosRetirados.filter(m => !fuentes.has(m.id))
  }
}

/** Sólo se puede retroceder una cadena de respuestas si ninguna edición manual
 * se interpuso. Tras reabrir, una cadena que ya no puede probarse se conserva. */
export function puedeRetroceder(mensajes: MensajeChat[], dejadas: Map<string, Timeline>, actual: Timeline): boolean {
  let esperada = mensajes[0]?.antes
  if (!esperada) return false
  for (const m of mensajes) {
    if (m.rol === 'usuario' && m.antes !== esperada) return false
    if (m.rol === 'agente' && m.cambios?.some(c => !c.endsWith('(deshecho)'))) {
      esperada = dejadas.get(m.id)
      if (!esperada) return false
    }
  }
  return esperada === actual
}
