import { DURACION_MINIMA, EPSILON, largo, nuevoId, pinza, velocidadDe } from './base'
import { borrarCapa } from './capas'
import { type ClavesClip, type ClaveTL, normalizarClavesTexto } from './claves'
import type { AjustesClip, ClipTL, FuenteId, SonidoClip } from './clips'
import { normalizarAjustes, normalizarSonidos, posicionLibre } from './crear'
import type { Timeline } from './documento'
import { ajustesDe, duracionTimeline, tramos, ubicar } from './leer'
import { type MusicaTL, normalizarMusica } from './musica'
import { normalizarSonidos2, silenciarClip } from './narracion'
import { fuenteEnClip, velocidadEnFuente } from './rampas'
import { PISTAS_SONIDOS, type SonidoTL } from './sonidos'
import { CAMPOS_ESTILO_TEXTO, estiloTexto, normalizarTiempos, PISTAS_TEXTO, type TextoTL } from './textos'

// ===== Editar =====

/** Mantiene los rótulos dentro de la duración cuando la timeline se acorta. */
export function ajustarTextos(textos: TextoTL[], total: number): TextoTL[] {
  return textos
    .filter((x) => x.inicio < total - DURACION_MINIMA / 2)
    .map((x) => (x.inicio + x.duracion > total ? { ...x, duracion: Math.max(DURACION_MINIMA, total - x.inicio) } : x))
}

export function conClips(tl: Timeline, clips: ClipTL[]): Timeline {
  const total = clips.reduce((t, c) => t + largo(c), 0)
  // Las frases que quedan fuera al acortar se van, como los rótulos.
  const voces = tl.voces?.filter((v) => v.inicio < total - DURACION_MINIMA / 2)
  const capas = tl.capas
    ?.filter((c) => c.inicio < total - DURACION_MINIMA / 2)
    .map((c) => (c.inicio + c.duracion > total ? { ...c, duracion: Math.max(DURACION_MINIMA, total - c.inicio) } : c))
  const sonidos = tl.sonidos?.filter((s) => s.inicio < total - DURACION_MINIMA / 2)
  const { voces: _antes, capas: _c, sonidos: _s, ...resto } = tl
  return {
    ...resto,
    clips,
    textos: ajustarTextos(tl.textos, total),
    ...(voces?.length ? { voces } : {}),
    ...(capas?.length ? { capas } : {}),
    ...(sonidos?.length ? { sonidos } : {})
  }
}

/** Divide el clip que está bajo el segundo `t`. Devuelve la misma timeline si no cabe. */
export function dividir(tl: Timeline, t: number): Timeline {
  const u = ubicar(tl, t)
  if (!u) return tl
  if (u.tFuente - u.clip.entrada < DURACION_MINIMA || u.clip.salida - u.tFuente < DURACION_MINIMA) return tl
  // El sonido entra al principio del primer trozo y sale al final del segundo (no en el corte).
  const sinClave = (s: SonidoClip | undefined, clave: 'entra' | 'sale'): { sonido?: SonidoClip } => {
    if (!s) return {}
    const { [clave]: _fuera, ...resto } = s
    return Object.keys(resto).length ? { sonido: resto } : {}
  }
  const { sonido, ...base } = u.clip
  const izquierda: ClipTL = { ...base, ...sinClave(sonido, 'sale'), salida: u.tFuente }
  const derecha: ClipTL = { ...base, ...sinClave(sonido, 'entra'), id: nuevoId('clip'), entrada: u.tFuente }
  const clips = [...tl.clips]
  clips.splice(u.indice, 1, izquierda, derecha)
  return normalizarSonidos2({ ...tl, clips })
}

/**
 * Borra lo que queda a la izquierda (o a la derecha) del cabezal en el clip que está debajo y cierra el hueco: la Q y la
 * W de CapCut y de Premiere. Si el cabezal está pegado a un borde del clip, no hace nada.
 */
export function borrarHastaCabezal(tl: Timeline, t: number, lado: 'izquierda' | 'derecha'): Timeline {
  const u = ubicar(tl, t)
  if (!u) return tl
  const partida = dividir(tl, t)
  if (partida === tl) return tl
  const quitar = lado === 'izquierda' ? partida.clips[u.indice] : partida.clips[u.indice + 1]
  return quitar ? borrarClip(partida, quitar.id) : tl
}

