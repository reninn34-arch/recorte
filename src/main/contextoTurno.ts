import { createHash } from 'node:crypto'
import type { Creacion } from '../shared/creacion'

/** Sólo se omite el intercambio final si ya va literal en las secciones de la revisión. */
export function historialTurno(mensajes: Creacion['mensajes'], revision?: { pedido: string; resumen: string }) {
  const ultimos = mensajes.slice(-12)
  const final = ultimos.at(-1)
  if (revision && final?.rol === 'usuario' && final.texto === revision.pedido) {
    ultimos.pop()
    const anterior = ultimos.at(-1)
    if (anterior?.rol === 'agente' && anterior.texto === revision.resumen) ultimos.pop()
  }
  return ultimos
}

/** Mide sólo el texto que prepara Obsicut. El proveedor añade herramientas y contexto propio. */
export function medirEntrada(texto: string) {
  const huella = (s: string) => createHash('sha256').update(s).digest('hex')
  const bloques = texto.split(/\r?\n\r?\n/).filter(Boolean).map(b => ({ bytes: Buffer.byteLength(b), huella: huella(b) }))
  const repetidos = bloques.length - new Set(bloques.map(b => b.huella)).size
  return { bytes: Buffer.byteLength(texto), huella: huella(texto), bloques, repetidos }
}
