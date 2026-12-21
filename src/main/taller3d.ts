import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { convertirAGlb, hojaDe } from './blender'
import { escenaDeMuestra, hacerEscena } from './escena3d'
import { traerEscenario, traerPersonaje, type Modelo3dPropio } from './personajes3d'

export interface PedidoModelo3d {
  ruta: string
  nombre: string
  tipo?: 'personaje' | 'escenario'
  descripcion?: string
  animaciones?: string[]
  frente?: number
  escala?: number
  sube?: number
  reemplazar?: boolean
}

export interface Modelo3dTraido {
  modelo: Modelo3dPropio
  /** Una imagen con lo que hace (está en una carpeta temporal: `limpiar` la borra). */
  hoja?: string
  /** Por qué no se pudo dibujar. */
  sinDibujo?: string
  limpiar: () => void
}

/**
 * Trae un personaje, un objeto o un escenario a la biblioteca 3D y lo dibuja. Lo que no es .glb (Blender, FBX, OBJ…) pasa
 * antes por Blender, si está instalado.
 */
export async function traerModelo3d(p: PedidoModelo3d, alAvanzar: (pct: number, texto?: string) => void = () => {}): Promise<Modelo3dTraido> {
  const tmp = mkdtempSync(join(tmpdir(), 'obsicut-3d-'))
  const limpiar = () => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
  try {
    let ruta = p.ruta
    const tipo = p.tipo === 'escenario' ? 'escenario' : 'personaje'
    if (extname(ruta).toLowerCase() !== '.glb') {
      alAvanzar(0.1, 'pasándolo a .glb con Blender')
      const r = await convertirAGlb(ruta, join(tmp, 'blender'), tipo)
      if (!r.glb) throw new Error('Blender no pudo pasarlo a .glb.')
      ruta = r.glb
    }
    const modelo = tipo === 'escenario' ? traerEscenario({ ...p, ruta }) : traerPersonaje({ ...p, ruta })
    alAvanzar(0.5, 'dibujándolo')
    const r = await hacerEscena(join(tmp, 'muestra'), escenaDeMuestra(modelo), 'previa')
    if (!r.ok || !r.hoja) return { modelo, sinDibujo: r.texto.slice(-600), limpiar }
    const primera = join(tmp, 'muestra', 'previas', 'momento-01.png')
    if (!existsSync(primera) || !(await hojaDe([primera], join(modelo.carpeta, 'vista.jpg'), 480))) copyFileSync(r.hoja, join(modelo.carpeta, 'vista.jpg'))
    return { modelo, hoja: r.hoja, limpiar }
  } catch (e) {
    limpiar()
    throw e
  }
}
