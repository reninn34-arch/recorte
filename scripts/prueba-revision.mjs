// La persona recorta, corrige una frase y retoca una capa. Otro agente pide cambiar solo la viñeta.
import assert from 'node:assert/strict'
import { cuadriculaCapas } from '../src/shared/recursos.ts'
import { faseMosaico, vistaTransicion } from '../src/shared/transiciones.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { comandoSolicitado } from '../src/main/modelos.ts'
import { adornosActivos, avisosAdornos, particulasTitulo, muestraOla, muestraTrama, necesitaMotorTitulo } from '../src/shared/efectosTitulo.ts'
import { pintaDeTexto, movimientoDeTexto, ponerPlantillaTexto } from '../src/shared/timeline.ts'
import { validarOperaciones, aplicarOperaciones, ordenAudioLocal, ordenEdicionLocal } from '../src/shared/chat.ts'
import { resolverAjusteLocal } from '../src/shared/edicionlocal.ts'
import { Proyectos } from '../src/main/proyectos.ts'
import { ajustePuntual } from '../src/main/ajustepuntual.ts'
import { historialTurno, medirEntrada } from '../src/main/contextoTurno.ts'
import { redibujarGrafico } from '../src/renderer/src/redibujarGrafico.ts'
import { seMueve } from '../src/main/motor/textosMotor.ts'
import { compararEntrega, respuestaDesfasada, puedeRetroceder } from '../src/shared/revision.ts'
import { describirRetoques } from '../src/shared/retoques.ts'
import { normalizarGrafico } from '../src/shared/grafico.ts'
import { modeloParaRol, modeloParaVideo } from '../src/shared/equipo.ts'
import { separarTitulos } from '../src/shared/titulos.ts'
import { entradaEntera } from '../src/shared/entradaTexto.ts'
import { soloTramo, normalizarTimeline, cambiarTexto, recortarClip, timelineInicial } from '../src/shared/timeline.ts'

{
  const pedido = 'Cambia la promoción', resumen = 'Entregué la versión anterior'
  const mensajes = [{ rol: 'usuario', texto: pedido }, { rol: 'agente', texto: resumen }, { rol: 'usuario', texto: pedido }]
  assert.deepEqual(historialTurno(mensajes, { pedido, resumen }), mensajes.slice(0, 1))
  assert.deepEqual(historialTurno(mensajes, { pedido: pedido + ' hoy', resumen }), mensajes)
  assert.deepEqual(historialTurno(mensajes, { pedido, resumen: 'otro' }), mensajes.slice(0, 2))
  const entrada = medirEntrada(pedido + '\n\n' + pedido)
  assert.equal(entrada.repetidos, 1)
  assert.equal(entrada.bytes, 2 * Buffer.byteLength(pedido) + 2)
  assert.ok(!JSON.stringify(entrada).includes(pedido))
}

// La foto quieta sólo sirve entre la entrada y la salida. La voz marca cada palabra.
{
  const t = { texto: 'La Joya', animacion: 'palabras', tiempos: [0, 1.35], duracion: 2, salida: 'fundido', durSalida: 0.1 }
  assert.ok(seMueve(t, 1.4))
  assert.equal(seMueve(t, 1.6), false)
  assert.ok(seMueve(t, 1.95))
  assert.ok(seMueve({ ...t, animacion: 'pop', durEntrada: 1.8 }, 1.6))
  assert.ok(seMueve({ ...t, animacion: 'maquina' }, 0.01))
  assert.ok(seMueve({ ...t, claves: { x: [{ f: 0, v: 1 }] } }, 1.6))
  assert.ok(seMueve({ ...t, barrido: 0.6, inicioBarrido: 1.4, durBarrido: 0.6 }, 1.6))
}

