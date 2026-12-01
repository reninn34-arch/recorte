import type { TranscriptSegment } from '../types'
import { DURACION_MINIMA, nuevoId } from './base'
import { FUENTE_PRINCIPAL } from './clips'
import type { Timeline } from './documento'
import { ajustarTextos } from './editar'
import { duracionTimeline, tramos } from './leer'
import { clipEnFuente } from './rampas'
import { palabrasDe, type TextoTL } from './textos'

// ===== Subtítulos editables (como «Texto › Subtítulos» de Premiere) =====

/** Los estilos de los subtítulos: cómo se ven todos de una vez. */
export const ESTILOS_SUBTITULO: { id: string; nombre: string; para: string; estilo: Partial<TextoTL> }[] = [
  { id: 'clasico', nombre: 'Clásico', para: 'letra blanca sobre caja negra, abajo', estilo: { posicion: 'abajo', caja: '#000000' } },
  { id: 'redes', nombre: 'Redes', para: 'grandes, amarillos y palabra a palabra, como en TikTok', estilo: { posicion: 'abajo', x: 0.5, y: 0.72, fuente: 'gruesa', tamano: 1.5, color: '#ffe14d', sinCaja: true, animacion: 'palabras' } },
  { id: 'rotulo', nombre: 'Rótulo', para: 'letra negra blanca en una caja oscura, frases cortas y las palabras entre *asteriscos* en color', estilo: { posicion: 'abajo', x: 0.5, y: 0.76, fuente: 'negra', tamano: 1.45, caja: '#0a2540', animacion: 'rotulo', colorClave: '#5fb4f0' } },
  { id: 'pintadas', nombre: 'Pintadas', para: 'la frase entera y cada palabra se pinta de color cuando se dice', estilo: { posicion: 'abajo', x: 0.5, y: 0.74, fuente: 'gruesa', tamano: 1.5, sinCaja: true, animacion: 'pintar' } },
  { id: 'limpio', nombre: 'Limpio', para: 'solo la letra con su borde, sin caja', estilo: { posicion: 'abajo', sinCaja: true, tamano: 1.1 } },
  { id: 'titular', nombre: 'Titular', para: 'condensados y grandes, al centro', estilo: { posicion: 'centro', fuente: 'titular', tamano: 2, sinCaja: true, animacion: 'pop' } }
]

/**
 * Hace subtítulos editables desde lo que se dice (la transcripción de los clips y las frases de narración): un texto
 * por frase corta (hasta `maxPalabras`), en su segundo, con el estilo elegido. Los subtítulos de antes se reemplazan.
 */
/** Una palabra de una frase de voz, con sus segundos dentro de su audio (de la transcripción de ese audio). */
export interface PalabraVoz {
  texto: string
  inicio: number
  fin: number
}

