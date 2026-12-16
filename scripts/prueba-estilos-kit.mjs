// La biblioteca de estilos de gráfico llega al agente: `kit.py estilos` la lista y pone uno con sus textos, la marca de
// este video, su logo y sus letras de «Mis letras» (por el servidor del kit, con su contraseña). Sin red ni Chromium.
// npm run prueba:estilos-kit
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'estilos-kit-')))
process.env.RECORTE_USERDATA = join(dir, 'datos')
const { agregarABiblioteca } = await import('../src/main/bibliotecaletras.ts')
const { guardarEstiloGrafico } = await import('../src/main/estilosgraficos.ts')
const { estilosParaKit } = await import('../src/main/principal/estiloskit.ts')
const { servirGraficos, datosServidorGraficos, datosServidorEstilos } = await import('../src/main/servidorgraficos.ts')
const python = process.env.RECORTE_PYTHON || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python')
try {
  const raiz = join(dir, 'datos', 'creaciones')
  const trabajo = join(raiz, 'c1', 'trabajo')
  mkdirSync(join(trabajo, 'kit'), { recursive: true })
  mkdirSync(join(trabajo, 'entrada'), { recursive: true })
  cpSync(join('python', 'kit', 'kit.py'), join(trabajo, 'kit', 'kit.py'))
  writeFileSync(join(trabajo, 'entrada', 'logo.png'), 'png')

  // Un estilo guardado antes, con una letra de «Mis letras», un hueco de color de su marca y su logo.
  const letra = agregarABiblioteca(join('python', 'fuentes', 'Pacifico-Regular.ttf'), 400, 'Mi equipo')
  assert.ok(letra)
  const guardado = guardarEstiloGrafico({
    nombre: 'Rótulo rosa',
    para: 'palabra clave',
    grafico: {
      fondo: { color: '#ff4fa3', radio: 20 },
      elementos: [
        { tipo: 'texto', texto: 'PALABRA', fuente: letra.id },
        { tipo: 'texto', texto: 'la frase' },
        { tipo: 'imagen', medio: 'logo', alto: 80 }
      ]
    },
    marca: { primary: '#ff4fa3' },
    capa: { y: 0.2, escala: 0.5, duracion: 2.5, entrada: 'arriba' }
  })
  assert.ok(guardado)

  // El dibujo se simula: un PNG de 540 px de ancho (media pantalla de un video de 1080).
  await servirGraficos(raiz, async (g, o) => {
    writeFileSync(o.salida, 'png')
    return { ancho: 540, alto: 120 }
  }, undefined, undefined, estilosParaKit)
  const estilos = datosServidorEstilos()
  assert.ok(estilos && estilos.url.endsWith('/estilos'))
  writeFileSync(join(trabajo, 'kit', 'rutas.json'), JSON.stringify({ grafico: datosServidorGraficos(), estilos }))
  const kit = (...args) =>
    new Promise((ok) =>
      execFile(python, ['kit/kit.py', 'estilos', ...args], { cwd: trabajo, encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }, (e, stdout, stderr) =>
        ok({ status: e ? (e.code ?? 1) : 0, stdout, stderr })
      )
    )

  const lista = await kit()
  assert.equal(lista.status, 0, lista.stderr)
  const vistos = JSON.parse(lista.stdout)
  assert.equal(vistos.estilos.length, 1)
  assert.equal(vistos.estilos[0].nombre, 'Rótulo rosa')
  assert.deepEqual(vistos.estilos[0].textos, ['PALABRA', 'la frase'])
  assert.equal(vistos.estilos[0].logo, true)
  console.log('kit.py estilos: la lista con su nombre, para qué sirve y sus textos ✓')

  const puesto = await kit('--poner', 'rotulo ROSA', '--textos', 'AÑO NUEVO|ya llega', '--marca', '#00AA55,#112233', '--logo', 'entrada/logo.png', '--salida', 'graficos/rotulo.png')
  assert.equal(puesto.status, 0, puesto.stderr)
  const hecho = JSON.parse(puesto.stdout)
  assert.equal(hecho.estilo, 'Rótulo rosa')
  assert.equal(hecho.duracion, 2.5)
  assert.equal(hecho.capa.y, 0.2)
  assert.equal(hecho.capa.entrada, 'arriba')
  assert.equal(hecho.capa.ancho, 0.25, 'el tamaño del estilo (la mitad de su dibujo tal cual)')
  assert.equal('salida' in hecho.capa, false)
  const diseno = JSON.parse(readFileSync(join(trabajo, 'graficos', 'rotulo.json'), 'utf8'))
  assert.equal(diseno.fondo.color, '#00aa55', 'el hueco de color toma la marca de este video')
  assert.deepEqual(diseno.elementos.filter((x) => x.tipo === 'texto').map((x) => x.texto), ['AÑO NUEVO', 'ya llega'])
  assert.equal(diseno.elementos[0].fuente, `fuentes/${letra.archivo}`)
  assert.ok(existsSync(join(trabajo, 'fuentes', letra.archivo)), 'la letra se copia a la carpeta de trabajo')
  assert.equal(diseno.elementos.find((x) => x.tipo === 'imagen').medio, 'entrada/logo.png')
  console.log('kit.py estilos --poner: sus textos, la marca, el logo, la letra y cómo va la capa ✓')

  const otro = await kit('--poner', 'No existe', '--salida', 'graficos/x.png')
  assert.notEqual(otro.status, 0)
  assert.ok(otro.stderr.includes('Rótulo rosa'), otro.stderr)

  // Sin la contraseña, nada; y no se guarda desde fuera de las creaciones.
  const sinClave = await fetch(estilos.url, { method: 'POST', body: JSON.stringify({ accion: 'ver' }) })
  assert.equal(sinClave.status, 401)
  const fuera = await fetch(estilos.url, {
    method: 'POST',
    headers: { authorization: `Bearer ${estilos.token}` },
    body: JSON.stringify({ accion: 'guardar', nombre: 'X', base: tmpdir(), grafico: { elementos: [{ tipo: 'texto', texto: 'hola' }] } })
  })
  assert.equal(fuera.status, 400)
  const sinNombre = await fetch(estilos.url, {
    method: 'POST',
    headers: { authorization: `Bearer ${estilos.token}` },
    body: JSON.stringify({ accion: 'guardar', base: trabajo, grafico: { elementos: [{ tipo: 'texto', texto: 'hola' }] } })
  })
  assert.equal(sinNombre.status, 400)
  console.log('POST /estilos: con contraseña y solo desde una creación ✓')
} catch (e) {
  console.error(e)
  process.exitCode = 1
} finally {
  rmSync(dir, { recursive: true, force: true })
  // El servidor del kit sigue escuchando: se cierra con el proceso.
  process.exit(process.exitCode ?? 0)
}