// La respuesta de un dibujo lento no puede pisar la edición de otra pista ni una corrección más nueva.
{
  const proyecto = { id: 'prueba', source: { width: 1080 }, medios: [{ id: 'viejo', ancho: 540 }] }
  const grafico = { elementos: [], capas: [{ tipo: 'texto', texto: 'Uno' }, { tipo: 'texto', texto: 'Dos' }] }
  const capas = [0, 1].map(i => ({ id: String(i), fuente: 'viejo', ancho: 0.5, grafico: { ...grafico, parte: { grupo: 'g', capa: i } } }))
  const inicial = { ...timelineInicial(3), capas }
  let actual = inicial
  let durante
  const operar = () => redibujarGrafico({ proyecto, capaId: '0', grafico: capas[0].grafico, timeline: () => actual })
  globalThis.window = { recorte: { dibujarGrafico: async (_, g) => {
    if (g.parte.capa === 1) durante()
    return { project: proyecto, grafico: g, ancho: 0.5, medio: 'nuevo-' + g.parte.capa }
  } } }
  try {
    durante = () => { actual = { ...inicial, filtros: { vineta: 0.4 } } }
    const hecho = await operar()
    assert.deepEqual(hecho.timeline.filtros, actual.filtros)
    assert.deepEqual(hecho.timeline.capas.map(c => c.fuente), ['nuevo-0', 'nuevo-1'])
    actual = inicial
    durante = () => { actual = { ...inicial, capas: [capas[0], { ...capas[1], bloqueado: true }] } }
    await assert.rejects(operar, /bloqueada/)
    actual = inicial
    durante = () => { actual = { ...inicial, capas: [capas[0], { ...capas[1], fuente: 'manual' }] } }
    await assert.rejects(operar, /cambió/)
    assert.equal(actual.capas[1].fuente, 'manual')
  } finally {
    delete globalThis.window
  }
}

// Corregir una tilde conserva la entrada, la salida y el diseño tras guardar y reabrir.
{
  const g = { disposicion: 'fila', alinear: 'centro', separacion: 0, margenX: 30, margenY: 6,
    fondo: { color: '#ee2288', color2: '#882244', radio: 15, opacidad: 0.62, borde: 3 },
    elementos: [{ tipo: 'texto', texto: 'PROMOCION', tamano: 60, peso: 700, color: '#ffffff' }] }
  const capa = { id: 'titulo', fuente: 'm', x: 0.5, y: 0.7, inicio: 0, duracion: 2, ancho: 0.5,
    entrada: 'pop', durEntrada: 0.2, salida: 'fundido', durSalida: 0.12, grafico: g }
  const base = { ...timelineInicial(3), capas: [capa] }
  const separar = tl => separarTitulos(tl, [{ id: 'm', ancho: 540 }], 1080, 1920)
  const punto = normalizarTimeline({ ...base, capas: [{ ...capa, grafico: undefined, ancho: 0.018 }] }, 3, { m: 3 })
  assert.equal(punto.capas[0].ancho, 0.018)
  const t = separar(base)
  assert.equal(t.capas.length, 0)
  assert.equal(base.capas.length, 1)
  assert.equal(separar(t), t)
  const guardada = cambiarTexto(t, 'titulo', { texto: 'PROMOCIÓN' })
  const abierta = normalizarTimeline(JSON.parse(JSON.stringify(guardada)), 3)
  assert.deepEqual(abierta.textos[0], { ...t.textos[0], texto: 'PROMOCIÓN' })
  assert.equal(abierta.textos[0].placa.color2, '#882244')
  assert.equal(abierta.textos[0].durSalida, 0.12)
  assert.equal(entradaEntera(abierta.textos[0], 0.21).escala, 1)
  for (const caso of [{ ...base, pistas: { texto: { bloqueada: true } } },
    { ...base, capas: [{ ...capa, bloqueado: true }] },
    { ...base, capas: [{ ...capa, grafico: { ...g, elementos: [...g.elementos, { tipo: 'imagen', medio: 'icono', alto: 60 }] } }] }])
    assert.equal(separar(caso), caso)
}

{
  const ops = validarOperaciones([
    { op: 'anadir_texto', inicio: 0, texto: 'Un *café*', animacion: 'ola', altura_ola: -0.8, fuente_clave: 'gruesa', color_clave: '#46bcff' },
    { op: 'cambiar_texto', texto_n: 1, dur_entrada: 1.5, desenfoque_ola: 0.2 },
    { op: 'cambiar_texto', texto_n: 1, texto: 'Otra *mañana*' }
  ])
  const entrega = aplicarOperaciones(timelineInicial(3), ops, { duracionFuente: 3 })
  assert.deepEqual(entrega.fallos, [])
  const tl = normalizarTimeline(JSON.parse(JSON.stringify(entrega.timeline)), 3)
  const t = tl.textos[0]
  assert.equal(t.texto, 'Otra *mañana*')
  assert.equal(t.animacion, 'ola')
  assert.equal(t.fuenteClave, 'gruesa')
  assert.equal(t.colorClave, '#46bcff')
  assert.equal(t.alturaOla, -0.8)
  assert.equal(t.desenfoqueOla, 0.2)
  assert.equal(t.durEntrada, 1.5)
  assert.ok(necesitaMotorTitulo(t) && seMueve(t, 1.45) && !seMueve(t, 1.51))
  const corto = soloTramo(tl, 0.5, 1).textos[0]
  assert.deepEqual(muestraOla(corto, 0.25, 5, 10), muestraOla(t, 0.75, 5, 10))
  assert.ok(muestraOla(t, 0.75, 5, 10).blur > 0)
  assert.equal(muestraOla(t, 1.6, 9, 10).opacidad, 1)
  const otro = ponerPlantillaTexto(cambiarTexto(tl, t.id, { texto: 'Más *ritmo*', animacion: undefined, fuenteClave: undefined }), t.id, pintaDeTexto(t), movimientoDeTexto(t)).textos[0]
  assert.equal(otro.texto, 'Más *ritmo*')
  assert.equal(otro.fuenteClave, 'gruesa')
  assert.equal(otro.animacion, 'ola')
  assert.equal(otro.alturaOla, -0.8)
  console.log('Ola por letra, segunda fuente, edición, intervalo y plantilla ✓')
}

