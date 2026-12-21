// Dentro de Recorte, el video de un motor 3D lo arma el editor: el motor renderiza solo la escena (la toma, sin el
// texto) y deja una receta con lo demás (el titular, los subtítulos del Explicativo, la voz, la música, los sonidos y
// el cierre de la marca), que Recorte convierte en su proyecto y exporta con su motor. Así el usuario abre el video con
// cada cosa en su pista y la cambia a mano. Fuera de Recorte (o si no responde), el motor lo hace todo él, como antes.
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'

/** Dónde escucha Recorte para armar (`armar` en kit/rutas.json de la carpeta de trabajo), o null fuera de Recorte. */
export function recorteArmar(...desde) {
  if (process.env.RECORTE_KIT_PINTA) return null
  for (const inicio of desde.filter(Boolean)) {
    let d = resolve(inicio)
    for (let i = 0; i < 6; i++) {
      const rutas = join(d, 'kit', 'rutas.json')
      if (existsSync(rutas)) {
        try {
          const a = JSON.parse(readFileSync(rutas, 'utf8').replace(/^﻿/, '')).armar
          if (a?.url && a?.token) return { url: a.url, token: a.token, trabajo: d }
        } catch { /* rutas.json roto: sin Recorte */ }
        break
      }
      const arriba = dirname(d)
      if (arriba === d) break
      d = arriba
    }
  }
  return null
}

/** Si Recorte contesta: a un pedido vacío responde que no es válido (400), pero responde. */
export async function recorteVivo(a) {
  try {
    const r = await fetch(a.url, { method: 'POST', headers: { authorization: `Bearer ${a.token}` }, body: '{}', signal: AbortSignal.timeout(5000) })
    return r.status === 400
  } catch {
    return false
  }
}

/**
 * Le pide a Recorte que arme la receta con su editor. Va diciendo cómo va (`aviso`) y devuelve su resultado
 * ({ ok, salida, avisos } o { ok: false, error }); `sinConexion` si Recorte no respondió.
 */
