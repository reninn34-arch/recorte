// El explicativo (como el de Sloth, rehecho para Recorte), la parte sin Three.js: de momentos.json y de las palabras
// de la voz saca cuándo pasa cada cosa, dónde vive en la fila, qué plano tiene la cámara en cada momento, los temas
// (oscuro / claro) y las frases del texto. La usan la escena (en el navegador), el sonido y el revisor (en Node).
import { buscarPalabra, leerPalabras, normal, parecida } from './director-linea.js'

/** Como buscarPalabra, pero cada palabra puede diferir en el final (dos letras): «funciona» halla «funcional». */
function buscarParecida(palabras, frase, desde = 0, vez = 1) {
  const bs = normal(frase).split(' ').filter(Boolean)
  if (!bs.length) return -1
  const casi = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 2)
  let vistas = 0
  for (let i = Math.max(0, desde); i <= palabras.length - bs.length; i++) if (bs.every((b, k) => casi(normal(palabras[i + k].texto), b)) && ++vistas >= vez) return i
  return -1
}
export { leerPalabras }

export const VOCAB = {
  planos: ['general', 'medio', 'primer', 'detalle'],
  angulos: ['frente', 'tres-cuartos', 'lado', 'picado', 'contrapicado', 'cenital'],
  lentes: ['angular', 'normal', 'tele'],
  movimientos: ['fijo', 'dolly', 'alejar', 'orbita', 'grua', 'travelling'],
  acciones: ['golpea', 'late', 'tiembla', 'gira', 'salta', 'quieta'],
  luces: ['estudio', 'dia', 'atardecer', 'noche', 'vela', 'neon'],
  temas: ['oscuro', 'claro'],
  colores: ['protagonista', 'segundo', 'dinero', 'pierde', 'regla', 'ajeno', 'apagado'],
}

/** Los colores por lo que significan (los mismos del explicativo de Sloth). */
export const SIGNIFICA = { protagonista: '#f5a524', segundo: '#ff6f1a', dinero: '#22c55e', pierde: '#ef4444', regla: '#2f80ed', ajeno: '#c3c9d2', apagado: '#7a7a7a' }

export const PALETA = { oscuro: '#14161c', claro: '#f3efe6', luz: '#ffb347' }
export const ICONO = 1.1, MODELO = 1.6
export const tamDe = (c) => Number(c?.tam ?? (c?.icono ? ICONO : MODELO))
export const alzaDe = (c) => (c?.icono ? 0.35 : 0)
/** El hueco k de la fila: cada cosa nueva un paso a la derecha, alternando un poco hacia el fondo. */
export const hueco = (k) => [k * 4.4, 0, k % 2 ? -2.2 : 0]

