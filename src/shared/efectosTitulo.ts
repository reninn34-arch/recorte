import type { Timeline } from './timeline/documento'
import type { TextoTL } from './timeline/textos'

// Reloj de la línea de tiempo. Buscar hacia atrás, pausar o exportar produce la misma muestra.
export function tiemposAdornos(t: TextoTL) {
  const duracion = Math.max(0.01, t.relojEfectos?.duracion ?? t.duracion)
  const inicio = t.inicioBarrido ?? Math.min(0.64, duracion * 0.46)
  return {
    vuelo: t.durConfeti ?? Math.min(0.92, duracion),
    inicio,
    paso: t.durBarrido ?? Math.max(0.01, Math.min(0.47, duracion - inicio))
  }
}

export function adornosActivos(t: TextoTL, dt: number): boolean {
  if (!t.confeti && !t.barrido) return false
  dt += t.relojEfectos?.pasado ?? 0
  const { vuelo, inicio, paso } = tiemposAdornos(t)
  return Boolean((t.confeti && dt >= 0 && dt < vuelo) || (t.barrido && dt >= inicio && dt < inicio + paso))
}

export const necesitaMotorTitulo = (t: TextoTL) =>
  Boolean(t.confeti || t.barrido || t.animacion === 'cascada' || (t.placa && t.caja && !t.sinCaja) || t.durEntrada)

const colores = ['#ff309d', '#fff9f2', '#ffd240', '#ff66b9', '#ffffff']
const unidad = (x: number) => Math.min(1, Math.max(0, x))

// La posición se expresa en em para que el recorrido escale con el título.
export function particulasTitulo(cantidad: number, p: number) {
  if (p < 0 || p >= 1) return []
  let semilla = 1729
  const azar = () => (semilla = (Math.imul(semilla, 1664525) + 1013904223) >>> 0) / 4294967296
  return Array.from({ length: Math.min(64, cantidad) }, (_, i) => {
    const lado = i % 2 ? 1 : -1
    const fase = unidad((p - azar() * 0.08) / (0.78 + azar() * 0.14))
    const avance = 1 - Math.pow(1 - fase, 3)
    const velocidad = 1.4 + azar() * 6
    const altura = 0.2 + azar() * 4.2
    const giro = azar() * 360 + lado * fase * (180 + azar() * 440)
    return {
      x: lado * velocidad * avance,
      y: -0.42 - altura * avance + (1.8 + azar() * 3.6) * fase * fase,
      giro, escala: i % 3 ? 0.35 + 0.65 * Math.abs(Math.cos(giro / 46)) : 1,
      tam: 0.13 + azar() * 0.18, color: colores[i % colores.length],
      opacidad: unidad(fase * 12) * unidad((1 - fase) * 4)
    }
  })
}

// Señalar coincidencias para revisión. Una decoración quieta puede ser intencional.
export function avisosAdornos(tl: Timeline, imagenes: Set<string>): string[] {
  const grupos = new Map<number, number>()
  for (const c of tl.capas ?? []) {
    if (!imagenes.has(c.fuente) || c.ancho > 0.04 || c.oculto || c.fin || c.bucle || c.sigue ||
        c.esquinas || c.claves?.x || c.claves?.y || c.profundidad || c.animada ||
        (c.entrada && !['pop', 'fundido'].includes(c.entrada))) continue
    const segundo = Math.round(c.inicio * 10) / 10
    grupos.set(segundo, (grupos.get(segundo) ?? 0) + 1)
  }
  const fijos = [...grupos].filter(([, n]) => n >= 4)
  const avisos: string[] = []
  if (fijos.length) avisos.push('Hay grupos de adornos pequeños sin trayectoria en ' +
    fijos.slice(0, 5).map(([s]) => s + ' s').join(', ') +
    '. Si buscas confeti, usa confeti en el título o anima x e y. Si son adornos fijos, consérvalos.')
  const fuera = tl.textos.find(t => t.barrido && (t.inicioBarrido ?? 0) >= t.duracion)
  if (fuera) avisos.push('El barrido del título de ' + fuera.inicio + ' s empieza cuando ya ha desaparecido. Adelanta inicio_barrido.')
  const entradas = tl.textos.filter(t => !t.oculto && !t.subtitulo && !t.claves && t.animacion)
  if (entradas.length >= 4 && entradas.length === tl.textos.filter(t => !t.oculto && !t.subtitulo).length &&
      entradas.every(t => t.animacion === entradas[0].animacion)) {
    avisos.push(`Los ${entradas.length} títulos usan la misma entrada «${entradas[0].animacion}». Comprueba si es parte de la identidad visual o si conviene variar el ritmo.`)
  }
  const corto = tl.textos.find(t => !t.oculto && (t.durEntrada ?? 0) + (t.durSalida ?? 0) > t.duracion)
  if (corto) avisos.push(`Las animaciones del texto en ${corto.inicio} s ocupan más que su duración. Comprueba si hay tiempo para leerlo.`)
  return avisos
}
