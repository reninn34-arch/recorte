import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cambiarPista, MAX_VOLUMEN_PISTA, PISTAS, type PistaId, type Timeline } from '../../../shared/timeline'
import type { Historial } from '../hooks/timeline'
import { Icon } from '../Icons'
import { analizadoresLufs, grafoDe } from '../audio'

/**
 * El mezclador de audio (como el de pistas de Premiere): un fader por pista de audio, con su medidor de nivel, y el
 * medidor general. Los medidores escuchan lo que suena en el monitor: cada `<audio>`/`<video>` marcado con
 * `data-pista-audio`, ya con su volumen.
 */

export type Niveles = Partial<Record<PistaId | 'general', number>>
const PISTAS_AUDIO = PISTAS.filter((p) => p.audio)
/** De −60 dB (abajo) a +6 dB (arriba): lo que enseña cada medidor. */
const DB_MIN = -60
const DB_MAX = 6

/** dB de un nivel lineal (0 → −∞, que se enseña como el fondo del medidor). */
export function aDb(nivel: number): number {
  return nivel > 1e-5 ? 20 * Math.log10(nivel) : -Infinity
}
/** dB de un fader (1 = 0 dB). */
export function textoDb(v: number): string {
  if (v <= 0.001) return '−∞'
  const db = 20 * Math.log10(v)
  return `${db > 0.05 ? '+' : db < -0.05 ? '−' : ''}${Math.abs(db).toFixed(1)}`
}

const buffer = new Float32Array(1024)

/**
 * El analizador de un elemento: su sonido pasa por el contexto de audio (y sigue a la salida, así que se oye igual) y
 * por un analizador que lo mide después de su volumen y de su cadena (ver audio.ts).
 */
function analizadorDe(el: HTMLMediaElement): AnalyserNode | null {
  return grafoDe(el)?.analizador ?? null
}

/** Los niveles (lineales, de pico) de cada pista y el general, mientras `activo`. */
export function useNiveles(activo: boolean): Niveles {
  const [niveles, setNiveles] = useState<Niveles>({})
  const caida = useRef<Niveles>({})
  useEffect(() => {
    if (!activo) {
      caida.current = {}
      setNiveles({})
      return
    }
    let vivo = true
    let id = 0
    const medir = () => {
      if (!vivo) return
      const ahora: Niveles = {}
      for (const el of document.querySelectorAll<HTMLMediaElement>('[data-pista-audio]')) {
        const pista = el.dataset.pistaAudio as PistaId
        if (el.paused || el.muted) continue
        const f = analizadorDe(el)
        if (!f) continue
        f.getFloatTimeDomainData(buffer)
        let pico = 0
        for (let i = 0; i < buffer.length; i++) pico = Math.max(pico, Math.abs(buffer[i]))
        const nivel = el.muted ? 0 : pico
        ahora[pista] = Math.max(ahora[pista] ?? 0, nivel)
      }
      ahora.general = Math.min(4, Object.values(ahora).reduce((s, v) => s + (v ?? 0), 0))
      // Sube al momento y baja despacio (como un medidor de verdad).
      const suave: Niveles = {}
      for (const k of ['general', ...PISTAS_AUDIO.map((p) => p.id)] as const) {
        suave[k] = Math.max(ahora[k] ?? 0, (caida.current[k] ?? 0) * 0.86)
      }
      caida.current = suave
      setNiveles(suave)
      id = window.setTimeout(medir, 50)
    }
    medir()
    return () => {
      vivo = false
      clearTimeout(id)
    }
  }, [activo])
  return niveles
}

/**
 * La sonoridad de lo que suena, en LUFS (EBU R128): momentánea (los últimos 400 ms), corta (3 s) e integrada (desde
 * que empezó a sonar, con las puertas de la norma: lo de menos de −70 LUFS y lo de 10 LU por debajo de la media no cuenta).
 * Las redes la dejan en −14; la tele, en −23.
 */
export interface Sonoridad {
  momentanea: number
  corta: number
  integrada: number
}
const SIN_SONORIDAD: Sonoridad = { momentanea: -Infinity, corta: -Infinity, integrada: -Infinity }
const lufsDe = (potencia: number) => (potencia > 1e-10 ? -0.691 + 10 * Math.log10(potencia) : -Infinity)

