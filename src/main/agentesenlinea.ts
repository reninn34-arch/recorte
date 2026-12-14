import { app } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/**
 * Lo del agente que se actualiza sin sacar una versión de Obsicut: las habilidades (`python/habilidades/`) y las
 * indicaciones al día (`python/indicaciones.md`). Al abrir la app, y cada hora, se mira la rama master del
 * repositorio; si cambiaron, se bajan a `<datos de Obsicut>/agentes-en-linea/` y mandan sobre las que trae la app.
 * Sin internet o si algo falla, queda lo que había. El código de la app sigue saliendo solo en versiones.
 */
const API = 'https://api.github.com/repos/reninn34-arch/recorte'
const RAW = 'https://raw.githubusercontent.com/reninn34-arch/recorte'
const CADA = 60 * 60_000
const INDICACIONES = 'python/indicaciones.md'
const HABILIDADES = 'python/habilidades/'
const MAX_ARCHIVOS = 100
const MAX_BYTES = 512 * 1024

const base = (): string => join(app.getPath('userData'), 'agentes-en-linea')

interface Estado {
  /** Versión de la app que lo bajó: tras actualizar la app manda lo que trae, hasta volver a bajar. */
  app: string
  huella: string
}

function leerEstado(): Estado | null {
  try {
    const e = JSON.parse(readFileSync(join(base(), 'estado.json'), 'utf8')) as Estado
    return e.app === app.getVersion() ? e : null
  } catch {
    return null
  }
}

/** La carpeta de lo bajado, si sirve para esta versión de la app. */
export function carpetaEnLinea(): string | null {
  return leerEstado() ? base() : null
}

/** El texto de las indicaciones al día, sin sus comentarios. `traidas` es el archivo que viene con la app. */
export function leerIndicaciones(traidas: string): string {
  const enLinea = carpetaEnLinea()
  const ruta = enLinea ? join(enLinea, 'indicaciones.md') : traidas
  if (!existsSync(ruta)) return ''
  return readFileSync(ruta, 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim()
}

const rutaSegura = (r: string): boolean =>
  r.split('/').every((t) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(t)) && /\.(md|json|js|txt|py)$/.test(r)

/** La huella que git le da a un archivo: sirve para saber que llegó entero y es el de ese commit. */
const huellaGit = (datos: Buffer): string => createHash('sha1').update(`blob ${datos.length}\0`).update(datos).digest('hex')

async function pedir(url: string, buscar: typeof fetch): Promise<Response> {
  const r = await buscar(url, { headers: { 'user-agent': 'Obsicut' }, signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Error(`${r.status} al pedir ${url}`)
  return r
}

/** Baja lo de master si cambió. Devuelve true si cambió algo. Lanza si no pudo (lo anterior queda como estaba). */
export async function actualizarAgentes(buscar: typeof fetch = fetch): Promise<boolean> {
  const commit = ((await (await pedir(`${API}/commits/master`, buscar)).json()) as { sha: string }).sha
  const arbol = (await (await pedir(`${API}/git/trees/${commit}?recursive=1`, buscar)).json()) as {
    truncated?: boolean
    tree: { path: string; type: string; sha: string; size?: number }[]
  }
  if (arbol.truncated) throw new Error('La lista del repositorio llegó cortada')
  const archivos = arbol.tree.filter(
    (a) => a.type === 'blob' && (a.path === INDICACIONES || (a.path.startsWith(HABILIDADES) && rutaSegura(a.path)))
  )
  if (!archivos.some((a) => a.path.startsWith(HABILIDADES))) throw new Error('El repositorio no trae habilidades')
  if (archivos.length > MAX_ARCHIVOS || archivos.some((a) => (a.size ?? 0) > MAX_BYTES)) throw new Error('Demasiado grande')

  const huella = createHash('sha1').update(archivos.map((a) => `${a.path} ${a.sha}`).sort().join('\n')).digest('hex')
  if (leerEstado()?.huella === huella) return false

  // Se arma aparte y se cambia de una vez: nunca queda a medias.
  const nueva = `${base()}.nueva`
  rmSync(nueva, { recursive: true, force: true })
  for (const a of archivos) {
    const datos = Buffer.from(await (await pedir(`${RAW}/${commit}/${a.path}`, buscar)).arrayBuffer())
    if (huellaGit(datos) !== a.sha) throw new Error(`${a.path} no llegó entero`)
    const destino = join(nueva, a.path.slice('python/'.length))
    mkdirSync(dirname(destino), { recursive: true })
    writeFileSync(destino, datos)
  }
  writeFileSync(join(nueva, 'estado.json'), JSON.stringify({ app: app.getVersion(), huella } satisfies Estado))
  rmSync(base(), { recursive: true, force: true })
  renameSync(nueva, base())
  return true
}

/** Solo en la app instalada: en desarrollo mandan los archivos del repositorio. */
export function prepararAgentesEnLinea(): void {
  if (!app.isPackaged) return
  const mirar = (): void => void actualizarAgentes().catch((e) => console.warn('Agentes en línea:', e instanceof Error ? e.message : e))
  setTimeout(mirar, 3_000)
  setInterval(mirar, CADA)
}
