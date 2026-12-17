import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { timelineActiva, type Timeline } from '../shared/timeline'
import type { Project } from '../shared/types'
import { claveCuadro, claveSalida, esClaveVista, firmaProyecto, tramosVista, MAXIMO_TRAMOS, zonaVista, type TramoVista } from '../shared/vistaprevia'
import { duracionTimeline, tramos } from '../shared/timeline'
import { exportarTimeline } from './exportar'
interface Almacen {
  get(id: string): Project | null
  carpeta(id: string): string
}

/**
 * Renderiza en segundo plano, de uno en uno, los tramos pesados de la timeline que aún no tienen su vista previa (ver
 * shared/vistaprevia.ts). Empieza por el tramo donde está el cabezal. Se pausa mientras se reproduce (para no quitarle
 * fuerza al monitor) y cada pedido nuevo reemplaza al anterior del mismo proyecto (la timeline cambió).
 */
export class VistaPrevia {
  private pedidos = new Map<string, { timeline: Timeline; cola: TramoVista[]; protegidos: Set<string> }>()
  private pendientes = new Map<string, Promise<{ clave: string; archivo: string } | null>>()
  /** Tramos que no se pudieron renderizar: no se reintentan en esta sesión. */
  private fallidos = new Set<string>()
  private trabajando = false
  /** Cuadros fijos pedidos: tienen prioridad, mientras tanto no se empiezan tramos. */
  private cuadrosEnCurso = 0

  private proyectos: Almacen
  private alListo: (id: string, clave: string) => void

  constructor(proyectos: Almacen, alListo: (id: string, clave: string) => void) {
    this.proyectos = proyectos
    this.alListo = alListo
  }

  carpeta(id: string): string {
    return join(this.proyectos.carpeta(id), 'vista-previa')
  }

  /** Cuáles de estas claves ya tienen su video. */
  existentes(id: string, claves: string[]): string[] {
    const dir = this.carpeta(id)
    return claves.filter((c) => esClaveVista(c) && existsSync(join(dir, `${c}.mp4`)))
  }

  preparar(id: string, timeline: Timeline, desde: number, cerca = false): void {
    const proyecto = this.proyectos.get(id)
    if (!proyecto) return
    const cola = zonaVista(tramosVista(timeline, firmaProyecto(proyecto)), desde, cerca)
    this.pedidos.set(id, { timeline, cola, protegidos: new Set(cola.map(t => t.clave)) })
    void this.trabajar()
  }

  /**
   * El cuadro fijo del monitor en pausa (ver claveCuadro): el video de debajo en el segundo `t`, con todo su color, sin
   * capas ni textos. Devuelve su clave y su archivo dentro del proyecto, o null si no hace falta o no se pudo.
   */
  async cuadro(id: string, timeline: Timeline, t: number): Promise<{ clave: string; archivo: string } | null> {
    const proyecto = this.proyectos.get(id)
    if (!proyecto) return null
    const fps = proyecto.source.fps > 0 && proyecto.source.fps <= 60 ? proyecto.source.fps : 30
    const clave = claveCuadro(timeline, t, firmaProyecto(proyecto), fps)
    if (!clave) return null
    const archivo = `vista-previa/cuadro-${clave}.jpg`
    const final = join(this.proyectos.carpeta(id), archivo)
    if (existsSync(final)) return { clave, archivo }
    const activaCuadro = timelineActiva(timeline)
    // Sin filtros (ni los de todo el video ni los de cada clip): el monitor los dibuja encima.
    const base: Timeline = { ...activaCuadro, clips: activaCuadro.clips.map(({ filtros: _f, ...c }) => c), textos: [], capas: [], ajustesCapa: [] }
    delete base.filtros
    delete base.subtitulosHF
    return this.imagen(proyecto, base, clave, archivo, t, t + Math.max(0.12, 3 / fps), 'monitor')
  }

  /**
   * El último cuadro del clip que sale en la transición del clip `indice`, con todo su color y su encuadre (sin capas ni
   * textos): el MP4 lo deja quieto debajo mientras entra el siguiente, y el monitor lo enseña igual.
   */
  async cuadroSalida(id: string, timeline: Timeline, indice: number): Promise<{ clave: string; archivo: string } | null> {
    const proyecto = this.proyectos.get(id)
    if (!proyecto) return null
    const fps = proyecto.source.fps > 0 && proyecto.source.fps <= 60 ? proyecto.source.fps : 30
    const clave = claveSalida(timeline, indice, firmaProyecto(proyecto), fps)
    if (!clave) return null
    const archivo = `vista-previa/salida-${clave}.jpg`
    const final = join(this.proyectos.carpeta(id), archivo)
    if (existsSync(final)) return { clave, archivo }
    // Solo el clip que sale (y el de antes, por si entraba con transición): su último cuadro es el del final.
    const activa = timelineActiva(timeline)
    const clips = activa.clips.slice(Math.max(0, indice - 2), indice).map(({ filtros: _f, ...c }) => c)
    const base: Timeline = { ...activa, clips, textos: [], capas: [], ajustesCapa: [], voces: [], sonidos: [] }
    delete base.musica
    delete base.filtros
    delete base.subtitulosHF
    delete base.marcadores
    const fin = duracionTimeline(base)
    if (!(fin > 0) || !tramos(base).length) return null
    return this.imagen(proyecto, base, clave, archivo, Math.max(0, fin - Math.max(0.2, 4 / fps)), fin, 'ultimo')
  }

