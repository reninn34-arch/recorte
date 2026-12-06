import { app } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { promisify } from 'node:util'
import { SONIDOS_INCLUIDOS, TIPOS_SONIDO, type TipoSonido } from '../shared/timeline'
import { pathAmpliado } from './binarios'
import { duracionMedio, rutaFfmpeg } from './ffmpeg'
import { matarArbol } from './ia'
import { esIdPaquete, paqueteComprobable, rutaSonidoPaquete, textoPaquete } from './paquetesonidos'
import { buscarPython, rutaScriptPython } from './transcribir'

/**
 * «Sonidos con IA»: earshot (https://github.com/Leonxlnx/earshot, licencia MIT) fabrica efectos de sonido con código, sin
 * grabaciones ni modelos, y puede medir y (con sus modelos) describir lo que suena. No va dentro del instalador: se baja
 * la primera vez que el usuario lo activa en Ajustes (ver `instalarSonidosIA` en sistema.ts) a `<userData>/sonidos-ia/`.
 * Lo que el agente crea se guarda en `sonidos-ia/biblioteca/` (con su catálogo) y sale en el menú «Sonido» y para el agente,
 * en cualquier proyecto, igual que los que trae Recorte.
 */

const exec = promisify(execFile)

/** La versión de earshot que se baja (fija: el código que corre en el equipo del usuario es el que se revisó). */
export const EARSHOT_COMMIT = '7a7f7c5c70d4a763a1eca4b3666af7c77e313f97'
export const EARSHOT_ZIP = `https://github.com/Leonxlnx/earshot/archive/${EARSHOT_COMMIT}.zip`

const raiz = (): string => join(app.getPath('userData'), 'sonidos-ia')
export const carpetaPaquetesIA = (): string => join(raiz(), 'paquetes')
/** «Oír con IA» (torch, transformers) va en su propia carpeta: instalarla no toca lo que ya usa «Sonidos con IA». */
export const carpetaPaquetesOirIA = (): string => join(raiz(), 'paquetes-oir')
/** Dónde guarda Hugging Face los modelos para oír (se bajan la primera vez que se usan). */
export const carpetaModelosIA = (): string => join(raiz(), 'modelos')
export const carpetaSonidosPropios = (): string => join(raiz(), 'biblioteca')
const rutaCatalogo = (): string => join(carpetaSonidosPropios(), 'catalogo.json')

export interface SonidoPropio {
  id: string
  nombre: string
  tipo: TipoSonido
  para: string
  duracion: number
  /** Lo que se le pidió a earshot (en inglés), para poder rehacerlo parecido. */
  pedido: string
  /** Cuándo se creó (ms). */
  creado: number
}

/** La marca que deja una instalación terminada bien (una cortada a medias no la tiene y se puede repetir). */
export const marcaInstalacionIA = (nivel: 'crear' | 'oir'): string => join(nivel === 'crear' ? carpetaPaquetesIA() : carpetaPaquetesOirIA(), `.listo-${nivel}`)

/** «3.11» de «Python 3.11.5» (los módulos compilados de los paquetes valen solo para esa versión de Python). */
export const menorPython = (texto: string): string | null => /(\d+\.\d+)/.exec(texto)?.[1] ?? null

/** La versión de Python con la que se instaló un nivel (la anota la marca); null si la marca no la trae. */
function pythonDeMarca(nivel: 'crear' | 'oir'): string | null {
  try {
    return /^py=(\S+)/m.exec(readFileSync(marcaInstalacionIA(nivel), 'utf8'))?.[1] ?? null
  } catch {
    return null
  }
}

/** Lo que dice la marca de una instalación terminada: cuándo, y con qué Python. */
export const textoMarcaIA = (menor: string | null): string => `${new Date().toISOString()}\npy=${menor ?? '?'}\n`

/**
 * Lo que hay instalado: crear y medir (earshot con librosa) y, aparte, oír (torch y transformers). Si se da la versión de Python
 * que hay ahora y es otra que la de la instalación, no cuenta como instalado (se puede volver a instalar con el Python nuevo).
 */
