import type { Grafico } from '../grafico'
import { esquinasValidas, type Punto2 } from '../perspectiva'
import { LIMITE_PISTAS } from './limites'
import { DURACION_MINIMA, nuevoId, pinza } from './base'
import { normalizarClavesCapa, PARAMETROS_CLAVE_CAPA, type ClavesCapa, valorClave } from './claves'
import type { FuenteId, PuntoRecorrido } from './clips'
import { normalizarCapas } from './crear'
import type { CromaCapa } from './croma'
import type { Timeline } from './documento'
import { cambiarTexto } from './editar'
import { animacionCapa } from './escena25d'
import { duracionTimeline } from './leer'
import { CAMPOS_ESTILO_TEXTO, type TextoTL } from './textos'

/** Cómo entra una capa: con un pequeño rebote o fundiéndose; sin él, de golpe. */
export type EntradaCapa = 'pop' | 'fundido' | 'izquierda' | 'derecha' | 'arriba' | 'abajo' | 'despliegue'
export const ENTRADAS_CAPA: EntradaCapa[] = ['pop', 'fundido', 'izquierda', 'derecha', 'arriba', 'abajo', 'despliegue']
/** Cómo se va una capa al terminar: fundiéndose, encogiéndose o saliendo por un lado; sin ella, de golpe. */
export type SalidaCapa = 'fundido' | 'encoger' | 'izquierda' | 'derecha' | 'arriba' | 'abajo'
export const SALIDAS_CAPA: SalidaCapa[] = ['fundido', 'encoger', 'izquierda', 'derecha', 'arriba', 'abajo']
/** Lo más corta y lo más larga que puede ser una entrada o una salida (segundos). */
export const DURACIONES_ANIMACION = [0.1, 2] as const

/** Dónde termina una capa que se mueve: va de su sitio, tamaño y giro de inicio a estos, suavemente. */
export interface FinCapa {
  x: number
  y: number
  ancho: number
  /** Grados (positivo = a favor del reloj). */
  giro: number
}

/**
 * Algo encima del video (una pista apilada): una imagen, un logo, un ícono o una toma de apoyo
 * de la biblioteca, en su sitio y su tamaño. Va suelta, como un rótulo.
 */
export interface CapaTL {
  id: string
  /** Un medio del proyecto (imagen o video). */
  fuente: FuenteId
  /** Segundo de la timeline donde aparece. */
  inicio: number
  duracion: number
  /** El centro, en fracción del cuadro: 0 (izquierda/arriba) a 1 (derecha/abajo). */
  x: number
  y: number
  /** El ancho, en fracción del ancho del cuadro: 0.005 a 2 (1 = de borde a borde). */
  ancho: number
  entrada?: EntradaCapa
  /** Tiempo transcurrido al exportar una ventana de la entrada. */
  pasadoDespliegue?: number
  /** Cómo se va al terminar; sin ella, de golpe. */
  salida?: SalidaCapa
  /** Lo que dura la entrada y la salida (segundos); sin ellas, lo de cada tipo (pop 0,24, fundido 0,35, por un lado 0,45). */
  durEntrada?: number
  durSalida?: number
  /** Interno (no se guarda), como en los textos: lo que se le cortó al final al sacar un trozo; la salida sigue donde iba. */
  cola?: number
  /** Su orden dentro de su pista: una más alta tapa a las de su misma pista (sin él, 0; a igual orden, la que empieza después). */
  orden?: number
  /** Las esquinas redondeadas: 0 rectas a 1 (redonda del todo: un círculo o una píldora). Sobre lo que se ve (tras el recorte). */
  redondeo?: number
  /** Un borde por dentro de lo que se ve: su grosor en fracción de su ancho visible (0 a 0,2), y su color (sin él, blanco). */
  borde?: number
  colorBorde?: string
  /** Una sombra debajo, abajo a la derecha: 0 (nada) a 1 (fuerte), y su color (sin él, negro). */
  sombraCapa?: number
  colorSombraCapa?: string
  /** No se ve (ni en el monitor ni en el MP4), sin borrarla. */
  oculto?: boolean
  /** No se mueve ni se cambia en la línea de tiempo ni en el monitor (se puede elegir y desbloquear). */
  bloqueado?: boolean
  /** Si es un video: el segundo del medio desde donde se ve. */
  desde?: number
  /** Giro al empezar, en grados (positivo = a favor del reloj). */
  giro?: number
  /**
   * El punto de anclaje: el punto de la capa (en fracción de ella: 0,0 su esquina de arriba a la izquierda, 1,1 la de abajo a la
   * derecha) alrededor del cual gira y crece. Sin él, el centro. Sirve para armar un personaje con piezas (un brazo gira desde el
   * hombro). x e y siguen siendo donde va el centro de la capa sin girar. No vale con esquinas redondeadas, borde o sombra (ver anclaDe).
   */
  ancla?: { x: number; y: number }
  /** Si se mueve: dónde, de qué tamaño y con qué giro termina (si no, se queda quieta). */
  fin?: FinCapa
  /**
   * Una imagen recortada animada (respira, se balancea, ondea, flota, humo): `fuente` es su animación en
   * bucle (un WebM con transparencia) y `base` la imagen de la que sale, para cambiarla o volver a ella.
   */
  animada?: { tipo: TipoAnimar; base: FuenteId; escala?: number }
  /**
   * Un movimiento que se repite mientras está (flota, se balancea, late), dibujado en vivo como su sitio y su giro: no es
   * un video, así que la imagen sigue siendo la misma y se cambia o se quita al instante. `fuerza` de 0 a 1,5 (0,5 natural).
   */
  bucle?: { tipo: BucleCapa; fuerza?: number }
  /** Si es una pieza animada (HyperFrames): cuál y con qué datos, para cambiarlos y volver a animarla. */
  pieza?: { id: string; valores: Record<string, string | number | boolean> }
  /**
   * Un gráfico editable (una tarjeta, un rótulo con su caja, un botón): su diseño. `fuente` es su dibujo (un PNG que
   * hace Obsicut con Chromium); al cambiar el diseño se vuelve a dibujar. Ver src/shared/grafico.ts.
   */
  grafico?: Grafico
  /**
   * La persona de un clip, separada de su fondo (un WebM con transparencia del clip tal como se ve): va encima del
   * mismo clip, así lo que quede entre los dos (títulos, logos, textos «detrás») se ve detrás de la persona.
   */
  persona?: { clip: string }
  /** El clip tal como se ve pero SIN un objeto (un logo, una marca de agua): va encima del mismo clip. Dónde estaba: la caja, en fracciones. */
  borrado?: { clip: string }
  /** El clip tal como se ve pero con OTRO cielo: va encima del mismo clip. */
  cielo?: { clip: string }
  /** Un objeto del clip recortado (rotoscopia por clic) con transparencia, encima del mismo clip. `clave` = dónde estaba al empezar. */
  roto?: { clip: string; clave?: string }
  /**
   * Escena 2.5D: a qué distancia está la capa, 0 (pegada al fondo: se mueve con él) a 1 (muy cerca de la
   * cámara: se mueve y crece 2,5 veces más que el fondo). Sin ella, la capa no sigue a la cámara.
   */
  profundidad?: number
  /** Desenfoque (como lo que está fuera de foco, muy cerca o muy lejos), 0 a 1; 0 nítida. */
  desenfoque?: number
  /** Fotogramas clave: el valor de x, y, ancho, giro u opacidad en ciertos segundos desde que aparece la capa. Mandan sobre `fin`. */
  claves?: ClavesCapa
  /**
   * En qué pista va: de 1 a PISTAS_ENCIMA (99), encima del video (sin ella, la 1; las de una pista más alta tapan a las de
   * abajo; más de 99 se queda en 99); 0 y negativas (0, −1, −2… hasta −98) son pistas «Debajo»: van por detrás del video principal y se ven donde este deja
   * hueco (un clip achicado, girado o movido con Transformar), como en CapCut.
   */
  pista?: number
  /** Chroma key: quita un color (pantalla verde, elegido con el gotero) y deja transparente. Igual en el monitor y en el MP4. */
  croma?: CromaCapa
  /** Cómo se mezcla con lo de debajo (como los modos de fusión de Premiere); sin él, normal. */
  fusion?: ModoFusion
  /**
   * Sigue algo que se mueve en el video (una cara, un coche): su camino en cada segundo desde que aparece la capa (lo
   * calcula el seguidor) más la distancia a la que va la capa de ese algo. Manda sobre x, y, `fin` y sus claves de x e y.
   */
  sigue?: { puntos: PuntoRecorrido[]; dx: number; dy: number }
  /**
   * Pegada a una superficie (una pared, el suelo, un cartel), como el seguimiento planar de Mocha: dónde caen sus cuatro
   * esquinas en el cuadro en cada segundo de la capa, recto entre puntos (con uno solo, quieta en perspectiva). En
   * fracciones del cuadro, en orden de reloj desde arriba a la izquierda (ver perspectiva.ts). Manda sobre x, y, ancho,
   * giro, escala, anclaje, sus claves y lo que sigue; su opacidad, recorte, volteo, desenfoque y modo de fusión valen.
   */
  esquinas?: EsquinasCapa
  /**
   * Lo que se recorta de cada lado del medio, en fracción de su ancho (izq, der) o de su alto (arriba, abajo). La capa
   * mide y se coloca como el medio entero (`ancho`, `x`, `y` son los suyos); lo recortado no se ve.
   */
  recorte?: RecorteCapa
  /** Volteada de izquierda a derecha (espejo). */
  voltearH?: boolean
  /** Volteada de arriba abajo. */
  voltearV?: boolean
}

