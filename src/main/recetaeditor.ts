import { rutaSonidoPaquete } from './paquetesonidos'
import { createHash, randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import {
  duracionesDeMedios,
  FUENTE_PRINCIPAL,
  normalizarTimeline,
  nuevoId,
  palabrasDe,
  ANIMAR_CAPA,
  BUCLES_CAPA,
  normalizarBucleCapa,
  ENTRADAS_CAPA,
  SALIDAS_CAPA,
  MARGEN_ANIMAR,
  TRANSICIONES,
  type TipoAnimar,
  type TransicionClip,
  type CapaTL,
  type ClipTL,
  type EntradaCapa,
  type PosicionTexto,
  pistaSonidoLibre,
  type SonidoTL,
  type SubtitulosHF,
  type TextoTL,
  type AnimacionTexto,
  type SalidaTexto,
  ANIMACIONES_TEXTO,
  FUENTES_TEXTO,
  LIMITE_TRAZO,
  SALIDAS_TEXTO,
  BUCLES_TEXTO,
  type BucleTexto,
  type CapaAjusteTL,
  type Timeline,
  type VozTL
} from '../shared/timeline'
import { type ColoresMarca, estiloDeObsicut, estiloDeSubtitulosHF, MARCA_POR_DEFECTO } from '../shared/timeline/subtitulosEstilo'
import type { MedioProyecto } from '../shared/types'
import { resolverBinario } from './binarios'
import { ejecutar } from './crear'
import { buscarPython, rutaScriptPython } from './transcribir'
import { duracionMedio, probeVideo } from './ffmpeg'
import { registrarLetra } from './letras'
import { listarPiezas } from './piezas'
import { elementosDeGrafico, grupoNuevo, normalizarGrafico } from '../shared/grafico'
import { ajustesOscurecer, apiladas, camaraFoto, collage, comparar, encuadreDe, marca, objeto, pngLiso, ultimoCuadro, zonasDeClip, type ContextoPiezas, type Momento } from './recetapiezas'
import type { LetraTL } from '../shared/timeline'

/**
 * De la receta del agente al editor. El agente hace el video con el kit a partir de una
 * receta (qué foto o video, cuándo, con qué rótulo, la voz frase a frase, la música). Aquí esa
 * receta se vuelve una timeline: cada recurso queda en su pista y se toca a mano, sin volver
 * a pedirle nada al agente.
 *
 * Cada pieza del kit tiene su forma en el editor (las de varias fotos están en recetapiezas.ts). Solo una pieza que
 * el editor no conoce (algo que el agente programó aparte) entra como un tramo del video ya renderizado: no se
 * pierde, solo es menos editable. Ese video es el «principal» del proyecto.
 */

const EXT_IMAGEN = ['.png', '.jpg', '.jpeg', '.webp']
/** Las piezas del kit que se dibujan encima de la escena y en el editor son rótulos sueltos. */
export const PIEZAS_ENCIMA = ['titulo', 'etiqueta', 'palabras']
/**
 * Las letras del kit y su equivalente en el editor, la misma letra: la «fina» del kit es Segoe UI Light (la «ligera»
 * del editor), su «normal» es Segoe UI (la «fina» del editor) y su «negrita», negrita (la «normal», Arial negrita).
 */
const LETRA_EDITOR: Record<string, string> = { fina: 'ligera', normal: 'fina', negrita: 'normal', gruesa: 'gruesa', serif: 'elegante', cursiva: 'cursiva', titular: 'titular', impacto: 'impacto' }
/** Dónde caen las palabras sueltas si la receta no lo dice: igual que SITIOS_PALABRAS del kit. */
const SITIOS_PALABRAS: [number, number][] = [[0.3, 0.3], [0.68, 0.24], [0.5, 0.42], [0.24, 0.55], [0.72, 0.5], [0.42, 0.66], [0.66, 0.74], [0.3, 0.8], [0.55, 0.18], [0.8, 0.62]]
const EXT_VIDEO = ['.mp4', '.mov', '.webm', '.mkv', '.m4v']
const MIN = 0.1

// Lo de siempre, ahora en recetapiezas.ts (las pruebas y el MCP lo importan de aquí).
export { ajustesOscurecer, pngLiso } from './recetapiezas'

const num = (x: unknown, defecto: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : defecto)
const pinza = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

export interface ProyectoDeReceta {
  medios: MedioProyecto[]
  timeline: Timeline
  /** Cuántos tramos quedaron sueltos y cuántos como video ya hecho (para decírselo al usuario). */
  editables: number
  fijos: number
  /** Los segundos [desde, hasta] de la receta que quedaron como tramo del video hecho (los pinta el kit). */
  tramosFijos: [number, number][]
}

/** La ruta de un archivo de la receta, solo si existe y está dentro de la carpeta de trabajo. */
function dentro(trabajo: string, relativa: unknown): string | null {
  if (typeof relativa !== 'string' || !relativa.trim()) return null
  const ruta = resolve(trabajo, relativa)
  const base = resolve(trabajo)
  if (!ruta.toLowerCase().startsWith((base.endsWith(sep) ? base : base + sep).toLowerCase())) return null
  return existsSync(ruta) ? ruta : null
}

/** Lo que dice cada audio de voz, según las respuestas que Obsicut dejó en `voz/`. */
function textosDeVoz(trabajo: string): Map<string, { texto: string; voz?: string }> {
  const mapa = new Map<string, { texto: string; voz?: string }>()
  const dir = join(trabajo, 'voz')
  if (!existsSync(dir)) return mapa
  for (const n of readdirSync(dir)) {
    if (!/^respuesta-[\w-]+\.json$/.test(n)) continue
    try {
      const r = JSON.parse(readFileSync(join(dir, n), 'utf8').replace(/^\uFEFF/, '')) as { voz?: string; frases?: { texto?: string; archivo?: string }[] }
      for (const f of r.frases ?? []) {
        if (typeof f.archivo === 'string' && typeof f.texto === 'string') mapa.set(f.archivo.replace(/\\/g, '/'), { texto: f.texto, ...(r.voz ? { voz: r.voz } : {}) })
      }
    } catch {
      // Una respuesta rota solo deja esa frase sin su texto.
    }
  }
  return mapa
}

/**
 * Convierte la receta en medios y timeline. `duracionFinal` es lo que dura el video que
 * entregó el agente (el principal). Devuelve null si la receta no se puede leer o no trae
 * nada que montar: entonces el video entra entero, como siempre.
 */
export async function proyectoDesdeReceta(
  rutaReceta: string,
  trabajo: string,
  carpetaProyecto: string,
  duracionFinal: number,
  /** La marca del proyecto: los colores «marca» de un estilo de subtítulos se resuelven con ella (como en su render). */
  marcaProyecto: ColoresMarca = MARCA_POR_DEFECTO
): Promise<ProyectoDeReceta | null> {
  let receta: Record<string, unknown>
  try {
    receta = JSON.parse(readFileSync(rutaReceta, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>
  } catch {
    return null
  }
  const total = Math.min(num(receta.duracion, duracionFinal), duracionFinal)
  if (!(total > MIN)) return null
  const momentos: Momento[] = (Array.isArray(receta.momentos) ? receta.momentos : [])
    .filter((m): m is Record<string, unknown> => Boolean(m) && typeof m === 'object')
    .map((m) => ({ ...m, tipo: String(m.tipo ?? ''), desde: pinza(num(m.desde, 0), 0, total), hasta: pinza(num(m.hasta, total), 0, total) }))
    .filter((m) => m.hasta - m.desde >= MIN)
    .sort((a, b) => a.desde - b.desde)
  // Las frases que oscurecen lo de debajo, los títulos, las etiquetas y las palabras sueltas van encima
  // de otra cosa: son rótulos. Lo demás llena la pantalla.
  const encima = momentos.filter((m) => (m.tipo === 'texto' && num(m.oscurecer, 0) > 0) || PIEZAS_ENCIMA.includes(m.tipo))
  const base = momentos.filter((m) => !encima.includes(m))
  if (!base.length) return null

  const frases = (Array.isArray(receta.voz) ? receta.voz : []).filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object')
  const sonidosReceta = (Array.isArray(receta.sonidos) ? receta.sonidos : []).filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object')
  const hayPistasDeAudio = frases.length > 0 || Boolean(receta.musica) || sonidosReceta.length > 0
  const medios: MedioProyecto[] = []
  const porRuta = new Map<string, MedioProyecto>()
  const medioDe = async (ruta: string): Promise<MedioProyecto | null> => {
    const ya = porRuta.get(ruta)
    if (ya) return ya
    const ext = extname(ruta).toLowerCase()
    const tipo = EXT_IMAGEN.includes(ext) ? 'imagen' : EXT_VIDEO.includes(ext) ? 'video' : null
    if (!tipo) return null
    try {
      const info = await probeVideo(ruta)
      const m: MedioProyecto = {
        // Estable entre armados (de la ruta): una receta con `editor` puede nombrar este medio y seguir valiendo al rearmar.
        id: `m-${createHash('sha1').update(ruta).digest('hex').slice(0, 8)}`,
        ruta,
        nombre: basename(ruta),
        tipo,
        duracion: tipo === 'imagen' ? 0 : info.duration,
        ancho: info.width,
        alto: info.height,
        conAudio: tipo === 'video' && info.hasAudio,
        // Los clips que pidió el agente a la IA (kit.py clip|medios) llegan a `medios/` de su carpeta de trabajo.
        ...(tipo === 'video' && esGeneradoPorIA(trabajo, ruta) ? { generado: 'ia' as const } : {})
      }
      porRuta.set(ruta, m)
      medios.push(m)
      return m
    } catch {
      return null
    }
  }

  const clips: ClipTL[] = []
  const textos: TextoTL[] = []
  // Cómo se ve el kit: cada momento entra fundiéndose sobre el anterior (`transicion`), las fotos
  // crecen despacio (un 6 %) y los rótulos van sin caja, con su letra y su color.
  const transicion = pinza(num(receta.transicion, 0.22), 0, 1.5)
  const colorTexto = typeof receta.color_texto === 'string' && /^#[0-9a-f]{6}$/i.test(receta.color_texto) ? receta.color_texto.toLowerCase() : undefined
  // Las letras propias que trae el agente (un .ttf u .otf en su carpeta de trabajo, como la Montserrat de una marca): se
  // copian al proyecto y los textos las usan, en vez de cambiarlas por una de la lista.
  const letras: LetraTL[] = []
  const letraPropia = (v: unknown): string | undefined => {
    if (typeof v !== 'string' || !/\.(ttf|otf)$/i.test(v)) return undefined
    const ruta = dentro(trabajo, v)
    const letra = ruta ? registrarLetra(carpetaProyecto, ruta) : null
    if (!letra) return undefined
    if (!letras.some((l) => l.id === letra.id)) letras.push(letra)
    return letra.id
  }
  const fuenteTexto = letraPropia(receta.fuente) ?? LETRA_EDITOR[String(receta.fuente ?? 'fina')] ?? 'fina'
  const estiloRotulo = { sinCaja: true, ...(colorTexto ? { color: colorTexto } : {}), ...(fuenteTexto !== 'normal' ? { fuente: fuenteTexto } : {}) }
  // El fondo liso del kit (`fondo`, por defecto casi negro) como una imagen de un solo color en la biblioteca.
  const fondoReceta: [number, number, number] = (() => {
    const h = typeof receta.fondo === 'string' && /^#[0-9a-f]{6}$/i.test(receta.fondo) ? receta.fondo : '#0e1210'
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
  })()
  const lisos = new Map<string, MedioProyecto>()
  const medioLiso = async (c: [number, number, number]): Promise<MedioProyecto> => {
    const clave = c.join(',')
    const ya = lisos.get(clave)
    if (ya) return ya
    const w = Math.max(2, Math.round(num(receta.ancho, 1080) / 20))
    const h = Math.max(2, Math.round(num(receta.alto, 1920) / 20))
    const dir = join(carpetaProyecto, 'media')
    mkdirSync(dir, { recursive: true })
    const archivo = join(dir, `fondo-${clave.replace(/,/g, '-')}.png`)
    writeFileSync(archivo, pngLiso(w, h, c))
    const m: MedioProyecto = { id: `m-${randomUUID().slice(0, 8)}`, ruta: archivo, nombre: `Fondo liso ${clave}`, tipo: 'imagen', duracion: 0, ancho: w, alto: h, conAudio: false }
    medios.push(m)
    lisos.set(clave, m)
    return m
  }
  const lineasDe = (m: Momento): string[] => (Array.isArray(m.lineas) ? m.lineas : []).filter((l): l is string => typeof l === 'string' && Boolean(l.trim())).map((l) => l.trim())
  /** Las fotos de las piezas (collage, antes/después, objeto, apiladas), ya como capas «Encima» sobre su fondo. */
  const capasMomento: CapaTL[] = []
  const frasesSueltas: { inicio: number; duracion: number; lineas: string[]; destacar: number; y: number }[] = []
  const fotoSuelta = async (relativa: unknown) => {
    const ruta = dentro(trabajo, relativa)
    const medio = ruta ? await medioDe(ruta) : null
    return medio && medio.tipo === 'imagen' && medio.ancho > 0 && medio.alto > 0 ? medio : null
  }
  const anchoR = num(receta.ancho, 1080)
  const altoR = num(receta.alto, 1920)
  // El tamaño del kit es una fracción del ancho; el del editor, relativo a su rótulo (6 % del lado corto).
  // El kit mide la eme de la letra; el monitor dibuja la eme del rótulo al 93 % de ese 6 % (y el MP4 lo iguala).
  const tamEditor = (fraccion: number) => Math.round(pinza((fraccion * anchoR) / (Math.min(anchoR, altoR) * 0.06 * 0.93), 0.5, 6) * 100) / 100
  const piezas: ContextoPiezas = {
    anchoR,
    altoR,
    carpetaProyecto,
    foto: fotoSuelta,
    medioReceta: async (relativa) => {
      const ruta = dentro(trabajo, relativa)
      return ruta ? medioDe(ruta) : null
    },
    medio: medioDe,
    liso: medioLiso,
    fondoReceta,
    capas: capasMomento,
    textos,
    tam: tamEditor,
    ...(colorTexto ? { colorTexto } : {}),
    fuenteTexto
  }
  mkdirSync(join(carpetaProyecto, 'media'), { recursive: true })
  let editables = 0
  let fijos = 0
  const tramosFijos: [number, number][] = []
  /** Un tramo del video ya hecho (lo que no se puede dejar suelto). */
  const fijo = (a: number, b: number) => {
    if (b - a < MIN) return
    tramosFijos.push([Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000])
    // Un tramo del video ya hecho trae su transición dibujada por el kit: el editor no le pone otra encima.
    clips.push({ id: nuevoId('clip'), fuente: FUENTE_PRINCIPAL, entrada: a, salida: b, ...(hayPistasDeAudio ? { mudo: true } : {}) })
    fijos += 1
  }
  /** Las piezas que el editor arma con un fondo y capas (recetapiezas.ts); devuelven false si les falta una foto. */
  const ARMAR: Record<string, typeof collage> = { collage, comparar, objeto, apiladas, marca }

  // Cada momento dura hasta que entra el siguiente (en el kit se funden; aquí van uno tras otro).
  // Antes del primer momento, el kit deja ver su fondo: un clip de ese color.
  if (base[0].desde > MIN) {
    const fondo = await medioLiso(fondoReceta)
    clips.push({ id: nuevoId('clip'), fuente: fondo.id, entrada: 0, salida: base[0].desde })
  }
  for (const [i, m] of base.entries()) {
    const a = m.desde
    const b = i + 1 < base.length ? Math.max(a, base[i + 1].desde) : total
    const largo = b - a
    if (largo < MIN) continue
    const ruta = m.tipo === 'foto' || m.tipo === 'video' ? dentro(trabajo, m.archivo) : null
    const medio = ruta ? await medioDe(ruta) : null
    const encuadre = encuadreDe(m)
    // La transición del momento (barrido, zoom…) es la del clip; su duración, la de `entra`.
    const tipoTr = typeof m.transicion === 'string' && TRANSICIONES.some((x) => x.id === m.transicion) ? (m.transicion as TransicionClip) : undefined
    const durTr = num(m.entra, tipoTr && tipoTr !== 'fundido' ? 0.45 : transicion)
    const fundido = clips.length > 0 && durTr >= 0.1 ? { fundido: durTr, ...(tipoTr && tipoTr !== 'fundido' ? { transicion: tipoTr } : {}) } : {}
    // Las fotos y los videos del kit llenan el cuadro (lo que sobra se recorta), sin franjas negras.
    const lleno = medio ? { foto: medio, W: anchoR, H: altoR } : undefined
    if (medio && m.tipo === 'foto' && medio.tipo === 'imagen') {
      const ajustes = camaraFoto(m, encuadre, lleno)
      // Las zonas tapadas de la foto (una cara, una placa) siguen tapadas en el editor, como zonas del clip.
      const zonas = m.tapar ? zonasDeClip(m.tapar, medio, ajustes, largo, anchoR, altoR, true) : []
      clips.push({
        id: nuevoId('clip'),
        fuente: medio.id,
        entrada: 0,
        salida: largo,
        llenar: true,
        ajustes,
        ...(zonas.length ? { zonas } : {}),
        ...fundido
      })
      editables += 1
    } else if (medio && m.tipo === 'video' && medio.tipo === 'video' && medio.duracion > MIN) {
      // En el kit los clips van sin su sonido (si el usuario lo quiere, lo activa en el editor); con `sonido`, con él
      // (la escena de un motor 3D trae el de sus clips).
      const inicio = pinza(num(m.inicio, 0), 0, Math.max(0, medio.duracion - MIN))
      const hasta = Math.min(medio.duracion, inicio + largo)
      const ajustes = camaraFoto({ acercar: false }, encuadre, lleno)
      const conSonido = m.sonido === true && medio.conAudio
      clips.push({ id: nuevoId('clip'), fuente: medio.id, entrada: inicio, salida: hasta, ...(conSonido ? {} : { mudo: true }), llenar: true, ajustes, ...fundido })
      // Si el tramo pide más de lo que dura el video, el kit se queda en su último cuadro: aquí, ese cuadro como foto.
      const falta = inicio + largo - hasta
      if (falta >= MIN) {
        const quieto = await ultimoCuadro(piezas, medio)
        if (quieto) clips.push({ id: nuevoId('clip'), fuente: quieto.id, entrada: 0, salida: falta, llenar: true, ajustes })
        else fijo(a + (hasta - inicio), b)
      }
      editables += 1
    } else if (ARMAR[m.tipo] && (await ARMAR[m.tipo](piezas, m, a, largo, fundido, clips))) {
      editables += 1
      // El objeto y las apiladas llevan el rótulo de siempre; el collage y el antes/después, los suyos.
      if (m.tipo === 'collage' || m.tipo === 'comparar') continue
    } else if (m.tipo === 'texto' && lineasDe(m).length) {
      // Una frase sobre el fondo liso de la receta: el fondo es un clip de un solo color y cada línea, un rótulo suelto
      // (la destacada, más grande y en el color de acento). Así se cambian las palabras sin volver a pedirlo.
      const fondo = await medioLiso(fondoReceta)
      clips.push({ id: nuevoId('clip'), fuente: fondo.id, entrada: 0, salida: largo, ...fundido })
      editables += 1
      frasesSueltas.push({ inicio: a, duracion: largo, lineas: lineasDe(m), destacar: typeof m.destacar === 'number' ? m.destacar : -1, y: num(m.y, 0.5) })
      continue
    } else {
      fijo(a, b)
      continue
    }
    if (typeof m.rotulo === 'string' && m.rotulo.trim()) {
      // Como lo pinta el kit: la eme de la letra a 0,104 del ancho (o `tam_rotulo` en píxeles), con su borde de arriba a
      // 0,105 del alto (0,82 abajo); el editor pone el centro del rótulo, media letra más abajo.
      const abajo = m.rotulo_pos === 'abajo'
      const fraccion = num(m.tam_rotulo, anchoR * 0.104) / anchoR
      const colorRotulo = typeof m.color_rotulo === 'string' && /^#[0-9a-f]{6}$/i.test(m.color_rotulo) ? m.color_rotulo.toLowerCase() : undefined
      textos.push({
        id: nuevoId('texto'),
        inicio: a,
        duracion: largo,
        texto: m.rotulo.trim(),
        posicion: abajo ? 'abajo' : 'arriba',
        ...estiloRotulo,
        ...(colorRotulo ? { color: colorRotulo } : {}),
        tamano: tamEditor(fraccion),
        x: 0.5,
        y: Math.round(((abajo ? 0.82 : 0.105) + (fraccion * 0.5 * anchoR) / altoR) * 1000) / 1000,
        sombra: 0.04,
        animacion: 'subir'
      })
    }
  }
  const hexDe = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined)
  const letra = (v: unknown, defecto: string) => letraPropia(v ?? defecto) ?? LETRA_EDITOR[String(v ?? defecto)] ?? LETRA_EDITOR[defecto] ?? 'normal'
  // Las frases sobre fondo liso: una línea por rótulo, apiladas como en el kit (la destacada al 12 % del ancho, las demás al 5,4 %).
  const colorAcento = hexDe(receta.color_acento) ?? '#d4af5a'
  for (const f of frasesSueltas) {
    const tams = f.lineas.map((_, i) => (i === f.destacar ? 0.12 : 0.054))
    const altos = tams.map((t) => t * anchoR * 1.45)
    let y = f.y * altoR - altos.reduce((x, z) => x + z, 0) / 2
    for (const [i, linea] of f.lineas.entries()) {
      textos.push({
        id: nuevoId('texto'),
        inicio: f.inicio,
        duracion: f.duracion,
        texto: linea,
        posicion: 'centro',
        x: 0.5,
        y: pinza((y + altos[i] / 2) / altoR, 0, 1),
        sinCaja: true,
        tamano: tamEditor(tams[i]),
        color: i === f.destacar ? colorAcento : (colorTexto ?? '#f5f2ec'),
        fuente: i === f.destacar ? (LETRA_EDITOR.normal ?? 'fina') : fuenteTexto,
        animacion: 'subir'
      })
      y += altos[i]
    }
  }
  // Lo que el kit oscurece debajo de un título o una frase («oscurecer» 0 a 1): en el editor, una capa de ajuste en su
  // tramo (oscurece el video y las capas, no los textos). Si no, el título quedaba sobre la imagen clara.
  const oscurecidos: CapaAjusteTL[] = []
  for (const m of encima) {
    const o = pinza(num(m.oscurecer, 0), 0, 0.95)
    if (o > 0.02) oscurecidos.push({ id: nuevoId('ajuste'), inicio: m.desde, duracion: m.hasta - m.desde, ajustes: ajustesOscurecer(o) })
  }
  for (const m of encima) {
    const visible = { inicio: m.desde, duracion: m.hasta - m.desde }
    if (m.tipo === 'titulo') {
      // Cada línea, su rótulo (cada una con su letra, tamaño y color), apiladas como en el kit.
      const lineas = (Array.isArray(m.lineas) ? m.lineas : [])
        .map((l) => (typeof l === 'string' ? { texto: l } : l && typeof l === 'object' ? (l as Record<string, unknown>) : null))
        .filter((l): l is Record<string, unknown> => Boolean(l) && typeof l!.texto === 'string' && Boolean(String(l!.texto).trim()))
      const altos = lineas.map((l) => num(l.tam, 0.06) * anchoR * 1.25)
      let y = num(m.y, 0.5) * altoR - altos.reduce((a, b) => a + b, 0) / 2
      for (const [i, l] of lineas.entries()) {
        const color = hexDe(l.color)
        textos.push({
          id: nuevoId('texto'),
          ...visible,
          texto: String(l.texto).trim(),
          posicion: 'centro',
          x: pinza(num(m.x, 0.5), 0, 1),
          y: pinza((y + altos[i] / 2) / altoR, 0, 1),
          sinCaja: true,
          tamano: tamEditor(num(l.tam, 0.06)),
          ...(color && color !== '#ffffff' ? { color } : !color && colorTexto ? { color: colorTexto } : {}),
          fuente: letra(l.fuente ?? m.fuente, String(receta.fuente ?? 'fina')),
          // El kit da a los títulos una sombra suave, sin borde: sin el halo del editor, con una sombra leve.
          contorno: 0,
          sombra: 0.025,
          ...(m.entrada === 'palabras' || m.entrada === 'maquina' || m.entrada === 'pop' ? { animacion: m.entrada } : { animacion: 'subir' as const })
        })
        y += altos[i]
      }
      continue
    }
    if (m.tipo === 'etiqueta') {
      if (typeof m.texto !== 'string' || !m.texto.trim()) continue
      textos.push({
        id: nuevoId('texto'),
        ...visible,
        texto: m.texto.trim(),
        posicion: 'centro',
        x: pinza(num(m.x, 0.5), 0, 1),
        y: pinza(num(m.y, 0.5), 0, 1),
        tamano: tamEditor(num(m.tam, 0.05)),
        color: hexDe(m.color) ?? '#111111',
        caja: hexDe(m.fondo) ?? '#ffd60a',
        fuente: letra(m.fuente, 'gruesa'),
        animacion: 'pop'
      })
      continue
    }
    if (m.tipo === 'palabras') {
      const palabras = (Array.isArray(m.palabras) ? m.palabras : []).map((p) => String(p)).filter((p) => p.trim())
      const dados = Array.isArray(m.posiciones) ? m.posiciones : []
      const paso = num(m.paso, Math.min(0.4, Math.max(0.12, (m.hasta - m.desde - 0.6) / Math.max(1, palabras.length))))
      const destacar = new Set(Array.isArray(m.destacar) ? m.destacar : [])
      for (const [i, p] of palabras.entries()) {
        const sitio = Array.isArray(dados[i]) ? (dados[i] as unknown[]) : SITIOS_PALABRAS[i % SITIOS_PALABRAS.length]
        const inicio = m.desde + i * paso
        if (m.hasta - inicio < MIN) continue
        const color = destacar.has(i) ? (hexDe(receta.color_acento) ?? '#d4af5a') : (hexDe(m.color) ?? colorTexto)
        textos.push({
          id: nuevoId('texto'),
          inicio,
          duracion: m.hasta - inicio,
          texto: p.trim(),
          posicion: 'centro',
          x: pinza(num(sitio[0], 0.5), 0, 1),
          y: pinza(num(sitio[1], 0.5), 0, 1),
          sinCaja: true,
          tamano: tamEditor(num(m.tam, 0.05) * (destacar.has(i) ? 1.5 : 1)),
          ...(color ? { color } : {}),
          fuente: letra(m.fuente, String(receta.fuente ?? 'fina')),
          animacion: 'subir'
        })
      }
      continue
    }
    const lineas = (Array.isArray(m.lineas) ? m.lineas : []).filter((l): l is string => typeof l === 'string' && Boolean(l.trim()))
    if (!lineas.length) continue
    // La línea que el kit destaca va más grande: aquí, todo el rótulo un poco más grande.
    textos.push({
      id: nuevoId('texto'),
      inicio: m.desde,
      duracion: m.hasta - m.desde,
      texto: lineas.join('\n'),
      posicion: 'centro',
      ...estiloRotulo,
      ...(typeof m.destacar === 'number' ? { tamano: 1.3 } : {})
    })
  }
  // Los subtítulos de la receta: cada frase es un texto suelto, con la letra, el color y la caja del kit.
  const subs = (receta.subtitulos && typeof receta.subtitulos === 'object' ? receta.subtitulos : {}) as Record<string, unknown>
  const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined)
  const anchoReceta = num(receta.ancho, 1080)
  const altoReceta = num(receta.alto, 1920)
  // El kit mide en píxeles; el editor, relativo a su tamaño de rótulo (6 % del lado corto).
  // El kit da la eme de la letra; el monitor dibuja la eme del rótulo al 93 % de su 6 % (como los títulos, tamEditor).
  const tamSub = num(subs.tam, anchoReceta * 0.058) / (Math.min(anchoReceta, altoReceta) * 0.06 * 0.93)
  const fuenteSub = letraPropia(subs.fuente ?? receta.fuente) ?? LETRA_EDITOR[String(subs.fuente ?? receta.fuente ?? 'negrita')] ?? 'normal'
  const estiloSub = {
    ...(hex(subs.color) && hex(subs.color) !== '#ffffff' ? { color: hex(subs.color) } : {}),
    ...(subs.caja === null || subs.caja === false ? { sinCaja: true } : hex(subs.caja) ? { caja: hex(subs.caja) } : {}),
    ...(fuenteSub !== 'normal' ? { fuente: fuenteSub } : {}),
    ...(Math.abs(tamSub - 1) > 0.05 ? { tamano: pinza(tamSub, 0.5, 2.5) } : {})
  }
  const posSub: PosicionTexto = num(subs.pos, 0.78) < 0.35 ? 'arriba' : num(subs.pos, 0.78) < 0.65 ? 'centro' : 'abajo'
  // Palabra por palabra: «pintar» (karaoke) o «palabras» (salen una a una), al ritmo de la voz si la frase trae los
  // segundos de cada palabra (`palabras`, del video); sin ellos el editor las reparte parejo, como el kit.
  const animSub = subs.animacion === 'pintar' || subs.animacion === 'palabras' || subs.animacion === 'pildora' ? subs.animacion : undefined
  const pintadoSub = animSub === 'pintar' || animSub === 'pildora' ? hex(subs.pintado) : undefined
  // Subtítulos animados con una pieza de estilo (`pieza`, como «subtitulos-explicativo» de los motores 3D): sus
  // valores van tal cual y el editor los anima (al exportar, o al abrirlos); las frases son su guion.
  const piezaSub =
    typeof subs.pieza === 'string' && listarPiezas().some((x) => x.id === subs.pieza && x.subtitulos) ? subs.pieza : undefined
  const valoresSub: SubtitulosHF['valores'] = {}
  if (piezaSub && subs.valores && typeof subs.valores === 'object') {
    for (const [k, v] of Object.entries(subs.valores as Record<string, unknown>)) {
      if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) valoresSub[k] = v
    }
  }
  // Con una pieza, cada frase lleva su estilo (letra, colores, altura, tamaño, animación): mientras su render no esté al
  // día (al corregir una frase, o antes de animarla), el editor la dibuja igual que la pieza y no con el estilo de siempre.
  const estiloPieza = piezaSub ? estiloDeSubtitulosHF(piezaSub, valoresSub, marcaProyecto, altoReceta > anchoReceta) : null
  for (const f of Array.isArray(subs.frases) ? subs.frases : []) {
    if (!f || typeof f !== 'object') continue
    const x = f as Record<string, unknown>
    const texto = typeof x.texto === 'string' ? x.texto.trim() : ''
    const a = pinza(num(x.desde, -1), 0, total)
    const b = pinza(num(x.hasta, -1), 0, total)
    if (!texto || b - a < 0.05) continue
    const segundos = Array.isArray(x.palabras) ? x.palabras.map((p) => Number(p)) : []
    const tiempos =
      (animSub || piezaSub) && segundos.length && segundos.length === palabrasDe(texto).length && segundos.every(Number.isFinite)
        ? segundos.map((p) => Math.round(pinza(p - a, 0, b - a) * 1000) / 1000)
        : undefined
    // A la altura exacta del kit (no a la de «abajo» del editor, que es otra y tapaba lo de debajo).
    // Marcados como subtítulos: van encima de los filtros, limpios (los demás rótulos, debajo, como en el kit).
    textos.push({
      id: nuevoId('texto'),
      inicio: a,
      duracion: b - a,
      texto,
      posicion: posSub,
      x: 0.5,
      y: pinza(num(subs.pos, 0.78), 0.05, 0.95),
      // Los estilos de Obsicut mandan enteros; de los que crea el agente, solo lo que se entiende de sus valores.
      ...(estiloPieza && piezaSub && estiloDeObsicut(piezaSub) ? {} : estiloSub),
      // La animación y el pintado de la receta, salvo que el estilo de la pieza traiga los suyos.
      ...(animSub ? { animacion: animSub } : {}),
      ...(pintadoSub ? { pintado: pintadoSub } : {}),
      ...(estiloPieza ?? {}),
      // Una frase con su color (la de un capítulo claro de un motor 3D, en letra oscura).
      ...(hex(x.color) ? { color: hex(x.color) } : {}),
      ...(tiempos ? { tiempos } : {}),
      subtitulo: true
    })
  }
  // Textos sueltos del editor (los pone un motor 3D: el titular del gancho), tal como van en la pista de texto.
  for (const crudo of Array.isArray(receta.textos) ? receta.textos : []) {
    if (!crudo || typeof crudo !== 'object') continue
    const x = crudo as Record<string, unknown>
    const texto = typeof x.texto === 'string' ? x.texto.trim() : ''
    const a = pinza(num(x.desde, 0), 0, total)
    const b = pinza(num(x.hasta, total), 0, total)
    if (!texto || b - a < 0.05) continue
    const fuente = letraPropia(x.fuente) ?? (typeof x.fuente === 'string' && x.fuente in FUENTES_TEXTO ? x.fuente : undefined)
    const animacion = typeof x.animacion === 'string' && ANIMACIONES_TEXTO.some((z) => z.id === x.animacion) ? (x.animacion as AnimacionTexto) : undefined
    const salida = typeof x.salida === 'string' && SALIDAS_TEXTO.some((z) => z.id === x.salida) ? (x.salida as SalidaTexto) : undefined
    const segundos = Array.isArray(x.palabras) ? x.palabras.map((p) => Number(p)) : []
    const tiempos =
      segundos.length && segundos.length === palabrasDe(texto).length && segundos.every(Number.isFinite)
        ? segundos.map((p) => Math.round(pinza(p - a, 0, b - a) * 1000) / 1000)
        : undefined
    const y = pinza(num(x.y, 0.5), 0.02, 0.98)
    textos.push({
      id: nuevoId('texto'),
      inicio: a,
      duracion: b - a,
      texto,
      posicion: y < 0.35 ? 'arriba' : y < 0.65 ? 'centro' : 'abajo',
      x: pinza(num(x.x, 0.5), 0, 1),
      y,
      ...(typeof x.tam === 'number' ? { tamano: tamEditor(x.tam) } : {}),
      ...(hex(x.color) ? { color: hex(x.color) } : {}),
      ...(hex(x.color_clave) ? { colorClave: hex(x.color_clave) } : {}),
      confeti: num(x.confeti, 0), barrido: num(x.barrido, 0),
      ...(typeof x.dur_confeti === 'number' ? { durConfeti: x.dur_confeti } : {}),
      ...(typeof x.inicio_barrido === 'number' ? { inicioBarrido: x.inicio_barrido } : {}),
      ...(typeof x.dur_barrido === 'number' ? { durBarrido: x.dur_barrido } : {}),
      ...(x.placa && typeof x.placa === 'object' ? { placa: x.placa as TextoTL['placa'] } : {}),
      ...(hex(x.caja) ? { caja: hex(x.caja) } : { sinCaja: true }),
      ...(fuente && fuente !== 'normal' ? { fuente } : {}),
      ...(x.mayusculas === true ? { mayusculas: true } : {}),
      ...(animacion ? { animacion } : {}),
      ...((animacion === 'pop' || animacion === 'ola' || animacion === 'trama') && typeof x.dur_entrada === 'number' ? { durEntrada: x.dur_entrada } : {}),
      ...(typeof x.densidad_puntos === 'number' ? { densidadPuntos: x.densidad_puntos } : {}),
      ...(typeof x.altura_ola === 'number' ? { alturaOla: x.altura_ola } : {}),
      ...(typeof x.desenfoque_ola === 'number' ? { desenfoqueOla: x.desenfoque_ola } : {}),
      ...(typeof x.fuente_clave === 'string' ? { fuenteClave: x.fuente_clave } : {}),
      ...(tiempos ? { tiempos } : {}),
      ...(typeof x.contorno === 'number' ? { contorno: pinza(x.contorno, 0, LIMITE_TRAZO) } : {}),
      ...(hex(x.color_contorno) ? { colorContorno: hex(x.color_contorno) } : {}),
      ...(typeof x.sombra === 'number' ? { sombra: pinza(x.sombra, 0, LIMITE_TRAZO) } : {}),
      ...(hex(x.color_sombra) ? { colorSombra: hex(x.color_sombra) } : {}),
      // El resto del estilo del editor, para que el texto copie una referencia sin volverse imagen: brillo, movimiento
      // en bucle, espaciado, interlineado, alineación, giro, opacidad y el color de «pintar». El editor los normaliza.
      ...(typeof x.brillo === 'number' && x.brillo > 0 ? { brillo: x.brillo } : {}),
      ...(hex(x.color_brillo) ? { colorBrillo: hex(x.color_brillo) } : {}),
      ...(typeof x.bucle === 'string' && BUCLES_TEXTO.some((z) => z.id === x.bucle) ? { bucle: x.bucle as BucleTexto } : {}),
      ...(typeof x.espaciado === 'number' ? { espaciado: x.espaciado } : {}),
      ...(typeof x.interlineado === 'number' ? { interlineado: x.interlineado } : {}),
      ...(x.alineacion === 'izquierda' || x.alineacion === 'derecha' ? { alineacion: x.alineacion } : {}),
      ...(typeof x.giro === 'number' && x.giro ? { giro: x.giro } : {}),
      ...(typeof x.opacidad === 'number' ? { opacidad: x.opacidad } : {}),
      ...(hex(x.pintado) ? { pintado: hex(x.pintado) } : {}),
      ...(x.subtitulo === true ? { subtitulo: true } : {}),
      ...(x.detras === true ? { detras: true } : {}),
      ...(salida ? { salida, ...(typeof x.dur_salida === 'number' ? { durSalida: pinza(x.dur_salida, 0.1, 2) } : {}) } : {})
    })
  }
  // Un render 3D puede tener toda la imagen fija y conservar cada componente del audio.
  if (!editables && !(receta.mezclaEditor === 1 && hayPistasDeAudio)) return null

  const media = join(carpetaProyecto, 'media')
  mkdirSync(media, { recursive: true })

  // La narración: cada frase, con su audio copiado al proyecto (así el proyecto no depende de la carpeta del agente).
  const dichos = textosDeVoz(trabajo)
  const voces: VozTL[] = []
  for (const [i, f] of frases.entries()) {
    const ruta = dentro(trabajo, f.archivo)
    if (!ruta) continue
    const nombre = `voz-${String(i + 1).padStart(2, '0')}-${randomUUID().slice(0, 6)}${extname(ruta).toLowerCase() || '.wav'}`
    try {
      copyFileSync(ruta, join(media, nombre))
      const duracion = await duracionMedio(ruta)
      if (!(duracion > 0)) continue
      // Un trozo de los motores 3D dice de qué frase generada salió (`origen`): de ahí sale con qué voz se hizo.
      const dicho = dichos.get(String(typeof f.origen === 'string' ? f.origen : f.archivo).replace(/\\/g, '/'))
      voces.push({
        id: nuevoId('voz'),
        inicio: Math.max(0, num(f.en, 0)),
        duracion: Math.round(duracion * 100) / 100,
        archivo: `media/${nombre}`,
        texto: typeof f.texto === 'string' ? f.texto : (dicho?.texto ?? ''),
        ...(typeof f.volumen === 'number' ? { volumen: f.volumen } : {}),
        ...(dicho?.voz ? { voz: dicho.voz } : {}),
        ...(typeof f.ritmo === 'number' ? { ritmo: f.ritmo } : {})
      })
    } catch {
      // Una frase que no se pudo copiar se queda fuera; las demás siguen.
    }
  }

  // La música: el trozo que usó el agente, ya recortado, como pista del editor.
  let musica: Timeline['musica']
  const m = receta.musica as Record<string, unknown> | undefined
  const rutaMusica = m ? dentro(trabajo, m.archivo) : null
  if (m && rutaMusica) {
    const mezcla = receta.mezclaEditor === 1
    const en = mezcla ? Math.max(0, num(m.en, 0)) : 0
    const desde = mezcla ? 0 : Math.max(0, num(m.desde, 0))
    const hasta = !mezcla && typeof m.hasta === 'number' ? m.hasta : undefined
    const nombre = `musica-${randomUUID().slice(0, 6)}.m4a`
    const ffmpeg = resolverBinario('ffmpeg') ?? 'ffmpeg'
    const r = await ejecutar(
      [`"${ffmpeg}"`, '-y', '-v', 'error', '-ss', desde.toFixed(3), ...(hasta !== undefined && hasta > desde ? ['-t', (hasta - desde).toFixed(3)] : []),
        '-i', `"${rutaMusica}"`, '-vn', '-c:a', 'aac', '-b:a', '192k', `"${join(media, nombre)}"`],
      carpetaProyecto,
      120_000
    )
    if (r.codigo === 0 && existsSync(join(media, nombre))) {
      musica = {
        archivo: `media/${nombre}`,
        nombre: basename(rutaMusica),
        // El kit baja la música a 0.25 cuando hay voz, fija; aquí queda igual, sin subir y bajar.
        volumen: pinza(num(m.volumen, frases.length ? 0.25 : 1), 0, 1),
        ducking: mezcla && frases.length > 0,
        ...(mezcla ? { sale: num(m.fundido, 1.5) } : {}),
        ...(en > 0 ? { tramos: [{ id: nuevoId('musica'), inicio: en, duracion: total - en }] } : {})
      }
    }
  }

  // Las capas encima (logos, íconos): cada imagen a la biblioteca y a la pista «Encima», con su sitio y su entrada.
  const capas: CapaTL[] = [...capasMomento]
  // La misma imagen con el mismo movimiento en varias capas (un personaje que sale en varias escenas) se anima UNA vez.
  const animadas = new Map<string, Promise<{ ruta: string; escala: number } | null>>()
  const gruposPartes = new Map<string, string>()
  for (const c of Array.isArray(receta.capas) ? receta.capas : []) {
    if (!c || typeof c !== 'object') continue
    const x = c as Record<string, unknown>
    const ruta = dentro(trabajo, x.archivo)
    const medio = ruta ? await medioDe(ruta) : null
    // Una parte de un gráfico animado por partes entra `retraso` segundos después que el gráfico (como en el render del kit).
    const a = pinza(num(x.desde, -1) >= 0 ? num(x.desde, -1) + Math.max(0, num(x.retraso, 0)) : -1, 0, total)
    const b = pinza(num(x.hasta, -1), 0, total)
    // Una imagen o un clip (un personaje que se mueve, en WebM con transparencia).
    if (!medio || b - a < MIN) continue
    // Una imagen animada por el kit («animar»): en el editor, su animación en bucle (un WebM), con la imagen de base.
    // Un gesto, o una secuencia de gestos de marioneta en la misma capa (el editor guarda el primero como su tipo).
    const secuencia = Array.isArray(x.animar) ? (x.animar as unknown[]) : null
    const primero = secuencia?.[0]
    const tipoAnimar =
      typeof x.animar === 'string'
        ? x.animar
        : secuencia
          ? typeof primero === 'string'
            ? primero
            : primero && typeof primero === 'object'
              ? (primero as Record<string, unknown>).tipo
              : null
          : x.animar && typeof x.animar === 'object'
            ? (x.animar as Record<string, unknown>).tipo
            : typeof x.bucle === 'string' ? x.bucle : null
    // Flotar y balancearse (sin secuencia ni muñeco por piezas) no hacen un video: son el bucle en vivo de la misma imagen,
    // que el usuario cambia o quita al instante en el editor (un emoji que se mece sigue siendo el emoji).
    const fuerzaAnimar = x.animar && typeof x.animar === 'object' && !secuencia ? (x.animar as Record<string, unknown>).fuerza : x.fuerza_bucle
    const bucle =
      medio.tipo === 'imagen' && !secuencia && x.piezas !== true && BUCLES_CAPA.some((t) => t.id === tipoAnimar)
        ? normalizarBucleCapa({ tipo: tipoAnimar, ...(typeof fuerzaAnimar === 'number' ? { fuerza: fuerzaAnimar } : {}) })
        : undefined
    const animada =
      !bucle && medio.tipo === 'imagen' && typeof tipoAnimar === 'string' && ANIMAR_CAPA.some((t) => t.id === tipoAnimar) && ruta
        ? await (() => {
            const base = secuencia ? { secuencia, duracion: b - a } : x.animar && typeof x.animar === 'object' ? (x.animar as Record<string, unknown>) : {}
            // «piezas»: el muñeco por piezas rígidas (también se puede poner en la capa).
            const opciones = x.piezas === true ? { ...base, piezas: true } : base
            const clave = JSON.stringify([ruta, tipoAnimar, opciones])
            if (!animadas.has(clave)) animadas.set(clave, animarConKit(trabajo, ruta, tipoAnimar, carpetaProyecto, opciones))
            return animadas.get(clave)!
          })()
        : null
    const medioAnimado = animada ? await medioDe(animada.ruta) : null
    // Un gráfico editable del kit (`kit.py grafico`): sus letras e imágenes por archivo pasan a ser del proyecto.
    let grafico = normalizarGrafico(x.grafico)
    if (grafico) {
      for (const e of elementosDeGrafico(grafico)) {
        if (e.tipo === 'texto' && e.fuente && /\.(ttf|otf)$/i.test(e.fuente)) e.fuente = letraPropia(e.fuente)
        if (e.tipo === 'imagen' && e.medio !== 'logo') {
          const r = dentro(trabajo, e.medio)
          const m = r ? await medioDe(r) : null
          if (m) e.medio = m.id
        }
      }
      grafico = normalizarGrafico(grafico)
      // Las partes de un mismo gráfico puesto en un mismo sitio y momento van juntas (el mismo gráfico puesto dos veces,
      // no): cada vez, su grupo.
      if (grafico?.parte) {
        const clave = `${grafico.parte.grupo}|${num(x.desde, 0)}|${num(x.x, 0.5)}|${num(x.y, 0.5)}`
        if (!gruposPartes.has(clave)) gruposPartes.set(clave, grupoNuevo())
        grafico.parte = { ...grafico.parte, grupo: gruposPartes.get(clave)! }
      }
    }
    capas.push({
      id: nuevoId('capa'),
      ...(grafico ? { grafico } : {}),
      fuente: medioAnimado?.id ?? medio.id,
      ...(medioAnimado && animada ? { animada: { tipo: tipoAnimar as TipoAnimar, base: medio.id, escala: animada.escala } } : {}),
      // El balanceo se mece desde abajo (como alguien de pie, o un emoji apoyado).
      ...(bucle ? { bucle, ...(bucle.tipo === 'balanceo' ? { ancla: { x: 0.5, y: 1 } } : {}) } : {}),
      inicio: a,
      duracion: b - a,
      x: pinza(num(x.x, 0.5), 0, 1),
      y: pinza(num(x.y, 0.5), 0, 1),
      ancho: pinza(num(x.ancho, 0.3) * (medioAnimado && animada ? animada.escala : 1), 0.005, 2),
      ...(typeof x.entrada === 'string' && ENTRADAS_CAPA.includes(x.entrada as EntradaCapa)
        ? { entrada: x.entrada as EntradaCapa }
        : x.entrada === 'ninguna'
          ? {}
          : { entrada: 'pop' as const }),
      ...(SALIDAS_CAPA.includes(x.salida as typeof SALIDAS_CAPA[number]) ? { salida: x.salida as typeof SALIDAS_CAPA[number] } : {}),
      ...(typeof x.dur_entrada === 'number' ? { durEntrada: x.dur_entrada } : {}),
      ...(typeof x.dur_salida === 'number' ? { durSalida: x.dur_salida } : {}),
      ...(num(x.giro, 0) ? { giro: num(x.giro, 0) } : {}),
      // Escena 2.5D: la capa sigue a la cámara de la foto de debajo; y su desenfoque.
      ...(typeof x.profundidad === 'number' && Number.isFinite(x.profundidad) ? { profundidad: pinza(x.profundidad, 0, 1) } : {}),
      ...(num(x.desenfoque, 0) > 0 ? { desenfoque: pinza(num(x.desenfoque, 0), 0, 1) } : {}),
      ...(x.fin && typeof x.fin === 'object'
        ? (() => {
            const f = x.fin as Record<string, unknown>
            return { fin: { x: num(f.x, num(x.x, 0.5)), y: num(f.y, num(x.y, 0.5)), ancho: num(f.ancho, num(x.ancho, 0.3)), giro: num(f.giro, num(x.giro, 0)) } }
          })()
        : {})
    })
  }
  // El fundido a negro del final del kit (`fundido_final`, medio segundo si no dice otra cosa): una capa negra que entra
  // fundiéndose, encima de todo lo demás. Se borra o se alarga como cualquier capa.
  const fundidoFinal = pinza(num(receta.fundido_final, 0.5), 0, Math.min(3, total / 2))
  if (fundidoFinal >= 0.05) {
    const negro = await medioLiso([0, 0, 0])
    capas.push({
      id: nuevoId('capa'),
      fuente: negro.id,
      inicio: Math.round((total - fundidoFinal) * 1000) / 1000,
      duracion: Math.round(fundidoFinal * 1000) / 1000,
      x: 0.5,
      y: 0.5,
      ancho: 1,
      entrada: 'fundido',
      durEntrada: Math.round(fundidoFinal * 1000) / 1000,
      pista: 3
    })
  }
  // Los efectos de sonido: los incluidos (kit/sonidos) o los del agente, copiados al proyecto.
  const sonidos: SonidoTL[] = []
  for (const [i, x] of sonidosReceta.entries()) {
    // Los incluidos están en Obsicut (las creaciones viejas los tenían copiados en kit/sonidos).
    const id = typeof x.sonido === 'string' && /^[\w-]{1,41}$/.test(x.sonido) ? x.sonido : null
    const enRecorte = id ? rutaScriptPython(join('sonidos', `${id}.wav`)) : ''
    // Primero lo de siempre (incluido o copiado en la receta); el paquete solo si no hay nada propio con ese id.
    const local = id && !existsSync(enRecorte) ? dentro(trabajo, `kit/sonidos/${id}.wav`) : null
    const incluido = id ? (existsSync(enRecorte) ? enRecorte : (local && existsSync(local) ? local : (rutaSonidoPaquete(id)?.ruta ?? local))) : null
    const ruta = incluido ?? dentro(trabajo, x.archivo)
    if (!ruta) continue
    const nombre = `sonido-${String(i + 1).padStart(2, '0')}-${randomUUID().slice(0, 6)}${extname(ruta).toLowerCase() || '.wav'}`
    try {
      const duracion = await duracionMedio(ruta)
      if (!(duracion > 0)) continue
      copyFileSync(ruta, join(media, nombre))
      const inicio = pinza(num(x.en, 0), 0, total)
      const pista = pistaSonidoLibre({ sonidos }, inicio, inicio + duracion)
      sonidos.push({
        id: nuevoId('sonido'),
        inicio,
        ...(pista > 1 ? { pista } : {}),
        duracion: Math.round(duracion * 100) / 100,
        archivo: `media/${nombre}`,
        nombre: typeof x.sonido === 'string' ? x.sonido : basename(ruta, extname(ruta)),
        ...(typeof x.volumen === 'number' ? { volumen: pinza(x.volumen, 0, 1.5) } : {})
      })
    } catch {
      // Un sonido que no se pudo leer se queda fuera; los demás siguen.
    }
  }

  const timeline = normalizarTimeline(
    {
      version: 1,
      clips,
      textos,
      voces,
      ...(musica ? { musica } : {}),
      ...(capas.length ? { capas } : {}),
      ...(sonidos.length ? { sonidos } : {}),
      ...(oscurecidos.length ? { ajustesCapa: oscurecidos } : {}),
      ...(letras.length ? { letras } : {}),
      // Los filtros del kit (grano, polvo, trama, viñeta, parpadeo) siguen siendo filtros en el editor.
      ...(receta.filtros && typeof receta.filtros === 'object' ? { filtros: receta.filtros as Timeline['filtros'] } : {}),
      ...(piezaSub && textos.some((t) => t.subtitulo) ? { subtitulosHF: { pieza: piezaSub, valores: valoresSub } } : {})
    },
    duracionFinal,
    duracionesDeMedios(medios)
  )
  if (receta.mezclaEditor === 1 && ((timeline.voces?.length ?? 0) !== frases.length ||
      (timeline.sonidos?.length ?? 0) !== sonidosReceta.length || Boolean(timeline.musica) !== Boolean(m))) {
    throw new Error('No pude recuperar todas las pistas de audio originales. Conservo la mezcla para que no falte sonido.')
  }
  if (!timeline.clips.length) return null
  const final = receta.biblioteca
    ? (await import('./recursos')).aplicarBiblioteca(receta, trabajo, carpetaProyecto, timeline, medios)
    : timeline
  return { medios, timeline: final, editables, fijos, tramosFijos }
}

