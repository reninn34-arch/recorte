import { DURACION_MINIMA, pinza } from './base'
import type { ClavesClip, ClaveTL } from './claves'
import type { CurvasTL, LutClip } from './color'
import type { FiltrosTL, Timeline } from './documento'

/** Fuente del clip. Hoy, `principal` es el video del proyecto; mañana, la biblioteca. */
export type FuenteId = string
export const FUENTE_PRINCIPAL: FuenteId = 'principal'

export interface ClipTL {
  id: string
  fuente: FuenteId
  /** Segundo del material fuente donde empieza el clip. */
  entrada: number
  /** Segundo del material fuente donde acaba el clip. */
  salida: number
  /** Zoom y color del clip; sin él, el clip se ve tal cual. */
  ajustes?: AjustesClip
  /** Sin su sonido: un tramo que solo aporta imagen (la voz y la música van en sus pistas). */
  mudo?: boolean
  /**
   * Llenar el cuadro: la imagen se agranda hasta cubrirlo entero y se recorta lo que sobra (sin franjas negras). Sin
   * él, cabe entera. El zoom y su centro van sobre el cuadro ya lleno.
   */
  llenar?: boolean
  /** El sonido del clip: su volumen, que entre y salga fundiéndose, y quitarle el ruido de fondo. */
  sonido?: SonidoClip
  /** A qué velocidad va (0.25 a 4; sin ella, normal). En la timeline dura su tramo de la fuente entre la velocidad. */
  velocidad?: number
  /** Fotogramas clave: el valor de un ajuste en ciertos segundos de la FUENTE; entre ellos cambia suave. */
  claves?: ClavesClip
  /** Entra fundiéndose sobre el clip anterior, en estos segundos (0.1 a 1.5). */
  fundido?: number
  /** Cómo entra en esos segundos: barrido, zoom, desenfoque, destello, círculo (sin él, fundido). */
  transicion?: TransicionClip
  /** Fotogramas clave del volumen de su sonido (f: segundo de la fuente; v: 0 a 1.5), como en Premiere. */
  clavesVolumen?: ClaveTL[]
  /** Zonas tapadas del clip (una cara, una placa, un dato): difuminadas o en negro, en el monitor y en el MP4. */
  zonas?: ZonaTL[]
  /**
   * Rampa de velocidad (el «Reasignación de tiempo» de Premiere): la velocidad en cada segundo de la fuente
   * (f), de 0.1 a 4, suave entre claves. Manda sobre `velocidad`; el sonido del clip se calla.
   */
  rampa?: ClaveTL[]
  /** Si es un anidado (varios clips hechos uno, como una secuencia anidada de Premiere): los clips de dentro. */
  anidado?: ClipTL[]
  /** Curvas de color dibujadas a mano (la de luz y una por canal), después del color tipo Lumetri. */
  curvas?: CurvasTL
  /** Un LUT 3D (.cube) que el usuario cargó (un look de cine, el de su cámara): antes del resto del color. */
  lut?: LutClip
  /**
   * Los filtros de película propios del clip (grano, polvo, trama, viñeta, parpadeo): en su tramo mandan sobre los de
   * todo el video. Vacío ({}) = este clip sin filtros aunque el video los tenga; sin él, los de todo el video.
   */
  filtros?: FiltrosTL
}

export const MAX_FUNDIDO = 1.5

/** El sonido de un clip de video. Los valores neutros (volumen 1, sin fundidos, sin limpiar) no se guardan. */
export interface SonidoClip {
  /** 0 (callado) a 1.5 (más fuerte); 1 como viene. */
  volumen?: number
  /** Segundos en que el sonido entra subiendo desde el silencio (0 a 5). */
  entra?: number
  /** Segundos en que sale bajando al silencio (0 a 5). */
  sale?: number
  /** Quitar el ruido de fondo (el zumbido, el aire, el siseo): 0 (nada) a 1 (fuerte). Se oye en el MP4. */
  limpio?: number
  /** Mejorar la voz (como «Diálogo» de Premiere): quita graves que retumban, la empareja y la aclara. 0 a 1. */
  realce?: number
  /** Ecualizador: graves (120 Hz), medios (1 kHz) y agudos (8 kHz), en dB (−12 a +12). */
  graves?: number
  medios?: number
  agudos?: number
  /** Compresor: empareja lo fuerte y lo suave (0 nada, 1 mucho). */
  comprimir?: number
}
export const LIMITES_SONIDO_CLIP = {
  volumen: [0, 1.5, 1],
  entra: [0, 5, 0],
  sale: [0, 5, 0],
  limpio: [0, 1, 0],
  realce: [0, 1, 0],
  graves: [-12, 12, 0],
  medios: [-12, 12, 0],
  agudos: [-12, 12, 0],
  comprimir: [0, 1, 0]
} as const satisfies Record<keyof SonidoClip, readonly [number, number, number]>

