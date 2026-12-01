import { type CapaTL, durEntradaCapa, durSalidaCapa, type FinCapa, finReal } from './capas'
import { valorClave } from './claves'
import type { AjustesClip } from './clips'
import type { Timeline } from './documento'
import { camaraEn, desenfoqueDeCampo } from './efectos'
import { ajustesDe, tramos, ubicar } from './leer'

// ===== Escena 2.5D =====

/** Cuánto más que el fondo se mueve una capa muy cercana (profundidad 1): 1 + PARALAJE veces. */
export const PARALAJE = 1.5
/** El desenfoque más fuerte (1), en fracción del ancho del cuadro (es la desviación del desenfoque gaussiano). */
export const DESENFOQUE_MAX = 0.012

/**
 * El clip sobre el que está una capa con profundidad (el que hay bajo ella cuando aparece): su cámara
 * es la de la escena. La capa sigue a ese clip aunque dure más que él (se queda en su último encuadre).
 */
export interface TramoCamara {
  inicio: number
  largo: number
  ajustes: Required<AjustesClip>
}

/**
 * La cámara que sigue una capa con profundidad: la del clip que hay debajo al aparecer y, mientras dura, la de
 * los demás clips de la MISMA imagen o video (otro encuadre de la misma escena: el fondo cambia de toma y las
 * capas con él, calzadas). Con otra imagen debajo, se queda en el último encuadre de su escena.
 */
export function referenciaParalaje(tl: Timeline, c: CapaTL): (TramoCamara & { tramos: TramoCamara[] }) | null {
  if (c.profundidad == null) return null
  const base = ubicar(tl, c.inicio + 1e-3)
  if (!base) return null
  const fin = c.inicio + c.duracion
  const mismos = tramos(tl)
    .filter((x) => x.clip.fuente === base.clip.fuente && x.fin > c.inicio && x.inicio < fin)
    .map((x) => ({ inicio: x.inicio, largo: Math.max(0.01, x.fin - x.inicio), ajustes: ajustesDe(x.clip) }))
  return { inicio: base.inicio, largo: Math.max(0.01, base.fin - base.inicio), ajustes: ajustesDe(base.clip), tramos: mismos }
}

/** El tramo de la escena cuya cámara manda en el segundo `t` (el que está en pantalla o el último que pasó). */
export function tramoEscena(ref: TramoCamara & { tramos?: TramoCamara[] }, t: number): TramoCamara {
  const lista = ref.tramos?.length ? ref.tramos : [ref]
  let elegido = lista[0]
  for (const x of lista) if (x.inicio <= t + 1e-6) elegido = x
  return elegido
}

/**
 * Dónde se ve una capa con profundidad en el segundo `t`: el fondo pasa de su encuadre al aparecer la
 * capa al de ahora (escala A y desplazamiento B), y la capa hace lo mismo multiplicado por su cercanía.
 * Un punto u del cuadro se ve en z·u_img − (z−1)·cx (el zoom hacia cx, como el crop y el CSS).
 */
export function aplicarParalaje(
  ref: TramoCamara & { tramos?: TramoCamara[] },
  profundidad: number,
  inicioCapa: number,
  t: number,
  e: { x: number; y: number; ancho: number }
): { x: number; y: number; ancho: number } {
  const r = camaraEn(ref.ajustes, (inicioCapa - ref.inicio) / ref.largo, inicioCapa - ref.inicio)
  const ahora = tramoEscena(ref, t)
  // Al empezar la toma de ahora (o al aparecer la capa, en la primera): en un corte a otro encuadre de la misma
  // escena, la capa se recoloca calzada con el fondo (sin multiplicar el salto) y luego se mueve con paralaje.
  const desde = Math.max(inicioCapa, ahora.inicio)
  const s = desde <= inicioCapa + 1e-6 ? r : camaraEn(ahora.ajustes, (desde - ahora.inicio) / ahora.largo, desde - ahora.inicio)
  const k = camaraEn(ahora.ajustes, (t - ahora.inicio) / ahora.largo, Math.min(ahora.largo, Math.max(0, t - ahora.inicio)))
  const m = 1 + PARALAJE * Math.min(1, Math.max(0, profundidad))
  const mover = (a: typeof r, b: typeof r, f: number, p: { x: number; y: number; ancho: number }) => {
    const A = b.z / a.z
    const bx = A * (a.z - 1) * a.cx - (b.z - 1) * b.cx
    const by = A * (a.z - 1) * a.cy - (b.z - 1) * b.cy
    return { x: p.x + f * (A * p.x + bx - p.x), y: p.y + f * (A * p.y + by - p.y), ancho: p.ancho * Math.pow(A, f) }
  }
  return mover(s, k, m, s === r ? e : mover(r, s, 1, e))
}

/**
 * El desenfoque con que se ve una capa: el suyo más el de la profundidad de campo del clip de debajo (si la
 * capa tiene profundidad).
 */
export function desenfoqueCapa(tl: Timeline, c: CapaTL): number {
  const ref = referenciaParalaje(tl, c)
  return Math.min(1, (c.desenfoque ?? 0) + (ref ? desenfoqueDeCampo(ref.ajustes, c.profundidad ?? 0) : 0))
}

