import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { pathAmpliado, resolverBinario } from './binarios'
import { colaUtil } from './adaptadoresagente'
import { ffmpegAsync, probeVideo } from './ffmpeg'
import { matarArbol, Parado } from './ia'
import { apuntarMuse } from './uso'
import { MAX_REFERENCIAS_MUSE, MODELO_MUSE_IMAGEN, MODELO_MUSE_VIDEO, type PedidoFlow, type ResultadoFlow } from '../shared/flow'

/**
 * Videos (Muse Video 2) e imágenes (Muse Image 2) con la suscripción de Muse Code del usuario. No hace falta llave: se
 * le pide a Muse Code, el programa de Meta, que use su herramienta y deje el archivo en su carpeta de trabajo
 * (`generated_videos/` o `generated_images/`, según https://dev.meta.ai/docs/muse-code/video-generation).
 *
 * - Sale del cupo del plan (cada 5 horas y por semana), no de créditos: por eso va de uno en uno y nunca se reintenta
 *   solo. Cortar la espera no cancela un video que Meta ya aceptó.
 * - `--contributor-mode off`: lo que el usuario manda no se usa para entrenar los modelos de Meta.
 * - Poco esfuerzo: solo tiene que llamar a la herramienta, y pensar también gasta cupo (por defecto usa el máximo).
 * - Sin sus permisos completos: para generar no necesita la terminal.
 */

export interface EstadoMuse {
  instalado: boolean
  conectado: boolean
}

const credenciales = () => process.env.MUSE_AUTH_PATH || join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'muse', 'auth.json')

/** `activo`: el agente Muse no está desconectado en Obsicut (lo sabe agentes.ts). */
export function estadoMuse(activo = true): EstadoMuse {
  const instalado = resolverBinario('muse') !== null
  return { instalado, conectado: instalado && activo && existsSync(credenciales()) }
}

/** Con qué cuenta de Meta se inició sesión (solo el correo; las claves no se leen para nada más). */
export function cuentaMuse(): string | undefined {
  try {
    const c = JSON.parse(readFileSync(credenciales(), 'utf8')) as { providers?: { meta?: { user_email?: unknown } } }
    const correo = c.providers?.meta?.user_email
    return typeof correo === 'string' ? correo : undefined
  } catch {
    return undefined
  }
}

let leyendoUso: Promise<boolean> | null = null
/** ¿Se está leyendo el cupo ahora? (el panel lo indica). */
export const leyendoMuse = (): boolean => leyendoUso !== null
/** Lee el cupo del plan con `muse usage --json`: no usa el modelo ni gasta. */
export function leerUsoMuse(): Promise<boolean> {
  const muse = resolverBinario('muse')
  if (leyendoUso || !muse) return leyendoUso ?? Promise.resolve(false)
  const inicio = Date.now()
  const cuenta = cuentaMuse()
  leyendoUso = new Promise<boolean>((resolver) => {
    const hijo = spawn(`"${muse}" usage --json`, { shell: true, windowsHide: true, env: { ...process.env, PATH: pathAmpliado() } })
    let salida = ''
    const reloj = setTimeout(() => matarArbol(hijo), 45_000)
    hijo.stdout.on('data', (b: Buffer) => (salida += b.toString('utf8')))
    hijo.on('error', () => (clearTimeout(reloj), resolver(false)))
    hijo.on('close', () => {
      clearTimeout(reloj)
      // Si cambió la cuenta mientras leía, esa lectura es de la otra.
      resolver(cuentaMuse() === cuenta && apuntarMuse(salida, inicio, cuenta))
    })
    hijo.stdin.end()
  }).finally(() => (leyendoUso = null))
  return leyendoUso
}

const ES_VIDEO = /\.(mp4|mov|webm)$/i
const ES_IMAGEN = /\.(png|jpe?g|webp)$/i

