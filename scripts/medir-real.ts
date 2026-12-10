// Mide la exportación normal y la rápida con proyectos de verdad (sobre una copia de su carpeta).
//   node scripts/medir-real-armar.mjs && electron out/medir/real.js <destino> <id> [id…]     MEDIR_MODOS=normal,rapida
import { app, protocol, net } from 'electron'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { exportarTimeline } from '../src/main/exportar'
import { registrarMotor } from '../src/main/principal/motor'
import { duracionesDeMedios, duracionTimeline, normalizarTimeline } from '../src/shared/timeline'

const [dado, ...ids] = process.argv.slice(2).filter((x) => !x.startsWith('-'))
// Electron pide rutas absolutas, y FFmpeg trabaja dentro de la carpeta del proyecto.
const destino = resolve(dado)
const proyectos = join(app.getPath('appData'), 'recorte', 'proyectos')
const modos = (process.env.MEDIR_MODOS ?? 'normal,rapida').split(',')
const log = (s: string) => appendFileSync(join(destino, 'medir.log'), s + '\n')
app.setPath('userData', join(destino, 'userData'))
protocol.registerSchemesAsPrivileged([{ scheme: 'recorte-media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }])
console.warn = (...a: unknown[]) => log('aviso: ' + a.map((x) => (x instanceof Error ? x.stack : String(x))).join(' '))
app.on('window-all-closed', () => {})

app.whenReady().then(async () => {
  protocol.handle('recorte-media', (r) => {
    const u = new URL(r.url)
    return net.fetch(pathToFileURL(join(destino, 'proyectos', u.hostname, decodeURIComponent(u.pathname))).href)
  })
  registrarMotor()
  for (const corto of ids) {
    const { readdirSync } = require('node:fs') as typeof import('node:fs')
    const id = readdirSync(proyectos).find((d) => d.startsWith(corto))!
    const carpeta = join(destino, 'proyectos', id)
    if (!existsSync(carpeta)) cpSync(join(proyectos, id), carpeta, { recursive: true, filter: (f) => !/[\/](salidas|versiones|historial)$/.test(f) })
    const proyecto = JSON.parse(readFileSync(join(carpeta, 'proyecto.json'), 'utf8'))
    const tl = normalizarTimeline(proyecto.timeline, proyecto.source.duration, duracionesDeMedios(proyecto.medios))
    for (const modo of modos) {
      const salidas = join(destino, 'salidas', corto)
      mkdirSync(salidas, { recursive: true })
      const t0 = performance.now()
      const r = await exportarTimeline(proyecto, tl, carpeta, { formato: 'original', subtitulos: false, normalizar: true, rapida: modo === 'rapida' }, () => {}, salidas)
      const s = (performance.now() - t0) / 1000
      if (r.ok && r.output) copyFileSync(r.output, join(salidas, `${modo}.mp4`))
      log(JSON.stringify({ id: corto, modo, segundos: +s.toFixed(1), video: +duracionTimeline(tl).toFixed(1), ok: r.ok, rapida: !!r.rapida, error: r.error?.slice(0, 600) }))
    }
  }
  writeFileSync(join(destino, 'fin'), '1')
  app.quit()
}).catch((e) => {
  log(String(e?.stack ?? e))
  app.exit(1)
})
