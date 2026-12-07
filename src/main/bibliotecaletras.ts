import { app } from 'electron'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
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

/**
 * Baja una letra de Google Fonts (el grosor y el estilo que se piden; si la familia no lo tiene, el normal) y la guarda en la
 * biblioteca. Si ya la tenía, no vuelve a bajarla.
 */
export async function traerGoogle(familia: string, peso = 400, cursiva = false): Promise<LetraBiblioteca> {
  const limpia = familia.trim()
  if (!/^[\p{L}\p{N} ]{2,60}$/u.test(limpia)) throw new Error('El nombre de la letra no es válido (solo letras, números y espacios).')
  const pesoPedido = Math.max(100, Math.min(900, Math.round(peso / 100) * 100))
  const pedido = `${norm(limpia)}|${pesoPedido}|${cursiva ? 'i' : 'n'}`
  // Ya la bajó antes: sin red.
  const guardada = listarBiblioteca().find((l) => l.pedidos?.includes(pedido))
  if (guardada) return guardada
  const catalogoFamilias = await cargarCatalogo()
  const oficial = [...catalogoFamilias.keys()].find((f) => norm(f) === norm(limpia))
  if (!oficial) throw new Error(`«${limpia}» no es una letra de Google Fonts. Búscala con buscar_letra.`)
  const pesoOk = pesoPedido
  const nombre = encodeURIComponent(oficial).replace(/%20/g, '+')
  const variantes = [`family=${nombre}:ital,wght@${cursiva ? 1 : 0},${pesoOk}`, `family=${nombre}:wght@${pesoOk}`, `family=${nombre}`]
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
