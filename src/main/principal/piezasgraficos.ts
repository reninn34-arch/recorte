import { BrowserWindow, ipcMain } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ANCHO_DISENO, conMargen, elementosDeGrafico, type Grafico, normalizarGrafico } from '../../shared/grafico'
import { type PiezaAnimada, valoresConMarca, type ValoresPieza } from '../../shared/piezas'
import { duracionesDeMedios, frasesSubtitulos, huellaSubtitulos, type LetraTL, normalizarLetras, normalizarTimeline, subtitulosAlDia, type Timeline } from '../../shared/timeline'
import type { Project } from '../../shared/types'
import { dibujarGrafico } from '../graficos'
import { listarPiezas, renderizarPieza, renderizarSubtitulos } from '../piezas'
import { borrarPiezaPropia, crearPiezaConAgente } from '../tallerpiezas'
import { configAgente } from './agentesconectados'
import { agregarRutas } from './bibliotecaproyecto'
import { enviarProgreso, proyectos } from './estado'

/** Las piezas animadas, los gráficos editables y los subtítulos animados. */

/** Anima una pieza con sus datos al tamaño del video, la agrega a la biblioteca y devuelve el medio. */
export async function animarPieza(id: string, piezaId: string, valores: ValoresPieza, duracion: number) {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const pieza = listarPiezas().find((x) => x.id === piezaId)
  if (!pieza) throw new Error('Esa pieza no existe.')
  const resueltos = valoresConMarca(pieza, valores, { primary: p.brand.primary, secondary: p.brand.secondary, logo: p.brand.logo })
  // Las imágenes: el logo de la marca, un medio de la biblioteca (por su id) o una ruta del equipo.
  const imagenes: Record<string, string> = {}
  for (const x of pieza.vars.filter((y) => y.tipo === 'imagen')) {
    const v = String(resueltos[x.id] ?? '')
    const medio = p.medios?.find((m) => m.id === v && m.tipo === 'imagen')
    const ruta = medio ? medio.ruta : v && existsSync(v) ? v : v && existsSync(join(proyectos.carpeta(id), v)) ? join(proyectos.carpeta(id), v) : ''
    imagenes[x.id] = ruta
    if (!ruta) resueltos[x.id] = ''
  }
  const ancho = p.source.width || 1080
  const alto = p.source.height || 1920
  const r = await renderizarPieza(proyectos.carpeta(id), piezaId, resueltos, imagenes, ancho, alto, duracion)
  const ruta = join(proyectos.carpeta(id), r.archivo)
  const ya = p.medios?.find((m) => m.ruta === ruta)
  if (ya) return { project: p, medio: ya.id, duracion: r.duracion }
  const hecho = await agregarRutas(id, [ruta])
  if (!hecho.agregados.length) throw new Error(hecho.fallos[0] ?? 'No pude agregar la animación a la biblioteca.')
  return { project: hecho.project, medio: hecho.agregados[0], duracion: r.duracion }
}
/**
 * Dibuja un gráfico editable (src/shared/grafico.ts) a un PNG y lo deja en la biblioteca (el mismo diseño, el mismo
 * medio). Devuelve el medio y el ancho que le toca a la capa (en fracción del cuadro) para verse a su tamaño de diseño.
 */
export async function dibujarGraficoEn(id: string, crudo: unknown, letras?: LetraTL[]): Promise<{ project: Project; medio: string; ancho: number; grafico: Grafico }> {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const normal = normalizarGrafico(crudo)
  if (!normal) throw new Error('El gráfico no lleva nada que se vea (ni un texto ni una imagen).')
  let grafico = normal
  const imagenes: Record<string, string> = {}
  for (const e of elementosDeGrafico(grafico)) {
    if (e.tipo !== 'imagen') continue
    const medio = p.medios?.find((m) => m.id === e.medio && m.tipo === 'imagen')
    const ruta = e.medio === 'logo' ? p.brand.logo : medio?.ruta
    if (ruta && existsSync(ruta)) imagenes[e.medio] = ruta
  }
  const anchoVideo = p.source.width || 1080
  const escala = anchoVideo / ANCHO_DISENO
  const d = await dibujarGrafico(proyectos.carpeta(id), grafico, { letras: normalizarLetras(letras ?? p.timeline?.letras), imagenes, escala })
  const ancho = Math.min(1, Math.max(0.05, d.ancho / anchoVideo))
  // Si el margen creció al dibujar, el gráfico lo lleva: los cristales que desenfocan caen así en su sitio.
  grafico = conMargen(grafico, d.ancho, escala)
  const ya = p.medios?.find((m) => m.ruta === d.ruta)
  if (ya) return { project: p, medio: ya.id, ancho, grafico }
  const hecho = await agregarRutas(id, [d.ruta])
  if (!hecho.agregados.length) throw new Error(hecho.fallos[0] ?? 'No pude agregar el gráfico a la biblioteca.')
  return { project: hecho.project, medio: hecho.agregados[0], ancho, grafico }
}
/**
 * Anima los subtítulos con su estilo de HyperFrames: las frases salen de los textos de subtítulo (lo que se corrigió a
 * mano) y el render queda como un medio del proyecto. Devuelve la timeline con los subtítulos animados al día.
 */
