import { faseDespliegue } from '../despliegue'
import { ajustesDe, tramos } from '../timeline/leer'
import { ajustesEn } from '../timeline/claves'
import { camaraEn, DESENFOQUE_CLIP, desenfoqueDeCampo, matrizColor, pixelesRgb } from '../timeline/efectos'
import { curvasDeClip, hayMovimiento, zonaColorActiva } from '../timeline/color'
import { TRANSICIONES, zonaEn, zonaEnPixeles, type AjustesClip, type ClipTL } from '../timeline/clips'
import { fuenteEnClip } from '../timeline/rampas'
import type { Timeline } from '../timeline/documento'
import { aplicarParalaje, DESENFOQUE_MAX, desenfoqueCapaEn, referenciaParalaje } from '../timeline/escena25d'
import { anclaDe, capasEn, esquinasEn, estadoCapa, marcoCapa, MODOS_FUSION, SOMBRA_CAPA } from '../timeline/capas'
import { esquinasRect, homografia } from '../perspectiva'
import { zonasCristal } from '../grafico'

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
 * la profundidad de campo, Transformar (escala, giro, posición, recorte) y el fundido entre clips. Si se piden, también
 * las capas de encima (gráficos, piezas animadas, tomas de apoyo, 3D): su sitio, tamaño, giro, anclaje, entrada y
 * salida, volteo y recorte, sus esquinas redondeadas, borde y sombra, su desenfoque y su modo de fusión, y la escena
 * 2.5D (siguen la cámara del clip con su profundidad). Lo que aún no sabe pintar lo dice en `faltan` (y `faltanEnCapas`), para no fingir que sale igual.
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
  /** El LUT 3D del clip (su archivo dentro del proyecto) y su intensidad: va antes que todo lo demás, como en el MP4. */
  lut?: { archivo: string; intensidad: number }
  /** Curvas por canal (color tipo Lumetri y curvas a mano), de 0 a 1 en puntos iguales; null si no hay. */
  curvas: { r: number[]; g: number[]; b: number[] } | null
  /** Como `eq` de FFmpeg, sobre la luz y el color en YUV: brillo suma, contraste estira desde el gris, saturación. */
  brillo: number
  contraste: number
  saturacion: number
  /** Sepia y tono: una matriz 3×3 por filas sobre RGB; null si no hay. */
  matriz: number[] | null
  invertir: boolean
  /** La separación RGB: los píxeles (enteros, del cuadro) que se corren el rojo a la izquierda y el azul a la derecha. */
  rgb: number
  /** El color por zonas (cambia solo los colores cercanos a un tono), después del brillo y antes de sepia y tono. */
  zona: { matiz: number; ancho: number; suave: number; giro: number; sat: number; luz: number } | null
}

