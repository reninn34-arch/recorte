// Con tu cuenta de Flow de verdad (gasta créditos: el clip de video más barato, ~10). Pide un clip con el código de
// Obsicut (pedirFlow), cierra el navegador de Flow cuando ya lo empezó —lo que pasó en el Mac— y comprueba que Obsicut lo
// trae solo de la web de Flow, sin que nadie lo pida ni se gaste de nuevo. No toca el flow.json de la app (usa una copia).
// npm run prueba:flow-video-cortado
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const real = join(process.env.APPDATA, 'obsicut', 'flow')
const ud = mkdtempSync(join(tmpdir(), 'recorte-flow-video-'))
mkdirSync(join(ud, 'flow'))
copyFileSync(join(real, 'flow.json'), join(ud, 'flow', 'flow.json'))
// Los perfiles (la sesión de Google) son los de la app: un enlace, no una copia.
execFileSync('cmd', ['/c', 'mklink', '/J', join(ud, 'flow', 'cuentas'), join(real, 'cuentas')], { stdio: 'ignore' })
process.env.RECORTE_USERDATA = ud

const { pedirFlow } = await import('../src/main/flow.ts')
const { edgePerfil, carpetaPerfil } = await import('../src/main/edgeperfil.ts')
const { modelosVideoVigentes } = await import('../src/shared/flow.ts')
const { COSTO_CLIP } = await import('../src/shared/creacion.ts')

const datos = JSON.parse(readFileSync(join(ud, 'flow', 'flow.json'), 'utf8'))
const cuenta = datos.cuentas[0]
const modelo = modelosVideoVigentes().filter((m) => COSTO_CLIP[m]).sort((a, b) => COSTO_CLIP[a] - COSTO_CLIP[b])[0]
const t0 = Date.now()
const s = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`
console.log(s(), `clip con ${modelo} (~${COSTO_CLIP[modelo]} créditos)`)
const salida = join(ud, 'salida')
const promesa = pedirFlow({ tipo: 'video', prompt: 'Una tetera roja flotando lentamente sobre la luna, estrellas al fondo, ilustración plana', formato: '9:16', modelo, tope: COSTO_CLIP[modelo] + 5 }, salida)

// En cuanto Flow lo empezó (queda apuntado como pendiente), se cierra el navegador como lo haría alguien a mano.
const leer = () => JSON.parse(readFileSync(join(ud, 'flow', 'flow.json'), 'utf8'))
for (;;) {
  if ((leer().pendientes ?? []).some((x) => x.enCurso)) break
  if (Date.now() - t0 > 120_000) throw new Error('Flow no empezó el clip en 2 minutos')
  await new Promise((r) => setTimeout(r, 1000))
}
await new Promise((r) => setTimeout(r, 4000))
console.log(s(), 'Flow lo empezó: cierro su navegador')
await edgePerfil(carpetaPerfil(join(ud, 'flow', 'cuentas', cuenta.id, 'perfil'))).cerrar()

const r = await promesa
console.log(s(), `llegó solo: ${r.archivo} (${(statSync(r.archivo).size / 1e6).toFixed(1)} MB, ${r.creditos} créditos)`)
assert.ok(existsSync(r.archivo) && r.archivo.endsWith('.mp4'))
assert.ok(statSync(r.archivo).size > 100_000, 'el clip bajó entero')
assert.equal((leer().pendientes ?? []).length, 0, 'no queda nada pendiente')
console.log('prueba flow-video-cortado: ok')
process.exit(0)
