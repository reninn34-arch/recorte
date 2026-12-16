import { useEffect, useState } from 'react'
import type { EstiloGraficoVista } from '../../../shared/estilografico'
import { Icon } from '../Icons'

/** La biblioteca de estilos de gráfico, cargada al abrir el panel (para todos los proyectos). */
export function useEstilosGrafico(): [EstiloGraficoVista[], (l: EstiloGraficoVista[]) => void] {
  const [lista, setLista] = useState<EstiloGraficoVista[]>([])
  useEffect(() => {
    let vivo = true
    void window.recorte
      .estilosGrafico()
      .then((l) => vivo && setLista(l))
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [])
  return [lista, setLista]
}

/**
 * «Mis estilos»: los gráficos que el usuario (o su agente) guardó, con su vista previa. Un toque y entra en el cabezal
 * con los colores de la marca del proyecto; la vista previa vuelve a entrar al pasar por encima, como en el video.
 */
export function MisEstilosGrafico({
  lista,
  ocupado,
  onPoner,
  onLista
}: {
  lista: EstiloGraficoVista[]
  ocupado: boolean
  onPoner: (e: EstiloGraficoVista) => void
  onLista: (l: EstiloGraficoVista[]) => void
}) {
  if (!lista.length) {
    return <p className="tl-dim">Aún no tienes estilos. Arregla un gráfico como te guste y toca «Guardar como estilo»: queda aquí para cualquier proyecto.</p>
  }
  return (
    <div className="gr-estilos" role="list" aria-label="Mis estilos de gráfico">
      {lista.map((e) => (
        <div key={e.id} className="gr-estilo" role="listitem">
          <button
            className={`gr-estilo-tarjeta entra-${e.capa?.entrada ?? 'pop'}`}
            disabled={ocupado}
            title={[e.nombre, e.para, e.textos.length ? `Textos: ${e.textos.join(' · ')}` : ''].filter(Boolean).join('\n')}
            aria-label={`Poner «${e.nombre}» en el cabezal`}
            onClick={() => onPoner(e)}
          >
            <img src={e.vista} alt="" draggable={false} />
          </button>
          <span className="gr-estilo-nombre">{e.nombre}</span>
          <button
            className="gr-estilo-borrar"
            title={`Borrar «${e.nombre}»`}
            aria-label={`Borrar «${e.nombre}»`}
            onClick={() => void window.recorte.estiloGraficoBorrar(e.id).then(onLista)}
          >
            <Icon name="x" size={10} />
          </button>
        </div>
      ))}
    </div>
  )
}

/** «Guardar como estilo»: el nombre y para qué sirve, y se guarda en la biblioteca. */
export function GuardarEstiloGrafico({ sugerido, ocupado, onGuardar }: { sugerido: string; ocupado: boolean; onGuardar: (nombre: string, para: string) => Promise<boolean> }) {
  const [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState('')
  const [para, setPara] = useState('')
  const [hecho, setHecho] = useState(false)
  if (!abierto) {
    return (
      <button
        className="ed-fila"
        disabled={ocupado}
        title="Guarda este gráfico (sus capas, colores, letras y cómo entra y sale) para ponerlo en cualquier proyecto con otros textos"
        onClick={() => {
          setNombre(sugerido)
          setPara('')
          setAbierto(true)
        }}
      >
        <Icon name={hecho ? 'check' : 'plus'} size={14} />
        <span>{hecho ? 'Guardado en «Mis estilos»' : 'Guardar como estilo'}</span>
      </button>
    )
  }
  const enviar = async () => {
    if (await onGuardar(nombre.trim() || sugerido, para.trim())) {
      setAbierto(false)
      setHecho(true)
      window.setTimeout(() => setHecho(false), 2500)
    }
  }
  return (
    <form
      className="gr-guardar-estilo"
      onSubmit={(ev) => {
        ev.preventDefault()
        void enviar()
      }}
    >
      <label>
        <span>Nombre</span>
        <input autoFocus value={nombre} maxLength={40} onChange={(ev) => setNombre(ev.target.value)} onKeyDown={(ev) => ev.key === 'Escape' && setAbierto(false)} />
      </label>
      <label>
        <span>Para qué sirve</span>
        <input value={para} maxLength={160} placeholder="Ej.: título de temporada, palabra clave" onChange={(ev) => setPara(ev.target.value)} onKeyDown={(ev) => ev.key === 'Escape' && setAbierto(false)} />
      </label>
      <div className="gr-guardar-botones">
        <button type="button" className="btn small ghost" onClick={() => setAbierto(false)}>
          Cancelar
        </button>
        <button type="submit" className="btn small" disabled={ocupado}>
          Guardar
        </button>
      </div>
    </form>
  )
}
