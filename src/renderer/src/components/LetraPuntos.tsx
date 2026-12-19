import { useLayoutEffect, useRef } from 'react'

// Cada píxel del lienzo de muestreo decide si hay un centro. El círculo se
// dibuja completo en SVG, incluso cuando sobresale del contorno tipográfico.
const centros = new Map<string, [number, number][]>()
let contexto: CanvasRenderingContext2D | null = null

function muestrear(letra: string, fuente: string, densidad: number, alto: number) {
  const clave = JSON.stringify([letra, fuente, densidad, alto])
  const anterior = centros.get(clave)
  if (anterior) return anterior
  const ctx = contexto ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!ctx) return []
  ctx.font = fuente
  const medidas = ctx.measureText(letra)
  const x0 = Math.ceil(medidas.actualBoundingBoxLeft) + 1
  const y0 = Math.ceil(medidas.actualBoundingBoxAscent * alto) + 1
  const w = Math.max(1, x0 + Math.ceil(medidas.actualBoundingBoxRight) + 1)
  const h = Math.max(1, y0 + Math.ceil(medidas.actualBoundingBoxDescent * alto) + 1)
  ctx.canvas.width = w
  ctx.canvas.height = h
  ctx.font = fuente
  ctx.setTransform(1, 0, 0, alto, x0, y0)
  ctx.fillText(letra, 0, 0)
  const alfa = ctx.getImageData(0, 0, w, h).data
  // Con trazos gruesos deja abiertos los huecos internos. Una fuente fina
  // necesita menos cobertura para conservar los remates y las tildes.
  let cobertura = 0
  for (let i = 3; i < alfa.length; i += 4) cobertura += alfa[i]
  const umbral = Math.min(156, cobertura / (w * h) * 2)
  const puntos: [number, number][] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alfa[(y * w + x) * 4 + 3] > umbral) puntos.push([x + 0.5 - x0, y + 0.5 - y0])
    }
  }
  if (centros.size >= 256) centros.clear()
  if (document.fonts.check(fuente, letra)) centros.set(clave, puntos)
  return puntos
}

export function LetraPuntos({ letra, densidad, radio, alto = 1 }: {
  letra: string; densidad: number; radio: number; alto?: number
}) {
  const trazo = useRef<SVGPathElement>(null)
  useLayoutEffect(() => {
    const path = trazo.current!
    const dibujar = () => {
      const css = getComputedStyle(path)
      const fuente = `${css.fontStyle} ${css.fontWeight} ${densidad}px ${css.fontFamily}`
      const texto = css.textTransform === 'uppercase' ? letra.toUpperCase() : letra
      const r = +radio.toFixed(3)
      const arco = `a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0z`
      path.setAttribute('d', muestrear(texto, fuente, densidad, alto)
        .map(([x, y]) => `M${(x-r).toFixed(3)} ${y}${arco}`).join(''))
    }
    dibujar()
    if (document.fonts.status === 'loading') {
      document.fonts.addEventListener('loadingdone', dibujar)
      return () => document.fonts.removeEventListener('loadingdone', dibujar)
    }
  })
  return <>
    <span style={{ display: 'inline-block', position: 'relative', width: 0, height: 0, verticalAlign: 'baseline' }}>
      <svg aria-hidden="true" viewBox={`0 ${-densidad} ${densidad} ${densidad}`}
        style={{ position: 'absolute', bottom: 0, left: 0, width: '1em', height: '1em', overflow: 'visible', transform: `scaleY(${1/alto})`, transformOrigin: 'bottom' }}>
        <path ref={trazo} fill="currentColor" />
      </svg>
    </span>
    <span style={{ visibility: 'hidden' }}>{letra}</span>
  </>
}
