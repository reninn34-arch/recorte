/**
 * Modo agente de Crear con IA: en vez de pedirle al agente un HTML de una vez, se le deja
 * trabajar como un editor de verdad dentro de la carpeta de la creación, con herramientas
 * (FFmpeg, Python, HyperFrames). Primero propone un plan corto (o pregunta); cuando el
 * usuario dice «Hazlo», trabaja, se comprueba a sí mismo y entrega. Obsicut revisa el
 * resultado por su cuenta (archivo, fotogramas) antes de mostrarlo.
 *
 * Aquí van los tipos y lo que se valida de lo que devuelve el agente.
 */

import { jsonsEn } from './json'
import type { Creacion } from './creacion'

/** Orienta al agente. Las instrucciones concretas pueden combinar marca, diseño propio y una referencia parcial. */
export function direccionDeEdicion(c: Pick<Creacion, 'peticion' | 'mensajes' | 'adjuntos'>, pedido?: string) {
  const mensajes = [c.peticion, ...c.mensajes.filter(m => m.rol === 'usuario').map(m => m.texto), pedido ?? '']
  const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const dichos = mensajes.map(normalizar)
  const marca = dichos.some(t => /\b(logo|logotipo|marca|paleta|branding|identidad visual)\b|#[a-f0-9]{6}\b/.test(t)) ||
    c.adjuntos.some(a => a.tipo === 'imagen' && /(?:^|[\W_])logo(?:tipo)?(?:$|[\W_])/i.test(a.nombre))
  let referencia = false
  for (const t of dichos) {
    if (/\b((?:sin|no (?:quiero|uses?|tengo|hay)) (?:\w+ ){0,5}referencias?|no (?:lo )?copi\w*|ignora (?:la )?referencia|desde cero)\b/.test(t)) referencia = false
    else if (/\b(como (este|ese|el de|la de)|igual (que|a|al)|igualito|copi(?:a|ar|ame|es)|replic\w*|referencia|inspir\w+ en|estilo del video)\b/.test(t)) referencia = true
  }
  const buscarReferencia = referencia && c.adjuntos.some(a => a.tipo === 'video')
  const criterio = [
    'La última indicación del usuario tiene prioridad sobre el plan, las plantillas y los valores predeterminados. Conserva literalmente textos, tiempos, orden, movimientos y exclusiones que especificó. Diseña solo lo que dejó abierto.',
    referencia
      ? 'Fidelidad a referencia. Identifica el ejemplo antes de replicarlo y copia solo los aspectos pedidos. Si falta, trabaja con la descripción y di qué no pudiste comprobar.'
      : 'Creación original. Parte de lo que sucede en las tomas. Define un motivo visual y cómo evoluciona con el montaje. Evita aplicar automáticamente recursos de otras producciones.',
    marca ? 'Identidad de marca. Respeta los colores indicados antes de extraer tonos del logo. Conserva sus proporciones. Deriva del diseño una forma, una transición o un movimiento coherente.' : ''
  ].filter(Boolean).join('\n')
  return { buscarReferencia, marca, criterio }
}

export const REVISION_CREATIVA = 'Contrasta cada requisito con el resultado. Para movimientos complejos comprueba inicio, recorrido y final en una tira de fotogramas. Revisa jerarquía, legibilidad, sincronía, pausas, aceleración y repeticiones involuntarias. Corrige la parte que falla y declara cualquier aproximación o elemento que solo sea editable como capa.'

export interface PlanAgente {
  /** Lo que entendió del pedido, en una o dos frases. */
  entendi: string
  /** Los pasos que va a dar (cortos). */
  pasos: string[]
  /** Lo que necesita saber antes de empezar (si no, vacío). */
  preguntas: string[]
  /** Con qué lo va a hacer (FFmpeg, Python, HyperFrames…). */
  herramienta?: string
  /**
   * El guion gráfico, cuando el video se hace con imágenes o clips generados: una escena por
   * frase o idea, con cuánto dura, qué se ve y el prompt para el generador. De aquí sale cuántos
   * clips se generan (y lo que cuestan) una vez que el usuario dice «Hazlo».
   */
  escenas?: EscenaPlan[]
  /**
   * Herramientas que el usuario tiene conectadas pero no eligió y que mejorarían el video: el chat
   * las muestra con un botón «Activar» (nunca se usan sin que el usuario las active).
   */
  sugiere?: SugerenciaPlan
  /** El plan lo armó Obsicut con el mensaje del agente (no lo entregó él en limpio): un mensaje nuevo lo reemplaza. */
  deMensaje?: true
}

export interface SugerenciaPlan {
  /** Una voz de Gemini para narrar. */
  voz?: string
  imagenes?: boolean
  /** Cuántos clips generados harían falta. */
  clips?: number
  /** Por qué mejoraría el video, en una frase. */
  porque?: string
}

export interface EscenaPlan {
  /** Lo que se dice (o el texto en pantalla) en esta escena. */
  texto: string
  /** Desde y hasta, en segundos del video (con narración grabada, los de su frase). */
  desde?: number
  hasta?: number
  /** Qué se ve: un clip generado (Veo/Omni), una imagen generada, material del usuario o diseño (texto, logo). */
  medio: 'clip' | 'imagen' | 'material' | 'diseno'
  /** Lo que ve el espectador, en palabras del usuario. */
  visual: string
  /** El prompt para el generador (si es clip o imagen). */
  prompt?: string
}

/** Lo más que se generan de clips por video, aunque el guion gráfico pida más. */
export const MAX_CLIPS_GUION = 12

// Videos largos (YouTube): más de UMBRAL_LARGO_S segundos se hacen por capítulos, uno tras otro, y Obsicut los junta.
/** Desde cuántos segundos un video se hace por capítulos (4 min). */
export const UMBRAL_LARGO_S = 240
/** Lo que dura cada capítulo (1,5 min): cada uno es como un video completo, con sus 12 clips como mucho. */
export const CAPITULO_S = 90
/** La duración más larga que acepta Obsicut (1 hora). */
export const MAX_DURACION_S = 3600
/** Palabras por minuto de una narración, para estimar cuánto dura un guion. */
export const PALABRAS_POR_MINUTO = 150
/** Un texto de tantas palabras ya es un guion (no una descripción): solo entonces se estima su duración. */
export const PALABRAS_GUION_LARGO = 1000

/** Lo más largo que puede ser el pedido: un guion de una hora cabe (unas 9.000 palabras). */
export const TOPE_PETICION = 60_000

export const esLargo = (duracion?: number): boolean => (duracion ?? 0) > UMBRAL_LARGO_S

/** Cuántos capítulos tiene un video de esa duración (1 si no es largo). */
export const capitulosDe = (duracion?: number): number => (esLargo(duracion) ? Math.ceil(Math.min(duracion!, MAX_DURACION_S) / CAPITULO_S) : 1)

/** Los clips que cabe generar en un video de esa duración: 12 por capítulo. */
export const maxClipsDe = (duracion?: number): number => MAX_CLIPS_GUION * capitulosDe(duracion)

/** Lo que dura un guion leído en voz alta, en segundos (0 si es corto: una descripción, no un guion). */
export function duracionDeGuion(texto: string): number {
  const palabras = texto.split(/\s+/).filter(Boolean).length
  return palabras >= PALABRAS_GUION_LARGO ? Math.round((palabras / PALABRAS_POR_MINUTO) * 60) : 0
}

/**
 * La duración del video. Un guion largo (de más de 1.000 palabras) fija la suya sola, como lo
 * que dura leído en voz alta, si es mayor que la pedida: así «el guion de 10 minutos» sale de 10.
 */
export function duracionPedida(p: { peticion: string; duracion: number }): number {
  const dada = Math.round(p.duracion) || 30
  return Math.min(MAX_DURACION_S, Math.max(5, Math.max(dada, duracionDeGuion(p.peticion))))
}

/**
 * La duración que manda cuando el usuario aprueba el plan: si el texto largo del pedido se tomó por un
 * guion de varios minutos pero el guion gráfico aprobado es de un video corto, vale el del plan.
 * Un guion largo de verdad lleva un plan que también pasa del umbral, y ese no se toca.
 */
export function duracionConPlan(duracion: number, plan?: PlanAgente | null): number {
  if (!esLargo(duracion)) return duracion
  const fin = Math.max(0, ...(plan?.escenas ?? []).map((e) => e.hasta ?? 0))
  return fin >= 5 && fin <= UMBRAL_LARGO_S ? Math.ceil(fin) : duracion
}

/** Los capítulos de un video largo, con su tramo en segundos (el último lleva lo que sobre). */
export function tramosDeCapitulos(duracion: number): { n: number; desde: number; hasta: number }[] {
  const total = Math.min(Math.max(0, duracion), MAX_DURACION_S)
  const n = capitulosDe(total)
  const largo = total / n
  return Array.from({ length: n }, (_, i) => ({ n: i + 1, desde: Math.round(i * largo), hasta: Math.round((i + 1) * largo) }))
}

/** Cuántos clips pide el guion gráfico (lo que el usuario aprueba con «Hazlo»). */
export function clipsDelPlan(plan?: PlanAgente | null, duracion?: number): number {
  return Math.min(maxClipsDe(duracion), (plan?.escenas ?? []).filter((e) => e.medio === 'clip').length)
}

/**
 * Un turno de la conversación antes de hacer el video («Pregúntame antes»): lo que el agente
 * le dice al usuario (ideas, lo que vio, preguntas con opciones), las respuestas rápidas que
 * puede tocar y el plan tal como va quedando.
 */
export interface CharlaPlan {
  mensaje: string
  propuestas: string[]
  plan: PlanAgente | null
}

export interface ResultadoAgente {
  /** El archivo final, relativo a la carpeta de la creación (`salidas/…`). */
  archivo: string
  tipo: 'video' | 'imagen'
  /** Lo que dice el agente que hizo. */
  resumen: string
  /** Lo que el agente comprobó (y cómo). */
  comprobaciones: string[]
  /** Fotogramas que sacó Obsicut del resultado, para que el usuario lo vea (`salidas/…`). */
  revision: string[]
  duracion?: number
  ancho?: number
  alto?: number
  /**
   * La receta del kit con la que se hizo esta versión, copiada junto al video (`salidas/…`).
   * Con ella el editor abre cada recurso suelto en su pista, en vez del video entero.
   */
  receta?: string
  /**
   * La misma receta renderizada SIN subtítulos ni rótulos (`salidas/…-limpio.mp4`). El editor la usa
   * para los tramos que no puede separar en piezas: los textos van solo en su pista, editables (si
   * usara el video entregado, se verían dos veces).
   */
  limpio?: string
  /**
   * Los subtítulos animados con su pieza (los del Explicativo de un video 3D), ya renderizados al armar
   * (`salidas/…-subtitulos.webm`): el editor los pone sin volver a animarlos si sus textos son los mismos (`huella`).
   */
  subtitulos?: { archivo: string; huella: string; inicio: number; duracion: number; marca?: string }
  /**
   * Un video largo hecho por capítulos: cada uno con su video (o el limpio, sin textos) y su receta, copiados junto a la
   * entrega (`salidas/…`). El editor los abre uno tras otro, cada recurso suelto en su pista, con una sola música.
   */
  capitulos?: { n: number; archivo: string; duracion: number; receta?: string; limpio?: string }[]
}

export interface EstadoModoAgente {
  plan?: PlanAgente
  /** Lo último que hizo el agente (para ver «qué está haciendo»). */
  registro: string[]
  /** Un aviso para el próximo turno del agente (p. ej. que el usuario volvió a una versión anterior). */
  nota?: string
  resultado?: ResultadoAgente
  /** Cuándo empezó a hacer el video por primera vez (los clips de Flow hechos desde entonces cuentan para su tope). */
  videoDesde?: number
  /** Cuántas veces trabajó (cada cambio es una ronda). */
  rondas: number
  /** En qué paso del plan va (1 = el primero), según lo que el agente va diciendo. */
  paso?: number
  /**
   * La conversación del agente que sigue viva entre rondas (Claude Code, Codex): cada cambio
   * la retoma, así el agente recuerda lo que ya vio e hizo y no lo vuelve a leer (menos créditos).
   * Solo vale con el mismo agente: si el usuario cambia de agente, se empieza otra.
   */
  sesion?: SesionAgente
  /** Se quedó sin uso de su plan a mitad: en pausa hasta que se renueve (o se siga con otro agente). */
  pausa?: PausaCreacion
  /** Los pasos de la ronda en curso: los del plan o, en un cambio, los de ese cambio. */
  pasos?: string[]
}

export interface SesionAgente {
  agente: string
  id: string
  /** Cuánto lleva gastado la conversación, si el agente lo dice (Claude: dólares a precio de API). */
  costoUsd?: number
  /** De `costoUsd`, lo de turnos que no se pudieron apuntar en el registro de medición (Claude Code que informa por turno). */
  sinRegistro?: number
  /** Cuántos tokens relee la conversación en cada llamada, si el agente lo dice. */
  contexto?: number
}

/** Desde aquí, un cambio nuevo empieza otra conversación: releer la vieja cuesta más que ponerse al día. */
export const CONTEXTO_LARGO = 120_000

export const MAX_REGISTRO = 60

const texto = (x: unknown, largo: number): string =>
  typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, largo) : ''

