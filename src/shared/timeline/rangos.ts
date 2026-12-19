import { DURACION_MINIMA, EPSILON, pinza } from './base'
import { type CapaTL, correrEsquinas, finReal } from './capas'
import type { ClavesCapa, ClavesTexto } from './claves'
import type { Timeline } from './documento'
import { conClips, dividir } from './editar'
import { duracionTimeline, tramos } from './leer'
import { APARECER_S, conPalabraQueSuena, pasoAnimacion, porPalabras, type TextoTL, tiemposPalabras } from './textos'

/** Recortar la ventana de reproducción conserva también las voces y sonidos que cruzan sus bordes. */
export function audioEnVentana(a: number, b: number) {
  // Un audio que ya sonaba antes de la ventana sigue desde donde iba (no vuelve a empezar).
  const dentroAudio = <T extends { inicio: number; duracion: number; desde?: number }>(x: T): T | null => {
    const ini = Math.max(x.inicio, a)
    const fin = Math.min(x.inicio + x.duracion, b)
    const d = fin - ini > 0.01 ? { ...x, inicio: ini - a, duracion: fin - ini } : null
    return d && x.inicio < a ? { ...d, desde: (x.desde ?? 0) + (a - x.inicio) } : d
  }
  // Los fundidos siguen a la timeline original: el de entrada se acorta si la ventana se come su principio, y el de
  // salida solo queda si el audio acaba dentro de la ventana.
  const dentroFundidos = <T extends { inicio: number; duracion: number; desde?: number; entra?: number; sale?: number }>(x: T): T | null => {
    const d = dentroAudio(x)
    if (!d) return null
    const { entra, sale, ...resto } = d
    const entraNueva = entra !== undefined && x.inicio < a ? entra - (a - x.inicio) : entra
    const acabaDentro = x.inicio + x.duracion <= b + 1e-6
    return {
      ...resto,
      ...(entraNueva !== undefined && entraNueva > 0.005 ? { entra: entraNueva } : {}),
      ...(sale !== undefined && acabaDentro ? { sale } : {})
    } as T
  }
  return dentroFundidos
}

/** El encuadre temporal de los efectos se usa solo para previsualizar o exportar. */
export function relojDeVentana(t: TextoTL, original: TextoTL, desde: number): TextoTL {
  const porLetra = original.animacion === 'cascada' || original.animacion === 'ola' || original.animacion === 'trama'
  if (!original.confeti && !original.barrido && !porLetra) return t
  return {
    ...t, ...(porLetra ? { animacion: original.animacion, durEntrada: original.durEntrada } : {}),
    relojEfectos: {
      pasado: (original.relojEfectos?.pasado ?? 0) + Math.max(0, desde - original.inicio),
      duracion: original.relojEfectos?.duracion ?? original.duracion
    }
  }
}

/**
 * Un rótulo que empezó `corte` segundos antes (lo que queda de él al cortarle el principio): las palabras ya dichas
 * quedan dichas y una entrada que ya pasó (letra a letra, pop, subir…) no se repite. Si no, al sacar un trozo de la
 * timeline (la vista previa, un cuadro, exportar entre la entrada y la salida) volvía a escribirse desde cero.
 */
export function textoYaEmpezado(r0: TextoTL, corte: number, original: TextoTL = r0): TextoTL {
  // Sus fotogramas clave siguen donde iban (se corren lo que se le cortó).
  const r: TextoTL =
    r0.claves && corte > 0
      ? { ...r0, claves: Object.fromEntries(Object.entries(r0.claves).map(([k, v]) => [k, (v ?? []).map((cl) => ({ ...cl, f: cl.f - corte }))])) as ClavesTexto }
      : r0
  if (!r.animacion || corte <= 0) return r
  if (porPalabras(r.animacion) || conPalabraQueSuena(r.animacion)) {
    return { ...r, tiempos: tiemposPalabras(original).map((w) => Math.round((w.inicio - corte) * 1000) / 1000) }
  }
  const entra = r.animacion === 'maquina' ? pasoAnimacion(r) * r.texto.replace(/\s/g, '').length + APARECER_S : 0.35
  if (corte < entra) return r
  const { animacion: _a, ...sin } = r
  return sin
}

export function soloTramo(tl: Timeline, a: number, b: number): Timeline {
  const total = duracionTimeline(tl)
  let r = tl
  if (b < total - DURACION_MINIMA) {
    // Lo que se acorta por el final no termina ahí: su salida (si tiene) sigue donde iba (`cola`).
    const fin = new Map<string, number>([...tl.textos, ...(tl.capas ?? [])].filter((x) => x.salida).map((x) => [x.id, x.inicio + finReal(x)]))
    const conCola = <T extends { id: string; inicio: number; duracion: number; cola?: number }>(x: T): T => {
      const f = fin.get(x.id)
      return f !== undefined && f - (x.inicio + x.duracion) > EPSILON ? { ...x, cola: f - (x.inicio + x.duracion) } : x
    }
    r = extraerRango(r, b, total)
    r = { ...r, textos: r.textos.map(conCola), ...(r.capas ? { capas: r.capas.map(conCola) } : {}) }
  }
  if (a > DURACION_MINIMA) r = extraerRango(r, 0, a)
  const dentro = audioEnVentana(Math.max(0, a), Math.min(total, b))
  const originales = new Map(tl.textos.map(t => [t.id, t]))
  return {
    ...r,
    textos: r.textos.map(t => relojDeVentana(t, originales.get(t.id) ?? t, a)),
    ...(r.capas && tl.capas?.some(c => c.entrada === 'despliegue') ? {
      capas: r.capas.map(c => {
        const original = tl.capas?.find(x => x.id === c.id)
        if (original?.entrada !== 'despliegue') return c
        return { ...c, entrada: original.entrada, pasadoDespliegue: (original.pasadoDespliegue ?? 0) + Math.max(0, a - original.inicio) }
      })
    } : {}),
    ...(tl.voces?.length ? { voces: tl.voces.flatMap(x => dentro(x) ?? []) } : {}),
    ...(tl.sonidos?.length ? { sonidos: tl.sonidos.flatMap(x => dentro(x) ?? []) } : {})
  }
}

