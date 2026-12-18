import { useEffect, useRef, useState } from 'react'
import './ReemplazarClip.css'

interface Props {
  archivo: File
  tramo: number
  duracion: number
  confirmar: (entrada: number) => Promise<void>
  cancelar: () => void
  elegir: () => void
}

function tiempo(s: number) {
  const ms = Math.round(s * 1000)
  return Math.floor(ms / 60000) + ':' + ((ms % 60000) / 1000).toFixed(3).padStart(6, '0')
}

export function ReemplazarClip({ archivo, tramo, duracion, confirmar, cancelar, elegir }: Props) {
  const ventana = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const imagen = /\.(png|jpe?g|webp)$/i.test(archivo.name)
  const [url, setUrl] = useState('')
  const [total, setTotal] = useState(0)
  const [cursor, setCursor] = useState(0)
  const [entrada, setEntrada] = useState(0)
  const [activo, setActivo] = useState(false)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const finVista = useRef<number | null>(null)
  const salida = entrada + tramo
  const corto = total > 0 && total + 1e-7 < tramo
  const listo = total > 0 && !corto

  useEffect(() => {
    const dialogo = ventana.current!
    const enlace = URL.createObjectURL(archivo)
    setUrl(enlace)
    dialogo.showModal()
    return () => {
      dialogo.close()
      URL.revokeObjectURL(enlace)
    }
  }, [archivo])

  useEffect(() => {
    if (!activo) return
    const v = video.current!
    let frame: number
    function actualizar() {
      const fin = finVista.current
      if (fin !== null && v.currentTime >= fin) {
        v.pause()
        v.currentTime = fin
      }
      setCursor(v.currentTime)
      frame = requestAnimationFrame(actualizar)
    }
    actualizar()
    return () => cancelAnimationFrame(frame)
  }, [activo])

  function buscar(t: number) {
    const v = video.current
    if (!v || !total) return
    finVista.current = null
    v.currentTime = Math.min(total, Math.max(0, t))
    setCursor(v.currentTime)
  }

  function marcar(inicio: number, lado: 'in' | 'out') {
    if (!listo || !Number.isFinite(inicio)) return
    const punto = Math.max(0, Math.min(total - tramo, inicio))
    video.current?.pause()
    setEntrada(punto)
    buscar(lado === 'in' ? punto : punto + tramo)
  }

  function reproducir(fragmento = false) {
    const v = video.current
    if (!v || !total) return
    if (!fragmento && !v.paused) return v.pause()
    if (fragmento) buscar(entrada)
    finVista.current = fragmento ? salida : null
    void v.play().catch(e => {
      if (e.name !== 'AbortError') setError('No se pudo reproducir este archivo.')
    })
  }

  async function aplicar() {
    if (guardando || !listo) return
    setGuardando(true)
    video.current?.pause()
    try {
      await confirmar(entrada)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setGuardando(false)
    }
  }

  return (
    <dialog ref={ventana} className="reemplazo" aria-labelledby="reemplazo-titulo"
      onCancel={e => { e.preventDefault(); if (!guardando) cancelar() }}
      onDragOver={e => e.stopPropagation()} onDrop={e => { e.preventDefault(); e.stopPropagation() }}
      onKeyDown={e => {
        e.stopPropagation()
        if (guardando || imagen || e.ctrlKey || e.metaKey || e.altKey) return
        if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') reproducir()
        else if (e.key.toLowerCase() === 'i') marcar(cursor, 'in')
        else if (e.key.toLowerCase() === 'o') marcar(cursor - tramo, 'out')
        else return
        e.preventDefault()
      }}>
      <header><h2 id="reemplazo-titulo">Reemplazar clip</h2><strong>{tiempo(duracion)} en la línea de tiempo</strong></header>
      <div className="reemplazo-archivo" title={archivo.name}>{archivo.name}</div>
      {url && (imagen
        ? <img src={url} alt="Vista previa" onLoad={() => setTotal(tramo)} onError={() => setError('No se pudo abrir la imagen.')} />
        : <video ref={video} src={url} preload="auto" playsInline onClick={() => reproducir()}
            onLoadedMetadata={e => {
              const d = e.currentTarget.duration
              if (Number.isFinite(d) && d > 0 && e.currentTarget.videoWidth) setTotal(d)
              else setError('El archivo no contiene un video compatible.')
            }}
            onPlay={() => setActivo(true)} onPause={() => setActivo(false)}
            onSeeked={e => setCursor(e.currentTarget.currentTime)} onEnded={() => setCursor(total)}
            onError={() => { setTotal(0); setError('No se puede previsualizar este formato. Prueba un MP4 H.264.') }} />)}
      {!imagen && <>
        <div className="reemplazo-fila">
          <button autoFocus className="btn small ghost" disabled={!total} onClick={() => reproducir()}>{activo ? 'Pausar' : 'Reproducir'}</button>
          <output>{tiempo(cursor)} / {tiempo(total)}</output>
          <button className="btn small ghost" disabled={!listo} onClick={() => reproducir(true)}>Ver fragmento</button>
        </div>
        <div className="reemplazo-regla">
          {listo && <span style={{ left: entrada / total * 100 + '%', width: tramo / total * 100 + '%' }} />}
          <input aria-label="Posición del video" type="range" min={0} max={total} step="any" value={cursor}
            onChange={e => buscar(e.target.valueAsNumber)} />
        </div>
        <div className="reemplazo-fila">
          <button className="btn small ghost" disabled={!listo} title="Fijar entrada (I)" onClick={() => marcar(cursor, 'in')}>IN · {tiempo(entrada)}</button>
          <span>{tiempo(tramo)} de origen</span>
          <button className="btn small ghost" disabled={!listo} title="Fijar salida (O)" onClick={() => marcar(cursor - tramo, 'out')}>OUT · {tiempo(salida)}</button>
        </div>
        {listo && <label>Mover fragmento
          <input aria-label="Mover fragmento" type="range" min={0} max={Math.max(0, total - tramo)} value={entrada}
            step="any" disabled={total <= tramo} onChange={e => marcar(e.target.valueAsNumber, 'in')} />
        </label>}
        <p>Busca un punto y pulsa I para la entrada u O para la salida. El otro extremo se ajusta automáticamente.</p>
      </>}
      {(error || corto) && <p role="alert">{error || 'Video demasiado corto. Elige uno de al menos ' + tiempo(tramo) + '.'}</p>}
      <footer>
        <button className="btn small ghost" disabled={guardando} onClick={elegir}>Otro archivo</button>
        <button className="btn small ghost" disabled={guardando} onClick={cancelar}>Cancelar</button>
        <button className="btn small primary" disabled={!listo || guardando} onClick={() => void aplicar()}>{guardando ? 'Importando…' : 'Reemplazar'}</button>
      </footer>
    </dialog>
  )
}
