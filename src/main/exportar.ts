import { filtroDespliegue } from '../shared/despliegue'
import { necesitaMotorTitulo } from '../shared/efectosTitulo'
import { normalizarLetras } from '../shared/timeline/textos'
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tamLetraRotulo } from '../shared/entradaTexto'
import { zonasCristal, type ZonaCristal } from '../shared/grafico'
import { escribirCube, leerCube, mezclarLut, type Lut3D } from '../shared/lut'
import { rutaScriptPython } from './transcribir'
import { extname, isAbsolute, join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { constants, setPriority } from 'node:os'
import {
  ajustesDe,
  camaraEn,
  DESENFOQUE_MAX,
  desenfoqueCapa,
  desenfoqueCapaEn,
  capasEnOrden,
  esDebajo,
  hayCapasDebajo,
  sonidoDe,
  valorClave,
  desenfoqueDeCampo,
  PARALAJE,
  TEMBLOR_AMPLITUD,
  TEMBLOR_ZOOM,
  referenciaParalaje,
  type AjustesClip,
  duracionTimeline,
  FUENTE_NEGRO,
  durEntradaCapa,
  durSalidaCapa,
  destinoLado,
  DESENFOQUE_TEXTO,
  COLOR_BRILLO,
  durSalidaTexto,
  tramosBucle,
  porPalabras,
  finReal,
  textoEn,
  letraDe,
  AMPLITUD_BUCLE,
  anclaDe,
  BUCLES_CAPA,
  FUERZA_BUCLE,
  type LetraTL,
  marcoCapa,
  SOMBRA_CAPA,
  FUENTE_PRINCIPAL,
  FUENTES_TEXTO,
  origenLado,
  vozEnTimeline,
  tramos,
  tramosFiltros,
  VOLUMEN_SONIDO,
  tramosDeVoces,
  TRANSICIONES,
  APARECER_S,
  pasoAnimacion,
  tiemposPalabras,
  JUNTAR_EM,
  JUNTAR_S,
  letraOscura,
  escalaLetraAss,
  COLOR_PINTADO,
  EME_ROTULO,
  trazoTexto,
  textoVisible,
  type CapaTL,
  type TextoTL,
  type FiltrosTL,
  type PosicionTexto,
  type Timeline,
  timelineActiva,
  velocidadDe,
  tramosVelocidad,
  exprRampa,
  fuenteEnClip,
  matrizColor,
  soloTramo,
  curvasColor,
  cuboDeZona,
  cuboDeDerrame,
  filtrosCroma,
  hayDerrame,
  normalizarCroma,
  filtrosSonido,
  zonaColorActiva,
  ajustesDeCapa,
  CLAVES_CURVA_COLOR,
  ajustesEn,
  cuboDeCurvas,
  hayMovimiento,
  zonaEnPixeles,
  pesoOvalo,
  zonaEn,
  DESENFOQUE_CLIP,
  pixelesRgb,
  RESPLANDOR_RADIO,
  RESPLANDOR_UMBRAL,
  exprClave,
  MODOS_FUSION,
  curvasDeClip,
  tramosMusica,
  DUCKING_FACTOR,
  FUNDIDO_SALIDA_MUSICA,
  type TramoMusica
} from '../shared/timeline'
import { exprMosaico, EXPR_NUBE, exprOnda, filtrosPropia, TRANSICIONES_PROPIAS, type TransicionPropia } from '../shared/transiciones'
import { aplicarHomografia, esquinasRect, homografia, type Punto2 } from '../shared/perspectiva'
import type { OpcionesExport } from '../shared/api'

/**
 * La imagen negra del negro de relleno (el que alarga el video), del tamaño del video. Se hace una vez en la carpeta
 * del proyecto.
 */
function negroDe(carpeta: string, ancho: number, alto: number): string | null {
  const w = ancho > 0 ? Math.round(ancho / 2) * 2 : 1920
  const h = alto > 0 ? Math.round(alto / 2) * 2 : 1080
  const ruta = join(carpeta, `negro-${w}x${h}.png`)
  if (existsSync(ruta)) return ruta
  const r = spawnSync(rutaFfmpeg(), ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}`, '-frames:v', '1', ruta], { windowsHide: true })
  return r.status === 0 && existsSync(ruta) ? ruta : null
}
import type { Project } from '../shared/types'

import { A_BT709, argsH264, argsH265, codificadorH264, codificadorH265, colorSinEtiqueta, ETIQUETAS_BT709, haySetparamsUbicacionColor, hayTransicionXfade, probeVideo, rutaFfmpeg } from './ffmpeg'
import { borrarTrabajo, hayExportadorRapido, juntar, videoRapido } from './motor/exportadorRapido'
import { hayPintorMotor, pintarVideoMotor, type FuenteMotor, type PedidoVideoMotor } from './motor/videoMotor'
import { hayFotografoTextos, pintarTextosMotor } from './motor/textosMotor'
import { faltanEnCapas, faltanEnTimeline } from '../shared/motor/escena'
import {
  colorAss,
  construirBloques,
  construirSrt,
  crearPortada,
  escapar,
  nombreSeguro,
  tiempoAss,
  type Bloque,
  type ResultadoRender
} from './render'

/**
 * Exporta la timeline a MP4 con FFmpeg: lo mismo que se ve en el monitor.
 *
 * Cada clip entra como una entrada propia (`-ss`/`-t` antes de `-i`): FFmpeg busca
 * directo a su tramo y lo decodifica aparte, así que reordenar clips de una clase de
 * una hora no obliga a guardar en memoria todo lo que hay entre medias. Después se unen
 * con `concat` y se queman los rótulos (y, si se pide, los subtítulos de la voz) con ASS.
 */

/** Un fundido de sonido o voz seguro para FFmpeg: número finito, de 0 a 5 s y sin pasar de lo que dura. */
function fundidoValido(x: unknown, duracion: number): number {
  return typeof x === 'number' && Number.isFinite(x) && Number.isFinite(duracion) ? Math.max(0, Math.min(x, 5, duracion)) : 0
}

export type { OpcionesExport }
type FormatoExport = OpcionesExport['formato']

const ALINEACION: Record<PosicionTexto, number> = { arriba: 8, centro: 5, abajo: 2 }

function par(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2)
}

/** Tamaño de salida: el del material (par, como pide H.264) o 1080×1920. */
export function dimensiones(proyecto: Project, formato: FormatoExport, resolucion: OpcionesExport['resolucion'] = 'original'): { ancho: number; alto: number } {
  const ancho = formato === 'vertical' ? 1080 : proyecto.source.width || 1920
  const alto = formato === 'vertical' ? 1920 : proyecto.source.height || 1080
  // 480, 720 o 1080: el lado corto a esa medida (nunca se agranda). 2K y 4K sí agrandan, como en CapCut.
  const lado = Number(resolucion)
  const k = resolucion === 'original' ? 1 : lado >= 1440 ? lado / Math.min(ancho, alto) : Math.min(1, lado / Math.min(ancho, alto))
  return { ancho: par(Math.round(ancho * k)), alto: par(Math.round(alto * k)) }
}

/** La calidad del H.264 (CRF): alta pesa más; ligera, para mandar rápido. */
/** El sonido del MP4 (AAC). A 160k la música perdía nitidez y sus picos subían hasta 2 dB al comprimirla. */
const BITRATE_AUDIO = '256k'
const CRF_CALIDAD = { alta: 17, normal: 20, ligera: 26 } as const

/** Subtítulos de la voz en tiempo de timeline: los bloques de cada clip, uno tras otro. */
export function bloquesDeVoz(proyecto: Project, timeline: Timeline): Bloque[] {
  if (!proyecto.transcript?.length) return []
  const bloques: Bloque[] = []
  for (const tramo of tramos(timeline)) {
    if (tramo.clip.fuente !== FUENTE_PRINCIPAL) continue
    const delClip = construirBloques(proyecto, { start: tramo.clip.entrada, end: tramo.clip.salida })
    for (const b of delClip) bloques.push({ start: tramo.inicio + b.start, end: tramo.inicio + b.end, texto: b.texto })
  }
  return bloques
}

/**
 * La ganancia de la música en el tiempo: 1 sin voz y DUCKING_FACTOR con voz, con rampas
 * de 0,15 s. Los tramos de voz son los de la transcripción (los mismos que usa el monitor).
 */
function envolventeDucking(timeline: Timeline, proyecto: Project): string | null {
  // La voz es lo que se dice en los clips (su transcripción) y la narración puesta frase a frase.
  const voz = [...vozEnTimeline(timeline, proyecto.transcript), ...tramosDeVoces(timeline)]
  if (!voz.length) return null
  const rampa = 0.15
  const tramosVoz: [number, number][] = []
  for (const v of voz.map((x) => [x.inicio - 0.1, x.fin + 0.25] as [number, number]).sort((a, b) => a[0] - b[0])) {
    const ultimo = tramosVoz[tramosVoz.length - 1]
    if (ultimo && v[0] - ultimo[1] < 2 * rampa) ultimo[1] = Math.max(ultimo[1], v[1])
    else tramosVoz.push([v[0], v[1]])
  }
  const terminos = tramosVoz.map(
    ([a, b]) => `min(1,max(0,(t-(${a.toFixed(3)})+${rampa})/${rampa}))*min(1,max(0,((${b.toFixed(3)})+${rampa}-t)/${rampa}))`
  )
  return `1-${(1 - DUCKING_FACTOR).toFixed(3)}*min(1,${terminos.join('+')})`
}

export function escribirAss(
  carpeta: string,
  proyecto: Project,
  timeline: Timeline,
  voz: Bloque[],
  ancho: number,
  alto: number,
  /**
   * Qué textos: «detras» (se pintan antes de las capas), «rotulos» (los que no son subtítulos: van debajo de los
   * filtros, que también los gastan, como en el kit), «subtitulos» (los subtítulos y la voz, encima y limpios) o
   * «todos» (los que no van detrás, y la voz).
   */
  grupo: 'detras' | 'rotulos' | 'subtitulos' | 'todos' = 'todos'
): string | null {
  const textos = timeline.textos.filter(
    (t) =>
      t.texto.trim() &&
      (grupo === 'detras' ? t.detras === true : t.detras !== true && (grupo === 'todos' || (grupo === 'subtitulos') === (t.subtitulo === true)))
  )
  if (textos.length === 0 && voz.length === 0) return null

  const corto = Math.min(ancho, alto)
  const tamRotulo = Math.round(corto * (alto > ancho ? 0.06 : 0.065))
  const tamVoz = Math.round(corto * (alto > ancho ? 0.058 : 0.05))
  const caja = Math.round(tamRotulo * 0.28)
  const margenArriba = Math.round(alto * 0.07)
  const margenAbajo = Math.round(alto * 0.09)
  const color = colorAss(proyecto.brand.primary)

  // Rótulos: caja negra semitransparente, como en el monitor. Voz: color de marca con borde.
  const estilos = [
    `Style: RotuloArriba,Arial,${tamRotulo},&H00FFFFFF,&H00FFFFFF,&H4D000000,&H4D000000,-1,0,0,0,100,100,0,0,3,${caja},0,8,40,40,${margenArriba},1`,
    `Style: RotuloCentro,Arial,${tamRotulo},&H00FFFFFF,&H00FFFFFF,&H4D000000,&H4D000000,-1,0,0,0,100,100,0,0,3,${caja},0,5,40,40,0,1`,
    `Style: RotuloAbajo,Arial,${tamRotulo},&H00FFFFFF,&H00FFFFFF,&H4D000000,&H4D000000,-1,0,0,0,100,100,0,0,3,${caja},0,2,40,40,${margenAbajo},1`,
    // Los mismos sin caja: la letra con borde y sombra, como un título.
    `Style: RotuloArribaLibre,Arial,${tamRotulo},&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,-1,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(tamRotulo / 14))},2,8,40,40,${margenArriba},1`,
    `Style: RotuloCentroLibre,Arial,${tamRotulo},&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,-1,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(tamRotulo / 14))},2,5,40,40,0,1`,
    `Style: RotuloAbajoLibre,Arial,${tamRotulo},&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,-1,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(tamRotulo / 14))},2,2,40,40,${margenAbajo},1`,
    `Style: Voz,Arial,${tamVoz},${color},&H00FFFFFF,&H00121212,&H80000000,-1,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(tamVoz / 16))},2,2,60,60,${Math.round(alto * (alto > ancho ? 0.16 : 0.08))},1`
  ]
  const nombreEstilo: Record<PosicionTexto, string> = { arriba: 'RotuloArriba', centro: 'RotuloCentro', abajo: 'RotuloAbajo' }

  // Las cajas de los rótulos, redondeadas y con el margen del monitor (libass solo sabe hacerlas cuadradas y por línea):
  // lo que mide cada texto, medido con el mismo libass que lo dibuja. Si no se puede medir, la caja de siempre.
  const anchosCaja = medirAnchosCaja(carpeta, textos.filter((t) => !t.sinCaja), ancho, alto, tamRotulo, timeline.letras)

  const eventos = [
    ...voz.map((b) => `Dialogue: 0,${tiempoAss(b.start)},${tiempoAss(b.end)},Voz,,0,0,0,,${escapar(b.texto)}`),
    // Un rótulo abajo empuja los subtítulos hacia arriba al compartir alineación: van en otra capa.
    ...textos.flatMap((completo) => {
      // Sin fotogramas clave: un solo evento. Con ellos: uno por cuadro en que cambia (con sus valores de ese momento),
      // y las animaciones de entrada y salida corridas para que sigan donde iban.
      if (!completo.claves) return [dialogo(completo, completo, completo.inicio, completo.inicio + completo.duracion, 0)]
      const fps = proyecto.source.fps > 0 && proyecto.source.fps <= 60 ? Math.round(proyecto.source.fps) : 30
      const n = Math.max(1, Math.ceil(completo.duracion * fps))
      const lineas: string[] = []
      let desde = 0
      let firma = ''
      let estado = textoEn(completo, 0)
      for (let j = 0; j <= n; j++) {
        // El tramo de cada cuadro va de medio cuadro antes a medio cuadro después (así redondear a centésimas no lo mueve).
        const corte = j === n ? completo.duracion : Math.min(completo.duracion, (j + 0.5) / fps)
        const e = textoEn(completo, Math.min(completo.duracion, j / fps))
        const f = [e.x, e.y, e.tamano, e.giro, e.opacidad].map((v) => (typeof v === 'number' ? Math.round(v * 2000) : '-')).join(',')
        if (j > 0 && f !== firma) {
          lineas.push(dialogo(estado, completo, completo.inicio + desde, completo.inicio + Math.min(completo.duracion, (j - 0.5) / fps), desde))
          desde = Math.min(completo.duracion, (j - 0.5) / fps)
        }
        if (j === 0 || f !== firma) {
          estado = e
          firma = f
        }
        if (j === n) lineas.push(dialogo(estado, completo, completo.inicio + desde, completo.inicio + corte, desde))
      }
      return lineas.filter(Boolean)
    })
  ].join('\n')

  /**
   * Un evento ASS de un rótulo: con los valores de `t` (fijos) de `a` a `b` (segundos de la timeline), y sus
   * animaciones de entrada y salida, que son las de `completo`, desde `s` segundos después de que aparece.
   */
  function dialogo(t: TextoTL, completo: TextoTL, a: number, b: number, s: number): string {
      if (b - a < 0.005) return ''
      // El tamaño y el color propios del rótulo van como etiquetas sobre el estilo de su posición.
      const libre = typeof t.x === 'number' && typeof t.y === 'number'
      // La eme de la letra en píxeles del MP4 (la del monitor): con ella se miden el contorno, la sombra y el espaciado.
      const eme = tamRotulo * (t.tamano ?? 1) * EME_ROTULO
      const px = (v: number) => Math.round(v * eme * 10) / 10
      const trazo = trazoTexto(t)
      const alfas = alfasAss(t)
      // El punto de anclaje: el centro del texto o, alineado, su borde (el monitor deja 0,6 em de margen dentro de la caja).
      const ax = libre ? Math.round(t.x! * ancho) : 0
      const ay = libre ? Math.round(t.y! * alto) : 0
      const margen = t.sinCaja ? 0 : Math.round(0.6 * eme)
      // Con caja: la caja es un dibujo aparte (redondeado, debajo) con las medidas del monitor, y el texto va centrado en ella.
      const anchoTexto = !t.sinCaja ? anchosCaja?.get(claveAnchoCaja(completo)) : undefined
      const caja = anchoTexto !== undefined ? cajaDeRotulo(t, anchoTexto * (t.tamano ?? 1), eme, ancho, alto) : null
      const anclaje = caja && !libre
        ? `\\an5\\pos(${Math.round(caja.cx)},${Math.round(caja.cy)})`
        : !libre
        ? `\\an${ALINEACION[t.posicion]}`
        : t.alineacion === 'izquierda'
          ? `\\an4\\pos(${ax + margen},${ay})`
          : t.alineacion === 'derecha'
            ? `\\an6\\pos(${ax - margen},${ay})`
            : `\\an5\\pos(${ax},${ay})`
      const etiquetas = [
        anclaje,
        // Gira sobre su punto de anclaje, como en el monitor (en ASS el giro positivo va contra el reloj).
        ...(libre && t.giro ? [`\\org(${ax},${ay})\\frz${Math.round(-t.giro * 10) / 10}`] : []),
        // Con la letra de cada rótulo, el mismo tamaño que en el monitor (cada letra mide su altura de línea distinto).
        ...(t.tamano || escalaLetraAss(t.fuente, timeline.letras) !== 1 ? [`\\fs${Math.round(tamRotulo * (t.tamano ?? 1) * escalaLetraAss(t.fuente, timeline.letras))}`] : []),
        ...(t.color ? [`\\1c${colorAss(t.color).replace('&H00', '&H')}&`] : []),
        // La caja de su color (con caja, el borde del estilo es la caja), opaca como en el monitor.
        ...(t.caja && !t.sinCaja && !caja ? [`\\3c${colorAss(t.caja).replace('&H00', '&H')}&`, '\\3a&H00&'] : []),
        // Con la caja dibujada aparte, el texto va limpio (sin la caja cuadrada de libass).
        ...(caja ? ['\\bord0\\shad0'] : []),
        // Letra oscura sin caja (tinta sobre papel): sin el borde ni la sombra negros, que la emborronan.
        ...(t.sinCaja && letraOscura(t) && !trazo ? ['\\bord0\\shad0'] : []),
        // Con brillo (y sin contorno ni sombra elegidos), el brillo reemplaza al halo oscuro de siempre, como en el monitor.
        ...(t.sinCaja && t.brillo && !trazo && !letraOscura(t) ? ['\\bord0\\shad0'] : []),
        // El contorno y la sombra elegidos (en vez del halo de siempre): fuera de la letra, como el monitor.
        ...(trazo
          ? [`\\bord${px(trazo.contorno)}\\3c${colorAss(trazo.colorContorno).replace('&H00', '&H')}&\\shad${px(trazo.sombra)}\\4c${colorAss(trazo.colorSombra).replace('&H00', '&H')}&`]
          : []),
        ...(t.espaciado ? [`\\fsp${px(t.espaciado)}`] : []),
        // La transparencia de la letra, su borde y su sombra (o su caja), multiplicada por la opacidad del rótulo.
        ...(t.opacidad !== undefined || trazo ? [`\\1a&H${alfas.letra}&\\3a&H${alfas.borde}&\\4a&H${alfas.sombra}&`] : []),
        // La letra: una fuente de Windows, la misma que dibuja el monitor.
        ...(() => {
          // La letra: una de la lista (de Windows o de las que trae Obsicut) o una propia del proyecto, por su nombre.
          const f = letraDe(t.fuente, timeline.letras)
          return f ? [`\\fn${f.familia}`, f.negrita ? '\\b1' : '\\b0', f.cursiva ? '\\i1' : '\\i0'] : []
        })()
      ].join('')
      // Cada línea del rótulo es una línea en el video.
      // Las palabras entre *asteriscos* van en su color (no en «letra a letra» ni «pintar», que trocean la letra).
      const conClave = t.animacion !== 'maquina' && t.animacion !== 'pintar'
      const base = colorAss(t.color ?? '#ffffff').replace('&H00', '&H')
      const clave = colorAss(t.colorClave ?? COLOR_PINTADO).replace('&H00', '&H')
      const lineas = textoVisible(t)
        .split(/\r?\n/)
        .map((l) => escapar(l))
        .map((l) => (conClave ? l.replace(/\*([^*]+)\*/g, (_m, x: string) => `{\\1c${clave}&}${x}{\\1c${base}&}`) : l).replace(/\*/g, ''))
        .filter(Boolean)
        .join('\\N')
      // Las animaciones son las del rótulo entero (con la opacidad de ahora); un rótulo cuyo sitio se anima no sube.
      const anima: TextoTL = completo === t ? t : { ...completo, opacidad: t.opacidad, tamano: t.tamano }
      const sitioAnimado = Boolean(completo.claves?.x || completo.claves?.y)
      const pintarCorrido = s > 0 && completo.animacion === 'pintar'
      const animado = animarAss(
        pintarCorrido ? { ...anima, duracion: completo.duracion - s, tiempos: tiemposPalabras(completo).map((w) => Math.round((w.inicio - s) * 1000) / 1000) } : anima,
        lineas,
        libre && !sitioAnimado
          ? { x: ax + (t.alineacion === 'izquierda' ? margen : t.alineacion === 'derecha' ? -margen : 0), y: ay, baja: Math.round(alto * 0.03) }
          : caja && !sitioAnimado
            ? { x: Math.round(caja.cx), y: Math.round(caja.cy), baja: Math.round(alto * 0.03) }
            : null,
        eme
      )
      // Troceado (con fotogramas clave): los tiempos de dentro son los del rótulo entero (también en el primer trozo, cuyo
      // final no es el del rótulo: su fundido de salida se mide desde el final de verdad).
      const troceado = Boolean(completo.claves)
      const cuerpo = troceado && !pintarCorrido ? correrTiemposAss(animado.cuerpo, s, completo.duracion) : animado.cuerpo
      const entrada = troceado ? correrTiemposAss(conSalidaAss(anima, animado.inicio, eme), s, completo.duracion) : conSalidaAss(anima, animado.inicio, eme)
      const texto = `Dialogue: 1,${tiempoAss(a)},${tiempoAss(b)},${nombreEstilo[t.posicion]}${t.sinCaja || caja ? 'Libre' : ''},,0,0,0,,{${entrada.includes('\\move(') ? etiquetas.replace(/\\pos\([^)]*\)/, '') : etiquetas}${entrada}}${cuerpo}`
      // El brillo (sin caja): la misma línea debajo, sin letra, con un borde ancho y difuminado de su color.
      if (!caja && t.sinCaja && t.brillo) {
        const fuerza = t.brillo
        const color = colorAss(t.colorBrillo ?? COLOR_BRILLO).replace('&H00', '&H')
        const halo = `\\bord${px(fuerza * 0.9)}\\blur${px(fuerza * 0.8)}\\3c${color}&\\3a&H40&\\shad0\\1a&HFF&\\2a&HFF&`
        const base = entrada.includes('\\move(') ? etiquetas.replace(/\\pos\([^)]*\)/, '') : etiquetas
        // Las palabras que aparecen una a una prenden su letra (1a): en el brillo la letra sigue sin verse.
        const cuerpoHalo = cuerpo.replace(/\\1a&H[0-9A-F]{2}&/gi, '\\1a&HFF&')
        return `Dialogue: 0,${tiempoAss(a)},${tiempoAss(b)},${nombreEstilo[t.posicion]}Libre,,0,0,0,,{${base}${entrada}${halo}}${cuerpoHalo}\n${texto}`
      }
      if (!caja) return texto
      // La caja: el mismo sitio, giro y animación de entrada y salida que el texto (no las de cada palabra), debajo.
      const an = libre && t.alineacion === 'izquierda' ? 4 : libre && t.alineacion === 'derecha' ? 6 : 5
      const bx = Math.round(an === 4 ? caja.cx - caja.w / 2 : an === 6 ? caja.cx + caja.w / 2 : caja.cx)
      const by = Math.round(caja.cy)
      const tx = an === 4 ? ax + margen : an === 6 ? ax - margen : Math.round(caja.cx)
      const color = colorAss(t.caja ?? '#000000').replace('&H00', '&H')
      const entradaCaja = entrada
        .replace(/\\[12]c&H[0-9A-Fa-f]+&/g, '')
        .replace(/\\move\(([^,()]+),([^,()]+),([^,()]+),([^,()]+)((?:,-?\d+,-?\d+)?)\)/g, (_m, x1: string, y1: string, x2: string, y2: string, resto: string) =>
          `\\move(${Number(x1) + bx - tx},${Number(y1) + by - Math.round(caja.cy)},${Number(x2) + bx - tx},${Number(y2) + by - Math.round(caja.cy)}${resto})`
        )
      const posCaja = entradaCaja.includes('\\move(') ? '' : `\\pos(${bx},${by})`
      const giro = libre && t.giro ? `\\org(${ax},${ay})\\frz${Math.round(-t.giro * 10) / 10}` : ''
      const dibujo = rectanguloRedondeado(caja.w, caja.h, caja.radio)
      // Letras que se juntan: el espaciado no ensancha un dibujo, así que la caja se estira lo que crece la línea más
      // larga (JUNTAR_EM por letra, como letter-spacing en el monitor) y vuelve a su ancho al mismo ritmo.
      let juntarCaja = ''
      if (anima.animacion === 'juntar' && caja.w > 0) {
        const letras = Math.max(...textoVisible(t).split(/\r?\n/).map((l) => Array.from(l.replace(/\*/g, '')).length))
        const escala = Math.round(((caja.w + letras * JUNTAR_EM * eme) / caja.w) * 1000) / 10
        juntarCaja = `\\fscx${escala}\\t(0,${Math.round(JUNTAR_S * 1000)},0.5,\\fscx100)`
        if (troceado) juntarCaja = correrTiemposAss(juntarCaja, s, completo.duracion)
      }
      return `Dialogue: 0,${tiempoAss(a)},${tiempoAss(b)},${nombreEstilo[t.posicion]}Libre,,0,0,0,,{\\an${an}${posCaja}${giro}\\bord0\\shad0\\1c${color}&\\1a&H${alfas.borde}&${entradaCaja}${juntarCaja}\\p1}${dibujo}{\\p0}\n${texto}`
  }

  const contenido = `[Script Info]
