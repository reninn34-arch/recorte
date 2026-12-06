// Los efectos y el movimiento de cámara de Flow (src/shared/efectos.ts y src/main/efectospropios.ts): los pedidos se
// arman bien, lo que llega de fuera se valida, y «Mis efectos» se guarda, se edita, se borra y tiene su vista previa.
// npm run prueba:efectos
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const datos = mkdtempSync(join(tmpdir(), 'recorte-efectos-'))
process.env.RECORTE_USERDATA = datos
const E = await import('../src/shared/efectos.ts')
const P = await import('../src/main/efectospropios.ts')

try {
  // 1. La cámara: cada movimiento sale en el pedido; la fija no lleva velocidad; la escena se suma.
  for (const m of E.MOVIMIENTOS_CAMARA) assert.ok(E.promptCamara(m.id, 'normal').includes(m.prompt), m.id)
  assert.ok(E.promptCamara('acercar', 'lenta').includes('very slow'))
  assert.ok(!E.promptCamara('fija', 'rapida').includes('fast'))
  assert.ok(E.promptCamara('orbita', 'normal', 'la doctora sonríe').includes('la doctora sonríe'))
  assert.ok(E.promptCamara('no-existe', 'no-existe').includes(E.MOVIMIENTOS_CAMARA[0].prompt), 'lo desconocido cae al primero')

  // 2. Los efectos listos: ids únicos, válidos, con categoría conocida y texto.
  const ids = E.EFECTOS_LISTOS.map((e) => e.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const e of E.EFECTOS_LISTOS) {
    assert.match(e.id, E.ID_EFECTO)
    assert.ok(E.CATEGORIAS_EFECTO.includes(e.categoria), e.id)
    assert.ok(e.cambio.length > 20 && e.descripcion.length > 10, e.id)
  }
  assert.ok(E.pedidoDeEfecto('rain').startsWith('Edit this video. Change: rain. Keep: everything else exactly as it is'))
  assert.ok(E.pedidoDeEfecto('rain', 'la cara').includes('Keep: la cara.'))

  // 3. Lo que llega de fuera se limpia.
  assert.equal(E.idDeNombre('Sonrisa brillante'), 'sonrisa-brillante')
  assert.equal(E.idDeNombre('Sonrisa brillante', ['sonrisa-brillante']), 'sonrisa-brillante-2')
  assert.equal(E.idDeNombre('¡¡¡'), 'efecto')
  assert.equal(E.limpiarEfectoPropio({ nombre: '', cambio: 'x' }), null)
  assert.equal(E.limpiarEfectoPropio({ nombre: 'a', cambio: '' }), null)
  assert.equal(E.limpiarEfectoPropio('nada'), null)
  const raro = E.limpiarEfectoPropio({ id: '../../etc', nombre: 'Raro', cambio: 'x'.repeat(5000), categoria: 'Otra', copiaDe: '../x' })
  assert.match(raro.id, E.ID_EFECTO)
  assert.equal(raro.cambio.length, 1500)
  assert.equal(raro.categoria, 'Estilo')
  assert.equal(raro.copiaDe, undefined)

  // 4. Mis efectos: crear, listar, editar, copiar uno listo (nunca lo pisa), borrar.
  assert.deepEqual(P.listarEfectosPropios(), [])
  const a = P.guardarEfectoPropio({ nombre: 'Sonrisa brillante', cambio: 'the person smiles and the teeth sparkle' })
  assert.equal(a.id, 'sonrisa-brillante')
  const b = P.guardarEfectoPropio({ id: a.id, nombre: 'Sonrisa brillante', cambio: 'otra cosa', categoria: 'Fantasía' })
  assert.equal(b.id, a.id)
  assert.equal(b.creado, a.creado)
  assert.equal(P.listarEfectosPropios().length, 1)
  assert.equal(P.listarEfectosPropios()[0].cambio, 'otra cosa')
  const copia = P.guardarEfectoPropio({ id: 'explosion', nombre: 'Explosión', cambio: 'mi versión', copiaDe: 'explosion' })
  assert.notEqual(copia.id, 'explosion', 'un efecto listo no se pisa')
  assert.equal(P.listarEfectosPropios().length, 2)
  assert.throws(() => P.guardarEfectoPropio({ nombre: 'sin cambio' }))

  // 5. La vista previa: un video corto, sin sonido, que se guarda con el efecto y se va con él.
  const ffmpeg = spawnSync('ffmpeg', ['-version'])
  if (ffmpeg.status === 0) {
    const origen = join(datos, 'origen.mp4')
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24:duration=6', '-pix_fmt', 'yuv420p', origen])
    assert.equal(r.status, 0)
    assert.equal(await P.guardarVista(a.id, origen), true)
    assert.ok(existsSync(join(P.carpetaVistas(), `${a.id}.mp4`)))
    assert.deepEqual(P.vistasHechas(), [a.id])
    assert.equal(await P.guardarVista('../malo', origen), false)
    // Cambiar solo el nombre conserva la vista; cambiar lo que hace el efecto la quita.
    P.guardarEfectoPropio({ id: a.id, nombre: 'Otro nombre', cambio: 'otra cosa', categoria: 'Fantasía' })
    assert.deepEqual(P.vistasHechas(), [a.id])
    P.guardarEfectoPropio({ id: a.id, nombre: 'Otro nombre', cambio: 'algo distinto' })
    assert.deepEqual(P.vistasHechas(), [])
    assert.equal(await P.guardarVista(a.id, origen), true)
    P.borrarEfectoPropio(a.id)
    assert.deepEqual(P.vistasHechas(), [])
  } else console.log('(sin ffmpeg: se salta la vista previa)')
  P.borrarEfectoPropio(a.id)
  assert.equal(P.listarEfectosPropios().length, 1)
  console.log('Efectos y cámara: bien.')
} finally {
  rmSync(datos, { recursive: true, force: true })
}
