import { spawn } from 'node:child_process'
import { app } from 'electron'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { pathAmpliado } from './binarios'
import { rutaFfmpeg } from './ffmpeg'
import { matarArbol } from './ia'
import { carpetaModelos } from './modelos3d'
import { conNavegador3d } from './navegador3d'
import { idAnimacion, listarModelos3d, traerEscenario, traerPersonaje } from './personajes3d'
import { rutaScriptPython } from './transcribir'

/**
 * Crear en 3D programando con Three.js (python/motor3d/libre), sin Blender ni nada que instalar: personajes, lugares y objetos
 * para la biblioteca 3D, o un video entero. El código corre en un navegador sin ventana, encerrado: no toca los archivos del
 * equipo ni manda nada fuera. Lo usan el chat del editor, los agentes conectados y el que crea videos (`kit.py crear3d`).
 */

type Avisar = (pct: number, texto?: string) => void

/** Lo que el código imprimió con console.log (para depurar: medir, sondear), entero hasta unos 6000 caracteres. */
function consolaEnTexto(l: string[]): string {
  let total = 0
  const dentro = l.filter((x) => (total += x.length) <= 6000)
  return `La consola dijo (${l.length} ${l.length === 1 ? 'línea' : 'líneas'}):\n${dentro.map((x) => `> ${x}`).join('\n')}${dentro.length < l.length ? `\n… y ${l.length - dentro.length} más` : ''}`
}

export interface PedidoCrear3d {
  codigo?: string
  /** Retoques al código que ya está. */
  cambios?: { antes: string; despues: string }[]
  /** Lo que se está haciendo; su código se guarda con este nombre y otras piezas lo pueden importar. */
  nombre?: string
  hacer?: string
  tipo?: string
  descripcion?: string
  guardar?: boolean
  reemplazar?: boolean
  /** Rutas de imágenes, letras, .glb… que usa el código. */
  archivos?: string[]
  formato?: string
  ancho?: number
  alto?: number
  fps?: number
  duracion?: number
  desde?: number
  hasta?: number
  momentos?: number[]
  transparente?: boolean
}

export interface RespuestaCrear3d {
  texto: string
  hoja?: string
  video?: string
  /** El id en la biblioteca 3D, si se guardó. */
  modelo?: string
}

interface Resultado {
  ok: boolean
  error?: string
  medidas?: number[]
  caras?: number
  acciones?: string[]
  vistas?: string[]
  avisos?: string[]
  consola?: string[]
  cielo?: string
  duracion?: number
  tomas?: number
  informe?: string
  hoja?: string
  vista?: string
  glb?: string
  video?: string
}

/** Lo que manda un agente, limpio. */
export function leerPedido3d(x: Record<string, unknown>): PedidoCrear3d {
  const t = (k: string): string | undefined => (typeof x[k] === 'string' && (x[k] as string).trim() ? (x[k] as string).trim() : undefined)
  const n = (k: string): number | undefined => (typeof x[k] === 'number' && Number.isFinite(x[k]) && (x[k] as number) >= 0 ? (x[k] as number) : undefined)
  const lista = (k: string): unknown[] => (Array.isArray(x[k]) ? (x[k] as unknown[]) : [])
  return {
    // tal cual: los espacios del principio también cuentan para las líneas
    codigo: typeof x.codigo === 'string' ? x.codigo : undefined,
    cambios: lista('cambios').flatMap((c) => {
      const { antes, despues } = (c ?? {}) as { antes?: unknown; despues?: unknown }
      return typeof antes === 'string' && typeof despues === 'string' ? [{ antes, despues }] : []
    }),
    nombre: t('nombre'), hacer: t('hacer'), tipo: t('tipo'), descripcion: t('descripcion'), formato: t('formato'),
    guardar: x.guardar === true, reemplazar: x.reemplazar === true, transparente: x.transparente === true,
    archivos: lista('archivos').filter((a): a is string => typeof a === 'string' && a.trim() !== ''),
    momentos: lista('momentos').filter((m): m is number => typeof m === 'number' && Number.isFinite(m) && m >= 0),
    ancho: n('ancho'), alto: n('alto'), fps: n('fps'), duracion: n('duracion'), desde: n('desde'), hasta: n('hasta')
  }
}

export const slug3d = (nombre: string | undefined): string => idAnimacion(nombre ?? '').slice(0, 40) || 'modelo'

const carpetaLibre = (): string => join(rutaScriptPython('motor3d'), 'libre')