ScriptType: v4.00+
PlayResX: ${ancho}
PlayResY: ${alto}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${estilos.join('\n')}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${eventos}
`
  const nombre = { detras: 'rotulos-detras.ass', rotulos: 'rotulos-bajo-filtros.ass', subtitulos: 'rotulos-timeline.ass', todos: 'rotulos-timeline.ass' }[grupo]
  writeFileSync(join(carpeta, nombre), contenido, 'utf8')
  return nombre
}

let colaExport: Promise<unknown> = Promise.resolve()

/**
 * Exporta la timeline. Los renders van de uno en uno: escriben archivos de trabajo con nombre fijo en la carpeta del
 * proyecto (rótulos, filtros, curvas), y dos a la vez (una exportación y la vista previa del monitor) se pisarían.
 */
export function exportarTimeline(...args: Parameters<typeof exportarTimelineAhora>): ReturnType<typeof exportarTimelineAhora> {
  // Quien exporta no espera a la preparación de fondo: se corta (lo que ya preparó queda guardado). La vista previa
  // del monitor, que va sola, sí la espera: cortarla dejaría la edición sin preparar.
  if (!args[3].segundoPlano) preparando?.abort()
  const turno = colaExport.then(() => exportarTimelineAhora(...args))
  colaExport = turno.catch(() => {})
  return turno
}

/**
 * Corre otro trabajo que escribe los mismos archivos de trabajo (rótulos .ass) en la misma fila que los renders: espera
 * al que esté en marcha y corta la preparación de fondo, como una exportación.
 */
export function enColaDeRender<T>(trabajo: () => Promise<T>): Promise<T> {
  preparando?.abort()
  const turno = colaExport.then(trabajo)
  colaExport = turno.catch(() => {})
  return turno
}

let preparando: AbortController | null = null
let preparandoId: string | null = null

/** Para la preparación de fondo, si la hay (con `id`, solo si es la de ese proyecto). */
export function dejarDePreparar(id?: string): void {
  if (!id || id === preparandoId) preparando?.abort()
}

/**
 * Mientras se edita: deja hechos y guardados los tramos de la imagen y el sonido de la exportación rápida, para que al
 * exportar solo haya que unirlos. No escribe ningún video. Si la edición no sirve para la rápida, no hace nada.
 */
export async function prepararTimeline(proyecto: Project, timeline: Timeline, carpeta: string, opciones: OpcionesExport): Promise<void> {
  preparando?.abort()
  if (!hayExportadorRapido() || opciones.codec === 'h265') return
  const corte = new AbortController()
  preparando = corte
  preparandoId = proyecto.id
  const turno = colaExport.then(async () => {
    if (corte.signal.aborted) return
    await exportarTimelineAhora(proyecto, timeline, carpeta, { ...opciones, rapida: true, motor: false, preparar: corte.signal }, () => {})
  })
  colaExport = turno.catch(() => {})
  await turno
}

/**
 * Windows no acepta una línea de órdenes de más de 32 767 caracteres: con cientos de capas (subtítulos hechos
 * imagen, gráficos), solo las rutas de sus archivos ya pasan de eso y FFmpeg ni arranca (ENAMETOOLONG). Pasado un
 * límite, cada archivo de entrada se enlaza dentro de la carpeta del proyecto con un nombre corto (`e/12.png`, sin
 * copiarlo: es el mismo archivo) y FFmpeg, que trabaja en esa carpeta, lo lee por ahí. El video sale igual.
 */
export const LIMITE_ORDEN = 24000

/**
 * Las imágenes fijas (fotos, capas, subtítulos hechos imagen, marcos) se leen con un solo hilo. FFmpeg da a cada
 * entrada tantos hilos como núcleos: con cientos de capas eran miles de hilos y gigas de memoria, y el equipo entero se
 * congelaba. Una imagen fija no gana nada con más.
 */
export function unHiloPorImagen(entradas: string[]): string[] {
  const salida: string[] = []
  let desde = 0
  entradas.forEach((x, i) => {
    if (x === '-i' && entradas[i - 1] !== undefined) {
      const opciones = entradas.slice(desde, i)
      const esImagen = opciones.some((o, k) => o === '-loop' && opciones[k + 1] === '1')
      if (esImagen && !opciones.includes('-threads')) salida.push('-threads', '1')
    }
    salida.push(x)
    if (entradas[i - 1] === '-i') desde = i + 1
  })
  return salida
}
export function acortarEntradas(entradas: string[], carpeta: string, limite = LIMITE_ORDEN): string[] {
  const largo = entradas.reduce((t, x) => t + x.length + 3, 0)
  if (largo <= limite) return entradas
  const dir = join(carpeta, 'e')
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const alias = new Map<string, string>()
  return entradas.map((x, i) => {
    if (entradas[i - 1] !== '-i' || !isAbsolute(x) || !existsSync(x)) return x
    const hecho = alias.get(x)
    if (hecho) return hecho
    const corto = `e/${alias.size + 1}${extname(x).toLowerCase()}`
    const ruta = join(carpeta, corto)
    try {
      linkSync(x, ruta)
    } catch {
      // En otro disco no se puede enlazar: una imagen se copia (es pequeña); un video se deja con su ruta.
      try {
        if (statSync(x).size > 40 * 1024 * 1024) return x
        copyFileSync(x, ruta)
      } catch {
        return x
      }
    }
    alias.set(x, corto)
    return corto
  })
}

async function exportarTimelineAhora(
  proyecto: Project,
  timeline: Timeline,
  carpeta: string,
  opciones: OpcionesExport & { preparar?: AbortSignal; vista?: 'fotograma' | 'fotograma-chat' | 'png' | 'monitor' | 'ultimo' | 'ultimo-chat' | 'tramo' | { cuadros: number; alAnalizar: (log: string) => void } },
  onProgreso: (pct: number, texto?: string) => void,
  /** La carpeta del usuario donde dejar el MP4 (si no, `salidas/` del proyecto). */
  destino?: string,
  /** Interno: la segunda vuelta cuando el motor falló a medio pintar (la imagen, por el camino de siempre). */
  sinVideoMotor = false
): Promise<ResultadoRender> {
  // H.265 solo lo codifica el camino de FFmpeg (el de la exportación rápida escribe H.264).
  if (opciones.codec === 'h265' && opciones.rapida) opciones = { ...opciones, rapida: false }
  // Las comprobaciones visuales internas no necesitan mezcla de audio, portada ni una segunda codificación.
  const foto = Boolean(opciones.vista) && opciones.vista !== 'tramo'
  const monitor = opciones.vista === 'monitor' || opciones.vista === 'ultimo'
  const png = opciones.vista === 'png'
  const revision = typeof opciones.vista === 'object' ? opciones.vista : undefined
  let principalConAudio = true
  try {
    if (!opciones.vista && timeline.clips.some(c => c.fuente === FUENTE_PRINCIPAL && !c.mudo)) {
      principalConAudio = (await probeVideo(proyecto.source.path)).hasAudio
    }
  } catch {
    // Si ffprobe falla aquí, FFmpeg dará un error más claro al exportar.
  }
  // De dónde sale cada clip: el video principal o un medio de la biblioteca.
  const fuenteDe = (f: string): { ruta: string; tipo: 'video' | 'imagen'; conAudio: boolean } | null => {
    if (f === FUENTE_PRINCIPAL) return { ruta: proyecto.source.path, tipo: 'video', conAudio: principalConAudio }
    if (f === FUENTE_NEGRO) {
      const ruta = negroDe(carpeta, proyecto.source.width, proyecto.source.height)
      return ruta ? { ruta, tipo: 'imagen', conAudio: false } : null
    }
    const m = proyecto.medios?.find((x) => x.id === f)
    return m && existsSync(m.ruta) ? { ruta: m.ruta, tipo: m.tipo, conAudio: m.conAudio } : null
  }
  /** Alto entre ancho de un medio (para saber cuánto ocupa una capa al girar). */
  const aspectoDe = (f: string): number => {
    if (f === FUENTE_PRINCIPAL) return proyecto.source.width ? proyecto.source.height / proyecto.source.width : 1
    const m = proyecto.medios?.find((x) => x.id === f)
    return m?.ancho && m.alto ? m.alto / m.ancho : 1
  }
  // Lo que se exporta es lo que se ve y suena: sin las pistas ocultas o silenciadas, y sin un render de subtítulos
  // animado con otra marca (como en el monitor: se exportan las frases con su estilo).
  // La de entrada, tal cual: si hay que exportar otra vez sin el motor, se le vuelve a aplicar todo desde aquí.
  const timelineEntrada = timeline
  timeline = timelineActiva(timeline, { marca: proyecto.brand })
  // Solo entre la entrada y la salida, si se pidió.
  const conTramo = opciones.desde !== undefined && opciones.hasta !== undefined && opciones.hasta - opciones.desde >= 0.1
  if (conTramo) timeline = soloTramo(timeline, opciones.desde!, opciones.hasta!)
  const lista = tramos(timeline).filter((t) => fuenteDe(t.clip.fuente))
  if (lista.length === 0) return { ok: false, error: 'La timeline está vacía: no hay nada que exportar.' }
  const duracion = duracionTimeline(timeline)
  // Con que un clip tenga sonido, la salida lleva audio; los demás aportan silencio.
  const conAudio = !opciones.vista && lista.some((t) => fuenteDe(t.clip.fuente)!.conAudio && !t.clip.mudo)
  // La narración: cada frase es un archivo de la carpeta del proyecto, en su segundo.
  const frases = opciones.vista ? [] : (timeline.voces ?? []).filter((v) => existsSync(join(carpeta, v.archivo)))
  // Los efectos de sonido (un «whoosh», un «pop»): suenan con la narración, a su volumen.
  const efectos = opciones.vista ? [] : (timeline.sonidos ?? []).filter((s) => existsSync(join(carpeta, s.archivo)))
  /** Hay «voz» que mezclar con la música: el sonido de los clips, la narración, los efectos. */
  const hayBus = conAudio || frases.length > 0 || efectos.length > 0

  // La música vive en la carpeta del proyecto; normalizarMusica ya validó la ruta.
  let musica: { ruta: string; volumen: number; ducking: boolean; entra: number; sale: number; tramos?: TramoMusica[] } | null = null
  if (!opciones.vista && timeline.musica) {
    const ruta = join(carpeta, timeline.musica.archivo)
    if (!existsSync(ruta)) return { ok: false, error: `No encuentro la música «${timeline.musica.nombre}». Vuelve a añadirla.` }
    const trozos = timeline.musica.tramos ? tramosMusica(timeline) : undefined
    // Cortada en trozos y sin ninguno dentro de lo que se exporta: no suena.
    if (!trozos || trozos.length)
      musica = {
        ruta,
        volumen: timeline.musica.volumen,
        ducking: timeline.musica.ducking,
        entra: timeline.musica.entra ?? 0,
        sale: timeline.musica.sale ?? FUNDIDO_SALIDA_MUSICA,
        ...(trozos ? { tramos: trozos } : {})
      }
  }

  const { ancho, alto } = dimensiones(proyecto, opciones.formato, opciones.resolucion)
  const fps = opciones.fps ?? (proyecto.source.fps > 0 && proyecto.source.fps <= 60 ? Math.round(proyecto.source.fps) : 30)
  const salidas = destino ?? join(carpeta, 'salidas')
  mkdirSync(salidas, { recursive: true })
  const base = opciones.nombre || `timeline-${nombreSeguro(proyecto.name)}-${opciones.formato}${conTramo ? '-tramo' : ''}`
  const extension = png ? 'png' : foto ? 'jpg' : opciones.soloAudio ?? 'mp4'
  let salida = join(salidas, `${base}.${extension}`)
  // Con un nombre elegido por el usuario no se pisa un archivo que ya está: se agrega (2), (3)…
  // Tampoco la portada (.jpg) ni los subtítulos (.srt) que van al lado.
  const conHermanos = (s: string): string[] => [s, s.replace(/\.[^./\\]+$/, '.jpg'), s.replace(/\.[^./\\]+$/, '.srt')]
  if (opciones.nombre) for (let n = 2; conHermanos(salida).some((r) => existsSync(r)) && n < 1000; n++) salida = join(salidas, `${base} (${n}).${extension}`)

  const voz = opciones.subtitulos ? bloquesDeVoz(proyecto, timeline) : []
  // El motor (fase 2, entrega 3): los rótulos, pintados con el mismo componente que el monitor, en un video con
  // transparencia por capa (detrás de las capas, debajo de los filtros, encima de todo). Lo que no son rótulos de la
  // timeline (los subtítulos de la voz) sigue con libass. Si algo falla, todo va con libass como siempre.
  const capasTexto: Partial<Record<'detras' | 'rotulos' | 'subtitulos' | 'todos', string>> = {}
  let antesDelVideo = 0
  const conTextos = timeline.textos.some((t) => t.texto.trim())
  // Sólo rutas de fuentes validadas del proyecto actual. El fotógrafo las convierte en URL en su sesión aislada.
  const urlLetras = Object.fromEntries(normalizarLetras(timeline.letras).map(l => [l.archivo, join(carpeta, l.archivo)]))
  // Con capas «Debajo» (por detrás del video), el motor no las pinta: se exporta con FFmpeg.
  const puedeMotor = Boolean(opciones.motor || (opciones.rapida && hayExportadorRapido())) && !hayCapasDebajo(timeline) && !sinVideoMotor && !opciones.soloAudio && hayPintorMotor() && faltanEnTimeline(timeline).length === 0
  // Si el motor pinta todo el video (con sus capas), los rótulos van en cada cuadro como una capa más, sin pintarlos
  // antes en un video aparte. No cuando algo va entre ellos y el video (filtros, capas de ajuste, capas que pone FFmpeg).
  // La viñeta es el único filtro que sabe hacer la exportación rápida.
  const soloVineta = tramosFiltros(timeline).every(({ filtros: f }) => !f.trama && !f.polvo && !f.grano && !f.parpadeo)
  const textosVivos =
    puedeMotor &&
    conTextos &&
    hayFotografoTextos() &&
    (tramosFiltros(timeline).length === 0 || (Boolean(opciones.rapida) && soloVineta)) &&
    !timeline.ajustesCapa?.length &&
    (!timeline.capas?.length || faltanEnCapas(timeline).length === 0)
  // libass no sabe de interlineado: con uno propio, los rótulos se pintan como en el monitor.
  // Solo esos (y solo si tienen o pueden tener varias líneas): pintarlos todos haría la exportación mucho más lenta.
  // Puede partirse si lleva un salto o si, a su tamaño, no cabe en el ancho (a lo ancho de una letra, por lo alto).
  // La píldora de «pildora» (el fondo de color de la palabra que suena) tampoco la sabe hacer libass.
  // En calidad alta, las fuentes importadas deben mantener la línea base de Chromium.
  // El motor rápido ya las pinta en vivo. En CPU se componen como una capa aparte.
  const fuentesPropias = new Set(timeline.letras?.map(l => l.id))
  const tipografiaExacta = (t: TextoTL) => opciones.calidad === 'alta' && Boolean(t.fuente && fuentesPropias.has(t.fuente)) && hayFotografoTextos()
  const pideMonitor = (t: TextoTL) =>
    necesitaMotorTitulo(t) || tipografiaExacta(t) || t.animacion === 'pildora' ||
    (t.interlineado !== undefined &&
    (t.texto.trim().includes(String.fromCharCode(10)) || t.texto.trim().length * 0.7 * tamLetraRotulo(ancho, alto) * (t.tamano ?? 1) > 0.8 * ancho))
  // Con ellos van los que comparten grupo y se ven a la vez: repartidos entre el motor y libass, cambiaría cuál tapa a cuál.
  const delMotor = new Set(timeline.textos.filter(pideMonitor))
  const mismoGrupo = (a: TextoTL, b: TextoTL) => Boolean(a.detras) === Boolean(b.detras) && Boolean(a.subtitulo) === Boolean(b.subtitulo)
  const aLaVez = (a: TextoTL, b: TextoTL) => a.inicio < b.inicio + b.duracion && b.inicio < a.inicio + a.duracion
  for (const a of delMotor) for (const b of timeline.textos) if (!delMotor.has(b) && mismoGrupo(a, b) && aLaVez(a, b)) delMotor.add(b)
  const conInterlineado = delMotor.size > 0
  const alMotor = (t: TextoTL) => Boolean(opciones.motor) || delMotor.has(t)
  let falloTitulo = 'No hay un motor de títulos activo. Abre Obsicut para exportar.'
  if (!opciones.preparar && (opciones.motor || conInterlineado) && !textosVivos && !opciones.soloAudio && hayFotografoTextos() && conTextos) {
    const conFiltrosT = tramosFiltros(timeline).length > 0
    const grupos = {
      detras: timeline.textos.filter((t) => alMotor(t) && t.detras === true),
      ...(conFiltrosT
        ? { rotulos: timeline.textos.filter((t) => alMotor(t) && !t.detras && !t.subtitulo), subtitulos: timeline.textos.filter((t) => alMotor(t) && !t.detras && t.subtitulo) }
        : { todos: timeline.textos.filter((t) => alMotor(t) && !t.detras) })
    }
    antesDelVideo = 0.2
    try {
      const llenos = Object.entries(grupos).filter(([, lista]) => lista.some((t) => t.texto.trim()))
      for (const [k, [grupo, lista]] of llenos.entries()) {
        const ruta = join(carpeta, `motor-textos-${grupo}.mkv`)
        await pintarTextosMotor({
          textos: lista,
          letras: timeline.letras,
          urlLetras,
          ancho,
          alto,
          fps,
          duracion,
          salida: ruta,
          onProgreso: (x) => onProgreso((antesDelVideo * (k + x)) / llenos.length, 'Pintando los textos')
        })
        capasTexto[grupo as keyof typeof capasTexto] = ruta
      }
    } catch (error) {
      falloTitulo = error instanceof Error ? error.message.slice(0, 300) : 'Falló la captura del título.'
      console.warn('[motor] no pude pintar los textos con el motor:', error)
      for (const k of Object.keys(capasTexto)) delete capasTexto[k as keyof typeof capasTexto]
    }
  }
  const textosConMotor = textosVivos || Object.keys(capasTexto).length > 0
  if (!textosConMotor && !opciones.soloAudio && !opciones.preparar && timeline.textos.some(t => t.texto.trim() && (necesitaMotorTitulo(t) || tipografiaExacta(t)))) {
    return { ok: false, error: `El motor de texto no pudo reproducir los efectos del título. ${falloTitulo}` }
  }
  // Con los rótulos del motor, libass solo pone la voz.
  const paraAss = textosConMotor ? { ...timeline, textos: textosVivos ? [] : timeline.textos.filter((t) => !alMotor(t)) } : timeline
  let ass: string | null
  let assDetras: string | null
  let assBajoFiltros: string | null = null
  try {
    // Con filtros (grano, polvo…, de todo el video o de algún clip), los rótulos van debajo de ellos y los subtítulos
    // encima, limpios: como el kit.
    if (tramosFiltros(timeline).length) {
      ass = escribirAss(carpeta, proyecto, paraAss, voz, ancho, alto, 'subtitulos')
      assBajoFiltros = escribirAss(carpeta, proyecto, paraAss, [], ancho, alto, 'rotulos')
    } else ass = escribirAss(carpeta, proyecto, paraAss, voz, ancho, alto)
    // Los textos «detrás» van por debajo de las capas (de la persona recortada): se pintan antes que ellas.
    assDetras = escribirAss(carpeta, proyecto, paraAss, [], ancho, alto, 'detras')
    if (voz.length) writeFileSync(salida.replace(/\.[^./\\]+$/, '.srt'), construirSrt(voz), 'utf8')
  } catch (error) {
    return { ok: false, error: `No pude preparar los rótulos: ${error instanceof Error ? error.message : String(error)}` }
  }

  // El motor (fase 2): si lo piden y sabe pintar toda la pista de video, la pinta él con la tarjeta gráfica y FFmpeg
  // solo pone encima lo demás (capas, rótulos, subtítulos, filtros) y el sonido. Los cuadros pintados entran a FFmpeg
  // por su entrada estándar mientras exporta (sin video intermedio). Si algo falla, se exporta otra vez por el camino
  // de siempre.
  let motor: Omit<PedidoVideoMotor, 'salida' | 'onProgreso'> | null = null
  // Las capas de encima también, si sabe pintarlas todas. Los textos «detrás» van entre el video y las capas: el motor
  // los pone si los pintó el motor de textos (si no, van con libass y las capas, con FFmpeg).
  const capasMotor =
    Boolean(timeline.capas?.length) &&
    faltanEnCapas(timeline).length === 0 &&
    (textosVivos || Boolean(capasTexto.detras) || !timeline.textos.some((t) => t.detras && t.texto.trim()))
  if (puedeMotor) {
    try {
      const fuentes: Record<string, FuenteMotor> = {}
      const ids = new Set(lista.map((t) => t.clip.fuente))
      if (capasMotor) for (const c of timeline.capas ?? []) if (fuenteDe(c.fuente)) ids.add(c.fuente)
      // De ocho en ocho: con cientos de imágenes, preguntar su medida de una en una tardaba más de diez segundos.
      // Lo que ya se preguntó (mismo archivo, misma fecha y tamaño) queda en el proyecto: al abrir la app no se repite.
      const pendientes = [...ids]
      const archivoSondeos = join(carpeta, 'preparado', 'sondeos.json')
      let sondeos: Record<string, Awaited<ReturnType<typeof probeVideo>>> = {}
      try {
        sondeos = JSON.parse(readFileSync(archivoSondeos, 'utf8'))
      } catch {
        // Sin él, se pregunta todo.
      }
      let sondeosNuevos = false
      const sondear = async (ruta: string): ReturnType<typeof probeVideo> => {
        let clave = ''
        try {
          const s = statSync(ruta)
          clave = `${ruta}|${s.mtimeMs}|${s.size}`
        } catch {
          return probeVideo(ruta)
        }
        if (sondeos[clave]) return sondeos[clave]
        const info = await probeVideo(ruta)
        sondeos[clave] = info
        sondeosNuevos = true
        return info
      }
      await Promise.all(
        Array.from({ length: 8 }, async () => {
          for (let id = pendientes.pop(); id !== undefined; id = pendientes.pop()) {
            const f = fuenteDe(id)!
            if (id === FUENTE_PRINCIPAL && proyecto.source.width && proyecto.source.height)
              fuentes[id] = { ruta: f.ruta, tipo: f.tipo, ancho: proyecto.source.width, alto: proyecto.source.height, fps: proyecto.source.fps || fps }
            else {
              const info = await sondear(f.ruta)
              fuentes[id] = { ruta: f.ruta, tipo: f.tipo, ancho: info.width, alto: info.height, fps: info.fps || fps, duracion: info.duration }
            }
          }
        })
      )
      if (sondeosNuevos)
        try {
          mkdirSync(join(carpeta, 'preparado'), { recursive: true })
          writeFileSync(archivoSondeos, JSON.stringify(sondeos))
        } catch {
          // Sin guardar: la próxima vez se preguntan otra vez.
        }
      // Los LUT de los clips, leídos una vez (un archivo que ya no se lee: el clip sale sin él, como en FFmpeg).
      const luts: Record<string, Lut3D> = {}
      for (const t of lista) {
        const archivo = t.clip.lut?.archivo
        if (!archivo || luts[archivo] || !existsSync(join(carpeta, archivo))) continue
        try {
          luts[archivo] = leerCube(readFileSync(join(carpeta, archivo), 'utf8'))
        } catch {
          // Sin él.
        }
      }
      // En YUV 4:2:0 si la medida lo permite: la tarjeta hace el paso de RGB y por el tubo va menos de la mitad.
      motor = {
        timeline, fuentes, ancho, alto, fps, formato: opciones.formato, capas: capasMotor, debajo: capasMotor ? capasTexto.detras : undefined, luts, yuv: ancho % 8 === 0 && alto % 2 === 0,
        ...(textosVivos
          ? { textos: { debajo: timeline.textos.filter((t) => t.detras === true), encima: timeline.textos.filter((t) => t.detras !== true), letras: timeline.letras, urlLetras } }
          : {})
      }
    } catch (error) {
      console.warn('[motor] no pude preparar el motor; exporto como siempre:', error)
    }
  }
  // Los rótulos iban a ir con el motor: sin él, otra vez por el camino de siempre.
  if (textosVivos && !motor) return exportarTimelineAhora(proyecto, timelineEntrada, carpeta, opciones, onProgreso, destino, true)
  const videoMotor = motor !== null
  // Exportación rápida: solo si la tarjeta puede con toda la imagen (con sus capas y rótulos); si no, como siempre.
  const rapida =
    Boolean(opciones.rapida) &&
    hayExportadorRapido() &&
    motor !== null &&
    (!conTextos || textosVivos) &&
    (!timeline.capas?.length || capasMotor) &&
    soloVineta &&
    !timeline.ajustesCapa?.length &&
    !voz.length &&
    !(timeline.portada?.alInicio && portadaDe(timeline, carpeta) && !conTramo) &&
    ancho % 2 === 0 &&
    alto % 2 === 0
  if (opciones.preparar && (!rapida || opciones.preparar.aborted)) return { ok: false, error: 'Nada que preparar.' }
  if (opciones.rapida && !rapida && !opciones.soloAudio) {
    console.warn('[rápida] esta edición lleva algo que la exportación rápida no hace: se exporta como siempre')
    return exportarTimelineAhora(proyecto, timelineEntrada, carpeta, { ...opciones, rapida: false, motor: false }, onProgreso, destino)
  }
  /** Cuánto lleva FFmpeg (0 a 1) en el avance de toda la exportación: con el motor, va después de pintar. */
  const avanceFfmpeg = (x: number) => antesDelVideo + (1 - antesDelVideo) * x
  /** Pone encima de `base` una capa de rótulos del motor (con transparencia) y la deja en `salida`. */
  const ponerTextos = (base: string, ruta: string, salida: string) => {
    entradas.push('-i', ruta)
    const k = n++
    partes.push(`[${k}:v]setpts=PTS-STARTPTS,fps=${fps},format=rgba[tx${k}]`, `${base}[tx${k}]overlay=0:0:format=auto:eof_action=pass,format=yuv420p${salida}`)
  }

  const encuadre =
    opciones.formato === 'vertical'
      ? `scale=${ancho}:${alto}:force_original_aspect_ratio=increase,crop=${ancho}:${alto}`
      : `scale=${ancho}:${alto}:force_original_aspect_ratio=decrease,pad=${ancho}:${alto}:(ow-iw)/2:(oh-ih)/2`

  const entradas: string[] = []
  const partes: string[] = []
  let n = 0
  // Capas «Debajo» (por detrás del video principal): se ven donde un clip con Transformar deja hueco. Cada clip así toma su tramo.
  const conDebajo = hayCapasDebajo(timeline) && !videoMotor
  const bgClips: { i: number; inicio: number; largo: number }[] = []
  lista.forEach((t, i) => {
    const largo = t.fin - t.inicio
    const f = fuenteDe(t.clip.fuente)!
    // Cámara lenta o rápida (solo video): se lee su tramo entero de la fuente y se estira o se comprime.
    const vel = f.tipo === 'video' ? velocidadDe(t.clip) : 1
    // Rampa de velocidad: cada cuadro de la fuente va al segundo que le toca según la curva (luego fps reparte los cuadros).
    const rampa = f.tipo === 'video' && tramosVelocidad(t.clip) ? t.clip : null
    const ritmo = rampa
      ? `setpts=PTS-STARTPTS,setpts='(${exprRampa(rampa, 'T', true)})/TB'`
      : Math.abs(vel - 1) > 0.005
        ? `setpts=(PTS-STARTPTS)/${vel.toFixed(3)}`
        : 'setpts=PTS-STARTPTS'
    // atempo solo admite de 0.5 a 2 por paso: se encadenan.
    const tempos: string[] = []
    for (let r = vel; Math.abs(r - 1) > 0.005; ) {
      const paso = Math.min(2, Math.max(0.5, r))
      tempos.push(`atempo=${paso.toFixed(4)}`)
      r /= paso
    }
    const tempo = tempos.length ? `${tempos.join(',')},` : ''
    // Con la imagen pintada por el motor, la fuente solo se abre si de ella sale el sonido del clip.
    const leer = !videoMotor || (conAudio && f.conAudio && !t.clip.mudo && !rampa)
    if (leer && f.tipo === 'imagen') entradas.push('-loop', '1', '-framerate', String(fps), '-t', largo.toFixed(3), '-i', f.ruta)
    else if (leer) entradas.push('-ss', t.clip.entrada.toFixed(3), '-t', (rampa ? t.clip.salida - t.clip.entrada : largo * vel).toFixed(3), '-i', f.ruta)
    const iv = leer ? n++ : -1
    // La cadena de imagen del clip; con el motor no hace falta (la imagen ya viene pintada) y se descarta.
    const vid: string[] = videoMotor ? [] : partes
    // Zoom: recorte hacia el punto (cx, cy) antes de encuadrar. Color: eq. Lo mismo que el monitor.
    const a = ajustesDe(t.clip)
    // Con paneo, todo (zoom, acercamiento y desplazamiento) va en el zoompan: el centro se mueve en cada cuadro.
    // También al alejarse y con la cámara en mano (el encuadre se mueve en cada cuadro).
    // Fotogramas clave: el zoom, el centro y el color salen como expresiones del segundo de la fuente en cada cuadro.
    const cl = t.clip.claves
    const Fz = rampa ? `(${exprRampa(rampa, `(on/${fps})`)})` : `(${t.clip.entrada.toFixed(3)}+on/${fps}*${vel})`
    const Ft = rampa ? `(${exprRampa(rampa, 't')})` : `(${t.clip.entrada.toFixed(3)}+t*${vel})`
    const Z = cl?.zoom ? exprClave(cl.zoom, Fz) : a.zoom.toFixed(4)
    const CX = cl?.cx ? exprClave(cl.cx, Fz) : a.cx.toFixed(4)
    const CY = cl?.cy ? exprClave(cl.cy, Fz) : a.cy.toFixed(4)
    const paneo = Math.abs(a.panx) > 0.001 || Math.abs(a.pany) > 0.001 || a.acercar < -0.001 || a.temblor > 0.001 || Boolean(cl?.zoom || cl?.cx || cl?.cy)
    // Llenar el cuadro: la ventana de la fuente que, agrandada, lo cubre entero; con el zoom fijo, la parte de ella hacia
    // (cx, cy) del cuadro (como el monitor: object-fit cover y la escala desde ese punto). Sale de la fuente, sin perder
    // nitidez, y se escala al cuadro.
    const llenar = Boolean(t.clip.llenar)
    const zl = !paneo && a.zoom > 1.001 ? a.zoom : 1
    const encuadreClip = llenar
      ? `crop=w='trunc(${ancho}/max(${ancho}/iw,${alto}/ih)/${zl.toFixed(4)}/2)*2':h='trunc(${alto}/max(${ancho}/iw,${alto}/ih)/${zl.toFixed(4)}/2)*2'` +
        `:x='(iw-ow*${zl.toFixed(4)})/2+(ow*${zl.toFixed(4)}-ow)*${a.cx.toFixed(4)}':y='(ih-oh*${zl.toFixed(4)})/2+(oh*${zl.toFixed(4)}-oh)*${a.cy.toFixed(4)}',scale=${ancho}:${alto}`
      : encuadre
    const zoom =
      a.zoom > 1.001 && !paneo && !llenar
        ? `crop=trunc(iw/${a.zoom}/2)*2:trunc(ih/${a.zoom}/2)*2:(iw-ow)*${a.cx.toFixed(3)}:(ih-oh)*${a.cy.toFixed(3)},`
        : ''
    // Acercamiento lento: zoompan cuadro a cuadro, al doble de tamaño para que no tiemble.
    // El monitor muestra el clip en los cuadros con inicio <= n/fps < fin.
    // Redondear cada duración por separado acumula un desfase frente a la voz y los rótulos.
    const cuadros = Math.max(1, Math.ceil(t.fin * fps - 1e-7) - Math.ceil(t.inicio * fps - 1e-7))
    const ajustarCuadros = lista.length > 1 ? `,tpad=stop_mode=clone:stop=${cuadros},trim=end_frame=${cuadros}` : ''
    const E = `(3*pow(on/${cuadros},2)-2*pow(on/${cuadros},3))`
    // La cámara en mano (vaiven): las mismas ondas que el monitor, en el segundo del clip.
    const S = `(on/${fps})`
    const k = a.temblor > 0.001 ? `${(TEMBLOR_AMPLITUD * a.temblor).toFixed(5)}/max(0.001,zoom-1)` : '0'
    const vx = `(0.6*sin(2*PI*0.53*${S})+0.3*sin(2*PI*1.37*${S}+1.3)+0.1*sin(2*PI*3.1*${S}+2.1))`
    const vy = `(0.6*sin(2*PI*0.41*${S}+0.7)+0.3*sin(2*PI*1.13*${S}+2.4)+0.1*sin(2*PI*2.7*${S}+0.4))`
    const lento = paneo
      ? `,scale=${ancho * 2}:${alto * 2},zoompan=z='max(1,(${Z})*(1+(${a.acercar.toFixed(4)})*on/${cuadros}))*${(1 + TEMBLOR_ZOOM * a.temblor).toFixed(4)}'` +
        `:x='(iw-iw/zoom)*clip((${CX})+(${a.panx.toFixed(4)})*${E}+${k}*${vx},0,1)'` +
        `:y='(ih-ih/zoom)*clip((${CY})+(${a.pany.toFixed(4)})*${E}+${k}*${vy},0,1)':d=1:s=${ancho}x${alto}:fps=${fps}`
      : a.acercar > 0.001
        ? `,scale=${ancho * 2}:${alto * 2},zoompan=z='1+${a.acercar.toFixed(4)}*on/${cuadros}':x='(iw-iw/zoom)*${a.cx.toFixed(3)}':y='(ih-ih/zoom)*${a.cy.toFixed(3)}':d=1:s=${ancho}x${alto}:fps=${fps}`
        : ''
    const color =
      cl?.brillo || cl?.contraste || cl?.saturacion
        ? `,eq=brightness='${cl.brillo ? exprClave(cl.brillo, Ft) : a.brillo.toFixed(3)}':contrast='${cl.contraste ? exprClave(cl.contraste, Ft) : a.contraste.toFixed(3)}':saturation='${cl.saturacion ? exprClave(cl.saturacion, Ft) : a.saturacion.toFixed(3)}':eval=frame`
        : a.brillo !== 0 || a.contraste !== 1 || a.saturacion !== 1
          ? `,eq=brightness=${a.brillo.toFixed(3)}:contrast=${a.contraste.toFixed(3)}:saturation=${a.saturacion.toFixed(3)}`
          : ''
    // Efectos del clip: sepia y tono (la misma matriz que el monitor), negativo y desenfoque.
    const M = matrizColor(a)
    const CANALES = ['rr', 'rg', 'rb', 'gr', 'gg', 'gb', 'br', 'bg', 'bb']
    // Con fotogramas clave en el desenfoque, la sepia o el tono: FFmpeg recibe sus valores en cada cuadro (sendcmd), los
    // mismos que el monitor saca de ajustesEn en el segundo de la fuente que se ve.
    const animaColor = Boolean(cl?.sepia?.length || cl?.tono?.length)
    const animaBorroso = Boolean(cl?.desenfoque?.length)
    // La separación RGB y el resplandor, también con sus claves (rgbashift y blend reciben órdenes).
    const animaRgb = Boolean(cl?.rgb?.length)
    const animaLuz = Boolean(cl?.resplandor?.length)
    let ordenes = ''
    const inicial = ajustesEn(t.clip, t.clip.entrada)
    let sigmaInicial = 0
    if (animaColor || animaBorroso || animaRgb || animaLuz) {
      const lineas: string[] = []
      let antes = ''
      const sigma = (aj: Required<AjustesClip>) => Math.max(0.01, aj.desenfoque * DESENFOQUE_CLIP * ancho)
      for (let j = 0; j <= cuadros; j++) {
        const aj = ajustesEn(t.clip, t.clip.entrada + (j / fps) * vel)
        const cosas: string[] = []
        if (animaColor) {
          const m = matrizColor(aj) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]
          CANALES.forEach((n, q) => cosas.push(`colorchannelmixer@ef${i} ${n} ${m[q].toFixed(4)}`))
        }
        if (animaBorroso) cosas.push(`gblur@ef${i} sigma ${sigma(aj).toFixed(2)}`, `gblur@ef${i} sigmaV ${sigma(aj).toFixed(2)}`)
        if (animaRgb) cosas.push(`rgbashift@ef${i} rh ${-pixelesRgb(aj.rgb, ancho)}`, `rgbashift@ef${i} bh ${pixelesRgb(aj.rgb, ancho)}`)
        if (animaLuz) cosas.push(`blend@luz${i} all_opacity ${Math.min(1, Math.max(0, aj.resplandor)).toFixed(3)}`)
        const orden = cosas.join(', ')
        if (orden !== antes) lineas.push(`${(j / fps).toFixed(4)} ${orden};`)
        antes = orden
      }
      const archivo = `ordenes-clip-${i}.txt`
      writeFileSync(join(carpeta, archivo), lineas.join(String.fromCharCode(10)), 'utf8')
      ordenes = `,sendcmd=f=${archivo}`
      sigmaInicial = sigma(inicial)
    }
    const m0 = animaColor ? (matrizColor(inicial) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]) : M
    const efectos =
      ordenes +
      (m0 ? `,format=gbrp,colorchannelmixer${animaColor ? `@ef${i}` : ''}=${CANALES.map((n, j) => `${n}=${m0[j].toFixed(4)}`).join(':')}` : '') +
      (a.invertir >= 0.5 ? ',format=gbrp,negate' : '') +
      cadenaRgb(animaRgb ? inicial.rgb : a.rgb, ancho, animaRgb ? `@ef${i}` : null) +
      (animaBorroso
        ? `,gblur@ef${i}=sigma=${sigmaInicial.toFixed(2)}`
        : a.desenfoque > 0.005
          ? `,gblur=sigma=${(a.desenfoque * DESENFOQUE_CLIP * ancho).toFixed(2)}`
          : '') +
      cadenaResplandor(animaLuz ? inicial.resplandor : a.resplandor, ancho, String(i), animaLuz)
    // Profundidad de campo: el fondo (profundidad 0) desenfocado si el foco está más cerca.
    const borroso = desenfoqueDeCampo(a, 0)
    const fondoBorroso = borroso > 0.005 ? `,gblur=sigma=${(borroso * DESENFOQUE_MAX * ancho).toFixed(2)}` : ''
    // El color tipo Lumetri (exposición, luces, sombras, blancos, negros, temperatura y tinte): la misma curva que el
    // monitor, en un archivo .cube que aplica lut1d antes del resto del color. El color se trabaja a 16 bits (en 8,
    // los tonos vecinos se juntaban y lo oscuro salía a manchas y escalones).
    // El LUT 3D del clip (con su intensidad ya mezclada en el archivo), antes del resto del color, como en el monitor.
    let lut3d = ''
    if (t.clip.lut && existsSync(join(carpeta, t.clip.lut.archivo))) {
      try {
        const base = leerCube(readFileSync(join(carpeta, t.clip.lut.archivo), 'utf8'))
        const archivo = `lut-clip-${i}.cube`
        writeFileSync(join(carpeta, archivo), escribirCube(mezclarLut(base, t.clip.lut.intensidad)), 'utf8')
        lut3d = `format=gbrp16le,lut3d=file=${archivo}:interp=trilinear,`
      } catch {
        // Un LUT que ya no se puede leer: el clip sale sin él (el editor ya avisó al cargarlo).
      }
    }
    const curvas = curvasDeClip(t.clip, a)
    let lut = ''
    if (CLAVES_CURVA_COLOR.some((k) => cl?.[k]?.length)) {
      // Con fotogramas clave en el color: la curva de cada tramo corto (hasta 120 por clip), cada una activa solo en su
      // tramo. Los tramos seguidos con la misma curva se juntan.
      const n = Math.min(120, Math.max(1, Math.ceil(largo * fps)))
      const tramosColor: { a: number; b: number; cubo: string | null }[] = []
      for (let k = 0; k < n; k++) {
        const t0 = (largo * k) / n
        const t1 = (largo * (k + 1)) / n
        const c = curvasDeClip(t.clip, ajustesEn(t.clip, fuenteEnClip(t.clip, (t0 + t1) / 2)))
        const cubo = c ? cuboDeCurvas(c) : null
        const previo = tramosColor[tramosColor.length - 1]
        if (previo && previo.cubo === cubo) previo.b = t1
        else tramosColor.push({ a: t0, b: t1, cubo })
      }
      const filtros = tramosColor
        .map((x, k) => {
          if (!x.cubo) return ''
          const archivo = `color-clip-${i}-${k}.cube`
          writeFileSync(join(carpeta, archivo), x.cubo, 'utf8')
          const fin = k === tramosColor.length - 1 ? '1' : `lt(t,${x.b.toFixed(4)})`
          return `,lut1d=file=${archivo}:interp=linear:enable='gte(t,${x.a.toFixed(4)})*${fin}'`
        })
        .join('')
      lut = filtros ? `,format=gbrp16le${filtros}` : ''
    } else if (curvas) {
      const archivo = `color-clip-${i}.cube`
      writeFileSync(join(carpeta, archivo), cuboDeCurvas(curvas), 'utf8')
      lut = `,format=gbrp16le,lut1d=file=${archivo}:interp=linear`
    }
    // El color por zonas (cambia solo un color): una LUT 3D, después del color del clip.
    let zona = ''
    if (zonaColorActiva(a)) {
      const archivo = `zona-color-${i}.cube`
      writeFileSync(join(carpeta, archivo), cuboDeZona(a), 'utf8')
      zona = `,format=gbrp16le,lut3d=file=${archivo}:interp=tetrahedral`
    }
    const crudo = `[${iv}:v]${f.tipo === 'video' && !videoMotor ? colorSinEtiqueta(f.ruta) : ''}${ritmo},fps=${fps},${lut3d}${zoom}${encuadreClip}${lento}${fondoBorroso},setsar=1${lut}${color}${zona}${efectos}`
    // Las zonas tapadas (una cara, una placa): cada una se recorta, se difumina o se pinta de negro y se pega en su sitio.
    let base = crudo
    // Las de modo «borrar» no se tapan aquí: el clip sin el objeto va encima como otra capa.
    const zonasT = (t.clip.zonas ?? []).filter((z) => z.modo !== 'borrar' && z.modo !== 'recortar')
    if (zonasT.length) {
      // Con un óvalo, el clip y su máscara llevan la misma matriz de color: si no, FFmpeg los iguala y cambia todo el cuadro.
      vid.push(`${crudo}${zonasT.some((z) => z.suave) ? `,${A_BT709},format=yuv420p` : ''}[zi${i}_0]`)
      zonasT.forEach((z, k) => {
        const r = zonaEnPixeles(zonaEn(z, t.clip.entrada), ancho, alto)
        const radio = Math.max(1, Math.floor((z.fuerza * Math.min(r.w, r.h)) / 5))
        const tapa = z.modo === 'negro' ? 'drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill' : `boxblur=lr=${radio}:lp=2:cr=${Math.max(1, Math.floor(radio / 2))}:cp=2`
        // Una zona que sigue algo: su recorte y su sitio cambian en cada cuadro (sendcmd, como las capas animadas).
        let ordenes = ''
        if (z.recorrido?.length) {
          const lineas: string[] = []
          let antes = ''
          for (let j = 0; j <= Math.ceil(largo * fps); j++) {
            const q = zonaEnPixeles(zonaEn(z, fuenteEnClip(t.clip, j / fps)), ancho, alto)
            const orden = `crop@zr${i}_${k} x ${q.x}, crop@zr${i}_${k} y ${q.y}, overlay@zo${i}_${k} x ${q.x}, overlay@zo${i}_${k} y ${q.y}`
            if (orden !== antes) lineas.push(`${(j / fps).toFixed(4)} ${orden};`)
            antes = orden
          }
          const archivo = `zona-${i}-${k}.txt`
          writeFileSync(join(carpeta, archivo), lineas.join(String.fromCharCode(10)), 'utf8')
          ordenes = `sendcmd=f=${archivo},`
        }
        // Borde suave: lo tapado lleva de transparencia un óvalo que se funde con lo de alrededor (el del monitor).
        let ovalo = ''
        if (z.suave) {
          const pesos = Buffer.alloc(r.w * r.h)
          for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) pesos[y * r.w + x] = Math.round(255 * pesoOvalo(x, y, r.w, r.h, z.suave))
          const mascara = `ovalo-${i}-${k}.pgm`
          writeFileSync(join(carpeta, mascara), Buffer.concat([Buffer.from(`P5 ${r.w} ${r.h} 255 `, 'latin1'), pesos]))
          vid.push(`movie=${mascara},format=gray,setparams=colorspace=bt709:range=tv[zm${i}_${k}]`)
          ovalo = `[zd${i}_${k}];[zd${i}_${k}][zm${i}_${k}]alphamerge`
        }
        vid.push(
          `[zi${i}_${k}]${ordenes}split[za${i}_${k}][zb${i}_${k}];[zb${i}_${k}]crop@zr${i}_${k}=${r.w}:${r.h}:${r.x}:${r.y},${tapa}${ovalo}[zc${i}_${k}];` +
            `[za${i}_${k}][zc${i}_${k}]overlay@zo${i}_${k}=${r.x}:${r.y}[zi${i}_${k + 1}]`
        )
      })
      base = `[zi${i}_${zonasT.length}]null`
    }
    // Con fotogramas clave en Transformar, la escala, la rotación y la posición cambian en cada cuadro.
    const movAnimado = Boolean(cl?.escala || cl?.posx || cl?.posy || cl?.giro)
    if (!hayMovimiento(a) && !movAnimado) vid.push(`${base}${ajustarCuadros},format=yuv420p,settb=AVTB[v${i}]`)
    else {
      // Recortar y transformar (como en Premiere): los bordes recortados quedan negros y la imagen, escalada, girada y
      // corrida, se pone sobre negro; lo que se sale del cuadro se pierde. El monitor hace lo mismo con CSS.
      const caja = (x: string, y: string, w: number, h: number) => (w > 0 && h > 0 ? `,drawbox=x=${x}:y=${y}:w=${w}:h=${h}:${conDebajo ? 'color=black@0:t=fill:replace=1' : 'color=black:t=fill'}` : '')
      // Con capas «Debajo», lo recortado queda transparente (en RGBA) para que se vea lo que hay por detrás.
      const px = (f: number, lado: number) => Math.round(f * lado)
      const recorte =
        caja('0', '0', px(a.recorteIzq, ancho), alto) +
        caja(String(ancho - px(a.recorteDer, ancho)), '0', px(a.recorteDer, ancho), alto) +
        caja('0', '0', ancho, px(a.recorteArr, alto)) +
        caja('0', String(alto - px(a.recorteAba, alto)), ancho, px(a.recorteAba, alto))
      const E = cl?.escala ? exprClave(cl.escala, Ft) : a.escala.toFixed(4)
      const PX = cl?.posx ? exprClave(cl.posx, Ft) : a.posx.toFixed(4)
      const PY = cl?.posy ? exprClave(cl.posy, Ft) : a.posy.toFixed(4)
      const G = cl?.giro ? exprClave(cl.giro, Ft) : a.giro.toFixed(3)
      const escala =
        cl?.escala || a.escala < 0.999
          ? `,scale=w='max(2,trunc(iw*(${E})/2)*2)':h='max(2,trunc(ih*(${E})/2)*2)'${cl?.escala ? ':eval=frame' : ''}`
          : ''
      const rad = (a.giro * Math.PI) / 180
      // Girando con claves: un lienzo fijo (la diagonal del cuadro) donde cabe a cualquier ángulo.
      const diagonal = Math.ceil(Math.hypot(ancho, alto) / 2) * 2
      const giro = cl?.giro
        ? `,pad=w=${diagonal}:h=${diagonal}:x='(ow-iw)/2':y='(oh-ih)/2':color=black@0:eval=frame,rotate=a='(${G})*PI/180':c=none:ow=${diagonal}:oh=${diagonal}`
        : Math.abs(a.giro) > 0.05
          ? `,rotate=${rad.toFixed(5)}:ow='rotw(${rad.toFixed(5)})':oh='roth(${rad.toFixed(5)})':c=none`
          : ''
      vid.push(`${base}${conDebajo ? ',format=rgba' : ''}${recorte},format=rgba${escala}${giro}[mv${i}]`)
      // Detrás del clip: el negro de siempre o, con capas «Debajo», lo que ellas pintan en este tramo (como el fondo en CapCut).
      if (conDebajo) bgClips.push({ i, inicio: t.inicio, largo })
      else vid.push(`color=c=black:s=${ancho}x${alto}:r=${fps}:d=${largo.toFixed(3)},format=rgba[mf${i}]`)
      vid.push(
        `[mf${i}][mv${i}]overlay=x='(W-w)/2+(${PX})*W':y='(H-h)/2+(${PY})*H':eval=frame:shortest=1${ajustarCuadros},format=yuv420p,settb=AVTB[v${i}]`
      )
    }
    if (conAudio) {
      // Con rampa, el sonido del clip se calla (como al reasignar el tiempo en Premiere).
      if (f.conAudio && !t.clip.mudo && !rampa) {
        // apad + atrim: cada tramo de audio dura exactamente lo que su video, o concat se desfasa.
        // El sonido del clip: sin ruido de fondo (afftdn), a su volumen y con sus fundidos de entrada y salida.
        // afftdn quita lo que queda por debajo de `nf` (dB): con más limpieza sube el umbral (−50 a −25) y la reducción (10 a 30 dB).
        // Sin «tn» (seguir el ruido): medido, con él no quitaba nada.
        const so = sonidoDe(t.clip)
        const sonido =
          (so.limpio > 0.005 ? `,afftdn=nr=${(10 + 20 * so.limpio).toFixed(1)}:nf=${(-50 + 25 * so.limpio).toFixed(1)}` : '') +
          // Mejorar la voz (graves que retumban fuera, compresión suave, presencia en 3 kHz), el ecualizador de 3 bandas
          // y el compresor: la misma cadena que oye el monitor (shared/timeline: cadenaSonido).
          filtrosSonido(so) +
          // Con fotogramas clave, el volumen sigue su curva (en el segundo de la fuente de cada muestra).
          (t.clip.clavesVolumen?.length
            ? `,volume=volume='${exprClave(t.clip.clavesVolumen, `(${t.clip.entrada.toFixed(3)}+t*${vel})`)}':eval=frame`
            : Math.abs(so.volumen - 1) > 0.005
              ? `,volume=${so.volumen.toFixed(3)}`
              : '') +
          (so.entra > 0.005 ? `,afade=t=in:st=0:d=${so.entra.toFixed(3)}` : '') +
          (so.sale > 0.005 ? `,afade=t=out:st=${Math.max(0, largo - so.sale).toFixed(3)}:d=${so.sale.toFixed(3)}` : '')
        partes.push(`[${iv}:a]asetpts=PTS-STARTPTS,${tempo}aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:${largo.toFixed(3)}${sonido}[a${i}]`)
      } else {
        // Una imagen o un video mudo: silencio de su misma duración.
        entradas.push('-f', 'lavfi', '-t', largo.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo')
        partes.push(`[${n++}:a]asetpts=PTS-STARTPTS,atrim=0:${largo.toFixed(3)}[a${i}]`)
      }
    }
  })
  const conMusica = Boolean(musica)
  // El «bus» de voz sale con este nombre: va a la mezcla con la música o directo a la salida.
  const bus = conMusica ? '[vozcat]' : '[aout]'
  // La imagen: los clips uno tras otro. Un clip con fundido entra encima del anterior, que se
  // queda congelado en su último cuadro esos segundos (tpad): la duración total no cambia.
  if (rapida) {
    // La imagen la hace la tarjeta aparte: aquí FFmpeg solo mezcla el sonido. Esta entrada guarda el sitio.
    entradas.push('-f', 'lavfi', '-t', '0.1', '-i', 'nullsrc=s=16x16')
    n++
  } else if (videoMotor) {
    // La pista de video pintada por el motor, cuadro a cuadro por la entrada estándar, en BT.709 4:2:0 como el resto:
    // en YUV ya viene así (lo convierte la tarjeta) y solo se etiqueta; en RGBA, el paso a 4:2:0 es el mismo en todas
    // las versiones de FFmpeg. El color, marcado a la izquierda (como lo marca H.264): sin marca, FFmpeg 9.1 lo corre
    // medio píxel al poner encima rótulos o capas.
    const enYuv = Boolean(motor?.yuv)
    entradas.push('-f', 'rawvideo', '-pix_fmt', enYuv ? 'yuv420p' : 'rgba', '-s', `${ancho}x${alto}`, '-r', String(fps), '-i', 'pipe:0')
    const ubicacion = haySetparamsUbicacionColor() ? ',setparams=chroma_location=left' : ''
    partes.push(
      `[${n++}:v]${enYuv ? 'setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv' : A_BT709},format=yuv420p${ubicacion},setpts=PTS-STARTPTS,fps=${fps},settb=AVTB[vcat]`
    )
  } else if (lista.some((t, i) => i > 0 && t.clip.fundido)) {
    let previo = '[v0]'
    let acumulado = lista[0].fin - lista[0].inicio
    lista.forEach((t, i) => {
      if (i === 0) return
      const salida = i === lista.length - 1 ? '[vcat]' : `[vx${i}]`
      const d = t.clip.fundido
      if (d) {
        partes.push(`${previo}tpad=stop_mode=clone:stop_duration=${d.toFixed(3)}[vp${i}]`)
        const id = t.clip.transicion ?? 'fundido'
        const pedida = TRANSICIONES.find((x) => x.id === id)?.xfade ?? 'fade'
        // Un FFmpeg viejo sin esa transición: tapar y destapar se hacen empujando, y las demás con un fundido.
        const xf = hayTransicionXfade(pedida) ? pedida : /^(cover|reveal)/.test(pedida) ? pedida.replace(/^(cover|reveal)/, 'slide') : 'fade'
        const conFiltros = xf === 'custom' && id !== 'nube' && id !== 'onda' && TRANSICIONES_PROPIAS.includes(id as TransicionPropia) && t.fin - t.inicio > d + 0.05
        if (conFiltros) {
          // Giro y empujar rápido: la transición hecha con filtros (filtrosPropia, la misma cuenta del motor) a partir
          // del cuadro quieto del anterior y del principio del que entra, puesta en lugar de ese principio; xfade solo
          // la pone en su sitio (sin mezclar: su expresión deja el que entra tal cual).
          const D = d.toFixed(3)
          partes.push(
            `[vp${i}]split[vpa${i}][vpb${i}]`,
            // Los dos con los mismos tiempos (cuadro a cuadro): con los que traen (33333 y 33334 µs) no coinciden,
            // y blend y hstack sacarían un cuadro por cada uno (el doble: la transición, a media velocidad).
            `[vpb${i}]trim=start=${acumulado.toFixed(3)},setpts=N/(${fps}*TB)[tra${i}]`,
            `[v${i}]split[vba${i}][vbb${i}]`,
            `[vba${i}]trim=end=${D},setpts=N/(${fps}*TB)[trb${i}]`,
            `[vbb${i}]trim=start=${D},setpts=PTS-STARTPTS[vresto${i}]`,
            ...filtrosPropia(id as TransicionPropia, `[tra${i}]`, `[trb${i}]`, `[trh${i}]`, d, ancho, alto, String(i)),
            `[trh${i}][vresto${i}]concat=n=2:v=1:a=0[vnuevo${i}]`,
            `[vpa${i}][vnuevo${i}]xfade=transition=custom:expr='B':duration=${D}:offset=${acumulado.toFixed(3)}${salida}`
          )
        } else if (xf === 'squeezev' && process.platform === 'win32') {
          // Igual que en analizar.py. FFmpeg 9.0 en Windows puede cerrarse en squeezev.
          // Intercambiamos los ejes de ambos clips y los restauramos tras el efecto.
          partes.push(
            `[vp${i}]transpose=cclock_flip[sqa${i}]`,
            `[v${i}]transpose=cclock_flip[sqb${i}]`,
            `[sqa${i}][sqb${i}]xfade=transition=squeezeh:duration=${d.toFixed(3)}:offset=${acumulado.toFixed(3)},transpose=cclock_flip${salida}`
          )
        } else {
          // La nube y la onda no son de FFmpeg: son fórmulas propias (las mismas del monitor) con la transición «custom».
          // (Un giro o un empujar rápido en un clip más corto que su transición, por si acaso, se funde.)
          const tipo = xf !== 'custom' ? xf : id === 'mosaico-azul' ? `custom:expr='${exprMosaico(ancho, alto)}'` : id === 'nube' ? `custom:expr='${EXPR_NUBE}'` : id === 'onda' ? `custom:expr='${exprOnda()}'` : 'fade'
          partes.push(`[vp${i}][v${i}]xfade=transition=${tipo}:duration=${d.toFixed(3)}:offset=${acumulado.toFixed(3)}${salida}`)
        }
      } else {
        partes.push(`${previo}[v${i}]concat=n=2:v=1:a=0${salida}`)
      }
      previo = salida
      acumulado += t.fin - t.inicio
    })
  } else {
    partes.push(`${lista.map((_, i) => `[v${i}]`).join('')}concat=n=${lista.length}:v=1:a=0[vcat]`)
  }
  const sueltos = frases.length + efectos.length
  if (conAudio) partes.push(`${lista.map((_, i) => `[a${i}]`).join('')}concat=n=${lista.length}:v=0:a=1${sueltos ? '[clipsa]' : bus}`)
  if (sueltos) {
    const etiquetas: string[] = conAudio ? ['[clipsa]'] : []
    frases.forEach((v, i) => {
      entradas.push('-i', join(carpeta, v.archivo))
      partes.push(
        // Su tramo del archivo (si se dividió o recortó), a su volumen y en su segundo.
        `[${n++}:a]${v.desde !== undefined || v.largo !== undefined ? `atrim=start=${(v.desde ?? 0).toFixed(3)}:duration=${v.duracion.toFixed(3)},asetpts=PTS-STARTPTS,` : ''}aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${(v.volumen ?? 1).toFixed(3)}${fundidoValido(v.entra, v.duracion) > 0.005 ? `,afade=t=in:st=0:d=${fundidoValido(v.entra, v.duracion).toFixed(3)}` : ''}${fundidoValido(v.sale, v.duracion) > 0.005 ? `,afade=t=out:st=${Math.max(0, v.duracion - fundidoValido(v.sale, v.duracion)).toFixed(3)}:d=${fundidoValido(v.sale, v.duracion).toFixed(3)}` : ''},adelay=${Math.round(v.inicio * 1000)}:all=1[fr${i}]`
      )
      etiquetas.push(`[fr${i}]`)
    })
    efectos.forEach((s, i) => {
      entradas.push('-i', join(carpeta, s.archivo))
      partes.push(
        // Su tramo del archivo (recortado por los bordes), a su volumen y en su segundo.
        `[${n++}:a]atrim=start=${(s.desde ?? 0).toFixed(3)}:duration=${s.duracion.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${(s.volumen ?? VOLUMEN_SONIDO).toFixed(3)}${fundidoValido(s.entra, s.duracion) > 0.005 ? `,afade=t=in:st=0:d=${fundidoValido(s.entra, s.duracion).toFixed(3)}` : ''}${fundidoValido(s.sale, s.duracion) > 0.005 ? `,afade=t=out:st=${Math.max(0, s.duracion - fundidoValido(s.sale, s.duracion)).toFixed(3)}:d=${fundidoValido(s.sale, s.duracion).toFixed(3)}` : ''},adelay=${Math.round(s.inicio * 1000)}:all=1[ef${i}]`
      )
      etiquetas.push(`[ef${i}]`)
    })
    partes.push(`${etiquetas.join('')}amix=inputs=${etiquetas.length}:duration=longest:normalize=0,asetpts=N/SR/TB,apad,atrim=0:${duracion.toFixed(3)}${bus}`)
  }
  // Lo que va encima (imágenes, logos, íconos, tomas de apoyo): cada capa en su sitio, su tamaño y
  // su entrada, igual que en el monitor. Va debajo de los rótulos.
  let capaBase = '[vcat]'
  // Con las capas del motor, los textos «detrás» ya vienen pintados en el video (debajo de ellas).
  if (capasTexto.detras && !(videoMotor && capasMotor)) {
    ponerTextos('[vcat]', capasTexto.detras, '[vcatTxDetras]')
    capaBase = '[vcatTxDetras]'
  }
  if (assDetras) {
    partes.push(`${capaBase}subtitles=${assDetras}${letrasEn(carpeta) ? ':fontsdir=fuentes' : ''}[vcatDetras]`)
    capaBase = '[vcatDetras]'
  }
  // En el orden de sus pistas: las de una pista más alta se pintan después (tapan a las de abajo).
  // Con el motor, las capas ya vienen pintadas en el video.
  const capas = videoMotor && capasMotor ? [] : capasEnOrden((timeline.capas ?? []).filter((c) => !esDebajo(c) && fuenteDe(c.fuente)))
  /**
   * Pone `lista` (capas ya en orden) sobre `baseInicial` y devuelve la etiqueta del resultado. `desfase` y `sufijo` evitan que
   * se repitan las etiquetas cuando se llama dos veces (las de encima y las de «Debajo»).
   */
  const componerCapas = (lista: CapaTL[], baseInicial: string, desfase: number, sufijo: string): string => {
    let capaBase = baseInicial
    // FFmpeg pone las capas en píxeles enteros: una que se mueve o crece despacio temblaría. Con alguna así,
    // se compone al doble de tamaño y luego se reduce (medio píxel de paso, imperceptible).
    const sup = lista.some((c) => c.fin || c.claves || c.giro || c.bucle || c.profundidad != null || (c.entrada && !['pop', 'fundido', 'despliegue'].includes(c.entrada))) ? 2 : 1
    const anchoC = ancho * sup
    const altoC = alto * sup
    if (sup > 1) {
      partes.push(`${capaBase}scale=${anchoC}:${altoC}:flags=bicubic[vcatSup${sufijo}]`)
      capaBase = `[vcatSup${sufijo}]`
    }
    lista.forEach((c, i0) => {
      // Las etiquetas y los archivos de cada capa llevan su número (el de las de «Debajo» sigue al de las de encima).
      const i = i0 + desfase
      const f = fuenteDe(c.fuente)!
      // La entrada, dos cuadros más larga que la capa: con un principio o un final entre dos cuadros, su último cuadro
      // se acababa antes y se veía un instante lo de debajo. Cuándo acaba lo dice `enable` (como el monitor: t < fin).
      const largoEntrada = (c.duracion + 2 / fps).toFixed(3)
      if (f.tipo === 'imagen') entradas.push('-loop', '1', '-framerate', String(fps), '-t', largoEntrada, '-i', f.ruta)
      // Un clip encima se repite si la capa dura más que él; el de WebM, con libvpx para que conserve su transparencia.
      else entradas.push('-stream_loop', '-1', ...(/\.webm$/i.test(f.ruta) ? ['-c:v', 'libvpx-vp9'] : []), '-ss', (c.desde ?? 0).toFixed(3), '-t', largoEntrada, '-i', f.ruta)
      const k = n++
      // Lo mismo que estadoCapa (el monitor), en expresiones de FFmpeg: `T` es el segundo de la capa.
      const ex = expresionesCapa(c, referenciaParalaje(timeline, c))
      const en = (expr: string, T: string) => expr.replace(/T/g, T)
      // La entrada y la salida que se funden (las mismas de animacionCapa).
      const de = durEntradaCapa(c)
      const ds = durSalidaCapa(c)
      const fundido =
        (c.entrada === 'fundido' ? `,fade=t=in:st=0:d=${n3(de)}:alpha=1` : c.entrada === 'pop' ? `,fade=t=in:st=0:d=${n3((0.08 * de) / 0.24)}:alpha=1` : '') +
        (c.salida === 'fundido'
          ? `,fade=t=out:st=${n3(Math.max(0, finReal(c) - ds))}:d=${n3(ds)}:alpha=1`
          : c.salida === 'encoger'
            ? `,fade=t=out:st=${n3(Math.max(0, finReal(c) - 0.08))}:d=0.08:alpha=1`
            : '')
      // Con giro, la capa va en un lienzo cuadrado fijo (lo que ocupa en su punto más grande y girada).
      // El punto de anclaje: la capa gira y crece alrededor de él, así que también va en el lienzo (aunque no gire).
      const ancla = anclaDe(c)
      const gira = Boolean(c.giro) || Boolean(c.fin?.giro) || Boolean(c.claves?.giro) || Boolean(ancla) || c.bucle?.tipo === 'balanceo'
      // Lo más grande que llega a ser (también por sus fotogramas clave).
      const anchoMax = Math.max(c.ancho, c.fin?.ancho ?? 0, ...(c.claves?.ancho ?? []).map((x) => x.v))
      // Esquinas, borde y sombra: la capa se trabaja a un tamaño fijo (el más grande que llega a tener) y luego se escala.
      const marco = c.redondeo || c.borde || c.sombraCapa ? prepararMarco(c, i, Math.max(64, Math.round(anchoC * anchoMax)), aspectoDe(c.fuente), carpeta, fps) : null
      for (const png of marco?.imagenes ?? []) entradas.push('-loop', '1', '-framerate', String(fps), '-t', largoEntrada, '-i', png)
      const indicesMarco = (marco?.imagenes ?? []).map(() => n++)
      const K = marco?.K ?? 1
      const lado = Math.ceil((anchoC * anchoMax * K * 1.17 * Math.hypot(1, aspectoDe(c.fuente)) + 4) / 2) * 2
      // Con anclaje, el lienzo pone ese punto en su centro (por eso es el doble de grande: la capa puede quedar toda a un lado).
      const ladoLienzo = ancla ? lado * 2 : lado
      const giro = gira
        ? `,pad=w=${ladoLienzo}:h=${ladoLienzo}:x='${ancla ? `ow/2-${n3(ancla.x)}*iw` : '(ow-iw)/2'}':y='${ancla ? `oh/2-${n3(ancla.y)}*ih` : '(oh-ih)/2'}':color=black@0:eval=frame,rotate=a='(${en(ex.giro, 't')})*PI/180':c=none:ow=${ladoLienzo}:oh=${ladoLienzo}`
        : ''
      // La opacidad y el desenfoque animados: FFmpeg recibe su valor en cada cuadro (sendcmd), sin calcular píxel a píxel.
      const animados = ordenesCapa(carpeta, timeline, c, i, fps, anchoC)
      // Chroma key: el color elegido pasa a transparente (chromakey) y se le quita el derrame (lut3d), antes de escalar.
      // `chromakey` escribe su máscara en el alfa sin mirar el de la capa: el alfa final es el original por la máscara
      // (lo que ya era transparente, una foto recortada, sigue transparente).
      let inicioCapa = `[${k}:v]${f.tipo === 'imagen' ? '' : colorSinEtiqueta(f.ruta)}setpts=PTS-STARTPTS,fps=${fps},format=rgba${filtroDespliegue(c)}`
      // (Una exportación de solo audio no pinta video: no hace falta el chroma.)
      // El color pasa por normalizarCroma aquí también: a la cadena de FFmpeg solo llega un #rrggbb válido, venga la timeline de donde venga (también la vista previa).
      const cromaValido = normalizarCroma(c.croma)
      if (cromaValido && !opciones.soloAudio) {
        let cubo: string | null = null
        if (hayDerrame(cromaValido)) {
          cubo = `croma-${i}.cube`
          writeFileSync(join(carpeta, cubo), cuboDeDerrame(cromaValido), 'utf8')
        }
        partes.push(`${inicioCapa},split[cro1_${i}][cro2_${i}]`)
        partes.push(`[cro1_${i}]alphaextract[cro3_${i}]`)
        partes.push(`[cro2_${i}]null${filtrosCroma(cromaValido, cubo)},split[cro4_${i}][cro5_${i}]`)
        partes.push(`[cro4_${i}]alphaextract[cro6_${i}]`)
        partes.push(`[cro3_${i}][cro6_${i}]blend=all_mode=multiply:shortest=1[cro7_${i}]`)
        partes.push(`[cro5_${i}][cro7_${i}]alphamerge[croF_${i}]`)
        inicioCapa = `[croF_${i}]format=rgba`
      }
      // Volteada (espejo) y recortada: lo recortado queda transparente, con la capa del mismo tamaño (como el monitor).
      const voltear = `${c.voltearH ? ',hflip' : ''}${c.voltearV ? ',vflip' : ''}`
      const rc = c.recorte
      const recorte = rc
        ? [
            rc.izq > 0 ? `drawbox=x=0:y=0:w='ceil(iw*${rc.izq})':h=ih:color=black@0:t=fill:replace=1` : '',
            rc.der > 0 ? `drawbox=x='iw-ceil(iw*${rc.der})':y=0:w='ceil(iw*${rc.der})':h=ih:color=black@0:t=fill:replace=1` : '',
            rc.arriba > 0 ? `drawbox=x=0:y=0:w=iw:h='ceil(ih*${rc.arriba})':color=black@0:t=fill:replace=1` : '',
            rc.abajo > 0 ? `drawbox=x=0:y='ih-ceil(ih*${rc.abajo})':w=iw:h='ceil(ih*${rc.abajo})':color=black@0:t=fill:replace=1` : ''
          ]
            .filter(Boolean)
            .map((x) => `,${x}`)
            .join('')
        : ''
      // El fundido va antes de escalar: con «pop» o fotogramas clave el tamaño cambia en cada cuadro, y desde FFmpeg 9
      // `fade` no acepta cuadros que cambian de tamaño («Frame size or format changed without filter graph
      // reinitialization»). Da lo mismo antes que después: solo multiplica la transparencia.
      const despues = `${giro}${animados.opacidad}${animados.desenfoque ?? desenfoque(desenfoqueCapa(timeline, c), anchoC)},setpts=PTS+${c.inicio.toFixed(3)}/TB[capa${i}]`
      // Pegada a una superficie: la capa estirada al cuadro entero (con un borde transparente) y deformada hasta sus
      // esquinas en cada cuadro (perspective), puesta en 0,0. Su desenfoque, sin margen: el lienzo ya es el cuadro.
      const pegada = c.esquinas && !opciones.soloAudio ? perspectivaCapa(c, anchoC, altoC, aspectoDe(c.fuente), fps) : null
      if (pegada) {
        const borroso = animados.desenfoque
          ? animados.desenfoque.replace(/,pad=[^,]*/, '')
          : desenfoque(desenfoqueCapa(timeline, c), anchoC).replace(/,pad=[^,]*/, '')
        partes.push(
          `${inicioCapa}${animados.ordenes}${voltear}${fundido},scale=${pegada.w}:${pegada.h}:flags=bicubic${recorte},pad=w=iw+${2 * pegada.borde}:h=ih+${2 * pegada.borde}:x=${pegada.borde}:y=${pegada.borde}:color=black@0,scale=${anchoC}:${altoC}:flags=bicubic,${pegada.filtro},format=rgba${animados.opacidad}${borroso},setpts=PTS+${c.inicio.toFixed(3)}/TB[capa${i}]`
        )
      } else if (!marco) {
        partes.push(
          `${inicioCapa}${animados.ordenes}${voltear}${fundido},scale=w='max(2,trunc(${anchoC}*${en(ex.ancho, 't')}*${en(ex.escala, 't')}/2)*2)':h=-2:eval=frame:flags=bicubic${recorte}${despues}`
        )
      } else {
        // A su tamaño de trabajo, volteada y recortada; con sus esquinas, su borde y su sombra; y luego a su tamaño.
        partes.push(`${inicioCapa}${animados.ordenes}${voltear},scale=${marco.W}:${marco.H}:flags=bicubic${recorte}[mpre${i}]`)
        let etiqueta = `mpre${i}`
        let j = 0
        if (marco.mascara) {
          const km = indicesMarco[j++]
          partes.push(`[mpre${i}]split[mb1_${i}][mb2_${i}]`)
          partes.push(`[mb1_${i}]alphaextract[mal${i}]`)
          partes.push(`[${km}:v]format=gray[mmk${i}]`)
          partes.push(`[mal${i}][mmk${i}]blend=all_mode=multiply:shortest=1[mal2_${i}]`)
          partes.push(`[mb2_${i}][mal2_${i}]alphamerge[mred${i}]`)
          etiqueta = `mred${i}`
        }
        if (marco.anillo) {
          const kr = indicesMarco[j++]
          partes.push(`[${kr}:v]format=rgba[man${i}]`)
          partes.push(`[${etiqueta}][man${i}]overlay=format=auto:shortest=1,format=rgba[mbor${i}]`)
          etiqueta = `mbor${i}`
        }
        if (marco.sombra) {
          const s = marco.sombra
          partes.push(`[${etiqueta}]pad=w=iw+${2 * s.margen}:h=ih+${2 * s.margen}:x=${s.margen}:y=${s.margen}:color=black@0,split[mq1_${i}][mq2_${i}]`)
          partes.push(
            `[mq1_${i}]lutrgb=r=${s.r}:g=${s.g}:b=${s.b},gblur=sigma=${n3(s.sigma)},colorchannelmixer=aa=${SOMBRA_CAPA.opacidad},pad=w=iw+${s.corre}:h=ih+${s.corre}:x=${s.corre}:y=${s.corre}:color=black@0,crop=w=iw-${s.corre}:h=ih-${s.corre}:x=0:y=0[msh${i}]`
          )
          partes.push(`[msh${i}][mq2_${i}]overlay=format=auto,format=rgba[msom${i}]`)
          etiqueta = `msom${i}`
        }
        partes.push(`[${etiqueta}]format=rgba${fundido},scale=w='max(2,trunc(${anchoC}*${en(ex.ancho, 't')}*${en(ex.escala, 't')}*${n3(K)}/2)*2)':h=-2:eval=frame:flags=bicubic${despues}`)
      }
      const salida = `[conCapa${i}]`
      const T = `(t-${c.inicio.toFixed(3)})`
      // Con anclaje, el lienzo está centrado en ese punto: donde queda al medir la capa por su ancho (sin su escala, que crece desde él).
      const dx = ancla ? `+${n3(ancla.x - 0.5)}*${anchoC}*${en(ex.ancho, T)}` : ''
      const dy = ancla ? `+${n3(ancla.y - 0.5)}*${anchoC}*${en(ex.ancho, T)}*${n3(aspectoDe(c.fuente))}` : ''
      const enSuTramo = `enable='gte(t,${c.inicio.toFixed(3)})*lt(t,${(c.inicio + c.duracion - 0.0005).toFixed(4)})'`
      const donde = `${pegada ? 'x=0:y=0' : `x='${anchoC}*${en(ex.x, T)}${dx}-w/2':y='${altoC}*${en(ex.y, T)}${dy}-h/2'`}:eval=frame:eof_action=pass:${enSuTramo}`
      // Cristal de un gráfico por capas: lo de debajo se desenfoca donde están sus cristales (el dibujo no puede: es una
      // imagen aparte). Una máscara con las zonas sigue a la capa (el mismo volteo, fundido, tamaño, giro y sitio).
      const zonas = c.grafico && f.tipo === 'imagen' && !opciones.soloAudio && !pegada ? zonasCristal(c.grafico) : []
      if (zonas.length) {
        const Wm = par(Math.max(64, Math.round(anchoC * anchoMax)))
        const Hm = par(Math.max(2, Math.round(Wm * aspectoDe(c.fuente))))
        entradas.push('-loop', '1', '-framerate', String(fps), '-t', largoEntrada, '-i', mascaraCristal(zonas, Wm, Hm, join(carpeta, `cristal-capa-${i}.png`)))
        const km = n++
        const sigma = Math.max(...zonas.map((z) => z.desenfoque)) * anchoC * c.ancho
        const entre = enSuTramo
        partes.push(
          `[${km}:v]setpts=PTS-STARTPTS,fps=${fps},format=rgba${voltear}${fundido},scale=w='max(2,trunc(${anchoC}*${en(ex.ancho, 't')}*${en(ex.escala, 't')}/2)*2)':h=-2:eval=frame:flags=bicubic${recorte}${giro},setpts=PTS+${c.inicio.toFixed(3)}/TB[crk${i}]`
        )
        partes.push(`color=c=black@0:s=${anchoC}x${altoC}:r=${fps}:d=${duracion.toFixed(3)},format=rgba[crz${i}]`)
        partes.push(`[crz${i}][crk${i}]overlay=${donde}:format=auto,format=rgba,alphaextract[cra${i}]`)
        partes.push(`${capaBase}split[cr1_${i}][cr2_${i}]`)
        partes.push(`[cr1_${i}]gblur=sigma=${n3(Math.min(200, sigma))}:${entre},format=rgba[crb${i}]`)
        partes.push(`[crb${i}][cra${i}]alphamerge[crm${i}]`)
        partes.push(`[cr2_${i}][crm${i}]overlay=format=auto:eof_action=pass[crf${i}]`)
        capaBase = `[crf${i}]`
      }
      const modo = c.fusion ? MODOS_FUSION.find((m) => m.id === c.fusion) : undefined
      if (!modo) partes.push(`${capaBase}[capa${i}]overlay=${donde}${salida}`)
      else {
        // Modo de fusión: la capa en un lienzo transparente del tamaño del cuadro, mezclada con lo de debajo (blend) y
        // puesta encima solo donde está la capa (su transparencia), como mix-blend-mode en el monitor.
        partes.push(`color=c=black@0:s=${anchoC}x${altoC}:r=${fps}:d=${duracion.toFixed(3)},format=rgba[lz${i}]`)
        partes.push(`[lz${i}][capa${i}]overlay=${donde}:format=auto,format=rgba,split[ca${i}][cb${i}]`)
        partes.push(`[cb${i}]alphaextract[cm${i}]`)
        partes.push(`${capaBase}split[ba${i}][bb${i}]`)
        partes.push(`[ba${i}]format=gbrp[bg${i}]`)
        partes.push(`[ca${i}]format=gbrp[tg${i}]`)
        partes.push(`[bg${i}][tg${i}]blend=all_mode=${modo.ffmpeg}:shortest=1,format=rgba[bl${i}]`)
        partes.push(`[bl${i}][cm${i}]alphamerge[bm${i}]`)
        partes.push(`[bb${i}][bm${i}]overlay=eof_action=pass:format=auto${salida}`)
      }
      capaBase = salida
    })
    if (sup > 1) {
      partes.push(`${capaBase}scale=${ancho}:${alto}:flags=area[capasJuntas${sufijo}]`)
      capaBase = `[capasJuntas${sufijo}]`
    }
    return capaBase
  }
  capaBase = componerCapas(capas, capaBase, 0, '')
  if (bgClips.length) {
    // El fondo de los clips con Transformar: las capas «Debajo» sobre negro, componidas igual que las de encima, y de ahí su tramo a cada clip.
    const debajo = capasEnOrden((timeline.capas ?? []).filter((c) => esDebajo(c) && fuenteDe(c.fuente)))
    partes.push(`color=c=black:s=${ancho}x${alto}:r=${fps}:d=${duracion.toFixed(3)},format=yuv420p[vbajoBase]`)
    const bajo = debajo.length ? componerCapas(debajo, '[vbajoBase]', capas.length, 'Bajo') : '[vbajoBase]'
    partes.push(`${bajo}split=${bgClips.length}${bgClips.map((x) => `[vbd${x.i}]`).join('')}`)
    for (const x of bgClips) partes.push(`[vbd${x.i}]trim=start=${x.inicio.toFixed(3)}:duration=${x.largo.toFixed(3)},setpts=PTS-STARTPTS,fps=${fps},format=rgba[mf${x.i}]`)
  }
  // Las capas de ajuste: en su tramo, el color y el desenfoque valen para el video y las capas (no para los textos).
  for (const [k, x] of (timeline.ajustesCapa ?? []).entries()) {
    const aj = ajustesDeCapa(x)
    const en = `enable='between(t,${x.inicio.toFixed(3)},${(x.inicio + x.duracion).toFixed(3)})'`
    let cadena = ''
    const curvasAj = curvasColor(aj)
    if (curvasAj) {
      const archivo = `ajuste-${k}.cube`
      writeFileSync(join(carpeta, archivo), cuboDeCurvas(curvasAj), 'utf8')
      // A 16 bits: oscurecer en 8 bits juntaba tonos vecinos y en lo oscuro y las texturas salían manchas y escalones
      // (el kit lo hace con más precisión). Al volver a 8 bits, FFmpeg reparte el redondeo (tramado).
      cadena += `format=gbrp16le,lut1d=file=${archivo}:interp=linear:${en},`
    }
    if (aj.brillo !== 0 || aj.contraste !== 1 || aj.saturacion !== 1)
      cadena += `${curvasAj ? 'format=yuv444p,' : ''}eq=brightness=${aj.brillo.toFixed(3)}:contrast=${aj.contraste.toFixed(3)}:saturation=${aj.saturacion.toFixed(3)}:${en},`
    if (aj.desenfoque > 0.005) cadena += `gblur=sigma=${(aj.desenfoque * DESENFOQUE_CLIP * ancho).toFixed(2)}:${en},`
    if (!cadena) continue
    partes.push(`${capaBase}${cadena}format=yuv420p[ajuste${k}]`)
    capaBase = `[ajuste${k}]`
  }
  // Los filtros (grano, polvo, trama, viñeta, parpadeo), de todo el video o los propios de cada clip en su tramo: por
  // encima de los rótulos (también los gastan, como en el kit) y por debajo de los subtítulos, que se leen nítidos.
  const conFiltros = tramosFiltros(timeline)
  if (conFiltros.length && !rapida) {
    if (capasTexto.rotulos) {
      ponerTextos(capaBase, capasTexto.rotulos, '[conRotulosMotor]')
      capaBase = '[conRotulosMotor]'
    }
    if (assBajoFiltros) {
      partes.push(`${capaBase}subtitles=${assBajoFiltros}${letrasEn(carpeta) ? ':fontsdir=fuentes' : ''}[conRotulos]`)
      capaBase = '[conRotulos]'
    }
    // Un solo juego para todo lo exportado: sin ventanas de tiempo. Si no, cada tramo con su `enable` (la timeline de un
    // tramo exportado ya empieza en 0: soloTramo).
    const todo = conFiltros.length === 1 && conFiltros[0].inicio <= 0.001 && conFiltros[0].fin >= duracion - 0.001
    for (const [k, f] of conFiltros.entries()) {
      const a = Math.max(0, f.inicio)
      const b = Math.min(duracion, f.fin)
      if (!todo && b - a < 0.001) continue
      partes.push(...filtrosFfmpeg(f.filtros, capaBase, `[filtrado${k}]`, ancho, alto, fps, duracion, todo ? undefined : { desde: a, hasta: b, sufijo: String(k) }))
      capaBase = `[filtrado${k}]`
    }
  }
  // La portada también en el primer cuadro (las redes lo toman de miniatura): encima, un solo cuadro.
  const portada = portadaDe(timeline, carpeta)
  const conPortadaAlInicio = Boolean(portada && timeline.portada?.alInicio && !conTramo && !opciones.soloAudio)
  const finalVideo = conPortadaAlInicio ? '[vprePortada]' : '[vout]'
  const textosArriba = capasTexto.subtitulos ?? capasTexto.todos
  if (textosArriba) {
    ponerTextos(capaBase, textosArriba, '[conTextosMotor]')
    capaBase = '[conTextosMotor]'
  }
  if (!rapida) partes.push(ass ? `${capaBase}subtitles=${ass}${letrasEn(carpeta) ? ':fontsdir=fuentes' : ''}${finalVideo}` : `${capaBase}null${finalVideo}`)
  if (conPortadaAlInicio) {
    entradas.push('-loop', '1', '-framerate', String(fps), '-t', '0.5', '-i', portada!)
    const k = n++
    partes.push(`[${k}:v]scale=${ancho}:${alto}:flags=lanczos,setsar=1,format=yuva420p[imgPortada]`)
    partes.push(`[vprePortada][imgPortada]overlay=0:0:enable='lt(t,${(0.5 / fps).toFixed(5)})':eof_action=pass:format=auto[vout]`)
  }

  if (musica) {
    // La música se repite (-stream_loop) y se corta a la duración, con fundido de salida.
    const m = n++
    entradas.push('-stream_loop', '-1', '-i', musica.ruta)
    const formato = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'
    // Sube al empezar (si se eligió) y baja al terminar (1,5 s si no se eligió otra cosa), como en el monitor.
    const sube = musica.entra > 0.01 ? `,afade=t=in:st=0:d=${Math.min(musica.entra, duracion).toFixed(3)}` : ''
    const baja = musica.sale > 0.01 ? `,afade=t=out:st=${Math.max(0, duracion - musica.sale).toFixed(3)}:d=${Math.min(musica.sale, duracion).toFixed(3)}` : ''
    const final = `volume=${musica.volumen.toFixed(3)}${sube}${baja}[mus]`
    if (musica.tramos) {
      // (Tras la mezcla, asetpts=N/SR/TB: con un solo trozo, atrim se comería el silencio que puso adelay.)
      // En trozos (como clips de audio): cada uno, su tramo de la música repetida, en su segundo, con un fundido
      // cortito en los bordes para que el corte no chasquee. Igual que en el monitor.
      const k = musica.tramos.length
      partes.push(`[${m}:a]${formato}${k > 1 ? `,asplit=${k}${musica.tramos.map((_, i) => `[mt${i}]`).join('')}` : '[mt0]'}`)
      musica.tramos.forEach((t, i) => {
        const borde = Math.min(0.03, t.duracion / 4).toFixed(3)
        partes.push(
          `[mt${i}]atrim=start=${(t.desde ?? 0).toFixed(3)}:duration=${t.duracion.toFixed(3)},asetpts=PTS-STARTPTS,` +
            `afade=t=in:d=${borde},afade=t=out:st=${Math.max(0, t.duracion - Number(borde)).toFixed(3)}:d=${borde},adelay=${Math.round(t.inicio * 1000)}:all=1[mtr${i}]`
        )
      })
      partes.push(`${musica.tramos.map((_, i) => `[mtr${i}]`).join('')}amix=inputs=${k}:duration=longest:normalize=0,asetpts=N/SR/TB,apad,atrim=0:${duracion.toFixed(3)},${final}`)
    } else partes.push(`[${m}:a]${formato},atrim=0:${duracion.toFixed(3)},asetpts=PTS-STARTPTS,${final}`)
    const envolvente = musica.ducking ? envolventeDucking(timeline, proyecto) : null
    if (!hayBus) partes.push('[mus]anull[aout]')
    else if (envolvente) {
      // Ducking exacto: baja en los tramos con voz de la transcripción, como en el monitor.
      partes.push(`[mus]volume=volume='${envolvente}':eval=frame[musbaja]`)
      partes.push(`[vozcat]${formato}[voz]`)
      partes.push('[voz][musbaja]amix=inputs=2:duration=first:normalize=0[aout]')
    } else if (musica.ducking) {
      // Sin transcripción: la voz comprime a la música mientras suena (unos 6 dB, como DUCKING_FACTOR; más la deja muda).
      partes.push(`[vozcat]${formato},asplit=2[voz][llave]`)
      partes.push('[mus][llave]sidechaincompress=threshold=0.05:ratio=2:attack=15:release=350[musbaja]')
      partes.push('[voz][musbaja]amix=inputs=2:duration=first:normalize=0[aout]')
    } else {
      partes.push(`[vozcat]${formato}[voz]`)
      partes.push('[voz][mus]amix=inputs=2:duration=first:normalize=0[aout]')
    }
  }
  const salidaAudio = hayBus || conMusica
  // Volumen normalizado para redes (−14 LUFS, picos por debajo de −1.5 dB), como piden YouTube, Instagram y TikTok.
  const audioFinal = salidaAudio && opciones.normalizar ? '[afin]' : '[aout]'
  // Al final, un limitador a cuatro veces la frecuencia (ve los picos entre muestras): comprimir en AAC los sube hasta
  // 1.5 dB, y con el techo justo de loudnorm el MP4 llegaba a pasar de 0 dB (chasquidos al volver a comprimirlo la red).
  if (salidaAudio && opciones.normalizar)
    partes.push('[aout]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=192000,alimiter=limit=0.75:level=disabled:attack=5:release=50:latency=1,aresample=48000[afin]')
  const miniatura = opciones.vista === 'fotograma-chat' || opciones.vista === 'ultimo-chat'
  if (revision) {
    // Analizar cada cuadro antes de muestrear la hoja. No cortar la lectura al completar la primera hoja.
    const cantidad = revision.cuadros
    const escala = ancho >= alto ? '400:-2' : '-2:360'
    partes.push(`[vout]trim=duration=${duracion},blackdetect=d=0.3:pix_th=0.1,freezedetect=n=0.003:d=2,fps=${(cantidad / duracion).toFixed(8)},scale=${escala},tile=4x${Math.ceil(cantidad / 4)}:nb_frames=${cantidad}:padding=4:color=white,select='eq(n,0)'[miniatura]`)
  } else if (monitor) {
    // El grafo previo al codificador puede traer RGB, YUV sin etiqueta o BT.709.
    // Forzar BT.709 en la entrada altera los colores del cuadro de salida de una foto.
    partes.push('[vout]scale=out_color_matrix=bt601:out_range=pc,format=yuvj420p[miniatura]')
  } else if (png) partes.push('[vout]scale=out_range=pc,format=rgb24[miniatura]')
  else if (miniatura) partes.push("[vout]scale='min(960,iw)':-2[miniatura]")
  const archivoFiltro = 'filtro-timeline.txt'
  writeFileSync(join(carpeta, archivoFiltro), partes.join(';' + String.fromCharCode(10)), 'utf8')

  if (opciones.soloAudio && !salidaAudio) return { ok: false, error: 'Esta edición no tiene sonido que exportar.' }
  // Solo el sonido: la imagen se calcula igual (el grafo es uno) pero se descarta sin codificarla.
  const soloAudio = opciones.soloAudio
    ? [
        '-map',
        '[vout]',
        '-f',
        'null',
        process.platform === 'win32' ? 'NUL' : '/dev/null',
        '-map',
        audioFinal,
        ...(opciones.soloAudio === 'wav' ? ['-c:a', 'pcm_s16le', '-ar', '48000'] : ['-c:a', 'libmp3lame', '-b:a', '192k']),
        '-progress',
        'pipe:1',
        '-nostats',
        salida
      ]
    : null
  const cortas = acortarEntradas(unHiloPorImagen(entradas), carpeta)
  // Con muchas entradas (capas), cada filtro abría hilos para todos los núcleos: cientos de filtros, miles de hilos.
  // Dos por filtro bastan: el trabajo lo reparten entre todos.
  const muchas = entradas.filter((x) => x === '-i').length > 30
  const hilosFiltros = muchas ? ['-filter_complex_threads', '2'] : []
  const argumentos = foto
    ? ['-y', '-hide_banner', '-nostats', '-loglevel', revision ? 'info' : 'error', ...hilosFiltros, ...cortas,
       '-/filter_complex', archivoFiltro, '-map', miniatura || monitor || png || revision ? '[miniatura]' : '[vout]', '-an',
       ...(revision || opciones.vista === 'ultimo' || opciones.vista === 'ultimo-chat' ? [] : ['-frames:v', '1']),
       ...(png ? [] : ['-q:v', monitor ? '2' : miniatura || revision ? '4' : '3']), '-update', '1', salida]
    : soloAudio
    ? ['-y', '-hide_banner', '-loglevel', 'error', ...hilosFiltros, ...cortas, '-/filter_complex', archivoFiltro, ...soloAudio]
    : [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    ...hilosFiltros,
    ...cortas,
    // El grafo va en un archivo: con muchos clips o tramos de voz no cabría en la línea de órdenes.
    '-/filter_complex',
    archivoFiltro,
    '-map',
    '[vout]',
    ...(salidaAudio ? ['-map', audioFinal, '-c:a', 'aac', '-b:a', BITRATE_AUDIO] : ['-an']),
    // Con la tarjeta gráfica si la hay (más rápido y deja el procesador para los filtros).
    ...(opciones.codec === 'h265' ? [...argsH265(await codificadorH265(), CRF_CALIDAD[opciones.calidad ?? 'normal'] + 2), '-tag:v', 'hvc1'] : argsH264(await codificadorH264(), CRF_CALIDAD[opciones.calidad ?? 'normal'])),
    ...ETIQUETAS_BT709,
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-progress',
    'pipe:1',
    '-nostats',
    salida
  ]

  if (rapida && motor) {
    const corte = opciones.preparar
    const trabajo = join(carpeta, 'rapida-tmp')
    const crudo = join(trabajo, 'imagen.h264')
    const sonido = salidaAudio ? join(trabajo, 'sonido.m4a') : null
    try {
      borrarTrabajo(trabajo)
      mkdirSync(trabajo, { recursive: true })
      onProgreso(0, 'Exportación rápida')
      // La imagen y el sonido, a la vez.
      // Un tramo suelto (entrada y salida) no se guarda: borraría lo preparado del video entero.
      const preparado = conTramo ? undefined : join(carpeta, 'preparado')
      // El sonido también se guarda: con la misma mezcla y los mismos archivos, es el mismo.
      let guardado: string | null = null
      if (preparado && sonido) {
        const h = createHash('sha1').update(JSON.stringify([cortas, audioFinal])).update(readFileSync(resolve(carpeta, archivoFiltro)))
        for (let k = 1; k < cortas.length; k++) {
          const ruta = cortas[k - 1] === '-i' ? resolve(carpeta, cortas[k]) : ''
          if (ruta && existsSync(ruta)) h.update(`${statSync(ruta).size}:${statSync(ruta).mtimeMs}`)
        }
        mkdirSync(preparado, { recursive: true })
        guardado = join(preparado, `${h.digest('hex')}.m4a`)
      }
      const hecho = Boolean(guardado && existsSync(guardado))
      if (hecho) copyFileSync(guardado!, sonido!)
      const mezclar = sonido && !hecho
        ? new Promise<void>((resolver, rechazar) => {
            const hijo = spawn(rutaFfmpeg(), ['-y', '-hide_banner', '-loglevel', 'error', ...cortas, '-/filter_complex', archivoFiltro, '-map', audioFinal, '-c:a', 'aac', '-b:a', BITRATE_AUDIO, sonido], { cwd: carpeta, windowsHide: true, signal: corte })
            // De fondo, por debajo de lo normal: el editor sigue respondiendo.
            if (corte && hijo.pid) setPriority(hijo.pid, constants.priority.PRIORITY_BELOW_NORMAL)
            let fallo = ''
            hijo.stderr.on('data', (b) => (fallo = (fallo + b.toString()).slice(-4000)))
            hijo.on('error', rechazar)
            hijo.on('close', (c) => (c === 0 ? resolver() : rechazar(new Error(fallo.trim() || `FFmpeg terminó con código ${c}.`))))
          })
        : Promise.resolve()
      const pintar = videoRapido(motor, CRF_CALIDAD[opciones.calidad ?? 'normal'] + 2, trabajo, crudo, (v) => onProgreso(Math.min(0.98, v), 'Exportación rápida'),
        // En prueba: guardar la imagen por tramos y rehacer solo lo que cambió.
        preparado,
        corte)
      const hechos = await Promise.allSettled([mezclar, pintar])
      for (const h of hechos) if (h.status === 'rejected') throw h.reason
      if (guardado && !hecho) copyFileSync(sonido!, guardado)
      // De sonidos guardados, solo el de ahora.
      if (preparado && guardado) for (const f of readdirSync(preparado)) if (f.endsWith('.m4a') && join(preparado, f) !== guardado) rmSync(join(preparado, f), { force: true })
      if (corte) return { ok: true }
      const tramosListos = hechos[1].status === 'fulfilled' ? hechos[1].value : undefined
      await juntar(Array.isArray(tramosListos) ? tramosListos : crudo, sonido, salida, fps, crudo)
      const propia = !conTramo ? portadaDe(timeline, carpeta) : null
      const cubierta = await (propia ? pegarPortada(salida, propia) : crearPortada(salida, duracion))
      onProgreso(1, 'Exportación lista')
      return { ok: true, output: salida, cover: cubierta, conMotor: true, rapida: true }
    } catch (error) {
      if (corte) return { ok: false, error: 'Preparación detenida.' }
      console.warn('[rápida] falló; exporto como siempre:', error)
      rmSync(salida, { force: true })
      return exportarTimelineAhora(proyecto, timelineEntrada, carpeta, { ...opciones, rapida: false, motor: false }, onProgreso, destino)
    } finally {
      borrarTrabajo(trabajo)
    }
  }

  const etapa = motor ? 'Exportando con el motor' : 'Exportando la timeline'
  onProgreso(avanceFfmpeg(0), etapa)

  return new Promise((resolver) => {
    const hijo = spawn(rutaFfmpeg(), argumentos, { cwd: carpeta, windowsHide: true })
    // Con el motor: FFmpeg recibe la imagen pintada por su entrada estándar mientras exporta. Si el motor falla, se
    // corta y se exporta otra vez sin él.
    let falloMotor: unknown = null
    if (motor) {
      hijo.stdin.on('error', () => {})
      pintarVideoMotor({ ...motor, salida: hijo.stdin }).catch((e) => {
        falloMotor = e
        // Sin esperar a que FFmpeg cierre por su cuenta (con la entrada abierta, se quedaría esperando cuadros).
        hijo.stdin.destroy()
        hijo.kill('SIGKILL')
      })
    }
    // Por debajo de lo normal (y lo más bajo en la vista previa de fondo): el equipo sigue respondiendo mientras exporta.
    try {
      if (hijo.pid) setPriority(hijo.pid, opciones.segundoPlano ? constants.priority.PRIORITY_LOW : constants.priority.PRIORITY_BELOW_NORMAL)
    } catch {
      // Si el sistema no deja cambiarla, sigue con la normal.
    }
    let error = ''
    let cola = ''
    let resuelto = false
    const terminar = (r: ResultadoRender) => {
      if (resuelto) return
      resuelto = true
      resolver(r)
    }

    hijo.stdout.on('data', (buffer) => {
      cola += buffer.toString()
      const lineas = cola.split(/\r?\n/)
      cola = lineas.pop() ?? ''
      for (const linea of lineas) {
        const avance = /^out_time_us=(\d+)/.exec(linea)
        if (avance) onProgreso(avanceFfmpeg(Math.min(Number(avance[1]) / 1_000_000 / duracion, 0.99)), etapa)
      }
    })
    hijo.stderr.on('data', (buffer) => {
      error = (error + buffer.toString()).slice(revision ? -400_000 : -4000)
    })
    hijo.on('error', (fallo) => terminar({ ok: false, error: `No pude iniciar FFmpeg: ${fallo.message}` }))
    hijo.on('close', (codigo) => {
      if (falloMotor) {
        console.warn('[motor] no pude pintar con el motor; exporto como siempre:', falloMotor)
        for (const ruta of Object.values(capasTexto)) rmSync(ruta, { force: true })
        rmSync(salida, { force: true })
        void exportarTimelineAhora(proyecto, timelineEntrada, carpeta, opciones, onProgreso, destino, true).then(terminar)
        return
      }
      for (const ruta of Object.values(capasTexto)) rmSync(ruta, { force: true })
      if (codigo !== 0) {
        terminar({ ok: false, error: error.trim() || `FFmpeg terminó con código ${codigo}.` })
        return
      }
      if (opciones.vista) {
        if (!existsSync(salida)) return terminar({ ok: false, error: 'No se pudo dibujar la vista solicitada.' })
        revision?.alAnalizar(error)
        onProgreso(1, 'Vista lista')
        terminar({ ok: true, output: salida })
        return
      }
      if (opciones.soloAudio) {
        onProgreso(1, 'Sonido listo')
        terminar({ ok: true, output: salida })
        return
      }
      // Con portada propia: va pegada al MP4 como su miniatura (y en el .jpg de al lado). Sin ella, un cuadro del video.
      const propia = !conTramo ? portadaDe(timeline, carpeta) : null
      void (propia ? pegarPortada(salida, propia) : crearPortada(salida, duracion)).then((cubierta) => {
        onProgreso(1, 'Exportación lista')
        terminar({ ok: true, output: salida, cover: cubierta, ...(videoMotor ? { conMotor: true } : {}), ...(textosConMotor ? { textosConMotor: true } : {}), ...(videoMotor && capasMotor ? { capasConMotor: true } : {}) })
      })
    })
  })
}

const n3 = (v: number) => (Math.round(v * 1000) / 1000).toString()

/** La imagen de la portada del proyecto, si tiene una y está en su carpeta. */
function portadaDe(timeline: Timeline, carpeta: string): string | null {
  const archivo = timeline.portada?.archivo
  if (!archivo) return null
  const ruta = join(carpeta, archivo)
  return existsSync(ruta) ? ruta : null
}

/**
 * Pega la portada al MP4 como su miniatura (la que enseñan el Explorador de Windows, el Finder y los reproductores,
 * como la portada de CapCut) y la deja como .jpg al lado. Sin volver a codificar el video: solo se copia.
 */
function pegarPortada(salida: string, portada: string): Promise<string | undefined> {
  const jpg = salida.replace(/\.mp4$/i, '.jpg')
  const temporal = salida.replace(/\.mp4$/i, '.portada.mp4')
  const correr = (args: string[]) =>
    new Promise<boolean>((ok) => {
      const hijo = spawn(rutaFfmpeg(), ['-y', '-hide_banner', '-loglevel', 'error', ...args], { windowsHide: true })
      hijo.on('error', () => ok(false))
      hijo.on('close', (codigo) => ok(codigo === 0))
    })
  return (async () => {
    await correr(['-i', portada, '-frames:v', '1', '-q:v', '2', jpg])
    const pegada = await correr([
      '-i', salida, '-i', portada,
      '-map', '0', '-map', '1', '-c', 'copy',
      '-c:v:1', 'mjpeg', '-q:v:1', '2', '-pix_fmt:v:1', 'yuvj420p', '-disposition:v:1', 'attached_pic',
      '-movflags', '+faststart', temporal
    ])
    if (pegada && existsSync(temporal)) {
      try {
        renameSync(temporal, salida)
      } catch {
        rmSync(temporal, { force: true })
      }
    } else rmSync(temporal, { force: true })
    return existsSync(jpg) ? jpg : undefined
  })()
}

/**
 * Una capa pegada a una superficie (CapaTL.esquinas), para FFmpeg: el tamaño al que se trabaja (`w`×`h`), el borde
 * transparente que se le pone (para que perspective, que alarga el borde, no estire su último píxel) y el filtro
 * perspective con sus cuatro esquinas en cada cuadro (recto entre puntos, como esquinasEn), en píxeles de un cuadro de
 * `W`×`H`. Las esquinas que recibe perspective son las de la capa con su borde: las de la capa, prolongadas por la
 * misma perspectiva. null si las esquinas no sirven.
 */
export function perspectivaCapa(c: CapaTL, W: number, H: number, aspecto: number, fps: number): { w: number; h: number; borde: number; filtro: string } | null {
  const puntos = c.esquinas?.puntos
  if (!puntos?.length) return null
  const w = par(Math.max(64, Math.min(W, 2048)))
  const h = par(Math.max(2, Math.round(w * aspecto)))
  const borde = 4
  const ex = borde / w
  const ey = borde / h
  // En cada punto, las esquinas de la capa con su borde (en el orden de perspective: arriba-izq, arriba-der, abajo-izq, abajo-der).
  const conBorde: { f: number; c: Punto2[] }[] = []
  for (const p of puntos) {
    const m = homografia(esquinasRect(1, 1), p.c.map(([x, y]) => [x * W, y * H] as Punto2))
    if (!m) return null
    conBorde.push({ f: p.f, c: ([[-ex, -ey], [1 + ex, -ey], [-ex, 1 + ey], [1 + ex, 1 + ey]] as Punto2[]).map(([u, v]) => aplicarHomografia(m, u, v)) })
  }
  // Recto entre puntos sin anidar: el primero más lo que suma cada tramo (clip) en el segundo T de la capa. En
  // perspective, `in` cuenta los cuadros desde 1 (el primero es in=1).
  const T = `((in-1)/${fps})`
  const tramos = (eje: 0 | 1, k: number) => {
    let e = conBorde[0].c[k][eje].toFixed(2)
    for (let j = 1; j < conBorde.length; j++) {
      const a = conBorde[j - 1]
      const b = conBorde[j]
      const dv = b.c[k][eje] - a.c[k][eje]
      if (Math.abs(dv) < 0.005) continue
      e += `+${dv.toFixed(2)}*clip((${T}-${a.f.toFixed(3)})/${Math.max(1e-3, b.f - a.f).toFixed(3)},0,1)`
    }
    return e.replace(/\+-/g, '-')
  }
  const ejes = [0, 1, 2, 3].flatMap((k) => [`x${k}='${tramos(0, k)}'`, `y${k}='${tramos(1, k)}'`])
  return { w, h, borde, filtro: `perspective=${ejes.join(':')}:interpolation=linear:sense=destination:eval=frame` }
}

/**
 * La opacidad y el desenfoque con fotogramas clave de una capa. `geq` los calculaba píxel a píxel (lentísimo) y
 * `gblur` no admite expresiones: en su lugar se escribe un archivo con el valor de cada cuadro y `sendcmd` se lo
 * manda a `colorchannelmixer` (la transparencia) y a `gblur` (el desenfoque), que aceptan órdenes en marcha.
 */
function ordenesCapa(carpeta: string, timeline: Timeline, c: CapaTL, i: number, fps: number, anchoC: number): { ordenes: string; opacidad: string; desenfoque: string | null } {
  const conOpacidad = Boolean(c.claves?.opacidad)
  const conDesenfoque = Boolean(c.claves?.desenfoque)
  if (!conOpacidad && !conDesenfoque) return { ordenes: '', opacidad: '', desenfoque: null }
  const lineas: string[] = []
  let sigmaMax = 0
  let antes = ''
  const cuadros = Math.ceil(c.duracion * fps) + 1
  for (let j = 0; j < cuadros; j++) {
    const dt = Math.min(c.duracion, j / fps)
    const cosas: string[] = []
    if (conOpacidad) cosas.push(`colorchannelmixer@op${i} aa ${valorClave(c.claves!.opacidad!, dt).toFixed(4)}`)
    if (conDesenfoque) {
      const sigma = desenfoqueCapaEn(timeline, c, dt) * DESENFOQUE_MAX * anchoC
      sigmaMax = Math.max(sigmaMax, sigma)
      cosas.push(`gblur@bl${i} sigma ${sigma.toFixed(2)}`, `gblur@bl${i} sigmaV ${sigma.toFixed(2)}`)
    }
    const orden = cosas.join(', ')
    // Solo cuando cambia: un tramo quieto no llena el archivo.
    if (orden !== antes) lineas.push(`${(j / fps).toFixed(4)} ${orden};`)
    antes = orden
  }
  const archivo = `ordenes-capa-${i}.txt`
  writeFileSync(join(carpeta, archivo), lineas.join(String.fromCharCode(10)), 'utf8')
  // El margen transparente, para el desenfoque más fuerte que llega a tener.
  const m = Math.ceil((sigmaMax * 3) / 2) * 2
  return {
    ordenes: `,sendcmd=f=${archivo}`,
    opacidad: conOpacidad ? `,colorchannelmixer@op${i}=aa=${valorClave(c.claves!.opacidad!, 0).toFixed(4)}` : '',
    desenfoque: conDesenfoque ? (m > 0 ? `,pad=w=iw+${2 * m}:h=ih+${2 * m}:x=${m}:y=${m}:color=black@0:eval=frame,premultiply=inplace=1,gblur@bl${i}=sigma=${(desenfoqueCapaEn(timeline, c, 0) * DESENFOQUE_MAX * anchoC).toFixed(2)},unpremultiply=inplace=1` : '') : null
  }
}

/** El desenfoque de una capa: con margen transparente alrededor, para que el borde se difumine sin cortarse. */
function desenfoque(valor: number, anchoC: number): string {
  if (valor < 0.005) return ''
  const sigma = valor * DESENFOQUE_MAX * anchoC
  const m = Math.ceil(sigma * 3 / 2) * 2
  return `,pad=w=iw+${2 * m}:h=ih+${2 * m}:x=${m}:y=${m}:color=black@0:eval=frame,premultiply=inplace=1,gblur=sigma=${sigma.toFixed(2)},unpremultiply=inplace=1`
}

/**
 * El recorrido de una capa en expresiones de FFmpeg (con `T` = segundos desde que aparece), igual
 * que `estadoCapa`: de su sitio a `fin` suavemente, la entrada desde un lado y el rebote del «pop».
 */
/**
 * Prepara las esquinas, el borde y la sombra de una capa para el MP4, a un tamaño de trabajo de `W` de ancho: las
 * imágenes de su máscara (las esquinas redondeadas de lo que se ve) y de su borde, y lo que se corre y difumina su
 * sombra. Los mismos números que el monitor (marcoCapa). `K` es cuánto más ancha queda con el margen de la sombra.
 */
/**
 * La máscara de los cristales de un gráfico (blanca y opaca donde desenfocan), del tamaño de trabajo de su capa. Cada
 * zona es un rectángulo con esquinas redondeadas o una elipse, girada sobre su centro; con medio píxel de suavizado.
 */
export function expresionCristal(zonas: ZonaCristal[], W: number, H: number): string {
  const n = (v: number) => (Math.round(v * 1000) / 1000).toString()
  const una = (z: ZonaCristal) => {
    const a = (z.giro * Math.PI) / 180
    const cx = z.x * W
    const cy = z.y * H
    const hw = (z.w * W) / 2
    const hh = (z.h * H) / 2
    const dx = `(X+0.5-${n(cx)})`
    const dy = `(Y+0.5-${n(cy)})`
    // El punto, en los ejes de la zona (sin su giro).
    const u = a ? `(${dx}*${n(Math.cos(a))}+${dy}*${n(Math.sin(a))})` : dx
    const v = a ? `(${dy}*${n(Math.cos(a))}-${dx}*${n(Math.sin(a))})` : dy
    if (z.elipse) return `clip((1-hypot(${u}/${n(Math.max(0.5, hw))},${v}/${n(Math.max(0.5, hh))}))*${n(Math.max(0.5, Math.min(hw, hh)))}+0.5,0,1)`
    const r = Math.max(0.5, Math.min(z.rx * W, hw, hh))
    return `clip(${n(r)}-hypot(max(abs(${u})-${n(hw - r)},0),max(abs(${v})-${n(hh - r)},0))+0.5,0,1)`
  }
  return zonas.map(una).reduce((acc, e) => (acc ? `max(${acc},${e})` : e), '')
}

function mascaraCristal(zonas: ZonaCristal[], W: number, H: number, ruta: string): string {
  const r = spawnSync(rutaFfmpeg(), ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=black:s=${W}x${H}`, '-vf', `format=rgba,geq=r=255:g=255:b=255:a='255*${expresionCristal(zonas, W, H)}'`, '-frames:v', '1', ruta], { windowsHide: true })
  if (r.status !== 0) throw new Error(`No pude preparar el cristal de una capa: ${String(r.stderr).trim().slice(-300)}`)
  return ruta
}

