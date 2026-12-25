import { existsSync, statSync } from 'node:fs'
import { open, readdir, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Creacion } from '../shared/creacion'
import type { EspacioLiberable, QueLiberar } from '../shared/espaciodisco'

/**
 * Liberar espacio en las creaciones, sin romper nada:
 * - «copias»: el video que el agente dejó en trabajo/salida y que Obsicut ya copió, idéntico, a salidas/. Se borra la copia
 *   después de compararla byte por byte.
 * - «versiones»: los videos de versiones viejas. Van a la papelera del sistema. Se quedan la vigente, la aprobada y las dos últimas.
 * Lo que mencione un proyecto del editor o una receta no se toca, ni las creaciones con un agente trabajando o en pausa.
 */

const VIDEO = /\.(mp4|mov|webm|mkv)$/i
const SEMANA = 7 * 24 * 3600_000
const RECIENTE = 10 * 60_000

export interface EntornoLimpieza {
  creaciones: () => Creacion[]
  carpeta: (id: string) => string
  /** La carpeta que tiene los proyectos del editor. */
  proyectos: string
  trabajando: (id: string) => boolean
  aPapelera: (ruta: string) => Promise<void>
}

interface Candidato {
  id: string
  ruta: string
  bytes: number
  /** El que se queda, igual a este (solo en «copias»). */
  igualA?: string
}

const nombres = async (ruta: string): Promise<string[]> => {
  try {
    return (await readdir(ruta, { withFileTypes: true })).filter((e) => e.isFile()).map((e) => e.name)
  } catch {
    return []
  }
}
/** Las rutas de un JSON, escritas de cualquier forma, con «/» y en minúsculas. */
const normal = (t: string): string => t.replace(/\\+/g, '/').toLowerCase()

/** «salida» en una receta es dónde escribe el video, no algo que use. */
const sinDestino = (t: string): string => t.replace(/"salida"\s*:\s*"[^"]*"/g, '')

async function textosJson(carpeta: string): Promise<string[]> {
  const salen: string[] = []
  for (const n of await nombres(carpeta)) {
    if (!/\.json$/i.test(n)) continue
    const ruta = join(carpeta, n)
    // Si no se puede leer un proyecto no se sabe qué usa: mejor parar que borrar de más.
    if ((await stat(ruta)).size < 60_000_000) salen.push(normal(await readFile(ruta, 'utf8')))
    else throw new Error('Hay un proyecto demasiado grande para revisarlo con seguridad.')
  }
  return salen
}

async function textosProyectos(raiz: string): Promise<string[]> {
  if (!existsSync(raiz)) return []
  const salen: string[] = []
  for (const e of await readdir(raiz, { withFileTypes: true })) if (e.isDirectory()) salen.push(...(await textosJson(join(raiz, e.name))))
  return salen
}

const deVersion = (nombre: string | undefined): number | null => {
  const m = /agente-v(\d+)(?!\d)/i.exec(nombre ?? '')
  return m ? Number(m[1]) : null
}

/** Compara dos archivos. `todo`: byte por byte; si no, unas muestras (para calcular cuánto se liberaría). */
async function iguales(a: string, b: string, todo: boolean): Promise<boolean> {
  const tamano = (await stat(a)).size
  if (!tamano || tamano !== (await stat(b)).size) return false
  const x = await open(a, 'r')
  try {
    const y = await open(b, 'r')
    try {
      const T = todo ? 4 * 1024 * 1024 : 65_536
      const bx = Buffer.alloc(T)
      const by = Buffer.alloc(T)
      const puntos = todo ? null : [0, Math.floor(tamano / 3), Math.floor(tamano / 2), Math.max(0, tamano - T)]
      for (let i = 0, desde = 0; puntos ? i < puntos.length : desde < tamano; i++) {
        if (puntos) desde = puntos[i]
        const [rx, ry] = await Promise.all([x.read(bx, 0, T, desde), y.read(by, 0, T, desde)])
        const leido = Math.min(rx.bytesRead, ry.bytesRead)
        if (!leido || !bx.subarray(0, leido).equals(by.subarray(0, leido))) return false
        if (!puntos) desde += leido
      }
      return true
    } finally {
      await y.close()
    }
  } finally {
    await x.close()
  }
}

const quieta = (env: EntornoLimpieza, c: Creacion, ahora: number): boolean =>
  !env.trabajando(c.id) && c.fase !== 'video' && !c.agente?.pausa && ahora - c.updatedAt > RECIENTE