/** Lo que el agente lee antes de programar: el manual y las funciones del taller, sacadas del propio archivo. */
export function guiaCrear3d(): string {
  const codigo = readFileSync(join(carpetaLibre(), 'taller.js'), 'utf8').replace(/\r\n/g, '\n')
  const funciones: string[] = []
  for (const m of codigo.matchAll(/(?:\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\n)?^export (?:async )?function (\w+)\(([^\n]*?)\) \{(?=\n?([^\n]*(?:\n[^\n]*)?))/gm)) {
    const doc = (m[1] ?? '').split('\n').map((l) => l.replace(/^\s*\* ?/, '').trim()).filter(Boolean).join(m[2] === 'poner_pose' ? '\n    ' : ' ')
    // las opciones, con lo que valen si no se dicen: están en la primera línea de la función
    const cuerpo = `${m[3]}\n${m[4]}`
    const deUna = /const \{([^}]*)\}(?:, \w+ = \w+\([^)]*\))? =\s*revisar\(/.exec(cuerpo)?.[1] ?? /revisar\('\w+', opciones, (?:\[\.\.\.COMUNES, ([^\]]*)\]|\[([^\]]*)\]|(COMUNES))/.exec(cuerpo)?.slice(1).find(Boolean)
    const opciones = deUna?.replace(/'(\w+)'(?=,|$)/g, (_, x: string) => (deUna.includes('=') ? `'${x}'` : x)).replace(/(\w+): \w+(?= =|,|$)/g, '$1').replace(/\s+/g, ' ').trim()
    const comunes = cuerpo.includes('...COMUNES') ? ' + comunes' : ''
    const firma = m[3].replace(/, opciones = \{\}$|^opciones = \{\}$/, '').trim()
    funciones.push(`- ${m[2]}(${[firma, opciones && opciones !== 'COMUNES' ? `{ ${opciones}${comunes} }` : opciones ? '{ comunes }' : ''].filter(Boolean).join(', ')})${doc ? `: ${doc}` : ''}`)
  }
  return `${readFileSync(join(carpetaLibre(), 'LEEME.md'), 'utf8').trim()}\n\n## El taller\nOpciones comunes a las formas: en [x, y, z], giro [x, y, z] en grados, escala (un número o [x, y, z]), nombre.\n${funciones.join('\n')}`
}

const ocupadas = new Set<string>()

/** Corre hacer.mjs con el Node de la app (o el que la corre, en las pruebas). Se detiene solo si deja de avanzar. */
function correr(pedido: string, carpeta: string, entorno: Record<string, string>, avisar: Avisar): Promise<string> {
  return new Promise((resolver, rechazar) => {
    // Sin las llaves ni los tokens de la app: el código es de un agente.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/key|token|secret|password|clave/i.test(k)))
    const hijo = spawn(process.execPath, [join(carpetaLibre(), 'hacer.mjs'), pedido], {
      cwd: carpeta,
      windowsHide: true,
      env: {
        ...env,
        ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
        PATH: pathAmpliado(),
        FFMPEG: rutaFfmpeg(),
        RECORTE_CACHE: join(app.getPath('userData'), 'cache-3d'),
        RECORTE_MODULOS: process.versions.electron ? app.getAppPath() : process.cwd(),
        ...entorno
      }
    })
    let salida = ''
    let reloj: ReturnType<typeof setTimeout>
    const esperar = (): void => {
      clearTimeout(reloj)
      reloj = setTimeout(() => (matarArbol(hijo), rechazar(new Error('Dejó de avanzar y lo detuve.'))), 10 * 60_000)
    }
    esperar()
    const leer = (b: Buffer): void => {
      esperar()
      const t = b.toString('utf8')
      salida = (salida + t).slice(-8000)
      for (const m of t.matchAll(/^@@ ([\d.]+) (.*)$/gm)) avisar(Number(m[1]), m[2].trim())
    }
    hijo.stdout.on('data', leer)
    hijo.stderr.on('data', leer)
    hijo.on('error', (e) => (clearTimeout(reloj), rechazar(e)))
    hijo.on('close', () => (clearTimeout(reloj), resolver(salida)))
  })
}

const FORMATOS: Record<string, [number, number]> = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '4:5': [1080, 1350] }
const par = (n: number): number => Math.max(16, Math.round(n / 2) * 2)

