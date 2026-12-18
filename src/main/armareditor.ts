import { avisosAdornos } from '../shared/efectosTitulo'
import { separarTitulos } from '../shared/titulos'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { aplicarOperaciones, describirTimelineParaAgente, validarOperaciones } from '../shared/chat'
import { duracionesDeMedios, duracionTimeline, frasesSubtitulos, huellaMarca, type Timeline } from '../shared/timeline'
import { type ColoresMarca, MARCA_POR_DEFECTO } from '../shared/timeline/subtitulosEstilo'
import type { MedioProyecto, Project } from '../shared/types'
import { ejecutar } from './crear'
import { exportarTimeline } from './exportar'
import { duracionMedio, probeVideo } from './ffmpeg'
import { rutaSonidoPorId } from './sonidosia'
import { renderizarSubtitulos } from './piezas'
import { PIEZAS_ENCIMA, proyectoDesdeReceta } from './recetaeditor'
import { buscarPython } from './transcribir'

/**
 * El video del agente lo dibuja el editor. El agente escribe su receta y `python kit/kit.py armar` se la pasa a Obsicut
 * (servidorgraficos.ts, POST /armar): Obsicut la convierte en el proyecto del editor (recetaeditor.ts) y la exporta con
 * su motor (exportar.ts). Así lo que revisa el agente es lo mismo que el usuario abre y exporta, y cada efecto se
 * programa una sola vez. Solo lo que el editor no sabe armar (un tramo fijo) lo sigue pintando el kit: Obsicut le pide
 * esos segundos, sin textos, y los pone como el video principal del proyecto.
 */

export interface PedidoArmar {
  /** La receta (ruta absoluta). */
  receta: string
  /** La carpeta de trabajo (la que tiene kit/): las rutas de la receta son relativas a ella. */
  trabajo: string
  /** Solo estos segundos, como fotogramas sueltos (`--prueba`), a `revision/`. */
  prueba?: number[]
}

export type ResultadoArmar =
  | {
      ok: true
      /** El MP4 (ruta absoluta), o los fotogramas de prueba. */
      salida?: string
      pruebas?: string[]
      editables: number
      fijos: number
      /** Lo que salió distinto de lo pedido (los subtítulos que no se pudieron animar). */
      avisos?: string[]
      /** Las operaciones de `editor` de la receta: cuántas se aplicaron y las que el editor no pudo. */
      editor?: { aplicadas: number; fallos: string[] }
      /** La timeline armada, en la numeración que usan las operaciones de `editor` (clips, textos, capas, sonidos). */
      inventario?: string
    }
  | { ok: false; error: string }

/** Lo que deja Obsicut junto al MP4 que armó: con él, la entrega sabe que ya es el video del editor. */
export interface MarcaArmado {
  /** El tamaño del MP4 que armó (si cambió, lo pintó otro). */
  tamano: number
  editables: number
  fijos: number
  /** Los tramos fijos que pintó el kit, sin textos (ruta absoluta). */
  piezas?: string
  /** La receta con que se armó (ruta absoluta): la de un motor 3D no es la `receta.json` del kit. */
  receta?: string
  /** Los subtítulos animados de este armado (ruta absoluta del WebM, junto al MP4) y con qué textos (`huella`). */
  subtitulos?: { ruta: string; huella: string; inicio: number; duracion: number; marca?: string }
}

/** Dónde queda la marca del armado de un MP4. */
export const rutaMarcaArmado = (mp4: string): string => join(dirname(mp4), `.${basename(mp4)}.armado.json`)

/** La marca del armado de un MP4, si es la de ese mismo archivo (si no, lo pintó el kit). */
export function marcaArmado(mp4: string): MarcaArmado | null {
  try {
    const m = JSON.parse(readFileSync(rutaMarcaArmado(mp4), 'utf8')) as MarcaArmado
    return m && m.tamano === statSync(mp4).size ? m : null
  } catch {
    return null
  }
}

