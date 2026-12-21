import { spawn } from 'node:child_process'
import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathAmpliado } from './binarios'
import { rutaFfmpeg } from './ffmpeg'
import { matarArbol } from './ia'
import { carpetaModelos } from './modelos3d'
import { conNavegador3d } from './navegador3d'
import type { Modelo3dPropio } from './personajes3d'
import { rutaScriptPython } from './transcribir'

/**
 * Una escena 3D desde `escena.json` con el director (python/motor3d/director), para cualquier agente: revisar lo que
 * escribió, ver una imagen por momento y sacar el video.
 */

export type QueHacer = 'revisar' | 'previa' | 'video'

export interface ResultadoEscena {
  ok: boolean
  /** Lo que dijo el director (errores con su arreglo, avisos, el director de arte). */
  texto: string
  hoja?: string
  video?: string
}

const director = (): string => join(rutaScriptPython('motor3d'), 'director')

/** La guía de escena.json y todo lo que ya está hecho para usar. */
export async function guiaEscena(): Promise<string> {
  const guia = readFileSync(join(director(), 'LEEME.md'), 'utf8')
  const desde = guia.indexOf('## El formato')
  const r = await correr(['--hechos'], app.getPath('userData'), 60_000)
  return `${r.salida.trim()}\n\n${desde > 0 ? guia.slice(desde) : guia}`
}

/** Corre hacer.mjs con el Node de la app (o el que la corre, en las pruebas). */
function correr(args: string[], cwd: string, limite: number, alDecir: (linea: string) => void = () => {}, entorno: Record<string, string> = {}): Promise<{ codigo: number | null; salida: string; dicho: string }> {
  return new Promise((resolver) => {
    const hijo = spawn(process.execPath, [join(director(), 'hacer.mjs'), ...args], {
      cwd,
      windowsHide: true,
      env: {
        ...process.env,
        ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
        PATH: pathAmpliado(),
        FFMPEG: rutaFfmpeg(),
        RECORTE_MODELOS: carpetaModelos(),
        RECORTE_CACHE: join(app.getPath('userData'), 'cache-3d'),
        ...entorno,
        // playwright-core (las imágenes previas) viene con la app
        RECORTE_MODULOS: process.versions.electron ? app.getAppPath() : process.cwd()
      }
    })
    let salida = ''
    // lo que dice el director; lo demás (stderr) es el registro del render, que solo sirve si algo falla
    let dicho = ''
    let pasado = false
    const reloj = setTimeout(() => {
      pasado = true
      matarArbol(hijo)
    }, limite)
    const leer = (b: Buffer) => {
      const t = b.toString('utf8')
      salida = (salida + t).slice(-40_000)
      for (const l of t.split('\n')) if (l.trim()) alDecir(l.trim())
    }
    hijo.stdout.on('data', (b: Buffer) => {
      dicho = (dicho + b.toString('utf8')).slice(-40_000)
      leer(b)
    })
    hijo.stderr.on('data', leer)
    hijo.on('error', (e) => (clearTimeout(reloj), resolver({ codigo: 1, salida: e.message, dicho: '' })))
    hijo.on('close', (codigo) => (clearTimeout(reloj), resolver({ codigo: pasado ? 1 : codigo, salida: pasado ? `${salida}\nTardó demasiado y lo detuve.` : salida, dicho })))
  })
}

/** Los segundos que dura, más o menos (los de verdad los calcula el director). */
function duracionDe(escena: Record<string, unknown>): number {
  const ts = Array.isArray(escena.momentos) ? escena.momentos.map((m) => Number((m as { t?: unknown } | null)?.t) || 0) : []
  return Number(escena.duracion) || Math.max(0, ...ts) + 3
}