/** Una zona tapada del clip (una cara, una placa), en píxeles del cuadro del clip: difuminada (caja, dos pasadas) o en negro. */
export interface ZonaPintura {
  x: number
  y: number
  w: number
  h: number
  negro: boolean
  /** El radio de la caja del difuminado, en píxeles. */
  radio: number
  /** Borde suave (óvalo que se funde), 0 si es un rectángulo. */
  suave: number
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
  /** Las zonas tapadas, después del desenfoque y antes de Transformar. */
  zonas: ZonaPintura[]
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

/**
 * Una capa de «Encima» pintada en el cuadro (un gráfico, una pieza animada, una toma de apoyo, un objeto 3D…): su
 * medio, con su transparencia, puesto donde y como lo pone el MP4.
 */
export interface PinturaCapa {
  despliegue?: number
  /** La capa (cada una lee su medio por su cuenta: dos capas del mismo video pueden ir en segundos distintos). */
  id: string
  fuente: string
  /** El segundo del medio que se ve (0 en una imagen). */
  tFuente: number
  /** Dónde cae su punto de giro (su anclaje, o su centro) en el cuadro, en píxeles. */
  pivote: { x: number; y: number }
  /** Ese punto en la capa, en fracciones de ella (0,0 arriba a la izquierda). */
  ancla: { x: number; y: number }
  /** Lo que mide, ya con su escala, en píxeles. */
  tam: { w: number; h: number }
  /** Grados, a favor del reloj, alrededor del pivote. */
  giro: number
  opacidad: number
  voltearH: boolean
  voltearV: boolean
  /** Lo recortado de cada lado (en fracciones de la capa tal como se ve): queda transparente. */
  recorte: { izq: number; der: number; arr: number; aba: number }
  /**
   * Sus esquinas redondeadas y su borde, como los dibuja el MP4: en píxeles de su tamaño de trabajo (`trabajo`, la capa
   * entera antes de recortarla), con medio píxel de suavizado. null si no lleva.
   */
  marco: { trabajo: { w: number; h: number }; radio: number; borde: number; colorBorde: [number, number, number] } | null
  /** Su sombra, en píxeles del cuadro (se corre abajo a la derecha de la capa, girada con ella). null si no lleva. */
  sombra: { corre: number; sigma: number; color: [number, number, number]; opacidad: number } | null
  /** Su desenfoque (sigma, en píxeles del cuadro; 0 sin él). */
  desenfoque: number
  /** Su modo de fusión (el nombre de blend en FFmpeg: multiply, screen, overlay…), o null si va normal. */
  fusion: string | null
  /**
   * Pegada a una superficie (CapaTL.esquinas): la homografía que lleva un punto del cuadro (en píxeles, de 0 a W y de 0
   * a H) a la capa (de 0 a 1). Manda sobre su sitio, tamaño y giro. Sin ella (o null), va como siempre.
   */
  homografia?: number[] | null
}

export interface Escena {
  ancho: number
  alto: number
  /** De abajo arriba. */
  pinturas: Pintura[]
  /** Las capas de encima, de abajo arriba (solo si se piden: OpcionesEscena.capas). */
  capas: PinturaCapa[]
  /**
   * Con una transición entre dos clips (pinturas[0] sale, pinturas[1] entra): cuál (el nombre de xfade en FFmpeg:
   * fade, wipeleft, circleopen…, o «custom:» y el id para las propias: custom:nube, custom:giro-derecha…) y su
   * progreso como en xfade (1 al empezar, 0 al acabar).
   */
  transicion: { tipo: string; progreso: number } | null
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
  /**
   * Pintar también las capas de encima (el MP4 con el motor; el monitor las pone él). `duraciones`: lo que dura cada
   * video (una capa más larga que su video lo repite).
   */
  capas?: { duraciones: Record<string, number> }
}

const NEUTRO: Rect = { x: 0, y: 0, w: 1, h: 1 }

/** Lo que el motor aún no pinta igual de un clip (para `faltan`). */
function faltanDe(c: ClipTL, a: Required<AjustesClip>): string[] {
  // Pinta todo lo de un clip (las transiciones también) menos el resplandor, que necesita un halo desenfocado aparte.
  return a.resplandor > 0.005 || c.claves?.resplandor?.length ? ['resplandor'] : []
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
      ...(c.lut ? { lut: { archivo: c.lut.archivo, intensidad: c.lut.intensidad } } : {}),
      curvas: curvasDeClip(c, a),
      brillo: a.brillo,
      contraste: a.contraste,
      saturacion: a.saturacion,
      matriz: matrizColor(a),
      invertir: a.invertir >= 0.5,
      rgb: pixelesRgb(a.rgb, W),
      zona: zonaColorActiva(a) ? { matiz: a.zonaMatiz, ancho: a.zonaAncho, suave: a.zonaSuave, giro: a.zonaGiro, sat: a.zonaSat, luz: a.zonaLuz } : null
    },
    // Como el MP4: cada zona se recorta (en píxeles pares, como crop y overlay en 4:2:0) y se difumina o se tapa.
    zonas: (c.zonas ?? [])
      .filter((z) => z.modo === 'desenfoque' || z.modo === 'negro')
      .map((z) => {
        const r = zonaEnPixeles(zonaEn(z, tFuente), W, H)
        return { x: r.x & ~1, y: r.y & ~1, w: r.w, h: r.h, negro: z.modo === 'negro', radio: Math.max(1, Math.floor((z.fuerza * Math.min(r.w, r.h)) / 5)), suave: z.suave ?? 0 }
      }),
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
  const escena: Escena = { ancho: o.ancho, alto: o.alto, pinturas: [], capas: [], transicion: null, faltan: [] }
  if (o.capas) escena.capas = capasDeEscena(tl, t, o, o.capas.duraciones)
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
    const quieto = pinturaDeClip(previo.clip, ultimo, largoPrevio, o)
    escena.pinturas.push(quieto)
    for (const x of faltanDe(previo.clip, ajustesEn(previo.clip, quieto.tFuente))) if (!escena.faltan.includes(x)) escena.faltan.push(x)
    actual.opacidad = enClip / d
    // Como xfade: el progreso va de 1 (al empezar) a 0.
    const tr = TRANSICIONES.find((x) => x.id === (tramo.clip.transicion ?? 'fundido'))
    // Las propias (xfade «custom»: la nube, el giro…) llevan su nombre: el motor tiene una cuenta para cada una.
    const tipo = tr?.xfade === 'custom' ? `custom:${tr.id}` : (tr?.xfade ?? 'fade')
    escena.transicion = { tipo, progreso: Math.min(1, Math.max(0, 1 - enClip / d)) }
  }
  escena.pinturas.push(actual)
  return escena
}