/** Quita un clip y cierra el hueco. */
export function borrarClip(tl: Timeline, id: string): Timeline {
  if (!tl.clips.some((c) => c.id === id)) return tl
  return conClips(tl, tl.clips.filter((c) => c.id !== id))
}

/**
 * Mueve un borde del clip a un segundo nuevo de la fuente. El otro borde no se mueve
 * y lo que viene después se corre (ripple).
 */
export function recortarClip(
  tl: Timeline,
  id: string,
  lado: 'entrada' | 'salida',
  segundoFuente: number,
  duracionFuente: number
): Timeline {
  const clips = tl.clips.map((c) => {
    if (c.id !== id) return c
    if (lado === 'entrada') return { ...c, entrada: pinza(segundoFuente, 0, c.salida - DURACION_MINIMA) }
    return { ...c, salida: pinza(segundoFuente, c.entrada + DURACION_MINIMA, duracionFuente) }
  })
  return conClips(tl, clips)
}

/**
 * Pone los dos bordes de un clip a la vez, sin que uno limite al otro: así se lleva a otro tramo de su fuente en un
 * solo paso. El borde que falte se queda donde estaba. null si no queda un tramo válido.
 */
export function ponerTramoClip(tl: Timeline, id: string, borde: { entrada?: number; salida?: number }, duracionFuente: number): Timeline | null {
  const c = tl.clips.find((x) => x.id === id)
  if (!c) return null
  const entrada = Math.max(0, borde.entrada ?? c.entrada)
  const salida = Math.min(duracionFuente, borde.salida ?? c.salida)
  if (salida - entrada < DURACION_MINIMA - EPSILON) return null
  return conClips(tl, tl.clips.map((x) => (x.id === id ? { ...x, entrada, salida } : x)))
}

/** Corre `dt` segundos de la fuente las claves de un clip (imagen, volumen y rampa): cuando pasa a otro tramo, van con él. */
export function correrClavesClip(c: ClipTL, dt: number): ClipTL {
  if (Math.abs(dt) < EPSILON) return c
  const mover = (l: ClaveTL[]): ClaveTL[] => l.map((k) => ({ ...k, f: Math.round(Math.max(0, k.f + dt) * 1000) / 1000 }))
  return {
    ...c,
    ...(c.claves ? { claves: Object.fromEntries(Object.entries(c.claves).map(([p, l]) => [p, mover(l ?? [])])) as ClavesClip } : {}),
    ...(c.clavesVolumen ? { clavesVolumen: mover(c.clavesVolumen) } : {}),
    ...(c.rampa ? { rampa: mover(c.rampa) } : {})
  }
}

// ===== Edición fina (las herramientas de Premiere): recorte rodado, deslizar el contenido y desplazar el clip =====

/** Lo que puede durar una fuente (un video, su duración; una imagen, hasta MAX_IMAGEN). */
type DuracionDe = (fuente: FuenteId) => number

/**
 * Obsicut rodado (N en Premiere): corre el corte entre el clip `indice` y el siguiente `dt` segundos de la timeline.
 * Uno se alarga lo que el otro se acorta: la duración total y todo lo demás no se mueven.
 */
export function rodarCorte(tl: Timeline, indice: number, dt: number, duracionDe: DuracionDe): Timeline {
  const a = tl.clips[indice]
  const b = tl.clips[indice + 1]
  if (!a || !b || !Number.isFinite(dt)) return tl
  const va = velocidadEnFuente(a, a.salida)
  const vb = velocidadEnFuente(b, b.entrada)
  // Lo más que se puede correr: a no pasa del final de su fuente ni b de su principio, y ninguno baja del mínimo.
  const max = Math.min((duracionDe(a.fuente) - a.salida) / va, (b.salida - b.entrada) / vb - DURACION_MINIMA)
  const min = Math.max(-((a.salida - a.entrada) / va - DURACION_MINIMA), -b.entrada / vb)
  const d = pinza(dt, Math.min(0, min), Math.max(0, max))
  if (Math.abs(d) < EPSILON) return tl
  const clips = [...tl.clips]
  clips[indice] = { ...a, salida: a.salida + d * va }
  clips[indice + 1] = { ...b, entrada: b.entrada + d * vb }
  return { ...tl, clips }
}

