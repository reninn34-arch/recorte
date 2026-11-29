// Pruebas de la tarjeta «Cine 3D» (python/motor3d/cine): que lea el proyecto, que diga todo lo que falla, que no
// ponga música si no se pide y que el índice envuelva la escena con el texto encima.
//   node scripts/prueba-cine.mjs
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const RAIZ = resolve(import.meta.dirname, '..')
const CINE = join(RAIZ, 'python', 'motor3d', 'cine')
const { preparar, revisar } = await import(pathToFileURL(join(CINE, 'hacer.mjs')).href)
const { crearMezcla } = await import(pathToFileURL(join(RAIZ, 'python', 'motor3d', 'sonido.js')).href)

let fallos = 0
const ok = (cond, txt) => { console.log(`${cond ? '✓' : '✗'} ${txt}`); if (!cond) fallos++ }

const tmp = mkdtempSync(join(tmpdir(), 'cine-'))
try {
  // el ejemplo: bien, con su duración, sus frases y sus íconos
  const ej = join(tmp, 'ejemplo')
  cpSync(join(CINE, 'ejemplo'), ej, { recursive: true, filter: (o) => !/[\\/](previas|\.cine-3d|salida)$/.test(o) })
  const p = preparar(ej)
  const r = revisar(p)
  ok(r.errores.length === 0, `el ejemplo pasa la revisión (${r.errores.join(' | ') || 'sin errores'})`)
  ok(p.frases.length === 5, `cinco frases de subtitulos.txt (${p.frases.length})`)
  ok(p.duracion > 10 && p.duracion < 25, `la duración sale de la voz (${p.duracion} s)`)
  ok(Boolean(p.iconos.Fire && p.iconos.Coffee), 'los íconos {Fire} y {Coffee} se encuentran')
  ok(!p.datos.musica && !p.datos.sonidos, 'el ejemplo no lleva música ni efectos')

  // lo que falta, todo de una vez
  const vacio = join(tmp, 'vacio')
  cpSync(ej, vacio, { recursive: true })
  rmSync(join(vacio, 'escena.js')); rmSync(join(vacio, 'subtitulos.txt'))
  writeFileSync(join(vacio, 'cine.json'), JSON.stringify({ formato: '3:2', musica: 'no-esta.mp3' }))
  const r2 = revisar(preparar(vacio))
  ok(r2.errores.some((e) => /escena\.js/.test(e)), 'avisa que falta escena.js')
  ok(r2.errores.some((e) => /subtitulos\.txt/.test(e)), 'avisa que falta subtitulos.txt')
  ok(r2.errores.some((e) => /formato/.test(e)), 'avisa del formato que no existe')
  ok(r2.errores.some((e) => /musica/.test(e)), 'avisa de la música que no encuentra')

  // el cierre: después de la voz, alarga el video
  const conCierre = join(tmp, 'cierre')
  cpSync(ej, conCierre, { recursive: true })
  const j = JSON.parse(readFileSync(join(conCierre, 'cine.json'), 'utf8'))
  writeFileSync(join(conCierre, 'cine.json'), JSON.stringify({ ...j, cierre: { imagen: 'no-esta.png', dura: 2 } }))
  const p3 = preparar(conCierre)
  ok(Math.abs(p3.duracion - p.duracion - 2) < 0.02 && p3.cierre?.t0 === p.duracion, `el cierre va después de la voz (${p3.cierre?.t0}–${p3.cierre?.t1})`)
  ok(revisar(p3).errores.some((e) => /cierre/.test(e)), 'avisa del logo del cierre que no encuentra')

  // escena.js que dibuja sus propios subtítulos: aviso
  writeFileSync(join(vacio, 'escena.js'), "export async function construir(E) { E.encima((ctx) => ctx.fillText('subtitulos', 0, 0)) }")
  const r4 = revisar(preparar(vacio))
  ok(r4.avisos.some((a) => /E\.encima/.test(a)), 'avisa si la escena dibuja con E.encima')
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

// la música de los estilos 3D: solo si se pide
const sin = crearMezcla(6, {}), con = crearMezcla(6, { musica: true }), conVoz = crearMezcla(6, { musica: true, conVoz: true })
for (const M of [sin, con, conVoz]) M.musica('colchon', 0, 6)
ok(sin.pedidos().musica.length === 0, 'sin pedido, M.musica no suena')
ok(con.pedidos().musica.length === 1, 'pedida, M.musica suena')
ok(conVoz.pedidos().musica.length === 0, 'con voz, la música del estilo no suena')
ok(/export const MUSICA = Boolean\(DATOS\.direccion\?\.musica\)/.test(readFileSync(join(RAIZ, 'python', 'motor3d', 'director', 'guion.js'), 'utf8')), 'el director solo pone música si escena.json la pide')
ok(existsSync(join(CINE, 'LEEME.md')), 'la tarjeta trae su LEEME')

console.log(fallos ? `\n✗ ${fallos} prueba${fallos > 1 ? 's' : ''} fallaron` : '\n✓ todo bien')
process.exit(fallos ? 1 : 0)
