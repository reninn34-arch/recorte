import { ajustesDe, tramos } from '../timeline/leer'
import { ajustesEn } from '../timeline/claves'
import { camaraEn, DESENFOQUE_CLIP, desenfoqueDeCampo, matrizColor } from '../timeline/efectos'
import { curvasDeClip, hayMovimiento, zonaColorActiva } from '../timeline/color'
import type { AjustesClip, ClipTL } from '../timeline/clips'
import { fuenteEnClip } from '../timeline/rampas'
import { DESENFOQUE_MAX } from '../timeline/escena25d'
import type { Timeline } from '../timeline/documento'

/**
 * El motor (fase 2): qué se ve en un cuadro, calculado una sola vez para el monitor y para el MP4.
 *
 * `escenaEn` dice, para un segundo de la timeline, qué hay que pintar y cómo (de qué parte de qué fuente, con qué color,
 * dónde y con qué desenfoque), con todos los valores ya resueltos: fotogramas clave, cámara, transiciones. Quien pinta
 * (pintor.ts, con la tarjeta gráfica) no vuelve a mirar la timeline. Lo que dibuja es lo mismo que sale hoy en el MP4
 * (exportar.ts); la prueba `prueba:motor` lo compara cuadro a cuadro.
 *
 * Por ahora cubre los clips de la pista de video: su encuadre, el zoom y la cámara (acercar, paneo, en mano), «llenar el
 * cuadro», el color (brillo, contraste, saturación, sepia, tono, negativo, curvas y color tipo Lumetri), el desenfoque,
 * la profundidad de campo, Transformar (escala, giro, posición, recorte) y el fundido entre clips. Lo que aún no sabe
 * pintar lo dice en `faltan` (para no fingir que sale igual).
 */

/** Un rectángulo en fracciones (0 a 1) o en píxeles, según dónde se use. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** El color de un clip, en el orden en que se aplica (el mismo que el MP4). */
export interface ColorPintura {
  /** Curvas por canal (color tipo Lumetri y curvas a mano), de 0 a 1 en puntos iguales; null si no hay. */
  curvas: { r: number[]; g: number[]; b: number[] } | null
  /** Como `eq` de FFmpeg, sobre la luz y el color en YUV: brillo suma, contraste estira desde el gris, saturación. */
  brillo: number
  contraste: number
  saturacion: number
  /** Sepia y tono: una matriz 3×3 por filas sobre RGB; null si no hay. */
  matriz: number[] | null
  invertir: boolean
}

/** Un clip pintado en el cuadro. */
export interface Pintura {
  /** La fuente (FUENTE_PRINCIPAL o un medio) y el segundo de ella que se ve. */
  fuente: string
  tFuente: number
  /** Qué parte de la fuente (en fracciones de la fuente) va a `destino` (en píxeles del cuadro, puede salirse). */
  ventana: Rect
  destino: Rect
  /** La cámara (acercar, paneo, en mano): qué parte del cuadro ya encuadrado (en fracciones) se agranda al cuadro. */
  vista: Rect
  color: ColorPintura
  /** El desenfoque gaussiano (sigma en píxeles del cuadro), después del color. */
  desenfoque: number
  /**
   * Transformar, ya en píxeles como lo redondea el MP4: el tamaño del clip escalado (`tam`), su giro (grados, alrededor
   * de su centro) y dónde cae ese centro en el cuadro (`centro`). El recorte va en fracciones del clip.
   */
  tam: { w: number; h: number }
  giro: number
  centro: { x: number; y: number }
  recorte: { izq: number; der: number; arr: number; aba: number }
  /** 0 a 1: con transición, cuánto se ve este clip sobre el anterior. */
  opacidad: number
}

export interface Escena {
  ancho: number
  alto: number
  /** De abajo arriba. */
  pinturas: Pintura[]
  /** Lo que hay en este cuadro y el motor aún no pinta igual que el MP4 (vacío si todo). */
  faltan: string[]
}

export interface OpcionesEscena {
  ancho: number
  alto: number
  /** 'original' encaja la fuente entera (con bandas negras); 'vertical' la agranda hasta cubrir el cuadro. */
  formato: 'original' | 'vertical'
  /** Lo que mide cada fuente (ancho y alto en píxeles). */
  medidas: Record<string, { w: number; h: number }>
  fps?: number
}

const NEUTRO: Rect = { x: 0, y: 0, w: 1, h: 1 }

/** Lo que el motor aún no pinta igual de un clip (para `faltan`). */
function faltanDe(c: ClipTL, a: Required<AjustesClip>): string[] {
  const f: string[] = []
  if (c.lut) f.push('LUT')
  if ((c.zonas ?? []).some((z) => z.modo !== 'borrar' && z.modo !== 'recortar')) f.push('zonas tapadas')
  if (zonaColorActiva(a)) f.push('color por zonas')
  if (c.transicion && c.transicion !== 'fundido' && c.fundido) f.push(`transición «${c.transicion}»`)
  return f
}

