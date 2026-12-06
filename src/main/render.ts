import { spawn } from 'node:child_process'
import type { Project, Word } from '../shared/types'
import { rutaFfmpeg } from './ffmpeg'

/**
 * Piezas comunes de la exportación: subtítulos (ASS y SRT) desde la transcripción, nombres de archivo seguros y la
 * portada del MP4 terminado.
 */

export interface ResultadoRender {
  ok: boolean
  error?: string
  output?: string
  cover?: string
  /** La imagen la pintó el motor (fase 2). */
  conMotor?: boolean
  /** Y la tarjeta gráfica codificó el video (WebCodecs): FFmpeg solo lo copió al MP4 con el sonido. */
  codificadoConGpu?: boolean
  /** Los rótulos los pintó el motor (como en el monitor) y no libass. */
  textosConMotor?: boolean
  /** Las capas de encima también las pintó el motor. */
  capasConMotor?: boolean
}

export interface Bloque {
  start: number
  end: number
  texto: string
}

export function colorAss(hex: string): string {
  const coincidencia = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!coincidencia) return '&H00FFFFFF'
  const [r, g, b] = [
    coincidencia[1].slice(0, 2),
    coincidencia[1].slice(2, 4),
    coincidencia[1].slice(4, 6)
  ]
  return `&H00${b}${g}${r}`.toUpperCase()
}

export function tiempoAss(segundos: number): string {
  const total = Math.max(0, segundos)
  const horas = Math.floor(total / 3600)
  const minutos = Math.floor((total % 3600) / 60)
  const segundosEnteros = Math.floor(total % 60)
  const centesimas = Math.floor((total % 1) * 100)
  return `${horas}:${String(minutos).padStart(2, '0')}:${String(segundosEnteros).padStart(2, '0')}.${String(centesimas).padStart(2, '0')}`
}

function tiempoSrt(segundos: number): string {
  const total = Math.max(0, segundos)
  const horas = Math.floor(total / 3600)
  const minutos = Math.floor((total % 3600) / 60)
  const segundosEnteros = Math.floor(total % 60)
  const milisegundos = Math.floor((total % 1) * 1000)
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}:${String(segundosEnteros).padStart(2, '0')},${String(milisegundos).padStart(3, '0')}`
}

export function escapar(texto: string): string {
  return texto
    .replace(/\\/g, '\\\\')
    .replace(/{/g, '\\{')
    .replace(/}/g, '\\}')
    .replace(/\r?\n/g, ' ')
    .trim()
}

export function nombreSeguro(texto: string): string {
  return (
    texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56) || 'clip'
  )
}

/** Los subtítulos de un tramo del material, en bloques de 3 a 5 palabras con tiempos desde el inicio del tramo. */
export function construirBloques(proyecto: Project, clip: { start: number; end: number }): Bloque[] {
  const duracion = clip.end - clip.start
  const palabras: Word[] = []

  for (const segmento of proyecto.transcript ?? []) {
    if (segmento.end <= clip.start || segmento.start >= clip.end) continue
    for (const palabra of segmento.words ?? []) {
      const inicio = Math.max(palabra.start, clip.start) - clip.start
      const fin = Math.min(palabra.end, clip.end) - clip.start
      const texto = palabra.text.trim()
      if (fin <= inicio || !texto) continue
      palabras.push({ text: texto, start: inicio, end: fin })
    }
  }

  palabras.sort((a, b) => a.start - b.start)

  if (palabras.length === 0) {
    for (const segmento of proyecto.transcript ?? []) {
      if (segmento.end <= clip.start || segmento.start >= clip.end) continue
      const inicio = Math.max(segmento.start, clip.start) - clip.start
      const fin = Math.min(segmento.end, clip.end) - clip.start
      const texto = segmento.text.replace(/\s+/g, ' ').trim()
      if (fin > inicio && texto) palabras.push({ text: texto, start: inicio, end: fin })
    }
  }

  const bloques: Bloque[] = []
  let actual: Word[] = []
  let ultimoFin = 0

  const cerrar = () => {
    if (actual.length === 0) return
    const texto = actual
      .map((palabra) => palabra.text)
      .join(' ')
      .replace(/\s+([,.;:!?])/g, '$1')
    const inicio = Math.max(actual[0].start, ultimoFin)
    const fin = Math.max(actual[actual.length - 1].end, inicio + 0.45)
    if (fin > inicio) {
      bloques.push({ start: inicio, end: Math.min(fin, duracion), texto })
      ultimoFin = fin
    }
    actual = []
  }

  for (const palabra of palabras) {
    const anterior = actual[actual.length - 1]
    const pausa = anterior ? palabra.start - anterior.end : 0
    const textoCon = [...actual, palabra].map((item) => item.text).join(' ')

    if (actual.length >= 5 || textoCon.length > 30 || pausa > 0.6) cerrar()

    actual.push(palabra)
    if (/[.!?]$/.test(palabra.text)) cerrar()
  }

  cerrar()

  return bloques.filter((bloque) => bloque.end - bloque.start >= 0.25)
}

export function construirSrt(bloques: Bloque[]): string {
  return `${bloques
    .map(
      (bloque, indice) =>
        `${indice + 1}\n${tiempoSrt(bloque.start)} --> ${tiempoSrt(bloque.end)}\n${bloque.texto}\n`
    )
    .join('\n')}\n`
}

/** Extrae un fotograma del MP4 ya renderizado: la portada sale con subtítulos y marca. */
export function crearPortada(salida: string, duracion: number): Promise<string | undefined> {
  return new Promise((resolver) => {
    const portada = salida.replace(/\.mp4$/i, '.jpg')
    const instante = Math.min(1.2, Math.max(0.2, duracion * 0.2))
    const hijo = spawn(
      rutaFfmpeg(),
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-ss',
        String(instante),
        '-i',
        salida,
        '-frames:v',
        '1',
        '-q:v',
        '3',
        portada
      ],
      { windowsHide: true }
    )
    hijo.on('error', () => resolver(undefined))
    hijo.on('close', (codigo) => resolver(codigo === 0 ? portada : undefined))
  })
}
