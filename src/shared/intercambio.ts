/**
 * El proyecto editable para otro editor: la timeline como XML de Final Cut Pro 7 (xmeml versión 5), el formato de
 * intercambio que importan tanto Adobe Premiere Pro (Archivo → Importar) como DaVinci Resolve (Archivo → Importar →
 * Timeline). Lo que no tiene equivalente en ese formato no se inventa: se lista en `avisos` para que el usuario sepa
 * qué revisar.
 *
 * Puro y sin Node: recibe la timeline ya lista (la que se ve y suena) y lo que se sabe de cada archivo, y devuelve el texto.
 */
import type { Timeline } from './timeline/documento'
import type { ClipTL } from './timeline/clips'
import { FUENTE_NEGRO } from './timeline/editar'
import { ajustesDe, duracionTimeline, tramos } from './timeline/leer'
import { capasEnOrden, esDebajo } from './timeline/capas'
import { tramosMusica } from './timeline/musica'

/** Lo que se sabe de un archivo que entra en el XML. */
export interface ArchivoIntercambio {
  /** Ruta absoluta en este computador. */
  ruta: string
  nombre: string
  /** Segundos (para una imagen, lo que se quiera: se usa lo que dure su clip). */
  duracion: number
  ancho?: number
  alto?: number
  imagen?: boolean
  conVideo: boolean
  conAudio: boolean
}

export interface EntradaIntercambio {
  nombre: string
  /** Cuadros por segundo reales del proyecto (29.97, 30, 25…). */
  fps: number
  ancho: number
  alto: number
  timeline: Timeline
  /** Los archivos de los clips y las capas, por su fuente (FUENTE_PRINCIPAL o el id del medio). Sin él, el clip se salta. */
  medios: Record<string, ArchivoIntercambio>
  /** Los audios de la carpeta del proyecto (música, narración, efectos), por su ruta relativa (`media/…`). */
  audios: Record<string, ArchivoIntercambio>
  /** Los textos ya dibujados en un video con transparencia, encima de todo. */
  textos?: ArchivoIntercambio
}

export interface SalidaIntercambio {
  xml: string
  /** Lo que no pasa (o pasa a medias) al otro editor, en palabras del usuario. */
  avisos: string[]
}

