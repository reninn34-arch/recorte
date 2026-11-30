// La receta del agente trae frases sobre fondo liso: en el editor son un fondo de un color y un rótulo por línea
// (editables), no un tramo del video ya hecho. npm run prueba:receta-texto
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pngLiso, proyectoDesdeReceta } from '../src/main/recetaeditor.ts'
import { FUENTE_PRINCIPAL } from '../src/shared/timeline.ts'

const dir = mkdtempSync(join(tmpdir(), 'recorte-receta-texto-'))
try {
  const trabajo = join(dir, 'trabajo')
  const proyecto = join(dir, 'proyecto')
  mkdirSync(join(trabajo, 'entrada'), { recursive: true })
  mkdirSync(proyecto)
  const ff = (...a) => assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', ...a]).status, 0, a.join(' '))
  ff('-f', 'lavfi', '-i', 'testsrc2=s=600x800', '-frames:v', '1', join(trabajo, 'entrada', 'foto.jpg'))

  // El PNG liso lo lee ffmpeg y es del color pedido.
  const png = join(dir, 'liso.png')
  writeFileSync(png, pngLiso(6, 10, [200, 20, 30]))
  const px = spawnSync('ffmpeg', ['-v', 'error', '-i', png, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' })
  assert.equal(px.status, 0)
  assert.deepEqual([...px.stdout.subarray(0, 3)], [200, 20, 30], 'el PNG liso es del color pedido')

  writeFileSync(
    join(trabajo, 'receta.json'),
    JSON.stringify({
      ancho: 540, alto: 960, duracion: 6.5, fondo: '#101820', color_acento: '#ff0000',
      momentos: [
        { tipo: 'foto', archivo: 'entrada/foto.jpg', desde: 0, hasta: 2 },
        { tipo: 'texto', desde: 2, hasta: 5, lineas: ['UN PROBLEMA DE AÑOS', 'NO SE RESUELVE', 'EN UN DÍA'], destacar: 2 },
        { tipo: 'foto', archivo: 'entrada/foto.jpg', desde: 5, hasta: 6 },
        { tipo: 'collage', desde: 6, hasta: 6.5, fotos: ['entrada/foto.jpg'] }
      ]
    })
  )
  const r = await proyectoDesdeReceta(join(trabajo, 'receta.json'), trabajo, proyecto, 6.5)
  assert.ok(r, 'la receta se convierte')
  const tl = r.timeline
  assert.equal(tl.clips.length, 4)
  assert.equal(tl.clips[1].fuente !== FUENTE_PRINCIPAL, true, 'la frase ya no es un tramo del video hecho')
  assert.equal(tl.clips[3].fuente, FUENTE_PRINCIPAL, 'lo que sigue sin poder soltarse (un collage) queda como tramo hecho')
  const fondo = r.medios.find((m) => m.id === tl.clips[1].fuente)
  assert.ok(fondo && fondo.tipo === 'imagen', 'el fondo es una imagen de la biblioteca')
  const lineas = tl.textos.filter((t) => t.inicio === 2)
  assert.deepEqual(lineas.map((t) => t.texto), ['UN PROBLEMA DE AÑOS', 'NO SE RESUELVE', 'EN UN DÍA'], 'una línea por rótulo')
  assert.ok(lineas[0].y < lineas[1].y && lineas[1].y < lineas[2].y, 'apiladas de arriba abajo')
  assert.ok(lineas[2].tamano > lineas[0].tamano * 2 && lineas[2].color === '#ff0000', 'la destacada, más grande y en el acento')
  assert.equal(r.fijos, 1, 'solo el collage queda fijo')
  console.log('receta → editor: frase sobre fondo liso editable ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