/**
 * Lo que el motor aún no pinta igual de las capas de encima (vacío si todas). Hoy las pinta todas, también con
 * efectos y en la escena 2.5D; queda para lo que se añada a las capas y el motor aún no sepa.
 */
export function faltanEnCapas(tl: Timeline): string[] {
  // El chroma key de una capa lo pone FFmpeg (chromakey + lut3d), y el cristal de un gráfico que desenfoca lo de
  // detrás también (gblur con su máscara): con alguno, las capas van por FFmpeg.
  const faltan: string[] = []
  if ((tl.capas ?? []).some((c) => c.croma)) faltan.push('chroma key')
  if ((tl.capas ?? []).some((c) => c.grafico && zonasCristal(c.grafico).length)) faltan.push('cristal')
  return faltan
}

/**
 * Si el MP4 compone las capas al doble de tamaño (y luego lo reduce): con alguna que se mueve, crece o gira, para que
 * no tiemble al ir en píxeles enteros. Lo mismo que exportar.ts.
 */
function superMuestreo(tl: Timeline): number {
  return (tl.capas ?? []).some((c) => c.fin || c.claves || c.giro || c.bucle || c.profundidad != null || (c.entrada && !['pop', 'fundido', 'despliegue'].includes(c.entrada))) ? 2 : 1
}