/** Lo mismo en el segundo `dt` desde que aparece la capa: con fotogramas clave, su desenfoque cambia. */
export function desenfoqueCapaEn(tl: Timeline, c: CapaTL, dt: number): number {
  if (!c.claves?.desenfoque) return desenfoqueCapa(tl, c)
  const ref = referenciaParalaje(tl, c)
  return Math.min(1, valorClave(c.claves.desenfoque, dt) + (ref ? desenfoqueDeCampo(ref.ajustes, c.profundidad ?? 0) : 0))
}

/**
 * Tomas de cámara listas para un clip (con sus capas con profundidad, se ven en 3D): cambian zoom, acercamiento
 * y paneo. Lo demás del clip (color, temblor, foco) se queda.
 */
export const TOMAS_CAMARA: { id: string; nombre: string; para: string; ajustes: AjustesClip }[] = [
  { id: 'dolly-in', nombre: 'Acercarse (dolly in)', para: 'la cámara avanza hacia la escena: lo cercano crece más', ajustes: { zoom: 1.1, acercar: 0.18, panx: 0, pany: 0, cx: 0.5, cy: 0.5 } },
  { id: 'dolly-out', nombre: 'Alejarse (dolly out)', para: 'la cámara retrocede y revela', ajustes: { zoom: 1.35, acercar: -0.22, panx: 0, pany: 0, cx: 0.5, cy: 0.5 } },
  { id: 'travelling-derecha', nombre: 'Travelling →', para: 'la cámara se desliza a la derecha: lo cercano pasa más rápido', ajustes: { zoom: 1.25, acercar: 0.03, panx: 0.35, pany: 0, cx: 0.3, cy: 0.5 } },
  { id: 'travelling-izquierda', nombre: 'Travelling ←', para: 'la cámara se desliza a la izquierda', ajustes: { zoom: 1.25, acercar: 0.03, panx: -0.35, pany: 0, cx: 0.7, cy: 0.5 } },
  { id: 'grua-arriba', nombre: 'Grúa ↑', para: 'la cámara sube (de los pies al cielo)', ajustes: { zoom: 1.25, acercar: 0.02, panx: 0, pany: -0.4, cx: 0.5, cy: 0.75 } },
  { id: 'grua-abajo', nombre: 'Grúa ↓', para: 'la cámara baja hacia el protagonista', ajustes: { zoom: 1.25, acercar: 0.04, panx: 0, pany: 0.4, cx: 0.5, cy: 0.25 } },
  { id: 'empuje', nombre: 'Empuje a un detalle', para: 'avanza hacia un punto y lo encuadra', ajustes: { zoom: 1.05, acercar: 0.3, panx: 0.12, pany: -0.1, cx: 0.45, cy: 0.5 } }
]

/** Movimientos de una capa listos para usar (desde su sitio actual). */
export const MOVIMIENTOS_CAPA: { id: string; nombre: string; para: string; fin: (c: CapaTL) => FinCapa }[] = [
  { id: 'deriva', nombre: 'Deriva lenta', para: 'paralaje: se desliza un poco, como si la cámara se moviera', fin: (c) => ({ x: c.x + 0.05, y: c.y, ancho: c.ancho * 1.06, giro: c.giro ?? 0 }) },
  { id: 'acercar', nombre: 'Se acerca', para: 'crece despacio hacia la cámara', fin: (c) => ({ x: c.x, y: c.y, ancho: Math.min(1.5, c.ancho * 1.35), giro: c.giro ?? 0 }) },
  { id: 'cruzar', nombre: 'Cruza volando', para: 'atraviesa la pantalla de izquierda a derecha (un avión, un pájaro)', fin: (c) => ({ x: 1 + c.ancho / 2 + 0.05, y: c.y - 0.08, ancho: c.ancho, giro: c.giro ?? 0 }) },
  { id: 'subir', nombre: 'Sube', para: 'sube despacio (humo, un cohete)', fin: (c) => ({ x: c.x, y: c.y - 0.12, ancho: c.ancho, giro: c.giro ?? 0 }) },
  { id: 'girar', nombre: 'Gira', para: 'gira un poco mientras está', fin: (c) => ({ x: c.x, y: c.y, ancho: c.ancho, giro: (c.giro ?? 0) + 12 }) }
]

/** Cuánto ha crecido una capa en su entrada (0 a 1) y su opacidad, `dt` segundos después de aparecer. */
export function animacionCapa(c: CapaTL, dt: number): { escala: number; opacidad: number } {
  let escala = 1
  let opacidad = 1
  const de = durEntradaCapa(c)
  if (c.entrada === 'pop') {
    // Entra pequeña, se pasa un poco y se asienta (como un «pop»), en 0,24 s (o lo que dure su entrada).
    const q = (dt * 0.24) / de
    escala = q < 0.13 ? 0.45 + (q / 0.13) * 0.72 : q < 0.24 ? 1.17 - ((q - 0.13) / 0.11) * 0.17 : 1
    opacidad = Math.min(1, q / 0.08)
  } else if (c.entrada === 'fundido') opacidad = Math.min(1, dt / de)
  const ds = durSalidaCapa(c)
  if (ds) {
    const queda = Math.max(0, finReal(c) - dt)
    if (c.salida === 'fundido') opacidad *= Math.min(1, queda / ds)
    if (c.salida === 'encoger') {
      // Se encoge acelerando hasta desaparecer (lo último, fundiéndose).
      const p = 1 - Math.min(1, queda / ds)
      escala *= 1 - p * p * p
      opacidad *= Math.min(1, queda / 0.08)
    }
  }
  return { escala, opacidad }
}
