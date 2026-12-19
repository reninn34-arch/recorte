// Los gráficos editables (tarjetas, rótulos con caja, botones): el modelo, su HTML y las operaciones del agente.
// El dibujo con Chromium se prueba en la app (scripts/vista-capas-textos.mjs).
// node scripts/prueba-graficos.mjs
import assert from 'node:assert/strict'
import { TARJETAS } from '../src/shared/tarjetas.ts'
import { faseDespliegue } from '../src/shared/despliegue.ts'
import { textosVisibles } from '../src/shared/grafico.ts'
import { arrastreEnCapa, cajasDeCapas, capaEnPunto, capaEnRuta, conCapaCambiada, conCapaLlevada, tamanoDibujo, capasDeGrupo, capasPlanas, conMargen, zonasCristal, elementosDeGrafico, parteDeGrafico, partesDeGrafico, esDibujoGrafico, graficoCambiado, htmlDeGrafico, margenCapas, margenSombra, normalizarGrafico, PLANTILLAS_GRAFICO, plantillaConMarca, prepararGraficos, resumenGrafico, textosOcultos, hayCapaVisible } from '../src/shared/grafico.ts'
import { aplicarOperaciones, describirTimelineParaAgente, validarOperaciones } from '../src/shared/chat.ts'
import { MAX_IMAGEN, soloTramo, estadoCapa, normalizarTimeline } from '../src/shared/timeline.ts'
import { buscarEstiloGrafico, estilosParaPrompt, graficoDeEstilo, letrasDeGrafico, limpiarEstiloGrafico, movimientoDeCapa, textosDeEstilo } from '../src/shared/estilografico.ts'

let bien = 0
const caso = (nombre, fn) => {
  fn()
  bien++
  console.log(`bien  ${nombre}`)
}

caso('un gráfico vacío no vale', () => {
  assert.equal(normalizarGrafico(null), null)
  assert.equal(normalizarGrafico({ elementos: [] }), null)
  assert.equal(normalizarGrafico({ elementos: [{ tipo: 'texto', texto: '   ' }] }), null)
})

caso('normalizar limpia y pone lo de siempre', () => {
  const g = normalizarGrafico({ elementos: [{ tipo: 'texto', texto: 'Hola', tamano: 9999, peso: 650, color: 'rojo' }], fondo: { color: '#ABCDEF', radio: -5 }, sombra: 3, alinear: 'raro' })
  assert.equal(g.elementos[0].tamano, 600)
  assert.equal(g.elementos[0].peso, 700)
  assert.equal(g.elementos[0].color, '#e63946')
  assert.equal(g.fondo.color, '#abcdef')
  assert.equal(g.fondo.radio, 0)
  assert.equal(g.sombra, 1)
  assert.equal(g.alinear, 'centro')
  assert.equal(g.disposicion, 'columna')
  // Lo neutro no se guarda.
  const h = normalizarGrafico({ elementos: [{ tipo: 'texto', texto: 'x' }], fondo: { color: '#000000', radio: 4, opacidad: 1, borde: 0 } })
  assert.equal('opacidad' in h.fondo, false)
  assert.equal('borde' in h.fondo, false)
  // Idempotente.
  assert.deepEqual(normalizarGrafico(g), g)
})

caso('las plantillas llevan los colores de la marca', () => {
  for (const p of PLANTILLAS_GRAFICO) {
    const g = plantillaConMarca(p.grafico, { primary: '#112233', secondary: '#445566' })
    assert.ok(g, p.id)
    assert.ok(!JSON.stringify(g).includes('marca'), `${p.id} quedó con «marca»`)
  }
  const tarjeta = plantillaConMarca(PLANTILLAS_GRAFICO[0].grafico, { primary: '#112233' })
  assert.equal(tarjeta.fondo.color, '#112233')
})

caso('el HTML escapa el texto y usa la escala', () => {
  const g = normalizarGrafico({ elementos: [{ tipo: 'texto', texto: '<b>"A&B"</b>', tamano: 50 }], margenX: 10, margenY: 10 })
  const html = htmlDeGrafico(g, { familia: () => 'Arial', fuentesCss: '', imagen: () => undefined }, 2)
  assert.ok(html.includes('&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;'))
  assert.ok(!html.includes('<b>"A'))
  assert.ok(html.includes('font-size:100px'))
  assert.ok(html.includes('padding:20px 20px'))
  // Una imagen que ya no está no rompe el gráfico.
  const conImagen = normalizarGrafico({ elementos: [{ tipo: 'imagen', medio: 'm-x', alto: 50 }, { tipo: 'texto', texto: 'ok' }] })
  assert.ok(!htmlDeGrafico(conImagen, { familia: () => undefined, fuentesCss: '', imagen: () => undefined }).includes('<img'))
})

caso('la sombra deja margen para no cortarse', () => {
  const sin = normalizarGrafico({ elementos: [{ tipo: 'texto', texto: 'x' }] })
  assert.equal(margenSombra(sin), 0)
  const con = normalizarGrafico({ elementos: [{ tipo: 'texto', texto: 'x' }], sombra: 1 })
  // Lo que baja (13) más tres veces el difuminado (26): 91.
  assert.ok(margenSombra(con) >= 13 + 26 * 2)
})

caso('cambiar un gráfico: textos en orden, fondo mezclado, null quita', () => {
  const g = plantillaConMarca(PLANTILLAS_GRAFICO[1].grafico, { primary: '#112233' })
  const c = graficoCambiado(g, { fondo: { color: '#000000' }, acento: null }, ['Ana Pérez', 'Gerente'])
  assert.equal(c.elementos[0].texto, 'Ana Pérez')
  assert.equal(c.elementos[1].texto, 'Gerente')
  assert.equal(c.fondo.color, '#000000')
  assert.equal(c.fondo.radio, g.fondo.radio)
  assert.equal(c.acento, undefined)
  // El original no se toca.
  assert.equal(g.elementos[0].texto, 'Nombre Apellido')
})

caso('esDibujoGrafico: los PNG de gráficos, no los demás', () => {
  assert.ok(esDibujoGrafico('C:\\p\\graficos\\grafico-0a1b2c3d4e5f.png'))
  assert.ok(esDibujoGrafico('/p/graficos/grafico-0a1b2c3d4e5f.png'))
  assert.ok(!esDibujoGrafico('C:\\p\\medios\\logo.png'))
})

