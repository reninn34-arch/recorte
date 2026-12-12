// La clave `editor` de la receta: operaciones del editor (claves con curva, animaciones de texto, zoom…) que se aplican sobre
// lo armado, y el inventario con la numeración para escribirlas. Sin Recorte ni créditos. npm run prueba:editor-receta
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aplicarOperaciones, describirTimelineParaAgente, validarOperaciones } from '../src/shared/chat.ts'
import { proyectoDesdeReceta } from '../src/main/recetaeditor.ts'

const dir = mkdtempSync(join(tmpdir(), 'editor-receta-'))
try {
  const trabajo = join(dir, 'trabajo')
  mkdirSync(join(trabajo, 'entrada'), { recursive: true })
  const ff = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0xC83232:s=800x450', '-frames:v', '1', join(trabajo, 'entrada', 'roja.jpg')])
  assert.equal(ff.status, 0)
  writeFileSync(join(trabajo, 'receta.json'), JSON.stringify({
    ancho: 1920, alto: 1080, fps: 30, duracion: 4,
    momentos: [
      { tipo: 'foto', archivo: 'entrada/roja.jpg', desde: 0, hasta: 2, acercar: false, rotulo: 'Uno' },
      { tipo: 'foto', archivo: 'entrada/roja.jpg', desde: 2, hasta: 4, acercar: false, rotulo: 'Dos' }
    ]
  }))
  const armado = await proyectoDesdeReceta(join(trabajo, 'receta.json'), trabajo, join(dir, 'proyecto'), 4)
  assert.ok(armado, 'la receta se convierte en proyecto')
  const antes = armado.timeline
  assert.ok(antes.textos.length >= 2 && antes.clips.length >= 2)

  // Lo que escribe un especialista: un texto que crece con curva «frena», una entrada borrosa a nítida y un golpe de zoom en el clip 2.
  const crudo = [
    { op: 'cambiar_texto', texto_n: 1, animacion: 'desenfoque' },
    { op: 'clave_texto', texto_n: 2, parametro: 'tamano', en: 0, valor: 1 },
    { op: 'clave_texto', texto_n: 2, parametro: 'tamano', en: 1.2, valor: 1.5, curva: 'frena' },
    { op: 'clave', clip: 2, parametro: 'zoom', en: 0, valor: 1 },
    { op: 'clave', clip: 2, parametro: 'zoom', en: 0.6, valor: 1.3 },
    { op: 'no_existe', clip: 1 }
  ]
  const ops = validarOperaciones(crudo)
  assert.equal(ops.length, crudo.length - 1) // lo que no existe se descarta y se avisa
  const mediosDur = Object.fromEntries(armado.medios.map((m) => [m.id, m.duracion]))
  const r = aplicarOperaciones(antes, ops, { duracionFuente: 4, medios: mediosDur })
  assert.equal(r.fallos.length, 0, r.fallos.join('\n'))
  const t1 = r.timeline.textos[0]
  const t2 = r.timeline.textos[1]
  assert.equal(t1.animacion, 'desenfoque')
  assert.ok(JSON.stringify(t2).includes('tamano') && JSON.stringify(t2).includes('frena'), 'la clave con curva queda en el texto')
  assert.ok(JSON.stringify(r.timeline.clips[1]).includes('1.3'), 'la clave de zoom queda en el clip')
  const nombres = Object.fromEntries(armado.medios.map((m) => [m.id, m.nombre]))
  const inventario = describirTimelineParaAgente(r.timeline, undefined, 4, 12_000, nombres, { compacto: true, secciones: ['clips', 'textos', 'capas', 'sonido'] })
  assert.match(inventario, /Clips/)
  assert.match(inventario, /Textos/)
  assert.match(inventario, /Uno/)
  console.log('clave «editor» de la receta: operaciones aplicadas e inventario ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
