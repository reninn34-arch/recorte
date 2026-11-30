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
      ancho: 540, alto: 960, duracion: 10, fondo: '#101820', color_acento: '#ff0000',
      momentos: [
        { tipo: 'foto', archivo: 'entrada/foto.jpg', desde: 0, hasta: 2 },
        { tipo: 'texto', desde: 2, hasta: 5, lineas: ['UN PROBLEMA DE AÑOS', 'NO SE RESUELVE', 'EN UN DÍA'], destacar: 2 },
        { tipo: 'foto', archivo: 'entrada/foto.jpg', desde: 5, hasta: 6 },
        { tipo: 'collage', desde: 6, hasta: 7, fotos: ['entrada/foto.jpg', 'entrada/foto.jpg', 'entrada/foto.jpg'], columnas: 2, rotulos: ['uno', 'dos', 'tres'] },
        { tipo: 'comparar', desde: 7, hasta: 8, antes: 'entrada/foto.jpg', despues: 'entrada/foto.jpg', modo: 'lado', rotulos: ['Antes', 'Después'] },
        { tipo: 'comparar', desde: 8, hasta: 9, antes: 'entrada/foto.jpg', despues: 'entrada/foto.jpg', modo: 'deslizar' },
        { tipo: 'collage', desde: 9, hasta: 10, fotos: ['entrada/foto.jpg'], tapar: { 0: [[0, 0, 1, 0.2]] } }
      ],
      subtitulos: {
        animacion: 'pintar', pintado: '#FFD400', caja: null,
        frases: [
          { texto: 'Si en las fotos', desde: 0.4, hasta: 1.9, palabras: [0.4, 0.6, 0.9, 1.2] },
          { texto: 'sonríes con la boca cerrada', desde: 1.9, hasta: 3.1, palabras: [1.9, 2.4] }
        ]
      }
    })
  )
  const r = await proyectoDesdeReceta(join(trabajo, 'receta.json'), trabajo, proyecto, 10)
  assert.ok(r, 'la receta se convierte')
  const tl = r.timeline
  assert.equal(tl.clips.length, 7)
  assert.equal(tl.clips[1].fuente !== FUENTE_PRINCIPAL, true, 'la frase ya no es un tramo del video hecho')
  assert.equal(tl.clips[3].fuente !== FUENTE_PRINCIPAL && tl.clips[4].fuente !== FUENTE_PRINCIPAL, true, 'el collage y el antes/después de lado son clips lisos')
  assert.equal(tl.clips[5].fuente, FUENTE_PRINCIPAL, 'el antes/después que se desliza sigue siendo un tramo hecho')
  assert.equal(tl.clips[6].fuente, FUENTE_PRINCIPAL, 'un collage con zonas tapadas, también')
  const fondo = r.medios.find((m) => m.id === tl.clips[1].fuente)
  assert.ok(fondo && fondo.tipo === 'imagen', 'el fondo es una imagen de la biblioteca')
  const lineas = tl.textos.filter((t) => t.inicio === 2)
  assert.deepEqual(lineas.map((t) => t.texto), ['UN PROBLEMA DE AÑOS', 'NO SE RESUELVE', 'EN UN DÍA'], 'una línea por rótulo')
  assert.ok(lineas[0].y < lineas[1].y && lineas[1].y < lineas[2].y, 'apiladas de arriba abajo')
  assert.ok(lineas[2].tamano > lineas[0].tamano * 2 && lineas[2].color === '#ff0000', 'la destacada, más grande y en el acento')
  assert.equal(r.fijos, 2)
  // El collage: 3 fotos en rejilla de 2 columnas, escalonadas, cada una con su rótulo.
  const fotos = tl.capas.filter((c) => c.inicio >= 6 && c.inicio < 7)
  assert.equal(fotos.length, 3)
  assert.ok(fotos[1].inicio > fotos[0].inicio && fotos[1].x > fotos[0].x && fotos[2].y > fotos[0].y && fotos[2].x === fotos[0].x, 'rejilla de 2 columnas, escalonada')
  assert.deepEqual(tl.textos.filter((t) => t.inicio >= 6 && t.inicio < 7).map((t) => t.texto), ['uno', 'dos', 'tres'])
  // El antes/después de lado: cada foto en su mitad, recortada para llenarla.
  const lado = tl.capas.filter((c) => c.inicio === 7)
  assert.equal(lado.length, 2)
  assert.ok(Math.abs(lado[0].x - 0.25) < 0.01 && Math.abs(lado[1].x - 0.75) < 0.01 && lado[0].recorte, 'cada una en su mitad, con recorte')
  assert.deepEqual(tl.textos.filter((t) => t.inicio === 7).map((t) => t.texto), ['Antes', 'Después'])
  // Subtítulos palabra por palabra: «pintar» con su color y, si cuadran, los segundos de cada palabra desde la frase.
  const subs = tl.textos.filter((t) => t.subtitulo)
  assert.equal(subs.length, 2)
  assert.ok(subs.every((t) => t.animacion === 'pintar' && t.pintado === '#ffd400'), 'los subtítulos se pintan palabra por palabra')
  assert.deepEqual(subs[0].tiempos, [0, 0.2, 0.5, 0.8], 'al ritmo de la voz')
  assert.equal(subs[1].tiempos, undefined, 'si no cuadran con las palabras, se reparten')
  console.log('receta → editor: frase sobre fondo liso editable ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
