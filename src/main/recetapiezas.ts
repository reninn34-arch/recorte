import { execFile } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { deflateSync } from 'node:zlib'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import { MAX_FUNDIDO, MAX_ZONAS, nuevoId, type CapaAjusteTL, type CapaTL, type ClipTL, type TextoTL, type ZonaTL } from '../shared/timeline'
import type { MedioProyecto } from '../shared/types'
import { rutaFfmpeg } from './ffmpeg'

/**
 * Las piezas de la receta del kit que no son una foto o un video a pantalla completa (el collage, el antes/después,
 * el objeto de museo, las fotos apiladas), convertidas en piezas del editor: un fondo en la pista de video y cada foto
 * como una capa «Encima» con su sitio, su marco y su movimiento (fotogramas clave), y cada rótulo como un texto. Así
 * llegan sueltas al editor y se tocan a mano, en vez de entrar como un tramo del video ya hecho.
 *
 * Cada función devuelve false si la pieza no se puede armar (falta una foto): entonces entra como tramo hecho.
 */

const exec = promisify(execFile)

export type Momento = Record<string, unknown> & { tipo: string; desde: number; hasta: number }

/** Lo que una pieza necesita del conversor (recetaeditor.ts). */
export interface ContextoPiezas {
  /** El tamaño del video de la receta, en píxeles. */
  anchoR: number
  altoR: number
  /** La carpeta del proyecto del editor (las imágenes derivadas van a su `media/`). */
  carpetaProyecto: string
  /** Una foto de la receta como medio del proyecto (null si no existe o no es una imagen). */
  foto: (relativa: unknown) => Promise<MedioProyecto | null>
  /** Una foto o un video de la receta como medio del proyecto (null si no existe). */
  medioReceta: (relativa: unknown) => Promise<MedioProyecto | null>
  /** Un archivo ya en el disco (una imagen derivada) como medio del proyecto. */
  medio: (ruta: string) => Promise<MedioProyecto | null>
  /** Una imagen de un solo color, del tamaño del video. */
  liso: (color: [number, number, number]) => Promise<MedioProyecto>
  /** El fondo liso de la receta (`fondo`). */
  fondoReceta: [number, number, number]
  /** Las capas y los textos del proyecto (las piezas los añaden). */
  capas: CapaTL[]
  textos: TextoTL[]
  /** El tamaño de un rótulo del editor para una letra del kit que mide `fraccion` del ancho. */
  tam: (fraccion: number) => number
  colorTexto?: string
  fuenteTexto: string
}

const MIN = 0.1
const num = (x: unknown, defecto: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : defecto)
const pinza = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))
const r3 = (v: number): number => Math.round(v * 1000) / 1000
const hexDe = (v: unknown): string | undefined => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined)
const colorDe = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]

/**
 * El «oscurecer» del kit (un negro encima con opacidad o: cada color × (1 − o)) con los ajustes del editor: la
 * exposición (en luz lineal, hasta −2 pasos) y lo que falta con el contraste y el brillo (v·c + (1 − c)/2 + b, con
 * b = −(1 − c)/2 queda v·c). El contraste y el brillo del MP4 (eq) solo tocan la luz: el color se baja igual con la
 * saturación, o el papel quedaba amarillo en vez de oscuro.
 */
export function ajustesOscurecer(o: number): CapaAjusteTL['ajustes'] {
  const queda = Math.max(0.05, 1 - o)
  const exposicion = Math.max(-2, Math.log2(queda) * 2.2)
  const porExposicion = Math.pow(Math.pow(2, exposicion), 1 / 2.2)
  const contraste = Math.max(0.5, Math.min(1, queda / porExposicion))
  return { exposicion: r3(exposicion), ...(contraste < 0.999 ? { contraste: r3(contraste), brillo: r3(-(1 - contraste) / 2), saturacion: r3(contraste) } : {}) }
}

/** El CRC de 32 bits que pide cada trozo de un PNG. */
function crc32(b: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < b.length; i++) {
    c ^= b[i]
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  }
  return (c ^ 0xffffffff) >>> 0
}

/** Un PNG de un solo color (chico: el editor lo estira a pantalla completa), sin depender de ffmpeg ni de Python. */
export function pngLiso(ancho: number, alto: number, color: [number, number, number]): Buffer {
  const pixeles = Buffer.alloc(ancho * alto * 3)
  for (let i = 0; i < ancho * alto; i++) pixeles.set(color, i * 3)
  return png(ancho, alto, 3, pixeles)
}

