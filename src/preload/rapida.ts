import { ipcRenderer } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { closeSync, openSync, readSync, renameSync, statSync, writeSync } from 'node:fs'
import { escenaEn, type PinturaCapa } from '../shared/motor/escena'
import { Pintor, type TexturaFuente } from '../shared/motor/pintor'
import type { FlujoRapido, FuenteRapida, PedidoRapido } from '../shared/motor/rapida'
import { duracionTimeline, filtrosEn } from '../shared/timeline'

/**
 * La ventana oculta de la exportación rápida: la tarjeta gráfica decodifica (WebCodecs), pinta (el mismo pintor que el
 * monitor) y codifica (WebCodecs), sin que los cuadros pasen por la memoria del equipo ni de un programa a otro.
 */

const INICIO_NAL = Buffer.from([0, 0, 1])

/** Un flujo Annex B partido en sus cuadros, leído del archivo a medida que hace falta. */
class Flujo {
  private fd: number
  /** Dónde empieza cada cuadro en el archivo (y, al final, dónde acaba el último). */
  private readonly donde: number[] = [0]

  constructor(f: FlujoRapido) {
    this.fd = openSync(f.archivo, 'r')
    const total = statSync(f.archivo).size
    const trozo = Buffer.alloc(4 << 20)
    let base = 0
    let conImagen = false
    while (base < total) {
      const n = readSync(this.fd, trozo, 0, trozo.length, base)
      const b = trozo.subarray(0, n)
      let visto = 0
      for (let j = b.indexOf(INICIO_NAL); j >= 0 && j + 3 < n; j = b.indexOf(INICIO_NAL, j + 3)) {
        const tipo = f.codec === 'h264' ? b[j + 3] & 31 : (b[j + 3] >> 1) & 63
        const separador = f.codec === 'h264' ? tipo === 9 : tipo === 35
        const imagen = f.codec === 'h264' ? tipo >= 1 && tipo <= 5 : tipo <= 31
        // Un cuadro nuevo empieza en el primer separador después de una imagen.
        if (separador && conImagen) {
          this.donde.push(base + (j > 0 && b[j - 1] === 0 ? j - 1 : j))
          conImagen = false
        }
        if (imagen) conImagen = true
        visto = j + 3
      }
      if (n < trozo.length) break
      // Lo último se vuelve a mirar: un inicio de NAL puede quedar partido entre dos trozos.
      base += Math.max(visto, n - 4)
    }
    this.donde.push(total)
    if (this.donde.length - 1 !== f.cuadros.length) throw new Error(`El video no se pudo partir por cuadros (${this.donde.length - 1} de ${f.cuadros.length}).`)
  }

  cuadro(i: number): Uint8Array {
    const b = Buffer.alloc(this.donde[i + 1] - this.donde[i])
    readSync(this.fd, b, 0, b.length, this.donde[i])
    return b
  }

  cerrar(): void {
    closeSync(this.fd)
  }
}

/** Los cuadros de un video decodificados por la tarjeta, hacia delante; si se pide uno de atrás, vuelve a una clave. */
class LectorGpu {
  private dec: VideoDecoder | null = null
  private listos: VideoFrame[] = []
  private actual: VideoFrame | null = null
  private enviado = 0
  private vaciando = false
  private vacio = false
  private error: Error | null = null
  private avisar: (() => void) | null = null
  /** Los segundos de los cuadros, en el orden en que se ven. */
  private readonly orden: number[]
  /** Dónde está cada cuadro clave, en orden: para no recorrer el video entero en cada cuadro. */
  private readonly claves: number[]
  private readonly cfg: FlujoRapido
  private readonly flujo: Flujo

  constructor(cfg: FlujoRapido, flujo: Flujo) {
    this.cfg = cfg
    this.flujo = flujo
    this.orden = cfg.cuadros.map((c) => c.t).sort((a, b) => a - b)
    this.claves = cfg.cuadros.flatMap((c, i) => (c.clave ? [i] : []))
  }

  private aviso = (): void => {
    const a = this.avisar
    this.avisar = null
    a?.()
  }

