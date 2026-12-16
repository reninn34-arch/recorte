/**
 * Exporta el proyecto editable para Premiere Pro y DaVinci Resolve: una carpeta con
 *  - `NOMBRE.xml`: la timeline en XML de Final Cut Pro 7, que importan los dos (los clips apuntan a los archivos de siempre);
 *  - `NOMBRE-textos.mov`: los rótulos y subtítulos ya dibujados, con transparencia (ProRes 4444), en la pista de arriba;
 *  - `NOMBRE-textos.srt`: los mismos textos como subtítulos, para editarlos allá;
 *  - `LEEME.txt`: cómo abrirlo y lo que no pasa (para revisarlo allá).
 * CapCut no importa timelines de otros programas (ni XML ni EDL), así que no hay un formato para él.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { armarXmeml, type ArchivoIntercambio } from '../shared/intercambio'
import { duracionTimeline, FUENTE_PRINCIPAL, timelineActiva, tramos, type Timeline } from '../shared/timeline'
import type { ResultadoEditable } from '../shared/api'
import type { Project } from '../shared/types'
import { rutaLibre, nombreArchivo } from './carpetas'
import { dimensiones, escribirAss, letrasEn } from './exportar'
import { construirBloques } from './render'
import { duracionMedio, ffmpegAsync, probeVideo } from './ffmpeg'
import type { Bloque } from './render'

export interface OpcionesEditable {
  formato: 'original' | 'vertical'
  /** Incluir los subtítulos de lo que se dice (la transcripción) en los textos. */
  subtitulos: boolean
  /** Dónde dejar la carpeta (sin ella, junto a los videos del proyecto). */
  destino: string
  nombre?: string
}


function tiempoSrt(s: number): string {
  const ms = Math.max(0, Math.round(s * 1000))
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor(ms / 60_000) % 60
  const seg = Math.floor(ms / 1000) % 60
  const p = (n: number, d = 2) => String(n).padStart(d, '0')
  return `${p(h)}:${p(m)}:${p(seg)},${p(ms % 1000, 3)}`
}

/** Los textos y lo que se dice, como subtítulos SRT (uno tras otro por su tiempo). */
export function srtDeTextos(timeline: Timeline, voz: Bloque[]): string {
  // Donde ya hay un subtítulo escrito (el guion corregido), la transcripción original sobra: se queda solo de respaldo.
  const escritos = timeline.textos.filter((t) => t.subtitulo && t.texto.trim())
  const tapada = (b: Bloque): boolean => escritos.some((t) => b.start < t.inicio + t.duracion && b.end > t.inicio)
  const lineas = [
    ...timeline.textos.filter((t) => t.texto.trim()).map((t) => ({ a: t.inicio, b: t.inicio + t.duracion, texto: t.texto.trim() })),
    ...voz.filter((b) => !tapada(b)).map((b) => ({ a: b.start, b: b.end, texto: b.texto.trim() }))
  ]
    .filter((x) => x.texto && x.b > x.a)
    .sort((x, y) => x.a - y.a)
  return lineas.map((x, i) => `${i + 1}\n${tiempoSrt(x.a)} --> ${tiempoSrt(x.b)}\n${x.texto}\n`).join('\n')
}

/**
 * La voz transcrita en tiempo de timeline, con la velocidad de cada clip: a velocidad 2, lo que se dice entre los
 * segundos 2 y 3 del clip sale entre 1 y 1,5.
 */
export function vozEnTimeline(proyecto: Project, timeline: Timeline): Bloque[] {
  if (!proyecto.transcript?.length) return []
  const bloques: Bloque[] = []
  for (const tramo of tramos(timeline)) {
    if (tramo.clip.fuente !== FUENTE_PRINCIPAL) continue
    const v = (tramo.clip.salida - tramo.clip.entrada) / Math.max(1e-6, tramo.fin - tramo.inicio)
    for (const b of construirBloques(proyecto, { start: tramo.clip.entrada, end: tramo.clip.salida })) {
      bloques.push({ start: tramo.inicio + b.start / v, end: tramo.inicio + b.end / v, texto: b.texto })
    }
  }
  return bloques
}

