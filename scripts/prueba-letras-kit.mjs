// La letra de una referencia llega al agente como letra, no como imagen: `kit.py letra` la saca de kit/fuentes/, de
// «Mis letras» (por el servidor del kit, con su contraseña) o la pide a Google Fonts. Sin red: «Mis letras» es local.
// npm run prueba:letras-kit
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import fs, { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Con la ruta real: si TMPDIR es un enlace, Python manda la ruta física y el servidor la tiene que reconocer.
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'letras-kit-')))
process.env.RECORTE_USERDATA = join(dir, 'datos')
const { agregarABiblioteca, letraParaKit } = await import('../src/main/bibliotecaletras.ts')
const { servirGraficos, datosServidorLetra } = await import('../src/main/servidorgraficos.ts')
const python = process.env.RECORTE_PYTHON || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python')

// En Windows sin privilegio de symlink, una unión NTFS también aparece como
// enlace en lstat, incluso si el destino no existe. Se mantienen los rechazos.
function enlace(origen, ruta, tipo) {
  try {
    symlinkSync(origen, ruta, tipo)
  } catch (e) {
    if (process.platform !== 'win32' || e.code !== 'EPERM') throw e
    symlinkSync(origen, ruta, 'junction')
    assert.ok(fs.lstatSync(ruta).isSymbolicLink())
  }
}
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

  // Una letra importada con su estilo en el nombre («Playfair Display Bold Italic») es esa familia, en negrita cursiva.
  const negrita = agregarABiblioteca(join('python', 'fuentes', 'PlayfairDisplay-BoldItalic.ttf'), 400, 'Mi equipo')
  assert.ok(negrita)
  const pf = await letraParaKit({ base: trabajo, familia: 'Playfair Display', peso: 700, cursiva: true })
  assert.equal(pf.de, 'mis letras', JSON.stringify(pf))
  assert.equal(pf.id, negrita.id)
  // La importación la guardó como 400: la respuesta y el listado dicen el peso que declara el archivo.
  assert.equal(pf.peso, 700)
  assert.equal(pf.cursiva, true)
  const enLista = (await letraParaKit({ base: trabajo })).mis_letras.find((l) => l.id === negrita.id)
  assert.equal(enLista.peso, 700)
  console.log('reconoce la familia y el estilo de una letra importada ✓')

  // Si fuentes/ apunta fuera de las creaciones, no copia.
  const otra = join(raiz, 'c2', 'trabajo')
  mkdirSync(otra, { recursive: true })
  mkdirSync(join(dir, 'fuera'))
  enlace(join(dir, 'fuera'), join(otra, 'fuentes'), 'dir')
  await assert.rejects(letraParaKit({ base: otra, raiz, familia: 'pacifico' }), /fuera de la creación/)
  assert.ok(!existsSync(join(dir, 'fuera', String(r.fuente).replace('fuentes/', ''))), 'nada se copió fuera')
  // Un enlace que no apunta a nada, con el nombre del archivo, en fuentes/: tampoco escribe a través de él.
  const otra3 = join(raiz, 'c3', 'trabajo')
  mkdirSync(join(otra3, 'fuentes'), { recursive: true })
  enlace(join(dir, 'fuera', 'colgante.ttf'), join(otra3, 'fuentes', String(r.fuente).replace('fuentes/', '')))
  await assert.rejects(letraParaKit({ base: otra3, raiz, familia: 'pacifico' }), /es un enlace/)
  assert.ok(!existsSync(join(dir, 'fuera', 'colgante.ttf')), 'nada se escribió a través del enlace colgante')
  // Tampoco si fuentes/ es un enlace a otra carpeta de la misma creación (entrada/, con los originales).
  const otra6 = join(raiz, 'c6', 'trabajo')
  mkdirSync(join(otra6, 'entrada'), { recursive: true })
  enlace(join(otra6, 'entrada'), join(otra6, 'fuentes'), 'dir')
  const dondeEstaba = process.cwd()
  await assert.rejects(letraParaKit({ base: otra6, raiz, familia: 'pacifico' }), /es un enlace/)
  assert.deepEqual(readdirSync(join(otra6, 'entrada')), [], 'nada se escribió en entrada/')
  assert.equal(process.cwd(), dondeEstaba, 'el proceso vuelve a su carpeta')
  // Si la carpeta que pasó la contraseña (A) se cambia por un enlace a otra creación (B) con su identidad, tampoco: la copia
  // tiene que caer en A/fuentes, la ruta que se autorizó.
  const cB = join(raiz, 'c7', 'trabajo')
  mkdirSync(join(cB, 'fuentes'), { recursive: true })
  const cA = join(raiz, 'c8', 'trabajo')
  mkdirSync(join(raiz, 'c8'), { recursive: true })
  enlace(cB, cA, 'dir')
  await assert.rejects(letraParaKit({ base: cA, raiz, familia: 'pacifico', carpeta: statSync(cB, { bigint: true }) }), /cambió/)
  assert.deepEqual(readdirSync(join(cB, 'fuentes')), [], 'nada se escribió en la otra creación')
  // Si la ruta de fuentes/ se cambia por un enlace a otra creación justo entre la copia y el cambio de nombre, la letra se
  // queda en la carpeta en la que ya estaba (la que pasó las comprobaciones), no en la otra.
  {
    const cC = join(raiz, 'c9', 'trabajo')
    mkdirSync(join(cC, 'fuentes'), { recursive: true })
    const original = fs.copyFileSync
    let destinoOriginal
    fs.copyFileSync = (...args) => {
      original(...args)
      if (!destinoOriginal) {
        destinoOriginal = join(cC, 'fuentes-vieja')
        try {
          renameSync(join(cC, 'fuentes'), destinoOriginal)
        } catch (e) {
          // Windows impide renombrar el directorio de trabajo mientras está abierto.
          if (process.platform !== 'win32' || e.code !== 'EBUSY') throw e
          destinoOriginal = join(cC, 'fuentes')
          assert.equal(realpathSync('.'), realpathSync(destinoOriginal))
          return
        }
        enlace(join(cB, 'fuentes'), join(cC, 'fuentes'), 'dir')
      }
    }
    syncBuiltinESMExports()
    try {
      await letraParaKit({ base: cC, raiz, familia: 'pacifico' })
    } finally {
      fs.copyFileSync = original
      syncBuiltinESMExports()
    }
    assert.ok(destinoOriginal, 'se intentó cambiar la ruta en medio de la copia')
    assert.deepEqual(readdirSync(join(cB, 'fuentes')), [], 'nada se escribió en la otra creación')
    assert.deepEqual(readdirSync(destinoOriginal), [String(r.fuente).replace('fuentes/', '')], 'la letra quedó en su carpeta')
  }
  console.log('no copia a través de un enlace que sale de las creaciones ✓')

  // El kit la pide por el servidor, con la contraseña de rutas.json; fuera de las creaciones, no.
  await servirGraficos(raiz, async () => ({ ancho: 1, alto: 1 }), undefined, (p) => letraParaKit(p))
  const datos = datosServidorLetra(trabajo)
  assert.ok(datos && datos.url.endsWith('/letra'))
  writeFileSync(join(trabajo, 'kit', 'rutas.json'), JSON.stringify({ letra: datos }))
  // Sin bloquear: el servidor del kit corre en este mismo proceso.
  // Con un proxy del sistema que no existe y sin excepciones para localhost: el kit no lo usa (vería la contraseña), así
  // que igual llega a Obsicut.
  const sinProxy = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(no_proxy|http_proxy|https_proxy|all_proxy)$/i.test(k)))
  const proxyFalso = { HTTP_PROXY: 'http://127.0.0.1:9', http_proxy: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', https_proxy: 'http://127.0.0.1:9' }
  const kit = (...args) =>
    new Promise((ok) =>
      execFile(python, ['kit/kit.py', 'letra', ...args], { cwd: trabajo, encoding: 'utf8', env: { ...sinProxy, ...proxyFalso, PYTHONIOENCODING: 'utf-8' } }, (e, stdout, stderr) =>
        ok({ status: e ? (e.code ?? 1) : 0, stdout, stderr })
      )
    )
  // Llamado desde una subcarpeta, la ruta sigue siendo relativa a la carpeta de trabajo (como en la receta).
  mkdirSync(join(trabajo, 'sub'), { recursive: true })
  const desdeSub = await new Promise((ok) =>
    execFile(python, ['../kit/kit.py', 'letra', 'Bebas Neue'], { cwd: join(trabajo, 'sub'), encoding: 'utf8', env: { ...sinProxy, ...proxyFalso, PYTHONIOENCODING: 'utf-8' } }, (e, stdout, stderr) =>
      ok({ status: e ? (e.code ?? 1) : 0, stdout, stderr })
    )
  )
  assert.equal(desdeSub.status, 0, desdeSub.stderr)
  assert.equal(JSON.parse(desdeSub.stdout).fuente, 'kit/fuentes/BebasNeue-Regular.ttf')
  // Y el kit la encuentra al pintar desde esa subcarpeta (no cae en otra letra sin avisar).
  const pinta = await new Promise((ok) =>
    execFile(python, ['-c', "import sys; sys.path.insert(0, '../kit'); import kit; print(kit.fuente('kit/fuentes/BebasNeue-Regular.ttf', 40).getname()[0])"], { cwd: join(trabajo, 'sub'), encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }, (e, stdout, stderr) =>
      ok({ status: e ? (e.code ?? 1) : 0, stdout, stderr })
    )
  )
  assert.equal(pinta.status, 0, pinta.stderr)
  assert.match(pinta.stdout, /Bebas/)
  const libre = await kit('Bebas Neue')
  assert.equal(libre.status, 0, libre.stderr)
  assert.equal(JSON.parse(libre.stdout).fuente, 'kit/fuentes/BebasNeue-Regular.ttf')
  // Con grosor y cursiva también busca primero en kit/fuentes/.
  const variante = await kit('Playfair Display', '--peso', '700', '--cursiva')
  assert.equal(variante.status, 0, variante.stderr)
  assert.equal(JSON.parse(variante.stdout).fuente, 'kit/fuentes/PlayfairDisplay-BoldItalic.ttf')
  // El nombre completo que muestra el listado también vale (sin Obsicut de por medio).
  const completo = await kit('PlayfairDisplay-BoldItalic')
  assert.equal(completo.status, 0, completo.stderr)
  assert.equal(JSON.parse(completo.stdout).fuente, 'kit/fuentes/PlayfairDisplay-BoldItalic.ttf')
  // Lo que no está en kit/fuentes/ lo pide al servidor, que la saca de «Mis letras».
  rmSync(join(trabajo, 'kit', 'fuentes', 'Pacifico-Regular.ttf'))
  const deMias = await kit('Pacifico', '--peso', '400')
  assert.equal(deMias.status, 0, deMias.stderr)
  const j = JSON.parse(deMias.stdout)
  assert.equal(j.de, 'mis letras')
  assert.match(j.fuente, /^fuentes\/.+\.ttf$/)
  const todas = JSON.parse((await kit()).stdout)
  assert.ok(todas.en_kit.includes('BebasNeue') && todas.mis_letras.length === 2, 'la lista trae las del kit y «Mis letras»')
  const fuera = await fetch(datos.url, { method: 'POST', headers: { authorization: `Bearer ${datosServidorLetra(tmpdir()).token}` }, body: JSON.stringify({ base: tmpdir() }) })
  assert.equal(fuera.status, 400, 'no copia fuera de las creaciones')
  // Sin contraseña no se sabe si una carpeta existe: la respuesta es la misma.
  const sondeo = await fetch(datos.url, { method: 'POST', headers: { authorization: `Bearer ${datos.token}` }, body: JSON.stringify({ base: tmpdir() }) })
  assert.equal(sondeo.status, 401, 'con otra contraseña, 401 aunque la carpeta esté fuera')
  // Sin una contraseña con forma de las nuestras, ni se lee el cuerpo (aunque sea enorme).
  const grande = await fetch(datos.url, { method: 'POST', headers: { authorization: 'Bearer x' }, body: 'x'.repeat(200_000) })
  assert.equal(grande.status, 401)
  const sinClave = await fetch(datos.url, { method: 'POST', body: JSON.stringify({ base: trabajo }) })
  assert.equal(sinClave.status, 401)
  // La contraseña de esta creación no sirve para escribir letras en otra.
  const ajena = join(raiz, 'c4', 'trabajo')
  mkdirSync(ajena, { recursive: true })
  const cruzada = await fetch(datos.url, { method: 'POST', headers: { authorization: `Bearer ${datos.token}` }, body: JSON.stringify({ base: ajena, familia: 'Pacifico' }) })
  assert.equal(cruzada.status, 401, 'con la contraseña de otra creación, no')
  assert.ok(!existsSync(join(ajena, 'fuentes')), 'nada se copió en la otra creación')
  const suya = await fetch(datos.url, { method: 'POST', headers: { authorization: `Bearer ${datosServidorLetra(ajena).token}` }, body: JSON.stringify({ base: ajena, familia: 'Pacifico' }) })
  assert.equal(suya.status, 200, 'con la suya, sí')
  // Si la carpeta autorizada ya no es la misma (la cambiaron por otra mientras bajaba la letra), no escribe en ella.
  const c5 = join(raiz, 'c5', 'trabajo')
  mkdirSync(c5, { recursive: true })
  const otraCarpeta = await letraParaKit({ base: c5, raiz, familia: 'Pacifico', carpeta: statSync(ajena, { bigint: true }) }).catch((e) => ({ error: String(e) }))
  assert.ok(otraCarpeta.error, 'con la identidad de otra carpeta, no copia')
  assert.ok(!existsSync(join(c5, 'fuentes', readdirSync(join(ajena, 'fuentes'))[0])), 'nada quedó en la carpeta cambiada')
  // Si ya había esa letra, la nueva ocupa su sitio (la copia va aparte y luego cambia de nombre) y no deja restos.
  const otraVez = await fetch(datos.url, { method: 'POST', headers: { authorization: `Bearer ${datosServidorLetra(ajena).token}` }, body: JSON.stringify({ base: ajena, familia: 'Pacifico' }) })
  assert.equal(otraVez.status, 200)
  assert.deepEqual(readdirSync(join(ajena, 'fuentes')).filter((n) => n.endsWith('.parte')), [], 'sin archivos a medias')
  console.log('kit.py letra: de kit/fuentes/ y de «Mis letras» por el servidor del kit ✓')
} catch (e) {
  console.error(e)
  process.exitCode = 1
} finally {
  rmSync(dir, { recursive: true, force: true })
  // El servidor del kit sigue escuchando: se cierra con el proceso.
  process.exit(process.exitCode ?? 0)
}