  private abrir(desde: number): void {
    this.cerrar()
    this.error = null
    this.vaciando = false
    this.vacio = false
    this.enviado = desde
    this.dec = new VideoDecoder({
      output: (f) => {
        const { giro } = this.cfg
        if (giro) {
          // El mismo cuadro con la marca de giro: no copia la imagen, y al subirlo a la tarjeta sale derecho.
          const derecho = new VideoFrame(f, { rotation: giro } as VideoFrameInit)
          f.close()
          f = derecho
        }
        this.listos.push(f)
        this.aviso()
      },
      error: (e) => {
        this.error = e
        this.aviso()
      }
    })
    this.dec.addEventListener('dequeue', this.aviso)
    this.dec.configure({ codec: this.cfg.codigo, hardwareAcceleration: 'prefer-hardware' })
  }

  /** El cuadro que se ve en el segundo `t`, con un margen de medio cuadro de la salida. Es del lector: no se cierra. */
  async en(t: number, margen: number): Promise<VideoFrame> {
    let k = 0
    for (let lo = 0, hi = this.orden.length - 1; lo <= hi; ) {
      const m = (lo + hi) >> 1
      if (this.orden[m] <= t + margen) {
        k = m
        lo = m + 1
      } else hi = m - 1
    }
    const quiero = Math.round(this.orden[k] * 1e6)
    const cuadros = this.cfg.cuadros
    let clave = 0
    for (let lo = 0, hi = this.claves.length - 1; lo <= hi; ) {
      const m = (lo + hi) >> 1
      if (cuadros[this.claves[m]].t <= this.orden[k] + 1e-6) {
        clave = this.claves[m]
        lo = m + 1
      } else hi = m - 1
    }
    if (!this.dec || (this.actual && this.actual.timestamp > quiero) || clave > this.enviado) this.abrir(clave)
    let desde = performance.now()
    for (;;) {
      while (this.listos.length && this.listos[0].timestamp <= quiero) {
        this.actual?.close()
        this.actual = this.listos.shift()!
        desde = performance.now()
      }
      if (this.actual && (this.actual.timestamp >= quiero || this.listos.length)) return this.actual
      if (this.error) throw this.error
      const dec = this.dec!
      // Pocos cuadros listos a la vez: la tarjeta tiene un número fijo de huecos y se queda parada si no se sueltan.
      while (this.enviado < cuadros.length && dec.decodeQueueSize < 16 && this.listos.length < 6) {
        const i = this.enviado++
        dec.decode(new EncodedVideoChunk({ type: cuadros[i].clave ? 'key' : 'delta', timestamp: Math.round(cuadros[i].t * 1e6), data: this.flujo.cuadro(i) }))
      }
      if (this.enviado >= cuadros.length && !this.vaciando) {
        this.vaciando = true
        void dec.flush().then(
          () => {
            this.vacio = true
            this.aviso()
          },
          () => this.aviso()
        )
      }
      if (this.vacio && !this.listos.length) {
        if (this.actual) return this.actual
        throw new Error('La tarjeta no devolvió ningún cuadro del video.')
      }
      if (performance.now() - desde > 10_000) throw new Error('La tarjeta dejó de decodificar el video.')
      if (!this.listos.length) {
        await new Promise<void>((r) => {
          this.avisar = r
          setTimeout(r, 20)
        })
      }
    }
  }

  cerrar(): void {
    if (this.dec && this.dec.state !== 'closed') this.dec.close()
    this.dec = null
    for (const f of this.listos) f.close()
    this.listos = []
    this.actual?.close()
    this.actual = null
  }
}

/** Lo que la tarjeta no decodifica (WebM con transparencia, 10 bits…), leído por FFmpeg en RGBA, hacia delante. */
class LectorFfmpeg {
  private hijo: ChildProcessWithoutNullStreams | null = null
  private desde = 0
  private indice = -1
  private actual: Buffer | null = null
  /** El sitio de los cuadros: uno solo, que se rellena cada vez (uno nuevo por cuadro llenaba la memoria). */
  private sitio: Buffer | null = null
  private pend: Buffer[] = []
  private hay = 0
  private fin = false
  private fallo: Error | null = null
  /** Cuántas veces se ha arrancado: el cuadro 0 de un arranque no es el de otro. */
  private serie = 0
  private avisar: (() => void) | null = null
  private readonly bytes: number
  private readonly f: FuenteRapida
  private readonly ffmpeg: string

