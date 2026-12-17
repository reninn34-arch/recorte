import { DURACION_MINIMA, nuevoId } from './base'
import { LIMITE_PISTAS } from './limites'
import { type CapaTL, correrEsquinas, estadoCapa } from './capas'
import { type ClavesCapa, type ClaveTL, valorClave } from './claves'
import type { FuenteId } from './clips'
import { normalizarSonidos } from './crear'
import type { Timeline } from './documento'
import { borrarTramo, conClips, pistaSonidoLibre } from './editar'
import { duracionTimeline } from './leer'
import { silenciarClip, type VozTL } from './narracion'
import { textoYaEmpezado } from './rangos'
import type { TextoTL } from './textos'

/** Un efecto de sonido suelto en su segundo (su audio está en `media/`). */
export interface SonidoTL {
  id: string
  inicio: number
  duracion: number
  /** Ruta relativa dentro de la carpeta del proyecto (`media/…`). */
  archivo: string
  nombre: string
  /** 0 a 1.5; sin él, 0.6 (por debajo de la voz). */
  volumen?: number
  /** En qué pista de sonidos va (1 en adelante, para encimar efectos); sin ella, la 1. */
  pista?: number
  /** Desde qué segundo del archivo suena (al recortarle el principio); sin él, desde 0. */
  desde?: number
  /** Lo que dura el archivo entero (hasta dónde se puede alargar al recortar). */
  largo?: number
  /** Si es el sonido separado de un clip de video: su id (para volver a unirlo). */
  deClip?: string
  /** Segundos en que entra subiendo desde el silencio (0 a MAX_FUNDIDO_SONIDO); sin él, entra de golpe. */
  entra?: number
  /** Segundos en que sale bajando al silencio (0 a MAX_FUNDIDO_SONIDO); sin él, corta de golpe. */
  sale?: number
}

export const MAX_FUNDIDO_SONIDO = 5

/** Cuánto suena (0 a 1) un sonido con fundidos, `t` segundos después de empezar. Igual que el `afade` del MP4. */
export function gananciaFundido(t: number, duracion: number, entra = 0, sale = 0): number {
  let g = 1
  // Si los dos se solapan se multiplican, como los dos `afade` encadenados del MP4.
  if (entra > 0.005 && t < entra) g *= Math.max(0, t / entra)
  if (sale > 0.005 && t > duracion - sale) g *= Math.max(0, (duracion - t) / sale)
  return g
}

export const VOLUMEN_SONIDO = 0.6
/** La pista de efectos de sonido más alta que se admite (sin límite práctico). */
export const PISTAS_SONIDOS = LIMITE_PISTAS

// ===== Efectos de sonido =====

export function anadirSonido(tl: Timeline, sonido: Omit<SonidoTL, 'id'>): { timeline: Timeline; id: string } {
  const id = nuevoId('sonido')
  const pista = sonido.pista ?? pistaSonidoLibre(tl, sonido.inicio, sonido.inicio + sonido.duracion)
  const sonidos = normalizarSonidos([...(tl.sonidos ?? []), { ...sonido, pista, id }], duracionTimeline(tl))
  if (!sonidos.some((s) => s.id === id)) return { timeline: tl, id }
  return { timeline: { ...tl, sonidos }, id }
}

export function cambiarSonido(tl: Timeline, id: string, cambio: Partial<Omit<SonidoTL, 'id'>>): Timeline {
  if (!tl.sonidos?.some((s) => s.id === id)) return tl
  return { ...tl, sonidos: normalizarSonidos(tl.sonidos.map((s) => (s.id === id ? { ...s, ...cambio } : s)), duracionTimeline(tl)) }
}

/**
 * Vuelve a unir al video el sonido que se le separó: el clip vuelve a sonar y el sonido suelto se quita (como
 * «Vincular» en Premiere). Si el clip ya no existe, no hace nada.
 */
export function unirAudio(tl: Timeline, sonidoId: string): Timeline {
  const s = tl.sonidos?.find((x) => x.id === sonidoId)
  if (!s?.deClip || !tl.clips.some((c) => c.id === s.deClip)) return tl
  // Todos los pedazos de ese sonido (si se dividió), para que no suene doble.
  const resto = tl.sonidos!.filter((x) => x.deClip !== s.deClip)
  const { sonidos: _antes, ...sin } = silenciarClip(tl, s.deClip, false)
  return resto.length ? { ...sin, sonidos: resto } : sin
}

