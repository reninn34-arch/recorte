// Crear en 3D desde cero con Three.js, sin Blender: la guía, un personaje y un lugar que entran a la biblioteca y se usan en
// escena_3d, piezas que se importan, retoques, errores claros, y videos (con tomas, sombreadores propios y sin fondo).
// npm run prueba:crear-3d   (en CI, o sin navegador, solo lo que no lo abre)
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'recorte-crear3d-'))
process.env.RECORTE_USERDATA = dir
process.env.OBSICUT_NAVEGADOR3D = '1'
// lo que el código de un agente no debe ver
process.env.PRUEBA_API_KEY = 'no-me-veas'
const C = await import('../src/main/crear3d.ts')
const P = await import('../src/main/personajes3d.ts')
const { herramientasRecorte } = await import('../src/main/mcprecorte.ts')
const S = await import('../src/main/servidorgraficos.ts')
const { Proyectos } = await import('../src/main/proyectos.ts')


/** Para mirar lo que salió: VER=carpeta npm run prueba:crear-3d */
const mirar = (nombre, r) => {
  if (!process.env.VER || !r?.imagen) return
  mkdirSync(process.env.VER, { recursive: true })
  writeFileSync(join(process.env.VER, `${nombre}.jpg`), Buffer.from(r.imagen.datos, 'base64'))
}