/** Un PNG de `canales` 1 (gris) o 3 (RGB) a 8 bits, con sus píxeles fila a fila. */
function png(ancho: number, alto: number, canales: 1 | 3, pixeles: Uint8Array): Buffer {
  const trozo = (tipo: string, datos: Buffer) => {
    const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos])
    const largo = Buffer.alloc(4)
    largo.writeUInt32BE(datos.length)
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(cuerpo))
    return Buffer.concat([largo, cuerpo, crc])
  }
  const cabecera = Buffer.alloc(13)
  cabecera.writeUInt32BE(ancho, 0)
  cabecera.writeUInt32BE(alto, 4)
  cabecera[8] = 8 // 8 bits por canal
  cabecera[9] = canales === 3 ? 2 : 0 // RGB o gris
  const paso = ancho * canales
  const crudo = Buffer.alloc((1 + paso) * alto)
  for (let y = 0; y < alto; y++) crudo.set(pixeles.subarray(y * paso, (y + 1) * paso), y * (1 + paso) + 1)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', cabecera),
    trozo('IDAT', deflateSync(crudo)),
    trozo('IEND', Buffer.alloc(0))
  ])
}

/** Dónde cae en el cuadro (fracciones) un punto de la foto (fracciones) si el clip la llena: la cubre, centrada. */
export function enCuadroLleno(u: number, v: number, foto: { ancho: number; alto: number }, W: number, H: number): { x: number; y: number } {
  const s = Math.max(W / foto.ancho, H / foto.alto)
  const cw = foto.ancho * s
  const ch = foto.alto * s
  return { x: (u * cw - (cw - W) / 2) / W, y: (v * ch - (ch - H) / 2) / H }
}

/**
 * La cámara de una foto del kit como la de un clip del editor. En el kit, cx/cy es el punto de la foto que
 * queda al centro; en el editor, hacia dónde se recorta el zoom (0 = borde izquierdo, 1 = derecho). Con
 * «camara» (de un encuadre a otro): el zoom crece con «acercar» y el centro se desplaza con el paneo.
 *
 * Con `lleno` (el clip llena el cuadro, como la foto del kit), el zoom del editor va sobre el cuadro lleno: ese punto
 * de la foto se pasa al cuadro antes. La ventana del kit es la del cuadro entre el zoom, igual que la del editor.
 */
export function camaraFoto(
  m: Record<string, unknown>,
  encuadre: { zoom: number; cx: number; cy: number },
  lleno?: { foto: { ancho: number; alto: number }; W: number; H: number }
): Record<string, number> {
  const enCuadro = (cx: number, cy: number) => (lleno ? enCuadroLleno(cx, cy, lleno.foto, lleno.W, lleno.H) : { x: cx, y: cy })
  const haciaEditor = (c: number, z: number) => (z > 1.001 ? pinza((c - 1 / (2 * z)) / (1 - 1 / z), 0, 1) : 0.5)
  const z0 = encuadre.zoom
  const c0 = enCuadro(encuadre.cx, encuadre.cy)
  const inicio = { zoom: z0, cx: haciaEditor(c0.x, z0), cy: haciaEditor(c0.y, z0) }
  // Cámara en mano y profundidad de campo, tal cual.
  const extra = {
    ...(num(m.temblor, 0) > 0 ? { temblor: pinza(num(m.temblor, 0), 0, 1) } : {}),
    ...(num(m.campo, 0) > 0 ? { campo: pinza(num(m.campo, 0), 0, 1), foco: pinza(num(m.foco, 0.5), 0, 1) } : {})
  }
  const cam = m.camara && typeof m.camara === 'object' ? (m.camara as Record<string, unknown>) : null
  if (!cam) return { ...inicio, ...extra, ...(m.acercar === false ? {} : { acercar: 0.06 }) }
  const z1 = Math.max(1, num(cam.zoom, z0))
  // Alejarse también (acercar negativo): la cámara retrocede desde el zoom del encuadre.
  const acercar = pinza(z1 / z0 - 1, -0.3, 0.3)
  const zFin = z0 * (1 + acercar)
  const c1 = enCuadro(num(cam.cx, encuadre.cx), num(cam.cy, encuadre.cy))
  return {
    ...inicio,
    ...extra,
    acercar,
    panx: pinza(haciaEditor(c1.x, zFin) - inicio.cx, -0.5, 0.5),
    pany: pinza(haciaEditor(c1.y, zFin) - inicio.cy, -0.5, 0.5)
  }
}

/** El encuadre de una pieza (`encuadre` de la receta), en sus límites. */
export function encuadreDe(m: Momento): { zoom: number; cx: number; cy: number } {
  const e = (m.encuadre ?? {}) as { zoom?: unknown; cx?: unknown; cy?: unknown }
  return { zoom: pinza(num(e.zoom, 1), 1, 2), cx: pinza(num(e.cx, 0.5), 0, 1), cy: pinza(num(e.cy, 0.5), 0, 1) }
}

// ===== Zonas tapadas =====

/** Las zonas a desenfocar de una pieza (`tapar`: [x0, y0, x1, y1] en fracciones de la foto), limpias. */
function zonasFoto(crudo: unknown): [number, number, number, number][] {
  if (!Array.isArray(crudo)) return []
  return crudo
    .filter((z): z is unknown[] => Array.isArray(z) && z.length === 4 && z.every((v) => typeof v === 'number' && Number.isFinite(v)))
    .map((z) => {
      const [a, b, c, d] = (z as number[]).map((v) => pinza(v, 0, 1))
      return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)] as [number, number, number, number]
    })
    .filter(([a, b, c, d]) => c - a > 0.005 && d - b > 0.005)
}

