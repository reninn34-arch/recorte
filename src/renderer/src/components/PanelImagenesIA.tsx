import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Creacion } from '../../../shared/creacion'
import { agruparMedios } from '../../../shared/mediosgenerados'
import { Icon } from '../Icons'
import { mediaUrl } from '../media'
import { EstudioImagenCreacion } from './EstudioImagenCreacion'

/**
 * Las imágenes de Nano Banana de esta conversación, plegadas en el chat: una tira con cada imagen. Al elegir una se abre
 * su estudio (el mismo aspecto que «Editar con IA») para cambiarla, rehacer solo su clip y ponerla en el video.
 */
export function PanelImagenesIA({
  creacion,
  ocupado,
  onUsar
}: {
  creacion: Creacion
  ocupado: boolean
  /** Un mensaje para el agente (lo que cambió y que lo ponga en el video). */
  onUsar: (texto: string) => Promise<unknown>
}) {
  const c = creacion
  const idActual = useRef(c.id)
  idActual.current = c.id
  const [lista, setLista] = useState<Awaited<ReturnType<typeof window.recorte.creacionMediosIA>>>([])
  const [abierto, setAbierto] = useState(false)
  const [raizId, setRaizId] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    try {
      const l = await window.recorte.creacionMediosIA(c.id)
      // Una lectura vieja que llega tarde no pisa la de otra creación.
      if (idActual.current === c.id) setLista(l)
    } catch {
      /* sin registro: no hay nada que mostrar */
    }
  }, [c.id])
  useEffect(() => {
    void cargar()
    // Cuando el agente termina un turno, puede haber imágenes nuevas.
  }, [cargar, c.mensajes.length, ocupado])

  const grupos = useMemo(() => agruparMedios(lista), [lista])
  if (!grupos.length) return null
  const grupo = grupos.find((g) => g.raiz.id === raizId) ?? null
  const url = (r: string) => mediaUrl(`c-${c.id}`, r)

  return (
    <details className="cr-imgs" open={abierto} onToggle={(e) => setAbierto((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <Icon name="image" size={13} /> Imágenes de Nano Banana · {grupos.length}
      </summary>
      <div className="cr-imgs-rejilla">
        {grupos.map((g) => {
          const v = g.versiones.at(-1)!
          return (
            <button key={g.raiz.id} onClick={() => setRaizId(g.raiz.id)} title={g.raiz.prompt || 'Cambiar esta imagen'}>
              <img src={url(v.archivo)} alt="" loading="lazy" />
              {g.familias.length > 0 && <span className="cr-imgs-marca">clip</span>}
              {g.versiones.length > 1 && <span className="cr-imgs-marca v">v{g.versiones.length}</span>}
            </button>
          )
        })}
      </div>
      <p className="cr-imgs-nota">Toca una imagen para cambiarla, rehacer solo su clip o usarla de referencia.</p>
      {grupo && (
        <EstudioImagenCreacion
          key={grupo.raiz.id}
          creacion={c}
          grupo={grupo}
          otros={grupos.filter((g) => g !== grupo)}
          ocupado={ocupado}
          recargar={cargar}
          onUsar={onUsar}
          onCerrar={() => setRaizId(null)}
        />
      )}
    </details>
  )
}