function prepararMarco(
  c: CapaTL,
  i: number,
  W0: number,
  aspecto: number,
  carpeta: string,
  _fps: number
): { W: number; H: number; K: number; imagenes: string[]; mascara: boolean; anillo: boolean; sombra: { margen: number; corre: number; sigma: number; r: number; g: number; b: number } | null } {
  const W = par(W0)
  const H = par(Math.max(2, Math.round(W * aspecto)))
  const rc = c.recorte ?? { izq: 0, der: 0, arriba: 0, abajo: 0 }
  const x0 = rc.izq * W
  const x1 = W - rc.der * W
  const y0 = rc.arriba * H
  const y1 = H - rc.abajo * H
  const m = marcoCapa(c, x1 - x0, y1 - y0)
  const n = (v: number) => (Math.round(v * 1000) / 1000).toString()
  // Dentro de un rectángulo con esquinas redondeadas (con medio píxel de suavizado en el borde), en el centro del píxel.
  const dentro = (a: number, b: number, c2: number, d: number, r: number) => {
    const R = Math.max(0.5, r)
    const dx = `max(max(${n(a + R)}-(X+0.5),(X+0.5)-${n(c2 - R)}),0)`
    const dy = `max(max(${n(b + R)}-(Y+0.5),(Y+0.5)-${n(d - R)}),0)`
    return `clip(${n(R)}-hypot(${dx},${dy})+0.5,0,1)`
  }
  const generar = (nombre: string, formato: string, geq: string): string => {
    const ruta = join(carpeta, nombre)
    const r = spawnSync(rutaFfmpeg(), ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=black:s=${W}x${H}`, '-vf', `format=${formato},geq=${geq}`, '-frames:v', '1', ruta], { windowsHide: true })
    if (r.status !== 0) throw new Error(`No pude preparar el marco de una capa: ${String(r.stderr).trim().slice(-300)}`)
    return ruta
  }
  const imagenes: string[] = []
  const mascara = m.radio > 0.5
  if (mascara) imagenes.push(generar(`marco-capa-${i}-mascara.png`, 'gray', `lum='255*${dentro(x0, y0, x1, y1, m.radio)}'`))
  const anillo = m.borde > 0.05
  if (anillo) {
    const col = parseInt((c.colorBorde ?? '#ffffff').slice(1), 16)
    const B = m.borde
    const fuera = dentro(x0, y0, x1, y1, m.radio)
    const adentro = dentro(x0 + B, y0 + B, x1 - B, y1 - B, Math.max(0, m.radio - B))
    imagenes.push(generar(`marco-capa-${i}-borde.png`, 'rgba', `r=${(col >> 16) & 255}:g=${(col >> 8) & 255}:b=${col & 255}:a='255*clip(${fuera}-${adentro},0,1)'`))
  }
  let sombra = null
  let K = 1
  if (c.sombraCapa && m.sigma > 0) {
    const col = parseInt((c.colorSombraCapa ?? '#000000').slice(1), 16)
    const corre = Math.max(0, Math.round(m.corre))
    const margen = Math.ceil((corre + 3 * m.sigma + 2) / 2) * 2
    sombra = { margen, corre, sigma: m.sigma, r: (col >> 16) & 255, g: (col >> 8) & 255, b: col & 255 }
    K = (W + 2 * margen) / W
  }
  return { W, H, K, imagenes, mascara, anillo, sombra }
}

/** El rebote del «pop» con su duración multiplicada por `s` (la escala en el segundo T de la capa). */
function escalaPop(s: number): string {
  const a = n3(0.13 * s)
  const b = n3(0.24 * s)
  return `if(lt(T,${a}),0.45+T/${a}*0.72,if(lt(T,${b}),1.17-(T-${a})/${n3(0.11 * s)}*0.17,1))`
}

export function expresionesCapa(
  c: CapaTL,
  ref: { inicio: number; largo: number; ajustes: Required<AjustesClip>; tramos?: { inicio: number; largo: number; ajustes: Required<AjustesClip> }[] } | null = null
): { x: string; y: string; ancho: string; giro: string; escala: string } {
  const f = c.fin
  const E = f ? `(3*pow(clip(T/${n3(Math.max(0.1, c.duracion))},0,1),2)-2*pow(clip(T/${n3(Math.max(0.1, c.duracion))},0,1),3))` : '0'
  const lerp = (a: number, b: number) => (f && Math.abs(b - a) > 1e-4 ? `(${n3(a)}+(${n3(b - a)})*${E})` : `(${n3(a)})`)
  // Con fotogramas clave, cada ajuste sigue su curva (la misma de estadoCapa).
  const k = c.claves
  // Si sigue algo del video: su camino, recto entre puntos (lo mismo que puntoEn), más la distancia que tenía.
  const camino = (eje: 'x' | 'y', d: number) => {
    const p = c.sigue!.puntos
    let e = n3(p[p.length - 1][eje] + d)
    for (let i = p.length - 2; i >= 0; i--) {
      const a = p[i]
      const b = p[i + 1]
      e = `if(lt(T,${n3(b.f)}),${n3(a[eje] + d)}+(${n3(b[eje] - a[eje])})*(T-${n3(a.f)})/${n3(Math.max(1e-3, b.f - a.f))},${e})`
    }
    return `(if(lt(T,${n3(p[0].f)}),${n3(p[0][eje] + d)},${e}))`
  }
  let x = c.sigue ? camino('x', c.sigue.dx) : k?.x ? `(${exprClave(k.x, 'T')})` : lerp(c.x, f?.x ?? c.x)
  let y = c.sigue ? camino('y', c.sigue.dy) : k?.y ? `(${exprClave(k.y, 'T')})` : lerp(c.y, f?.y ?? c.y)
  const lado = origenLado(c)
  const K = `(1-pow(1-clip(T/${n3(durEntradaCapa(c) || 1)},0,1),3))`
  if (lado.x !== undefined) x = `(${n3(lado.x)}+(${x}-(${n3(lado.x)}))*${K})`
  if (lado.y !== undefined) y = `(${n3(lado.y)}+(${y}-(${n3(lado.y)}))*${K})`
  // La salida por un lado: acelerando hacia fuera (estadoCapa).
  const destino = destinoLado(c)
  const P = `pow(1-clip((${n3(finReal(c))}-T)/${n3(durSalidaCapa(c) || 1)},0,1),3)`
  if (destino.x !== undefined) x = `(${x}+(${n3(destino.x)}-${x})*${P})`
  if (destino.y !== undefined) y = `(${y}+(${n3(destino.y)}-${y})*${P})`
  // El movimiento en bucle (bucleCapaEn): flota, se mece o late, con una onda que empieza en cero.
  const bu = c.bucle && BUCLES_CAPA.find((d) => d.id === c.bucle!.tipo)
  const amp = bu ? AMPLITUD_BUCLE[bu.id] * (c.bucle!.fuerza ?? FUERZA_BUCLE) : 0
  const onda = bu ? `(2*PI*T/${n3(bu.periodo)})` : '0'
  if (bu?.id === 'flotar') y = `(${y}-${(Math.round(amp * c.ancho * 1e6) / 1e6).toString()}*sin(${onda}))`
  let ancho = k?.ancho ? `(${exprClave(k.ancho, 'T')})` : lerp(c.ancho, f?.ancho ?? c.ancho)
  if (ref) {
    // Escena 2.5D (aplicarParalaje): la cámara del clip de debajo, de cuando aparece la capa a ahora.
    const n6 = (v: number) => (Math.round(v * 1e6) / 1e6).toString()
    const r = camaraEn(ref.ajustes, (c.inicio - ref.inicio) / ref.largo, c.inicio - ref.inicio)
    // La cámara de cada tramo de la escena (la misma imagen con otro encuadre), en el segundo de ese tramo.
    const camara = (tr: { inicio: number; largo: number; ajustes: Required<AjustesClip> }) => {
      const a = tr.ajustes
      const q = `clip((${n6(c.inicio - tr.inicio)}+T)/${n6(tr.largo)},0,1)`
      const e = `(3*pow(${q},2)-2*pow(${q},3))`
      const z = `(max(1,${n6(a.zoom)}*(1+(${n6(a.acercar)})*${q}))*${n6(1 + TEMBLOR_ZOOM * a.temblor)})`
      // La cámara en mano (vaiven), en el segundo del tramo: igual que camaraEn.
      let cx = `clip(${n6(a.cx)}+(${n6(a.panx)})*${e},0,1)`
      let cy = `clip(${n6(a.cy)}+(${n6(a.pany)})*${e},0,1)`
      if (a.temblor > 0.001) {
        const S = `clip(${n6(c.inicio - tr.inicio)}+T,0,${n6(tr.largo)})`
        const k = `(${n6(TEMBLOR_AMPLITUD * a.temblor)}/max(0.001,${z}-1))`
        const vx = `(0.6*sin(2*PI*0.53*${S})+0.3*sin(2*PI*1.37*${S}+1.3)+0.1*sin(2*PI*3.1*${S}+2.1))`
        const vy = `(0.6*sin(2*PI*0.41*${S}+0.7)+0.3*sin(2*PI*1.13*${S}+2.4)+0.1*sin(2*PI*2.7*${S}+0.4))`
        cx = `clip(${n6(a.cx)}+(${n6(a.panx)})*${e}+${k}*${vx},0,1)`
        cy = `clip(${n6(a.cy)}+(${n6(a.pany)})*${e}+${k}*${vy},0,1)`
      }
      return { z, cx, cy }
    }
    // Varios tramos: el que está en pantalla según el segundo (como tramoEscena).
    const lista = ref.tramos?.length ? [...ref.tramos].sort((p, q) => p.inicio - q.inicio) : [ref]
    const m = 1 + PARALAJE * Math.min(1, Math.max(0, c.profundidad ?? 0))
    // Cada toma: la capa calzada con el fondo al empezar la toma (sin paralaje en el salto del corte) y luego con
    // paralaje (aplicarParalaje). Lo de la primera parte son números; lo de la segunda, expresiones.
    const enToma = (tr: { inicio: number; largo: number; ajustes: Required<AjustesClip> }) => {
      const desde = Math.max(c.inicio, tr.inicio)
      const s = desde <= c.inicio + 1e-6 ? r : camaraEn(tr.ajustes, (desde - tr.inicio) / tr.largo, desde - tr.inicio)
      let px = x
      let py = y
      let pa = ancho
      if (s !== r) {
        const A1 = s.z / r.z
        const bx1 = A1 * (r.z - 1) * r.cx - (s.z - 1) * s.cx
        const by1 = A1 * (r.z - 1) * r.cy - (s.z - 1) * s.cy
        px = `(${n6(A1)}*${x}+${n6(bx1)})`
        py = `(${n6(A1)}*${y}+${n6(by1)})`
        pa = `(${ancho}*${n6(A1)})`
      }
      const k = camara(tr)
      const A = `(${k.z}/${n6(s.z)})`
      const bx = `(${A}*${n6((s.z - 1) * s.cx)}-(${k.z}-1)*${k.cx})`
      const by = `(${A}*${n6((s.z - 1) * s.cy)}-(${k.z}-1)*${k.cy})`
      return {
        x: `(${px}+${n6(m)}*(${A}*${px}+${bx}-${px}))`,
        y: `(${py}+${n6(m)}*(${A}*${py}+${by}-${py}))`,
        ancho: `(${pa}*pow(${A},${n6(m)}))`
      }
    }
    const tomas = lista.map(enToma)
    const elegirToma = (campo: 'x' | 'y' | 'ancho') => {
      let expr = tomas[tomas.length - 1][campo]
      for (let i = tomas.length - 2; i >= 0; i--) expr = `if(lt(${n6(c.inicio)}+T,${n6(lista[i + 1].inicio)}),${tomas[i][campo]},${expr})`
      return expr
    }
    ;[x, y, ancho] = [elegirToma('x'), elegirToma('y'), elegirToma('ancho')]
  }
  return {
    x,
    y,
    ancho,
    giro: `${k?.giro ? `(${exprClave(k.giro, 'T')})` : lerp(c.giro ?? 0, f?.giro ?? c.giro ?? 0)}${bu?.id === 'balanceo' ? `+${n3(amp)}*sin(${onda})` : ''}`,
    // El rebote del «pop»: entra al 45 %, se pasa al 117 % y se asienta en 0,24 s (o lo que dure su entrada); al
    // encogerse, se achica acelerando (animacionCapa).
    escala: `(${c.entrada === 'pop' ? escalaPop(durEntradaCapa(c) / 0.24) : '1'})*(${c.salida === 'encoger' ? `1-pow(1-clip((${n3(finReal(c))}-T)/${n3(durSalidaCapa(c))},0,1),3)` : '1'})${bu?.id === 'latido' ? `*(1+${(Math.round((amp / 2) * 1e6) / 1e6).toString()}*(1-cos(${onda})))` : ''}`
  }
}

/**
 * La separación RGB de un clip en FFmpeg: el rojo a la izquierda y el azul a la derecha, los mismos píxeles enteros que
 * el monitor y el motor (pixelesRgb). Con `nombre` (claves), el filtro va con nombre aunque empiece en 0, para recibir
 * órdenes. Vacío si no hay nada que correr.
 */
export function cadenaRgb(rgb: number, ancho: number, nombre: string | null): string {
  const px = pixelesRgb(rgb, ancho)
  if (!px && nombre === null) return ''
  return `,format=gbrp,rgbashift${nombre ?? ''}=rh=${-px}:bh=${px}`
}

/**
 * El resplandor de un clip en FFmpeg: las luces (por encima de RESPLANDOR_UMBRAL, estiradas a 0–1) se desenfocan y se
 * suman en «screen» con esa fuerza. Es lo mismo que el filtro SVG del monitor (screen de A con B·k = A + k·B·(1 − A)).
 * Con `animar`, el blend va con nombre (blend@luz<id>) para recibir la fuerza en cada cuadro.
 */
export function cadenaResplandor(fuerza: number, ancho: number, id: string, animar: boolean): string {
  if (fuerza <= 0.005 && !animar) return ''
  const u = Math.round(RESPLANDOR_UMBRAL * 255)
  const k = (1 / (1 - RESPLANDOR_UMBRAL)).toFixed(4)
  const curva = `clip((val-${u})*${k}\\,0\\,255)`
  const sigma = Math.max(0.5, RESPLANDOR_RADIO * ancho).toFixed(2)
  return (
    `,format=gbrp,split[luzA${id}][luzB${id}];[luzB${id}]lutrgb=r='${curva}':g='${curva}':b='${curva}',gblur=sigma=${sigma}[luzC${id}];` +
    `[luzA${id}][luzC${id}]blend${animar ? `@luz${id}` : ''}=all_mode=screen:all_opacity=${Math.min(1, Math.max(0, fuerza)).toFixed(3)}`
  )
}

/**
 * Los filtros del video como una cadena de FFmpeg de `entrada` a `salida`. La trama y el polvo son
 * texturas generadas (sin archivos): la trama, una rejilla de puntos fija; el polvo, motas y rayas que
 * cambian en cada cuadro. Lo mismo que dibuja el monitor.
 */
export function filtrosFfmpeg(
  f: FiltrosTL,
  entrada: string,
  salida: string,
  ancho: number,
  alto: number,
  fps: number,
  duracion: number,
  /** Solo en un tramo (los filtros propios de un clip): de `desde` a `hasta` segundos del video exportado. */
  tramo?: { desde: number; hasta: number; sufijo: string }
): string[] {
  const partes: string[] = []
  let base = entrada
  const paso = (cadena: string, nombre: string) => {
    partes.push(`${base}${cadena}${nombre}`)
    base = nombre
  }
  const x = tramo?.sufijo ?? ''
  const en = tramo ? `:enable='between(t,${tramo.desde.toFixed(3)},${tramo.hasta.toFixed(3)})'` : ''
  const d = duracion.toFixed(3)
  if (f.trama) {
    // Puntos cada ~1/180 del ancho (6 px en 1080), mezclados en «overlay»: se ven en los medios tonos.
    const k = ((2 * Math.PI) / Math.max(3, ancho / 180)).toFixed(4)
    partes.push(`nullsrc=s=${ancho}x${alto}:r=${fps}:d=0.1,format=gray,geq=lum='128+127*sin(X*${k})*sin(Y*${k})',loop=loop=-1:size=1,trim=duration=${d},setpts=N/(${fps}*TB),format=gbrp[trama${x}]`)
    paso(`format=gbrp[conTrama0${x}];[conTrama0${x}][trama${x}]blend=all_mode=overlay:all_opacity=${(0.45 * f.trama).toFixed(3)}${en}`, `[conTrama${x}]`)
  }
  if (f.polvo) {
    // Motas (algunos puntos al azar en cada cuadro) y una raya vertical que salta de sitio. En un tramo, la textura
    // solo se genera lo que dura y se corre a su sitio (lo de antes, quieto: ahí la mezcla está apagada).
    const motas = (1 - 0.0016 * f.polvo).toFixed(5)
    const w3 = Math.max(16, Math.round(ancho / 3))
    const h3 = Math.max(16, Math.round(alto / 3))
    const dura = tramo ? Math.max(0.05, tramo.hasta - tramo.desde).toFixed(3) : d
    const correr = tramo && tramo.desde > 0 ? `,tpad=start_duration=${tramo.desde.toFixed(3)}:start_mode=clone` : ''
    partes.push(
      `nullsrc=s=${w3}x${h3}:r=${fps}:d=${dura},format=gray,geq=lum='if(gt(random(1),${motas}),255,if(lt(abs(X-mod(N*97\,W)),0.6)*gt(mod(N\,7),4),170,0))',scale=${ancho}:${alto}:flags=bilinear${correr},format=gbrp[polvo${x}]`
    )
    paso(`format=gbrp[conPolvo0${x}];[conPolvo0${x}][polvo${x}]blend=all_mode=screen:all_opacity=${(0.7 * f.polvo).toFixed(3)}${en}`, `[conPolvo${x}]`)
  }
  const cola: string[] = []
  if (f.grano) cola.push(`noise=alls=${Math.max(1, Math.round(30 * f.grano))}:allf=t${en}`)
  if (f.vineta) cola.push(`vignette=angle=${(0.2 + 0.6 * f.vineta).toFixed(3)}${en}`)
  // La viñeta es un degradado de 8 bits: sin tramado sale en anillos. Un grano fijo (el mismo en cada cuadro, no pesa en el MP4) los reparte.
  if (f.vineta && !f.grano) cola.push(`noise=alls=2:allf=u${en}`)
  if (f.parpadeo) cola.push(`eq=brightness='${(0.045 * f.parpadeo).toFixed(4)}*sin(t*31)*sin(t*7.3)':eval=frame${en}`)
  // El color sale en BT.709 y así se etiqueta: el codificador de la tarjeta AMD siempre lo marca como 709, y sin
  // convertirlo los colores vivos salían cambiados (un rojo 200 pasaba a 213).
  partes.push(`${base}${cola.length ? cola.join(',') + ',' : ''}${A_BT709},format=yuv420p${salida}`)
  return partes
}

/**
 * La animación de entrada de un rótulo en ASS (igual que el monitor): palabra a palabra o letra a letra
 * (cada una pasa de transparente a visible a su tiempo), con rebote (escala) o subiendo (\move con
 * posición libre; si no, un fundido). Devuelve etiquetas para el inicio y el texto ya etiquetado.
 */
/**
 * La transparencia (en hexadecimal de ASS: 00 opaca, FF invisible) de la letra, de su borde (o su caja) y de su sombra:
 * las de siempre (la caja negra al 70 %, el halo) por la opacidad del rótulo.
 */
export function alfasAss(t: TextoTL): { letra: string; borde: string; sombra: string } {
  const op = Math.min(1, Math.max(0, t.opacidad ?? 1))
  const trazo = trazoTexto(t)
  const hex = (base: number) => Math.round(255 - (255 - base) * op).toString(16).toUpperCase().padStart(2, '0')
  const borde = trazo || t.sinCaja || t.caja ? 0 : 0x4d
  const sombra = trazo ? 0 : t.sinCaja ? 0x80 : 0x4d
  return { letra: hex(0), borde: hex(borde), sombra: hex(sombra) }
}

/**
 * Corre `s` segundos los tiempos de unas etiquetas ASS (\\t, \\move y el fundido \\fad, que pasa a \\fade): para un
 * trozo de un rótulo que empieza `s` segundos después que él, y que lo de dentro siga donde iba. `duracion` es la
 * del rótulo entero (el fundido de salida se mide desde su final).
 */
export function correrTiemposAss(etiquetas: string, s: number, duracion: number): string {
  if (s < 0) return etiquetas
  const d = Math.round(s * 1000)
  const total = Math.round(duracion * 1000)
  return etiquetas
    .replace(/\\t\((-?\d+),(-?\d+)/g, (_m, a: string, b: string) => `\\t(${Number(a) - d},${Number(b) - d}`)
    .replace(/\\move\(([^,()]+),([^,()]+),([^,()]+),([^,()]+),(-?\d+),(-?\d+)\)/g, (_m, x1, y1, x2, y2, t1: string, t2: string) => `\\move(${x1},${y1},${x2},${y2},${Number(t1) - d},${Number(t2) - d})`)
    .replace(/\\fad\((\d+),(\d+)\)/g, (_m, i: string, o: string) => `\\fade(255,0,255,${-d},${Number(i) - d},${total - Number(o) - d},${total - d})`)
}

// ===== La caja de los rótulos, como en el monitor =====
// El monitor dibuja la caja de un rótulo con CSS (.monitor-rotulo): un fondo negro al 69 % (o del color de su caja),
// 0,25 em de margen arriba y abajo y 0,6 em a los lados, líneas de 1,2 em y esquinas de 0,3 em. libass solo sabe una
// caja cuadrada pegada a cada línea: en el MP4 la caja va como un dibujo aparte, con esas medidas.

/** Las líneas de un rótulo tal como las escribe libass, sin colores (para medirlas). */
const lineasPlanas = (t: TextoTL): string[] =>
  textoVisible(t)
    .split(/\r?\n/)
    .map((l) => escapar(l).replace(/\*/g, ''))
    .filter(Boolean)

/** Lo que distingue el ancho de un rótulo a tamaño 1: sus líneas, su letra y su espaciado. */
export function claveAnchoCaja(t: TextoTL): string {
  return JSON.stringify([lineasPlanas(t), t.fuente ?? 'normal', t.espaciado ?? 0])
}

/**
 * La caja de un rótulo en píxeles del MP4, como la del monitor: su centro, su ancho y alto y el radio de sus esquinas.
 * `anchoTexto` es lo que mide su línea más larga (ya con su tamaño).
 */
export function cajaDeRotulo(t: TextoTL, anchoTexto: number, eme: number, ancho: number, alto: number): { cx: number; cy: number; w: number; h: number; radio: number } {
  const lineas = Math.max(1, lineasPlanas(t).length)
  const w = anchoTexto + 1.2 * eme
  const h = lineas * 1.2 * eme + 0.5 * eme
  const libre = typeof t.x === 'number' && typeof t.y === 'number'
  let cx = ancho / 2
  let cy = t.posicion === 'arriba' ? alto * 0.07 + h / 2 : t.posicion === 'abajo' ? alto * 0.91 - h / 2 : alto / 2
  if (libre) {
    // Su punto de anclaje: el centro, o el borde izquierdo o derecho de la caja si va alineado.
    cx = t.x! * ancho + (t.alineacion === 'izquierda' ? w / 2 : t.alineacion === 'derecha' ? -w / 2 : 0)
    cy = t.y! * alto
  }
  return { cx, cy, w, h, radio: Math.min(0.3 * eme, h / 2, w / 2) }
}

/** Un rectángulo de `w` × `h` con las esquinas redondeadas (radio `r`), como dibujo de ASS (\p1). */
export function rectanguloRedondeado(w0: number, h0: number, r0: number): string {
  const w = Math.max(1, Math.round(w0))
  const h = Math.max(1, Math.round(h0))
  const r = Math.max(0, Math.min(Math.round(r0), Math.floor(Math.min(w, h) / 2)))
  if (r < 1) return `m 0 0 l ${w} 0 ${w} ${h} 0 ${h}`
  // Cada esquina, un cuarto de círculo con una curva de Bézier (k: la distancia de sus puntos de control).
  const k = Math.round(r * 0.4477)
  return [
    `m ${r} 0`,
    `l ${w - r} 0`,
    `b ${w - k} 0 ${w} ${k} ${w} ${r}`,
    `l ${w} ${h - r}`,
    `b ${w} ${h - k} ${w - k} ${h} ${w - r} ${h}`,
    `l ${r} ${h}`,
    `b ${k} ${h} 0 ${h - k} 0 ${h - r}`,
    `l 0 ${r}`,
    `b 0 ${k} ${k} 0 ${r} 0`
  ].join(' ')
}

/**
 * Lo que mide la línea más larga de cada rótulo con caja, a tamaño 1, en píxeles del MP4: se pinta cada uno con su
 * caja cuadrada de libass (que va justo de lado a lado de la línea) en un cuadro aparte y se mide. Uno por cuadro, en
 * un solo FFmpeg, a la mitad de tamaño. Si algo falla, null (y los rótulos llevan la caja de siempre).
 */
function medirAnchosCaja(carpeta: string, textos: TextoTL[], ancho: number, alto: number, tamRotulo: number, letras?: LetraTL[]): Map<string, number> | null {
  const unicos = new Map<string, TextoTL>()
  for (const t of textos) if (lineasPlanas(t).length) unicos.set(claveAnchoCaja(t), t)
  if (!unicos.size) return new Map()
  try {
    const conLetras = letrasEn(carpeta)
    const lista = [...unicos.entries()]
    const eventos = lista.map(([, t], k) => {
      const f = letraDe(t.fuente, letras)
      const etiquetas = [
        '\\an7\\pos(4,4)',
        `\\fs${Math.round(tamRotulo * escalaLetraAss(t.fuente, letras))}`,
        ...(f ? [`\\fn${f.familia}`, f.negrita ? '\\b1' : '\\b0', f.cursiva ? '\\i1' : '\\i0'] : []),
        ...(t.espaciado ? [`\\fsp${Math.round(t.espaciado * tamRotulo * EME_ROTULO * 10) / 10}`] : [])
      ].join('')
      return `Dialogue: 0,${tiempoAss(k * 0.1)},${tiempoAss(k * 0.1 + 0.1)},M,,0,0,0,,{${etiquetas}}${lineasPlanas(t).join('\\N')}`
    })
    writeFileSync(
      join(carpeta, 'medir-cajas.ass'),
      `[Script Info]\nScriptType: v4.00+\nPlayResX: ${ancho}\nPlayResY: ${alto}\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: M,Arial,${tamRotulo},&HFF000000,&HFF000000,&H00FFFFFF,&H00FFFFFF,-1,0,0,0,100,100,0,0,3,4,0,7,40,40,0,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${eventos.join('\n')}\n`,
      'utf8'
    )
    const cw = par(ancho / 2)
    const ch = par(alto / 2)
    const r = spawnSync(
      rutaFfmpeg(),
      ['-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${cw}x${ch}:r=10:d=${(lista.length * 0.1 + 0.05).toFixed(2)}`, '-vf', `subtitles=medir-cajas.ass${conLetras ? ':fontsdir=fuentes' : ''},format=gray`, '-frames:v', String(lista.length), '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
      { cwd: carpeta, windowsHide: true, maxBuffer: cw * ch * lista.length + (1 << 20) }
    )
    if (r.status !== 0 || r.stdout.length < cw * ch * lista.length) return null
    const medidas = new Map<string, number>()
    lista.forEach(([clave], k) => {
      const base = k * cw * ch
      let x0 = cw
      let x1 = -1
      for (let y = 0; y < ch; y++) {
        const fila = base + y * cw
        for (let x = 0; x < cw; x++) if (r.stdout[fila + x] > 128) {
          if (x < x0) x0 = x
          if (x > x1) x1 = x
        }
      }
      // La caja cuadrada lleva 4 px de borde por cada lado (con 0, libass no la dibuja): se le quitan.
      if (x1 >= x0) medidas.set(clave, Math.max(1, ((x1 - x0 + 1) * ancho) / cw - 8))
    })
    return medidas
  } catch {
    return null
  }
}

/** Lo que tarda cada palabra en pasar de borrosa a nítida («palabra a palabra, de borrosa a nítida»). */
export const PALABRA_NITIDA_S = 0.3

/**
 * La salida de un rótulo en ASS, sobre las etiquetas de su entrada: se funde (\fad, con el fundido de entrada que ya
 * tuviera), se encoge (\fscx) o se desenfoca (\blur) en sus últimos segundos. Lo mismo que salidaTexto (el monitor).
 */
export function conSalidaAss(t: TextoTL, inicio0: string, eme: number): string {
  const inicio = conBucleAss(t, inicio0)
  const d = durSalidaTexto(t)
  if (!d) return inicio
  const ms = (s: number) => Math.round(s * 1000)
  // Se va al terminar de verdad (con lo que se le cortó al final, si se sacó un trozo).
  const fin = ms(finReal(t))
  const desde = fin - ms(d)
  // Sin cortar, un \\fad de salida; cortado, la opacidad baja con \\t (el \\fad se mediría desde el corte).
  const fad = /\\fad\((\d+),(\d+)\)/.exec(inicio)
  let etiquetas = !t.cola
    ? fad
      ? inicio.replace(fad[0], `\\fad(${fad[1]},${ms(d)})`)
      : `\\fad(0,${ms(d)})${inicio}`
    : `${inicio}\\t(${desde},${fin},\\alpha&HFF&)`
  if (t.salida === 'encoger') etiquetas += `\\t(${desde},${fin},\\fscx40\\fscy40)`
  if (t.salida === 'agrandar') etiquetas += `\\t(${desde},${fin},\\fscx140\\fscy140)`
  if (t.salida === 'desenfoque') etiquetas += `\\t(${desde},${fin},\\blur${Math.round(DESENFOQUE_TEXTO * eme * 10) / 10})`
  return etiquetas
}

/**
 * El bucle de un rótulo en ASS: un \t por tramo (tramosBucle), que lleva la escala y el giro de un estado al otro y,
 * al final, de vuelta. El giro se suma al del rótulo (el MP4 lo gira al revés que el monitor: \frz es antihorario).
 * Lo mismo que bucleTexto (el monitor).
 */
export function conBucleAss(t: TextoTL, inicio: string): string {
  const tramos = tramosBucle(t)
  if (!tramos.length) return inicio
  const ms = (s: number) => Math.round(s * 1000)
  const giroBase = t.giro ?? 0
  const giraTodo = tramos.some((x) => x.giro !== 0)
  const partes = tramos.map((x) => {
    const escala = Math.round(x.escala * 1000) / 10
    return `\\t(${ms(x.desde)},${ms(x.hasta)},\\fscx${escala}\\fscy${escala}${giraTodo ? `\\frz${Math.round(-(giroBase + x.giro) * 10) / 10}` : ''})`
  })
  return `${inicio}${partes.join('')}`
}

export function animarAss(t: TextoTL, lineas: string, libre: { x: number; y: number; baja: number } | null, eme = 60): { inicio: string; cuerpo: string } {
  const ms = (s: number) => Math.round(s * 1000)
  const borroso = Math.round(DESENFOQUE_TEXTO * eme * 10) / 10
  if (t.animacion === 'desenfoque') {
    // De borroso a nítido (y apareciendo), como el monitor.
    return { inicio: `\\fad(250,0)\\blur${borroso}\\t(0,350,\\blur0)`, cuerpo: lineas }
  }
  if (t.animacion === 'pop') {
    return { inicio: '\\fscx45\\fscy45\\fad(80,0)\\t(0,130,\\fscx117\\fscy117)\\t(130,240,\\fscx100\\fscy100)', cuerpo: lineas }
  }
  if (t.animacion === 'rotulo') {
    // Rótulo: aparece fundiéndose y crece un poco hasta su tamaño (como las etiquetas de un buen video explicativo).
    return { inicio: '\\fad(150,80)\\fscx86\\fscy86\\t(0,200,\\fscx100\\fscy100)', cuerpo: lineas }
  }
  if (t.animacion === 'zoom') {
    return { inicio: '\\fscx160\\fscy160\\fad(200,0)\\t(0,300,\\fscx100\\fscy100)', cuerpo: lineas }
  }
  if (t.animacion === 'juntar') {
    // Las letras se juntan: entran separadas JUNTAR_EM y llegan a su espaciado con aceleración 0,5 (juntarExtra, el monitor).
    const fsp = (em: number) => Math.round(em * eme * 10) / 10
    const base = t.espaciado ?? 0
    return { inicio: `\\fsp${fsp(base + JUNTAR_EM)}\\fad(250,0)\\t(0,${ms(JUNTAR_S)},0.5,\\fsp${fsp(base)})`, cuerpo: lineas }
  }
  if (t.animacion === 'izquierda' || t.animacion === 'derecha') {
    const lado = t.animacion === 'izquierda' ? -1 : 1
    return { inicio: libre ? `\\move(${libre.x + lado * libre.baja * 2},${libre.y},${libre.x},${libre.y},0,350)\\fad(250,0)` : '\\fad(300,0)', cuerpo: lineas }
  }
  if (t.animacion === 'subir') {
    return { inicio: libre ? `\\move(${libre.x},${libre.y + libre.baja},${libre.x},${libre.y},0,350)\\fad(250,0)` : '\\fad(300,0)', cuerpo: lineas }
  }
  if (t.animacion === 'pintar') {
    // Karaoke: la frase entera se ve en su color (\2c) y cada palabra se rellena del color pintado (\1c) de izquierda a
    // derecha mientras se dice (\kf, en centésimas), al ritmo de sus tiempos: lo mismo que el monitor.
    const cs = (s: number) => Math.max(1, Math.round(s * 100))
    const tiempos = tiemposPalabras(t)
    const base = colorAss(t.color ?? '#ffffff').replace('&H00', '&H')
    const pintado = colorAss(t.pintado ?? COLOR_PINTADO).replace('&H00', '&H')
    let k = 0
    let reloj = 0
    const cuerpo = lineas
      .split(/(\\N|\s+)/)
      .filter((x) => x !== undefined && x !== '')
      .map((x) => {
        if (x === '\\N' || /^\s+$/.test(x)) return x
        const w = tiempos[k++] ?? { inicio: reloj, dura: 0.3 }
        const fin = w.inicio + w.dura
        // Ya dicha antes de este trozo: pintada desde el principio. A medias: termina de pintarse en lo que le queda.
        if (fin <= 0) return `{\\k0}${x}`
        const espera = Math.max(0, w.inicio - reloj)
        reloj = fin
        return `{${espera > 0.005 ? `\\k${cs(espera)}` : ''}\\kf${cs(w.inicio < 0 ? fin : w.dura)}}${x}`
      })
      .join('')
    return { inicio: `\\2c${base}&\\1c${pintado}&`, cuerpo }
  }
  // «Píldora» sin el motor (si falló): las palabras salen una a una al ritmo de la voz, sin su píldora.
  const unaAUna = porPalabras(t.animacion) || t.animacion === 'pildora'
  if (!unaAUna && t.animacion !== 'maquina') return { inicio: '', cuerpo: lineas }
  // El borde y la caja siguen a la letra: con caja, su transparencia es la del estilo (o opaca si es de color).
  const { letra, borde, sombra } = alfasAss(t)
  const paso = pasoAnimacion(t)
  const palabras = tiemposPalabras(t)
  const oculta = '\\1a&HFF&\\3a&HFF&\\4a&HFF&'
  const visible = `\\1a&H${letra}&\\3a&H${borde}&\\4a&H${sombra}&`
  // Se trocea sin romper los saltos de línea (\N) ni los espacios.
  const nitida = t.animacion === 'palabras-desenfoque'
  const piezas = unaAUna ? lineas.split(/(\\N|\s+)/) : lineas.split(/(\\N)|/)
  let n = 0
  const cuerpo = piezas
    .filter((x) => x !== undefined && x !== '')
    .map((x) => {
      if (x === '\\N' || /^\s+$/.test(x)) return x
      const a = unaAUna ? ms(palabras[n]?.inicio ?? n * paso) : ms(n * paso)
      n++
      // De borrosa a nítida: la palabra aparece desenfocada y se aclara mientras se ve.
      if (nitida) return `{${oculta}\\blur${borroso}\\t(${a},${a + ms(PALABRA_NITIDA_S)},${visible}\\blur0)}${x}`
      return `{${oculta}\\t(${a},${a + ms(APARECER_S)},${visible})}${x}`
    })
    .join('')
  return { inicio: '', cuerpo }
}

/**
 * Copia las letras de documental (Playfair Display, Anton) a `fuentes/` del proyecto para que los
 * rótulos del MP4 las usen (libass las busca ahí). Devuelve si quedaron.
 */
export function letrasEn(carpeta: string): boolean {
  try {
    const origen = rutaScriptPython('fuentes')
    const destino = join(carpeta, 'fuentes')
    // Las letras propias del proyecto (las del agente) ya están en `fuentes/`: con ellas también hay que mirar ahí.
    if (!existsSync(origen)) return existsSync(destino) && readdirSync(destino).some((n) => /\.(ttf|otf)$/i.test(n))
    mkdirSync(destino, { recursive: true })
    for (const n of readdirSync(origen)) if (n.endsWith('.ttf') && !existsSync(join(destino, n))) copyFileSync(join(origen, n), join(destino, n))
    return true
  } catch {
    return false
  }
}
