import { aplicarPlantillaCapa, duracionTimeline, duracionesDeMedios, esDebajo, nuevoId, PISTAS_ENCIMA, PISTAS_TEXTO, type CapaTL, type PlantillaCapa, type TextoTL, type Timeline } from './timeline'
import type { MedioProyecto } from './types'

export interface EstiloCapaGuardado { nombre: string; plantilla: PlantillaCapa }
export const estilosCapaIncluidos: EstiloCapaGuardado[] = [
  { nombre: 'Antes · izquierda', plantilla: { x: 0.25, y: 0.5, ancho: 0.46, duracion: 1, redondeo: 0.12, entrada: 'izquierda', salida: 'fundido' } },
  { nombre: 'Después · derecha', plantilla: { x: 0.75, y: 0.5, ancho: 0.46, duracion: 1, redondeo: 0.12, entrada: 'derecha', salida: 'fundido' } },
  { nombre: 'Ventana flotante', plantilla: { x: 0.75, y: 0.28, ancho: 0.36, duracion: 1, redondeo: 0.16, sombraCapa: 0.5, entrada: 'pop', salida: 'encoger', bucle: { tipo: 'flotar', fuerza: 0.25 } } }
]
export interface FichaRecurso {
  id: string
  nombre: string
  tipo: 'objeto' | 'composicion' | 'bandas'
  etiquetas?: string[]
  duracion: number
  capas: number
  textos: number
}
/** Busca por palabras del pedido sin enviar el catálogo completo al modelo. */
export function buscarRecursos(lista: FichaRecurso[], consulta: string) {
  const limpio = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const excluir = new Set('para como este esta mismo misma otro otra quiero usar crear hacer poner video edicion animacion efecto recurso estilo nuevo nueva'.split(' '))
  const palabras = (s: string) => new Set((limpio(s).match(/[a-z0-9]{3,}/g) ?? []).map(x => x.replace(/s$/, '')).filter(x => !excluir.has(x)))
  const pedido = palabras(consulta)
  return lista.map(ficha => {
    const claves = palabras([ficha.nombre, ...(ficha.etiquetas ?? [])].join(' '))
    const aciertos = [...claves].filter(x => pedido.has(x)).length
    return { ficha, puntos: aciertos ? aciertos + aciertos / claves.size : 0 }
  }).filter(x => x.puntos > 0).sort((a, b) => b.puntos - a.puntos).map(x => x.ficha)
}

export interface Piezas {
  textos: TextoTL[]
  capas: CapaTL[]
  letras?: Timeline['letras']
}
export type PedidoBiblioteca =
  | { accion: 'listar' }
  | { accion: 'recuperar'; proyecto: string }
  | { accion: 'estilo'; estilo: EstiloCapaGuardado }
  | { accion: 'quitarEstilo'; nombre: string }
  | { accion: 'borrar'; id: string }
  | { accion: 'guardar'; proyecto: string; nombre: string; piezas: Piezas }
  | { accion: 'insertar'; proyecto: string; id: string; inicio: number; duracion?: number }
export interface CatalogoRecursos {
  estilos: EstiloCapaGuardado[]
  recuperados?: { textos: number; objetos: number }
  recursos: FichaRecurso[]
  entrega?: { piezas: Piezas; medios: MedioProyecto[] }
}

export function estiloEnCapas(tl: Timeline, ids: string[], plantilla: PlantillaCapa, medios: MedioProyecto[]) {
  const duraciones = duracionesDeMedios(medios)
  let nueva = tl
  for (const id of ids) {
    const siguiente = aplicarPlantillaCapa(nueva, id, plantilla, duraciones)
    if (siguiente === nueva) throw new Error('Comprueba el bloqueo, la fuente y el seguimiento de las capas.')
    nueva = siguiente
  }
  return nueva
}

/** Reserva pistas encima de las ocupadas en este intervalo sin desplazar el montaje. */
export function insertarPiezas(tl: Timeline, piezas: Piezas, inicio: number): Timeline {
  const { capas, textos } = piezas
  const fin = inicio + Math.max(...[...capas, ...textos].map(x => x.inicio + x.duracion))
  if (!Number.isFinite(inicio) || inicio < 0 || !Number.isFinite(fin) || fin > duracionTimeline(tl) + 1e-6)
    throw new Error('El recurso no cabe desde el cabezal. Elige un punto anterior.')
  if ((capas.length && tl.pistas?.encima?.bloqueada) || (textos.length && tl.pistas?.texto?.bloqueada))
    throw new Error('Desbloquea las pistas de destino antes de insertar.')
  function asignar(lista: (CapaTL | TextoTL)[], actuales: (CapaTL | TextoTL)[], limite: number) {
    const ocupadas = actuales.filter(x => x.inicio < fin && x.inicio + x.duracion > inicio)
    const ultima = Math.max(0, ...ocupadas.map(x => x.pista ?? 1))
    const pistas = [...new Set(lista.map(x => x.pista ?? 1))].sort((a,b) => a-b)
    if (ultima + pistas.length > limite) throw new Error('Faltan pistas libres para esta composición.')
    return (x: TextoTL | CapaTL) => ultima + 1 + pistas.indexOf(x.pista ?? 1)
  }
  const pistaCapa = asignar(capas, (tl.capas ?? []).filter(c => !esDebajo(c)), PISTAS_ENCIMA)
  const pistaTexto = asignar(textos, tl.textos, PISTAS_TEXTO)
  const letras = [...new Map([...(piezas.letras ?? []), ...(tl.letras ?? [])].map(l => [l.id, l])).values()]
  if (letras.length > 20) throw new Error('La composición supera el límite de fuentes del proyecto.')
  // Las piezas de un mismo gráfico se editan juntas solo dentro de esta copia.
  const grupos = new Map<string, string>()
  function copiarCapa(c: CapaTL) {
    const copia = { ...structuredClone(c), id: nuevoId('capa'), pista: pistaCapa(c), inicio: inicio + c.inicio }
    const parte = copia.grafico?.parte
    if (parte) {
      if (!grupos.has(parte.grupo)) grupos.set(parte.grupo, nuevoId('grupo'))
      parte.grupo = grupos.get(parte.grupo)!
    }
    return copia
  }
  return {
    ...tl,
    ...(letras.length ? { letras } : {}),
    ...(capas.length ? { capas: [...(tl.capas ?? []), ...capas.map(copiarCapa)] } : {}),
    textos: [...tl.textos, ...textos.map(t => ({ ...t, id: nuevoId('texto'), pista: pistaTexto(t), inicio: inicio + t.inicio }))]
  }
}
