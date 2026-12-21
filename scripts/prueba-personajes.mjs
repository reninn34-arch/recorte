// Los personajes 3D propios: leer un .glb, traerlo a la biblioteca, que el director sepa lo que hace y que un agente de fuera
// los use con personajes_3d y escena_3d. El muñeco se fabrica aquí. npm run prueba:personajes  (--sin-previa: sin navegador)
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'recorte-personajes-'))
process.env.RECORTE_USERDATA = dir
const P = await import('../src/main/personajes3d.ts')
const L = await import('../python/motor3d/director/linea.js')
const { hacerEscena } = await import('../src/main/escena3d.ts')
const { herramientasRecorte } = await import('../src/main/mcprecorte.ts')
const { Proyectos } = await import('../src/main/proyectos.ts')

/** Un .glb mínimo: un cuerpo y dos piernas con huesos, y las animaciones que se pidan ({ nombre, hueso, claves: [[t, grados]] }). */
function muneco(animaciones, cambios = {}) {
  const trozos = [], bufferViews = [], accessors = []
  let largo = 0
  const sumar = (datos, componentType, type, count, extra = {}) => {
    const b = Buffer.from(datos.buffer)
    bufferViews.push({ buffer: 0, byteOffset: largo, byteLength: b.length })
    const relleno = Buffer.alloc((4 - (b.length % 4)) % 4)
    trozos.push(b, relleno)
    largo += b.length + relleno.length
    accessors.push({ bufferView: accessors.length, componentType, type, count, ...extra })
    return accessors.length - 1
  }
  const pos = [], norm = [], hueso = [], peso = [], caras = []
  const caja = (x0, x1, y0, y1, z0, z1, h) => {
    for (const [eje, signo] of [[0, -1], [0, 1], [1, -1], [1, 1], [2, -1], [2, 1]]) {
      const lim = [[x0, x1], [y0, y1], [z0, z1]], [a, b] = [0, 1, 2].filter((e) => e !== eje), base = pos.length / 3
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = [0, 0, 0]; p[eje] = lim[eje][signo > 0 ? 1 : 0]; p[a] = lim[a][u]; p[b] = lim[b][v]
        pos.push(...p); const n = [0, 0, 0]; n[eje] = signo; norm.push(...n); hueso.push(h, 0, 0, 0); peso.push(1, 0, 0, 0)
      }
      const bien = (eje === 1 ? -signo : signo) > 0
      caras.push(...(bien ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => i + base))
    }
  }
  caja(-0.4, 0.4, 1, 2, -0.2, 0.2, 0)
  caja(-0.35, -0.1, 0, 1, -0.1, 0.1, 1)
  caja(0.1, 0.35, 0, 1, -0.1, 0.1, 2)
  const n = pos.length / 3
  const F = 5126
  const aPos = sumar(new Float32Array(pos), F, 'VEC3', n, { min: [-0.4, 0, -0.2], max: [0.4, 2, 0.2] })
  const aNor = sumar(new Float32Array(norm), F, 'VEC3', n)
  const aHue = sumar(new Uint8Array(hueso), 5121, 'VEC4', n)
  const aPes = sumar(new Float32Array(peso), F, 'VEC4', n)
  const aCar = sumar(new Uint16Array(caras), 5123, 'SCALAR', caras.length)
  // nodos: 0 cadera, 1 y 2 piernas (en su articulación), 3 y 4 pies, 5 la malla
  const de = [[0, 1, 0], [-0.225, 1, 0], [0.225, 1, 0]]
  const inv = new Float32Array(de.flatMap(([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]))
  const aInv = sumar(inv, F, 'MAT4', 3)
  const animations = animaciones.map((a) => {
    const samplers = [], channels = []
    for (const [nodo, claves] of a.pistas) {
      const t = new Float32Array(claves.map((c) => c[0]))
      const g = new Float32Array(claves.flatMap((c) => { const m = (c[1] * Math.PI) / 360; return [Math.sin(m), 0, 0, Math.cos(m)] }))
      samplers.push({ input: sumar(t, F, 'SCALAR', t.length, { min: [t[0]], max: [t.at(-1)] }), output: sumar(g, F, 'VEC4', t.length) })
      channels.push({ sampler: samplers.length - 1, target: { node: nodo, path: 'rotation' } })
    }
    return { name: a.nombre, samplers, channels }
  })
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 5] }],
    nodes: [
      { name: 'cadera', translation: [0, 1, 0], children: [1, 2] },
      { name: 'piernaL', translation: [-0.225, 0, 0], children: [3] }, { name: 'piernaR', translation: [0.225, 0, 0], children: [4] },
      { name: 'pieL', translation: [0, -1, 0] }, { name: 'pieR', translation: [0, -1, 0] },
      { name: 'cuerpo', mesh: 0, skin: 0 }
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: aPos, NORMAL: aNor, JOINTS_0: aHue, WEIGHTS_0: aPes }, indices: aCar, material: 0 }] }],
    materials: [{ name: 'rojo', pbrMetallicRoughness: { baseColorFactor: [0.9, 0.1, 0.05, 1], metallicFactor: 0 } }],
    skins: [{ joints: [0, 1, 2], inverseBindMatrices: aInv }],
    animations, bufferViews, accessors, buffers: [{ byteLength: largo }], ...cambios
  }
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)])
  const bin = Buffer.concat(trozos), cab = Buffer.alloc(20), cb = Buffer.alloc(8)
  cab.writeUInt32LE(0x46546c67, 0); cab.writeUInt32LE(2, 4); cab.writeUInt32LE(28 + j.length + bin.length, 8); cab.writeUInt32LE(j.length, 12); cab.writeUInt32LE(0x4e4f534a, 16)
  cb.writeUInt32LE(bin.length, 0); cb.writeUInt32LE(0x004e4942, 4)
  return Buffer.concat([cab, j, cb, bin])
}
const caminar = { nombre: 'Armature|Caminar', pistas: [[1, [[0, 25], [0.5, -25], [1, 25]]], [2, [[0, -25], [0.5, 25], [1, -25]]]] }
const saludar = { nombre: 'Saludar', pistas: [[0, [[0, 0], [1, 20], [2, 0]]]] }
const caerse = { nombre: 'Caerse', pistas: [[0, [[0, 0], [1.5, 80]]]] }
const guardar = (nombre, datos) => { const r = join(dir, nombre); writeFileSync(r, datos); return r }

