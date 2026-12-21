import { normalizarGrafico } from '../grafico'
import { DURACION_MINIMA, EPSILON, largo, LIMITES_VELOCIDAD, nuevoId, pinza } from './base'
import { ANIMAR_CAPA, type CapaTL, normalizarBucleCapa, DURACIONES_ANIMACION, ENTRADAS_CAPA, MODOS_FUSION, normalizarAncla, normalizarMarco, normalizarRecorte, normalizarSigue, normalizarEsquinas, PISTAS_ENCIMA, SALIDAS_CAPA } from './capas'
import { normalizarClaves, normalizarClavesCapa, normalizarClavesTexto } from './claves'
import { type AjustesClip, type ClipTL, FUENTE_PRINCIPAL, LIMITES_AJUSTES, MAX_FUNDIDO, normalizarZonas, TRANSICIONES } from './clips'
import { normalizarCurvas, normalizarLut } from './color'
import { normalizarCroma } from './croma'
import { FILTROS, type FiltrosTL, normalizarAjustesCapa, normalizarMarcadores, normalizarMulticam, normalizarPortada, type SubtitulosHF, type Timeline } from './documento'
import { FUENTE_NEGRO, MAX_IMAGEN } from './editar'
import { duracionTimeline, tramos, ubicar } from './leer'
import { normalizarMusica } from './musica'
import { normalizarClavesVolumen, normalizarSonidoClip, type VozTL } from './narracion'
import { normalizarPistas } from './pistas'
import { normalizarRampa } from './rampas'
import { PISTAS_SONIDOS, type SonidoTL, VOLUMEN_SONIDO } from './sonidos'
import { estiloTexto, normalizarLetras, normalizarTiempos, PISTAS_TEXTO, type TextoTL } from './textos'

// ===== Crear =====

export function timelineVacia(): Timeline {
  return { version: 1, clips: [], textos: [] }
}

/** El punto de partida al abrir un video: todo el material en un solo clip. */
export function timelineInicial(duracionFuente: number): Timeline {
  if (!(duracionFuente > DURACION_MINIMA)) return timelineVacia()
  return {
    version: 1,
    clips: [{ id: nuevoId('clip'), fuente: FUENTE_PRINCIPAL, entrada: 0, salida: duracionFuente }],
    textos: []
  }
}

/** Una lista de cortes del material en clips (el chat la usa al pedir «deja solo estos tramos»). */
export function timelineDesdeCortes(cortes: { start: number; end: number }[], titulo?: string): Timeline {
  const clips = cortes
    .filter((c) => c.end - c.start >= DURACION_MINIMA)
    .map((c) => ({ id: nuevoId('clip'), fuente: FUENTE_PRINCIPAL, entrada: c.start, salida: c.end }))
  const tl: Timeline = { version: 1, clips, textos: [] }
  if (titulo && clips.length > 0) {
    tl.textos.push({
      id: nuevoId('texto'),
      inicio: 0,
      duracion: Math.min(3, duracionTimeline(tl)),
      texto: titulo,
      posicion: 'arriba'
    })
  }
  return tl
}

/**
 * Valida una timeline que viene del disco o de un agente: tiempos dentro del material,
 * ids presentes, textos dentro de la duración. Lo inválido se descarta, no se adivina.
 */
