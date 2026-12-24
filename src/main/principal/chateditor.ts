import { esMuse } from '../../shared/flow'
import { resolverAjusteLocal } from '../../shared/edicionlocal'
import { AVISO_DESFASE } from '../../shared/revision'
import { app, BrowserWindow, ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { aplicarOperaciones, usaVozNueva, type MensajeChat, type OperacionTL } from '../../shared/chat'
import { estiloDelProyecto } from '../../shared/timeline/subtitulosEstilo'
import { type AjustesCreacion, type EleccionTarea, VOCES_GEMINI } from '../../shared/creacion'
import { estilosParaPrompt } from '../../shared/estilografico'
import { prepararGraficos } from '../../shared/grafico'
import { avisoVozLarga, duracionesDeMedios, encajeDeVoz, frasesSubtitulos, normalizarTimeline, subtitulosAlDia, type Timeline } from '../../shared/timeline'
import { tomasDelProyecto } from '../analizarvideo'
import { temasRetoque, turnoAgente } from '../chat'
import { AGENTES_CHAT_HERRAMIENTAS, turnoChatHerramientas } from '../chatherramientas'
import { duracionMedio } from '../ffmpeg'
import { leerEstilosGrafico } from '../estilosgraficos'
import { agregarGustos, bloqueGustos } from '../gustos'
import { empezarTrabajo, pararTrabajo, terminarTrabajo } from '../ia'
import { comandoAgentico } from '../modoagente'
import { listarPiezas } from '../piezas'
import { valoresConDefectos } from '../../shared/piezas'
import { generarFraseVoz, textoError } from './agentecreacion'
import { encajarVoz } from '../encajevoz'
import { configParaVideo } from './agentesconectados'
import { copiarSonidoIncluido } from './bibliotecaproyecto'
import { ajustes, proyectos } from './estado'
import { borrarObjeto, cambiarCielo, recortarObjeto, recortarPersona } from './herramientasclip'
import { animarPieza, animarSubtitulos, crearPieza, dibujarGraficoEn, estiloParaAgente } from './piezasgraficos'
import { mcp } from './servidores'

/** El chat del editor: el agente cambia la timeline con operaciones (y genera la voz que hagan falta). */

/**
 * Genera el audio de las frases que el agente del chat quiere cambiar o añadir y se lo pone
 * a cada operación (`audio`). Con la voz que pidió, la que ya tenía la frase o la del resto
 * de la narración. Devuelve lo que no se pudo generar.
 */
export async function generarVocesDelChat(id: string, tl: Timeline, ops: OperacionTL[]): Promise<string[]> {
  if (tl.pistas?.voz?.bloqueada) return ['La pista de voz está bloqueada. Desbloquéala antes de generar audio.']
  const fallos: string[] = []
  const media = join(proyectos.carpeta(id), 'media')
  mkdirSync(media, { recursive: true })
  const valida = (v?: string) => (v && VOCES_GEMINI.some((x) => x.id === v) ? v : undefined)
  // La voz de la narración: la más usada en sus frases; si no hay, la última que eligió el usuario.
  const cuenta = new Map<string, number>()
  for (const v of tl.voces ?? []) if (v.voz) cuenta.set(v.voz, (cuenta.get(v.voz) ?? 0) + 1)
  const deLaNarracion = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? (await ajustes.estadoVoz()).vozGemini ?? 'Kore'
  for (const o of ops) {
    if (o.op !== 'cambiar_voz' && o.op !== 'anadir_voz') continue
    const frase = o.op === 'cambiar_voz' ? tl.voces?.[Math.round(o.voz_n) - 1] : undefined
    if (o.op === 'cambiar_voz' && (!frase || (o.texto === undefined && o.voz === undefined))) continue
    const texto = o.texto ?? frase?.texto ?? ''
    const voz = valida(o.voz) ?? valida(frase?.voz) ?? deLaNarracion
    if (!texto.trim()) {
      fallos.push(`la frase ${o.op === 'cambiar_voz' ? o.voz_n : 'nueva'} no dice nada.`)
      continue
    }
    const nombre = `voz-${randomUUID().slice(0, 8)}.wav`
    try {
      await generarFraseVoz(texto, voz, join(media, nombre))
      const encaje = frase ? encajeDeVoz(tl, frase.id) : undefined
      const encajada = encaje ? await encajarVoz(join(media, nombre), encaje) : { duracion: await duracionMedio(join(media, nombre)), sobra: 0 }
      const duracion = Math.round(encajada.duracion * 100) / 100
      if (!(duracion > 0)) throw new Error('salió vacía')
      const aviso = avisoVozLarga(encajada.sobra)
      o.audio = { archivo: `media/${nombre}`, duracion, voz, texto, ...(aviso ? { aviso } : {}) }
    } catch (e) {
      fallos.push(`«${texto.slice(0, 60)}» (${textoError(e)}).`)
    }
  }
  return fallos
}

/** Las opciones de la caja del chat que manda la interfaz, limpias (o null si no vino nada válido). */
function ajustesDeChat(crudo: unknown): AjustesCreacion | null {
  if (!crudo || typeof crudo !== 'object') return null
  const a = crudo as Record<string, unknown>
  const flow = a.flow && typeof a.flow === 'object' ? (a.flow as Record<string, unknown>) : null
  const video = a.tareas && typeof a.tareas === 'object' ? (a.tareas as { video?: unknown }).video : undefined
  const tarea = video && typeof video === 'object' && typeof (video as { agente?: unknown }).agente === 'string' ? (video as EleccionTarea) : null
  return {
    vozElegida: typeof a.vozElegida === 'string' && a.vozElegida ? a.vozElegida : null,
    directo: a.directo === true,
    flow: flow
      ? {
          imagenes: flow.imagenes === true,
          videos: flow.videos === true,
          ...(typeof flow.modeloImagen === 'string' ? { modeloImagen: flow.modeloImagen } : {}),
          ...(typeof flow.modeloVideo === 'string' ? { modeloVideo: flow.modeloVideo } : {})
        }
      : null,
    tareas: tarea ? { video: tarea } : null
  }
}

/** Lo que el agente del chat puede usar, según la caja, en palabras para su pedido. */
function permisosDelChat(o: AjustesCreacion): string {
  const f = o.flow
  return [
    f?.imagenes
      ? `- Imágenes generadas: SÍ, con ${f.modeloImagen ?? 'Google Flow'} (generar_con_flow; te devuelve el costo: pregúntale antes de confirmar).`
      : '- Imágenes generadas: NO. El usuario eligió «Sin imágenes»: no generes ninguna; usa su material.',
    f?.videos
      ? `- Clips generados: SÍ, con ${f.modeloVideo ?? 'Veo'} (${esMuse(f.modeloVideo) ? 'gastan el cupo de su plan de Muse: pasa ese "modelo", dile cuántos' : 'gastan créditos de Flow: dile cuántos y cuánto cuestan'} y espera su «sí»).`
      : '- Clips generados: NO. El usuario eligió «Sin clips»: no generes ninguno. Si te pide generar o editar un video con IA, no le pidas confirmar el gasto: dile que elija el modelo en Opciones → Clips con IA y te lo vuelva a pedir.',
    o.vozElegida
      ? `- Voz: la narración nueva va con la voz «${o.vozElegida}» (anadir_voz o cambiar_voz con "voz": "${o.vozElegida}").`
      : '- Voz: NO generes narración nueva (eligió «Sin voz»); la que ya tiene el proyecto sí la puedes mover o recortar.',
    o.directo
      ? '- Eligió «Hazlo directo»: no preguntes lo que puedas decidir tú con sensatez; hazlo y cuéntalo.'
      : '- Eligió «Pregúntame antes»: si el cambio es grande o se puede entender de dos formas, pregunta antes de editar.'
  ].join('\n')
}

/** Dónde está el usuario en el editor de cada proyecto (lo último que mandó el editor). */
export const dondeEnEditor = new Map<string, { texto: string; fecha: number }>()

/** Dónde está en el editor de ese proyecto, si lo tuvo abierto hace poco (si no, no se sabe). */
export function dondeEsta(id: string): string | undefined {
  const d = dondeEnEditor.get(id)
  return d && Date.now() - d.fecha < 6 * 60 * 60_000 ? d.texto : undefined
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarChatEditor(): void {
  ipcMain.handle(
    'agente:chat',
    async (_evento, id: unknown, timeline: unknown, historial: unknown, peticion: unknown, referencia: unknown, ajustesChat: unknown) => {
      if (typeof id !== 'string' || typeof peticion !== 'string' || !peticion.trim()) {
        return { ok: false, mensaje: '', operaciones: [], error: 'Mensaje vacío.' }
      }
      const proyecto = proyectos.abrir(id)
      if (!proyecto) return { ok: false, mensaje: '', operaciones: [], error: 'El proyecto ya no existe.' }
      const baseChat = normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios(proyecto.medios))
      const local = resolverAjusteLocal(peticion, baseChat, proyecto.source.fps)
      if (local) return local
      // Lo elegido en la caja del chat (lo que viene con el mensaje; si no, lo guardado en el proyecto).
      const opciones = ajustesDeChat(ajustesChat) ?? proyecto.chatAjustes ?? {}
      const config = await ajustes.cargar()
      let evitarReintentos = false
      try {
        const video = await configParaVideo(opciones.tareas?.video)
        evitarReintentos = Boolean(video.evitarReintentos)
        config.proveedor = video.proveedor
        config.comandoCli = video.comandoCli
      } catch (e) {
        return { ok: false, mensaje: '', operaciones: [], error: e instanceof Error ? e.message : String(e) }
      }
      const esLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(config.baseUrl)
      const clave = config.proveedor === 'api' ? ((await ajustes.clave()) ?? (esLocal ? 'local' : null)) : null
      const mensajes = Array.isArray(historial) ? (historial as MensajeChat[]).filter((m) => m && typeof m.texto === 'string') : []
      const senal = empezarTrabajo(`chat:${id}`)
      try {
        // Con un agente que trabaja con herramientas (Claude Code) y el MCP de Obsicut activo, el chat edita mirando y
        // comprobando, a través del MCP. Con una llave de API (sin herramientas), como siempre: texto → operaciones.
        const agentico = config.proveedor === 'cli' ? comandoAgentico(config.comandoCli) : null
        const estadoMcp = mcp.estado()
        if (agentico && AGENTES_CHAT_HERRAMIENTAS.includes(agentico.agente) && estadoMcp.activo) {
          // El editor confirma su guardado antes de pedir el turno. No volver a
          // escribir aquí una copia anterior después de esperar al proveedor.
          const enDisco = proyectos.get(id)
          const acceso = mcp.paraEditor(id, opciones)
          const conHerramientas = await turnoChatHerramientas({
            agente: agentico.agente,
            proyecto: enDisco ?? proyecto,
            historial: mensajes,
            peticion: peticion.slice(0, 4000),
            referencia: typeof referencia === 'string' ? referencia.slice(0, 500) : dondeEsta(id),
            gustos: [bloqueGustos(), estilosParaPrompt(leerEstilosGrafico())].filter(Boolean).join('\n\n'),
            base: agentico.orden,
            mcp: { url: acceso.url, contrasena: acceso.contrasena },
            carpeta: join(app.getPath('userData'), 'chat-agente', id),
            senal,
            permisos: permisosDelChat(opciones),
            onPaso: (texto) => _evento.sender.send('agente:chat-paso', { id, texto })
          }).finally(acceso.revocar)
          // Si su versión no vio las herramientas de Obsicut, sigue como chat de texto (abajo).
          if (!conHerramientas.sinHerramientas) return conHerramientas
          if (evitarReintentos) return { ok: false, mensaje: '', operaciones: [], error: 'El agente no vio las herramientas. Revisa su conexión MCP. No repetí el pedido en modo texto.' }
        }
        const turno = await turnoAgente(
          proyecto,
          baseChat,
          mensajes,
          peticion.slice(0, 4000),
          typeof referencia === 'string' ? referencia.slice(0, 500) : undefined,
          config,
          clave,
          senal,
          [bloqueGustos(), estilosParaPrompt(leerEstilosGrafico())].filter(Boolean).join('\n\n'),
          temasRetoque(peticion) ? '' : await tomasDelProyecto(proyecto, proyectos.carpeta(id)).catch(() => '')
        )
        // Antes de gastar en voz o en piezas nuevas, comprobar lo que ya llegó al disco.
        if (turno.ok && turno.operaciones.length) {
          const actual = proyectos.get(id)
          if (!actual || (actual.revisionEdicion ?? 0) !== (proyecto.revisionEdicion ?? 0)) {
            return { ok: false, mensaje: '', operaciones: [], error: AVISO_DESFASE }
          }
        }
        // La voz que pidió cambiar o añadir se genera aquí, antes de aplicar nada: así la
        // interfaz recibe las frases con su audio listo y todo entra en un solo paso de deshacer.
        if (turno.ok && turno.operaciones.some(usaVozNueva)) {
          if (!opciones.vozElegida || baseChat.pistas?.voz?.bloqueada) {
            const error = opciones.vozElegida ? 'La pista de voz está bloqueada.' : 'La generación de voz está desactivada en este chat.'
            return { ok: false, mensaje: '', operaciones: [], error }
          }
          const fallosVoz = await generarVocesDelChat(id, baseChat, turno.operaciones)
          if (fallosVoz.length) turno.mensaje = `${turno.mensaje}\n\nNo pude generar la voz: ${fallosVoz.join(' ')}`
        }
        // Un estilo de subtítulos nuevo entra con lo que trae su ficha: así las frases se ven como su render.
        if (turno.ok && turno.operaciones.some((o) => o.op === 'subtitulos_animados')) {
          // El estilo que va quedando al aplicar lo anterior del turno (una segunda operación sobre la misma pieza solo cambia
          // lo que pide; una que no se pudo aplicar, como elegir estilo sin subtítulos, no cuenta).
          const base = normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios(proyecto.medios))
          const contexto = { duracionFuente: proyecto.source.duration, transcript: proyecto.transcript, medios: duracionesDeMedios(proyecto.medios), ...estiloDelProyecto(proyecto) }
          turno.operaciones.forEach((o, i) => {
            if (o.op !== 'subtitulos_animados' || o.estilo === 'ninguno') return
            const ahora = i ? aplicarOperaciones(base, turno.operaciones.slice(0, i), contexto).timeline.subtitulosHF?.pieza : base.subtitulosHF?.pieza
            if (ahora === o.estilo) return
            const pieza = listarPiezas().find((x) => x.id === o.estilo && x.subtitulos)
            if (pieza) o.valores = valoresConDefectos(pieza, o.valores ?? {})
          })
        }
        // Las animaciones NUEVAS que pidió: el agente las crea (minutos) y pasan a ponerse como cualquier pieza.
        if (turno.ok) {
          for (const o of turno.operaciones) {
            if (o.op !== 'crear_pieza') continue
            try {
              const nueva = await crearPieza(id, o.peticion, [])
              Object.assign(o, { op: 'anadir_pieza', pieza: nueva.id })
            } catch (e) {
              turno.mensaje = `${turno.mensaje}\n\nNo pude crear la animación: ${e instanceof Error ? e.message : String(e)}`
            }
          }
        }
        // La persona que pidió separar del fondo: el recorte se hace aquí y queda en la biblioteca antes de aplicar.
        if (turno.ok) {
          for (const o of turno.operaciones) {
            if (o.op !== 'recortar_persona') continue
            try {
              const base = normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios((proyectos.abrir(id) ?? proyecto).medios))
              const clip = base.clips[Math.round(o.clip) - 1]
              if (!clip) continue
              const r = await recortarPersona(id, base, clip.id)
              o.medio = r.medio
              o.clipId = clip.id
              o.duracionReal = r.duracion
              const { transcript: _t, ...ligero } = r.project
              for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'recorte', conTimeline: false })
            } catch (e) {
              turno.mensaje = `${turno.mensaje}

No pude separar a la persona: ${e instanceof Error ? e.message : String(e)}`
            }
          }
        }
        // El objeto que pidió recortar: se hace aquí (SAM 2) y el recorte queda en la biblioteca antes de aplicar.
        if (turno.ok) {
          for (const o of turno.operaciones) {
            if (o.op !== 'rotoscopiar') continue
            try {
              const base = normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios((proyectos.abrir(id) ?? proyecto).medios))
              const clip = base.clips[Math.round(o.clip) - 1]
              if (!clip) continue
              const r = await recortarObjeto(id, base, clip.id, { x: o.x, y: o.y, ancho: o.ancho, alto: o.alto })
              o.medio = r.medio
              o.clipId = clip.id
              o.duracionReal = r.duracion
              const { transcript: _t, ...ligero } = r.project
              for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'recorte', conTimeline: false })
            } catch (e) {
              turno.mensaje = `${turno.mensaje}\n\nNo pude recortar el objeto: ${e instanceof Error ? e.message : String(e)}`
            }
          }
        }
        // El cielo que pidió cambiar: se hace aquí y el clip con el cielo nuevo queda en la biblioteca antes de aplicar.
        if (turno.ok) {
          for (const o of turno.operaciones) {
            if (o.op !== 'cambiar_cielo') continue
            try {
              const base = normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios((proyectos.abrir(id) ?? proyecto).medios))
              const clip = base.clips[Math.round(o.clip) - 1]
              if (!clip) continue
              const r = await cambiarCielo(id, base, clip.id, o.cielo)
              o.medio = r.medio
              o.clipId = clip.id
              o.duracionReal = r.duracion
              const { transcript: _t, ...ligero } = r.project
              for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'recorte', conTimeline: false })
            } catch (e) {
              turno.mensaje = `${turno.mensaje}\n\nNo pude cambiar el cielo: ${e instanceof Error ? e.message : String(e)}`
            }
          }
        }
        // El objeto que pidió borrar: se rellena aquí y el clip sin él queda en la biblioteca antes de aplicar.
        if (turno.ok) {
          for (const o of turno.operaciones) {
            if (o.op !== 'borrar_objeto') continue
            try {
              const base = normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios((proyectos.abrir(id) ?? proyecto).medios))
              const clip = base.clips[Math.round(o.clip) - 1]
              if (!clip) continue
              const zona = { x: o.x, y: o.y, ancho: o.ancho, alto: o.alto }
              const r = await borrarObjeto(id, base, clip.id, zona, o.hasta_x !== undefined && o.hasta_y !== undefined ? { ...zona, x: o.hasta_x, y: o.hasta_y } : undefined)
              o.medio = r.medio
              o.clipId = clip.id
              o.duracionReal = r.duracion
              const { transcript: _t, ...ligero } = r.project
              for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'recorte', conTimeline: false })
            } catch (e) {
              turno.mensaje = `${turno.mensaje}

No pude borrar el objeto: ${e instanceof Error ? e.message : String(e)}`
            }
          }
        }
        // Las piezas animadas que pidió: se animan aquí (con la marca) y quedan en la biblioteca antes de aplicar.
        if (turno.ok) {
          const fallosPieza: string[] = []
          for (const o of turno.operaciones) {
            if (o.op !== 'anadir_pieza') continue
            try {
              const r = await animarPieza(id, o.pieza, o.valores ?? {}, o.duracion ?? listarPiezas().find((x) => x.id === o.pieza)?.duracion.defecto ?? 3)
              o.medio = r.medio
              o.duracionReal = r.duracion
              const { transcript: _t, ...ligero } = r.project
              for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'recorte', conTimeline: false })
            } catch (e) {
              fallosPieza.push(`${o.pieza}: ${e instanceof Error ? e.message : String(e)}`)
            }
          }
          if (fallosPieza.length) turno.mensaje = `${turno.mensaje}\n\nNo pude animar: ${fallosPieza.join(' ')}`
        }
        // Los gráficos editables que pone o cambia: se dibujan aquí y quedan en la biblioteca antes de aplicar.
        if (turno.ok && turno.operaciones.some((o) => o.op === 'anadir_grafico' || o.op === 'cambiar_grafico')) {
          const actual = proyectos.abrir(id) ?? proyecto
          const base = normalizarTimeline(timeline, actual.source.duration, duracionesDeMedios(actual.medios))
          const fallosGrafico = await prepararGraficos(
            turno.operaciones,
            base,
            async (g, extra) => {
              const r = await dibujarGraficoEn(id, g, [...(base.letras ?? []), ...(extra ?? [])])
              const { transcript: _t, ...ligero } = r.project
              for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'recorte', conTimeline: false })
              return r
            },
            (m) => proyectos.abrir(id)?.medios?.find((x) => x.id === m)?.ancho,
            estiloParaAgente(id, base.letras)
          )
          if (fallosGrafico.length) turno.mensaje = `${turno.mensaje}\n\nNo pude dibujar un gráfico: ${fallosGrafico.join(' ')}`
        }
        // Los subtítulos animados: si quedan con estilo y no al día (lo eligió o corrigió textos), se animan aquí y el
        // render viaja en la operación (así entran al día en el mismo paso de deshacer).
        if (turno.ok && turno.operaciones.length) {
          try {
            const actual = proyectos.abrir(id) ?? proyecto
            const base = normalizarTimeline(timeline, actual.source.duration, duracionesDeMedios(actual.medios))
            const despues = aplicarOperaciones(base, turno.operaciones, { duracionFuente: actual.source.duration, transcript: actual.transcript, medios: duracionesDeMedios(actual.medios), ...estiloDelProyecto(actual) }).timeline
            if (despues.subtitulosHF && !subtitulosAlDia(despues, actual.brand) && frasesSubtitulos(despues).frases.length) {
              const r = await animarSubtitulos(id, despues)
              turno.operaciones.push({ op: 'subtitulos_animados', estilo: despues.subtitulosHF.pieza, valores: {}, render: r.timeline.subtitulosHF })
              const { transcript: _t, ...ligero } = r.project
              for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'recorte', conTimeline: false })
            }
          } catch (e) {
            turno.mensaje = `${turno.mensaje}

No pude animar los subtítulos (se animan al exportar): ${e instanceof Error ? e.message : String(e)}`
          }
        }
        // Los efectos de sonido que pidió: su audio se copia al proyecto antes de aplicar.
        if (turno.ok) {
          for (const o of turno.operaciones) {
            if (o.op !== 'anadir_sonido') continue
            const audio = await copiarSonidoIncluido(id, o.sonido)
            if (audio) o.audio = audio
          }
        }
        // Solo se guarda lo nuevo; lo que ya sabía se confirma (suma una vez más).
        if (turno.aprendido?.length) turno.aprendido = agregarGustos(turno.aprendido, 'aprendido').map((g) => g.texto)
        return turno
      } finally {
        terminarTrabajo(`chat:${id}`, senal)
      }
    }
  )

  // Parar al agente del chat: corta su proceso (o la petición a la API) al instante.
  ipcMain.handle('agente:parar', (_evento, id: unknown) => typeof id === 'string' && pararTrabajo(`chat:${id}`))
}