export function useSonoridad(activo: boolean): [Sonoridad, () => void] {
  const [sonoridad, setSonoridad] = useState<Sonoridad>(SIN_SONORIDAD)
  // Bloques de unos 50 ms (potencia y cuándo) y los de 400 ms para la integrada (cada 100 ms, como pide la norma).
  const bloques = useRef<{ t: number; p: number }[]>([])
  const integrada = useRef<number[]>([])
  const ultimoPaso = useRef(0)
  const reiniciar = () => {
    bloques.current = []
    integrada.current = []
    setSonoridad(SIN_SONORIDAD)
  }
  useEffect(() => {
    if (!activo) return
    const datos = new Float32Array(2048)
    let id = 0
    let vivo = true
    const potenciaDe = (a: AnalyserNode) => {
      const n = Math.min(datos.length, a.fftSize)
      a.getFloatTimeDomainData(datos)
      let suma = 0
      for (let i = 0; i < n; i++) suma += datos[i] * datos[i]
      return suma / n
    }
    const media = (desde: number) => {
      const xs = bloques.current.filter((b) => b.t >= desde)
      return xs.length ? xs.reduce((s, b) => s + b.p, 0) / xs.length : 0
    }
    const medir = () => {
      if (!vivo) return
      const bus = analizadoresLufs()
      const ahora = performance.now()
      if (bus) {
        bloques.current.push({ t: ahora, p: potenciaDe(bus.izq) + potenciaDe(bus.der) })
        bloques.current = bloques.current.filter((b) => b.t > ahora - 3000)
        if (ahora - ultimoPaso.current >= 100) {
          ultimoPaso.current = ahora
          const m = media(ahora - 400)
          if (lufsDe(m) > -70) integrada.current.push(m)
        }
        const puerta = integrada.current.length ? lufsDe(integrada.current.reduce((s, x) => s + x, 0) / integrada.current.length) - 10 : -Infinity
        const pasan = integrada.current.filter((x) => lufsDe(x) > puerta)
        setSonoridad({
          momentanea: lufsDe(media(ahora - 400)),
          corta: lufsDe(media(ahora - 3000)),
          integrada: pasan.length ? lufsDe(pasan.reduce((s, x) => s + x, 0) / pasan.length) : -Infinity
        })
      }
      id = window.setTimeout(medir, 50)
    }
    medir()
    return () => {
      vivo = false
      clearTimeout(id)
    }
  }, [activo])
  return [sonoridad, reiniciar]
}

/** Un valor de LUFS para leer: «−14.2» o «—» si no suena nada. */
export function textoLufs(v: number): string {
  return Number.isFinite(v) && v > -70 ? `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}` : '—'
}

/** Un medidor vertical u horizontal: verde, amarillo desde −12 dB y rojo desde −3 dB. */
export function Medidor({ nivel, horizontal = false }: { nivel?: number; horizontal?: boolean }) {
  const db = aDb(nivel ?? 0)
  const fraccion = Number.isFinite(db) ? Math.max(0, Math.min(1, (db - DB_MIN) / (DB_MAX - DB_MIN))) : 0
  return (
    <span className={`medidor ${horizontal ? 'is-horizontal' : ''}`} title={Number.isFinite(db) ? `${db.toFixed(1)} dB` : 'Silencio'}>
      <span className="medidor-relleno" style={horizontal ? { width: `${fraccion * 100}%` } : { height: `${fraccion * 100}%` }} />
      {db > -0.5 && <span className="medidor-pico" />}
    </span>
  )
}

/** Los medidores se actualizan sin volver a dibujar todas las pistas. */
export function ControlMezclador({ timeline, historial, reproduciendo, panel }: {
  panel: HTMLElement | null
  timeline: Timeline
  historial: Historial
  reproduciendo: boolean
}) {
  const [abierto, abrir] = useState(false)
  const boton = useRef<HTMLButtonElement>(null)
  const niveles = useNiveles(reproduciendo)
  const [sonoridad, reiniciar] = useSonoridad(reproduciendo)
  const cerrar = () => {
    abrir(false)
    boton.current?.focus({ preventScroll: true })
  }
  return <>
    <button
      ref={boton}
      className={`tl-boton tl-boton-mezclador ${abierto ? 'is-activo' : ''}`}
      onClick={() => abrir(!abierto)}
      aria-expanded={abierto}
      aria-label="Mezclador de audio"
      title="Mezclador de audio: el volumen de cada pista y sus medidores"
    >
      <Icon name="mezclador" size={15} />
      <Medidor horizontal nivel={niveles.general} />
      <span className="tl-lufs" title="Sonoridad de los últimos 3 s">
        {reproduciendo ? `${textoLufs(sonoridad.corta)} LUFS` : 'Mezclador'}
      </span>
    </button>
    {abierto && panel && createPortal(<Mezclador timeline={timeline} historial={historial} niveles={niveles}
      sonoridad={sonoridad} onReiniciarSonoridad={reiniciar} onCerrar={cerrar} />, panel)}
  </>
}

