import type { MedioGenerado } from './creacion'

/** Una imagen del video con sus versiones y los clips que salieron de ella. */
export interface GrupoMedios {
  raiz: MedioGenerado
  versiones: MedioGenerado[]
  /** Cada familia es un clip original (el primero) y sus versiones. */
  familias: MedioGenerado[][]
}

/** Agrupa lo generado: cada imagen con sus versiones y los clips que salieron de ella. */
export function agruparMedios(lista: MedioGenerado[]): GrupoMedios[] {
  const imagenes = lista.filter((m) => m.tipo === 'imagen')
  const clips = lista.filter((m) => m.tipo === 'clip')
  const raices = imagenes.filter((m) => m.versionDe === undefined || !imagenes.some((o) => o.archivo === m.versionDe))
  return raices.map((raiz) => {
    const versiones = [raiz, ...imagenes.filter((m) => m !== raiz && m.versionDe === raiz.archivo)]
    const archivos = new Set(versiones.map((v) => v.archivo))
    const origen = clips.filter((k) => !k.versionDe && k.referencias.some((r) => archivos.has(r)))
    const familias = origen.map((o) => [o, ...clips.filter((k) => k.versionDe === o.archivo)])
    return { raiz, versiones, familias }
  })
}

export const quitarTrabajo = (r: string): string => r.replace(/^trabajo\//, '')

/** Cuántas imágenes de referencia caben además de la que se edita (Flow admite 14 en total). */
export const MAX_REFERENCIAS_CREACION = 13
