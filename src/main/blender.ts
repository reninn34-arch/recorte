import { spawn } from 'node:child_process'
import { app } from 'electron'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'
import { pathAmpliado, resolverBinario } from './binarios'
import { rutaFfmpeg } from './ffmpeg'
import { matarArbol } from './ia'
import { conNavegador3d } from './navegador3d'
import { rutaScriptPython } from './transcribir'

/**
 * Blender por detrás, sin abrir su ventana: un agente escribe un script de Python y aquí se corre con el taller de
 * python/blender/obsicut.py (esqueleto, animaciones, formas, escenarios). Sale un .glb para la biblioteca, unas vistas para
 * mirarlo o un video. El script puede hacer lo mismo que el usuario en su equipo: por eso solo corre si lo permitió en Ajustes.
 */

/** Blender cambia mucho de una versión a otra: con menos que esto, el taller no funciona. */
const MINIMA = 4.2

export interface BlenderHallado {
  ruta: string
  version: string
}

const numero = (v: string): number => Number(/^(\d+\.\d+)/.exec(v)?.[1] ?? 0)

let hallado: { blender: BlenderHallado | null; cuando: number } | null = null

/** Dónde está Blender (el más nuevo), sin correrlo: la versión sale de su carpeta. */
export function buscarBlender(): BlenderHallado | null {
  if (hallado && Date.now() - hallado.cuando < 60_000) return hallado.blender
  const lista: BlenderHallado[] = []
  const version = (carpeta: string): string => {
    // al lado del programa hay una carpeta con el número de la versión: 5.2/
    try {
      return readdirSync(carpeta).filter((n) => /^\d+\.\d+$/.test(n)).sort((a, b) => numero(b) - numero(a))[0] ?? ''
    } catch {
      return ''
    }
  }
  const probar = (carpeta: string, exe: string, recursos = carpeta) => {
    if (existsSync(join(carpeta, exe))) lista.push({ ruta: join(carpeta, exe), version: version(recursos) })
  }
  const dentro = (base: string): string[] => {
    try {
      return readdirSync(base).map((n) => join(base, n))
    } catch {
      return []
    }
  }
  if (process.env.OBSICUT_BLENDER && existsSync(process.env.OBSICUT_BLENDER)) lista.push({ ruta: process.env.OBSICUT_BLENDER, version: version(join(process.env.OBSICUT_BLENDER, '..')) })
  if (process.platform === 'win32') {
    for (const pf of new Set([process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')])) {
      if (!pf) continue
      for (const c of dentro(join(pf, 'Blender Foundation'))) probar(c, 'blender.exe')
      probar(join(pf, 'Steam', 'steamapps', 'common', 'Blender'), 'blender.exe')
    }
  } else if (process.platform === 'darwin') {
    for (const base of ['/Applications', join(homedir(), 'Applications')]) for (const c of dentro(base)) if (/blender[^/]*\.app$/i.test(c)) probar(join(c, 'Contents', 'MacOS'), 'Blender', join(c, 'Contents', 'Resources'))
  }
  const enPath = resolverBinario('blender')
  if (enPath && !enPath.endsWith('.cmd')) lista.push({ ruta: enPath, version: version(join(enPath, '..')) })
  lista.sort((a, b) => numero(b.version) - numero(a.version))
  hallado = { blender: lista[0] ?? null, cuando: Date.now() }
  return hallado.blender
}

/** El que sirve, o un error que dice qué hacer. */
export function exigirBlender(): BlenderHallado {
  const b = buscarBlender()
  if (!b) throw new Error('No encuentro Blender en este equipo. Es gratis: el usuario lo instala desde https://www.blender.org/download/ y vuelve a intentarlo.')
  if (b.version && numero(b.version) < MINIMA) throw new Error(`Este equipo tiene Blender ${b.version} y hace falta ${MINIMA} o más nuevo: https://www.blender.org/download/`)
  return b
}

export type TipoBlender = 'personaje' | 'escenario' | 'objeto'

export interface PedidoBlender {
  /** Donde trabaja: queda su escena.blend, para seguirla o abrirla en Blender. */
  carpeta: string
  codigo: string
  que: 'crear' | 'video'
  tipo?: TipoBlender
  /** Saca el .glb. */
  guardar?: boolean
  /** Dibuja las vistas (sí, si no se dice). */
  ver?: boolean
  /** Parte de lo que dejó la última vez en vez de empezar de cero. */
  continuar?: boolean
  /** Un modelo que se trae antes de correr el script. */
  importa?: string
  /** Video: ancho y alto. */
  medidas?: [number, number]
  /** Video: solo cuatro cuadros, para mirar antes. */
  prueba?: boolean
}

export interface ResultadoBlender {
  vistas: string[]
  enVistas: string[]
  avisos: string[]
  glb?: string
  video?: string
  medidas: number[]
  suelo: number
  caras: number
  acciones: string[]
  cielo?: string
  /** Qué cara pone en cada animación (lo que el script dijo con cara()). */
  gestos?: Record<string, [number, string][]>
  /** Si cada animación hecha con animar() se repite. */
  repite?: Record<string, boolean>
  /** Los huesos del personaje importado. */
  nombresHuesos?: string[]
}

interface DeBlender extends Partial<Omit<ResultadoBlender, 'enVistas' | 'video' | 'nombresHuesos'>> {
  nombres_huesos?: string[]
  ok: boolean
  error?: string
  en_vistas?: string[]
  fps?: number
  cuadros?: number
}

const ocupadas = new Set<string>()

/** Corre un script en Blender y devuelve lo que dejó. Lanza un error con la línea que falló. */
export async function correrBlender(p: PedidoBlender, alAvanzar: (pct: number, texto?: string) => void = () => {}): Promise<ResultadoBlender> {
  const b = exigirBlender()
  if (ocupadas.has(p.carpeta)) throw new Error('Blender ya está trabajando en esto. Espera a que termine o usa otro nombre.')
  ocupadas.add(p.carpeta)
  try {
    mkdirSync(p.carpeta, { recursive: true })
    const resultado = join(p.carpeta, 'resultado.json')
    const cuadros = join(p.carpeta, 'cuadros')
    rmSync(resultado, { force: true })
    rmSync(cuadros, { recursive: true, force: true })
    for (const f of readdirSync(p.carpeta)) if (/^(vista|accion)-\d+\.jpg$|^salida\.glb$/.test(f)) rmSync(join(p.carpeta, f), { force: true })
    const codigo = join(p.carpeta, 'codigo.py')
    writeFileSync(codigo, p.codigo, 'utf8')
    const pedido = join(p.carpeta, 'pedido.json')
    writeFileSync(pedido, JSON.stringify({ ...p, codigo }), 'utf8')
    const esVideo = p.que === 'video' && !p.prueba
    alAvanzar(0.05, 'Blender está trabajando')
    const salida = await correr(b.ruta, ['-b', '--factory-startup', '--disable-autoexec', '--python', join(rutaScriptPython('blender'), 'corredor.py'), '--', pedido], p.carpeta, esVideo ? 60 * 60_000 : 5 * 60_000, (l) => {
      const c = /@@cuadro (\d+)\/(\d+)/.exec(l)
      if (c) alAvanzar(0.05 + (0.85 * Number(c[1])) / Number(c[2]), `cuadro ${c[1]} de ${c[2]}`)
    })
    let r: DeBlender
    try {
      r = JSON.parse(readFileSync(resultado, 'utf8')) as DeBlender
    } catch {
      throw new Error(`Blender se cerró sin terminar.\n${salida.slice(-1500)}`)
    }
    if (!r.ok) throw new Error(r.error ?? 'Blender no pudo con ese script.')
    let video: string | undefined
    if (esVideo) {
      alAvanzar(0.93, 'armando el video')
      video = join(p.carpeta, `video-${Date.now().toString(36)}.mp4`)
      const primero = readdirSync(cuadros).sort()[0]
      const cifras = /(\d+)\.jpg$/.exec(primero ?? '')?.[1]
      if (!cifras) throw new Error('Blender no dejó ningún cuadro.')
      const dicho = await correr(rutaFfmpeg(), ['-v', 'error', '-y', '-framerate', String(r.fps ?? 30), '-start_number', String(Number(cifras)), '-i', join(cuadros, `c%0${cifras.length}d.jpg`), '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video], p.carpeta, 15 * 60_000)
      if (!existsSync(video)) throw new Error(`No pude armar el video. ${dicho.slice(-400)}`)
      rmSync(cuadros, { recursive: true, force: true })
    }
    return {
      vistas: (r.vistas ?? []).filter((v) => existsSync(v)),
      enVistas: r.en_vistas ?? [],
      avisos: r.avisos ?? [],
      medidas: r.medidas ?? [],
      suelo: r.suelo ?? 0,
      caras: r.caras ?? 0,
      acciones: r.acciones ?? [],
      ...(r.gestos ? { gestos: r.gestos } : {}),
      ...(r.repite ? { repite: r.repite } : {}),
      ...(r.nombres_huesos ? { nombresHuesos: r.nombres_huesos } : {}),
      ...(r.cielo ? { cielo: r.cielo } : {}),
      ...(r.glb && existsSync(r.glb) ? { glb: r.glb } : {}),
      ...(video ? { video } : {})
    }
  } finally {
    ocupadas.delete(p.carpeta)
  }
}

function correr(exe: string, args: string[], cwd: string, limite: number, alDecir: (linea: string) => void = () => {}): Promise<string> {
  return new Promise((resolver, rechazar) => {
    // Sin las llaves ni los tokens de la app: el script es de un agente.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/key|token|secret|password|clave|^PYTHON/i.test(k)))
    const hijo = spawn(exe, args, { cwd, windowsHide: true, env: { ...env, PATH: pathAmpliado() }, stdio: ['ignore', 'pipe', 'pipe'] })
    let salida = ''
    let pasado = false
    const reloj = setTimeout(() => {
      pasado = true
      matarArbol(hijo)
    }, limite)
    const leer = (b: Buffer) => {
      const t = b.toString('utf8')
      salida = (salida + t).slice(-20_000)
      for (const l of t.split('\n')) if (l.trim()) alDecir(l.trim())
    }
    hijo.stdout.on('data', leer)
    hijo.stderr.on('data', leer)
    hijo.on('error', (e) => (clearTimeout(reloj), rechazar(e)))
    hijo.on('close', () => {
      clearTimeout(reloj)
      if (pasado) rechazar(new Error(`Tardó más de ${Math.round(limite / 60_000)} minutos y lo detuve. Hazlo más simple (menos detalle, menos copias).`))
      else resolver(salida)
    })
  })
}

/** Varias imágenes en una hoja, para mirarlas de un vistazo. */
export async function hojaDe(imagenes: string[], salida: string, lado = 340): Promise<boolean> {
  if (!imagenes.length) return false
  const col = Math.min(imagenes.length, imagenes.length <= 4 ? imagenes.length : 6)
  const marco = `scale=${lado}:-2`
  const entradas = imagenes.flatMap((v) => ['-i', v])
  const cadenas = imagenes.map((_, i) => `[${i}]${marco},setsar=1[v${i}]`).join(';')
  const filtro = `${cadenas};${imagenes.map((_, i) => `[v${i}]`).join('')}concat=n=${imagenes.length}:v=1:a=0,tile=${col}x${Math.ceil(imagenes.length / col)}:padding=4:color=white`
  await correr(rutaFfmpeg(), ['-v', 'error', '-y', ...entradas, '-filter_complex', filtro, '-frames:v', '1', '-q:v', '4', salida], app.getPath('temp'), 60_000).catch(() => '')
  return existsSync(salida)
}

/** Lo que Blender sabe abrir además de .glb. */
export const ABRE_BLENDER = ['.blend', '.fbx', '.obj', '.gltf', '.stl', '.ply', '.glb']

/** Un modelo de otro programa → .glb. No corre nada de lo que traiga el archivo. */
export async function convertirAGlb(ruta: string, carpeta: string, tipo: TipoBlender): Promise<ResultadoBlender> {
  if (!existsSync(ruta)) throw new Error(`No encuentro «${ruta}».`)
  if (!ABRE_BLENDER.includes(extname(ruta).toLowerCase())) throw new Error(`No sé abrir ese archivo. Sirven: ${ABRE_BLENDER.join(', ')}.`)
  return correrBlender({ carpeta, codigo: '', que: 'crear', tipo, guardar: true, ver: false, importa: ruta })
}

/** Un objeto de Three.js (un módulo que exporta crear(THREE)) → .glb. */
export async function threejsAGlb(codigo: string, carpeta: string): Promise<string> {
  mkdirSync(carpeta, { recursive: true })
  const modelo = join(carpeta, 'de-three.js')
  const salida = join(carpeta, 'de-three.glb')
  writeFileSync(modelo, codigo, 'utf8')
  rmSync(salida, { force: true })
  const guion = join(rutaScriptPython('motor3d'), 'a-glb.mjs')
  const dicho = await conNavegador3d((entorno) => new Promise<string>((resolver) => {
    const hijo = spawn(process.execPath, [guion, modelo, salida], {
      cwd: carpeta,
      windowsHide: true,
      env: { ...process.env, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}), RECORTE_MODULOS: process.versions.electron ? app.getAppPath() : process.cwd(), RECORTE_CACHE: join(app.getPath('userData'), 'cache-3d'), ...entorno }
    })
    let t = ''
    const reloj = setTimeout(() => matarArbol(hijo), 90_000)
    hijo.stdout.on('data', (b: Buffer) => (t += b.toString('utf8')))
    hijo.stderr.on('data', (b: Buffer) => (t += b.toString('utf8')))
    hijo.on('error', (e) => (clearTimeout(reloj), resolver(e.message)))
    hijo.on('close', () => (clearTimeout(reloj), resolver(t)))
  }))
  if (!existsSync(salida)) throw new Error(`No pude pasar eso de Three.js a .glb: ${dicho.replace(/^✗ /, '').trim().slice(-600)}`)
  return salida
}

/** Lo que el agente lee antes de escribir su script: el manual y las funciones del taller, sacadas del propio archivo. */
export function guiaBlender(): string {
  const base = rutaScriptPython('blender')
  const codigo = readFileSync(join(base, 'obsicut.py'), 'utf8').replace(/\r\n/g, '\n')
  const funciones: string[] = []
  for (const m of codigo.matchAll(/^def ([a-z]\w*)\(([\s\S]*?)\):\n(?:    """([\s\S]*?)""")?/gm)) {
    const doc = (m[3] ?? '').split('\n').map((l) => l.trim()).filter(Boolean).join(m[1] === 'poner_pose' ? '\n    ' : ' ')
    funciones.push(`- ${m[1]}(${m[2].replace(/\s+/g, ' ')})${doc ? `: ${doc}` : ''}`)
  }
  return `${readFileSync(join(base, 'LEEME.md'), 'utf8').trim()}\n\n## El taller\n${funciones.join('\n')}`
}
