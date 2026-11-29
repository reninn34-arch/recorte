// Las vistas previas de las tarjetas básicas (Clase o tutorial, Lista, Promo…): cada una es una animación en
// `python/estilos-basicos/<id>/vista.html` (con el formato de las piezas animadas) o, la de Explicativo 3D, una escena
// del motor 3D (`escena.js` + `guion.js`) y la de Cine 3D, una escena de su tarjeta (`escena/cine.json`). Esto las renderiza a `vista.mp4` (4:3, sin sonido, liviana, como las de los
// estilos del catálogo) y su póster `vista.jpg`.
//   npm run vistas:basicos [-- <id> …]
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const RAIZ = join(import.meta.dirname, '..')
const BASICOS = join(RAIZ, 'python', 'estilos-basicos')
const datos = mkdtempSync(join(tmpdir(), 'recorte-vistas-'))
process.env.RECORTE_USERDATA = datos
const { renderizarPieza } = await import('../src/main/piezas.ts')
const DURA = 6
const POSTER = 4.8

const ffmpeg = (args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(r.stderr)
}
const pedidas = process.argv.slice(2)
try {
  for (const id of readdirSync(BASICOS).filter((x) => !pedidas.length || pedidas.includes(x))) {
    const dir = join(BASICOS, id)
    const t0 = Date.now()
    let crudo
    if (existsSync(join(dir, 'vista.html'))) {
      // como una pieza propia de un momento: así la arma y la renderiza HyperFrames igual que las piezas animadas
      const pid = `vista-${id}`
      const carpeta = join(datos, 'piezas-propias', pid)
      mkdirSync(carpeta, { recursive: true })
      copyFileSync(join(dir, 'vista.html'), join(carpeta, 'pieza.html'))
      writeFileSync(join(carpeta, 'pieza.json'), JSON.stringify({ nombre: id, para: 'vista', categoria: 'Vistas', duracion: { defecto: DURA, min: 1, max: 30 }, capa: { x: 0.5, y: 0.5, ancho: 1 }, vars: [] }))
      const proyecto = join(datos, 'proyecto')
      const r = await renderizarPieza(proyecto, pid, {}, {}, 640, 480, DURA)
      crudo = join(proyecto, r.archivo)
    } else if (existsSync(join(dir, 'escena', 'cine.json'))) {
      // la de Cine 3D: una escena de la tarjeta, hecha con su motor (python/motor3d/cine)
      crudo = join(datos, `${id}.mp4`)
      const r = spawnSync(process.execPath, [join(RAIZ, 'python', 'motor3d', 'cine', 'hacer.mjs'), join(dir, 'escena'), '--salida', crudo], { stdio: 'inherit' })
      rmSync(join(dir, 'escena', '.cine-3d'), { recursive: true, force: true })
      if (r.status !== 0) throw new Error(`${id}: el motor de Cine 3D no pudo`)
    } else if (existsSync(join(dir, 'escena.js'))) {
      crudo = join(datos, `${id}.mp4`)
      const r = spawnSync(process.execPath, [join(RAIZ, 'scripts', 'motor3d.mjs'), 'video', dir, crudo, '640', '480', '24'], { stdio: 'inherit' })
      if (r.status !== 0) throw new Error(`${id}: el motor 3D no pudo`)
    } else continue
    // sobre negro (las piezas salen con transparencia), chica y que empiece sola en el navegador
    ffmpeg(['-c:v', crudo.endsWith('.webm') ? 'libvpx-vp9' : 'h264', '-i', crudo, '-f', 'lavfi', '-i', `color=c=black:s=640x480:d=${DURA}`, '-filter_complex', '[0]scale=640:480[s];[1][s]overlay=shortest=1,format=yuv420p', '-an', '-c:v', 'libx264', '-crf', '26', '-preset', 'slow', '-movflags', '+faststart', join(dir, 'vista.mp4')])
    ffmpeg(['-ss', String(POSTER), '-i', join(dir, 'vista.mp4'), '-frames:v', '1', '-q:v', '3', join(dir, 'vista.jpg')])
    console.log(`${id}: vista lista en ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  }
} finally {
  rmSync(datos, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 })
}
