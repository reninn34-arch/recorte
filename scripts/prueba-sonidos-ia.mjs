// «Sonidos con IA» (src/main/sonidosia.ts): sin earshot instalado todo dice cómo activarlo; los sonidos de Recorte se encuentran
// por su id (y un id raro nunca sale de la carpeta); con earshot (RECORTE_EARSHOT_PAQUETES = una carpeta con earshot y librosa
// instalados con `pip install --target`) se busca, crea, mide, lista y borra de verdad. npm run prueba:sonidos-ia
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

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
    // Carpeta propia de la prueba con un enlace por cada paquete: las marcas se escriben aquí, nunca en la carpeta externa.
    mkdirSync(S.carpetaPaquetesIA(), { recursive: true })
    for (const nombre of readdirSync(paquetes)) {
      if (nombre.startsWith('.listo-')) continue
      // torch y transformers van a la carpeta de «oír», como en la app.
      const aOir = nombre === 'torch' || nombre === 'transformers'
      if (aOir) mkdirSync(S.carpetaPaquetesOirIA(), { recursive: true })
      symlinkSync(resolve(paquetes, nombre), join(aOir ? S.carpetaPaquetesOirIA() : S.carpetaPaquetesIA(), nombre))
    }
    const menorAhora = await S.versionMenorPython()
    assert.ok(menorAhora, 'sabe qué versión de Python es')
    // Sin la marca de «instalación terminada», no cuenta como instalado (una cortada a medias se repite).
    assert.equal(S.estadoSonidosIA().crear, false)
    writeFileSync(S.marcaInstalacionIA('crear'), 'ok')
    assert.equal(S.estadoSonidosIA().crear, true)
    // «Oír» solo si la carpeta de prueba trae también torch y transformers (y su marca).
    const conModelos = existsSync(join(paquetes, 'torch')) && existsSync(join(paquetes, 'transformers'))
    assert.equal(S.estadoSonidosIA().oir, false, 'sin la marca, oír no está listo')
    if (conModelos) writeFileSync(S.marcaInstalacionIA('oir'), S.textoMarcaIA(menorAhora))
    assert.equal(S.estadoSonidosIA().oir, conModelos)

    // La marca anota con qué Python se instaló: con otro, o sin versión, no cuenta como instalado.
    writeFileSync(S.marcaInstalacionIA('crear'), S.textoMarcaIA('3.11'))
    assert.equal(S.estadoSonidosIA('3.11').crear, true)
    assert.equal(S.estadoSonidosIA('3.13').crear, false)
    writeFileSync(S.marcaInstalacionIA('crear'), 'ok')
    assert.equal(S.estadoSonidosIA('3.13').crear, false)
    assert.equal(S.estadoSonidosIA().crear, true)
    assert.equal(S.menorPython('Python 3.11.5'), '3.11')
    // Con el Python de verdad (el de esta prueba) y su marca, está listo; con una marca de otro Python, no.
    writeFileSync(S.marcaInstalacionIA('crear'), S.textoMarcaIA('2.7'))
    assert.equal((await S.estadoActualIA()).crear, false)
    writeFileSync(S.marcaInstalacionIA('crear'), S.textoMarcaIA(menorAhora))
    assert.equal((await S.estadoActualIA()).crear, true)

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
    // Dos pedidos a la vez con el mismo nombre: cada uno con su id y su audio, sin pisarse.
    const [d1, d2] = await Promise.all([
      S.crearSonidoIA({ nombre: 'Golpe seco', tipo: 'impacto', para: 'un golpe', sonido: 'thump/soft' }),
      S.crearSonidoIA({ nombre: 'Golpe seco', tipo: 'impacto', para: 'un golpe', sonido: 'thump/soft', variante: 9 })
    ])
    assert.ok(d1.ok && d2.ok, `${d1.texto} / ${d2.texto}`)
    assert.notEqual(d1.id, d2.id, 'ids distintos aunque lleguen a la vez')
    assert.ok(S.borrarSonidoPropio(d1.id) && S.borrarSonidoPropio(d2.id))
    const lista = S.listarSonidosPropios()
    assert.deepEqual(lista.map((s) => s.id).sort(), ['puerta-pesada', 'whoosh-2'])
    assert.ok(lista.every((s) => s.duracion > 0 && existsSync(S.rutaSonidoPropio(s.id))))
    assert.ok(S.rutaSonidoPorId('puerta-pesada'))
    assert.match(S.textoSonidosDisponibles(), /puerta-pesada \(creado con IA/)

    const o = await S.oirSonidoIA('puerta-pesada', 'a door closing')
    assert.equal(o.ok, true, o.texto)
    assert.match(o.texto, /LUFS/)
    if (!conModelos) assert.match(o.texto, /Oír con IA/, 'sin los modelos, dice cómo activarlos')

    assert.equal(S.borrarSonidoPropio('whoosh'), false, 'los de Recorte no se borran')
    assert.equal(S.borrarSonidoPropio('whoosh-2'), true)
    assert.deepEqual(S.listarSonidosPropios().map((s) => s.id), ['puerta-pesada'])
    console.log('con earshot: busca, crea (dos formas), mide, lista y borra ✓')
  }
  console.log('sonidos con IA ✓')
} finally {
  rmSync(datos, { recursive: true, force: true })
}