export function estadoSonidosIA(pyMenor?: string | null): { crear: boolean; oir: boolean } {
  const p = carpetaPaquetesIA()
  const o = carpetaPaquetesOirIA()
  const mismo = (nivel: 'crear' | 'oir'): boolean => {
    const guardada = pythonDeMarca(nivel)
    // Una marca sin versión (de una instalación anterior) no se puede dar por buena con otro Python: se reinstala.
    return !pyMenor || guardada === pyMenor
  }
  return {
    crear: existsSync(marcaInstalacionIA('crear')) && existsSync(join(p, 'earshot')) && existsSync(join(p, 'librosa')) && mismo('crear'),
    oir: existsSync(marcaInstalacionIA('oir')) && existsSync(join(o, 'torch')) && existsSync(join(o, 'transformers')) && mismo('oir')
  }
}

let cacheVersionPython: { clave: string; menor: string; hasta: number } | null = null
/** La versión menor del Python que se usa ahora («3.11»), sin pasar por un intérprete de comandos; null si no se puede saber. */
export async function versionMenorPython(elegido?: { cmd: string; args: string[] } | null, fresco = false): Promise<string | null> {
  // `elegido`: el intérprete que ya se escogió (para que la versión sea la del que de verdad se usa); `fresco`: sin la caché.
  const python = elegido === undefined ? await buscarPython() : elegido
  if (!python) return null
  const clave = [python.cmd, ...python.args].join('\0')
  if (!fresco && cacheVersionPython && cacheVersionPython.clave === clave && cacheVersionPython.hasta > Date.now()) return cacheVersionPython.menor
  try {
    const { stdout, stderr } = await exec(python.cmd, [...python.args, '--version'], { windowsHide: true, timeout: 15_000, env: { ...process.env, PATH: pathAmpliado() } })
    const menor = menorPython(`${stdout}${stderr}`)
    if (menor) cacheVersionPython = { clave, menor, hasta: Date.now() + 30_000 }
    return menor
  } catch {
    return null
  }
}

/** Lo instalado, contando con el Python de ahora: si cambió de versión, lo de antes no vale (sus módulos compilados son de otra). */
export async function estadoActualIA(): Promise<{ crear: boolean; oir: boolean }> {
  return estadoSonidosIA(await versionMenorPython())
}

/** Si el PyTorch instalado es el de solo procesador (en Mac no hay otro; en Windows y Linux, su versión termina en +cpu). */
export function torchEsSoloCpu(): boolean {
  if (process.platform === 'darwin') return existsSync(join(carpetaPaquetesOirIA(), 'torch'))
  try {
    return /__version__\s*=\s*['"][^'"]*\+cpu/.test(readFileSync(join(carpetaPaquetesOirIA(), 'torch', 'version.py'), 'utf8'))
  } catch {
    return false
  }
}

/** Solo lo que earshot necesita del entorno: no recibe las llaves ni las cuentas que Recorte pueda tener ahí. */
function entornoEarshot(): NodeJS.ProcessEnv {
  const permitidas = ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'LANG', 'LC_ALL']
  const env: NodeJS.ProcessEnv = {}
  for (const k of permitidas) if (process.env[k] !== undefined) env[k] = process.env[k]
  return {
    ...env,
    PATH: pathAmpliado(),
    PYTHONPATH: [carpetaPaquetesIA(), carpetaPaquetesOirIA()].join(delimiter),
    PYTHONIOENCODING: 'utf-8',
    PYTHONUNBUFFERED: '1',
    HF_HOME: carpetaModelosIA(),
    HF_HUB_DISABLE_TELEMETRY: '1',
    NUMBA_CACHE_DIR: join(raiz(), 'cache'),
    TOKENIZERS_PARALLELISM: 'false'
  }
}

