import { useEffect, useMemo, useRef, useState } from 'react'
import type { Project } from '../../../shared/types'
import { compararEntrega, type DecisionEntrega } from '../../../shared/revision'
import { elementosDeGrafico } from '../../../shared/grafico'
import { duracionTimeline, tramos, type Timeline } from '../../../shared/timeline'

function resumen(t: Timeline) {
  return [duracionTimeline(t).toFixed(2).replace('.', ',') + ' s', t.clips.length, t.textos.length,
    t.capas?.length ?? 0, (t.voces?.length ?? 0) + (t.sonidos?.length ?? 0) + Number(!!t.musica)]
}

function ejemplos(a: Timeline, b: Timeline) {
  const rotulos = (t: Timeline) => (t.capas ?? []).flatMap(c => c.grafico
    ? elementosDeGrafico(c.grafico).flatMap(e => e.tipo === 'texto' ? [e.texto] : []) : [])
  const filas: string[][] = []
  function comparar(nombre: string, extraer: (t: Timeline) => string[]) {
    const antes = extraer(a), despues = extraer(b)
    for (let i = 0; i < Math.max(antes.length, despues.length); i++) {
      if (antes[i] === despues[i]) continue
      filas.push([nombre + ' ' + (i + 1), antes[i] ?? '—', despues[i] ?? '—'])
      break
    }
  }
  comparar('Fin del clip', t => tramos(t).map(c => c.fin.toFixed(2).replace('.', ',') + ' s'))
  comparar('Subtítulo', t => t.textos.filter(x => x.subtitulo).map(x => x.texto))
  comparar('Texto', t => t.textos.filter(x => !x.subtitulo).map(x => x.texto))
  comparar('Texto gráfico', rotulos)
  return filas
}

export function RevisionEntrega({ proyecto, conflicto, ocupado, error, onConflicto, onDecidir }: {
  error?: string
  proyecto: Project
  conflicto: boolean
  ocupado: boolean
  onConflicto: (usarDisco: boolean) => void
  onDecidir: (decision: DecisionEntrega) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { timeline: actual, timelinePendiente: nueva, entregaPendiente: entrega } = proyecto
  const [pospuesta, setPospuesta] = useState(false)
  const revision = useMemo(() => actual && nueva && entrega?.base && !entrega.aviso
    ? compararEntrega(entrega.base, actual, nueva) : null, [actual, nueva, entrega])
  const filas = useMemo(() => actual && nueva && !conflicto ? ejemplos(actual, nueva) : [], [actual, nueva, conflicto])
  const decidir = (accion: DecisionEntrega['accion']) => onDecidir({ id: entrega?.id ?? 'anterior', accion })
  useEffect(() => {
    if (pospuesta) return
    const dialogo = ref.current!
    dialogo.showModal()
    return () => dialogo.close()
  }, [pospuesta])
  if (pospuesta) return (
    <button className="btn small revision-pospuesta" onClick={() => setPospuesta(false)}>Revisar entrega del agente</button>
  )
  return (
    <dialog className="revision-entrega" ref={ref} aria-labelledby="titulo-revision"
      onCancel={e => { e.preventDefault(); if (!ocupado && !conflicto) setPospuesta(true) }} onKeyDown={e => e.stopPropagation()}>
      {!conflicto && <button className="posponer" disabled={ocupado} onClick={() => setPospuesta(true)}>Revisar después</button>}
      <small>{proyecto.name}</small>
      <h2 id="titulo-revision">{conflicto ? 'Hay dos ediciones' : 'Revisa la nueva versión del agente'}</h2>
      {error && <p className="alerta" role="alert">{error}</p>}
      {conflicto ? <>
        <p>El proyecto cambió en el disco mientras editabas. El guardado automático está en pausa. Elige con qué edición quieres seguir.</p>
        <footer>
          <button onClick={() => onConflicto(true)}>Usar la del disco</button>
          <button className="principal" onClick={() => onConflicto(false)}>Conservar mi edición</button>
        </footer>
      </> : actual && nueva && <>
        <table>
          <thead><tr>{['Edición', 'Duración', 'Clips', 'Textos', 'Capas', 'Audios'].map(t => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>{[actual, nueva].map((t, i) => <tr key={i}>
            <th>{i ? (entrega ? 'Versión ' + entrega.version : 'Nueva') : 'Actual'}</th>
            {resumen(t).map((v, j) => <td key={j}>{v}</td>)}
          </tr>)}</tbody>
        </table>
        {filas.length > 0 && <table className="revision-detalle">
          <thead><tr><th>Ejemplos</th><th>Actual</th><th>Propuesta</th></tr></thead>
          <tbody>{filas.map(([nombre, a, b]) => <tr key={nombre}>
            <th>{nombre}</th><td title={a}>{a}</td><td title={b}>{b}</td>
          </tr>)}</tbody>
        </table>}
        {entrega?.aviso && <p className="alerta">{entrega.aviso}</p>}
        {revision && revision.aplicar.length > 0 && <p>Cambios que se aplicarán al combinar • <strong>{revision.aplicar.join(', ')}.</strong></p>}
        {revision && revision.aplicar.length > 0 && revision.conservar.length > 0 && <p>Se conservan tus pistas y ajustes de {revision.conservar.join(', ')}.</p>}
        {revision && revision.aplicar.length > 0 && revision.conflictos.length > 0 && <p className="alerta">Se omiten las propuestas incompatibles de {revision.conflictos.join(', ')}.</p>}
        {revision && !revision.aplicar.length && <p>No hay cambios independientes que combinar.</p>}
        <p>Reemplazar cambia todas las pistas, incluidas las bloqueadas. Podrás recuperar la edición anterior en Historial, incluso después de cerrar el proyecto.</p>
        <footer>
          <button disabled={ocupado} onClick={() => decidir('mantener')}>Mantener mi edición</button>
          <button disabled={ocupado} onClick={() => decidir('reemplazar')}>Reemplazar todo</button>
          {revision && revision.aplicar.length > 0 &&
            <button className="principal" disabled={ocupado} onClick={() => decidir('combinar')}>Combinar cambios</button>}
        </footer>
      </>}
    </dialog>
  )
}
