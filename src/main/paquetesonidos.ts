import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { rutaScriptPython } from './transcribir'

/**
 * El «Paquete de sonidos»: miles de efectos que trae Obsicut en `python/sonidos-paquetes/` (MP3 mono + `catalogo.json`, hecho
 * con scripts/biblioteca-paquetes.py). Son demasiados para listarlos enteros (menú o prompt del agente): se buscan por
 * categoría o por palabras, en español o en inglés.
 */

export interface SonidoPaquete {
  id: string
  nombre: string
  categoria: string
  sub?: string
  duracion: number
  /** El nombre original limpio (en inglés), para buscar. */
  en?: string
}

let cache: { legible: boolean; lista: SonidoPaquete[]; porId: Map<string, SonidoPaquete>; texto: string[] } | null = null

/** Minúsculas y sin tildes, para buscar «explosion» y encontrar «Explosión». */
const plano = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function cargar(): NonNullable<typeof cache> {
  if (cache) return cache
  let lista: SonidoPaquete[] = []
  let legible = true
  try {
    const crudo = JSON.parse(readFileSync(rutaScriptPython(join('sonidos-paquetes', 'catalogo.json')), 'utf8')) as unknown
    if (Array.isArray(crudo)) {
      lista = crudo.filter(
        (x): x is SonidoPaquete =>
          !!x && typeof x === 'object' && typeof x.id === 'string' && /^[a-z0-9][a-z0-9-]{0,40}$/.test(x.id) && typeof x.nombre === 'string' && typeof x.categoria === 'string' && typeof x.duracion === 'number'
      )
    }
  } catch (e) {
    // Sin paquete (o roto): la biblioteca queda con los sonidos de siempre. Que no exista no es un fallo; que no se pueda leer, sí.
    legible = (e as NodeJS.ErrnoException)?.code === 'ENOENT'
  }
  cache = {
    legible,
    lista,
    porId: new Map(lista.map((s) => [s.id, s])),
    texto: lista.map((s) => plano(`${s.nombre} ${s.en ?? ''} ${s.categoria} ${s.sub ?? ''}`))
  }
  return cache
}

export function categoriasPaquete(): { categoria: string; cantidad: number }[] {
  const cuenta = new Map<string, number>()
  for (const s of cargar().lista) cuenta.set(s.categoria, (cuenta.get(s.categoria) ?? 0) + 1)
  return [...cuenta].map(([categoria, cantidad]) => ({ categoria, cantidad })).sort((a, b) => a.categoria.localeCompare(b.categoria, 'es'))
}

/** El catálogo entero (para buscar en él junto con los demás sonidos). */
export const sonidosPaquete = (): SonidoPaquete[] => cargar().lista

/** Los que tienen todas las palabras (en el nombre, el original en inglés, la categoría o la subcategoría) y están en la categoría. */
export function buscarPaquete(texto: string, categoria = '', limite = 60): { total: number; sonidos: SonidoPaquete[] } {
  const { lista, texto: planos } = cargar()
  const palabras = plano(texto).split(/\s+/).filter(Boolean)
  const sonidos: SonidoPaquete[] = []
  let total = 0
  for (let i = 0; i < lista.length; i++) {
    if (categoria && lista[i].categoria !== categoria) continue
    if (!palabras.every((p) => planos[i].includes(p))) continue
    total++
    if (sonidos.length < limite) sonidos.push(lista[i])
  }
  return { total, sonidos }
}

/** ¿Es este id de un sonido del paquete? (un sonido propio no puede quitarle el id). */
export const esIdPaquete = (id: string): boolean => cargar().porId.has(id)

/** ¿Se pudo comprobar qué ids son del paquete? (falso si el catálogo existe pero no se pudo leer o tiene un formato roto). */
export const paqueteComprobable = (): boolean => cargar().legible

/** Dónde está el audio de un sonido del paquete por su id; null si no está en el catálogo o falta el archivo. */
export function rutaSonidoPaquete(id: string): { ruta: string; nombre: string } | null {
  const s = cargar().porId.get(id)
  if (!s) return null
  const ruta = rutaScriptPython(join('sonidos-paquetes', `${s.id}.mp3`))
  return existsSync(ruta) ? { ruta, nombre: s.nombre } : null
}

/** Para el agente: de qué hay y cómo buscarlo (la lista entera no cabe). */
export function textoPaquete(): string {
  const cats = categoriasPaquete()
  if (!cats.length) return ''
  const total = cats.reduce((n, c) => n + c.cantidad, 0)
  return (
    `Paquete de sonidos (${total} más, buscables): ${cats.map((c) => `${c.categoria} (${c.cantidad})`).join(', ')}. ` +
    'Búscalos con buscar_sonidos (por palabras en español o inglés y/o por categoría); el id que devuelve vale en anadir_sonido. Los que dicen «hecho con IA» o «hecho con código» no son grabaciones: úsalos solo si no hay otro que sirva.'
  )
}

/** Un resultado de búsqueda, en palabras. */
export function textoBusquedaPaquete(texto: string, categoria: string): string {
  const { total, sonidos } = buscarPaquete(texto, categoria, 25)
  if (!total) return 'No hay sonidos con eso. Prueba con otras palabras (español o inglés) o mira las categorías en ver_sonidos.'
  const lineas = sonidos.map((s) => `  ${s.id}: ${s.nombre}${s.en && s.en.toLowerCase() !== s.nombre.toLowerCase() ? ` (${s.en})` : ''} · ${s.categoria}${s.sub ? ` / ${s.sub}` : ''} · ${s.duracion.toFixed(1)} s`)
  return `${total} sonidos${total > sonidos.length ? ` (los primeros ${sonidos.length})` : ''}:\n${lineas.join('\n')}`
}