/** Divide un sonido suelto en el segundo `t` de la timeline: quedan dos que siguen sonando igual. */
export function dividirSonido(tl: Timeline, id: string, t: number): { timeline: Timeline; id?: string } {
  const s = tl.sonidos?.find((x) => x.id === id)
  if (!s) return { timeline: tl }
  const primero = t - s.inicio
  if (primero < DURACION_MINIMA || s.duracion - primero < DURACION_MINIMA) return { timeline: tl }
  // Los dos recuerdan lo que dura el archivo: el primero se puede volver a alargar hasta donde iba.
  const largo = s.largo ?? (s.desde ?? 0) + s.duracion
  // El fundido de entrada se queda en el primer pedazo y el de salida en el segundo: el corte no se nota.
  const { sale: _sale, ...sinSale } = s
  const { entra: _entra, ...sinEntra } = s
  const nuevo: SonidoTL = { ...sinEntra, id: nuevoId('sonido'), inicio: t, duracion: s.duracion - primero, desde: (s.desde ?? 0) + primero, largo }
  const sonidos = normalizarSonidos(
    tl.sonidos!.flatMap((x) => (x.id === id ? [{ ...sinSale, duracion: primero, largo }, nuevo] : [x])),
    duracionTimeline(tl)
  )
  return { timeline: { ...tl, sonidos }, id: nuevo.id }
}

export function borrarSonido(tl: Timeline, id: string): Timeline {
  if (!tl.sonidos?.some((s) => s.id === id)) return tl
  const sonidos = tl.sonidos.filter((s) => s.id !== id)
  const { sonidos: _antes, ...resto } = tl
  return sonidos.length ? { ...resto, sonidos } : resto
}

/**
 * Cambia el archivo de un clip por otro medio del proyecto (otra foto, otro video) sin mover
 * nada: conserva su lugar y su duración. `duracionNueva` es lo que dura el medio nuevo
 * (en una imagen, lo que se quiera); si es más corto que el clip, el clip se acorta.
 */
export function cambiarFuente(tl: Timeline, id: string, fuente: FuenteId, duracionNueva: number): Timeline {
  const clips = tl.clips.map((c) => {
    if (c.id !== id) return c
    const cuanto = Math.min(c.salida - c.entrada, Math.max(DURACION_MINIMA, duracionNueva))
    // Otra foto: desde 0. Otro video: desde su principio (el punto de entrada anterior no significa nada en el nuevo).
    return { ...c, fuente, entrada: 0, salida: cuanto }
  })
  return conClips(tl, clips)
}

/** El tipo de dato con que un medio de la biblioteca se arrastra a la timeline o al monitor. */
export const TIPO_ARRASTRE_MEDIO = 'application/x-recorte-medio'

// ===== Efectos de sonido incluidos (python/sonidos/<id>.wav) =====

export type TipoSonido = 'transicion' | 'interfaz' | 'impacto' | 'tension' | 'objeto' | 'ambiente'

/** Los grupos del menú «Sonido», en su orden. */
export const TIPOS_SONIDO: { id: TipoSonido; nombre: string }[] = [
  { id: 'transicion', nombre: 'Transiciones' },
  { id: 'interfaz', nombre: 'Aparece algo' },
  { id: 'impacto', nombre: 'Golpes' },
  { id: 'tension', nombre: 'Tensión' },
  { id: 'objeto', nombre: 'Objetos y acciones' },
  { id: 'ambiente', nombre: 'Ambientes (de fondo)' }
]