export function normalizarTimeline(entrada: unknown, duracionFuente: number, otras: Record<string, number> = {}): Timeline {
  const crudo = (entrada ?? {}) as Partial<Timeline>
  const clips: ClipTL[] = []
  for (const c of Array.isArray(crudo.clips) ? crudo.clips : []) {
    if (!c || typeof c.entrada !== 'number' || typeof c.salida !== 'number') continue
    const fuente = typeof c.fuente === 'string' && c.fuente ? c.fuente : FUENTE_PRINCIPAL
    // Un clip de un medio que ya no está en el proyecto se descarta.
    const limite = fuente === FUENTE_PRINCIPAL ? duracionFuente : fuente === FUENTE_NEGRO ? MAX_IMAGEN : otras[fuente]
    if (limite === undefined) continue
    const e = pinza(c.entrada, 0, limite)
    const s = pinza(c.salida, 0, limite)
    if (s - e < DURACION_MINIMA) continue
    const ajustes = normalizarAjustes(c.ajustes)
    clips.push({
      id: typeof c.id === 'string' && c.id ? c.id : nuevoId('clip'),
      fuente,
      entrada: e,
      salida: s,
      ...(ajustes ? { ajustes } : {}),
      ...(c.mudo === true ? { mudo: true } : {}),
      ...(c.llenar === true ? { llenar: true } : {}),
      ...(normalizarSonidoClip(c.sonido, (s - e) / (typeof c.velocidad === 'number' && c.velocidad > 0 ? c.velocidad : 1)) ? { sonido: normalizarSonidoClip(c.sonido, (s - e) / (typeof c.velocidad === 'number' && c.velocidad > 0 ? c.velocidad : 1)) } : {}),
      ...(normalizarClaves(c.claves) ? { claves: normalizarClaves(c.claves) } : {}),
      ...(normalizarCurvas(c.curvas) ? { curvas: normalizarCurvas(c.curvas) } : {}),
      ...(normalizarLut(c.lut) ? { lut: normalizarLut(c.lut) } : {}),
      ...(c.filtros && typeof c.filtros === 'object' ? { filtros: normalizarFiltros(c.filtros) ?? {} } : {}),
      ...(normalizarClavesVolumen(c.clavesVolumen) ? { clavesVolumen: normalizarClavesVolumen(c.clavesVolumen) } : {}),
      ...(normalizarRampa(c.rampa) ? { rampa: normalizarRampa(c.rampa) } : {}),
      // Los clips de dentro de un anidado se guardan tal cual (se validan al desanidar).
      ...(Array.isArray(c.anidado) && c.anidado.length ? { anidado: c.anidado.filter((x) => x && typeof x.entrada === 'number' && typeof x.salida === 'number').slice(0, 200) } : {}),
      ...(normalizarZonas(c.zonas) ? { zonas: normalizarZonas(c.zonas) } : {}),
      ...(typeof c.velocidad === 'number' && Number.isFinite(c.velocidad) && Math.abs(c.velocidad - 1) >= 0.005
        ? { velocidad: Math.round(pinza(c.velocidad, LIMITES_VELOCIDAD[0], LIMITES_VELOCIDAD[1]) * 100) / 100 }
        : {}),
      ...(typeof c.fundido === 'number' && c.fundido >= 0.05 ? { fundido: Math.round(pinza(c.fundido, 0.1, Math.min(MAX_FUNDIDO, (s - e) / 2)) * 100) / 100 } : {}),
      ...(typeof c.fundido === 'number' && c.fundido >= 0.05 && c.transicion && c.transicion !== 'fundido' && TRANSICIONES.some((x) => x.id === c.transicion)
        ? { transicion: c.transicion }
        : {})
    })
  }
  const total = clips.reduce((t, c) => t + largo(c), 0)
  const textos: TextoTL[] = []
  for (const t of Array.isArray(crudo.textos) ? crudo.textos : []) {
    if (!t || typeof t.inicio !== 'number' || typeof t.duracion !== 'number') continue
    const inicio = pinza(t.inicio, 0, Math.max(0, total - DURACION_MINIMA))
    const duracion = pinza(t.duracion, DURACION_MINIMA, Math.max(DURACION_MINIMA, total - inicio))
    textos.push({
      id: typeof t.id === 'string' && t.id ? t.id : nuevoId('texto'),
      inicio,
      duracion,
      texto: typeof t.texto === 'string' ? t.texto : '',
      posicion: t.posicion === 'arriba' || t.posicion === 'centro' ? t.posicion : 'abajo',
      ...(t.subtitulo === true ? { subtitulo: true } : {}),
      ...(t.detras === true ? { detras: true } : {}),
      ...(typeof t.colorPropio === 'string' && /^#[0-9a-f]{6}$/i.test(t.colorPropio) ? { colorPropio: t.colorPropio } : {}),
      ...(t.oculto === true ? { oculto: true } : {}),
      ...(t.bloqueado === true ? { bloqueado: true } : {}),
      ...(typeof t.pista === 'number' && Math.round(t.pista) >= 2 ? { pista: Math.min(PISTAS_TEXTO, Math.round(t.pista)) } : {}),
      ...(normalizarClavesTexto(t.claves, duracion) ? { claves: normalizarClavesTexto(t.claves, duracion) } : {}),
      ...estiloTexto(t),
      ...posicionLibre(t),
      ...(() => {
        const tiempos = normalizarTiempos(t.tiempos, typeof t.texto === 'string' ? t.texto : '', duracion)
        return tiempos ? { tiempos } : {}
      })()
    })
  }
  const musica = normalizarMusica(crudo.musica)
  const voces = normalizarVoces(crudo.voces, total)
  const capas = normalizarCapas(crudo.capas, total, { [FUENTE_PRINCIPAL]: duracionFuente, ...otras })
  const sonidos = normalizarSonidos(crudo.sonidos, total)
  const filtros = normalizarFiltros(crudo.filtros)
  return {
    version: 1,
    clips,
    textos,
    ...(musica ? { musica } : {}),
    ...(voces.length ? { voces } : {}),
    ...(capas.length ? { capas } : {}),
    ...(sonidos.length ? { sonidos } : {}),
    ...(filtros ? { filtros } : {}),
    ...(normalizarLetras(crudo.letras).length ? { letras: normalizarLetras(crudo.letras) } : {}),
    ...(normalizarPistas(crudo.pistas) ? { pistas: normalizarPistas(crudo.pistas) } : {}),
    ...(normalizarMarcadores(crudo.marcadores, total).length ? { marcadores: normalizarMarcadores(crudo.marcadores, total) } : {}),
    ...(normalizarAjustesCapa(crudo.ajustesCapa, total).length ? { ajustesCapa: normalizarAjustesCapa(crudo.ajustesCapa, total) } : {}),
    ...(normalizarMulticam(crudo.multicam, (f) => f === FUENTE_PRINCIPAL || otras[f] !== undefined)
      ? { multicam: normalizarMulticam(crudo.multicam, (f) => f === FUENTE_PRINCIPAL || otras[f] !== undefined) }
      : {}),
    ...(normalizarSubtitulosHF(crudo.subtitulosHF, otras) ? { subtitulosHF: normalizarSubtitulosHF(crudo.subtitulosHF, otras) } : {}),
    ...(normalizarPortada(crudo.portada, (f) => otras[f] !== undefined) ? { portada: normalizarPortada(crudo.portada, (f) => otras[f] !== undefined) } : {})
  }
}

function normalizarSubtitulosHF(entrada: unknown, otras: Record<string, number>): SubtitulosHF | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const x = entrada as Partial<SubtitulosHF>
  if (typeof x.pieza !== 'string' || !x.pieza) return undefined
  const valores: SubtitulosHF['valores'] = {}
  for (const [k, v] of Object.entries(x.valores && typeof x.valores === 'object' ? x.valores : {})) {
    if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) valores[k] = v
  }
  const conMedio = typeof x.medio === 'string' && otras[x.medio] !== undefined && typeof x.huella === 'string'
  return {
    pieza: x.pieza,
    valores,
    ...(conMedio
      ? {
          medio: x.medio,
          huella: x.huella,
          ...(typeof x.marca === 'string' && x.marca ? { marca: x.marca } : {}),
          inicio: typeof x.inicio === 'number' && x.inicio >= 0 ? x.inicio : 0,
          duracion: typeof x.duracion === 'number' && x.duracion > 0 ? x.duracion : otras[x.medio as string]
        }
      : {})
  }
}

