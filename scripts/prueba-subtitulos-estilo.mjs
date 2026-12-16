// Los subtítulos se ven igual en el editor que en el video: el estilo de la pieza (letra, colores, altura, tamaño y cómo
// entran las palabras) se copia a cada frase, desde la receta del agente, el panel y el chat. Sin Recorte ni créditos.
// npm run prueba:subtitulos-estilo
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aplicarOperaciones, validarOperaciones } from '../src/shared/chat.ts'
import { proyectoDesdeReceta } from '../src/main/recetaeditor.ts'
import {
  conEstiloDeSubtitulos,
  conMarcaEnSubtitulos,
  estiloDelProyecto,
  estiloDeSubtitulosHF,
  huellaMarca,
  huellaSubtitulos,
  MARCA_POR_DEFECTO,
  subtitulosAlDia,
  timelineVacia
} from '../src/shared/timeline.ts'

const marca = { primary: '#ff4fa3', secondary: '#7a5cff' }

// 1. Cada estilo de Obsicut, traducido a un texto del editor.
const pildora = estiloDeSubtitulosHF('subtitulos-pildora', {}, marca, true)
assert.equal(pildora.animacion, 'pildora')
assert.equal(pildora.pintado, '#ff4fa3', 'la píldora toma el color de la marca')
assert.equal(pildora.fuente, 'archivo-black')
assert.equal(pildora.sinCaja, true)
assert.equal(pildora.mayusculas, true)
assert.equal(pildora.y, 0.72, 'a la altura de la pieza (72 %), no abajo')
assert.equal(pildora.posicion, 'abajo')
assert.equal(pildora.colorClave, '#ffe14d')
assert.equal(pildora.color, '#ffffff')
assert.ok(pildora.tamano > 1 && pildora.tamano < 1.3, `tamaño parecido al de la pieza: ${pildora.tamano}`)
const alta = estiloDeSubtitulosHF('subtitulos-pildora', { colorPildora: '#00ff88', y: 40, tamano: 150 }, marca, true)
assert.equal(alta.pintado, '#00ff88')
assert.equal(alta.y, 0.4)
assert.equal(alta.posicion, 'centro')
assert.ok(alta.tamano > pildora.tamano * 1.4, 'el tamaño de la pieza escala la letra')

const rotulo = estiloDeSubtitulosHF('subtitulos-rotulo', {}, marca, false)
assert.equal(rotulo.caja, '#0a2540')
assert.equal(rotulo.colorClave, '#ff4fa3')
assert.equal(rotulo.animacion, 'rotulo')
assert.equal(rotulo.sinCaja, undefined)

const palabra = estiloDeSubtitulosHF('subtitulos-palabra', {}, marca, true)
assert.equal(palabra.animacion, 'pop')
assert.equal(palabra.mayusculas, true)
assert.ok(palabra.tamano > pildora.tamano, 'las palabras sueltas son enormes')

const explicativo = estiloDeSubtitulosHF('subtitulos-explicativo', {}, marca, true)
assert.ok(explicativo.y < 0.35, 'el explicativo va arriba en vertical')
assert.ok(estiloDeSubtitulosHF('subtitulos-explicativo', {}, marca, false).y > 0.65, 'y abajo en horizontal')
assert.equal(explicativo.animacion, 'palabras-desenfoque')

// Una pieza que creó el agente: solo lo que se entiende de sus valores.
const propia = estiloDeSubtitulosHF('mis-subtitulos', { colorTexto: 'marca2', y: 50 }, marca, true)
assert.deepEqual(propia, { posicion: 'centro', x: 0.5, y: 0.5, color: '#7a5cff' })
assert.equal(estiloDeSubtitulosHF('mis-subtitulos', { velocidad: 3 }, marca, true), null)
assert.equal(estiloDeSubtitulosHF('constructor', {}, marca, true), null, 'un nombre raro no es un estilo de Obsicut')
console.log('estilos: píldora, rótulo, palabra, explicativo y los del agente pasan a los textos ✓')

