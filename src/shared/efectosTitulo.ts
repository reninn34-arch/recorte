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
  if (t.animacion === 'trama' && t.salida === 'fundido' && dt >= t.duracion + (t.cola ?? 0) - (t.durSalida ?? 0.3)) return true
  if (!t.confeti && !t.barrido) return false
  dt += t.relojEfectos?.pasado ?? 0
  const { vuelo, inicio, paso } = tiemposAdornos(t)
  return Boolean((t.confeti && dt >= 0 && dt < vuelo) || (t.barrido && dt >= inicio && dt < inicio + paso))
}

export const necesitaMotorTitulo = (t: TextoTL) =>
  Boolean(t.confeti || t.barrido || t.fuenteClave || t.animacion === 'trama' || t.animacion === 'ola' || t.animacion === 'cascada' || (t.placa && t.caja && !t.sinCaja) || t.durEntrada)

const colores = ['#ff309d', '#fff9f2', '#ffd240', '#ff66b9', '#ffffff']
const unidad = (x: number) => Math.min(1, Math.max(0, x))

export const duracionTrama = (t: TextoTL) =>
  Math.max(0.001, Math.min(t.durEntrada ?? 0.9, (t.relojEfectos?.duracion ?? t.duracion) * 0.72))
export const finTrama = (t: TextoTL) => duracionTrama(t) - (t.relojEfectos?.pasado ?? 0)

/** Las dos líneas se dibujan en paralelo. Cada letra pasa de puntos a tinta y después cambia de color. */
export function muestraTrama(t: TextoTL, dt: number, posicion: number, apoyo: boolean) {
  // Dibujo a doce poses por segundo, siempre en el reloj original al recortar.
  const tiempo = dt + (t.relojEfectos?.pasado ?? 0)
  const duracion = duracionTrama(t)
  const frecuencia = Math.max(12, 4 / duracion)
  const pose = Math.floor(tiempo * frecuencia + 0.2 + 1e-7)
  const u = tiempo >= duracion ? 1 : Math.max(0, pose / (frecuencia * duracion))
  const fase = u - (apoyo ? 0.18 : 0.32) * posicion
  const salida = t.salida === 'fundido' ? unidad(1 - (t.duracion + (t.cola ?? 0) - dt) / (t.durSalida ?? 0.3)) : 0
  const retiro = apoyo ? salida : unidad((salida - (1 - posicion) * 0.36) / 0.64)
  const puntos = unidad(fase / (apoyo ? 0.3 : 0.405))
  // El diámetro se aproxima al paso de la rejilla y después se cierran los huecos.
  const radio = puntos === 1 ? 1 : 0.115 + 0.435 * puntos
  const inicioTinta = (apoyo ? 0.36 : 0.405) + posicion * 0.36
  const tinta = unidad((u - inicioTinta) / (1 - inicioTinta))
  return {
    opacidad: unidad(fase * 28) * (1 - retiro),
    radio,
    dx: apoyo ? 0 : 0.26 * posicion * (1 - puntos) ** 2,
    dy: apoyo ? 0 : 0.12 * Math.sin(2.5 * Math.PI * posicion) * (1 - puntos),
    color: apoyo ? 1 - tinta : tinta,
    escala: 1 + salida * 0.16,
    blur: retiro * 0.042
  }
}

/** Duración en el título original, incluso al exportar un intervalo. */
export const duracionOla = (t: TextoTL) =>
  Math.max(0.001, Math.min(t.durEntrada ?? 1.2, (t.relojEfectos?.duracion ?? t.duracion) * 0.9))

export const finOla = (t: TextoTL) => duracionOla(t) - (t.relojEfectos?.pasado ?? 0)

/** Desplazamiento en em. La cresta pasa por cada letra y frena en la línea base. */
export function muestraOla(t: TextoTL, dt: number, indice: number, total: number) {
  const tiempo = (dt + (t.relojEfectos?.pasado ?? 0)) / duracionOla(t)
  const tramo = total <= 1 ? 1 : 0.38
  const inicio = (1 - tramo) * indice / Math.max(1, total - 1)
  const p = unidad((tiempo - inicio) / tramo)
  const resto = (1 - p) ** 2
  const altura = t.alturaOla ?? 0.65
  return {
    y: altura * resto * Math.cos(2 * Math.PI * p),
    giro: -18 * altura * resto * Math.sin(2 * Math.PI * p),
    blur: (t.desenfoqueOla ?? 0.16) * resto,
    opacidad: 1 - (1 - p) ** 3
  }
}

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
