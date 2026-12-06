import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { Writable } from 'node:stream'
import { escenaEn, type Escena } from '../../shared/motor/escena'
import { duracionTimeline, tramos } from '../../shared/timeline'
import type { LetraTL, TextoTL, Timeline } from '../../shared/timeline'
import type { PinturaCapa } from '../../shared/motor/escena'
import { abrirFotografoTextos, seMueve, type FotografoTextos } from './textosMotor'
import { A_BT709, ETIQUETAS_BT709, rutaFfmpeg } from '../ffmpeg'
import type { LutPintor } from '../../shared/motor/pintor'
import type { ConfigCodificador } from '../../shared/motor/codificador'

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
  /** Una imagen que no cambia: viaja una sola vez con sus datos y luego vacía con este nombre (ver ImagenCruda). */
  fija?: string
}

/**
 * Quien pinta una escena y devuelve el cuadro (primera fila arriba, del tamaño de la escena): en RGBA, o en YUV 4:2:0
 * BT.709 de rango limitado si se pide `yuv` (con el ancho múltiplo de 8 y el alto par). Los LUT llegan solo la
 * primera vez que hacen falta (por su archivo): quien pinta los guarda.
 */
export interface PintorMotor {
  pintar(escena: Escena, imagenes: Record<string, ImagenRgba>, luts?: Record<string, LutPintor>, yuv?: boolean): Promise<Uint8Array>
  cerrar(): void
  /**
   * El codificador de la tarjeta (WebCodecs), si quien pinta lo tiene: pinta y codifica el cuadro sin devolverlo; el H.264
   * («Annex B») va saliendo por `alTrozo`. Sin estos métodos, la imagen solo se puede sacar cuadro a cuadro (`pintar`).
   */
  abrirCodificador?(cfg: ConfigCodificador, alTrozo: (datos: Uint8Array) => void): Promise<string | null>
  pintarYCodificar?(escena: Escena, imagenes: Record<string, ImagenRgba>, luts: Record<string, LutPintor>, indice: number): Promise<void>
  /** Espera a que salgan todos los cuadros que quedaban dentro del codificador y lo cierra. */
  terminarCodificador?(): Promise<void>
  /** Codifica unos cuadros planos de esos colores YUV (para comprobar el codificador) y devuelve el H.264. */
  probarCodificador?(cfg: ConfigCodificador, colores: [number, number, number][]): Promise<{ codec: string; datos: Uint8Array } | null>
}

let fabrica: (() => Promise<PintorMotor>) | null = null

/** Dice cómo abrir un pintor (la app lo hace al arrancar; las pruebas, con su página). Sin él, no hay motor. */
export function usarPintorMotor(f: (() => Promise<PintorMotor>) | null): void {
  fabrica = f
}

export function hayPintorMotor(): boolean {
  return fabrica !== null
}

