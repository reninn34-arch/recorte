import { createHash } from 'node:crypto'
import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Project, TranscriptSegment } from '../shared/types'
import { compararEntrega, recuperarMedios, type DecisionEntrega } from '../shared/revision'
import { cambioProtegido, duracionesDeMedios, normalizarTimeline, timelineInicial } from '../shared/timeline'
import { guardar } from './disco'
import { anotarFallo } from './fallos'

const huellaTimeline = (t: Project['timeline']) => createHash('sha256').update(JSON.stringify(t)).digest('hex')

/** Campos de versiones viejas (clips sugeridos, receta del agente, video creado aparte, proyecto de ejemplo). */
const CAMPOS_VIEJOS = ['clips', 'receta', 'recetaSalida', 'creacionSalida', 'demo'] as const

/**
 * Un proyecto es una carpeta con `proyecto.json`, la miniatura, el proxy y la transcripción.
 * El video original no se copia: se referencia por ruta, como en un editor de escritorio.
 */
export class Proyectos {
  readonly raiz: string

  constructor(raiz = join(app.getPath('userData'), 'proyectos')) {
    this.raiz = raiz
    mkdirSync(raiz, { recursive: true })
  }

  carpeta(id: string): string {
    if (!/^[\w-]+$/.test(id)) throw new Error('Proyecto inválido')
    return join(this.raiz, id)
  }

  private archivo(id: string): string {
    return join(this.carpeta(id), 'proyecto.json')
  }

  /** Una copia de hace un rato, por si `proyecto.json` queda dañado (un apagón, un disco con fallos). */
  private copia(id: string): string {
    return join(this.carpeta(id), 'proyecto.anterior.json')
  }

  /** Los dañados ya anotados: los listados se leen a cada rato. */
  private readonly danados = new Set<string>()

  private leer(ruta: string): (Project & Record<string, unknown>) | null {
    try {
      const p = JSON.parse(readFileSync(ruta, 'utf8')) as (Project & Record<string, unknown>) | null
      return p && typeof p === 'object' && typeof p.id === 'string' ? p : null
    } catch {
      return null
    }
  }

  private transcripcion(id: string): string {
    return join(this.carpeta(id), 'transcripcion.json')
  }

