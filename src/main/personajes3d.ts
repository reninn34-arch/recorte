import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { carpetaModelos } from './modelos3d'
import { rutaScriptPython } from './transcribir'

/**
 * Los personajes 3D propios: un .glb con su esqueleto y sus animaciones (de Blender, Mixamo, Meshy…) entra a la biblioteca
 * de modelos con el mismo formato que los demás (modelo.js + ficha.json + vista.jpg), así lo usan el director 3D, los
 * agentes y cualquier video. Aquí solo se lee el archivo; quien lo dibuja es python/motor3d/personaje-glb.js.
 */

const MAX_MB = 80
const ID = /^[a-z0-9][a-z0-9-]{0,40}$/

export interface AccionPersonaje {
  duracion: number
  /** Termina donde empieza: se puede repetir sin que se note. */
  repite: boolean
}

export interface FichaPersonaje {
  tipo: 'personaje'
  nombre: string
  descripcion: string
  etiquetas: string[]
  acciones: Record<string, AccionPersonaje>
  /** De qué archivo es cada animación que vino aparte. */
  aparte: number
  /** Sus expresiones: una imagen con todas en rejilla y dónde va en la textura (las usa el taller 3D). */
  caras?: { imagen: string; nombres: string[]; zona: [number, number, number, number]; columnas?: number; filas?: number; material?: string; parpadeo?: string; abiertos?: string[] }
  /** Qué cara pone cada animación: [segundo, cara]. */
  gestos?: Record<string, [number, string][]>
}

export interface PersonajePropio extends FichaPersonaje {
  id: string
  carpeta: string
}

export interface FichaEscenario {
  tipo: 'escenario'
  nombre: string
  descripcion: string
  etiquetas: string[]
  /** El color del cielo (o de lo que se vea detrás). */
  cielo: string
}

export interface EscenarioPropio extends FichaEscenario {
  id: string
  carpeta: string
}

export type Modelo3dPropio = PersonajePropio | EscenarioPropio

/** El id de una animación. Igual que `idDe` de python/motor3d/personaje-glb.js: los dos tienen que dar lo mismo. */
export const idAnimacion = (s: string): string =>
  s.replace(/^.*\|/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

interface Gltf {
  asset?: { version?: string }
  skins?: unknown[]
  meshes?: { primitives?: { attributes?: Record<string, number> }[] }[]
  scene?: number
  scenes?: { nodes?: number[] }[]
  nodes?: { name?: string; mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[]
  buffers?: { uri?: string }[]
  images?: { uri?: string }[]
  extensionsRequired?: string[]
  bufferViews?: { byteOffset?: number; byteStride?: number }[]
  accessors?: { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; min?: number[]; max?: number[] }[]
  animations?: { name?: string; channels: { sampler: number; target: { path: string; node?: number } }[]; samplers: { input: number; output: number; interpolation?: string }[] }[]
}

/** Lo que mide la escena de un glTF (ancho, alto, fondo), en reposo. */
function medidasDe(j: Gltf): [number, number, number] {
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  const por = (a: number[], b: number[]) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + (i % 4)] * b[Math.floor(i / 4) * 4 + k], 0))
  const propia = (n: NonNullable<Gltf['nodes']>[number]): number[] => {
    if (n.matrix) return n.matrix
    const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1]
    const [sx, sy, sz] = n.scale ?? [1, 1, 1]
    const [tx, ty, tz] = n.translation ?? [0, 0, 0]
    return [
      (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
      2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
      2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
      tx, ty, tz, 1
    ]
  }
  const ver = (i: number, padre: number[], hondo: number) => {
    const n = j.nodes?.[i]
    if (!n || hondo > 60) return
    const m = por(padre, propia(n))
    for (const p of n.mesh === undefined ? [] : (j.meshes?.[n.mesh]?.primitives ?? [])) {
      const a = j.accessors?.[p.attributes?.POSITION ?? -1]
      if (!a?.min || !a.max) continue
      for (let c = 0; c < 8; c++) {
        const v = [0, 1, 2].map((e) => (c & (1 << e) ? a.max! : a.min!)[e])
        for (let e = 0; e < 3; e++) {
          const x = m[e] * v[0] + m[4 + e] * v[1] + m[8 + e] * v[2] + m[12 + e]
          lo[e] = Math.min(lo[e], x)
          hi[e] = Math.max(hi[e], x)
        }
      }
    }
    for (const h of n.children ?? []) ver(h, m, hondo + 1)
  }
  for (const r of j.scenes?.[j.scene ?? 0]?.nodes ?? []) ver(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 0)
  return Number.isFinite(lo[0]) ? [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] : [0, 0, 0]
}