  constructor(f: FuenteRapida, ffmpeg: string) {
    this.f = f
    this.ffmpeg = ffmpeg
    this.bytes = f.lectura.w * f.lectura.h * 4
  }

  private abrir(desde: number): void {
    this.cerrar()
    this.desde = desde
    this.indice = -1
    this.actual = null
    this.pend = []
    this.hay = 0
    this.fin = false
    this.fallo = null
    this.serie++
    const fps = this.f.fps > 0 ? this.f.fps : 30
    const hijo = spawn(
      this.ffmpeg,
      [
        '-hide_banner', '-loglevel', 'error', '-ss', desde.toFixed(4), ...(/\.webm$/i.test(this.f.ruta) ? ['-c:v', 'libvpx-vp9'] : []), '-i', this.f.ruta,
        '-an', '-vf', `fps=${fps},scale=${this.f.lectura.w}:${this.f.lectura.h}:flags=bicubic,format=rgba`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'
      ],
      { windowsHide: true }
    )
    const aviso = (): void => {
      const a = this.avisar
      this.avisar = null
      a?.()
    }
    hijo.stdout.on('data', (b: Buffer) => {
      if (this.hijo !== hijo) return
      this.pend.push(b)
      this.hay += b.length
      if (this.hay > this.bytes * 4) hijo.stdout.pause()
      aviso()
    })
    let dicho = ''
    hijo.stderr.on('data', (b: Buffer) => (dicho = (dicho + b.toString()).slice(-1000)))
    const acabar = (fallo: Error | null): void => {
      if (this.hijo !== hijo) return
      this.fin = true
      this.fallo ??= fallo
      aviso()
    }
    // El final normal (se acabó el video) repite el último cuadro; un fallo de FFmpeg se dice.
    hijo.on('close', (c) => acabar(c === 0 ? null : new Error(dicho.trim() || `FFmpeg no pudo leer ${this.f.ruta} (código ${c}).`)))
    hijo.on('error', acabar)
    this.hijo = hijo
  }

  async en(t: number): Promise<{ datos: Buffer; version: string }> {
    const fps = this.f.fps > 0 ? this.f.fps : 30
    let k = Math.round((t - this.desde) * fps)
    if (!this.hijo || k < this.indice || k - this.indice > fps * 2) {
      this.abrir(Math.max(0, t))
      k = 0
    }
    while (this.indice < k) {
      while (this.hay < this.bytes && !this.fin) {
        this.hijo?.stdout.resume()
        await new Promise<void>((r) => {
          this.avisar = r
          setTimeout(r, 20)
        })
      }
      if (this.hay < this.bytes) {
        if (this.fallo) throw this.fallo
        break
      }
      const cuadro = (this.sitio ??= Buffer.alloc(this.bytes))
      for (let lleno = 0; lleno < this.bytes; ) {
        const b = this.pend[0]
        const n = Math.min(b.length, this.bytes - lleno)
        b.copy(cuadro, lleno, 0, n)
        lleno += n
        if (n === b.length) this.pend.shift()
        else this.pend[0] = b.subarray(n)
      }
      this.hay -= this.bytes
      this.actual = cuadro
      this.indice++
    }
    this.actual ??= Buffer.alloc(this.bytes)
    return { datos: this.actual, version: `${this.serie}:${this.indice}` }
  }

  cerrar(): void {
    const h = this.hijo
    this.hijo = null
    if (h && h.exitCode === null) {
      h.stdout.destroy()
      h.kill('SIGKILL')
    }
  }
}

