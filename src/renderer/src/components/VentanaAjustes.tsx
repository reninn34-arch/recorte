import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from '../Icons'

/**
 * Ajustes como ventana flotante: el resto de la app se oscurece y se desenfoca detrás.
 * Se cierra con la X, con Esc o con un clic fuera. El foco queda dentro mientras está abierta.
 */
export function VentanaAjustes({ onCerrar, children }: { onCerrar: () => void; children: ReactNode }) {
  const ventana = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    ventana.current?.focus()
    const tecla = (e: KeyboardEvent) => {
      // El foco no sale de la ventana: Tab y Mayús+Tab dan la vuelta dentro de ella.
      if (e.key === 'Tab' && ventana.current) {
        const dentro = [
          ...ventana.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')
        ].filter((el) => el.offsetParent !== null)
        const activo = document.activeElement
        if (!dentro.length) {
          e.preventDefault()
          ventana.current.focus()
        } else if (!ventana.current.contains(activo)) {
          e.preventDefault()
          dentro[0].focus()
        } else if (e.shiftKey && (activo === dentro[0] || activo === ventana.current)) {
          e.preventDefault()
          dentro[dentro.length - 1].focus()
        } else if (!e.shiftKey && activo === dentro[dentro.length - 1]) {
          e.preventDefault()
          dentro[0].focus()
        }
        return
      }
      if (e.key === 'Escape') {
        // Si el foco está en un campo de texto, Esc primero lo suelta; el segundo cierra.
        const t = e.target as HTMLElement | null
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) {
          t.blur()
          return
        }
        onCerrar()
      }
    }
    window.addEventListener('keydown', tecla)
    return () => {
      window.removeEventListener('keydown', tecla)
      antes?.focus?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="vaj-fondo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className="vaj-ventana" role="dialog" aria-modal="true" aria-label="Ajustes" ref={ventana} tabIndex={-1}>
        <button className="vaj-cerrar" onClick={onCerrar} aria-label="Cerrar ajustes" title="Cerrar (Esc)">
          <Icon name="x" size={15} />
        </button>
        {children}
      </div>
    </div>
  )
}
