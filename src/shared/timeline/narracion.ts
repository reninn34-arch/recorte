import { DURACION_MINIMA, largo, nuevoId, pinza } from './base'
import { type ClaveTL, MAX_CLAVES, MISMA_CLAVE, moverClaveEnLista, valorClave } from './claves'
import { type ClipTL, LIMITES_SONIDO_CLIP, type SonidoClip } from './clips'
import { normalizarVoces } from './crear'
import type { Timeline } from './documento'
import { duracionTimeline } from './leer'

/**
 * Una frase de la narración: su propio audio en su segundo de la timeline. Va suelta (como
 * un rótulo): se mueve, se borra o se vuelve a generar sin tocar las demás.
 */
export interface VozTL {
  id: string
  /** Segundo de la timeline donde empieza a sonar. */
  inicio: number
  /** Lo que dura su audio. */
  duracion: number
  /** Ruta relativa dentro de la carpeta del proyecto (p. ej. `media/voz-01.wav`). */
  archivo: string
  /** Lo que dice (para verlo en la pista y poder regenerarla). */
  texto: string
  /** 0 a 1.5; sin él, 1. */
  volumen?: number
  /** La voz de Gemini con la que se generó, si se sabe. */
  voz?: string
  /** Desde qué segundo del archivo suena (al recortarle el principio o dividirla); sin él, desde 0. */
  desde?: number
  /** Lo que dura el archivo entero (hasta dónde se puede volver a alargar); sin él, desde + duracion. */
  largo?: number
  /** Segundos en que entra subiendo desde el silencio / sale bajando al silencio (0 a 5); sin ellos, de golpe. */
  entra?: number
  sale?: number
  /** La velocidad a la que va la voz de un video 3D (1,12 = un 12 % más rápida): una frase rehecha sale igual y cabe en su hueco. */
  ritmo?: number
}

// ===== La narración =====

/** Cómo tiene que quedar el audio nuevo de una frase para no descuadrar la escena: a qué velocidad y en cuánto cabe. */
export interface EncajeVoz {
  ritmo: number
  hueco: number
}

/** El encaje de una frase atada a una escena ya hecha (la que trae `ritmo`); las demás van a su aire. */
export function encajeDeVoz(tl: Timeline, id: string): EncajeVoz | undefined {
  const v = tl.voces?.find((x) => x.id === id)
  if (!v?.ritmo) return undefined
  const sigue = Math.min(duracionTimeline(tl), ...(tl.voces ?? []).filter((x) => x.id !== id && x.inicio > v.inicio + 0.01).map((x) => x.inicio))
  return { ritmo: v.ritmo, hueco: Math.max(DURACION_MINIMA, sigue - v.inicio) }
}

/** El aviso de una frase que no cupo ni un poco más rápida (o nada, si cupo). */
export function avisoVozLarga(sobra: number | undefined): string | undefined {
  return sobra && sobra > 0.05 ? `La frase nueva dura ${sobra.toFixed(1).replace('.', ',')} s más que su hueco y se monta con lo que sigue: di lo mismo con menos palabras o mueve las siguientes.` : undefined
}

/** En qué tramos suena la narración (para bajar la música y dibujar la pista). */
export function tramosDeVoces(tl: Timeline): { inicio: number; fin: number }[] {
  return (tl.voces ?? []).map((v) => ({ inicio: v.inicio, fin: v.inicio + v.duracion }))
}

/** Cambia una frase (su segundo, su volumen, su texto o su audio). Siempre empieza dentro de la timeline. */
/** Una frase sin su recorte (para cuando cambia su audio). */
export function sinRecorteVoz(v: VozTL): VozTL {
  const { desde: _d, largo: _l, ...resto } = v
  return resto
}