/** Cómo entra un clip sobre el anterior (con `fundido` = lo que dura). Sin tipo, un fundido cruzado. */
export type TransicionClip =
  | 'fundido'
  | 'a-negro'
  | 'destello'
  | 'gris'
  | 'desenfoque'
  | 'barrido-izquierda'
  | 'barrido-derecha'
  | 'barrido-arriba'
  | 'barrido-abajo'
  | 'tapar-izquierda'
  | 'tapar-derecha'
  | 'tapar-arriba'
  | 'tapar-abajo'
  | 'destapar-izquierda'
  | 'destapar-derecha'
  | 'destapar-arriba'
  | 'destapar-abajo'
  | 'cortina-izquierda'
  | 'cortina-derecha'
  | 'cortina-arriba'
  | 'cortina-abajo'
  | 'suave-izquierda'
  | 'suave-derecha'
  | 'suave-arriba'
  | 'suave-abajo'
  | 'reloj'
  | 'circulo'
  | 'circulo-cierra'
  | 'abrir-vertical'
  | 'cerrar-vertical'
  | 'abrir-horizontal'
  | 'cerrar-horizontal'
  | 'iris-negro'
  | 'cuadro-negro'
  | 'zoom'
  | 'aplastar-vertical'
  | 'aplastar-horizontal'
  | 'nube'
  | 'mosaico-azul'
  | 'giro-derecha'
  | 'giro-izquierda'
  | 'onda'
  | 'borroso-izquierda'
  | 'borroso-derecha'
  | 'borroso-arriba'
  | 'borroso-abajo'

/** Las familias de transiciones (las carpetas del panel, como las de Premiere). */
export type GrupoTransicion = 'Disolver' | 'Deslizar' | 'Barrer' | 'Formas' | 'Movimiento' | 'Deformar'
export const GRUPOS_TRANSICION: GrupoTransicion[] = ['Disolver', 'Deslizar', 'Barrer', 'Formas', 'Movimiento', 'Deformar']

/**
 * Las transiciones, con su nombre, su familia y la de FFmpeg (`xfade`) que la hace en el MP4. El monitor reproduce
 * la misma fórmula de cada una (ver transiciones.ts), así que se ven igual en los dos. Las de `xfade: 'custom'` son
 * propias: una cuenta de transiciones.ts que hacen igual FFmpeg (su expresión) y el motor (su sombreador). Todas
 * duran lo que diga el fundido del clip (se arrastra su borde); las que van hacia un lado tienen una por dirección.
 */