// Lo que una pieza propia pide en «no» también pasa: deshace lo de una pieza anterior.
const deshace = estiloDeSubtitulosHF('mis-subtitulos', { mayusculas: false, tamano: 100, colorCaja: '#222222' }, marca, true)
assert.equal(deshace.mayusculas, false)
assert.equal(deshace.tamano, 1)
assert.equal(deshace.caja, '#222222')
assert.equal(deshace.sinCaja, false, 'con su caja, aunque antes fuera sin caja')
const conMayus = conEstiloDeSubtitulos(
  { ...timelineVacia(), textos: [{ id: 'x', inicio: 0, duracion: 1, texto: 'hola', posicion: 'abajo', subtitulo: true, mayusculas: true, tamano: 1.5, sinCaja: true }], subtitulosHF: { pieza: 'mis-subtitulos', valores: { mayusculas: false, tamano: 100, colorCaja: '#222222' } } },
  marca,
  true
)
assert.equal(conMayus.textos[0].mayusculas, false)
assert.equal(conMayus.textos[0].tamano, 1)
assert.equal(conMayus.textos[0].sinCaja, false)
console.log('piezas propias: sus «no» deshacen lo de antes ✓')

// 2. En la timeline: solo los subtítulos, sin tocar la huella (el render sigue al día), y con el color de cada frase si
// la pieza los trae (colorFrases).
const base = timelineVacia()
const tl = {
  ...base,
  textos: [
    { id: 's1', inicio: 0, duracion: 1, texto: 'hola *mundo*', posicion: 'abajo', subtitulo: true, caja: '#000000' },
    { id: 's2', inicio: 1, duracion: 1, texto: 'otra frase', posicion: 'abajo', subtitulo: true, color: '#111111' },
    { id: 't1', inicio: 0, duracion: 2, texto: 'TÍTULO', posicion: 'arriba' }
  ],
  subtitulosHF: { pieza: 'subtitulos-pildora', valores: { y: 60 } }
}
const huella = huellaSubtitulos(tl)
const con = conEstiloDeSubtitulos(tl, marca, true)
assert.equal(con.textos[0].animacion, 'pildora')
assert.equal(con.textos[0].caja, undefined, 'la caja de antes se quita: la píldora no lleva caja')
assert.equal(con.textos[0].y, 0.6)
assert.equal(con.textos[1].color, '#ffffff', 'el color de la pieza manda')
assert.deepEqual(con.textos[2], tl.textos[2], 'los demás textos no se tocan')
assert.equal(huellaSubtitulos(con), huella, 'copiar el estilo no deja el render viejo')
assert.deepEqual(conEstiloDeSubtitulos(con, marca, true), con, 'copiarlo dos veces da lo mismo')

const conFrases = conEstiloDeSubtitulos({ ...tl, subtitulosHF: { pieza: 'subtitulos-explicativo', valores: { colorFrases: true } } }, marca, true)
assert.equal(conFrases.textos[1].color, '#111111', 'con colorFrases cada frase guarda su color')
assert.equal(conFrases.textos[0].color, undefined)
assert.equal(conFrases.textos[1].animacion, 'palabras-desenfoque')
// Quitar «cada frase con su color» y volver a ponerlo: cada frase recupera el suyo.
const conColorFrases = (colorFrases) => ({ pieza: 'subtitulos-explicativo', valores: { colorFrases } })
const dos = { ...tl, textos: [{ ...tl.textos[1], id: 'a', color: '#111111' }, { ...tl.textos[1], id: 'b', color: '#eeeeee' }] }
const comun = conEstiloDeSubtitulos({ ...dos, subtitulosHF: conColorFrases(false) }, marca, true)
assert.equal(comun.textos[0].color, comun.textos[1].color, 'sin colorFrases, el color de todas')
const devuelta = conEstiloDeSubtitulos({ ...comun, subtitulosHF: conColorFrases(true) }, marca, true)
assert.deepEqual(devuelta.textos.map((t) => t.color), ['#111111', '#eeeeee'], 'y al volver a ponerlo, el suyo')
assert.equal(devuelta.textos[0].colorPropio, undefined)
const chica = conEstiloDeSubtitulos({ ...tl, subtitulosHF: { pieza: 'pieza-de-otro', valores: { tamano: 30 } } }, marca, true)
assert.ok(chica.textos[0].tamano >= 0.5, 'el tamaño, dentro de lo que admite un texto')
assert.equal(conEstiloDeSubtitulos(base, marca, true), base, 'sin subtítulos, la misma timeline')
console.log('timeline: el estilo va a las frases sin dejar viejo el render ✓')