/** Los filtros válidos (0 a 1); lo que está en 0 no se guarda. Sin ninguno, undefined. */
export function normalizarFiltros(entrada: unknown): FiltrosTL | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const x = entrada as Record<string, unknown>
  const out: FiltrosTL = {}
  for (const { id } of FILTROS) {
    const v = x[id]
    if (typeof v === 'number' && Number.isFinite(v) && v > 0.005) out[id] = Math.round(pinza(v, 0, 1) * 100) / 100
  }
  return Object.keys(out).length ? out : undefined
}

/** Cambia los filtros del video (un valor 0 quita ese filtro). */
export function cambiarFiltros(tl: Timeline, cambio: FiltrosTL): Timeline {
  const filtros = normalizarFiltros({ ...(tl.filtros ?? {}), ...cambio })
  const { filtros: _antes, ...resto } = tl
  return filtros ? { ...resto, filtros } : resto
}

/**
 * Cambia los filtros propios de un clip (un valor 0 quita ese filtro). Si el clip aún no tenía, parte de los de todo el
 * video. Con `null`, el clip vuelve a usar los de todo el video.
 */
export function cambiarFiltrosClip(tl: Timeline, clipId: string, cambio: FiltrosTL | null): Timeline {
  if (!tl.clips.some((c) => c.id === clipId)) return tl
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== clipId) return c
      const { filtros: antes, ...resto } = c
      return cambio === null ? resto : { ...resto, filtros: normalizarFiltros({ ...(antes ?? tl.filtros ?? {}), ...cambio }) ?? {} }
    })
  }
}