export const TRANSICIONES: { id: TransicionClip; nombre: string; grupo: GrupoTransicion; xfade: string; para: string }[] = [
  { id: 'fundido', nombre: 'Fundido', grupo: 'Disolver', xfade: 'fade', para: 'el paso suave de siempre' },
  { id: 'a-negro', nombre: 'Pasar por negro', grupo: 'Disolver', xfade: 'fadeblack', para: 'cerrar un tema y abrir otro' },
  { id: 'destello', nombre: 'Pasar por blanco', grupo: 'Disolver', xfade: 'fadewhite', para: 'un flash, un recuerdo' },
  { id: 'gris', nombre: 'Por blanco y negro', grupo: 'Disolver', xfade: 'fadegrays', para: 'pierde el color y entra el siguiente' },
  { id: 'desenfoque', nombre: 'Desenfoque', grupo: 'Disolver', xfade: 'hblur', para: 'un salto de tiempo suave' },
  { id: 'nube', nombre: 'Nube', grupo: 'Disolver', xfade: 'custom', para: 'entra a manchas suaves, como humo o un recuerdo (tarda más en exportar)' },
  { id: 'mosaico-azul', nombre: 'Mosaico azul', grupo: 'Disolver', xfade: 'custom', para: 'abre desde el centro con un anillo de cuadros azules escalonados' },
  { id: 'barrido-izquierda', nombre: 'Empujar ←', grupo: 'Deslizar', xfade: 'slideleft', para: 'el siguiente empuja al anterior' },
  { id: 'barrido-derecha', nombre: 'Empujar →', grupo: 'Deslizar', xfade: 'slideright', para: 'el siguiente empuja al anterior' },
  { id: 'barrido-arriba', nombre: 'Empujar ↑', grupo: 'Deslizar', xfade: 'slideup', para: 'el siguiente empuja al anterior' },
  { id: 'barrido-abajo', nombre: 'Empujar ↓', grupo: 'Deslizar', xfade: 'slidedown', para: 'el siguiente empuja al anterior' },
  { id: 'borroso-izquierda', nombre: 'Empujar rápido ←', grupo: 'Deslizar', xfade: 'custom', para: 'empuja con estela de movimiento, como un paneo rápido' },
  { id: 'borroso-derecha', nombre: 'Empujar rápido →', grupo: 'Deslizar', xfade: 'custom', para: 'empuja con estela de movimiento, como un paneo rápido' },
  { id: 'borroso-arriba', nombre: 'Empujar rápido ↑', grupo: 'Deslizar', xfade: 'custom', para: 'empuja con estela de movimiento, como un paneo rápido' },
  { id: 'borroso-abajo', nombre: 'Empujar rápido ↓', grupo: 'Deslizar', xfade: 'custom', para: 'empuja con estela de movimiento, como un paneo rápido' },
  { id: 'tapar-izquierda', nombre: 'Tapar ←', grupo: 'Deslizar', xfade: 'coverleft', para: 'el siguiente entra por encima' },
  { id: 'tapar-derecha', nombre: 'Tapar →', grupo: 'Deslizar', xfade: 'coverright', para: 'el siguiente entra por encima' },
  { id: 'tapar-arriba', nombre: 'Tapar ↑', grupo: 'Deslizar', xfade: 'coverup', para: 'el siguiente entra por encima' },
  { id: 'tapar-abajo', nombre: 'Tapar ↓', grupo: 'Deslizar', xfade: 'coverdown', para: 'el siguiente entra por encima' },
  { id: 'destapar-izquierda', nombre: 'Destapar ←', grupo: 'Deslizar', xfade: 'revealleft', para: 'el anterior se va y deja ver el siguiente' },
  { id: 'destapar-derecha', nombre: 'Destapar →', grupo: 'Deslizar', xfade: 'revealright', para: 'el anterior se va y deja ver el siguiente' },
  { id: 'destapar-arriba', nombre: 'Destapar ↑', grupo: 'Deslizar', xfade: 'revealup', para: 'el anterior se va y deja ver el siguiente' },
  { id: 'destapar-abajo', nombre: 'Destapar ↓', grupo: 'Deslizar', xfade: 'revealdown', para: 'el anterior se va y deja ver el siguiente' },
  { id: 'cortina-izquierda', nombre: 'Cortina ←', grupo: 'Barrer', xfade: 'wipeleft', para: 'un borde recto que barre el cuadro' },
  { id: 'cortina-derecha', nombre: 'Cortina →', grupo: 'Barrer', xfade: 'wiperight', para: 'un borde recto que barre el cuadro' },
  { id: 'cortina-arriba', nombre: 'Cortina ↑', grupo: 'Barrer', xfade: 'wipeup', para: 'un borde recto que barre el cuadro' },
  { id: 'cortina-abajo', nombre: 'Cortina ↓', grupo: 'Barrer', xfade: 'wipedown', para: 'un borde recto que barre el cuadro' },
  { id: 'suave-izquierda', nombre: 'Barrido suave ←', grupo: 'Barrer', xfade: 'smoothleft', para: 'un borde difuminado que barre' },
  { id: 'suave-derecha', nombre: 'Barrido suave →', grupo: 'Barrer', xfade: 'smoothright', para: 'un borde difuminado que barre' },
  { id: 'suave-arriba', nombre: 'Barrido suave ↑', grupo: 'Barrer', xfade: 'smoothup', para: 'un borde difuminado que barre' },
  { id: 'suave-abajo', nombre: 'Barrido suave ↓', grupo: 'Barrer', xfade: 'smoothdown', para: 'un borde difuminado que barre' },
  { id: 'reloj', nombre: 'Reloj', grupo: 'Barrer', xfade: 'radial', para: 'gira como una aguja' },
  { id: 'circulo', nombre: 'Círculo que abre', grupo: 'Formas', xfade: 'circleopen', para: 'el siguiente sale del centro' },
  { id: 'circulo-cierra', nombre: 'Círculo que cierra', grupo: 'Formas', xfade: 'circleclose', para: 'el anterior se cierra hacia el centro' },
  { id: 'abrir-vertical', nombre: 'Puertas que abren', grupo: 'Formas', xfade: 'vertopen', para: 'se abre desde el centro hacia los lados' },
  { id: 'cerrar-vertical', nombre: 'Puertas que cierran', grupo: 'Formas', xfade: 'vertclose', para: 'se cierra desde los lados' },
  { id: 'abrir-horizontal', nombre: 'Persiana que abre', grupo: 'Formas', xfade: 'horzopen', para: 'se abre desde el centro hacia arriba y abajo' },
  { id: 'cerrar-horizontal', nombre: 'Persiana que cierra', grupo: 'Formas', xfade: 'horzclose', para: 'se cierra desde arriba y abajo' },
  { id: 'iris-negro', nombre: 'Iris por negro', grupo: 'Formas', xfade: 'circlecrop', para: 'de cine mudo: se cierra en un círculo y abre el siguiente' },
  { id: 'cuadro-negro', nombre: 'Cuadro por negro', grupo: 'Formas', xfade: 'rectcrop', para: 'se cierra en un rectángulo y abre el siguiente' },
  { id: 'zoom', nombre: 'Zoom', grupo: 'Movimiento', xfade: 'zoomin', para: 'se mete en el centro y aparece el siguiente' },
  { id: 'aplastar-vertical', nombre: 'Aplastar ↕', grupo: 'Movimiento', xfade: 'squeezeh', para: 'el anterior se aplasta hacia la línea del centro' },
  { id: 'aplastar-horizontal', nombre: 'Aplastar ↔', grupo: 'Movimiento', xfade: 'squeezev', para: 'el anterior se aplasta hacia el centro' },
  { id: 'giro-derecha', nombre: 'Giro ↻', grupo: 'Movimiento', xfade: 'custom', para: 'da una vuelta encogiéndose y sale el siguiente, como en los videos de redes' },
  { id: 'giro-izquierda', nombre: 'Giro ↺', grupo: 'Movimiento', xfade: 'custom', para: 'da una vuelta encogiéndose y sale el siguiente, como en los videos de redes' },
  { id: 'onda', nombre: 'Onda', grupo: 'Deformar', xfade: 'custom', para: 'ondula como agua o un sueño y pasa a la siguiente (tarda más en exportar)' }
]