try {
  const proyectos = new Proyectos(join(dir, 'proyectos'))
  for (const id of ['p1', 'p2', 'p3', 'p4']) {
    mkdirSync(proyectos.carpeta(id), { recursive: true })
    proyectos.create({ id, name: id, source: { path: join(dir, 'x.mp4'), name: 'x', duration: 5, width: 100, height: 100, fps: 30 }, brand: { name: 'x', primary: '#ffffff', secondary: '#000000', font: 'Inter' }, createdAt: 1, updatedAt: 1, transcription: 'pendiente' })
  }
  const agregados = []
  const hs = herramientasRecorte({
    // Blender, sin permiso: esto no lo necesita
    proyectos, listarCreaciones: () => [], avisarCambio: () => {}, abrirEnApp: () => {}, blenderPermitido: async () => false,
    agregarRutas: async (id, rutas) => (agregados.push(...rutas), { project: proyectos.get(id), agregados: ['v1'], fallos: [] })
  })
  const usar = async (proyecto, args, nombre = 'crear_3d') => {
    const desde = Date.now()
    try {
      return await hs.find((h) => h.nombre === nombre).correr({ proyecto, ...args }, { id: 's', cliente: 'prueba' }, () => {})
    } catch (e) {
      return { error: true, texto: e.message }
    } finally {
      if (process.env.VER) console.log(`  ${nombre} ${args.nombre ?? ''} ${args.hacer ?? ''}: ${((Date.now() - desde) / 1000).toFixed(1)} s`)
    }
  }
  const bien = (r) => (assert.ok(!r.error, r.texto), r)

  // 1. La guía sale del propio taller: todas sus funciones, cada una explicada
  const guia = bien(await usar('p1', {})).texto
  const taller = readFileSync('python/motor3d/libre/taller.js', 'utf8')
  for (const [, f] of taller.matchAll(/^export (?:async )?function (\w+)/gm)) assert.match(guia, new RegExp(`^- ${f}\\(`, 'm'), `la guía no trae ${f}`)
  for (const f of ['textura', 'mover', 'vestir', 'dispersar', 'actuar']) assert.match(guia, new RegExp(`^- ${f}\\(.*\\): .{20}`, 'm'), `${f} no está explicada`)
  assert.ok(herramientasRecorte({ proyectos, listarCreaciones: () => [] }, { proyecto: 'p1' }).some((h) => h.nombre === 'crear_3d'), 'también en el chat del editor')
  console.log(`la guía (${guia.length} letras) ✓`)

  // 2. Piezas, retoques y errores, sin abrir nada
  bien(await usar('p1', { nombre: 'Farol', hacer: 'pieza', codigo: "import { unir, cilindro, esfera } from 'taller'\nexport const farol = (luz) => unir(cilindro(0.05, 2, '#333333', { en: [0, 1, 0] }), esfera(0.2, luz, { en: [0, 2.1, 0] }))\n" }))
  bien(await usar('p1', { nombre: 'Farol', hacer: 'pieza', cambios: [{ antes: 'cilindro(0.05, 2,', despues: 'cilindro(0.06, 2,' }] }))
  assert.match((await usar('p1', { nombre: 'Farol', hacer: 'codigo' })).texto, /cilindro\(0\.06, 2,/)
  assert.match((await usar('p1', { nombre: 'Farol', hacer: 'pieza', cambios: [{ antes: 'no está', despues: '' }] })).texto, /no encuentro ese texto[\s\S]*No cambié nada/)
  assert.match((await usar('p1', { nombre: 'Nada' })).texto, /No hay código con el nombre «nada»\. Están: farol/)
  assert.match((await usar('p1', { nombre: 'Roto', codigo: 'const a = 1\nconst b = (\nreturn a' })).texto, /roto\.js, línea 3: SyntaxError/)
  assert.match((await usar('p1', { nombre: 'Foto', codigo: 'return caja()', archivos: ['foto.png'] })).texto, /pon su ruta completa/)
  console.log('piezas, retoques y errores con su línea ✓')

  // 3. El agente que crea videos: `kit.py crear3d`, sin permiso de nada
  const creaciones = join(dir, 'creaciones')
  const trabajo = join(creaciones, 'c1', 'trabajo')
  mkdirSync(join(trabajo, 'kit'), { recursive: true })
  copyFileSync(join('python', 'kit', 'kit.py'), join(trabajo, 'kit', 'kit.py'))
  await S.servirGraficos(creaciones, async () => ({ ancho: 1, alto: 1 }), undefined, undefined, undefined, undefined, C.crear3dParaKit)
  const datos = S.datosServidorCrear3d()
  writeFileSync(join(trabajo, 'kit', 'rutas.json'), JSON.stringify({ crear3d: datos }))
  const python = process.env.RECORTE_PYTHON || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python')
  const kit = (...args) => new Promise((r) => execFile(python, ['kit/kit.py', 'crear3d', ...args], { cwd: trabajo, encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }, (e, dicho, mal) => r({ bien: !e, dicho, mal })))
  assert.match((await kit()).dicho, /## El taller/)
  const fuera = await fetch(datos.url, { method: 'POST', headers: { authorization: `Bearer ${datos.token}` }, body: JSON.stringify({ base: dir, codigo: 'x' }) })
  assert.equal(fuera.status, 400, 'solo desde una creación')
  writeFileSync(join(trabajo, 'taza.js'), "return unir(torno([[0, 0], [0.3, 0], [0.34, 0.7], [0.3, 0.7], [0.26, 0.06], [0, 0.06]], '#e63946'), dona(0.18, 0.04, '#e63946', { en: [0.36, 0.38, 0] }))\n")
  assert.match((await kit('taza.js', '--archivos', join(dir, 'x.mp4'))).mal, /tiene que estar en tu carpeta de trabajo/)
  console.log('kit.py crear3d ✓')

  const pw = await import('../python/motor3d/navegador.mjs')
  const nav = process.env.CI ? null : await pw.abrirPagina(pw.playwright([process.cwd()]), { ancho: 64, alto: 64 }).catch(() => null)
  if (!nav) console.log('sin navegador para 3D: lo demás no se prueba')
  else {
    await nav.cerrar()
    // 4. A la vez, en varios proyectos: un personaje, un lugar con una pieza, un error al correr y la taza del kit
    const [zorro, plaza, mal, taza] = await Promise.all([
      usar('p2', {
        nombre: 'Zorro', tipo: 'personaje', guardar: true, descripcion: 'Un zorro naranja.',
        codigo: "const { esq, cabeza } = animal({ color: '#e8793a', cola: 'peluda', animar: ['quieto', 'caminar', 'sentarse'] })\nvestir(dona(0.12, 0.03, '#2a9d8f', { en: [0, cabeza.y - 0.2, cabeza.z - 0.1], giro: [70, 0, 0] }), esq, 'cuello')\nmover_huesos(esq, 'asentir', [[0, {}], [0.4, { cabeza: [25, 0, 0] }], [0.8, {}]])\nreturn esq"
      }),
      usar('p1', {
        nombre: 'Plaza', tipo: 'escenario', guardar: true,
        codigo: "import { farol } from './farol.js'\ncielo('#26304f')\nconst s = terreno({ color: '#7c7f8c', relieve: 0.4 })\nreturn unir(s, [-3, 3].map((x) => { const f = farol(material('#ffd98a', { brilla: 2 })); f.position.set(x, 0, -2); return f }), dispersar(pino(), 12, { suelo: s }))"
      }),
      usar('p3', { nombre: 'Malo', codigo: "const g = unir()\nconst x = g.noExiste.y\nreturn g" }),
      kit('taza.js', '--tipo', 'objeto', '--guardar')
    ])
    mirar('zorro', zorro), mirar('plaza', plaza)
    assert.match(bien(zorro).texto, /"modelo": "zorro"/)
    assert.match(bien(plaza).texto, /"ambiente": "plaza"/)
    assert.match(mal.texto, /malo\.js, línea 2: [\s\S]*g\.noExiste\.y/, 'dice qué línea es')
    assert.ok(taza.bien, taza.mal)
    for (const f of ['modelos-3d/taza/modelo.js', 'modelos-3d/taza/modelo.glb', 'modelos-3d/taza/fuente/taza.js']) assert.ok(existsSync(join(trabajo, f)), f)
    const [z, l] = ['zorro', 'plaza'].map((id) => P.listarModelos3d().find((m) => m.id === id))
    assert.deepEqual(Object.keys(z.acciones).sort(), ['asentir', 'caminar', 'quieto', 'sentarse'])
    assert.equal(l.cielo, '#26304f')
    assert.ok(existsSync(join(l.carpeta, 'fuente', 'farol.js')), 'el código va con las piezas que usa')
    console.log('un personaje, un lugar, un error claro y un objeto del kit ✓')

    // 5. Con lo creado: una escena sin programar, un video de dos tomas, un clip sin fondo, y seguir un modelo desde otro proyecto
    const escena = { estilo: 'plastilina', formato: '16:9', ambiente: 'plaza', direccion: { ritmo: 'fluido' }, objetos: [{ id: 'z', modelo: 'zorro', en: [-1.4, 0, 0] }], momentos: [{ t: 0, hace: { quien: 'z', accion: 'camina', a: [0.6, 0, 0] }, camara: { plano: 'general' } }, { t: 2, hace: { quien: 'z', accion: 'asentir' }, texto: 'Un texto largo que antes se rechazaba' }] }
    const video = `const visto = typeof process
return [
  { duracion: 0.6, async preparar({ escena, camara }) {
    luces(escena, { cielo: '#bfe3ff' })
    const z = await modelo('zorro'), lugar = await modelo('plaza')
    escena.add(lugar.objeto, z.objeto)
    return (t) => { actuar(z, t, [[0, 'caminar', [0, 0, 0]]], { desde: [-1, 0, 0] }); mover_camara(camara, t, [[0, [0, 1.5, 5], [0, 0.7, 0]]]) }
  } },
  { duracion: 0.6, pasa: 0.2, preparar({ escena, camara }) {
    const bola = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.ShaderMaterial({ fragmentShader: 'void main(){ gl_FragColor = vec4(1., 0., 0., 1.); }' }))
    escena.add(bola); camara.position.set(0, 0, 4); camara.lookAt(0, 0, 0)
    return (t) => { g2d.fillStyle = '#fff'; g2d.fillRect(0, 0, ancho, 10); console.log('node: ' + visto) }
  } }
]`
    const [en, previa, clip, sigue] = await Promise.all([
      usar('p4', { escena, hacer: 'previa' }, 'escena_3d'),
      usar('p1', { nombre: 'Corto', hacer: 'previa', formato: '1:1', momentos: [0.3, 1], codigo: video }),
      usar('p3', { nombre: 'Estrella', hacer: 'video', transparente: true, ancho: 160, alto: 90, fps: 10, duracion: 0.5, codigo: "luces(escena); escena.background = null\nconst e = esfera(0.6, '#ffcc00', { en: [0, 1, 0] })\nescena.add(e)\nreturn (t) => { e.position.x = t }" }),
      usar('p4', { nombre: 'Plaza', tipo: 'escenario', guardar: true, reemplazar: true, cambios: [{ antes: "cielo('#26304f')", despues: "cielo('#ff9966')" }] })
    ])
    mirar('escena', en), mirar('corto', previa), mirar('plaza-2', sigue)
    bien(en)
    assert.match(bien(previa).texto, /dura 1\.0 s, en 2 tomas/)
    assert.match(previa.texto, /node: undefined/, 'el código corre en la página, no en el equipo')
    bien(sigue)
    assert.equal(P.listarModelos3d().find((m) => m.id === 'plaza').cielo, '#ff9966')
    bien(clip)
    assert.match(agregados[0], /estrella-\w+\.webm$/)
    const { rutaFfmpeg } = await import('../src/main/ffmpeg.ts')
    const punto = spawnSync(rutaFfmpeg(), ['-v', 'error', '-c:v', 'libvpx-vp9', '-i', agregados[0], '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'])
    assert.equal(punto.stdout.length, 160 * 90 * 4, String(punto.stderr))
    assert.ok(punto.stdout[3] < 10, 'la esquina es transparente')
    assert.ok([...punto.stdout].some((v, i) => i % 4 === 3 && v > 240), 'y la bola, no')

    // y el trozo de un video
    bien(await usar('p1', { nombre: 'Corto', hacer: 'video', ancho: 200, alto: 200, fps: 10, desde: 0.5 }))
    assert.match(agregados[1], /corto-\w+\.mp4$/)
    console.log('en una escena, un video con tomas, un clip sin fondo y seguir desde otro proyecto ✓')
  }
  console.log('crear en 3D ✓')
} finally {
  S.pararGraficos?.()
  const N = await import('../src/main/navegador3d.ts')
  await N.cerrarNavegador3d?.()
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
process.exit(0)