/** La ruta de un archivo como la quieren Premiere y Resolve: file://localhost/ y cada parte codificada. */
export function urlDeArchivo(ruta: string): string {
  const partes = ruta.replace(/\\/g, '/').split('/').filter((p, i) => p !== '' || i === 0)
  const codificadas = partes.map((p, i) => (i === 0 && /^[A-Za-z]:$/.test(p) ? `${p[0]}%3a` : encodeURIComponent(p)))
  const cuerpo = codificadas.join('/').replace(/^\//, '')
  return `file://localhost/${cuerpo}`
}

function xmlSeguro(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const num = (n: number): string => String(Math.round(n * 1e6) / 1e6)

/** Las pistas: cada pieza va en la primera donde quepa (las que se pisan, en pistas distintas). */
function repartir<T>(piezas: T[], inicio: (p: T) => number, fin: (p: T) => number): T[][] {
  const pistas: { fin: number; piezas: T[] }[] = []
  for (const p of [...piezas].sort((a, b) => inicio(a) - inicio(b))) {
    const libre = pistas.find((x) => x.fin <= inicio(p))
    if (libre) {
      libre.piezas.push(p)
      libre.fin = fin(p)
    } else pistas.push({ fin: fin(p), piezas: [p] })
  }
  return pistas.map((x) => x.piezas)
}

/**
 * Reparte piezas de video en pistas sin cambiar cuál queda encima: van en su orden de composición (la primera, abajo),
 * y cada una sube a la pista siguiente a la más alta de las anteriores que se cruzan con ella en el tiempo.
 */
export function apilar<T>(piezas: T[], inicio: (p: T) => number, fin: (p: T) => number): T[][] {
  const pistas: T[][] = []
  const puestas: { p: T; pista: number }[] = []
  for (const p of piezas) {
    const pista = puestas.filter((x) => inicio(x.p) < fin(p) && inicio(p) < fin(x.p)).reduce((m, x) => Math.max(m, x.pista + 1), 0)
    while (pistas.length <= pista) pistas.push([])
    pistas[pista].push(p)
    puestas.push({ p, pista })
  }
  return pistas.map((x) => [...x].sort((a, b) => inicio(a) - inicio(b)))
}

export function armarXmeml(e: EntradaIntercambio): SalidaIntercambio {
  const fps = e.fps > 0 && e.fps <= 120 ? e.fps : 30
  const base = Math.round(fps)
  const ntsc = Math.abs(fps - base) > 0.005
  const rate = `<rate><timebase>${base}</timebase><ntsc>${ntsc ? 'TRUE' : 'FALSE'}</ntsc></rate>`
  const cuadro = (s: number): number => Math.max(0, Math.round(s * fps))
  const avisos = new Set<string>()
  const tl = e.timeline
  const total = cuadro(duracionTimeline(tl))

  // Cada archivo se describe entero la primera vez y después se nombra por su id (así lo esperan los dos editores).
  const ids = new Map<string, string>()
  const archivo = (a: ArchivoIntercambio, duracionClip: number): string => {
    const previo = ids.get(a.ruta)
    if (previo) return `<file id="${previo}"/>`
    const id = `archivo-${ids.size + 1}`
    ids.set(a.ruta, id)
    const dur = a.imagen ? Math.max(duracionClip, cuadro(3600)) : cuadro(a.duracion)
    const video = a.conVideo
      ? `<video><samplecharacteristics>${rate}<width>${a.ancho ?? e.ancho}</width><height>${a.alto ?? e.alto}</height></samplecharacteristics></video>`
      : ''
    const audio = a.conAudio ? `<audio><samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics><channelcount>2</channelcount></audio>` : ''
    return `<file id="${id}"><name>${xmlSeguro(a.nombre)}</name><pathurl>${xmlSeguro(urlDeArchivo(a.ruta))}</pathurl>${rate}<duration>${dur}</duration><media>${video}${audio}</media></file>`
  }

  let n = 0
  const idClip = () => `clip-${++n}`

  /** Movimiento básico: escala (100 = su tamaño en píxeles), centro (fracción del cuadro desde el medio) y giro. */
  const movimiento = (escala: number, dx: number, dy: number, giro: number): string => {
    const normal = Math.abs(escala - 100) < 0.01 && Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4 && Math.abs(giro) < 0.01
    if (normal) return ''
    return (
      `<filter><effect><name>Basic Motion</name><effectid>basic</effectid><effectcategory>motion</effectcategory>` +
      `<effecttype>motion</effecttype><mediatype>video</mediatype>` +
      `<parameter><parameterid>scale</parameterid><name>Scale</name><valuemin>0</valuemin><valuemax>1000</valuemax><value>${num(escala)}</value></parameter>` +
      `<parameter><parameterid>rotation</parameterid><name>Rotation</name><valuemin>-8640</valuemin><valuemax>8640</valuemax><value>${num(giro)}</value></parameter>` +
      `<parameter><parameterid>center</parameterid><name>Center</name><value><horiz>${num(dx)}</horiz><vert>${num(dy)}</vert></value></parameter>` +
      `</effect></filter>`
    )
  }

  const nivel = (v: number): string =>
    Math.abs(v - 1) < 0.001
      ? ''
      : `<filter><effect><name>Audio Levels</name><effectid>audiolevels</effectid><effectcategory>audiolevels</effectcategory>` +
        `<effecttype>audiolevels</effecttype><mediatype>audio</mediatype><parameter><parameterid>level</parameterid>` +
        `<name>Level</name><valuemin>0</valuemin><valuemax>3.98109</valuemax><value>${num(Math.max(0, v))}</value></parameter></effect></filter>`

  const velocidadFiltro = (v: number): string =>
    Math.abs(v - 1) < 0.001
      ? ''
      : `<filter><effect><name>Time Remap</name><effectid>timeremap</effectid><effectcategory>motion</effectcategory>` +
        `<effecttype>motion</effecttype><mediatype>video</mediatype>` +
        `<parameter><parameterid>variablespeed</parameterid><name>variablespeed</name><value>0</value></parameter>` +
        `<parameter><parameterid>speed</parameterid><name>speed</name><valuemin>-100000</valuemin><valuemax>100000</valuemax><value>${num(v * 100)}</value></parameter>` +
        `<parameter><parameterid>reverse</parameterid><name>reverse</name><value>FALSE</value></parameter>` +
        `</effect></filter>`

  const clipitem = (o: {
    a: ArchivoIntercambio
    nombre: string
    inicio: number
    fin: number
    entrada: number
    tipo: 'video' | 'audio'
    filtros?: string
    /** La velocidad: con otra que 1, la entrada, la salida y la duración del material van en su escala (como FCP 7). */
    velocidad?: number
  }): string => {
    const largo = o.fin - o.inicio
    const v = o.velocidad ?? 1
    const fuente = o.tipo === 'audio' ? `<sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>` : ''
    return (
      `<clipitem id="${idClip()}"><name>${xmlSeguro(o.nombre)}</name><enabled>TRUE</enabled><duration>${o.a.imagen ? Math.max(largo, cuadro(3600)) : cuadro(o.a.duracion / v)}</duration>${rate}` +
      `<start>${o.inicio}</start><end>${o.fin}</end><in>${o.entrada}</in><out>${o.entrada + largo}</out>` +
      `${archivo(o.a, largo)}${fuente}${o.filtros ?? ''}</clipitem>`
    )
  }

  // ----- La pista principal: los clips uno tras otro, con su encuadre, su velocidad y sus fundidos -----
  const principalV: string[] = []
  const principalA: string[] = []
  const lista = tramos(tl)
  lista.forEach((tr, i) => {
    const a = e.medios[tr.clip.fuente]
    if (!a) {
      avisos.add(
        tr.clip.fuente === FUENTE_NEGRO ? 'Los cuadros en negro quedan como un hueco (se ve negro igual).' : 'Un clip cuyo archivo ya no está quedó como un hueco.'
      )
      return
    }
    const c: ClipTL = tr.clip
    const inicio = cuadro(tr.inicio)
    const fin = cuadro(tr.fin)
    if (fin <= inicio) return
    // Con rampa, la velocidad fija que cubre el mismo tramo de la fuente en el mismo tiempo de la timeline.
    const v = c.rampa?.length ? (c.salida - c.entrada) / Math.max(1e-6, tr.fin - tr.inicio) : (c.velocidad ?? 1)
    if (c.rampa?.length) avisos.add('Las rampas de velocidad van como velocidad fija (la media del tramo), sin sonido: ajústalas allá.')
    if (c.anidado?.length) avisos.add('Los clips anidados van como un solo clip de su primer material.')
    const entrada = a.imagen ? 0 : cuadro(c.entrada / v)
    // Encuadre: cabe entero o llena el cuadro, por el zoom y el tamaño, corrido y girado.
    const aj = { ...ajustesDe(c) }
    // Lo animado con fotogramas clave queda en su primer valor.
    for (const [k, lista] of Object.entries(c.claves ?? {}) as [string, { f: number; v: number }[] | undefined][]) {
      const primera = lista?.length ? [...lista].sort((x, y) => x.f - y.f)[0] : undefined
      if (primera && k in aj) (aj as Record<string, number>)[k] = primera.v
    }
    const anchoM = a.ancho ?? e.ancho
    const altoM = a.alto ?? e.alto
    const ajuste = c.llenar ? Math.max(e.ancho / anchoM, e.alto / altoM) : Math.min(e.ancho / anchoM, e.alto / altoM)
    const zoom = aj.zoom * aj.escala
    const sobraX = (anchoM * ajuste * (aj.zoom - 1)) / e.ancho
    const sobraY = (altoM * ajuste * (aj.zoom - 1)) / e.alto
    const dx = aj.posx + (0.5 - aj.cx) * sobraX
    const dy = aj.posy + (0.5 - aj.cy) * sobraY
    const filtrosV = velocidadFiltro(v) + movimiento(ajuste * zoom * 100, dx, dy, aj.giro)
    if (c.claves && Object.keys(c.claves).length) avisos.add('Los movimientos con fotogramas clave quedan en su primer valor.')
    if (c.lut || c.curvas || hayColor(c)) avisos.add('El color (ajustes, curvas y LUT) no pasa: corrígelo allá.')
    if ((c.filtros && Object.values(c.filtros).some(Boolean)) || c.zonas?.length) avisos.add('Los filtros y las zonas tapadas no pasan.')
    if (c.transicion && c.transicion !== 'fundido' && c.fundido) avisos.add('Las transiciones especiales van como fundido cruzado.')

    // El fundido de entrada: un fundido cruzado centrado en el corte con el clip anterior.
    if (c.fundido && i > 0 && principalV.length) {
      const d = cuadro(c.fundido)
      principalV.push(
        `<transitionitem><start>${inicio - Math.floor(d / 2)}</start><end>${inicio + Math.ceil(d / 2)}</end><alignment>center</alignment>${rate}` +
          `<effect><name>Cross Dissolve</name><effectid>Cross Dissolve</effectid><effectcategory>Dissolve</effectcategory>` +
          `<effecttype>transition</effecttype><mediatype>video</mediatype></effect></transitionitem>`
      )
    }
    if (a.conVideo || a.imagen) principalV.push(clipitem({ a, nombre: a.nombre, inicio, fin, entrada, tipo: 'video', filtros: filtrosV, velocidad: a.imagen ? 1 : v }))
    if (a.conAudio && !c.mudo && !a.imagen && !c.rampa?.length) {
      const vol = c.sonido?.volumen ?? 1
      principalA.push(clipitem({ a, nombre: a.nombre, inicio, fin, entrada, tipo: 'audio', filtros: velocidadFiltro(v).replace('<mediatype>video</mediatype>', '<mediatype>audio</mediatype>') + nivel(vol), velocidad: v }))
    }
  })

  // ----- Las capas: debajo del video o encima, cada una en su sitio y su tamaño -----
  const capas = capasEnOrden((tl.capas ?? []).filter((c) => !c.oculto && e.medios[c.fuente]))
  const pistaCapas = (grupo: typeof capas): string[][] =>
    apilar(grupo, (c) => c.inicio, (c) => c.inicio + c.duracion).map((pista) =>
      pista.flatMap((c) => {
        const a = e.medios[c.fuente]
        const escala = ((c.ancho * e.ancho) / (a.ancho ?? e.ancho)) * 100
        if (c.entrada || c.salida) avisos.add('Las entradas y salidas animadas de las capas no pasan.')
        if (c.redondeo || c.borde || c.sombraCapa) avisos.add('Las esquinas redondeadas, bordes y sombras de las capas no pasan.')
        const filtros = movimiento(escala, c.x - 0.5, c.y - 0.5, c.giro ?? 0)
        if (a.imagen || !(a.duracion > 0.05)) {
          const inicio = cuadro(c.inicio)
          const fin = cuadro(c.inicio + c.duracion)
          return fin > inicio ? [clipitem({ a, nombre: a.nombre, inicio, fin, entrada: 0, tipo: 'video', filtros })] : []
        }
        // Un video más corto que su capa se repite: cada vuelta es otro clip que empieza donde acabó el anterior.
        const items: string[] = []
        const finT = c.inicio + c.duracion
        let ini = c.inicio
        let desde = (c.desde ?? 0) % a.duracion
        while (finT - ini > 0.01) {
          const largo = Math.min(finT - ini, a.duracion - desde)
          const i0 = cuadro(ini)
          const f0 = cuadro(ini + largo)
          if (f0 > i0) items.push(clipitem({ a, nombre: a.nombre, inicio: i0, fin: f0, entrada: cuadro(desde), tipo: 'video', filtros }))
          ini += largo
          desde = 0
        }
        return items
      })
    )
  const debajo = pistaCapas(capas.filter((c) => esDebajo(c)))
  const encima = pistaCapas(capas.filter((c) => !esDebajo(c)))

  // ----- Los textos: un video con transparencia encima de todo -----
  const pistaTextos: string[] = []
  if (e.textos && total > 0) pistaTextos.push(clipitem({ a: e.textos, nombre: 'Textos', inicio: 0, fin: Math.min(total, cuadro(e.textos.duracion)), entrada: 0, tipo: 'video' }))

  // ----- Sonido: la música (en trozos y repetida si hace falta), la narración y los efectos -----
  const pistasMusica: string[] = []
  if (tl.musica) {
    const a = e.audios[tl.musica.archivo]
    if (a && a.duracion > 0.05) {
      for (const t of tramosMusica(tl)) {
        let ini = t.inicio
        let desde = (t.desde ?? 0) % a.duracion
        const finT = t.inicio + t.duracion
        // Se repite: cada vuelta es otro clip que empieza donde acabó el anterior.
        while (finT - ini > 0.01) {
          const largo = Math.min(finT - ini, a.duracion - desde)
          const i0 = cuadro(ini)
          const f0 = cuadro(ini + largo)
          if (f0 > i0) pistasMusica.push(clipitem({ a, nombre: tl.musica.nombre || a.nombre, inicio: i0, fin: f0, entrada: cuadro(desde), tipo: 'audio', filtros: nivel(tl.musica.volumen) }))
          ini += largo
          desde = 0
        }
      }
      if (tl.musica.ducking) avisos.add('La música no baja sola cuando hablas (ducking): ajústalo allá.')
    }
  }
  const sueltos = [
    ...(tl.voces ?? []).map((v) => ({ archivo: v.archivo, inicio: v.inicio, duracion: v.duracion, desde: v.desde ?? 0, volumen: v.volumen ?? 1, nombre: 'Narración' })),
    ...(tl.sonidos ?? []).map((s) => ({ archivo: s.archivo, inicio: s.inicio, duracion: s.duracion, desde: s.desde ?? 0, volumen: s.volumen ?? 0.6, nombre: s.nombre }))
  ].filter((s) => e.audios[s.archivo])
  const pistasSueltas = repartir(sueltos, (s) => s.inicio, (s) => s.inicio + s.duracion).map((pista) =>
    pista.flatMap((s) => {
      const a = e.audios[s.archivo]
      const inicio = cuadro(s.inicio)
      const fin = cuadro(s.inicio + Math.min(s.duracion, Math.max(0, a.duracion - s.desde) || s.duracion))
      return fin > inicio ? [clipitem({ a, nombre: s.nombre || a.nombre, inicio, fin, entrada: cuadro(s.desde), tipo: 'audio', filtros: nivel(s.volumen) })] : []
    })
  )

  // ----- Las marcas -----
  const marcas = (tl.marcadores ?? [])
    .map((m) => `<marker><name>${xmlSeguro(m.nombre ?? '')}</name><comment></comment><in>${cuadro(m.t)}</in><out>-1</out></marker>`)
    .join('')

  const pista = (items: string[]) => `<track><enabled>TRUE</enabled><locked>FALSE</locked>${items.join('')}</track>`
  const pistasVideo = [...debajo, principalV, ...encima, ...(pistaTextos.length ? [pistaTextos] : [])].filter((p) => p.length)
  const pistasAudio = [principalA, ...(pistasMusica.length ? [pistasMusica] : []), ...pistasSueltas].filter((p) => p.length)

  const formato =
    `<format><samplecharacteristics>${rate}<width>${e.ancho}</width><height>${e.alto}</height>` +
    `<anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics></format>`

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="5">` +
    `<sequence id="secuencia-1"><name>${xmlSeguro(e.nombre)}</name><duration>${total}</duration>${rate}` +
    `<timecode>${rate}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>` +
    `<media><video>${formato}${pistasVideo.map(pista).join('')}</video>` +
    `<audio><numOutputChannels>2</numOutputChannels>${pistasAudio.map(pista).join('')}</audio></media>${marcas}</sequence></xmeml>\n`

  return { xml, avisos: [...avisos] }
}

/** Si el clip tiene algo de color propio (lo que el formato no lleva). */
function hayColor(c: ClipTL): boolean {
  const aj = c.ajustes as Record<string, unknown> | undefined
  if (!aj) return false
  const neutros: Record<string, number> = { brillo: 0, contraste: 1, saturacion: 1, exposicion: 0, altas: 0, sombras: 0, blancos: 0, negros: 0, temperatura: 0, tinte: 0, sepia: 0, tono: 0, invertir: 0, rgb: 0, resplandor: 0 }
  return Object.entries(neutros).some(([k, v]) => typeof aj[k] === 'number' && Math.abs((aj[k] as number) - v) > 1e-3)
}
