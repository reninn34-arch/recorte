// El explicativo (como el de Sloth, rehecho para Recorte), la parte sin Three.js: de momentos.json y de las palabras
// de la voz saca cuándo pasa cada cosa, dónde vive en la fila, qué plano tiene la cámara en cada momento, los temas
// (oscuro / claro) y las frases del texto. La usan la escena (en el navegador), el sonido y el revisor (en Node).
import { buscarPalabra, leerPalabras, normal, parecida } from './director-linea.js'
export { leerPalabras }

export const VOCAB = {
  planos: ['general', 'medio', 'primer', 'detalle'],
  angulos: ['frente', 'tres-cuartos', 'lado', 'picado', 'contrapicado', 'cenital'],
  lentes: ['angular', 'normal', 'tele'],
  movimientos: ['fijo', 'dolly', 'alejar', 'orbita', 'grua', 'travelling'],
  acciones: ['golpea', 'late', 'tiembla', 'gira', 'salta', 'quieta'],
  temas: ['oscuro', 'claro'],
  colores: ['protagonista', 'segundo', 'dinero', 'pierde', 'regla', 'ajeno', 'apagado'],
}

/** Los colores por lo que significan (los mismos del explicativo de Sloth). */
export const SIGNIFICA = { protagonista: '#ffb347', segundo: '#5b8cff', dinero: '#2bb673', pierde: '#e5484d', regla: '#2f80ed', ajeno: '#a78bfa', apagado: '#8a8f98' }

export const PALETA = { oscuro: '#14161c', claro: '#f3efe6', luz: '#ffb347' }
export const ICONO = 1.1, MODELO = 1.6
export const tamDe = (c) => Number(c?.tam ?? (c?.icono ? ICONO : MODELO))
export const alzaDe = (c) => (c?.icono ? 0.35 : 0)
/** El hueco k de la fila: cada cosa nueva un paso a la derecha, alternando un poco hacia el fondo. */
export const hueco = (k) => [k * 4.4, 0, k % 2 ? -2.2 : 0]

/** Las palabras de la voz sin voz (para probar): de un texto, a 3,4 palabras por segundo como la voz del explicativo. */
export function palabrasDeTexto(texto, porSegundo = 3.4) {
  const ws = String(texto).replace(/[*[\]]|\{[A-Za-z][\w-]*\}/g, '').split(/\s+/).filter(Boolean)
  let t = 0.15
  return ws.map((w) => {
    const dura = (0.6 + w.length * 0.05) / porSegundo * 1.4
    const p = { texto: w, inicio: t, fin: t + dura * 0.85 }
    t += dura + (/[.!?…]$/.test(w) ? 0.35 : /[,;:]$/.test(w) ? 0.15 : 0)
    return p
  })
}

/**
 * Las frases del texto: las de subtitulos.txt (una por renglón, con *negrita*, [caja] y {Icono}palabra, como en Sloth)
 * puestas sobre las palabras de la voz en orden; sin subtitulos.txt, se cortan solas (en los puntos y las comas, de
 * hasta siete palabras). Cada palabra: { w, k, c, i, a } con su segundo.
 */
export function frasesDe(palabras, renglones = null) {
  const frases = []
  let j = 0
  if (renglones && renglones.length) {
    for (const r of renglones) {
      const marcas = palabrasMarcadas(r)
      if (!marcas.length) continue
      const p = []
      for (const m of marcas) {
        const w = palabras[j++]
        p.push({ ...m, a: w ? w.inicio : (p.at(-1)?.a ?? 0) + 0.25 })
      }
      frases.push({ p, a: p[0].a, b: p.at(-1).a + 0.4 })
    }
    return frases
  }
  let actual = []
  palabras.forEach((w, i) => {
    actual.push({ w: w.texto, k: false, c: false, a: w.inicio })
    const fin = /[.!?…]$/.test(w.texto) || (/[,;:]$/.test(w.texto) && actual.length >= 3) || actual.length >= 7 || i === palabras.length - 1
    if (fin) { frases.push({ p: actual, a: actual[0].a, b: w.fin }); actual = [] }
  })
  return frases
}

/** Las marcas de una frase, como en Sloth: *negrita* (una o varias palabras), [caja] y {Icono}palabra. */
export function palabrasMarcadas(texto) {
  const res = []
  let negrita = false, caja = false
  for (const crudo of String(texto).split(/\s+/).filter(Boolean)) {
    let x = crudo, icono
    const m = /\{([A-Za-z][\w-]*)\}/.exec(x)
    if (m) { icono = m[1]; x = x.replace(m[0], '') }
    let k = negrita, c = caja
    for (const ch of x) {
      if (ch === '*') { negrita = !negrita; k = k || negrita }
      else if (ch === '[') { caja = true; c = true }
      else if (ch === ']') caja = false
    }
    if (/\*/.test(x)) k = true
    const w = x.replace(/[*[\]]/g, '')
    if (w) res.push({ w, k, c, ...(icono ? { i: icono } : {}) })
  }
  return res
}

/**
 * La línea de tiempo: los momentos con su desde y hasta (el primero arranca en 0: el primer cuadro ya enseña algo),
 * las visitas de cada cosa (cada vez que una cosa entra o vuelve abre un hueco nuevo al frente de la fila), los temas y
 * la duración. Con los errores de tiempo (una palabra que la voz no dice).
 */