export interface RecorteCapa {
  izq: number
  der: number
  arriba: number
  abajo: number
}
/** Lo que queda como mínimo de una capa recortada (en cada dirección). */
export const MINIMO_RECORTE = 0.05

/** Las esquinas, el borde y la sombra de una capa, limpios (lo que está en 0 no se guarda). */
export function normalizarMarco(c: Partial<CapaTL>): Pick<CapaTL, 'redondeo' | 'borde' | 'colorBorde' | 'sombraCapa' | 'colorSombraCapa'> {
  const n = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0.004 ? Math.round(pinza(v, 0, max) * 1000) / 1000 : undefined)
  const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined)
  const redondeo = n(c.redondeo, 1)
  const borde = n(c.borde, LIMITE_BORDE_CAPA)
  const sombra = n(c.sombraCapa, 1)
  return {
    ...(redondeo ? { redondeo } : {}),
    ...(borde ? { borde, ...(hex(c.colorBorde) && hex(c.colorBorde) !== '#ffffff' ? { colorBorde: hex(c.colorBorde) } : {}) } : {}),
    ...(sombra ? { sombraCapa: sombra, ...(hex(c.colorSombraCapa) && hex(c.colorSombraCapa) !== '#000000' ? { colorSombraCapa: hex(c.colorSombraCapa) } : {}) } : {})
  }
}
/** Lo más grueso que puede ser el borde de una capa (en fracción de su ancho visible). */
export const LIMITE_BORDE_CAPA = 0.2
/** La sombra de una capa, con fuerza 1: cuánto se corre (abajo a la derecha), cuánto se difumina (sigma) y su opacidad. */
export const SOMBRA_CAPA = { corre: 0.04, difumina: 0.05, opacidad: 0.6 }

/**
 * El marco de una capa en píxeles de lo que se ve (`ancho` × `alto`, ya recortado): el radio de las esquinas, el grosor
 * del borde y la sombra. Lo mismo usan el monitor (CSS) y el MP4 (FFmpeg).
 */
export function marcoCapa(c: Pick<CapaTL, 'redondeo' | 'borde' | 'sombraCapa'>, ancho: number, alto: number): { radio: number; borde: number; corre: number; sigma: number } {
  return {
    radio: (c.redondeo ?? 0) * Math.min(ancho, alto) / 2,
    borde: (c.borde ?? 0) * ancho,
    corre: (c.sombraCapa ?? 0) * SOMBRA_CAPA.corre * ancho,
    sigma: (c.sombraCapa ?? 0) * SOMBRA_CAPA.difumina * ancho
  }
}

/** El recorte válido de una capa (cada lado 0 a 0,95, dejando al menos el 5 %); sin nada recortado, undefined. */
export function normalizarRecorte(entrada: unknown): RecorteCapa | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const e = entrada as Partial<Record<keyof RecorteCapa, unknown>>
  const v = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? pinza(x, 0, 1 - MINIMO_RECORTE) : 0)
  let izq = v(e.izq)
  let der = v(e.der)
  let arriba = v(e.arriba)
  let abajo = v(e.abajo)
  if (izq + der > 1 - MINIMO_RECORTE) der = Math.max(0, 1 - MINIMO_RECORTE - izq)
  if (arriba + abajo > 1 - MINIMO_RECORTE) abajo = Math.max(0, 1 - MINIMO_RECORTE - arriba)
  const r = (x: number) => Math.round(x * 1000) / 1000
  ;[izq, der, arriba, abajo] = [izq, der, arriba, abajo].map(r)
  return izq + der + arriba + abajo > 0.0005 ? { izq, der, arriba, abajo } : undefined
}

