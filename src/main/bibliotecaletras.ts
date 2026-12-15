import { app } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join, relative, isAbsolute } from 'node:path'
import type { LetraTL } from '../shared/timeline'
import { guardar } from './disco'
import { leerLetra, registrarLetra } from './letras'

/**
 * La biblioteca de letras del usuario: las que el agente (o él) trae de Google Fonts y se quedan para siempre, para todos
 * sus proyectos. Viven en `<userData>/letras/` (los .ttf y `indice.json`). El id es el mismo que tendrá la letra dentro de un
 * proyecto (`letra-` y la huella del archivo), así un estilo guardado con una letra de la biblioteca la encuentra en cualquier
 * proyecto. Solo letras libres de Google Fonts (OFL, Apache o Ubuntu): nada de letras de pago ni de otras apps.
 */

export interface LetraBiblioteca {
  id: string
  nombre: string
  familia: string
  /** Dentro de la carpeta de la biblioteca. */
  archivo: string
  linea: number
  cursiva?: boolean
  /** Los grosores que tiene el archivo (400, 700…): el de este archivo. */
  peso: number
  origen: 'Google Fonts' | 'Mi equipo'
  /** Lo que se pidió a Google («familia|peso|n» o «…|i»): con ello no se vuelve a bajar lo que ya está. */
  pedidos?: string[]
}

const carpeta = () => join(app.getPath('userData'), 'letras')
const indice = () => join(carpeta(), 'indice.json')
const UA = 'Recorte-Letras/1.0'
const MAX_BYTES = 8 * 1024 * 1024

export function listarBiblioteca(): LetraBiblioteca[] {
  try {
    if (!existsSync(indice())) return []
    const d = JSON.parse(readFileSync(indice(), 'utf8')) as unknown
    if (!Array.isArray(d)) return []
    return d.filter(
      (x): x is LetraBiblioteca =>
        !!x && typeof x === 'object' && typeof x.id === 'string' && /^letra-[a-f0-9]{8}$/.test(x.id) && typeof x.archivo === 'string' && /^[\w.-]+\.(ttf|otf)$/i.test(x.archivo) && typeof x.familia === 'string' && existsSync(join(carpeta(), x.archivo))
    )
  } catch {
    // Un índice roto no debe parar la app: biblioteca vacía.
    return []
  }
}

/** Mete en la biblioteca un .ttf (o .otf) ya bajado. Devuelve su ficha (la misma, si ya estaba) o null si no es una letra. */
export function agregarABiblioteca(ruta: string, peso = 400, origen: LetraBiblioteca['origen'] = 'Google Fonts'): LetraBiblioteca | null {
  const info = leerLetra(ruta)
  if (!info) return null
  const huella = createHash('sha1').update(readFileSync(ruta)).digest('hex').slice(0, 8)
  const id = `letra-${huella}`
  const lista = listarBiblioteca()
  const ya = lista.find((l) => l.id === id)
  if (ya) return ya
  mkdirSync(carpeta(), { recursive: true })
  const archivo = `${info.familia.replace(/[^\w.-]+/g, '-').slice(0, 60)}-${huella}${extname(ruta).toLowerCase() === '.otf' ? '.otf' : '.ttf'}`
  copyFileSync(ruta, join(carpeta(), archivo))
  const nueva: LetraBiblioteca = { id, nombre: info.familia, familia: info.familia, archivo, linea: info.linea, ...(info.cursiva ? { cursiva: true } : {}), peso, origen }
  guardar(indice(), JSON.stringify([...lista, nueva], null, 2))
  return nueva
}

export const rutaLetraBiblioteca = (l: LetraBiblioteca): string => join(carpeta(), l.archivo)

/** Copia una letra de la biblioteca al proyecto (si aún no está) y devuelve su ficha para `timeline.letras`. */
export function letraDeBibliotecaParaProyecto(carpetaProyecto: string, id: string): LetraTL | null {
  const l = listarBiblioteca().find((x) => x.id === id)
  return l ? registrarLetra(carpetaProyecto, rutaLetraBiblioteca(l)) : null
}