/** Deja el código de este pedido en su archivo: nuevo, retocado o el que ya estaba. */
function ponerCodigo(p: PedidoCrear3d, codigo: string, id: string): string {
  const archivo = join(codigo, `${id}.js`)
  if (p.codigo?.trim()) {
    writeFileSync(archivo, p.codigo, 'utf8')
    return archivo
  }
  if (!existsSync(archivo)) {
    // uno de la biblioteca: se trae con todas sus piezas
    const m = listarModelos3d().find((x) => x.id === id)
    const fuente = m && join(m.carpeta, 'fuente')
    if (!fuente || !existsSync(join(fuente, `${id}.js`))) {
      const hay = readdirSync(codigo).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3))
      throw new Error(`No hay código con el nombre «${id}».${hay.length ? ` Están: ${hay.join(', ')}.` : ' Mándalo en "codigo".'}`)
    }
    cpSync(fuente, codigo, { recursive: true, force: false, errorOnExist: false })
  }
  if (p.cambios?.length) {
    let t = readFileSync(archivo, 'utf8').replace(/\r\n/g, '\n')
    p.cambios.forEach((c, i) => {
      const antes = c.antes.replace(/\r\n/g, '\n')
      const veces = antes ? t.split(antes).length - 1 : 0
      if (veces !== 1) throw new Error(`Cambio ${i + 1}: ${veces ? `ese texto sale ${veces} veces; copia más líneas alrededor para que sea uno solo` : 'no encuentro ese texto en el código (cópialo exacto; con hacer "codigo" lo ves)'}. No cambié nada.`)
      t = t.replace(antes, () => c.despues)
    })
    writeFileSync(archivo, t, 'utf8')
  }
  return archivo
}

/** `raiz`: donde trabaja (con el código de todas las piezas del proyecto, para poder seguir). */
export async function crear3d(p: PedidoCrear3d, raiz: string, avisar: Avisar = () => {}): Promise<RespuestaCrear3d> {
  if (!p.codigo?.trim() && !p.nombre) return { texto: guiaCrear3d() }
  const id = slug3d(p.nombre)
  const codigo = join(raiz, 'codigo')
  mkdirSync(join(codigo, 'archivos'), { recursive: true })
  if (ocupadas.has(raiz)) throw new Error('Ya se está creando algo en 3D en este proyecto. Espera a que termine (ver_trabajo).')
  ocupadas.add(raiz)
  try {
    const archivo = ponerCodigo(p, codigo, id)
    for (const a of p.archivos ?? []) {
      if (!isAbsolute(a) || !existsSync(a) || !statSync(a).isFile()) throw new Error(`No encuentro el archivo «${a}»: pon su ruta completa.`)
      copyFileSync(a, join(codigo, 'archivos', basename(a)))
    }
    if (p.hacer === 'codigo') return { texto: readFileSync(archivo, 'utf8') }
    const que = p.hacer === 'video' || p.hacer === 'previa' || p.hacer === 'pieza' || p.hacer === 'movimiento' ? p.hacer : 'modelo'
    if (p.guardar && !p.nombre) throw new Error('Para guardarlo hace falta un "nombre".')
    if (p.guardar && que === 'modelo' && !p.reemplazar && listarModelos3d().some((m) => m.id === id)) throw new Error(`Ya hay un modelo «${id}» en la biblioteca. Usa otro nombre o, si el usuario quiere cambiarlo, reemplazar: true.`)
    const tipo = p.tipo === 'escenario' || p.tipo === 'objeto' ? p.tipo : 'personaje'
    const [an, al] = FORMATOS[p.formato ?? ''] ?? FORMATOS['9:16']
    const pedido = join(raiz, 'pedido.json')
    const resultado = join(raiz, 'resultado.json')
    rmSync(resultado, { force: true })
    writeFileSync(pedido, JSON.stringify({
      que, nombre: id, carpeta: raiz, tipo, guardar: p.guardar === true, ancho: par(p.ancho || an), alto: par(p.alto || al), fps: Math.max(1, p.fps || 30),
      duracion: p.duracion, desde: p.desde, hasta: p.hasta, momentos: p.momentos, transparente: p.transparente === true,
      modelos: [carpetaModelos(), rutaScriptPython('modelos-3d')]
    }), 'utf8')
    const salida = await (que === 'pieza' ? correr(pedido, raiz, {}, avisar) : conNavegador3d((entorno) => correr(pedido, raiz, entorno, avisar)))
    let r: Resultado
    try {
      r = JSON.parse(readFileSync(resultado, 'utf8')) as Resultado
    } catch {
      throw new Error(`Se cerró sin terminar.\n${salida.slice(-1200)}`)
    }
    if (!r.ok) throw new Error(r.error ?? 'No se pudo.')
    const notas = [...(r.avisos ?? []).map((a) => `Ojo: ${a}`), ...(r.consola?.length ? [consolaEnTexto(r.consola)] : [])].join('\n')
    if (que === 'pieza') return { texto: `La pieza «${id}» está guardada: impórtala con import { … } from './${id}.js'.` }
    if (que === 'video') return { texto: [`Dura ${r.duracion!.toFixed(1)} s.`, notas].filter(Boolean).join('\n'), video: r.video }
    if (que === 'movimiento') return { texto: [`Revisé ${r.duracion!.toFixed(1)} s cuadro por cuadro. En la imagen: arriba, papel cebolla (cada recuadro ~1 s, lo tenue es antes); abajo, el ángulo de cada articulación en el tiempo (rojo = aviso).`, r.informe ?? '', notas].filter(Boolean).join('\n'), hoja: r.hoja }
    if (que === 'previa') return { texto: [`El video dura ${r.duracion!.toFixed(1)} s${(r.tomas ?? 1) > 1 ? `, en ${r.tomas} tomas` : ''}. En la imagen: ${r.vistas!.join(', ')}.`, notas].filter(Boolean).join('\n'), hoja: r.hoja }
    const datos = [`Mide ${r.medidas!.map((x) => x.toFixed(2)).join(' × ')} (ancho, alto, fondo), ${r.caras} caras.${r.acciones?.length ? ` Animaciones: ${r.acciones.join(', ')}.` : ''}`, `En la imagen, en orden: ${r.vistas!.join(', ')}.`, notas].filter(Boolean).join('\n')
    if (!p.guardar) return { texto: `${datos}\nSi está bien, guárdalo: mismo "nombre" y "guardar", sin mandar el código otra vez.`, hoja: r.hoja }
    if (!r.glb) throw new Error('No pude sacar el .glb.')
    const dato = { ruta: r.glb, nombre: p.nombre!, descripcion: p.descripcion ?? '', reemplazar: p.reemplazar === true }
    const m = tipo === 'escenario' ? traerEscenario({ ...dato, escala: 1, cielo: r.cielo }) : traerPersonaje(dato)
    if (r.vista) copyFileSync(r.vista, join(m.carpeta, 'vista.jpg'))
    guardarFuente(codigo, id, m.carpeta)
    return { texto: `«${m.nombre}» está en la biblioteca 3D: en escena_3d, ${m.tipo === 'escenario' ? `"ambiente": "${m.id}"` : `"modelo": "${m.id}"`}; en tu código, await modelo('${m.id}').\n${datos}`, hoja: r.hoja, modelo: m.id }
  } finally {
    ocupadas.delete(raiz)
  }
}