const lista = (x: unknown, max: number, largo: number): string[] =>
  Array.isArray(x) ? x.map((s) => texto(s, largo)).filter(Boolean).slice(0, max) : []

/** Limpia el plan que devuelve el agente; si no se parece a un plan, null. */
export function validarPlan(crudo: unknown): PlanAgente | null {
  if (!crudo || typeof crudo !== 'object') return null
  const p = crudo as Record<string, unknown>
  const entendi = texto(p.entendi, 400)
  const pasos = lista(p.pasos, 10, 200)
  const preguntas = lista(p.preguntas, 4, 200)
  if (!entendi && !pasos.length && !preguntas.length) return null
  const medios = ['clip', 'imagen', 'material', 'diseno'] as const
  const escenas: EscenaPlan[] = (Array.isArray(p.escenas) ? p.escenas : [])
    .slice(0, 400)
    .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object')
    .map((e) => {
      const medio = (medios as readonly string[]).includes(String(e.medio)) ? (String(e.medio) as EscenaPlan['medio']) : 'diseno'
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : undefined)
      return {
        texto: texto(e.texto, 300),
        ...(n(e.desde) !== undefined ? { desde: n(e.desde) } : {}),
        ...(n(e.hasta) !== undefined ? { hasta: n(e.hasta) } : {}),
        medio,
        visual: texto(e.visual, 300),
        ...(texto(e.prompt, 1200) ? { prompt: texto(e.prompt, 1200) } : {})
      }
    })
    .filter((e) => e.texto || e.visual)
  const s = (p.sugiere && typeof p.sugiere === 'object' ? p.sugiere : {}) as Record<string, unknown>
  const sugiere: SugerenciaPlan = {
    ...(texto(s.voz, 30) && /^[A-Z][a-z]+$/.test(texto(s.voz, 30)) ? { voz: texto(s.voz, 30) } : {}),
    ...(s.imagenes === true ? { imagenes: true } : {}),
    ...(typeof s.clips === 'number' && s.clips >= 1 ? { clips: Math.min(MAX_CLIPS_GUION * Math.ceil(MAX_DURACION_S / CAPITULO_S), Math.round(s.clips)) } : s.clips === true ? { clips: 1 } : {}),
    ...(texto(s.porque, 300) ? { porque: texto(s.porque, 300) } : {})
  }
  const hay = sugiere.voz || sugiere.imagenes || sugiere.clips
  return {
    entendi: entendi || 'Plan del agente',
    pasos,
    preguntas,
    ...(texto(p.herramienta, 80) ? { herramienta: texto(p.herramienta, 80) } : {}),
    ...(escenas.length ? { escenas } : {}),
    ...(hay ? { sugiere } : {})
  }
}