/** Lo que se le puede cambiar a la imagen de un clip. Los valores neutros no cambian nada. */
export interface AjustesClip {
  /** 1 (sin zoom) a 2 (el doble), centrado. */
  zoom?: number
  /** -0.3 (más oscuro) a 0.3 (más claro); 0 neutro. */
  brillo?: number
  /** 0.5 (plano) a 1.8 (duro); 1 neutro. */
  contraste?: number
  /** 0 (blanco y negro) a 2 (muy vivo); 1 neutro. */
  saturacion?: number
  /** El punto de la imagen que queda al centro al acercar: 0 (izquierda) a 1 (derecha); 0.5 neutro. */
  cx?: number
  /** Lo mismo en vertical: 0 (arriba) a 1 (abajo); 0.5 neutro. */
  cy?: number
  /**
   * Acercamiento lento durante el clip (Ken Burns, o un dolly de cámara): cuánto crece al final, 0 a 0.3; 0 quieto.
   * Negativo, se aleja (hasta -0.3): necesita zoom para tener de dónde alejarse.
   */
  acercar?: number
  /**
   * Paneo: cuánto se desplaza el centro del encuadre al acabar el clip, -0.5 (izquierda) a 0.5 (derecha);
   * 0 quieto. Solo se nota con zoom (hace falta imagen de sobra para moverse).
   */
  panx?: number
  /** Lo mismo en vertical: -0.5 (sube) a 0.5 (baja). */
  pany?: number
  /** Cámara en mano: un vaivén suave e irregular, 0 a 1; 0 trípode. Lo cercano (capas con profundidad) se mueve más. */
  temblor?: number
  /**
   * Profundidad de campo, 0 a 1 (0 todo nítido): lo que está lejos del `foco` se desenfoca, más cuanto más lejos.
   * El fondo (el clip) está a profundidad 0; las capas, a la suya.
   */
  campo?: number
  /** La distancia enfocada, 0 (el fondo) a 1 (lo más cercano). */
  foco?: number
  /** Efecto: desenfoque de todo el clip, 0 a 1. */
  desenfoque?: number
  /** Efecto: sepia (foto antigua), 0 a 1. */
  sepia?: number
  /** Efecto: giro del tono de los colores, -180 a 180 grados. */
  tono?: number
  /** Efecto: negativo (1 = colores invertidos). */
  invertir?: number
  /** Efecto: separación RGB, 0 a 1: el rojo se corre a la izquierda y el azul a la derecha (aberración, look de glitch). */
  rgb?: number
  /** Efecto: resplandor, 0 a 1: las luces del clip brillan hacia afuera (glow). */
  resplandor?: number
  // ----- Color (como el panel Lumetri de Premiere): curvas que salen iguales en el monitor y en el MP4 -----
  /** Exposición en pasos de diafragma, -2 a 2; 0 neutro. */
  exposicion?: number
  /** Altas luces, -1 (recuperar) a 1 (más luz); 0 neutro. */
  altas?: number
  /** Sombras, -1 (más oscuras) a 1 (abrirlas); 0 neutro. */
  sombras?: number
  /** Blancos (el punto más claro), -1 a 1; 0 neutro. */
  blancos?: number
  /** Negros (el punto más oscuro), -1 (más profundos) a 1 (levantados); 0 neutro. */
  negros?: number
  /** Temperatura, -1 (frío, azul) a 1 (cálido, ámbar); 0 neutro. */
  temperatura?: number
  /** Tinte, -1 (verde) a 1 (magenta); 0 neutro. */
  tinte?: number
  // ----- Transformar y recortar (como «Movimiento» y «Recortar» de Premiere) -----
  /** Escala por debajo del 100 %, 0.1 a 1 (para agrandar está `zoom`); 1 neutro. Alrededor queda negro. */
  escala?: number
  /** Posición: cuánto se corre la imagen, en fracción del cuadro, -1 a 1; 0 centrada. */
  posx?: number
  posy?: number
  /** Rotación, -180 a 180 grados; 0 derecha. */
  giro?: number
  /** Recortar los bordes, en fracción del cuadro, 0 a 0.45 (lo recortado queda negro). */
  recorteIzq?: number
  recorteDer?: number
  recorteArr?: number
  recorteAba?: number
  // ----- Color por zonas (como el «secundario» de DaVinci o el HSL de Lumetri): cambia solo un color -----
  /** El color que se elige, como tono (0 rojo, 30 naranja/piel, 60 amarillo, 120 verde, 180 cian, 220 azul, 300 magenta). */
  zonaMatiz?: number
  /** Cuánto tono a cada lado del elegido entra de lleno (grados). */
  zonaAncho?: number
  /** Cuánto se suaviza el borde de la zona (0 seco, 1 muy suave). */
  zonaSuave?: number
  /** Gira el tono de la zona (grados). */
  zonaGiro?: number
  /** Más o menos color en la zona (−1 gris, +1 el doble). */
  zonaSat?: number
  /** Más clara u oscura la zona. */
  zonaLuz?: number
}