/** Los modos de fusión de una capa: el nombre en el monitor (CSS) y en el MP4 (blend de FFmpeg). */
export type ModoFusion = 'multiplicar' | 'pantalla' | 'superponer' | 'aclarar' | 'oscurecer' | 'diferencia' | 'sumar'
export const MODOS_FUSION: { id: ModoFusion; nombre: string; para: string; css: string; ffmpeg: string }[] = [
  { id: 'multiplicar', nombre: 'Multiplicar', para: 'oscurece: lo blanco desaparece (una textura de papel, una sombra)', css: 'multiply', ffmpeg: 'multiply' },
  { id: 'pantalla', nombre: 'Pantalla', para: 'aclara: lo negro desaparece (luz, fuego, destellos, polvo sobre negro)', css: 'screen', ffmpeg: 'screen' },
  { id: 'superponer', nombre: 'Superponer', para: 'más contraste: una textura que se funde con la imagen', css: 'overlay', ffmpeg: 'overlay' },
  { id: 'aclarar', nombre: 'Aclarar', para: 'se queda lo más claro de las dos', css: 'lighten', ffmpeg: 'lighten' },
  { id: 'oscurecer', nombre: 'Oscurecer', para: 'se queda lo más oscuro de las dos', css: 'darken', ffmpeg: 'darken' },
  { id: 'diferencia', nombre: 'Diferencia', para: 'invierte donde hay luz: un efecto llamativo', css: 'difference', ffmpeg: 'difference' },
  { id: 'sumar', nombre: 'Sumar', para: 'suma la luz: brillos muy intensos', css: 'plus-lighter', ffmpeg: 'addition' }
]

/** El punto de un camino en el segundo `t` (recto entre dos puntos; quieto antes del primero y después del último). */
export function puntoEn(puntos: PuntoRecorrido[], t: number): { x: number; y: number } {
  if (t <= puntos[0].f) return puntos[0]
  for (let i = 0; i < puntos.length - 1; i++) {
    const a = puntos[i]
    const b = puntos[i + 1]
    if (t < b.f) {
      const k = (t - a.f) / Math.max(1e-6, b.f - a.f)
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
    }
  }
  return puntos[puntos.length - 1]
}

/** Lo más que se guarda del camino que sigue una capa (unos 6 por segundo bastan: es recto entre puntos). */
export const MAX_PUNTOS_SIGUE = 240

/**
 * Pone una capa a seguir un camino del video: `recorrido` en segundos de la FUENTE del clip de debajo (el del
 * seguidor), que se pasa a segundos de la capa. La capa conserva la distancia que tenía al objeto en el cabezal.
 */
export function seguirConCapa(
  tl: Timeline,
  id: string,
  recorrido: PuntoRecorrido[],
  clip: { entrada: number; inicio: number; velocidad?: number },
  enCapa: number,
  medios: Record<string, number>
): Timeline {
  const c = tl.capas?.find((x) => x.id === id)
  if (!c || !recorrido.length) return tl
  const vel = clip.velocidad ?? 1
  // Segundo de la timeline de cada punto → segundo de la capa.
  const crudos = recorrido
    .map((p) => ({ f: clip.inicio + (p.f - clip.entrada) / vel - c.inicio, x: p.x, y: p.y }))
    .filter((p) => p.f >= -0.2 && p.f <= c.duracion + 0.2)
    .sort((a, b) => a.f - b.f)
  if (!crudos.length) return tl
  // Uno cada ~0,16 s (y siempre el primero y el último).
  const paso = Math.max(1, Math.ceil(crudos.length / MAX_PUNTOS_SIGUE), Math.round(crudos.length / Math.max(1, c.duracion * 6)))
  const puntos = crudos.filter((_, i) => i % paso === 0 || i === crudos.length - 1).map((p) => ({ f: Math.round(p.f * 1000) / 1000, x: Math.round(p.x * 10000) / 10000, y: Math.round(p.y * 10000) / 10000 }))
  const donde = estadoCapa({ ...c, sigue: undefined }, enCapa, false)
  const objeto = puntoEn(puntos, enCapa)
  return cambiarCapa(tl, id, { sigue: { puntos, dx: Math.round((donde.x - objeto.x) * 10000) / 10000, dy: Math.round((donde.y - objeto.y) * 10000) / 10000 } }, medios)
}

export function normalizarSigue(entrada: unknown): CapaTL['sigue'] | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const e = entrada as { puntos?: unknown; dx?: unknown; dy?: unknown }
  if (!Array.isArray(e.puntos)) return undefined
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  const puntos = (e.puntos as Partial<PuntoRecorrido>[])
    .filter((p) => p && ok(p.f) && ok(p.x) && ok(p.y))
    .map((p) => ({ f: p.f!, x: pinza(p.x!, -0.5, 1.5), y: pinza(p.y!, -0.5, 1.5) }))
    .sort((a, b) => a.f - b.f)
    .slice(0, MAX_PUNTOS_SIGUE)
  if (!puntos.length) return undefined
  return { puntos, dx: ok(e.dx) ? pinza(e.dx, -2, 2) : 0, dy: ok(e.dy) ? pinza(e.dy, -2, 2) : 0 }
}

/** Las cuatro esquinas de una capa pegada a una superficie en un segundo `f` de la capa (en fracciones del cuadro). */
export interface PuntoEsquinas {
  f: number
  c: Punto2[]
}
export interface EsquinasCapa {
  puntos: PuntoEsquinas[]
}

/**
 * Dónde caen las cuatro esquinas de la capa en su segundo `dt` (recto entre puntos, quietas antes del primero y después
 * del último). null si no está pegada a nada.
 */
export function esquinasEn(c: Pick<CapaTL, 'esquinas'>, dt: number): Punto2[] | null {
  const p = c.esquinas?.puntos
  if (!p?.length) return null
  if (dt <= p[0].f) return p[0].c.map((x) => [x[0], x[1]])
  for (let i = 1; i < p.length; i++) {
    if (dt <= p[i].f) {
      const a = p[i - 1]
      const b = p[i]
      const k = (dt - a.f) / Math.max(1e-6, b.f - a.f)
      return a.c.map((x, j) => [x[0] + (b.c[j][0] - x[0]) * k, x[1] + (b.c[j][1] - x[1]) * k])
    }
  }
  return p[p.length - 1].c.map((x) => [x[0], x[1]])
}