async function buscar(env: EntornoLimpieza, ahora: number): Promise<Record<QueLiberar, Candidato[]>> {
  const copias: Candidato[] = []
  const versiones: Candidato[] = []
  const deProyectos = await textosProyectos(env.proyectos)
  for (const c of env.creaciones()) {
    if (!quieta(env, c, ahora)) continue
    const carpeta = env.carpeta(c.id)
    const salidas = join(carpeta, 'salidas')
    const salida = join(carpeta, 'trabajo', 'salida')
    const id = c.id.toLowerCase()
    const mios = deProyectos.filter((t) => t.includes(id))
    const recetas = await textosJson(join(carpeta, 'trabajo'))
    const marcas = await textosJson(salidas)
    const pesados: { nombre: string; ruta: string; bytes: number }[] = []
    for (const n of await nombres(salidas)) if (VIDEO.test(n)) pesados.push({ nombre: n, ruta: join(salidas, n), bytes: (await stat(join(salidas, n))).size })

    const delAgente: { nombre: string; ruta: string; bytes: number; fecha: number }[] = []
    for (const n of await nombres(salida)) {
      // Los que empiezan con punto son piezas del armado: se reutilizan.
      if (!VIDEO.test(n) || n.startsWith('.')) continue
      const s = await stat(join(salida, n))
      delAgente.push({ nombre: n, ruta: join(salida, n), bytes: s.size, fecha: s.mtimeMs })
    }
    delAgente.sort((a, b) => b.fecha - a.fecha)
    for (const [i, v] of delAgente.entries()) {
      // La última de un video de esta semana se queda: el agente puede seguir sobre ella.
      if (i === 0 && ahora - c.updatedAt < SEMANA) continue
      const nombre = v.nombre.toLowerCase()
      if (mios.some((t) => t.includes(`salida/${nombre}`))) continue
      if ([...recetas.filter((t) => !t.includes('"comprobaciones"')), ...marcas].some((t) => sinDestino(t).includes(`salida/${nombre}`))) continue
      for (const p of pesados) {
        if (p.bytes === v.bytes && (await iguales(p.ruta, v.ruta, false))) {
          copias.push({ id: c.id, ruta: v.ruta, bytes: v.bytes, igualA: p.ruta })
          break
        }
      }
    }

    const hay = [...new Set(pesados.map((p) => deVersion(p.nombre)).filter((n): n is number => n !== null))].sort((a, b) => b - a)
    const quedan = new Set<number | null | undefined>([...hay.slice(0, 2), c.version, c.aprobada, deVersion(c.salida), deVersion(c.editorSalida), deVersion(c.agente?.resultado?.archivo)])
    for (const p of pesados) {
      const n = deVersion(p.nombre)
      if (n === null || quedan.has(n)) continue
      const mencion = new RegExp(`agente-v${n}(?!\\d)`)
      if (mios.some((t) => mencion.test(t)) || recetas.some((t) => mencion.test(t))) continue
      versiones.push({ id: c.id, ruta: p.ruta, bytes: p.bytes })
    }
  }
  return { copias, versiones }
}

const suma = (l: Candidato[]) => ({ archivos: l.length, bytes: l.reduce((s, x) => s + x.bytes, 0) })

/** Cuánto se puede liberar. No toca nada. */
export async function medirLiberable(env: EntornoLimpieza, ahora = Date.now()): Promise<EspacioLiberable> {
  const r = await buscar(env, ahora)
  return { copias: suma(r.copias), versiones: suma(r.versiones) }
}

let limpiando = false

/** Libera lo elegido, y dice lo que de verdad liberó. */
export async function liberarEspacio(env: EntornoLimpieza, que: QueLiberar, ahora = Date.now()): Promise<{ archivos: number; bytes: number; fallos: number }> {
  if (limpiando) throw new Error('Ya se está liberando espacio.')
  limpiando = true
  try {
    const hecho = { archivos: 0, bytes: 0, fallos: 0 }
    for (const x of (await buscar(env, ahora))[que]) {
      // Pudo ponerse a trabajar mientras tanto.
      if (env.trabajando(x.id)) continue
      try {
        if (que === 'copias') {
          if (!x.igualA || !(await iguales(x.ruta, x.igualA, true)) || env.trabajando(x.id) || statSync(x.igualA).size !== x.bytes) continue
          await rm(x.ruta)
        } else await env.aPapelera(x.ruta)
        hecho.archivos += 1
        hecho.bytes += x.bytes
      } catch {
        hecho.fallos += 1
      }
    }
    return hecho
  } finally {
    limpiando = false
  }
}