/**
 * Dónde cae en el cuadro un punto de la foto (fracciones) con la cámara de un clip del editor, a la fracción `q` de su
 * recorrido: el mismo camino que la exportación (el zoom fijo recorta la foto, la foto cabe entera en el cuadro, como
 * en el monitor y en el MP4 del tamaño del proyecto, y el acercamiento o el paneo recortan el cuadro). Con `lleno`, la
 * foto cubre el cuadro y el zoom fijo recorta el cuadro (como «Llenar el cuadro» del clip).
 */
function enCuadro(px: number, py: number, foto: MedioProyecto, a: Record<string, number>, q: number, W: number, H: number, lleno: boolean): { x: number; y: number } {
  const zoom = Math.max(1, a.zoom ?? 1)
  const cx = a.cx ?? 0.5
  const cy = a.cy ?? 0.5
  const acercar = a.acercar ?? 0
  const panx = a.panx ?? 0
  const pany = a.pany ?? 0
  const paneo = Math.abs(panx) > 0.001 || Math.abs(pany) > 0.001 || acercar < -0.001
  let iw = foto.ancho
  let ih = foto.alto
  let u = px
  let v = py
  let x: number
  let y: number
  if (lleno) {
    // La foto cubre el cuadro y el zoom fijo recorta el cuadro hacia (cx, cy).
    ;({ x, y } = enCuadroLleno(px, py, foto, W, H))
    if (!paneo && zoom > 1.001) {
      x = (x - cx * (1 - 1 / zoom)) * zoom
      y = (y - cy * (1 - 1 / zoom)) * zoom
    }
  } else {
    if (!paneo && zoom > 1.001) {
      // El zoom fijo recorta la foto hacia (cx, cy) antes de encuadrarla.
      const cw = iw / zoom
      const ch = ih / zoom
      u = (px * iw - (iw - cw) * cx) / cw
      v = (py * ih - (ih - ch) * cy) / ch
      iw = cw
      ih = ch
    }
    // La foto cabe en el cuadro, centrada (con franjas si no tiene su forma).
    const s = Math.min(W / iw, H / ih)
    x = (u * iw * s - (iw * s - W) / 2) / W
    y = (v * ih * s - (ih * s - H) / 2) / H
  }
  // El acercamiento lento o el paneo: un recorte del cuadro que va hacia su centro.
  const e = 3 * q * q - 2 * q * q * q
  const z = paneo ? Math.max(1, zoom * (1 + acercar * q)) : acercar > 0.001 ? 1 + acercar * q : 1
  if (z > 1.0001) {
    const kx = paneo ? pinza(cx + panx * e, 0, 1) : cx
    const ky = paneo ? pinza(cy + pany * e, 0, 1) : cy
    x = (x - kx * (1 - 1 / z)) * z
    y = (y - ky * (1 - 1 / z)) * z
  }
  return { x, y }
}

/**
 * Las zonas tapadas de una foto del kit como zonas del clip del editor (difuminadas, en el monitor y en el MP4). El
 * editor las pone en el cuadro (no en la foto): con la cámara en movimiento, la zona la sigue con su recorrido y mide
 * lo más grande que llega a verse.
 */
export function zonasDeClip(crudo: unknown, foto: MedioProyecto, ajustes: Record<string, number>, largo: number, W: number, H: number, lleno = false): ZonaTL[] {
  const zonas: ZonaTL[] = []
  for (const [x0, y0, x1, y1] of zonasFoto(crudo).slice(0, MAX_ZONAS)) {
    const pasos = [0, 0.25, 0.5, 0.75, 1].map((q) => {
      const a = enCuadro(x0, y0, foto, ajustes, q, W, H, lleno)
      const b = enCuadro(x1, y1, foto, ajustes, q, W, H, lleno)
      return { q, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, ancho: b.x - a.x, alto: b.y - a.y }
    })
    const ancho = Math.max(...pasos.map((p) => p.ancho))
    const alto = Math.max(...pasos.map((p) => p.alto))
    const quieta = pasos.every((p) => Math.abs(p.x - pasos[0].x) < 0.002 && Math.abs(p.y - pasos[0].y) < 0.002)
    zonas.push({
      x: r3(pinza(pasos[0].x, 0, 1)),
      y: r3(pinza(pasos[0].y, 0, 1)),
      ancho: r3(pinza(ancho, 0.02, 1)),
      alto: r3(pinza(alto, 0.02, 1)),
      modo: 'desenfoque',
      fuerza: 1,
      ...(quieta ? {} : { recorrido: pasos.map((p) => ({ f: r3(p.q * largo), x: pinza(p.x, 0, 1), y: pinza(p.y, 0, 1) })) })
    })
  }
  return zonas
}

// ===== Imágenes derivadas (con FFmpeg, una vez, a la biblioteca del proyecto) =====

