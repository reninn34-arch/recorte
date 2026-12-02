import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { Writable } from 'node:stream'
import { escenaEn, type Escena } from '../../shared/motor/escena'
import { duracionTimeline, tramos } from '../../shared/timeline'
import type { Timeline } from '../../shared/timeline'
import { A_BT709, ETIQUETAS_BT709, rutaFfmpeg } from '../ffmpeg'
import type { LutPintor } from '../../shared/motor/pintor'

/**
 * El motor (fase 2, entrega 2): pinta la pista de video de la timeline cuadro a cuadro con el pintor de la tarjeta
 * gráfica (src/shared/motor) y la deja en un video intermedio casi sin pérdida. La exportación lo usa en lugar de la
 * cadena de filtros de cada clip; lo de encima (capas, rótulos, subtítulos, filtros) y el sonido siguen igual.
 *
 * Quién pinta se elige desde fuera (`usarPintorMotor`): en la app, una ventana oculta de Electron (principal/motor.ts);
 * en las pruebas, una página de Chrome. Los cuadros de cada fuente los lee FFmpeg aquí.
 */

/**
 * Una imagen de una fuente, con la primera fila arriba: RGBA, o YUV 4:2:0 en BT.709 de rango limitado (los videos sin
 * transparencia: pesa menos de la mitad y la tarjeta lo pasa a RGB).
 */
export interface ImagenRgba {
  ancho: number
  alto: number
  datos: Uint8Array
  formato?: 'rgba' | 'yuv420p'
}

/**
 * Quien pinta una escena y devuelve el cuadro (primera fila arriba, del tamaño de la escena): en RGBA, o en YUV 4:2:0
 * BT.709 de rango limitado si se pide `yuv` (con el ancho múltiplo de 8 y el alto par). Los LUT llegan solo la
 * primera vez que hacen falta (por su archivo): quien pinta los guarda.
 */
export interface PintorMotor {
  pintar(escena: Escena, imagenes: Record<string, ImagenRgba>, luts?: Record<string, LutPintor>, yuv?: boolean): Promise<Uint8Array>
  cerrar(): void
}

let fabrica: (() => Promise<PintorMotor>) | null = null

/** Dice cómo abrir un pintor (la app lo hace al arrancar; las pruebas, con su página). Sin él, no hay motor. */
export function usarPintorMotor(f: (() => Promise<PintorMotor>) | null): void {
  fabrica = f
}

export function hayPintorMotor(): boolean {
  return fabrica !== null
}

export interface FuenteMotor {
  ruta: string
  tipo: 'video' | 'imagen'
  ancho: number
  alto: number
  fps: number
  /** Lo que dura (un video): una capa más larga que él lo repite. */
  duracion?: number
}

/** Si una medida sirve para leer en YUV 4:2:0 (el color va a la mitad: ancho y alto pares). */
const par = (t: { w: number; h: number }): boolean => t.w % 2 === 0 && t.h % 2 === 0

/** Lo más grande que se lee una fuente: el doble del cuadro (de más no se ve, y por la tarjeta pasaría de sobra). */
function tamLectura(f: FuenteMotor, W: number, H: number): { w: number; h: number } {
  const k = Math.min(1, Math.max((2 * W) / f.ancho, (2 * H) / f.alto))
  const par = (x: number) => Math.max(2, Math.round(x / 2) * 2)
  return k < 1 ? { w: par(f.ancho * k), h: par(f.alto * k) } : { w: f.ancho, h: f.alto }
}

/**
 * Lee los cuadros de un video hacia delante, con FFmpeg, desde un segundo. Si se le pide uno de atrás o muy adelante,
 * vuelve a empezar desde ahí.
 */
