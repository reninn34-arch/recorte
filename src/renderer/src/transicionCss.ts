import type { CSSProperties } from 'react'
import { faseMosaico, nubeAlfa, tonoMosaico, type CapaTransicion, type VistaTransicion } from '../../shared/transiciones'

const fondos = new Map<string, string>()
export function fondoTransicion(v: VistaTransicion) {
  const m = v.entra.mosaico
  if (!m || typeof document === 'undefined') return v.fondo
  const id = m.columnas + 'x' + m.filas
  const anterior = fondos.get(id)
  if (anterior) return anterior
  const canvas = document.createElement('canvas')
  canvas.width = m.columnas * 8
  canvas.height = m.filas * 8
  const ctx = canvas.getContext('2d')
  if (!ctx) return v.fondo
  for (let y = 0; y < m.filas; y++) for (let x = 0; x < m.columnas; x++) {
    ctx.fillStyle = tonoMosaico(x, y)
    ctx.fillRect(x * 8, y * 8, 8, 8)
  }
  const fondo = `url(${canvas.toDataURL()}) center / 100% 100% no-repeat`
  fondos.set(id, fondo)
  return fondo
}

function mascaraMosaico({ columnas, filas, q, entrada }: NonNullable<CapaTransicion['mosaico']>) {
  if (typeof document === 'undefined') return undefined
  const canvas = document.createElement('canvas')
  canvas.width = columnas * 8
  canvas.height = filas * 8
  const ctx = canvas.getContext('2d')
  if (!ctx) return undefined
  for (let y = 0; y < filas; y++) for (let x = 0; x < columnas; x++) {
    const f = faseMosaico(x, y, columnas, filas, q)
    if (entrada ? f >= 0.11 : f < -0.11) ctx.fillRect(x * 8, y * 8, 8, 8)
  }
  return `url(${canvas.toDataURL()})`
}

/**
 * La máscara de la nube en un momento q: la textura de nubeAlfa pintada en un lienzo chico (se estira suave, como las
 * nubes) y guardada por pasos de 1/60, así reproducir no vuelve a pintarla en cada cuadro.
 */
const mascarasNube = new Map<number, string>()
function mascaraNube(q: number): string | undefined {
  const paso = Math.round(Math.min(1, Math.max(0, q)) * 60)
  const hecha = mascarasNube.get(paso)
  if (hecha) return hecha
  if (typeof document === 'undefined') return undefined
  const [w, h] = [160, 160]
  const lienzo = document.createElement('canvas')
  lienzo.width = w
  lienzo.height = h
  const ctx = lienzo.getContext('2d')
  if (!ctx) return undefined
  const img = ctx.createImageData(w, h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 0
      img.data[i + 3] = Math.round(255 * nubeAlfa((x + 0.5) / w, (y + 0.5) / h, paso / 60))
    }
  ctx.putImageData(img, 0, 0)
  const url = `url(${lienzo.toDataURL('image/png')})`
  mascarasNube.set(paso, url)
  return url
}

/** El estilo de una de las dos capas de una transición (la que entra o la que sale), con su orden encima o debajo. */
export function estiloCapaTransicion(c: CapaTransicion, idFiltro: string, ancho: number, z: number): CSSProperties {
  const mover = c.x || c.y || c.desenfoqueX
  const escalar = c.escalaX !== 1 || c.escalaY !== 1
  const mascara = c.mosaico ? mascaraMosaico(c.mosaico) : c.nube !== undefined ? mascaraNube(c.nube) : c.mascara
  const girar = c.giro !== undefined && Math.abs(c.giro) > 0.001
  const filtros = `${c.gris > 0.001 ? `grayscale(${c.gris.toFixed(4)}) ` : ''}${c.desenfoqueX > 0 && ancho > 0 ? `url(#${idFiltro}) ` : ''}${c.borroso && c.borroso > 0.0005 && ancho > 0 ? `blur(${(c.borroso * ancho).toFixed(2)}px)` : ''}`.trim()
  return {
    zIndex: z,
    // Oculta con opacidad (no con visibility: el video de dentro se marca visible y se vería igual).
    opacity: !c.visible ? 0 : c.opacidad < 1 ? Math.max(0, c.opacidad) : undefined,
    transform:
      mover || escalar || girar
        ? `${mover ? `translate(${((c.x - c.desenfoqueX / 2) * 100).toFixed(3)}%, ${(c.y * 100).toFixed(3)}%) ` : ''}${girar ? `rotate(${c.giro!.toFixed(3)}deg) ` : ''}${escalar ? `scale(${c.escalaX.toFixed(4)}, ${c.escalaY.toFixed(4)})` : ''}`.trim()
        : undefined,
    transformOrigin: c.origen ? `${(c.origen[0] * 100).toFixed(4)}% ${(c.origen[1] * 100).toFixed(4)}%` : undefined,
    clipPath: c.recorte,
    maskImage: mascara,
    WebkitMaskImage: mascara,
    maskSize: mascara ? '100% 100%' : undefined,
    WebkitMaskSize: mascara ? '100% 100%' : undefined,
    filter: filtros || undefined
  }
}
