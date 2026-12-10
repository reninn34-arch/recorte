import { useEffect, useState } from 'react'
import { MAX_REFERENCIAS_IMAGEN, modelosImagenActuales, ponerModelosImagen, modeloImagenPrecision, type EstadoFlow } from '../../../shared/flow'
import { HERRAMIENTAS_IMAGEN, ESTILOS_IMAGEN, pedidoDeImagen, idEditada, type HerramientaImagen } from '../../../shared/editarimagen'
import { idsDeCapas } from '../../../shared/capasimagen'
import type { MedioProyecto, Project } from '../../../shared/types'
import { Icon } from '../Icons'
import { mediaUrl } from '../media'

interface Historial {
  versiones: string[]
  pasos: string[]
  pos: number
}

/** El historial guardado de una imagen, sin las versiones que ya no están en la biblioteca. */
function leerHistorial(clave: string, original: string, existentes: string[]): Historial {
  const inicio: Historial = { versiones: [original], pasos: [original], pos: 0 }
  try {
    const h = JSON.parse(localStorage.getItem(clave) ?? 'null') as Historial | null
    if (!h || !Array.isArray(h.versiones) || !Array.isArray(h.pasos)) return inicio
    const sirve = (id: unknown): id is string => typeof id === 'string' && (id === original || existentes.includes(id))
    const versiones = [original, ...h.versiones.filter((id) => id !== original && sirve(id))]
    const pasos = h.pasos.filter(sirve)
    if (!pasos.length) return inicio
    // La posición sigue a la versión que estaba elegida, aunque se hayan quitado pasos de antes.
    const elegida = h.pasos[Number.isInteger(h.pos) ? h.pos : h.pasos.length - 1]
    const donde = pasos.lastIndexOf(elegida)
    return { versiones, pasos, pos: donde >= 0 ? donde : pasos.length - 1 }
  } catch {
    return inicio
  }
}

const sinPrefijo = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))

/**
 * «Editar con IA»: el estudio de una imagen de la biblioteca. La imagen en grande, las herramientas al lado y una barra
 * de pedido abajo (Nano Banana en Google Flow). Cada resultado es una imagen nueva que se puede seguir editando; la
 * original no se toca. «Quitar fondo» se hace en el equipo y no necesita cuenta.
 */