class Lector {
  private hijo: ChildProcessWithoutNullStreams | null = null
  private desde = 0
  private indice = -1
  private actual: Uint8Array | null = null
  private cola: Buffer[] = []
  private enCola = 0
  private esperando: (() => void) | null = null
  private terminado = false
  private readonly bytes: number
  private readonly f: FuenteMotor
  private readonly tam: { w: number; h: number }

  /** Lee en YUV 4:2:0 (BT.709, rango limitado) y no en RGBA: para los videos sin transparencia. */
  readonly yuv: boolean

  constructor(f: FuenteMotor, tam: { w: number; h: number }, yuv = false) {
    this.f = f
    this.tam = tam
    this.yuv = yuv
    this.bytes = yuv ? (tam.w * tam.h * 3) / 2 : tam.w * tam.h * 4
  }

  private abrir(desde: number): void {
    this.cerrar()
    this.desde = desde
    this.indice = -1
    this.actual = null
    this.cola = []
    this.enCola = 0
    this.terminado = false
    const fps = this.f.fps > 0 ? this.f.fps : 30
    const hijo = spawn(
      rutaFfmpeg(),
      [
        '-hide_banner', '-loglevel', 'error',
        // El WebM con transparencia (piezas animadas, imágenes animadas) se lee con libvpx, que la conserva.
        '-ss', desde.toFixed(4), ...(/\.webm$/i.test(this.f.ruta) ? ['-c:v', 'libvpx-vp9'] : []), '-i', this.f.ruta,
        '-an', '-vf', this.yuv
          ? `fps=${fps},scale=${this.tam.w}:${this.tam.h}:flags=bicubic:out_color_matrix=bt709:out_range=tv,format=yuv420p`
          : `fps=${fps},scale=${this.tam.w}:${this.tam.h}:flags=bicubic,format=rgba`,
        '-f', 'rawvideo', '-pix_fmt', this.yuv ? 'yuv420p' : 'rgba', 'pipe:1'
      ],
      { windowsHide: true }
    )
    // Un proceso viejo (cerrado al saltar) aún puede mandar lo que tenía: se ignora.
    hijo.stdout.on('data', (b: Buffer) => {
      if (this.hijo !== hijo) return
      this.cola.push(b)
      this.enCola += b.length
      // No leer de más: si hay unos cuantos cuadros esperando, FFmpeg para hasta que se usen.
      if (this.enCola > this.bytes * 4) hijo.stdout.pause()
      this.esperando?.()
    })
    hijo.stdout.on('end', () => {
      if (this.hijo !== hijo) return
      this.terminado = true
      this.esperando?.()
    })
    hijo.on('error', () => {
      if (this.hijo !== hijo) return
      this.terminado = true
      this.esperando?.()
    })
    this.hijo = hijo
  }

  /** El siguiente cuadro, o null si el video se acabó. */
  private async siguiente(): Promise<Uint8Array | null> {
    while (this.enCola < this.bytes) {
      if (this.terminado) return null
      this.hijo?.stdout.resume()
      await new Promise<void>((r) => (this.esperando = r))
      this.esperando = null
    }
    // Se copia solo lo de este cuadro (juntar toda la cola en cada cuadro copiaba varias veces lo que esperaba).
    const cuadro = new Uint8Array(this.bytes)
    let lleno = 0
    while (lleno < this.bytes) {
      const b = this.cola[0]
      const n = Math.min(b.length, this.bytes - lleno)
      cuadro.set(n === b.length ? b : b.subarray(0, n), lleno)
      lleno += n
      if (n === b.length) this.cola.shift()
      else this.cola[0] = b.subarray(n)
    }
    this.enCola -= this.bytes
    if (this.enCola <= this.bytes * 4) this.hijo?.stdout.resume()
    return cuadro
  }