/** Hace una escena en `carpeta` (que queda con su escena.json, para seguir cambiándola). */
export async function hacerEscena(carpeta: string, escena: Record<string, unknown>, que: QueHacer, alAvanzar: (pct: number, texto?: string) => void = () => {}): Promise<ResultadoEscena> {
  mkdirSync(carpeta, { recursive: true })
  writeFileSync(join(carpeta, 'escena.json'), JSON.stringify(escena, null, 1), 'utf8')
  const video = join(carpeta, 'salida', `escena-${Date.now().toString(36)}.mp4`)
  const modo = que === 'revisar' ? ['--revisa'] : que === 'previa' ? ['--previa'] : ['--salida', video, '--sin-editor']
  let pct = 0.02
  let reloj: ReturnType<typeof setInterval> | undefined
  const alDecir = (linea: string): void => {
    // «[  12 s] renderizando la imagen…»: cada paso del director
    const paso = /^\[\s*\d+ s\]\s*(.+)/.exec(linea)?.[1]
    if (!paso) return
    pct = /renderizando/.test(paso) ? 0.1 : /sonido/.test(paso) ? 0.9 : Math.max(pct, 0.05)
    if (/renderizando/.test(paso)) {
      // el render no dice por dónde va: se calcula con lo que suele tardar, sin llegar nunca al final
      const desde = Date.now()
      const suele = Math.max(8, duracionDe(escena)) * 15_000
      clearInterval(reloj)
      reloj = setInterval(() => {
        const va = Date.now() - desde
        alAvanzar(0.1 + 0.78 * (1 - Math.exp((-1.6 * va) / suele)), `renderizando la imagen, ${Math.round(va / 1000)} s (aproximado)`)
      }, 5000)
    } else clearInterval(reloj)
    alAvanzar(pct, paso)
  }
  const limite = que === 'video' ? 60 * 60_000 : 5 * 60_000
  const lanzar = (entorno: Record<string, string> = {}) => correr(['escena.json', ...modo], carpeta, limite, alDecir, entorno)
  const r = await (que === 'previa' ? conNavegador3d(lanzar) : lanzar()).finally(() => clearInterval(reloj))
  const texto = (r.codigo === 0 ? r.dicho : r.salida)
    .split('\n')
    .filter((l) => l.trim() && !/^\[\s*\d+ s\]/.test(l.trim()))
    .join('\n')
    .trim()
    .slice(-6000)
  if (r.codigo !== 0) return { ok: false, texto: texto || 'El director no pudo hacer la escena.' }
  const hoja = [join(carpeta, 'previas', 'hoja.jpg'), join(carpeta, 'previas', 'momento-01.png')].find((x) => existsSync(x))
  return { ok: true, texto, ...(que === 'previa' && hoja ? { hoja } : {}), ...(que === 'video' && existsSync(video) ? { video } : {}) }
}

/** Una escena corta que enseña lo que sabe hacer un personaje (una imagen por acción) o cómo queda un escenario. */
export function escenaDeMuestra(m: Modelo3dPropio): Record<string, unknown> {
  if (m.tipo === 'escenario') {
    const alguien = { id: 'medida', personaje: {}, tam: 1.4 }
    return {
      estilo: 'plastilina',
      formato: '1:1',
      ambiente: m.id,
      direccion: { ritmo: 'fluido', desenfoque: 0 },
      objetos: [alguien],
      momentos: [{ t: 0, camara: { plano: 'general', mov: 'quieta' } }, { t: 2, camara: { plano: 'medio', mov: 'quieta' } }]
    }
  }
  const id = m.id
  const que = Object.keys(m.acciones).slice(0, 10)
  return {
    estilo: 'plastilina',
    formato: '1:1',
    direccion: { ritmo: 'fluido', desenfoque: 0, fondo: '#b9d3e6' },
    objetos: [{ id: 'personaje', modelo: id, tam: 1.4 }],
    momentos: (que.length ? que : ['quieto']).map((accion, i) => ({ t: i * 2, hace: { quien: 'personaje', accion: /^(camina|corre|va)$/.test(accion) ? 'quieto' : accion }, camara: { plano: 'medio', mov: 'quieta' } }))
  }
}