/** Las esquinas de la capa corridas `corte` segundos antes (cuando se le quita el principio): en el nuevo 0, las de ahí. */
export function correrEsquinas(e: EsquinasCapa, corte: number): EsquinasCapa {
  const enCorte = esquinasEn({ esquinas: e }, corte)!
  const despues = e.puntos.filter((p) => p.f > corte + 1e-3).map((p) => ({ f: Math.round((p.f - corte) * 1000) / 1000, c: p.c }))
  return { puntos: [{ f: 0, c: enCorte.map((x) => [Math.round(x[0] * 10000) / 10000, Math.round(x[1] * 10000) / 10000] as Punto2) }, ...despues] }
}

/**
 * Las cuatro esquinas de una capa tal como se ve ahora (con su giro), para empezar a pegarla a una superficie: `centro` y
 * `ancho` en fracciones del cuadro, `aspectoMedio` alto/ancho de lo que muestra y `aspectoCuadro` ancho/alto del video.
 */
export function esquinasIniciales(e: { x: number; y: number; ancho: number; giro?: number }, aspectoMedio: number, aspectoCuadro: number): Punto2[] {
  // En unidades del alto del cuadro, para que el giro no deforme.
  const w = e.ancho * aspectoCuadro
  const h = w * aspectoMedio
  const cx = e.x * aspectoCuadro
  const r = ((e.giro ?? 0) * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return (
    [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2]
    ] as Punto2[]
  ).map(([px, py]) => [Math.round(((cx + px * cos - py * sin) / aspectoCuadro) * 10000) / 10000, Math.round((e.y + px * sin + py * cos) * 10000) / 10000] as Punto2)
}

/**
 * Corrige a mano las esquinas de una capa pegada: `nuevas` son las cuatro que deben verse en su segundo `dt`. Quieta (un
 * solo punto), quedan esas. Si sigue una superficie, cada esquina se corre lo mismo en todo el recorrido (como una
 * zona tapada que sigue algo); para que lo vuelva a seguir desde ahí, se pide seguir de nuevo. null si no se puede dibujar.
 */
export function moverEsquinas(e: EsquinasCapa, dt: number, nuevas: Punto2[]): EsquinasCapa | null {
  if (nuevas.length !== 4) return null
  const r = (v: number) => Math.round(v * 10000) / 10000
  if (e.puntos.length === 1) {
    const c = nuevas.map(([x, y]) => [r(x), r(y)] as Punto2)
    return esquinasValidas(c, 1e-5) ? { puntos: [{ f: e.puntos[0].f, c }] } : null
  }
  const ahora = esquinasEn({ esquinas: e }, dt)!
  const d = nuevas.map((p, j) => [p[0] - ahora[j][0], p[1] - ahora[j][1]])
  return normalizarEsquinas({ puntos: e.puntos.map((p) => ({ f: p.f, c: p.c.map((x, j) => [r(x[0] + d[j][0]), r(x[1] + d[j][1])]) })) }) ?? null
}

/** Lo más que se guarda de las esquinas de una capa pegada (unas 10 por segundo bastan: van rectas entre puntos). */
export const MAX_PUNTOS_ESQUINAS = 600

/**
 * Pega una capa a una superficie que se sigue por el video: `recorrido` en segundos de la FUENTE del clip de debajo (el
 * del seguidor), que se pasa a segundos de la capa. La capa deja de seguir un punto (`sigue`): la llevan sus esquinas.
 */
export function pegarConEsquinas(
  tl: Timeline,
  id: string,
  recorrido: { f: number; c: Punto2[] }[],
  clip: { entrada: number; inicio: number; velocidad?: number },
  medios: Record<string, number>
): Timeline {
  const c = tl.capas?.find((x) => x.id === id)
  if (!c || !recorrido.length) return tl
  const vel = clip.velocidad ?? 1
  const crudos = recorrido
    .map((p) => ({ f: clip.inicio + (p.f - clip.entrada) / vel - c.inicio, c: p.c }))
    .filter((p) => p.f >= -0.2 && p.f <= c.duracion + 0.2 && esquinasValidas(p.c, 1e-5))
    .sort((a, b) => a.f - b.f)
  // Lo de antes de que empiece la capa solo sirve para saber dónde está justo al empezar (en su segundo 0).
  const antes = crudos.filter((p) => p.f < 0).pop()
  const desde = crudos.filter((p) => p.f >= 0)
  if (antes && desde.length && desde[0].f > 1e-3) {
    const b = desde[0]
    const k = -antes.f / Math.max(1e-6, b.f - antes.f)
    desde.unshift({ f: 0, c: antes.c.map((x, j) => [x[0] + (b.c[j][0] - x[0]) * k, x[1] + (b.c[j][1] - x[1]) * k] as Punto2) })
  } else if (antes && !desde.length) desde.push({ f: 0, c: antes.c })
  if (!desde.length) return tl
  const paso = Math.max(1, Math.ceil(desde.length / MAX_PUNTOS_ESQUINAS), Math.round(desde.length / Math.max(1, c.duracion * 10)))
  const puntos = desde
    .filter((_, i) => i % paso === 0 || i === desde.length - 1)
    .map((p) => ({ f: Math.round(p.f * 1000) / 1000, c: p.c.map((x) => [Math.round(x[0] * 10000) / 10000, Math.round(x[1] * 10000) / 10000] as Punto2) }))
  const esquinas = normalizarEsquinas({ puntos })
  if (!esquinas) return tl
  return cambiarCapa(tl, id, { esquinas, sigue: undefined }, medios)
}

export function normalizarEsquinas(entrada: unknown): EsquinasCapa | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const e = entrada as { puntos?: unknown }
  if (!Array.isArray(e.puntos)) return undefined
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  const puntos: PuntoEsquinas[] = []
  for (const p of e.puntos as { f?: unknown; c?: unknown }[]) {
    if (!p || !ok(p.f) || !Array.isArray(p.c) || p.c.length !== 4) continue
    const c = (p.c as unknown[]).map((x) => (Array.isArray(x) && ok(x[0]) && ok(x[1]) ? ([Math.round(pinza(x[0], -1, 2) * 10000) / 10000, Math.round(pinza(x[1], -1, 2) * 10000) / 10000] as Punto2) : null))
    if (c.some((x) => !x)) continue
    // Un cuadrilátero que se cruza o no tiene área no se puede dibujar: se descarta ese momento.
    if (!esquinasValidas(c as Punto2[], 1e-5)) continue
    puntos.push({ f: Math.round(Math.max(0, p.f) * 1000) / 1000, c: c as Punto2[] })
  }
  puntos.sort((a, b) => a.f - b.f)
  const unicos = puntos.filter((p, i) => i === 0 || p.f - puntos[i - 1].f > 1e-3).slice(0, MAX_PUNTOS_ESQUINAS)
  return unicos.length ? { puntos: unicos } : undefined
}