/**
 * Deslizar el contenido (Y en Premiere): el clip queda en su sitio y con su duración, pero muestra otro tramo de su
 * fuente, `dt` segundos de la timeline más adelante (o atrás, negativo).
 */
export function deslizarContenido(tl: Timeline, id: string, dt: number, duracionDe: DuracionDe): Timeline {
  const c = tl.clips.find((x) => x.id === id)
  if (!c || !Number.isFinite(dt)) return tl
  const v = velocidadDe(c)
  const d = pinza(dt * v, -c.entrada, duracionDe(c.fuente) - c.salida)
  if (Math.abs(d) < EPSILON) return tl
  return { ...tl, clips: tl.clips.map((x) => (x.id === id ? { ...x, entrada: x.entrada + d, salida: x.salida + d } : x)) }
}

/**
 * Desplazar el clip (U en Premiere): el clip se corre `dt` segundos sin cambiar lo que muestra; el anterior se alarga o
 * se acorta para seguirlo y el siguiente, al revés. Necesita un clip a cada lado; la duración total no cambia.
 */
export function desplazarClip(tl: Timeline, id: string, dt: number, duracionDe: DuracionDe): Timeline {
  const i = tl.clips.findIndex((x) => x.id === id)
  if (i <= 0 || i >= tl.clips.length - 1 || !Number.isFinite(dt)) return tl
  const p = tl.clips[i - 1]
  const n = tl.clips[i + 1]
  const vp = velocidadEnFuente(p, p.salida)
  const vn = velocidadEnFuente(n, n.entrada)
  const max = Math.min((duracionDe(p.fuente) - p.salida) / vp, (n.salida - n.entrada) / vn - DURACION_MINIMA)
  const min = Math.max(-((p.salida - p.entrada) / vp - DURACION_MINIMA), -n.entrada / vn)
  const d = pinza(dt, Math.min(0, min), Math.max(0, max))
  if (Math.abs(d) < EPSILON) return tl
  const clips = [...tl.clips]
  clips[i - 1] = { ...p, salida: p.salida + d * vp }
  clips[i + 1] = { ...n, entrada: n.entrada + d * vn }
  return { ...tl, clips }
}

/** La pista de sonidos (1 a PISTAS_SONIDOS) que está libre entre `a` y `b`, o la 1 si ninguna lo está. */
export function pistaSonidoLibre(tl: Pick<Timeline, 'sonidos'>, a: number, b: number): number {
  for (let p = 1; p <= PISTAS_SONIDOS; p++) {
    const ocupada = (tl.sonidos ?? []).some((s) => (s.pista ?? 1) === p && s.inicio < b - 1e-3 && s.inicio + s.duracion > a + 1e-3)
    if (!ocupada) return p
  }
  return 1
}

/**
 * Separar el audio (desvincular, en Premiere): el clip queda mudo y su sonido pasa a ser un sonido suelto en el mismo
 * sitio (y a su volumen), que se mueve y se recorta aparte. `archivo` es el sonido ya sacado de su tramo.
 */
export function separarAudio(tl: Timeline, id: string, archivo: string, nombre: string, duracion: number): Timeline {
  const t = tramos(tl).find((x) => x.clip.id === id)
  if (!t) return tl
  const pista = pistaSonidoLibre(tl, t.inicio, t.inicio + duracion)
  const sonido: SonidoTL = {
    id: nuevoId('sonido'),
    inicio: t.inicio,
    duracion,
    largo: duracion,
    archivo,
    nombre,
    volumen: Math.min(1.5, t.clip.sonido?.volumen ?? 1),
    deClip: id,
    ...(pista > 1 ? { pista } : {})
  }
  const sonidos = normalizarSonidos([...(tl.sonidos ?? []), sonido], duracionTimeline(tl))
  return { ...silenciarClip(tl, id, true), sonidos }
}

/**
 * Sacar el sonido de un video que está en «Encima» o «Debajo» (esas capas son silenciosas): pasa a ser un sonido suelto
 * desde donde empieza la capa. `archivo` es el sonido ya sacado de su tramo; la capa no cambia.
 */