/**
 * La respuesta del agente en la charla del plan. Con JSON: su mensaje, sus respuestas rápidas
 * y el plan. Sin JSON (contestó en prosa): eso es su mensaje y el plan sigue como estaba.
 */
export function validarCharla(crudo: unknown, prosa: string): CharlaPlan | null {
  const plan = validarPlan(crudo)
  const p = (crudo && typeof crudo === 'object' ? crudo : {}) as Record<string, unknown>
  const mensaje = texto(p.mensaje, 2500) || (plan ? '' : prosa.trim().slice(0, 2500))
  const propuestas = lista(p.propuestas, 4, 80)
  if (!mensaje && !plan) return null
  return { mensaje, propuestas, plan }
}

/**
 * La respuesta de un turno de la charla del plan, de donde la haya dejado el agente. En orden:
 * 1. El archivo del plan de este turno, si lo escribió (es donde se le pide: no depende de cómo termine su texto).
 * 2. Su respuesta final (el texto con el que cerró el turno).
 * 3. Lo que dijo durante el turno, del último texto al primero: un agente que escribe su respuesta y luego usa otra
 *    herramienta (apuntar en notas.md) cierra con otro texto, o con ninguno, y la respuesta no estaba en el final.
 * Vale el primer JSON que traiga un plan; si ninguno lo trae, el primero que traiga un mensaje; si no hay JSON, su texto
 * final es su mensaje (y el plan sigue como estaba).
 */
