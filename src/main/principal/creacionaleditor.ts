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
import { aplicarEditorDeReceta, duracionDeReceta, rutaMarcaArmado } from '../armareditor'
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
): ReturnType<typeof proyectoDesdeReceta> {
  let receta: Record<string, unknown> | null = null
  try {
    receta = JSON.parse(readFileSync(rutaReceta, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>
  } catch {
    receta = null
  }
  // Con operaciones de `editor`, el MP4 puede durar distinto de la receta (una velocidad, un recorte): se arma con lo que dura la
  // receta ANTES de ellas, para que ningún momento se corte, y las operaciones se aplican después, como al exportar.
  // Solo si el MP4 salió del editor de Recorte (deja su marca): si lo pintó el kit por su cuenta, sus operaciones no se aplicaron
  // al video, y aparecerlas al abrir lo dejaría distinto de lo entregado.
  const tieneEditor = Boolean(receta && Array.isArray(receta.editor) && receta.editor.length && existsSync(rutaMarcaArmado(rutaMp4)))
  const duracion = receta && tieneEditor ? duracionDeReceta(receta) : duracionMp4
  const armado = await proyectoDesdeReceta(rutaReceta, trabajo, carpetaProyecto, duracion, marca)
  if (!armado || !receta || !tieneEditor) return armado
  try {
    const r = await aplicarEditorDeReceta(receta, armado.timeline, duracion, armado.medios ?? [], carpetaProyecto, marca)
    return { ...armado, timeline: r.timeline }
  } catch {
    return armado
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
const armarLargo = async (c: Creacion, carpetaProyecto: string, marca: ColoresMarca, soloClips = false): Promise<{ medios: MedioProyecto[]; timeline: Timeline } | null> => {
  const capitulos = c.agente?.resultado?.capitulos
  if (!capitulos?.length) return null
  // La música del video es una sola, de corrido: si algún capítulo no se puede abrir con sus piezas (y quedaría con su
  // música dentro del clip), todos entran como un clip por capítulo, para que no suene dos veces.
  soloClips = soloClips || capitulos.some((cap) => !cap.receta)
  const carpeta = creaciones.carpeta(c.id)
  const medios: MedioProyecto[] = []
  const partes: Timeline[] = []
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
  return { medios, timeline: unirTimelines(partes) }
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
/** Lo que el usuario retocó a mano en el editor sobre la última versión que abrió (para el agente). */
export const retoquesDe = (c: Creacion): string[] => {
  if (!c.proyectoEditor || !c.editorSalida) return []
  const p = proyectos.abrir(c.proyectoEditor)
  const entregada = join(creaciones.carpeta(c.id), `${c.editorSalida.replace(/\.mp4$/i, '')}.editor.json`)
  // Con una versión pendiente sin aplicar, el usuario todavía no tocó esa versión.
  if (!p?.timeline || p.timelinePendiente || !existsSync(entregada)) return []
  try {
    const base = JSON.parse(readFileSync(entregada, 'utf8')) as Timeline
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
    if (previo) return previo
  }
  // Una versión nueva del agente entra en el MISMO proyecto: su video como un medio más y sus
  // pistas como timeline pendiente, que el editor aplica como un paso de deshacer.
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
/** Una versión nueva del agente entra en el MISMO proyecto del editor. */
async function versionNuevaAlEditor(c: Creacion, previo: Project): Promise<Project> {
  const id = c.id
  if (!c.salida) throw new Error('Todavía no hay un video para editar.')
  {
    {
      const carpeta = creaciones.carpeta(id)
      const ruta = join(carpeta, c.salida)
      const info = await probeVideo(ruta)
      const mid = `m-${randomUUID().slice(0, 8)}`
      const medio: MedioProyecto = {
        id: mid,
        ruta,
        nombre: `Versión ${c.version} del agente`,
        tipo: 'video',
        duracion: info.duration,
        ancho: info.width,
        alto: info.height,
        conAudio: info.hasAudio
      }
      const medios = [...(previo.medios ?? []), medio]
      let timeline = insertarClip(timelineVacia(), { fuente: mid, entrada: 0, salida: info.duration }).timeline
      const receta = c.modo === 'agente' ? c.agente?.resultado?.receta : undefined
      const largo = c.modo === 'agente' ? await armarLargo(c, proyectos.carpeta(previo.id), previo.brand).catch(() => null) : null
      if (largo) {
        medios.push(...largo.medios)
        timeline = largo.timeline
      } else if (receta) {
        try {
          const armado = await armadoConEditor(join(carpeta, receta), join(carpeta, 'trabajo'), proyectos.carpeta(previo.id), info.duration, ruta, previo.brand)
          if (armado) {
            medios.push(...armado.medios)
            // Lo que la receta no puede separar sale del video nuevo (sin textos, si lo hay), no del primero.
            const limpio = await medioLimpio(c)
            if (limpio) medios.push(limpio)
            timeline = tramosDe(armado.timeline, limpio?.id ?? mid)
            const subs = await subtitulosDeEntrega(c, timeline, proyectos.carpeta(previo.id), previo.brand)
            if (subs) {
              medios.push(subs.medio)
              timeline = subs.timeline
            }
          }
        } catch {
          // Sin receta legible, la versión entra como un solo clip.
        }
      }
      previo.medios = medios
      previo.timelinePendiente = timeline
      proyectos.save(previo)
      guardarEntregada(c, timeline)
      c.editorSalida = c.salida
      creaciones.guardar(c)
      const listo = proyectos.abrir(previo.id) ?? previo
      // Si el editor ya está abierto en este proyecto (porque esto tardó y se entró sin esperar), la versión nueva
      // le llega igual, como un paso que se deshace con Ctrl+Z.
      const { transcript: _t, ...ligero } = listo
      for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: { ...ligero, timeline }, quien: 'recorte', conTimeline: true })
      return listo
    }
  }
}
/** El primer paso al editor: el video entregado entra como proyecto nuevo (con su receta, si la hay). */
async function ingerirCreacion(c: Creacion): Promise<Project> {
  const id = c.id
  if (!c.salida) throw new Error('Todavía no hay un video para editar.')
  const ingesta = await ingerir(join(creaciones.carpeta(id), c.salida), `${c.guion?.titulo ?? c.nombre}${c.version > 1 ? ` (v${c.version})` : ''}`)
  c.proyectoEditor = ingesta.project.id
  c.editorSalida = c.salida
  creaciones.guardar(c)
  // Si el agente lo hizo con el kit, su receta se abre como timeline: cada foto, rótulo,
  // frase de voz y la música quedan sueltos en su pista. Si no, entra el video entero.
  const receta = c.modo === 'agente' ? c.agente?.resultado?.receta : undefined
  const largo = c.modo === 'agente' ? await armarLargo(c, proyectos.carpeta(ingesta.project.id), ingesta.project.brand).catch(() => null) : null
  if (largo) {
    ingesta.project.medios = largo.medios
    ingesta.project.timeline = largo.timeline
    proyectos.save(ingesta.project)
  } else if (receta) {
    try {
      const carpeta = creaciones.carpeta(id)
      const p = ingesta.project
      const armado = await armadoConEditor(join(carpeta, receta), join(carpeta, 'trabajo'), proyectos.carpeta(p.id), p.source.duration, join(carpeta, c.salida), p.brand)
      if (armado) {
        // Los tramos fijos, de la versión sin textos: así los subtítulos y rótulos no salen dos veces.
        const limpio = await medioLimpio(c)
        p.medios = [...armado.medios, ...(limpio ? [limpio] : [])]
        p.timeline = limpio ? tramosDe(armado.timeline, limpio.id) : armado.timeline
        const subs = await subtitulosDeEntrega(c, p.timeline, proyectos.carpeta(p.id), p.brand)
        if (subs) {
          p.medios.push(subs.medio)
          p.timeline = subs.timeline
        }
        proyectos.save(p)
      }
    } catch {
      // Con una receta que no se puede leer, el editor abre el video entero, como antes.
    }
  }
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
