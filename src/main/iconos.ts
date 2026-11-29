import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

/**
 * El dibujo de un ícono de Lucide (los que Recorte ya trae con lucide-react) como SVG, para ponerlo delante de una
 * palabra en los subtítulos «Explicativo» (`{ShieldCheck}palabra`). El nombre va como en Lucide: `ShieldCheck`,
 * `LockOpen` o `shield-check`. Devuelve null si no existe.
 */
const req = typeof require === 'function' ? require : createRequire(import.meta.url)
let carpeta: string | null | undefined

function carpetaIconos(): string | null {
  if (carpeta !== undefined) return carpeta
  try {
    carpeta = join(dirname(req.resolve('lucide-react/package.json')), 'dist', 'esm', 'icons')
  } catch {
    carpeta = null
  }
  return carpeta
}

const kebab = (n: string): string =>
  n
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .replace(/[_\s]+/g, '-')
    .toLowerCase()

export function svgIcono(nombre: string): string | null {
  const dir = carpetaIconos()
  if (!dir || !/^[A-Za-z][\w-]{0,60}$/.test(nombre)) return null
  const archivo = join(dir, `${kebab(nombre)}.mjs`)
  if (!existsSync(archivo)) return null
  // Cada ícono es `node: [["path", { d: "…", key: "…" }], …]`: se lee sin ejecutarlo.
  const fuente = readFileSync(archivo, 'utf8')
  const desde = fuente.indexOf('[', fuente.indexOf('node:'))
  if (desde < 0) return null
  let nivel = 0, hasta = -1
  for (let i = desde; i < fuente.length; i++) {
    if (fuente[i] === '[') nivel++
    else if (fuente[i] === ']' && --nivel === 0) { hasta = i + 1; break }
  }
  if (hasta < 0) return null
  let nodos: [string, Record<string, string | number>][]
  try {
    nodos = JSON.parse(fuente.slice(desde, hasta).replace(/([{,]\s*)([A-Za-z][\w-]*)\s*:/g, '$1"$2":'))
  } catch {
    return null
  }
  const partes = nodos
    .filter(([tag]) => /^(path|circle|rect|line|polyline|polygon|ellipse)$/.test(tag))
    .map(([tag, a]) => `<${tag} ${Object.entries(a).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${String(v).replace(/"/g, '')}"`).join(' ')}/>`)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${partes.join('')}</svg>`
}

/** Los íconos que piden unas frases de subtítulos: { nombre: svg }. */
export function iconosDeFrases(frases: { p: { i?: string }[] }[]): Record<string, string> {
  const mapa: Record<string, string> = {}
  for (const f of frases) for (const w of f.p) if (w.i && !(w.i in mapa)) { const s = svgIcono(w.i); if (s) mapa[w.i] = s }
  return mapa
}
