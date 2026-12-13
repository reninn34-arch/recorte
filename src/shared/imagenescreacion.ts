/**
 * Las imágenes de un video que se crea (las que hizo Nano Banana o ChatGPT) y el clip que sale de cada una:
 * lo que muestra el pliegue «Imágenes» del chat y lo que se cambia con él.
 */

export type EstadoImagen = 'aprobada' | 'cambiada' | 'clip-listo' | 'puesta'

export interface ImagenCreacion {
  /** La imagen con la que empezó (relativa a `trabajo/`, p. ej. `medios/img-a1b2.png`): es su identidad. */
  id: string
  /** La versión vigente (relativa a `trabajo/`). */
  actual: string
  /** Todas sus versiones, la primera es la original. */
  versiones: string[]
  /** Lo que se pidió para hacerla. */
  prompt: string
  /** Número de toma (en el orden en que se pidieron). */
  toma: number
  /** El clip que parte de esta imagen (el del video) y lo que se pidió para hacerlo. */
  clip?: { archivo: string; prompt: string }
  /** El clip rehecho con la imagen nueva, si ya está. */
  clipNuevo?: string
  estado: EstadoImagen
  /** Lo que cuesta rehacer el clip, en créditos de Flow (si se sabe). */
  costoClip?: number
}

/** Lo que se guarda por imagen entre sesiones (`imagenes-creacion.json`, junto a la creación). */
export interface CambioImagen {
  versiones: string[]
  actual: string
  clipNuevo?: string
  /** La imagen y el clip que el video usa ahora, si ya se pusieron en él (sin esto, los originales). */
  puestoImagen?: string
  puestoClip?: string
}

/** Cómo se llama la tarea de poner lo nuevo en el video: va al agente como un cambio más. */
export function pedidoDePoner(cambios: { imagen?: [string, string]; clip?: [string, string] }[]): string {
  const lineas = cambios.flatMap((c) => [
    ...(c.imagen ? [`la imagen ${c.imagen[0]} por ${c.imagen[1]}`] : []),
    ...(c.clip ? [`el clip ${c.clip[0]} por ${c.clip[1]}`] : [])
  ])
  return (
    `Cambié a mano ${cambios.length === 1 ? 'una toma' : `${cambios.length} tomas`} del video. En la receta, sustituye ${lineas.join('; ')}. ` +
    'Los archivos nuevos ya están en medios/. Deja todo lo demás igual: mismos tiempos, mismo encuadre, mismos textos, voz, música y efectos. ' +
    'No pidas imágenes ni clips nuevos. Vuelve a armar y entrega.'
  )
}