/** Lee un .glb por dentro. Lanza un error que dice cómo arreglarlo si no sirve. */
export function leerGlb(ruta: string): { animaciones: ({ nombre: string } & AccionPersonaje)[]; huesos: number; mallas: number; nodos: Set<string>; medidas: [number, number, number] } {
  if (!existsSync(ruta)) throw new Error(`No encuentro «${ruta}».`)
  if (extname(ruta).toLowerCase() !== '.glb') throw new Error('El personaje tiene que ser un archivo .glb. Si lo tienes en .fbx, .blend, .gltf u otro, expórtalo a glTF Binario (.glb) desde Blender, con sus animaciones.')
  if (statSync(ruta).size > MAX_MB * 1024 * 1024) throw new Error(`Pesa más de ${MAX_MB} MB. Achica sus texturas (2048 basta) y vuelve a exportarlo.`)
  const b = readFileSync(ruta)
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67 || b.readUInt32LE(4) !== 2) throw new Error('Ese archivo no es un .glb válido (glTF 2).')
  const largo = b.readUInt32LE(12)
  let j: Gltf
  try {
    j = JSON.parse(b.subarray(20, 20 + largo).toString('utf8')) as Gltf
  } catch {
    throw new Error('Ese .glb está dañado: no se puede leer.')
  }
  const fuera = [...(j.buffers ?? []), ...(j.images ?? [])].some((x) => x.uri && !x.uri.startsWith('data:'))
  if (fuera) throw new Error('Ese .glb usa archivos sueltos. Expórtalo con todo dentro (texturas incluidas).')
  const comprimido = (j.extensionsRequired ?? []).filter((x) => /draco|meshopt|basisu/i.test(x))
  if (comprimido.length) throw new Error(`Ese .glb está comprimido (${comprimido.join(', ')}). Expórtalo sin compresión.`)
  const bin = 20 + largo + 8
  /** Los números de un fotograma de una pista (sin normalizar: solo se comparan entre sí). */
  const valor = (acc: number, i: number): number[] => {
    const a = j.accessors?.[acc]
    const v = a?.bufferView !== undefined ? j.bufferViews?.[a.bufferView] : undefined
    if (!a || !v || a.componentType !== 5126) return []
    const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type] ?? 0
    const desde = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * (v.byteStride ?? n * 4)
    return desde + n * 4 <= b.length ? Array.from({ length: n }, (_, k) => b.readFloatLE(desde + k * 4)) : []
  }
  const animaciones = (j.animations ?? []).map((a, i) => {
    let duracion = 0
    let salto = 0
    for (const c of a.channels) {
      const s = a.samplers[c.sampler]
      const entrada = j.accessors?.[s.input]
      duracion = Math.max(duracion, entrada?.max?.[0] ?? 0)
      if (c.target.path !== 'rotation' || !entrada || s.interpolation === 'CUBICSPLINE') continue
      const [p, u] = [valor(s.output, 0), valor(s.output, entrada.count - 1)]
      // dos giros iguales pueden venir con el signo cambiado
      if (p.length === 4 && u.length === 4) salto = Math.max(salto, 1 - Math.abs(p[0] * u[0] + p[1] * u[1] + p[2] * u[2] + p[3] * u[3]))
    }
    return { nombre: a.name || `animacion-${i + 1}`, duracion: Math.round(duracion * 1000) / 1000, repite: salto < 0.012 }
  }).filter((a) => a.duracion > 0)
  return { animaciones, huesos: (j.skins ?? []).length, mallas: (j.meshes ?? []).length, nodos: new Set((j.nodes ?? []).map((n) => n.name ?? '')), medidas: medidasDe(j) }
}

/** Los personajes, objetos y escenarios propios de la biblioteca. */
export function listarModelos3d(biblioteca: string = carpetaModelos()): Modelo3dPropio[] {
  if (!existsSync(biblioteca)) return []
  return readdirSync(biblioteca).flatMap((id): Modelo3dPropio[] => {
    try {
      const carpeta = join(biblioteca, id)
      const f = JSON.parse(readFileSync(join(carpeta, 'ficha.json'), 'utf8')) as FichaPersonaje | FichaEscenario
      return (f.tipo === 'personaje' || f.tipo === 'escenario') && ID.test(id) && existsSync(join(carpeta, 'modelo.glb')) ? [{ ...f, id, carpeta }] : []
    } catch {
      return []
    }
  })
}