export function EditarImagenIA({ proyecto, medio, onCerrar, onAviso }: { proyecto: Project; medio: MedioProyecto; onCerrar: () => void; onAviso: (t: string) => void }) {
  const [herramienta, setHerramienta] = useState<HerramientaImagen>('editar')
  const [cambio, setCambio] = useState('')
  const [objeto, setObjeto] = useState('')
  const [nuevo, setNuevo] = useState('')
  const [color, setColor] = useState('#c9f26a')
  const [estilo, setEstilo] = useState('')
  const [elementos, setElementos] = useState('')
  const [poner, setPoner] = useState(true)
  const [conservar, setConservar] = useState('')
  const [sinFondo, setSinFondo] = useState(false)
  const [guias, setGuias] = useState<string[]>([])
  const [modelo, setModelo] = useState(modeloImagenPrecision())
  const [modelos, setModelos] = useState<string[]>(modelosImagenActuales())
  const [ajustes, setAjustes] = useState(false)
  // El historial de esta imagen se guarda en el equipo: al reabrir la ventana siguen las versiones y los pasos.
  const clave = `recorte.editarIA.${proyecto.id}.${medio.id}`
  const [hist, setHist] = useState<Historial>(() => leerHistorial(clave, medio.id, (proyecto.medios ?? []).map((m) => m.id)))
  const { versiones, pasos, pos } = hist
  const actual = pasos[pos]
  const setVersiones = (f: (v: string[]) => string[]) => setHist((h) => ({ ...h, versiones: f(h.versiones) }))
  /** Ir a una versión: queda como un paso nuevo (lo que había «adelante» se descarta, como en cualquier editor). */
  const ir = (id: string) => setHist((h) => (h.pasos[h.pos] === id ? h : { ...h, pasos: [...h.pasos.slice(0, h.pos + 1), id], pos: h.pos + 1 }))
  const deshacer = () => setHist((h) => (h.pos > 0 ? { ...h, pos: h.pos - 1 } : h))
  const rehacer = () => setHist((h) => (h.pos < h.pasos.length - 1 ? { ...h, pos: h.pos + 1 } : h))
  useEffect(() => {
    try {
      localStorage.setItem(clave, JSON.stringify(hist))
    } catch {
      /* sin espacio: no pasa nada, solo no se recuerda */
    }
  }, [clave, hist])
  const [comparando, setComparando] = useState(false)
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  const [flow, setFlow] = useState<EstadoFlow | null>(null)

  useEffect(() => {
    void window.recorte
      .flowEstado()
      .then((e) => {
        setFlow(e)
        ponerModelosImagen(e.modelosImagen)
        setModelos(modelosImagenActuales())
        setModelo(modeloImagenPrecision())
      })
      .catch(() => {})
  }, [])

  const imagenes = (proyecto.medios ?? []).filter((m) => m.tipo === 'imagen')
  const otras = imagenes.filter((m) => m.id !== actual)
  const sinCuentas = flow !== null && flow.cuentas.length === 0
  const sinDerechos = flow !== null && flow.cuentas.length > 0 && flow.derechos !== true
  const sinFlow = sinCuentas || sinDerechos
  const pedido = pedidoDeImagen(herramienta, { cambio, objeto, nuevo, color, estilo })
  const url = (id: string) => mediaUrl(proyecto.id, `medio/${id}`)
  const alternar = (id: string) => setGuias((g) => (g.includes(id) ? g.filter((x) => x !== id) : g.length + 1 < MAX_REFERENCIAS_IMAGEN ? [...g, id] : g))

  async function hacer(accion: () => Promise<string>) {
    setTrabajando(true)
    setError('')
    try {
      const r = await accion()
      onAviso(r)
      const id = idEditada(r)
      if (id) {
        setVersiones((v) => (v.includes(id) ? v : [...v, id]))
        ir(id)
        setCambio('')
        setObjeto('')
        setNuevo('')
      }
    } catch (e) {
      setError(sinPrefijo(e))
    } finally {
      setTrabajando(false)
    }
  }

  const capas = herramienta === 'capas'
  const separar = () =>
    void hacer(async () => {
      const r = await window.recorte.efectosSepararCapas(proyecto.id, actual, { elementos, poner })
      setVersiones((v) => [...v, ...idsDeCapas(r).filter((id) => !v.includes(id))])
      return r
    })
  const generar = () => {
    if (trabajando || sinFlow) return
    if (capas) return separar()
    if (!pedido) return
    void hacer(() => window.recorte.efectosEditarImagen(proyecto.id, actual, { cambio: pedido, conservar, sinFondo, guias: guias.filter((g) => g !== actual), modelo }))
  }
  const quitarFondo = () => void hacer(() => window.recorte.efectosQuitarFondo(proyecto.id, actual))
  const alPulsarEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      generar()
    }
  }
  const campo = (valor: string, poner: (v: string) => void, texto: string, enfocar = false) => (
    <input className="ia-campo" value={valor} maxLength={600} placeholder={texto} aria-label={texto} onChange={(e) => poner(e.target.value)} onKeyDown={alPulsarEnter} disabled={trabajando} autoFocus={enfocar} />
  )
  const alTeclado = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !trabajando) return onCerrar()
    const enCampo = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
    if (!(e.ctrlKey || e.metaKey) || enCampo || trabajando) return
    const k = e.key.toLowerCase()
    if (k === 'z' && !e.shiftKey) (e.preventDefault(), deshacer())
    else if (k === 'y' || (k === 'z' && e.shiftKey)) (e.preventDefault(), rehacer())
  }
  const info = HERRAMIENTAS_IMAGEN.find((h) => h.id === herramienta)!

  return (
    <div className="ia-fondo" role="dialog" aria-modal="true" aria-labelledby="eim-titulo">
      <div className="ef-ventana ia-estudio" onKeyDown={alTeclado}>
        <header className="ia-cabeza">
          <h2 id="eim-titulo">
            <Icon name="sparkles" size={15} /> Editar con IA
          </h2>
          <span className="ia-nombre">{imagenes.find((m) => m.id === actual)?.nombre ?? medio.nombre}</span>
          <button className="ia-icono" onClick={deshacer} disabled={trabajando || pos === 0} aria-label="Deshacer" title="Deshacer (Ctrl+Z)">
            <Icon name="undo" size={16} />
          </button>
          <button className="ia-icono" onClick={rehacer} disabled={trabajando || pos >= pasos.length - 1} aria-label="Rehacer" title="Rehacer (Ctrl+Y)">
            <Icon name="redo" size={16} />
          </button>
          <button className="ia-icono" onClick={() => ir(medio.id)} disabled={trabajando || actual === medio.id} aria-label="Volver a la original" title="Volver a la original">
            <Icon name="image" size={16} />
          </button>
          <button className="ia-icono" onClick={onCerrar} disabled={trabajando} aria-label="Cerrar" title="Cerrar (Esc)">
            <Icon name="x" size={16} />
          </button>
        </header>

        <nav className="ia-herramientas" aria-label="Herramientas">
          {HERRAMIENTAS_IMAGEN.map((h) => (
            <button key={h.id} className={herramienta === h.id ? 'on' : ''} onClick={() => setHerramienta(h.id)} disabled={trabajando} aria-pressed={herramienta === h.id}>
              <Icon name={h.icono} size={18} />
              <span>{h.nombre}</span>
            </button>
          ))}
          <button className="ia-separado" onClick={quitarFondo} disabled={trabajando} title="Deja solo el sujeto, sin fondo, con Nano Banana 3 (tu cuenta de Flow, sin créditos). Si Flow no puede, se hace en tu equipo.">
            <Icon name="scissors" size={18} />
            <span>Quitar fondo</span>
          </button>
        </nav>

        <main className="ia-lienzo">
          <div className={`ia-imagen${trabajando ? ' creando' : ''}`}>
            <img key={comparando ? medio.id : actual} src={url(comparando ? medio.id : actual)} alt="" draggable={false} />
          </div>
          {actual !== medio.id && (
            <button className="ia-comparar" onPointerDown={() => setComparando(true)} onPointerUp={() => setComparando(false)} onPointerLeave={() => setComparando(false)}>
              <Icon name="ojo" size={13} /> Mantén para ver la original
            </button>
          )}
        </main>

        <aside className="ia-versiones" aria-label="Versiones">
          {versiones.map((id, i) => (
            <button key={id} className={actual === id ? 'on' : ''} onClick={() => ir(id)} disabled={trabajando} title={i === 0 ? 'Original' : `Versión ${i}`}>
              <img src={url(id)} alt={i === 0 ? 'Original' : `Versión ${i}`} draggable={false} />
            </button>
          ))}
        </aside>

        <footer className="ia-pie">
          {(sinFlow || error) && (
            <p className="ia-aviso" role="alert">
              {error || (sinCuentas ? 'Conecta una cuenta de Google Flow en Ajustes → Google Flow.' : 'En Ajustes → Google Flow confirma que tienes los derechos de lo que mandas a Flow.')}
            </p>
          )}

          {ajustes && (
            <div className="ia-ajustes">
              <label>
                <span>No tocar</span>
                {campo(conservar, setConservar, 'La cara y el peinado')}
              </label>
              <label className="ia-check">
                <input type="checkbox" checked={sinFondo} onChange={(e) => setSinFondo(e.target.checked)} disabled={trabajando} /> Entregar sin fondo (transparente)
              </label>
              {modelos.length > 1 && (
                <label>
                  <span>Modelo</span>
                  <select className="ia-campo" value={modelo} onChange={(e) => setModelo(e.target.value)} disabled={trabajando}>
                    {modelos.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
              )}
              {otras.length > 0 && (
                <div>
                  <span>Imágenes de guía</span>
                  <div className="ia-guias">
                    {otras.map((m) => (
                      <button key={m.id} className={guias.includes(m.id) ? 'on' : ''} onClick={() => alternar(m.id)} disabled={trabajando} title={m.nombre} aria-pressed={guias.includes(m.id)}>
                        <img src={url(m.id)} alt={m.nombre} loading="lazy" decoding="async" draggable={false} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {herramienta === 'estilo' && (
            <div className="ia-estilos">
              {ESTILOS_IMAGEN.map((e) => (
                <button key={e.id} className={estilo === e.id ? 'on' : ''} onClick={() => setEstilo(estilo === e.id ? '' : e.id)} disabled={trabajando}>
                  <i style={{ background: e.muestra }} />
                  {e.nombre}
                </button>
              ))}
            </div>
          )}

          {capas && (
            <label className="ia-poner">
              <input type="checkbox" checked={poner} onChange={(e) => setPoner(e.target.checked)} disabled={trabajando} /> Ponerlas en la línea de tiempo, una pista por capa
            </label>
          )}

          <div className="ia-barra" key={herramienta}>
            {capas && campo(elementos, setElementos, info.ayuda, true)}
            {herramienta === 'editar' && (
              <textarea className="ia-campo" rows={2} maxLength={1500} value={cambio} onChange={(e) => setCambio(e.target.value)} onKeyDown={alPulsarEnter} disabled={trabajando} placeholder={info.ayuda} aria-label={info.ayuda} autoFocus />
            )}
            {herramienta === 'quitar' && campo(objeto, setObjeto, info.ayuda, true)}
            {herramienta === 'color' && (
              <>
                {campo(objeto, setObjeto, info.ayuda, true)}
                <input type="color" className="ia-color" value={color} onChange={(e) => setColor(e.target.value)} disabled={trabajando} aria-label="Color nuevo" />
              </>
            )}
            {herramienta === 'texto' && (
              <>
                {campo(objeto, setObjeto, info.ayuda, true)}
                <span className="ia-flecha">→</span>
                {campo(nuevo, setNuevo, 'Texto nuevo')}
              </>
            )}
            {herramienta === 'estilo' && campo(cambio, setCambio, info.ayuda)}
            <button className={`ia-icono${ajustes ? ' on' : ''}`} onClick={() => setAjustes(!ajustes)} aria-label="Más opciones" aria-expanded={ajustes} title="Más opciones">
              <Icon name="sliders" size={16} />
            </button>
            <button className="ia-enviar" onClick={generar} disabled={trabajando || sinFlow || (!capas && !pedido)} aria-label={capas ? 'Separar en capas' : 'Crear imagen'} title={capas ? 'Separar en capas (Enter)' : 'Crear imagen (Enter)'}>
              <Icon name="enviar" size={17} />
            </button>
          </div>
          <p className="ia-nota">{trabajando ? (capas ? 'Separando las capas… puede tardar un minuto' : 'Creando la imagen…') : 'Cada resultado es una imagen nueva en tu biblioteca y tu historial se guarda: puedes deshacer, rehacer o volver a la original.'}</p>
        </footer>
      </div>
    </div>
  )
}
