import { ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { textoMuestra, VOCES_GEMINI } from '../../shared/creacion'
import type { Timeline } from '../../shared/timeline'
import { resolverBinario } from '../binarios'
import { ejecutar } from '../crear'
import { duracionMedio } from '../ffmpeg'
import { arreglarVoz, revisarAudio } from '../revisaraudio'
import { transcribirArchivo } from '../transcribir'
import { conectarVozGoogle, desconectarVozGoogle, estadoVozGoogle } from '../vozgoogle'
import { generarFraseVoz, textoError } from './agentecreacion'
import { encajarVoz } from '../encajevoz'
import { ajustes, carpetaMuestras, proyectos } from './estado'

/** La voz: la cuenta de Google y la clave, las muestras, la voz grabada o generada en el editor y revisar el audio. */

/** Las palabras de cada audio de voz con su segundo (para subtítulos que van con lo que se dice). Se guardan junto al audio:
 * si no cambió, no se vuelve a transcribir. Lo usan el editor y el MCP (subtitulos_de_voz). */
export async function palabrasDeVoces(id: unknown, archivos: unknown): Promise<Record<string, { texto: string; inicio: number; fin: number }[]>> {
  const p = typeof id === 'string' ? proyectos.get(id) : null
  if (!p || !Array.isArray(archivos)) throw new Error('Datos inválidos.')
  const carpeta = proyectos.carpeta(p.id)
  const salida: Record<string, { texto: string; inicio: number; fin: number }[]> = {}
  for (const archivo of archivos.filter((a): a is string => typeof a === 'string' && /^media\/[\w.-]+$/.test(a)).slice(0, 200)) {
    const ruta = join(carpeta, archivo)
    if (!existsSync(ruta)) continue
    const guardado = `${ruta}.palabras.json`
    try {
      if (existsSync(guardado) && statSync(guardado).mtimeMs >= statSync(ruta).mtimeMs) {
        salida[archivo] = JSON.parse(readFileSync(guardado, 'utf8'))
        continue
      }
    } catch {
      // Se vuelve a transcribir.
    }
    const r = await transcribirArchivo(ruta, `${ruta}.transcripcion.json`, () => {})
    if (!r.ok || !r.transcript) continue
    const palabras = r.transcript.flatMap((s) => s.words.map((w) => ({ texto: w.text.trim(), inicio: Math.round(w.start * 1000) / 1000, fin: Math.round(w.end * 1000) / 1000 }))).filter((w) => w.texto)
    salida[archivo] = palabras
    try {
      writeFileSync(guardado, JSON.stringify(palabras))
      rmSync(`${ruta}.transcripcion.json`, { force: true })
    } catch {
      // Solo es un recuerdo.
    }
  }
  return salida
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarVozEditor(): void {
  // ===== La voz de Gemini: la clave de AI Studio, la cuenta de Google y la voz elegida =====
  ipcMain.handle('voz:estado', async () => ({ ...(await ajustes.estadoVoz()), google: estadoVozGoogle() }))
  // La voz con la cuenta de Google: se entra en Edge (Google no deja entrar dentro de la app).
  ipcMain.handle('voz:google-conectar', () => {
    void conectarVozGoogle()
    return { ...estadoVozGoogle(), conectando: true }
  })
  ipcMain.handle('voz:google-desconectar', () => desconectarVozGoogle())
  ipcMain.handle('voz:guardar', (_evento, cambio: unknown) => {
    const x = (cambio ?? {}) as { clave?: unknown; vozGemini?: unknown }
    return ajustes.guardarVoz({
      clave: typeof x.clave === 'string' ? x.clave : undefined,
      vozGemini: typeof x.vozGemini === 'string' ? x.vozGemini : undefined
    })
  })
  /**
   * La muestra de una voz de Gemini para oírla antes de elegirla. Cada voz se genera una sola vez
   * (la misma que da probar_voz por MCP) y queda en `userData/muestras-voz`.
   */
  ipcMain.handle('voz:muestra', async (_evento, voz: unknown) => {
    const v = VOCES_GEMINI.find((x) => x.id === voz)
    if (!v) throw new Error('Esa voz no existe.')
    const ruta = join(carpetaMuestras, `${v.id}.wav`)
    if (!existsSync(ruta)) {
      mkdirSync(carpetaMuestras, { recursive: true })
      try {
        await generarFraseVoz(textoMuestra(v.id), v.id, ruta)
      } catch (e) {
        rmSync(ruta, { force: true })
        throw new Error(`No pude generar la muestra: ${textoError(e)}`)
      }
    }
    return `recorte-media://muestras/${v.id}.wav`
  })
  /**
   * Una frase narrada con tu propia voz, grabada en el editor: se pasa a WAV, se le quita el
   * silencio de los bordes y queda en la carpeta del proyecto, como las de Gemini.
   */
  ipcMain.handle('proyecto:voz-grabada', async (_evento, id: unknown, datos: unknown, texto: unknown) => {
    if (typeof id !== 'string' || !proyectos.get(id)) throw new Error('El proyecto ya no existe.')
    if (!(datos instanceof Uint8Array) || datos.length < 200) throw new Error('La grabación salió vacía.')
    const media = join(proyectos.carpeta(id), 'media')
    mkdirSync(media, { recursive: true })
    const nombre = `voz-propia-${randomUUID().slice(0, 8)}`
    const temporal = join(media, `${nombre}.webm`)
    const salida = join(media, `${nombre}.wav`)
    writeFileSync(temporal, datos)
    try {
      const ffmpeg = resolverBinario('ffmpeg') ?? 'ffmpeg'
      // El silencio del principio y del final (el clic de grabar), fuera; lo de en medio, tal cual.
      const bordes = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse'
      const r = await ejecutar([`"${ffmpeg}"`, '-y', '-v', 'error', '-i', `"${temporal}"`, '-vn', '-ac', '1', '-ar', '48000', '-af', bordes, '-t', '120', `"${salida}"`], media, 120_000)
      if (r.codigo !== 0 || !existsSync(salida)) throw new Error(`No pude leer la grabación: ${r.salida.trim().slice(-200)}`)
    } finally {
      rmSync(temporal, { force: true })
    }
    const duracion = Math.round((await duracionMedio(salida)) * 100) / 100
    if (!(duracion > 0.2)) {
      rmSync(salida, { force: true })
      throw new Error('No se oye nada en la grabación. Revisa el micrófono y vuelve a grabar.')
    }
    return { archivo: `media/${nombre}.wav`, duracion, texto: typeof texto === 'string' ? texto.replace(/\s+/g, ' ').trim().slice(0, 600) : '' }
  })
  // Una frase de narración hecha a mano en el editor: con el texto y la voz que diga el usuario,
  // sin pasar por el agente (no gasta sus créditos). El audio queda en la carpeta del proyecto.
  ipcMain.handle('proyecto:voz-frase', async (_evento, id: unknown, pedido: unknown) => {
    if (typeof id !== 'string' || !proyectos.get(id)) throw new Error('El proyecto ya no existe.')
    const x = (pedido ?? {}) as { texto?: unknown; voz?: unknown; encaje?: { ritmo?: unknown; hueco?: unknown } }
    const texto = typeof x.texto === 'string' ? x.texto.replace(/\s+/g, ' ').trim().slice(0, 600) : ''
    if (!texto) throw new Error('Escribe lo que tiene que decir.')
    const voz = typeof x.voz === 'string' && VOCES_GEMINI.some((v) => v.id === x.voz) ? x.voz : ((await ajustes.estadoVoz()).vozGemini ?? 'Kore')
    const media = join(proyectos.carpeta(id), 'media')
    mkdirSync(media, { recursive: true })
    const nombre = `voz-${randomUUID().slice(0, 8)}.wav`
    try {
      await generarFraseVoz(texto, voz, join(media, nombre))
    } catch (e) {
      throw new Error(`No pude generar la voz: ${textoError(e)}`)
    }
    const e = x.encaje
    const encajada =
      typeof e?.ritmo === 'number' && typeof e.hueco === 'number' && e.ritmo >= 0.5 && e.ritmo <= 2 && e.hueco > 0
        ? await encajarVoz(join(media, nombre), { ritmo: e.ritmo, hueco: e.hueco })
        : { duracion: await duracionMedio(join(media, nombre)), sobra: 0 }
    const duracion = Math.round(encajada.duracion * 100) / 100
    if (!(duracion > 0)) throw new Error('La voz salió vacía. Inténtalo otra vez.')
    await ajustes.guardarVoz({ vozGemini: voz })
    return { archivo: `media/${nombre}`, duracion, texto, voz, sobra: encajada.sobra }
  })

  // Las palabras de cada audio de voz con su segundo (para subtítulos que van con lo que se dice). Se guardan junto al
  // audio: si no cambió, no se vuelve a transcribir.
  ipcMain.handle('voz:palabras', (_evento, id: unknown, archivos: unknown) => palabrasDeVoces(id, archivos))
  // Revisar el audio de la edición (palabras cortadas, cortes secos, respiraciones, ruido…) y arreglar una frase de voz.
  ipcMain.handle('audio:revisar', async (_evento, id: unknown, timeline: unknown) => {
    const p = typeof id === 'string' ? proyectos.get(id) : null
    if (!p || !timeline || typeof timeline !== 'object') throw new Error('Proyecto inválido.')
    return revisarAudio(p, timeline as Timeline, proyectos.carpeta(p.id))
  })
  ipcMain.handle('audio:arreglar-voz', async (_evento, id: unknown, archivo: unknown, accion: unknown, ventanas: unknown) => {
    const p = typeof id === 'string' ? proyectos.get(id) : null
    if (!p || typeof archivo !== 'string' || !/^media\/[\w.-]+$/.test(archivo) || (accion !== 'respiraciones' && accion !== 'limpiar')) throw new Error('Datos inválidos.')
    const v = Array.isArray(ventanas)
      ? ventanas.filter((w): w is [number, number] => Array.isArray(w) && w.length === 2 && w.every((n) => typeof n === 'number' && Number.isFinite(n))).slice(0, 500)
      : []
    return arreglarVoz(proyectos.carpeta(p.id), archivo, accion, v)
  })
}
