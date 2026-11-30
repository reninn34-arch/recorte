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
  // El antes/después que se desliza son dos clips (la foto de antes y la de después, que entra con una cortina).
  assert.equal(tl.clips.length, 8)
  assert.ok(tl.clips.every((c) => c.fuente !== FUENTE_PRINCIPAL), 'ningún tramo del video hecho')
  assert.equal(tl.clips[1].fuente !== FUENTE_PRINCIPAL, true, 'la frase ya no es un tramo del video hecho')
  assert.equal(tl.clips[3].fuente !== FUENTE_PRINCIPAL && tl.clips[4].fuente !== FUENTE_PRINCIPAL, true, 'el collage y el antes/después de lado son clips lisos')
  const [antes, despues] = [tl.clips[5], tl.clips[6]]
  assert.ok(r.medios.find((m) => m.id === antes.fuente)?.ruta.endsWith('foto.jpg') && r.medios.find((m) => m.id === despues.fuente)?.ruta.endsWith('foto.jpg'), 'deslizar: la foto de antes y la de después')
  assert.equal(despues.transicion, 'cortina-derecha', 'el después entra con una cortina de izquierda a derecha')
  assert.ok(despues.fundido >= 0.3 && Math.abs(antes.salida - 0.3) < 0.01, 'la cortina empieza a los 0,3 s y tarda')
  assert.ok(antes.llenar && despues.llenar && tl.clips[0].llenar, 'las fotos llenan el cuadro, como en el kit')
  // El collage con una zona tapada: la foto es una copia con esa zona difuminada.
  const tapada = r.medios.find((m) => m.id === tl.capas.find((c) => c.inicio === 9)?.fuente)
  assert.ok(tapada && /-tapada-/.test(tapada.ruta), 'la foto tapada es una copia difuminada')
  const fondo = r.medios.find((m) => m.id === tl.clips[1].fuente)
  assert.ok(fondo && fondo.tipo === 'imagen', 'el fondo es una imagen de la biblioteca')
  const lineas = tl.textos.filter((t) => t.inicio === 2)
  assert.deepEqual(lineas.map((t) => t.texto), ['UN PROBLEMA DE AÑOS', 'NO SE RESUELVE', 'EN UN DÍA'], 'una línea por rótulo')
  assert.ok(lineas[0].y < lineas[1].y && lineas[1].y < lineas[2].y, 'apiladas de arriba abajo')
  assert.ok(lineas[2].tamano > lineas[0].tamano * 2 && lineas[2].color === '#ff0000', 'la destacada, más grande y en el acento')
  assert.equal(r.fijos, 0)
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

  // El objeto de museo, las fotos apiladas, una foto con zonas tapadas y un video más corto que su tramo: todo suelto.
  ff('-f', 'lavfi', '-i', 'testsrc2=s=320x240:d=1.5:r=30', '-pix_fmt', 'yuv420p', join(trabajo, 'entrada', 'corto.mp4'))
  writeFileSync(
    join(trabajo, 'piezas.json'),
    JSON.stringify({
      ancho: 540, alto: 960, duracion: 12,
      momentos: [
        { tipo: 'objeto', archivo: 'entrada/foto.jpg', fondo: '#1a1714', desde: 0, hasta: 3, ancho: 0.5, rotulo: 'El cohete' },
        { tipo: 'apiladas', fotos: ['entrada/foto.jpg', 'entrada/foto.jpg', 'entrada/foto.jpg'], fondo: 'entrada/foto.jpg', oscurecer_fondo: 0.5, desde: 3, hasta: 5.5 },
        { tipo: 'foto', archivo: 'entrada/foto.jpg', desde: 5.5, hasta: 8, tapar: [[0.1, 0.1, 0.4, 0.3]] },
        { tipo: 'video', archivo: 'entrada/corto.mp4', inicio: 0.5, desde: 8, hasta: 10 },
        { tipo: 'pieza-propia', desde: 10, hasta: 12 }
      ]
    })
  )
  const p = await proyectoDesdeReceta(join(trabajo, 'piezas.json'), trabajo, proyecto, 12)
  assert.ok(p, 'las piezas se convierten')
  const pt = p.timeline
  const medio = (id) => p.medios.find((m) => m.id === id)
  // Un píxel de una imagen (x, y en fracciones), con ffmpeg.
  const pixel = (ruta, fx, fy) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', ruta, '-vf', `format=rgb24,crop=1:1:trunc(iw*${fx}):trunc(ih*${fy})`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' })
    assert.equal(r.status, 0)
    return [...r.stdout.subarray(0, 3)]
  }
  // Objeto: el fondo liso bajo el cono de luz del foco (en la imagen, no como filtro, para no oscurecer el rótulo) y el
  // objeto como capa con su marco, su sombra y su entrada que crece.
  const obj = pt.capas.find((c) => c.inicio === 0)
  const fondoObj = medio(pt.clips[0].fuente)
  assert.ok(/fondo-foco-/.test(fondoObj.ruta) && !pt.clips[0].filtros, 'el fondo del objeto, con el foco en la imagen')
  const [arriba, esquina] = [pixel(fondoObj.ruta, 0.5, 0.2), pixel(fondoObj.ruta, 0.02, 0.98)]
  assert.ok(arriba[0] > 0x1a && esquina[0] < 0x1a * 0.4, `el cono aclara arriba al centro y las esquinas quedan en penumbra: ${arriba} ${esquina}`)
  assert.ok(obj && obj.borde > 0 && obj.colorBorde === '#b0843e' && obj.sombraCapa > 0, 'el objeto con su marco y su sombra')
  assert.ok(obj.claves.ancho[0].v < obj.claves.ancho[1].v && obj.claves.ancho[1].v < obj.claves.ancho[2].v, 'crece al entrar y sigue creciendo despacio')
  const cohete = pt.textos.find((t) => t.texto === 'El cohete' && t.inicio === 0)
  assert.ok(cohete, 'con su rótulo')
  // El rótulo del kit: la eme a 0,104 del ancho (1,86 rótulos del editor: 0,104 ÷ (0,06 × 0,93)) con su borde de arriba a 0,105 del alto.
  assert.ok(Math.abs(cohete.tamano - 1.86) < 0.02 && Math.abs(cohete.y - 0.134) < 0.01, `del tamaño y en el sitio del kit: ${cohete.tamano} ${cohete.y}`)
  // Apiladas: tres capas que caen escalonadas, giradas, con borde de papel, en blanco y negro y sobre el fondo oscurecido.
  const pilas = pt.capas.filter((c) => c.inicio >= 3 && c.inicio < 5.5)
  assert.equal(pilas.length, 3)
  assert.ok(pilas[1].inicio > pilas[0].inicio && pilas[2].inicio > pilas[1].inicio, 'escalonadas')
  assert.ok(pilas.every((c) => c.colorBorde === '#f4f1ea' && c.claves.ancho[0].v > c.claves.ancho[1].v && c.claves.opacidad[0].v === 0), 'caen desde más grandes y aparecen')
  assert.ok(pilas.every((c) => /-gris-/.test(medio(c.fuente).ruta)), 'en blanco y negro')
  assert.ok(new Set(pilas.map((c) => c.giro)).size === 3, 'cada una con su giro')
  const fondoPila = pt.clips.find((c) => /-fondo-/.test(medio(c.fuente)?.ruta) && c.ajustes?.exposicion < 0)
  assert.ok(fondoPila, 'el fondo de las apiladas, oscurecido')
  assert.deepEqual([medio(fondoPila.fuente).ancho, medio(fondoPila.fuente).alto], [540, 960], 'y recortado a la medida del cuadro (lo cubre, como en el kit)')
  // La foto con una zona tapada: la zona va en el clip y sigue el acercamiento lento.
  const tapadaClip = pt.clips.find((c) => c.zonas?.length)
  assert.ok(tapadaClip, 'la foto lleva su zona tapada')
  const z = tapadaClip.zonas[0]
  assert.equal(z.modo, 'desenfoque')
  assert.ok(z.x > 0 && z.x < 0.5 && z.y > 0 && z.y < 0.5 && z.recorrido?.length > 1, 'en su sitio y siguiendo a la cámara')
  // La foto (600×800) llena el cuadro de 540×960 (×1,2, sobran 90 px por lado): la zona de x 0,1–0,4 de la foto cae en
  // −0,03–0,37 del cuadro (su centro, 0,167) y la de y 0,1–0,3, igual.
  assert.ok(tapadaClip.llenar && Math.abs(z.x - 0.167) < 0.01 && Math.abs(z.y - 0.2) < 0.01, `donde cae en la foto que llena el cuadro: ${z.x} ${z.y}`)
  // El video corto: su tramo hasta el final y su último cuadro quieto para lo que falta.
  const corto = pt.clips.findIndex((c) => medio(c.fuente)?.ruta.endsWith('corto.mp4'))
  assert.ok(corto >= 0 && Math.abs(pt.clips[corto].salida - 1.5) < 0.05, 'el video, hasta donde dura')
  const quieto = pt.clips[corto + 1]
  assert.ok(medio(quieto.fuente).tipo === 'imagen' && Math.abs(quieto.salida - quieto.entrada - 1) < 0.06, 'y su último cuadro quieto el resto')
  assert.ok(pt.clips[corto].llenar && quieto.llenar, 'el video horizontal llena el cuadro vertical, como en el kit')
  // Una pieza que el editor no conoce sigue entrando como tramo del video hecho.
  assert.equal(p.fijos, 1)
  assert.equal(pt.clips[pt.clips.length - 1].fuente, FUENTE_PRINCIPAL)

  // Un objeto sobre una foto: la foto, a la medida del cuadro y con el foco encima.
  writeFileSync(
    join(trabajo, 'objeto-foto.json'),
    JSON.stringify({ ancho: 540, alto: 960, duracion: 3, momentos: [{ tipo: 'objeto', archivo: 'entrada/foto.jpg', fondo: 'entrada/foto.jpg', desde: 0, hasta: 3 }] })
  )
  const of = await proyectoDesdeReceta(join(trabajo, 'objeto-foto.json'), trabajo, proyecto, 3)
  const fondoFoto = of.medios.find((m) => m.id === of.timeline.clips[0].fuente)
  assert.ok(/-foco-/.test(fondoFoto.ruta) && fondoFoto.ancho === 540 && fondoFoto.alto === 960, `la foto del fondo con el foco: ${fondoFoto.ruta}`)
  const original = pixel(of.medios.find((m) => /-fondo-/.test(m.ruta)).ruta, 0.02, 0.98)
  assert.ok(pixel(fondoFoto.ruta, 0.02, 0.98).every((v, i) => v <= original[i] * 0.5 + 4), 'la esquina en penumbra')
  console.log('receta → editor: objeto, apiladas, zonas tapadas y video corto editables ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