export function audioDeCapa(tl: Timeline, id: string, archivo: string, nombre: string, largo: number, periodo: number = largo): Timeline {
  const capa = tl.capas?.find((c) => c.id === id)
  if (!capa || !(largo > 0)) return tl
  // `archivo` es el sonido de TODO el medio y dura `largo` s (puede ser menos que el video: `periodo`, lo que dura el medio).
  // La capa lo ve desde `desde` y, si es más larga, vuelve al principio del medio cada `periodo`: el sonido hace lo mismo,
  // en pedazos pegados, y el tramo del video que ya no tiene audio queda en silencio.
  const per = Math.max(periodo, largo)
  const fin = capa.inicio + capa.duracion
  let sonidos = tl.sonidos ?? []
  let inicio = capa.inicio
  let desde = Math.max(0, capa.desde ?? 0) % per
  for (let i = 0; i < 500 && fin - inicio > 1e-6; i++) {
    const hastaPeriodo = per - desde
    const dur = Math.min(Math.max(0, largo - desde), fin - inicio)
    if (dur > 0) {
      const pista = pistaSonidoLibre({ ...tl, sonidos }, inicio, inicio + dur)
      const sonido: SonidoTL = {
        id: nuevoId('sonido'),
        inicio,
        duracion: dur,
        largo,
        archivo,
        nombre,
        volumen: 1,
        ...(desde > 0.001 ? { desde } : {}),
        ...(pista > 1 ? { pista } : {})
      }
      sonidos = [...sonidos, sonido]
    }
    inicio += hastaPeriodo
    desde = 0
  }
  return { ...tl, sonidos: normalizarSonidos(sonidos, duracionTimeline(tl)) }
}

/**
 * Multicámara con un solo sonido: todos los clips de las tomas quedan mudos y suena `archivo` (el sonido de una toma,
 * desde el principio de la escena) de principio a fin, como cuando en Premiere se usa el audio de una sola cámara.
 */
export function sonidoUnicoMulticam(tl: Timeline, archivo: string, nombre: string, duracion: number): Timeline {
  if (!tl.multicam) return tl
  const fuentes = new Set(tl.multicam.angulos.map((a) => a.fuente))
  const clips = tl.clips.map((c) => (fuentes.has(c.fuente) ? { ...c, mudo: true } : c))
  const pista = pistaSonidoLibre(tl, 0, duracion)
  const sonido: SonidoTL = { id: nuevoId('sonido'), inicio: 0, duracion, largo: duracion, archivo, nombre, volumen: 1, ...(pista > 1 ? { pista } : {}) }
  return { ...tl, clips, sonidos: normalizarSonidos([...(tl.sonidos ?? []), sonido], duracionTimeline(tl)) }
}

/** Dónde empieza la escena de la multicámara (en la primera toma) según el primer clip de la línea de tiempo. */
export function inicioEscenaMulticam(tl: Timeline): number | null {
  const c = tl.clips[0]
  const a = c && tl.multicam?.angulos.find((x) => x.fuente === c.fuente)
  return a ? c.entrada - a.desfase : null
}

/**
 * Sobrescribir (la tecla . de Premiere): el clip nuevo entra en el segundo `t` tapando lo que hay ahí, sin correr nada;
 * si se pasa del final, la timeline se alarga.
 */
export function sobrescribirClip(tl: Timeline, nuevo: { fuente: FuenteId; entrada: number; salida: number }, t: number): { timeline: Timeline; id: string } {
  const total = duracionTimeline(tl)
  const d = Math.max(DURACION_MINIMA, nuevo.salida - nuevo.entrada)
  if (t >= total - EPSILON || !tl.clips.length) return insertarClip(tl, nuevo)
  let base = t <= EPSILON ? tl : dividir(tl, t)
  if (t + d < total - DURACION_MINIMA) base = dividir(base, t + d)
  const lista = tramos(base)
  const quedan = lista.filter((x) => x.fin <= t + EPSILON || x.inicio >= t + d - EPSILON)
  const indice = quedan.findIndex((x) => x.inicio >= t + d - EPSILON)
  const id = nuevoId('clip')
  const clip: ClipTL = { id, fuente: nuevo.fuente, entrada: nuevo.entrada, salida: nuevo.entrada + d }
  const clips = quedan.map((x) => x.clip)
  clips.splice(indice < 0 ? clips.length : indice, 0, clip)
  return { timeline: { ...base, clips }, id }
}

