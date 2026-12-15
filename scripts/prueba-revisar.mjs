import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * Prueba de `kit.py revisar` (sin modelos ni cuentas): un video con un tramo negro en medio. Las medidas lo marcan,
 * sacan su cuadro en grande a revisar-marcados.jpg y revisar.md dice «Mira solo esto» con ese segundo; un video sin
 * nada raro no marca nada y dice que basta una mirada al ritmo.
 * Uso: node scripts/prueba-revisar.mjs
 */
const raiz = resolve(import.meta.dirname, '..')
const kit = join(raiz, 'python', 'kit', 'kit.py')
const dir = mkdtempSync(join(tmpdir(), 'recorte-revisar-'))
const python = process.platform === 'win32' ? 'python' : 'python3'

function correr(orden, args) {
  const r = spawnSync(orden, args, { cwd: dir, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`${orden} ${args.join(' ')} falló: ${(r.stderr || r.stdout).slice(-800)}`)
  return r.stdout
}
const json = (salida) => JSON.parse(salida.trim().split('\n').at(-1))

try {
  // 2 s de imagen, 1,5 s de negro y 2 s de imagen.
  correr('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=360x640:d=2', '-f', 'lavfi', '-i', 'color=c=black:s=360x640:d=1.5', '-f', 'lavfi', '-i', 'smptebars=s=360x640:d=2',
    '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0,format=yuv420p', '-r', '24', 'con-hueco.mp4'])
  const r = json(correr(python, [kit, 'revisar', 'con-hueco.mp4']))
  if (!r.marcados?.length) throw new Error(`El tramo negro no quedó marcado: ${JSON.stringify(r)}`)
  const negro = r.marcados.find((m) => m.segundo >= 2 && m.segundo <= 3.5)
  if (!negro || !/vacío/.test(negro.por)) throw new Error(`El tramo negro no está entre lo marcado: ${JSON.stringify(r.marcados)}`)
  if (!r.imagenes.marcados || !existsSync(join(dir, r.imagenes.marcados))) throw new Error(`Falta revisar-marcados.jpg: ${JSON.stringify(r.imagenes)}`)
  const md = readFileSync(join(dir, 'revision', 'revisar.md'), 'utf8')
  if (!md.includes('## Mira solo esto') || !md.includes(`${negro.segundo} s:`)) throw new Error(`revisar.md no dice qué mirar:\n${md}`)
  console.log(`marca el tramo vacío (${negro.segundo} s) y lo saca en grande ✓`)

  // Un video parejo, con cortes cada 1,5 s: nada que marcar.
  correr('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=360x640:d=1.5', '-f', 'lavfi', '-i', 'smptebars=s=360x640:d=1.5', '-f', 'lavfi', '-i', 'testsrc=s=360x640:d=1.5',
    '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0,format=yuv420p', '-r', '24', 'parejo.mp4'])
  const p = json(correr(python, [kit, 'revisar', 'parejo.mp4']))
  if (p.marcados.length || p.imagenes.marcados) throw new Error(`Un video parejo no debería marcar nada: ${JSON.stringify(p.marcados)}`)
  if (existsSync(join(dir, 'revision', 'revisar-marcados.jpg'))) throw new Error('Quedó la hoja de marcados de la revisión anterior.')
  if (!readFileSync(join(dir, 'revision', 'revisar.md'), 'utf8').includes('Las medidas no marcaron nada')) throw new Error('revisar.md no dice que no hay nada marcado.')
  console.log('un video parejo no marca nada ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
