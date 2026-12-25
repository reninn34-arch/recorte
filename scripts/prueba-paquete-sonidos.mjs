// El «Paquete de sonidos» (python/sonidos-paquetes/): el catálogo es válido y cada sonido tiene su audio, los ids no se repiten
// ni chocan con los de siempre, se busca sin tildes y en español o inglés, y un id del paquete se encuentra como cualquier otro.
// npm run prueba:paquete-sonidos
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

process.env.RECORTE_USERDATA = mkdtempSync(join(tmpdir(), 'recorte-paquete-'))
const P = await import('../src/main/paquetesonidos.ts')
const S = await import('../src/main/sonidosia.ts')
const { SONIDOS_INCLUIDOS } = await import('../src/shared/timeline.ts')

const carpeta = resolve('python/sonidos-paquetes')
const catalogo = JSON.parse(readFileSync(join(carpeta, 'catalogo.json'), 'utf8'))
assert.ok(catalogo.length > 300, 'el paquete trae cientos de sonidos')

// 1. Catálogo y archivos: uno a uno, sin sobrantes.
const ids = new Set()
for (const s of catalogo) {
  assert.match(s.id, /^[a-z0-9][a-z0-9-]{0,40}$/, `id válido: ${s.id}`)
  assert.ok(!ids.has(s.id), `id repetido: ${s.id}`)
  ids.add(s.id)
  assert.ok(s.nombre && s.categoria && s.duracion > 0 && s.duracion <= 30, `datos completos: ${s.id}`)
  assert.ok(existsSync(join(carpeta, `${s.id}.mp3`)), `falta el audio de ${s.id}`)
  assert.ok(!SONIDOS_INCLUIDOS.some((x) => x.id === s.id), `${s.id} choca con un sonido de siempre`)
}
// Sin nombres de marcas, juegos ni sitios de descargas (ni en el nombre, el id, la categoría, la subcategoría ni el original que se guarda para buscar).
const MARCAS = /mario|gta|2mate|yt-?1s|zelda|minecraft|pokemon|spongebob|roblox|discord|windows|fnaf|among ?us|amogus|microsoft|samsonite|inception|lockheed|aston martin|mgs|jontron|gmod|call of duty|fortnite|lego|mortal kombat|samsung|taco bell|youtube|pac ?man|bob esponja|apple (mouse|keyboard)/i
for (const s of catalogo) assert.ok(!MARCAS.test(`${s.id} ${s.nombre} ${s.categoria} ${s.sub ?? ''} ${s.en ?? ''}`), `marca en ${s.id}`)
const mp3 = readdirSync(carpeta).filter((a) => a.endsWith('.mp3'))
assert.equal(mp3.length, catalogo.length, 'ni un audio sin catálogo')
console.log(`${catalogo.length} sonidos, ${(mp3.reduce((n, a) => n + statSync(join(carpeta, a)).size, 0) / 1e6).toFixed(1)} MB ✓`)

// Los de Wyzowl («w-», CC0) llevan su licencia y cada archivo figura en ella.
const deWyzowl = catalogo.filter((s) => s.id.startsWith('w-'))
const licencia = readFileSync(join(carpeta, 'LICENCIAS-WYZOWL.txt'), 'utf8')
assert.equal(deWyzowl.length, 320)
assert.ok(deWyzowl.every((s) => s.sub === 'hecho con código'))
assert.ok(licencia.includes('CC0 1.0') && deWyzowl.every((s) => licencia.includes(`${s.id}.mp3`)), 'todos con su licencia')
assert.match(readFileSync(join(carpeta, 'LICENSE-wyzowl.txt'), 'utf8'), /CC0 1\.0 Universal/)

// Los de SFXMint («m-», CC0), igual.
const deMint = catalogo.filter((s) => s.id.startsWith('m-'))
const licenciaMint = readFileSync(join(carpeta, 'LICENCIAS-SFXMINT.txt'), 'utf8')
assert.equal(deMint.length, 294)
assert.ok(deMint.every((s) => s.sub === 'hecho con IA'), 'se sabe cuáles no son grabaciones')
assert.match(P.textoPaquete(), /hecho con IA/)
assert.ok(licenciaMint.includes('CC0 1.0') && deMint.every((s) => licenciaMint.includes(`${s.id}.mp3 `)), 'todos con su licencia')