/** Si esos clips de la pista de video van seguidos (para anidarlos). Devuelve sus índices en orden, o null. */
export function clipsSeguidos(tl: Timeline, ids: string[]): number[] | null {
  const indices = ids.map((id) => tl.clips.findIndex((c) => c.id === id)).filter((i) => i >= 0).sort((a, b) => a - b)
  if (indices.length < 2 || indices.length !== new Set(ids).size) return null
  return indices.every((v, k) => k === 0 || v === indices[k - 1] + 1) ? indices : null
}

/**
 * Anidar: los clips seguidos `ids` pasan a ser un solo clip de `fuente` (su render), que guarda los de dentro para
 * poder desanidarlos. Lo de las otras pistas no se mueve: dura lo mismo.
 */
export function anidarClips(tl: Timeline, ids: string[], fuente: FuenteId, duracion: number): { timeline: Timeline; id: string } {
  const indices = clipsSeguidos(tl, ids)
  if (!indices) return { timeline: tl, id: '' }
  const dentro = indices.map((i) => tl.clips[i])
  const id = nuevoId('clip')
  const nuevo: ClipTL = { id, fuente, entrada: 0, salida: Math.max(DURACION_MINIMA, duracion), anidado: dentro }
  const clips = [...tl.clips]
  clips.splice(indices[0], indices.length, nuevo)
  return { timeline: conClips(tl, clips), id }
}

/** Desanidar: el clip vuelve a ser los clips que tenía dentro (lo que se le hizo al anidado se pierde). */
export function desanidarClip(tl: Timeline, id: string): Timeline {
  const i = tl.clips.findIndex((c) => c.id === id)
  const c = tl.clips[i]
  if (!c?.anidado?.length) return tl
  const clips = [...tl.clips]
  clips.splice(i, 1, ...c.anidado.map((x) => ({ ...x, id: x.id || nuevoId('clip') })))
  return conClips(tl, clips)
}

/** Lleva un clip a otra posición de la pista principal. */
export function moverClip(tl: Timeline, id: string, destino: number): Timeline {
  const origen = tl.clips.findIndex((c) => c.id === id)
  if (origen < 0) return tl
  const clips = [...tl.clips]
  const [clip] = clips.splice(origen, 1)
  clips.splice(pinza(destino, 0, clips.length), 0, clip)
  return { ...tl, clips }
}

export function duplicarClip(tl: Timeline, id: string): Timeline {
  const indice = tl.clips.findIndex((c) => c.id === id)
  if (indice < 0) return tl
  const clips = [...tl.clips]
  clips.splice(indice + 1, 0, { ...tl.clips[indice], id: nuevoId('clip') })
  return { ...tl, clips }
}

/** Borra un tramo de la timeline (de `desde` a `hasta`) partiendo los clips que toque. */
export function borrarTramo(tl: Timeline, desde: number, hasta: number): Timeline {
  const a = Math.min(desde, hasta)
  const b = Math.max(desde, hasta)
  if (b - a < DURACION_MINIMA / 2) return tl
  const clips: ClipTL[] = []
  for (const tr of tramos(tl)) {
    if (tr.fin <= a || tr.inicio >= b) {
      clips.push(tr.clip)
      continue
    }
    const corteA = fuenteEnClip(tr.clip, Math.max(0, a - tr.inicio))
    const corteB = fuenteEnClip(tr.clip, Math.min(largo(tr.clip), b - tr.inicio))
    if (corteA - tr.clip.entrada >= DURACION_MINIMA) clips.push({ ...tr.clip, salida: corteA })
    if (tr.clip.salida - corteB >= DURACION_MINIMA) {
      clips.push({ ...tr.clip, id: corteA - tr.clip.entrada >= DURACION_MINIMA ? nuevoId('clip') : tr.clip.id, entrada: corteB })
    }
  }
  return conClips(tl, clips)
}

/** Cambia zoom o color de un clip (o de todos si `id` es null). Los valores se pinzan. */
export function ajustarClip(tl: Timeline, id: string | null, cambio: AjustesClip): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (id !== null && c.id !== id) return c
      const ajustes = normalizarAjustes({ ...ajustesDe(c), ...cambio })
      const { ajustes: _viejos, ...resto } = c
      return ajustes ? { ...resto, ajustes } : resto
    })
  }
}

export function ponerMusica(tl: Timeline, musica: MusicaTL | undefined): Timeline {
  const { musica: _vieja, ...resto } = tl
  const valida = normalizarMusica(musica)
  return valida ? { ...resto, musica: valida } : resto
}