export async function exportarEditable(
  proyecto: Project,
  entrada: Timeline,
  carpeta: string,
  opciones: OpcionesEditable,
  onProgreso: (pct: number, texto: string) => void
): Promise<ResultadoEditable> {
  // Lo que se ve y suena: sin las pistas ocultas o silenciadas.
  const timeline = timelineActiva(entrada, { marca: proyecto.brand })
  if (!timeline.clips.length) return { ok: false, error: 'La timeline está vacía: no hay nada que exportar.' }
  const duracion = duracionTimeline(timeline)
  const { ancho, alto } = dimensiones(proyecto, opciones.formato, 'original')
  const fps = proyecto.source.fps > 0 && proyecto.source.fps <= 120 ? proyecto.source.fps : 30
  const base = nombreArchivo(opciones.nombre || `${proyecto.name} editable`, 'editable')
  mkdirSync(opciones.destino, { recursive: true })
  const salida = rutaLibre(opciones.destino, base)
  mkdirSync(salida, { recursive: true })
  const avisos: string[] = []

  onProgreso(0.05, 'Revisando el material')
  // El material: el video principal y los medios de la biblioteca, cada uno con sus medidas.
  const medios: Record<string, ArchivoIntercambio> = {}
  if (existsSync(proyecto.source.path)) {
    let conAudio = true
    try {
      conAudio = (await probeVideo(proyecto.source.path)).hasAudio
    } catch {
      // Si no se puede leer, se supone con sonido (el editor lo dirá si no lo tiene).
    }
    medios[FUENTE_PRINCIPAL] = {
      ruta: proyecto.source.path,
      nombre: proyecto.source.name,
      duracion: proyecto.source.duration,
      ancho: proyecto.source.width,
      alto: proyecto.source.height,
      conVideo: true,
      conAudio
    }
  }
  for (const m of proyecto.medios ?? []) {
    if (!existsSync(m.ruta)) continue
    medios[m.id] = {
      ruta: m.ruta,
      nombre: m.nombre,
      duracion: m.duracion,
      ancho: m.ancho,
      alto: m.alto,
      imagen: m.tipo === 'imagen',
      conVideo: true,
      conAudio: m.tipo === 'video' && m.conAudio
    }
  }

  // Los audios de la carpeta del proyecto: la música, la narración y los efectos (con su duración real).
  const audios: Record<string, ArchivoIntercambio> = {}
  const relativos = new Set<string>([
    ...(timeline.musica ? [timeline.musica.archivo] : []),
    ...(timeline.voces ?? []).map((v) => v.archivo),
    ...(timeline.sonidos ?? []).map((s) => s.archivo)
  ])
  for (const r of relativos) {
    const ruta = join(carpeta, r)
    if (!existsSync(ruta)) continue
    const d = await duracionMedio(ruta)
    if (d > 0) audios[r] = { ruta, nombre: r.split('/').pop() ?? r, duracion: d, conVideo: false, conAudio: true }
  }

  // Los textos: dibujados con el mismo libass del MP4, sobre transparente.
  const voz = opciones.subtitulos ? vozEnTimeline(proyecto, timeline) : []
  // El .srt, con las frases de los subtítulos animados (HyperFrames) tal como están en el guion.
  const conGuion = timelineActiva({ ...entrada, subtitulosHF: undefined })
  writeFileSync(join(salida, `${base}-textos.srt`), srtDeTextos(conGuion, vozEnTimeline(proyecto, timeline)), 'utf8')
  let textos: ArchivoIntercambio | undefined
  const detras = escribirAss(carpeta, proyecto, timeline, [], ancho, alto, 'detras')
  const resto = escribirAss(carpeta, proyecto, timeline, voz, ancho, alto, 'todos')
  const capasAss = [detras, resto].filter((x): x is string => Boolean(x))
  if (capasAss.length) {
    onProgreso(0.2, 'Dibujando los textos con transparencia')
    const conLetras = letrasEn(carpeta)
    const mov = join(salida, `${base}-textos.mov`)
    const cuadros = Math.max(1, Math.round(duracion * fps))
    const filtro = ['format=rgba', ...capasAss.map((a) => `ass=${a}:alpha=1${conLetras ? ':fontsdir=fuentes' : ''}`), 'format=yuva444p10le'].join(',')
    const r = await ffmpegAsync(
      [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', `color=c=black@0.0:s=${ancho}x${alto}:r=${fps}:d=${(cuadros / fps).toFixed(3)},format=rgba`,
        '-vf', filtro,
        '-frames:v', String(cuadros),
        '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16',
        mov
      ],
      { cwd: carpeta, timeout: 60 * 60_000 }
    )
    if (r.status === 0 && existsSync(mov)) {
      textos = { ruta: mov, nombre: `${base}-textos.mov`, duracion: cuadros / fps, ancho, alto, conVideo: true, conAudio: false }
    } else {
      rmSync(mov, { force: true })
      avisos.push('No pude dibujar los textos con transparencia: van solo en el .srt.')
    }
    if (timeline.textos.some((t) => t.animacion || t.claves)) avisos.push('Los textos van ya animados dentro del video de textos: para cambiar uno, usa el .srt o escríbelo allá.')
    if (detras) avisos.push('Los textos que iban detrás de las capas quedan encima de todo.')
  }
  if (timeline.subtitulosHF) avisos.push('Los subtítulos animados con HyperFrames no pasan: van como texto en el .srt.')

  onProgreso(0.85, 'Armando la timeline')
  const { xml, avisos: deXml } = armarXmeml({ nombre: proyecto.name, fps, ancho, alto, timeline, medios, audios, textos })
  avisos.push(...deXml)
  if ((timeline.filtros && Object.values(timeline.filtros).some(Boolean)) || timeline.ajustesCapa?.length) avisos.push('Las capas de ajuste y los filtros de la timeline no pasan.')
  const rutaXml = join(salida, `${base}.xml`)
  writeFileSync(rutaXml, xml, 'utf8')
  writeFileSync(join(salida, 'LEEME.txt'), leeme(base, avisos), 'utf8')
  onProgreso(1, 'Listo')
  return { ok: true, carpeta: salida, xml: rutaXml, avisos }
}

function leeme(base: string, avisos: string[]): string {
  return [
    `Proyecto editable de Obsicut: ${base}`,
    '',
    'Premiere Pro: Archivo > Importar y elige ' + `${base}.xml.`,
    'DaVinci Resolve: Archivo > Importar > Timeline (Import Timeline) y elige ' + `${base}.xml.`,
    'Si te pregunta, deja que importe los clips a la biblioteca (Media Pool).',
    '',
    'Los clips apuntan a tus archivos originales: si los mueves, el programa te pedirá volver a enlazarlos.',
    `Los rótulos y subtítulos van ya dibujados en ${base}-textos.mov (con transparencia), en la pista de video de arriba.`,
    `Para editarlos como texto, importa ${base}-textos.srt como subtítulos.`,
    '',
    'CapCut no importa timelines de otros programas, así que para él no hay formato editable.',
    '',
    ...(avisos.length ? ['Lo que conviene revisar allá:', ...avisos.map((a) => `- ${a}`)] : ['Todo lo de la timeline pasó.']),
    ''
  ].join('\n')
}