const nombreDerivada = (foto: MedioProyecto, que: string) =>
  `${basename(foto.ruta, extname(foto.ruta)).replace(/[^\w-]+/g, '-').slice(0, 40)}-${que}-${randomUUID().slice(0, 6)}.png`

/** Una copia de la foto con esas zonas difuminadas (como `tapar` del kit), o null si FFmpeg no pudo. */
async function fotoTapada(ctx: ContextoPiezas, foto: MedioProyecto, crudo: unknown): Promise<MedioProyecto | null> {
  const zonas = zonasFoto(crudo)
  if (!zonas.length || foto.ancho < 8 || foto.alto < 8) return foto
  const sigma = Math.max(2, Math.max(foto.ancho, foto.alto) / 40)
  const partes: string[] = [`[0:v]format=rgb24,split=${zonas.length + 1}[b0]${zonas.map((_, k) => `[c${k}]`).join('')}`]
  zonas.forEach(([x0, y0, x1, y1], k) => {
    const x = Math.floor(x0 * foto.ancho)
    const y = Math.floor(y0 * foto.alto)
    const w = Math.max(4, Math.min(foto.ancho - x, Math.ceil((x1 - x0) * foto.ancho)))
    const h = Math.max(4, Math.min(foto.alto - y, Math.ceil((y1 - y0) * foto.alto)))
    partes.push(`[c${k}]crop=${w}:${h}:${x}:${y},gblur=sigma=${sigma.toFixed(1)}[d${k}]`, `[b${k}][d${k}]overlay=${x}:${y}[b${k + 1}]`)
  })
  return derivada(ctx, foto, 'tapada', ['-filter_complex', partes.join(';'), '-map', `[b${zonas.length}]`])
}

/** Una copia en blanco y negro (las fotos de archivo de las apiladas), o null si FFmpeg no pudo. */
function fotoGris(ctx: ContextoPiezas, foto: MedioProyecto): Promise<MedioProyecto | null> {
  return derivada(ctx, foto, 'gris', ['-vf', 'format=gray,format=rgb24'])
}

async function derivada(ctx: ContextoPiezas, foto: MedioProyecto, que: string, filtro: string[]): Promise<MedioProyecto | null> {
  const salida = join(ctx.carpetaProyecto, 'media', nombreDerivada(foto, que))
  try {
    await exec(rutaFfmpeg(), ['-v', 'error', '-y', '-i', foto.ruta, ...filtro, '-frames:v', '1', salida], { windowsHide: true, timeout: 120_000 })
    return await ctx.medio(salida)
  } catch {
    return null
  }
}

/** El último cuadro de un video como imagen (para quedarse quieto en él cuando el tramo pide más de lo que dura). */
export async function ultimoCuadro(ctx: ContextoPiezas, video: MedioProyecto): Promise<MedioProyecto | null> {
  const salida = join(ctx.carpetaProyecto, 'media', nombreDerivada(video, 'final'))
  try {
    await exec(rutaFfmpeg(), ['-v', 'error', '-y', '-sseof', '-0.25', '-i', video.ruta, '-update', '1', '-q:v', '2', salida], { windowsHide: true, timeout: 120_000 })
    return await ctx.medio(salida)
  } catch {
    return null
  }
}

// ===== Las piezas =====

/**
 * El fondo de una pieza: una imagen de la receta o un color liso (`fondo`). Como en el kit, la imagen cubre el cuadro:
 * si no tiene su forma, va una copia recortada a la medida (el editor la pondría con franjas negras).
 */
async function fondoDe(ctx: ContextoPiezas, valor: unknown): Promise<MedioProyecto> {
  const hex = hexDe(valor)
  if (hex) return ctx.liso(colorDe(hex))
  const imagen = typeof valor === 'string' ? await ctx.foto(valor) : null
  if (!imagen) return ctx.liso(ctx.fondoReceta)
  if (Math.abs(imagen.ancho / imagen.alto - ctx.anchoR / ctx.altoR) < 0.01) return imagen
  const { anchoR: w, altoR: h } = ctx
  return (await derivada(ctx, imagen, 'fondo', ['-vf', `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`])) ?? imagen
}

/** La luz del foco del kit (`foco_de`) en un punto del cuadro: un cono desde arriba en `cx` y lo demás en penumbra. */
function luzFoco(u: number, v: number, cx: number): number {
  const ancho = 0.12 + v * 0.42
  const cono = Math.exp(-(((u - cx) / ancho) ** 2) * 2.2) * pinza(1.15 - v * 0.75, 0, 1)
  return 0.3 + 0.7 * Math.min(cono * 1.25, 1.25)
}

/**
 * El fondo de un objeto bajo su foco, hecho una imagen como lo pinta el kit: el color o la foto del fondo con el cono
 * de luz encima. Va en la imagen y no como filtro del clip para que el rótulo de encima no se oscurezca, y el fondo
 * sigue siendo un clip que se cambia o se borra.
 */
