import { estilosCapaIncluidos as incluidos, type PedidoBiblioteca } from '../../../shared/recursos'
import { useEffect, useState } from 'react'
import { plantillaDeCapa, type CapaTL, type PlantillaCapa } from '../../../shared/timeline'

interface Estilo { nombre: string; plantilla: PlantillaCapa }
const clave = 'obsicut.estilosCapa.v1'

function leer(): Estilo[] {
  try {
    const datos = JSON.parse(localStorage.getItem(clave) ?? '[]')
    return Array.isArray(datos) ? datos.filter(e => typeof e?.nombre === 'string' && e.plantilla) : []
  } catch {
    return []
  }
}

export function EstilosCapa({ capa, bloqueada, aplicar }: { capa: CapaTL; bloqueada: boolean; aplicar: (p: PlantillaCapa) => void }) {
  const [mios, setMios] = useState<Estilo[]>([])
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState('')
  const [seleccion, setSeleccion] = useState('')
  const lista = [...incluidos, ...mios]
  const elegido = lista.find(e => e.nombre === seleccion)
  const nuevo = nombre.trim()

  useEffect(() => {
    void (async () => {
      let datos = await window.recorte.bibliotecaVisual({ accion: 'listar' })
      for (const estilo of leer().reverse()) {
        if (![...incluidos, ...datos.estilos].some(x => x.nombre.toLowerCase() === estilo.nombre.toLowerCase()))
          datos = await window.recorte.bibliotecaVisual({ accion: 'estilo', estilo })
      }
      localStorage.removeItem(clave)
      setMios(datos.estilos)
    })().catch(() => setError('No se pudieron leer los estilos de capa.'))
  }, [])

  async function guardar(pedido: PedidoBiblioteca) {
    try {
      setMios((await window.recorte.bibliotecaVisual(pedido)).estilos)
      setSeleccion('')
      setNombre('')
      setError('')
    } catch {
      setError('No se pudo actualizar la biblioteca de capas.')
    }
  }

  return (
    <details className="et-capas">
      <summary>Estilos de capa</summary>
      <select aria-label="Estilo de capa" value={seleccion} onChange={e => setSeleccion(e.target.value)}>
        <option value="">Elegir estilo…</option>
        {lista.map(e => <option key={e.nombre} value={e.nombre}>{e.nombre}</option>)}
      </select>
      {elegido && <>
        <p className="tl-dim">Sustituye el encuadre, el movimiento y los efectos de esta capa, incluido el chroma key.</p>
        <button className="btn small primary" disabled={bloqueada} onClick={() => aplicar(elegido.plantilla)}>Aplicar</button>
        {mios.includes(elegido) && <button className="btn small ghost" onClick={() => guardar({ accion: 'quitarEstilo', nombre: elegido.nombre })}>Borrar estilo</button>}
      </>}
      <div className="et-formulario">
        <input aria-label="Nombre del estilo de capa" placeholder="Nuevo estilo" value={nombre} maxLength={48}
          onKeyDown={e => e.stopPropagation()} onChange={e => setNombre(e.target.value)} />
        <button className="btn small ghost" disabled={!nuevo} onClick={() => {
          if (lista.some(e => e.nombre.toLowerCase() === nuevo.toLowerCase())) return setError('Ese nombre ya existe.')
          void guardar({ accion: 'estilo', estilo: { nombre: nuevo, plantilla: plantillaDeCapa(capa) } })
        }}>Guardar</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
