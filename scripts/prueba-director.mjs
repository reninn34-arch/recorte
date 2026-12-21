// El director de los estilos 3D (python/motor3d/director): las palabras de la voz en cualquier formato, el anclaje de
// los momentos, el revisor (todo lo que falla de una vez, con sugerencias), los ejemplos de Plastilina, los sonidos que
// salen solos, la sección del manual del agente y, con navegador, las imágenes previas de verdad.
// npm run prueba:director   (--sin-previa para saltarse el navegador)
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const datos = mkdtempSync(join(tmpdir(), 'recorte-director-'))
process.env.RECORTE_USERDATA = datos
const L = await import('../python/motor3d/director/linea.js')
const { revisar } = await import('../python/motor3d/director/revisar.mjs')
const { prepararContexto } = await import('../python/motor3d/director/hacer.mjs')
const HACER = 'python/motor3d/director/hacer.mjs'
const EJEMPLOS = 'python/estilos/plastilina/ejemplos'

try {
  // 1. Las palabras de la voz, de Whisper, del kit o en lista
  const whisper = L.leerPalabras({ segments: [{ words: [{ text: 'El', start: 0.1, end: 0.3 }, { text: 'megalodón,', start: 0.3, end: 0.9 }] }] })
  const kit = L.leerPalabras({ palabras: [{ p: 'El', desde: 0.1, hasta: 0.3 }, { p: 'megalodón', desde: 0.3, hasta: 0.9 }] })
  const lista = L.leerPalabras([{ texto: 'El', inicio: 0.1, fin: 0.3 }, { texto: 'megalodón', inicio: 0.3, fin: 0.9 }])
  for (const p of [whisper, kit, lista]) assert.deepEqual(p.map((w) => L.normal(w.texto)), ['el', 'megalodon'])
  console.log('las palabras de la voz en los tres formatos ✓')

  // 2. El anclaje: sin tildes ni signos, en orden, y la segunda vez con "vez" o porque busca después del anterior
  const voz = L.leerPalabras({ palabras: ['El', 'megalodón', 'nadaba', 'solo.', 'Pero', 'el', 'megalodón', 'se', 'extinguió'].map((p, i) => ({ p, desde: i * 0.5, hasta: i * 0.5 + 0.4 })) })
  let r = L.resolver({ momentos: [{ palabra: 'El megalodon' }, { palabra: 'megalodón' }, { palabra: 'se extinguio' }] }, voz)
  assert.deepEqual(r.errores, [])
  assert.deepEqual(r.momentos.map((m) => Math.round(m.t0 * 100) / 100), [0, 2.88, 3.38])
  assert.equal(r.duracion, Math.round((voz.at(-1).fin + 1) * 100) / 100, 'con voz dura la voz y un segundo')
  r = L.resolver({ momentos: [{ palabra: 'pero' }, { palabra: 'nadaba' }] }, voz)
  assert.equal(r.errores.length, 1)
  assert.match(r.errores[0], /se dice antes/)
  r = L.resolver({ momentos: [{ palabra: 'tiburon' }] }, [])
  assert.match(r.errores[0], /no hay palabras/)
  console.log('los momentos se anclan a la voz, en orden ✓')

  // 3. Los ejemplos de Plastilina pasan el revisor
  for (const n of ['planta.json', 'megalodon.json']) {
    const p = prepararContexto(join(EJEMPLOS, n))
    assert.ok(p.estilo, 'encuentra el director de plastilina')
    const res = revisar(p.datos, p.ctx)
    assert.deepEqual(res.errores, [], `${n}: ${res.errores.join(' | ')}`)
  }
  console.log('los ejemplos de Plastilina están bien ✓')

  // 4. El revisor dice todo lo que falla de una vez y sugiere lo parecido
  const p = prepararContexto(join(EJEMPLOS, 'megalodon.json'))
  const malo = JSON.parse(JSON.stringify(p.datos))
  malo.objetos.push({ id: 'roca', en: 'derehca', partes: [{ forma: 'cubo', color: 'gris' }] })
  malo.momentos[0].hace = { quien: 'megalodom', accion: 'aparece' }
  malo.momentos[1].hace = { quien: 'megalodon', accion: 'aparese' }
  malo.momentos[2].texto = 'el mar se puso muy frío'
  malo.momentos[3].camara = { plano: 'lejano', mira: 'ballenaa' }
  malo.momentos[4].luz = 'nocturna'
  malo.ambiente = 'oceano'
  malo.objetos.push({ id: 'pez9', hecho: 'pescado', colores: {} }, { id: 'tibu', hecho: 'tiburon', colores: { lomoo: '#123456' } })
  const res = revisar(malo, p.ctx)
  const todo = res.errores.join('\n')
  for (const esperado of [/derehca.*¿«derecha»\?/, /forma: «cubo» no existe/, /color «gris» va en hexadecimal/, /«megalodom» no es un objeto.*¿«megalodon»\?/, /no sabe «aparese».*¿«aparece»\?/, /plano: «lejano» no existe/, /«ballenaa» no es un objeto/, /«nocturna» no existe/, /«oceano» no existe/, /no hay un objeto hecho «pescado»/, /no tiene «lomoo».*¿«lomo»\?/])
    assert.match(todo, esperado)
  assert.match(res.avisos.join(' | '), /es largo para el celular/, 'un texto largo se avisa, no se prohíbe')
  assert.ok(res.errores.length >= 11, 'todos a la vez')
  const cli = spawnSync(process.execPath, [HACER, join(EJEMPLOS, 'megalodon.json'), '--revisa'], { encoding: 'utf8' })
  assert.equal(cli.status, 0, cli.stdout + cli.stderr)
  const roto = join(datos, 'roto.json')
  writeFileSync(roto, JSON.stringify(malo))
  const cli2 = spawnSync(process.execPath, [HACER, roto, '--revisa'], { encoding: 'utf8' })
  assert.equal(cli2.status, 1)
  assert.match(cli2.stdout, /cosas que arreglar/)
  console.log(`el revisor dice las ${res.errores.length} cosas que fallan de una vez, con sugerencias ✓`)

  // 4b. El director de arte: avisa del objeto que ya existe hecho, del animal de dos bolas y del video sin ambiente
  const feo = { estilo: 'plastilina', objetos: [{ id: 'tiburoncito', partes: [{ forma: 'capsula' }, { forma: 'esfera' }] }, { id: 'perro', partes: [{ forma: 'esfera' }, { forma: 'esfera' }] }], momentos: [{ t: 0.2, hace: { quien: 'tiburoncito', accion: 'aparece' } }, { t: 1, hace: { quien: 'perro', accion: 'aparece' } }] }
  const arte = revisar(feo, p.ctx)
  assert.deepEqual(arte.errores, [])
  const avisos = arte.avisos.join(' | ')
  assert.match(avisos, /tiburoncito: ya hay uno bien hecho, "hecho": "tiburon"/)
  assert.match(avisos, /perro: con 2 formas simples se verá como un juguete/)
  assert.match(avisos, /sin "ambiente"/)
  assert.ok(Object.keys(p.ctx.hechos).length >= 9 && ['mar', 'cielo', 'bosque'].every((a) => p.ctx.ambientes[a]))
  console.log('el director de arte avisa de lo que se verá feo ✓')

  // 5. Los sonidos salen de lo que pasa, y el aterrizaje suena cuando aterriza
  const conSalto = { ...p.datos, momentos: [...p.datos.momentos.slice(0, 3), { t: 5.5, hace: { quien: 'megalodon', accion: 'salta', veces: 2, dura: 0.8 } }, ...p.datos.momentos.slice(3)] }
  const lin = L.resolver(conSalto, [])
  const conf = JSON.parse(readFileSync('python/estilos/plastilina/director.json', 'utf8'))
  const S = L.sonidosDe(conSalto, lin, conf.sonidos)
  assert.ok(S.length >= 6)
  const salta = lin.acciones.find((a) => a.accion === 'salta')
  assert.ok(S.some(([n, t]) => n === 'plop' && t > salta.t0 && t <= salta.t1), 'cada salto cae con su plop')
  assert.ok(L.textosDe(lin).every((x) => S.some(([n, t]) => n === 'presion' && Math.abs(t - x.t0) < 1e-6)), 'cada texto se pega con su sonido')
  console.log('el sonido sale solo de las acciones ✓')

  // 6. El manual del agente: con director, escena.json; la pieza libre, solo para los que programan 3D
  const { seccionDirector } = await import('../src/main/directorestilo.ts')
  const trabajo = join(datos, 'creacion', 'trabajo')
  const c = { estilo: 'cat-plastilina', formato: 'vertical' }
  const conClaude = seccionDirector(c, trabajo, 'claude'), conKimi = seccionDirector(c, trabajo, 'kimi')
  assert.match(conClaude, /con el director \(NO programes la escena\)/)
  assert.match(conClaude, /"estilo": "plastilina"` y `"formato": "9:16"/)
  assert.match(conClaude, /Pieza libre/)
  assert.match(conKimi, /--hechos/)
  assert.match(conKimi, /No programes piezas libres/)
  assert.equal(seccionDirector({ estilo: 'cat-neon', adjuntos: [], formato: 'vertical' }, trabajo, 'kimi'), '', 'sin director, nada')
  assert.equal(seccionDirector({ estilo: 'leccion', adjuntos: [], formato: 'vertical' }, trabajo), '')
  console.log('el manual del agente manda escribir escena.json, y la pieza libre solo a Claude y Codex ✓')

  // 7. Las imágenes previas, con el navegador (Edge o Chrome)
  if (!process.argv.includes('--sin-previa')) {
    const carpeta = join(datos, 'previa')
    spawnSync(process.platform === 'win32' ? 'cmd' : 'mkdir', process.platform === 'win32' ? ['/c', 'mkdir', carpeta] : ['-p', carpeta])
    writeFileSync(join(carpeta, 'escena.json'), readFileSync(join(EJEMPLOS, 'megalodon.json')))
    const t0 = Date.now()
    const pr = spawnSync(process.execPath, [join(process.cwd(), HACER), 'escena.json', '--previa'], { cwd: carpeta, encoding: 'utf8' })
    assert.equal(pr.status, 0, pr.stdout + pr.stderr)
    for (let i = 1; i <= 5; i++) {
      const f = join(carpeta, 'previas', `momento-0${i}.png`)
      assert.ok(existsSync(f) && statSync(f).size > 30_000, `previa ${i} con imagen (${existsSync(f) ? statSync(f).size : 0} bytes)`)
    }
    console.log(`las 5 imágenes previas del megalodón en ${Math.round((Date.now() - t0) / 1000)} s ✓`)
  }
  console.log('\nel director ✓')
} finally {
  rmSync(datos, { recursive: true, force: true })
}
