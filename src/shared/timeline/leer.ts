import { EPSILON, largo, pinza, type Tramo } from './base'
import type { AjustesClip, ClipTL } from './clips'
import type { Timeline } from './documento'
import { fuenteEnClip } from './rampas'

// ===== Leer =====

export function duracionTimeline(tl: Timeline): number {
  return tl.clips.reduce((total, c) => total + largo(c), 0)
}

export function tramos(tl: Timeline): Tramo[] {
  let inicio = 0
  return tl.clips.map((clip, indice) => {
    const tramo = { clip, indice, inicio, fin: inicio + largo(clip) }
    inicio = tramo.fin
    return tramo
  })
}

/** Qué clip suena en el segundo `t` de la timeline y a qué segundo de la fuente equivale. */
export function ubicar(tl: Timeline, t: number): (Tramo & { tFuente: number }) | null {
  return ubicarEnTramos(tramos(tl), t)
}

/** En reproducción los cortes no cambian en cada cuadro. Reutilizar la lista ya calculada. */
export function ubicarEnTramos(lista: readonly Tramo[], t: number): (Tramo & { tFuente: number }) | null {
  if (lista.length === 0) return null
  const ultimo = lista[lista.length - 1]
  const tiempo = pinza(t, 0, ultimo.fin)
  let izquierda = 0
  let derecha = lista.length - 1
  while (izquierda < derecha) {
    const mitad = Math.floor((izquierda + derecha) / 2)
    if (tiempo < lista[mitad].fin - EPSILON) derecha = mitad
    else izquierda = mitad + 1
  }
  const tramo = lista[izquierda]
  return { ...tramo, tFuente: fuenteEnClip(tramo.clip, tiempo - tramo.inicio) }
}

/** Los ajustes que se ven: los del clip con los neutros por defecto. */
export function ajustesDe(clip: ClipTL | undefined): Required<AjustesClip> {
  return {
    zoom: clip?.ajustes?.zoom ?? 1,
    brillo: clip?.ajustes?.brillo ?? 0,
    contraste: clip?.ajustes?.contraste ?? 1,
    saturacion: clip?.ajustes?.saturacion ?? 1,
    cx: clip?.ajustes?.cx ?? 0.5,
    cy: clip?.ajustes?.cy ?? 0.5,
    acercar: clip?.ajustes?.acercar ?? 0,
    panx: clip?.ajustes?.panx ?? 0,
    pany: clip?.ajustes?.pany ?? 0,
    temblor: clip?.ajustes?.temblor ?? 0,
    campo: clip?.ajustes?.campo ?? 0,
    foco: clip?.ajustes?.foco ?? 0.5,
    desenfoque: clip?.ajustes?.desenfoque ?? 0,
    sepia: clip?.ajustes?.sepia ?? 0,
    tono: clip?.ajustes?.tono ?? 0,
    invertir: clip?.ajustes?.invertir ?? 0,
    rgb: clip?.ajustes?.rgb ?? 0,
    resplandor: clip?.ajustes?.resplandor ?? 0,
    exposicion: clip?.ajustes?.exposicion ?? 0,
    altas: clip?.ajustes?.altas ?? 0,
    sombras: clip?.ajustes?.sombras ?? 0,
    blancos: clip?.ajustes?.blancos ?? 0,
    negros: clip?.ajustes?.negros ?? 0,
    temperatura: clip?.ajustes?.temperatura ?? 0,
    tinte: clip?.ajustes?.tinte ?? 0,
    escala: clip?.ajustes?.escala ?? 1,
    posx: clip?.ajustes?.posx ?? 0,
    posy: clip?.ajustes?.posy ?? 0,
    giro: clip?.ajustes?.giro ?? 0,
    recorteIzq: clip?.ajustes?.recorteIzq ?? 0,
    recorteDer: clip?.ajustes?.recorteDer ?? 0,
    recorteArr: clip?.ajustes?.recorteArr ?? 0,
    recorteAba: clip?.ajustes?.recorteAba ?? 0,
    zonaMatiz: clip?.ajustes?.zonaMatiz ?? 0,
    zonaAncho: clip?.ajustes?.zonaAncho ?? 30,
    zonaSuave: clip?.ajustes?.zonaSuave ?? 0.5,
    zonaGiro: clip?.ajustes?.zonaGiro ?? 0,
    zonaSat: clip?.ajustes?.zonaSat ?? 0,
    zonaLuz: clip?.ajustes?.zonaLuz ?? 0
  }
}
