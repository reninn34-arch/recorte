/**
 * Google Flow: imágenes (Nano Banana) y videos (Veo) con las cuentas de Google del usuario.
 * Flow no tiene API; Obsicut maneja su página como lo haría la persona (ver `src/main/flow.ts`).
 * Aquí, lo que comparten el proceso principal y la interfaz: modelos, formatos, cómo se leen
 * el costo y el saldo, y el estado que enseña Ajustes.
 */

export type TipoFlow = 'imagen' | 'video'

/** Respaldo: los modelos de imagen que Flow tenía al escribir esto. La lista real se lee de Flow (ver `ponerModelosImagen`). */
export const MODELOS_IMAGEN = ['Nano Banana 2.1', 'Nano Banana Pro', 'Nano Banana 2 Lite']

let imagenLeidos: string[] = []

/** Guarda los modelos de imagen que se leyeron del menú de Flow (vacía = usar el respaldo). */
export function ponerModelosImagen(leidos: string[] | undefined): void {
  imagenLeidos = (leidos ?? []).filter((m) => typeof m === 'string' && m.trim()).slice(0, 20)
}

/** Los modelos de imagen de Flow: los leídos de su menú (salen y se van solos) o, si aún no se leyeron, el respaldo. */
export function modelosImagenActuales(): string[] {
  return imagenLeidos.length ? imagenLeidos : MODELOS_IMAGEN
}

/** El modelo de imagen por defecto: el de siempre si Flow lo sigue teniendo; si no, el primero de su menú. */
export function modeloImagenBase(): string {
  const l = modelosImagenActuales()
  return l.includes(MODELOS_IMAGEN[0]) ? MODELOS_IMAGEN[0] : l[0]
}

/** Hasta cuántas fotos de referencia admite Flow en una imagen (Nano Banana 3). */
export const MAX_REFERENCIAS_IMAGEN = 14

/** El modelo de imagen para editar y para lo que pide precisión: Nano Banana 3 si Flow ya lo tiene; si no, el de siempre. */
export function modeloImagenPrecision(): string {
  return modelosImagenActuales().find((m) => /banana\s*3/i.test(m)) ?? modeloImagenBase()
}

/** ¿Es Nano Banana 3 (el que da transparencia nativa)? */
export const esNanoBanana3 = (m: string): boolean => /banana\s*3/i.test(m)

/** Lo que se añade al pedido para que Nano Banana 3 entregue un PNG con fondo transparente. */
export const PARA_TRANSPARENTE =
  ' Entrega el sujeto aislado como PNG con fondo transparente (canal alfa), entero dentro del encuadre con un poco de margen, sin suelo ni sombra proyectada sobre el fondo, sin texto.'

/** Del menú de modelos de Flow, los que son de imagen (Nano Banana); un menú de video no se toma. */
export function imagenesDelMenu(items: string[]): string[] {
  const nombres = items.map((t) => t.split('\n').map((l) => l.trim()).find(Boolean) ?? '').filter(Boolean)
  return [...new Set(nombres)].filter((n) => /banana|imagen|image/i.test(n))
}
/** Imágenes con la cuenta de ChatGPT del usuario, vía Codex (ver main/imagenchatgpt.ts). */
export const MODELO_CHATGPT = 'ChatGPT Imágenes'
/** Los de Meta, con la suscripción de Muse Code del usuario (ver main/muse.ts). No son de Flow: gastan el cupo de ese plan. */
export const MODELO_MUSE_IMAGEN = 'Muse Image 2'
export const MODELO_MUSE_VIDEO = 'Muse Video 2'
export const esMuse = (modelo: string | undefined): boolean => modelo === MODELO_MUSE_IMAGEN || modelo === MODELO_MUSE_VIDEO
/** Hasta cuántas fotos de referencia se le mandan a Muse. */
export const MAX_REFERENCIAS_MUSE = 10
/** Quién hace un modelo, para decírselo al usuario. */
export const proveedorDe = (modelo: string | undefined): string => (esMuse(modelo) ? 'Muse' : 'Google Flow')

export const MODELOS_VIDEO = ['Veo 3.1 - Lite', 'Omni 1.2 Flash', 'Veo 3.1 - Fast', 'Veo 3.1 - Quality', 'Omni 1.1 Flash']

/** Los modelos que Flow anunció que retira (día en que dejan de estar, visto en Flow el 7 nov 2026). */
export const RETIRO_MODELO: Record<string, string> = {
  'Omni 1.1 Flash': '2026-12-05',
  'Veo 3.1 - Fast': '2026-12-05',
  'Veo 3.1 - Quality': '2026-12-05'
}

/** Los modelos de video que Flow todavía tiene (desde su día de retiro, ya no se ofrecen). */
export function modelosVideoVigentes(hoy: Date = new Date()): string[] {
  const dia = hoy.toISOString().slice(0, 10)
  return MODELOS_VIDEO.filter((m) => !RETIRO_MODELO[m] || dia < RETIRO_MODELO[m])
}

/** «se retira el 5 dic», si Flow anunció que lo quita. */
export function avisoRetiro(modelo: string): string | null {
  const f = RETIRO_MODELO[modelo]
  if (!f) return null
  const [, mes, dia] = f.split('-').map(Number)
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
  return `se retira el ${dia} ${meses[mes - 1]}`
}