/** La timeline sin las capas y los textos ocultos (lo que se ve y se exporta). */
export function sinOcultos(tl: Timeline): Timeline {
  if (!tl.textos.some((x) => x.oculto) && !tl.capas?.some((x) => x.oculto)) return tl
  const capas = (tl.capas ?? []).filter((x) => !x.oculto)
  const { capas: _c, ...resto } = tl
  return { ...resto, textos: tl.textos.filter((x) => !x.oculto), ...(capas.length ? { capas } : {}) }
}

/** La pista de «Encima» más alta que se admite (sin límite práctico). */
export const PISTAS_ENCIMA = LIMITE_PISTAS
export const pistaDeCapa = (c: Pick<CapaTL, 'pista'>): number => c.pista ?? 1
/** Si la capa va por detrás del video principal (pista 0 o negativa). */
export const esDebajo = (c: Pick<CapaTL, 'pista'>): boolean => pistaDeCapa(c) <= 0
/** Las capas en el orden en que se pintan: primero las de la pista 1 y encima las de las pistas más altas. */
export function capasEnOrden<T extends Pick<CapaTL, 'pista' | 'orden'>>(capas: T[]): T[] {
  return capas
    .map((c, i) => ({ c, i }))
    .sort((a, b) => pistaDeCapa(a.c) - pistaDeCapa(b.c) || (a.c.orden ?? 0) - (b.c.orden ?? 0) || a.i - b.i)
    .map((x) => x.c)
}

/**
 * Trae una capa al frente o la envía atrás dentro de su pista (como en Premiere o Canva): «frente» la pone encima de
 * todas las de su pista, «atras» debajo, y «subir»/«bajar» la pasan por encima (o por debajo) de la siguiente que se
 * cruza con ella en el tiempo.
 */
export function ordenarCapa(tl: Timeline, id: string, como: 'frente' | 'atras' | 'subir' | 'bajar', medios: Record<string, number>): Timeline {
  const c = tl.capas?.find((x) => x.id === id)
  if (!c) return tl
  const cruzan = (x: CapaTL) => x.id !== id && pistaDeCapa(x) === pistaDeCapa(c) && x.inicio < c.inicio + c.duracion && c.inicio < x.inicio + x.duracion
  const pila = capasEnOrden((tl.capas ?? []).filter((x) => x.id === id || cruzan(x)))
  const k = pila.findIndex((x) => x.id === id)
  const destino = como === 'frente' ? pila.length - 1 : como === 'atras' ? 0 : como === 'subir' ? Math.min(pila.length - 1, k + 1) : Math.max(0, k - 1)
  if (destino === k) return tl
  // La pila con la capa en su sitio nuevo, y cada una con su orden (0, 1, 2…).
  const nueva = pila.filter((x) => x.id !== id)
  nueva.splice(destino, 0, c)
  const ordenes = new Map(nueva.map((x, i) => [x.id, i]))
  return { ...tl, capas: normalizarCapas(tl.capas!.map((x) => (ordenes.has(x.id) ? { ...x, orden: ordenes.get(x.id)! } : x)), duracionTimeline(tl), medios) }
}

/** Lo que se copia del estilo de una capa (no su sitio ni su tiempo): tamaño, giro, recorte, volteo, mezcla y animación. */
export const CAMPOS_ESTILO_CAPA = ['ancho', 'giro', 'recorte', 'voltearH', 'voltearV', 'fusion', 'desenfoque', 'entrada', 'salida', 'durEntrada', 'durSalida', 'redondeo', 'borde', 'colorBorde', 'sombraCapa', 'colorSombraCapa', 'croma'] as const
export type EstiloCapa = Partial<Pick<CapaTL, (typeof CAMPOS_ESTILO_CAPA)[number]>>
export function estiloDeCapa(c: CapaTL): EstiloCapa {
  return Object.fromEntries(CAMPOS_ESTILO_CAPA.map((k) => [k, c[k]])) as EstiloCapa
}

const ATRIBUTOS_PLANTILLA = [...CAMPOS_ESTILO_CAPA, 'x', 'y', 'fin', 'bucle', 'ancla', 'claves'] as const
export type PlantillaCapa = Pick<CapaTL, (typeof ATRIBUTOS_PLANTILLA)[number] | 'duracion'>

/** Una plantilla no lleva identificadores, medios, sonido ni referencias a otras pistas. */
export function plantillaDeCapa(c: CapaTL): PlantillaCapa {
  return { ...estiloDeCapa(c), ancho: c.ancho, x: c.x, y: c.y, duracion: c.duracion,
    fin: c.fin, bucle: c.bucle, ancla: c.ancla, claves: c.claves }
}

export function aplicarPlantillaCapa(tl: Timeline, id: string, plantilla: PlantillaCapa, medios: Record<string, number>): Timeline {
  const capa = tl.capas?.find(c => c.id === id)
  if (!capa || capa.bloqueado || tl.pistas?.[esDebajo(capa) ? 'debajo' : 'encima']?.bloqueada ||
      capa.persona || capa.roto || capa.sigue || capa.esquinas) return tl
  if (!plantilla || !Number.isFinite(plantilla.duracion) || plantilla.duracion <= 0 ||
      ![plantilla.x, plantilla.y, plantilla.ancho].every(Number.isFinite)) return tl
  const cambio = Object.fromEntries(ATRIBUTOS_PLANTILLA.map(k => [k, plantilla[k]])) as Partial<CapaTL>
  const claves = normalizarClavesCapa(plantilla.claves, plantilla.duracion)
  if (claves) {
    for (const canal of PARAMETROS_CLAVE_CAPA) {
      for (const punto of claves[canal] ?? []) punto.f *= capa.duracion / plantilla.duracion
    }
  }
  const [actualizada] = normalizarCapas([{ ...capa, ...cambio, claves }], duracionTimeline(tl), medios)
  if (!actualizada) return tl
  return { ...tl, capas: tl.capas?.map(c => c === capa ? actualizada : c) }
}
/** Le pone a una capa el estilo de otra (lo que la otra no tiene, se le quita: queda igual). */
export function pegarEstiloCapa(tl: Timeline, id: string, estilo: EstiloCapa, medios: Record<string, number>): Timeline {
  return cambiarCapa(tl, id, { ...Object.fromEntries(CAMPOS_ESTILO_CAPA.map((k) => [k, undefined])), ...estilo }, medios)
}
/** Le pone a un texto el estilo de otro (su letra, colores, caja, contorno, animación…), sin tocar lo que dice ni dónde está. */
export function pegarEstiloTexto(tl: Timeline, id: string, estilo: Partial<TextoTL>): Timeline {
  const vacio = Object.fromEntries(CAMPOS_ESTILO_TEXTO.filter((k) => k !== 'giro' && k !== 'alineacion').map((k) => [k, undefined]))
  const { giro: _g, alineacion: _a, ...resto } = estilo
  return cambiarTexto(tl, id, { ...vacio, ...resto })
}

