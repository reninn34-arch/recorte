import { useEffect, useRef } from 'react'
import { DIBUJO } from './Marca'

/**
 * La entrada a la app al terminar la configuración: una marea lima sube desde abajo y cubre la pantalla, aparece la marca
 * y la marea se retira hacia arriba dejando ver la app. Dura unos tres segundos; un clic o Escape la salta. Con
 * «reducir movimiento» activado en el sistema no se dibuja nada.
 *
 * `onCubierta` avisa cuando la pantalla está tapada del todo (ahí se cambia lo que hay debajo sin que se note) y `onFin`
 * cuando termina.
 */

const DURACION = 3400
const CUBRE = [0, 0.4] // la marea sube (fracción del total)
const SUELTA = [0.62, 1] // y se retira
// De la capa del fondo (oscura) a la de adelante (la lima de la marca).
const CAPAS = ['#1d2600', '#4a6100', '#86ad06', '#c9fa14']

const suave = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const tramo = (t: number, a: number, b: number): number => Math.min(1, Math.max(0, (t - a) / (b - a)))

export function Marea({ onCubierta, onFin }: { onCubierta: () => void; onFin: () => void }) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const cb = useRef({ onCubierta, onFin })
  cb.current = { onCubierta, onFin }

  useEffect(() => {
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (quieto) {
      cb.current.onCubierta()
      cb.current.onFin()
      return
    }
    const c = lienzo.current
    const g = c?.getContext('2d')
    if (!c || !g) {
      cb.current.onCubierta()
      cb.current.onFin()
      return
    }
    const marca = new Path2D(DIBUJO)
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    let W = 0
    let H = 0
    const medir = () => {
      W = window.innerWidth
      H = window.innerHeight
      c.width = Math.round(W * dpr)
      c.height = Math.round(H * dpr)
    }
    medir()
    window.addEventListener('resize', medir)

    let inicio = 0
    let cubierta = false
    let fin = false
    let raf = 0
    const terminar = () => {
      if (fin) return
      fin = true
      cancelAnimationFrame(raf)
      if (!cubierta) cb.current.onCubierta()
      cb.current.onFin()
    }

    /** Un borde ondulado: de izquierda a derecha, con dos ondas que se desplazan. */
    function borde(y: number, amp: number, fase: number, g2: CanvasRenderingContext2D) {
      const paso = 14
      for (let x = 0; x <= W + paso; x += paso) {
        const k = x / W
        const o = Math.sin(k * Math.PI * 2.2 + fase) * amp + Math.sin(k * Math.PI * 5.1 - fase * 1.4) * amp * 0.35
        g2.lineTo(x, y + o)
      }
    }

    function dibujar(ahora: number) {
      if (!inicio) inicio = ahora
      const t = Math.min(1, (ahora - inicio) / DURACION)
      g!.setTransform(dpr, 0, 0, dpr, 0, 0)
      g!.clearRect(0, 0, W, H)
      const amp = Math.min(60, H * 0.07)
      const margen = amp * 1.8

      CAPAS.forEach((color, i) => {
        // Cada capa sale un poco después de la anterior; al retirarse, las de adelante se van primero.
        const sube = suave(tramo(t, CUBRE[0] + i * 0.045, CUBRE[1] + i * 0.03 - (CAPAS.length - 1) * 0.0))
        const baja = suave(tramo(t, SUELTA[0] + (CAPAS.length - 1 - i) * 0.04, SUELTA[1] - i * 0.03))
        const fase = t * 9 + i * 1.1
        const techo = H + margen - sube * (H + margen * 2) // el borde de arriba: sube desde abajo
        const suelo = H + margen - baja * (H + margen * 2) // el borde de abajo: sube y deja ver la app
        if (sube <= 0 || baja >= 1) return
        g!.beginPath()
        g!.moveTo(0, techo)
        borde(techo, amp * (1 - i * 0.12), fase, g!)
        g!.lineTo(W + 14, suelo)
        for (let x = W + 14; x >= -14; x -= 14) {
          const k = x / W
          const o = Math.sin(k * Math.PI * 2.2 + fase + 0.8) * amp * 0.8
          g!.lineTo(x, baja > 0 ? suelo + o : H + margen * 3)
        }
        g!.closePath()
        g!.fillStyle = color
        g!.fill()
      })

      // La marca: aparece cuando todo está cubierto y se va con la marea.
      const entra = suave(tramo(t, 0.3, 0.5))
      const sale = suave(tramo(t, 0.58, 0.72))
      const a = entra * (1 - sale)
      if (a > 0.01) {
        const ancho = Math.min(W * 0.34, 300)
        const esc = ancho / 1474
        g!.save()
        g!.globalAlpha = a
        g!.translate(W / 2 - (1474 * esc) / 2, H / 2 - (1041 * esc) / 2 + (1 - entra) * 18 - sale * 14)
        g!.scale(esc * (0.94 + entra * 0.06), esc * (0.94 + entra * 0.06))
        g!.fillStyle = '#0d0d0f'
        g!.fill(marca)
        g!.restore()
      }

      if (!cubierta && t >= 0.5) {
        cubierta = true
        cb.current.onCubierta()
      }
      if (t >= 1) return terminar()
      raf = requestAnimationFrame(dibujar)
    }
    raf = requestAnimationFrame(dibujar)

    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && terminar()
    window.addEventListener('keydown', tecla)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', medir)
      window.removeEventListener('keydown', tecla)
    }
  }, [])

  return <canvas ref={lienzo} className="marea" aria-hidden="true" onClick={() => cb.current.onFin()} />
}
