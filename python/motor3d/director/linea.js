// El director de los estilos 3D, la parte sin Three.js: el vocabulario de escena.json y la línea de tiempo que sale de
// él (cuándo empieza y termina cada momento y cada acción). La usan por igual la escena (en el navegador), el guion del
// sonido y el revisor (en Node), así que todos ven los mismos tiempos.

export const VERSION = 1

/** Las palabras que entiende escena.json. El revisor rechaza lo demás y sugiere la más parecida. */
export const VOCAB = {
  formatos: ['9:16', '16:9', '1:1'],
  formas: ['espina', 'elipsoide', 'cuerpo', 'aleta', 'esfera', 'caja', 'cilindro', 'cono', 'capsula', 'toro', 'gota', 'hoja', 'tubo', 'disco'],
  perfiles: ['pez', 'tiburon', 'ballena', 'gota', 'huso'],
  acciones: ['aparece', 'sale', 'va', 'nada', 'ataca', 'gira', 'escala', 'salta', 'tiembla', 'color', 'flota', 'late', 'mira'],
  accionesPersonaje: ['camina', 'saluda', 'habla', 'senala', 'mira', 'festeja', 'piensa', 'salta', 'cara', 'aparece', 'sale', 'va', 'gira'],
  /** Lo que sabe hacer cualquier personaje propio (modelos-3d con esqueleto), además de sus animaciones. */
  accionesPropio: ['aparece', 'sale', 'va', 'camina', 'corre', 'quieto', 'gira', 'mira', 'escala', 'salta', 'tiembla', 'color', 'flota', 'late'],
  comoAparece: ['arma', 'nada', 'cae', 'salta', 'crece', 'pop', 'desliza', 'pega'],
  comoSale: ['encoge', 'cae', 'salta', 'desliza', 'hunde'],
  lados: ['izquierda', 'derecha', 'arriba', 'abajo', 'frente', 'atras'],
  lugares: ['centro', 'izquierda', 'derecha', 'fondo', 'frente', 'fondo-izquierda', 'fondo-derecha', 'frente-izquierda', 'frente-derecha', 'arriba', 'arriba-izquierda', 'arriba-derecha'],
  planos: ['detalle', 'cerca', 'medio', 'general', 'todo'],
  angulos: ['frente', 'alto', 'bajo', 'izquierda', 'derecha', 'cenital'],
  movimientos: ['quieta', 'acerca', 'aleja', 'rodea', 'rodea-izquierda', 'sube', 'baja', 'sigue'],
  luces: ['estudio', 'suave', 'lateral', 'contraluz', 'atardecer', 'noche', 'dramatica', 'misterio'],
  desdeLuz: ['izquierda', 'derecha', 'arriba', 'frente', 'atras', 'abajo'],
  caras: ['feliz', 'sorpresa', 'triste', 'enojo', 'piensa', 'neutro'],
  dondeTexto: ['arriba', 'abajo', 'izquierda', 'derecha', 'pared', 'centro'],
}

/** Cuánto dura cada acción si no dice `dura` (s). `null`: dura hasta el final (o hasta que el objeto sale). */
export const DURA = { nada: 1.4, ataca: 1.1, aparece: 0.5, sale: 0.45, va: 0.9, gira: 1, escala: 0.5, salta: 0.7, tiembla: 0.6, color: 0.5, flota: null, late: null, mira: 0.4, camina: 1.6, saluda: 1, habla: null, senala: 1.4, festeja: 1.2, piensa: 1.5, cara: 0.8 }