/** Duplica una capa: la copia va justo después (si cabe) o a la vez, encima de ella. */
export function duplicarCapa(tl: Timeline, id: string, medios: Record<string, number>): { timeline: Timeline; id: string } {
  const c = tl.capas?.find((x) => x.id === id)
  if (!c) return { timeline: tl, id }
  const total = duracionTimeline(tl)
  const despues = c.inicio + c.duracion
  const nuevoIdCapa = nuevoId('capa')
  const { id: _id, persona: _p, borrado: _b, cielo: _c, roto: _r, ...resto } = c
  const copia: CapaTL = despues + DURACION_MINIMA <= total ? { ...resto, id: nuevoIdCapa, inicio: despues, duracion: Math.min(c.duracion, total - despues) } : { ...resto, id: nuevoIdCapa, orden: (c.orden ?? 0) + 1 }
  const capas = normalizarCapas([...(tl.capas ?? []), copia], total, medios)
  return capas.some((x) => x.id === nuevoIdCapa) ? { timeline: { ...tl, capas }, id: nuevoIdCapa } : { timeline: tl, id }
}

/** Duplica un texto: la copia va justo después (si cabe) o a la vez, un poco más abajo. */
export function duplicarTexto(tl: Timeline, id: string): { timeline: Timeline; id: string } {
  const t = tl.textos.find((x) => x.id === id)
  if (!t) return { timeline: tl, id }
  const total = duracionTimeline(tl)
  const despues = t.inicio + t.duracion
  const nuevoIdTexto = nuevoId('texto')
  const { id: _id, subtitulo: _s, ...resto } = t
  const cabe = despues + DURACION_MINIMA <= total
  const copia: TextoTL = cabe
    ? { ...resto, id: nuevoIdTexto, inicio: despues, duracion: Math.min(t.duracion, total - despues) }
    : { ...resto, id: nuevoIdTexto, x: typeof t.x === 'number' ? t.x : 0.5, y: Math.min(0.95, (typeof t.y === 'number' ? t.y : t.posicion === 'arriba' ? 0.12 : t.posicion === 'centro' ? 0.5 : 0.86) + 0.08) }
  return { timeline: { ...tl, textos: [...tl.textos, copia] }, id: nuevoIdTexto }
}

export type TipoAnimar =
  | 'respirar'
  | 'balanceo'
  | 'ondear'
  | 'flotar'
  | 'humo'
  | 'hablar'
  | 'asentir'
  | 'ladear'
  | 'peso'
  | 'saludar'
  | 'senalar'
  | 'explicar'
  | 'caminar'
  | 'correr'
  | 'saltar'
  | 'agacharse'
  | 'sentarse'
  | 'patear'
  | 'bailar'
/**
 * Cómo se puede animar una imagen recortada sin gastar créditos: deformándola (respira, ondea…) o, si es una
 * persona, como marioneta por huesos (`marioneta`: mueve la cabeza, los brazos, el peso del cuerpo).
 */
export const ANIMAR_CAPA: { id: TipoAnimar; nombre: string; para: string; marioneta?: boolean }[] = [
  { id: 'respirar', nombre: 'Respira', para: 'una persona quieta que respira' },
  { id: 'balanceo', nombre: 'Se balancea', para: 'una persona de pie que se mece' },
  { id: 'ondear', nombre: 'Ondea', para: 'una bandera o una tela al viento' },
  { id: 'flotar', nombre: 'Flota', para: 'algo que sube y baja despacio' },
  { id: 'humo', nombre: 'Humo', para: 'humo, nubes o fuego que se agitan' },
  { id: 'hablar', nombre: 'Marioneta: habla', para: 'una persona que cuenta algo: mueve la cabeza y las manos', marioneta: true },
  { id: 'asentir', nombre: 'Marioneta: asiente', para: 'una persona que dice que sí con la cabeza', marioneta: true },
  { id: 'ladear', nombre: 'Marioneta: ladea la cabeza', para: 'una persona que duda o escucha', marioneta: true },
  { id: 'peso', nombre: 'Marioneta: cambia el peso', para: 'una persona de pie que pasa el peso de un pie al otro', marioneta: true },
  { id: 'saludar', nombre: 'Marioneta: saluda', para: 'una persona que saluda con la mano (brazos separados del cuerpo)', marioneta: true },
  { id: 'senalar', nombre: 'Marioneta: señala', para: 'una persona que señala a un lado (brazos separados del cuerpo)', marioneta: true },
  { id: 'explicar', nombre: 'Marioneta: explica', para: 'una persona que abre los brazos al explicar (brazos separados)', marioneta: true },
  // Las del muñeco por piezas (rígidas, con bisagras): mueven también las piernas; los pies siguen en el suelo.
  { id: 'caminar', nombre: 'Muñeco: camina', para: 'un personaje de cuerpo entero que camina (de perfil se ve mejor)', marioneta: true },
  { id: 'correr', nombre: 'Muñeco: corre', para: 'un personaje de cuerpo entero que corre (de perfil se ve mejor)', marioneta: true },
  { id: 'saltar', nombre: 'Muñeco: salta', para: 'un personaje que se agacha y salta con los brazos arriba', marioneta: true },
  { id: 'agacharse', nombre: 'Muñeco: se agacha', para: 'un personaje que se agacha a mirar o a recoger algo', marioneta: true },
  { id: 'sentarse', nombre: 'Muñeco: se sienta', para: 'un personaje que se sienta (pon la silla o el banco en el decorado)', marioneta: true },
  { id: 'patear', nombre: 'Muñeco: patea', para: 'un personaje que da una patada (a un balón, a una puerta)', marioneta: true },
  { id: 'bailar', nombre: 'Muñeco: baila', para: 'un personaje que baila y celebra', marioneta: true }
]
/** Los movimientos en bucle de una capa (bucleCapaEn): flota, se mece desde su punto de anclaje o late. */
export type BucleCapa = 'flotar' | 'balanceo' | 'latido'
export const BUCLES_CAPA: { id: BucleCapa; nombre: string; para: string; periodo: number }[] = [
  { id: 'flotar', nombre: 'Flota', para: 'algo que sube y baja despacio (un emoji, un globo, un logo)', periodo: 3 },
  { id: 'balanceo', nombre: 'Se balancea', para: 'algo que se mece de lado a lado (un emoji, una persona de pie)', periodo: 2 },
  { id: 'latido', nombre: 'Late', para: 'algo que crece y vuelve, como un corazón o un botón que llama', periodo: 1 }
]
/**
 * Con fuerza 1: cuánto sube y baja al flotar (en alto del cuadro por cada unidad de ancho de la capa), cuántos grados se
 * mece y cuánto crece al latir. Lo mismo usan el monitor, el motor y el MP4 (expresionesCapa).
 */