/**
 * Lo que el motor aún no pinta igual en toda la pista de video (vacío si la puede pintar entera). Mira cada clip con
 * sus ajustes y sus fotogramas clave, no solo un segundo.
 */
export function faltanEnTimeline(tl: Timeline): string[] {
  const f = new Set<string>()
  for (const { clip } of tramos(tl)) {
    for (const x of faltanDe(clip, ajustesDe(clip))) f.add(x)
    // El color por zonas con fotogramas clave puede encenderse a mitad del clip.
    if (clip.claves && Object.keys(clip.claves).some((k) => /^zona/i.test(k))) f.add('color por zonas')
  }
  return [...f]
}

/**
 * Cómo se ve el clip `c` en su segundo `enClip` (de `largo`): de dónde sale cada píxel y con qué color. Sigue paso a
 * paso la cadena del MP4: zoom fijo (recorte hacia cx, cy), encuadre (o «llenar»), cámara (zoompan) y color.
 */
export function pinturaDeClip(c: ClipTL, enClip: number, largo: number, o: OpcionesEscena): Pintura {
  const { ancho: W, alto: H } = o
  const tFuente = fuenteEnClip(c, enClip)
  const a = ajustesEn(c, tFuente)
  const base = ajustesDe(c)
  const m = o.medidas[c.fuente] ?? { w: W, h: H }
  const cl = c.claves
  // Como el MP4: con paneo (o alejándose, o en mano, o con claves de encuadre) todo va en la cámara.
  const paneo =
    Math.abs(base.panx) > 0.001 || Math.abs(base.pany) > 0.001 || base.acercar < -0.001 || base.temblor > 0.001 || Boolean(cl?.zoom || cl?.cx || cl?.cy)
  const llenar = Boolean(c.llenar)
  let ventana: Rect
  let destino: Rect
  // Los tamaños y sitios en píxeles enteros, como los redondea FFmpeg (crop a pares, scale al más cercano, pad a pares).
  const par = (x: number) => Math.trunc(x / 2) * 2
  if (llenar) {
    // La ventana de la fuente que, agrandada, cubre el cuadro; con zoom fijo, la parte de ella hacia (cx, cy).
    const zl = !paneo && a.zoom > 1.001 ? a.zoom : 1
    const k = Math.max(W / m.w, H / m.h)
    const ow = par(W / k / zl)
    const oh = par(H / k / zl)
    const x = Math.floor((m.w - ow * zl) / 2 + (ow * zl - ow) * a.cx)
    const y = Math.floor((m.h - oh * zl) / 2 + (oh * zl - oh) * a.cy)
    ventana = { x: x / m.w, y: y / m.h, w: ow / m.w, h: oh / m.h }
    destino = { x: 0, y: 0, w: W, h: H }
  } else {
    // El zoom fijo recorta la fuente hacia (cx, cy); luego se encaja (o se agranda, en vertical) en el cuadro.
    const z = a.zoom > 1.001 && !paneo ? a.zoom : 1
    const ow = z > 1 ? par(m.w / z) : m.w
    const oh = z > 1 ? par(m.h / z) : m.h
    const x = Math.floor((m.w - ow) * a.cx)
    const y = Math.floor((m.h - oh) * a.cy)
    ventana = { x: x / m.w, y: y / m.h, w: ow / m.w, h: oh / m.h }
    if (o.formato === 'vertical') {
      // Se agranda hasta cubrir y se recorta al centro.
      const dw = Math.max(W, Math.round((H * ow) / oh))
      const dh = Math.max(H, Math.round((W * oh) / ow))
      destino = { x: -Math.floor((dw - W) / 2), y: -Math.floor((dh - H) / 2), w: dw, h: dh }
    } else {
      // Se encaja entero y lo que sobra queda negro, centrado (a pares, como el pad de FFmpeg en 4:2:0).
      const dw = Math.min(W, Math.round((H * ow) / oh))
      const dh = Math.min(H, Math.round((W * oh) / ow))
      destino = { x: par((W - dw) / 2), y: par((H - dh) / 2), w: dw, h: dh }
    }
  }
  // La cámara: con paneo, la de camaraEn; sin paneo pero acercándose, solo el acercamiento hacia (cx, cy).
  let vista = NEUTRO
  const avance = enClip / Math.max(0.01, largo)
  // Como el zoompan del MP4: sobre el cuadro al doble de tamaño, la ventana en píxeles enteros (truncados).
  const zoompan = (z: number, cx: number, cy: number): Rect => {
    const w2 = W * 2
    const h2 = H * 2
    const w = Math.trunc(w2 / z)
    const h = Math.trunc(h2 / z)
    const x = Math.trunc(Math.min(Math.max(0, (w2 - w2 / z) * cx), Math.max(0, w2 - w)))
    const y = Math.trunc(Math.min(Math.max(0, (h2 - h2 / z) * cy), Math.max(0, h2 - h)))
    return { x: x / w2, y: y / h2, w: w / w2, h: h / h2 }
  }
  if (paneo) {
    const cam = camaraEn(a, avance, enClip)
    vista = zoompan(cam.z, cam.cx, cam.cy)
  } else if (a.acercar > 0.001) {
    vista = zoompan(1 + a.acercar * Math.min(1, Math.max(0, avance)), a.cx, a.cy)
  }
  const sigmaClip = a.desenfoque > 0.005 ? a.desenfoque * DESENFOQUE_CLIP * W : 0
  const campo = desenfoqueDeCampo(a, 0)
  const sigmaCampo = campo > 0.005 ? campo * DESENFOQUE_MAX * W : 0
  const mov = hayMovimiento(a) || Boolean(cl?.escala || cl?.posx || cl?.posy || cl?.giro)
  // Transformar como el MP4: scale a pares, rotate (su caja redondeada) y overlay en un sitio par (4:2:0).
  let tam = { w: W, h: H }
  let centro = { x: W / 2, y: H / 2 }
  if (mov) {
    if (a.escala < 0.999) tam = { w: Math.max(2, par(W * a.escala)), h: Math.max(2, par(H * a.escala)) }
    const rad = (a.giro * Math.PI) / 180
    const girado = Math.abs(a.giro) > 0.05
    const cw = girado ? Math.trunc(Math.abs(tam.w * Math.cos(rad)) + Math.abs(tam.h * Math.sin(rad)) + 0.5) : tam.w
    const ch = girado ? Math.trunc(Math.abs(tam.w * Math.sin(rad)) + Math.abs(tam.h * Math.cos(rad)) + 0.5) : tam.h
    const sitio = (x: number) => Math.trunc(x) & ~1
    centro = { x: sitio((W - cw) / 2 + a.posx * W) + cw / 2, y: sitio((H - ch) / 2 + a.posy * H) + ch / 2 }
  }
  const px = (f: number, lado: number) => Math.round(f * lado) / lado
  return {
    fuente: c.fuente,
    tFuente,
    ventana,
    destino,
    vista,
    color: {
      curvas: curvasDeClip(c, a),
      brillo: a.brillo,
      contraste: a.contraste,
      saturacion: a.saturacion,
      matriz: matrizColor(a),
      invertir: a.invertir >= 0.5
    },
    desenfoque: Math.hypot(sigmaClip, sigmaCampo),
    tam,
    giro: mov && Math.abs(a.giro) > 0.05 ? a.giro : 0,
    centro,
    recorte: mov
      ? { izq: px(a.recorteIzq, W), der: px(a.recorteDer, W), arr: px(a.recorteArr, H), aba: px(a.recorteAba, H) }
      : { izq: 0, der: 0, arr: 0, aba: 0 },
    opacidad: 1
  }
}

