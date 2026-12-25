import type { Creacion } from './creacion'

/** Lo que suele tardar y gastar un video nuevo, según los que ya hizo esta persona. Sin datos suficientes no se inventa nada. */
export interface GastoHabitual {
  videos: number
  minutos: number
  cupo?: { nombre: string; puntos: number }
}

const mediana = (l: number[]): number => {
  const o = [...l].sort((a, b) => a - b)
  const m = Math.floor(o.length / 2)
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}

export function gastoHabitual(creaciones: Pick<Creacion, 'mensajes' | 'updatedAt'>[], agente?: string): GastoHabitual | null {
  // La primera entrega de cada video: los cambios de después suelen ser más cortos.
  const primeras = [...creaciones]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((c) => c.mensajes.find((m) => m.gasto)?.gasto)
    .filter((g) => g !== undefined && g.minutos >= 1 && (!agente || !g.agente || g.agente === agente))
    .slice(0, 10)
  if (primeras.length < 2) return null
  const cupos = primeras.filter((g) => g!.agente === agente && g!.cupo).map((g) => g!.cupo!)
  const nombre = cupos[0]?.nombre
  const mismos = cupos.filter((x) => x.nombre === nombre)
  return {
    videos: primeras.length,
    minutos: Math.round(mediana(primeras.map((g) => g!.minutos))),
    ...(mismos.length >= 2 ? { cupo: { nombre, puntos: Math.max(1, Math.round(mediana(mismos.map((x) => x.puntos)))) } } : {})
  }
}

export function textoGastoHabitual(g: GastoHabitual | null): string {
  if (!g) return 'Hacer un video gasta cupo del plan de tu agente. Al entregarlo verás cuánto tardó.'
  return `Tus últimos ${g.videos} videos tardaron unos ${g.minutos} min${g.cupo ? ` y gastaron cerca del ${g.cupo.puntos} % de tu cupo (${g.cupo.nombre})` : ''}. Cada cambio que pidas también gasta.`
}