/** Lo generado en la carpeta de trabajo (sin las referencias, que van en `referencias/`), lo más nuevo primero. */
export function generadosEn(raiz: string, tipo: PedidoFlow['tipo']): string[] {
  const lista: { ruta: string; fecha: number }[] = []
  const recorrer = (dir: string, nivel: number) => {
    for (const n of readdirSync(dir, { withFileTypes: true })) {
      const r = join(dir, n.name)
      if (n.isDirectory()) {
        if (nivel < 3 && !(nivel === 0 && n.name === 'referencias')) recorrer(r, nivel + 1)
      } else if ((tipo === 'video' ? ES_VIDEO : ES_IMAGEN).test(n.name) && statSync(r).size > 0) lista.push({ ruta: r, fecha: statSync(r).mtimeMs })
    }
  }
  recorrer(raiz, 0)
  return lista.sort((a, b) => b.fecha - a.fecha).map((x) => x.ruta)
}

/** Lo que se le pide a Muse Code: una sola generación, con el prompt tal cual. */
export function instruccionMuse(p: Pick<PedidoFlow, 'tipo' | 'prompt' | 'formato' | 'segundos'>, referencias: string[], editar = false): string {
  const video = p.tipo === 'video'
  if (editar) {
    return [
      `Edit an existing video with your built-in video tool (Muse Video 2). Make exactly ONE edited clip. Duration: ${segundosMuse(p.segundos)} seconds. Aspect ratio: ${p.formato}.`,
      'Do not draw it with code. Do not create variations, do not retry and do not regenerate: each generation spends the allowance of the user. If the tool fails, stop and say why.',
      'Reference video to edit: referencias/video.mp4. It already has the right size and 24 fps: do not convert it.',
      ...(referencias.length ? [`Reference images, in order: ${referencias.join(', ')}. Pass all of them to the tool together with the video.`] : []),
      'Pass this description to the tool as it is, only adapting how the references are named (it may be in Spanish):',
      '"""',
      p.prompt,
      'Keep the framing, the camera, the timing and everything that is not mentioned exactly as in the reference video. One continuous shot.',
      '"""',
      'When the file is saved, reply only with its path.'
    ].join('\n')
  }
  return [
    video
      ? `Create exactly ONE video clip with your built-in video tool (Muse Video 2). Duration: ${segundosMuse(p.segundos)} seconds. Aspect ratio: ${p.formato}.`
      : `Create exactly ONE image with your built-in image tool (Muse Image 2). Aspect ratio: ${p.formato}.`,
    'Do not draw it with code. Do not create variations, do not retry and do not regenerate: each generation spends the allowance of the user. If the tool fails, stop and say why.',
    ...(referencias.length
      ? [
          video && referencias.length === 1
            ? `Reference image: ${referencias[0]}. Start the video exactly on this image.`
            : `Reference images, in order: ${referencias.join(', ')}. Pass all of them to the tool.`
        ]
      : []),
    'Pass this description to the tool as it is, without adding things (it may be in Spanish):',
    '"""',
    p.prompt,
    '"""',
    'When the file is saved, reply only with its path.'
  ].join('\n')
}

/** Muse Video 2 hace clips de 4 a 30 s; sin decir cuánto, 8 (como los demás clips de Obsicut). */
export const segundosMuse = (s?: number): number => Math.min(30, Math.max(4, Math.round(s && Number.isFinite(s) ? s : 8)))

/** Los tamaños que Muse Video 2 admite para un video de entrada (tiene que ser exacto, a 24 fps). */
const TAMANOS_MUSE: [string, number, number][] = [
  ['16:9', 1280, 720], ['9:16', 720, 1280], ['4:3', 960, 720], ['3:4', 720, 960], ['1:1', 720, 720], ['21:9', 1680, 720]
]
/** El tamaño más parecido al del video y dónde queda la imagen dentro (si no calza justo, lleva franjas que después se quitan). */
export function encajeMuse(ancho: number, alto: number) {
  const proporcion = ancho / alto
  const [formato, w, h] = TAMANOS_MUSE.reduce((a, b) => (Math.abs(Math.log(b[1] / b[2] / proporcion)) < Math.abs(Math.log(a[1] / a[2] / proporcion)) ? b : a))
  // Una diferencia de menos del 2 % no se nota: se ajusta sin franjas.
  const justo = Math.abs(w / h / proporcion - 1) < 0.02
  const par = (n: number) => Math.max(2, Math.round(n / 2) * 2)
  const cw = justo || proporcion >= w / h ? w : par(h * proporcion)
  const ch = justo || proporcion < w / h ? h : par(w / proporcion)
  return { formato, w, h, cw, ch, justo }
}