// Las operaciones del agente, con el dibujo simulado.
const base = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 10 }], textos: [] }, 10, {})
const medios = { 'm-g1': MAX_IMAGEN, 'm-g2': MAX_IMAGEN }
const anchos = { 'm-g1': 600, 'm-g2': 900 }
let n = 0
const dibujar = async (g) => ({ medio: `m-g${++n}`, ancho: 600 / 1080, grafico: g })

caso('validar: anadir_grafico necesita un gráfico con algo', () => {
  const ops = validarOperaciones([
    { op: 'anadir_grafico', inicio: 1, grafico: { elementos: [] } },
    { op: 'anadir_grafico', inicio: 1, duracion: 2, y: 0.3, grafico: { elementos: [{ tipo: 'texto', texto: 'OFERTA' }] } },
    { op: 'cambiar_grafico', capa_n: 1 },
    { op: 'cambiar_grafico', capa_n: 1, textos: ['NUEVA'] }
  ])
  assert.deepEqual(ops.map((o) => o.op), ['anadir_grafico', 'cambiar_grafico'])
})

const ops1 = validarOperaciones([{ op: 'anadir_grafico', inicio: 1, duracion: 2, y: 0.3, salida: 'fundido', grafico: { fondo: { color: '#0a6cf0', radio: 20 }, elementos: [{ tipo: 'texto', texto: 'OFERTA' }] } }])
const fallos1 = await prepararGraficos(ops1, base, dibujar, (m) => anchos[m])
const r1 = aplicarOperaciones(base, ops1, { duracionFuente: 10, medios })
caso('aplicar anadir_grafico: una capa con su diseño, su sitio y su salida', () => {
  assert.deepEqual(fallos1, [])
  assert.deepEqual(r1.fallos, [])
  const c = r1.timeline.capas[0]
  assert.equal(c.fuente, 'm-g1')
  assert.equal(c.grafico.elementos[0].texto, 'OFERTA')
  assert.equal(c.inicio, 1)
  assert.equal(c.duracion, 2)
  assert.equal(c.y, 0.3)
  assert.equal(c.salida, 'fundido')
  assert.ok(Math.abs(c.ancho - 600 / 1080) < 0.01)
  assert.ok(describirTimelineParaAgente(r1.timeline, [], 10).includes('GRÁFICO EDITABLE'))
})

caso('el gráfico sobrevive a normalizar la timeline', () => {
  const otra = normalizarTimeline(JSON.parse(JSON.stringify(r1.timeline)), 10, medios)
  assert.deepEqual(otra.capas[0].grafico, r1.timeline.capas[0].grafico)
})

const ops2 = validarOperaciones([{ op: 'cambiar_grafico', capa_n: 1, textos: ['GRATIS HOY'] }])
const fallos2 = await prepararGraficos(ops2, r1.timeline, dibujar, (m) => anchos[m])
const r2 = aplicarOperaciones(r1.timeline, ops2, { duracionFuente: 10, medios })
caso('aplicar cambiar_grafico: texto nuevo, dibujo nuevo y su escala', () => {
  assert.deepEqual(fallos2, [])
  assert.deepEqual(r2.fallos, [])
  const antes = r1.timeline.capas[0]
  const c = r2.timeline.capas[0]
  assert.equal(c.grafico.elementos[0].texto, 'GRATIS HOY')
  assert.equal(c.fuente, 'm-g2')
  // El dibujo nuevo es 900/600 más ancho: la capa también.
  assert.ok(Math.abs(c.ancho - antes.ancho * 1.5) < 0.01, `${c.ancho} vs ${antes.ancho * 1.5}`)
  assert.equal(c.y, antes.y)
  assert.equal(c.salida, 'fundido')
})

caso('cambiar_grafico en una capa que no es gráfico avisa', () => {
  const r = aplicarOperaciones(base, validarOperaciones([{ op: 'cambiar_grafico', capa_n: 3, textos: ['x'] }]), { duracionFuente: 10, medios })
  assert.equal(r.fallos.length, 1)
})

// ===== Gráficos por capas =====
const CRISTAL = {
  lienzo: { ancho: 760, alto: 220 },
  capas: [
    { tipo: 'forma', forma: 'pildora', x: 380, y: 110, ancho: 720, alto: 180, cristal: { tinte: '#FF4FA3', opacidad: 0.4 }, brilloDentro: 0.5, sombra: 0.4 },
    { tipo: 'texto', texto: 'NAVIDEÑA', x: 380, y: 110, tamano: 110, peso: 900, color: '#ffffff', color2: '#ffb3d9', angulo: 180, brillo: 0.6, colorBrillo: '#ff7ac0', contorno: 2 },
    { tipo: 'grupo', x: 380, y: 200, giro: 4, capas: [{ tipo: 'texto', texto: 'feliz', x: 380, y: 200, tamano: 40 }, { tipo: 'imagen', medio: 'logo', x: 700, y: 30, alto: 60 }] }
  ]
}

caso('por capas: normaliza el lienzo, las capas y su aspecto', () => {
  const g = normalizarGrafico(CRISTAL)
  assert.deepEqual(g.elementos, [])
  assert.deepEqual(g.lienzo, { ancho: 760, alto: 220 })
  assert.equal(g.capas.length, 3)
  const [forma, texto, grupo] = g.capas
  assert.equal(forma.cristal.tinte, '#ff4fa3')
  assert.equal(forma.cristal.opacidad, 0.4)
  assert.equal(forma.relleno, undefined)
  assert.equal(forma.brilloDentro, 0.5)
  assert.equal(texto.color2, '#ffb3d9')
  assert.equal(texto.brillo, 0.6)
  assert.equal(texto.brilloDentro, undefined)
  assert.equal(grupo.capas.length, 2)
  // Normalizar dos veces da lo mismo (se guarda y se vuelve a leer).
  assert.deepEqual(normalizarGrafico(g), g)
})

caso('por capas: vacío o sin nada que se vea no vale, y el lienzo sale de sus capas', () => {
  assert.equal(normalizarGrafico({ capas: [] }), null)
  assert.equal(normalizarGrafico({ capas: [{ tipo: 'texto', texto: '  ' }, { tipo: 'forma', relleno: null }] }), null)
  const g = normalizarGrafico({ capas: [{ tipo: 'forma', x: 300, y: 100, ancho: 400, alto: 120 }] })
  assert.deepEqual(g.lienzo, { ancho: 500, alto: 160 })
  assert.equal(g.capas[0].relleno, '#ffffff')
})