export function charlaDelTurno(f: { archivo?: string | null; respuesta: string; dichos?: string[] }): CharlaPlan | null {
  const fuentes = [f.archivo ?? '', f.respuesta, ...[...(f.dichos ?? [])].reverse()].filter((t) => t.trim())
  let conPlan: CharlaPlan | null = null
  let conMensaje: CharlaPlan | null = null
  for (const t of fuentes) {
    for (const datos of jsonsEn(t)) {
      const charla = validarCharla(datos, '')
      if (charla?.plan) conPlan ??= charla
      if (charla?.mensaje) conMensaje ??= charla
    }
  }
  // El plan va con su propio mensaje y sus respuestas rápidas, nunca con los de otro JSON: podrían ser de otra idea.
  if (conPlan) return conPlan
  if (conMensaje) return conMensaje
  const prosa = f.respuesta.trim() || [...(f.dichos ?? [])].reverse().find((d) => d.trim()) || ''
  return validarCharla(null, prosa)
}

/**
 * El plan que queda cuando el agente contó su idea pero no dejó el plan en limpio: su mensaje es lo que entendió. Así el
 * usuario puede decir «Hazlo» sin volver a pedirle nada (la conversación del agente sabe el resto).
 */
export function planDeMensaje(mensaje: string): PlanAgente {
  return { entendi: mensaje.replace(/\s+/g, ' ').trim().slice(0, 400), pasos: [], preguntas: [], deMensaje: true }
}