// 3. El chat (y el MCP): elegir un estilo o cambiar un valor lo copia a las frases.
const { marca: m2, vertical } = estiloDelProyecto({ brand: { primary: '#ff4fa3', secondary: 'nada' }, source: { width: 1080, height: 1920 } })
assert.deepEqual(m2, { primary: '#ff4fa3', secondary: MARCA_POR_DEFECTO.secondary })
assert.equal(vertical, true)
const sinSub = { ...tl, subtitulosHF: undefined }
const r = aplicarOperaciones(sinSub, validarOperaciones([{ op: 'subtitulos_animados', estilo: 'subtitulos-pildora', valores: { colorPildora: 'marca' } }]), {
  duracionFuente: 2,
  marca: m2,
  vertical
})
assert.equal(r.fallos.length, 0, r.fallos.join('\n'))
assert.equal(r.timeline.textos[0].pintado, '#ff4fa3', 'el chat copia la píldora rosa a las frases')
assert.equal(r.timeline.textos[0].y, 0.72)
const r2 = aplicarOperaciones(r.timeline, validarOperaciones([{ op: 'subtitulos_animados', estilo: 'subtitulos-pildora', valores: { y: 30 } }]), { duracionFuente: 2, marca: m2, vertical })
assert.equal(r2.timeline.textos[0].y, 0.3, 'subirlos desde el chat los sube en el editor')
assert.equal(r2.timeline.textos[0].pintado, '#ff4fa3', 'sin perder lo de antes')
const conClip = { ...r2.timeline, clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2 }] }
const nTitulo = conClip.textos.findIndex((t) => t.texto === 'TÍTULO') + 1
const r3 = aplicarOperaciones(
  conClip,
  validarOperaciones([
    { op: 'cambiar_texto', texto_n: nTitulo, subtitulo: true, color: '#00ff00' },
    { op: 'anadir_texto', inicio: 1.2, texto: 'frase nueva', subtitulo: true },
    { op: 'anadir_texto', inicio: 0.4, texto: 'frase arriba', subtitulo: true, posicion: 'arriba' }
  ]),
  { duracionFuente: 2, marca: m2, vertical }
)
assert.equal(r3.fallos.length, 0, r3.fallos.join('\n'))
const nueva = r3.timeline.textos.find((t) => t.texto === 'frase nueva')
assert.equal(nueva.animacion, 'pildora', 'una frase de subtítulo nueva se ve como las demás')
assert.equal(nueva.y, 0.3)
const titulo = r3.timeline.textos.find((t) => t.texto === 'TÍTULO')
assert.equal(titulo.animacion, 'pildora', 'un texto que pasa a ser subtítulo toma el estilo')
assert.equal(titulo.color, '#00ff00', 'y lo que pide el mismo cambio va encima')
const arriba = r3.timeline.textos.find((t) => t.texto === 'frase arriba')
assert.equal(arriba.posicion, 'arriba', 'la posición que pide una frase nueva gana al estilo')
assert.equal(arriba.y, undefined)
assert.equal(arriba.animacion, 'pildora')
// Girar al convertir: el ancla sale de la altura del estilo, no de la posición de antes.
const conArriba = { ...conClip, textos: conClip.textos.map((t) => (t.texto === 'TÍTULO' ? { ...t, posicion: 'arriba', x: undefined, y: undefined } : t)) }
const r4 = aplicarOperaciones(conArriba, validarOperaciones([{ op: 'cambiar_texto', texto_n: nTitulo, subtitulo: true, giro: 10 }]), { duracionFuente: 2, marca: m2, vertical })
const girado = r4.timeline.textos.find((t) => t.texto === 'TÍTULO')
assert.equal(girado.y, 0.3, 'girar al pasar a subtítulo conserva la altura del estilo')
assert.equal(girado.giro, 10)
// Girar con una posición pedida: el ancla sale de esa posición y el giro se queda.
const r5 = aplicarOperaciones(conArriba, validarOperaciones([{ op: 'cambiar_texto', texto_n: nTitulo, subtitulo: true, posicion: 'arriba', giro: 10 }]), { duracionFuente: 2, marca: m2, vertical })
const giradoArriba = r5.timeline.textos.find((t) => t.texto === 'TÍTULO')
assert.equal(giradoArriba.y, 0.12, 'girar con una posición pedida la pone en esa posición')
assert.equal(giradoArriba.giro, 10, 'y conserva el giro')
console.log('chat: el estilo elegido se ve en las frases ✓')