/** Abre un pintor aparte (la comprobación del codificador de la tarjeta lo usa antes de exportar). */
export function abrirPintorMotor(): Promise<PintorMotor> {
  if (!fabrica) return Promise.reject(new Error('El motor no está disponible en este equipo.'))
  return fabrica()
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
  /**
   * Los rótulos que pinta el motor de textos en cada cuadro, sin video intermedio: `debajo` va entre los clips y las
   * capas (los «detrás»), `encima`, sobre todo lo demás. Cada foto se recorta a lo que ocupa el texto.
   */
  textos?: { debajo?: TextoTL[]; encima?: TextoTL[]; letras?: LetraTL[]; urlLetras?: Record<string, string> }
  /** Pedir el cuadro en YUV 4:2:0 (BT.709, rango limitado) y no en RGBA: con el ancho múltiplo de 8 y el alto par. */
  yuv?: boolean
  /**
   * Codificar con la tarjeta (WebCodecs) en lugar de devolver cada cuadro: `salida` debe ser un Writable (la entrada de un
   * FFmpeg que solo copia) y recibe H.264 «Annex B» ya hecho, sin cuadros en crudo. Pide un pintor con codificador, el ancho
   * múltiplo de 8 y el alto par.
   */
  gpu?: ConfigCodificador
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
  const yuv = (Boolean(p.yuv) || Boolean(p.gpu)) && W % 8 === 0 && H % 2 === 0
  if (p.gpu && (!yuv || typeof p.salida === 'string')) throw new Error('El codificador de la tarjeta pide el ancho múltiplo de 8, el alto par y una salida que se pueda escribir.')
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
  // Las imágenes fijas viajan a la tarjeta una sola vez: después, solo su nombre.
  const fijasEnviadas = new Set<string>()
  const vacia = new Uint8Array(0)
  /** Con `otra`, el nombre pasa a ser otra imagen (los rótulos quietos de cada grupo comparten uno): se vuelve a enviar. */
  const imagenFija = (nombre: string, f: { tam: { w: number; h: number }; datos: Uint8Array }, otra = false): ImagenRgba => {
    const nueva = otra || !fijasEnviadas.has(nombre)
    fijasEnviadas.add(nombre)
    return { ancho: f.tam.w, alto: f.tam.h, datos: nueva ? f.datos : vacia, fija: nombre }
  }
  const pintor = await fabrica()
  const gpu = p.gpu
  if (gpu && !(pintor.abrirCodificador && pintor.pintarYCodificar && pintor.terminarCodificador)) {
    pintor.cerrar()
    throw new Error('Este pintor no tiene codificador de la tarjeta.')
  }
  const rotulos = p.textos && (p.textos.debajo?.length || p.textos.encima?.length) ? new RotulosEnVivo(p.textos, W, H) : null
  // Varios cuadros a la vez: mientras la tarjeta pinta uno, aquí se lee y se prepara el siguiente, y el anterior se
  // entrega a FFmpeg.
  const enVuelo: Promise<Uint8Array | null>[] = []
  let entregando: Promise<void> = Promise.resolve()
  let trozosPendientes = 0
  let falloEscritura: Error | null = null
  const entregarUno = async () => {
    const cuadro = await enVuelo.shift()!
    // Con el codificador de la tarjeta no vuelve ningún cuadro: lo que sale es H.264, y va solo a FFmpeg. Si una escritura
    // falló, se corta ya; y si FFmpeg va atrasado, se espera a que reciba lo pendiente (la memoria no crece sin límite).
    if (!cuadro) {
      if (falloEscritura) throw falloEscritura
      if (trozosPendientes > MAX_TROZOS_PENDIENTES) await entregando
      return
    }
    if (cuadro.length !== bytesCuadro) throw new Error('El motor devolvió un cuadro de otro tamaño.')
    await entregando
    entregando = escribir(cuadro)
    entregando.catch(() => {})
  }
  try {
    if (gpu) {
      const codec = await pintor.abrirCodificador!(gpu, (datos) => {
        trozosPendientes += datos.length
        entregando = entregando
          .then(() => escribir(datos))
          .catch((e) => {
            falloEscritura ??= e instanceof Error ? e : new Error(String(e))
            throw e
          })
          .finally(() => (trozosPendientes -= datos.length))
        entregando.catch(() => {})
      })
      if (!codec) throw new Error('La tarjeta gráfica no pudo abrir el codificador.')
    }
    for (let i = 0; i < cuadros; i++) {
      const escena = escenaEn(p.timeline, i / fps, { ancho: W, alto: H, formato: p.formato, medidas, fps, ...(p.capas ? { capas: { duraciones } } : {}) })
      const imagenes: Record<string, ImagenRgba> = {}
      if (rotulos) await rotulos.poner(escena, imagenes, i, i / fps, imagenFija)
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
        if (fija) imagenes[clave] = imagenFija(c.fuente, fija)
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
        if (fija) imagenes[clave] = imagenFija(pi.fuente, fija)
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
      const pintado: Promise<Uint8Array | null> = gpu ? pintor.pintarYCodificar!(escena, imagenes, nuevos, i).then(() => null) : pintor.pintar(escena, imagenes, nuevos, yuv)
      pintado.catch(() => {})
      enVuelo.push(pintado)
      if (enVuelo.length >= EN_VUELO) await entregarUno()
      p.onProgreso?.((i + 1) / cuadros)
    }
    while (enVuelo.length) await entregarUno()
    if (gpu) await pintor.terminarCodificador!()
    await entregando
  } catch (error) {
    codificador?.kill()
    throw error
  } finally {
    pintor.cerrar()
    rotulos?.cerrar()
    for (const l of lectores.values()) l.cerrar()
  }
  destino.end()
  const codigo = await cerrado
  if (codigo !== 0) throw new Error(errorFfmpeg.trim() || `FFmpeg terminó con código ${codigo}.`)
}

/** Cuánto H.264 puede esperar a que FFmpeg lo reciba antes de frenar los cuadros (unos MB: son pocos segundos de video). */
const MAX_TROZOS_PENDIENTES = 8 * 1024 * 1024

/** Cuántos cuadros se piden a la tarjeta antes de esperar el primero. */
const EN_VUELO = 3

