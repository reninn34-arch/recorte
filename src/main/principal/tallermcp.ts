import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { textoFijoVisible, validarVariables, valoresConMarca } from '../../shared/piezas'
import { ffmpegAsync, rutaFfmpeg } from '../ffmpeg'
import { carpetaDePieza, carpetaPropias, listarPiezas, renderizarPieza } from '../piezas'
import { GUIA } from '../tallerpiezas'
import { proyectos } from './estado'

/**
 * Animaciones y gráficos libres por MCP: el agente que edita (Claude, Codex…) escribe él mismo la pieza —HTML, CSS, SVG y
 * GSAP, como las de la app— y Recorte la guarda en «Mis animaciones», la renderiza y le devuelve una hoja de cuadros para
 * que la mire y la corrija. No lanza otro agente (no gasta otra cuota): lo que el agente no encuentra hecho, lo diseña.
 * Después se pone con `anadir_pieza` como cualquier otra.
 */

/** La guía que lee el agente: las reglas de una pieza (sin los pasos del taller, que aquí son otros). */
export function guiaAnimacionLibre(): string {
  const ini = GUIA.indexOf('## Los dos archivos')
  const fin = GUIA.indexOf('## Estilos de subtítulos')
  const reglas = ini >= 0 && fin > ini ? GUIA.slice(ini, fin).trim() : GUIA
  return `Crear una animación o un gráfico con código (HyperFrames: HTML + CSS + SVG + GSAP, con fondo transparente, que se pone encima del video como una capa).
Lo haces tú: escribe "html" (el fragmento) y "ficha" (el JSON) y llama a crear_animacion; Recorte la dibuja y te devuelve una hoja de cuadros.
${reglas}

## Cómo trabajas
1. Antes de diseñar, mira anadir_pieza (sin "pieza"): si ya hay una pieza que sirve, úsala.
2. Llama a crear_animacion con html y ficha. Te devuelve 8 cuadros sobre un fondo gris (de izquierda a derecha y de arriba abajo) y su id.
   Lo que se ve tiene que poder cambiarse después a mano, sin gastar más pedidos al agente: TODO texto va como \`data-var-text="id"\` con su variable «texto» en la ficha (si el html trae un texto fijo, crear_animacion lo rechaza), y los colores (letra, acento, fondo) como variables «color». Para un título o rótulo simple, mejor usa un texto normal (anadir_texto con sus plantillas), que se edita por completo.
3. MIRA la hoja como un director de arte: ¿se lee?, ¿está dentro del cuadro?, ¿el ritmo es bueno?, ¿algo aparece antes de tiempo o se corta? Si no, corrige y llama otra vez con el mismo "id" (lo cambia, no hace otra).
4. Cuando esté bien, ponla con anadir_pieza (pieza = ese id, y sus "valores"). Un gráfico fijo es una pieza corta con duración mínima de 1 s.
Cada prueba tarda unos segundos; no hagas más de 3 o 4.`
}

const limpio = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'animacion'

export interface ResultadoAnimacionLibre {
  id: string
  nombre: string
  hoja: Buffer
}

/** Guarda (o cambia) una animación propia, la renderiza para el proyecto y devuelve una hoja de cuadros para mirarla. */
export function crearAnimacionLibre(proyectoId: string, entrada: { id?: string; html: string; ficha: unknown }): Promise<ResultadoAnimacionLibre> {
  // Dos llamadas sobre la misma animación no se solapan: si una falla y restaura lo de antes, no pisa lo que confirmó otra.
  const clave = entrada.id?.trim() || '(nueva)'
  const anterior = colaPorId.get(clave) ?? Promise.resolve()
  const esta = anterior.then(() => crearAnimacionLibreSola(proyectoId, entrada))
  const fin = esta.then(() => undefined, () => undefined)
  colaPorId.set(clave, fin)
  void fin.then(() => {
    if (colaPorId.get(clave) === fin) colaPorId.delete(clave)
  })
  return esta
}
const colaPorId = new Map<string, Promise<void>>()