export function cambiarMusica(tl: Timeline, cambio: Partial<Pick<MusicaTL, 'volumen' | 'ducking' | 'entra' | 'sale'>>): Timeline {
  if (!tl.musica) return tl
  return ponerMusica(tl, { ...tl.musica, ...cambio })
}

/** Lo que dura un clip de imagen al ponerlo (luego se estira como cualquier clip). */
export const DURACION_IMAGEN = 4
/** Lo más que puede durar un clip de imagen. */
export const MAX_IMAGEN = 600

/**
 * Pone un clip de `fuente` en la timeline: al final, o en el segundo `en` (si cae dentro de
 * un clip, lo divide y entra en medio). Devuelve la timeline y el id del clip nuevo.
 */
export function insertarClip(
  tl: Timeline,
  nuevo: { fuente: FuenteId; entrada: number; salida: number },
  en?: number
): { timeline: Timeline; id: string } {
  const clip: ClipTL = { id: nuevoId('clip'), fuente: nuevo.fuente, entrada: nuevo.entrada, salida: Math.max(nuevo.entrada + DURACION_MINIMA, nuevo.salida) }
  if (en === undefined || tl.clips.length === 0 || en >= duracionTimeline(tl) - EPSILON) {
    return { timeline: { ...tl, clips: [...tl.clips, clip] }, id: clip.id }
  }
  let base = en <= EPSILON ? tl : dividir(tl, en)
  // El clip nuevo entra justo después del que acaba en `en`.
  const lista = tramos(base)
  let indice = en <= EPSILON ? 0 : lista.findIndex((t) => Math.abs(t.fin - en) < 0.02) + 1
  if (indice <= 0) indice = lista.findIndex((t) => t.inicio >= en - EPSILON)
  if (indice < 0) indice = lista.length
  const clips = [...base.clips]
  clips.splice(indice, 0, clip)
  base = { ...base, clips }
  return { timeline: base, id: clip.id }
}

/**
 * El negro de relleno de la pista de video: un clip negro, como una foto, que alarga el video. Lo pone estirar una
 * capa más allá del final (como en CapCut): la foto de encima sigue y el video dura hasta donde acaba ella.
 */
export const FUENTE_NEGRO: FuenteId = 'negro'

/** El final de lo que se ve en la pista de video sin el negro de relleno del final. */
export function finSinNegro(tl: Timeline): number {
  let n = tl.clips.length
  while (n > 0 && tl.clips[n - 1].fuente === FUENTE_NEGRO) n--
  return tl.clips.slice(0, n).reduce((t, c) => t + largo(c), 0)
}

/**
 * Deja el negro del final justo para que el video llegue hasta `fin`, y hasta donde acaba lo demás de encima (capas y
 * textos, menos la capa `sin`, que es la que se está moviendo). Si todo cabe en el video, el negro sobra y se quita.
 * Solo toca el negro de relleno del final, nunca los clips de verdad.
 */
export function conNegroHasta(tl: Timeline, fin: number, sin?: string): Timeline {
  let n = tl.clips.length
  while (n > 0 && tl.clips[n - 1].fuente === FUENTE_NEGRO) n--
  const quitados = tl.clips.slice(n)
  const real = tl.clips.slice(0, n)
  const hasta = real.reduce((t, c) => t + largo(c), 0)
  if (!real.length) return tl
  let necesario = fin
  for (const c of tl.capas ?? []) if (c.id !== sin) necesario = Math.max(necesario, c.inicio + c.duracion)
  for (const x of tl.textos) necesario = Math.max(necesario, x.inicio + x.duracion)
  // Un audio que empieza en el negro no se queda fuera.
  for (const a of [...(tl.voces ?? []), ...(tl.sonidos ?? [])]) necesario = Math.max(necesario, a.inicio + DURACION_MINIMA)
  const falta = Math.round(Math.min(MAX_IMAGEN, necesario - hasta) * 1000) / 1000
  const clips =
    falta >= DURACION_MINIMA
      ? [...real, { ...(quitados[0] ?? {}), id: quitados[0]?.id ?? nuevoId('clip'), fuente: FUENTE_NEGRO, entrada: 0, salida: falta }]
      : real
  if (clips.length === tl.clips.length && clips.every((c, i) => c === tl.clips[i] || (c.id === tl.clips[i].id && Math.abs(largo(c) - largo(tl.clips[i])) < 1e-4))) return tl
  return conClips(tl, clips)
}