const mismosFiltros = (a: FiltrosTL, b: FiltrosTL): boolean => FILTROS.every(({ id }) => (a[id] ?? 0) === (b[id] ?? 0))
const hayFiltros = (f: FiltrosTL | undefined): f is FiltrosTL => Boolean(f && FILTROS.some(({ id }) => (f[id] ?? 0) > 0))

/**
 * Los tramos de la timeline con filtros: en cada clip, los suyos o los de todo el video; los vecinos iguales se juntan.
 * Lo mismo usan el monitor (filtrosEn) y el MP4.
 */
export function tramosFiltros(tl: Timeline): { inicio: number; fin: number; filtros: FiltrosTL }[] {
  const salida: { inicio: number; fin: number; filtros: FiltrosTL }[] = []
  for (const t of tramos(tl)) {
    const f = t.clip.filtros ?? tl.filtros
    if (!hayFiltros(f)) continue
    const ultimo = salida[salida.length - 1]
    if (ultimo && Math.abs(ultimo.fin - t.inicio) < EPSILON && mismosFiltros(ultimo.filtros, f)) ultimo.fin = t.fin
    else salida.push({ inicio: t.inicio, fin: t.fin, filtros: f })
  }
  return salida
}

/** Los filtros que se ven en el segundo `t`: los del clip que está ahí o, si no tiene, los de todo el video. */
export function filtrosEn(tl: Timeline, t: number): FiltrosTL | undefined {
  const aqui = ubicar(tl, t)
  const f = aqui ? (aqui.clip.filtros ?? tl.filtros) : tl.filtros
  return hayFiltros(f) ? f : undefined
}

/** La posición libre de un rótulo, si la tiene y es válida. */
export function posicionLibre(t: Partial<TextoTL>): Pick<TextoTL, 'x' | 'y'> {
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  return ok(t.x) && ok(t.y) ? { x: Math.round(pinza(t.x, 0, 1) * 1000) / 1000, y: Math.round(pinza(t.y, 0, 1) * 1000) / 1000 } : {}
}