/** Si un archivo está en `medios/` de la carpeta de trabajo, donde deja el kit lo que genera la IA (no lo que trae el usuario, en `entrada/`). */
export function esGeneradoPorIA(trabajo: string, ruta: string): boolean {
  const rel = relative(join(trabajo, 'medios'), ruta)
  return Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel)
}

/**
 * Anima una imagen con el kit (deformación o marioneta). Devuelve el WebM y cuánto más ancho es que la imagen.
 * De la receta pasan la fuerza y, en la marioneta, el brazo que hace el gesto y el esqueleto corregido.
 */
async function animarConKit(
  trabajo: string,
  imagen: string,
  tipo: string,
  carpetaProyecto: string,
  opciones: Record<string, unknown> = {}
): Promise<{ ruta: string; escala: number } | null> {
  const kit = join(trabajo, 'kit', 'kit.py')
  const py = await buscarPython()
  if (!py || !existsSync(kit)) return null
  const carpeta = join(carpetaProyecto, 'animadas')
  mkdirSync(carpeta, { recursive: true })
  const salida = join(carpeta, `${basename(imagen, extname(imagen)).slice(0, 40)}-${tipo}-${randomUUID().slice(0, 6)}.webm`)
  const cita = (v: string) => (/[\s"]/.test(v) ? `"${v}"` : v)
  const extra: string[] = []
  if (Array.isArray(opciones.secuencia)) {
    // Gestos seguidos en la misma capa: la animación dura lo que la capa (no va en bucle).
    const archivo = join(carpeta, `secuencia-${randomUUID().slice(0, 6)}.json`)
    writeFileSync(archivo, JSON.stringify(opciones.secuencia), 'utf8')
    extra.push('--secuencia', cita(archivo), '--duracion', String(Math.max(0.5, num(opciones.duracion, 4))))
  }
  if (typeof opciones.fuerza === 'number' && Number.isFinite(opciones.fuerza)) extra.push('--fuerza', String(pinza(opciones.fuerza, 0, 1.5)))
  if (opciones.lado === 'izquierda' || opciones.lado === 'derecha') extra.push('--lado', opciones.lado)
  if (opciones.piezas === true) extra.push('--piezas')
  if (opciones.puntos && typeof opciones.puntos === 'object') {
    // El esqueleto corregido por el agente, en un archivo (en la línea de órdenes las comillas se pierden).
    const archivo = join(carpeta, `puntos-${randomUUID().slice(0, 6)}.json`)
    writeFileSync(archivo, JSON.stringify(opciones.puntos), 'utf8')
    extra.push('--puntos', cita(archivo))
  }
  const r = await ejecutar([[py.cmd, ...py.args].map(cita).join(' '), cita(kit), 'animar', cita(imagen), '--tipo', tipo, ...extra, '--salida', cita(salida)], carpeta, 900_000)
  if (r.codigo !== 0 || !existsSync(salida)) return null
  let escala = MARGEN_ANIMAR
  try {
    const info = JSON.parse(r.salida.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop() ?? '{}') as { escala?: unknown }
    if (typeof info.escala === 'number' && info.escala >= 1) escala = info.escala
  } catch {
    // Sin respuesta legible: el margen de las deformaciones.
  }
  return { ruta: salida, escala }
}
