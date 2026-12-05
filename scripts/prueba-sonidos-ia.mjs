// «Sonidos con IA» (src/main/sonidosia.ts): sin earshot instalado todo dice cómo activarlo; los sonidos de Recorte se encuentran
// por su id (y un id raro nunca sale de la carpeta); con earshot (RECORTE_EARSHOT_PAQUETES = una carpeta con earshot y librosa
// instalados con `pip install --target`) se busca, crea, mide, lista y borra de verdad. npm run prueba:sonidos-ia
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const datos = mkdtempSync(join(tmpdir(), 'recorte-sonidos-ia-'))
process.env.RECORTE_USERDATA = datos
const S = await import('../src/main/sonidosia.ts')

try {
  // 1. Sin earshot.
  assert.deepEqual(S.estadoSonidosIA(), { crear: false, oir: false })
  for (const r of [
    await S.buscarSonidosIA('door'),
    await S.crearSonidoIA({ nombre: 'Puerta', tipo: 'objeto', para: 'un final', sonido: 'door/shut' }),
    await S.oirSonidoIA('whoosh')
  ]) {
    assert.equal(r.ok, false)
    assert.match(r.texto, /Sonidos con IA no está activo.*Ajustes/)
  }
  console.log('sin earshot: dice cómo activarlo ✓')

  // 2. Los sonidos de Recorte se encuentran por su id; lo demás, no.
  assert.ok(S.rutaSonidoPorId('whoosh')?.ruta.endsWith('whoosh.wav') && existsSync(S.rutaSonidoPorId('whoosh').ruta))
  assert.equal(S.rutaSonidoPorId('../../etc/passwd'), null)
  assert.equal(S.rutaSonidoPorId('no-existe'), null)
  assert.ok(!S.rutaSonidoPropio('../../x').includes('..'))
  assert.match(S.textoSonidosDisponibles(), /Transiciones:\n {2}whoosh:/)
  assert.deepEqual(S.listarSonidosPropios(), [])
  console.log('los de Recorte por su id, y un id raro no sale de la carpeta ✓')

  // 3. Con earshot de verdad (si está).
  const paquetes = process.env.RECORTE_EARSHOT_PAQUETES
  if (!paquetes || !existsSync(join(paquetes, 'earshot'))) {
    console.log('con earshot: se salta (sin RECORTE_EARSHOT_PAQUETES)')
  } else {
    mkdirSync(join(datos, 'sonidos-ia'), { recursive: true })
    symlinkSync(paquetes, S.carpetaPaquetesIA(), 'dir')
    assert.equal(S.estadoSonidosIA().crear, true)
    assert.equal(S.estadoSonidosIA().oir, false)

    const b = await S.buscarSonidosIA('door shut')
    assert.equal(b.ok, true, b.texto)
    assert.match(b.texto, /door\/shut/)
    assert.equal((await S.buscarSonidosIA('zzzqqq')).ok, true)

    // Las dos formas de pedirlo, los nombres que chocan con uno de Recorte y un tipo que no existe.
    const malo = await S.crearSonidoIA({ nombre: 'X', tipo: 'otro', para: 'x', sonido: 'door/shut' })
    assert.equal(malo.ok, false)
    assert.equal((await S.crearSonidoIA({ nombre: 'X', tipo: 'objeto', para: 'x' })).ok, false)
    assert.equal((await S.crearSonidoIA({ nombre: 'X', tipo: 'objeto', para: 'x', sonido: '../x' })).ok, false)
    const a = await S.crearSonidoIA({ nombre: 'Puerta pesada', tipo: 'objeto', para: 'una etapa que se cierra', sonido: 'door/shut' })
    assert.equal(a.ok, true, a.texto)
    assert.equal(a.id, 'puerta-pesada')
    const c = await S.crearSonidoIA({ nombre: 'Whoosh', tipo: 'transicion', para: 'un pase', pedido: 'a fast whoosh', variante: 5 })
    assert.equal(c.ok, true, c.texto)
    assert.equal(c.id, 'whoosh-2', 'el nombre de uno de Recorte no se pisa')
    const lista = S.listarSonidosPropios()
    assert.deepEqual(lista.map((s) => s.id).sort(), ['puerta-pesada', 'whoosh-2'])
    assert.ok(lista.every((s) => s.duracion > 0 && existsSync(S.rutaSonidoPropio(s.id))))
    assert.ok(S.rutaSonidoPorId('puerta-pesada'))
    assert.match(S.textoSonidosDisponibles(), /puerta-pesada \(creado con IA/)

    const o = await S.oirSonidoIA('puerta-pesada', 'a door closing')
    assert.equal(o.ok, true, o.texto)
    assert.match(o.texto, /LUFS/)
    assert.match(o.texto, /Oír con IA/, 'sin los modelos, dice cómo activarlos')

    assert.equal(S.borrarSonidoPropio('whoosh'), false, 'los de Recorte no se borran')
    assert.equal(S.borrarSonidoPropio('whoosh-2'), true)
    assert.deepEqual(S.listarSonidosPropios().map((s) => s.id), ['puerta-pesada'])
    console.log('con earshot: busca, crea (dos formas), mide, lista y borra ✓')
  }
  console.log('sonidos con IA ✓')
} finally {
  rmSync(datos, { recursive: true, force: true })
}