export async function armarEnRecorte(a, receta, aviso = () => {}) {
  let r
  try {
    r = await fetch(a.url, { method: 'POST', headers: { authorization: `Bearer ${a.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ receta, base: a.trabajo }) })
  } catch {
    return { ok: false, sinConexion: true, error: 'Recorte no responde' }
  }
  if (r.status !== 200) {
    let error = `Recorte respondió ${r.status}`
    try { error = (await r.json()).error || error } catch { /* sin cuerpo */ }
    return { ok: false, error }
  }
  let fin = null, resto = ''
  const leer = (linea) => {
    if (!linea.trim()) return
    try {
      const d = JSON.parse(linea)
      if ('progreso' in d) aviso(Math.round(d.progreso * 100), d.texto || '')
      else if ('fin' in d) fin = d.fin
    } catch { /* una línea a medias */ }
  }
  try {
    const dec = new TextDecoder()
    for await (const trozo of r.body) {
      resto += dec.decode(trozo, { stream: true })
      const lineas = resto.split('\n')
      resto = lineas.pop()
      lineas.forEach(leer)
    }
    leer(resto)
  } catch {
    return { ok: false, sinConexion: true, error: 'Recorte cortó el armado a medias' }
  }
  return fin || { ok: false, error: 'Recorte cortó el armado a medias' }
}

/** Una ruta de la carpeta de trabajo como la lleva la receta (relativa y con /), o null si queda fuera. */
export function relativa(trabajo, ruta) {
  if (!ruta) return null
  const r = relative(trabajo, resolve(ruta))
  return !r || r.startsWith('..') || isAbsolute(r) ? null : r.split(sep).join('/')
}

/**
 * El titular del gancho, como lo dibujan los motores (texto.js, el Explicativo): `titular` o la primera frase de la
 * voz (hasta diez palabras), en mayúsculas, una palabra cada tres cuadros o con la voz, hasta que acaba esa frase.
 */
export function titularDe(palabras, titular) {
  if (!palabras.length) return null
  const limpia = (w) => String(w).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ]/g, '')
  let n, textos
  if (titular) { textos = String(titular).split(/\s+/).filter((w) => limpia(w)); n = textos.length }
  else {
    n = palabras.findIndex((p) => /[.!?¿¡]$/.test(p.texto)) + 1
    if (n <= 0 || n > 10) return null
    textos = palabras.slice(0, n).map((p) => p.texto)
  }
  if (!textos.length) return null
  const lista = textos.map((w, k) => ({ t: w.replace(/[.,;:!?¿¡«»"]/g, '').toLocaleUpperCase('es'), desde: Math.min(palabras[Math.min(k, palabras.length - 1)].inicio - 1 / 30, (k * 3) / 30) }))
  return { palabras: lista, hasta: palabras[Math.min(n, palabras.length) - 1].fin + 10 / 30 }
}

const r3 = (x) => Math.round(x * 1000) / 1000

/**
 * El titular como un texto del editor: letra gruesa en mayúsculas, blanca con su borde oscuro y su sombra, la última
 * palabra del color de la luz, palabra a palabra y en la franja del texto (arriba en vertical, abajo en horizontal).
 */
export function textoTitular(T, W, H, luz) {
  const E1 = Math.min(W, H) / 1080
  const zona = H > W ? { centro: (330 / 1920) * H, ancho: 940 * E1 } : { centro: (862 / 1080) * H, ancho: 1600 * E1 }
  // lo ancho de cada palabra en la letra del editor (Arial Black: unos 0,78 em por letra, 0,28 de espacio)
  const ancho = (w, k) => w.length * 0.78 * k
  let tam = 132 * E1
  const total = (k) => T.palabras.reduce((a, p) => a + ancho(p.t, k) + k * 0.28, 0)
  while (tam > 70 * E1 && total(tam) > zona.ancho * 1.75) tam -= 4 * E1
  const renglones = [[]]
  let usado = 0
  for (const p of T.palabras) {
    const w = ancho(p.t, tam)
    if (usado + w > zona.ancho && renglones.at(-1).length) { renglones.push([]); usado = 0 }
    renglones.at(-1).push(p)
    usado += w + tam * 0.28
  }
  const ultima = T.palabras.at(-1)
  const texto = renglones.map((r) => r.map((p) => (p === ultima ? `*${p.t}*` : p.t)).join(' ')).join('\n')
  const centro = zona.centro - tam * (renglones.length > 1 ? 0.195 : 0.12)
  return {
    texto, desde: 0, hasta: r3(T.hasta + 0.2), x: 0.5, y: r3(centro / H), tam: r3(tam / W),
    fuente: 'gruesa', mayusculas: true, color: '#ffffff', color_clave: luz,
    contorno: 0.076, color_contorno: '#111111', sombra: 0.05, color_sombra: '#000000',
    animacion: 'palabras', palabras: T.palabras.map((p) => r3(Math.max(0, p.desde))), salida: 'fundido', dur_salida: 0.2
  }
}

/** Una palabra del texto con sus marcas (*negrita*, [caja] —que también va en negrita, como en Sloth— y {Icono}). */
const marcada = (w) => `${w.i ? `{${w.i}}` : ''}${w.c ? `[*${w.w}*]` : w.k ? `*${w.w}*` : w.w}`

/**
 * Los subtítulos del Explicativo para la receta: cada frase (las de subtitulos.txt, con su segundo) desde que asoma su
 * primera palabra hasta que asoma la siguiente; mientras se ve el titular, ninguna. `claroEn(t)`: si en ese segundo el
 * fondo es claro (la frase va en letra oscura).
 */
export function frasesReceta(frases, { titularHasta = 0, fin, claroEn = () => false }) {
  const salida = []
  const inicios = frases.map((f) => f.p[0].a - 1 / 30)
  frases.forEach((f, i) => {
    const hasta = Math.min(fin, i + 1 < frases.length ? inicios[i + 1] : fin)
    const desde = Math.max(0, inicios[i], titularHasta)
    if (hasta - desde < 0.1) return
    salida.push({
      texto: f.p.map(marcada).join(' '),
      desde: r3(desde),
      hasta: r3(hasta),
      palabras: f.p.map((w) => r3(w.a)),
      ...(claroEn(desde) ? { color: '#111111' } : {})
    })
  })
  return salida
}

/**
 * Escribe la receta del editor junto a la salida (`escenas/<nombre>.receta.json`) y devuelve su ruta. `escena`: el
 * video de la escena (sin texto); `finEscena`: hasta dónde va (después, el cierre). Las rutas van relativas a la carpeta
 * de trabajo; lo que quede fuera de ella se queda fuera de la receta.
 */
export function escribirReceta({ trabajo, salida, W, H, duracion, escena, finEscena, escenaConSonido, voz, textoVoz, musica, sonidos = [], titular, subtitulos, cierre }) {
  const rel = (x) => relativa(trabajo, x)
  const momentos = [{ tipo: 'video', archivo: rel(escena), desde: 0, hasta: r3(finEscena), ...(escenaConSonido ? { sonido: true } : {}) }]
  if (cierre && rel(cierre.ruta)) {
    momentos.push({
      tipo: 'marca', archivo: rel(cierre.ruta), desde: r3(cierre.t0), hasta: r3(cierre.t1), entra: 0.3,
      ...(cierre.fondo ? { fondo: cierre.fondo } : {}), ...(cierre.desde ? { inicio: cierre.desde } : {}),
      ...(cierre.sonido ? { sonido: true, volumen: cierre.volumen } : {})
    })
  }
  const receta = {
    ancho: W, alto: H, fps: 30, duracion: r3(duracion), fondo: cierre?.fondo || '#000000', transicion: 0, fundido_final: 0,
    salida: resolve(salida),
    momentos,
    ...(vozReceta(trabajo, voz, textoVoz) ? { voz: vozReceta(trabajo, voz, textoVoz) } : {}),
    ...(musica && rel(musica.ruta) ? { musica: { archivo: rel(musica.ruta), desde: musica.desde || 0, volumen: musica.volumen } } : {}),
    ...(sonidos.length ? { sonidos } : {}),
    ...(titular ? { textos: [titular] } : {}),
    // a la altura del texto de los motores (si el editor los enseña sin animar, no caen en otro sitio)
    ...(subtitulos?.frases?.length ? { subtitulos: { pos: r3(H > W ? 330 / 1920 : 862 / 1080), ...subtitulos } } : {})
  }
  const nombre = basename(salida, extname(salida))
  const ruta = join(dirname(resolve(salida)), 'escenas', `${nombre}.receta.json`)
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, JSON.stringify(receta, null, 1), 'utf8')
  return ruta
}

/**
 * La voz para la receta. Si la generó Recorte por frases, cada frase es su propia pieza (en el editor se corrige y se
 * vuelve a generar sola); una narración de un archivo va entera, con todo lo que dice.
 */
export function vozReceta(trabajo, voz, textoVoz) {
  if (!voz || !relativa(trabajo, voz.ruta)) return null
  const en = voz.en || 0
  const trozos = (voz.trozos || []).map((x) => {
    const origen = relativa(trabajo, x.origen)
    return { archivo: relativa(trabajo, x.archivo), en: r3(en + x.en), texto: x.texto, ...(origen ? { origen } : {}), ritmo: r3(x.ritmo) }
  })
  if (trozos.length && trozos.every((x) => x.archivo)) return trozos
  return [{ archivo: relativa(trabajo, voz.ruta), en: r3(en), ...(textoVoz ? { texto: textoVoz } : {}) }]
}

/** Dónde va la escena (la toma sin texto) de una salida: `escenas/<nombre>-escena.mp4`, junto a ella. */
export const rutaEscena = (salida) => join(dirname(resolve(salida)), 'escenas', `${basename(salida, extname(salida))}-escena.mp4`)

/** Un sonido para la receta: de la biblioteca de Recorte por su nombre, o el archivo si está en la carpeta de trabajo. */
export function sonidoReceta(trabajo, s, biblioteca) {
  const id = biblioteca && dirname(resolve(s.ruta)) === resolve(biblioteca) && /\.wav$/i.test(s.ruta) ? basename(s.ruta, '.wav') : null
  const archivo = id ? null : relativa(trabajo, s.ruta)
  if (!id && !archivo) return null
  return { ...(id ? { sonido: id } : { archivo }), en: r3(s.en), volumen: s.volumen }
}