{
  const capas = ['a', 'b', 'c'].map((id, i) => ({ id, fuente: id, x: 0.5, y: 0.5, ancho: 1, inicio: 0.1*i, duracion: 2, pista: i + 1 }))
  const tl = { ...timelineInicial(3), capas }
  const medios = capas.map(({ id }) => ({ id, ancho: 1920, alto: 1080 }))
  const ordenar = base => cuadriculaCapas(base, ['a','b','c'], medios, 16/9, 2, true)
  const grid = ordenar(tl)
  assert.deepEqual(grid.capas.map(c => [c.x, c.y]), [[0.25,0.25],[0.75,0.25],[0.5,0.75]])
  assert.ok(grid.capas.every((c, i) => c.entrada === 'pop' && c.inicio === capas[i].inicio && c.pista === capas[i].pista))
  assert.equal(tl.capas[0].ancho, 1)
  assert.throws(() => ordenar({ ...tl, pistas: { encima: { bloqueada: true } } }), /desbloqueadas/)
  assert.throws(() => ordenar({ ...tl, capas: [{ ...capas[0], inicio: 2.5 }, ...capas.slice(1)] }), /coincidir/)
  for (const [w, h] of [[1080,1920], [1920,1080], [800,800]]) {
    const { columnas, filas } = vistaTransicion('mosaico-azul', 0.5, w, h).entra.mosaico
    for (let x = 0; x < columnas; x++) for (let y = 0; y < filas; y++) {
      assert.ok(faseMosaico(x, y, columnas, filas, 0) < 0)
      assert.ok(faseMosaico(x, y, columnas, filas, 1) >= 0.11)
    }
  }
  console.log('Cuadrícula editable y transición de mosaico en tres formatos ✓')
}

{
  const ops = validarOperaciones([
    { op: 'anadir_texto', inicio: 0, texto: 'este\ntexto', animacion: 'trama', densidad_puntos: 16, dur_entrada: 0.9, fuente_clave: 'normal' },
    { op: 'cambiar_texto', texto_n: 1, fuente: 'coiny', salida: 'fundido', dur_salida: 0.4, texto: 'esta\ncanción' }
  ])
  const entrega = aplicarOperaciones(timelineInicial(3), ops, { duracionFuente: 3 })
  assert.deepEqual(entrega.fallos, [])
  const tl = normalizarTimeline(JSON.parse(JSON.stringify(entrega.timeline)), 3)
  const t = tl.textos[0]
  assert.equal(t.texto, 'esta\ncanción')
  assert.equal(t.animacion, 'trama')
  assert.equal(t.fuente, 'coiny')
  assert.equal(t.fuenteClave, 'normal')
  assert.equal(movimientoDeTexto(t).densidadPuntos, 16)
  assert.ok(necesitaMotorTitulo(t) && seMueve(t, 0.4) && !seMueve(t, 1.5) && seMueve(t, 2.8))
  const inicio = muestraTrama(t, 0.2, 0, false)
  assert.ok(inicio.radio > 0 && inicio.radio < 1)
  // El dibujo se sostiene dos o tres fotogramas a 30 fps sin parpadear.
  const primera = (f) => muestraTrama(t, f / 30, 0, false)
  assert.deepEqual(primera(2), primera(4))
  assert.ok(primera(4).radio < primera(5).radio && primera(5).radio < primera(7).radio)
  assert.equal(primera(4).opacidad, primera(7).opacidad)
  assert.equal(primera(12).radio, 1)
  const corta = { ...t, durEntrada: 0.1 }
  assert.ok(muestraTrama(corta, 0.03, 0, false).radio < 1)
  assert.equal(muestraTrama(corta, 0.05, 0, false).radio, 1)
  assert.ok(muestraTrama(corta, 0.05, 1, false).radio < 1)
  for (let f = 0; f < 90; f++) {
    for (const posicion of [0, 0.25, 0.5, 0.75, 1]) {
      const letra = muestraTrama(t, f / 30, posicion, false)
      if (letra.radio < 1) assert.equal(letra.color, 0, 'los puntos del titular son blancos')
      if (f >= 81) assert.equal(letra.radio, 1, 'el disuelto no reconstruye los puntos')
    }
  }
  assert.equal(muestraTrama(t, 0.1, 0, true).color, 1)
  assert.equal(muestraTrama(t, 0.2, 1, false).opacidad, 0)
  assert.equal(muestraTrama(t, 1, 1, false).radio, 1)
  assert.equal(muestraTrama(t, 1, 1, true).color, 0)
  assert.equal(muestraTrama(t, 1, 1, false).color, 1)
  assert.ok(muestraTrama(t, 2.8, 1, false).opacidad < muestraTrama(t, 2.8, 0, false).opacidad)
  const recorte = soloTramo(tl, 0.5, 1.2).textos[0]
  assert.deepEqual(muestraTrama(recorte, 0.125, 0.65, false), muestraTrama(t, 0.625, 0.65, false))
  console.log('Trama de puntos editable, color, salida inversa y recorte ✓')
}