caso('por capas: no pasa de 40 capas ni de tres grupos dentro de otros', () => {
  const muchas = normalizarGrafico({ lienzo: { ancho: 100, alto: 100 }, capas: Array.from({ length: 60 }, (_, i) => ({ tipo: 'texto', texto: `t${i}` })) })
  assert.equal(muchas.capas.length, 40)
  let hondo = { tipo: 'texto', texto: 'abajo' }
  for (let i = 0; i < 6; i++) hondo = { tipo: 'grupo', capas: [hondo] }
  assert.equal(normalizarGrafico({ lienzo: { ancho: 100, alto: 100 }, capas: [hondo, { tipo: 'texto', texto: 'arriba' }] }).capas.length, 1)
  // Un grupo cuenta para el máximo: 40 textos en un grupo dejan 39 (el grupo es la 40).
  const grupoLleno = normalizarGrafico({ lienzo: { ancho: 100, alto: 100 }, capas: [{ tipo: 'grupo', capas: Array.from({ length: 45 }, (_, i) => ({ tipo: 'texto', texto: `t${i}` })) }] })
  assert.equal(capasPlanas(grupoLleno.capas).length, 40)
  // Un grupo vacío devuelve su sitio.
  const conVacio = normalizarGrafico({ lienzo: { ancho: 100, alto: 100 }, capas: [{ tipo: 'grupo', capas: [{ tipo: 'texto', texto: ' ' }] }, ...Array.from({ length: 45 }, (_, i) => ({ tipo: 'texto', texto: `t${i}` }))] })
  assert.equal(conVacio.capas.length, 40)
})

caso('por capas: el margen cuenta el giro y cada capa dice hasta dónde llega', () => {
  const recto = normalizarGrafico({ lienzo: { ancho: 400, alto: 200 }, capas: [{ tipo: 'forma', x: 200, y: 100, ancho: 400, alto: 200 }] })
  assert.equal(margenCapas(recto.capas, recto.lienzo), 0)
  const girado = normalizarGrafico({ lienzo: { ancho: 400, alto: 200 }, capas: [{ tipo: 'forma', x: 200, y: 100, ancho: 400, alto: 200, giro: 90 }] })
  assert.equal(margenCapas(girado.capas, girado.lienzo), 100, 'girada 90°, sobresale 100 arriba y abajo')
  const conSombra = normalizarGrafico({ lienzo: { ancho: 400, alto: 200 }, capas: [{ tipo: 'grupo', sombra: 0.5, capas: [{ tipo: 'imagen', medio: 'logo', x: 200, y: 100, alto: 200 }] }] })
  const html = htmlDeGrafico(conSombra, { familia: () => undefined, fuentesCss: '', imagen: () => 'file:///logo.png' }, 2)
  assert.ok(/<img data-a="\d+(\.\d)?" /.test(html), 'la imagen dice cuánto llega la sombra de su grupo')
  assert.ok(!html.includes('data-a="0"'))
  // El contorno de un texto sale la mitad de su grosor fuera de la letra: el texto lo dice y el margen lo cuenta.
  const conContorno = normalizarGrafico({ lienzo: { ancho: 400, alto: 200 }, capas: [{ tipo: 'texto', texto: 'HOLA', x: 200, y: 100, tamano: 80, contorno: 12 }] })
  assert.ok(htmlDeGrafico(conContorno, { familia: () => undefined, fuentesCss: '', imagen: () => undefined }).includes('data-a="6"'))
  assert.ok(margenCapas(conContorno.capas, conContorno.lienzo) >= 6)
  // Desenfoque y sombra van encadenados: la sombra parte de la imagen ya difuminada, así que sus alcances se suman.
  const solo = (aspecto) => margenCapas(normalizarGrafico({ lienzo: { ancho: 400, alto: 400 }, capas: [{ tipo: 'forma', x: 200, y: 200, ancho: 400, alto: 400, ...aspecto }] }).capas, { ancho: 400, alto: 400 })
  const conDesenfoque = solo({ desenfoque: 100 })
  const conSombraX = solo({ sombra: 1, sombraX: 200 })
  assert.ok(solo({ desenfoque: 100, sombra: 1, sombraX: 200 }) >= Math.min(800, conDesenfoque + conSombraX), 'desenfoque y sombra juntos')
})

caso('por capas: sabe si queda algo que se ve (también lo que oculta un grupo)', () => {
  const forma = { tipo: 'forma', x: 10, y: 10, ancho: 10, alto: 10 }
  assert.equal(hayCapaVisible([forma]), true)
  assert.equal(hayCapaVisible([{ ...forma, oculta: true }]), false)
  assert.equal(hayCapaVisible([{ tipo: 'grupo', oculta: true, capas: [forma] }]), false)
  assert.equal(hayCapaVisible([{ tipo: 'grupo', capas: [{ ...forma, oculta: true }] }, forma]), true)
})

caso('por capas: el HTML pone cada capa en su sitio con su aspecto', () => {
  const g = normalizarGrafico(CRISTAL)
  const html = htmlDeGrafico(g, { familia: () => undefined, fuentesCss: '', imagen: (m) => (m === 'logo' ? 'file:///logo.png' : undefined) })
  assert.ok(html.includes('id="grafico"'))
  assert.ok(html.includes('width:760px;height:220px'))
  assert.ok(html.includes('NAVIDEÑA'))
  assert.ok(html.includes('background-clip:text'), 'el texto con degradado')
  assert.ok(html.includes('rgba(255,79,163,0.4)'), 'el tinte del cristal')
  assert.ok(html.includes('inset 0 0'), 'el brillo por dentro')
  assert.ok(html.includes('drop-shadow(0 0'), 'el brillo por fuera')
  assert.ok(html.includes('rotate(4deg)'), 'el giro del grupo')
  assert.ok(html.includes('file:///logo.png'))
  // El margen deja ver el brillo y la sombra sin cortarlos.
  const m = margenCapas(g.capas, g.lienzo)
  assert.ok(m > 0)
  assert.ok(html.includes(`#marco{display:inline-block;padding:${m}px;}`))
  // Al doble de escala, todo al doble.
  assert.ok(htmlDeGrafico(g, { familia: () => undefined, fuentesCss: '', imagen: () => undefined }, 2).includes('width:1520px;height:440px'))
  // Una capa oculta no se dibuja.
  const oculta = normalizarGrafico({ ...CRISTAL, capas: [CRISTAL.capas[0], { ...CRISTAL.capas[1], oculta: true }] })
  assert.ok(!htmlDeGrafico(oculta, { familia: () => undefined, fuentesCss: '', imagen: () => undefined }).includes('NAVIDEÑA'))
})