export function subtitulosDesdeVoz(
  tl: Timeline,
  transcript: TranscriptSegment[] | undefined,
  estilo: Partial<TextoTL>,
  maxPalabras = 6,
  /** Las palabras de cada audio de voz (por su archivo), para que los subtítulos vayan con lo que se dice. */
  palabrasVoces?: Record<string, PalabraVoz[]>
): Timeline {
  type Palabra = { texto: string; inicio: number; fin: number; palabras?: Palabra[] }
  const palabras: Palabra[] = []
  for (const tr of tramos(tl)) {
    if (tr.clip.fuente !== FUENTE_PRINCIPAL || tr.clip.mudo || !transcript?.length) continue
    for (const seg of transcript) {
      for (const w of seg.words) {
        if (w.end <= tr.clip.entrada || w.start >= tr.clip.salida || !w.text.trim()) continue
        palabras.push({
          texto: w.text.trim(),
          inicio: tr.inicio + clipEnFuente(tr.clip, Math.max(w.start, tr.clip.entrada)),
          fin: tr.inicio + clipEnFuente(tr.clip, Math.min(w.end, tr.clip.salida))
        })
      }
    }
  }
  // La narración puesta frase a frase: con la transcripción de su audio, cada palabra en su segundo (su texto manda:
  // está bien escrito); sin ella, repartidas en lo que dura.
  for (const v of tl.voces ?? []) {
    const lista = v.texto.split(/\s+/).filter(Boolean)
    const d0 = v.desde ?? 0
    const largoV = v.largo ?? d0 + v.duracion
    if (d0 > 0.001 || v.duracion < largoV - 0.001) {
      // Un pedazo de la frase (dividida o recortada): solo las palabras de su tramo del archivo, corridas a su sitio.
      const todas = palabrasVoces?.[v.archivo] ?? []
      const texto = lista.length ? lista : todas.map((w) => w.texto)
      texto.forEach((t, k) => {
        const w = todas.length
          ? todas[Math.min(todas.length - 1, Math.floor((k * todas.length) / texto.length))]
          : { inicio: (largoV * k) / texto.length, fin: (largoV * (k + 1)) / texto.length }
        if (w.inicio < d0 - 0.05 || w.inicio >= d0 + v.duracion) return
        const inicio = v.inicio + Math.max(0, w.inicio - d0)
        const fin = v.inicio + Math.min(v.duracion, w.fin - d0)
        palabras.push({ texto: t, inicio, fin: Math.max(inicio + 0.05, fin) })
      })
      continue
    }
    const oidas = (palabrasVoces?.[v.archivo] ?? []).filter((w) => w.inicio < v.duracion)
    if (oidas.length) {
      const texto = lista.length ? lista : oidas.map((w) => w.texto)
      texto.forEach((t, k) => {
        // Cada palabra escrita toma el tiempo de la palabra oída que le toca (en proporción si no cuentan igual).
        const w = oidas[Math.min(oidas.length - 1, Math.floor((k * oidas.length) / texto.length))]
        const siguiente = k + 1 < texto.length ? oidas[Math.min(oidas.length - 1, Math.floor(((k + 1) * oidas.length) / texto.length))] : null
        const inicio = v.inicio + w.inicio
        const fin = v.inicio + Math.min(v.duracion, siguiente && siguiente !== w ? siguiente.inicio : w.fin)
        palabras.push({ texto: t, inicio, fin: Math.max(inicio + 0.05, fin) })
      })
      continue
    }
    lista.forEach((texto, k) => palabras.push({ texto, inicio: v.inicio + (v.duracion * k) / lista.length, fin: v.inicio + (v.duracion * (k + 1)) / lista.length }))
  }
  palabras.sort((a, b) => a.inicio - b.inicio)
  const bloques: Palabra[] = []
  let actual: Palabra[] = []
  const cerrar = () => {
    if (!actual.length) return
    bloques.push({ texto: actual.map((p) => p.texto).join(' '), inicio: actual[0].inicio, fin: actual[actual.length - 1].fin, palabras: [...actual] })
    actual = []
  }
  palabras.forEach((p, i) => {
    const previa = actual[actual.length - 1]
    // Lleno: se corta, salvo que la frase acabe en una o dos palabras más (no se deja «más.» solo).
    const acabaPronto = palabras.slice(i, i + 2).some((x) => /[.?!…]$/.test(x.texto))
    if (previa && (p.inicio - previa.fin > 0.6 || (actual.length >= maxPalabras && !acabaPronto) || actual.length >= maxPalabras + 2)) cerrar()
    actual.push(p)
    // En el punto siempre; en la coma, si ya hay una frase con sentido (tres palabras o más).
    if (/[.?!…]$/.test(p.texto) || (/[,;:]$/.test(p.texto) && actual.length >= 3)) cerrar()
  })
  cerrar()
  const total = duracionTimeline(tl)
  const subs: TextoTL[] = bloques.map((b, k) => {
    const siguiente = bloques[k + 1]?.inicio ?? total
    const fin = Math.min(siguiente, Math.max(b.fin, b.inicio + 0.6), total)
    // Cuándo se dice cada palabra: así «palabra a palabra» y «pintar» van con la voz.
    const tiempos = (b.palabras ?? []).flatMap((p) => palabrasDe(p.texto).map(() => Math.round((p.inicio - b.inicio) * 1000) / 1000))
    return {
      ...estilo,
      id: nuevoId('texto'),
      inicio: b.inicio,
      duracion: Math.max(DURACION_MINIMA, fin - b.inicio),
      texto: b.texto,
      posicion: estilo.posicion ?? 'abajo',
      subtitulo: true,
      ...(tiempos.length === palabrasDe(b.texto).length ? { tiempos } : {})
    }
  })
  return { ...tl, textos: ajustarTextos([...tl.textos.filter((x) => !x.subtitulo), ...subs], total) }
}

/** Quita los subtítulos hechos desde la voz (los demás textos se quedan). */
export function quitarSubtitulos(tl: Timeline): Timeline {
  return { ...tl, textos: tl.textos.filter((x) => !x.subtitulo) }
}

/** Plantillas de rótulos (como los gráficos esenciales de Premiere): un texto ya armado para cambiarle las palabras. */
export const PLANTILLAS_TEXTO: { id: string; nombre: string; para: string; texto: string; estilo: Partial<TextoTL> }[] = [
  { id: 'inferior', nombre: 'Rótulo inferior', para: 'el nombre y el cargo de quien habla', texto: 'Nombre Apellido\nCargo o dato', estilo: { posicion: 'abajo', x: 0.27, y: 0.83, tamano: 0.9, caja: '#111827', animacion: 'subir' } },
  { id: 'titulo', nombre: 'Título grande', para: 'abrir el video o una sección', texto: 'TÍTULO', estilo: { posicion: 'centro', fuente: 'titular', tamano: 3, sinCaja: true, animacion: 'pop' } },
  { id: 'cita', nombre: 'Cita', para: 'una frase que importa', texto: '«Una frase que importa»', estilo: { posicion: 'centro', fuente: 'cursiva', tamano: 1.6, sinCaja: true, animacion: 'palabras' } },
  { id: 'llamado', nombre: 'Llamado a la acción', para: 'que te sigan, escriban o compren', texto: 'Síguenos para más', estilo: { posicion: 'abajo', x: 0.5, y: 0.8, fuente: 'gruesa', tamano: 1.3, caja: '#ff3b30', animacion: 'pop' } },
  { id: 'dato', nombre: 'Dato', para: 'un número grande con su explicación', texto: '87 %\nde la gente no lo sabe', estilo: { posicion: 'centro', fuente: 'gruesa', tamano: 2, sinCaja: true, color: '#ffe14d', animacion: 'subir' } }
]