/** Los efectos que trae Obsicut (python/sonidos/catalogo.json, con su origen y licencia: todos CC0). */
export const SONIDOS_INCLUIDOS: { id: string; nombre: string; tipo: TipoSonido; para: string }[] = [
  { id: 'whoosh', nombre: 'Whoosh', tipo: 'transicion', para: 'un cambio rápido, algo que entra volando' },
  { id: 'swish', nombre: 'Swish', tipo: 'transicion', para: 'un movimiento corto y suave: una tarjeta que pasa, un dato que entra' },
  { id: 'reversa', nombre: 'Reversa', tipo: 'transicion', para: 'el aire que se recoge antes de un corte' },
  { id: 'glitch', nombre: 'Glitch', tipo: 'transicion', para: 'un fallo digital: tecnología, internet, algo que se corrompe o un salto brusco' },
  { id: 'laser', nombre: 'Láser', tipo: 'transicion', para: 'un disparo de ciencia ficción, tecnología, un rayo' },
  { id: 'teletransporte', nombre: 'Teletransporte', tipo: 'transicion', para: 'algo que aparece o desaparece con magia, un cambio de lugar' },
  { id: 'pop', nombre: 'Pop', tipo: 'interfaz', para: 'un logo o un ícono que aparece' },
  { id: 'pop-alto', nombre: 'Pop agudo', tipo: 'interfaz', para: 'otro ícono, o el siguiente de una serie' },
  { id: 'ding', nombre: 'Ding', tipo: 'interfaz', para: 'un dato, un acierto, un precio' },
  { id: 'caching', nombre: 'Caja registradora', tipo: 'interfaz', para: 'una oferta, un descuento, una venta' },
  { id: 'campana', nombre: 'Campana', tipo: 'interfaz', para: 'un logro, el inicio de algo, una buena noticia' },
  { id: 'interruptor', nombre: 'Interruptor', tipo: 'interfaz', para: 'encender una idea, un cambio de escena seco' },
  { id: 'exito', nombre: 'Éxito', tipo: 'interfaz', para: 'una tarea lista, un acierto, un paso que sale bien' },
  { id: 'error-tono', nombre: 'Error', tipo: 'interfaz', para: 'algo que falla, una respuesta mala, un no' },
  { id: 'notificacion', nombre: 'Notificación', tipo: 'interfaz', para: 'un aviso, un mensaje nuevo, algo que llega' },
  { id: 'nivel-superado', nombre: 'Nivel superado', tipo: 'interfaz', para: 'un logro, subir de nivel, una meta cumplida' },
  { id: 'victoria', nombre: 'Victoria', tipo: 'interfaz', para: 'ganar, un triunfo, el final feliz' },
  { id: 'destellos', nombre: 'Destellos', tipo: 'interfaz', para: 'algo brillante o mágico que aparece, un tesoro, una idea' },
  { id: 'clic-raton', nombre: 'Clic de ratón', tipo: 'interfaz', para: 'pulsar un botón, elegir algo en pantalla' },
  { id: 'teclado', nombre: 'Tecla', tipo: 'interfaz', para: 'escribir en el ordenador, un comando, trabajo de oficina' },
  { id: 'gong', nombre: 'Gong', tipo: 'impacto', para: 'una revelación solemne, un título importante' },
  { id: 'golpe', nombre: 'Golpe', tipo: 'impacto', para: 'algo que cae, un sello, un dato que pega fuerte' },
  { id: 'cristal', nombre: 'Cristal roto', tipo: 'impacto', para: 'algo que se rompe, un récord que cae' },
  { id: 'impacto', nombre: 'Impacto de cine', tipo: 'impacto', para: 'un golpe grave y largo: el título, la gran cifra, el giro de la historia' },
  { id: 'explosion', nombre: 'Explosión', tipo: 'impacto', para: 'un estallido, un fracaso, algo que revienta' },
  { id: 'boom', nombre: 'Boom grave', tipo: 'impacto', para: 'un golpe grave y seco: una cifra grande, un título que cae' },
  { id: 'tambor-grave', nombre: 'Tambor grave', tipo: 'impacto', para: 'un golpe de orquesta, una revelación épica' },
  { id: 'punetazo', nombre: 'Puñetazo', tipo: 'impacto', para: 'un golpe de pelea, algo que pega con fuerza' },
  { id: 'chapoteo', nombre: 'Chapoteo', tipo: 'impacto', para: 'algo que cae al agua, una zambullida' },
  { id: 'latido', nombre: 'Latido', tipo: 'tension', para: 'un momento de nervios, algo que está en juego' },
  { id: 'alarma', nombre: 'Alarma', tipo: 'tension', para: 'un peligro, una urgencia, algo que falla' },
  { id: 'subida', nombre: 'Subida', tipo: 'tension', para: 'la tensión que sube hasta un corte o una revelación' },
  { id: 'tension', nombre: 'Zumbido de tensión', tipo: 'tension', para: 'de fondo bajo un momento de misterio o peligro, 8 s' },
  { id: 'jadeo', nombre: 'Jadeo', tipo: 'tension', para: 'una sorpresa, algo que asusta, un momento de impacto' },
  { id: 'camara-foto', nombre: 'Cámara de fotos', tipo: 'objeto', para: 'una foto que aparece, un recuerdo, un flash' },
  { id: 'pagina', nombre: 'Página', tipo: 'objeto', para: 'un documento, un libro, pasar a otro capítulo' },
  { id: 'papel', nombre: 'Papel', tipo: 'objeto', para: 'una carta, un recorte de periódico que aparece' },
  { id: 'puerta', nombre: 'Puerta', tipo: 'objeto', para: 'alguien que se va, un final, una etapa que se cierra' },
  { id: 'monedas', nombre: 'Monedas', tipo: 'objeto', para: 'dinero, ganancias, un precio' },
  { id: 'telefono', nombre: 'Teléfono', tipo: 'objeto', para: 'una llamada, una notificación, un mensaje' },
  { id: 'maquina-escribir', nombre: 'Máquina de escribir', tipo: 'objeto', para: 'un texto que se escribe letra a letra, una fecha, un expediente' },
  { id: 'reloj', nombre: 'Tic tac', tipo: 'objeto', para: 'el tiempo que pasa, una cuenta atrás, una espera' },
  { id: 'pasos', nombre: 'Pasos', tipo: 'objeto', para: 'alguien que llega o camina' },
  { id: 'obturador', nombre: 'Obturador', tipo: 'objeto', para: 'una foto sacada al instante, un congelado de imagen' },
  { id: 'clapperboard', nombre: 'Claqueta', tipo: 'objeto', para: 'empieza la toma, el inicio de una escena o de un video' },
  { id: 'claxon', nombre: 'Claxon', tipo: 'objeto', para: 'un coche que pita, tráfico, una advertencia o una broma' },
  { id: 'rascado-disco', nombre: 'Disco rayado', tipo: 'objeto', para: 'frenazo cómico: algo inesperado, un «espera, ¿qué?»' },
  { id: 'trueno', nombre: 'Trueno', tipo: 'ambiente', para: 'una tormenta, un giro oscuro de la historia' },
  { id: 'lluvia', nombre: 'Lluvia', tipo: 'ambiente', para: 'de fondo en una escena de lluvia o tristeza' },
  { id: 'trafico', nombre: 'Tráfico', tipo: 'ambiente', para: 'de fondo en la ciudad, una calle, una autopista' },
  { id: 'obra', nombre: 'Obra en construcción', tipo: 'ambiente', para: 'de fondo cuando se construye algo, una fábrica que nace' },
  { id: 'maquinas', nombre: 'Máquinas', tipo: 'ambiente', para: 'de fondo en una fábrica, un taller, un laboratorio' },
  { id: 'multitud', nombre: 'Multitud', tipo: 'ambiente', para: 'de fondo con gente: un mercado, una protesta, un estadio' },
  { id: 'aplausos', nombre: 'Aplausos', tipo: 'ambiente', para: 'un público que aplaude, un logro, el final de una charla' },
  { id: 'ovacion', nombre: 'Ovación', tipo: 'ambiente', para: 'una multitud que vitorea, una victoria, un estadio' },
  { id: 'risa-publico', nombre: 'Risas del público', tipo: 'ambiente', para: 'un chiste, una situación cómica, un remate' },
  { id: 'abucheo', nombre: 'Abucheo', tipo: 'ambiente', para: 'un público que desaprueba, un fracaso, una mala idea' },
  { id: 'sirena', nombre: 'Sirena', tipo: 'ambiente', para: 'una emergencia, policía o ambulancia que pasa, un peligro' }
]