caso('por capas: los textos, el resumen y cambiar textos en orden', () => {
  const g = normalizarGrafico(CRISTAL)
  assert.equal(capasPlanas(g.capas).length, 5)
  assert.deepEqual(
    elementosDeGrafico(g).map((e) => e.tipo),
    ['texto', 'texto', 'imagen']
  )
  assert.equal(resumenGrafico(g), 'NAVIDEÑA · feliz')
  // Un texto dentro de un grupo oculto no está en el resumen.
  const sinGrupo = normalizarGrafico({ ...CRISTAL, capas: CRISTAL.capas.map((c) => (c.tipo === 'grupo' ? { ...c, oculta: true } : c)) })
  assert.equal(resumenGrafico(sinGrupo), 'NAVIDEÑA')
  assert.deepEqual(textosOcultos(sinGrupo), [false, true])
  const c = graficoCambiado(g, undefined, ['FELIZ AÑO', 'nuevo'])
  assert.equal(c.capas[1].texto, 'FELIZ AÑO')
  assert.equal(c.capas[2].capas[0].texto, 'nuevo')
  assert.equal(c.capas[0].cristal.tinte, '#ff4fa3')
})

caso('por capas: la plantilla de cristal toma los colores de la marca', () => {
  const p = PLANTILLAS_GRAFICO.find((x) => x.id === 'cristal')
  const g = plantillaConMarca(p.grafico, { primary: '#ff4fa3', secondary: '#ffe0f0' })
  assert.equal(g.capas[0].cristal.tinte, '#ff4fa3')
  assert.equal(g.capas[1].color2, '#ffe0f0')
  assert.equal(g.capas[1].colorBrillo, '#ff4fa3')
})