/** Lo que ocupa una imagen RGBA: el rectángulo con algo de transparencia distinta de 0 (null si está vacía). */
function ocupado(datos: Uint8Array, W: number, H: number): { x: number; y: number; w: number; h: number } | null {
  if (datos.byteOffset % 4) datos = datos.slice()
  const px = new Uint32Array(datos.buffer, datos.byteOffset, W * H)
  // La transparencia es el byte alto de cada píxel (RGBA en memoria de orden little-endian).
  let arr = -1
  for (let y = 0; y < H && arr < 0; y++)
    for (let x = y * W, fin = x + W; x < fin; x++)
      if (px[x] >>> 24) {
        arr = y
        break
      }
  if (arr < 0) return null
  let aba = arr
  for (let y = H - 1; y > arr; y--) {
    let hay = false
    for (let x = y * W, fin = x + W; x < fin; x++)
      if (px[x] >>> 24) {
        hay = true
        break
      }
    if (hay) {
      aba = y
      break
    }
  }
  let izq = W
  let der = -1
  for (let y = arr; y <= aba; y++) {
    const fila = y * W
    for (let x = 0; x < izq; x++)
      if (px[fila + x] >>> 24) {
        izq = x
        break
      }
    for (let x = W - 1; x > der; x--)
      if (px[fila + x] >>> 24) {
        der = x
        break
      }
  }
  return { x: izq, y: arr, w: der - izq + 1, h: aba - arr + 1 }
}

/** Un trozo de una imagen RGBA. */
function recortar(datos: Uint8Array, W: number, r: { x: number; y: number; w: number; h: number }): Uint8Array {
  const sal = new Uint8Array(r.w * r.h * 4)
  for (let y = 0; y < r.h; y++) {
    const desde = ((r.y + y) * W + r.x) * 4
    sal.set(datos.subarray(desde, desde + r.w * 4), y * r.w * 4)
  }
  return sal
}

/**
 * Los rótulos del motor de textos puestos en cada cuadro como una capa más (sin el video con transparencia de antes):
 * la foto de lo que se ve se recorta a lo que ocupa y, mientras los rótulos no se mueven, la tarjeta guarda la misma.
 * De cada grupo se guarda solo la última foto quieta (una por grupo, aquí y en la tarjeta): cuando cambian, se manda
 * la nueva con el mismo nombre.
 */
class RotulosEnVivo {
  private fotografo: Promise<FotografoTextos> | null = null
  private quietas = new Map<'debajo' | 'encima', { clave: string; foto: { r: { x: number; y: number; w: number; h: number }; datos: Uint8Array } | null }>()

  private readonly t: { debajo?: TextoTL[]; encima?: TextoTL[]; letras?: LetraTL[]; urlLetras?: Record<string, string> }
  private readonly W: number
  private readonly H: number

  constructor(t: { debajo?: TextoTL[]; encima?: TextoTL[]; letras?: LetraTL[]; urlLetras?: Record<string, string> }, W: number, H: number) {
    this.t = t
    this.W = W
    this.H = H
  }

  async poner(
    escena: { capas: PinturaCapa[] },
    imagenes: Record<string, ImagenRgba>,
    i: number,
    tiempo: number,
    imagenFija: (nombre: string, f: { tam: { w: number; h: number }; datos: Uint8Array }, otra?: boolean) => ImagenRgba
  ): Promise<void> {
    for (const grupo of ['debajo', 'encima'] as const) {
      const visibles = (this.t[grupo] ?? []).filter((x) => x.texto.trim() && tiempo >= x.inicio && tiempo < x.inicio + x.duracion)
      if (!visibles.length) continue
      const mueve = visibles.some(seMueve)
      const clave = visibles.map((x) => x.id).join('|')
      const guardada = this.quietas.get(grupo)
      let foto = !mueve && guardada?.clave === clave ? guardada.foto : undefined
      const otra = foto === undefined
      if (foto === undefined) {
        this.fotografo ??= abrirFotografoTextos()
        const datos = await (await this.fotografo).pintar({ ancho: this.W, alto: this.H, tiempo, textos: visibles, letras: this.t.letras, urlLetras: this.t.urlLetras })
        if (datos.length !== this.W * this.H * 4) throw new Error('El motor de textos devolvió un cuadro de otro tamaño.')
        const r = ocupado(datos, this.W, this.H)
        foto = r ? { r, datos: recortar(datos, this.W, r) } : null
        if (!mueve) this.quietas.set(grupo, { clave, foto })
      }
      if (!foto) continue
      const { r } = foto
      const fuente = `texto:${grupo}`
      const capa: PinturaCapa = {
        id: fuente, fuente, tFuente: i, pivote: { x: r.x + r.w / 2, y: r.y + r.h / 2 }, ancla: { x: 0.5, y: 0.5 }, tam: { w: r.w, h: r.h },
        giro: 0, opacidad: 1, voltearH: false, voltearV: false, recorte: { izq: 0, der: 0, arr: 0, aba: 0 }, marco: null, sombra: null, desenfoque: 0, fusion: null
      }
      if (grupo === 'debajo') escena.capas.unshift(capa)
      else escena.capas.push(capa)
      imagenes[`${fuente}@${i}`] = mueve ? { ancho: r.w, alto: r.h, datos: foto.datos } : imagenFija(`texto:${grupo}`, { tam: { w: r.w, h: r.h }, datos: foto.datos }, otra)
    }
  }

  cerrar(): void {
    this.fotografo?.then((f) => f.cerrar()).catch(() => {})
  }
}
