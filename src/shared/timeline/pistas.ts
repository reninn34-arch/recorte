import { pinza } from './base'
import { esDebajo, sinOcultos } from './capas'
import type { Timeline } from './documento'
import { VOLUMEN_SONIDO } from './sonidos'
import { conSubtitulosAnimados } from './subtitulosAnimados'

// ===== Pistas: ocultar o silenciar, y bloquear =====

export type PistaId = 'ajuste' | 'encima' | 'video' | 'debajo' | 'texto' | 'voz' | 'sonidos' | 'musica'
export interface PistaTL {
  /** No se ve (Encima, Debajo, Texto) o no suena (Video, Voz, Sonidos, Música): ni en el monitor ni en el MP4. */
  oculta?: boolean
  /** No se puede tocar en la línea de tiempo. */
  bloqueada?: boolean
  /** El volumen de toda la pista (el fader del mezclador), 0 a 2; 1 sin cambio. Solo en las pistas de audio. */
  volumen?: number
  /**
   * Escuchar solo esta pista de audio (la «S» de los editores): las demás se callan en el editor mientras se
   * escucha. Es para revisar: el MP4 lo suena todo igual.
   */
  solo?: boolean
}

/** Hasta dónde sube el fader de una pista (200 %, +6 dB). */
export const MAX_VOLUMEN_PISTA = 2
export const PISTAS: { id: PistaId; nombre: string; audio: boolean }[] = [
  { id: 'ajuste', nombre: 'Color', audio: false },
  { id: 'encima', nombre: 'Encima', audio: false },
  { id: 'video', nombre: 'Video', audio: true },
  { id: 'debajo', nombre: 'Debajo', audio: false },
  { id: 'texto', nombre: 'Texto', audio: false },
  { id: 'voz', nombre: 'Voz', audio: true },
  { id: 'sonidos', nombre: 'Sonidos', audio: true },
  { id: 'musica', nombre: 'Música', audio: true }
]

export function normalizarPistas(entrada: unknown): Timeline['pistas'] | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const pistas: NonNullable<Timeline['pistas']> = {}
  for (const p of PISTAS) {
    const x = (entrada as Record<string, PistaTL | undefined>)[p.id]
    const volumen =
      p.audio && typeof x?.volumen === 'number' && Number.isFinite(x.volumen) ? Math.round(pinza(x.volumen, 0, MAX_VOLUMEN_PISTA) * 100) / 100 : 1
    const solo = p.audio && x?.solo === true
    if (x?.oculta === true || x?.bloqueada === true || solo || Math.abs(volumen - 1) > 1e-3)
      pistas[p.id] = {
        ...(x?.oculta === true ? { oculta: true } : {}),
        ...(x?.bloqueada === true ? { bloqueada: true } : {}),
        ...(solo ? { solo: true } : {}),
        ...(Math.abs(volumen - 1) > 1e-3 ? { volumen } : {})
      }
  }
  return Object.keys(pistas).length ? pistas : undefined
}

export function cambiarPista(tl: Timeline, id: PistaId, cambio: PistaTL): Timeline {
  const pistas = normalizarPistas({ ...(tl.pistas ?? {}), [id]: { ...(tl.pistas?.[id] ?? {}), ...cambio } })
  const { pistas: _antes, ...resto } = tl
  return pistas ? { ...resto, pistas } : resto
}

/**
 * La timeline tal como se ve y suena: sin lo de las pistas ocultas o silenciadas. Es la que usan el monitor y el
 * MP4; la que se edita conserva todo. Los clips no cambian de sitio (la pista de video solo pierde su sonido).
 */
