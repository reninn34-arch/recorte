import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import './styles.css'
import { cssLetras, Rotulo, tamLetraRotulo } from './components/Rotulo'
import { textoEn, type LetraTL, type TextoTL } from '../../shared/timeline'

/**
 * La página de los textos del motor (fase 2, entrega 3): pinta los rótulos de un segundo de la timeline con el mismo
 * componente que el monitor (Rotulo), sobre fondo transparente y del tamaño del video. La exportación con el motor la
 * fotografía cuadro a cuadro (src/main/motor/textosMotor.ts): así el MP4 lleva los rótulos tal cual se ven al editar.
 */

export interface DatosTextos {
  ancho: number
  alto: number
  /** El segundo de la timeline. */
  tiempo: number
  /** Los rótulos que se ven en ese segundo, de abajo arriba. */
  textos: TextoTL[]
  letras?: LetraTL[]
  /** La URL de cada archivo de letra propia (por su `archivo`). */
  urlLetras?: Record<string, string>
  /** Un número que se pinta como color en la esquina: dice si la foto ya es de este cuadro. */
  marca?: number
}

declare global {
  interface Window {
    pintarTextos: (d: DatosTextos) => Promise<void>
  }
}

function Cuadro({ d }: { d: DatosTextos }) {
  return (
    <>
      <style>{cssLetras(d.letras, (archivo) => d.urlLetras?.[archivo] ?? archivo)}</style>
      <div
        className="monitor-cuadro"
        style={{ width: d.ancho, height: d.alto, inset: 'auto', left: 0, top: 0, overflow: 'hidden', ['--rotulo' as string]: `${tamLetraRotulo(d.ancho, d.alto).toFixed(1)}px` }}
      >
        {d.textos.map((t0) => {
          const r = textoEn(t0, d.tiempo - t0.inicio)
          const libre = typeof r.x === 'number' && typeof r.y === 'number' ? { x: r.x, y: r.y } : null
          return <Rotulo key={r.id} r={r} tiempo={d.tiempo} animado letras={d.letras} libre={libre} />
        })}
      </div>
      {d.marca !== undefined && (
        <div style={{ position: 'fixed', left: d.ancho - 8, top: d.alto - 8, width: 8, height: 8, zIndex: 2147483647, background: `rgb(${(d.marca % 6) * 51}, ${(Math.floor(d.marca / 6) % 6) * 51}, 255)` }} />
      )}
    </>
  )
}

const raiz = createRoot(document.getElementById('raiz')!)

window.pintarTextos = async (d) => {
  flushSync(() => raiz.render(<Cuadro d={d} />))
  await document.fonts.ready
  // Dos cuadros de la página: que lo pintado ya esté en pantalla al fotografiarla.
  await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
}