/** El botón de cada proporción se reconoce por su icono: el texto cambia con el idioma de la cuenta. */
export const ICONO_FORMATO: Record<string, string> = {
  '9:16': 'crop_9_16',
  '16:9': 'crop_16_9',
  '1:1': 'crop_square',
  '4:3': 'crop_landscape',
  '3:4': 'crop_portrait'
}
export const FORMATOS_VIDEO = ['9:16', '16:9']

/** Lo más que gasta un video si no se dice otro tope (Lite y Fast caben; Quality, no). */
export const TOPE_POR_DEFECTO = 20
/** Cuántas cuentas generan a la vez (cada una abre su Edge sin ventana). */
export const MAX_CUENTAS = 50

/** Cómo llama Flow a sus créditos según el idioma de la cuenta («créditos», «puntos», «credits»). */
export const PALABRA_CREDITOS = /cr[eé]dit|puntos?\b|points?\b/i

/** El costo de lo elegido, del panel del compositor («La generación usará 10 créditos»). */
export function costoDe(texto: string): number | null {
  const lineas = texto.split('\n').filter((l) => /\d/.test(l) && PALABRA_CREDITOS.test(l))
  const n = lineas[lineas.length - 1]?.match(/\d+/)?.[0]
  return n === undefined ? null : Number(n)
}

/** Lo que le queda a una cuenta, del menú de su cuenta («20 créditos de Google Flow»). */
export function creditosDe(texto: string): number | null {
  const linea = texto.split('\n').find((l) => /^\s*\d[\d.,]*\s+(cr[eé]ditos?|puntos?|credits?|points?)\b/i.test(l))
  if (!linea) return null
  return Number(linea.match(/\d[\d.,]*/)![0].replace(/[.,]/g, ''))
}

/** Por qué una cuenta descansa: sin créditos (las imágenes siguen: no gastan), frenada o sin sesión. */
export type Motivo = 'creditos' | 'frenada' | 'sesion'
export const DESCANSO_MS: Record<Motivo, number> = { creditos: 3 * 3600_000, frenada: 30 * 60_000, sesion: 10 * 60_000 }

export function motivoDe(aviso: string, tipo: TipoFlow): Motivo {
  if (/demasiad|too many|m[aá]s tarde|try again later|inusual|unusual/i.test(aviso)) return 'frenada'
  if (PALABRA_CREDITOS.test(aviso) || /cuota|quota|l[ií]mite|limit|agot|insuficient|insufficient|upgrade/i.test(aviso)) return 'creditos'
  return tipo === 'video' ? 'creditos' : 'frenada'
}

export interface UsoFlow {
  videos: number
  creditos: number
}

export interface CuentaFlowEstado {
  correo: string
  /** La de la voz (Ajustes → Voz) o una agregada aquí. */
  deLaVoz: boolean
  creditos: number | null
  /** Cuándo se leyó el saldo (ms). */
  leido?: number
  descansa?: { hasta: number; motivo: Motivo }
  generando: boolean
  hoy: UsoFlow
}

export interface EstadoFlow {
  cuentas: CuentaFlowEstado[]
  uso: { hoy: UsoFlow; mes: UsoFlow }
  /** «Ayudar a mejorar Flow»; undefined = nunca se tocó (Obsicut no cambia lo que tenga la cuenta). */
  aportar?: boolean
  /** El usuario confirmó que tiene los derechos de las imágenes que manda. */
  derechos: boolean
  agregando: boolean
  leyendo: boolean
  error?: string
  /** Hay Edge en el equipo (hace falta para entrar con Google). */
  navegador: boolean
  /** Los modelos de imagen que Flow enseñó en su menú la última vez que se leyó (vacío = aún no). */
  modelosImagen?: string[]
}

export interface PedidoFlow {
  tipo: TipoFlow
  prompt: string
  formato: string
  modelo?: string
  /** Lo más que puede costar; si cuesta más, no se genera. */
  tope?: number
  /** Imágenes de referencia (rutas absolutas): solo con `derechos`. */
  referencias?: string[]
  /**
   * Un video para EDITAR (ruta absoluta, de 10 s como mucho): va como ingrediente y el modelo (Omni) lo cambia según el
   * prompt, conservando lo demás. El costo lo dice Flow cuando ya está puesto (depende de lo que dura). Solo con `derechos`.
   */
  video?: string
  /** Cuánto dura el clip (solo Muse Video 2, de 4 a 30 s; sin decirlo, 8). */
  segundos?: number
}

/** El modelo de Flow que edita videos (los demás solo los crean). */
export const MODELO_EDITAR_VIDEO = 'Omni 1.2 Flash'
/** Lo más largo que Omni edita de una vez. */
export const MAX_EDITAR_VIDEO_S = 10
/** Lo más corto que Flow acepta para editar (con menos, no dice el costo ni deja mandarlo; noviembre de 2026). */
export const MIN_EDITAR_VIDEO_S = 3
/** Lo que edita cada uno de una vez, en segundos: Omni (Flow) o Muse Video 2. */
export const limitesEditarVideo = (modelo: string | undefined): { min: number; max: number } =>
  esMuse(modelo) ? { min: 4, max: 30 } : { min: MIN_EDITAR_VIDEO_S, max: MAX_EDITAR_VIDEO_S }
/** Lo que cuesta editar con Omni a 720p, en puntos por segundo (21 puntos por 7 s, noviembre de 2026). */
export const PUNTOS_POR_SEGUNDO_OMNI = 3

export interface ResultadoFlow {
  archivo: string
  creditos: number
  correo: string
}