/** Cómo se llama lo mismo en las animaciones que trae la gente (en español, en inglés o las de Mixamo). */
const IGUALES = [
  ['camina', 'caminar', 'walk', 'walking'], ['corre', 'correr', 'run', 'running', 'jog', 'sprint'], ['quieto', 'reposo', 'idle', 'stand', 'standing', 'respirar', 'esperar'],
  ['saluda', 'saludar', 'wave', 'waving', 'hello', 'greeting'], ['festeja', 'celebrar', 'celebra', 'festejar', 'cheer', 'cheering', 'victory', 'celebrate'], ['habla', 'hablar', 'talk', 'talking'],
  ['salta', 'saltar', 'jump', 'jumping'], ['baila', 'bailar', 'dance', 'dancing'], ['llora', 'llorar', 'cry', 'crying', 'sad'], ['duerme', 'dormir', 'sleep', 'sleeping'],
  ['sienta', 'sentarse', 'sentar', 'sit', 'sitting'], ['levanta', 'levantarse', 'levantar', 'standup'], ['enoja', 'enojarse', 'enojar', 'angry', 'anger'], ['asusta', 'asustarse', 'asustar', 'scared', 'surprised'],
  ['piensa', 'pensar', 'think', 'thinking'], ['senala', 'senalar', 'point', 'pointing'],
]
/** La animación de un personaje propio que hace lo que se pide («saluda» encuentra «saludar» y «Wave»); null si no tiene. */
export function clipDe(clips, accion) {
  const ids = Object.keys(clips || {}), q = normal(accion).replace(/ /g, '-')
  if (!q) return null
  if (ids.includes(q)) return q
  const grupo = IGUALES.find((g) => g.includes(q)) || [q]
  const trozos = (id) => id.split('-')
  return ids.find((id) => grupo.includes(id)) ?? ids.find((id) => trozos(id).some((w) => grupo.includes(w))) ?? null
}
/** Con los que se mueve de un lugar a otro: no son una animación suelta. */
const PASOS = ['va', 'camina', 'corre']

/** Para comparar palabras: sin tildes, sin signos y en minúsculas. */
export const normal = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim()

/** Las palabras de la voz desde cualquiera de los json que hacen Recorte y Whisper: [{ texto, inicio, fin }]. */
export function leerPalabras(json) {
  if (!json) return []
  const lista = []
  const una = (w) => {
    const texto = w.texto ?? w.text ?? w.word ?? w.palabra ?? w.p
    const inicio = Number(w.inicio ?? w.start ?? w.desde)
    const fin = Number(w.fin ?? w.end ?? w.hasta ?? inicio + 0.2)
    if (texto != null && Number.isFinite(inicio)) lista.push({ texto: String(texto).trim(), inicio, fin: Number.isFinite(fin) ? fin : inicio + 0.2 })
  }
  if (Array.isArray(json)) json.forEach((w) => (Array.isArray(w.words) ? w.words.forEach(una) : una(w)))
  else if (Array.isArray(json.palabras)) json.palabras.forEach(una)
  else if (Array.isArray(json.words)) json.words.forEach(una)
  else if (Array.isArray(json.segments)) json.segments.forEach((s) => (s.words || []).forEach(una))
  return lista.filter((w) => normal(w.texto)).sort((a, b) => a.inicio - b.inicio)
}

/** El nombre más parecido de una lista (para «¿quisiste decir…?»). */
export function parecida(palabra, lista) {
  const a = normal(palabra)
  let mejor = null, dmin = Infinity
  for (const b of lista) {
    const d = distancia(a, normal(b))
    if (d < dmin) { dmin = d; mejor = b }
  }
  return dmin <= Math.max(2, a.length / 2) ? mejor : null
}
function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}

/**
 * Busca una palabra (o dos o tres seguidas) en la voz a partir de la palabra `desde`. `vez` = cuál de las apariciones
 * (1 = la primera desde ahí). Devuelve el índice de su primera palabra o -1.
 */
export function buscarPalabra(palabras, frase, desde = 0, vez = 1) {
  const buscadas = normal(frase).split(' ').filter(Boolean)
  if (!buscadas.length) return -1
  let vistas = 0
  for (let i = Math.max(0, desde); i <= palabras.length - buscadas.length; i++) {
    if (buscadas.every((b, k) => normal(palabras[i + k].texto) === b)) {
      vistas++
      if (vistas >= vez) return i
    }
  }
  return -1
}

/** Las acciones de un momento como lista: `hace` puede ser una acción o varias. */
export const accionesDe = (m) => (m.hace == null ? [] : Array.isArray(m.hace) ? m.hace : [m.hace])

/**
 * La línea de tiempo: el segundo en que empieza y termina cada momento, todas las acciones con su t0 y t1, la
 * duración del video y los errores de tiempo (palabra que no está, momentos desordenados). No necesita el estilo.
 */