async function fondoConFoco(ctx: ContextoPiezas, valor: unknown, cx: number): Promise<MedioProyecto | null> {
  const hex = hexDe(valor)
  const conFoto = !hex && typeof valor === 'string' && (await ctx.foto(valor)) !== null
  // La luz es suave: basta a medio tamaño (como en el kit), y el editor la estira.
  const w = Math.max(2, Math.round(ctx.anchoR / 2))
  const h = Math.max(2, Math.round(ctx.altoR / 2))
  const luz = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) luz[y * w + x] = luzFoco((x + 0.5) / w, (y + 0.5) / h, cx)
  const dir = join(ctx.carpetaProyecto, 'media')
  if (!conFoto) {
    // Un color liso: la imagen se calcula aquí, píxel a píxel.
    const c = hex ? colorDe(hex) : ctx.fondoReceta
    const pixeles = Buffer.alloc(w * h * 3)
    for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) pixeles[i * 3 + k] = Math.min(255, Math.round(c[k] * luz[i]))
    const archivo = join(dir, `fondo-foco-${c.join('-')}-${Math.round(cx * 100)}.png`)
    writeFileSync(archivo, png(w, h, 3, pixeles))
    return ctx.medio(archivo)
  }
  // Una foto (ya a la medida del cuadro): FFmpeg la multiplica por la luz (en gris, a 200 el neutro, para que el cono
  // también aclare).
  const fondo = await fondoDe(ctx, valor)
  const gris = Buffer.alloc(w * h)
  for (let i = 0; i < w * h; i++) gris[i] = Math.min(255, Math.round(luz[i] * 200))
  const archivoLuz = join(tmpdir(), `recorte-foco-${randomUUID().slice(0, 8)}.png`)
  writeFileSync(archivoLuz, png(w, h, 1, gris))
  const salida = join(dir, nombreDerivada(fondo, 'foco'))
  const { anchoR: W, altoR: H } = ctx
  try {
    await exec(
      rutaFfmpeg(),
      ['-v', 'error', '-y', '-i', fondo.ruta, '-i', archivoLuz, '-filter_complex', `[0:v]scale=${W}:${H},format=gbrp[a];[1:v]scale=${W}:${H},format=gbrp[b];[a][b]blend=all_expr='min(255,A*B/200)'`, '-frames:v', '1', salida],
      { windowsHide: true, timeout: 120_000 }
    )
    return await ctx.medio(salida)
  } catch {
    return null
  } finally {
    rmSync(archivoLuz, { force: true })
  }
}

/** Lo que dura la entrada de una pieza (la transición del clip de su fondo): sus capas entran fundiéndose igual. */
const entradaDe = (fundido: { fundido?: number }): Partial<CapaTL> =>
  fundido.fundido && fundido.fundido >= 0.1 ? { entrada: 'fundido', durEntrada: r3(fundido.fundido) } : {}

/**
 * Un collage del kit: fotos enteras en rejilla con su rótulo debajo, entrando escalonadas. Cada foto es una capa
 * (con su entrada) y cada rótulo un texto; el fondo, un clip liso. Las zonas tapadas van difuminadas en la copia de
 * esa foto.
 */
export async function collage(ctx: ContextoPiezas, m: Momento, a: number, largo: number, fundido: { fundido?: number }, clips: ClipTL[]): Promise<boolean> {
  const { anchoR, altoR } = ctx
  const lista = (Array.isArray(m.fotos) ? m.fotos : []).slice(0, 24)
  const tapar = (m.tapar && typeof m.tapar === 'object' ? m.tapar : {}) as Record<string, unknown>
  const fotos: MedioProyecto[] = []
  for (const [i, f] of lista.entries()) {
    const medio = await ctx.foto(f)
    if (!medio) return false
    fotos.push(tapar[String(i)] ? ((await fotoTapada(ctx, medio, tapar[String(i)])) ?? medio) : medio)
  }
  if (!fotos.length) return false
  const rotulos = Array.isArray(m.rotulos) ? m.rotulos.map((r) => (typeof r === 'string' ? r.trim() : '')) : []
  const cols = Math.max(1, Math.round(num(m.columnas, 3)))
  const filas = Math.ceil(fotos.length / cols)
  const hueco = Math.floor(anchoR * 0.025)
  const cw = Math.floor((anchoR - hueco * (cols + 1)) / cols)
  const altoRotulo = rotulos.some(Boolean) || m.rotulos ? Math.floor(anchoR * 0.06) : 0
  const ch = Math.min(Math.floor(cw * 1.4), Math.floor((Math.floor(altoR * 0.8) - filas * altoRotulo) / filas) - hueco)
  if (cw < 8 || ch < 8) return false
  const y0 = Math.floor((altoR - filas * (ch + altoRotulo + hueco)) / 2)
  const fondo = await ctx.liso(ctx.fondoReceta)
  clips.push({ id: nuevoId('clip'), fuente: fondo.id, entrada: 0, salida: largo, ...fundido })
  for (const [i, medio] of fotos.entries()) {
    const fila = Math.floor(i / cols)
    const col = i % cols
    // La foto cabe entera en su celda (sin recortar), pegada al borde de abajo.
    const k = Math.min(cw / medio.ancho, ch / medio.alto)
    const w = medio.ancho * k
    const h = medio.alto * k
    const cx = hueco + col * (cw + hueco) + cw / 2
    const arriba = y0 + fila * (ch + altoRotulo + hueco) + (ch - h)
    const inicio = a + i * 0.07
    if (a + largo - inicio < MIN) continue
    ctx.capas.push({
      id: nuevoId('capa'),
      fuente: medio.id,
      inicio,
      duracion: a + largo - inicio,
      x: pinza(cx / anchoR, 0, 1),
      y: pinza((arriba + h / 2) / altoR, 0, 1),
      ancho: pinza(w / anchoR, 0.05, 1),
      entrada: 'fundido',
      durEntrada: 0.45
    })
    const rotulo = rotulos[i]
    if (rotulo) {
      ctx.textos.push({
        id: nuevoId('texto'),
        inicio,
        duracion: a + largo - inicio,
        texto: rotulo,
        posicion: 'centro',
        x: pinza(cx / anchoR, 0, 1),
        y: pinza((arriba + h + 8 + anchoR * 0.02) / altoR, 0, 1),
        sinCaja: true,
        tamano: ctx.tam(0.04),
        ...(ctx.colorTexto ? { color: ctx.colorTexto } : {}),
        fuente: ctx.fuenteTexto
      })
    }
  }
  return true
}

