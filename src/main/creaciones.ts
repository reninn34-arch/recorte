import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { VOCES_GEMINI, type Creacion, type PeticionCreacion } from '../shared/creacion'
import { guardar } from './disco'
import type { ConfigIA } from './ia'
import { copiarEntrada } from './modoagente'
import { duracionPedida, TOPE_PETICION } from '../shared/modoagente'
import { EXTENSIONES_SUBIBLES, prepararArchivos } from './archivos'

/**
 * Creaciones: videos con IA. Cada una es una carpeta `<userData>/creaciones/<id>/` con
 * `creacion.json`, la carpeta del agente en `trabajo/` (con tus archivos en `trabajo/entrada/`)
 * y los videos entregados en `salidas/`. El trabajo del agente vive en modoagente.ts.
 */

export interface ConfigAgente {
  activa: boolean
  proveedor: 'api' | 'cli'
  comandoCli: string
  api?: ConfigIA
}

/** Lo que se puede elegir al adjuntar: fotos (también HEIC del iPhone), videos y .zip. */
export const EXTENSIONES_ADJUNTOS = EXTENSIONES_SUBIBLES

/** El proyecto del editor que tenía cada creación al leerla, para no pisar uno que se le dio después. */
const leidos = new WeakMap<Creacion, { proyectoEditor?: string; editorSalida?: string }>()

export class Creaciones {
  readonly raiz: string

  constructor(raiz = join(app.getPath('userData'), 'creaciones')) {
    this.raiz = raiz
    mkdirSync(raiz, { recursive: true })
  }

  carpeta(id: string): string {
    if (!/^[\w-]+$/.test(id)) throw new Error('Creación inválida')
    return join(this.raiz, id)
  }

  get(id: string): Creacion | null {
    try {
      const c = JSON.parse(readFileSync(join(this.carpeta(id), 'creacion.json'), 'utf8')) as Creacion
      leidos.set(c, { proyectoEditor: c.proyectoEditor, editorSalida: c.editorSalida })
      return c
    } catch {
      return null
    }
  }

  listar(): Creacion[] {
    const lista: Creacion[] = []
    for (const e of readdirSync(this.raiz, { withFileTypes: true })) {
      if (!e.isDirectory()) continue
      const c = this.get(e.name)
      if (c) lista.push(c)
    }
    return lista.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  guardar(c: Creacion): Creacion {
    // Quien la leyó hace rato (el agente trabaja minutos) no pisa el proyecto del editor que se le dio mientras tanto:
    // si no lo cambió él, vale el que está guardado (si no, cada vez que se abre se crea un proyecto más).
    const leido = leidos.get(c)
    if (leido && leido.proyectoEditor === c.proyectoEditor && leido.editorSalida === c.editorSalida) {
      const disco = this.get(c.id)
      if (disco?.proyectoEditor && disco.proyectoEditor !== c.proyectoEditor) {
        c.proyectoEditor = disco.proyectoEditor
        c.editorSalida = disco.editorSalida
      }
    }
    leidos.set(c, { proyectoEditor: c.proyectoEditor, editorSalida: c.editorSalida })
    c.updatedAt = Date.now()
    guardar(join(this.carpeta(c.id), 'creacion.json'), JSON.stringify(c, null, 2))
    return c
  }

  /** Crea la carpeta, copia los adjuntos a la entrada del agente y guarda la petición. */
  async nueva(p: PeticionCreacion): Promise<Creacion> {
    const id = randomUUID()
    const carpeta = this.carpeta(id)
    mkdirSync(join(carpeta, 'salidas'), { recursive: true })

    // Los .zip se abren y las fotos HEIC/HEIF del iPhone pasan a JPG; lo que no sirve se avisa.
    // Lo demás va tal cual a trabajo/entrada (sin convertir: color y calidad exactos).
    const preparando = join(carpeta, '.preparando')
    const { listos, descartados } = await prepararArchivos(p.adjuntos, preparando)
    const adjuntos = copiarEntrada(listos, carpeta)
    rmSync(preparando, { recursive: true, force: true })

    // Una sola petición (recortada) para todo: su duración se calcula sobre lo que de verdad se guarda.
    const peticion = p.peticion.trim().slice(0, TOPE_PETICION)
    const nombre = p.peticion.replace(/\s+/g, ' ').trim().slice(0, 60) || 'Video con IA'
    const ahora = Date.now()
    return this.guardar({
      id,
      nombre,
      peticion,
      estilo: p.estilo,
      formato: p.formato === 'horizontal' ? 'horizontal' : 'vertical',
      duracion: duracionPedida({ peticion, duracion: p.duracion }),
      adjuntos,
      fase: 'plan',
      modo: 'agente',
      agente: { registro: [], rondas: 0 },
      ...(typeof p.vozElegida === 'string' && VOCES_GEMINI.some((v) => v.id === p.vozElegida) ? { vozElegida: p.vozElegida } : {}),
      ...(p.directo === true ? { directo: true } : {}),
      mensajes: descartados.length
        ? [{ id: randomUUID(), rol: 'agente' as const, texto: `No pude usar: ${descartados.join('; ')}.`, fecha: Date.now(), error: true }]
        : [],
      version: 0,
      ...(p.tareas && (p.tareas.guion || p.tareas.video) ? { tareas: p.tareas } : {}),
      ...(p.flow && (p.flow.imagenes || p.flow.videos)
        ? {
            flow: {
              imagenes: Boolean(p.flow.imagenes),
              videos: Boolean(p.flow.videos),
              ...(typeof p.flow.modeloImagen === 'string' ? { modeloImagen: p.flow.modeloImagen.slice(0, 60) } : {}),
              ...(typeof p.flow.modeloVideo === 'string' ? { modeloVideo: p.flow.modeloVideo.slice(0, 60) } : {})
            }
          }
        : {}),
      createdAt: ahora,
      updatedAt: ahora
    })
  }
}