export function resolver(datos, palabras = []) {
  const errores = [], avisos = []
  const momentos = []
  const crudos = Array.isArray(datos?.momentos) ? datos.momentos : []
  const vozDesde = Number(datos?.voz?.desde ?? 0) || 0
  let cursor = 0, tPrevio = 0
  crudos.forEach((m, i) => {
    const n = i + 1
    let t0 = null
    if (typeof m.t === 'number') t0 = m.t
    else if (m.palabra != null) {
      if (!palabras.length) errores.push(`momento ${n}: ancla «${m.palabra}» a la voz, pero no hay palabras (pon "voz": { "archivo", "palabras" } o usa "t" en segundos)`)
      else {
        const j = buscarPalabra(palabras, m.palabra, cursor, Number(m.vez) || 1)
        if (j < 0) {
          const desdeAqui = palabras.slice(cursor).map((w) => w.texto)
          const sug = parecida(String(m.palabra).split(/\s+/)[0], desdeAqui)
          const antes = buscarPalabra(palabras, m.palabra, 0, 1)
          errores.push(`momento ${n}: «${m.palabra}» no se dice después del momento anterior${antes >= 0 ? ` (se dice antes, en el segundo ${(palabras[antes].inicio + vozDesde).toFixed(2)}: revisa el orden o usa "vez")` : sug ? ` (¿«${sug}»?)` : ''}`)
        } else {
          t0 = palabras[j].inicio + vozDesde - (Number(m.antes) || 0.12)
          cursor = j + normal(m.palabra).split(" ").filter(Boolean).length
        }
      }
    } else errores.push(`momento ${n}: le falta cuándo ("palabra" de la voz o "t" en segundos)`)
    if (t0 != null) {
      t0 = Math.max(0, t0)
      if (t0 < tPrevio - 0.01) errores.push(`momento ${n}: empieza en ${t0.toFixed(2)} s, antes que el anterior (${tPrevio.toFixed(2)} s); los momentos van en orden`)
      tPrevio = Math.max(tPrevio, t0)
    }
    momentos.push({ n, datos: m, t0: t0 ?? tPrevio })
  })

  // duración: la que diga, o el final de la voz + 1 s, o el último momento + lo que duren sus acciones + 1,5 s
  const finVoz = palabras.length ? palabras[palabras.length - 1].fin + vozDesde : 0
  let duracion = Number(datos?.duracion) || 0
  momentos.forEach((m, i) => { m.t1 = i + 1 < momentos.length ? momentos[i + 1].t0 : null })

  const acciones = []
  // los personajes propios: { id del objeto: sus animaciones } (las pone hacer.mjs en __personajes, por modelo)
  const propios = new Map((Array.isArray(datos?.objetos) ? datos.objetos : []).filter((o) => o?.modelo && datos.__personajes?.[o.modelo]).map((o) => [o.id, datos.__personajes[o.modelo].acciones || {}]))
  for (const m of momentos) {
    accionesDe(m.datos).forEach((a, k) => {
      if (!a || typeof a !== 'object') return errores.push(`momento ${m.n}: cada acción de "hace" es un objeto { "quien", "accion", … }`)
      const t0 = m.t0 + (Number(a.despues) || 0)
      const clips = propios.get(a.quien)
      const clip = clips && !PASOS.includes(a.accion) ? clipDe(clips, a.accion) : null
      const base = DURA[a.accion]
      let dura = a.dura != null ? Number(a.dura) : base === undefined ? 0.6 : base
      // una animación suya dura lo que dura: se repite si está hecha para repetirse; si no, se queda en su última pose
      if (clip && a.dura == null) dura = clips[clip].duracion * (a.veces != null ? Math.max(1, Number(a.veces) || 1) : 1)
      if (clip) a = { ...a, clip, sigue: a.dura == null && a.veces == null }
      acciones.push({ ...a, momento: m.n, orden: k, t0, t1: dura == null ? null : t0 + Math.max(0.05, dura) })
    })
  }
  // la que sigue hasta que el personaje haga otra cosa: su final es el principio de lo próximo que haga
  const finAcciones = Math.max(0, ...acciones.map((a) => a.t1 ?? a.t0))
  const ultimo = momentos.length ? momentos[momentos.length - 1].t0 : 0
  if (!duracion) duracion = Math.max(finVoz ? finVoz + 1 : 0, finAcciones + 1.2, ultimo + 2, 3)
  momentos.forEach((m) => { if (m.t1 == null) m.t1 = duracion })
  for (const a of acciones) if (a.t1 == null) a.t1 = duracion
  for (const a of acciones) {
    if (!a.sigue) continue
    const sig = acciones.filter((b) => b !== a && b.quien === a.quien && (b.clip || b.accion === 'quieto' || PASOS.includes(b.accion)) && b.t0 > a.t0).map((b) => b.t0)
    a.t1 = Math.min(duracion, ...sig)
  }
  if (finVoz && duracion < finVoz) avisos.push(`la duración (${duracion} s) corta la voz, que termina en ${finVoz.toFixed(2)} s`)
  momentos.forEach((m) => { if (m.t0 > duracion) errores.push(`momento ${m.n}: empieza en ${m.t0.toFixed(2)} s, después del final (${duracion} s)`) })
  return { momentos, acciones, duracion: Math.round(duracion * 100) / 100, errores, avisos }
}

