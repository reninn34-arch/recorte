// Las operaciones del agente que igualan al editor manual: chroma key, zonas tapadas, rampa de velocidad, audio fino,
// volumen con claves, color por zonas, capas de ajuste, marcadores y pasar un clip a «Encima».
import assert from 'node:assert/strict'
import { normalizarTimeline } from '../src/shared/timeline.ts'
import { aplicarOperaciones, datosIgnorados, describirTimelineParaAgente, OPERACIONES_DOC, validarOperaciones } from '../src/shared/chat.ts'

const ok = (nombre, f) => { f(); console.log('bien ', nombre) }
const base = () =>
  normalizarTimeline(
    {
      clips: [
        { id: 'c1', fuente: 'principal', entrada: 0, salida: 6, mudo: true },
        { id: 'c2', fuente: 'principal', entrada: 6, salida: 10 }
      ],
      textos: [],
      capas: [{ id: 'k', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.5 }]
    },
    10,
    { m1: 5 }
  )
const aplicar = (tl, ops) => aplicarOperaciones(tl, validarOperaciones(ops), { duracionFuente: 10, transcript: [], medios: { m1: 5 } })

ok('la lista de operaciones las nombra todas', () => {
  for (const op of ['croma', 'tapar', 'rampa', 'clave_volumen', 'ajuste_capa', 'marcador', 'clip_a_encima', 'zonaMatiz', 'comprimir']) assert.ok(OPERACIONES_DOC.includes(op), `falta ${op} en la lista`)
})
ok('chroma key: se pone, se ajusta y se quita', () => {
  let r = aplicar(base(), [{ op: 'croma', capa_n: 1, color: '#00FF00', tolerancia: 0.5 }])
  assert.deepEqual(r.fallos, [])
  assert.equal(r.timeline.capas[0].croma.color, '#00ff00')
  assert.equal(r.timeline.capas[0].croma.tolerancia, 0.5)
  r = aplicar(r.timeline, [{ op: 'croma', capa_n: 1, derrame: 0.9 }])
  assert.equal(r.timeline.capas[0].croma.derrame, 0.9)
  assert.equal(r.timeline.capas[0].croma.color, '#00ff00', 'lo que no se cambia se queda')
  r = aplicar(r.timeline, [{ op: 'croma', capa_n: 1, quitar: true }])
  assert.equal(r.timeline.capas[0].croma, undefined)
  assert.equal(aplicar(base(), [{ op: 'croma', capa_n: 1, tolerancia: 0.3 }]).fallos.length, 1, 'sin color la primera vez, avisa')
  assert.equal(validarOperaciones([{ op: 'croma', capa_n: 1, color: 'verde' }]).length, 0, 'un color mal escrito se descarta')
})
ok('zonas tapadas: poner, cambiar, quitar y el tope', () => {
  let r = aplicar(base(), [{ op: 'tapar', clip: 1, x: 0.5, y: 0.4, ancho: 0.2, alto: 0.2 }])
  assert.deepEqual(r.fallos, [])
  assert.equal(r.timeline.clips[0].zonas.length, 1)
  assert.equal(r.timeline.clips[0].zonas[0].modo, 'desenfoque')
  r = aplicar(r.timeline, [{ op: 'tapar', clip: 1, zona_n: 1, modo: 'negro' }])
  assert.equal(r.timeline.clips[0].zonas[0].modo, 'negro')
  assert.equal(r.timeline.clips[0].zonas[0].x, 0.5, 'lo que no se cambia se queda')
  assert.ok(describirTimelineParaAgente(r.timeline, [], 10).includes('zonas tapadas'), 'ver_proyecto las muestra')
  r = aplicar(r.timeline, [{ op: 'tapar', clip: 1, quitar: true }])
  assert.equal(r.timeline.clips[0].zonas, undefined)
  const cuatro = aplicar(base(), [0, 1, 2, 3].map((i) => ({ op: 'tapar', clip: 1, x: 0.1 + i * 0.2, y: 0.5, ancho: 0.1, alto: 0.1 })))
  assert.equal(cuatro.timeline.clips[0].zonas.length, 3)
  assert.equal(cuatro.fallos.length, 1)
  assert.equal(aplicar(base(), [{ op: 'tapar', clip: 1, modo: 'negro' }]).fallos.length, 1, 'sin caja avisa')
})
ok('rampa de velocidad', () => {
  let r = aplicar(base(), [{ op: 'rampa', clip: 2, puntos: [{ en: 6, velocidad: 1 }, { en: 7, velocidad: 0.3 }, { en: 9, velocidad: 1 }] }])
  assert.deepEqual(r.fallos, [])
  assert.equal(r.timeline.clips[1].rampa.length, 3)
  assert.ok(describirTimelineParaAgente(r.timeline, [], 10).includes('rampa de velocidad'))
  assert.equal(aplicar(base(), [{ op: 'rampa', clip: 2, puntos: [{ en: 1, velocidad: 2 }] }]).fallos.length, 1, 'un punto fuera del clip se avisa')
  r = aplicar(r.timeline, [{ op: 'rampa', clip: 2, quitar: true }])
  assert.equal(r.timeline.clips[1].rampa, undefined)
})
ok('audio fino y volumen con claves', () => {
  let r = aplicar(base(), [{ op: 'audio_clip', clip: 2, realce: 0.7, graves: -3, agudos: 2, comprimir: 0.4 }])
  assert.deepEqual(r.fallos, [])
  assert.deepEqual({ realce: r.timeline.clips[1].sonido.realce, graves: r.timeline.clips[1].sonido.graves, agudos: r.timeline.clips[1].sonido.agudos, comprimir: r.timeline.clips[1].sonido.comprimir }, { realce: 0.7, graves: -3, agudos: 2, comprimir: 0.4 })
  r = aplicar(r.timeline, [{ op: 'clave_volumen', clip: 2, en: 6.5, valor: 1 }, { op: 'clave_volumen', clip: 2, en: 8, valor: 0.2 }])
  assert.equal(r.timeline.clips[1].clavesVolumen.length, 2)
  r = aplicar(r.timeline, [{ op: 'clave_volumen', clip: 2, en: 8, quitar: true }])
  assert.equal(r.timeline.clips[1].clavesVolumen.length, 1)
  assert.equal(aplicar(base(), [{ op: 'clave_volumen', clip: 2, en: 1, valor: 1 }]).fallos.length, 1, 'fuera del clip se avisa')
})
ok('color por zonas', () => {
  const r = aplicar(base(), [{ op: 'color', clip: 1, zonaMatiz: 220, zonaSat: 0.5 }])
  assert.deepEqual(r.fallos, [])
  assert.equal(r.timeline.clips[0].ajustes.zonaMatiz, 220)
  assert.equal(r.timeline.clips[0].ajustes.zonaSat, 0.5)
})
ok('capas de ajuste y marcadores', () => {
  let r = aplicar(base(), [{ op: 'ajuste_capa', inicio: 1, duracion: 3, ajustes: { saturacion: 0.4, desenfoque: 0.2 } }])
  assert.deepEqual(r.fallos, [])
  assert.equal(r.timeline.ajustesCapa.length, 1)
  assert.equal(r.timeline.ajustesCapa[0].duracion, 3)
  assert.equal(r.timeline.ajustesCapa[0].ajustes.saturacion, 0.4)
  r = aplicar(r.timeline, [{ op: 'ajuste_capa', ajuste_n: 1, ajustes: { saturacion: 0.8 } }])
  assert.equal(r.timeline.ajustesCapa[0].ajustes.saturacion, 0.8)
  assert.equal(r.timeline.ajustesCapa[0].ajustes.desenfoque, 0.2, 'lo que no se cambia se queda')
  assert.ok(describirTimelineParaAgente(r.timeline, [], 10).includes('Capas de ajuste'))
  r = aplicar(r.timeline, [{ op: 'ajuste_capa', ajuste_n: 1, quitar: true }])
  assert.equal(r.timeline.ajustesCapa, undefined)
  r = aplicar(base(), [{ op: 'marcador', en: 2, nombre: 'gancho', color: 'rojo' }])
  assert.equal(r.timeline.marcadores.length, 1)
  assert.equal(r.timeline.marcadores[0].nombre, 'gancho')
  assert.ok(describirTimelineParaAgente(r.timeline, [], 10).includes('gancho'))
  r = aplicar(r.timeline, [{ op: 'marcador', en: 2.1, quitar: true }])
  assert.equal(r.timeline.marcadores, undefined)
})
ok('un clip pasa a «Encima»', () => {
  const r = aplicar(base(), [{ op: 'clip_a_encima', clip: 1 }])
  assert.equal(r.fallos.length, 0, JSON.stringify(r.fallos))
  assert.ok(!r.timeline.clips.some((c) => c.id === 'c1'), 'el clip ya no está en la pista de video')
  assert.ok(r.timeline.capas.some((c) => c.id === 'capa-c1'), 'ahora es una capa')
  const sonido = aplicar(base(), [{ op: 'clip_a_encima', clip: 2 }])
  assert.equal(sonido.fallos.length, 1, 'con sonido no pasa: hay que quitárselo antes')
})
ok('la rampa no borra capas aunque un punto intermedio acorte la timeline', () => {
  const tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 6, salida: 10 }], textos: [], capas: [{ id: 'k', fuente: 'm1', inicio: 3.5, duracion: 0.4, x: 0.5, y: 0.5, ancho: 0.5 }] }, 10, { m1: 5 })
  const r = aplicar(tl, [{ op: 'rampa', clip: 1, puntos: [{ en: 6, velocidad: 4 }, { en: 7, velocidad: 0.1 }] }])
  assert.equal(r.timeline.capas.length, 1)
})
ok('quitar un marcador toma el más cercano', () => {
  let r = aplicar(base(), [{ op: 'marcador', en: 2 }, { op: 'marcador', en: 2.2 }])
  r = aplicar(r.timeline, [{ op: 'marcador', en: 2.19, quitar: true }])
  assert.deepEqual(r.timeline.marcadores.map((m) => m.t), [2])
})
ok('mover una zona que sigue algo traslada su recorrido', () => {
  const tl = base()
  tl.clips[0].zonas = [{ x: 0.2, y: 0.5, ancho: 0.2, alto: 0.2, modo: 'desenfoque', fuerza: 0.6, recorrido: [{ f: 0, x: 0.2, y: 0.5 }, { f: 3, x: 0.4, y: 0.5 }] }]
  const r = aplicar(tl, [{ op: 'tapar', clip: 1, zona_n: 1, x: 0.3 }])
  assert.deepEqual(r.timeline.clips[0].zonas[0].recorrido.map((p) => p.x), [0.3, 0.5])
})
ok('la rampa redondea cada punto antes de fusionar los cercanos', () => {
  const r = aplicar(base(), [{ op: 'rampa', clip: 2, puntos: [{ en: 7.03449, velocidad: 0.1 }, { en: 7, velocidad: 4 }] }])
  assert.deepEqual(r.timeline.clips[1].rampa, [{ f: 7, v: 4 }])
})
ok('recortar los dos bordes a la vez lleva el clip a un tramo lejano de la fuente', () => {
  let r = aplicar(base(), [{ op: 'recortar_clip', clip: 2, entrada: 1, salida: 3 }])
  assert.deepEqual([r.timeline.clips[1].entrada, r.timeline.clips[1].salida], [1, 3], 'hacia atrás')
  r = aplicar(base(), [{ op: 'recortar_clip', clip: 1, entrada: 7, salida: 9 }])
  assert.deepEqual([r.timeline.clips[0].entrada, r.timeline.clips[0].salida], [7, 9], 'hacia delante')
  r = aplicar(base(), [{ op: 'recortar_clip', clip: 1, entrada: 5, salida: 2 }])
  assert.equal(r.fallos.length, 1, 'al revés se avisa')
  assert.deepEqual([r.timeline.clips[0].entrada, r.timeline.clips[0].salida], [0, 6], 'y no cambia nada')
})
const conFinal = () => {
  const tl = normalizarTimeline({
    clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 6, mudo: true }, { id: 'c2', fuente: 'principal', entrada: 6, salida: 10 }],
    textos: [{ id: 't', texto: 'Fin', inicio: 7, duracion: 3, posicion: 'abajo' }],
    capas: [{ id: 'k', fuente: 'm1', inicio: 8.5, duracion: 1.5, x: 0.5, y: 0.5, ancho: 0.5 }],
    sonidos: [{ id: 's', archivo: 'media/x.wav', nombre: 'x', inicio: 9, duracion: 1, volumen: 1 }]
  }, 10, { m1: 5 })
  assert.equal(tl.capas.length, 1)
  assert.equal(tl.sonidos.length, 1)
  return tl
}
ok('si la timeline se acorta solo a mitad del lote, lo del final sigue entero', () => {
  const r = aplicar(conFinal(), [{ op: 'velocidad', clip: 2, velocidad: 4 }, { op: 'velocidad', clip: 2, velocidad: 1 }])
  assert.deepEqual(r.timeline.capas, conFinal().capas)
  assert.deepEqual(r.timeline.sonidos, conFinal().sonidos)
  assert.equal(r.timeline.textos[0].duracion, 3)
})
ok('si queda más corta de verdad, lo del final se recorta o se va', () => {
  let r = aplicar(conFinal(), [{ op: 'recortar_clip', clip: 2, salida: 9 }])
  assert.ok(Math.abs(r.timeline.capas[0].duracion - 0.5) < 1e-6)
  r = aplicar(conFinal(), [{ op: 'borrar_clip', clip: 2 }])
  assert.equal(r.timeline.capas, undefined)
  assert.equal(r.timeline.sonidos, undefined)
  assert.equal(r.timeline.textos.length, 0)
})
const animado = () => aplicar(base(), [{ op: 'clave', clip: 1, parametro: 'desenfoque', en: 0.5, valor: 0 }, { op: 'clave', clip: 1, parametro: 'desenfoque', en: 1.5, valor: 1 }]).timeline
ok('al cambiar el clip a otro tramo, sus fotogramas clave van con él', () => {
  for (const ops of [
    [{ op: 'recortar_clip', clip: 1, entrada: 6.5, salida: 9.5 }],
    [{ op: 'recortar_clip', clip: 1, salida: 9.5 }, { op: 'recortar_clip', clip: 1, entrada: 6.5 }]
  ]) assert.deepEqual(aplicar(animado(), ops).timeline.clips[0].claves.desenfoque.map((k) => [k.f, k.v]), [[7, 0], [8, 1]])
})
ok('un recorte normal deja las claves en su segundo de la fuente', () => {
  assert.deepEqual(aplicar(animado(), [{ op: 'recortar_clip', clip: 1, entrada: 0.4 }]).timeline.clips[0].claves.desenfoque.map((k) => k.f), [0.5, 1.5])
})
ok('poner en la pista de video un clip de la biblioteca', () => {
  let r = aplicar(base(), [{ op: 'anadir_clip', medio: 'm1', entrada: 1, salida: 3 }])
  assert.deepEqual(r.fallos, [])
  assert.deepEqual(r.timeline.clips.map((c) => c.fuente), ['principal', 'principal', 'm1'])
  assert.deepEqual([r.timeline.clips[2].entrada, r.timeline.clips[2].salida], [1, 3])
  r = aplicar(base(), [{ op: 'anadir_clip', medio: 'm1', entrada: 0, salida: 2, en: 6 }])
  assert.deepEqual(r.timeline.clips.map((c) => c.fuente), ['principal', 'm1', 'principal'])
  r = aplicar(animado(), [{ op: 'anadir_clip', medio: 'm1', entrada: 2, en_lugar_de: 1 }])
  assert.equal(r.timeline.clips.length, 2)
  assert.deepEqual([r.timeline.clips[0].fuente, r.timeline.clips[0].entrada, r.timeline.clips[0].salida], ['m1', 2, 5], 'hasta donde dé el medio')
  assert.deepEqual(r.timeline.clips[0].claves.desenfoque.map((k) => k.f), [2.5, 3.5])
  r = aplicar(base(), [{ op: 'anadir_clip', medio: 'no-existe' }])
  assert.equal(r.fallos.length, 1)
  assert.ok(OPERACIONES_DOC.includes('anadir_clip'))
  const completa = [{ op: 'anadir_clip', medio: 'm1', entrada: 0, salida: 2, en: 6, en_lugar_de: 1 }]
  assert.equal(datosIgnorados(completa, validarOperaciones(completa)).length, 0, 'el MCP entiende todos sus datos')
})
ok('dentro del lote, lo que se borra o se cambia a propósito no vuelve', () => {
  const corta = { op: 'velocidad', clip: 2, velocidad: 2 }
  const larga = { op: 'velocidad', clip: 2, velocidad: 1 }
  let r = aplicar(conFinal(), [{ op: 'borrar_capa', capa_n: 1 }, corta, larga])
  assert.equal(r.timeline.capas?.length ?? 0, 0)
  r = aplicar(conFinal(), [corta, { op: 'cambiar_texto', texto_n: 1, duracion: 0.5 }, larga])
  assert.equal(r.timeline.textos[0].duracion, 0.5)
  r = aplicar(conFinal(), [{ op: 'borrar_tramo', desde: 8, hasta: 10 }, { op: 'anadir_clip', medio: 'm1' }])
  assert.equal(r.timeline.textos[0].duracion, 1)
  assert.equal(r.timeline.capas, undefined)
  r = aplicar(conFinal(), [{ op: 'borrar_clip', clip: 2 }, { op: 'anadir_clip', medio: 'm1', entrada: 0, salida: 4 }])
  assert.deepEqual(r.timeline.capas, conFinal().capas, 'al cambiar el último clip por otro, su capa sigue')
  r = aplicar(conFinal(), [{ op: 'velocidad', clip: 2, velocidad: 4 }])
  assert.match(r.cambios.at(-1), /quedó más corto: quité lo que empezaba después del final/)
})
