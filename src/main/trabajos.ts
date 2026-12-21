import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { guardar } from './disco'

/**
 * Lo que tarda (exportar, volver a dibujar los subtítulos animados): sigue solo mientras el agente hace otra cosa, y
 * `ver_trabajo` dice cómo va. Se guarda en disco (`guardarEn`): si la app se cierra a medias, al volver dice que se
 * cortó y qué hacer (`siSeCorta`), en vez de olvidarlo.
 */

/** Cuánto va (0 a 1) y en qué anda. */
export type AvisarProgreso = (pct: number, texto?: string) => void

export interface Trabajo {
  id: string
  proyecto: string
  nombre: string
  estado: 'trabajando' | 'listo' | 'fallo'
  pct: number
  texto?: string
  desde: number
  hasta?: number
  /** Lo que dejó, o por qué no se pudo. */
  resultado?: string
  /** Qué hacer si la app se cierra antes de que termine (lo que ya se pagó y dónde quedó). */
  siSeCorta?: string
}

export interface OpcionesTrabajo {
  siSeCorta?: string
  /** false: no se guarda en disco (lo que se rehace solo, como los subtítulos). */
  guardar?: boolean
}

const GUARDADOS = 40
/** Los cambios de un agente llegan seguidos: se espera a que pare antes de dibujar. */
export const ESPERA_SUBTITULOS_MS = 2500

export class Trabajos {
  private lista = new Map<string, Trabajo>()
  private promesas = new Map<string, Promise<void>>()
  private ruta: string | null = null
  private sinGuardar = new Set<string>()
  private subs = new Map<string, { reloj?: NodeJS.Timeout; otra: boolean; enCurso: boolean; hacer: (avisar: AvisarProgreso) => Promise<void> }>()

  /** Empieza algo y vuelve enseguida. `hacer` devuelve el resultado en palabras o lanza un error. */
  empezar(proyecto: string, nombre: string, hacer: (avisar: AvisarProgreso) => Promise<string>, opciones: OpcionesTrabajo = {}): Trabajo {
    const t: Trabajo = { id: `t-${randomBytes(4).toString('hex')}`, proyecto, nombre, estado: 'trabajando', pct: 0, desde: Date.now(), ...(opciones.siSeCorta ? { siSeCorta: opciones.siSeCorta } : {}) }
    this.lista.set(t.id, t)
    if (opciones.guardar === false) this.sinGuardar.add(t.id)
    this.guardar()
    const promesa = (async () => {
      try {
        t.resultado = await hacer((pct, texto) => {
          if (t.estado !== 'trabajando') return
          if (Number.isFinite(pct)) t.pct = Math.max(t.pct, Math.min(1, pct))
          if (texto) t.texto = texto
        })
        t.estado = 'listo'
        t.pct = 1
      } catch (e) {
        t.estado = 'fallo'
        t.resultado = e instanceof Error ? e.message : String(e)
      } finally {
        t.hasta = Date.now()
        this.promesas.delete(t.id)
        this.podar()
        this.guardar()
      }
    })()
    this.promesas.set(t.id, promesa)
    return t
  }

  /**
   * Los guarda en `ruta` desde ahora y trae los de la vez anterior: lo que seguía trabajando cuando se cerró la app queda
   * como cortado, con lo que hay que hacer.
   */
  guardarEn(ruta: string): void {
    this.ruta = ruta
    let antes: Trabajo[] = []
    try {
      antes = JSON.parse(readFileSync(ruta, 'utf8'))
    } catch {
      // Primera vez, o el archivo no se lee: se empieza de cero.
    }
    for (const t of Array.isArray(antes) ? antes : []) {
      if (!t?.id || this.lista.has(t.id)) continue
      if (t.estado === 'trabajando') {
        t.estado = 'fallo'
        t.hasta = t.hasta ?? Date.now()
        t.resultado = `Se cerró Obsicut antes de que terminara. ${t.siSeCorta ?? 'Vuelve a pedirlo.'}`
      }
      this.lista.set(t.id, t)
    }
    this.podar()
    this.guardar()
  }

  private guardar(): void {
    if (!this.ruta) return
    try {
      guardar(this.ruta, JSON.stringify([...this.lista.values()].filter((t) => !this.sinGuardar.has(t.id))))
    } catch {
      // Si no se puede escribir, sigue en memoria como siempre.
    }
  }

  get(id: string): Trabajo | undefined {
    return this.lista.get(id)
  }

  /** Los de un proyecto, el más nuevo primero. */
  de(proyecto: string): Trabajo[] {
    return [...this.lista.values()].filter((t) => t.proyecto === proyecto).reverse()
  }

  /** Espera a que termine, como mucho `ms`. */
  async esperar(id: string, ms: number): Promise<void> {
    const p = this.promesas.get(id)
    if (!p || ms <= 0) return
    let reloj: NodeJS.Timeout | undefined
    await Promise.race([p, new Promise<void>((r) => (reloj = setTimeout(r, ms)))])
    clearTimeout(reloj)
  }

  /**
   * Pide que los subtítulos de un proyecto se vuelvan a dibujar cuando el agente pare de cambiar cosas. Uno a la vez por
   * proyecto: lo que llegue mientras dibuja se junta en una sola pasada más, con la edición de ese momento.
   */
  subtitulos(proyecto: string, hacer: (avisar: AvisarProgreso) => Promise<void>, espera = ESPERA_SUBTITULOS_MS): void {
    const s = this.subs.get(proyecto) ?? { otra: false, enCurso: false, hacer }
    this.subs.set(proyecto, s)
    s.hacer = hacer
    if (s.enCurso) {
      s.otra = true
      return
    }
    clearTimeout(s.reloj)
    s.reloj = setTimeout(() => {
      s.reloj = undefined
      s.enCurso = true
      const t = this.empezar(proyecto, 'Subtítulos animados', async (avisar) => {
        await s.hacer(avisar)
        return 'Los subtítulos animados quedaron al día.'
      }, { guardar: false })
      void this.promesas.get(t.id)?.finally(() => {
        s.enCurso = false
        if (s.otra) {
          s.otra = false
          this.subtitulos(proyecto, s.hacer, espera)
        } else if (!s.reloj) this.subs.delete(proyecto)
      })
    }, espera)
    s.reloj.unref?.()
  }

  /** ¿Hay subtítulos esperando su turno o dibujándose? */
  subtitulosPendientes(proyecto: string): boolean {
    return this.subs.has(proyecto)
  }

  private podar(): void {
    for (const [id, t] of this.lista) {
      if (this.lista.size <= GUARDADOS) return
      if (t.estado !== 'trabajando') {
        this.lista.delete(id)
        this.sinGuardar.delete(id)
      }
    }
  }
}

/** Una línea por trabajo, para el agente. */
export function textoTrabajo(t: Trabajo): string {
  const s = Math.max(0, Math.round(((t.hasta ?? Date.now()) - t.desde) / 1000))
  if (t.estado === 'trabajando') return `${t.id} · ${t.nombre}: TRABAJANDO, ${Math.round(t.pct * 100)} %${t.texto ? ` (${t.texto})` : ''}, lleva ${s} s.`
  return `${t.id} · ${t.nombre}: ${t.estado === 'listo' ? 'LISTO' : 'FALLÓ'} en ${s} s. ${t.resultado ?? ''}`.trim()
}

/** Los de la app: los comparten el conector, el chat del editor y la ventana. */
export const trabajos = new Trabajos()