export const LIMITES_AJUSTES = {
  zoom: [1, 2, 1],
  brillo: [-0.3, 0.3, 0],
  contraste: [0.5, 1.8, 1],
  saturacion: [0, 2, 1],
  cx: [0, 1, 0.5],
  cy: [0, 1, 0.5],
  acercar: [-0.3, 0.3, 0],
  panx: [-0.5, 0.5, 0],
  pany: [-0.5, 0.5, 0],
  temblor: [0, 1, 0],
  campo: [0, 1, 0],
  foco: [0, 1, 0.5],
  desenfoque: [0, 1, 0],
  sepia: [0, 1, 0],
  tono: [-180, 180, 0],
  invertir: [0, 1, 0],
  rgb: [0, 1, 0],
  resplandor: [0, 1, 0],
  exposicion: [-2, 2, 0],
  altas: [-1, 1, 0],
  sombras: [-1, 1, 0],
  blancos: [-1, 1, 0],
  negros: [-1, 1, 0],
  temperatura: [-1, 1, 0],
  tinte: [-1, 1, 0],
  escala: [0.1, 1, 1],
  posx: [-1, 1, 0],
  posy: [-1, 1, 0],
  giro: [-180, 180, 0],
  recorteIzq: [0, 0.45, 0],
  recorteDer: [0, 0.45, 0],
  recorteArr: [0, 0.45, 0],
  recorteAba: [0, 0.45, 0],
  zonaMatiz: [0, 360, 0],
  zonaAncho: [5, 90, 30],
  zonaSuave: [0, 1, 0.5],
  zonaGiro: [-180, 180, 0],
  zonaSat: [-1, 1, 0],
  zonaLuz: [-1, 1, 0]
} as const satisfies Record<keyof AjustesClip, readonly [number, number, number]>