/** Las capas que se ven en el segundo `t`, como las pone el MP4 (scale, pad, rotate y overlay de FFmpeg). */
function capasDeEscena(tl: Timeline, t: number, o: OpcionesEscena, duraciones: Record<string, number>): PinturaCapa[] {
  const W = o.ancho
  const H = o.alto
  const sup = superMuestreo(tl)
  const Ws = W * sup
  const Hs = H * sup
  const lista: PinturaCapa[] = []
  for (const c of capasEn(tl, t)) {
    const m = o.medidas[c.fuente]
    if (!m) continue
    const dt = t - c.inicio
    const e0 = estadoCapa(c, dt)
    // Escena 2.5D: con profundidad, la capa sigue la cámara del clip de debajo, más cuanto más cerca está (paralaje).
    const ref = referenciaParalaje(tl, c)
    const e = ref ? { ...e0, ...aplicarParalaje(ref, c.profundidad ?? 0, c.inicio, t, e0) } : e0
    const aspecto = m.h / m.w
    const ancla = anclaDe(c)
    const gira = Boolean(c.giro) || Boolean(c.fin?.giro) || Boolean(c.claves?.giro) || Boolean(ancla) || c.bucle?.tipo === 'balanceo'
    const anchoMax = Math.max(c.ancho, c.fin?.ancho ?? 0, ...(c.claves?.ancho ?? []).map((x) => x.v))
    // Esquinas, borde y sombra: el MP4 los dibuja a un tamaño de trabajo fijo (prepararMarco en exportar.ts), con un
    // margen alrededor para la sombra, y luego escala todo junto (por eso la capa con el margen es K veces más ancha).
    const r = c.recorte
    let marco: PinturaCapa['marco'] = null
    let sombraTrabajo: { corre: number; sigma: number } | null = null
    let K = 1
    let altoTotal = aspecto
    let margen = 0
    let Wt = 0
    let Ht = 0
    if (c.redondeo || c.borde || c.sombraCapa) {
      const parR = (n: number) => Math.max(2, Math.round(n / 2) * 2)
      Wt = parR(Math.max(64, Math.round(Ws * anchoMax)))
      Ht = parR(Math.max(2, Math.round(Wt * aspecto)))
      const visW = Wt - ((r?.izq ?? 0) + (r?.der ?? 0)) * Wt
      const visH = Ht - ((r?.arriba ?? 0) + (r?.abajo ?? 0)) * Ht
      const m = marcoCapa(c, visW, visH)
      const rgb = (hex: string | undefined, def: string): [number, number, number] => {
        const n = parseInt((hex ?? def).slice(1), 16)
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
      }
      if (m.radio > 0.5 || m.borde > 0.05) marco = { trabajo: { w: Wt, h: Ht }, radio: m.radio, borde: m.borde > 0.05 ? m.borde : 0, colorBorde: rgb(c.colorBorde, '#ffffff') }
      if (c.sombraCapa && m.sigma > 0) {
        const corre = Math.max(0, Math.round(m.corre))
        margen = Math.ceil((corre + 3 * m.sigma + 2) / 2) * 2
        sombraTrabajo = { corre, sigma: m.sigma }
        K = (Wt + 2 * margen) / Wt
        altoTotal = (Ht + 2 * margen) / (Wt + 2 * margen)
      }
    }
    // El tamaño como lo redondea FFmpeg: el ancho par (truncado) y el alto par, con la forma del medio (con el margen de
    // la sombra, si lleva).
    const wT = Math.max(2, Math.trunc((Ws * e.ancho * e.escala * K) / 2) * 2)
    const hT = Math.max(2, Math.round((wT * altoTotal) / 2) * 2)
    // La capa sin ese margen (lo que mide al ponerla).
    const w = margen ? (wT * Wt) / (Wt + 2 * margen) : wT
    const h = margen ? (hT * Ht) / (Ht + 2 * margen) : hT
    // Lo que se pone con overlay: la capa sola o su lienzo cuadrado (con giro). Overlay lo deja en píxeles pares (4:2:0).
    let ladoX = wT
    let ladoY = hT
    if (gira) {
      const lado = Math.ceil((Ws * anchoMax * K * 1.17 * Math.hypot(1, aspecto) + 4) / 2) * 2
      ladoX = ladoY = ancla ? lado * 2 : lado
    }
    // Píxeles del cuadro por píxel de trabajo.
    const f = Wt ? wT / (Wt + 2 * margen) / sup : 1
    const modo = c.fusion ? MODOS_FUSION.find((x) => x.id === c.fusion) : undefined
    const dx = ancla ? (ancla.x - 0.5) * Ws * e.ancho : 0
    const dy = ancla ? (ancla.y - 0.5) * Ws * e.ancho * aspecto : 0
    const par = (v: number) => Math.trunc(v) & ~1
    const x0 = par(Ws * e.x + dx - ladoX / 2)
    const y0 = par(Hs * e.y + dy - ladoY / 2)
    // El video de una capa se repite si la capa dura más que él.
    const largo = (duraciones[c.fuente] ?? 0) - (c.desde ?? 0)
    const tFuente = (c.desde ?? 0) + (largo > 0.05 ? dt % largo : dt)
    lista.push({
      id: c.id,
      fuente: c.fuente,
      tFuente: duraciones[c.fuente] ? tFuente : 0,
      pivote: { x: (x0 + ladoX / 2) / sup, y: (y0 + ladoY / 2) / sup },
      ancla: ancla ?? { x: 0.5, y: 0.5 },
      tam: { w: w / sup, h: h / sup },
      despliegue: faseDespliegue(c, dt),
      giro: e.giro,
      opacidad: Math.max(0, Math.min(1, e.opacidad)),
      voltearH: Boolean(c.voltearH),
      voltearV: Boolean(c.voltearV),
      recorte: { izq: r?.izq ?? 0, der: r?.der ?? 0, arr: r?.arriba ?? 0, aba: r?.abajo ?? 0 },
      marco,
      sombra: sombraTrabajo
        ? {
            corre: sombraTrabajo.corre * f,
            sigma: sombraTrabajo.sigma * f,
            color: (() => {
              const n = parseInt((c.colorSombraCapa ?? '#000000').slice(1), 16)
              return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as [number, number, number]
            })(),
            opacidad: SOMBRA_CAPA.opacidad
          }
        : null,
      // Como el MP4: valor × DESENFOQUE_MAX × el ancho (que en píxeles del cuadro es el ancho del cuadro).
      desenfoque: (() => {
        const v = desenfoqueCapaEn(tl, c, dt)
        return v < 0.005 ? 0 : v * DESENFOQUE_MAX * W
      })(),
      fusion: modo?.ffmpeg ?? null,
      homografia: null
    })
    // Pegada a una superficie: sus cuatro esquinas en el cuadro, y nada de marco ni sombra (el MP4 tampoco los pone).
    const esq = esquinasEn(c, dt)
    if (esq) {
      const m = homografia(
        esq.map(([x, y]) => [x * W, y * H]),
        esquinasRect(1, 1)
      )
      const p = lista[lista.length - 1]
      if (m) Object.assign(p, { homografia: m, marco: null, sombra: null, giro: 0 })
      else lista.pop()
    }
  }
  return lista
}