/**
 * Solo el tramo `desde`–`hasta` de la timeline, empezando en 0: los clips recortados y los
 * rótulos, capas, frases y sonidos que caen dentro, corridos. Sin música. Sirve para ver un cuadro.
 */
export function ventanaTimeline(tl: Timeline, desde: number, hasta: number): Timeline {
  const total = duracionTimeline(tl)
  const a = Math.max(0, Math.min(desde, total))
  const b = Math.max(a, Math.min(hasta, total))
  let corta = b < total ? borrarTramo(tl, b, total) : tl
  corta = a > 0 ? borrarTramo(corta, 0, a) : corta
  const dentro = <T extends { inicio: number; duracion: number }>(x: T): T | null => {
    const ini = Math.max(x.inicio, a)
    const fin = Math.min(x.inicio + x.duracion, b)
    return fin - ini > 0.01 ? { ...x, inicio: ini - a, duracion: fin - ini } : null
  }
  // Un audio que ya sonaba antes de la ventana sigue desde donde iba (no vuelve a empezar).
  const dentroAudio = <T extends { inicio: number; duracion: number; desde?: number }>(x: T): T | null => {
    const d = dentro(x)
    return d && x.inicio < a ? { ...d, desde: (x.desde ?? 0) + (a - x.inicio) } : d
  }
  // Los fundidos siguen a la timeline original: el de entrada se acorta si la ventana se come su principio, y el de
  // salida solo queda si el audio acaba dentro de la ventana.
  const dentroFundidos = <T extends { inicio: number; duracion: number; desde?: number; entra?: number; sale?: number }>(x: T): T | null => {
    const d = dentroAudio(x)
    if (!d) return null
    const { entra, sale, ...resto } = d
    const entraNueva = entra !== undefined && x.inicio < a ? entra - (a - x.inicio) : entra
    const acabaDentro = x.inicio + x.duracion <= b + 1e-6
    return {
      ...resto,
      ...(entraNueva !== undefined && entraNueva > 0.005 ? { entra: entraNueva } : {}),
      ...(sale !== undefined && acabaDentro ? { sale } : {})
    } as T
  }
  const capas = (tl.capas ?? []).map((c) => {
    const d = dentro(c)
    if (!d) return null
    // Si se mueve y la ventana la corta, su recorrido empieza y acaba donde va en esos segundos.
    const recorrido = c.fin && (c.inicio < a || c.inicio + c.duracion > b)
      ? (() => {
          const ini = estadoCapa(c, Math.max(0, a - c.inicio), false)
          const fin = estadoCapa(c, Math.min(c.duracion, b - c.inicio), false)
          return { x: ini.x, y: ini.y, ancho: ini.ancho, giro: ini.giro, fin: { x: fin.x, y: fin.y, ancho: fin.ancho, giro: fin.giro } }
        })()
      : {}
    // Si la capa ya venía de antes, su video sigue desde donde iba, su entrada ya pasó y sus claves se corren:
    // en el nuevo segundo 0 vale lo que valía en el corte (si no, quedaba congelada en su primera clave).
    if (c.inicio >= a) return { ...d, ...recorrido }
    const corrido = a - c.inicio
    const claves = c.claves
      ? (Object.fromEntries(
          Object.entries(c.claves).map(([p, lista]) => {
            const l = lista as ClaveTL[]
            if (!l.length) return [p, l]
            return [p, [{ f: 0, v: valorClave(l, corrido) }, ...l.filter((k) => k.f > corrido + 1e-3).map((k) => ({ f: k.f - corrido, v: k.v }))]]
          })
        ) as ClavesCapa)
      : undefined
    return { ...d, ...recorrido, desde: (c.desde ?? 0) + corrido, entrada: undefined, ...(claves ? { claves } : {}), ...(c.esquinas ? { esquinas: correrEsquinas(c.esquinas, corrido) } : {}) }
  })
  const { musica: _m, ...resto } = corta
  return {
    ...resto,
    // Un rótulo que ya venía de antes: sus palabras siguen donde iban y su entrada (letra a letra, pop…) no se repite.
    textos: tl.textos
      .map((x) => {
        const d = dentro(x)
        if (!d || x.inicio >= a) return d
        return textoYaEmpezado(d, a - x.inicio, x)
      })
      .filter((x): x is TextoTL => x !== null),
    ...(tl.voces?.length ? { voces: tl.voces.map(dentroFundidos).filter((x): x is VozTL => x !== null) } : {}),
    capas: capas.filter((x): x is CapaTL => x !== null),
    ...(tl.sonidos?.length
      ? {
          sonidos: tl.sonidos
            .map(dentroFundidos)
            .filter((x): x is SonidoTL => x !== null)
        }
      : {})
  }
}