try {
  const ruta = guardar('muñeco.glb', muneco([caminar, saludar, caerse]))

  // 1. Leerlo, y decir claro por qué uno no sirve
  const g = P.leerGlb(ruta)
  assert.deepEqual(g.animaciones.map((a) => [a.duracion, a.repite]), [[1, true], [2, true], [1.5, false]], 'sabe cuál se puede repetir')
  assert.throws(() => P.leerGlb(join(dir, 'no-esta.glb')), /No encuentro/)
  assert.throws(() => P.leerGlb(guardar('a.fbx', 'x')), /tiene que ser un archivo \.glb/)
  assert.throws(() => P.leerGlb(guardar('roto.glb', 'esto no es nada de nada')), /no es un \.glb válido/)
  assert.throws(() => P.leerGlb(guardar('fuera.glb', muneco([], { images: [{ uri: 'piel.png' }] }))), /archivos sueltos/)
  assert.throws(() => P.leerGlb(guardar('draco.glb', muneco([], { extensionsRequired: ['KHR_draco_mesh_compression'] }))), /sin compresión/)
  console.log('lee el .glb y explica por qué uno no sirve ✓')

  // 2. Traerlo: ids limpios, animaciones en otros archivos, y no pisa el que ya estaba
  const aparte = guardar('Dancing.glb', muneco([{ ...saludar, nombre: 'mixamo.com' }]))
  const p = P.traerPersonaje({ ruta, nombre: 'Don Cubo', animaciones: [aparte], frente: 90 })
  assert.equal(p.id, 'don-cubo')
  assert.deepEqual(Object.keys(p.acciones), ['caminar', 'saludar', 'caerse', 'dancing'], 'la de Mixamo se llama como su archivo')
  const js = readFileSync(join(p.carpeta, 'modelo.js'), 'utf8')
  assert.match(js, /const APARTE = 1\b/)
  assert.match(js, /const FRENTE = 90\b/)
  assert.match(js, /const NOMBRES = \["caminar","saludar","caerse","dancing"\]/)
  assert.ok(existsSync(join(p.carpeta, 'modelo.glb')) && existsSync(join(p.carpeta, 'modelo.1.glb')))
  assert.throws(() => P.traerPersonaje({ ruta, nombre: 'Don Cubo' }), /Ya hay un modelo/)
  assert.throws(() => P.traerPersonaje({ ruta, nombre: '¡!' }), /letras o números/)
  P.traerPersonaje({ ruta, nombre: 'Don Cubo', reemplazar: true })
  assert.ok(!existsSync(join(p.carpeta, 'modelo.1.glb')), 'al reemplazar no quedan restos')
  // un modelo normal de la biblioteca no es un personaje
  mkdirSync(join(dir, 'modelos-3d', 'taza'), { recursive: true })
  writeFileSync(join(dir, 'modelos-3d', 'taza', 'ficha.json'), '{"nombre":"Taza"}')
  assert.deepEqual(P.listarPersonajes().map((x) => x.id), ['don-cubo'])
  console.log('lo trae a la biblioteca sin pisar nada ✓')

  // 3. El director entiende sus acciones
  const acciones = P.listarPersonajes()[0].acciones
  assert.equal(L.clipDe(acciones, 'saluda'), 'saludar')
  assert.equal(L.clipDe({ 'Walking': {}, 'waving-2': {} }, 'saluda'), 'waving-2')
  assert.equal(L.clipDe(acciones, 'volar'), null)
  const linea = L.resolver({
    __personajes: { 'don-cubo': { acciones } }, objetos: [{ id: 'c', modelo: 'don-cubo' }],
    momentos: [{ t: 0, hace: { quien: 'c', accion: 'saluda' } }, { t: 5, hace: { quien: 'c', accion: 'saluda', veces: 2 } }, { t: 10, hace: { quien: 'c', accion: 'caerse' } }]
  }, [])
  assert.deepEqual(linea.acciones.map((a) => [a.clip, a.t0, a.t1]), [['saludar', 0, 5], ['saludar', 5, 9], ['caerse', 10, linea.duracion]], 'sigue hasta lo próximo que hace; con veces, lo que dure')
  const esc = (hace) => ({ estilo: 'plastilina', formato: '1:1', direccion: { ritmo: 'fluido', desenfoque: 0 }, objetos: [{ id: 'cubo', modelo: 'don-cubo', en: [-1, 0, 0] }], momentos: hace.map((h, i) => ({ t: i * 2, hace: { quien: 'cubo', ...h } })) })
  const bien = await hacerEscena(join(dir, 'e1'), esc([{ accion: 'caerse' }, { accion: 'camina', a: [1, 0, 0] }]), 'revisar')
  assert.ok(bien.ok, bien.texto)
  const mal = await hacerEscena(join(dir, 'e2'), esc([{ accion: 'bailar' }]), 'revisar')
  assert.ok(!mal.ok)
  assert.match(mal.texto, /bailar/)
  assert.match(mal.texto, /caerse/, 'dice lo que sí sabe hacer')
  console.log('el director entiende lo que sabe hacer ✓')

  // 4. Las herramientas de un agente de fuera
  const proyectos = new Proyectos(join(dir, 'proyectos'))
  mkdirSync(proyectos.carpeta('p1'), { recursive: true })
  proyectos.create({ id: 'p1', name: 'Uno', source: { path: ruta, name: 'x', duration: 5, width: 100, height: 100, fps: 30 }, brand: { name: 'x', primary: '#ffffff', secondary: '#000000', font: 'Inter' }, createdAt: 1, updatedAt: 1, transcription: 'pendiente' })
  const hs = herramientasRecorte({ proyectos, listarCreaciones: () => [], avisarCambio: () => {}, abrirEnApp: () => {} })
  const usar = (nombre, args) => hs.find((h) => h.nombre === nombre).correr(args, { id: 's', cliente: 'prueba' })
  assert.match((await usar('personajes_3d', {})).texto, /don-cubo: Don Cubo/)
  const guia = (await usar('escena_3d', { proyecto: 'p1' })).texto
  for (const algo of [/El formato/, /don-cubo/, /bosque/, /megalodon/]) assert.match(guia, algo)
  assert.equal((await usar('escena_3d', { proyecto: 'p1', escena: esc([{ accion: 'bailar' }]), hacer: 'revisar' })).error, true)
  const malVideo = await usar('escena_3d', { proyecto: 'p1', escena: esc([{ accion: 'bailar' }]), hacer: 'video', segundo_plano: true })
  assert.equal(malVideo.error, true, 'lo que está mal se dice ya, no de fondo')
  console.log('personajes_3d y escena_3d para cualquier agente ✓')

  // 5. Dibujarlo de verdad: la imagen de cada animación al traerlo
  // (en GitHub no: dibuja con el Chrome de la máquina y baja Three.js de internet, como la del director)
  if (process.env.CI) console.log('sin dibujar: en CI no hay tarjeta gráfica')
  else if (!process.argv.includes('--sin-previa')) {
    const r = await usar('personajes_3d', { ruta, nombre: 'Rojo' })
    assert.ok(r.imagen && Buffer.from(r.imagen.datos, 'base64').length > 5000, r.texto)
    assert.ok(existsSync(join(dir, 'modelos-3d', 'rojo', 'vista.jpg')))
    console.log('lo dibuja con sus animaciones ✓')
  }
  console.log('\npersonajes 3D propios: todo bien')
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
