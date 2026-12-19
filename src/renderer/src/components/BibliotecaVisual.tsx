import { useEffect, useState } from 'react'
import { buscarRecursos, type CatalogoRecursos, type PedidoBiblioteca, type Piezas } from '../../../shared/recursos'

export function BibliotecaVisual({ proyecto, piezas, inicio, insertar, ordenar }: {
  ordenar?: (columnas: number, animar: boolean) => void
  proyecto: string
  piezas: Piezas
  inicio: number
  insertar: (entrega: NonNullable<CatalogoRecursos['entrega']>) => void
}) {
  const [lista, setLista] = useState<CatalogoRecursos['recursos']>([])
  const [nombre, setNombre] = useState('')
  const [id, elegir] = useState('bandas-cine')
  const [duracion, ajustar] = useState(3)
  const [aviso, informar] = useState('')
  const [ocupado, ocupar] = useState(false)
  const [consulta, buscar] = useState('')
  const [columnas, ajustarColumnas] = useState(2)
  const [animar, activar] = useState(true)
  const cols = Math.min(piezas.capas.length, columnas)
  const visibles = consulta.trim() ? buscarRecursos(lista, consulta) : lista
  const actual = visibles.find(r => r.id === id) ?? visibles[0]
  async function pedir(p: PedidoBiblioteca) {
    ocupar(true)
    try {
      const datos = await window.recorte.bibliotecaVisual(p)
      setLista(datos.recursos)
      if (datos.entrega) insertar(datos.entrega)
      if (p.accion === 'guardar') {
        buscar('')
        elegir(datos.recursos[1].id)
        setNombre('')
      }
      if (p.accion === 'borrar') elegir('bandas-cine')
      if (datos.recuperados) informar(datos.recuperados.textos + ' estilos de texto y ' + datos.recuperados.objetos + ' objetos disponibles. Los duplicados se reutilizan.')
      else informar(p.accion === 'guardar' ? 'Guardado para todos tus proyectos.' : datos.entrega ? 'Insertado en la línea de tiempo.' : '')
    } catch (e) { informar(e instanceof Error ? e.message : String(e)) }
    finally { ocupar(false) }
  }
  useEffect(() => { void pedir({ accion: 'listar' }) }, [proyecto])
  const total = piezas.capas.length + piezas.textos.length
  return <details className="et-capas">
    <summary>Biblioteca visual</summary>
    {ordenar && piezas.capas.length >= 2 && <>
      <div className="et-formulario">
        <label>Columnas <input type="number" min={1} max={piezas.capas.length} value={cols}
          onChange={e => ajustarColumnas(Math.max(1, Math.round(Number(e.target.value))))} onKeyDown={e => e.stopPropagation()}/></label>
        <label className="tl-check"><input type="checkbox" checked={animar} onChange={e => activar(e.target.checked)}/>Animar entrada</label>
      </div>
      <button className="btn small" onClick={() => {
        try { ordenar(cols, animar); informar('Cuadrícula aplicada. Puedes editar cada capa o deshacer el conjunto.') }
        catch (e) { informar(e instanceof Error ? e.message : String(e)) }
      }}>Distribuir {piezas.capas.length} capas en cuadrícula</button>
    </>}
    <input type="search" aria-label="Buscar recurso" placeholder="Nombre o etiqueta" value={consulta} onChange={e => buscar(e.target.value)} onKeyDown={e => e.stopPropagation()}/>
    <select aria-label="Recurso visual" value={actual?.id ?? ''} disabled={!actual} onChange={e => elegir(e.target.value)}>
      {!actual && <option value="">Sin coincidencias</option>}
      {visibles.map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}
    </select>
    {actual && <>
      <p className="tl-dim">{actual.capas} capas · {actual.textos} textos · {actual.tipo === 'bandas'
        ? <label>Segundos <input type="number" min={0.4} step={0.1} value={duracion} onChange={e => ajustar(Number(e.target.value))}/></label>
        : actual.duracion.toFixed(2) + ' s'}</p>
      <button className="btn small primary" disabled={ocupado} onClick={() => pedir({ accion: 'insertar', proyecto, id: actual.id, inicio, duracion })}>Insertar en el cabezal</button>
      {actual.tipo !== 'bandas' && <button className="btn small ghost" disabled={ocupado} onClick={() => {
        if (window.confirm('¿Quitar «' + actual.nombre + '» de la biblioteca de todos los proyectos?')) void pedir({ accion: 'borrar', id: actual.id })
      }}>Quitar</button>}
    </>}
    <p className="tl-dim">Selecciona textos y capas con Ctrl o Mayús + clic para guardar una composición. Con dos o más capas puedes crear una cuadrícula.</p>
    <div className="et-formulario">
      <input placeholder="Nombre de composición" maxLength={64} value={nombre} onChange={e => setNombre(e.target.value)} onKeyDown={e => e.stopPropagation()}/>
      <button className="btn small ghost" disabled={ocupado || !total || !nombre.trim()} onClick={() => pedir({ accion: 'guardar', nombre, proyecto, piezas })}>Guardar ({total})</button>
    </div>
    <button className="btn small ghost" disabled={ocupado} onClick={() => pedir({ accion: 'recuperar', proyecto })}>Recuperar efectos del proyecto guardado</button>
    <p role="status">{aviso}</p>
  </details>
}
