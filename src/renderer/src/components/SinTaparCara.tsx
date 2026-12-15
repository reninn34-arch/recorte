import React, { useRef, useState } from 'react'
import type { CajaEspacio } from '../../../shared/espacio'
import { lugarSinCara } from '../../../shared/espacio'
import { cajaDePieza, type Pieza } from '../grupo'
import { Icon } from '../Icons'

/**
 * «Que no tape la cara»: busca las caras mientras se ve el texto o la capa y, si los tapa, los corre al sitio más cerca
 * donde no tapan ninguna (dentro de la zona segura). Se deshace con Ctrl+Z, como cualquier cambio.
 */
export function SinTaparCara({
  pieza,
  desde,
  hasta,
  buscar,
  onMover
}: {
  pieza: Pieza
  desde: number
  hasta: number
  buscar: (desde: number, hasta: number) => Promise<{ caras: CajaEspacio[]; muestras: number }>
  onMover: (dx: number, dy: number) => void
}) {
  const [buscando, setBuscando] = useState(false)
  const [nota, setNota] = useState('')
  // Lo último que pasó el editor: si la timeline cambió mientras se buscaba, se mueve sobre la de ahora.
  const mover = useRef(onMover)
  mover.current = onMover

  async function ubicar() {
    const caja = cajaDePieza(pieza)
    if (!caja) {
      setNota(`Pon el cabezal donde se ve ${pieza.tipo === 'texto' ? 'el texto' : 'la capa'} y vuelve a probar.`)
      return
    }
    setBuscando(true)
    setNota('')
    try {
      const { caras, muestras } = await buscar(desde, hasta)
      if (!muestras) setNota('Aquí no hay video donde buscar caras.')
      else if (!caras.length) setNota('No vi ninguna cara mientras se ve.')
      else {
        const movida = lugarSinCara(caras, caja)
        if (!movida) setNota('Ya no tapa ninguna cara.')
        else {
          mover.current(movida.dx, movida.dy)
          setNota(movida.despues < 0.01 ? 'Listo: la corrí para que no tape la cara.' : 'La corrí donde menos tapa: no hay un sitio libre del todo.')
        }
      }
    } catch (error) {
      setNota(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      setBuscando(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      <button className="btn small" disabled={buscando} onClick={() => void ubicar()} title="Busca las caras mientras se ve y la corre para no taparlas">
        <Icon name="users" size={14} /> {buscando ? 'Buscando caras…' : 'Que no tape la cara'}
      </button>
      {nota && <span className="tl-dim">{nota}</span>}
    </div>
  )
}
