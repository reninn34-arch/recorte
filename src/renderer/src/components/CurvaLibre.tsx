import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { avanceClave, CURVAS_CLAVE, normalizarBezier, type Bezier, type CurvaClave } from '../../../shared/timeline'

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
// Todo el recorrido admitido por el proyecto, incluidos anticipación y rebote.
const Y_MIN = -1
const Y_MAX = 2
const px = (x: number) => MARGEN + x * (ANCHO - 2 * MARGEN)
const py = (y: number) => MARGEN + (1 - (y - Y_MIN) / (Y_MAX - Y_MIN)) * (ALTO - 2 * MARGEN)
const deX = (p: number) => (p - MARGEN) / (ANCHO - 2 * MARGEN)
const deY = (p: number) => Y_MIN + (1 - (p - MARGEN) / (ALTO - 2 * MARGEN)) * (Y_MAX - Y_MIN)

type Forma = CurvaClave | Bezier

/** La curva se edita en un borrador y se guarda en un solo paso de deshacer. */
export function CurvaLibre({ nombre, bezier, curva, bloqueado, onCambio }: {
  nombre: string
  bezier?: Bezier
  curva?: CurvaClave
  bloqueado?: boolean
  onCambio: (forma: Forma) => void
}) {
  const [abierto, abrir] = useState(false)
  const etiqueta = bezier ? 'Libre' : CURVAS_CLAVE.find(c => c.id === (curva ?? 'suave'))?.nombre
  return <>
    <button type="button" className="ed-curva-editar" disabled={bloqueado} aria-haspopup="dialog"
      aria-label={`Editar curva de ${nombre}`} title={`${etiqueta} · Editar curva de ${nombre} hasta la clave siguiente`}
      onClick={() => abrir(true)}>
      <svg width="18" height="15" viewBox="0 0 18 15" aria-hidden="true">
        <polyline fill="none" stroke="currentColor" strokeWidth="1.6" points={Array.from({ length: 17 }, (_, i) =>
          `${1 + i},${12 - 9 * avanceClave({ bezier, curva }, i / 16)}`).join(' ')} />
      </svg>
    </button>
    {abierto && createPortal(<EditorMovimiento nombre={nombre} inicial={bezier ?? curva ?? 'suave'}
      cerrar={() => abrir(false)} aplicar={onCambio} />, document.body)}
  </>
}

function EditorMovimiento({ nombre, inicial, cerrar, aplicar }: {
  nombre: string; inicial: Forma; cerrar: () => void; aplicar: (forma: Forma) => void
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [forma, cambiar] = useState<Forma>(inicial)
  const [borrador, setLocal] = useState<Bezier | null>(null)
  const local = borrador ?? (typeof forma === 'string' ? DE_CURVA[forma] : forma)
  const arrastrando = useRef<{ i: 0 | 1; id: number } | null>(null)
  const [x1, y1, x2, y2] = local
  useLayoutEffect(() => {
    const d = dialogo.current!
    d.showModal()
    return () => d.close()
  }, [])
  function cancelarGesto() {
    arrastrando.current = null
    setLocal(null)
  }

  function mover(e: React.PointerEvent<SVGSVGElement>) {
    const gesto = arrastrando.current
    if (!gesto || gesto.id !== e.pointerId) return
    const r = e.currentTarget.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, deX(((e.clientX - r.left) / r.width) * ANCHO)))
    const y = Math.min(2, Math.max(-1, deY(((e.clientY - r.top) / r.height) * ALTO)))
    setLocal(normalizarBezier(gesto.i === 0 ? [x, y, x2, y2] : [x1, y1, x, y]) ?? null)
  }
  function soltar(e: React.PointerEvent<SVGSVGElement>) {
    if (arrastrando.current?.id !== e.pointerId) return
    if (borrador) cambiar(borrador)
    cancelarGesto()
  }

  const curvaActual = !borrador && typeof forma === 'string' ? { curva: forma } : { bezier: local }
  const puntos = Array.from({ length: 81 }, (_, i) => `${px(i / 80).toFixed(1)},${py(avanceClave(curvaActual, i / 80)).toFixed(1)}`).join(' ')
  const tirador = (i: 0 | 1, cx: number, cy: number) => (
    <circle
      key={i}
      cx={px(cx)}
      cy={Math.min(ALTO - 2, Math.max(2, py(cy)))}
      r={6}
      className="ed-curvas-punto"
      fill="var(--accent, #7aa2ff)"
      onPointerDown={(e) => {
        if (e.button !== 0 || arrastrando.current) return
        e.preventDefault()
        e.currentTarget.ownerSVGElement!.setPointerCapture(e.pointerId)
        arrastrando.current = { i, id: e.pointerId }
      }}
    />
  )
  return (
    <dialog className="ed-curva-libre" ref={dialogo} aria-label={`Curva de ${nombre}`}
      onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}
      onCancel={e => { e.preventDefault(); if (arrastrando.current) cancelarGesto(); else cerrar() }}>
      <h2>Curva de {nombre.toLowerCase()}</h2>
      <p>Desde esta clave hasta la siguiente</p>
      <select aria-label="Perfil de movimiento" value={typeof forma === 'string' ? forma : Object.keys(PERFILES).find(k => PERFILES[k].every((v, i) => v === local[i])) ?? ''}
        onChange={e => {
          const id = e.target.value
          cambiar(PERFILES[id] ?? (id ? id as CurvaClave : local))
        }}>
        {CURVAS_CLAVE.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        <option value="">Curva personalizada</option>
        {Object.keys(PERFILES).map(k => <option key={k}>{k}</option>)}
      </select>
      <svg
        width={ANCHO}
        height={ALTO}
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="ed-curvas-lienzo"
        style={{ cursor: 'default' }}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={cancelarGesto}
        onLostPointerCapture={cancelarGesto}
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
                if (b && b[i] !== v) cambiar(b)
              }} />
          </label>
        ))}
      </div>
      <div className="ed-curvas-pie">
        <button type="button" className="btn ghost" onClick={cerrar}>Cancelar</button>
        <button type="button" className="btn primary" onClick={() => {
          if (JSON.stringify(forma) !== JSON.stringify(inicial)) aplicar(forma)
          cerrar()
        }}>Aplicar</button>
      </div>
    </dialog>
  )
}