/**
 * El plan que queda vigente después de un turno de la charla: el que entregó el agente; si no entregó ninguno, el de antes;
 * y si el de antes lo armó Obsicut con un mensaje (o no había), uno nuevo con lo que dijo ahora. Un plan que entregó el
 * agente (con pasos, escenas o preguntas) nunca lo reemplaza un mensaje.
 */
export function planVigente(charla: Pick<CharlaPlan, 'plan' | 'mensaje'>, previo: PlanAgente | undefined): PlanAgente | undefined {
  if (charla.plan) return charla.plan
  if (previo && !previo.deMensaje) return previo
  return charla.mensaje ? planDeMensaje(charla.mensaje) : previo
}

/**
 * El trabajo quedó en pausa porque el agente se quedó sin uso de su plan. Nada se pierde:
 * la carpeta de trabajo y la conversación siguen. Se reanuda solo cuando se renueva (si el
 * agente dijo cuándo) o con «Seguir donde iba», con el mismo agente o con otro.
 */
export interface PausaCreacion {
  motivo: 'limite'
  /** Dónde se quedó: en la charla del plan o haciendo el video. */
  etapa: 'plan' | 'hacer'
  /** Cuándo empezó la ronda que se cortó (ms): lo que el agente dejó desde entonces cuenta como suyo. */
  desde: number
  /** Cuándo se renueva el uso (ms), si el agente lo dijo. */
  reanudar?: number
  /** Qué agente se quedó sin uso. */
  agente?: string
  /** El cambio que pedía el usuario cuando se cortó: sin esto, al seguir se volvía a entregar la versión anterior. */
  pedido?: string
  /** El mismo pedido tal como iba al agente (con sus retoques a mano). */
  cambio?: string
}