/** Las capas válidas: de un medio que existe, dentro de la timeline y del cuadro. */
export function normalizarCapas(entrada: unknown, total: number, medios: Record<string, number>): CapaTL[] {
  const capas: CapaTL[] = []
  for (const c of Array.isArray(entrada) ? (entrada as Partial<CapaTL>[]) : []) {
    if (!c || typeof c.inicio !== 'number' || typeof c.duracion !== 'number' || typeof c.fuente !== 'string') continue
    if (medios[c.fuente] === undefined || c.inicio >= total - DURACION_MINIMA / 2) continue
    const inicio = pinza(c.inicio, 0, Math.max(0, total - DURACION_MINIMA))
    const num = (v: unknown, def: number) => (typeof v === 'number' && Number.isFinite(v) ? v : def)
    capas.push({
      id: typeof c.id === 'string' && c.id ? c.id : nuevoId('capa'),
      fuente: c.fuente,
      inicio,
      duracion: pinza(c.duracion, DURACION_MINIMA, Math.max(DURACION_MINIMA, total - inicio)),
      x: Math.round(pinza(num(c.x, 0.5), 0, 1) * 1000) / 1000,
      y: Math.round(pinza(num(c.y, 0.5), 0, 1) * 1000) / 1000,
      ancho: Math.round(pinza(num(c.ancho, 0.3), 0.005, 2) * 1000) / 1000,
      ...(c.entrada && ENTRADAS_CAPA.includes(c.entrada) ? { entrada: c.entrada } : {}),
      ...(c.salida && SALIDAS_CAPA.includes(c.salida) ? { salida: c.salida } : {}),
      ...(c.entrada && typeof c.durEntrada === 'number' && Number.isFinite(c.durEntrada) ? { durEntrada: Math.round(pinza(c.durEntrada, DURACIONES_ANIMACION[0], DURACIONES_ANIMACION[1]) * 100) / 100 } : {}),
      ...(c.salida && typeof c.durSalida === 'number' && Number.isFinite(c.durSalida) ? { durSalida: Math.round(pinza(c.durSalida, DURACIONES_ANIMACION[0], DURACIONES_ANIMACION[1]) * 100) / 100 } : {}),
      // Pista 1 no se guarda; 2 en adelante, encima del video; 0 y negativas, «Debajo» (por detrás del video principal).
      ...(typeof c.pista === 'number' && Number.isFinite(c.pista) && Math.round(c.pista) !== 1 ? { pista: pinza(Math.round(c.pista), -(PISTAS_ENCIMA - 1), PISTAS_ENCIMA) } : {}),
      ...(typeof c.desde === 'number' && c.desde > 0 ? { desde: Math.min(c.desde, Math.max(0, medios[c.fuente] - DURACION_MINIMA)) } : {}),
      ...(Math.abs(num(c.giro, 0)) > 0.05 ? { giro: Math.round(pinza(num(c.giro, 0), -720, 720) * 10) / 10 } : {}),
      ...(c.fin && typeof c.fin === 'object'
        ? {
            fin: {
              // Fuera del cuadro se puede (entrar o salir volando), hasta media pantalla.
              x: Math.round(pinza(num(c.fin.x, num(c.x, 0.5)), -0.5, 1.5) * 1000) / 1000,
              y: Math.round(pinza(num(c.fin.y, num(c.y, 0.5)), -0.5, 1.5) * 1000) / 1000,
              ancho: Math.round(pinza(num(c.fin.ancho, num(c.ancho, 0.3)), 0.005, 2) * 1000) / 1000,
              giro: Math.round(pinza(num(c.fin.giro, num(c.giro, 0)), -720, 720) * 10) / 10
            }
          }
        : {}),
      ...(c.animada && medios[c.animada.base] !== undefined && ANIMAR_CAPA.some((a) => a.id === c.animada!.tipo)
        ? {
            animada: {
              tipo: c.animada.tipo,
              base: c.animada.base,
              ...(typeof c.animada.escala === 'number' && c.animada.escala >= 1 && c.animada.escala <= 4 ? { escala: c.animada.escala } : {})
            }
          }
        : {}),
      ...(normalizarBucleCapa(c.bucle) ? { bucle: normalizarBucleCapa(c.bucle) } : {}),
      ...(c.pieza && typeof c.pieza.id === 'string' && /^[\w-]{1,60}$/.test(c.pieza.id) && c.pieza.valores && typeof c.pieza.valores === 'object'
        ? {
            pieza: {
              id: c.pieza.id,
              valores: Object.fromEntries(
                Object.entries(c.pieza.valores)
                  .filter(([k, v]) => /^[\w-]{1,40}$/.test(k) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'))
                  .map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 500) : v])
              )
            }
          }
        : {}),
      ...(normalizarGrafico(c.grafico) ? { grafico: normalizarGrafico(c.grafico)! } : {}),
      ...(c.persona && typeof c.persona.clip === 'string' && c.persona.clip ? { persona: { clip: c.persona.clip.slice(0, 80) } } : {}),
      ...(c.borrado && typeof c.borrado.clip === 'string' && c.borrado.clip ? { borrado: { clip: c.borrado.clip.slice(0, 80) } } : {}),
      ...(c.cielo && typeof c.cielo.clip === 'string' && c.cielo.clip ? { cielo: { clip: c.cielo.clip.slice(0, 80) } } : {}),
      ...(c.roto && typeof c.roto.clip === 'string' && c.roto.clip ? { roto: { clip: c.roto.clip.slice(0, 80), ...(typeof c.roto.clave === 'string' && c.roto.clave ? { clave: c.roto.clave.slice(0, 40) } : {}) } } : {}),
      ...(typeof c.profundidad === 'number' && Number.isFinite(c.profundidad) ? { profundidad: Math.round(pinza(c.profundidad, 0, 1) * 100) / 100 } : {}),
      ...(num(c.desenfoque, 0) > 0.005 ? { desenfoque: Math.round(pinza(num(c.desenfoque, 0), 0, 1) * 100) / 100 } : {}),
      ...(normalizarCroma(c.croma) ? { croma: normalizarCroma(c.croma) } : {}),
      ...(c.fusion && MODOS_FUSION.some((m) => m.id === c.fusion) ? { fusion: c.fusion } : {}),
      ...(normalizarSigue(c.sigue) ? { sigue: normalizarSigue(c.sigue) } : {}),
      ...(normalizarEsquinas(c.esquinas) ? { esquinas: normalizarEsquinas(c.esquinas) } : {}),
      ...(normalizarRecorte(c.recorte) ? { recorte: normalizarRecorte(c.recorte) } : {}),
      ...(normalizarAncla(c.ancla) ? { ancla: normalizarAncla(c.ancla) } : {}),
      ...(c.voltearH === true ? { voltearH: true } : {}),
      ...(c.voltearV === true ? { voltearV: true } : {}),
      ...(typeof c.orden === 'number' && Number.isFinite(c.orden) && Math.round(c.orden) !== 0 ? { orden: Math.max(-999, Math.min(999, Math.round(c.orden))) } : {}),
      ...(c.oculto === true ? { oculto: true } : {}),
      ...(c.bloqueado === true ? { bloqueado: true } : {}),
      ...normalizarMarco(c),
      ...(normalizarClavesCapa(c.claves, pinza(c.duracion, DURACION_MINIMA, Math.max(DURACION_MINIMA, total - inicio)))
        ? { claves: normalizarClavesCapa(c.claves, pinza(c.duracion, DURACION_MINIMA, Math.max(DURACION_MINIMA, total - inicio))) }
        : {})
    })
  }
  return capas.sort((a, b) => a.inicio - b.inicio)
}