/**
 * Lo que se ve en el segundo `t` de la timeline. Con un fundido, el clip anterior queda quieto en su último cuadro
 * debajo y el nuevo entra encima (como el MP4: tpad + xfade).
 */
export function escenaEn(tl: Timeline, t: number, o: OpcionesEscena): Escena {
  const lista = tramos(tl).filter((x) => o.medidas[x.clip.fuente])
  const escena: Escena = { ancho: o.ancho, alto: o.alto, pinturas: [], faltan: [] }
  if (!lista.length) return escena
  // El MP4 pone los clips seguidos; los que entran con fundido se montan sobre el final del anterior.
  const fps = o.fps ?? 30
  const fin = lista[lista.length - 1].fin
  const tt = Math.min(Math.max(0, t), fin - 1e-6)
  const i = lista.findIndex((x) => tt < x.fin)
  const tramo = lista[i]
  const largo = tramo.fin - tramo.inicio
  const enClip = tt - tramo.inicio
  const actual = pinturaDeClip(tramo.clip, enClip, largo, o)
  escena.faltan.push(...faltanDe(tramo.clip, ajustesEn(tramo.clip, actual.tFuente)))
  const d = tramo.clip.fundido
  if (i > 0 && d && enClip < d) {
    const previo = lista[i - 1]
    const largoPrevio = previo.fin - previo.inicio
    // El último cuadro del anterior, quieto.
    const ultimo = Math.max(0, largoPrevio - 1 / fps)
    escena.pinturas.push(pinturaDeClip(previo.clip, ultimo, largoPrevio, o))
    actual.opacidad = enClip / d
  }
  escena.pinturas.push(actual)
  return escena
}
