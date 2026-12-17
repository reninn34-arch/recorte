// La vista previa renderizada del monitor: los tramos tienen una clave que solo cambia en el tramo que se edita; solo
// los tramos pesados (con capas) se renderizan; cada uno sale entero, a 720p y del largo del tramo, y queda en
// `vista-previa/<clave>.mp4`. Y dos renders a la vez esperan su turno (comparten archivos de trabajo).
// npm run prueba:vista
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizarTimeline, soloTramo } from '../src/shared/timeline.ts'
import { claveSalida, recorteSalida, firmaProyecto, LARGO_VISTA, MAXIMO_TRAMOS, zonaVista, tramosVista } from '../src/shared/vistaprevia.ts'

const { VistaPrevia } = await import('../src/main/vistaprevia.ts')
const { probeVideo } = await import('../src/main/ffmpeg.ts')

const montaje = { version: 1, textos: [{ texto: 'subtítulo' }], clips: Array.from({ length: 1000 }, (_, i) =>
  ({ id: String(i), entrada: i, salida: i + 1, fundido: 0.25 })) }
for (const i of [1, 2, 999]) {
  const recorte = recorteSalida(montaje, i)
  assert.ok(recorte.clips.length <= 3 && !recorte.textos.length)
  assert.equal(claveSalida(recorte, recorte.clips.length - 1, 'firma', 30), claveSalida(montaje, i, 'firma', 30))
}

// Medición sin un límite absoluto que dependa de la CPU o de otros renders en curso.
const indices = Array.from({ length: 3600 }, (_, i) => i)
const hora = {
  clips: indices.map(i => ({ id: 'c' + i, fuente: 'principal', entrada: i, salida: i + 1 })),
  textos: indices.map(i => ({ id: 't' + i, inicio: i, duracion: 1, texto: 'Texto ' + i, posicion: 'centro' })),
  capas: indices.map(i => ({ id: 'k' + i, fuente: 'm1', inicio: i, duracion: 1, x: 0.2, y: 0.3, ancho: 0.3 }))
}
const tiempos = Array.from({ length: 5 }, () => {
  const inicio = performance.now()
  const lista = tramosVista(hora, 'x')
  const ms = performance.now() - inicio
  assert.equal(lista.length, 900)
  assert.equal(lista.at(-1).hasta, 3600)
  return Math.round(ms)
})
console.log('Mediana para indexar 900 tramos en ms', tiempos.sort((a, b) => a - b)[2])