/** Divide una frase de la narración en el segundo `t`: quedan dos que siguen sonando igual. */
export function dividirVoz(tl: Timeline, id: string, t: number): { timeline: Timeline; id?: string } {
  const v = tl.voces?.find((x) => x.id === id)
  if (!v) return { timeline: tl }
  const primero = t - v.inicio
  if (primero < DURACION_MINIMA || v.duracion - primero < DURACION_MINIMA) return { timeline: tl }
  const largo = v.largo ?? (v.desde ?? 0) + v.duracion
  // La entrada se queda en el primer pedazo y la salida en el segundo.
  const { sale: _sale, ...sinSale } = v
  const { entra: _entra, ...sinEntra } = v
  const nuevo: VozTL = { ...sinEntra, id: nuevoId('voz'), inicio: t, duracion: v.duracion - primero, desde: (v.desde ?? 0) + primero, largo }
  const voces = normalizarVoces(
    tl.voces!.flatMap((x) => (x.id === id ? [{ ...sinSale, duracion: primero, largo }, nuevo] : [x])),
    duracionTimeline(tl)
  )
  return { timeline: { ...tl, voces }, id: nuevo.id }
}

export function cambiarVoz(tl: Timeline, id: string, cambio: Partial<Omit<VozTL, 'id'>>): Timeline {
  if (!tl.voces?.some((v) => v.id === id)) return tl
  const total = duracionTimeline(tl)
  const voces = normalizarVoces(
    tl.voces.map((v) => {
      if (v.id !== id) return v
      // Un audio nuevo (la frase rehecha) suena entero: el recorte del anterior no vale para él.
      const base = cambio.archivo && cambio.archivo !== v.archivo ? sinRecorteVoz(v) : v
      return { ...base, ...cambio, inicio: pinza(cambio.inicio ?? v.inicio, 0, Math.max(0, total - DURACION_MINIMA)) }
    }),
    total
  )
  return { ...tl, voces }
}

export function borrarVoz(tl: Timeline, id: string): Timeline {
  if (!tl.voces?.some((v) => v.id === id)) return tl
  const voces = tl.voces.filter((v) => v.id !== id)
  const { voces: _antes, ...resto } = tl
  return voces.length ? { ...resto, voces } : resto
}

/** Quita el sonido de un clip o se lo devuelve. */
export function silenciarClip(tl: Timeline, id: string, mudo: boolean): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== id) return c
      const { mudo: _antes, ...resto } = c
      return mudo ? { ...resto, mudo: true } : resto
    })
  }
}

/** Que un clip llene el cuadro (sin franjas negras, recortando lo que sobra) o quepa entero. */
export function llenarClip(tl: Timeline, id: string, llenar: boolean): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== id) return c
      const { llenar: _antes, ...resto } = c
      return llenar ? { ...resto, llenar: true } : resto
    })
  }
}

/** El sonido de un clip, con lo neutro puesto (volumen 1, sin fundidos, sin limpiar). */
export function sonidoDe(c: Pick<ClipTL, 'sonido'> | undefined): Required<SonidoClip> {
  return {
    volumen: c?.sonido?.volumen ?? 1,
    entra: c?.sonido?.entra ?? 0,
    sale: c?.sonido?.sale ?? 0,
    limpio: c?.sonido?.limpio ?? 0,
    realce: c?.sonido?.realce ?? 0,
    graves: c?.sonido?.graves ?? 0,
    medios: c?.sonido?.medios ?? 0,
    agudos: c?.sonido?.agudos ?? 0,
    comprimir: c?.sonido?.comprimir ?? 0
  }
}

/** Un compresor: umbral (dB), razón, ataque y suelta (segundos), rodilla (dB) y la ganancia de después (veces). */
export interface CompresorSonido {
  umbral: number
  razon: number
  ataque: number
  suelta: number
  rodilla: number
  maquillaje: number
}

/**
 * La cadena de sonido de un clip (mejorar voz, ecualizador de 3 bandas y compresor) con sus números: la misma en el
 * monitor (filtros del navegador) y en el MP4 (FFmpeg), con las mismas fórmulas de filtro (las del «cookbook» de RBJ).
 */