export function resolver(datos, palabras = [], opciones = {}) {
  const errores = [], avisos = []
  const cosas = datos?.cosas || {}
  const crudos = Array.isArray(datos?.momentos) ? datos.momentos : []
  const finVoz = palabras.length ? palabras[palabras.length - 1].fin : 0
  const duracion = Math.round((Number(opciones.duracion) || finVoz + 0.6 || 6) * 100) / 100
  let cursor = 0
  const momentos = []
  crudos.forEach((m, i) => {
    const n = i + 1
    let t0 = null
    if (typeof m.t === 'number') t0 = m.t
    else if (m.palabra != null) {
      if (!palabras.length) errores.push(`momento ${n}: no hay palabras de la voz para encontrar «${m.palabra}»`)
      else {
        const j = buscarPalabra(palabras, m.palabra, cursor, Number(m.vez) || 1)
        if (j < 0) {
          const antes = buscarPalabra(palabras, m.palabra, 0, 1)
          const sug = parecida(String(m.palabra).split(/\s+/)[0], palabras.slice(cursor).map((w) => w.texto))
          errores.push(`momento ${n}: la voz no dice «${m.palabra}» después del momento anterior${antes >= 0 ? ` (lo dice antes: revisa el orden o usa "vez")` : sug ? ` (¿«${sug}»?)` : ''}`)
        } else {
          t0 = palabras[j].inicio
          cursor = j + normal(m.palabra).split(' ').filter(Boolean).length
        }
      }
    } else errores.push(`momento ${n}: le falta "palabra"`)
    if (m.cosa != null && !cosas[m.cosa]) errores.push(`momento ${n}: «${m.cosa}» no está en "cosas"${parecida(m.cosa, Object.keys(cosas)) ? ` (¿«${parecida(m.cosa, Object.keys(cosas))}»?)` : ''}`)
    momentos.push({ n, datos: m, t0: t0 ?? (momentos.at(-1)?.t0 ?? 0) })
  })
  if (momentos.length) momentos[0].t0 = 0
  momentos.forEach((m, i) => { m.t1 = momentos[i + 1]?.t0 ?? duracion })

  // las visitas: cada vez que el momento trae otra cosa que el anterior, esa cosa entra (o vuelve) en un hueco nuevo
  const visitas = {}
  let k = 0, anterior = null
  for (const m of momentos) {
    const id = m.datos.cosa
    if (!id || !cosas[id]) continue
    if (id !== anterior) {
      const lista = (visitas[id] ||= [])
      if (lista.length) lista.at(-1).hasta = m.t0
      lista.push({ desde: m.t0, hasta: duracion, p: hueco(k++) })
    }
    anterior = id
  }
  // el foco de cada momento: su cosa (o la del momento anterior que tenga una)
  let foco = null
  for (const m of momentos) {
    if (m.datos.cosa && visitas[m.datos.cosa]) foco = m.datos.cosa
    m.foco = foco
  }
  // los temas: el del principio (datos.tema) y los que pidan los momentos
  const temas = [{ t: 0, tema: datos?.tema || 'oscuro' }]
  for (const m of momentos) if (m.datos.tema && m.datos.tema !== temas.at(-1).tema) temas.push({ t: m.t0, tema: m.datos.tema })
  // lo que cambia en cada modelo (`anima`): en la palabra del momento, sobre su cosa (o la del foco)
  const animas = {}
  for (const m of momentos) {
    const an = m.datos.anima
    if (an == null) continue
    const id = m.datos.cosa || m.foco
    if (typeof an !== 'object' || Array.isArray(an)) { errores.push(`momento ${m.n}: "anima" es un objeto con las props del modelo ({ "abierto": 1 })`); continue }
    if (!id || !cosas[id]) { errores.push(`momento ${m.n}: "anima" sin cosa (pon "cosa")`); continue }
    if (!cosas[id].modelo) { errores.push(`momento ${m.n}: "anima" es para un "modelo" (${id} es un ícono)`); continue }
    ;(animas[id] ||= []).push({ t: m.t0, props: an })
  }
  const sinUsar = Object.keys(cosas).filter((id) => !visitas[id])
  if (sinUsar.length) avisos.push(`cosas que ningún momento usa: ${sinUsar.join(', ')}`)
  return { momentos, visitas, temas, animas, duracion, errores, avisos, huecos: k }
}

/** Dónde está una cosa en el segundo t (la visita que manda) y desde cuándo. */
export function visitaEn(linea, id, t) {
  const vs = linea.visitas[id]
  if (!vs) return null
  let v = null
  for (const x of vs) if (x.desde <= t + 1e-6) v = x
  return v
}

/**
 * Las props de un modelo en el segundo t: las suyas (`props` de la cosa) y, desde cada momento con `anima`, las que
 * cambian, con un resorte que no se pasa. Lo que se anima y la cosa no trae arranca en 0. Lo que no es número cambia
 * de golpe. `resorte(dt)` va de 0 a 1.
 */
export function propsEn(linea, id, c, t, resorte) {
  const cambios = linea.animas?.[id] || []
  const p = { ...(c?.props || {}) }
  for (const x of cambios) for (const k of Object.keys(x.props)) if (p[k] == null && typeof x.props[k] === 'number') p[k] = 0
  for (const x of cambios) {
    if (x.t > t) break
    const q = resorte(t - x.t)
    for (const [k, v] of Object.entries(x.props)) p[k] = typeof v === 'number' && typeof p[k] === 'number' ? p[k] + (v - p[k]) * q : v
  }
  return p
}