/** Una zona tapada de un clip: un rectángulo del cuadro (en fracciones, con su centro en x, y). */
export interface ZonaTL {
  x: number
  y: number
  ancho: number
  alto: number
  /** desenfoque (difumina), negro (tapa del todo) o borrar (rellena con lo de alrededor, como si no estuviera: no se tapa en el MP4, se hace con «Borrar lo marcado»). */
  modo: 'desenfoque' | 'negro' | 'borrar' | 'recortar'
  /** Cuánto se difumina, 0.02 (apenas) a 1. */
  fuerza: number
  /** Borde suave, 0 a 1: la zona pasa a ser un óvalo que se funde con lo de alrededor (sin él, un rectángulo de borde recto). */
  suave?: number
  /** Si sigue algo que se mueve: su centro en cada segundo de la fuente (lo calcula el seguidor). */
  recorrido?: PuntoRecorrido[]
}
export interface PuntoRecorrido {
  f: number
  x: number
  y: number
}
export const MAX_ZONAS = 3

/** El centro de una zona en el segundo `f` de la fuente: el de su recorrido (interpolado) o el fijo. */
export function zonaEn(z: ZonaTL, f: number): ZonaTL {
  const r = z.recorrido
  if (!r?.length) return z
  if (f <= r[0].f) return { ...z, x: r[0].x, y: r[0].y }
  const ultimo = r[r.length - 1]
  if (f >= ultimo.f) return { ...z, x: ultimo.x, y: ultimo.y }
  let lo = 0
  let hi = r.length - 1
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (r[m].f <= f) lo = m
    else hi = m
  }
  const k = (f - r[lo].f) / Math.max(1e-6, r[hi].f - r[lo].f)
  return { ...z, x: r[lo].x + (r[hi].x - r[lo].x) * k, y: r[lo].y + (r[hi].y - r[lo].y) * k }
}