export async function animarSubtitulos(id: string, tl: Timeline, onProgreso?: (pct: number, texto?: string) => void) {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const s = tl.subtitulosHF
  if (!s) throw new Error('Elige primero un estilo de subtítulos animados.')
  const r = await renderizarSubtitulos(proyectos.carpeta(id), tl, p.source.width || 1080, p.source.height || 1920, { primary: p.brand.primary, secondary: p.brand.secondary, logo: p.brand.logo }, onProgreso)
  const ruta = r.ruta
  let project = p
  let medio = p.medios?.find((m) => m.ruta === ruta)?.id
  if (!medio) {
    const hecho = await agregarRutas(id, [ruta])
    if (!hecho.agregados.length) throw new Error(hecho.fallos[0] ?? 'No pude agregar los subtítulos a la biblioteca.')
    project = hecho.project
    medio = hecho.agregados[0]
  }
  const timeline: Timeline = { ...tl, subtitulosHF: { ...s, medio, huella: r.huella, marca: r.marca, inicio: r.inicio, duracion: r.duracion } }
  return { project, timeline }
}
/** Antes de exportar (o de que el agente mire): si los subtítulos animados quedaron atrás, se vuelven a animar. */
export async function subtitulosListos(id: string, tl: Timeline, onProgreso?: (pct: number, texto?: string) => void): Promise<Timeline> {
  if (!tl.subtitulosHF || subtitulosAlDia(tl, proyectos.abrir(id)?.brand) || !frasesSubtitulos(tl).frases.length) return tl
  const r = await animarSubtitulos(id, tl, onProgreso)
  // Que el editor también los tenga al día (si no lo cambiaron mientras tanto).
  const guardado = proyectos.abrir(id)
  if (guardado?.timeline && huellaSubtitulos(guardado.timeline) === huellaSubtitulos(tl)) {
    guardado.timeline = { ...guardado.timeline, subtitulosHF: r.timeline.subtitulosHF }
    proyectos.save(guardado)
    const { transcript: _t, ...ligero } = guardado
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'recorte', conTimeline: true })
  }
  return r.timeline
}
/**
 * Crea (o cambia) una animación con el agente conectado: trabaja en su carpeta como un diseñador de motion (escribe,
 * renderiza, mira y corrige) y la deja en «Mis animaciones». Tarda minutos; lo que va haciendo llega por 'piezas:progreso'.
 */
let creandoPieza: AbortController | null = null
const conMuestraUrl = (p: PiezaAnimada) => ({ ...p, muestra: p.muestra ? `recorte-media://piezas/${p.id}.mp4` : undefined })
export async function crearPieza(id: string, peticion: string, referencias: string[], base?: string): Promise<PiezaAnimada> {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const config = await configAgente()
  if (config.proveedor !== 'cli' || !config.comandoCli) {
    throw new Error('Para crear animaciones nuevas conecta un agente que trabaje en tu equipo (Claude Code, Codex, Kimi, OpenCode o Antigravity).')
  }
  if (creandoPieza) throw new Error('Ya hay una animación creándose: espera a que termine o párala.')
  creandoPieza = new AbortController()
  const avisar = (texto: string) => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('piezas:progreso', { texto })
  }
  try {
    const pieza = await crearPiezaConAgente(
      {
        orden: config.comandoCli,
        peticion,
        marca: { nombre: p.brand.name || p.name, primary: p.brand.primary, secondary: p.brand.secondary, logo: p.brand.logo },
        referencias,
        ancho: p.source.width || 1080,
        alto: p.source.height || 1920,
        ...(base ? { base } : {})
      },
      avisar,
      creandoPieza.signal
    )
    return conMuestraUrl(pieza)
  } finally {
    creandoPieza = null
  }
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarPiezasGraficos(): void {
  // ===== Piezas animadas (HyperFrames) =====
  ipcMain.handle('piezas:lista', () => listarPiezas().map((p) => ({ ...p, muestra: p.muestra ? `recorte-media://piezas/${p.id}.mp4?v=${Date.now()}` : undefined })))
  ipcMain.handle('grafico:dibujar', (_evento, id: unknown, grafico: unknown, letras: unknown) => {
    if (typeof id !== 'string') throw new Error('Datos inválidos.')
    return dibujarGraficoEn(id, grafico, Array.isArray(letras) ? (letras as LetraTL[]) : undefined)
  })
  ipcMain.handle('piezas:crear', async (_evento, id: unknown, peticion: unknown, referencias: unknown, base: unknown) => {
    if (typeof id !== 'string' || typeof peticion !== 'string' || !peticion.trim()) throw new Error('Dime qué animación quieres.')
    const refs = Array.isArray(referencias) ? referencias.filter((r): r is string => typeof r === 'string' && existsSync(r)) : []
    return crearPieza(id, peticion.trim().slice(0, 2000), refs, typeof base === 'string' ? base : undefined)
  })
  ipcMain.handle('piezas:parar', () => {
    creandoPieza?.abort()
    return true
  })
  ipcMain.handle('piezas:borrar', (_evento, piezaId: unknown) => typeof piezaId === 'string' && borrarPiezaPropia(piezaId))
  ipcMain.handle('piezas:animar', async (_evento, id: unknown, piezaId: unknown, valores: unknown, duracion: unknown) => {
    if (typeof id !== 'string' || typeof piezaId !== 'string' || !valores || typeof valores !== 'object' || typeof duracion !== 'number') throw new Error('Datos inválidos.')
    return animarPieza(id, piezaId, valores as ValoresPieza, duracion)
  })
  ipcMain.handle('subtitulos:animar', async (_evento, id: unknown, timeline: unknown) => {
    const p = typeof id === 'string' ? proyectos.abrir(id) : null
    if (!p || !timeline || typeof timeline !== 'object') throw new Error('Datos inválidos.')
    const tl = normalizarTimeline(timeline, p.source.duration, duracionesDeMedios(p.medios))
    return animarSubtitulos(p.id, tl, (pct, texto) => enviarProgreso({ id: p.id, fase: 'subtitulos', pct, texto: texto ?? 'Animando los subtítulos' }))
  })
}