/** Los sonidos válidos: con su audio dentro de `media/` y que empiecen dentro de la timeline. */
export function normalizarSonidos(entrada: unknown, total: number): SonidoTL[] {
  const sonidos: SonidoTL[] = []
  for (const s of Array.isArray(entrada) ? (entrada as Partial<SonidoTL>[]) : []) {
    if (!s || typeof s.inicio !== 'number' || typeof s.duracion !== 'number' || typeof s.archivo !== 'string') continue
    if (!/^media\/[\w.-]+$/.test(s.archivo) || s.archivo.includes('..')) continue
    if (!(s.duracion > 0) || s.inicio >= total - DURACION_MINIMA / 2) continue
    sonidos.push({
      id: typeof s.id === 'string' && s.id ? s.id : nuevoId('sonido'),
      inicio: Math.max(0, s.inicio),
      duracion: s.duracion,
      archivo: s.archivo,
      nombre: typeof s.nombre === 'string' && s.nombre ? s.nombre.slice(0, 60) : 'Sonido',
      ...(typeof s.pista === 'number' && Math.round(s.pista) >= 2 ? { pista: Math.min(PISTAS_SONIDOS, Math.round(s.pista)) } : {}),
      ...(typeof s.desde === 'number' && s.desde > 0.001 ? { desde: Math.round(s.desde * 1000) / 1000 } : {}),
      ...(typeof s.largo === 'number' && s.largo > 0 ? { largo: Math.round(s.largo * 1000) / 1000 } : {}),
      ...(typeof s.deClip === 'string' && s.deClip ? { deClip: s.deClip } : {}),
      ...(typeof s.entra === 'number' && s.entra > 0.005 ? { entra: Math.round(pinza(s.entra, 0, Math.min(5, s.duracion)) * 100) / 100 } : {}),
      ...(typeof s.sale === 'number' && s.sale > 0.005 ? { sale: Math.round(pinza(s.sale, 0, Math.min(5, s.duracion)) * 100) / 100 } : {}),
      ...(typeof s.volumen === 'number' && Number.isFinite(s.volumen) && Math.abs(s.volumen - VOLUMEN_SONIDO) > 1e-3 ? { volumen: pinza(s.volumen, 0, 1.5) } : {})
    })
  }
  return sonidos.sort((a, b) => a.inicio - b.inicio)
}

