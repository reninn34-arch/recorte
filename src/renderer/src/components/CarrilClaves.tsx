import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { valorClave, MISMA_CLAVE, type ClaveTL } from '../../../shared/timeline'

/**
 * La mini línea de tiempo de un ajuste animado, debajo de su fila (como en «Controles de efectos»):
 * sus fotogramas clave como rombos, la curva de cómo cambia el valor y el cabezal.
 * Un clic lleva el cabezal ahí; un rombo se arrastra para moverlo en el tiempo; doble clic lo quita.
 */
export function CarrilClaves({
  cuadro,
  claves,
  desde,
  hasta,
  cabezal,
  nombre,
  bloqueado = false,
  onIr,
  onMover,
  onQuitar,
  onEmpezar
}: {
  cuadro: number
  claves: ClaveTL[]
  /** El tramo que se ve, en las mismas unidades que las claves. */
  desde: number
  hasta: number
  cabezal: number
  nombre: string
  /** La pieza o su pista están bloqueadas: se puede ir a una clave, pero no moverla ni quitarla. */
  bloqueado?: boolean
  onIr: (f: number) => void
  onMover: (de: number, a: number) => void
  onQuitar: (f: number) => void
  /** Abre un paso de deshacer antes de mover. */
  onEmpezar?: () => void
}) {
  const caja = useRef<HTMLDivElement>(null)
  const enfocar = useRef<number | null>(null)
  const gesto = useRef<{ f: number; actual: number; x: number; movido: boolean; id: number } | null>(null)
  const [moviendo, setMoviendo] = useState<number | null>(null)
  const [aviso, setAviso] = useState('')
  const largo = Math.max(1e-6, hasta - desde)
  function mover(de: number, a: number) {
    if (bloqueado) return
    const destino = Math.max(desde, Math.min(hasta, a))
    if (Math.abs(destino - de) < 1e-6) return
    // El modelo fusiona claves muy próximas. Un gesto manual no debe sustituir otra por accidente.
    if (claves.some(k => k.f !== de && Math.abs(k.f - Math.round(destino * 1000) / 1000) < MISMA_CLAVE)) {
      setAviso('Hay otra clave demasiado cerca. Elige otro instante.')
      return
    }
    setAviso('')
    onEmpezar?.()
    onMover(de, destino)
    onIr(destino)
    enfocar.current = Math.round(destino * 1000)
  }
  // El rombo movido es otro botón: recibe el foco en el mismo dibujo, para que la tecla siguiente no se vaya a los atajos.
  useLayoutEffect(() => {
    if (enfocar.current === null) return
    const rombo = caja.current?.querySelector<HTMLButtonElement>(`[data-ms="${enfocar.current}"]`)
    if (!rombo) return
    enfocar.current = null
    rombo.focus({ preventScroll: true })
  })
  const pct = (f: number) => `${(Math.min(1, Math.max(0, (f - desde) / largo)) * 100).toFixed(3)}%`
  // Al cuadro del proyecto, como el resto de la edición.
  const aF = (clientX: number) => {
    const r = caja.current!.getBoundingClientRect()
    const f = desde + Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width))) * largo
    return Math.max(desde, Math.min(hasta, Math.round(f / cuadro) * cuadro))
  }

  // La forma del valor a lo largo del tramo, entre el mínimo y el máximo de sus claves.
  const puntos = useMemo(() => {
    // Previsualizar el movimiento sin modificar las claves hasta soltar.
    const lista = moviendo === null ? claves : claves.map(k =>
      k.f === gesto.current?.f ? { ...k, f: moviendo } : k).sort((a, b) => a.f - b.f)
    const tiempos = Array.from({ length: 81 }, (_, i) => desde + largo * i / 80)
    for (const k of lista) if (k.f >= desde && k.f <= hasta) tiempos.push(k.f)
    tiempos.sort((a, b) => a - b)
    const valores = tiempos.map(t => valorClave(lista, t))
    const min = Math.min(...valores)
    const rango = Math.max(...valores) - min
    return valores.map((v, i) => {
      const x = ((tiempos[i] - desde) / largo) * 100
      const y = rango < 1e-9 ? 50 : 85 - (v - min) * 70 / rango
      return `${x.toFixed(2)},${y.toFixed(2)}`
    }).join(' ')
  }, [claves, desde, hasta, largo, moviendo])

  function cancelar() {
    gesto.current = null
    setMoviendo(null)
    setAviso('')
  }

  return (
    <div
      ref={caja}
      className="aj-carril"
      role="group"
      aria-label={`Fotogramas clave de ${nombre}`}
      title={bloqueado ? 'Clic: lleva el cabezal ahí (bloqueado: sus claves no se tocan)' : 'Clic: lleva el cabezal ahí · arrastra un rombo para moverlo · doble clic en un rombo lo quita'}
      onPointerDown={(e) => {
        if (e.button !== 0 || (e.target as HTMLElement).closest('.aj-carril-clave')) return
        onIr(aF(e.clientX))
      }}
    >
      <svg className="aj-carril-curva" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={puntos} />
      </svg>
      <span className="aj-carril-cabezal" style={{ left: pct(cabezal) }} />
      {(aviso || moviendo !== null) && (
        <span className="aj-clave-aviso" role="status">{moviendo !== null ? `${moviendo.toFixed(3)} s` : aviso}</span>
      )}
      {claves.map((k) => {
        const f = moviendo !== null && gesto.current?.f === k.f ? moviendo : k.f
        const aqui = Math.abs(k.f - cabezal) < MISMA_CLAVE
        return (
          <button
            key={k.f}
            data-ms={Math.round(k.f * 1000)}
            type="button"
            className={`aj-carril-clave ${aqui ? 'is-aqui' : ''}`}
            style={{ left: pct(f) }}
            aria-label={`Clave de ${nombre} en ${k.f.toFixed(3)} s`}
            title={bloqueado ? 'Bloqueada: Enter para ir' : 'Enter para ir · ← y → mueven un cuadro · Mayús mueve diez · Supr quita esta clave'}
            onBlur={cancelar}
            onClick={e => { if (!e.detail) onIr(k.f) }}
            onKeyDown={e => {
              if (gesto.current && e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                cancelar()
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                e.stopPropagation()
                const paso = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1)
                mover(k.f, (Math.round(k.f / cuadro) + paso) * cuadro)
              } else if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault()
                e.stopPropagation()
                if (!e.repeat && !bloqueado) {
                  setAviso('')
                  onQuitar(k.f)
                }
              }
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.preventDefault()
              e.stopPropagation()
              e.currentTarget.focus({ preventScroll: true })
              setAviso('')
              e.currentTarget.setPointerCapture(e.pointerId)
              gesto.current = { f: k.f, actual: k.f, x: e.clientX, movido: false, id: e.pointerId }
            }}
            onPointerMove={(e) => {
              const g = gesto.current
              if (!g || g.id !== e.pointerId || bloqueado) return
              if (!g.movido && Math.abs(e.clientX - g.x) < 3) return
              g.movido = true
              g.actual = aF(e.clientX)
              setMoviendo(g.actual)
            }}
            onPointerUp={(e) => {
              const g = gesto.current
              if (!g || g.id !== e.pointerId) return
              gesto.current = null
              setMoviendo(null)
              if (!g.movido) onIr(g.f)
              else mover(g.f, aF(e.clientX))
            }}
            onPointerCancel={cancelar}
            onLostPointerCapture={() => { if (gesto.current) cancelar() }}
            onDoubleClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              if (!bloqueado) onQuitar(k.f)
            }}
          />
        )
      })}
    </div>
  )
}