const sinTildes = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()

/** Lo último que escribió el usuario («Seguir donde iba» es un botón, no un mensaje suyo para el agente). */
export function ultimoPedidoDelUsuario(mensajes: { rol: string; texto: string }[]): string {
  return [...mensajes].reverse().find((m) => m.rol === 'usuario' && !/^seguir donde iba$/i.test(m.texto.trim()))?.texto ?? ''
}

const QUEJA = /no me (gust|convenc)|(esta|se ve|quedo|salio) (muy |bien |re )?(fe[oa]|mal|horrible)|^((edit\w+|hazl[oa]|haz|mejor\w+|cambi\w+|arregl\w+)( \w+){0,2} )?(mejor|otra edicion|mejoral[oa]|cambial[oa])\b|^(mejoral[oa]|cambial[oa]|mejora (la |el )?(edicion|video))\b/
const CONCRETO = /\d|\b(ritmo|rapid|lent|cortes?\b|cortar|letra|fuente|rotul|texto|titul|sonid|audio|music|voz\b|color|transici|zoom|foto|toma|segundo|orden|principio|cierre|gancho|efecto|elegant|estetic|fondo|logo|precio|dura\b|duracion|larg[oa]|animaci|anima(r|l)|sticker|quit|pon(le|lo|la|me|er)?\b|subtitul|complet|distint|adjunt)|\b(el|un) final\b/

/** «No me gusta», «edita mejor»: una queja sin decir qué cambiar. Rehacer a ciegas gasta plan y suele salir igual. */
export function esPedidoVago(mensaje: string): boolean {
  const t = sinTildes(mensaje).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
  return t.length <= 140 && QUEJA.test(t) && !CONCRETO.test(t)
}

/** Los pasos de un cambio mientras el agente no diga los suyos. */
export const PASOS_CAMBIO = ['Entender lo que pides', 'Cambiar la edición', 'Armar el video', 'Revisar y entregar']

/** «PASOS: uno | dos | tres»: la lista con la que el agente anuncia un cambio. */
export function pasosAnunciados(linea: string): string[] | null {
  const m = /(?:^|\s)PASOS:\s*(.+?)(?=\s+PASO\s+\d|$)/.exec(linea)
  const pasos = m?.[1].split('|').map((p) => p.trim().slice(0, 80)).filter(Boolean) ?? []
  return pasos.length >= 2 ? pasos.slice(0, 8) : null
}

export const PREGUNTA_QUE_CAMBIAR =
  'Antes de rehacerlo (y de gastar tu plan): ¿qué es lo que no te gusta? Toca una opción o escríbelo con tus palabras.'
export const OPCIONES_QUE_CAMBIAR = [
  'Ritmo más rápido y cortes con más intención',
  'Otras letras y colores, más elegante',
  'Cambia los sonidos',
  'Otra edición completa, distinta a esta'
]

const LIMITE_USO =
  /l[ií]mite de uso|usage limit|limit reached|hit your (usage |session |weekly )?limit|reached your (current )?(usage |quota|limit)|quota (exceeded|reached)|out of (credits|usage)|rate.?limit(ed)?|too many requests|\b429\b|limit will reset|credit balance is too low/i

/**
 * Si un texto del agente dice que se quedó sin uso de su plan, y cuándo se renueva.
 * Entiende «resets 5pm», «try again at 3:40 PM», «will reset in 6 days, 7 hours»,
 * «in 2 hours 15 minutes» y el «…limit reached|1731234567» de Claude. Null si no es eso.
 */
