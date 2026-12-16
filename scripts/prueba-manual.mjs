import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * Prueba de `kit.py manual`: el agente lee lo esencial y el índice, y trae solo las partes que usa,
 * en vez de los dos manuales enteros (RECETA.md y EDITOR.md).
 * Uso: node scripts/prueba-manual.mjs
 */

const raiz = resolve(import.meta.dirname, '..')
const origen = join(raiz, 'python', 'kit')
const dir = mkdtempSync(join(tmpdir(), 'recorte-manual-'))
const python = process.platform === 'win32' ? 'python' : 'python3'

function manual(...partes) {
  const r = spawnSync(python, ['kit/kit.py', 'manual', ...partes], { cwd: dir, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`kit.py manual ${partes.join(' ')} falló: ${(r.stderr || r.stdout).slice(-800)}`)
  return r.stdout
}

try {
  mkdirSync(join(dir, 'kit'))
  for (const n of ['kit.py', 'RECETA.md', 'EDITOR.md']) copyFileSync(join(origen, n), join(dir, 'kit', n))
  const enteros = ['RECETA.md', 'EDITOR.md'].reduce((t, n) => t + readFileSync(join(origen, n), 'utf8').length, 0)

  const corto = manual()
  if (!corto.includes('## Reglas')) throw new Error('El manual corto no trae las reglas')
  if (!/\(\d+ líneas\)/.test(corto)) throw new Error('El manual corto no trae el índice de partes')
  if (!corto.includes('La voz')) throw new Error('El índice no nombra la parte de la voz')
  if (!corto.includes('## Si falta algo en el editor')) throw new Error('Lo esencial no trae la regla de no aplanar en un video lo que falta en el editor')
  if (corto.length > enteros / 4) throw new Error(`El manual corto no es corto: ${corto.length} de ${enteros} letras`)
  console.log(`manual corto: ${corto.length} de ${enteros} letras ✓`)

  const voz = manual('voz')
  if (!voz.includes('## La voz')) throw new Error('`manual voz` no trae la parte de la voz')
  if (voz.includes('## Escena 2.5D')) throw new Error('`manual voz` trae partes que no se pidieron')
  console.log('manual voz: solo la voz ✓')

  const texto = manual('texto')
  if (!/^## Rótulos/m.test(texto)) throw new Error('`manual texto` no trae la parte de rótulos del editor')
  console.log('manual texto: la parte del editor ✓')

  const nada = manual('palabra-que-no-existe')
  if (!/índice|indice|no hay/i.test(nada)) throw new Error(`Una palabra sin parte no avisa: ${nada.slice(0, 200)}`)
  console.log('palabra sin parte: avisa ✓')

  if (!corto.includes('kit.py comparar')) throw new Error('Lo esencial no dice que hay que comparar con la referencia')
  const comparar = manual('comparar')
  if (!comparar.includes('kit.py comparar salida/x.mp4')) throw new Error('`manual comparar` no trae cómo comparar con la referencia')
  console.log('manual comparar: encuentra la parte por lo que dice ✓')

  rmSync(join(dir, 'kit', 'RECETA.md'))
  const sinManual = spawnSync(python, ['kit/kit.py', 'manual'], { cwd: dir, encoding: 'utf8' })
  if (sinManual.status === 0 || !/RECETA\.md/.test(sinManual.stderr)) throw new Error(`Sin RECETA.md no falla diciendo cuál: ${sinManual.status} ${sinManual.stderr}`)
  console.log('sin un manual: falla y dice cuál ✓')
  console.log('Manual por partes: todo bien.')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