/** Las frases de voz válidas: con su audio dentro de `media/` y que empiecen dentro de la timeline. */
export function normalizarVoces(entrada: unknown, total: number): VozTL[] {
  const voces: VozTL[] = []
  for (const v of Array.isArray(entrada) ? (entrada as Partial<VozTL>[]) : []) {
    if (!v || typeof v.inicio !== 'number' || typeof v.duracion !== 'number' || typeof v.archivo !== 'string') continue
    if (!/^media\/[\w.-]+$/.test(v.archivo) || v.archivo.includes('..')) continue
    if (!(v.duracion > 0) || v.inicio >= total - DURACION_MINIMA / 2) continue
    voces.push({
      id: typeof v.id === 'string' && v.id ? v.id : nuevoId('voz'),
      inicio: Math.max(0, v.inicio),
      duracion: v.duracion,
      archivo: v.archivo,
      texto: typeof v.texto === 'string' ? v.texto.slice(0, 600) : '',
      ...(typeof v.volumen === 'number' && Number.isFinite(v.volumen) && Math.abs(v.volumen - 1) > 1e-3 ? { volumen: pinza(v.volumen, 0, 1.5) } : {}),
      ...(typeof v.entra === 'number' && v.entra > 0.005 ? { entra: Math.round(pinza(v.entra, 0, Math.min(5, v.duracion)) * 100) / 100 } : {}),
      ...(typeof v.sale === 'number' && v.sale > 0.005 ? { sale: Math.round(pinza(v.sale, 0, Math.min(5, v.duracion)) * 100) / 100 } : {}),
      ...(typeof v.voz === 'string' && v.voz ? { voz: v.voz.slice(0, 40) } : {}),
      ...(typeof v.desde === 'number' && v.desde > 0.001 ? { desde: Math.round(v.desde * 1000) / 1000 } : {}),
      ...(typeof v.largo === 'number' && v.largo > 0 ? { largo: Math.round(v.largo * 1000) / 1000 } : {}),
      ...(typeof v.ritmo === 'number' && Number.isFinite(v.ritmo) && v.ritmo > 0 ? { ritmo: pinza(v.ritmo, 0.8, 1.4) } : {})
    })
  }
  return voces.sort((a, b) => a.inicio - b.inicio)
}

/** Pinza cada ajuste a su rango y quita los neutros; sin nada que cambiar, undefined. */
export function normalizarAjustes(entrada: unknown): AjustesClip | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const crudo = entrada as Record<string, unknown>
  const salida: AjustesClip = {}
  for (const clave of Object.keys(LIMITES_AJUSTES) as (keyof AjustesClip)[]) {
    const v = crudo[clave]
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    const [min, max, neutro] = LIMITES_AJUSTES[clave]
    const valor = Math.round(pinza(v, min, max) * 1000) / 1000
    // Un paso de posición o paneo equivale a 0,1 % del cuadro, incluso desde el centro.
    const coordenada = clave === 'posx' || clave === 'posy' || clave === 'panx' || clave === 'pany'
    if (coordenada ? valor !== neutro : Math.abs(valor - neutro) > 1e-3) salida[clave] = valor
  }
  return Object.keys(salida).length ? salida : undefined
}