// 4. La receta del agente: los subtítulos con pieza entran con su estilo (no blancos y abajo).
// Una frase sin color (blanca) también recupera su blanco al volver a «cada frase con su color».
{
  const blanca = { ...timelineVacia(), textos: [{ id: 'b', inicio: 0, duracion: 1, texto: 'hola', posicion: 'abajo', subtitulo: true }], subtitulosHF: { pieza: 'subtitulos-explicativo', valores: { colorFrases: false, colorTexto: '#123456' } } }
  const comun = conEstiloDeSubtitulos(blanca, marca, true)
  assert.equal(comun.textos[0].color, '#123456')
  const vuelta = conEstiloDeSubtitulos({ ...comun, subtitulosHF: { ...comun.subtitulosHF, valores: { colorFrases: true, colorTexto: '#123456' } } }, marca, true)
  assert.equal(vuelta.textos[0].color, '#ffffff', 'vuelve el blanco de la frase')
  console.log('colorFrases: el blanco implícito también vuelve ✓')
}

// Adjuntar solo el render (el que hace el chat al animar) no vuelve a poner el estilo: lo cambiado a mano se queda.
{
  const tl = { ...timelineVacia(), textos: [{ id: 'a', inicio: 0, duracion: 1, texto: 'hola', posicion: 'arriba', y: 0.1, subtitulo: true }], subtitulosHF: { pieza: 'subtitulos-pildora', valores: {} } }
  const render = { pieza: 'subtitulos-pildora', valores: {}, medio: 'm-r', huella: huellaSubtitulos(tl), inicio: 0, duracion: 1 }
  const r = aplicarOperaciones(tl, [{ op: 'subtitulos_animados', estilo: 'subtitulos-pildora', valores: {}, render }], { duracionFuente: 10, medios: { 'm-r': 1 }, marca, vertical: true })
  assert.equal(r.timeline.textos[0].posicion, 'arriba')
  assert.equal(r.timeline.subtitulosHF.medio, 'm-r', 'el render queda puesto')
  console.log('chat: adjuntar el render no pisa la posición de una frase ✓')
}

// Al cambiar la marca, la píldora «marca» cambia de color en las frases; lo pintado a mano se queda.
{
  const tl = conEstiloDeSubtitulos({ ...timelineVacia(), textos: [
    { id: 'p1', inicio: 0, duracion: 1, texto: 'uno', posicion: 'abajo', subtitulo: true },
    { id: 'p2', inicio: 1, duracion: 1, texto: 'dos', posicion: 'abajo', subtitulo: true }
  ], subtitulosHF: { pieza: 'subtitulos-pildora', valores: { colorPildora: 'marca' } } }, marca, true)
  const mano = { ...tl, textos: tl.textos.map((t) => (t.id === 'p2' ? { ...t, pintado: '#00ff00' } : t)) }
  const verde = conMarcaEnSubtitulos(mano, marca, { primary: '#22cc88', secondary: marca.secondary }, true)
  assert.equal(verde.textos[0].pintado, '#22cc88')
  assert.equal(verde.textos[1].pintado, '#00ff00', 'lo cambiado a mano se queda')
  assert.equal(conMarcaEnSubtitulos(mano, marca, marca, true), mano, 'con la misma marca, nada cambia')
  // Con una marca amarilla (el amarillo de la píldora por defecto), una frase guardada pierde el campo: sigue siendo la marca.
  const amarilla = { primary: '#ffe14d', secondary: marca.secondary }
  const sinCampo = { ...tl, textos: tl.textos.map((t) => { const { pintado, ...resto } = t; return resto }) }
  assert.equal(conMarcaEnSubtitulos(sinCampo, amarilla, { primary: '#22cc88', secondary: marca.secondary }, true).textos[0].pintado, '#22cc88', 'el amarillo por defecto también era la marca')
  console.log('marca: la píldora toma el color nuevo sin pisar lo hecho a mano ✓')
}