  private imagen(proyecto: Project, base: Timeline, clave: string, archivo: string, desde: number, hasta: number, vista: 'monitor' | 'ultimo') {
    const id = proyecto.id
    const final = join(this.proyectos.carpeta(id), archivo)
    const pendiente = this.pendientes.get(final)
    if (pendiente) return pendiente
    const tmp = mkdtempSync(join(tmpdir(), 'recorte-cuadro-'))
    this.cuadrosEnCurso++
    const tarea = exportarTimeline(proyecto, base, this.proyectos.carpeta(id), {
      formato: 'original', subtitulos: false, desde, hasta, resolucion: '720', segundoPlano: true, vista
    }, () => {}, tmp).then(r => {
      if (!r.ok || !r.output || !existsSync(r.output) || !this.proyectos.get(id)) return null
      mkdirSync(this.carpeta(id), { recursive: true })
      copyFileSync(r.output, final)
      return { clave, archivo }
    }).catch(() => null).finally(() => {
      this.pendientes.delete(final)
      this.cuadrosEnCurso--
      void this.trabajar()
      rmSync(tmp, { recursive: true, force: true })
    })
    this.pendientes.set(final, tarea)
    return tarea
  }

  /** Deja de empezar tramos nuevos (el que está en curso termina). */
  pausar(id: string): void {
    this.pedidos.delete(id)
  }

  private async trabajar(): Promise<void> {
    if (this.trabajando) return
    this.trabajando = true
    try {
      for (let sig = this.siguiente(); sig; sig = this.siguiente()) await this.renderizar(sig.id, sig.proyecto, sig.timeline, sig.tramo)
    } finally {
      this.trabajando = false
    }
  }

  private siguiente(): { id: string; proyecto: Project; timeline: Timeline; tramo: TramoVista } | null {
    if (this.cuadrosEnCurso > 0) return null
    for (const [id, p] of this.pedidos) {
      const proyecto = this.proyectos.get(id)
      if (!proyecto) {
        this.pedidos.delete(id)
        continue
      }
      const dir = this.carpeta(id)
      for (let tramo = p.cola.shift(); tramo; tramo = p.cola.shift()) {
        if (!this.fallidos.has(id + ':' + tramo.clave) && !existsSync(join(dir, `${tramo.clave}.mp4`))) {
          return { id, proyecto, timeline: p.timeline, tramo }
        }
      }
      this.pedidos.delete(id)
    }
    return null
  }

  private async renderizar(id: string, proyecto: Project, timeline: Timeline, tramo: TramoVista): Promise<void> {
    const tmp = mkdtempSync(join(tmpdir(), 'recorte-vista-'))
    try {
      const r = await exportarTimeline(
        proyecto,
        timeline,
        this.proyectos.carpeta(id),
        // Lo que se ve al reproducir: a 1080 y con calidad alta (a 720 y ligera se veía a manchas en lo oscuro).
        { formato: 'original', subtitulos: false, desde: tramo.desde, hasta: tramo.hasta, resolucion: '1080', calidad: 'alta', segundoPlano: true, vista: 'tramo' },
        () => {},
        tmp
      )
      if (!r.ok || !r.output || !existsSync(r.output)) {
        this.fallidos.add(id + ':' + tramo.clave)
        return
      }
      const dir = this.carpeta(id)
      mkdirSync(dir, { recursive: true })
      const final = join(dir, `${tramo.clave}.mp4`)
      try {
        renameSync(r.output, final)
      } catch {
        copyFileSync(r.output, final)
      }
      this.recortar(dir, this.pedidos.get(id)?.protegidos)
      this.alListo(id, tramo.clave)
    } catch {
      this.fallidos.add(id + ':' + tramo.clave)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }

  /** Si hay demasiados tramos guardados, se borran los más viejos (de versiones de la timeline que ya no están). */
  private recortar(dir: string, protegidos?: Set<string>): void {
    try {
      const archivos = readdirSync(dir).filter((f) => f.endsWith('.mp4'))
      if (archivos.length <= MAXIMO_TRAMOS) return
      const viejos = archivos.filter(f => !protegidos?.has(f.slice(0, -4))).map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs })).sort((a, b) => a.t - b.t)
      for (const { f } of viejos.slice(0, archivos.length - MAXIMO_TRAMOS)) rmSync(join(dir, f), { force: true })
    } catch {
      // Sin poder limpiar no pasa nada: se intenta la próxima vez.
    }
  }
}
