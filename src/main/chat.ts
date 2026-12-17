import {
  describirTimelineParaAgente,
  INSTRUCCIONES_AGENTE,
  OPERACIONES_DOC,
  validarOperaciones,
  type MensajeChat,
  type OperacionTL
} from '../shared/chat'
import { textoTema } from '../shared/manualops'
import { leerCriterio } from '../shared/gustos'
import type { Timeline } from '../shared/timeline'
import type { AjustesIA, Project } from '../shared/types'
import { esParado, extraerJson, preguntarAgente, preguntarApi } from './ia'

/**
 * Un turno del chat: arma lo que el agente necesita saber (la timeline tal como está,
 * la voz, lo que se habló y dónde está el usuario), le pregunta y devuelve su mensaje y
 * sus operaciones ya validadas. Aplicarlas es cosa de la interfaz: así quedan en el
 * historial de deshacer como cualquier edición a mano.
 */

export interface TurnoAgente {
  ok: boolean
  mensaje: string
  operaciones: OperacionTL[]
  error?: string
  /** El usuario lo paró: no respondió nada ni cambió nada. */
  parado?: boolean
  propuestas?: string[]
  aprendido?: string[]
}

const TURNOS_DE_MEMORIA = 12

function conversacion(historial: MensajeChat[]): string {
  const recientes = historial.slice(-TURNOS_DE_MEMORIA)
  if (!recientes.length) return '(es el primer mensaje)'
  return recientes
    .map((m) => {
      const quien = m.rol === 'usuario' ? 'Usuario' : 'Tú'
      const hechos = m.cambios?.length ? ` [aplicado: ${m.cambios.join('; ')}]` : ''
      return `${quien}: ${m.texto}${hechos}`
    })
    .join('\n')
}

/** Se conserva el manual completo para montajes, referencias, cambios mixtos y pedidos ambiguos. */
export function temasRetoque(peticion: string): string[] | null {
  const t = peticion.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (t.length > 120 || !/^\s*(?:baja|sube|ajusta|mueve|silencia|activa|corrige|divide|recorta|pon|cambia)\b/.test(t) ||
      /[,;]\s|\b(y|luego|despues|crea\w*|mejora\w*|cinematograf\w*|ambient\w*|profesional|inspir\w*|dise[ñn]\w*)\b/.test(t) || /\b(escenas?|tom[aá]s?|montaje|referencia|estilo|como|ritmo|golpes?|sincroniza\w*|edita\w*|reconstru\w*|resume\w*|resumen|busca\w*|elige|mejores|transicion\w*|anim\w*|grafico\w*|capas?|efectos? visuales|imagen\w*|logos?|cielos?|fondos?|rotoscopia|objetos?|personas?|analiza\w*)\b/.test(t)) return null
  const temas = ['cortes']
  if (/\b(sonidos?|audios?|musica|voz|voces|volumen|silencia\w*|ducking|ruido|narracion|ecualiza\w*|fundido\w*)\b/.test(t)) temas.push('audio')
  if (/\b(textos?|titulos?|subtitulos?|rotulos?|letras?|tipografia)\b/.test(t)) temas.push('texto')
  if (/\b(zoom|contraste|saturacion|brillo|exposicion|colores?|lut|filtros?|encuadre|desenfoque|camara)\b/.test(t)) temas.push('imagen')
  if (temas.length > 2) return null
  return temas.length > 1 || /\b(divide|recorta|pausas|velocidad|silencios)\b/.test(t) ? temas : null
}

export function armarPrompt(
  proyecto: Project,
  timeline: Timeline,
  historial: MensajeChat[],
  peticion: string,
  referencia?: string,
  gustos = '',
  tomas = ''
): { sistema: string; usuario: string } {
  const usuario = [
    `Proyecto: «${proyecto.name}».`,
    '',
    gustos,
    '',
    'ESTADO ACTUAL DE LA TIMELINE',
    describirTimelineParaAgente(
      timeline,
      proyecto.transcript,
      proyecto.source.duration,
      30_000,
      Object.fromEntries((proyecto.medios ?? []).map((m) => [m.id, `${m.tipo === 'imagen' ? 'imagen' : 'video'} «${m.nombre}»`]))
    ),
    '',
    tomas
      ? 'TUS VIDEOS TOMA POR TOMA (medido en local: cámara, encuadre, origen, fallos como oscura/borrosa/tiembla, texto, ' +
        'si el corte cae en el golpe de la música; los tiempos son de la FUENTE, los de recortar_clip y reconstruir). Úsalo ' +
        'para escoger las mejores tomas, cortar al ritmo o editar «como» un video de la biblioteca que el usuario nombre ' +
        '(copia su forma: duración de tomas, cámara, texto, ritmo):\n' + tomas
      : '',
    '',
    'CONVERSACIÓN HASTA AHORA',
    conversacion(historial),
    '',
    referencia ? `DÓNDE ESTÁ EL USUARIO EN EL EDITOR: ${referencia}` : '',
    `PETICIÓN DEL USUARIO: ${peticion}`,
    '',
    'Responde solo con el JSON {"mensaje": …, "operaciones": […], "propuestas": […], "aprendido": […]}.'
  ]
    .filter((l, i, arr) => !(l === '' && arr[i - 1] === ''))
    .join('\n')
  const temas = tomas ? null : temasRetoque(peticion)
  const sistema = temas
    ? INSTRUCCIONES_AGENTE.replace(OPERACIONES_DOC, () => 'Tiempos en segundos.\n' + temas.map(textoTema).join('\n'))
    : INSTRUCCIONES_AGENTE
  return { sistema, usuario }
}

/** Lee la respuesta: JSON con mensaje y operaciones; si no hay JSON, es solo texto. */
export function leerRespuesta(texto: string): TurnoAgente {
  try {
    const datos = extraerJson(texto) as { mensaje?: unknown; operaciones?: unknown }
    const mensaje = typeof datos.mensaje === 'string' && datos.mensaje.trim() ? datos.mensaje.trim() : 'Listo.'
    return { ok: true, mensaje, operaciones: validarOperaciones(datos.operaciones), ...leerCriterio(datos) }
  } catch {
    const limpio = texto.trim()
    return limpio
      ? { ok: true, mensaje: limpio.slice(0, 2000), operaciones: [] }
      : { ok: false, mensaje: '', operaciones: [], error: 'El agente no respondió nada.' }
  }
}

export async function turnoAgente(
  proyecto: Project,
  timeline: Timeline,
  historial: MensajeChat[],
  peticion: string,
  referencia: string | undefined,
  config: AjustesIA,
  clave: string | null,
  senal?: AbortSignal,
  gustos = '',
  tomas = ''
): Promise<TurnoAgente> {
  if (!config.activa) {
    return { ok: false, mensaje: '', operaciones: [], error: 'Conecta un agente en Inicio para hablar con él.' }
  }
  const { sistema, usuario } = armarPrompt(proyecto, timeline, historial, peticion, referencia, gustos, tomas)
  try {
    const texto =
      config.proveedor === 'cli'
        ? await preguntarAgente(`${sistema}\n\n${usuario}`, config.comandoCli, 10 * 60_000, senal)
        : await preguntarApi(
            sistema,
            usuario,
            {
              baseUrl: config.baseUrl,
              modelo: config.modelo,
              clave: clave ?? ''
            },
            senal
          )
    return leerRespuesta(texto)
  } catch (error) {
    if (esParado(error)) return { ok: false, mensaje: '', operaciones: [], parado: true }
    return { ok: false, mensaje: '', operaciones: [], error: error instanceof Error ? error.message : String(error) }
  }
}