// Una pieza de otros que solo trae el color: al volver a colorFrases, la frase recupera el suyo igual.
{
  const negra = { ...timelineVacia(), textos: [{ id: 'n', inicio: 0, duracion: 1, texto: 'hola', posicion: 'abajo', subtitulo: true, color: '#000000' }], subtitulosHF: { pieza: 'pieza-de-otro', valores: { colorTexto: '#ffffff', colorFrases: false } } }
  const blanca = conEstiloDeSubtitulos(negra, marca, true)
  assert.equal(blanca.textos[0].color, '#ffffff')
  const vuelta = conEstiloDeSubtitulos({ ...blanca, subtitulosHF: { pieza: 'pieza-de-otro', valores: { colorTexto: '#ffffff', colorFrases: true } } }, marca, true)
  assert.equal(vuelta.textos[0].color, '#000000')
  console.log('colorFrases: también con una pieza que solo trae el color ✓')
}

// Un render animado con otra marca ya no está al día: sus colores «marca» serían los de antes.
{
  const base = { ...timelineVacia(), textos: [{ id: 's', inicio: 0, duracion: 1, texto: 'hola', posicion: 'abajo', subtitulo: true }], subtitulosHF: { pieza: 'subtitulos-pildora', valores: { colorPildora: 'marca' } } }
  const hecho = { ...base, subtitulosHF: { ...base.subtitulosHF, medio: 'm1', huella: huellaSubtitulos(base), marca: huellaMarca(marca) } }
  assert.equal(subtitulosAlDia(hecho, marca), true)
  assert.equal(subtitulosAlDia(hecho, { primary: '#00ff00', secondary: marca.secondary }), false, 'con otra marca, hay que volver a animarlos')
  assert.equal(subtitulosAlDia(hecho), true, 'sin marca a mano, solo cuentan los textos')
  const { marca: _m, ...antiguo } = hecho.subtitulosHF
  assert.equal(subtitulosAlDia({ ...hecho, subtitulosHF: antiguo }, { primary: '#00ff00', secondary: '#000000' }), true, 'los renders de antes se dan por buenos')
  console.log('marca: un render con otra marca se vuelve a animar ✓')
}

const dir = mkdtempSync(join(tmpdir(), 'subtitulos-estilo-'))
try {
  const trabajo = join(dir, 'trabajo')
  mkdirSync(join(trabajo, 'entrada'), { recursive: true })
  const ff = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x202830:s=1080x1920', '-frames:v', '1', join(trabajo, 'entrada', 'fondo.jpg')])
  assert.equal(ff.status, 0)
  writeFileSync(
    join(trabajo, 'receta.json'),
    JSON.stringify({
      ancho: 1080,
      alto: 1920,
      fps: 30,
      duracion: 3,
      momentos: [{ tipo: 'foto', archivo: 'entrada/fondo.jpg', desde: 0, hasta: 3, acercar: false }],
      subtitulos: {
        pos: 0.85,
        caja: '#000000',
        pieza: 'subtitulos-pildora',
        valores: { colorPildora: 'marca', y: 64 },
        frases: [
          { texto: 'Feliz *Navidad*', desde: 0.2, hasta: 1.4, palabras: [0.2, 0.7] },
          { texto: 'para todos', desde: 1.5, hasta: 2.8 }
        ]
      }
    })
  )
  const armado = await proyectoDesdeReceta(join(trabajo, 'receta.json'), trabajo, join(dir, 'proyecto'), 3, marca)
  assert.ok(armado, 'la receta se convierte en proyecto')
  const subs = armado.timeline.textos.filter((t) => t.subtitulo)
  assert.equal(subs.length, 2)
  for (const t of subs) {
    assert.equal(t.animacion, 'pildora')
    assert.equal(t.pintado, '#ff4fa3', 'la píldora con el color de la marca del proyecto')
    assert.equal(t.y, 0.64, 'a la altura de la pieza, no a la del kit')
    assert.equal(t.caja, undefined, 'sin la caja negra del estilo de siempre')
    assert.equal(t.fuente, 'archivo-black')
  }
  assert.deepEqual(armado.timeline.subtitulosHF, { pieza: 'subtitulos-pildora', valores: { colorPildora: 'marca', y: 64 } })
  console.log('receta: los subtítulos rosas y altos entran así al editor ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