caso('por capas: el agente lo pone y lo ve como gráfico por capas', () => {
  const ops = validarOperaciones([{ op: 'anadir_grafico', inicio: 1, duracion: 3, grafico: CRISTAL }])
  assert.equal(ops.length, 1)
  assert.equal(ops[0].grafico.capas.length, 3)
  const tl = normalizarTimeline({ ...base, capas: [{ id: 'k1', fuente: 'm-g1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.5, pista: 3, grafico: CRISTAL }] }, 10, medios)
  assert.equal(tl.capas[0].grafico.capas.length, 3)
  const texto = describirTimelineParaAgente(tl, [], 10, 30_000, {}, { compacto: true })
  assert.ok(texto.includes('por capas: 3'), texto)
  assert.ok(texto.includes('«NAVIDEÑA»'), texto)
  // Los textos que no se ven van marcados (cambiar_grafico también los cuenta).
  const conOculto = normalizarTimeline({ ...base, capas: [{ id: 'k1', fuente: 'm-g1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.5, pista: 3, grafico: { ...CRISTAL, capas: CRISTAL.capas.map((c) => (c.tipo === 'grupo' ? { ...c, oculta: true } : c)) } }] }, 10, medios)
  assert.ok(describirTimelineParaAgente(conOculto, [], 10, 30_000, {}, { compacto: true }).includes('«feliz» (oculto)'))
  // Pedir sombra a un gráfico por capas avisa de que no se usa.
  const final = graficoCambiado(tl.capas[0].grafico, { sombra: 0.5 })
  const r = aplicarOperaciones(tl, [{ op: 'cambiar_grafico', capa_n: 1, grafico: { sombra: 0.5 }, medio: 'm-g1', final }], { duracionFuente: 10, medios })
  assert.ok(r.fallos.some((f) => f.includes('sombra no se usa')), r.fallos.join('\n'))
})

// Etapa 3c: el cristal desenfoca lo de detrás. Sus zonas van en fracciones del dibujo (con su margen), giran con su
// grupo, se quitan con "desenfoque": 0 y, en una parte, son solo las de esa capa.
caso('cristal: zonas que desenfocan lo de detrás', () => {
  const g = normalizarGrafico(CRISTAL)
  const pad = margenCapas(g.capas, g.lienzo)
  const W = 760 + 2 * pad
  const H = 220 + 2 * pad
  const [z] = zonasCristal(g)
  assert.equal(zonasCristal(g).length, 1, 'solo la forma con cristal')
  assert.ok(Math.abs(z.x - (pad + 380) / W) < 1e-3 && Math.abs(z.y - (pad + 110) / H) < 1e-3, 'el centro, con el margen del dibujo')
  assert.ok(Math.abs(z.w - 720 / W) < 1e-3 && Math.abs(z.h - 180 / H) < 1e-3)
  assert.ok(Math.abs(z.rx - 90 / W) < 1e-3 && Math.abs(z.ry - 90 / H) < 1e-3, 'la píldora, con medio alto de radio')
  assert.ok(Math.abs(z.desenfoque - 24 / W) < 1e-4, 'sin "desenfoque", 24 px de diseño')
  const sin = normalizarGrafico({ ...CRISTAL, capas: [{ ...CRISTAL.capas[0], cristal: { tinte: '#ff4fa3', desenfoque: 0 } }, CRISTAL.capas[1]] })
  assert.equal(sin.capas[0].cristal.desenfoque, 0, '"desenfoque": 0 se guarda')
  assert.deepEqual(zonasCristal(sin), [], 'con "desenfoque": 0, nada que desenfocar')
  assert.deepEqual(zonasCristal(normalizarGrafico({ ...CRISTAL, capas: [{ ...CRISTAL.capas[0], oculta: true }, CRISTAL.capas[1]] })), [], 'una capa oculta no desenfoca')
  // Si al dibujar el margen creció (algo se salía más de lo calculado), el gráfico lo lleva y el cristal sigue en su sitio.
  const dibujado = conMargen(g, (760 + 2 * (pad + 50)) * 2, 2)
  assert.equal(dibujado.margen, pad + 50)
  const [zm] = zonasCristal(dibujado)
  assert.ok(Math.abs(zm.x - (pad + 50 + 380) / (W + 100)) < 1e-3 && Math.abs(zm.w - 720 / (W + 100)) < 1e-3, 'con el margen con que se dibujó')
  assert.equal(conMargen(dibujado, (760 + 2 * pad) * 2 + 1, 2).margen, undefined, 'con el margen calculado (y el redondeo), sin "margen"')
  assert.equal(normalizarGrafico(dibujado).margen, pad + 50, 'se guarda')
  assert.equal(tamanoDibujo(dibujado).ancho, 760 + 2 * (pad + 50), 'las cajas para elegir en el monitor, con el mismo margen')
  // Dentro de un grupo girado 90° alrededor de (100, 100): el cristal en (200, 100) acaba en (100, 200), girado.
  const grupo = normalizarGrafico({
    lienzo: { ancho: 400, alto: 400 },
    capas: [{ tipo: 'grupo', x: 100, y: 100, giro: 90, capas: [{ tipo: 'forma', forma: 'circulo', x: 200, y: 100, ancho: 50, alto: 50, cristal: { tinte: '#ffffff' } }, { tipo: 'texto', texto: 'hola', x: 100, y: 100 }] }]
  })
  const pg = margenCapas(grupo.capas, grupo.lienzo)
  const [zg] = zonasCristal(grupo)
  assert.ok(Math.abs(zg.x - (pg + 100) / (400 + 2 * pg)) < 1e-3 && Math.abs(zg.y - (pg + 200) / (400 + 2 * pg)) < 1e-3, JSON.stringify(zg))
  assert.equal(zg.giro, 90)
  assert.equal(zg.elipse, true)
  // Animado por partes: la parte del texto no desenfoca; la del cristal, sí.
  const partes = normalizarGrafico({ ...CRISTAL, capas: [{ ...CRISTAL.capas[0], entrada: 'pop' }, { ...CRISTAL.capas[1], entrada: 'abajo', retraso: 0.3 }] })
  assert.equal(zonasCristal(normalizarGrafico(parteDeGrafico(partes, 'partes-x', 0))).length, 1)
  assert.equal(zonasCristal(normalizarGrafico(parteDeGrafico(partes, 'partes-x', 1))).length, 0)
})

// Etapa 4: el panel de capas (elegir, bloquear, ordenar) y moverlas en el monitor.
caso('panel de capas: candado, rutas, cambiar y llevar una capa a otro puesto', () => {
  const g = normalizarGrafico({ ...CRISTAL, capas: [{ ...CRISTAL.capas[0], bloqueada: true }, CRISTAL.capas[1], CRISTAL.capas[2]] })
  assert.equal(g.capas[0].bloqueada, true, 'el candado se guarda')
  assert.equal(normalizarGrafico({ ...CRISTAL, capas: [{ ...CRISTAL.capas[0], bloqueada: 'sí' }] }).capas[0].bloqueada, undefined)
  const anidado = normalizarGrafico({
    lienzo: { ancho: 400, alto: 400 },
    capas: [
      { tipo: 'forma', forma: 'rectangulo', x: 200, y: 200, ancho: 400, alto: 400, relleno: '#000000' },
      { tipo: 'grupo', x: 100, y: 100, capas: [{ tipo: 'texto', texto: 'a', x: 50, y: 50 }, { tipo: 'texto', texto: 'b', x: 60, y: 60 }, { tipo: 'texto', texto: 'c', x: 70, y: 70 }] }
    ]
  })
  assert.equal(capaEnRuta(anidado.capas, [1, 2]).texto, 'c')
  assert.equal(capaEnRuta(anidado.capas, [1, 3]), undefined, 'una ruta que ya no está')
  assert.equal(capaEnRuta(anidado.capas, [0, 0]), undefined, 'una forma no tiene capas dentro')
  assert.equal(capaEnRuta(anidado.capas, null), undefined)
  const cambiado = conCapaCambiada(anidado.capas, [1, 1], (c) => ({ ...c, texto: 'B' }))
  assert.deepEqual(cambiado[1].capas.map((c) => c.texto), ['a', 'B', 'c'])
  assert.deepEqual(anidado.capas[1].capas.map((c) => c.texto), ['a', 'b', 'c'], 'sin tocar el original')
  assert.deepEqual(conCapaCambiada(anidado.capas, [1, 0], () => null)[1].capas.map((c) => c.texto), ['b', 'c'], 'quitar')
  // Llevar la de abajo del grupo arriba del todo (y al revés), y una de arriba del todo.
  assert.deepEqual(conCapaLlevada(anidado.capas, [1, 0], 2)[1].capas.map((c) => c.texto), ['b', 'c', 'a'])
  assert.deepEqual(conCapaLlevada(anidado.capas, [1, 2], 0)[1].capas.map((c) => c.texto), ['c', 'a', 'b'])
  assert.deepEqual(conCapaLlevada(anidado.capas, [1, 2], 99)[1].capas.map((c) => c.texto), ['a', 'b', 'c'], 'pasarse se queda en la punta')
  assert.deepEqual(conCapaLlevada(anidado.capas, [1], 0).map((c) => c.tipo), ['grupo', 'forma'])
  assert.equal(conCapaLlevada(anidado.capas, [5], 0), anidado.capas, 'una que no está: nada')
})

caso('monitor: cajas de las capas, la de un punto y un arrastre dentro de un grupo girado', () => {
  const g = normalizarGrafico(CRISTAL)
  const t = tamanoDibujo(g)
  const pad = margenCapas(g.capas, g.lienzo)
  assert.deepEqual(t, { ancho: 760 + 2 * pad, alto: 220 + 2 * pad })
  const cajas = cajasDeCapas(g)
  assert.deepEqual(cajas.map((k) => k.ruta), [[0], [1], [2, 0], [2, 1]], 'un grupo no tiene caja: sus capas, sí')
  const fondo = cajas.find((k) => k.ruta[0] === 0)
  assert.ok(Math.abs(fondo.x - (pad + 380) / t.ancho) < 1e-3 && Math.abs(fondo.w - 720 / t.ancho) < 1e-3, JSON.stringify(fondo))
  // En el centro del cristal está el texto (encima); en su borde izquierdo, el cristal.
  assert.deepEqual(capaEnPunto(g, (pad + 380) / t.ancho, (pad + 110) / t.alto).ruta, [1])
  assert.deepEqual(capaEnPunto(g, (pad + 40) / t.ancho, (pad + 110) / t.alto).ruta, [0])
  assert.equal(capaEnPunto(g, 0.001, 0.001), null, 'fuera de todas')
  // Ocultas no se ven ni se eligen; bloqueadas sí se ven, marcadas.
  const oculta = normalizarGrafico({ ...CRISTAL, capas: [{ ...CRISTAL.capas[0], oculta: true }, CRISTAL.capas[1], { ...CRISTAL.capas[2], bloqueada: true }] })
  assert.ok(!cajasDeCapas(oculta).some((k) => k.ruta[0] === 0))
  assert.equal(cajasDeCapas(oculta).find((k) => k.ruta[0] === 2).bloqueada, true)
  // Un grupo girado 90° alrededor de (100, 100): la capa en (200, 100) se ve en (100, 200) y bloqueado el grupo, ella también.
  const grupo = normalizarGrafico({
    lienzo: { ancho: 400, alto: 400 },
    capas: [{ tipo: 'grupo', x: 100, y: 100, giro: 90, bloqueada: true, capas: [{ tipo: 'forma', forma: 'circulo', x: 200, y: 100, ancho: 50, alto: 50, relleno: '#ffffff' }] }]
  })
  const [k] = cajasDeCapas(grupo)
  const tg = tamanoDibujo(grupo)
  const pg = margenCapas(grupo.capas, grupo.lienzo)
  assert.deepEqual(k.ruta, [0, 0])
  assert.ok(Math.abs(k.x - (pg + 100) / tg.ancho) < 1e-3 && Math.abs(k.y - (pg + 200) / tg.alto) < 1e-3, JSON.stringify(k))
  assert.equal(k.giroGrupos, 90)
  assert.equal(k.bloqueada, true)
  // Arrastrar 10 px a la derecha en el dibujo es, en los ejes del grupo girado 90°, 10 px hacia arriba (y −10).
  const m = arrastreEnCapa(10, 0, 90)
  assert.ok(Math.abs(m.dx) < 1e-9 && Math.abs(m.dy + 10) < 1e-9, JSON.stringify(m))
  assert.deepEqual(arrastreEnCapa(3, 4, 0), { dx: 3, dy: 4 })
  // Una parte: solo su capa, con su número de capa en el gráfico entero.
  const partes = normalizarGrafico({ ...CRISTAL, capas: [{ ...CRISTAL.capas[0], entrada: 'pop' }, { ...CRISTAL.capas[1], entrada: 'abajo' }] })
  const parte = normalizarGrafico(parteDeGrafico(partes, 'partes-x', 1))
  assert.deepEqual(cajasDeCapas(parte).map((c) => c.ruta), [[1]])
  assert.equal(tamanoDibujo(normalizarGrafico({ elementos: [{ tipo: 'texto', texto: 'Hola' }] })), null, 'una caja de las de siempre no tiene capas')
})

// Etapa 3b: cada capa del gráfico con su entrada (animado por partes).
const PARTES = {
  ...CRISTAL,
  capas: [CRISTAL.capas[0], { ...CRISTAL.capas[1], entrada: 'abajo', retraso: 0.3 }, { ...CRISTAL.capas[2], entrada: 'fundido', retraso: 0.6 }]
}

caso('por partes: entrada y retraso se guardan, y la parte dibuja solo su capa con el tamaño del entero', () => {
  const g = normalizarGrafico(PARTES)
  assert.equal(g.capas[1].entrada, 'abajo')
  assert.equal(g.capas[1].retraso, 0.3)
  assert.equal(normalizarGrafico({ ...PARTES, capas: [{ ...PARTES.capas[0], entrada: 'girar', retraso: -2 }, PARTES.capas[1]] }).capas[0].entrada, undefined)
  assert.deepEqual(partesDeGrafico(g), [0, 1, 2])
  assert.equal(partesDeGrafico(normalizarGrafico(CRISTAL)), null)
  const p = normalizarGrafico(parteDeGrafico(g, 'partes-x', 1))
  assert.deepEqual(p.parte, { grupo: 'partes-x', capa: 1 })
  assert.equal(partesDeGrafico(p), null)
  assert.deepEqual(normalizarGrafico(p), p)
  // Un grupo raro o una capa que no existe: sin parte.
  assert.equal(normalizarGrafico({ ...g, parte: { grupo: 'a b', capa: 1 } }).parte, undefined)
  assert.equal(normalizarGrafico({ ...g, parte: { grupo: 'x', capa: 9 } }).parte, undefined)
  const R = { familia: () => undefined, fuentesCss: '', imagen: () => undefined }
  const entero = htmlDeGrafico(g, R)
  const solo = htmlDeGrafico(p, R)
  // Solo se ve su capa; las otras van sin verse, para que se midan igual que en el entero.
  const visible = solo.replace(/<div style="visibility:hidden">.*?<\/div><\/div>/g, '')
  assert.ok(visible.includes('NAVIDEÑA') && !visible.includes('feliz'))
  assert.equal((solo.match(/visibility:hidden/g) ?? []).length, 2)
  assert.ok(solo.includes('feliz') && entero.includes('NAVIDEÑA'))
  // El mismo marco que el entero: todas las partes caen en su sitio.
  const marco = (h) => /#marco\{[^}]*\}/.exec(h)?.[0]
  assert.equal(marco(solo), marco(entero))
})

const opsP = validarOperaciones([{ op: 'anadir_grafico', inicio: 2, duracion: 3, y: 0.4, grafico: { ...PARTES, parte: { grupo: 'trampa', capa: 0 } } }])
assert.equal(opsP[0].grafico.parte, undefined)
const dibujadas = []
let nP = 0
const dibujarP = async (g) => {
  dibujadas.push(g)
  return { medio: `m-p${++nP}`, ancho: 700 / 1080, grafico: normalizarGrafico(g) }
}
const fallosP = await prepararGraficos(opsP, base, dibujarP, () => 700)
assert.deepEqual(fallosP, [])
assert.equal(opsP[0].partes.length, 3)
const grupoP = dibujadas[0].parte.grupo
assert.ok(dibujadas.every((g, i) => g.parte.grupo === grupoP && g.parte.capa === i))
const mediosP = { ...medios, 'm-p1': MAX_IMAGEN, 'm-p2': MAX_IMAGEN, 'm-p3': MAX_IMAGEN }
const rP = aplicarOperaciones(base, opsP, { duracionFuente: 10, medios: mediosP })
assert.deepEqual(rP.fallos, [])
const partesP = capasDeGrupo(rP.timeline.capas, grupoP)
assert.equal(partesP.length, 3)
assert.deepEqual(partesP.map((c) => c.inicio), [2, 2.3, 2.6])
assert.deepEqual(partesP.map((c) => Math.round((c.inicio + c.duracion) * 1000) / 1000), [5, 5, 5])
assert.deepEqual(partesP.map((c) => c.entrada), ['pop', 'abajo', 'fundido'])
assert.ok(partesP.every((c) => c.y === 0.4 && c.x === 0.5 && Math.abs(c.ancho - 700 / 1080) < 0.001))
assert.deepEqual(partesP.map((c) => c.orden ?? 0), [0, 1, 2])
assert.ok(rP.cambios.some((t) => t.includes('animado por partes (3 capas)')), rP.cambios.join(' | '))
const textoP = describirTimelineParaAgente(rP.timeline, [], 10, 30_000, {}, { compacto: true })
assert.ok(textoP.includes('PARTE 2 de un gráfico animado por partes'), textoP)
bien++
console.log('bien  por partes: anadir_grafico (agente) pone una capa por parte')

// Cambiar el texto en una parte vuelve a dibujar todas con el diseño nuevo.
const nParte = rP.timeline.capas.findIndex((c) => c.id === partesP[1].id) + 1
const opsC = validarOperaciones([{ op: 'cambiar_grafico', capa_n: nParte, textos: ['AÑO NUEVO'] }])
dibujadas.length = 0
const fallosC = await prepararGraficos(opsC, rP.timeline, dibujarP, () => 700)
assert.deepEqual(fallosC, [])
assert.equal(dibujadas.length, 3)
assert.ok(dibujadas.every((g) => g.capas[1].texto === 'AÑO NUEVO' && g.parte.grupo === grupoP))
assert.deepEqual(dibujadas.map((g) => g.parte.capa).sort(), [0, 1, 2])
const rC = aplicarOperaciones(rP.timeline, opsC, { duracionFuente: 10, medios: { ...mediosP, 'm-p4': MAX_IMAGEN, 'm-p5': MAX_IMAGEN, 'm-p6': MAX_IMAGEN } })
assert.deepEqual(rC.fallos, [])
const partesC = capasDeGrupo(rC.timeline.capas, grupoP)
assert.equal(partesC.length, 3)
assert.ok(partesC.every((c) => c.grafico.capas[1].texto === 'AÑO NUEVO'))
assert.deepEqual(partesC.map((c) => c.inicio), [2, 2.3, 2.6])
assert.ok(partesC.every((c) => /^m-p[456]$/.test(c.fuente)), partesC.map((c) => c.fuente).join(','))
bien++
console.log('bien  por partes: cambiar_grafico en una parte cambia todas')

caso('biblioteca de estilos: guardar limpio, con sus huecos de texto, marca y movimiento', () => {
  assert.equal(limpiarEstiloGrafico({ id: 'x', grafico: { elementos: [] } }), null)
  assert.equal(limpiarEstiloGrafico({ id: '../malo', grafico: CRISTAL }), null)
  const e = limpiarEstiloGrafico({
    id: 'estilo-1',
    nombre: '  Cristal rosa  ',
    para: 'título de temporada',
    grafico: { ...CRISTAL, parte: { grupo: 'g', capa: 1 } },
    marca: { primary: '#FF4FA3', secondary: 'nada' },
    capa: { y: 0.3, escala: 1.5, duracion: 4, entrada: 'fundido', salida: 'raro' },
    creado: 5
  })
  assert.equal(e.nombre, 'Cristal rosa')
  assert.equal(e.grafico.parte, undefined)
  assert.deepEqual(e.marca, { primary: '#ff4fa3' })
  assert.deepEqual(e.capa, { y: 0.3, escala: 1.5, duracion: 4, entrada: 'fundido' })
  assert.deepEqual(textosDeEstilo(e), ['NAVIDEÑA', 'feliz'])
  // El tamaño se guarda sobre el del dibujo: la capa estaba al doble de su tamaño de diseño.
  assert.equal(movimientoDeCapa({ y: 0.2, ancho: 0.8, duracion: 3, entrada: 'pop' }, 0.4).escala, 2)
  assert.equal(buscarEstiloGrafico([e], 'CRISTAL ROSA')?.id, 'estilo-1')
  assert.equal(buscarEstiloGrafico([e], 'estilo-1')?.id, 'estilo-1')
  assert.equal(buscarEstiloGrafico([e], 'otro'), undefined)
})

caso('biblioteca de estilos: ponerlo en otro proyecto cambia textos, colores de la marca y quita lo que no hay', () => {
  const e = limpiarEstiloGrafico({ id: 'estilo-1', grafico: CRISTAL, marca: { primary: '#ff4fa3', secondary: '#ff7ac0' } })
  const g = graficoDeEstilo(e, { marca: { primary: '#00AA55', secondary: '#112233', logo: '/x/logo.png' }, textos: ['AÑO NUEVO', ' ', 'chao'] })
  const planas = capasPlanas(g.capas)
  // El tinte (era el principal de la marca) y el brillo (el secundario) toman los de la marca nueva; lo demás, igual.
  assert.equal(planas[0].cristal.tinte, '#00aa55')
  assert.equal(planas[1].colorBrillo, '#112233')
  assert.equal(planas[1].color, '#ffffff')
  // Un texto en blanco no cambia el hueco: se pasan los que traen algo, en orden.
  assert.deepEqual(planas.filter((c) => c.tipo === 'texto').map((c) => c.texto), ['AÑO NUEVO', 'chao'])
  assert.ok(planas.some((c) => c.tipo === 'imagen' && c.medio === 'logo'))
  // Sin logo en el proyecto, la imagen se quita (y el estilo no cambia).
  const sinLogo = graficoDeEstilo(e, { marca: {} })
  assert.ok(!capasPlanas(sinLogo.capas).some((c) => c.tipo === 'imagen'))
  assert.equal(capasPlanas(e.grafico.capas)[0].cristal.tinte, '#ff4fa3')
  // Una imagen de otro proyecto solo queda si este proyecto la tiene.
  const conFoto = limpiarEstiloGrafico({ id: 'estilo-2', grafico: { elementos: [{ tipo: 'texto', texto: 'Hola' }, { tipo: 'imagen', medio: 'm-foto', alto: 80 }] } })
  assert.equal(graficoDeEstilo(conFoto, {}).elementos.length, 1)
  assert.equal(graficoDeEstilo(conFoto, { medios: ['m-foto'] }).elementos.length, 2)
  // Solo imágenes que no están: no queda nada que se vea.
  assert.equal(graficoDeEstilo(limpiarEstiloGrafico({ id: 'estilo-3', grafico: { elementos: [{ tipo: 'imagen', medio: 'logo', alto: 80 }] } }), {}), null)
  // Las letras propias que usa (para copiarlas de «Mis letras» al proyecto).
  const conLetra = limpiarEstiloGrafico({ id: 'estilo-4', grafico: { ...CRISTAL, capas: [{ ...CRISTAL.capas[1], fuente: 'letra-0123abcd' }] } })
  assert.deepEqual(letrasDeGrafico(conLetra.grafico), ['letra-0123abcd'])
  assert.deepEqual(letrasDeGrafico(e.grafico), [])
})

// El agente pone un estilo de la biblioteca: lo busca Obsicut, con sus textos, sus letras y cómo va la capa.
const estiloRotulo = limpiarEstiloGrafico({
  id: 'estilo-ab12',
  nombre: 'Rótulo rosa',
  para: 'palabra clave',
  grafico: { fondo: { color: '#ff4fa3', radio: 20 }, elementos: [{ tipo: 'texto', texto: 'PALABRA', fuente: 'letra-0123abcd' }, { tipo: 'texto', texto: 'la frase' }] },
  capa: { y: 0.2, escala: 0.5, duracion: 2.5, entrada: 'arriba' }
})
const letraRosa = { id: 'letra-0123abcd', nombre: 'Rosa', familia: 'Rosa', archivo: 'fuentes/Rosa.ttf', linea: 1.2 }
const pedidos = []
const estiloDe = async (clave, textos) => {
  pedidos.push([clave, textos])
  const e = buscarEstiloGrafico([estiloRotulo], clave)
  return e ? { grafico: graficoDeEstilo(e, { textos }), letras: [letraRosa], capa: e.capa } : null
}
const letrasDibujo = []
const dibujarE = async (g, extra) => {
  letrasDibujo.push(extra)
  return { medio: 'm-e1', ancho: 600 / 1080, grafico: g }
}
const opsE = validarOperaciones([
  { op: 'anadir_grafico', inicio: 2, estilo: 'rotulo ROSA', textos: ['AÑO NUEVO', 'y más'] },
  { op: 'anadir_grafico', inicio: 4, estilo: 'Rótulo rosa', y: 0.8, ancho: 0.4 },
  { op: 'anadir_grafico', inicio: 6, estilo: 'No existe' }
])
const fallosE = await prepararGraficos(opsE, base, dibujarE, () => undefined, estiloDe)
const rE = aplicarOperaciones(base, opsE, { duracionFuente: 10, medios: { ...medios, 'm-e1': MAX_IMAGEN } })
caso('estilos: el agente pide uno por su nombre, con sus textos, y queda con su altura, tamaño, entrada y letra', () => {
  assert.equal(opsE.length, 3)
  assert.equal(opsE[0].estilo, 'rotulo ROSA')
  assert.deepEqual(pedidos.map((p) => p[0]), ['rotulo ROSA', 'Rótulo rosa', 'No existe'])
  assert.deepEqual(fallosE, ['No hay un estilo «No existe» en la biblioteca.'])
  // La letra del estilo entra al dibujo y a la timeline (una sola vez aunque la usen dos).
  assert.deepEqual(letrasDibujo[0], [letraRosa])
  assert.deepEqual(rE.timeline.letras.map((l) => l.id), ['letra-0123abcd'])
  const [a, b] = rE.timeline.capas
  assert.deepEqual(elementosDeGrafico(a.grafico).map((x) => x.texto), ['AÑO NUEVO', 'y más'])
  assert.equal(a.y, 0.2)
  assert.equal(a.duracion, 2.5)
  assert.equal(a.entrada, 'arriba')
  assert.ok(Math.abs(a.ancho - (600 / 1080) * 0.5) < 0.001)
  // Lo que el agente dijo manda sobre el estilo.
  assert.equal(b.y, 0.8)
  assert.equal(b.ancho, 0.4)
  assert.deepEqual(elementosDeGrafico(b.grafico).map((x) => x.texto), ['PALABRA', 'la frase'])
  assert.equal(rE.timeline.capas.length, 2)
})

caso('estilos: el agente ve los guardados con su nombre y sus textos, y nada si no hay', () => {
  assert.equal(estilosParaPrompt([]), '')
  const t = estilosParaPrompt([estiloRotulo])
  assert.ok(t.includes('«Rótulo rosa» (palabra clave): PALABRA | la frase'))
  assert.ok(t.includes('"estilo":"NOMBRE"'))
})

for (const { id, grafico } of TARJETAS) {
  const original = JSON.stringify(grafico)
  const textos = textosVisibles(grafico).map((_, i) => 'Edición ' + i)
  const ops = validarOperaciones([{ op: 'anadir_grafico', tarjeta: id, inicio: 1, duracion: 3, textos }])
  assert.deepEqual(await prepararGraficos(ops, base, dibujarP, () => 700), [])
  const r = aplicarOperaciones(base, ops, { duracionFuente: 10 })
  caso('tarjeta editable por partes · ' + id, () => {
    assert.deepEqual(r.fallos, [])
    const medios = Object.fromEntries(r.timeline.capas.map(c => [c.fuente, MAX_IMAGEN]))
    const tl = normalizarTimeline(JSON.parse(JSON.stringify(r.timeline)), 10, medios)
    const partes = capasDeGrupo(tl.capas, ops[0].partes[0].grafico.parte.grupo)
    assert.equal(partes.length, grafico.capas.length)
    assert.ok(partes.some(c => c.inicio > 1))
    assert.ok(partes.every(c => Math.abs(c.inicio + c.duracion - 4) < 0.001 && c.salida === 'fundido'))
    assert.deepEqual(textosVisibles(partes[0].grafico).map(t => t.texto), textos)
    if (id === 'comparacion') {
      assert.equal(partes[0].entrada, 'despliegue')
      const ventana = soloTramo(tl, 1.25, 3.5)
      const primera = ventana.capas.find(c => c.id === partes[0].id)
      assert.equal(faseDespliegue(primera, 0), faseDespliegue(partes[0], 0.25))
      for (const tiempo of [2.25, 3, 3.5]) {
        const activas = partes.filter(c => c.inicio <= tiempo).map(c => estadoCapa(c, tiempo - c.inicio))
        assert.ok(activas.every(e => Math.abs(e.x - activas[0].x) < 0.002 && Math.abs(e.ancho - activas[0].ancho) < 0.002))
      }
    }
    assert.equal(JSON.stringify(grafico), original)
  })
}

console.log(`\n${bien} bien`)
