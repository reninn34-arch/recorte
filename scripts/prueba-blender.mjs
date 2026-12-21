// Crear en 3D con Blender: el permiso, la guía y (si hay Blender en el equipo) un personaje con sus animaciones y un
// escenario que entran a la biblioteca y se usan en escena_3d, un objeto de Three.js y un video.
// npm run prueba:blender   (en CI, o sin Blender, solo lo que no lo abre)
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'recorte-blender-'))
process.env.RECORTE_USERDATA = dir
// un navegador para todas las vistas previas, como en la app
process.env.OBSICUT_NAVEGADOR3D = '1'
const B = await import('../src/main/blender.ts')
const P = await import('../src/main/personajes3d.ts')
const { hacerEscena } = await import('../src/main/escena3d.ts')
const { herramientasRecorte } = await import('../src/main/mcprecorte.ts')
const S = await import('../src/main/servidorgraficos.ts')
const { blenderParaKit } = await import('../src/main/pedirblender.ts')
const { Proyectos } = await import('../src/main/proyectos.ts')

/** Para mirar lo que salió: VER=carpeta npm run prueba:blender */
const mirar = (nombre, r) => {
  if (!process.env.VER || !r?.imagen) return
  mkdirSync(process.env.VER, { recursive: true })
  writeFileSync(join(process.env.VER, `${nombre}.jpg`), Buffer.from(r.imagen.datos, 'base64'))
}
const reloj = (() => { let t = Date.now(); return () => { const s = ((Date.now() - t) / 1000).toFixed(0); t = Date.now(); return `${s} s` } })()

