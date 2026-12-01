import { useEffect, useRef } from 'react'
import { escenaEn, type Escena } from '../../../shared/motor/escena'
import { Pintor, type LutPintor } from '../../../shared/motor/pintor'
import { leerCube } from '../../../shared/lut'
import type { Timeline } from '../../../shared/timeline'

/**
 * El monitor con el motor (fase 2, entrega 4): el clip bajo el cabezal pintado con el mismo pintor que el MP4
 * (src/shared/motor), cada cuadro, encima del video o la foto (que quedan ocultos, pero siguen sonando y corriendo).
 * Así lo que se ve al editar es lo que sale.
 *
 * El monitor solo lo pone cuando el motor sabe pintar ese momento igual que el MP4 (ver `escenaMotorMonitor`); si no,
 * se ve como siempre. Las transiciones también: el clip que entra, del video, y el que sale, de su último cuadro ya hecho.
 */

/**
 * La escena de este momento si el monitor puede pintarla con el motor (todo lo suyo soportado), o null. En una
 * transición hacen falta los dos clips: el que sale, quieto en su último cuadro, va del cuadro ya hecho por el proceso
 * principal (`conPrevio`); sin él, se ve como siempre.
 */
export function escenaMotorMonitor(
  vista: Timeline,
  tiempo: number,
  o: { ancho: number; alto: number; medidas: Record<string, { w: number; h: number }>; fps: number; conPrevio?: boolean }
): Escena | null {
  if (o.ancho < 2 || o.alto < 2) return null
  const { conPrevio, ...resto } = o
  const escena = escenaEn(vista, tiempo, { ...resto, formato: 'original' })
  if (escena.faltan.length) return null
  if (escena.transicion ? escena.pinturas.length !== 2 || !conPrevio : escena.pinturas.length !== 1) return null
  return escena
}

/** Las imágenes de los cuadros hechos (el último de un clip que sale con transición), cargadas una vez por dirección. */
const cuadrosHechos = new Map<string, HTMLImageElement>()
function cuadroHecho(url: string): HTMLImageElement | null {
  let img = cuadrosHechos.get(url)
  if (!img) {
    img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = url
    cuadrosHechos.set(url, img)
    // Pocas a la vez: se piden al pasar por cada transición.
    if (cuadrosHechos.size > 12) cuadrosHechos.delete(cuadrosHechos.keys().next().value!)
  }
  return img.complete && img.naturalWidth ? img : null
}

/** Los LUT de los clips, leídos una vez por archivo (null mientras llegan; un LUT que no se lee, sin él). */
const luts = new Map<string, LutPintor | null | 'falla'>()
function lutDe(url: string): LutPintor | null | 'falla' {
  if (luts.has(url)) return luts.get(url)!
  luts.set(url, null)
  fetch(url)
    .then(async (r) => luts.set(url, leerCube(await r.text())))
    .catch(() => luts.set(url, 'falla'))
  return null
}

export function LienzoMotor({
  vista,
  tiempo,
  medidas,
  fps,
  fuente,
  urlDe,
  previo,
  onFallo
}: {
  vista: Timeline
  /** El segundo de la timeline que se ve. */
  tiempo: number
  medidas: Record<string, { w: number; h: number }>
  fps: number
  /** El video o la foto que se ve ahora (de la fuente del clip bajo el cabezal). */
  fuente: () => HTMLVideoElement | HTMLImageElement | null
  /** La dirección de un archivo del proyecto (los LUT). */
  urlDe: (archivo: string) => string
  /** En una transición, la dirección del último cuadro ya hecho del clip que sale (null si aún no está). */
  previo: string | null
  /** Sin WebGL2 que sirva: el monitor vuelve a verse como siempre. */
  onFallo: (motivo: string) => void
}) {
  const lienzo = useRef<HTMLCanvasElement | null>(null)
  const datos = useRef({ vista, tiempo, medidas, fps, fuente, urlDe, previo, onFallo })
  datos.current = { vista, tiempo, medidas, fps, fuente, urlDe, previo, onFallo }

  useEffect(() => {
    const c = lienzo.current
    if (!c) return
    let pintor: Pintor
    try {
      pintor = new Pintor(c)
    } catch (e) {
      datos.current.onFallo(e instanceof Error ? e.message : String(e))
      return
    }
    let vivo = true
    let cuadro = 0
    const dibujar = () => {
      if (!vivo) return
      cuadro = requestAnimationFrame(dibujar)
      const d = datos.current
      const el = d.fuente()
      if (!el) return
      const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth
      if (!w || (el instanceof HTMLVideoElement && el.readyState < 2) || (el instanceof HTMLImageElement && !el.complete)) return
      // El lienzo mide lo que mide en pantalla (en píxeles reales): el motor pinta el cuadro entero a ese tamaño.
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const ancho = Math.round(c.clientWidth * dpr)
      const alto = Math.round(c.clientHeight * dpr)
      const escena = escenaMotorMonitor(d.vista, d.tiempo, { ancho, alto, medidas: d.medidas, fps: d.fps, conPrevio: Boolean(d.previo) })
      if (!escena) return
      // En una transición, se espera a tener el cuadro del que sale.
      const hecho = escena.transicion && d.previo ? cuadroHecho(d.previo) : null
      if (escena.transicion && !hecho) return
      // Con un LUT que aún no llegó, se espera (sin él, el cuadro saldría con otro color un momento).
      const archivos = escena.pinturas.flatMap((p) => (p.color.lut ? [p.color.lut.archivo] : []))
      if (archivos.some((a) => lutDe(d.urlDe(a)) === null)) return
      try {
        // La imagen es la que se ve ahora: el reproductor ya tiene el video en el segundo de la fuente que toca.
        pintor.pintar(
          escena,
          () => el,
          (a) => {
            const l = lutDe(d.urlDe(a))
            return l && l !== 'falla' ? l : null
          },
          hecho ? () => hecho : null
        )
      } catch (e) {
        vivo = false
        d.onFallo(e instanceof Error ? e.message : String(e))
      }
    }
    cuadro = requestAnimationFrame(dibujar)
    return () => {
      vivo = false
      cancelAnimationFrame(cuadro)
      pintor.gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [])

  return <canvas ref={lienzo} className="monitor-imagen monitor-motor" aria-hidden="true" />
}
