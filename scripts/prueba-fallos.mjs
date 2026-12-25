// El registro de fallos: qué quita antes de guardar, que no crece sin fin y que un proyecto dañado abre su copia.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const datos = mkdtempSync(join(tmpdir(), 'obsicut-fallos-'))
process.env.RECORTE_USERDATA = datos
const { CORREO_FALLOS, enlaceCorreo, sinDatosPrivados } = await import('../src/shared/fallos.ts')
const { anotarFallo, borrarFallos, informeFallos, leerFallos } = await import('../src/main/fallos.ts')
const { Proyectos } = await import('../src/main/proyectos.ts')

try {
  // 1. Lo privado se quita y lo útil queda.
  const casos = [
    ["ENOENT: no such file or directory, open 'C:\\Users\\Pepa Ruiz\\Videos\\Boda de Ana\\final v2.mp4'", ['Pepa', 'Boda', 'final'], ['ENOENT', '.mp4']],
    ['at abrir (file:///C:/Users/Pepa/AppData/Local/Programs/Obsicut/resources/app.asar/out/main/index.js:120:15)', ['Pepa'], ['at abrir', 'index.js:120:15']],
    ['at x (C:\\Users\\Pepa\\Desktop\\recorte\\out\\renderer\\assets\\index-a1.js:3:9)', ['Pepa', 'Desktop'], ['index-a1.js:3:9']],
    ["open '/Users/pepa/Movies/Mi boda.mov'", ['pepa', 'boda'], ['.mov']],
    ['No abre \\\\servidor\\compartida\\cliente.mp4', ['servidor', 'cliente'], ['.mp4']],
    ['fetch https://api.ejemplo.com/v1/x?key=abc123&u=pepa falló', ['abc123', 'pepa'], ['https://api.ejemplo.com/v1/x']],
    ['Authorization: Bearer abc.def-123', ['abc.def'], ['Authorization']],
    ['api_key=supersecreta99 y sk-ant-api03-ABCDEFGHIJKLMNOP', ['supersecreta', 'ABCDEFGH'], ['api_key']],
    ['cuenta pepa.ruiz@correo.com sin sesión', ['pepa', 'correo.com'], ['sin sesión']],
    ['Exportaba C:\\Users\\Pepa\\Boda v1.2 final.mp4 y se cerró', ['Pepa', 'Boda', 'final'], ['.mp4 y se cerró']],
    ['Abrí C:\\Clientes\\Ana.mp4 viejos\\toma uno.mov, luego nada', ['Clientes', 'Ana', 'toma'], ['.mov, luego nada']],
    ['at f (C:\\Users\\Pepa\\cosas\\x.js:12:3)', ['Pepa', 'cosas'], ['.js:12:3']],
    ['Carpeta C:\\Users\\Pepa\\Mis videos de la boda', ['Pepa', 'boda'], ['Carpeta']],
    ['Usuario PepaR sin permiso', ['PepaR'], ['sin permiso']]
  ]
  for (const [texto, fuera, dentro] of casos) {
    const r = sinDatosPrivados(texto, 'PepaR')
    for (const f of fuera) assert.ok(!r.includes(f), `se escapa «${f}»: ${r}`)
    for (const d of dentro) assert.ok(r.includes(d), `falta «${d}»: ${r}`)
  }
  const normal = "TypeError: Cannot read properties of undefined (reading 'clips')"
  assert.equal(sinDatosPrivados(normal, 'PepaR'), normal, 'un error normal no se toca')

  // 2. El registro: lo repetido se cuenta, no crece sin fin y nunca lanza.
  for (let i = 0; i < 5; i++) anotarFallo('interfaz', new Error('el mismo'))
  assert.equal(leerFallos().length, 1)
  assert.equal(leerFallos()[0].veces, 5)
  for (let i = 0; i < 60; i++) anotarFallo('programa', new Error(`distinto ${i}`))
  assert.equal(leerFallos().length, 40)
  const circular = {}
  circular.yo = circular
  for (const raro of [undefined, null, circular, 7]) assert.doesNotThrow(() => anotarFallo('programa', raro))
  const informe = informeFallos('Exportaba C:\\Users\\Pepa\\boda.mp4')
  assert.match(informe.texto, /Qué estaba haciendo:/)
  assert.ok(!informe.texto.includes('Pepa'), 'la nota también se limpia')
  for (const n of ['', 'Exportaba & cerró? #1', '🎬'.repeat(500), 'ñ'.repeat(2000)]) {
    const u = enlaceCorreo('1.2.3', n)
    assert.ok(u.length <= 1800, `cabe en el enlace: ${u.length}`)
    const url = new URL(u)
    assert.equal(url.pathname, CORREO_FALLOS)
    assert.equal(url.searchParams.get('subject'), 'Fallo en Obsicut 1.2.3')
    assert.match(url.searchParams.get('body'), /Pégalo aquí/)
    if (n.length < 50) assert.ok(url.searchParams.get('body').includes(n))
  }
  writeFileSync(join(datos, 'fallos.json'), '{roto')
  assert.deepEqual(leerFallos(), [], 'un registro dañado no estorba')
  borrarFallos()

  // 3. Un proyecto dañado abre su copia, la copia buena no se pisa y se anota una vez.
  const ps = new Proyectos(join(datos, 'proyectos'))
  const p = { id: 'uno', name: 'Uno', updatedAt: 0, source: { duration: 1 } }
  ps.create({ ...p })
  ps.save({ ...p, name: 'Dos' })
  const archivo = join(ps.carpeta('uno'), 'proyecto.json')
  const copia = join(ps.carpeta('uno'), 'proyecto.anterior.json')
  assert.equal(JSON.parse(readFileSync(copia, 'utf8')).name, 'Uno')
  ps.save({ ...p, name: 'Tres' })
  assert.equal(JSON.parse(readFileSync(copia, 'utf8')).name, 'Uno', 'como mucho una copia por minuto')
  const hace = new Date(Date.now() - 120_000)
  utimesSync(copia, hace, hace)
  ps.save({ ...p, name: 'Cuatro' })
  assert.equal(JSON.parse(readFileSync(copia, 'utf8')).name, 'Tres')
  for (const roto of ['', '{"id":"uno","na', '\0\0\0\0', 'null']) {
    writeFileSync(archivo, roto)
    assert.equal(ps.get('uno')?.name, 'Tres')
    assert.equal(ps.list().length, 1, 'no desaparece de la lista')
  }
  assert.equal(leerFallos().length, 1)
  assert.equal(leerFallos()[0].veces ?? 1, 1)
  utimesSync(copia, hace, hace)
  ps.save({ ...ps.get('uno'), name: 'Cinco' })
  assert.equal(JSON.parse(readFileSync(copia, 'utf8')).name, 'Tres', 'lo dañado no reemplaza a la copia buena')
  assert.equal(ps.get('uno').name, 'Cinco')
  assert.equal(ps.get('no-existe'), null)
  console.log('Fallos: lo privado se quita, el registro no crece y un proyecto dañado abre su copia ✓')
} finally {
  rmSync(datos, { recursive: true, force: true })
}
