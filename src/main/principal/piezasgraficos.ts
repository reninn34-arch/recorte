import { BrowserWindow, ipcMain } from 'electron'
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { ANCHO_DISENO, conMargen, elementosDeGrafico, type Grafico, normalizarGrafico } from '../../shared/grafico'
import { type PiezaAnimada, valoresConMarca, type ValoresPieza } from '../../shared/piezas'
import { type CapaTL, duracionesDeMedios, frasesSubtitulos, huellaSubtitulos, type LetraTL, normalizarLetras, normalizarTimeline, subtitulosAlDia, type Timeline } from '../../shared/timeline'
import type { Project } from '../../shared/types'
import { dibujarGrafico } from '../graficos'
import { agregarABiblioteca, letraDeBibliotecaParaProyecto } from '../bibliotecaletras'
import { borrarEstiloGrafico, carpetaVistasEstilos, guardarEstiloGrafico, leerEstilosGrafico, renombrarEstiloGrafico, vistaDeEstilo } from '../estilosgraficos'
import { buscarEstiloGrafico, graficoDeEstilo, letrasDeGrafico, movimientoDeCapa, textosDeEstilo, type EstiloGrafico, type EstiloGraficoVista } from '../../shared/estilografico'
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
/** Las imágenes de un gráfico (el logo, los medios del proyecto) por su ruta. */
function imagenesDe(p: Project, grafico: Grafico): Record<string, string> {
  const imagenes: Record<string, string> = {}
  for (const e of elementosDeGrafico(grafico)) {
    if (e.tipo !== 'imagen') continue
    const medio = p.medios?.find((m) => m.id === e.medio && m.tipo === 'imagen')
    const ruta = e.medio === 'logo' ? p.brand.logo : medio?.ruta
    if (ruta && existsSync(ruta)) imagenes[e.medio] = ruta
  }
  return imagenes
}

/** La vista previa de un estilo se dibuja a media escala (la mínima del dibujo): basta para una tarjeta. */
const ESCALA_VISTA = 0.5

/**
 * «Guardar como estilo»: el gráfico de una capa del proyecto pasa a la biblioteca de estilos, con su vista previa, los
 * colores de la marca del proyecto (sus huecos de color) y sus letras propias (que pasan a «Mis letras», para que el
 * estilo sirva en cualquier proyecto).
 */
export async function guardarEstiloDeProyecto(
  id: string,
  crudo: unknown,
  datos: { nombre?: string; para?: string; letras?: LetraTL[]; capa?: Pick<CapaTL, 'y' | 'ancho' | 'duracion' | 'entrada' | 'salida' | 'durEntrada' | 'durSalida'> }
): Promise<{ estilo: EstiloGrafico; lista: EstiloGraficoVista[] }> {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const grafico = normalizarGrafico(crudo)
  if (!grafico) throw new Error('El gráfico no lleva nada que se vea.')
  delete grafico.parte // una parte guarda el diseño entero
  const carpeta = proyectos.carpeta(id)
  const letras = normalizarLetras(datos.letras ?? p.timeline?.letras)
  for (const f of letrasDeGrafico(grafico)) {
    const l = letras.find((x) => x.id === f)
    if (l && existsSync(join(carpeta, l.archivo))) agregarABiblioteca(join(carpeta, l.archivo))
  }
  // La vista previa primero (con un nombre provisional): de su tamaño sale el del dibujo tal cual.
  mkdirSync(carpetaVistasEstilos(), { recursive: true })
  const provisional = join(carpetaVistasEstilos(), `nueva-${Date.now()}.png`)
  const d = await dibujarGrafico(carpeta, grafico, { letras, imagenes: imagenesDe(p, grafico), escala: ESCALA_VISTA, salida: provisional })
  const anchoDibujo = d.ancho / (ESCALA_VISTA * ANCHO_DISENO)
  const nombre = datos.nombre?.trim() || `Mi gráfico ${leerEstilosGrafico().length + 1}`
  const hecho = guardarEstiloGrafico({
    nombre,
    ...(datos.para?.trim() ? { para: datos.para.trim() } : {}),
    grafico,
    marca: { primary: p.brand.primary, secondary: p.brand.secondary },
    ...(datos.capa ? { capa: movimientoDeCapa(datos.capa, anchoDibujo) } : {})
  })
  if (!hecho) {
    rmSync(provisional, { force: true })
    throw new Error('No pude guardar ese gráfico como estilo.')
  }
  renameSync(provisional, vistaDeEstilo(hecho.estilo.id))
  return { estilo: hecho.estilo, lista: conVista(hecho.lista) }
}

const conVista = (l: EstiloGrafico[]): EstiloGraficoVista[] =>
  l.map((e) => ({ ...e, vista: `recorte-media://estilos-graficos/${e.id}.png?v=${e.creado}`, textos: textosDeEstilo(e) }))
export const estilosGraficoVista = () => conVista(leerEstilosGrafico())

/**
 * Pone un estilo en un proyecto: el gráfico con los colores de su marca, sus textos (si se dan) y sus letras (copiadas
 * de «Mis letras» al proyecto), dibujado y en la biblioteca. Devuelve lo de `dibujarGraficoEn`, las letras que el
 * proyecto aún no tenía y cómo va la capa.
 */