export function Mezclador({
  timeline,
  historial,
  niveles,
  sonoridad,
  onReiniciarSonoridad,
  onCerrar
}: {
  timeline: Timeline
  historial: Historial
  niveles: Niveles
  sonoridad: Sonoridad
  onReiniciarSonoridad: () => void
  onCerrar: () => void
}) {
  // Conservar un único paso de deshacer por gesto sin retrasar la escucha hasta soltar.
  const gesto = useRef<{ pista: PistaId; resultado: Timeline } | null>(null)
  const terminar = () => { gesto.current = null }
  function ajustar(pista: PistaId, volumen: number) {
    if ((timeline.pistas?.[pista]?.volumen ?? 1) === volumen) return
    const nueva = cambiarPista(timeline, pista, { volumen })
    if (gesto.current?.pista === pista && gesto.current.resultado === timeline) historial.reemplazar(nueva)
    else historial.aplicar(nueva)
    gesto.current = { pista, resultado: nueva }
  }
  return (
    <div className="mezclador" role="dialog" aria-label="Mezclador de audio"
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault()
          onCerrar()
        }
        const tecla = e.key.toLowerCase()
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (tecla === 'z' || tecla === 'y')) {
          e.preventDefault()
          terminar()
          if (tecla === 'y' || e.shiftKey) historial.rehacer()
          else historial.deshacer()
        }
        e.stopPropagation()
      }}>
      <div className="mezclador-cabeza">
        <span>Mezclador</span>
        <div className="mezclador-general" title="Pico de la mezcla general">
          <Medidor horizontal nivel={niveles.general} />
          <b>{Number.isFinite(aDb(niveles.general ?? 0)) ? Math.round(aDb(niveles.general ?? 0)) : '−∞'} dB</b>
        </div>
        <button autoFocus className="tl-boton" onClick={onCerrar} aria-label="Cerrar el mezclador" title="Cerrar">
          <Icon name="x" size={14} />
        </button>
      </div>
      <div className="mezclador-canales">
        {PISTAS_AUDIO.map((p) => {
          const estado = timeline.pistas?.[p.id]
          const v = estado?.volumen ?? 1
          return (
            <div key={p.id} className={`mezclador-canal ${estado?.oculta ? 'is-mudo' : ''}`}>
              <b>{textoDb(estado?.oculta ? 0 : v)}</b>
              <div className="mezclador-tira">
                <Medidor nivel={estado?.oculta ? 0 : niveles[p.id]} />
                <input
                  type="range"
                  className="mezclador-fader"
                  min={0}
                  max={MAX_VOLUMEN_PISTA}
                  step={0.01}
                  value={v}
                  aria-label={`Volumen de la pista ${p.nombre}`}
                  aria-valuetext={`${Math.round(v * 100)} %, ${textoDb(v)} dB`}
                  title={`Volumen de ${p.nombre} · doble clic para volver a 0 dB`}
                  onChange={e => ajustar(p.id, e.currentTarget.valueAsNumber)}
                  onPointerDown={terminar}
                  onPointerUp={terminar}
                  onPointerCancel={terminar}
                  onKeyUp={terminar}
                  onBlur={terminar}
                  onDoubleClick={() => { ajustar(p.id, 1); terminar() }}
                />
              </div>
              <div className="mezclador-acciones">
                <button
                  className={`tl-pista-boton ${estado?.oculta ? 'is-on' : ''}`}
                  onClick={() => historial.aplicar(cambiarPista(timeline, p.id, { oculta: !estado?.oculta }))}
                  aria-pressed={Boolean(estado?.oculta)}
                  aria-label={`${estado?.oculta ? 'Volver a oír' : 'Silenciar'} la pista ${p.nombre}`}
                  title={`${estado?.oculta ? 'Volver a oír' : 'Silenciar'} la pista ${p.nombre}`}
                >
                  <Icon name={estado?.oculta ? 'volumen-no' : 'volumen'} size={14} />
                </button>
                <button
                  className={`tl-pista-boton tl-pista-solo ${estado?.solo ? 'is-on' : ''}`}
                  aria-label={`Solo en monitor · ${p.nombre}`}
                  aria-pressed={Boolean(estado?.solo)}
                  title="Escuchar solo en el monitor. La exportación conserva la mezcla."
                  onClick={() => historial.aplicar(cambiarPista(timeline, p.id, { solo: !estado?.solo }))}
                >S</button>
              </div>
              <span className="mezclador-nombre">{p.nombre}</span>
            </div>
          )
        })}
      </div>
      <div className="lufs-barra" title="Sonoridad corta · marca en −14 LUFS"
        style={{ '--nivel': `${Math.max(0, (sonoridad.corta + 40) * 2.5)}%` } as React.CSSProperties} />
      <div className="mezclador-lufs">
        <strong>LUFS</strong>
        <dl className="lufs-datos">
          <dt>M</dt><dd title="Momentánea · 400 ms">{textoLufs(sonoridad.momentanea)}</dd>
          <dt>S</dt><dd title="Corta · 3 s">{textoLufs(sonoridad.corta)}</dd>
          <dt>I</dt><dd title="Integrada desde el último reinicio">{textoLufs(sonoridad.integrada)}</dd>
        </dl>
        <button className="lufs-reiniciar" onClick={onReiniciarSonoridad} title="Volver a medir la integrada desde ahora">Reiniciar</button>
      </div>
    </div>
  )
}