async function crearAnimacionLibreSola(proyectoId: string, entrada: { id?: string; html: string; ficha: unknown }): Promise<ResultadoAnimacionLibre> {
  const proyecto = proyectos.abrir(proyectoId)
  if (!proyecto) throw new Error('El proyecto ya no existe.')
  const html = entrada.html.trim()
  if (html.length < 20) throw new Error('El «html» está vacío.')
  if (html.length > 80_000) throw new Error('El «html» es demasiado largo (máximo ~80 KB): hazlo más simple.')
  // Sin internet y sin cosas que cambian solas: la pieza se dibuja cuadro a cuadro, tiene que ser la misma siempre.
  if (/(src|href)\s*=\s*["']\s*https?:/i.test(html) || /url\(\s*["']?\s*https?:/i.test(html) || /@import\s+url\(\s*["']?\s*https?:/i.test(html)) {
    throw new Error('Nada de imágenes, letras ni scripts de internet: dibuja con CSS y SVG (las letras de la guía ya están instaladas).')
  }
  if (/\bDate\.now\(|setTimeout\(|setInterval\(|repeat\s*:\s*-1|\bMath\.random\(/.test(html)) {
    throw new Error('Nada de Date.now(), setTimeout, setInterval, repeat: -1 ni Math.random(): todo depende solo del tiempo de «tl» (usa un generador con semilla).')
  }
  // Todo texto que se ve tiene que poder cambiarse a mano después (sin pedirle nada al agente): va como variable de texto.
  const fijo = textoFijoVisible(html)
  if (fijo) {
    throw new Error(
      `El texto «${fijo}» está escrito fijo en el html. Todo texto visible tiene que ser editable por el usuario: ponlo como \`data-var-text="id"\` y agrega esa variable (tipo "texto") a la ficha. Los colores que alguien querría cambiar también van como variables (tipo "color").`
    )
  }
  if (!entrada.ficha || typeof entrada.ficha !== 'object' || Array.isArray(entrada.ficha)) throw new Error('La «ficha» tiene que ser un objeto JSON (nombre, para, duracion, capa, vars).')
  const ficha = { ...(entrada.ficha as Record<string, unknown>) }
  if (typeof ficha.nombre !== 'string' || !ficha.nombre.trim()) throw new Error('La ficha necesita un «nombre».')
  delete ficha.id // el id es el de la carpeta: uno dentro de la ficha pisaría al de la pieza en la lista
  delete ficha.muestra
  ficha.vars = validarVariables(ficha.vars)
  const d = (ficha.duracion ?? {}) as { defecto?: unknown; min?: unknown; max?: unknown }
  const num = (v: unknown, otro: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : otro)
  const defecto = Math.min(30, num(d.defecto, 3))
  ficha.duracion = { defecto, min: Math.min(num(d.min, 1), defecto), max: Math.max(num(d.max, 10), defecto) }
  if (!ficha.capa || typeof ficha.capa !== 'object') ficha.capa = { x: 0.5, y: 0.5, ancho: 1 }
  if (typeof ficha.para !== 'string') ficha.para = ''
  ficha.categoria = 'Mis animaciones'

  // Un id pedido solo cambia una pieza PROPIA (las de la app no se tocan).
  let id = entrada.id?.trim()
  if (id) {
    const carpeta = carpetaDePieza(id)
    if (!carpeta || !carpeta.startsWith(carpetaPropias())) throw new Error(`«${id}» no es una animación tuya: para una nueva, no pases «id».`)
  } else {
    id = `${limpio(ficha.nombre)}-${Date.now().toString(36)}`
  }
  const dir = join(carpetaPropias(), id)
  // Lo que había (si se cambia una pieza): se devuelve si la nueva no se anima, para no dejar rota una que funcionaba.
  const antes = existsSync(join(dir, 'pieza.html')) ? { html: readFileSync(join(dir, 'pieza.html'), 'utf8'), json: readFileSync(join(dir, 'pieza.json'), 'utf8') } : null
  const esNueva = !antes
  const restaurar = () => {
    try {
      if (antes) {
        writeFileSync(join(dir, 'pieza.html'), antes.html, 'utf8')
        writeFileSync(join(dir, 'pieza.json'), antes.json, 'utf8')
      } else rmSync(dir, { recursive: true, force: true })
    } catch {
      // Queda como estaba.
    }
  }
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'pieza.html'), html, 'utf8')
  writeFileSync(join(dir, 'pieza.json'), JSON.stringify(ficha, null, 2), 'utf8')
  const pieza = listarPiezas().find((x) => x.id === id)
  if (!pieza) {
    restaurar()
    throw new Error('La ficha no se pudo leer: revisa que sea JSON válido y que «vars» sea una lista.')
  }

  const marca = { primary: proyecto.brand.primary, secondary: proyecto.brand.secondary, logo: proyecto.brand.logo }
  const ancho0 = proyecto.source.width || 1080
  const alto0 = proyecto.source.height || 1920
  // El mismo tamaño que usa renderizarPieza (1080 de lado corto y 1920 de lado largo como máximo): así el fondo y el video coinciden.
  const escala = Math.min(1, 1080 / Math.min(ancho0, alto0), 1920 / Math.max(ancho0, alto0))
  const ancho = Math.max(2, Math.round((ancho0 * escala) / 2) * 2)
  const alto = Math.max(2, Math.round((alto0 * escala) / 2) * 2)
  const trabajo = mkdtempSync(join(tmpdir(), 'recorte-animacion-'))
  try {
    const v = valoresConMarca(pieza, {}, marca)
    const imagenes = Object.fromEntries(pieza.vars.filter((x) => x.tipo === 'imagen').map((x) => [x.id, String(v[x.id] ?? '')]))
    const r = await renderizarPieza(trabajo, id, v, imagenes, ancho, alto, pieza.duracion.defecto)
    const webm = join(trabajo, r.archivo)
    const fondo = `color=c=0x5a6170:s=${ancho}x${alto}:d=${r.duracion}`
    const anchoCuadro = ancho > alto ? 480 : 270
    const hoja = join(trabajo, 'hoja.jpg')
    await ffmpegAsync([
      '-v', 'error', '-y', '-f', 'lavfi', '-i', fondo, '-c:v', 'libvpx-vp9', '-i', webm,
      '-filter_complex', `[0][1]overlay=shortest=1,fps=${(8 / r.duracion).toFixed(4)},scale=${anchoCuadro}:-2,tile=4x2:padding=6:color=white`,
      '-frames:v', '1', '-q:v', '4', hoja
    ])
    if (!existsSync(hoja)) throw new Error('Se animó, pero no pude sacar los cuadros para mirarla.')
    // Ya se vio que funciona: la muestra de antes ya no es de esta pieza y se quita (si la nueva falla, se conserva la vieja).
    if (!esNueva) rmSync(join(dir, 'muestra.mp4'), { force: true })
    return { id, nombre: String(ficha.nombre), hoja: readFileSync(hoja) }
  } catch (e) {
    // No se animó: no queda publicada (ni cambiada) una pieza que no se ha visto funcionar.
    restaurar()
    throw e
  } finally {
    try {
      rmSync(trabajo, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 })
    } catch {
      // Queda en temporales.
    }
  }
}