export async function ponerEstiloEn(id: string, clave: string, textos?: string[], letrasActuales?: LetraTL[]) {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const e = buscarEstiloGrafico(leerEstilosGrafico(), clave)
  if (!e) throw new Error('Ese estilo ya no está en tu biblioteca.')
  const grafico = graficoDeEstilo(e, { marca: p.brand, textos, medios: (p.medios ?? []).filter((m) => m.tipo === 'imagen').map((m) => m.id) })
  if (!grafico) throw new Error('A ese estilo no le queda nada que se vea en este proyecto.')
  const letras = normalizarLetras(letrasActuales ?? p.timeline?.letras)
  const nuevas: LetraTL[] = []
  for (const f of letrasDeGrafico(grafico)) {
    if (letras.some((l) => l.id === f)) continue
    const l = letraDeBibliotecaParaProyecto(proyectos.carpeta(id), f)
    if (l) nuevas.push(l)
  }
  const r = await dibujarGraficoEn(id, grafico, [...letras, ...nuevas])
  return { ...r, letras: nuevas, capa: e.capa, nombre: e.nombre }
}

/**
 * Para el agente (el op "anadir_grafico" con "estilo"): el estilo de la biblioteca por su nombre o id, con la marca, los
 * textos y las imágenes de este proyecto, y las letras de «Mis letras» que le faltan al proyecto (copiadas a su carpeta).
 * Devuelve null si no hay tal estilo o no le queda nada que se vea.
 */
export function estiloParaAgente(id: string, letrasActuales?: LetraTL[]) {
  return async (clave: string, textos?: string[]) => {
    const p = proyectos.abrir(id)
    const e = p ? buscarEstiloGrafico(leerEstilosGrafico(), clave) : null
    if (!p || !e) return null
    const grafico = graficoDeEstilo(e, { marca: p.brand, textos, medios: (p.medios ?? []).filter((m) => m.tipo === 'imagen').map((m) => m.id) })
    if (!grafico) return null
    const tiene = normalizarLetras(letrasActuales ?? p.timeline?.letras)
    const letras: LetraTL[] = []
    for (const f of letrasDeGrafico(grafico)) {
      if (tiene.some((l) => l.id === f)) continue
      const l = letraDeBibliotecaParaProyecto(proyectos.carpeta(id), f)
      if (l) letras.push(l)
    }
    return { grafico, letras, ...(e.capa ? { capa: e.capa } : {}) }
  }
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
  const imagenes = imagenesDe(p, grafico)
  const anchoVideo = p.source.width || 1080
  const escala = anchoVideo / ANCHO_DISENO
  const d = await dibujarGrafico(proyectos.carpeta(id), grafico, { letras: normalizarLetras(letras ?? p.timeline?.letras), imagenes, escala })
  const ancho = Math.min(1, Math.max(0.005, d.ancho / anchoVideo))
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
/** Lo que se está animando ahora mismo: quien pida los mismos subtítulos espera ese render, no empieza otro igual. */
const animando = new Map<string, ReturnType<typeof animarSubtitulos>>()
/** Antes de exportar (o de que el agente mire): si los subtítulos animados quedaron atrás, se vuelven a animar. */
export async function subtitulosListos(id: string, tl: Timeline, onProgreso?: (pct: number, texto?: string) => void): Promise<Timeline> {
  const marca = proyectos.abrir(id)?.brand
  if (!tl.subtitulosHF || subtitulosAlDia(tl, marca) || !frasesSubtitulos(tl).frases.length) return tl
  const clave = JSON.stringify([id, huellaSubtitulos(tl), marca])
  const yaVa = animando.get(clave)
  if (yaVa) return { ...tl, subtitulosHF: (await yaVa).timeline.subtitulosHF }
  const render = animarSubtitulos(id, tl, onProgreso)
  animando.set(clave, render)
  const r = await render.finally(() => animando.delete(clave))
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
  // ===== La biblioteca de estilos de gráfico =====
  ipcMain.handle('estilos-grafico:ver', () => estilosGraficoVista())
  ipcMain.handle('estilos-grafico:guardar', async (_evento, id: unknown, grafico: unknown, datos: unknown) => {
    if (typeof id !== 'string' || !datos || typeof datos !== 'object') throw new Error('Datos inválidos.')
    const d = datos as { nombre?: unknown; para?: unknown; letras?: unknown; capa?: unknown }
    const capa = d.capa && typeof d.capa === 'object' ? (d.capa as CapaTL) : undefined
    return guardarEstiloDeProyecto(id, grafico, {
      ...(typeof d.nombre === 'string' ? { nombre: d.nombre.slice(0, 40) } : {}),
      ...(typeof d.para === 'string' ? { para: d.para.slice(0, 160) } : {}),
      ...(Array.isArray(d.letras) ? { letras: d.letras as LetraTL[] } : {}),
      ...(capa && typeof capa.ancho === 'number' && typeof capa.y === 'number' && typeof capa.duracion === 'number' ? { capa } : {})
    })
  })
  ipcMain.handle('estilos-grafico:renombrar', (_evento, estilo: unknown, nombre: unknown, para: unknown) => {
    if (typeof estilo === 'string' && typeof nombre === 'string') renombrarEstiloGrafico(estilo, nombre, typeof para === 'string' ? para : undefined)
    return estilosGraficoVista()
  })
  ipcMain.handle('estilos-grafico:borrar', (_evento, estilo: unknown) => {
    if (typeof estilo === 'string') borrarEstiloGrafico(estilo)
    return estilosGraficoVista()
  })
  ipcMain.handle('estilos-grafico:poner', (_evento, id: unknown, estilo: unknown, textos: unknown, letras: unknown) => {
    if (typeof id !== 'string' || typeof estilo !== 'string') throw new Error('Datos inválidos.')
    const t = Array.isArray(textos) ? textos.filter((x): x is string => typeof x === 'string') : undefined
    return ponerEstiloEn(id, estilo, t, Array.isArray(letras) ? (letras as LetraTL[]) : undefined)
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
