import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import { COSTO_CLIP, MAX_CLIPS_VEO, TOPE_CLIP_VEO, type FlowCreacion } from '../shared/creacion'
import { esMuse, limitesEditarVideo, MODELO_CHATGPT, MODELO_EDITAR_VIDEO, proveedorDe, PUNTOS_POR_SEGUNDO_OMNI, type PedidoFlow, type ResultadoFlow } from '../shared/flow'
import { guardar } from './disco'
import { duracionMedio, ffmpegAsync } from './ffmpeg'

/**
 * Imágenes y clips para el agente. El agente no tiene las cuentas del usuario: deja un pedido
 * en `trabajo/medios/` (lo hace `python kit/kit.py imagen|clip`) y Obsicut lo atiende con
 * lo que el usuario eligió en la caja: Google Flow (Nano Banana para imágenes, Veo u Omni para
 * clips) o ChatGPT (imágenes con su plan). El archivo queda en `trabajo/medios/` para usarlo.
 *
 * Como la voz (`vozagente.ts`), es un buzón de archivos: funciona igual con todos los agentes.
 * Los clips gastan puntos de Flow: hay un máximo por ronda y cada uno tiene su tope de costo.
 */

export interface RespuestaMedio {
  ok: boolean
  tipo?: 'imagen' | 'clip'
  /** Relativo a la carpeta de trabajo (p. ej. `medios/a1b2c3d4.png`). */
  archivo?: string
  /** Quién lo hizo: «Google Flow · Nano Banana 2.1», «ChatGPT Imágenes»… */
  hecho?: string
  creditos?: number
  error?: string
}

/** Lo que hace falta para generar (lo pone index.ts; en las pruebas, uno falso). */
export interface Generadores {
  /** Si la cuenta de ese proveedor sigue conectada. */
  conectado: (proveedor: string) => boolean
  /** Solo los clips, que gastan créditos. Las imágenes no preguntan: elegir su modelo en la caja ya es el permiso. */
  confirmar: (detalle: { proveedor: string; prompt: string; archivos: string[]; tope?: number }) => Promise<boolean>
  flow: (pedido: PedidoFlow, carpeta: string) => Promise<ResultadoFlow>
  chatgpt: (pedido: { prompt: string; formato: string }, carpeta: string, nombre: string) => Promise<string>
}

/** Cuántas imágenes puede pedir el agente en una ronda (son gratis, pero tardan). */
export const MAX_IMAGENES_RONDA = 24

/** Una elección anterior no habilita otra cuenta por sustitución. */
export function mediosConectados(flow: FlowCreacion | undefined, cuentas: { flow: boolean; chatgpt: boolean; muse?: boolean }) {
  if (!flow) return undefined
  return {
    ...flow,
    imagenes: flow.imagenes && (flow.modeloImagen === MODELO_CHATGPT ? cuentas.chatgpt : esMuse(flow.modeloImagen) ? Boolean(cuentas.muse) : cuentas.flow),
    videos: flow.videos && (esMuse(flow.modeloVideo) ? Boolean(cuentas.muse) : cuentas.flow)
  }
}

/** Lo que el usuario dejó elegido, en palabras para el manual del agente. */
export function mediosDisponibles(flow: FlowCreacion | undefined): { imagenes: string | null; clips: string | null } {
  return {
    imagenes: flow?.imagenes ? (flow.modeloImagen === MODELO_CHATGPT ? 'ChatGPT Imágenes' : `${proveedorDe(flow.modeloImagen)} · ${flow.modeloImagen ?? 'Nano Banana'}`) : null,
    clips: flow?.videos ? `${proveedorDe(flow.modeloVideo)} · ${flow.modeloVideo ?? 'Veo'}` : null
  }
}

/**
 * Atiende los pedidos de una carpeta de trabajo hasta que se llame a lo que devuelve.
 * Varios pedidos van a la vez (Flow los reparte entre las cuentas del usuario).
 */