export function limiteDeUso(texto: string, ahora = Date.now()): { reanudar?: number } | null {
  if (!LIMITE_USO.test(texto)) return null
  const margen = 60_000
  const epoca = /\|(\d{10})\b/.exec(texto)
  if (epoca) return { reanudar: Number(epoca[1]) * 1000 + margen }
  const enRato = /(?:reset|resets|try again|available)\D{0,25}?\bin\s+((?:\d+\s*(?:days?|d|hours?|hrs?|h|minutes?|mins?|m)\b[\s,]*(?:and\s*)?)+)/i.exec(texto)
  if (enRato) {
    let ms = 0
    for (const m of enRato[1].matchAll(/(\d+)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m)\b/gi)) {
      const n = Number(m[1])
      const u = m[2].toLowerCase()
      ms += u.startsWith('d') ? n * 86_400_000 : u.startsWith('h') ? n * 3_600_000 : n * 60_000
    }
    if (ms > 0) return { reanudar: ahora + ms + margen }
  }
  const aLas = /(?:resets?|try again|available)(?:\s+at)?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/i.exec(texto)
  if (aLas) {
    let h = Number(aLas[1])
    const min = Number(aLas[2] ?? 0)
    const ap = aLas[3]?.toLowerCase().replace(/\./g, '')
    if (ap === 'pm' && h < 12) h += 12
    if (ap === 'am' && h === 12) h = 0
    if (h <= 23 && min <= 59) {
      const d = new Date(ahora)
      d.setHours(h, min, 0, 0)
      if (d.getTime() <= ahora) d.setDate(d.getDate() + 1)
      return { reanudar: d.getTime() + margen }
    }
  }
  return {}
}

/** Lo que el agente deja en `resultado.json` al terminar. */
export interface EntregaAgente {
  archivo?: string
  receta?: string
  resumen: string
  comprobaciones: string[]
  /** Las habilidades que usó (ids). */
  habilidades: string[]
  /** Lo que aprendió con cada una, para la próxima vez. */
  lecciones: { habilidad: string; leccion: string }[]
  /** Una forma de hacer algo que descubrió y se va a repetir. */
  habilidadNueva?: { id: string; nombre: string; cuando: string; cuerpo: string }
}

export function validarEntrega(crudo: unknown): EntregaAgente {
  const r = (crudo && typeof crudo === 'object' ? crudo : {}) as Record<string, unknown>
  const lecciones = (Array.isArray(r.lecciones) ? r.lecciones : [])
    .slice(0, 8)
    .map((l) => (l && typeof l === 'object' ? (l as Record<string, unknown>) : {}))
    .map((l) => ({ habilidad: texto(l.habilidad, 60), leccion: texto(l.leccion, 400) }))
    .filter((l) => l.habilidad && l.leccion)
  const n = (r.habilidad_nueva ?? r.habilidadNueva) as Record<string, unknown> | undefined
  const nueva =
    n && typeof n === 'object' && texto(n.id, 60) && texto(n.cuando, 300) && typeof n.cuerpo === 'string' && n.cuerpo.trim()
      ? { id: texto(n.id, 60), nombre: texto(n.nombre, 80), cuando: texto(n.cuando, 300), cuerpo: n.cuerpo.trim().slice(0, 8000) }
      : undefined
  return {
    ...(texto(r.archivo, 300) ? { archivo: texto(r.archivo, 300) } : {}),
    ...(texto(r.receta, 300) ? { receta: texto(r.receta, 300) } : {}),
    resumen: texto(r.resumen, 600),
    comprobaciones: lista(r.comprobaciones, 12, 240),
    habilidades: lista(r.habilidades, 10, 60),
    lecciones,
    ...(nueva ? { habilidadNueva: nueva } : {})
  }
}

/** ¿El mensaje del usuario es un «hazlo» (aprobar el plan) y no un cambio? */
export function esAprobacion(mensaje: string): boolean {
  const t = mensaje
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return /^(si|sí|ok|okay|dale|hazlo|hazlo asi|adelante|listo|perfecto|de acuerdo|va|vale|me parece bien|asi esta bien|si hazlo|si dale|empieza|procede)( .{0,20})?$/.test(t)
}

/**
 * El paso del plan que anuncia una línea del agente («PASO 3: montar…», «Paso 3/5»). El agente
 * lo dice al empezar cada paso (se lo pide el pedido): así el chat marca los pasos hechos.
 */
export function pasoAnunciado(linea: string, total: number): number | null {
  const m = /(?:^|[^a-záéíóúñ])paso\s+(\d{1,2})(?!\d)/i.exec(linea)
  if (!m) return null
  const n = Number(m[1])
  return n >= 1 && n <= total ? n : null
}