  /** El cuadro que se ve en el segundo `t` de la fuente (el más cercano). */
  async en(t: number): Promise<Uint8Array> {
    const fps = this.f.fps > 0 ? this.f.fps : 30
    let k = Math.round((t - this.desde) * fps)
    if (!this.hijo || k < this.indice || k - this.indice > fps * 2) {
      this.abrir(Math.max(0, t))
      k = 0
    }
    while (this.indice < k) {
      const c = await this.siguiente()
      // Pasado el final, se queda el último cuadro.
      if (!c) break
      this.actual = c
      this.indice++
    }
    if (!this.actual) {
      // Sin cuadro (el video no se pudo leer): negro.
      this.actual = new Uint8Array(this.bytes)
      if (this.yuv) this.actual.fill(16, 0, this.tam.w * this.tam.h).fill(128, this.tam.w * this.tam.h)
    }
    return this.actual
  }

  cerrar(): void {
    const hijo = this.hijo
    this.hijo = null
    if (hijo && hijo.exitCode === null) {
      hijo.stdout.destroy()
      hijo.kill('SIGKILL')
    }
  }
}

/** Una imagen fija, leída una vez. */
function leerImagen(f: FuenteMotor, tam: { w: number; h: number }): Promise<Uint8Array> {
  return new Promise((resolver, rechazar) => {
    const hijo = spawn(
      rutaFfmpeg(),
      ['-hide_banner', '-loglevel', 'error', '-i', f.ruta, '-frames:v', '1', '-vf', `scale=${tam.w}:${tam.h}:flags=bicubic,format=rgba`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'],
      { windowsHide: true }
    )
    const partes: Buffer[] = []
    hijo.stdout.on('data', (b: Buffer) => partes.push(b))
    hijo.on('error', rechazar)
    hijo.on('close', (codigo) => {
      const datos = Buffer.concat(partes)
      if (codigo !== 0 || datos.length < tam.w * tam.h * 4) rechazar(new Error(`No pude leer la imagen ${f.ruta}.`))
      else resolver(new Uint8Array(datos.subarray(0, tam.w * tam.h * 4)))
    })
  })
}

export interface PedidoVideoMotor {
  timeline: Timeline
  fuentes: Record<string, FuenteMotor>
  ancho: number
  alto: number
  fps: number
  formato: 'original' | 'vertical'
  /** Pintar también las capas de encima (gráficos, piezas, tomas de apoyo, 3D). */
  capas?: boolean
  /** Los LUT de los clips, ya leídos, por su archivo dentro del proyecto (el que lleva cada clip). */
  luts?: Record<string, LutPintor>
  /**
   * Con las capas: el video con transparencia de los textos «detrás» (pintados por el motor de textos, del tamaño del
   * cuadro), que va entre los clips y las capas (detrás de la persona recortada).
   */
  debajo?: string
  /** Pedir el cuadro en YUV 4:2:0 (BT.709, rango limitado) y no en RGBA: con el ancho múltiplo de 8 y el alto par. */
  yuv?: boolean
  /**
   * Adónde van los cuadros: un video que se escribe (mkv, casi sin pérdida) o la entrada de un FFmpeg que los recibe
   * en crudo (RGBA o, con `yuv`, YUV 4:2:0, `W×H` a `fps`) mientras exporta; al acabar, se cierra.
   */
  salida: string | Writable
  onProgreso?: (fraccion: number) => void
}

/**
 * Pinta la pista de video entera con el motor en `salida` (H.264 4:2:0 sin pérdida, BT.709), con tantos cuadros
 * como la timeline a `fps`.
 */
export async function pintarVideoMotor(p: PedidoVideoMotor): Promise<void> {
  if (!fabrica) throw new Error('El motor no está disponible en este equipo.')
  const { ancho: W, alto: H, fps } = p
  const medidas = Object.fromEntries(Object.entries(p.fuentes).map(([k, f]) => [k, { w: f.ancho, h: f.alto }]))
  const usadas = new Set(tramos(p.timeline).map((t) => t.clip.fuente))
  if (p.capas) for (const c of p.timeline.capas ?? []) usadas.add(c.fuente)
  const duraciones = Object.fromEntries(Object.entries(p.fuentes).flatMap(([k, f]) => (f.tipo === 'video' && f.duracion ? [[k, f.duracion]] : [])))
  // Los clips leen cada video con un lector; cada capa, con el suyo (pueden ir en otro segundo del mismo video).
  const lectores = new Map<string, Lector>()
  const fijas = new Map<string, { tam: { w: number; h: number }; datos: Uint8Array }>()
  for (const id of usadas) {
    const f = p.fuentes[id]
    if (!f) continue
    const tam = tamLectura(f, W, H)
    if (f.tipo === 'imagen') fijas.set(id, { tam, datos: await leerImagen(f, tam) })
    else lectores.set(id, new Lector(f, tam, par(tam)))
  }
  if (p.capas)
    for (const c of p.timeline.capas ?? []) {
      const f = p.fuentes[c.fuente]
      if (f?.tipo !== 'video') continue
      // Las capas pueden traer transparencia (WebM, MOV): en YUV solo las que no pueden tenerla.
      const tam = tamLectura(f, W, H)
      lectores.set(`capa:${c.id}`, new Lector(f, tam, par(tam) && /\.(mp4|m4v)$/i.test(f.ruta)))
    }

  const debajo = p.capas && p.debajo ? new Lector({ ruta: p.debajo, tipo: 'video', ancho: W, alto: H, fps }, { w: W, h: H }) : null
  if (debajo) lectores.set('textos:detras', debajo)

  const cuadros = Math.max(1, Math.round(duracionTimeline(p.timeline) * fps))
  const yuv = Boolean(p.yuv) && W % 8 === 0 && H % 2 === 0
  const bytesCuadro = yuv ? (W * H * 3) / 2 : W * H * 4
  const codificador =
    typeof p.salida === 'string'
      ? spawn(
          rutaFfmpeg(),
          [
            '-y', '-hide_banner', '-loglevel', 'error',
            '-f', 'rawvideo', '-pix_fmt', yuv ? 'yuv420p' : 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0',
            // Ya en 4:2:0: el paso de 4:4:4 a 4:2:0 cambia de una versión de FFmpeg a otra; de RGB a 4:2:0, no.
            '-vf', yuv ? 'null' : `${A_BT709},format=yuv420p`,
            '-c:v', 'libx264', '-preset', 'veryfast', '-qp', '0',
            ...ETIQUETAS_BT709,
            p.salida
          ],
          { windowsHide: true }
        )
      : null
  const destino: Writable = codificador ? codificador.stdin : (p.salida as Writable)
  let errorFfmpeg = ''
  let roto: Error | null = null
  destino.on('error', (e) => (roto = e))
  codificador?.stderr.on('data', (b: Buffer) => (errorFfmpeg = (errorFfmpeg + b.toString()).slice(-2000)))
  const cerrado = codificador ? new Promise<number | null>((r) => codificador.on('close', r)) : Promise.resolve(0)
  codificador?.on('error', () => {})
  const escribir = (datos: Uint8Array) =>
    new Promise<void>((resolver, rechazar) => {
      if (roto || destino.destroyed || codificador?.exitCode != null) return rechazar(new Error(errorFfmpeg.trim() || 'FFmpeg se cerró antes de tiempo.'))
      if (destino.write(datos)) resolver()
      else {
        const listo = () => {
          destino.off('close', cerrada)
          resolver()
        }
        const cerrada = () => {
          destino.off('drain', listo)
          rechazar(new Error(errorFfmpeg.trim() || 'FFmpeg se cerró antes de tiempo.'))
        }
        destino.once('drain', listo)
        destino.once('close', cerrada)
      }
    })

  const recientes = new Map<string, Uint8Array>()
  const lutsEnviados = new Set<string>()
  const pintor = await fabrica()
  // El cuadro anterior se sigue entregando a FFmpeg mientras se lee y se pinta el siguiente.
  let entregando: Promise<void> = Promise.resolve()
  try {
    for (let i = 0; i < cuadros; i++) {
      const escena = escenaEn(p.timeline, i / fps, { ancho: W, alto: H, formato: p.formato, medidas, fps, ...(p.capas ? { capas: { duraciones } } : {}) })
      const imagenes: Record<string, ImagenRgba> = {}
      if (debajo) {
        // Los textos «detrás»: el cuadro entero, con su transparencia, debajo de todas las capas.
        const t = i / fps
        escena.capas.unshift({
          id: 'textos:detras', fuente: 'textos:detras', tFuente: t, pivote: { x: W / 2, y: H / 2 }, ancla: { x: 0.5, y: 0.5 }, tam: { w: W, h: H },
          giro: 0, opacidad: 1, voltearH: false, voltearV: false, recorte: { izq: 0, der: 0, arr: 0, aba: 0 }, marco: null, sombra: null, desenfoque: 0, fusion: null
        })
        imagenes[`textos:detras@${t}`] = { ancho: W, alto: H, datos: await debajo.en(t) }
      }
      for (const c of escena.capas) {
        const clave = `${c.fuente}@${c.tFuente}`
        if (imagenes[clave]) continue
        const fija = fijas.get(c.fuente)
        const lector = lectores.get(`capa:${c.id}`)
        if (fija) imagenes[clave] = { ancho: fija.tam.w, alto: fija.tam.h, datos: fija.datos }
        else if (lector) {
          const tam = tamLectura(p.fuentes[c.fuente], W, H)
          imagenes[clave] = { ancho: tam.w, alto: tam.h, datos: await lector.en(c.tFuente), formato: lector.yuv ? 'yuv420p' : 'rgba' }
        }
      }
      for (const pi of escena.pinturas) {
        const clave = `${pi.fuente}@${pi.tFuente}`
        if (imagenes[clave]) continue
        const fija = fijas.get(pi.fuente)
        const lector = lectores.get(pi.fuente)
        if (fija) imagenes[clave] = { ancho: fija.tam.w, alto: fija.tam.h, datos: fija.datos }
        else if (lector) {
          const tam = tamLectura(p.fuentes[pi.fuente], W, H)
          // En un fundido, el clip de debajo se queda quieto en su último cuadro: se guarda para no volver atrás a leerlo.
          const guardada = `${pi.fuente}@${pi.tFuente.toFixed(4)}`
          let datos = recientes.get(guardada)
          if (!datos) {
            datos = await lector.en(pi.tFuente)
            recientes.set(guardada, datos)
            if (recientes.size > 4) recientes.delete(recientes.keys().next().value!)
          }
          imagenes[clave] = { ancho: tam.w, alto: tam.h, datos, formato: lector.yuv ? 'yuv420p' : 'rgba' }
        }
      }
      const nuevos: Record<string, LutPintor> = {}
      for (const pi of escena.pinturas) {
        const a = pi.color.lut?.archivo
        if (a && !lutsEnviados.has(a) && p.luts?.[a]) {
          nuevos[a] = p.luts[a]
          lutsEnviados.add(a)
        }
      }
      const cuadro = await pintor.pintar(escena, imagenes, nuevos, yuv)
      if (cuadro.length !== bytesCuadro) throw new Error('El motor devolvió un cuadro de otro tamaño.')
      await entregando
      entregando = escribir(cuadro)
      entregando.catch(() => {})
      p.onProgreso?.((i + 1) / cuadros)
    }
    await entregando
  } catch (error) {
    codificador?.kill()
    throw error
  } finally {
    pintor.cerrar()
    for (const l of lectores.values()) l.cerrar()
  }
  destino.end()
  const codigo = await cerrado
  if (codigo !== 0) throw new Error(errorFfmpeg.trim() || `FFmpeg terminó con código ${codigo}.`)
}