/** Deja el trozo como lo pide Muse y devuelve cómo volverlo a su forma y a su duración. */
async function prepararVideo(origen: string, destino: string) {
  const info = await probeVideo(origen)
  const e = encajeMuse(info.width, info.height)
  // Muse trabaja en segundos enteros: lo que falta se rellena con el último cuadro y luego se corta.
  const segundos = segundosMuse(Math.ceil(info.duration - 0.15))
  const sobra = segundos - info.duration > 0.15
  const r = await ffmpegAsync(
    ['-v', 'error', '-y', '-i', origen, '-an', '-vf', `scale=${e.cw}:${e.ch},setsar=1,pad=${e.w}:${e.h}:(ow-iw)/2:(oh-ih)/2,fps=24,tpad=stop_mode=clone:stop_duration=${segundos}`,
      '-t', String(segundos), '-map_metadata', '-1', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', destino],
    { windowsHide: true, timeout: 180_000 }
  )
  if (r.status !== 0 || !existsSync(destino)) throw new Error(`No pude preparar el video para Muse: ${r.stderr.slice(0, 200)}`)
  const recorte = e.justo ? '' : `crop=${e.cw}:${e.ch}`
  return { formato: e.formato, segundos, arreglar: recorte || sobra ? { recorte, duracion: info.duration } : null }
}

// De uno en uno: comparten el mismo cupo y Meta frena los pedidos seguidos.
let cola: Promise<unknown> = Promise.resolve()

export function pedirMuse(pedido: PedidoFlow, carpetaSalida: string, senal?: AbortSignal): Promise<ResultadoFlow> {
  const trabajo = cola.then(() => generar(pedido, carpetaSalida, senal))
  cola = trabajo.catch(() => {})
  // Generar gasta cupo: el panel de uso queda al día.
  void cola.then(() => leerUsoMuse())
  return trabajo
}

async function generar(pedido: PedidoFlow, destino: string, senal?: AbortSignal): Promise<ResultadoFlow> {
  if (senal?.aborted) throw new Parado()
  const muse = resolverBinario('muse')
  if (!muse || !estadoMuse().conectado) throw new Error('Conecta Muse en Ajustes → Agentes para generar con Muse Video 2.')
  const trabajo = mkdtempSync(join(tmpdir(), 'obsicut-muse-'))
  // Si algo se genera y no se puede traer, la carpeta no se borra: ya gastó cupo.
  let conservar = false
  try {
    const refs = (pedido.referencias ?? []).slice(0, MAX_REFERENCIAS_MUSE)
    if (refs.length || pedido.video) mkdirSync(join(trabajo, 'referencias'))
    const nombres = refs.map((r, i) => {
      const n = `referencias/${i + 1}${extname(r).toLowerCase() || '.png'}`
      copyFileSync(r, join(trabajo, n))
      return n
    })
    const editar = pedido.video ? await prepararVideo(pedido.video, join(trabajo, 'referencias', 'video.mp4')) : null
    const archivoPedido = join(trabajo, 'pedido.txt')
    const datos = editar ? { ...pedido, formato: editar.formato as PedidoFlow['formato'], segundos: editar.segundos } : pedido
    writeFileSync(archivoPedido, instruccionMuse(datos, nombres, Boolean(editar)), 'utf8')
    const salida = await correrMuse(muse, archivoPedido, trabajo, pedido.tipo, senal)
    const hecho = generadosEn(trabajo, pedido.tipo)[0]
    if (!hecho) throw new Error(explicarFalloMuse(salida.texto) || `Muse no devolvió ${pedido.tipo === 'video' ? 'ningún clip' : 'ninguna imagen'}.`)
    conservar = true
    mkdirSync(destino, { recursive: true })
    const final = join(destino, `muse-${Date.now()}${extname(hecho).toLowerCase()}`)
    if (editar?.arreglar) {
      const { recorte, duracion } = editar.arreglar
      const r = await ffmpegAsync(
        ['-v', 'error', '-y', '-i', hecho, '-t', duracion.toFixed(3), ...(recorte ? ['-vf', recorte] : []), '-c:v', 'libx264', '-preset', 'fast', '-crf', '15', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', final],
        { windowsHide: true, timeout: 180_000 }
      )
      if (r.status === 0 && existsSync(final)) {
        conservar = false
        return { archivo: final, creditos: 0, correo: 'Muse' }
      }
      rmSync(final, { force: true }) // Si no se pudo ajustar, se entrega como salió.
    }
    try {
      renameSync(hecho, final)
    } catch {
      copyFileSync(hecho, final) // Otra unidad de disco: no se puede mover.
    }
    conservar = false
    return { archivo: final, creditos: 0, correo: 'Muse' }
  } finally {
    if (!conservar) {
      try {
        rmSync(trabajo, { recursive: true, force: true, maxRetries: 3 })
      } catch {
        // Windows la tiene ocupada: se queda en temporales. Lo que se generó ya está a salvo y no se da por perdido.
      }
    }
  }
}

/** El motivo, en palabras del usuario. */
export function explicarFalloMuse(texto: string): string {
  const dijo = colaUtil(texto)
  if (/not (logged|signed) in|sign in|\/login|unauthori[sz]ed|\b401\b/i.test(dijo)) return 'Muse no tiene sesión: conéctalo otra vez en Ajustes → Agentes.'
  if (/usage (limit|allowance)|rate.?limit|allowance.{0,40}(reached|exhausted|used)|\b429\b/i.test(dijo)) return 'Tu plan de Muse llegó a su límite por ahora (se renueva cada 5 horas y cada semana).'
  if (/can(no|')t use Muse Video|not (available|eligible)/i.test(dijo)) return `Tu cuenta de Muse no puede generar esto: ${dijo.slice(0, 250)}`
  return dijo ? `Muse no pudo: ${dijo.slice(0, 300)}` : ''
}

function correrMuse(muse: string, archivoPedido: string, cwd: string, tipo: PedidoFlow['tipo'], senal?: AbortSignal): Promise<{ texto: string }> {
  return new Promise((resolver, rechazar) => {
    // Sin consola: no hace falta para generar, y su «zona segura» de Windows revisa toda la carpeta del usuario y puede quedarse colgada.
    const hijo = spawn(`"${muse}" exec --prompt-file "${archivoPedido}" --contributor-mode off --disable-approval --disable-shell --trust-workspace --reasoning-effort low --max-model-steps 16`, {
      cwd,
      shell: true,
      windowsHide: true,
      env: { ...process.env, PATH: pathAmpliado() }
    })
    let texto = ''
    let terminado = false
    const fin = (error?: Error) => {
      if (terminado) return
      terminado = true
      clearTimeout(reloj)
      senal?.removeEventListener('abort', alParar)
      if (error) rechazar(error)
      else resolver({ texto })
    }
    const minutos = tipo === 'video' ? 20 : 6
    const reloj = setTimeout(() => {
      matarArbol(hijo)
      fin(new Error(`Muse tardó demasiado (${minutos} min). Si Meta ya había aceptado el pedido, pudo gastar parte de tu cupo.`))
    }, minutos * 60_000)
    const alParar = () => {
      matarArbol(hijo)
      fin(new Parado())
    }
    senal?.addEventListener('abort', alParar, { once: true })
    const oir = (b: Buffer) => (texto = (texto + b.toString('utf8')).slice(-8000))
    hijo.stdout.on('data', oir)
    hijo.stderr.on('data', oir)
    hijo.on('error', () => fin(new Error('No pude abrir Muse. Revisa que esté instalado en Ajustes → Agentes.')))
    // Aunque salga con error, el archivo puede estar hecho: se mira después.
    hijo.on('close', () => fin())
    hijo.stdin.end()
  })
}

export const MODELOS_MUSE = [MODELO_MUSE_IMAGEN, MODELO_MUSE_VIDEO]
