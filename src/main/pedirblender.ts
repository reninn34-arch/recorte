import { copyFileSync, cpSync, existsSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { correrBlender, exigirBlender, guiaBlender, hojaDe, threejsAGlb, type ResultadoBlender } from './blender'
import { idAnimacion, listarModelos3d, traerEscenario, traerPersonaje, type PersonajePropio } from './personajes3d'

/**
 * Un pedido de un agente para crear algo con Blender, venga por la herramienta `blender` (el chat del editor y los agentes
 * conectados) o por `kit.py blender` (el que crea videos desde cero): la misma guía, los mismos límites y la misma biblioteca.
 */

type Avisar = (pct: number, texto?: string) => void

export interface PedidoABlender {
  codigo?: string
  tipo?: string
  nombre?: string
  descripcion?: string
  guardar?: boolean
  reemplazar?: boolean
  continuar?: boolean
  /** Un archivo 3D del que partir, o el id de uno de la biblioteca. */
  importa?: string
  /** Un módulo de Three.js que exporta crear(THREE). */
  threejs?: string
  hacer?: string
  formato?: string
}

export interface RespuestaBlender {
  texto: string
  /** Las imágenes en una hoja. */
  hoja?: string
  video?: string
  /** El id en la biblioteca 3D, si se guardó. */
  modelo?: string
}

export const SIN_PERMISO_BLENDER =
  'El usuario todavía no permitió usar Blender. Dile que lo encienda en Ajustes → Equipo y herramientas → Crear en 3D con Blender (es una decisión suya: los agentes corren scripts en su equipo). Mientras, las escenas 3D funcionan sin Blender.'

export const slugBlender = (nombre: string | undefined): string => idAnimacion(nombre ?? '').slice(0, 40) || 'modelo'

/** `raiz`: donde trabaja (una carpeta por nombre, para poder seguir con `continuar`). */
export async function pedirABlender(p: PedidoABlender, raiz: string, avisar: Avisar = () => {}): Promise<RespuestaBlender> {
  exigirBlender()
  const codigo = p.codigo ?? ''
  if (!codigo.trim() && !p.threejs && !p.importa && !p.continuar) return { texto: guiaBlender() }
  if (codigo.length > 200_000) throw new Error('El script es demasiado largo: hazlo por partes con "continuar".')
  const tipo = p.tipo === 'escenario' || p.tipo === 'objeto' ? p.tipo : 'personaje'
  let importa = p.importa ?? ''
  // Un personaje de la biblioteca: se abre en Blender y, al guardar con su mismo nombre (o sin nombre), se le suma lo hecho
  // (animaciones nuevas, gestos) conservando sus caras.
  let suyo: PersonajePropio | undefined
  if (importa && !existsSync(importa)) {
    const m = listarModelos3d().find((x) => x.id === importa)
    if (!m) throw new Error(`No encuentro «${importa}»: pon la ruta completa de un archivo o el id de un modelo propio.`)
    importa = join(m.carpeta, 'modelo.glb')
    if (m.tipo === 'personaje') suyo = m
  }
  const mismo = suyo && (!p.nombre || slugBlender(p.nombre) === suyo.id)
  if (mismo && suyo) p = { ...p, nombre: suyo.nombre, reemplazar: true }
  if (p.guardar && !p.nombre) throw new Error('Para guardarlo hace falta un "nombre".')
  const carpeta = join(raiz, slugBlender(p.nombre))
  if (p.threejs) importa = await threejsAGlb(p.threejs, join(carpeta, 'three'))
  const comun = { carpeta, codigo, tipo, continuar: p.continuar === true, ...(importa ? { importa } : {}) } as const
  const enImagen = (r: ResultadoBlender) => `En la imagen, en orden: ${r.enVistas.join(', ')}.${r.avisos.length ? `\n${r.avisos.join('\n')}` : ''}`
  const hojaCon = async (r: ResultadoBlender) => {
    const hoja = join(carpeta, 'hoja.jpg')
    return (await hojaDe(r.vistas, hoja)) ? { hoja } : {}
  }
  if (p.hacer === 'video' || p.hacer === 'previa') {
    const medidas: [number, number] = p.formato === '16:9' ? [1920, 1080] : p.formato === '1:1' ? [1080, 1080] : [1080, 1920]
    const r = await correrBlender({ ...comun, que: 'video', medidas, ...(p.hacer === 'previa' ? { prueba: true } : {}) }, avisar)
    return p.hacer === 'previa' ? { texto: enImagen(r), ...(await hojaCon(r)) } : { texto: 'El video está listo.', video: r.video }
  }
  const r = await correrBlender({ ...comun, que: 'crear', guardar: p.guardar === true }, avisar)
  // Lo que necesita para animarlo: sus huesos y sus caras.
  const delSuyo = suyo
    ? `\n«${suyo.nombre}» tiene estas animaciones: ${Object.keys(suyo.acciones).join(', ')}.` +
      (r.nombresHuesos?.length ? `\nSus huesos: ${r.nombresHuesos.join(', ')}.` : '') +
      (suyo.caras?.nombres?.length ? `\nSus caras (para cara()): ${suyo.caras.nombres.join(', ')}.` : '\nNo tiene hoja de caras: cara() no le cambia la expresión.')
    : ''
  const datos = `Mide ${r.medidas.map((x) => x.toFixed(2)).join(' × ')} (ancho, fondo, alto), ${r.caras} caras.${r.acciones.length ? ` Animaciones: ${r.acciones.join(', ')}.` : ''}${tipo !== 'escenario' && Math.abs(r.suelo) > 0.03 * (r.medidas[2] || 1) ? ` Ojo: no apoya en el suelo (z = ${r.suelo}).` : ''}`
  const hoja = await hojaCon(r)
  if (!p.guardar) return { texto: `${datos}${delSuyo}\n${enImagen(r)}\nSi está bien, guárdalo con "continuar" y "guardar"${mismo ? ' (sin "nombre": se le suma a él)' : ''}.`, ...hoja }
  if (!r.glb) throw new Error('Blender no pudo sacar el .glb.')
  const pedido = { ruta: r.glb, nombre: p.nombre!, descripcion: p.descripcion ?? '', reemplazar: p.reemplazar === true, ...(r.gestos ? { gestos: r.gestos } : {}), ...(r.repite ? { repite: r.repite } : {}) }
  const m = tipo === 'escenario' ? traerEscenario({ ...pedido, escala: 1, cielo: r.cielo }) : traerPersonaje(pedido)
  const portada = r.vistas[tipo === 'escenario' ? 0 : 1] ?? r.vistas[0]
  if (portada) copyFileSync(portada, join(m.carpeta, 'vista.jpg'))
  return { texto: `«${m.nombre}» está en la biblioteca 3D: en una escena, ${m.tipo === 'escenario' ? `"ambiente": "${m.id}"` : `"modelo": "${m.id}"`}.\n${datos}\n${enImagen(r)}`, modelo: m.id, ...hoja }
}

/** El pedido de `kit.py blender`: trabaja dentro de la carpeta de la creación y deja ahí lo que guarda. */
export async function blenderParaKit(p: PedidoABlender, trabajo: string, avisar: Avisar = () => {}): Promise<RespuestaBlender> {
  const base = realpathSync(trabajo)
  // lo que se importa, de su carpeta (o un id de la biblioteca)
  let importa = p.importa
  if (importa) {
    const ruta = resolve(base, importa)
    if (existsSync(ruta)) {
      const r = relative(base, realpathSync(ruta))
      if (!r || r.startsWith('..') || isAbsolute(r)) throw new Error('Lo que importas tiene que estar en tu carpeta de trabajo (cópialo a entrada/).')
      importa = ruta
    }
  }
  const r = await pedirABlender({ ...p, ...(importa ? { importa } : {}) }, join(base, 'blender-3d'), avisar)
  if (r.modelo) {
    const m = listarModelos3d().find((x) => x.id === r.modelo)
    if (m) cpSync(m.carpeta, join(base, 'modelos-3d', m.id), { recursive: true })
  }
  return r
}