  list(): Project[] {
    const items: Project[] = []
    for (const entrada of readdirSync(this.raiz, { withFileTypes: true })) {
      if (!entrada.isDirectory()) continue
      const proyecto = this.get(entrada.name)
      if (proyecto) items.push(proyecto)
    }
    return items.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  /** La metadata, sin la transcripción: los listados no cargan megabytes de palabras. */
  get(id: string): Project | null {
    const archivo = this.archivo(id)
    let proyecto = this.leer(archivo)
    if (!proyecto && existsSync(archivo)) {
      proyecto = this.leer(this.copia(id))
      if (!this.danados.has(id)) {
        this.danados.add(id)
        anotarFallo('proyecto', proyecto ? 'Un proyecto estaba dañado: se abrió su copia anterior.' : 'Un proyecto está dañado y no tenía copia.')
      }
    }
    if (!proyecto) return null
    // Lo que guardaba el recortador de reels de las primeras versiones: ya no se usa y no se vuelve a escribir.
    for (const campo of CAMPOS_VIEJOS) delete proyecto[campo]
    return proyecto
  }

  /** El proyecto completo, con su transcripción si ya existe. */
  abrir(id: string): Project | null {
    const proyecto = this.get(id)
    if (!proyecto) return null
    const transcript = this.leerTranscripcion(id)
    if (transcript) proyecto.transcript = transcript
    return proyecto
  }

  leerTranscripcion(id: string): TranscriptSegment[] | null {
    const ruta = this.transcripcion(id)
    if (!existsSync(ruta)) return null
    try {
      return JSON.parse(readFileSync(ruta, 'utf8')) as TranscriptSegment[]
    } catch {
      return null
    }
  }

  create(proyecto: Project): Project {
    mkdirSync(this.carpeta(proyecto.id), { recursive: true })
    this.save(proyecto)
    return proyecto
  }

  /** Guarda la metadata. La transcripción vive aparte, en `transcripcion.json`. */
  save(proyecto: Project): void {
    const { transcript: _, ...meta } = proyecto
    proyecto.updatedAt = Date.now()
    meta.updatedAt = proyecto.updatedAt
    this.copiarAnterior(proyecto.id)
    guardar(this.archivo(proyecto.id), JSON.stringify(meta, null, 2))
  }

  /** Antes de guardar, y como mucho una vez por minuto, deja la versión sana de ahora como copia. */
  private copiarAnterior(id: string): void {
    const archivo = this.archivo(id)
    const copia = this.copia(id)
    try {
      if (!existsSync(archivo) || (existsSync(copia) && Date.now() - statSync(copia).mtimeMs < 60_000)) return
      // si lo que hay está dañado, la copia buena no se toca
      if (!this.leer(archivo)) return
      guardar(copia, readFileSync(archivo, 'utf8'))
    } catch {
      /* sin copia se guarda igual */
    }
  }

  /** Un agente debe editar la versión que leyó, incluso si dibujar una pieza tardó minutos. */
  guardarCambioAgente(proyecto: Project, base: Project): void {
    const previo = this.get(proyecto.id)
    if (!previo || (previo.revisionEdicion ?? 0) !== (base.revisionEdicion ?? 0)) {
      throw new Error('La edición cambió. Vuelve a leer el proyecto antes de aplicar la operación.')
    }
    if (!proyecto.timeline) throw new Error('Falta la edición del agente.')
    const bloqueo = previo.timeline && cambioProtegido(previo.timeline, proyecto.timeline)
    if (bloqueo) throw new Error(bloqueo)
    proyecto.antesDelAgente = previo.timeline ?? timelineInicial(previo.source.duration)
    proyecto.revisionEdicion = (previo.revisionEdicion ?? 0) + 1
    proyecto.revisionAgente = proyecto.revisionEdicion
    delete proyecto.cambioEntrega
    this.save(proyecto)
  }

  /** Sólo la decisión explícita sobre esta entrega puede quitarla de pendientes.
   * Los datos de origen, biblioteca, exportación y recuperación pertenecen al proceso principal. */
  guardarEdicion(proyecto: Project, decision?: DecisionEntrega, origen: 'editor' | 'chat' = 'editor'): Project {
    const actual = this.get(proyecto.id)
    if (!actual) throw new Error('No se encontró el proyecto para guardar.')
    const revision = actual.revisionEdicion ?? 0
    const normalizar = (tl: Project['timeline']) => normalizarTimeline(tl, actual.source.duration, duracionesDeMedios([...(actual.mediosRetirados ?? []), ...(actual.medios ?? [])]))
    const manual = proyecto.timeline ? normalizar(proyecto.timeline) : actual.timeline
    const distinta = JSON.stringify(manual) !== JSON.stringify(actual.timeline)
    if ((proyecto.revisionEdicion ?? 0) !== revision && (distinta || decision || origen === 'chat')) {
      throw new Error('La edición cambió en otra sesión. Conserva tus cambios o abre la versión del disco.')
    }
    const siguiente: Project = {
      ...actual, brand: proyecto.brand, chat: proyecto.chat, chatAjustes: proyecto.chatAjustes,
      timeline: manual, revisionEdicion: revision + Number(distinta)
    }
    if (distinta && origen === 'chat') {
      const bloqueo = actual.timeline && manual && cambioProtegido(normalizar(actual.timeline), manual)
      if (bloqueo) throw new Error(bloqueo)
      siguiente.antesDelAgente = actual.timeline ?? timelineInicial(actual.source.duration)
      siguiente.revisionAgente = siguiente.revisionEdicion
      delete siguiente.cambioEntrega
    } else if (distinta && actual.cambioEntrega && actual.antesDelAgente) {
      const cambio = actual.cambioEntrega
      const huella = huellaTimeline(manual)
      const entrega = huella === cambio.aceptada.huella ? cambio.aceptada :
        huella === huellaTimeline(normalizar(actual.antesDelAgente)) ? cambio.anterior : undefined
      if (entrega) {
        siguiente.salidaAceptada = entrega.salida
        siguiente.avisoEntrega = entrega.aviso
        if (entrega === cambio.aceptada) siguiente.revisionAgente = siguiente.revisionEdicion
      }
    }
    if (decision) {
      const entrega = actual.entregaPendiente
      const pendiente = actual.timelinePendiente
      if (!pendiente || (entrega?.id ?? 'anterior') !== decision.id) {
        throw new Error('Hay otra entrega. Vuelve a revisar el proyecto.')
      }
      if (decision.accion !== 'mantener') {
        const antes = manual ?? timelineInicial(actual.source.duration)
        const base = entrega?.base
        if (decision.accion === 'combinar' && (!base || entrega?.aviso)) {
          throw new Error('No hay una base completa para combinar estas versiones.')
        }
        if (decision.accion !== 'combinar' && decision.accion !== 'reemplazar') throw new Error('Decisión desconocida.')
        siguiente.antesDelAgente = antes
        siguiente.timeline = normalizar(decision.accion === 'combinar' && base
          ? compararEntrega(base, antes, pendiente).combinada : pendiente)
        siguiente.revisionEdicion = revision + 1
        siguiente.revisionAgente = siguiente.revisionEdicion
        siguiente.cambioEntrega = {
          anterior: { salida: siguiente.salidaAceptada, aviso: siguiente.avisoEntrega },
          aceptada: { salida: entrega?.salida, aviso: entrega?.aviso, huella: huellaTimeline(siguiente.timeline) }
        }
        siguiente.salidaAceptada = entrega?.salida
        siguiente.avisoEntrega = entrega?.aviso
      }
      delete siguiente.timelinePendiente
      delete siguiente.entregaPendiente
    }
    const final = siguiente.timeline ? recuperarMedios(siguiente, siguiente.timeline) : siguiente
    this.save(final)
    return final
  }

  guardarTranscripcion(id: string, transcript: TranscriptSegment[]): void {
    guardar(this.transcripcion(id), JSON.stringify(transcript))
  }
}