export function cadenaSonido(s: Required<SonidoClip>): {
  realce: { pasoAlto: number; compresor: CompresorSonido; presencia: number; presenciaQ: number } | null
  eq: { graves: number; fGraves: number; medios: number; fMedios: number; qMedios: number; agudos: number; fAgudos: number }
  compresor: CompresorSonido | null
} {
  return {
    realce:
      s.realce > 0.005
        ? {
            pasoAlto: Math.round(60 + 40 * s.realce),
            compresor: { umbral: -14 - 10 * s.realce, razon: 2 + 2 * s.realce, ataque: 0.008, suelta: 0.12, rodilla: 2.828, maquillaje: 1 + 1.5 * s.realce },
            presencia: 4 * s.realce,
            presenciaQ: 1.2
          }
        : null,
    eq: { graves: s.graves, fGraves: 120, medios: s.medios, fMedios: 1000, qMedios: 1, agudos: s.agudos, fAgudos: 8000 },
    compresor: s.comprimir > 0.005 ? { umbral: -10 - 20 * s.comprimir, razon: 2 + 4 * s.comprimir, ataque: 0.01, suelta: 0.15, rodilla: 2.828, maquillaje: 1 + 1.2 * s.comprimir } : null
  }
}

/** La cadena de sonido como filtros de FFmpeg (empiezan con coma), en el mismo orden que el monitor. */
export function filtrosSonido(s: Required<SonidoClip>): string {
  const p = cadenaSonido(s)
  const comp = (c: CompresorSonido) =>
    `acompressor=threshold=${c.umbral.toFixed(1)}dB:ratio=${c.razon.toFixed(2)}:attack=${Math.round(c.ataque * 1000)}:release=${Math.round(c.suelta * 1000)}:knee=${c.rodilla.toFixed(3)}:makeup=${c.maquillaje.toFixed(2)}`
  let f = ''
  if (p.realce) f += `,highpass=f=${p.realce.pasoAlto},${comp(p.realce.compresor)},equalizer=f=3000:t=q:w=${p.realce.presenciaQ}:g=${p.realce.presencia.toFixed(2)}`
  if (Math.abs(p.eq.graves) > 0.05) f += `,bass=g=${p.eq.graves.toFixed(1)}:f=${p.eq.fGraves}:t=s:w=0.5`
  if (Math.abs(p.eq.medios) > 0.05) f += `,equalizer=f=${p.eq.fMedios}:t=q:w=${p.eq.qMedios}:g=${p.eq.medios.toFixed(1)}`
  if (Math.abs(p.eq.agudos) > 0.05) f += `,treble=g=${p.eq.agudos.toFixed(1)}:f=${p.eq.fAgudos}:t=s:w=0.5`
  if (p.compresor) f += `,${comp(p.compresor)}`
  return f
}

/** Deja el sonido de un clip dentro de sus límites; los fundidos caben en lo que dura (`largo`, en la timeline). */
export function normalizarSonidoClip(entrada: unknown, largo: number): SonidoClip | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const x = entrada as Record<string, unknown>
  const salida: SonidoClip = {}
  for (const clave of ['volumen', 'entra', 'sale', 'limpio', 'realce', 'graves', 'medios', 'agudos', 'comprimir'] as const) {
    const v = x[clave]
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    const [min, max, neutro] = LIMITES_SONIDO_CLIP[clave]
    const tope = clave === 'entra' || clave === 'sale' ? Math.min(max, Math.max(0, largo)) : max
    const valor = Math.round(pinza(v, min, tope) * 100) / 100
    if (Math.abs(valor - neutro) >= 0.005) salida[clave] = valor
  }
  // Los dos fundidos juntos no pueden durar más que el clip.
  const suma = (salida.entra ?? 0) + (salida.sale ?? 0)
  if (suma > largo && suma > 0) {
    if (salida.entra) salida.entra = Math.round(((salida.entra * largo) / suma) * 100) / 100
    if (salida.sale) salida.sale = Math.round(((salida.sale * largo) / suma) * 100) / 100
  }
  return Object.keys(salida).length ? salida : undefined
}

/** Tras partir o recortar: los fundidos de cada clip vuelven a caber en lo que dura. */
export function normalizarSonidos2(tl: Timeline): Timeline {
  if (!tl.clips.some((c) => c.sonido)) return tl
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (!c.sonido) return c
      const { sonido, ...resto } = c
      const s = normalizarSonidoClip(sonido, largo(c))
      return s ? { ...resto, sonido: s } : resto
    })
  }
}

