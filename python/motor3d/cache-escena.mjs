// Una escena muda por motor y proyecto. El montaje, el sonido y los textos del editor se calculan de nuevo.
import { createHash, randomUUID } from 'node:crypto'
import { closeSync, copyFileSync, existsSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

function firma(ruta) {
  const hash = createHash('sha256')
  const bloque = Buffer.allocUnsafe(256 * 1024)
  function visitar(dir, prefijo) {
    for (const f of readdirSync(dir, { withFileTypes: true }).sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
      const nombre = prefijo + f.name
      const archivo = join(dir, f.name)
      if (f.isDirectory()) visitar(archivo, nombre + '/')
      else if (f.isFile()) {
        hash.update(JSON.stringify([nombre, statSync(archivo).size]))
        const fd = openSync(archivo, 'r')
        try {
          let n
          while ((n = readSync(fd, bloque, 0, bloque.length, null)) > 0) hash.update(bloque.subarray(0, n))
        } finally { closeSync(fd) }
      } else throw new Error('Recurso externo a la escena')
    }
  }
  visitar(ruta, '')
  return hash.digest('hex')
}

export function renderEscena(carpeta, calidad, hyperframes, paso, sinCache = false) {
  const video = join(carpeta, 'mudo.mp4')
  const copia = carpeta + '.ultimo.mp4'
  const marca = copia + '.json'
  // El siguiente render ordinario tampoco debe recuperar una escena descartada explícitamente.
  if (sinCache) {
    try { rmSync(marca, { force: true }) } catch { /* carpeta de sólo lectura */ }
  }
  let clave
  if (!sinCache && !existsSync(video)) {
    try { clave = '1:' + calidad + ':' + firma(carpeta) } catch { /* render normal */ }
  }
  if (clave && existsSync(marca)) {
    try {
      const m = JSON.parse(readFileSync(marca, 'utf8'))
      const info = statSync(copia)
      if (clave === m.clave && info.size > 0 && info.size === m.bytes && info.mtimeMs === m.fecha) {
        copyFileSync(copia, video)
        paso('Reutilicé la escena 3D sin repetir el render. El editor actualizará las pistas.')
        return video
      }
    } catch { /* caché incompleto */ }
  }
  paso('Renderizando la escena 3D…')
  if (!hyperframes(['render', carpeta, '--quality', calidad, '-o', video, '--quiet']) || !existsSync(video) || !statSync(video).size) return null
  if (clave) {
    const tmp = copia + '.' + randomUUID()
    try {
      copyFileSync(video, tmp)
      renameSync(tmp, copia)
      const info = statSync(copia)
      writeFileSync(marca, JSON.stringify({ clave, bytes: info.size, fecha: info.mtimeMs }))
    } catch {
      try { rmSync(tmp, { force: true }) } catch { /* el vídeo de esta entrega ya está listo */ }
    }
  }
  return video
}
