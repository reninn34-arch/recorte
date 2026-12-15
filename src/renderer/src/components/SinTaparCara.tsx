import React, { useEffect, useRef, useState } from 'react'
import type { CajaEspacio } from '../../../shared/espacio'
import { lugarSinCara } from '../../../shared/espacio'
import type { CapaTL, TextoTL } from '../../../shared/timeline'
import { cajaDePieza, type Pieza } from '../grupo'
import { Icon } from '../Icons'

/**
 * «Que no tape la cara»: busca las caras mientras se ve el texto o la capa y, si los tapa, los corre al sitio más cerca
 * donde no tapan ninguna (dentro de la zona segura). Se deshace con Ctrl+Z, como cualquier cambio.
 *
 * Cada búsqueda va atada a la pieza, a su tramo y a la timeline con la que empezó: si algo de eso cambia mientras
 * busca (otra pieza elegida, la pieza movida, otro proyecto), la respuesta se descarta y no se mueve nada.
 */
export function SinTaparCara({
  pieza,
  desde,
  hasta,
  bloqueado,
  enMovimiento,
  version,
  buscar,
  onMover
}: {
  pieza: Pieza
  desde: number
  hasta: number
  /** Una pieza bloqueada no se mueve: el botón queda apagado. */
  bloqueado?: boolean
  /**
   * La pieza cambia de sitio mientras se ve (fotogramas clave de posición, o un recorrido de principio a fin): correrla
   * solo en el cabezal dejaría el resto del recorrido tapando la cara, así que el botón queda apagado.
   */
  enMovimiento?: boolean
  /** La timeline de ahora (cualquier cambio la renueva): si cambia mientras se busca, la búsqueda ya no vale. */
  version: unknown
  buscar: (desde: number, hasta: number) => Promise<{ caras: CajaEspacio[]; muestras: number; pedidas: number }>
  onMover: (dx: number, dy: number) => void
}) {
  const [buscando, setBuscando] = useState(false)
  const [nota, setNota] = useState('')
  // Lo de ahora, para comparar al volver de la búsqueda.
  const ahora = useRef({ pieza, desde, hasta, version, onMover })
  ahora.current = { pieza, desde, hasta, version, onMover }
  // Cada búsqueda tiene su número; al desmontarse o elegir otra pieza, las anteriores dejan de valer.
  const turno = useRef(0)
  const vivo = useRef(true)
  useEffect(() => {
    vivo.current = true
    return () => {
      vivo.current = false
    }
  }, [])
  useEffect(() => {
    turno.current++
    setNota('')
    setBuscando(false)
  }, [pieza.tipo, pieza.id])

  async function ubicar() {
    const quien = ahora.current
    if (!cajaDePieza(quien.pieza)) {
      setNota(`Pon el cabezal donde se ve ${quien.pieza.tipo === 'texto' ? 'el texto' : 'la capa'} y vuelve a probar.`)
      return
    }
    const mio = ++turno.current
    const vigente = () => vivo.current && turno.current === mio
    setBuscando(true)
    setNota('')
    try {
      const { caras, muestras, pedidas } = await buscar(quien.desde, quien.hasta)
      if (!vigente()) return
      const luego = ahora.current
      if (luego.pieza.tipo !== quien.pieza.tipo || luego.pieza.id !== quien.pieza.id || luego.desde !== quien.desde || luego.hasta !== quien.hasta || luego.version !== quien.version) {
        setNota('Cambiaste algo mientras buscaba: vuelve a pulsar.')
        return
      }
      if (!pedidas) return setNota('Aquí no hay video donde buscar caras.')
      if (!muestras) return setNota('No pude leer el video en ese tramo: no sé si hay caras.')
      const parcial = muestras < pedidas ? ` (no pude leer ${pedidas - muestras} de ${pedidas} momentos)` : ''
      if (!caras.length) return setNota(`No vi ninguna cara mientras se ve${parcial}.`)
      // Se mide ahora, no al pulsar: la pieza pudo cambiar de sitio.
      const caja = cajaDePieza(luego.pieza)
      if (!caja) return setNota(`Pon el cabezal donde se ve ${luego.pieza.tipo === 'texto' ? 'el texto' : 'la capa'} y vuelve a probar.`)
      const movida = lugarSinCara(caras, caja)
      if (!movida) return setNota(`No tapa ninguna cara${parcial}.`)
      if (!movida.mejora) return setNota(`Tapa una cara y no hay un sitio libre donde quepa: la dejé donde estaba${parcial}.`)
      luego.onMover(movida.dx, movida.dy)
      setNota(movida.despues < 0.01 ? `Listo: la corrí para que no tape la cara${parcial}.` : `La corrí donde menos tapa: no hay un sitio libre del todo${parcial}.`)
    } catch (error) {
      if (vigente()) setNota(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      if (vigente()) setBuscando(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      <button
        className="btn small"
        disabled={buscando || bloqueado || enMovimiento}
        onClick={() => void ubicar()}
        title={bloqueado ? 'Está bloqueada: desbloquéala para moverla' : enMovimiento ? 'Se mueve por la pantalla: por ahora solo funciona con piezas quietas' : 'Busca las caras mientras se ve y la corre para no taparlas'}
      >
        <Icon name="users" size={14} /> {buscando ? 'Buscando caras…' : 'Que no tape la cara'}
      </button>
      {nota && <span className="tl-dim">{nota}</span>}
    </div>
  )
}

const LADOS = ['izquierda', 'derecha', 'arriba', 'abajo']

/**
 * Si la caja de una capa cambia de sitio o de tamaño mientras se ve (claves, recorrido, seguimiento, profundidad 2.5D,
 * entrar o salir por un lado): el botón solo mide la caja de ahora, así que con estas no se ofrece.
 */
export function capaSeMueve(c: CapaTL): boolean {
  return Boolean(
    c.claves?.x || c.claves?.y || c.claves?.ancho || c.fin || c.sigue || c.profundidad != null ||
      (c.entrada && LADOS.includes(c.entrada)) || (c.salida && LADOS.includes(c.salida))
  )
}

/** Lo mismo para un texto: claves de sitio o tamaño, o una entrada o salida que lo desplaza o lo agranda. */
export function textoSeMueve(t: TextoTL): boolean {
  return Boolean(
    t.claves?.x || t.claves?.y || t.claves?.tamano ||
      (t.animacion && ['subir', 'izquierda', 'derecha', 'zoom'].includes(t.animacion)) || t.salida === 'agrandar'
  )
}