export const listarPersonajes = (biblioteca?: string): PersonajePropio[] => listarModelos3d(biblioteca).filter((m): m is PersonajePropio => m.tipo === 'personaje')

/** Borra uno propio. Los que trae Obsicut y los de otros videos no se tocan. */
export function borrarModelo3d(id: string, biblioteca: string = carpetaModelos()): boolean {
  const m = listarModelos3d(biblioteca).find((x) => x.id === id)
  if (!m) return false
  rmSync(m.carpeta, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
  return true
}

/** La carpeta nueva de un modelo, o un error si el nombre no sirve o ya está. */
function estrenar(pedido: string, reemplazar: boolean, biblioteca: string): { id: string; nombre: string; carpeta: string; vaciar: () => void } {
  const nombre = pedido.replace(/\s+/g, ' ').trim().slice(0, 60)
  const id = idAnimacion(nombre).slice(0, 40)
  if (!ID.test(id)) throw new Error('Ponle un nombre con letras o números.')
  const carpeta = join(biblioteca, id)
  if (existsSync(carpeta)) {
    if (!reemplazar) throw new Error(`Ya hay un modelo «${id}» en la biblioteca. Usa otro nombre o, si el usuario quiere cambiarlo, reemplazar: true.`)
    if (!listarModelos3d(biblioteca).some((m) => m.id === id)) throw new Error(`«${id}» es un modelo de otro video, no uno propio: usa otro nombre.`)
  }
  return { id, nombre, carpeta, vaciar: () => (rmSync(carpeta, { recursive: true, force: true }), mkdirSync(carpeta, { recursive: true })) }
}

/**
 * Trae un escenario: un .glb con todo un lugar, que en escena_3d se usa como "ambiente". El de Blender ya viene a escala; uno
 * de fuera que quede enano o gigante se ajusta a unos 24 de ancho (un personaje mide 1.4).
 */
export function traerEscenario(
  datos: { ruta: string; nombre: string; descripcion?: string; cielo?: string; escala?: number; frente?: number; sube?: number; reemplazar?: boolean },
  biblioteca: string = carpetaModelos()
): EscenarioPropio {
  const glb = leerGlb(datos.ruta)
  if (!glb.mallas) throw new Error('Ese .glb no tiene nada que dibujar.')
  const { id, nombre, carpeta, vaciar } = estrenar(datos.nombre, datos.reemplazar === true, biblioteca)
  const num = (v: unknown, si: number) => (typeof v === 'number' && Number.isFinite(v) ? v : si)
  const ancho = Math.max(glb.medidas[0], glb.medidas[2])
  const escala = num(datos.escala, 0) > 0 ? (datos.escala as number) : ancho > 0 && (ancho < 5 || ancho > 150) ? Math.round((24 / ancho) * 1e5) / 1e5 : 1
  const molde = readFileSync(join(rutaScriptPython('motor3d'), 'escenario-glb.js'), 'utf8')
    .replace('const ESCALA = 1', `const ESCALA = ${escala}`)
    .replace('const FRENTE = 0', `const FRENTE = ${num(datos.frente, 0)}`)
    .replace('const SUBE = 0', `const SUBE = ${num(datos.sube, 0)}`)
  vaciar()
  copyFileSync(datos.ruta, join(carpeta, 'modelo.glb'))
  writeFileSync(join(carpeta, 'modelo.js'), molde, 'utf8')
  const ficha: FichaEscenario = {
    tipo: 'escenario',
    nombre,
    descripcion: datos.descripcion?.trim().slice(0, 300) || 'Escenario propio.',
    etiquetas: ['escenario', id],
    cielo: /^#[0-9a-f]{6}$/i.test(datos.cielo ?? '') ? (datos.cielo as string) : '#cfe4f5'
  }
  writeFileSync(join(carpeta, 'ficha.json'), JSON.stringify(ficha, null, 1), 'utf8')
  return { ...ficha, id, carpeta }
}

/**
 * Trae un personaje a la biblioteca. `animaciones`: más .glb con el mismo esqueleto y una animación cada uno (Mixamo).
 * Con `reemplazar`, cambia el que ya había con ese nombre.
 */
export function traerPersonaje(
  datos: { ruta: string; nombre: string; animaciones?: string[]; frente?: number; descripcion?: string; reemplazar?: boolean; gestos?: Record<string, [number, string][]>; repite?: Record<string, boolean> },
  biblioteca: string = carpetaModelos()
): PersonajePropio {
  const { id, nombre, carpeta, vaciar } = estrenar(datos.nombre, datos.reemplazar === true, biblioteca)
  // Al cambiarlo (p. ej. con una animación nueva) se queda con lo suyo: sus caras, sus gestos y los archivos que las traen.
  let antes: Partial<FichaPersonaje> = {}
  const suyos = new Map<string, Buffer>()
  if (existsSync(join(carpeta, 'ficha.json'))) {
    try { antes = JSON.parse(readFileSync(join(carpeta, 'ficha.json'), 'utf8')) } catch { antes = {} }
    for (const f of readdirSync(carpeta)) if (!/^(modelo(\.\d+)?\.glb|modelo\.js|ficha\.json|vista\.jpg)$/i.test(f) && statSync(join(carpeta, f)).isFile()) suyos.set(f, readFileSync(join(carpeta, f)))
  }
  const principal = leerGlb(datos.ruta)
  if (!principal.mallas) throw new Error('Ese .glb no tiene ningún cuerpo que dibujar (solo huesos o animaciones).')
  const aparte = (datos.animaciones ?? []).slice(0, 40)
  const otros = aparte.map((r) => {
    const g = leerGlb(r)
    if (!g.animaciones.length) throw new Error(`«${r}» no trae ninguna animación.`)
    const comunes = [...g.nodos].filter((n) => n && principal.nodos.has(n)).length
    if (comunes < Math.min(5, principal.nodos.size)) throw new Error(`«${r}» es de otro esqueleto: sus huesos no se llaman como los de «${nombre}».`)
    // Mixamo llama a todas igual («mixamo.com»): el nombre bueno es el del archivo.
    if (g.animaciones.length === 1) g.animaciones[0].nombre = r.replace(/^.*[\\/]/, '').replace(/\.glb$/i, '')
    return g
  })
  const nombres: string[] = []
  const acciones: Record<string, AccionPersonaje> = {}
  for (const a of [...principal.animaciones, ...otros.flatMap((g) => g.animaciones)]) {
    const de = idAnimacion(a.nombre) || 'animacion'
    let clave = de
    for (let n = 2; acciones[clave]; n++) clave = `${de}-${n}`
    nombres.push(clave)
    const dijo = datos.repite?.[a.nombre]
    acciones[clave] = { duracion: a.duracion, repite: typeof dijo === 'boolean' ? dijo : a.repite }
  }
  const molde = readFileSync(join(rutaScriptPython('motor3d'), 'personaje-glb.js'), 'utf8')
  const frente = Number.isFinite(datos.frente) ? Math.round(datos.frente as number) : 0
  const modelo = molde
    .replace('const APARTE = 0', `const APARTE = ${aparte.length}`)
    .replace('const FRENTE = 0', `const FRENTE = ${frente}`)
    .replace('const NOMBRES = []', `const NOMBRES = ${JSON.stringify(nombres)}`)
  vaciar()
  copyFileSync(datos.ruta, join(carpeta, 'modelo.glb'))
  aparte.forEach((r, i) => copyFileSync(r, join(carpeta, `modelo.${i + 1}.glb`)))
  writeFileSync(join(carpeta, 'modelo.js'), modelo, 'utf8')
  for (const [f, b] of suyos) writeFileSync(join(carpeta, f), b)
  const gestos = { ...(antes.gestos ?? {}), ...Object.fromEntries(Object.entries(datos.gestos ?? {}).map(([k, v]) => [idAnimacion(k) || k, v])) }
  const ficha: FichaPersonaje = {
    tipo: 'personaje',
    nombre,
    descripcion: datos.descripcion?.trim().slice(0, 300) || antes.descripcion || `Personaje propio${principal.huesos ? ' con esqueleto' : ''}.`,
    etiquetas: antes.etiquetas?.length ? antes.etiquetas : ['personaje', id],
    acciones,
    aparte: aparte.length,
    ...(antes.caras ? { caras: antes.caras } : {}),
    ...(Object.keys(gestos).length ? { gestos } : {})
  }
  writeFileSync(join(carpeta, 'ficha.json'), JSON.stringify(ficha, null, 1), 'utf8')
  return { ...ficha, id, carpeta }
}

/** Una línea por modelo, para el agente. */
export function textoPersonajes(lista: Modelo3dPropio[]): string {
  return lista.map((p) => p.tipo === 'escenario' ? `- ${p.id}: ${p.nombre}. ${p.descripcion} Escenario ("ambiente": "${p.id}").` : `- ${p.id}: ${p.nombre}. ${p.descripcion} Acciones: ${Object.entries(p.acciones).map(([id, a]) => `${id} (${a.duracion.toFixed(1)} s${a.repite ? ', se repite' : ''})`).join(', ') || 'ninguna'}.`).join('\n')
}
