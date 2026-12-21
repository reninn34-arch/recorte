// El revisor de escena.json: en un segundo y sin dibujar nada, dice TODO lo que falla de una vez (cada error suelto le
// cuesta al agente una vuelta). Lo usa hacer.mjs antes de armar la escena; también se puede correr solo:
//   node motor3d/director/revisar.mjs escena.json
import { VOCAB, accionesDe, clipDe, normal, parecida, resolver, textosDe } from './linea.js'

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
const ID = /^[a-z0-9][a-z0-9_-]{0,40}$/i
const esNum = (x) => typeof x === 'number' && Number.isFinite(x)
const lista = (x) => (x == null ? [] : Array.isArray(x) ? x : [x])
const comillas = (x) => `«${x}»`

/**
 * ctx: { palabras, conf (director.json del estilo), estiloEncontrado, modelos (ids que hay), existe(ruta) }.
 * Devuelve { errores, avisos, linea }.
 */
export function revisar(datos, ctx = {}) {
  const E = [], A = []
  const sug = (x, opciones) => { const p = parecida(String(x), opciones); return p ? ` (¿${comillas(p)}?)` : ` (puede ser: ${opciones.join(', ')})` }
  const enLista = (donde, valor, opciones) => { if (valor != null && !opciones.includes(valor)) E.push(`${donde}: ${comillas(valor)} no existe${sug(valor, opciones)}`) }
  const color = (donde, c) => { if (c != null && !HEX.test(String(c))) E.push(`${donde}: el color ${comillas(c)} va en hexadecimal, como "#e7ad3f"`) }

  if (!datos || typeof datos !== 'object') return { errores: ['escena.json no es un objeto JSON'], avisos: [], linea: null }
  if (!datos.estilo) E.push('falta "estilo" (por ejemplo "plastilina")')
  else if (ctx.estiloEncontrado === false) E.push(`el estilo ${comillas(datos.estilo)} no tiene director (le falta kit.js y director.json en su carpeta)`)
  enLista('"formato"', datos.formato, VOCAB.formatos)

  // la dirección general
  const d = datos.direccion || {}
  if (typeof d !== 'object') E.push('"direccion" es un objeto')
  else {
    color('direccion.fondo', d.fondo)
    revisarLuz('direccion.luz', d.luz)
    if (d.lente != null && (!esNum(d.lente) || d.lente < 14 || d.lente > 200)) E.push('direccion.lente: en milímetros, entre 14 (muy abierto) y 200 (tele); 35-50 es lo normal')
    if (d.desenfoque != null && (!esNum(d.desenfoque) || d.desenfoque < 0 || d.desenfoque > 1)) E.push('direccion.desenfoque: de 0 (todo nítido) a 1 (miniatura)')
    enLista('direccion.ritmo', d.ritmo, ['stopmotion', 'fluido'])
    if (d.acabado) for (const k of Object.keys(d.acabado)) enLista('direccion.acabado', k, ['grano', 'vineta', 'saturacion', 'contraste', 'exposicion', 'brillo', 'levantar', 'tono'])
  }
  function revisarLuz(donde, l) {
    if (l == null) return
    if (typeof l === 'string') return enLista(donde, l, VOCAB.luces)
    if (typeof l !== 'object') return E.push(`${donde}: un nombre (${VOCAB.luces.join(', ')}) o un objeto { "tipo", "desde", "color", "fuerza", "dureza", "relleno" }`)
    enLista(`${donde}.tipo`, l.tipo, VOCAB.luces)
    if (l.desde != null && !Array.isArray(l.desde)) enLista(`${donde}.desde`, l.desde, VOCAB.desdeLuz)
    color(`${donde}.color`, l.color)
    for (const k of ['fuerza', 'dureza', 'relleno', 'alto']) if (l[k] != null) { if (!esNum(l[k]) || l[k] < 0) E.push(`${donde}.${k}: un número (lo normal, de 0 a 1; la fuerza, hasta 3)`); else if (l[k] > 3) A.push(`${donde}.${k}: ${l[k]} es mucha luz; mira que no se queme`) }
  }

  const ambiente = datos.ambiente ?? d?.ambiente
  if (ambiente != null && ctx.ambientes && !ctx.ambientes[ambiente]) E.push(`"ambiente": ${comillas(ambiente)} no existe${sug(ambiente, Object.keys(ctx.ambientes))}`)

  // los objetos
  const objetos = new Map()
  const defs = lista(datos.objetos)
  if (!defs.length) E.push('no hay "objetos": di qué cosas salen en el video')
  defs.forEach((o, i) => {
    const donde = `objeto ${i + 1}${o?.id ? ` (${o.id})` : ''}`
    if (!o || typeof o !== 'object') return E.push(`${donde}: es un objeto { "id", "partes" | "modelo" | "personaje" }`)
    if (!o.id || !ID.test(String(o.id))) return E.push(`${donde}: le falta "id" (minúsculas, sin espacios: "megalodon", "ballena-1")`)
    if (objetos.has(o.id)) E.push(`${donde}: el id ${comillas(o.id)} se repite`)
    objetos.set(o.id, o)
    const tipos = ['personaje', 'modelo', 'libre', 'partes', 'hecho'].filter((k) => o[k] != null)
    if (o.hecho != null && ctx.hechos) {
      const H = ctx.hechos[o.hecho]
      if (!H) E.push(`${donde}: no hay un objeto hecho ${comillas(o.hecho)}${sug(o.hecho, Object.keys(ctx.hechos))}`)
      else for (const k of Object.keys(o.colores || {})) { if (!(k in (H.colores || {}))) E.push(`${donde}.colores: ${comillas(o.hecho)} no tiene ${comillas(k)}${sug(k, Object.keys(H.colores || {}))}`); color(`${donde}.colores.${k}`, o.colores[k]) }
    }
    if (tipos.length > 1) E.push(`${donde}: es ${tipos.join(' y ')} a la vez; elige uno`)
    if (o.modelo != null && ctx.modelos && !ctx.modelos.includes(o.modelo)) E.push(`${donde}: el modelo ${comillas(o.modelo)} no está en modelos-3d/${ctx.modelos.length ? sug(o.modelo, ctx.modelos) : ' (no hay modelos: hazlo con "partes")'}`)
    if (o.libre != null && ctx.existe && !ctx.existe(o.libre)) E.push(`${donde}: no encuentro la pieza libre ${comillas(o.libre)}`)
    if (o.personaje != null) {
      const p = o.personaje === true ? {} : o.personaje
      enLista(`${donde}.personaje.cara`, p.cara, VOCAB.caras)
      for (const [k, c] of Object.entries(p.colores || {})) color(`${donde}.personaje.colores.${k}`, c)
    }
    if (!tipos.length && o.forma == null) A.push(`${donde}: no dice cómo es ("partes", "modelo" o "personaje"): sale una bola`)
    if (o.forma != null) enLista(`${donde}.forma`, o.forma, VOCAB.formas)
    color(`${donde}.color`, o.color)
    lista(o.partes).forEach((p, k) => {
      const dp = `${donde}, parte ${k + 1}`
      if (!p || typeof p !== 'object') return E.push(`${dp}: es un objeto { "forma", … }`)
      enLista(`${dp}.forma`, p.forma ?? 'esfera', VOCAB.formas)
      if (p.forma === 'cuerpo' && typeof p.perfil === 'string') enLista(`${dp}.perfil`, p.perfil, VOCAB.perfiles)
      color(`${dp}.color`, p.color)
      for (const k2 of ['radio', 'alto', 'largo', 'grosor', 'ancho']) {
        const v = p[k2]
        if (v == null) continue
        for (const n of lista(v)) if (!esNum(n) || n <= 0) E.push(`${dp}.${k2}: un número mayor que 0 (en unidades: 1 = el alto de una maceta)`)
      }
      if (p.forma === 'tubo' && lista(p.puntos).length < 2) E.push(`${dp}: un tubo necesita "puntos" (al menos dos [x, y, z])`)
      for (const k2 of ['en', 'giro']) if (p[k2] != null && !(Array.isArray(p[k2]) && p[k2].length === 3 && p[k2].every(esNum))) E.push(`${dp}.${k2}: [x, y, z]`)
    })
    if (o.tam != null && (!esNum(o.tam) || o.tam <= 0)) E.push(`${donde}.tam: un número mayor que 0 (1 = como viene)`)
  })
  defs.forEach((o, i) => {
    if (!o || !o.id) return
    const donde = `objeto ${i + 1} (${o.id})`
    const en = o.en
    if (en == null) return
    if (typeof en === 'string') enLista(`${donde}.en`, en, VOCAB.lugares)
    else if (Array.isArray(en)) { if (en.length !== 3 || !en.every(esNum)) E.push(`${donde}.en: [x, y, z] o un lugar (${VOCAB.lugares.join(', ')})`) }
    else if (typeof en === 'object') {
      const ref = en.sobre ?? en.junto
      if (ref == null) E.push(`${donde}.en: { "sobre": id } o { "junto": id, "lado": "izquierda" }`)
      else if (!objetos.has(ref)) E.push(`${donde}.en: ${comillas(ref)} no es un objeto${sug(ref, [...objetos.keys()])}`)
      else if (ref === o.id) E.push(`${donde}.en: no puede estar sobre sí mismo`)
      if (en.lado != null) enLista(`${donde}.en.lado`, en.lado, ['izquierda', 'derecha', 'delante', 'detras'])
    }
  })

  // los momentos
  const momentos = lista(datos.momentos)
  if (!momentos.length) E.push('no hay "momentos": di qué pasa en el video, en orden')
  const ids = [...objetos.keys()]
  const usados = new Set()
  momentos.forEach((m, i) => {
    const dm = `momento ${i + 1}`
    if (!m || typeof m !== 'object') return E.push(`${dm}: es un objeto { "palabra" o "t", "hace", "texto", "camara" }`)
    if (m.palabra != null && normal(m.palabra).split(' ').length > 3) A.push(`${dm}: ancla a una, dos o tres palabras seguidas, no a una frase (${comillas(m.palabra)})`)
    if (m.t != null && (!esNum(m.t) || m.t < 0)) E.push(`${dm}.t: segundos desde el principio`)
    if (m.hace == null && m.texto == null && m.camara == null && m.luz == null && m.fondo == null) A.push(`${dm}: no pasa nada (sin "hace", "texto", "camara", "luz" ni "fondo")`)
    accionesDe(m).forEach((a, k) => {
      const da = `${dm}, acción ${k + 1}`
      if (!a || typeof a !== 'object') return
      if (!objetos.has(a.quien)) return E.push(`${da}: "quien" ${comillas(a.quien)} no es un objeto${ids.length ? sug(a.quien, ids) : ''}`)
      usados.add(a.quien)
      const o = objetos.get(a.quien), esP = o.personaje != null, propio = o.modelo != null ? ctx.personajes?.[o.modelo] : null
      const validas = propio ? [...new Set([...VOCAB.accionesPropio, ...Object.keys(propio.acciones)])] : esP ? VOCAB.accionesPersonaje : VOCAB.acciones
      if (!validas.includes(a.accion) && !(propio && clipDe(propio.acciones, a.accion))) return E.push(`${da}: ${a.quien} no sabe ${comillas(a.accion)}${sug(a.accion, validas)}${propio ? `. Sus animaciones: ${Object.keys(propio.acciones).join(', ') || 'ninguna'}` : ''}`)
      if (a.accion === 'aparece') { enLista(`${da}.como`, a.como, VOCAB.comoAparece); enLista(`${da}.desde`, a.desde, VOCAB.lados) }
      if (a.accion === 'sale') { enLista(`${da}.como`, a.como, VOCAB.comoSale); enLista(`${da}.hacia`, a.hacia, VOCAB.lados) }
      const destino = (q, campo) => {
        if (q == null) return false
        if (Array.isArray(q)) { if (q.length !== 3 || !q.every(esNum)) E.push(`${da}.${campo}: [x, y, z], un lugar o un objeto`); return true }
        if (!objetos.has(q) && !VOCAB.lugares.includes(q)) E.push(`${da}.${campo}: ${comillas(q)} no es un objeto ni un lugar${sug(q, [...ids, ...VOCAB.lugares])}`)
        return true
      }
      if (a.accion === 'ataca') { if (a.a == null) E.push(`${da}: "ataca" necesita "a" (a quién)`); else destino(a.a, 'a') }
      if (a.veces != null && (!esNum(a.veces) || a.veces < 1)) E.push(`${da}.veces: cuántas veces (1 o más)`)
      if (propio && ['camina', 'corre', 'va'].includes(a.accion) && !clipDe(propio.acciones, a.accion === 'corre' ? 'corre' : 'camina')) A.push(`${da}: ${a.quien} no tiene animación de ${a.accion === 'corre' ? 'correr' : 'caminar'}: se desliza sin mover las piernas`)
      if (a.accion === 'va' || a.accion === 'camina' || a.accion === 'corre' || a.accion === 'nada') {
        const hay = destino(a.a ?? a.hasta, 'a') || (Array.isArray(a.camino) && a.camino.length > 0)
        if (Array.isArray(a.camino)) a.camino.forEach((q, j) => destino(q, `camino[${j}]`))
        if (!hay) E.push(`${da}: "${a.accion}" necesita "a" (un objeto, un lugar o [x, y, z]) o "camino"`)
      }
      if (['senala', 'mira'].includes(a.accion) && a.a == null && a.hacia == null) E.push(`${da}: "${a.accion}" necesita "a" (a qué objeto o lugar)`)
      if (['senala', 'mira'].includes(a.accion)) destino(a.a ?? a.hacia, 'a')
      if (a.accion === 'color') { if (!a.a && !a.color) E.push(`${da}: "color" necesita "a": "#hex"`); color(`${da}.a`, a.a ?? a.color) }
      if (a.accion === 'cara') enLista(`${da}.como`, a.como, VOCAB.caras)
      if (a.dura != null && (!esNum(a.dura) || a.dura <= 0)) E.push(`${da}.dura: segundos (mayor que 0)`)
      if (a.despues != null && (!esNum(a.despues) || a.despues < 0)) E.push(`${da}.despues: segundos después de que empieza el momento`)
    })
    if (m.texto != null) {
      const tx = typeof m.texto === 'string' ? { dice: m.texto } : m.texto
      const dice = String(tx.dice ?? '').trim()
      if (!dice) E.push(`${dm}.texto: le falta "dice"`)
      else if (dice.split(/\s+/).length > 3 || dice.length > 18) A.push(`${dm}.texto: ${comillas(dice)} es largo para el celular; suelen bastar una a tres palabras clave (la frase ya la dice la voz)`)
      enLista(`${dm}.texto.donde`, tx.donde, VOCAB.dondeTexto)
      color(`${dm}.texto.color`, tx.color)
    }
    if (m.camara != null) {
      const c = m.camara
      for (const id of lista(c.mira)) if (!objetos.has(id)) E.push(`${dm}.camara.mira: ${comillas(id)} no es un objeto${sug(id, ids)}`)
      enLista(`${dm}.camara.plano`, c.plano, VOCAB.planos)
      if (!Array.isArray(c.angulo)) enLista(`${dm}.camara.angulo`, c.angulo, VOCAB.angulos)
      enLista(`${dm}.camara.mov`, c.mov ?? c.movimiento, VOCAB.movimientos)
    }
    revisarLuz(`${dm}.luz`, m.luz)
    color(`${dm}.fondo`, m.fondo)
  })

  // el director de arte: lo que hace que se vea bien hecho y no como un juguete suelto
  if (ambiente == null && ctx.ambientes) A.push(`sin "ambiente": el set es una cartulina de un color. Si la historia pasa en un lugar, ponle uno (${Object.keys(ctx.ambientes).join(', ')}) para que se sienta dónde están`)
  const hechos = Object.entries(ctx.hechos || {})
  for (const o of defs) {
    if (!o?.id || o.hecho || o.modelo || o.personaje || o.libre) continue
    const id = normal(o.id).replace(/ /g, '')
    const igual = hechos.find(([k, H]) => [k, ...(H.etiquetas || [])].some((e) => { const n = normal(e).replace(/ /g, ''); return n.length > 2 && (id.includes(n) || n.includes(id)) }))
    if (igual) A.push(`${o.id}: ya hay uno bien hecho, "hecho": "${igual[0]}" (${igual[1].descripcion}). Úsalo y cámbiale los colores con "colores" si hace falta`)
    else {
      const partes = lista(o.partes)
      if (partes.length && partes.length <= 3 && partes.every((p) => ['esfera', 'capsula'].includes(p?.forma ?? 'esfera')))
        A.push(`${o.id}: con ${partes.length} forma${partes.length > 1 ? 's' : ''} simple${partes.length > 1 ? 's' : ''} se verá como un juguete sin forma. Arma su silueta: "cuerpo" con su perfil, "aleta" para alas, orejas y aletas, y los detalles que lo hacen reconocible (ojos, boca, patas)`)
    }
  }

  // los tiempos
  const linea = resolver(datos, ctx.palabras || [])
  E.push(...linea.errores)
  A.push(...linea.avisos)
  if (!E.length) {
    for (const o of defs) if (o?.id && !usados.has(o.id) && !momentos.some((m) => lista(m?.camara?.mira).includes(o.id))) A.push(`${o.id}: está todo el video sin hacer nada (si es parte del decorado, está bien)`)
    if (linea.momentos[0]?.t0 > 1.5) A.push(`los primeros ${linea.momentos[0].t0.toFixed(1)} s no pasa nada: el gancho va en el primer segundo`)
    linea.momentos.forEach((m, i) => { if (m.t1 - m.t0 > 4.5 && i < linea.momentos.length - 1) A.push(`momento ${m.n}: dura ${(m.t1 - m.t0).toFixed(1)} s sin que pase nada nuevo; parte la idea en dos momentos`) })
    const textos = textosDe(linea)
    if (textos.length > linea.momentos.length * 0.8 && textos.length > 4) A.push('casi todos los momentos llevan texto: guárdalo para las palabras clave')
  }
  return { errores: [...new Set(E)], avisos: [...new Set(A)], linea }
}

// ---- solo: node revisar.mjs escena.json
if (/revisar\.mjs$/.test(process.argv[1] || '')) {
  const { prepararContexto } = await import('./hacer.mjs')
  const ruta = process.argv[2]
  if (!ruta) { console.log('uso: node motor3d/director/revisar.mjs escena.json'); process.exit(1) }
  const { datos, ctx } = prepararContexto(ruta)
  const r = revisar(datos, ctx)
  imprimir(r)
  process.exit(r.errores.length ? 1 : 0)
}

export function imprimir(r) {
  if (r.errores.length) { console.log(`✗ ${r.errores.length} cosa${r.errores.length > 1 ? 's' : ''} que arreglar en escena.json:`); r.errores.forEach((e, i) => console.log(`  ${i + 1}. ${e}`)) }
  if (r.avisos.length) { console.log('Avisos (no frenan):'); r.avisos.forEach((e) => console.log(`  - ${e}`)) }
  if (!r.errores.length) console.log(`✓ escena.json bien: ${r.linea.momentos.length} momentos, ${r.linea.duracion} s`)
}