/** Los textos en pantalla con su t0 y t1 (se van cuando entra el siguiente, salvo "queda": true). */
export function textosDe(linea) {
  const lista = linea.momentos.filter((m) => m.datos.texto).map((m) => {
    const tx = typeof m.datos.texto === 'string' ? { dice: m.datos.texto } : m.datos.texto
    return { ...tx, momento: m.n, t0: m.t0 + (Number(tx.despues) || 0.1), t1: linea.duracion }
  })
  lista.forEach((x, i) => {
    if (x.queda) return
    const sig = lista[i + 1]
    // se va del todo antes de que entre el siguiente (así nunca se pisan dos palabras)
    if (sig) x.t1 = Math.max(x.t0 + 0.3, sig.t0 - 0.34)
    if (x.dura) x.t1 = Math.min(x.t1, x.t0 + Number(x.dura))
  })
  return lista
}

/**
 * Los sonidos que salen solos de lo que pasa (cada estilo dice cuál suena con qué en su director.json): una lista de
 * [nombre, t, opciones] para `M.toca`.
 */
export function sonidosDe(datos, linea, tabla = {}) {
  const S = []
  // cada sonido es [nombre, cuándo, volumen]: cuándo en segundos desde que empieza, o "fin" (cuando termina la acción)
  const sonido = (clave, t, op = {}, dura = 0) => {
    const s = tabla[clave]
    if (!s) return
    for (const [nombre, dt = 0, vol = 0.6] of Array.isArray(s[0]) ? s : [s]) S.push([nombre, t + (dt === 'fin' ? dura : Number(dt) || 0), { vol, ...op }])
  }
  let pan = -0.3
  for (const a of linea.acciones) {
    pan = -pan
    const dura = a.t1 - a.t0
    if (a.accion === 'aparece' && a.como === 'arma') for (let k = 0; k < 5; k++) sonido('aparece-pop', a.t0 + (dura * k) / 5, { pan: pan * 0.4 + (k % 2 ? 0.15 : -0.15), f: 420 + k * 70 })
    else if (a.accion === 'aparece') sonido(`aparece-${a.como || 'pop'}`, a.t0, { pan: pan * 0.5 }, dura)
    else if (a.accion === 'ataca') sonido('ataca', a.t0, { pan: pan * 0.3 }, dura)
    else if (a.accion === 'sale') sonido(`sale-${a.como || 'encoge'}`, a.t0, { pan: pan * 0.5 }, dura)
    else if (a.accion === 'va' || a.accion === 'nada') sonido(a.arco ? 'va-arco' : 'va', a.t0, { pan: pan * 0.4 }, dura)
    else if (a.accion === 'salta') {
      const veces = Math.max(1, Number(a.veces) || 1)
      for (let k = 0; k < veces; k++) sonido('salta', a.t0 + ((a.t1 - a.t0) / veces) * (k + 1) - 0.02)
    } else if (a.accion === 'gira') sonido('gira', a.t0)
    else if (a.accion === 'color') sonido('color', a.t0)
    else if (a.accion === 'festeja') sonido('festeja', a.t0)
  }
  textosDe(linea).forEach((x, i) => sonido('texto', x.t0, { pan: -0.2 + (i % 3) * 0.2 }))
  return S.filter(([, t]) => t >= 0 && t < linea.duracion).sort((a, b) => a[1] - b[1])
}