/** Cambia el sonido de un clip (volumen, fundidos, limpieza). */
export function ajustarSonidoClip(tl: Timeline, id: string, cambio: SonidoClip): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== id) return c
      const { sonido, ...resto } = c
      const s = normalizarSonidoClip({ ...(sonido ?? {}), ...cambio }, largo(c))
      return s ? { ...resto, sonido: s } : resto
    })
  }
}

/** A qué volumen suena un clip `dt` segundos después de empezar (con sus fundidos), de 0 a 1.5. */
export function volumenClipEn(c: Pick<ClipTL, 'sonido' | 'clavesVolumen'>, dt: number, largoClip: number, fFuente?: number): number {
  const s = sonidoDe(c)
  const sube = s.entra > 0 ? pinza(dt / s.entra, 0, 1) : 1
  const baja = s.sale > 0 ? pinza((largoClip - dt) / s.sale, 0, 1) : 1
  // Con fotogramas clave, el volumen es el de este segundo de la fuente.
  const base = c.clavesVolumen?.length && fFuente !== undefined ? valorClave(c.clavesVolumen, fFuente) : s.volumen
  return base * sube * baja
}

/** Las claves de volumen válidas (0 a 1.5, una por cuadro, ordenadas). */
export function normalizarClavesVolumen(entrada: unknown): ClaveTL[] | undefined {
  if (!Array.isArray(entrada)) return undefined
  const puntos: ClaveTL[] = []
  for (const x of [...entrada].sort((a, b) => (a?.f ?? 0) - (b?.f ?? 0))) {
    if (!x || typeof x.f !== 'number' || typeof x.v !== 'number' || !Number.isFinite(x.f) || !Number.isFinite(x.v)) continue
    const punto = { f: Math.round(Math.max(0, x.f) * 1000) / 1000, v: Math.round(pinza(x.v, 0, LIMITES_SONIDO_CLIP.volumen[1]) * 1000) / 1000 }
    if (puntos.length && punto.f - puntos[puntos.length - 1].f < MISMA_CLAVE) puntos[puntos.length - 1] = punto
    else puntos.push(punto)
  }
  return puntos.length ? puntos.slice(0, MAX_CLAVES) : undefined
}

/** Pone (o cambia) una clave de volumen del clip en el segundo `f` de su fuente. */
export function ponerClaveVolumen(tl: Timeline, id: string, f: number, v: number): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== id) return c
      const lista = normalizarClavesVolumen([...(c.clavesVolumen ?? []).filter((x) => Math.abs(x.f - f) >= MISMA_CLAVE), { f, v }])
      return lista ? { ...c, clavesVolumen: lista } : c
    })
  }
}

/** Mueve en el tiempo una clave de volumen del clip. */
export function moverClaveVolumen(tl: Timeline, id: string, de: number, a: number): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== id || !c.clavesVolumen) return c
      const lista = normalizarClavesVolumen(moverClaveEnLista(c.clavesVolumen, de, pinza(a, c.entrada, c.salida)))
      return lista ? { ...c, clavesVolumen: lista } : c
    })
  }
}

/** Quita la clave de volumen del segundo `f` (y las claves, si no queda ninguna). */
export function quitarClaveVolumen(tl: Timeline, id: string, f: number): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== id || !c.clavesVolumen) return c
      const quedan = c.clavesVolumen.filter((x) => Math.abs(x.f - f) >= MISMA_CLAVE)
      const { clavesVolumen: _c, ...resto } = c
      return quedan.length ? { ...resto, clavesVolumen: quedan } : resto
    })
  }
}

/** Añade una frase de narración (su audio ya está en `media/`). Devuelve la timeline y su id. */
export function anadirVoz(tl: Timeline, frase: Omit<VozTL, 'id'>): { timeline: Timeline; id: string } {
  const id = nuevoId('voz')
  const voces = normalizarVoces([...(tl.voces ?? []), { ...frase, id }], duracionTimeline(tl))
  if (!voces.some((v) => v.id === id)) return { timeline: tl, id }
  return { timeline: { ...tl, voces }, id }
}