/** Las luces de cada escena (las de Sloth): la principal (color, fuerza, qué tan alta), el contraluz y el cielo. */
export const LUCES = {
  estudio: { principal: '#fff4e6', fuerza: 2.4, contra: '', contraFuerza: 2.6, cielo: 0.25, alto: 9 },
  dia: { principal: '#fff1da', fuerza: 2.8, contra: '#bcd7ff', contraFuerza: 1.2, cielo: 0.9, alto: 11 },
  atardecer: { principal: '#ffab5e', fuerza: 2.3, contra: '#7a5cff', contraFuerza: 1.6, cielo: 0.35, alto: 3.5 },
  noche: { principal: '#9fb6ff', fuerza: 0.9, contra: '#ffb347', contraFuerza: 2.6, cielo: 0.12, alto: 8 },
  vela: { principal: '#ffb067', fuerza: 1.5, contra: '#ff7a2e', contraFuerza: 1.1, cielo: 0.06, alto: 2.5 },
  neon: { principal: '#6ef7ff', fuerza: 1.2, contra: '#ff3df2', contraFuerza: 2.8, cielo: 0.1, alto: 7 },
}
/** Dónde se colocan las cosas de una escena, alrededor de su centro (x, z), como en Sloth. */
export const ALREDEDOR = [[0, 0], [-1.8, 0.2], [1.8, 0.2], [0, -1.9], [-2.6, -1.6], [2.6, -1.6], [-1.2, 1.4], [1.2, 1.4]]
const radioDe = (c) => tamDe(c) * 0.55
export const luminancia = (hex) => { const n = parseInt(String(hex).replace('#', '').slice(0, 6), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }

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
  // el cierre de la marca ("cierre": su logo en video o imagen) va DESPUÉS de la voz, a pantalla completa y sin texto
  const durCierre = datos?.cierre ? Math.min(8, Math.max(1, Number(datos.cierre.dura) || 3)) : 0
  const finSinCierre = Math.round((finVoz + 0.6 || 6) * 100) / 100
  const duracion = Math.round((Number(opciones.duracion) || finSinCierre + durCierre) * 100) / 100
  const cierre = durCierre ? { t0: Math.round((duracion - durCierre) * 100) / 100, t1: duracion } : null
  let cursor = 0
  const momentos = []
  crudos.forEach((m, i) => {
    const n = i + 1
    let t0 = null
    if (typeof m.t === 'number') t0 = m.t
    else if (m.palabra != null) {
      if (!palabras.length) errores.push(`momento ${n}: no hay palabras de la voz para encontrar «${m.palabra}»`)
      else {
        // con "vez", como en Sloth: la vez que se dice en toda la voz (no después del momento anterior); y si la voz no lo
        // dice tal cual (el transcriptor oyó «funcional» por «funciona»), la palabra más parecida
        const j0 = m.vez != null ? buscarPalabra(palabras, m.palabra, 0, Number(m.vez) || 1) : buscarPalabra(palabras, m.palabra, cursor, 1)
        const j = j0 >= 0 ? j0 : buscarParecida(palabras, m.palabra, m.vez != null ? 0 : cursor, Number(m.vez) || 1)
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
  momentos.forEach((m, i) => { m.t1 = momentos[i + 1]?.t0 ?? (cierre ? cierre.t0 : duracion) })

  // las visitas. Sin escenas: cada vez que el momento trae otra cosa que el anterior, esa cosa entra (o vuelve) en un
  // hueco nuevo de la fila. Con escenas (como en Sloth): cada escena abre un lugar nuevo de la fila y lo de esa escena
  // se coloca ALREDEDOR de su centro (o en su `en`) y se queda puesto; volver a una cosa de la escena no la mueve
  const escenas = datos?.escenas && typeof datos.escenas === 'object' ? datos.escenas : null
  const visitas = {}, tramos = []
  let k = 0, anterior = null, escActual = null
  const ocupado = (tramo, id, p) => Object.entries(visitas).some(([otro, vs]) => otro !== id && vs.some((v) => v.tramo === tramo && Math.hypot(v.p[0] - p[0], v.p[2] - p[2]) < (radioDe(cosas[id]) + radioDe(cosas[otro])) * 0.9))
  for (const m of momentos) {
    const esc = escenas && m.datos.escena && escenas[m.datos.escena] ? m.datos.escena : m.datos.escena == null ? escActual : null
    if (m.datos.escena != null && escenas && !escenas[m.datos.escena]) errores.push(`momento ${m.n}: la escena «${m.datos.escena}» no está en "escenas"${parecida(m.datos.escena, Object.keys(escenas)) ? ` (¿«${parecida(m.datos.escena, Object.keys(escenas))}»?)` : ''}`)
    if (esc && esc !== tramos.at(-1)?.escena) {
      // una escena nueva, en un lugar libre de la fila y con aire a los lados: se llega con un corte, no viajando
      k++
      tramos.push({ escena: esc, desde: m.t0, centro: hueco(k++), n: 0 })
      k++
    }
    escActual = esc
    const id = m.datos.cosa
    if (!id || !cosas[id]) continue
    const tramo = esc ? tramos.at(-1) : null
    const lista = (visitas[id] ||= [])
    if (tramo) {
      if (lista.at(-1)?.tramo === tramo) { anterior = id; continue }
      const c = tramo.centro
      let o = Array.isArray(cosas[id].en) ? cosas[id].en : ALREDEDOR[tramo.n % ALREDEDOR.length]
      tramo.n++
      let p = [c[0] + o[0], 0, c[2] + o[1]]
      for (let j = 0; ocupado(tramo, id, p) && j < ALREDEDOR.length * 2; j++) {
        o = ALREDEDOR[(tramo.n + j) % ALREDEDOR.length].map((x) => x * (j < ALREDEDOR.length ? 1 : 1.6))
        p = [c[0] + o[0], 0, c[2] + o[1]]
      }
      if (lista.length) lista.at(-1).hasta = m.t0
      lista.push({ desde: m.t0, hasta: duracion, p, tramo })
    } else if (id !== anterior) {
      if (lista.length) lista.at(-1).hasta = m.t0
      lista.push({ desde: m.t0, hasta: duracion, p: hueco(k++) })
    }
    anterior = id
  }
  for (const t of tramos) delete t.n
  // el foco de cada momento: su cosa (o la del momento anterior que tenga una)
  let foco = null
  for (const m of momentos) {
    if (m.datos.cosa && visitas[m.datos.cosa]) foco = m.datos.cosa
    m.foco = foco
  }
  // los temas: el del principio (datos.tema) y los que pidan los momentos
  const temas = [{ t: 0, tema: datos?.tema || 'oscuro' }]
  for (const m of momentos) if (m.datos.tema && m.datos.tema !== temas.at(-1).tema) temas.push({ t: m.t0, tema: m.datos.tema })
  // con escenas, el fondo y la luz de cada una mandan (el tema sale de lo claro de su fondo)
  for (const tr of tramos) {
    const e = escenas[tr.escena] || {}
    tr.luz = LUCES[e.luz] ? e.luz : 'estudio'
    if (e.fondo) { tr.fondo = e.fondo; const i = temas.findIndex((x) => x.t >= tr.desde); const x = { t: tr.desde, tema: luminancia(e.fondo) > 0.5 ? 'claro' : 'oscuro', fondo: e.fondo }; if (i < 0) temas.push(x); else if (temas[i].t === tr.desde) temas[i] = x; else temas.splice(i, 0, x) }
  }
  if (temas.length > 1 && temas[0].t === 0 && temas[1].t === 0) temas.shift()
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
  return { momentos, visitas, temas, animas, escenas: tramos, cierre, duracion, errores, avisos, huecos: k }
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