const num = (x: unknown, defecto: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : defecto)
/** Un argumento para `ejecutar` (que pasa por la consola): entre comillas si lleva espacios. */
const cita = (x: string) => (/[\s"]/.test(x) ? `"${x}"` : x)

/**
 * La receta sin lo que el editor pone en sus pistas (rótulos, subtítulos, capas, sonidos, filtros, las piezas que van
 * encima): lo que queda es la imagen de debajo, para los tramos fijos. Con `sinAudio`, tampoco la voz ni la música.
 */
export function recetaSinTextos(r: Record<string, unknown>, sinAudio = false): Record<string, unknown> {
  const momentos = (Array.isArray(r.momentos) ? r.momentos : []) as Record<string, unknown>[]
  const limpia: Record<string, unknown> = { ...r }
  delete limpia.subtitulos
  delete limpia.capas
  delete limpia.sonidos
  delete limpia.filtros
  if (sinAudio) {
    delete limpia.voz
    delete limpia.musica
  }
  limpia.momentos = momentos
    // Los rótulos que van encima de otra cosa son textos del editor: fuera.
    .filter((m) => !(m.tipo === 'texto' && Number(m.oscurecer ?? 0) > 0) && !PIEZAS_ENCIMA.includes(String(m.tipo)))
    .map((m) => ({ ...m, rotulo: null }))
  return limpia
}

/** Si la receta lleva algo que el editor pone en sus pistas (si no, el video del kit ya está «limpio»). */
export function recetaConTextos(r: Record<string, unknown>): boolean {
  const momentos = (Array.isArray(r.momentos) ? r.momentos : []) as Record<string, unknown>[]
  return (
    Boolean((r.subtitulos as { frases?: unknown[] } | undefined)?.frases?.length) ||
    momentos.some((m) => m.rotulo || (m.tipo === 'texto' && Number(m.oscurecer ?? 0) > 0) || PIEZAS_ENCIMA.includes(String(m.tipo))) ||
    (Array.isArray(r.capas) && r.capas.length > 0) ||
    Boolean(r.filtros)
  )
}

/**
 * Pide al kit que pinte la receta (sin lo que va en las pistas del editor) a `salida`, solo en esos segundos (`tramos`;
 * el resto, negro) o entera. Devuelve false si no pudo.
 */
export async function pintarConKit(rutaReceta: string, trabajo: string, receta: Record<string, unknown>, salida: string, tramos?: [number, number][]): Promise<boolean> {
  const kit = join(trabajo, 'kit', 'kit.py')
  const py = await buscarPython()
  if (!py || !existsSync(kit)) return false
  // Junto a la receta original: sus rutas relativas siguen valiendo.
  const limpia = join(dirname(rutaReceta), `.receta-${basename(salida, extname(salida))}.json`)
  writeFileSync(limpia, JSON.stringify({ ...receta, salida }), 'utf8')
  const orden = [[py.cmd, ...py.args].map(cita).join(' '), cita(kit), 'armar', cita(limpia), '--pintar']
  if (tramos?.length) orden.push('--tramos', tramos.map(([a, b]) => `${a.toFixed(3)}-${b.toFixed(3)}`).join(','))
  try {
    const r = await ejecutar(orden, trabajo, 30 * 60_000)
    return r.codigo === 0 && existsSync(salida)
  } finally {
    rmSync(limpia, { force: true })
  }
}

/** Anima los subtítulos de una timeline con su pieza de estilo (piezas.ts); en las pruebas, otro que no use HyperFrames. */
export type AnimarSubtitulos = (carpetaProyecto: string, tl: Timeline, ancho: number, alto: number) => Promise<{ ruta: string; inicio: number; duracion: number; huella: string; marca?: string }>

// Con la marca del proyecto que se abrirá en el editor: si no, los colores «marca» del estilo de subtítulos salían
// blancos en el video del agente y de otro color en el editor.
const animarConPieza =
  (marca: ColoresMarca): AnimarSubtitulos =>
  (carpeta, tl, ancho, alto) =>
    renderizarSubtitulos(carpeta, tl, ancho, alto, marca)

/** El logo que puede traer la marca del armado (la de Ajustes de marca lo trae si existe el archivo). */
function logoDe(marca: ColoresMarca): string | undefined {
  const logo = (marca as ColoresMarca & { logo?: string }).logo
  return typeof logo === 'string' && logo ? logo : undefined
}

/** La receta convertida y exportada con el motor del editor (el MP4 o los fotogramas de prueba). */
export async function armarConEditor(
  pedido: PedidoArmar,
  onProgreso: (pct: number, texto?: string) => void = () => {},
  animarSubtitulos?: AnimarSubtitulos,
  /** La marca con que se abrirá el proyecto en el editor (la guardada en Ajustes, o la de siempre). */
  marca: ColoresMarca = MARCA_POR_DEFECTO
): Promise<ResultadoArmar> {
  const animar = animarSubtitulos ?? animarConPieza(marca)
  let receta: Record<string, unknown>
  try {
    receta = JSON.parse(readFileSync(pedido.receta, 'utf8').replace(/^﻿/, '')) as Record<string, unknown>
  } catch (e) {
    return { ok: false, error: `No puedo leer la receta: ${e instanceof Error ? e.message : String(e)}` }
  }
  const W = Math.round(num(receta.ancho, 1080))
  const H = Math.round(num(receta.alto, 1920))
  const fps = Math.round(num(receta.fps, 30))
  // Lo que dura, como en el kit: `duracion` o hasta donde acaba el último momento.
  const duracion = duracionDeReceta(receta)
  // El proyecto del editor de este armado, en la carpeta de trabajo (se rehace en cada armado).
  const carpeta = join(pedido.trabajo, '.editor')
  rmSync(carpeta, { recursive: true, force: true })
  mkdirSync(carpeta, { recursive: true })
  onProgreso(0.01, 'Convierto la receta en el proyecto del editor')
  const armado = await proyectoDesdeReceta(pedido.receta, pedido.trabajo, carpeta, duracion, marca)
  if (!armado) return { ok: false, error: 'La receta no trae nada que montar (ni un momento a pantalla completa).' }
  // Lo que el editor no sabe armar lo pinta el kit, sin textos (van en las pistas), solo en esos segundos.
  let principal = ''
  if (armado.tramosFijos.length) {
    onProgreso(0.03, `El kit pinta ${armado.tramosFijos.length} tramo${armado.tramosFijos.length === 1 ? '' : 's'} que el editor no sabe armar`)
    const salidaPiezas = join(dirname(pedido.receta), 'salida', `.piezas-${basename(pedido.receta, extname(pedido.receta))}.mp4`)
    mkdirSync(dirname(salidaPiezas), { recursive: true })
    if (!(await pintarConKit(pedido.receta, pedido.trabajo, recetaSinTextos(receta, true), salidaPiezas, armado.tramosFijos))) {
      return { ok: false, error: 'El kit no pudo pintar los tramos que el editor no sabe armar.' }
    }
    principal = salidaPiezas
  }
  const ahora = Date.now()
  const proyecto: Project = {
    id: 'agente',
    name: basename(pedido.receta, extname(pedido.receta)),
    source: { path: principal, name: basename(principal || pedido.receta), duration: duracion, width: W, height: H, fps },
    // Con el logo de la marca, si lo trae: los subtítulos se animan con él en su huella, y al exportar se comparan con esta
    // marca; sin el logo aquí, el video del agente descartaría el render y saldrían como texto simple.
    brand: { name: '', primary: marca.primary, secondary: marca.secondary, font: 'Inter', ...(logoDe(marca) ? { logo: logoDe(marca) } : {}) },
    createdAt: ahora,
    updatedAt: ahora,
    transcription: 'pendiente',
    medios: armado.medios
  }
  let timeline: Timeline = armado.timeline
  const avisos: string[] = []
  // Todo lo que sabe el editor: la receta puede traer `editor`, una lista de operaciones del editor (las mismas del chat y del
  // MCP: claves de posición y tamaño con curva, animaciones de texto, zoom, color, rampas, transiciones…) que se aplican
  // sobre lo armado antes de exportar. El inventario dice la numeración (clip 3, texto 2, capa 5) para escribirlas.
  const aplicado = await aplicarEditorDeReceta(receta, timeline, duracion, armado.medios ?? [], carpeta, marca)
  timeline = aplicado.timeline
  avisos.push(...avisosAdornos(timeline, new Set((armado.medios ?? []).filter(m => m.tipo === 'imagen').map(m => m.id))))
  const editor = aplicado.editor
  const nombresMedios: Record<string, string> = Object.fromEntries((armado.medios ?? []).map((m) => [m.id, m.nombre]))
  const inventario = describirTimelineParaAgente(aplicado.antesDeTitulos ?? timeline, undefined, duracion, 12_000, nombresMedios, { compacto: true, secciones: ['clips', 'textos', 'capas', 'sonido'] })
  let subtitulos: { ruta: string; huella: string; inicio: number; duracion: number; marca: string } | null = null
  // Los subtítulos con su pieza de estilo (los del Explicativo de un video 3D) se animan antes, como al exportar.
  if (timeline.subtitulosHF && frasesSubtitulos(timeline).frases.length) {
    onProgreso(0.04, 'Animo los subtítulos')
    try {
      const r = await animar(carpeta, timeline, W, H)
      const info = await probeVideo(r.ruta)
      const medio: MedioProyecto = { id: `m-subtitulos`, ruta: r.ruta, nombre: 'Subtítulos animados', tipo: 'video', duracion: info.duration || r.duracion, ancho: info.width, alto: info.height, conAudio: false }
      proyecto.medios = [...(proyecto.medios ?? []), medio]
      const deMarca = r.marca ?? huellaMarca(marca)
      timeline = { ...timeline, subtitulosHF: { ...timeline.subtitulosHF, medio: medio.id, huella: r.huella, marca: deMarca, inicio: r.inicio, duracion: r.duracion } }
      subtitulos = { ...r, marca: deMarca }
    } catch (e) {
      avisos.push(`No pude animar los subtítulos (salen como texto simple; el editor los anima al exportar): ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  const temporal = join(carpeta, 'salidas')
  if (pedido.prueba?.length) {
    // Solo unos fotogramas: un tramo cortito de cada segundo pedido, y su primer cuadro.
    const revision = join(pedido.trabajo, 'revision')
    mkdirSync(revision, { recursive: true })
    const pruebas: string[] = []
    const total = duracionTimeline(timeline)
    for (const [i, t0] of [...pedido.prueba].sort((a, b) => a - b).entries()) {
      const t = Math.min(Math.max(0, t0), Math.max(0, total - 0.15))
      onProgreso(0.05 + (0.9 * i) / pedido.prueba.length, `Fotograma del segundo ${t0}`)
      const nombre = `prueba-${t0.toFixed(2).padStart(5, '0')}`
      const r = await exportarTimeline(proyecto, timeline, carpeta, {
        formato: 'original', subtitulos: false, desde: t, hasta: t + Math.max(0.12, 3 / fps), vista: 'fotograma'
      }, () => {}, temporal)
      if (!r.ok || !r.output) return { ok: false, error: r.error ?? `No pude sacar el fotograma del segundo ${t0}.` }
      const destino = join(revision, nombre + '.jpg')
      copyFileSync(r.output, destino)
      pruebas.push(destino)
    }
    return { ok: true, pruebas, editables: armado.editables, fijos: armado.fijos, ...(avisos.length ? { avisos } : {}), ...(editor ? { editor } : {}), inventario }
  }
  const r = await exportarTimeline(proyecto, timeline, carpeta, { formato: 'original', subtitulos: false, calidad: 'alta' }, (pct, texto) => onProgreso(0.05 + pct * 0.95, texto), temporal)
  if (!r.ok || !r.output) return { ok: false, error: r.error ?? 'El editor no pudo exportar el video.' }
  // A donde dice la receta (`salida`, relativa a ella), como el kit.
  const pedida = typeof receta.salida === 'string' && receta.salida.trim() ? receta.salida : 'salida/final.mp4'
  const salida = isAbsolute(pedida) ? pedida : resolve(dirname(pedido.receta), pedida)
  if (!dentroDe(pedido.trabajo, salida)) {
    rmSync(r.output, { force: true })
    return { ok: false, error: `La salida de la receta tiene que quedar dentro de la carpeta de trabajo (${pedida}).` }
  }
  mkdirSync(dirname(salida), { recursive: true })
  try {
    renameSync(r.output, salida)
  } catch {
    copyFileSync(r.output, salida)
    rmSync(r.output, { force: true })
  }
  // Los subtítulos animados, junto al MP4: el editor los usa al abrir el proyecto sin volver a animarlos.
  let subtitulosJunto: MarcaArmado['subtitulos']
  if (subtitulos) {
    const destino = join(dirname(salida), `.${basename(salida, extname(salida))}.subtitulos${extname(subtitulos.ruta) || '.webm'}`)
    try {
      copyFileSync(subtitulos.ruta, destino)
      subtitulosJunto = { ...subtitulos, ruta: destino }
    } catch {
      // Sin la copia, el editor los vuelve a animar.
    }
  }
  const marcaArmado: MarcaArmado = {
    tamano: statSync(salida).size,
    editables: armado.editables,
    fijos: armado.fijos,
    ...(principal ? { piezas: principal } : {}),
    receta: pedido.receta,
    ...(subtitulosJunto ? { subtitulos: subtitulosJunto } : {})
  }
  writeFileSync(rutaMarcaArmado(salida), JSON.stringify(marcaArmado), 'utf8')
  try {
    if (timeline.textos.length || timeline.capas?.length) {
      const { aprenderRecursos, huellaEntrega } = await import('./recursos')
      aprenderRecursos(timeline, armado.medios ?? [], pedido.trabajo, carpeta, receta.biblioteca, await huellaEntrega(salida))
    }
  } catch (e) {
    avisos.push('Biblioteca incompleta. ' + String(e))
  }
  return { ok: true, salida, editables: armado.editables, fijos: armado.fijos, ...(avisos.length ? { avisos } : {}), ...(editor ? { editor } : {}), inventario }
}

/** Lo que dura la receta, como en el kit: `duracion` o hasta donde acaba el último momento (antes de las operaciones de `editor`). */
export function duracionDeReceta(receta: Record<string, unknown>): number {
  const momentos = (Array.isArray(receta.momentos) ? receta.momentos : []) as Record<string, unknown>[]
  return num(receta.duracion, Math.max(1, ...momentos.map((m) => num(m.hasta, 0))))
}

/**
 * Aplica la clave `editor` de la receta (si trae) sobre la timeline armada: valida, prepara los sonidos incluidos (copia su audio a
 * `media/` del proyecto, como hace el chat) y aplica en orden. La usan el armado (para exportar) y la apertura en el editor, así que
 * el proyecto editable lleva los mismos cambios que el MP4 entregado.
 */
export async function aplicarEditorDeReceta(
  receta: Record<string, unknown>,
  timeline: Timeline,
  duracion: number,
  medios: MedioProyecto[],
  carpetaProyecto: string,
  marca: ColoresMarca = MARCA_POR_DEFECTO
): Promise<{ timeline: Timeline; antesDeTitulos?: Timeline; editor?: { aplicadas: number; fallos: string[] } }> {
  // El inventario para añadir operaciones debe conservar la numeración que encontrarán al aplicarse.
  const finalizar = (tl: Timeline) => {
    const salida = separarTitulos(tl, medios, num(receta.ancho, 1080), num(receta.alto, 1920))
    return salida === tl ? { timeline: tl } : { timeline: salida, antesDeTitulos: tl }
  }
  if (!Array.isArray(receta.editor) || !receta.editor.length) return finalizar(timeline)
  const ops = validarOperaciones(receta.editor)
  const descartadas = receta.editor.length - ops.length
  for (const o of ops) {
    if (o.op !== 'anadir_sonido' || o.audio) continue
    const s = rutaSonidoPorId(o.sonido)
    if (!s) continue
    try {
      const media = join(carpetaProyecto, 'media')
      mkdirSync(media, { recursive: true })
      const nombre = `sonido-${o.sonido}-${randomUUID().slice(0, 8)}${extname(s.ruta).toLowerCase() || '.wav'}`
      copyFileSync(s.ruta, join(media, nombre))
      o.audio = { archivo: `media/${nombre}`, duracion: Math.round((await duracionMedio(join(media, nombre))) * 100) / 100 || 0.5, nombre: s.nombre }
    } catch {
      // Sin el audio, la operación falla con su aviso normal.
    }
  }
  // Las imágenes cuentan como «muy largas» (MAX_IMAGEN) y los videos con su duración real.
  const mediosDur = duracionesDeMedios(medios)
  // Una operación a la vez: «aplicadas» cuenta operaciones (una sola puede dejar varios mensajes de cambio).
  let tl = timeline
  let aplicadas = 0
  const fallos: string[] = []
  for (let i = 0; i < ops.length; ) {
    // Una racha de borrar_tramo va en una sola llamada (todas con los tiempos de la timeline de antes de la racha); el resto, de una en una.
    let j = i + 1
    if (ops[i].op === 'borrar_tramo') while (j < ops.length && ops[j].op === 'borrar_tramo') j++
    const lote = ops.slice(i, j)
    const r = aplicarOperaciones(tl, lote, { duracionFuente: duracion, medios: mediosDur, marca, vertical: num(receta.alto, 1920) > num(receta.ancho, 1080) })
    tl = r.timeline
    if (r.cambios.length) aplicadas += lote.length
    fallos.push(...r.fallos)
    i = j
  }
  return {
    ...finalizar(tl),
    editor: {
      aplicadas,
      fallos: [...(descartadas > 0 ? [`${descartadas} operación${descartadas === 1 ? '' : 'es'} de «editor» no tienen una forma válida (op o campos que no existen): revisa EDITOR.md.`] : []), ...fallos]
    }
  }
}

/** Si `ruta` queda dentro de `carpeta` (o es ella). */
function dentroDe(carpeta: string, ruta: string): boolean {
  const r = relative(resolve(carpeta), resolve(ruta))
  return !r.startsWith('..') && !isAbsolute(r)
}