// Los efectos se calculan con el reloj del proyecto y sobreviven a una corrección del texto.
{
  const ops = validarOperaciones([
    { op: 'anadir_texto', inicio: 0, texto: 'ÑANDÚ', animacion: 'cascada', confeti: 180, caja: '#ff0099', placa: { radio: 0.2 } },
    { op: 'cambiar_texto', texto_n: 1, barrido: 0.45, inicio_barrido: 1, dur_barrido: 0.5 },
    { op: 'cambiar_texto', texto_n: 1, texto: 'ÑANDÚS' }
  ])
  const entrega = aplicarOperaciones(timelineInicial(3), ops, { duracionFuente: 3 })
  assert.deepEqual(entrega.fallos, [])
  const t = normalizarTimeline(JSON.parse(JSON.stringify(entrega.timeline)), 3).textos[0]
  const audio = { inicio: 0, duracion: 3, desde: 0.5, sale: 0.3 }
  const recorte = soloTramo({ ...entrega.timeline, voces: [audio], sonidos: [audio] }, 1, 1.6)
  for (const pieza of [recorte.voces[0], recorte.sonidos[0]]) {
    assert.equal(pieza.desde, 1.5)
    assert.ok(Math.abs(pieza.duracion - 0.6) < 1e-6)
    assert.equal(pieza.sale, undefined)
  }
  assert.equal(adornosActivos(recorte.textos[0], 0.55), false)
  assert.equal(recorte.textos[0].relojEfectos.pasado, 1)
  assert.equal(t.confeti, 64)
  assert.equal(t.animacion, 'cascada')
  assert.equal(t.placa.radio, 0.2)
  assert.equal(t.texto, 'ÑANDÚS')
  assert.equal(t.barrido, 0.45)
  assert.equal(adornosActivos(t, 0.95), false)
  assert.equal(adornosActivos(t, 1.2), true)
  assert.equal(adornosActivos(t, 1.6), false)
  assert.deepEqual(particulasTitulo(19, 0.35), particulasTitulo(19, 0.35))
  assert.notDeepEqual(particulasTitulo(19, 0.35), particulasTitulo(19, 0.6))
  assert.deepEqual(particulasTitulo(19, 1), [])
  const capas = Array.from({length: 5}, () => ({ inicio: 0, ancho: 0.018, fuente: 'punto', entrada: 'pop' }))
  const imagenes = new Set(['punto'])
  const repetidos = Array.from({length: 4}, (_, inicio) => ({ inicio, duracion: 1, animacion: 'pop' }))
  assert.match(avisosAdornos({ textos: repetidos }, imagenes)[0], /misma entrada/)
  assert.deepEqual(avisosAdornos({ textos: repetidos.map(t => ({ ...t, subtitulo: true })) }, imagenes), [])
  assert.match(avisosAdornos({ textos: [{ inicio: 2, duracion: 1, durEntrada: 0.8, durSalida: 0.5 }] }, imagenes)[0], /leerlo/)
  assert.equal(avisosAdornos({ textos: [t], capas }, imagenes).length, 1)
  assert.equal(avisosAdornos({ textos: [t], capas: capas.map(c => ({...c, fin: { x: 1 }})) }, imagenes).length, 0)
}