/** El catálogo tal cual, con o sin audio. Vacío si aún no existe; null si existe pero no se puede leer (no se debe reescribir). */
function leerCatalogoCrudo(): SonidoPropio[] | null {
  if (!existsSync(rutaCatalogo())) return []
  try {
    const lista = JSON.parse(readFileSync(rutaCatalogo(), 'utf8')) as SonidoPropio[]
    return Array.isArray(lista) ? lista.filter((s) => s && typeof s.id === 'string') : null
  } catch {
    return null
  }
}

export function listarSonidosPropios(): SonidoPropio[] {
  return (leerCatalogoCrudo() ?? []).filter((s) => existsSync(rutaSonidoPropio(s.id)))
}

/** La ruta del WAV de un sonido propio. El id solo lleva letras, números y guiones (nunca una ruta). */
export function rutaSonidoPropio(id: string): string {
  return join(carpetaSonidosPropios(), `${id.replace(/[^a-z0-9-]/g, '')}.wav`)
}

/** Dónde está el audio de un sonido por su id: uno de los que trae Recorte o uno propio. Si no existe, null. */
export function rutaSonidoPorId(id: string): { ruta: string; nombre: string } | null {
  const incluido = SONIDOS_INCLUIDOS.find((s) => s.id === id)
  if (incluido) {
    const ruta = rutaScriptPython(join('sonidos', `${incluido.id}.wav`))
    return existsSync(ruta) ? { ruta, nombre: incluido.nombre } : null
  }
  const propio = listarSonidosPropios().find((s) => s.id === id)
  if (propio) return { ruta: rutaSonidoPropio(propio.id), nombre: propio.nombre }
  return rutaSonidoPaquete(id)
}

/** Todos los sonidos que el agente puede poner, en palabras: los de Recorte y los propios, con para qué sirve cada uno. */
export function textoSonidosDisponibles(): string {
  const propios = listarSonidosPropios()
  const grupos = TIPOS_SONIDO.map((g) => {
    const lineas = [
      ...SONIDOS_INCLUIDOS.filter((s) => s.tipo === g.id).map((s) => `  ${s.id}: ${s.para}`),
      ...propios.filter((s) => s.tipo === g.id).map((s) => `  ${s.id} (creado con IA, ${s.duracion.toFixed(1)} s): ${s.para}`)
    ]
    return lineas.length ? `${g.nombre}:\n${lineas.join('\n')}` : ''
  }).filter(Boolean)
  const paquete = textoPaquete()
  return [...grupos, ...(paquete ? [paquete] : [])].join('\n')
}

// ---------------------------------------------------------------------------
// Correr earshot
// ---------------------------------------------------------------------------

/** Corre `python -m earshot …` con lo bajado. Devuelve su salida; si falla, el final de lo que dijo. */
async function correrEarshot(args: string[], limite = 2 * 60_000): Promise<{ ok: boolean; salida: string }> {
  const python = await buscarPython()
  if (!python) return { ok: false, salida: 'No encuentro Python (Ajustes → Herramientas de video).' }
  return new Promise((resolver) => {
    const hijo = spawn(python.cmd, [...python.args, '-m', 'earshot', ...args], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: entornoEarshot()
    })
    let salida = ''
    let error = ''
    hijo.stdout.on('data', (b: Buffer) => (salida = (salida + b.toString('utf8')).slice(-400_000)))
    hijo.stderr.on('data', (b: Buffer) => (error = (error + b.toString('utf8')).slice(-8000)))
    let agotado = false
    const reloj = setTimeout(() => {
      // Se espera a que el proceso de verdad termine (con un límite corto) antes de dar paso al siguiente.
      agotado = true
      matarArbol(hijo)
      if (process.platform !== 'win32') setTimeout(() => hijo.kill('SIGKILL'), 3_000).unref?.()
      setTimeout(() => resolver({ ok: false, salida: 'earshot tardó demasiado.' }), 10_000).unref?.()
    }, limite)
    hijo.on('error', (e) => {
      // Pasado el plazo, un error (p. ej. al mandarle la señal) no dice que haya terminado: se sigue esperando el cierre o el límite.
      if (agotado) return
      clearTimeout(reloj)
      resolver({ ok: false, salida: e.message })
    })
    hijo.on('close', (codigo) => {
      clearTimeout(reloj)
      if (agotado) return resolver({ ok: false, salida: 'earshot tardó demasiado.' })
      resolver(codigo === 0 ? { ok: true, salida } : { ok: false, salida: (error || salida).trim().split(/\r?\n/).slice(-6).join('\n').slice(-600) })
    })
  })
}