export function normalizarZonas(entrada: unknown): ZonaTL[] | undefined {
  if (!Array.isArray(entrada)) return undefined
  const zonas: ZonaTL[] = []
  for (const z of entrada) {
    if (!z || typeof z !== 'object') continue
    const n = (v: unknown, min: number, max: number, def: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(pinza(v, min, max) * 1000) / 1000 : def)
    const zona = z as Partial<ZonaTL>
    zonas.push({
      x: n(zona.x, 0, 1, 0.5),
      y: n(zona.y, 0, 1, 0.5),
      ancho: n(zona.ancho, 0.02, 1, 0.3),
      alto: n(zona.alto, 0.02, 1, 0.3),
      modo: zona.modo === 'negro' ? 'negro' : zona.modo === 'borrar' ? 'borrar' : zona.modo === 'recortar' ? 'recortar' : 'desenfoque',
      fuerza: n(zona.fuerza, 0.02, 1, 0.6),
      ...(n(zona.suave, 0, 1, 0) > 0 ? { suave: n(zona.suave, 0, 1, 0) } : {}),
      ...(Array.isArray(zona.recorrido) && zona.recorrido.length
        ? {
            recorrido: zona.recorrido
              .filter((p) => p && [p.f, p.x, p.y].every((v) => typeof v === 'number' && Number.isFinite(v)))
              .map((p) => ({ f: Math.round(Math.max(0, p.f) * 1000) / 1000, x: Math.round(pinza(p.x, 0, 1) * 10000) / 10000, y: Math.round(pinza(p.y, 0, 1) * 10000) / 10000 }))
              .sort((a, b) => a.f - b.f)
              .slice(0, 6000)
          }
        : {})
    })
  }
  return zonas.length ? zonas.slice(0, MAX_ZONAS) : undefined
}

/** Cambia las zonas tapadas de un clip (sin ninguna, se quitan). */
export function cambiarZonas(tl: Timeline, id: string, zonas: ZonaTL[]): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== id) return c
      const { zonas: _z, ...resto } = c
      const z = normalizarZonas(zonas)
      return z ? { ...resto, zonas: z } : resto
    })
  }
}

/** Cuánto tapa un óvalo de borde suave (0 a 1) en el píxel x, y de su rectángulo de w×h. Igual que OVALO en motor/pintor.ts. */
export function pesoOvalo(x: number, y: number, w: number, h: number, suave: number): number {
  const d = Math.hypot((x + 0.5 - w / 2) / (w / 2), (y + 0.5 - h / 2) / (h / 2))
  const k = pinza((d - (1 - suave)) / suave, 0, 1)
  return 1 - k * k * (3 - 2 * k)
}

/** El rectángulo de una zona en píxeles de un cuadro de `ancho`×`alto` (pares y dentro del cuadro). */
export function zonaEnPixeles(z: ZonaTL, ancho: number, alto: number): { x: number; y: number; w: number; h: number } {
  const w = Math.max(2, Math.min(ancho, Math.round((z.ancho * ancho) / 2) * 2))
  const h = Math.max(2, Math.min(alto, Math.round((z.alto * alto) / 2) * 2))
  const x = Math.max(0, Math.min(ancho - w, Math.round(z.x * ancho - w / 2)))
  const y = Math.max(0, Math.min(alto - h, Math.round(z.y * alto - h / 2)))
  return { x, y, w, h }
}

/**
 * El clip pasa a usar otra fuente que es un trozo de la suya (la toma estabilizada empieza en `desde` de la original):
 * se conservan su duración, sus ajustes y sus fotogramas clave, corridos a la fuente nueva.
 */
export function cambiarATramo(tl: Timeline, id: string, fuente: FuenteId, desde: number): Timeline {
  const corre = (lista: ClaveTL[] | undefined) => lista?.map((x) => ({ ...x, f: Math.max(0, x.f - desde) }))
  const correZonas = (zonas: ZonaTL[] | undefined) =>
    zonas?.map((z) => (z.recorrido ? { ...z, recorrido: z.recorrido.map((p) => ({ ...p, f: Math.max(0, p.f - desde) })) } : z))
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== id) return c
      const claves = c.claves
        ? (Object.fromEntries(Object.entries(c.claves).map(([k, v]) => [k, corre(v as ClaveTL[])])) as ClavesClip)
        : undefined
      return {
        ...c,
        fuente,
        entrada: Math.max(0, c.entrada - desde),
        salida: Math.max(DURACION_MINIMA, c.salida - desde),
        ...(claves ? { claves } : {}),
        ...(c.rampa ? { rampa: corre(c.rampa) } : {}),
        ...(c.clavesVolumen ? { clavesVolumen: corre(c.clavesVolumen) } : {}),
        ...(c.zonas ? { zonas: correZonas(c.zonas) } : {})
      }
    })
  }
}