/** El código va con el modelo, con las piezas y los archivos que usa: así se puede seguir desde cualquier proyecto. */
function guardarFuente(codigo: string, id: string, modelo: string): void {
  const fuente = join(modelo, 'fuente')
  const vistos = new Set<string>()
  const llevar = (archivo: string): void => {
    if (vistos.has(archivo) || !existsSync(join(codigo, archivo))) return
    vistos.add(archivo)
    mkdirSync(join(fuente, 'archivos'), { recursive: true })
    copyFileSync(join(codigo, archivo), join(fuente, archivo))
    if (!archivo.endsWith('.js')) return
    const t = readFileSync(join(codigo, archivo), 'utf8')
    for (const x of t.matchAll(/['"`]\.\/([\w.-]+\.js)['"`]/g)) llevar(x[1])
    for (const a of readdirSync(join(codigo, 'archivos'))) if (t.includes(a)) llevar(join('archivos', a))
  }
  llevar(`${id}.js`)
}

/** El pedido de `kit.py crear3d`: trabaja dentro de la carpeta de la creación y deja ahí lo que guarda. */
export async function crear3dParaKit(p: PedidoCrear3d, trabajo: string, avisar: Avisar = () => {}): Promise<RespuestaCrear3d> {
  const base = realpathSync(trabajo)
  const archivos = (p.archivos ?? []).map((a) => {
    const ruta = resolve(base, a)
    const r = existsSync(ruta) ? relative(base, realpathSync(ruta)) : '..'
    if (!r || r.startsWith('..') || isAbsolute(r)) throw new Error(`«${a}» tiene que estar en tu carpeta de trabajo (cópialo a entrada/).`)
    return ruta
  })
  const r = await crear3d({ ...p, archivos }, join(base, 'crear-3d'), avisar)
  const m = r.modelo ? listarModelos3d().find((x) => x.id === r.modelo) : undefined
  if (m) cpSync(m.carpeta, join(base, 'modelos-3d', m.id), { recursive: true })
  return r
}