export const AMPLITUD_BUCLE: Record<BucleCapa, number> = { flotar: 0.08, balanceo: 8, latido: 0.12 }
export const FUERZA_BUCLE = 0.5

/** El bucle limpio: uno de la lista, con su fuerza entre 0 y 1,5 (la de siempre no se guarda). */
export function normalizarBucleCapa(b: unknown): CapaTL['bucle'] | undefined {
  if (!b || typeof b !== 'object') return undefined
  const x = b as Record<string, unknown>
  if (!BUCLES_CAPA.some((d) => d.id === x.tipo)) return undefined
  const fuerza = typeof x.fuerza === 'number' && Number.isFinite(x.fuerza) ? Math.round(pinza(x.fuerza, 0, 1.5) * 100) / 100 : FUERZA_BUCLE
  return { tipo: x.tipo as BucleCapa, ...(Math.abs(fuerza - FUERZA_BUCLE) > 0.001 ? { fuerza } : {}) }
}

/** Cómo está el bucle de una capa `dt` segundos después de aparecer: cuánto sube (en alto del cuadro), cuánto gira y cuánto crece. */
export function bucleCapaEn(c: Pick<CapaTL, 'bucle' | 'ancho'>, dt: number): { dy: number; giro: number; escala: number } {
  const b = c.bucle
  const d = b && BUCLES_CAPA.find((x) => x.id === b.tipo)
  if (!b || !d) return { dy: 0, giro: 0, escala: 1 }
  const a = AMPLITUD_BUCLE[b.tipo] * (b.fuerza ?? FUERZA_BUCLE)
  const w = (2 * Math.PI * dt) / d.periodo
  if (b.tipo === 'flotar') return { dy: -a * c.ancho * Math.sin(w), giro: 0, escala: 1 }
  if (b.tipo === 'balanceo') return { dy: 0, giro: a * Math.sin(w), escala: 1 }
  return { dy: 0, giro: 0, escala: 1 + (a * (1 - Math.cos(w))) / 2 }
}

/** La animación deja un margen del 8 % por lado: la capa animada mide esto más para que la imagen se vea igual. */
export const MARGEN_ANIMAR = 1.16
/** Cuánto más ancha que su imagen es una capa animada (la marioneta deja sitio a los brazos según el gesto). */
export function escalaAnimada(c: Pick<CapaTL, 'animada'>): number {
  return c.animada?.escala ?? MARGEN_ANIMAR
}

// ===== Lo que va encima del video (capas) =====

/** Las capas de encima del video visibles en el segundo `t`, de abajo a arriba. */
export function capasEn(tl: Timeline, t: number): CapaTL[] {
  return capasEnOrden((tl.capas ?? []).filter((c) => !esDebajo(c) && t >= c.inicio && t < c.inicio + c.duracion))
}

/** Las capas «Debajo» (por detrás del video principal) visibles en el segundo `t`, de abajo a arriba. */
export function capasDebajoEn(tl: Timeline, t: number): CapaTL[] {
  return capasEnOrden((tl.capas ?? []).filter((c) => esDebajo(c) && t >= c.inicio && t < c.inicio + c.duracion))
}

/** Si hay alguna capa «Debajo» (sin mirar el segundo). */
export const hayCapasDebajo = (tl: Pick<Timeline, 'capas'>): boolean => (tl.capas ?? []).some(esDebajo)

/** Pone un medio encima del video. `medios`: lo que dura cada uno (para validar). */
export function anadirCapa(tl: Timeline, capa: Omit<CapaTL, 'id'>, medios: Record<string, number>): { timeline: Timeline; id: string } {
  const id = nuevoId('capa')
  const capas = normalizarCapas([...(tl.capas ?? []), { ...capa, id }], duracionTimeline(tl), medios)
  if (!capas.some((c) => c.id === id)) return { timeline: tl, id }
  return { timeline: { ...tl, capas }, id }
}

/**
 * Una capa nueva con lo de siempre: una imagen 3 s y al 25 % del ancho, un video hasta 5 s y al
 * 40 %, con «pop», en el segundo `t` y donde se suelte (`x`, `y`; por defecto, al centro).
 */
export function capaNueva(
  tl: Timeline,
  fuente: string,
  tipo: 'video' | 'imagen',
  t: number,
  medios: Record<string, number>,
  x = 0.5,
  y = 0.5
): { timeline: Timeline; id: string } {
  const total = duracionTimeline(tl)
  const inicio = Math.max(0, Math.min(t, total - DURACION_MINIMA))
  const largo = tipo === 'imagen' ? 3 : Math.min(Math.max(DURACION_MINIMA, medios[fuente] ?? 3), 5)
  return anadirCapa(
    tl,
    { fuente, inicio, duracion: Math.min(largo, Math.max(DURACION_MINIMA, total - inicio)), x, y, ancho: tipo === 'imagen' ? 0.25 : 0.4, entrada: 'pop' },
    medios
  )
}

/** El punto de anclaje limpio: dentro de la capa (0 a 1); el centro no se guarda. */
export function normalizarAncla(a: unknown): { x: number; y: number } | undefined {
  if (!a || typeof a !== 'object') return undefined
  const { x, y } = a as { x?: unknown; y?: unknown }
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return undefined
  const p = { x: Math.round(pinza(x, 0, 1) * 1000) / 1000, y: Math.round(pinza(y, 0, 1) * 1000) / 1000 }
  return Math.abs(p.x - 0.5) < 0.0005 && Math.abs(p.y - 0.5) < 0.0005 ? undefined : p
}

/**
 * El punto de anclaje que vale: el de la capa, salvo que lleve esquinas redondeadas, borde o sombra (esas se dibujan en un marco
 * aparte y el MP4 no sabría dónde queda el punto). El monitor y el MP4 usan esta misma función.
 */
export function anclaDe(c: Pick<CapaTL, 'ancla' | 'redondeo' | 'borde' | 'sombraCapa'>): { x: number; y: number } | undefined {
  return c.ancla && !c.redondeo && !c.borde && !c.sombraCapa ? c.ancla : undefined
}