/**
 * Un antes/después. «lado» o «arriba»: cada foto llena su mitad (recortada como en el kit) y su rótulo va encima.
 * «deslizar» (el de siempre del kit): la foto de antes y la de después como dos clips seguidos, y el después entra con
 * una cortina que lo destapa de izquierda a derecha; los rótulos salen y entran con ella.
 */
export async function comparar(ctx: ContextoPiezas, m: Momento, a: number, largo: number, fundido: { fundido?: number }, clips: ClipTL[]): Promise<boolean> {
  const { anchoR, altoR } = ctx
  const antes = await ctx.foto(m.antes)
  const despues = await ctx.foto(m.despues)
  if (!antes || !despues) return false
  const rotulos = Array.isArray(m.rotulos) ? m.rotulos : ['Antes', 'Después']
  const rotulo = (i: number) => (typeof rotulos[i] === 'string' ? String(rotulos[i]).trim() : '')
  const estilo = { posicion: 'centro' as const, sinCaja: true, ...(ctx.colorTexto ? { color: ctx.colorTexto } : {}), fuente: ctx.fuenteTexto }
  if (m.modo !== 'lado' && m.modo !== 'arriba') {
    // Deslizar: la línea empieza a moverse a los 0,3 s y cruza en el 55 % del momento (en el editor, como mucho la
    // mitad del clip de después y lo que deja una transición).
    // Las dos fotos llenan el cuadro, como en el kit, con el mismo encuadre.
    const ajustesDe = (foto: MedioProyecto) => camaraFoto({ acercar: false }, encuadreDe(m), { foto, W: anchoR, H: altoR })
    const t0 = Math.min(0.3, largo / 3)
    const resto = largo - t0
    if (t0 < MIN || resto < 2 * MIN) return false
    const cortina = r3(pinza(largo * 0.55, MIN, Math.min(MAX_FUNDIDO, resto / 2)))
    clips.push({ id: nuevoId('clip'), fuente: antes.id, entrada: 0, salida: t0, llenar: true, ajustes: ajustesDe(antes), ...fundido })
    clips.push({ id: nuevoId('clip'), fuente: despues.id, entrada: 0, salida: resto, llenar: true, ajustes: ajustesDe(despues), fundido: cortina, transicion: 'cortina-derecha' })
    // «Antes» arriba a la derecha hasta que la línea casi llega; «Después» arriba a la izquierda en cuanto pasa.
    const y = pinza(0.06 + (0.035 * anchoR) / altoR, 0, 1)
    const corre = a + t0
    if (rotulo(0)) {
      const fin = corre + cortina * 0.85
      ctx.textos.push({ id: nuevoId('texto'), inicio: a, duracion: r3(fin - a), texto: rotulo(0), x: 0.8, y, tamano: ctx.tam(0.07), ...estilo })
    }
    if (rotulo(1)) {
      const inicio = corre + cortina * 0.15
      ctx.textos.push({ id: nuevoId('texto'), inicio: r3(inicio), duracion: r3(a + largo - inicio), texto: rotulo(1), x: 0.22, y, tamano: ctx.tam(0.07), ...estilo })
    }
    return true
  }
  const lado = m.modo === 'lado'
  const mitades = lado
    ? [{ x: 0, y: 0, w: Math.floor(anchoR / 2), h: altoR }, { x: Math.floor(anchoR / 2), y: 0, w: anchoR - Math.floor(anchoR / 2), h: altoR }]
    : [{ x: 0, y: 0, w: anchoR, h: Math.floor(altoR / 2) }, { x: 0, y: Math.floor(altoR / 2), w: anchoR, h: altoR - Math.floor(altoR / 2) }]
  const fondo = await ctx.liso(ctx.fondoReceta)
  clips.push({ id: nuevoId('clip'), fuente: fondo.id, entrada: 0, salida: largo, ...fundido })
  for (const [i, medio] of [antes, despues].entries()) {
    const celda = mitades[i]
    // Como `encuadrar` del kit: la foto cubre la celda y lo que sobra se recorta (centrado).
    const k = Math.max(celda.w / medio.ancho, celda.h / medio.alto)
    const w = medio.ancho * k
    const h = medio.alto * k
    const sobraX = Math.max(0, (w - celda.w) / 2 / w)
    const sobraY = Math.max(0, (h - celda.h) / 2 / h)
    ctx.capas.push({
      id: nuevoId('capa'),
      fuente: medio.id,
      inicio: a,
      duracion: largo,
      x: (celda.x + celda.w / 2) / anchoR,
      y: (celda.y + celda.h / 2) / altoR,
      ancho: pinza(w / anchoR, 0.05, 4),
      ...(sobraX > 0.001 || sobraY > 0.001 ? { recorte: { izq: sobraX, der: sobraX, arriba: sobraY, abajo: sobraY } } : {})
    })
    if (rotulo(i)) {
      ctx.textos.push({
        id: nuevoId('texto'),
        inicio: a,
        duracion: largo,
        texto: rotulo(i),
        x: (celda.x + celda.w / 2) / anchoR,
        y: lado ? 0.05 + 0.03 : i === 0 ? 0.04 + 0.03 : 0.54 + 0.03,
        tamano: ctx.tam(lado ? 0.06 : 0.07),
        ...estilo
      })
    }
  }
  return true
}