/** Lo que puede durar cada medio del proyecto (para validar y recortar sus clips). */
export function duracionesDeMedios(medios?: { id: string; tipo: 'video' | 'imagen'; duracion: number }[]): Record<string, number> {
  return Object.fromEntries((medios ?? []).map((m) => [m.id, m.tipo === 'imagen' ? MAX_IMAGEN : m.duracion]))
}

/** Quita de la timeline todos los clips de una fuente (al quitar un medio del proyecto). */
export function quitarFuente(tl: Timeline, fuente: FuenteId): Timeline {
  const sin = conClips(tl, tl.clips.filter((c) => c.fuente !== fuente))
  // Sus capas encima también se van.
  return sin.capas?.some((c) => c.fuente === fuente) ? sin.capas.filter((c) => c.fuente === fuente).reduce((t, c) => borrarCapa(t, c.id), sin) : sin
}

export function anadirTexto(tl: Timeline, inicio: number, texto = 'Texto'): { timeline: Timeline; id: string } {
  const total = duracionTimeline(tl)
  const id = nuevoId('texto')
  if (total < DURACION_MINIMA) return { timeline: tl, id }
  const desde = pinza(inicio, 0, Math.max(0, total - DURACION_MINIMA))
  const nuevo: TextoTL = {
    id,
    inicio: desde,
    duracion: Math.min(3, total - desde),
    texto,
    posicion: 'abajo'
  }
  return { timeline: { ...tl, textos: [...tl.textos, nuevo] }, id }
}

/** Cambia un rótulo; posición y duración siempre quedan dentro de la timeline. */
export function cambiarTexto(tl: Timeline, id: string, cambio: Partial<Omit<TextoTL, 'id'>>): Timeline {
  const total = duracionTimeline(tl)
  return {
    ...tl,
    textos: tl.textos.map((x) => {
      if (x.id !== id) return x
      const junto: Partial<TextoTL> = { ...x, ...cambio }
      for (const k of [...CAMPOS_ESTILO_TEXTO, 'x', 'y', 'tiempos'] as const) delete junto[k]
      const base = junto as TextoTL
      // Elegir arriba, centro o abajo suelta la posición libre; mover el rótulo la fija.
      const libre = cambio.posicion !== undefined && cambio.x === undefined ? {} : posicionLibre({ ...x, ...cambio })
      const nuevo: TextoTL = { ...base, ...estiloTexto({ ...x, ...cambio }), ...libre }
      nuevo.inicio = pinza(nuevo.inicio, 0, Math.max(0, total - DURACION_MINIMA))
      nuevo.duracion = pinza(nuevo.duracion, DURACION_MINIMA, Math.max(DURACION_MINIMA, total - nuevo.inicio))
      // Los tiempos de cada palabra siguen si el texto tiene las mismas palabras (se corrige una letra, no se reescribe).
      const tiempos = normalizarTiempos(cambio.tiempos ?? x.tiempos, nuevo.texto, nuevo.duracion)
      if (tiempos) nuevo.tiempos = tiempos
      if (!nuevo.subtitulo) delete nuevo.subtitulo
      if (!nuevo.detras) delete nuevo.detras
      if (!nuevo.oculto) delete nuevo.oculto
      // Sus fotogramas clave, dentro de lo que dura (si cambió).
      const claves = normalizarClavesTexto(nuevo.claves, nuevo.duracion)
      if (claves) nuevo.claves = claves
      else delete nuevo.claves
      if (!nuevo.bloqueado) delete nuevo.bloqueado
      if (typeof nuevo.pista === 'number' && Math.round(nuevo.pista) >= 2) nuevo.pista = Math.min(PISTAS_TEXTO, Math.round(nuevo.pista))
      else delete nuevo.pista
      // El giro y la alineación van sobre su punto de anclaje: sin posición libre no hay.
      if (typeof nuevo.x !== 'number') {
        delete nuevo.giro
        delete nuevo.alineacion
      }
      return nuevo
    })
  }
}

export function borrarTexto(tl: Timeline, id: string): Timeline {
  return { ...tl, textos: tl.textos.filter((x) => x.id !== id) }
}