/**
 * Extraer (como la tecla ' de Premiere): quita de la timeline todo lo que hay entre `a` y `b` y cierra el hueco.
 * El video se corta en los dos puntos; los textos y capas que cruzan el tramo se acortan, los audios sueltos
 * (frases y sonidos) que lo cruzan se quitan, y todo lo que viene después se corre hacia atrás.
 */
export function extraerRango(tl: Timeline, a: number, b: number): Timeline {
  const total = duracionTimeline(tl)
  a = pinza(Math.min(a, b), 0, total)
  b = pinza(Math.max(a, b), 0, total)
  const L = b - a
  if (L < DURACION_MINIMA) return tl
  const cortada = dividir(dividir(tl, b), a)
  const dentro = new Set(
    tramos(cortada)
      .filter((t) => t.inicio >= a - EPSILON && t.fin <= b + EPSILON)
      .map((t) => t.clip.id)
  )
  if (!dentro.size || dentro.size === cortada.clips.length) return tl
  type ConTramo = { inicio: number; duracion: number }
  const correr = <T extends ConTramo>(x: T, acortable: boolean, sinCabeza?: (r: T, corte: number, original: T) => T): T | null => {
    const i = x.inicio
    const f = x.inicio + x.duracion
    if (f <= a + EPSILON) return x
    if (i >= b - EPSILON) return { ...x, inicio: i - L }
    if (!acortable) return null
    const ni = Math.min(i, a)
    const nf = f > b ? f - L : a
    if (nf - ni < DURACION_MINIMA) return null
    const r = { ...x, inicio: ni, duracion: nf - ni }
    // Empezaba dentro de lo quitado: se le fue el principio, y lo que queda sigue mostrando lo que mostraba ahí.
    return sinCabeza && i >= a - EPSILON ? sinCabeza(r, b - i, x) : r
  }
  const lista = <T extends ConTramo>(xs: T[] | undefined, acortable: boolean, sinCabeza?: (r: T, corte: number, original: T) => T): T[] =>
    (xs ?? []).map((x) => correr(x, acortable, sinCabeza)).filter((x): x is T => x !== null)
  // A una capa sin su principio: el medio se le corre (sigue en el mismo cuadro); su recorrido y sus fotogramas clave
  // siguen donde iban (el recorrido pasa a claves, que se pueden correr), y la entrada (pop, fundido, desde un lado) ya
  // pasó: no se repite.
  const capaSinCabeza = (r: CapaTL, corte: number, original: CapaTL): CapaTL => {
    const { entrada: _e, fin, ...c } = r
    const claves: ClavesCapa = { ...(c.claves ?? {}) }
    if (fin) {
      const D = original.duracion
      const desdeA = { x: c.x, y: c.y, ancho: c.ancho, giro: c.giro ?? 0 }
      for (const k of ['x', 'y', 'ancho', 'giro'] as const) {
        if (!claves[k]) claves[k] = [{ f: 0, v: desdeA[k] }, { f: D, v: fin[k] }]
      }
    }
    const corridas = Object.fromEntries(Object.entries(claves).map(([k, v]) => [k, (v ?? []).map((cl) => ({ ...cl, f: cl.f - corte }))])) as ClavesCapa
    return { ...c, desde: (c.desde ?? 0) + corte, ...(Object.keys(corridas).length ? { claves: corridas } : {}), ...(c.esquinas ? { esquinas: correrEsquinas(c.esquinas, corte) } : {}) }
  }
  // A un texto sin su principio: las palabras ya dichas quedan dichas (como al dividirlo) y una entrada que ya pasó no se
  // repite.
  const textoSinCabeza = (r: TextoTL, corte: number, original: TextoTL): TextoTL => textoYaEmpezado(r, corte, original)
  // Las marcas de dentro se van; las de después se corren. Dos que quedan en el mismo punto (la de la entrada y la de
  // la salida) se juntan en una.
  const marcadores = (tl.marcadores ?? [])
    .filter((m) => m.t <= a + EPSILON || m.t >= b - EPSILON)
    .map((m) => (m.t >= b - EPSILON ? { ...m, t: m.t - L } : m))
    .filter((m, i, todas) => !todas.slice(0, i).some((o) => Math.abs(o.t - m.t) < 1 / 60))
  const { voces: _v, capas: _c, sonidos: _s, marcadores: _m, ...resto } = cortada
  const voces = lista(cortada.voces, false)
  const capas = lista(cortada.capas, true, capaSinCabeza)
  const sonidos = lista(cortada.sonidos, false)
  // La música cortada en trozos: los trozos se corren como los clips; uno que pierde su principio sigue donde iba.
  const musica = cortada.musica?.tramos
    ? { ...cortada.musica, tramos: lista(cortada.musica.tramos, true, (r, corte) => ({ ...r, desde: (r.desde ?? 0) + corte })) }
    : cortada.musica
  return conClips(
    {
      ...resto,
      ...(musica ? { musica } : {}),
      textos: lista(cortada.textos, true, textoSinCabeza),
      ...(voces.length ? { voces } : {}),
      ...(capas.length ? { capas } : {}),
      ...(sonidos.length ? { sonidos } : {}),
      ...(marcadores.length ? { marcadores } : {})
    },
    cortada.clips.filter((c) => !dentro.has(c.id))
  )
}
