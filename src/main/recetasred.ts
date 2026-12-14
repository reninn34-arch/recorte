import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { EstadoRecetas } from '../shared/api'
import { alActualizarRecetas, anotarRevision, aplicarReceta, estadoRecetas, firmaValida, MAX_BYTES_RECETA, validarReceta } from './recetas'

/**
 * Baja las recetas de los agentes (recetas.ts) sin que haya versión nueva de la app: dos archivos del repositorio
 * (la receta y su firma). No se manda nada de la persona: es solo leer dos archivos públicos. Lo bajado se guarda en
 * `userData/recetas` y se vuelve a comprobar cada vez que arranca la app; si algo no cuadra, se usa la incluida.
 */

const BASE = 'https://raw.githubusercontent.com/reninn34-arch/recorte/master/recetas'
const CADA = 6 * 60 * 60_000

const carpeta = () => join(app.getPath('userData'), 'recetas')

/** Comprueba y aplica un par receta + firma. Devuelve por qué no, si no vale. */
function probar(bytes: Buffer, firma: string): { ok: true; serie: number } | { ok: false; motivo: string } {
  if (bytes.length > MAX_BYTES_RECETA) return { ok: false, motivo: 'es demasiado grande' }
  if (!firmaValida(bytes, firma)) return { ok: false, motivo: 'la firma no es de Obsicut' }
  let crudo: unknown
  try {
    crudo = JSON.parse(bytes.toString('utf8'))
  } catch {
    return { ok: false, motivo: 'no se entiende' }
  }
  const v = validarReceta(crudo)
  if (!v.ok) return { ok: false, motivo: v.motivo }
  const a = aplicarReceta(v.receta, app.getVersion())
  return a.ok ? { ok: true, serie: v.receta.serie } : { ok: false, motivo: a.motivo }
}

/** Lo último que se bajó, otra vez comprobado (la firma se revisa en cada arranque, no solo al bajarlo). */
export function cargarRecetasGuardadas(): void {
  try {
    const json = join(carpeta(), 'agentes.json')
    const firma = join(carpeta(), 'agentes.json.firma')
    if (!existsSync(json) || !existsSync(firma)) return
    probar(readFileSync(json), readFileSync(firma, 'utf8'))
  } catch {
    // Sin leerla, queda la que trae la app.
  }
}

async function bajar(nombre: string, limite: number): Promise<Buffer> {
  const r = await fetch(`${BASE}/${nombre}`, { headers: { 'User-Agent': 'Obsicut' }, signal: AbortSignal.timeout(20_000), cache: 'no-store' })
  if (!r.ok) throw new Error(`${r.status}`)
  const partes = Buffer.from(await r.arrayBuffer())
  if (partes.length > limite) throw new Error('grande')
  return partes
}

let buscando: Promise<EstadoRecetas> | null = null

/** Mira si hay una receta más nueva y, si es buena, la pone a trabajar al instante (sin reiniciar). */
export function buscarRecetas(): Promise<EstadoRecetas> {
  if (!buscando) {
    buscando = (async () => {
      try {
        const [bytes, firma] = await Promise.all([bajar('agentes.json', MAX_BYTES_RECETA), bajar('agentes.json.firma', 1024)])
        const r = probar(bytes, firma.toString('utf8'))
        if (r.ok) {
          mkdirSync(carpeta(), { recursive: true })
          // Primero la receta, luego la firma, cada una por un archivo temporal: nunca queda una a medias.
          for (const [nombre, contenido] of [['agentes.json', bytes], ['agentes.json.firma', firma]] as const) {
            writeFileSync(join(carpeta(), `${nombre}.nuevo`), contenido)
            renameSync(join(carpeta(), `${nombre}.nuevo`), join(carpeta(), nombre))
          }
          anotarRevision(Date.now())
          alActualizarRecetas()
        } else {
          // «No es más nueva» es lo normal (ya está al día): no es un aviso.
          anotarRevision(Date.now(), /más nueva/.test(r.motivo) ? undefined : `No usé la receta bajada: ${r.motivo}.`)
        }
      } catch {
        anotarRevision(Date.now(), 'No pude mirar si hay recetas nuevas (sin conexión).')
      }
      return estadoRecetas()
    })().finally(() => (buscando = null))
  }
  return buscando
}

/** Al arrancar: usa lo guardado y, pasado un momento (sin molestar al arranque), mira si hay algo más nuevo; luego cada 6 horas. */
export function iniciarRecetas(): void {
  cargarRecetasGuardadas()
  setTimeout(() => void buscarRecetas(), 15_000)
  setInterval(() => void buscarRecetas(), CADA)
}
