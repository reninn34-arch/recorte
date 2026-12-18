import { useState } from 'react'
import { avanceBezier, normalizarBezier, type Bezier, type CurvaClave } from '../../../shared/timeline'

const PERFILES: Record<string, Bezier> = {
  'Deslizamiento': [0.22, 1, 0.36, 1],
  'Impulso': [0.76, 0, 0.24, 1],
  'Anticipación': [0.36, -0.35, 0.64, 1],
  'Rebote leve': [0.23, 1.28, 0.45, 1],
  'Ida y vuelta': [0.68, -0.42, 0.32, 1.42]
}

/** Los puntos de control de las curvas de siempre, para empezar a editar desde una de ellas. */
const DE_CURVA: Record<CurvaClave, Bezier> = {
  suave: [0.4, 0, 0.6, 1],
  lineal: [0, 0, 1, 1],
  acelera: [0.5, 0, 0.9, 0.5],
  frena: [0.1, 0.5, 0.5, 1],
  rebote: [0.34, 1.56, 0.64, 1]
}

const ANCHO = 132
const ALTO = 132
const MARGEN = 12
/** y se ve de -0,5 a 1,5 (la curva puede pasarse); fuera de eso se queda en el borde. */
const Y_MIN = -0.5
const Y_MAX = 1.5
const px = (x: number) => MARGEN + x * (ANCHO - 2 * MARGEN)
const py = (y: number) => MARGEN + (1 - (y - Y_MIN) / (Y_MAX - Y_MIN)) * (ALTO - 2 * MARGEN)
const deX = (p: number) => (p - MARGEN) / (ANCHO - 2 * MARGEN)
const deY = (p: number) => Y_MIN + (1 - (p - MARGEN) / (ALTO - 2 * MARGEN)) * (Y_MAX - Y_MIN)

/**
 * El editor de una curva libre (cubic-bezier, como en CSS o After Effects): dos tiradores que se arrastran. La curva sale
 * igual en el monitor y en el MP4. Al soltar un tirador se guarda; «Quitar» vuelve a una curva de la lista.
 */
export function CurvaLibre({ bezier, curva, onCambio }: { bezier?: Bezier; curva?: CurvaClave; onCambio: (b: Bezier | null) => void }) {
  const [borrador, setLocal] = useState<Bezier | null>(null)
  const local = borrador ?? bezier ?? DE_CURVA[curva ?? 'suave']
  const [arrastrando, setArrastrando] = useState<0 | 1 | null>(null)
  const [x1, y1, x2, y2] = local

  function mover(e: React.PointerEvent<SVGSVGElement>) {
    if (arrastrando === null) return
    const r = e.currentTarget.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, deX(((e.clientX - r.left) / r.width) * ANCHO)))
    const y = Math.min(2, Math.max(-1, deY(((e.clientY - r.top) / r.height) * ALTO)))
    const redondo = (v: number) => Math.round(v * 100) / 100
    setLocal(arrastrando === 0 ? [redondo(x), redondo(y), x2, y2] : [x1, y1, redondo(x), redondo(y)])
  }
  function soltar() {
    if (arrastrando === null) return
    setArrastrando(null)
    onCambio(local)
    setLocal(null)
  }

  const puntos = Array.from({ length: 41 }, (_, i) => `${px(i / 40).toFixed(1)},${py(avanceBezier(local, i / 40)).toFixed(1)}`).join(' ')
  const tirador = (i: 0 | 1, cx: number, cy: number) => (
    <circle
      key={i}
      cx={px(cx)}
      cy={Math.min(ALTO - 2, Math.max(2, py(cy)))}
      r={6}
      className="ed-curvas-punto"
      fill="var(--accent, #7aa2ff)"
      onPointerDown={(e) => {
        e.stopPropagation()
        ;(e.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(e.pointerId)
        setArrastrando(i)
      }}
    />
  )
  return (
    <div className="ed-curva-libre" onClick={(e) => e.stopPropagation()}>
      <select aria-label="Perfil de movimiento" value={Object.keys(PERFILES).find(k => PERFILES[k].every((v, i) => v === local[i])) ?? ''}
        onChange={e => { const b = PERFILES[e.target.value]; if (b) onCambio([...b]) }}>
        <option value="" disabled>Curva personalizada</option>
        {Object.keys(PERFILES).map(k => <option key={k}>{k}</option>)}
      </select>
      <svg
        width={ANCHO}
        height={ALTO}
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="ed-curvas-lienzo"
        style={{ width: ANCHO, height: ALTO, cursor: 'default' }}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={() => { setLocal(null); setArrastrando(null) }}
        role="img"
        aria-label="Curva libre: dos tiradores"
      >
        {/* La línea recta (sin suavizado) y los márgenes de 0 y 1. */}
        <line x1={px(0)} y1={py(0)} x2={px(1)} y2={py(1)} className="ed-curvas-diagonal" />
        <line x1={px(0)} y1={py(1)} x2={px(1)} y2={py(1)} className="ed-curvas-diagonal" />
        <line x1={px(0)} y1={py(0)} x2={px(1)} y2={py(0)} className="ed-curvas-diagonal" />
        <line x1={px(0)} y1={py(0)} x2={px(x1)} y2={py(y1)} stroke="#ffffff55" />
        <line x1={px(1)} y1={py(1)} x2={px(x2)} y2={py(y2)} stroke="#ffffff55" />
        <polyline points={puntos} fill="none" stroke="var(--accent, #7aa2ff)" strokeWidth={2} />
        {tirador(0, x1, y1)}
        {tirador(1, x2, y2)}
      </svg>
      <div className="ed-bezier-valores">
        {local.map((v, i) => (
          <label key={i}>{['X1', 'Y1', 'X2', 'Y2'][i]}
            <input key={v} type="number" step="0.001" min={i % 2 ? -1 : 0} max={i % 2 ? 2 : 1} defaultValue={v}
              onKeyDown={e => {
                e.stopPropagation()
                if (e.key === 'Escape') e.currentTarget.value = String(v)
                if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.currentTarget.blur() }
              }}
              onBlur={e => {
                const b = normalizarBezier(local.map((x, n) => n === i ? e.currentTarget.valueAsNumber : x))
                e.currentTarget.value = String(b?.[i] ?? v)
                if (b && b[i] !== v) onCambio(b)
              }} />
          </label>
        ))}
      </div>
      <div className="ed-curvas-pie">
        <button className="chip" onClick={() => onCambio(null)} title="Vuelve a una de las curvas de la lista">
          Quitar
        </button>
      </div>
    </div>
  )
}
