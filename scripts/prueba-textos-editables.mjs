// Los textos se quedan como texto: la receta y las operaciones del editor llevan todo el estilo (brillo, bucle,
// espaciado, giro…) y `armar` avisa cuando una capa parece un texto pintado en una imagen. Sin Recorte ni créditos.
// npm run prueba:textos-editables
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aplicarOperaciones, validarOperaciones } from '../src/shared/chat.ts'
import { proyectoDesdeReceta } from '../src/main/recetaeditor.ts'

const python = process.env.RECORTE_PYTHON || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python')
const dir = mkdtempSync(join(tmpdir(), 'textos-editables-'))
try {
  const trabajo = join(dir, 'trabajo')
  mkdirSync(join(trabajo, 'entrada'), { recursive: true })
  const ff = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x202830:s=1080x1920', '-frames:v', '1', join(trabajo, 'entrada', 'fondo.jpg')])
  assert.equal(ff.status, 0)

  // 1. Un título copiado de una referencia, con todo su estilo, entra como texto del editor.
  writeFileSync(join(trabajo, 'receta.json'), JSON.stringify({
    ancho: 1080, alto: 1920, fps: 30, duracion: 3,
    momentos: [{ tipo: 'foto', archivo: 'entrada/fondo.jpg', desde: 0, hasta: 3, acercar: false }],
    textos: [{
      texto: 'OFERTA *HOY*', desde: 0.2, hasta: 2.8, x: 0.5, y: 0.3, tam: 0.11, color: '#ffffff', color_clave: '#ffd60a',
      contorno: 0.08, color_contorno: '#000000', sombra: 0.05, brillo: 0.3, color_brillo: '#00e5ff', bucle: 'latido',
      espaciado: 0.04, interlineado: 1.1, alineacion: 'izquierda', giro: -6, opacidad: 0.95, animacion: 'pop', salida: 'fundido'
    }, {
      texto: 'Una *idea*', desde: 0.5, hasta: 2, animacion: 'ola', fuente_clave: 'titular',
      dur_entrada: 0.7, altura_ola: -0.5, desenfoque_ola: 0.3
    }]
  }))
  const armado = await proyectoDesdeReceta(join(trabajo, 'receta.json'), trabajo, join(dir, 'proyecto'), 3)
  assert.ok(armado, 'la receta se convierte en proyecto')
  const t = armado.timeline.textos.find((x) => x.texto.includes('OFERTA'))
  assert.ok(t, 'el título está en la pista de texto')
  assert.equal(t.brillo, 0.3)
  assert.equal(t.colorBrillo, '#00e5ff')
  assert.equal(t.bucle, 'latido')
  assert.equal(t.alineacion, 'izquierda')
  assert.equal(t.giro, -6)
  assert.equal(t.espaciado, 0.04)
  assert.equal(t.contorno, 0.08)
  assert.equal(t.animacion, 'pop')
  const ola = armado.timeline.textos.find(x => x.animacion === 'ola')
  assert.equal(ola.fuenteClave, 'titular')
  assert.equal(ola.durEntrada, 0.7)
  assert.equal(ola.alturaOla, -0.5)
  assert.equal(ola.desenfoqueOla, 0.3)
  console.log('receta: el título con brillo, bucle, giro y alineación queda como texto editable ✓')

  // 2. Lo mismo con las operaciones del editor (cambio rápido o la clave `editor`), y quitarlo.
  const ops = validarOperaciones([
    { op: 'cambiar_texto', texto_n: 1, brillo: 0.2, color_brillo: '#ff00aa', bucle: 'balanceo' }
  ])
  assert.equal(ops.length, 1)
  const r = aplicarOperaciones(armado.timeline, ops, { duracionFuente: 3 })
  assert.equal(r.fallos.length, 0, r.fallos.join('\n'))
  const t2 = r.timeline.textos[0]
  assert.equal(t2.brillo, 0.2)
  assert.equal(t2.colorBrillo, '#ff00aa')
  assert.equal(t2.bucle, 'balanceo')
  const r2 = aplicarOperaciones(r.timeline, validarOperaciones([{ op: 'cambiar_texto', texto_n: 1, brillo: 0, bucle: 'ninguno' }]), { duracionFuente: 3 })
  assert.equal(r2.timeline.textos[0].brillo, undefined)
  assert.equal(r2.timeline.textos[0].bucle, undefined)
  console.log('operaciones: brillo y bucle se ponen y se quitan ✓')

  // 3. `armar` sospecha de un texto pintado en un PNG (y no de una figura recortada).
  const codigo = `
import sys
sys.path.insert(0, sys.argv[1])
from PIL import Image, ImageDraw, ImageFont
import kit
f = ImageFont.truetype(sys.argv[2], 90)
t = Image.new('RGBA', (700, 150), (0, 0, 0, 0)); ImageDraw.Draw(t).text((10, 20), 'OFERTA HOY', font=f, fill='white')
g = Image.new('RGBA', (400, 600), (0, 0, 0, 0)); d = ImageDraw.Draw(g); d.ellipse((150, 20, 250, 120), fill='red'); d.rectangle((120, 130, 280, 550), fill='blue')
print(kit.parece_texto(t), kit.parece_texto(g))
`
  const py = spawnSync(python, ['-c', codigo, join(process.cwd(), 'python', 'kit'), join(process.cwd(), 'python', 'fuentes', 'Anton-Regular.ttf')], { encoding: 'utf8' })
  assert.equal(py.status, 0, py.stderr)
  assert.equal(py.stdout.trim(), 'True False', 'el texto pintado se sospecha; la figura, no')
  console.log('armar: avisa del texto pintado en una imagen ✓')

  // 4. `armar` avisa de un video hecho por el agente puesto encima (un título de cristal aplanado, un emoji que se mece),
  // y no del material del usuario, de los recortes del kit ni de las tomas generadas.
  const codigoVideo = `
import os, sys
sys.path.insert(0, sys.argv[1])
import kit
class L:
    base = sys.argv[2]
    def ruta(self, a): return os.path.join(self.base, a)
l = L()
l.capas = [{'video': True, 'archivo': n} for n in ('cristal-navidena.webm', 'entrada/mi-toma.mp4', 'medios/persona-recorte.webm',
           'medios/clip-plaza.mp4', 'medios/emoji-balanceo.webm', 'medios/clip-persona-respirar.webm', 'sub/../entrada/otra.webm')] + [{'video': None, 'archivo': 'logo.png'}]
print('|'.join(a.split(':')[0] for a in kit.avisos_video_propio(l)))
`
  const pyv = spawnSync(python, ['-c', codigoVideo, join(process.cwd(), 'python', 'kit'), trabajo], { encoding: 'utf8' })
  assert.equal(pyv.status, 0, pyv.stderr)
  assert.equal(pyv.stdout.trim(), 'Capa 1 (cristal-navidena.webm)|Capa 5 (emoji-balanceo.webm)|Capa 6 (clip-persona-respirar.webm)', 'solo los videos hechos por el agente')
  console.log('armar: avisa del video hecho por el agente encima (y no del material ni de los recortes) ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