/** Las texturas de la tarjeta donde se ponen las imágenes de cada cuadro; se reusan de un cuadro a otro. */
class Texturas {
  private todas = new Map<string, { textura: TexturaFuente; version: string | null }>()
  private readonly gl: WebGL2RenderingContext

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
  }

  /** La textura `nombre`. La imagen se sube solo si lo que tiene no es `version` (null: lo que tenga vale). */
  poner(nombre: string, version: string | null, ancho: number, alto: number, imagen: () => TexImageSource | Uint8Array): TexturaFuente {
    const gl = this.gl
    let t = this.todas.get(nombre)
    if (!t || t.textura.ancho !== ancho || t.textura.alto !== alto) {
      if (t) gl.deleteTexture(t.textura.textura)
      const textura = gl.createTexture()!
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, textura)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      t = { textura: { textura, ancho, alto }, version: null }
      this.todas.set(nombre, t)
    } else if (version === null || t.version === version) return t.textura
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, t.textura.textura)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    const im = imagen()
    if (im instanceof Uint8Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ancho, alto, 0, gl.RGBA, gl.UNSIGNED_BYTE, im)
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im)
    t.version = version
    return t.textura
  }
}

interface Rotulos {
  debajo: { capa: PinturaCapa; clave: string }[]
  encima: { capa: PinturaCapa; clave: string; limpio?: boolean }[]
  imagenes: Record<string, { ancho: number; alto: number; datos: Uint8Array }>
}

/** El codec H.264 (perfil High) del nivel que aguanta esa medida. */
function codecSalida(ancho: number, alto: number, fps: number): string {
  const mb = Math.ceil(ancho / 16) * Math.ceil(alto / 16)
  const nivel = mb <= 8192 && mb * fps <= 245760 ? '28' : mb <= 8704 && mb * fps <= 522240 ? '2a' : mb <= 36864 && mb * fps <= 983040 ? '33' : '34'
  return `avc1.6400${nivel}`
}