/**
 * Un objeto como en un museo: el fondo (una imagen o un color) como clip, con la viñeta del foco de luz, y el objeto
 * como capa con su marco (el borde de la capa), su sombra y su entrada: crece desde un 88 % mientras se asienta y
 * después sigue creciendo muy despacio (fotogramas clave del ancho). El giro 3D con que entra en el kit, en el editor
 * es ese crecer.
 */
export async function objeto(ctx: ContextoPiezas, m: Momento, a: number, largo: number, fundido: { fundido?: number }, clips: ClipTL[]): Promise<boolean> {
  const medio = await ctx.foto(m.archivo)
  if (!medio) return false
  const x = pinza(num(m.x, 0.5), 0, 1)
  const fondo = (m.foco !== false ? await fondoConFoco(ctx, m.fondo, x) : null) ?? (await fondoDe(ctx, m.fondo))
  clips.push({ id: nuevoId('clip'), fuente: fondo.id, entrada: 0, salida: largo, ...fundido })
  // El marco del kit va por fuera de la foto (un treintavo de su ancho); el borde del editor, por dentro de la capa.
  const anchoFoto = pinza(num(m.ancho, 0.62), 0.05, 1.6)
  const marco = m.marco ?? true
  const grosor = marco ? Math.max(6 / ctx.anchoR, anchoFoto / 30) : 0
  const ancho = anchoFoto + 2 * grosor
  const asienta = pinza(num(m.entrada, 1.1), MIN, largo)
  const crece = (t: number) => r3(ancho * (1 + 0.04 * (t / largo)))
  ctx.capas.push({
    id: nuevoId('capa'),
    fuente: medio.id,
    inicio: a,
    duracion: largo,
    x,
    y: pinza(num(m.y, 0.47), 0, 1),
    ancho: crece(largo),
    ...(marco ? { borde: r3(grosor / ancho), colorBorde: hexDe(marco) ?? '#b0843e' } : {}),
    sombraCapa: 0.6,
    ...entradaDe(fundido),
    claves: {
      ancho: [
        { f: 0, v: r3(ancho * 0.88), curva: 'frena' },
        { f: r3(asienta), v: crece(asienta), curva: 'lineal' },
        { f: r3(largo), v: crece(largo) }
      ]
    }
  })
  return true
}

/** Un azar con semilla (mulberry32): las mismas apiladas cada vez que se convierte la receta. */
function azar(semilla: number): (min: number, max: number) => number {
  let s = semilla >>> 0
  return (min, max) => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return min + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (max - min)
  }
}

/**
 * Fotos de archivo apiladas: el fondo como clip (oscurecido si lo pide) y cada foto como una capa con su borde blanco
 * de papel, su sombra y algo girada, que cae sobre las anteriores: entra más grande, más girada y desde más arriba, y
 * se asienta en 0,35 s (fotogramas clave). `gris` (por defecto): una copia en blanco y negro.
 */