// La música: cada pista del catálogo existe, tiene licencia CC0 y figura en LICENCIAS.txt; ni un archivo suelto.
const musica = JSON.parse(readFileSync(resolve('python/musica/catalogo.json'), 'utf8'))
const licMusica = readFileSync(resolve('python/musica/LICENCIAS.txt'), 'utf8')
assert.equal(new Set(musica.map((m) => m.archivo)).size, musica.length)
assert.equal(readdirSync(resolve('python/musica')).filter((a) => a.endsWith('.mp3')).length, musica.length)
for (const m of musica) {
  assert.ok(m.licencia === 'CC0 1.0' && m.titulo && m.duracion > 30 && m.duracion <= 150, m.archivo)
  assert.ok(existsSync(resolve('python/musica', m.archivo)) && licMusica.includes(`${m.archivo}: `), `sin audio o licencia: ${m.archivo}`)
}
console.log(`${musica.length} músicas con su licencia ✓`)

// 2. Un audio de muestra es de verdad un MP3 de la duración del catálogo.
const muestra = catalogo[Math.floor(catalogo.length / 2)]
const dur = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(carpeta, `${muestra.id}.mp3`)], { encoding: 'utf8' }).stdout)
assert.ok(Math.abs(dur - muestra.duracion) < 0.1, 'la duración del catálogo es la del audio')

// 3. Búsqueda: sin tildes, por categoría, en inglés y con todas las palabras.
const cats = P.categoriasPaquete()
assert.equal(cats.reduce((n, c) => n + c.cantidad, 0), catalogo.length)
const expl = P.buscarPaquete('explosion')
assert.ok(expl.total > 0 && expl.sonidos.every((s) => /explosi/i.test(`${s.nombre} ${s.categoria} ${s.sub ?? ''}`) || s.en), 'encuentra «explosion» sin tilde')
assert.deepEqual(P.buscarPaquete('EXPLOSIÓN').total, expl.total, 'mayúsculas y tildes dan igual')
const botones = P.buscarPaquete('', 'Whooshes', 5)
assert.equal(botones.sonidos.length, 5)
assert.ok(botones.sonidos.every((s) => s.categoria === 'Whooshes') && botones.total > 5)
const ingles = catalogo.find((s) => s.en)
assert.ok(P.buscarPaquete(ingles.en).sonidos.some((s) => s.id === ingles.id), 'se busca por el nombre original en inglés')
assert.equal(P.buscarPaquete('palabra-que-no-existe-xyz').total, 0)
assert.match(P.textoBusquedaPaquete('palabra-que-no-existe-xyz', ''), /No hay sonidos/)
assert.match(P.textoBusquedaPaquete('', 'Whooshes'), /Whooshes/)
assert.match(P.textoPaquete(), /buscar_sonidos/)
console.log('búsqueda por palabras y categorías ✓')

// 4. Un id del paquete se encuentra como los demás (y uno raro o inexistente, no).
const r = S.rutaSonidoPorId(muestra.id)
assert.ok(r && r.ruta.endsWith(`${muestra.id}.mp3`) && existsSync(r.ruta) && r.nombre === muestra.nombre)
assert.ok(S.rutaSonidoPorId('whoosh'), 'los de siempre siguen')
assert.equal(S.rutaSonidoPorId('p-no-existe'), null)
assert.equal(S.rutaSonidoPorId('../../etc/passwd'), null)
assert.equal(P.rutaSonidoPaquete('../catalogo'), null)
assert.match(S.textoSonidosDisponibles(), /Paquete de sonidos/)
assert.ok(P.esIdPaquete(muestra.id) && !P.esIdPaquete('whoosh') && !P.esIdPaquete('p-no-existe'), 'esIdPaquete distingue los del paquete')
console.log('ids del paquete resueltos y sin salirse de la carpeta ✓')
