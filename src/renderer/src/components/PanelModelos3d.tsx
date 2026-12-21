import { useEffect, useState } from 'react'
import { type EstadoModelos3d, FORMATOS_3D, type Modelo3dVista } from '../../../shared/modelos3d'
import { Icon } from '../Icons'

const limpio = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))

/** Deja un pedido escrito en el chat del editor, para que el usuario lo complete y lo envíe. */
const alChat = (texto: string): void => void window.dispatchEvent(new CustomEvent('recorte:pedir-chat', { detail: { texto } }))

/** Al abrir un modelo se ve desde arriba, aunque la lista estuviera bajada (fuera del componente: solo al montarse). */
const alInicio = (el: HTMLDivElement | null): void => el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })

/**
 * «3D»: tus personajes y escenarios. Los traes de un archivo o se los pides a tu agente, y quedan para usarlos
 * en las escenas 3D de cualquier proyecto.
 */
export function PanelModelos3d({ onAviso, onAjustes }: { onAviso: (t: string) => void; onAjustes: () => void }) {
  const [estado, setEstado] = useState<EstadoModelos3d | null>(null)
  const [pedido, setPedido] = useState('')
  const [archivo, setArchivo] = useState<{ ruta: string; nombre: string } | null>(null)
  const [nombre, setNombre] = useState('')
  const [tipo, setTipo] = useState<'personaje' | 'escenario'>('personaje')
  const [trayendo, setTrayendo] = useState(false)
  const [abierto, setAbierto] = useState<Modelo3dVista | null>(null)

  const recargar = async () => setEstado(await window.recorte.modelos3dEstado())
  useEffect(() => {
    void recargar()
    // un agente puede haber creado uno mientras se miraba otra cosa
    const alVolver = () => void recargar()
    window.addEventListener('focus', alVolver)
    const t = window.setInterval(alVolver, 15_000)
    return () => {
      window.removeEventListener('focus', alVolver)
      window.clearInterval(t)
    }
  }, [])

  const elegir = (f: File | undefined) => {
    const ruta = f ? window.recorte.rutaDeArchivo(f) : null
    if (!f || !ruta) return
    if (!FORMATOS_3D.some((x) => f.name.toLowerCase().endsWith(x))) return onAviso(`Ese archivo no es un modelo 3D. Sirven: ${FORMATOS_3D.join(', ')}.`)
    if (!f.name.toLowerCase().endsWith('.glb') && !estado?.blender) return onAviso('Sin Blender instalado solo puedo traer archivos .glb.')
    setArchivo({ ruta, nombre: f.name })
    setNombre(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '))
  }

  const traer = async (reemplazar = false) => {
    if (!archivo || !nombre.trim() || trayendo) return
    setTrayendo(true)
    try {
      const m = await window.recorte.modelos3dTraer({ ruta: archivo.ruta, nombre, tipo, reemplazar })
      setArchivo(null)
      setAbierto(m)
      await recargar()
      onAviso(`Listo: «${m.nombre}» ya se puede usar en las escenas 3D.`)
    } catch (e) {
      const mal = limpio(e)
      if (!reemplazar && /^Ya hay un modelo/.test(mal)) {
        setTrayendo(false)
        if (window.confirm(`Ya tienes «${nombre.trim()}». ¿Lo cambio por este archivo?`)) return void traer(true)
        return
      }
      onAviso(mal)
    } finally {
      setTrayendo(false)
    }
  }

  if (!estado) return <p className="tl-dim">Cargando tus modelos 3D…</p>

  if (abierto) {
    return (
      <div className="pz" key={abierto.id} ref={alInicio}>
        <button className="ed-fila" onClick={() => setAbierto(null)}>
          <Icon name="undo" size={14} />
          <span>Todos los modelos</span>
        </button>
        <span className="ed-seccion">{abierto.nombre}</span>
        {abierto.vista && <img className="pz-muestra" src={abierto.vista} alt={abierto.nombre} />}
        <p className="tl-dim">{abierto.descripcion}</p>
        {abierto.acciones.length > 0 && (
          <>
            <span className="ed-seccion">Lo que sabe hacer</span>
            <div className="gr-chips">{abierto.acciones.map((a) => <span key={a} className="chip">{a}</span>)}</div>
          </>
        )}
        <button
          className="btn small primary"
          onClick={() => {
            alChat(abierto.tipo === 'escenario' ? `Haz una escena 3D en mi escenario «${abierto.nombre}» donde ` : `Haz una escena 3D con mi modelo «${abierto.nombre}» donde `)
            onAviso('Te lo dejé escrito en el chat: dile qué pasa en la escena y envíalo.')
          }}
        >
          <Icon name="sparkles" size={13} /> Pedir una escena {abierto.tipo === 'escenario' ? 'en este lugar' : 'con este modelo'}
        </button>
        <button
          className="btn small ghost"
          onClick={async () => {
            if (!window.confirm(`¿Borrar «${abierto.nombre}» de tus modelos 3D? Los videos que ya hiciste se quedan.`)) return
            await window.recorte.modelos3dBorrar(abierto.id)
            setAbierto(null)
            await recargar()
          }}
        >
          Borrar
        </button>
      </div>
    )
  }

  const grupos = [
    ['Personajes y objetos', estado.modelos.filter((m) => m.tipo === 'personaje')],
    ['Escenarios', estado.modelos.filter((m) => m.tipo === 'escenario')]
  ] as const
  return (
    <div className="pz" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); elegir(e.dataTransfer.files[0]) }}>
      {grupos.map(([titulo, lista]) => lista.length > 0 && (
        <div key={titulo}>
          <span className="ed-seccion">{titulo}</span>
          <div className="pz-grilla">
            {lista.map((m) => (
              <button key={m.id} className="pz-tarjeta pz-3d" onClick={() => setAbierto(m)} title={m.descripcion}>
                {m.vista ? <img src={m.vista} alt="" /> : <span className="pz-sin-muestra"><Icon name="cubo" size={18} /></span>}
                <span>{m.nombre}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="pz-taller">
        <span className="ed-seccion">Créalo con tu agente</span>
        <textarea
          className="tl-texto-input pz-pedido"
          rows={3}
          placeholder="Lo que imagines: un personaje, un lugar, un objeto o una historia entera. Ej.: «un zorro con sudadera verde que salude y baile» o «una ciudad submarina con medusas que brillan»"
          value={pedido}
          onChange={(e) => setPedido(e.target.value)}
        />
        <div className="pz-acciones">
          {([
            ['Crear un modelo', 'cubo', 'Crea en 3D desde cero y guárdalo en mis modelos: '],
            ['Crear un video', 'sparkles', 'Crea desde cero un video en 3D y ponlo en la línea de tiempo: ']
          ] as const).map(([texto, icono, inicio], i) => (
            <button
              key={texto}
              className={`btn small${i ? '' : ' primary'}`}
              disabled={!pedido.trim()}
              onClick={() => {
                alChat(`${inicio}${pedido.trim()}`)
                setPedido('')
                onAviso('Te lo dejé escrito en el chat: revísalo y envíalo.')
              }}
            >
              <Icon name={icono} size={13} /> {texto}
            </button>
          ))}
        </div>
        <p className="tl-dim">
          No hace falta instalar nada.{' '}
          {estado.blender && !estado.permitido && (
            <>
              Si trabajas con Blender, también puedes <button className="enlace" onClick={onAjustes}>dejar que tu agente lo use</button>.
            </>
          )}
        </p>
      </div>
      <div className="pz-taller">
        <span className="ed-seccion">Trae uno tuyo</span>
        {!archivo ? (
          <>
            <p className="tl-dim">{estado.blender ? 'De Blender, Mixamo, Meshy… (.glb, .blend, .fbx u .obj). Entra con sus animaciones.' : 'Un .glb de Blender, Mixamo, Meshy… Entra con sus animaciones.'}</p>
            <label className="btn small pz-adjuntar">
              <Icon name="upload" size={13} /> Elegir archivo
              <input type="file" accept={(estado.blender ? FORMATOS_3D : ['.glb']).join(',')} hidden onChange={(e) => { elegir(e.target.files?.[0]); e.target.value = '' }} />
            </label>
          </>
        ) : (
          <>
            <span className="tl-dim">{archivo.nombre}</span>
            <label className="pz-campo">
              <span>Nombre</span>
              <input className="tl-texto-input" value={nombre} disabled={trayendo} onChange={(e) => setNombre(e.target.value)} />
            </label>
            <label className="pz-campo">
              <span>Qué es</span>
              <select value={tipo} disabled={trayendo} onChange={(e) => setTipo(e.target.value === 'escenario' ? 'escenario' : 'personaje')}>
                <option value="personaje">Un personaje u objeto</option>
                <option value="escenario">Un escenario (un lugar entero)</option>
              </select>
            </label>
            <div className="pz-taller-fila">
              <button className="btn small ghost" disabled={trayendo} onClick={() => setArchivo(null)}>Cancelar</button>
              <button className="btn small primary" disabled={trayendo || !nombre.trim()} onClick={() => void traer()}>
                <Icon name="download" size={13} /> {trayendo ? 'Trayéndolo…' : 'Traerlo'}
              </button>
            </div>
          </>
        )}
      </div>
      {!estado.modelos.length && <p className="tl-dim">Todavía no tienes modelos 3D. Los que crees o traigas sirven en todos tus proyectos.</p>}
    </div>
  )
}