try {
  const proyectos = new Proyectos(join(dir, 'proyectos'))
  mkdirSync(proyectos.carpeta('p1'), { recursive: true })
  proyectos.create({ id: 'p1', name: 'Uno', source: { path: join(dir, 'x.mp4'), name: 'x', duration: 5, width: 100, height: 100, fps: 30 }, brand: { name: 'x', primary: '#ffffff', secondary: '#000000', font: 'Inter' }, createdAt: 1, updatedAt: 1, transcription: 'pendiente' })
  let permitido = false
  const agregados = []
  const hs = herramientasRecorte({
    proyectos, listarCreaciones: () => [], avisarCambio: () => {}, abrirEnApp: () => {}, blenderPermitido: async () => permitido,
    agregarRutas: async (id, rutas) => (agregados.push(...rutas), { project: proyectos.get(id), agregados: ['v1'], fallos: [] })
  })
  const usar = async (nombre, args) => {
    const desde = Date.now()
    try {
      return await hs.find((h) => h.nombre === nombre).correr({ proyecto: 'p1', ...args }, { id: 's', cliente: 'prueba' }, () => {})
    } catch (e) {
      return { error: true, texto: e.message }
    } finally {
      if (process.env.VER) console.log(`  ${nombre} ${args.nombre ?? ''}: ${((Date.now() - desde) / 1000).toFixed(1)} s`)
    }
  }

  // 1. Sin el permiso del usuario no corre nada
  const no = await usar('blender', { codigo: 'open("x", "w")' })
  assert.equal(no.error, true)
  assert.match(no.texto, /Ajustes/)
  assert.ok(!existsSync(join(proyectos.carpeta('p1'), 'blender')))
  assert.ok(herramientasRecorte({ proyectos, listarCreaciones: () => [] }, { proyecto: 'p1' }).some((h) => h.nombre === 'blender'), 'también en el chat del editor')
  console.log('sin permiso no corre nada ✓')

  // 2. La guía sale del propio taller: si una función cambia, la guía también
  const guia = B.guiaBlender()
  for (const algo of [/muneco\(piel=/, /esqueleto\(alto=1\.0/, /accion\(esq, nombre/, /'brazo\.L': \(adelante, afuera\)/, /terreno\(/, /mover_camara\(/]) assert.match(guia, algo)
  assert.doesNotMatch(guia, /_completa/, 'lo de adentro no se enseña')
  console.log(`la guía (${guia.length} letras) ✓`)

  // 3. El agente que crea videos: `kit.py blender` desde su carpeta, con el mismo permiso
  const creaciones = join(dir, 'creaciones')
  const trabajo = join(creaciones, 'c1', 'trabajo')
  mkdirSync(join(trabajo, 'kit'), { recursive: true })
  copyFileSync(join('python', 'kit', 'kit.py'), join(trabajo, 'kit', 'kit.py'))
  await S.servirGraficos(creaciones, async () => ({ ancho: 1, alto: 1 }), undefined, undefined, undefined, { listo: async () => permitido && Boolean(B.buscarBlender()), pedir: blenderParaKit })
  assert.equal(await S.blenderEnElKit(), false)
  writeFileSync(join(trabajo, 'kit', 'rutas.json'), JSON.stringify({ blender: S.datosServidorBlender() }))
  const python = process.env.RECORTE_PYTHON || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python')
  const kit = (...args) => new Promise((r) => execFile(python, ['kit/kit.py', 'blender', ...args], { cwd: trabajo, encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }, (e, dicho, mal) => r({ bien: !e, dicho, mal })))
  const sin = await kit()
  assert.ok(!sin.bien)
  assert.match(sin.mal, /Ajustes/)
  const fuera = await fetch(S.datosServidorBlender().url, { method: 'POST', headers: { authorization: `Bearer ${S.datosServidorBlender().token}` }, body: JSON.stringify({ base: dir, codigo: 'x' }) })
  assert.equal(fuera.status, 400, 'solo desde una creación')
  console.log('kit.py blender pide el mismo permiso ✓')

  if (process.env.CI || !B.buscarBlender()) {
    console.log('sin Blender en este equipo: lo demás no se prueba')
  } else {
    permitido = true
    reloj()
    // 4. A la vez: un personaje, un escenario, un error y un objeto de Three.js
    writeFileSync(join(trabajo, 'taza.py'), "cilindro('taza', (0, 0, 0.4), 0.3, 0.8, '#e63946')\ndona('asa', (0.36, 0, 0.42), 0.18, 0.05, '#e63946', giro=(90, 0, 0))\n")
    const [zorro, bosque, mal, cubo, guiaKit, taza, ajeno] = await Promise.all([
      usar('blender', {
        nombre: 'Zorro', tipo: 'personaje', guardar: true, descripcion: 'Un zorro de sudadera verde.',
        codigo: `
esq, p = muneco(piel='#e8772e', ropa='#2a9d8f', pantalon='#264653', zapatos='#3b2a20', peinado=None, cabeza=0.32, mangas='largas', linea=0.004, animar=['quieto', 'caminar', 'saludar', 'celebrar'])
c = punto(esq, 'cabeza', 0.5)
for l, s in LADOS:
    vestir(cilindro('oreja', c + Vector((s * 0.1, 0.01, 0.17)), 0.05, 0.14, '#e8772e', giro=(0, s * 18, 0), punta=0.008), esq, 'cabeza')
vestir(masa('hocico', [(0, c.y - 0.14, c.z - 0.06, 0.06), (0, c.y - 0.18, c.z - 0.065, 0.045)], '#fff3e2', 0.014), esq, 'cabeza')
vestir(esfera('trufa', (0, c.y - 0.222, c.z - 0.045), 0.018, '#1b1b1f'), esq, 'cabeza')
cz = punto(esq, 'cadera')
vestir(tubo('cola', [cz + Vector((0, 0.07, 0)), cz + Vector((0, 0.2, 0.02)), cz + Vector((0, 0.3, 0.14)), cz + Vector((0, 0.31, 0.26))], [0.03, 0.06, 0.07, 0.01], '#e8772e'), esq, 'cadera')
accion(esq, 'dormirse', [(0, {}), (1, {'cabeza': (25, 0, 8), 'cuerpo': (0, 0, -0.02)}), (2, {'cabeza': (20, 0, 8)})])
`
      }),
      usar('blender', {
        nombre: 'Bosque nevado', tipo: 'escenario', guardar: true, descripcion: 'Un bosque con nieve y una cabaña.',
        codigo: `
s = terreno(color='#eef4fa')
dispersar([pino(nieve='#ffffff'), pino('#3b8a63', alto=2.2, nieve='#ffffff')], 30, suelo=s)
dispersar(roca('#9aa3b2'), 7, desde=1, hasta=6, tam=(0.4, 0.8), suelo=s, semilla=9)
c = casa('#9c6b45', '#f7fbff'); c.location = (3.2, 4.4, altura(s, 3.2, 4.4)); c.rotation_euler.z = math.radians(-22)
for i in range(3): nube(semilla=i).location = (-6 + i * 6, 13, 6)
luces(cielo='#bcdcf2')
`
      }),
      usar('blender', { nombre: 'Malo', codigo: 'a = 1\nesfera(radios=3)\n' }),
      usar('blender', { nombre: 'Cubo', tipo: 'objeto', threejs: 'export function crear(THREE) { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.TorusKnotGeometry(0.4, 0.12, 80, 12), new THREE.MeshPhongMaterial({ color: "#e63946" })); m.position.y = 0.6; g.add(m); return g }' }),
      kit(),
      kit('taza.py', '--nombre', 'Taza', '--tipo', 'objeto', '--guardar'),
      kit('--importa', join(dir, 'x.obj'), '--nombre', 'Ajeno')
    ])
    assert.match(guiaKit.dicho, /## El taller/)
    assert.ok(taza.bien, taza.mal)
    assert.match(taza.dicho, /"modelo": "taza"[\s\S]*blender-3d\/taza\/hoja\.jpg/)
    for (const f of ['modelos-3d/taza/modelo.js', 'modelos-3d/taza/modelo.glb', 'blender-3d/taza/hoja.jpg']) assert.ok(existsSync(join(trabajo, f)), f)
    assert.ok(!ajeno.bien)
    mirar('zorro', zorro), mirar('bosque', bosque), mirar('cubo', cubo)
    assert.ok(!zorro.error, zorro.texto)
    assert.match(zorro.texto, /"modelo": "zorro"/)
    assert.ok(!bosque.error, bosque.texto)
    assert.match(bosque.texto, /"ambiente": "bosque-nevado"/)
    assert.equal(mal.error, true)
    assert.match(mal.texto, /Es así: esfera\(nombre='esfera', en=/, 'y cómo se llama bien')
    assert.match(mal.texto, /radios[\s\S]*línea 2 de tu código: esfera\(radios=3\)/, 'dice qué línea es')
    assert.ok(!cubo.error, cubo.texto)
    assert.ok(cubo.imagen)
    const [b, z] = ['bosque-nevado', 'zorro'].map((id) => P.listarModelos3d().find((m) => m.id === id))
    assert.equal(b.cielo, '#bcdcf2')
    assert.deepEqual(Object.keys(z.acciones).sort(), ['caminar', 'celebrar', 'dormirse', 'quieto', 'saludar'])
    for (const m of [b, z]) assert.ok(existsSync(join(m.carpeta, 'vista.jpg')))
    assert.ok(z.acciones.caminar.repite && z.acciones.saludar.repite)
    console.log(`un personaje, un escenario, un error claro y algo de Three.js (${reloj()}) ✓`)

    // 5. Lo creado, en una escena; seguir donde quedó; un video hecho en Blender; y otro formato a la biblioteca
    const escena = { estilo: 'plastilina', formato: '16:9', ambiente: 'bosque-nevado', direccion: { ritmo: 'fluido', desenfoque: 0.3 }, objetos: [{ id: 'z', modelo: 'zorro', en: [-1.4, 0, 0] }], momentos: [{ t: 0, hace: { quien: 'z', accion: 'camina', a: [0.6, 0, 0] }, camara: { plano: 'general' } }, { t: 3, hace: { quien: 'z', accion: 'saluda' }, camara: { plano: 'medio' } }] }
    const [en, sigue, video, obj] = await Promise.all([
      usar('escena_3d', { escena, hacer: 'previa' }),
      usar('blender', { nombre: 'Cubo', tipo: 'objeto', continuar: true, codigo: 'assert any(o.type == "MESH" for o in bpy.data.objects)\ncaja("base", (0, 0, 0.05), (1, 1, 0.1), "#ffffff")' }),
      usar('blender', { nombre: 'Corto', hacer: 'video', formato: '1:1', codigo: `
duracion(0.4, 15)
esq, p = muneco(peinado='rulos', animar=['saludar', 'celebrar'])
actuar(esq, [(0, 'saludar'), (0.2, 'celebrar')])
mover_camara([(0, (0, -4, 1), (0, 0, 0.55)), (0.4, (0.6, -3.4, 0.9), (0, 0, 0.55))])
` }),
      (async () => {
        const ruta = join(dir, 'silla.obj')
        writeFileSync(ruta, 'o silla\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nv 0.5 0.5 1\nf 1 2 3 4\nf 1 2 5\nf 2 3 5\nf 3 4 5\nf 4 1 5\n')
        return usar('personajes_3d', { ruta, nombre: 'Silla' })
      })()
    ])
    mirar('escena', en), mirar('sigue', sigue), mirar('silla', obj)
    assert.ok(!en.error && en.imagen, en.texto)
    assert.doesNotMatch(en.texto, /error en la escena/, en.texto)
    assert.ok(!sigue.error, sigue.texto)
    assert.ok(!video.error, video.texto)
    assert.ok(agregados.some((r) => r.endsWith('.mp4') && existsSync(r)))
    if (process.env.VER) copyFileSync(agregados[0], join(process.env.VER, 'corto.mp4'))
    assert.ok(!obj.error, obj.texto)
    console.log(`en una escena, seguir donde quedó, un video y un .obj (${reloj()}) ✓`)
    const malo = await hacerEscena(join(dir, 'm'), { ...escena, ambiente: 'bosque-nevad' }, 'revisar')
    assert.match(malo.texto, /bosque-nevado/, 'sugiere el escenario propio')
    assert.ok(P.borrarModelo3d('silla') && !P.borrarModelo3d('silla') && !P.borrarModelo3d('../x'))
  }
  console.log('\nBlender: todo bien')
} finally {
  await (await import('../src/main/navegador3d.ts')).cerrarNavegador3d()
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
// el servidor del kit sigue escuchando
process.exit(process.exitCode ?? 0)