export async function apiladas(ctx: ContextoPiezas, m: Momento, a: number, largo: number, fundido: { fundido?: number }, clips: ClipTL[]): Promise<boolean> {
  const { anchoR, altoR } = ctx
  const lista = (Array.isArray(m.fotos) ? m.fotos : []).slice(0, 12)
  const fotos: MedioProyecto[] = []
  for (const f of lista) {
    const medio = await ctx.foto(f)
    if (!medio) return false
    fotos.push(m.gris === false ? medio : ((await fotoGris(ctx, medio)) ?? medio))
  }
  if (!fotos.length) return false
  const fondo = await fondoDe(ctx, m.fondo)
  const oscuro = pinza(num(m.oscurecer_fondo, 0), 0, 0.95)
  clips.push({ id: nuevoId('clip'), fuente: fondo.id, entrada: 0, salida: largo, ...(oscuro > 0.02 ? { ajustes: ajustesOscurecer(oscuro) } : {}), ...fundido })
  const tirar = azar(11)
  const anchoCaja = anchoR * pinza(num(m.ancho, 0.66), 0.1, 1)
  const paso = num(m.paso, Math.min(0.5, Math.max(0.18, (largo - 0.5) / fotos.length)))
  for (const [i, medio] of fotos.entries()) {
    const giro = tirar(-11, 11)
    const dx = tirar(-0.07, 0.07)
    const dy = tirar(-0.05, 0.05)
    const inicio = a + i * paso
    if (a + largo - inicio < MIN) continue
    // Cabe en su caja (el ancho pedido y un 42 % del alto) y lleva su borde de papel por fuera.
    const k = Math.min(anchoCaja / medio.ancho, (altoR * 0.42) / medio.alto)
    const borde = Math.max(6, Math.floor(anchoCaja / 28))
    const w = medio.ancho * k + 2 * borde
    const ancho = r3(pinza(w / anchoR, 0.05, 2))
    const y = r3(0.47 + dy)
    ctx.capas.push({
      id: nuevoId('capa'),
      fuente: medio.id,
      inicio: r3(inicio),
      duracion: r3(a + largo - inicio),
      x: r3(0.5 + dx),
      y,
      ancho,
      giro: r3(giro),
      borde: r3(borde / w),
      colorBorde: '#f4f1ea',
      sombraCapa: 0.55,
      claves: {
        ancho: [{ f: 0, v: r3(ancho * 1.25), curva: 'frena' }, { f: 0.35, v: ancho }],
        giro: [{ f: 0, v: r3(giro + 14), curva: 'frena' }, { f: 0.35, v: r3(giro) }],
        y: [{ f: 0, v: r3(y - 0.12), curva: 'frena' }, { f: 0.35, v: y }],
        opacidad: [{ f: 0, v: 0, curva: 'frena' }, { f: 0.08, v: 1 }]
      }
    })
  }
  return true
}

/**
 * El cierre de la marca (lo ponen los motores 3D: Cine 3D, Explicativo 3D): el logo del usuario, en video o en imagen,
 * después de la voz y sin texto. Si tiene la forma del cuadro, lo llena como un clip; si no (un logo cuadrado), va
 * entero en una capa sobre su fondo liso (`fondo`), sin cortarse. `inicio`: desde qué segundo del video del logo;
 * `sonido`: con su sonido (`volumen`).
 */
export async function marca(ctx: ContextoPiezas, m: Momento, a: number, largo: number, fundido: { fundido?: number }, clips: ClipTL[]): Promise<boolean> {
  const { anchoR, altoR } = ctx
  const medio = await ctx.medioReceta(m.archivo)
  if (!medio || !(medio.ancho > 0 && medio.alto > 0)) return false
  const video = medio.tipo === 'video'
  const inicio = video ? pinza(num(m.inicio, 0), 0, Math.max(0, medio.duracion - MIN)) : 0
  const sonido = video && m.sonido === true && medio.conAudio
  const volumen = sonido && typeof m.volumen === 'number' ? { sonido: { volumen: pinza(m.volumen, 0, 2) } } : {}
  const aspecto = medio.ancho / medio.alto
  const cuadro = anchoR / altoR
  if (Math.abs(aspecto - cuadro) / cuadro < 0.2) {
    // Del mismo formato: llena el cuadro, como en el motor.
    clips.push({
      id: nuevoId('clip'),
      fuente: medio.id,
      entrada: inicio,
      salida: video ? Math.min(medio.duracion, inicio + largo) : largo,
      llenar: true,
      ...(sonido ? volumen : { mudo: true }),
      ...fundido
    })
    return true
  }
  const fondo = await fondoDe(ctx, m.fondo)
  clips.push({ id: nuevoId('clip'), fuente: fondo.id, entrada: 0, salida: largo, ...fundido })
  // Entero sobre el fondo: a todo el ancho si es más ancho que el cuadro; si no, a todo el alto.
  ctx.capas.push({
    id: nuevoId('capa'),
    fuente: medio.id,
    inicio: a,
    duracion: largo,
    x: 0.5,
    y: 0.5,
    ancho: r3(aspecto > cuadro ? 1 : (altoR * aspecto) / anchoR),
    ...entradaDe(fundido)
  })
  return true
}