const dir = mkdtempSync(join(tmpdir(), 'obsicut-revision-'))
try {
  const proyectos = new Proyectos(dir)
  const id = 'serie'
  const grafico = normalizarGrafico({ lienzo: { ancho: 400, alto: 110 }, capas: [
    { tipo: 'forma', forma: 'pildora', x: 200, y: 55, ancho: 390, alto: 100 },
    { tipo: 'texto', x: 200, y: 55, texto: 'QUITO', tamano: 58 }
  ] })
  const base = {
    ...timelineInicial(3),
    clips: [0, 1].map(n => ({ id: 'c' + n, fuente: 'principal', entrada: 1.5 * n, salida: 1.5 * (n + 1) })),
    textos: [{ id: 't', inicio: 0, duracion: 1, subtitulo: true, texto: 'El ano pasado', posicion: 'abajo' }],
    capas: [{ id: 'g', grafico, fuente: 'logo', x: 0.5, y: 0.3, ancho: 0.6, inicio: 0, duracion: 1 }]
  }
  assert.deepEqual(ordenAudioLocal('Mueve el sonido 2 al segundo 1,25.'), { op: 'cambiar_sonido', sonido_n: 2, inicio: 1.25 })
  assert.deepEqual(ordenAudioLocal('Pon el volumen del sonido 3 al 55%'), { op: 'cambiar_sonido', sonido_n: 3, volumen: 0.55 })
  assert.deepEqual(ordenAudioLocal('Pon el volumen de la música al 20 %'), { op: 'musica', volumen: 0.2 })
  assert.deepEqual(ordenAudioLocal('Silencia la música'), { op: 'pista', pista: 'musica', oculta: true })
  assert.deepEqual(ordenAudioLocal('Mueve la voz 1 al segundo 2'), { op: 'cambiar_voz', voz_n: 1, inicio: 2 })
  assert.equal(ordenAudioLocal('silencia la música y cambia la voz'), undefined)
  assert.equal(ordenAudioLocal('si puedes silencia la música'), undefined)
  const conTitulo = { ...base, textos: [{ id: 'titulo', texto: '¡Hola!' }, ...base.textos] }
  assert.deepEqual(ordenEdicionLocal('Cambia el subtítulo 1 por «¡Qué año!»', conTitulo, 25), { op: 'cambiar_texto', texto_n: 2, texto: '¡Qué año!' })
  assert.deepEqual(ordenEdicionLocal('Divide en el segundo 1,05', base, 25), { op: 'dividir', en: 1.04 })
  assert.deepEqual(ordenEdicionLocal('Pon el zoom del clip 1 al 125%', base, 24), { op: 'zoom', clip: 1, zoom: 1.25 })
  assert.deepEqual(ordenEdicionLocal('Silencia el clip 2', base, 24), { op: 'sonido_clip', clip: 2, sonido: false })
  assert.deepEqual(ordenEdicionLocal('Activa el audio del clip 1', base, 24), { op: 'sonido_clip', clip: 1, sonido: true })
  assert.equal(ordenEdicionLocal('Divide en el segundo 1 y pon un texto', base, 24), undefined)
  const protegido = structuredClone(base)
  protegido.pistas = { video: { bloqueada: true } }
  protegido.textos[0].bloqueado = true
  protegido.capas[0].bloqueado = true
  const libre = { op: 'anadir_texto', inicio: 0.5, texto: 'Nuevo' }
  for (const op of [
    { op: 'dividir', en: 0.7 }, { op: 'pista', pista: 'video', bloqueada: false },
    { op: 'cambiar_texto', texto_n: 1, texto: 'Cambiado' }, { op: 'borrar_texto', texto_n: 1 },
    { op: 'borrar_capa', capa_n: 1 }
  ]) {
    const resultado = aplicarOperaciones(structuredClone(protegido), [libre, op], { duracionFuente: 3 })
    assert.match(resultado.fallos.join(' '), /No se aplicó el lote/, op.op)
    assert.deepEqual(resultado.timeline, protegido)
    assert.deepEqual(resultado.cambios, [])
  }
  assert.equal(aplicarOperaciones(protegido, [libre], { duracionFuente: 3 }).timeline.textos.length, 2)
  proyectos.create({
    id, name: 'Serie', timeline: base, source: { duration: 3, width: 540, height: 960, fps: 30, path: 'test.mp4' },
    medios: [{ id: 'logo', tipo: 'imagen', ruta: 'logo.png' }], brand: {}, salidaAceptada: 'v1.mp4'
  })
  // Cortes y gráfico manuales, subtítulo con tiempos y música con fundidos y ducking.
  const puntual = { ...base, clips: [base.clips[0], { ...base.clips[1], salida: 16, ajustes: { contraste: 1.1 } }],
    textos: [base.textos[0], { ...base.textos[0], id: 'fin', inicio: 12, texto: 'EDICION en Quito', tiempos: [0, 0.4, 0.6] }],
    musica: { archivo: 'media/tema.wav', nombre: 'Tema', volumen: 0.37, ducking: true, entra: 0.4, sale: 0.8 } }
  proyectos.create({ ...proyectos.abrir(id), id: 'puntual', timeline: puntual, source: { ...proyectos.abrir(id).source, duration: 16 } })
  const anterior = proyectos.abrir('puntual')
  const inicio = anterior.timeline
  assert.ok(inicio.musica && inicio.textos.length === 2)
  const tilde = 'Corrige solo la tilde del subtítulo de 0:12'
  const volumen = 'Baja solo la música al 20 %'
  const orden = (t, tl = inicio, elegido) => resolverAjusteLocal(t, tl, 30, elegido)
  const aplicar = (t, tl = inicio) => aplicarOperaciones(tl, orden(t, tl).operaciones, { duracionFuente: 16 })
  const esperado = structuredClone(inicio)
  esperado.textos[1].texto = 'EDICIÓN en Quito'
  assert.deepEqual(aplicar(tilde).timeline, esperado)
  {
    const salida = 'salidas/prueba.mp4'
    const c = { agente: { resultado: {} }, proyectoEditor: 'chat-creacion', salida, editorSalida: salida }
    const local = pedido => ajustePuntual(c, pedido, new Proyectos(dir))
    const abrir = () => new Proyectos(dir).abrir(c.proyectoEditor)
    const inicial = { ...anterior, id: c.proyectoEditor, salidaAceptada: salida }
    proyectos.create(inicial)
    assert.equal(local('Haz otra versión con otro ritmo'), null)
    for (const pedido of ['Cambia solo la iluminación de esta escena 3D', 'Cambia solo ese texto', 'Corrige la tilde del subtítulo de 0:14']) {
      assert.equal(local(pedido).proyecto, undefined)
      assert.deepEqual(abrir(), inicial)
    }
    assert.deepEqual(local(tilde).proyecto.timeline, esperado)
    assert.deepEqual(abrir().antesDelAgente, inicio)
    assert.deepEqual(abrir().timeline, esperado)
    const conMusica = { ...esperado, musica: { ...esperado.musica, volumen: 0.2 } }
    assert.deepEqual(local(volumen).proyecto.timeline, conMusica)
    assert.deepEqual(abrir().timeline, conMusica)
    const guardado = abrir()
    proyectos.guardarEdicion({ ...guardado, timeline: guardado.antesDelAgente })
    assert.deepEqual(abrir().timeline, esperado)
    proyectos.save({ ...abrir(), timelinePendiente: inicio })
    assert.equal(local(volumen).proyecto, undefined)
    assert.deepEqual(abrir().timeline, esperado)
  }
  assert.equal(orden('Corrige la tilde del subtítulo seleccionado', inicio, { tipo: 'texto', id: 'fin' }).operaciones[0].texto_n, 2)
  const solapado = { ...inicio, textos: [...inicio.textos, { ...inicio.textos[1], id: 'otro' }] }
  assert.equal(orden(tilde, solapado).ok, false)
  assert.equal(orden(tilde, solapado, { tipo: 'texto', id: 'otro' }).operaciones[0].texto_n, 3)
  assert.equal(orden(tilde, esperado).ok, false)
  assert.equal(orden('Corrige solo la tilde del subtítulo de 0:13').ok, false)
  const bloqueado = structuredClone(inicio)
  bloqueado.textos[1].bloqueado = true
  assert.deepEqual(aplicar(tilde, bloqueado).timeline, bloqueado)
  assert.ok(aplicar(tilde, bloqueado).fallos.length)
  for (const pedido of ['Cambia solo la iluminación de esta escena 3D', 'Cambia solo ese texto']) {
    assert.equal(orden(pedido).ok, false)
    assert.deepEqual(orden(pedido).operaciones, [])
  }
  assert.equal(orden('Crea un vídeo como el anterior'), null)
  const luz = structuredClone(inicio)
  luz.clips[1].ajustes.exposicion = 0.5
  assert.deepEqual(aplicar('Pon la exposición del clip 2 a +0,5 EV').timeline, luz)
  proyectos.guardarEdicion({ ...anterior, timeline: aplicar(tilde).timeline }, undefined, 'chat')
  const trasTilde = new Proyectos(dir).abrir('puntual')
  assert.deepEqual(trasTilde.timeline, esperado)
  assert.deepEqual(trasTilde.antesDelAgente, inicio)
  const trasVolumen = aplicar(volumen, trasTilde.timeline)
  esperado.musica.volumen = 0.2
  assert.deepEqual(trasVolumen.timeline, esperado)
  proyectos.guardarEdicion({ ...trasTilde, timeline: trasVolumen.timeline }, undefined, 'chat')
  const leer = new Proyectos(dir).abrir('puntual')
  assert.deepEqual(leer.timeline, esperado)
  assert.deepEqual(leer.antesDelAgente, trasTilde.timeline)
  assert.deepEqual(proyectos.guardarEdicion({ ...leer, timeline: leer.antesDelAgente }).timeline, trasTilde.timeline)
  const vieja = proyectos.abrir(id)
  const manual = structuredClone(base)
  manual.capas[0].grafico.capas[1].texto = 'CUENCA'
  const notas = describirRetoques(base, manual, { medio: f => f, archivo: f => f })
  assert.match(notas.join(' '), /CUENCA/)
  const tl = cambiarTexto(recortarClip(manual, 'c0', 'salida', 1.2, 3), 't', { texto: 'El año pasado, ¡sí!' })
  const p = proyectos.guardarEdicion({ ...vieja, timeline: tl })
  assert.throws(() => proyectos.guardarEdicion(vieja), /cambió/)
  assert.throws(() => proyectos.guardarCambioAgente(vieja, vieja), /cambió/)
  const nueva = { ...structuredClone(base), filtros: { vineta: 0.3 } }
  nueva.clips[0].id = 'otro-id'
  p.timelinePendiente = nueva
  p.entregaPendiente = { id: 'n', version: 2, salida: 'v2.mp4', base }
  proyectos.save(p)
  const alDia = proyectos.guardarEdicion({ ...p, timelinePendiente: undefined, entregaPendiente: undefined })
  assert.deepEqual(alDia.timelinePendiente, nueva)
  assert.throws(() => proyectos.guardarEdicion(alDia, { id: 'pasada', accion: 'mantener' }), /otra entrega/)
  const r = proyectos.guardarEdicion(alDia, { id: 'n', accion: 'combinar' })
  const reabierto = new Proyectos(dir).abrir(id)
  assert.deepEqual(reabierto.timeline, { ...reabierto.antesDelAgente, filtros: { vineta: 0.3 } })
  assert.equal(reabierto.timeline.clips[0].salida, 1.2)
  assert.equal(reabierto.timeline.textos[0].texto, 'El año pasado, ¡sí!')
  assert.equal(reabierto.timeline.capas[0].grafico.capas[1].texto, 'CUENCA')
  assert.equal(reabierto.salidaAceptada, 'v2.mp4')
  assert.equal(reabierto.timelinePendiente, undefined)
  assert.throws(() => proyectos.guardarEdicion(p), /cambió/)
  const conflicto = compararEntrega(base, { ...tl, filtros: { vineta: 0.9 } }, nueva)
  assert.equal(conflicto.combinada.filtros.vineta, 0.9)
  assert.ok(conflicto.conflictos.includes('viñeta'))
  const fraseFinal = { ...base, textos: [{ ...base.textos[0], inicio: 2, texto: '¡Última frase!' }] }
  const corta = { ...nueva, clips: [base.clips[0]] }
  const protegida = compararEntrega(base, fraseFinal, corta)
  assert.ok(protegida.conflictos.includes('montaje'))
  assert.equal(protegida.combinada.clips.length, 2)
  assert.equal(protegida.combinada.filtros.vineta, 0.3)
  assert.equal(compararEntrega(base, base, corta).combinada.clips.length, 1)
  assert.equal(respuestaDesfasada(id, tl, { proyecto: p, timeline: structuredClone(tl) }), false)
  assert.equal(respuestaDesfasada(id, tl, { proyecto: p, timeline: nueva }), true)
  assert.equal(respuestaDesfasada(id, tl, { proyecto: { id: 'otro' }, timeline: tl }), true)
  assert.equal(respuestaDesfasada(id, tl, null), true)
  const preguntas = [{ rol: 'usuario', antes: base }, { rol: 'agente', id: 'primera', cambios: ['Corte'] }]
  const registro = new Map([['primera', tl]])
  assert.ok(puedeRetroceder(preguntas, registro, tl))
  assert.ok(!puedeRetroceder(preguntas, registro, manual))
  assert.ok(!puedeRetroceder(preguntas, new Map(), tl))
  assert.ok(!puedeRetroceder([...preguntas, { rol: 'usuario', antes: manual }], registro, manual))
  const deshecha = proyectos.guardarEdicion({ ...reabierto, timeline: reabierto.antesDelAgente })
  assert.equal(deshecha.salidaAceptada, 'v1.mp4')
  assert.notEqual(deshecha.revisionAgente, deshecha.revisionEdicion)
  const rehecha = proyectos.guardarEdicion({ ...deshecha, timeline: reabierto.timeline })
  assert.equal(rehecha.salidaAceptada, 'v2.mp4')
  assert.equal(rehecha.revisionAgente, rehecha.revisionEdicion)
  for (const accion of ['mantener', 'reemplazar']) {
    const actual = proyectos.abrir(id)
    actual.entregaPendiente = { id: 'plana', version: 3, salida: 'v3.mp4', aviso: 'Un solo clip' }
    actual.timelinePendiente = timelineInicial(3)
    proyectos.save(actual)
    assert.throws(() => proyectos.guardarEdicion(actual, { id: 'plana', accion: 'combinar' }), /base completa/)
    proyectos.guardarEdicion(actual, { id: 'plana', accion })
    const leido = proyectos.abrir(id)
    assert.equal(leido.timelinePendiente, undefined)
    if (accion === 'mantener') assert.deepEqual(leido.timeline, r.timeline)
    else {
      assert.equal(leido.timeline.clips.length, 1)
      assert.deepEqual(leido.antesDelAgente, r.timeline)
    }
  }
  const previaChat = proyectos.abrir(id)
  const respuestaChat = { ...previaChat, timeline: { ...previaChat.timeline, filtros: { vineta: 0.67 } } }
  proyectos.guardarEdicion(respuestaChat, undefined, 'chat')
  const trasChat = new Proyectos(dir).abrir(id)
  assert.deepEqual(trasChat.antesDelAgente, previaChat.timeline)
  assert.equal(trasChat.revisionAgente, trasChat.revisionEdicion)
  assert.throws(() => proyectos.guardarEdicion(respuestaChat, undefined, 'chat'), /cambió/)
  assert.deepEqual(proyectos.guardarEdicion({ ...trasChat, timeline: trasChat.antesDelAgente }).timeline, previaChat.timeline)
  console.log('Guardado, gráfico, retoques, aceptación, rechazo, conflictos y recuperación ✓')
  assert.equal(modeloParaVideo('claude -p', false, true).orden, 'claude -p --model sonnet')
  assert.equal(modeloParaVideo('claude -p', false, false).orden, 'claude -p')
  assert.equal(modeloParaVideo('codex exec', false, true).orden, 'codex exec')
  assert.equal(modeloParaVideo('claude -p --model opus', false, true).orden, 'claude -p --model opus')
  assert.equal(modeloParaRol('maximo', true, true), undefined)
  assert.equal(modeloParaRol('maximo', false, true), 'sonnet')
  assert.equal(modeloParaRol('rapido', false, true), 'haiku')
  const pedido = { agente: 'claude', modelo: 'sonnet' }
  const claude = { id: 'claude', instalado: true, conectado: true, nombre: 'Claude Code', comando: 'claude -p' }
  assert.equal(comandoSolicitado(pedido, pedido, claude), 'claude -p --model sonnet')
  assert.throws(() => comandoSolicitado(pedido, pedido, { ...claude, conectado: false }), /Conéctalo/)
  assert.throws(() => comandoSolicitado(pedido, pedido, { ...claude, id: 'codex' }), /Conéctalo/)
  assert.throws(() => comandoSolicitado(pedido, { agente: 'claude' }, claude), /catálogo/)
  assert.throws(() => comandoSolicitado({ ...pedido, esfuerzo: 'high' }, pedido, claude), /esfuerzo/)
  console.log('Preferencia de consumo y elección explícita de modelo ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
