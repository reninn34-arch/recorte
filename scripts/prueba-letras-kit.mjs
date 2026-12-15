// La letra de una referencia llega al agente como letra, no como imagen: `kit.py letra` la saca de kit/fuentes/, de
// «Mis letras» (por el servidor del kit, con su contraseña) o la pide a Google Fonts. Sin red: «Mis letras» es local.
// npm run prueba:letras-kit
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'letras-kit-'))
process.env.RECORTE_USERDATA = join(dir, 'datos')
const { agregarABiblioteca, letraParaKit } = await import('../src/main/bibliotecaletras.ts')
const { servirGraficos, datosServidorLetra } = await import('../src/main/servidorgraficos.ts')
const python = process.env.RECORTE_PYTHON || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python')
try {
  const raiz = join(dir, 'datos', 'creaciones')
  const trabajo = join(raiz, 'c1', 'trabajo')
  mkdirSync(join(trabajo, 'kit'), { recursive: true })
  cpSync(join('python', 'kit', 'kit.py'), join(trabajo, 'kit', 'kit.py'))
  cpSync(join('python', 'fuentes'), join(trabajo, 'kit', 'fuentes'), { recursive: true })

  // «Mis letras»: una que el usuario trajo antes (aquí, de su equipo).
  const mia = agregarABiblioteca(join('python', 'fuentes', 'Pacifico-Regular.ttf'), 400, 'Mi equipo')
  assert.ok(mia, 'la letra entra en «Mis letras»')
  const r = await letraParaKit({ base: trabajo, familia: 'pacifico' })
  assert.equal(r.de, 'mis letras')
  assert.ok(existsSync(join(trabajo, String(r.fuente))), 'la letra se copia a la carpeta de trabajo')
  const lista = await letraParaKit({ base: trabajo })
  assert.ok(Array.isArray(lista.mis_letras) && lista.mis_letras.some((l) => l.id === mia.id), 'sin nada: «Mis letras»')
  console.log('«Mis letras» se copia a la carpeta de trabajo ✓')

  // El kit la pide por el servidor, con la contraseña de rutas.json; fuera de las creaciones, no.
  await servirGraficos(raiz, async () => ({ ancho: 1, alto: 1 }), undefined, (p) => letraParaKit(p))
  const datos = datosServidorLetra()
  assert.ok(datos && datos.url.endsWith('/letra'))
  writeFileSync(join(trabajo, 'kit', 'rutas.json'), JSON.stringify({ letra: datos }))
  // Sin bloquear: el servidor del kit corre en este mismo proceso.
  const kit = (...args) =>
    new Promise((ok) =>
      execFile(python, ['kit/kit.py', 'letra', ...args], { cwd: trabajo, encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' } }, (e, stdout, stderr) =>
        ok({ status: e ? (e.code ?? 1) : 0, stdout, stderr })
      )
    )
  const libre = await kit('Bebas Neue')
  assert.equal(libre.status, 0, libre.stderr)
  assert.equal(JSON.parse(libre.stdout).fuente, 'kit/fuentes/BebasNeue-Regular.ttf')
  const deMias = await kit('Pacifico', '--peso', '400')
  assert.equal(deMias.status, 0, deMias.stderr)
  const j = JSON.parse(deMias.stdout)
  assert.equal(j.de, 'mis letras')
  assert.match(j.fuente, /^fuentes\/.+\.ttf$/)
  const todas = JSON.parse((await kit()).stdout)
  assert.ok(todas.en_kit.includes('BebasNeue') && todas.mis_letras.length === 1, 'la lista trae las del kit y «Mis letras»')
  const fuera = await fetch(datos.url, { method: 'POST', headers: { authorization: `Bearer ${datos.token}` }, body: JSON.stringify({ base: tmpdir() }) })
  assert.equal(fuera.status, 400, 'no copia fuera de las creaciones')
  const sinClave = await fetch(datos.url, { method: 'POST', body: JSON.stringify({ base: trabajo }) })
  assert.equal(sinClave.status, 401)
  console.log('kit.py letra: de kit/fuentes/ y de «Mis letras» por el servidor del kit ✓')
} catch (e) {
  console.error(e)
  process.exitCode = 1
} finally {
  rmSync(dir, { recursive: true, force: true })
  // El servidor del kit sigue escuchando: se cierra con el proceso.
  process.exit(process.exitCode ?? 0)
}