// ===== Google Fonts =====

export interface FamiliaGoogle {
  familia: string
  /** Las etiquetas más fuertes de Google («Script/Handwritten», «Loud»…). */
  etiquetas: string[]
}

/** Las columnas de una línea CSV: respeta las comas dentro de comillas (los ejes de las letras variables). */
function camposCsv(linea: string): string[] {
  const campos: string[] = []
  let actual = ''
  let comillas = false
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i]
    if (c === '"') {
      if (comillas && linea[i + 1] === '"') {
        actual += '"'
        i++
      } else comillas = !comillas
    } else if (c === ',' && !comillas) {
      campos.push(actual)
      actual = ''
    } else actual += c
  }
  campos.push(actual)
  return campos.map((x) => x.replace(/\r$/, ''))
}

let catalogo: Map<string, { etiqueta: string; puntos: number }[]> | null = null
let catalogoDe = 0

/** Las familias de Google Fonts con sus etiquetas (el catálogo público de github.com/google/fonts), en memoria un día. */
async function cargarCatalogo(): Promise<Map<string, { etiqueta: string; puntos: number }[]>> {
  if (catalogo && Date.now() - catalogoDe < 24 * 3600_000) return catalogo
  const r = await fetch('https://raw.githubusercontent.com/google/fonts/main/tags/all/families.csv', { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Error(`No pude leer el catálogo de Google Fonts (${r.status}).`)
  const mapa = new Map<string, { etiqueta: string; puntos: number }[]>()
  for (const linea of (await r.text()).split('\n')) {
    const [familia, , etiqueta, puntos] = camposCsv(linea)
    if (!familia || !etiqueta?.startsWith('/') || etiqueta.startsWith('/Quality') || etiqueta.startsWith('/Purpose')) continue
    const lista = mapa.get(familia) ?? []
    lista.push({ etiqueta: etiqueta.slice(1).replace(/^Expressive\//, ''), puntos: Number(puntos) || 0 })
    mapa.set(familia, lista)
  }
  catalogo = mapa
  catalogoDe = Date.now()
  return mapa
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/**
 * Busca familias de Google Fonts por nombre o por cómo se ven. «consulta» son palabras (en inglés o español: «handwritten»,
 * «script», «bold», «loud», «playful», «vintage», «techno», «elegant», «sans», «serif»…) o parte del nombre.
 */
export async function buscarGoogle(consulta: string, cuantas = 8): Promise<FamiliaGoogle[]> {
  const mapa = await cargarCatalogo()
  const AYUDA: Record<string, string> = { manuscrita: 'handwritten', cursiva: 'script', elegante: 'fancy', divertida: 'playful', gruesa: 'loud', grueso: 'loud', fuerte: 'loud', futurista: 'futuristic', tecnologia: 'techno', retro: 'vintage', antigua: 'vintage', infantil: 'childlike', bonita: 'cute', lindo: 'cute', serif: 'serif', palo: 'sans' }
  const palabras = norm(consulta).split(/[^a-z0-9]+/).filter(Boolean).map((p) => AYUDA[p] ?? p)
  if (!palabras.length) return []
  const puntuadas: { familia: string; puntos: number; etiquetas: string[] }[] = []
  for (const [familia, tags] of mapa) {
    const nombre = norm(familia)
    let puntos = 0
    for (const p of palabras) {
      if (nombre === p) puntos += 1000
      else if (nombre.includes(p)) puntos += 300
      for (const t of tags) if (norm(t.etiqueta).includes(p)) puntos += t.puntos
    }
    if (puntos > 0) puntuadas.push({ familia, puntos, etiquetas: tags.sort((a, b) => b.puntos - a.puntos).slice(0, 3).map((t) => t.etiqueta) })
  }
  puntuadas.sort((a, b) => b.puntos - a.puntos)
  return puntuadas.slice(0, Math.max(1, Math.min(15, cuantas))).map((x) => ({ familia: x.familia, etiquetas: x.etiquetas }))
}

/** Baja de Google Fonts el archivo de una variante (el grosor y el estilo pedidos; si la familia no los tiene, el normal). */
async function bajarDeGoogle(familia: string, pesoPedido: number, cursiva: boolean): Promise<{ oficial: string; bytes: Buffer }> {
  const limpia = familia.trim()
  if (!/^[\p{L}\p{N} ]{2,60}$/u.test(limpia)) throw new Error('El nombre de la letra no es válido (solo letras, números y espacios).')
  const catalogoFamilias = await cargarCatalogo()
  const oficial = [...catalogoFamilias.keys()].find((f) => norm(f) === norm(limpia))
  if (!oficial) throw new Error(`«${limpia}» no es una letra de Google Fonts. Búscala con buscar_letra.`)
  const nombre = encodeURIComponent(oficial).replace(/%20/g, '+')
  const variantes = [`family=${nombre}:ital,wght@${cursiva ? 1 : 0},${pesoPedido}`, `family=${nombre}:wght@${pesoPedido}`, `family=${nombre}`]
  let url: string | undefined
  for (const q of variantes) {
    const r = await fetch(`https://fonts.googleapis.com/css2?${q}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30_000) })
    if (!r.ok) continue
    // Sin un navegador moderno de usuario, Google responde con .ttf.
    const m = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.ttf)\)/.exec(await r.text())
    if (m) {
      url = m[1]
      break
    }
  }
  if (!url) throw new Error(`No pude bajar «${oficial}» de Google Fonts.`)
  const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60_000) })
  if (!r.ok) throw new Error(`No pude bajar el archivo de «${oficial}» (${r.status}).`)
  const bytes = Buffer.from(await r.arrayBuffer())
  if (bytes.length < 1000 || bytes.length > MAX_BYTES) throw new Error('El archivo de la letra no es válido.')
  return { oficial, bytes }
}

/**
 * Baja una letra de Google Fonts (el grosor y el estilo que se piden; si la familia no lo tiene, el normal) y la guarda en la
 * biblioteca. Si ya la tenía, no vuelve a bajarla.
 */
export async function traerGoogle(familia: string, peso = 400, cursiva = false): Promise<LetraBiblioteca> {
  const pesoOk = Math.max(100, Math.min(900, Math.round(peso / 100) * 100))
  const pedido = `${norm(familia.trim())}|${pesoOk}|${cursiva ? 'i' : 'n'}`
  // Ya la bajó antes: sin red.
  const guardada = listarBiblioteca().find((l) => l.pedidos?.includes(pedido))
  if (guardada) return guardada
  const { bytes } = await bajarDeGoogle(familia, pesoOk, cursiva)
  mkdirSync(carpeta(), { recursive: true })
  const temporal = join(carpeta(), `bajando-${Date.now()}.ttf`)
  writeFileSync(temporal, bytes)
  try {
    const l = agregarABiblioteca(temporal, pesoOk)
    if (!l) throw new Error('Lo que bajé no es una letra que se pueda usar.')
    const lista = listarBiblioteca().map((x) => (x.id === l.id ? { ...x, pedidos: [...new Set([...(x.pedidos ?? []), pedido])] } : x))
    guardar(indice(), JSON.stringify(lista, null, 2))
    return lista.find((x) => x.id === l.id) ?? l
  } finally {
    rmSync(temporal, { force: true })
  }
}

/** Las variantes bajadas solo para comparar (kit.py letra-de): aparte de «Mis letras», para no llenarla de candidatas. */
const carpetaPrueba = () => join(app.getPath('userData'), 'letras-prueba')

/**
 * Una variante de Google Fonts para comparar con la letra de una referencia: se baja una vez a una carpeta aparte (la
 * próxima vez, sin red) y NO entra en «Mis letras». La que gane se trae después con `traerGoogle`.
 */
export async function probarGoogle(familia: string, peso = 400, cursiva = false): Promise<string> {
  const pesoOk = Math.max(100, Math.min(900, Math.round(peso / 100) * 100))
  const archivo = `${norm(familia.trim()).replace(/[^a-z0-9]+/g, '-')}-${pesoOk}${cursiva ? 'i' : ''}.ttf`
  const ruta = join(carpetaPrueba(), archivo)
  if (existsSync(ruta)) return ruta
  const { bytes } = await bajarDeGoogle(familia, pesoOk, cursiva)
  mkdirSync(carpetaPrueba(), { recursive: true })
  const temporal = `${ruta}.bajando`
  writeFileSync(temporal, bytes)
  if (!leerLetra(temporal)) {
    rmSync(temporal, { force: true })
    throw new Error('Lo que bajé no es una letra que se pueda usar.')
  }
  renameSync(temporal, ruta)
  return ruta
}

// ===== Para el kit del agente =====

/** Si `ruta` queda dentro de `raiz` una vez resueltos los enlaces de las dos (false si alguna no existe). */
export function dentroReal(raiz: string, ruta: string): boolean {
  try {
    const r = relative(realpathSync(raiz), realpathSync(ruta))
    return Boolean(r) && !r.startsWith('..') && !isAbsolute(r)
  } catch {
    return false
  }
}

/** Si dos rutas reales son la misma (en Windows, sin distinguir mayúsculas). */
function mismaRuta(a: string, b: string): boolean {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}

/** Lo que el kit pide (`kit.py letra`): sin nada, «Mis letras»; con `consulta`, familias de Google; con `familia`, esa letra. */
export interface PedidoLetraKit {
  /** La carpeta de trabajo de la creación: ahí se copia la letra (en `fuentes/`). */
  base: string
  /** Si se da, la copia tiene que quedar dentro de esta carpeta (las creaciones), con los enlaces ya resueltos. */
  raiz?: string
  /** Qué carpeta era `base` (disco e inodo) cuando se comprobó la contraseña: si después es otra, no se escribe. */
  carpeta?: { dev: bigint; ino: bigint }
  consulta?: string
  familia?: string
  peso?: number
  cursiva?: boolean
  /** Solo para comparar (kit.py letra-de): la variante va a `<base>/fuentes/prueba/` y no entra en «Mis letras». */
  probar?: boolean
  /** La que ganó la comparación: entra en «Mis letras» ese mismo archivo (no otra de la misma familia y grosor). */
  incorporar?: boolean
}

/**
 * La letra que el agente necesita para copiar una referencia, sin pintar el texto en una imagen: si ya está en «Mis letras»
 * se copia de ahí; si no, se baja de Google Fonts (y queda en «Mis letras» para siempre). Si no es libre, devuelve las más
 * parecidas para que elija. La copia va a `<base>/fuentes/`, y su ruta relativa es la que va en `"fuente"` de la receta.
 */
export async function letraParaKit(p: PedidoLetraKit): Promise<Record<string, unknown>> {
  // El peso y la cursiva que declara cada archivo (la importación pudo guardar 400 para una Bold): el listado y la copia dicen lo mismo.
  const real = (l: LetraBiblioteca) => {
    const info = existsSync(rutaLetraBiblioteca(l)) ? leerLetra(rutaLetraBiblioteca(l)) : null
    return { info, peso: info?.peso ?? l.peso, cursiva: info ? info.cursiva : !!l.cursiva }
  }
  const fichas = () =>
    listarBiblioteca().map((l) => {
      const r = real(l)
      return { id: l.id, familia: l.familia, peso: r.peso, ...(r.cursiva ? { cursiva: true } : {}) }
    })
  const consulta = p.consulta?.trim()
  if (consulta) return { familias: await buscarGoogle(consulta, 10) }
  const familia = p.familia?.trim()
  if (!familia) return { mis_letras: fichas() }
  // La carpeta de trabajo tiene que seguir siendo la misma que se autorizó (no otra puesta en su lugar con un enlace).
  const mismaCarpeta = () => {
    if (!p.carpeta) return
    let ahora: { dev: bigint; ino: bigint } | null = null
    try {
      ahora = statSync(p.base, { bigint: true })
    } catch {
      ahora = null
    }
    if (!ahora || ahora.dev !== p.carpeta.dev || ahora.ino !== p.carpeta.ino) throw new Error('La carpeta de trabajo cambió mientras traía la letra: no la dejo ahí.')
  }
  // Copia un archivo de letra a `<base>/fuentes/<sub>`: con los enlaces resueltos, en el momento de escribir, la copia no
  // puede salir de las creaciones. Devuelve la ruta relativa a `base`.
  const copiarArchivo = (origen: string, archivo: string, sub = '') => {
    mismaCarpeta()
    if (p.raiz && !dentroReal(p.raiz, p.base)) throw new Error('La letra se copia dentro de la carpeta de trabajo de la creación.')
    if (basename(archivo) !== archivo || archivo.startsWith('.')) throw new Error('El nombre de la letra no es un nombre de archivo.')
    const partes = ['fuentes', ...(sub ? [sub] : [])]
    // Una carpeta cada vez, mirando dónde queda antes de crear la siguiente: un enlace ya puesto no hace crear nada fuera.
    let dir = p.base
    for (const parte of partes) {
      dir = join(dir, parte)
      try {
        mkdirSync(dir)
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      }
      mismaCarpeta()
      if (p.raiz && (!dentroReal(p.raiz, dir) || !dentroReal(p.base, dir))) throw new Error('La carpeta fuentes/ apunta fuera de la creación.')
      // Cada parte tiene que ser una carpeta de verdad, sin enlaces (ni a otra carpeta de la misma creación, como entrada/
      // con los originales).
      if (p.raiz && !mismaRuta(realpathSync(dir), join(realpathSync(p.base), ...partes.slice(0, partes.indexOf(parte) + 1))))
        throw new Error('La carpeta fuentes/ es un enlace: no copio la letra ahí.')
    }
    const dirReal = realpathSync(dir)
    // Qué carpeta es la de destino (disco e inodo).
    const fijaDir = statSync(dirReal, { bigint: true })
    const destino = join(dirReal, archivo)
    // lstat sin existsSync: un enlace que no apunta a nada también cuenta (existsSync lo da por inexistente y la copia lo seguiría).
    const esEnlace = (ruta: string) => {
      try {
        return lstatSync(ruta).isSymbolicLink()
      } catch {
        return false
      }
    }
    if (esEnlace(destino)) throw new Error('El destino de la letra es un enlace: no la copio ahí.')
    // Sin hueco entre mirar y escribir: se entra en la carpeta de destino y se comprueba que es la misma de antes. Desde ahí
    // la copia y el cambio de nombre van por nombre suelto, dentro de esa carpeta (el proceso la tiene abierta por su
    // identidad): aunque alguien cambie la ruta por un enlace a otro sitio en ese instante, la letra cae en esta carpeta y en
    // ninguna otra. Todo es síncrono: ningún otro código del proceso corre mientras se está dentro.
    const antes = process.cwd()
    const temporal = `.${randomUUID()}.parte`
    process.chdir(dirReal)
    try {
      const aqui = statSync('.', { bigint: true })
      if (aqui.dev !== fijaDir.dev || aqui.ino !== fijaDir.ino) throw new Error('La carpeta fuentes/ cambió mientras copiaba: no dejo la letra ahí.')
      // Ya dentro, dónde está de verdad esta carpeta: si la ruta se cambió por un enlace justo antes de entrar, aquí se ve
      // (a partir de ahora la carpeta en la que se escribe no puede ser otra).
      mismaCarpeta()
      // Con la contraseña (`carpeta`), `base` es la ruta real que la pasó: se compara con esa, no con la que tenga ahora.
      const esperada = join(p.carpeta ? p.base : realpathSync(p.base), ...partes)
      if (p.raiz && !mismaRuta(realpathSync('.'), esperada)) throw new Error('La carpeta fuentes/ cambió mientras copiaba: no dejo la letra ahí.')
      try {
        copyFileSync(origen, temporal, constants.COPYFILE_EXCL)
        renameSync(temporal, archivo)
      } catch (e) {
        rmSync(temporal, { force: true })
        throw e
      }
    } finally {
      process.chdir(antes)
    }
    return [...partes, archivo].join('/')
  }
  const copiar = (l: LetraBiblioteca, medido?: { peso: number; cursiva: boolean }) => {
    copiarArchivo(rutaLetraBiblioteca(l), l.archivo)
    // El peso y la cursiva que declara el archivo (si se leyeron), no los que guardó la importación.
    const peso = medido?.peso ?? l.peso
    const cursiva = medido ? medido.cursiva : !!l.cursiva
    return { fuente: `fuentes/${l.archivo}`, familia: l.familia, id: l.id, peso, ...(cursiva ? { cursiva: true } : {}), en_mis_letras: true }
  }
  if (p.probar) {
    const pesoPedido = typeof p.peso === 'number' ? p.peso : 400
    try {
      const ruta = await probarGoogle(familia, pesoPedido, p.cursiva === true)
      const info = leerLetra(ruta)
      const archivo = ruta.split(/[\\/]/).pop() as string
      return { fuente: copiarArchivo(ruta, archivo, 'prueba'), familia, peso: info?.peso ?? pesoPedido, ...(info?.cursiva ? { cursiva: true } : {}), prueba: true }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }
  if (p.incorporar) {
    // El archivo que se midió (ya está en la carpeta de pruebas, sin red): «Mis letras» lo reconoce por su contenido, así que
    // solo reutiliza una entrada si es ese mismo archivo.
    const pesoPedido = typeof p.peso === 'number' ? p.peso : 400
    try {
      const ruta = await probarGoogle(familia, pesoPedido, p.cursiva === true)
      const info = leerLetra(ruta)
      const l = agregarABiblioteca(ruta, info?.peso ?? pesoPedido)
      if (!l) throw new Error('Lo que bajé no es una letra que se pueda usar.')
      return { ...copiar(l, { peso: info?.peso ?? l.peso, cursiva: info ? info.cursiva : !!l.cursiva }), de: 'Google Fonts' }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }
  // Ya está en «Mis letras» (traída antes o del equipo del usuario): sin red. Con el grosor pedido si lo hay.
  // El nombre que guarda el archivo puede traer el estilo («Pacifico Regular», «Playfair Display Bold Italic»): se compara
  // con la familia que declara el archivo (sin el estilo) y con el grosor y la cursiva que declara.
  const base = (x: string) => norm(x).replace(/\s+(regular|book|normal|roman)$/, '').trim()
  const mias = listarBiblioteca()
    .map((l) => {
      const { info, peso, cursiva } = real(l)
      return { l, familias: [l.familia, info?.familiaBase].filter((x): x is string => Boolean(x)).map(base), peso, cursiva }
    })
    .filter((x) => x.familias.includes(base(familia)))
  const pesoPedido = typeof p.peso === 'number' ? Math.round(p.peso / 100) * 100 : 400
  const mia =
    mias.find((x) => x.peso === pesoPedido && x.cursiva === !!p.cursiva) ??
    (typeof p.peso === 'number' || p.cursiva ? undefined : (mias.find((x) => !x.cursiva) ?? mias[0]))
  if (mia) return { ...copiar(mia.l, { peso: mia.peso, cursiva: mia.cursiva }), de: 'mis letras' }
  try {
    // Google puede devolver otra variante (400 si no hay 700): la respuesta dice el peso que declara el archivo bajado.
    const g = await traerGoogle(familia, pesoPedido, p.cursiva === true)
    const r = real(g)
    return { ...copiar(g, { peso: r.peso, cursiva: r.cursiva }), de: 'Google Fonts' }
  } catch (e) {
    // No es libre (o no se llama así): las más parecidas por nombre, para elegir una.
    const parecidas = await buscarGoogle(familia, 6).catch(() => [])
    return { error: e instanceof Error ? e.message : String(e), parecidas }
  }
}