export function cambiarCapa(tl: Timeline, id: string, cambio: Partial<Omit<CapaTL, 'id'>>, medios: Record<string, number>): Timeline {
  if (!tl.capas?.some((c) => c.id === id)) return tl
  const capas = normalizarCapas(
    tl.capas.map((c) => {
      if (c.id !== id) return c
      const nueva = { ...c, ...cambio }
      // `entrada: undefined` en el cambio la quita (entra de golpe); `fin: undefined`, el movimiento.
      if ('entrada' in cambio && !cambio.entrada) delete nueva.entrada
      if ('salida' in cambio && !cambio.salida) delete nueva.salida
      if ('fin' in cambio && !cambio.fin) delete nueva.fin
      if ('animada' in cambio && !cambio.animada) delete nueva.animada
      if ('bucle' in cambio && !cambio.bucle) delete nueva.bucle
      if ('profundidad' in cambio && cambio.profundidad == null) delete nueva.profundidad
      if ('claves' in cambio && !cambio.claves) delete nueva.claves
      if ('ancla' in cambio && !cambio.ancla) delete nueva.ancla
      if ('fusion' in cambio && !cambio.fusion) delete nueva.fusion
      if ('sigue' in cambio && !cambio.sigue) delete nueva.sigue
      if ('esquinas' in cambio && !cambio.esquinas) delete nueva.esquinas
      return nueva
    }),
    duracionTimeline(tl),
    medios
  )
  return { ...tl, capas }
}

export function borrarCapa(tl: Timeline, id: string): Timeline {
  if (!tl.capas?.some((c) => c.id === id)) return tl
  const capas = tl.capas.filter((c) => c.id !== id)
  const { capas: _antes, ...resto } = tl
  return capas.length ? { ...resto, capas } : resto
}

/** Lo que tarda en llegar una capa que entra desde un lado. */
export const ENTRADA_LADO_S = 0.45
const suave = (p: number) => 3 * p * p - 2 * p * p * p
const frena = (p: number) => 1 - (1 - p) ** 3

/** Dónde arranca una capa que entra desde un lado (fuera del cuadro). */
export function origenLado(c: Pick<CapaTL, 'entrada' | 'ancho'>): { x?: number; y?: number } {
  return fueraPor(c.entrada, c.ancho)
}
/** Adónde se va una capa que sale por un lado (fuera del cuadro). */
export function destinoLado(c: Pick<CapaTL, 'salida' | 'ancho'>): { x?: number; y?: number } {
  return fueraPor(c.salida, c.ancho)
}
function fueraPor(lado: string | undefined, ancho: number): { x?: number; y?: number } {
  if (lado === 'izquierda') return { x: -ancho / 2 - 0.02 }
  if (lado === 'derecha') return { x: 1 + ancho / 2 + 0.02 }
  if (lado === 'arriba') return { y: -0.35 }
  if (lado === 'abajo') return { y: 1.35 }
  return {}
}

/** Lo que dura la entrada de una capa: la suya o la de su tipo. */
export function durEntradaCapa(c: Pick<CapaTL, 'entrada' | 'durEntrada'>): number {
  if (!c.entrada) return 0
  return c.durEntrada ?? (c.entrada === 'despliegue' ? 0.94 : c.entrada === 'pop' ? 0.24 : c.entrada === 'fundido' ? 0.35 : ENTRADA_LADO_S)
}
/** Lo que dura la salida de una capa: la suya o la de su tipo. */
export function durSalidaCapa(c: Pick<CapaTL, 'salida' | 'durSalida'>): number {
  if (!c.salida) return 0
  return c.durSalida ?? (c.salida === 'encoger' ? 0.24 : c.salida === 'fundido' ? 0.35 : ENTRADA_LADO_S)
}
/** Cuándo termina de verdad una capa o un texto (segundos desde que aparece): con lo que se le cortó al final. */
export const finReal = (x: { duracion: number; cola?: number }): number => x.duracion + (x.cola ?? 0)

/**
 * Dónde está una capa `dt` segundos después de aparecer: su recorrido (de su sitio a `fin`, suave) y
 * su entrada (pop, fundido o desde un lado). `conEntrada: false` la deja sin la entrada (para editarla).
 */
export function estadoCapa(c: CapaTL, dt: number, conEntrada = true): { x: number; y: number; ancho: number; giro: number; escala: number; opacidad: number; desenfoque: number } {
  const p = c.fin ? suave(pinza(dt / Math.max(DURACION_MINIMA, c.duracion), 0, 1)) : 0
  const f = c.fin
  const k = c.claves
  // Si sigue algo del video, su sitio es el de ese algo (más la distancia que tenía).
  const s = c.sigue ? puntoEn(c.sigue.puntos, dt) : null
  let x = s ? s.x + c.sigue!.dx : k?.x ? valorClave(k.x, dt) : f ? c.x + (f.x - c.x) * p : c.x
  let y = s ? s.y + c.sigue!.dy : k?.y ? valorClave(k.y, dt) : f ? c.y + (f.y - c.y) * p : c.y
  const ancho = k?.ancho ? valorClave(k.ancho, dt) : f ? c.ancho + (f.ancho - c.ancho) * p : c.ancho
  const giro = k?.giro ? valorClave(k.giro, dt) : f ? (c.giro ?? 0) + (f.giro - (c.giro ?? 0)) * p : (c.giro ?? 0)
  // La opacidad de sus claves (se suma a la de la entrada).
  const vista = k?.opacidad ? valorClave(k.opacidad, dt) : 1
  // Su desenfoque propio (el de la profundidad de campo se suma aparte: desenfoqueCapaEn).
  const desenfoque = k?.desenfoque ? valorClave(k.desenfoque, dt) : (c.desenfoque ?? 0)
  if (!conEntrada) return { x, y, ancho, giro, escala: 1, opacidad: vista, desenfoque }
  const lado = origenLado(c)
  if (lado.x !== undefined || lado.y !== undefined) {
    const k = frena(pinza(dt / durEntradaCapa(c), 0, 1))
    if (lado.x !== undefined) x = lado.x + (x - lado.x) * k
    if (lado.y !== undefined) y = lado.y + (y - lado.y) * k
  }
  // Sale por un lado: arranca despacio y se va acelerando (al revés que la entrada).
  const destino = destinoLado(c)
  if (destino.x !== undefined || destino.y !== undefined) {
    const p = 1 - pinza((finReal(c) - dt) / durSalidaCapa(c), 0, 1)
    const k = p * p * p
    if (destino.x !== undefined) x = x + (destino.x - x) * k
    if (destino.y !== undefined) y = y + (destino.y - y) * k
  }
  const { escala, opacidad } = animacionCapa(c, dt)
  // Su movimiento en bucle (flota, se balancea, late), encima de todo lo demás.
  const bu = bucleCapaEn(c, dt)
  return { x, y: y + bu.dy, ancho, giro: giro + bu.giro, escala: escala * bu.escala, opacidad: opacidad * vista, desenfoque }
}
