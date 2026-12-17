import { useEffect, useMemo, useRef, useState } from 'react'
import type { Timeline } from '../../../shared/timeline'
import type { Project } from '../../../shared/types'
import { claveCuadro, firmaProyecto, LARGO_VISTA, tramosVista, zonaVista, type ModoFondo, type TramoVista } from '../../../shared/vistaprevia'
import { mediaUrl } from '../media'

export interface VistaPrevia {
  modo: ModoFondo
  tramos: TramoVista[]
  /** Las claves de los tramos que ya tienen su video. */
  listas: Set<string>
  /** En pausa, el cuadro ya pintado de lo que el monitor no sabe pintar en vivo (el color por zonas), si es el de ahora. */
  cuadro: string | null
}

/** Cuánto se espera sin editar ni reproducir antes de renderizar en segundo plano. */
const ESPERA_MS = 1500
const VACIO: TramoVista[] = []

/**
 * La vista previa renderizada (ver shared/vistaprevia.ts): qué tramos hay, cuáles ya están y, cuando el usuario no
 * reproduce ni edita, le pide al proceso principal que renderice los pesados que faltan (desde el cabezal).
 */
export function useVistaPrevia(proyecto: Project, timeline: Timeline, reproduciendo: boolean, tiempo: number, modo: ModoFondo): VistaPrevia {
  const [calculados, setCalculados] = useState<{ timeline: Timeline; firma: string; tramos: TramoVista[] }>()
  const [listas, setListas] = useState<Set<string>>(() => new Set())
  const tiempoRef = useRef(tiempo)
  tiempoRef.current = tiempo
  const firma = useMemo(() => firmaProyecto(proyecto), [proyecto.source, proyecto.medios])
  // Durante el debounce nunca mostrar un render de la edición anterior.
  const tramos = calculados?.timeline === timeline && calculados.firma === firma ? calculados.tramos : VACIO
  const bloque = reproduciendo ? -1 : Math.floor(tiempo / LARGO_VISTA)
  const zona = useMemo(() => zonaVista(tramos, Math.max(0, bloque) * LARGO_VISTA), [tramos, bloque])

  // Los tramos se calculan un momento después del último cambio (en una timeline larga cuesta).
  useEffect(() => {
    const t = setTimeout(() => setCalculados({ timeline, firma, tramos: tramosVista(timeline, firma) }), 300)
    return () => clearTimeout(t)
  }, [timeline, firma])

  // Un solo pedido por zona de trabajo. Cada aviso de tramo listo sólo actualiza el monitor.
  useEffect(() => {
    if (reproduciendo || !zona.length) return
    let vivo = true
    let reloj: ReturnType<typeof setTimeout> | undefined
    const claves = zona.map(t => t.clave)
    const recibidas = new Set<string>()
    const salir = window.recorte.onVistaLista(e => {
      if (e.id !== proyecto.id || !claves.includes(e.clave)) return
      recibidas.add(e.clave)
      setListas(antes => new Set(antes).add(e.clave))
    })
    void window.recorte.vistaExistentes(proyecto.id, claves).then(hechas => {
      if (!vivo) return
      const listas = new Set([...hechas, ...recibidas])
      setListas(listas)
      const cerca = modo === 'cerca'
      const pendientes = cerca ? zonaVista(tramos, tiempoRef.current, true) : zona
      if (modo !== 'pausa' && pendientes.some(t => !listas.has(t.clave))) {
        reloj = setTimeout(() => void window.recorte.vistaPreparar(proyecto.id, timeline, tiempoRef.current, cerca), ESPERA_MS)
      }
    })
    return () => {
      vivo = false
      salir()
      clearTimeout(reloj)
      void window.recorte.vistaPausar(proyecto.id)
    }
  }, [zona, reproduciendo, proyecto.id, timeline, modo, tramos])

  // En pausa sobre un clip con color por zonas: el cuadro pintado por FFmpeg (el monitor no sabe hacerlo en vivo).
  const fps = proyecto.source.fps > 0 && proyecto.source.fps <= 60 ? proyecto.source.fps : 30
  const clave = reproduciendo ? null : claveCuadro(timeline, tiempo, firma, fps)
  const [cuadro, setCuadro] = useState<{ clave: string; url: string } | null>(null)
  useEffect(() => {
    if (!clave) return
    let vivo = true
    const t = setTimeout(() => {
      void window.recorte.vistaCuadro(proyecto.id, timeline, tiempoRef.current).then((r) => {
        if (vivo && r) setCuadro({ clave: r.clave, url: mediaUrl(proyecto.id, r.archivo) })
      })
    }, 250)
    return () => {
      vivo = false
      clearTimeout(t)
    }
  }, [clave, proyecto.id, timeline])

  return { modo, tramos, listas, cuadro: clave && cuadro?.clave === clave ? cuadro.url : null }
}