const NO_ACTIVO = 'Sonidos con IA no está activo: el usuario tiene que activarlo en Ajustes → Herramientas de video → «Sonidos con IA» (Instalar).'

/** Las líneas del catálogo de earshot («success/rise  0.73 s  descripción») que traen las palabras buscadas. */
let catalogoEarshot: string[] | null = null
export async function buscarSonidosIA(consulta: string): Promise<{ ok: boolean; texto: string }> {
  if (!(await estadoActualIA()).crear) return { ok: false, texto: NO_ACTIVO }
  if (!catalogoEarshot) {
    const r = await correrEarshot(['sounds'])
    if (!r.ok) return { ok: false, texto: `No pude leer el catálogo de earshot: ${r.salida}` }
    catalogoEarshot = r.salida.split(/\r?\n/).filter((l) => /^[a-z0-9_]+\/[a-z0-9_]+\s/.test(l))
  }
  const palabras = consulta.toLowerCase().split(/[^a-z0-9_]+/).filter((p) => p.length > 1)
  if (!palabras.length) return { ok: false, texto: 'Escribe qué buscas, en inglés (por ejemplo «door», «whoosh», «applause»).' }
  const puntuadas = catalogoEarshot
    .map((l) => ({ l, n: palabras.filter((p) => l.toLowerCase().includes(p)).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 30)
  if (!puntuadas.length) return { ok: true, texto: `Ningún sonido de earshot trae «${consulta}». Prueba con otra palabra en inglés, o descríbelo con "pedido" en crear_sonido.` }
  return { ok: true, texto: `Sonidos de earshot (usa el nombre de la izquierda en "sonido"):\n${puntuadas.map((x) => x.l.replace(/\s+/g, ' ')).join('\n')}` }
}

function limpiarId(texto: string): string {
  return (
    texto
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'sonido'
  )
}

export interface PeticionSonidoIA {
  nombre: string
  tipo: TipoSonido
  para: string
  /** Un sonido del catálogo de earshot por su nombre («door/shut»). */
  sonido?: string
  /** O lo que se quiere, en palabras (en inglés): «a soft success sound for a finance app». */
  pedido?: string
  /** Segundos de duración, si se quiere una distinta. */
  duracion?: number
  /** Otra versión del mismo sonido (0 a 99). */
  variante?: number
}

/**
 * Crea un sonido con earshot y lo guarda en la biblioteca propia (WAV mono de 44,1 kHz). Devuelve lo que earshot dice del
 * resultado (duración, volumen, si salió limpio) para que el agente decida si sirve.
 */
export function crearSonidoIA(p: PeticionSonidoIA): Promise<{ ok: boolean; texto: string; id?: string }> {
  // De uno en uno: dos pedidos a la vez no eligen el mismo id ni pisan el audio ni el catálogo del otro.
  const turno = colaCreacion.then(() => crearUno(p))
  colaCreacion = turno.then(() => {}, () => {})
  return turno
}
let colaCreacion: Promise<void> = Promise.resolve()

async function crearUno(p: PeticionSonidoIA): Promise<{ ok: boolean; texto: string; id?: string }> {
  if (!(await estadoActualIA()).crear) return { ok: false, texto: NO_ACTIVO }
  if (!TIPOS_SONIDO.some((t) => t.id === p.tipo)) return { ok: false, texto: `"tipo" tiene que ser uno de: ${TIPOS_SONIDO.map((t) => t.id).join(', ')}.` }
  if (!p.sonido && !p.pedido) return { ok: false, texto: 'Dime qué sonido: "sonido" (uno del catálogo, búscalo con buscar_sonidos_ia) o "pedido" (en palabras, en inglés).' }
  if (p.sonido && !/^[a-z0-9_]+\/[a-z0-9_]+$/.test(p.sonido)) return { ok: false, texto: '"sonido" es un nombre del catálogo, como «door/shut» (búscalo con buscar_sonidos_ia).' }
  const catalogo = leerCatalogoCrudo()
  if (!catalogo) return { ok: false, texto: 'El catálogo de sonidos propios no se puede leer; no lo toco para no perder los sonidos guardados. Revisa los permisos o restaura ' + rutaCatalogo() + ' (guarda una copia antes de tocarlo).' }
  if (!paqueteComprobable()) return { ok: false, texto: 'No se pudo leer el catálogo del paquete de sonidos, así que no puedo reservar los ids que usa; reinstala Recorte e inténtalo de nuevo.' }
  const existentes = new Set([...SONIDOS_INCLUIDOS.map((s) => s.id), ...catalogo.map((s) => s.id)])
  let id = limpiarId(p.nombre)
  for (let n = 2; existentes.has(id) || esIdPaquete(id) || existsSync(rutaSonidoPropio(id)); n++) id = `${limpiarId(p.nombre).slice(0, 36)}-${n}`

  mkdirSync(carpetaSonidosPropios(), { recursive: true })
  const crudo = join(carpetaSonidosPropios(), `.${id}-${Date.now().toString(36)}.crudo.wav`)
  const args = ['make', ...(p.pedido ? [p.pedido] : []), ...(p.sonido ? ['--sound', p.sonido] : []), '--mono', '--seed', String(Math.max(0, Math.min(99, Math.round(p.variante ?? 3)))), '--json', '-o', crudo]
  if (p.duracion !== undefined && p.duracion > 0) args.push('--dur', String(Math.min(30, p.duracion)))
  const r = await correrEarshot(args)
  if (!r.ok || !existsSync(crudo)) {
    rmSync(crudo, { force: true })
    return { ok: false, texto: `earshot no pudo hacerlo: ${r.salida.slice(0, 400)}` }
  }
  let resumen = ''
  try {
    resumen = String((JSON.parse(r.salida) as { summary?: string }).summary ?? '')
  } catch {
    resumen = r.salida.slice(0, 300)
  }
  const destino = rutaSonidoPropio(id)
  try {
    // A WAV mono de 44,1 kHz, como los que trae Recorte.
    await exec(rutaFfmpeg(), ['-v', 'error', '-y', '-i', crudo, '-ac', '1', '-ar', '44100', '-c:a', 'pcm_s16le', destino], { windowsHide: true, timeout: 60_000 })
  } catch (e) {
    rmSync(destino, { force: true }) // ffmpeg pudo dejar medio archivo
    return { ok: false, texto: `No pude preparar el audio: ${e instanceof Error ? e.message : String(e)}` }
  } finally {
    rmSync(crudo, { force: true })
  }
  const duracion = Math.round((await duracionMedio(destino)) * 100) / 100
  const propio: SonidoPropio = { id, nombre: p.nombre.replace(/\s+/g, ' ').trim().slice(0, 60), tipo: p.tipo, para: p.para.replace(/\s+/g, ' ').trim().slice(0, 200), duracion, pedido: (p.pedido ?? p.sonido ?? '').slice(0, 200), creado: Date.now() }
  try {
    const actual = leerCatalogoCrudo()
    if (!actual) throw new Error('el catálogo no se puede leer')
    guardarCatalogo([...actual.filter((s) => s.id !== id), propio])
  } catch (e) {
    rmSync(destino, { force: true }) // sin entrada en el catálogo no se vería: no se deja el audio suelto
    return { ok: false, texto: `No pude guardarlo en la biblioteca: ${e instanceof Error ? e.message : String(e)}` }
  }
  return {
    ok: true,
    id,
    texto: `Creé «${propio.nombre}» (id ${id}, ${duracion.toFixed(2)} s) y quedó en la biblioteca de sonidos para todos los proyectos. earshot dice: ${resumen}\nÚsalo con editar_timeline (anadir_sonido, "sonido":"${id}"). Escúchalo antes con oir_sonido; si no suena como querías, créalo otra vez con otra "variante" o con otro "pedido".`
  }
}

function guardarCatalogo(lista: SonidoPropio[]): void {
  mkdirSync(carpetaSonidosPropios(), { recursive: true })
  const tmp = `${rutaCatalogo()}.tmp`
  writeFileSync(tmp, JSON.stringify(lista, null, 1), 'utf8')
  renameSync(tmp, rutaCatalogo())
}

/** Quita un sonido propio de la biblioteca (los que trae Recorte no se tocan). */
export function borrarSonidoPropio(id: string): boolean {
  const lista = leerCatalogoCrudo()
  if (!lista || !lista.some((s) => s.id === id)) return false
  rmSync(rutaSonidoPropio(id), { force: true })
  guardarCatalogo(lista.filter((s) => s.id !== id))
  return true
}

/**
 * «Escucha» un sonido (de Recorte o propio): lo mide (duración, volumen, ataque, brillo, ruido) y, si están los modelos de oír,
 * dice qué parece y qué tanto encaja con la descripción dada.
 */
export function oirSonidoIA(id: string, descripcion?: string): Promise<{ ok: boolean; texto: string }> {
  // De uno en uno: los modelos pesan y tardan, y varios a la vez no ayudan a nadie.
  const turno = colaOir.then(() => oirUno(id, descripcion))
  colaOir = turno.then(() => {}, () => {})
  return turno
}
let colaOir: Promise<void> = Promise.resolve()

async function oirUno(id: string, descripcion?: string): Promise<{ ok: boolean; texto: string }> {
  const e = await estadoActualIA()
  if (!e.crear) return { ok: false, texto: NO_ACTIVO }
  const s = rutaSonidoPorId(id)
  if (!s) return { ok: false, texto: `No existe el sonido «${id}». Mira ver_sonidos.` }
  const medida = await correrEarshot(['measure', '--light', s.ruta])
  const partes = [`«${s.nombre}» (${id}) — medidas: ${medida.ok ? medida.salida.trim().replace(/^[^:]*:\s*/, '') : `no pude medirlo (${medida.salida})`}`]
  // Los modelos solo si la medida salió bien: si no, no hay nada que describir y no se gasta ni se baja nada.
  // Antes de cada paso con modelos se vuelve a mirar que sigan en pie (una reinstalación pudo empezar mientras tanto).
  if (e.oir && medida.ok && (await estadoActualIA()).oir) {
    const d = await correrEarshot(['describe', '--top', '5', s.ruta], 15 * 60_000)
    partes.push(d.ok ? `A qué suena (modelo de oír): ${d.salida.trim().split(/\r?\n/).slice(0, 14).join('\n')}` : `No pude describirlo (${d.salida})`)
    if (descripcion?.trim() && (await estadoActualIA()).oir) {
      const m = await correrEarshot(['match', s.ruta, descripcion.trim().slice(0, 200)], 15 * 60_000)
      partes.push(m.ok ? `Encaje con «${descripcion.trim().slice(0, 200)}»: ${m.salida.trim().split(/\r?\n/).slice(0, 6).join('\n')}` : `No pude comparar con la descripción (${m.salida})`)
    }
  } else if (!e.oir) {
    partes.push('(Para saber a qué suena y si encaja con una descripción, el usuario puede activar «Oír con IA» en Ajustes → Herramientas de video.)')
  }
  return { ok: true, texto: partes.join('\n') }
}

/** Copia a otra ruta el audio de un sonido propio (para usarlo en un proyecto). Devuelve false si no existe. */
export function copiarSonidoPropioA(id: string, destino: string): boolean {
  const s = listarSonidosPropios().find((x) => x.id === id)
  if (!s) return false
  copyFileSync(rutaSonidoPropio(s.id), destino)
  return true
}