const dir = mkdtempSync(join(tmpdir(), 'recorte-vista-prueba-'))
const ff = (args) => assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', ...args]).status, 0)
try {
  mkdirSync(join(dir, 'media'))
  const fondo = join(dir, 'fondo.mp4')
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=1280x720:d=10:r=30', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '10', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', fondo])
  const logo = join(dir, 'media', 'logo.png')
  ff(['-f', 'lavfi', '-i', 'color=c=red:s=200x200', '-frames:v', '1', logo])
  const proyecto = {
    id: 'p',
    name: 'prueba',
    source: { path: fondo, width: 1280, height: 720, fps: 30, duration: 10 },
    brand: { primary: '#ffffff' },
    medios: [{ id: 'm1', ruta: logo, tipo: 'imagen', conAudio: false, nombre: 'logo.png', duracion: 0 }]
  }
  // 10 s: tramos 0-4, 4-8, 8-10. Solo el segundo tiene una capa encima.
  const base = {
    clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 10 }],
    textos: [{ id: 't1', texto: 'Hola', inicio: 0.5, duracion: 2, posicion: 'abajo' }],
    capas: [{ id: 'k1', fuente: 'm1', inicio: 5, duracion: 2, x: 0.5, y: 0.5, ancho: 0.2 }]
  }
  const tl = normalizarTimeline(base, 10, { m1: 5 })
  const firma = firmaProyecto(proyecto)
  const tramos = tramosVista(tl, firma)
  assert.equal(LARGO_VISTA, 4)
  assert.deepEqual(tramos.map((t) => [t.desde, t.hasta]), [[0, 4], [4, 8], [8, 10]], 'tres tramos')
  assert.deepEqual(tramos.map((t) => t.pesado), [false, true, false], 'solo el tramo con la capa es pesado')
  assert.deepEqual(tramosVista(tl, firma).map((t) => t.clave), tramos.map((t) => t.clave), 'la clave es estable')

  const volumen = { ...tl, clips: tl.clips.map(c => ({ ...c, mudo: true, sonido: { volumen: 0.2 }, clavesVolumen: [{ f: 2, v: 0.3 }] })) }
  assert.deepEqual(tramosVista(volumen, firma), tramos, 'el sonido no invalida la imagen')
  const hora = tramosVista({ clips: [{ ...tl.clips[0], salida: 3600 }], textos: [], filtros: { vineta: 0.2 } }, firma)
  assert.equal(hora.length, 900)
  const zona = zonaVista(hora, 3201)
  assert.deepEqual(zonaVista(hora, 3201, true).map(t => t.desde), [3200, 3204, 3208])
  assert.deepEqual(zonaVista(hora, 3599, true).map(t => t.desde), [3596])
  assert.equal(zona.length, MAXIMO_TRAMOS)
  assert.equal(zona[0].desde, 3200)
  assert.equal(new Set(zona.map(t => t.clave)).size, zona.length)
  // Cambiar el texto del primer tramo solo cambia la clave del primero.
  const otroTexto = normalizarTimeline({ ...base, textos: [{ ...base.textos[0], texto: 'Chau' }] }, 10, { m1: 5 })
  const t2 = tramosVista(otroTexto, firma)
  assert.notEqual(t2[0].clave, tramos[0].clave, 'el tramo editado cambia')
  assert.equal(t2[1].clave, tramos[1].clave, 'el tramo de la capa sigue igual')
  assert.equal(t2[2].clave, tramos[2].clave, 'el último sigue igual')
  // Mover la capa cambia su tramo.
  const capaMovida = normalizarTimeline({ ...base, capas: [{ ...base.capas[0], x: 0.3 }] }, 10, { m1: 5 })
  assert.notEqual(tramosVista(capaMovida, firma)[1].clave, tramos[1].clave, 'mover la capa cambia su tramo')

  // Una capa de video larga (los subtítulos animados): en el tramo 4-8 se ve desde su segundo 5 (empezaba en el 1).
  const larga = normalizarTimeline({ ...base, capas: [{ id: 'k2', fuente: 'm2', inicio: 0, duracion: 10, desde: 1, x: 0.5, y: 0.5, ancho: 1, claves: { x: [{ f: 0, v: 0.2 }, { f: 6, v: 0.8 }] } }] }, 10, { m1: 5, m2: 20 })
  const capaEnTramo = soloTramo(larga, 4, 8).capas?.[0]
  assert.ok(capaEnTramo, 'la capa sigue en el tramo')
  assert.equal(capaEnTramo.inicio, 0, 'empieza con el tramo')
  assert.ok(Math.abs(capaEnTramo.duracion - 4) < 0.01, 'dura lo del tramo')
  assert.ok(Math.abs(capaEnTramo.desde - 5) < 0.01, 'el medio sigue en su cuadro (desde 5, no desde 1): ' + capaEnTramo.desde)
  assert.deepEqual(capaEnTramo.claves.x.map((c) => +c.f.toFixed(2)), [-4, 2], 'sus fotogramas clave se corren')

  // Una capa con entrada «pop» que se desplaza de un lado a otro: en el tramo 4-8 no vuelve a entrar y sigue donde iba.
  const movil = normalizarTimeline({ ...base, capas: [{ id: 'k3', fuente: 'm1', inicio: 2, duracion: 6, x: 0.2, y: 0.5, ancho: 0.2, entrada: 'pop', fin: { x: 0.8, y: 0.5, ancho: 0.2, giro: 0 } }] }, 10, { m1: 5 })
  const { estadoCapa } = await import('../src/shared/timeline.ts')
  const original = movil.capas[0]
  const recortada = soloTramo(movil, 4, 8).capas[0]
  assert.equal(recortada.entrada, undefined, 'la entrada no se repite')
  for (const dt of [0, 1, 2.5, 4]) {
    const a = estadoCapa(original, dt + 2, false).x
    const b = estadoCapa(recortada, dt, false).x
    assert.ok(Math.abs(a - b) < 0.001, 'el recorrido sigue donde iba (' + dt + ' s: ' + a.toFixed(3) + ' vs ' + b.toFixed(3) + ')')
  }
  // Un texto palabra a palabra que empezó en el segundo 3: en el tramo 4-8, las palabras ya dichas quedan dichas.
  const { tiemposPalabras } = await import('../src/shared/timeline.ts')
  const conTexto = normalizarTimeline({ ...base, textos: [{ id: 't2', texto: 'uno dos tres cuatro cinco seis', inicio: 3, duracion: 3, posicion: 'abajo', animacion: 'palabras' }] }, 10, { m1: 5 })
  const tOrig = tiemposPalabras(conTexto.textos[0]).map((w) => w.inicio)
  const tTramo = soloTramo(conTexto, 4, 8).textos[0]
  assert.equal(tTramo.inicio, 0)
  assert.deepEqual(tiemposPalabras(tTramo).map((w) => +w.inicio.toFixed(3)), tOrig.map((x) => +(x - 1).toFixed(3)), 'las palabras siguen a su ritmo, ya avanzadas 1 s')
  // Un texto con «pop» que ya entró: no vuelve a entrar.
  const conPop = normalizarTimeline({ ...base, textos: [{ id: 't3', texto: 'Hola', inicio: 2, duracion: 4, posicion: 'abajo', animacion: 'pop' }] }, 10, { m1: 5 })
  assert.equal(soloTramo(conPop, 4, 8).textos[0].animacion, undefined, 'el pop no se repite')

  // Render de verdad del tramo pesado.
  const almacen = { get: () => proyecto, carpeta: () => dir }
  const listos = []
  const vista = new VistaPrevia(almacen, (id, clave) => listos.push(clave))
  await new Promise((resolver, rechazar) => {
    const tope = setTimeout(() => rechazar(new Error('no terminó en 120 s')), 120_000)
    const mirar = setInterval(() => {
      if (listos.length) {
        clearInterval(mirar)
        clearTimeout(tope)
        resolver()
      }
    }, 200)
    vista.preparar('p', tl, 0)
  })
  assert.deepEqual(listos, [tramos[1].clave], 'se renderizó solo el tramo pesado')
  const archivo = join(dir, 'vista-previa', `${tramos[1].clave}.mp4`)
  assert.ok(existsSync(archivo), 'el tramo quedó en vista-previa/')
  const info = await probeVideo(archivo)
  assert.equal(info.hasAudio, false, 'el monitor reproduce las pistas en vivo')
  assert.equal(info.height, 720, 'a 720p')
  assert.ok(Math.abs(info.duration - 4) < 0.15, `dura lo del tramo (${info.duration})`)
  assert.deepEqual(vista.existentes('p', tramos.map((t) => t.clave)), [tramos[1].clave], 'sabe cuáles están')
  assert.deepEqual(vista.existentes('p', ['../../x', 'zz']), [], 'no acepta claves raras')

  // La capa roja se ve en el render del tramo (en su segundo 1, que es el 5 de la timeline).
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', archivo, '-frames:v', '1', '-vf', 'crop=20:20:630:350,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  const [rr, gg, bb] = r.stdout
  assert.ok(rr > 180 && gg < 80 && bb < 80, `la capa se ve en el tramo (rgb ${rr},${gg},${bb})`)
  const corte = { clips: [{ ...tl.clips[0], salida: 2 }, { ...tl.clips[0], id: 'c2', entrada: 2, fundido: 0.3 }], textos: [] }
  const a = vista.cuadroSalida('p', corte, 1)
  const b = vista.cuadroSalida('p', corte, 1)
  assert.equal(vista.pendientes.size, 1, 'dos pedidos simultáneos comparten render')
  const [salida1, salida2] = await Promise.all([a, b])
  assert.ok(salida1 && existsSync(join(dir, salida1.archivo)))
  assert.deepEqual(salida1, salida2)
  assert.equal(vista.pendientes.size, 0)
  const desdeFoto = { ...corte, clips: [{ ...corte.clips[0], fuente: 'm1', ajustes: { acercar: 0.06 } }, corte.clips[1]] }
  const congelado = await vista.cuadroSalida('p', desdeFoto, 1)
  assert.ok(congelado)
  const muestra = spawnSync('ffmpeg', ['-v', 'error', '-i', join(dir, congelado.archivo), '-vf', 'crop=2:2:640:360,format=rgb24', '-frames:v', '1', '-f', 'rawvideo', '-'])
  const [rojo, verde, azul] = muestra.stdout
  assert.ok(rojo > 240 && verde < 12 && azul < 12, 'el rojo de la foto se conserva al empezar el fundido ' + [rojo, verde, azul])
  console.log('vista previa renderizada: todo bien')
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 })
}