export function atenderMedios(
  trabajo: string,
  flow: FlowCreacion | undefined,
  formato: '9:16' | '16:9',
  generar: Generadores,
  onLinea: (texto: string) => void,
  /** Cuántos clips puede pedir en esta ronda: los del guion gráfico aprobado (o los de siempre). */
  maxClips = MAX_CLIPS_VEO,
  /** Cuántas imágenes puede pedir en esta ronda (un video largo trae más: una tanda por capítulo). */
  maxImagenes = MAX_IMAGENES_RONDA
): () => void {
  const dir = join(trabajo, 'medios')
  const atendidos = new Set<string>()
  let imagenes = 0
  let clips = 0
  let parado = false
  let local = false
  let turno = Promise.resolve()
  // Una decisión visible por vez (solo clips), incluso si el kit manda una tanda en paralelo.
  function autorizar(detalle: Parameters<Generadores['confirmar']>[0]) {
    const permiso = turno.then(async () => {
      if (parado || local) return false
      local = !(await generar.confirmar(detalle).catch(() => false))
      return !parado && !local
    })
    turno = permiso.then(() => {})
    return permiso
  }
  let ocupado = false

  const responder = (id: string, r: RespuestaMedio) => guardar(join(dir, `respuesta-${id}.json`), JSON.stringify(r, null, 2))

  /** Una referencia del pedido: solo archivos de imagen dentro de la carpeta de trabajo. */
  const referencia = (r: unknown): string | null => {
    if (typeof r !== 'string' || !r.trim()) return null
    const ruta = resolve(trabajo, r.trim())
    const base = resolve(trabajo)
    if (!ruta.toLowerCase().startsWith((base + sep).toLowerCase())) return null
    if (!['.jpg', '.jpeg', '.png', '.webp'].includes(extname(ruta).toLowerCase())) return null
    return existsSync(ruta) ? ruta : null
  }

  /** El video a editar de un pedido de efecto: un archivo de video dentro de la carpeta de trabajo. */
  const videoAEditar = (r: unknown): string | null => {
    if (typeof r !== 'string' || !r.trim()) return null
    const ruta = resolve(trabajo, r.trim())
    if (!ruta.toLowerCase().startsWith((resolve(trabajo) + sep).toLowerCase())) return null
    if (!['.mp4', '.mov', '.webm', '.mkv', '.m4v'].includes(extname(ruta).toLowerCase())) return null
    return existsSync(ruta) ? ruta : null
  }

  const atender = async (id: string): Promise<void> => {
    let pedido: { tipo?: unknown; prompt?: unknown; referencias?: unknown; video?: unknown; exigeReferencia?: unknown }
    try {
      pedido = JSON.parse(readFileSync(join(dir, `pedido-${id}.json`), 'utf8').replace(/^\uFEFF/, '')) as typeof pedido
    } catch {
      atendidos.delete(id)
      return
    }
    const tipo = pedido.tipo === 'clip' ? 'clip' : 'imagen'
    const prompt = typeof pedido.prompt === 'string' ? pedido.prompt.replace(/\s+/g, ' ').trim().slice(0, 1500) : ''
    if (!prompt) return responder(id, { ok: false, tipo, error: 'El pedido no dice qué generar.' })
    const disponible = mediosDisponibles(flow)
    if (tipo === 'imagen' && !disponible.imagenes) {
      return responder(id, { ok: false, tipo, error: 'El usuario no eligió generar imágenes para este video. Usa sus archivos o diseña con código; si hace falta una imagen, dilo en el resumen.' })
    }
    if (tipo === 'clip' && !disponible.clips) {
      return responder(id, { ok: false, tipo, error: 'El usuario no eligió generar clips para este video (gastan créditos). Usa imágenes o sus videos; si hace falta un clip, dilo en el resumen.' })
    }
    if (tipo === 'imagen' && imagenes >= maxImagenes) {
      return responder(id, { ok: false, tipo, error: `Ya pediste ${maxImagenes} imágenes en esta ronda: usa las que tienes.` })
    }
    if (tipo === 'clip' && clips >= maxClips) {
      return responder(id, {
        ok: false,
        tipo,
        error: `Ya pediste ${maxClips} clips en esta ronda, los que aprobó el usuario (cada uno gasta sus créditos): usa los que tienes o haz imágenes.`
      })
    }
    if (tipo === 'imagen') imagenes += 1
    else clips += 1
    // Un efecto: Omni edita un video que ya existe (hasta 10 s), cobrando por segundo.
    const video = tipo === 'clip' && pedido.video ? videoAEditar(pedido.video) : null
    if (tipo === 'clip' && pedido.video && !video) {
      clips -= 1
      return responder(id, { ok: false, tipo, error: 'El video a editar tiene que ser un archivo de video dentro de la carpeta de trabajo.' })
    }
    const refs = (Array.isArray(pedido.referencias) ? pedido.referencias : []).map(referencia).filter((r): r is string => Boolean(r)).slice(0, 3)
    if (tipo === 'imagen' && pedido.exigeReferencia && refs.length === 0) {
      imagenes -= 1
      return responder(id, { ok: false, tipo, error: 'Este pedido parte de una imagen de origen y no hay ninguna válida (la ruta no existe o no es una imagen). No se generó nada: usa una imagen de entrada/ o medios/ que exista.' })
    }
    const permitir = async (proveedor: string, archivos: string[], tope?: number) => {
      if (!generar.conectado(proveedor)) {
        onLinea(`Sin conexión a ${proveedor}. Se usará una alternativa local.`)
        throw new Error(`Sin conexión a ${proveedor}. No reintentes. Continúa con material local, capas o código y explica la alternativa.`)
      }
      if (tipo === 'clip' && !await autorizar({ proveedor, archivos, prompt, tope }))
        throw new Error('Sin autorización para generar clips en esta ronda. No reintentes. Continúa con imágenes, material local, capas o código y explica la alternativa.')
    }
    const n = tipo === 'imagen' ? imagenes : clips
    onLinea(`${tipo === 'imagen' ? `Imagen ${n}` : `Clip ${n}`} (${tipo === 'imagen' ? disponible.imagenes : disponible.clips}): ${prompt.slice(0, 80)}`)
    try {
      if (tipo === 'imagen' && flow?.modeloImagen === MODELO_CHATGPT) {
        // Tomas y editar imagen parten de la imagen de origen: ChatGPT Imágenes no la recibe, y sin ella saldría otra escena.
        if (pedido.exigeReferencia) {
          imagenes -= 1
          return responder(id, { ok: false, tipo, error: 'Este pedido parte de una imagen de origen (tomas o editar-imagen) y ChatGPT Imágenes no la recibe: el usuario necesita elegir Nano Banana (Google Flow) como modelo de imágenes. Dilo en el resumen o usa otro camino.' })
        }
        await permitir('ChatGPT Imágenes', [])
        const archivo = await generar.chatgpt({ prompt, formato }, dir, `img-${id}`)
        const nombre = `img-${id}${extname(archivo) || '.png'}`
        if (archivo !== join(dir, nombre)) renameSync(archivo, join(dir, nombre))
        return responder(id, { ok: true, tipo, archivo: `medios/${nombre}`, hecho: 'ChatGPT Imágenes' })
      }
      if (video) {
        const total = await duracionMedio(video)
        // Con Muse elegido para los clips, también edita Muse; con los de Flow, Omni.
        const muse = esMuse(flow?.modeloVideo)
        const modelo = muse ? flow!.modeloVideo! : MODELO_EDITAR_VIDEO
        const { max } = limitesEditarVideo(modelo)
        const dura = Math.min(max, total || max)
        const tope = muse ? undefined : Math.ceil(dura * PUNTOS_POR_SEGUNDO_OMNI) + 6
        await permitir(`${proveedorDe(modelo)} · ${modelo}`, [video], tope)
        const tmp = mkdtempSync(join(tmpdir(), 'recorte-efecto-'))
        try {
          // El trozo, sin sonido y a 1280 px como mucho (lo que Flow edita a 720p), en H.264.
          const tramo = join(tmp, 'tramo.mp4')
          const c = await ffmpegAsync(['-v', 'error', '-y', '-i', video, '-t', dura.toFixed(3), '-an', '-vf', "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))'", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', tramo],
            { encoding: 'utf8', windowsHide: true, timeout: 180_000 })
          if (c.status !== 0 || !existsSync(tramo)) throw new Error(`no pude preparar el trozo de video: ${(c.stderr || '').slice(0, 200)}`)
          const r = await generar.flow({ tipo: 'video', prompt, formato, modelo, video: tramo, ...(tope ? { tope } : {}), ...(muse && refs.length ? { referencias: refs } : {}) }, dir)
          const nombre = `clip-${id}${extname(r.archivo)}`
          renameSync(r.archivo, join(dir, nombre))
          return responder(id, { ok: true, tipo, archivo: `medios/${nombre}`, hecho: `${proveedorDe(modelo)} · ${modelo}`, creditos: r.creditos })
        } finally {
          rmSync(tmp, { recursive: true, force: true })
        }
      }
      const modelo = tipo === 'imagen' ? flow?.modeloImagen : flow?.modeloVideo
      // El tope de cada clip es lo que cuesta su modelo (nunca menos que el tope de siempre).
      const tope = tipo === 'clip' ? Math.max(TOPE_CLIP_VEO, COSTO_CLIP[modelo ?? ''] ?? 0) : undefined
      await permitir((tipo === 'clip' ? disponible.clips : disponible.imagenes)!, refs, tope)
      const r = await generar.flow(
        { tipo: tipo === 'clip' ? 'video' : 'imagen', prompt, formato, ...(modelo ? { modelo } : {}), ...(tope ? { tope } : {}), ...(refs.length ? { referencias: refs } : {}) },
        dir
      )
      const nombre = `${tipo === 'clip' ? 'clip' : 'img'}-${id}${extname(r.archivo)}`
      renameSync(r.archivo, join(dir, nombre))
      responder(id, { ok: true, tipo, archivo: `medios/${nombre}`, hecho: `${proveedorDe(modelo)} · ${modelo ?? ''}`.trim(), creditos: r.creditos })
    } catch (e) {
      // Lo que falla no cuenta para el límite.
      if (tipo === 'imagen') imagenes -= 1
      else clips -= 1
      responder(id, { ok: false, tipo, error: `No se pudo generar: ${e instanceof Error ? e.message : String(e)}` })
    }
  }

  const vuelta = (): void => {
    if (ocupado || parado || !existsSync(dir)) return
    ocupado = true
    try {
      for (const n of readdirSync(dir)) {
        const id = /^pedido-([\w-]{1,40})\.json$/.exec(n)?.[1]
        if (!id || atendidos.has(id) || existsSync(join(dir, `respuesta-${id}.json`))) continue
        atendidos.add(id)
        // Cada pedido sigue por su cuenta: los demás no esperan a que termine este.
        void atender(id).catch((e: unknown) => responder(id, { ok: false, error: e instanceof Error ? e.message : String(e) }))
      }
    } catch {
      // La carpeta puede cambiar mientras se lee: se vuelve a mirar en la siguiente vuelta.
    } finally {
      ocupado = false
    }
  }

  mkdirSync(dir, { recursive: true })
  const reloj = setInterval(vuelta, 1500)
  return () => {
    parado = true
    clearInterval(reloj)
  }
}