async function exportar(p: PedidoRapido): Promise<void> {
  const { ancho: W, alto: H, fps } = p
  const lienzo = new OffscreenCanvas(W, H)
  const pintor = new Pintor(lienzo)
  const gl = pintor.gl
  const texturas = new Texturas(gl)
  const flujos = new Map<string, Flujo>()
  const lectores = new Map<string, LectorGpu | LectorFfmpeg>()
  const lector = (nombre: string, fuente: string): LectorGpu | LectorFfmpeg => {
    let l = lectores.get(nombre)
    if (!l) {
      const f = p.fuentes[fuente]
      if (f.flujo) {
        let flujo = flujos.get(fuente)
        if (!flujo) flujos.set(fuente, (flujo = new Flujo(f.flujo)))
        l = new LectorGpu(f.flujo, flujo)
      } else l = new LectorFfmpeg(f, p.ffmpeg)
      lectores.set(nombre, l)
    }
    return l
  }
  /** La imagen de `fuente` en el segundo `t`, puesta en la textura `textura`. */
  const imagenDe = async (nombre: string, fuente: string, t: number, textura: string): Promise<TexturaFuente> => {
    const f = p.fuentes[fuente]
    if (f.datos) return texturas.poner(`fija:${fuente}`, '1', f.lectura.w, f.lectura.h, () => f.datos!)
    const l = lector(nombre, fuente)
    if (l instanceof LectorGpu) {
      const v = await l.en(t, 0.5 / fps)
      return texturas.poner(textura, `${fuente}@${v.timestamp}`, v.displayWidth, v.displayHeight, () => v)
    }
    const { datos, version } = await l.en(t)
    return texturas.poner(textura, `${fuente}@${version}`, f.lectura.w, f.lectura.h, () => datos)
  }

  let error: Error | null = null
  const cfg: VideoEncoderConfig = {
    codec: codecSalida(W, H, fps),
    width: W,
    height: H,
    framerate: fps,
    bitrateMode: 'quantizer',
    latencyMode: 'realtime',
    hardwareAcceleration: 'prefer-hardware',
    avc: { format: 'annexb' },
    alpha: 'discard'
  }
  if (!(await VideoEncoder.isConfigSupported(cfg)).supported) throw new Error('La tarjeta gráfica no codifica H.264 a esta medida.')
  const cuadros = Math.max(1, Math.round(duracionTimeline(p.timeline) * fps))
  const medidas = Object.fromEntries(Object.entries(p.fuentes).map(([k, f]) => [k, { w: f.ancho, h: f.alto }]))
  const duraciones = Object.fromEntries(Object.entries(p.fuentes).flatMap(([k, f]) => (f.tipo === 'video' && f.duracion ? [[k, f.duracion]] : [])))
  const conRotulo = (t: number): boolean => p.conTextos && p.timeline.textos.some((x) => x.texto.trim() && t >= x.inicio && t < x.inicio + x.duracion)
  /** El cuadro quieto que hay en la textura del clip que sale en un fundido. */
  let quieto = null as { nombre: string; textura: TexturaFuente } | null
  // Los rótulos se piden unos cuadros por delante: la app los fotografía mientras la tarjeta sigue con lo demás.
  const pedidos = new Map<number, Promise<Rotulos>>()
  let pedido = 0
  const partes: { desde: number; hasta: number; salida: string; final?: string }[] = p.tramos ?? [{ desde: 0, hasta: cuadros, salida: p.salida }]
  const orden = partes.flatMap((x) => Array.from({ length: x.hasta - x.desde }, (_, k) => x.desde + k))
  /** De qué tramo es cada cuadro. */
  const tramoDe = new Map(partes.flatMap((x, k) => Array.from({ length: x.hasta - x.desde }, (_, n) => [x.desde + n, k] as const)))
  const abiertos = new Map<number, { fd: number; faltan: number }>()
  /** Un cuadro ya codificado, al archivo de su tramo. Con el último, queda con su nombre: si se corta, no se pierde. */
  const guardar = (n: number, trozo: EncodedVideoChunk): void => {
    const k = tramoDe.get(n)!
    const x = partes[k]
    let a = abiertos.get(k)
    if (!a) abiertos.set(k, (a = { fd: openSync(x.salida, 'w'), faltan: x.hasta - x.desde }))
    const b = new Uint8Array(trozo.byteLength)
    trozo.copyTo(b)
    // Una escritura puede quedarse corta (disco lleno): hasta que esté todo, el tramo no cuenta.
    for (let escrito = 0; escrito < b.length; ) {
      const n = writeSync(a.fd, b, escrito)
      if (n <= 0) throw new Error('No se pudo escribir la exportación (¿disco lleno?).')
      escrito += n
    }
    if (--a.faltan) return
    closeSync(a.fd)
    abiertos.delete(k)
    if (x.final) renameSync(x.salida, x.final)
  }
  // La tarjeta codifica a la vez dos tramos mejor que uno (un 30 % más): uno cada codificador, por turnos.
  const codificadores = Array.from({ length: Math.min(W * H > 4_000_000 ? 1 : 2, partes.length) }, () => {
    let ultimo = -1
    const c = new VideoEncoder({
      output: (trozo) => {
        // El MP4 se arma con el flujo en crudo: si el codificador reordenara cuadros, los tiempos saldrían mal.
        if (trozo.timestamp <= ultimo) {
          // Sin guardarlo: un tramo con los cuadros cambiados no debe quedar como hecho.
          error = new Error('El codificador de la tarjeta reordenó los cuadros.')
          return
        }
        ultimo = trozo.timestamp
        if (error) return
        try {
          guardar(Math.round((trozo.timestamp * fps) / 1e6), trozo)
        } catch (e) {
          error = e as Error
        }
      },
      error: (e) => (error = e)
    })
    c.configure(cfg)
    return c
  })
  let hechos = 0
  try {
    for (const i of orden) {
      if (error) throw error
      const tramo = tramoDe.get(i)!
      const codificador = codificadores[tramo % codificadores.length]
      const t = i / fps
      for (; pedido < orden.length && pedido <= hechos + 40; pedido++) {
        const n = orden[pedido]
        if (!conRotulo(n / fps)) continue
        const r = ipcRenderer.invoke('rapida:rotulos', n) as Promise<Rotulos>
        r.catch(() => {})
        pedidos.set(n, r)
      }
      const escena = escenaEn(p.timeline, t, { ancho: W, alto: H, formato: p.formato, medidas, fps, ...(p.capas ? { capas: { duraciones } } : {}) })
      const imagenes = new Map<string, TexturaFuente>()
      for (const [n, pi] of escena.pinturas.entries()) {
        const clave = `${pi.fuente}@${pi.tFuente}`
        const f = p.fuentes[pi.fuente]
        if (imagenes.has(clave) || !f) continue
        // En un fundido, el clip que sale se queda quieto en su último cuadro: va en su textura y se lee una sola vez.
        if (escena.pinturas.length === 2 && n === 0 && !f.datos) {
          const nombre = `${pi.fuente}@${pi.tFuente.toFixed(4)}`
          if (quieto?.nombre !== nombre) quieto = { nombre, textura: await imagenDe(pi.fuente, pi.fuente, pi.tFuente, 'quieto') }
          imagenes.set(clave, quieto.textura)
        } else imagenes.set(clave, await imagenDe(pi.fuente, pi.fuente, pi.tFuente, `clip:${n}`))
      }
      for (const c of escena.capas) {
        const clave = `${c.fuente}@${c.tFuente}`
        if (!imagenes.has(clave) && p.fuentes[c.fuente]) imagenes.set(clave, await imagenDe(`capa:${c.id}`, c.fuente, c.tFuente, `capa:${c.id}`))
      }
      const vineta = filtrosEn(p.timeline, t)?.vineta ?? 0
      let limpias: PinturaCapa[] = []
      if (conRotulo(t)) {
        const r = await pedidos.get(i)!
        pedidos.delete(i)
        if (vineta) limpias = r.encima.filter((x) => x.limpio).map((x) => x.capa)
        escena.capas = [...r.debajo.map((x) => x.capa), ...escena.capas, ...r.encima.filter((x) => !vineta || !x.limpio).map((x) => x.capa)]
        for (const { capa, clave } of [...r.debajo, ...r.encima]) {
          const im = r.imagenes[clave]
          // Un rótulo quieto llega con sus datos una sola vez; después, vacío: se usa la textura que ya está.
          imagenes.set(`${capa.fuente}@${capa.tFuente}`, texturas.poner(capa.fuente, im.datos.length ? `${i}` : null, im.ancho, im.alto, () => im.datos))
        }
      }
      pintor.pintar(escena, (f, tf) => imagenes.get(`${f}@${tf}`) ?? null, (a) => p.luts[a] ?? null)
      if (vineta) {
        pintor.vineta(vineta)
        pintor.encima(limpias, W, H, (f, tf) => imagenes.get(`${f}@${tf}`) ?? null)
      }
      const cuadro = new VideoFrame(lienzo, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) })
      // Una cola corta: cada cuadro en espera ocupa memoria de la tarjeta, y con más no se termina antes.
      while (codificador.encodeQueueSize > 8 && !error) {
        await new Promise<void>((r) => {
          codificador.addEventListener('dequeue', () => r(), { once: true })
          setTimeout(r, 20)
        })
      }
      codificador.encode(cuadro, { keyFrame: (i - partes[tramo].desde) % (fps * 2) === 0, avc: { quantizer: p.qp } } as VideoEncoderEncodeOptions)
      cuadro.close()
      if (hechos++ % 5 === 0) ipcRenderer.send('rapida:avance', hechos / orden.length)
    }
    await Promise.all(codificadores.map((c) => c.flush()))
    if (error) throw error
    if (gl.isContextLost()) throw new Error('La tarjeta gráfica se reinició a mitad de la exportación.')
    if (abiertos.size) throw new Error('El codificador de la tarjeta no devolvió todos los cuadros.')
  } finally {
    for (const c of codificadores) if (c.state !== 'closed') c.close()
    for (const l of lectores.values()) l.cerrar()
    for (const f of flujos.values()) f.cerrar()
    for (const a of abiertos.values()) closeSync(a.fd)
  }
}

ipcRenderer.on('rapida:exportar', (_e, p: PedidoRapido) => {
  exportar(p).then(
    () => ipcRenderer.send('rapida:fin', null),
    (e) => ipcRenderer.send('rapida:fin', e instanceof Error ? e.message : String(e))
  )
})

ipcRenderer.send('rapida:listo')
