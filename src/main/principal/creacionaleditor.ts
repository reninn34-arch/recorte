import { BrowserWindow, ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { Creacion } from '../../shared/creacion'
import { describirRetoques } from '../../shared/retoques'
import { frasesSubtitulos, FUENTE_PRINCIPAL, huellaMarca, huellaSubtitulos, insertarClip, subtitulosAlDia, type Timeline, timelineInicial, timelineVacia, unirTimelines } from '../../shared/timeline'
import type { MedioProyecto, Project } from '../../shared/types'
import type { ColoresMarca } from '../../shared/timeline/subtitulosEstilo'
import { guardar } from '../disco'
import { probeVideo } from '../ffmpeg'
import { aplicarEditorDeReceta, duracionDeReceta, marcaArmado } from '../armareditor'
import { proyectoDesdeReceta } from '../recetaeditor'
import { textoError } from './agentecreacion'
import { creaciones, enviarProgreso, proyectos } from './estado'
import { ingerir } from './ingesta'
import { subtitulosListos } from './piezasgraficos'
import { transcribirProyecto } from './proyectoseditor'

/**
 * Lo mismo que armó el editor para exportar: la receta como proyecto, con las operaciones de su clave `editor` ya aplicadas, para que
 * el proyecto editable lleve los mismos cambios que el MP4 entregado (y no vuelva a los valores sin ellas).
 */
async function armadoConEditor(
  rutaReceta: string,
  trabajo: string,
  carpetaProyecto: string,
  duracionMp4: number,
  rutaMp4: string,
  marca: ColoresMarca
): Promise<(NonNullable<Awaited<ReturnType<typeof proyectoDesdeReceta>>> & { aviso?: string }) | null> {
  let receta: Record<string, unknown> | null = null
  try {
    receta = JSON.parse(readFileSync(rutaReceta, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>
  } catch {
    throw new Error('Falta la receta o su JSON no es válido.')
  }
  // Con operaciones de `editor`, el MP4 puede durar distinto de la receta (una velocidad, un recorte): se arma con lo que dura la
  // receta ANTES de ellas, para que ningún momento se corte, y las operaciones se aplican después, como al exportar.
  // Solo si el MP4 salió del editor de Recorte (deja su marca): si lo pintó el kit por su cuenta, sus operaciones no se aplicaron
  // al video, y aparecerlas al abrir lo dejaría distinto de lo entregado.
  const tieneEditor = Boolean(receta && marcaArmado(rutaMp4))
  const duracion = receta && tieneEditor && Array.isArray(receta.editor) && receta.editor.length ? duracionDeReceta(receta) : duracionMp4
  const armado = await proyectoDesdeReceta(rutaReceta, trabajo, carpetaProyecto, duracion, marca)
  if (armado && receta?.mezclaEditor === 1) return { ...armado, aviso: 'La imagen está renderizada. El audio se recuperó en piezas editables. Comprueba los niveles y la bajada de música antes de exportar.' }
  if (!armado || !receta || !tieneEditor) return armado
  try {
    const r = await aplicarEditorDeReceta(receta, armado.timeline, duracion, armado.medios ?? [], carpetaProyecto, marca)
    const aviso = r.editor?.fallos.length ? 'Revisa la edición. ' + r.editor.fallos.join(' ').slice(0, 300) : undefined
    return { ...armado, timeline: r.timeline, ...(aviso ? { aviso } : {}) }
  } catch (e) {
    return { ...armado, aviso: `Recuperé las pistas de la receta, pero faltan operaciones del editor (${textoError(e).slice(0, 110)}). Revisa los cortes y efectos.` }
  }
}

/** Una creación entra al editor: su video y su receta, y cada versión nueva en el mismo proyecto. */

/**
 * La versión del agente sin subtítulos ni rótulos (`resultado.limpio`), como un medio más: los tramos
 * que la receta no separa salen de ella, así los textos solo están en su pista (editables) y no se
 * ven dos veces. Null si no hay (el editor usa el video entregado).
 */
const medioLimpio = async (c: Creacion): Promise<MedioProyecto | null> => {
  const rel = c.agente?.resultado?.limpio
  if (!rel) return null
  const ruta = join(creaciones.carpeta(c.id), rel)
  if (!existsSync(ruta)) return null
  try {
    const info = await probeVideo(ruta)
    return {
      id: `m-${randomUUID().slice(0, 8)}`,
      ruta,
      nombre: `Versión ${c.version} del agente (sin textos)`,
      tipo: 'video',
      duracion: info.duration,
      ancho: info.width,
      alto: info.height,
      conAudio: info.hasAudio
    }
  } catch {
    return null
  }
}
/**
 * Un video largo (por capítulos) como timeline: cada capítulo se abre como cualquier entrega (su receta suelta en pistas, o
 * su video como un clip) y se juntan uno tras otro, con una sola música de corrido. Null si no hay capítulos.
 */
const armarLargo = async (c: Creacion, carpetaProyecto: string, marca: ColoresMarca, soloClips = false): Promise<{ medios: MedioProyecto[]; timeline: Timeline; aviso?: string } | null> => {
  const capitulos = c.agente?.resultado?.capitulos
  if (!capitulos?.length) return null
  // La música del video es una sola, de corrido: si algún capítulo no se puede abrir con sus piezas (y quedaría con su
  // música dentro del clip), todos entran como un clip por capítulo, para que no suene dos veces.
  soloClips = soloClips || capitulos.some((cap) => !cap.receta)
  const carpeta = creaciones.carpeta(c.id)
  const medios: MedioProyecto[] = []
  const partes: Timeline[] = []
  let aviso: string | undefined
  let fijos = 0
  for (const cap of capitulos) {
    const medioDe = async (rel: string, nombre: string): Promise<MedioProyecto | null> => {
      const ruta = join(carpeta, rel)
      if (!existsSync(ruta)) return null
      const info = await probeVideo(ruta)
      return { id: `m-${randomUUID().slice(0, 8)}`, ruta, nombre, tipo: 'video', duracion: info.duration, ancho: info.width, alto: info.height, conAudio: info.hasAudio }
    }
    const video = await medioDe(cap.archivo, `Capítulo ${cap.n}`)
    // Sin el video de un capítulo, la lista queda incompleta: se abre el video entero en vez de un montaje con huecos.
    if (!video) return null
    let timeline: Timeline | null = null
    if (cap.receta && !soloClips) {
      try {
        const armado = await armadoConEditor(join(carpeta, cap.receta), join(carpeta, 'trabajo'), carpetaProyecto, video.duracion, join(carpeta, cap.archivo), marca)
        if (armado) {
          const limpio = cap.limpio ? await medioDe(cap.limpio, `Capítulo ${cap.n} (sin textos)`) : null
          aviso ??= armado.aviso
          fijos += armado.fijos
          medios.push(...armado.medios)
          if (limpio) medios.push(limpio)
          timeline = tramosDe(armado.timeline, limpio?.id ?? video.id)
        } else {
          return armarLargo(c, carpetaProyecto, marca, true)
        }
      } catch {
        // Sin receta legible, todos entran como un clip por capítulo (una sola música).
        return armarLargo(c, carpetaProyecto, marca, true)
      }
    }
    if (!timeline) timeline = insertarClip(timelineVacia(), { fuente: video.id, entrada: 0, salida: video.duracion }).timeline
    medios.push(video)
    partes.push(timeline)
  }
  if (!partes.length) return null
  return { medios, timeline: unirTimelines(partes), aviso: soloClips
    ? 'Falta una receta editable. Se abre un clip por capítulo para no duplicar el audio. Recupera las recetas y los medios para separar las pistas.'
    : aviso ?? avisoFijos(fijos) }
}
/** Los tramos fijos (los del video entregado) pasan a salir de `fuente`. */
const tramosDe = (tl: Timeline, fuente: string): Timeline => ({ ...tl, clips: tl.clips.map((x) => (x.fuente === FUENTE_PRINCIPAL ? { ...x, fuente } : x)) })
/**
 * Los subtítulos animados que trajo la entrega (los del Explicativo de un video 3D, animados al armar): si sus textos
 * son los mismos y se animaron con la marca del proyecto, entran como el render de sus subtítulos, sin volver a animarlos.
 */
const subtitulosDeEntrega = async (c: Creacion, tl: Timeline, carpetaProyecto: string, marca: { primary: string; secondary: string; logo?: string }): Promise<{ timeline: Timeline; medio: MedioProyecto } | null> => {
  const s = c.agente?.resultado?.subtitulos
  if (!s || !tl.subtitulosHF || s.huella !== huellaSubtitulos(tl)) return null
  if (s.marca && s.marca !== huellaMarca(marca)) return null
  const origen = join(creaciones.carpeta(c.id), s.archivo)
  if (!existsSync(origen)) return null
  try {
    const destino = join(carpetaProyecto, 'media', `subtitulos-v${c.version}-${s.huella.slice(0, 8)}${extname(origen) || '.webm'}`)
    mkdirSync(join(carpetaProyecto, 'media'), { recursive: true })
    copyFileSync(origen, destino)
    const info = await probeVideo(destino)
    const medio: MedioProyecto = { id: `m-${randomUUID().slice(0, 8)}`, ruta: destino, nombre: 'Subtítulos animados', tipo: 'video', duracion: info.duration || s.duracion, ancho: info.width, alto: info.height, conAudio: false }
    return { timeline: { ...tl, subtitulosHF: { ...tl.subtitulosHF, medio: medio.id, huella: s.huella, ...(s.marca ? { marca: s.marca } : {}), inicio: s.inicio, duracion: s.duracion } }, medio }
  } catch {
    return null
  }
}
/**
 * La timeline tal como la entregó el agente (junto a su video, `salidas/agente-vN.editor.json`):
 * con ella se sabe después qué retocó el usuario a mano.
 */
const rutaEntregada = (c: Creacion, salida: string) => join(creaciones.carpeta(c.id), `${salida.replace(/\.mp4$/i, '')}.editor.json`)
const guardarEntregada = (c: Creacion, tl: Timeline) => {
  if (!c.salida) return
  try {
    guardar(rutaEntregada(c, c.salida), JSON.stringify(tl))
  } catch {
    // Sin ella, el agente no se entera de los retoques (como antes), pero el editor sigue igual.
  }
}
function leerBase(c: Creacion, salida?: string): Timeline | undefined {
  if (!salida) return
  try {
    const base = JSON.parse(readFileSync(rutaEntregada(c, salida), 'utf8')) as Timeline
    if (Array.isArray(base.clips) && Array.isArray(base.textos)) return base
  } catch { /* Un proyecto antiguo puede no tener copia de la entrega. */ }
}

/** Lo que el usuario retocó a mano en el editor sobre la última versión que abrió (para el agente). */
export const retoquesDe = (c: Creacion): string[] => {
  if (!c.proyectoEditor || !c.editorSalida) return []
  const p = proyectos.abrir(c.proyectoEditor)
  const base = leerBase(c, p?.salidaAceptada ?? c.editorSalida)
  if (!p?.timeline || !base) return []
  try {
    const medios = new Map((p.medios ?? []).map((m) => [m.id, m]))
    return describirRetoques(base, p.timeline, {
      medio: (f) => {
        const m = medios.get(f)
        return m ? `${m.tipo === 'imagen' ? 'la imagen' : 'el video'} «${m.nombre}» (${m.ruta})` : 'tu video entregado'
      },
      archivo: (rel) => join(proyectos.carpeta(p.id), rel)
    })
  } catch {
    return []
  }
}
/** El proyecto del editor de una creación con video (lo crea, o mete la versión nueva en el mismo). */
export async function creacionAlEditor(id: unknown): Promise<Project> {
  if (typeof id !== 'string') throw new Error('Creación inválida.')
  const c = creaciones.get(id)
  if (!c?.salida) throw new Error('Todavía no hay un video para editar.')
  // Si ya se abrió antes, se sigue en el mismo proyecto (con sus ediciones).
  if (c.proyectoEditor && (c.editorSalida ?? c.salida) === c.salida) {
    const previo = proyectos.abrir(c.proyectoEditor)
    if (previo && (previo.timelinePendiente || !previo.salidaAceptada || previo.salidaAceptada === c.salida)) return previo
  }
  // Una versión nueva del agente entra en el MISMO proyecto: su video como un medio más y sus
  // pistas como timeline pendiente, hasta que la persona decida qué conservar.
  if (c.proyectoEditor) {
    const previo = proyectos.abrir(c.proyectoEditor)
    if (previo) {
      try {
        return await versionNuevaAlEditor(c, previo)
      } catch (e) {
        // Si la versión nueva no se pudo traer, se entra igual al proyecto de siempre (con sus ediciones): nunca
        // te deja afuera del editor. El aviso dice qué pasó.
        console.error('[editor] no pude traer la versión nueva', e)
        return { ...previo, avisoEditor: `Abrí tu proyecto de siempre: no pude traer la versión ${c.version} (${textoError(e).slice(0, 160)}).` }
      }
    }
  }
  return ingerirCreacion(c)
}
function avisoFijos(n: number): string | undefined {
  return n ? `${n === 1 ? 'Hay un tramo ya renderizado' : `Hay ${n} tramos ya renderizados`}. Sus elementos internos no se pueden editar por separado.` : undefined
}

/** La primera entrega y las revisiones usan la misma conversión y el mismo diagnóstico. */
async function prepararEntrega(c: Creacion, p: Project, duracion: number, fuente: string) {
  const carpeta = creaciones.carpeta(c.id)
  const destino = proyectos.carpeta(p.id)
  const resultado = c.modo === 'agente' ? c.agente?.resultado : undefined
  const soloClip = (motivo: string) => ({
    timeline: insertarClip(timelineVacia(), { fuente, entrada: 0, salida: duracion }).timeline,
    medios: [] as MedioProyecto[],
    aviso: `${motivo} El vídeo se abre como un solo clip. Para editar cada pista, recupera la receta y sus medios o pide otra entrega editable.`
  })
  try {
    if (resultado?.capitulos?.length) {
      const largo = await armarLargo(c, destino, p.brand)
      if (largo) return largo
      if (!resultado.receta) return soloClip('Falta el vídeo de un capítulo.')
    }
    if (!resultado?.receta) return soloClip('La entrega no incluye receta.')
    const armado = await armadoConEditor(join(carpeta, resultado.receta), join(carpeta, 'trabajo'), destino, duracion, join(carpeta, c.salida!), p.brand)
    if (!armado) return soloClip('La receta no se pudo reconstruir. Revisa los archivos de origen.')
    const limpio = await medioLimpio(c)
    const medios = [...armado.medios, ...(limpio ? [limpio] : [])]
    const timeline = tramosDe(armado.timeline, limpio?.id ?? fuente)
    const subs = await subtitulosDeEntrega(c, timeline, destino, p.brand)
    if (subs) medios.push(subs.medio)
    return { timeline: subs?.timeline ?? timeline, medios, aviso: armado.aviso ?? avisoFijos(armado.fijos) }
  } catch (e) {
    return soloClip(`No pude separar la entrega (${textoError(e).slice(0, 120)}).`)
  }
}

const unicos = (medios: MedioProyecto[]) => [...new Map(medios.map(m => [m.id, m])).values()]

async function versionNuevaAlEditor(c: Creacion, previo: Project): Promise<Project> {
  if (!c.salida) throw new Error('Todavía no hay un video para editar.')
  const ruta = join(creaciones.carpeta(c.id), c.salida)
  const info = await probeVideo(ruta)
  const medio: MedioProyecto = previo.medios?.find(m => m.ruta === ruta) ?? {
    id: `m-${randomUUID().slice(0, 8)}`, ruta, nombre: `Versión ${c.version} del agente`, tipo: 'video',
    duracion: info.duration, ancho: info.width, alto: info.height, conAudio: info.hasAudio
  }
  const entrega = await prepararEntrega(c, previo, info.duration, medio.id)
  // La edición sigue viva mientras se analizan los medios. No reescribir la copia anterior.
  const actual = proyectos.abrir(previo.id)
  const vigente = creaciones.get(c.id)
  if (!actual || !vigente || vigente.salida !== c.salida) throw new Error('El proyecto o la entrega cambió mientras se abría.')
  if (actual.entregaPendiente?.salida === c.salida) return actual
  const aceptada = actual.salidaAceptada ?? c.editorSalida
  const base = leerBase(c, aceptada)
  actual.salidaAceptada = aceptada
  actual.medios = unicos([medio, ...entrega.medios, ...(actual.medios ?? [])])
  actual.timelinePendiente = entrega.timeline
  actual.entregaPendiente = { id: randomUUID(), version: c.version, salida: c.salida, aviso: entrega.aviso, base }
  proyectos.save(actual)
  guardarEntregada(c, entrega.timeline)
  vigente.editorSalida = c.salida
  creaciones.guardar(vigente)
  const { transcript: _t, ...ligero } = actual
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'recorte', conTimeline: true })
  return actual
}

/** El primer paso al editor: el video entregado entra como proyecto nuevo. */
async function ingerirCreacion(c: Creacion): Promise<Project> {
  if (!c.salida) throw new Error('Todavía no hay un video para editar.')
  const ingesta = await ingerir(join(creaciones.carpeta(c.id), c.salida), `${c.guion?.titulo ?? c.nombre}${c.version > 1 ? ` (v${c.version})` : ''}`)
  const p = ingesta.project
  const entrega = await prepararEntrega(c, p, p.source.duration, FUENTE_PRINCIPAL)
  const actual = proyectos.abrir(p.id) ?? p
  actual.timeline = entrega.timeline
  actual.medios = unicos(entrega.medios)
  actual.salidaAceptada = c.salida
  actual.avisoEntrega = entrega.aviso
  proyectos.save(actual)
  c.proyectoEditor = p.id
  c.editorSalida = c.salida
  creaciones.guardar(c)
  // Sin frases de voz sueltas, el chat no sabría qué se dice: se transcribe solo, sin esperar.
  const abierto = proyectos.abrir(ingesta.project.id) ?? ingesta.project
  guardarEntregada(c, abierto.timeline ?? timelineInicial(abierto.source.duration))
  // Subtítulos con su estilo que no llegaron animados: se animan sin esperar (hasta entonces se ven como texto). El
  // editor avisa sobre el monitor mientras tanto, con su avance, para que no parezca que quedaron así.
  if (abierto.timeline?.subtitulosHF && !subtitulosAlDia(abierto.timeline, abierto.brand) && frasesSubtitulos(abierto.timeline).frases.length) {
    const pid = abierto.id
    const avance = (pct: number, texto?: string) => enviarProgreso({ id: pid, fase: 'subtitulos', pct: Math.min(0.99, pct), texto: texto ?? 'Preparando los subtítulos con su estilo' })
    avance(0)
    void subtitulosListos(pid, abierto.timeline, avance)
      .catch((e) => console.warn('[subtitulos] no pude animarlos al abrir', e))
      .finally(() => enviarProgreso({ id: pid, fase: 'subtitulos', pct: 1 }))
  }
  if (!abierto.timeline?.voces?.length) {
    void transcribirProyecto(abierto.id).then((r) => {
      if (!r.ok || !r.project) return
      const { transcript: _t, ...ligero } = r.project
      for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'recorte', conTimeline: false })
    })
  }
  return abierto
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarCreacionAlEditor(): void {
  ipcMain.handle('creacion:editor', (_evento, id: unknown) => creacionAlEditor(id))
}