export function timelineActiva(entrada: Timeline, opciones: { conSolo?: boolean; marca?: { primary: string; secondary: string; logo?: string } } = {}): Timeline {
  // Con la marca del proyecto, un render de subtítulos animado con otra marca no se usa (se ven las frases).
  const tl = sinOcultos(conSubtitulosAnimados(entrada, opciones.marca))
  // Con alguna pista en «solo» (solo en el editor), las demás pistas de audio se callan.
  const enSolo = opciones.conSolo && PISTAS.some((x) => x.audio && tl.pistas?.[x.id]?.solo)
  const p = enSolo
    ? (Object.fromEntries(
        PISTAS.map((x) => [x.id, x.audio && !tl.pistas?.[x.id]?.solo ? { ...(tl.pistas?.[x.id] ?? {}), oculta: true } : tl.pistas?.[x.id]])
      ) as NonNullable<Timeline['pistas']>)
    : tl.pistas
  if (!p || !PISTAS.some((x) => p[x.id]?.oculta || (p[x.id]?.volumen ?? 1) !== 1)) return tl
  const { capas, voces, sonidos, musica, ajustesCapa, ...resto } = tl
  const visibles = capas?.filter((c) => (esDebajo(c) ? !p.debajo?.oculta : !p.encima?.oculta))
  // El fader de cada pista multiplica el volumen de todo lo suyo (así el monitor y el MP4 lo oyen igual).
  const fader = (id: PistaId) => p[id]?.volumen ?? 1
  const vVideo = fader('video')
  const vVoz = fader('voz')
  const vSonidos = fader('sonidos')
  const vMusica = fader('musica')
  const clips = p.video?.oculta
    ? tl.clips.map((c) => ({ ...c, mudo: true }))
    : vVideo !== 1
      ? tl.clips.map((c) => ({
          ...c,
          sonido: { ...(c.sonido ?? {}), volumen: (c.sonido?.volumen ?? 1) * vVideo },
          ...(c.clavesVolumen ? { clavesVolumen: c.clavesVolumen.map((x) => ({ ...x, v: x.v * vVideo })) } : {})
        }))
      : tl.clips
  return {
    ...resto,
    clips,
    textos: p.texto?.oculta ? [] : tl.textos,
    ...(visibles?.length ? { capas: visibles } : {}),
    ...(ajustesCapa && !p.ajuste?.oculta ? { ajustesCapa } : {}),
    ...(voces && !p.voz?.oculta ? { voces: vVoz !== 1 ? voces.map((v) => ({ ...v, volumen: (v.volumen ?? 1) * vVoz })) : voces } : {}),
    ...(sonidos && !p.sonidos?.oculta
      ? { sonidos: vSonidos !== 1 ? sonidos.map((x) => ({ ...x, volumen: (x.volumen ?? VOLUMEN_SONIDO) * vSonidos })) : sonidos }
      : {}),
    ...(musica && !p.musica?.oculta ? { musica: vMusica !== 1 ? { ...musica, volumen: musica.volumen * vMusica } : musica } : {})
  }
}

/** Comprueba el resultado de una operación o de un lote entero, incluidos los
 * efectos indirectos de un recorte sobre otras pistas. Sólo la persona desbloquea. */
export function cambioProtegido(antes: Timeline, despues: Timeline): string | undefined {
  const igual = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)
  const contenido = (t: Timeline, pista: PistaId) => {
    switch (pista) {
      case 'video': return [t.clips, t.multicam]
      case 'texto': return [t.textos, t.subtitulosHF, t.letras]
      case 'ajuste': return t.ajustesCapa
      case 'voz': return t.voces
      case 'sonidos': return t.sonidos
      case 'musica': return t.musica
      case 'encima': case 'debajo': return (t.capas ?? []).filter(c => esDebajo(c) === (pista === 'debajo'))
    }
  }
  for (const { id, nombre } of PISTAS) {
    if (!antes.pistas?.[id]?.bloqueada) continue
    if (!igual(antes.pistas[id], despues.pistas?.[id]) || !igual(contenido(antes, id), contenido(despues, id))) {
      return `La pista «${nombre}» está bloqueada. Desbloquéala en el editor para modificarla.`
    }
  }
  function cambio<T extends { id: string; bloqueado?: boolean }>(lista: T[], nueva: T[]) {
    if (lista === nueva || !lista.some(x => x.bloqueado)) return false
    const porId = new Map(nueva.map(x => [x.id, x]))
    return lista.some(x => x.bloqueado && !igual(x, porId.get(x.id)))
  }
  if (cambio(antes.textos, despues.textos)) return 'Hay un texto bloqueado. Desbloquéalo en el editor para modificarlo.'
  if (cambio(antes.capas ?? [], despues.capas ?? [])) return 'Hay una capa bloqueada. Desbloquéala en el editor para modificarla.'
}
