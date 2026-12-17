import { useEffect, useRef, useState } from 'react'
import { MAX_REFERENCIAS_IMAGEN, modelosImagenActuales, ponerModelosImagen, modeloImagenPrecision, type EstadoFlow } from '../../../shared/flow'
import { HERRAMIENTAS_IMAGEN, ESTILOS_IMAGEN, pedidoDeImagen, idEditada, COLORES_ZONA, pedidoDeZonas, pedidoDeExtraer, type HerramientaImagen, type Zona } from '../../../shared/editarimagen'
import { idsDeCapas } from '../../../shared/capasimagen'
import { MAX_TOMAS, PLANOS_TOMA, idsDeTomas } from '../../../shared/tomasimagen'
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

const PROPORCIONES = [
  { nombre: '9:16', r: 9 / 16 },
  { nombre: '4:5', r: 4 / 5 },
  { nombre: '1:1', r: 1 },
  { nombre: '16:9', r: 16 / 9 }
]
type Caja = { x: number; y: number; w: number; h: number }

const sinPrefijo = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))

/**
 * «Editar con IA»: el estudio de una imagen de la biblioteca. La imagen en grande, las herramientas al lado y una barra
 * de pedido abajo (Nano Banana en Google Flow). Cada resultado es una imagen nueva que se puede seguir editando; la
 * original no se toca. «Quitar fondo» usa Nano Banana 3 (sin Flow, el del equipo); recortar es siempre en el equipo.
 */
export function EditarImagenIA({ proyecto, medio, onCerrar, onAviso, onGuardar }: { onGuardar: () => boolean; proyecto: Project; medio: MedioProyecto; onCerrar: () => void; onAviso: (t: string) => void }) {
  const [herramienta, setHerramienta] = useState<HerramientaImagen>('editar')
  const [cambio, setCambio] = useState('')
  const [objeto, setObjeto] = useState('')
  const [nuevo, setNuevo] = useState('')
  const [color, setColor] = useState('#c9f26a')
  const [estilo, setEstilo] = useState('')
  const [elementos, setElementos] = useState('')
  const [planos, setPlanos] = useState('')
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
  const [zonas, setZonas] = useState<Zona[]>([])
  const [caja, setCaja] = useState<Caja | null>(null)
  const [marca, setMarca] = useState<Caja | null>(null)
  const inicioMarca = useRef<{ x: number; y: number } | null>(null)
  const foto = useRef<HTMLImageElement>(null)
  const [aviso, setAviso] = useState('')
  // Lo marcado es de la imagen que se ve y de la herramienta en uso.
  useEffect(() => {
    setZonas([])
    setCaja(null)
  }, [actual, herramienta])
  const [trabajando, setTrabajando] = useState(false)
  const [nota, setNota] = useState('')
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

  const notaDeCreacion = (m: string) => `Creando la imagen… con ${m || 'Nano Banana 3'} puede tardar uno o dos minutos`

  async function hacer(accion: () => Promise<string>, textoNota = '') {
    setNota(textoNota)
    setTrabajando(true)
    setError('')
    setAviso('')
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
        setAviso('Guardada en tu biblioteca como imagen nueva.')
      } else if (/^Puesta/.test(r)) setAviso(r)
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
  const tomas = herramienta === 'tomas'
  const sacarTomas = () =>
    void hacer(async () => {
      const r = await window.recorte.efectosTomas(proyecto.id, actual, { planos })
      setVersiones((v) => [...v, ...idsDeTomas(r).filter((id) => !v.includes(id))])
      return r
    }, 'Sacando las tomas… puede tardar un minuto')
  // Cada plano elegido se suma o se quita del campo, que además se puede escribir a mano.
  const alternarPlano = (nombre: string) =>
    setPlanos((t) => {
      const lista = t.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)
      return (lista.some((x) => x.toLowerCase() === nombre.toLowerCase()) ? lista.filter((x) => x.toLowerCase() !== nombre.toLowerCase()) : [...lista, nombre]).join(', ')
    })
  const cuantosPlanos = planos.split(/[,;\n]/).filter((x) => x.trim()).length
  const planoElegido = (nombre: string) => planos.split(/[,;\n]/).some((x) => x.trim().toLowerCase() === nombre.toLowerCase())
  const enZonas = herramienta === 'zonas'
  const enRecortar = herramienta === 'recortar'
  const listo = capas || (tomas && cuantosPlanos <= MAX_TOMAS) || (enZonas ? Boolean(pedidoDeZonas(zonas)) : enRecortar ? Boolean(caja) : Boolean(pedido))
  const necesitaFlow = !enRecortar
  const generar = () => {
    if (trabajando || !listo || (necesitaFlow && sinFlow)) return
    if (capas) return separar()
    if (tomas) return sacarTomas()
    if (enRecortar) return void hacer(() => window.recorte.efectosImagenLocal(proyecto.id, actual, 'recortar', caja!), 'Procesando la imagen…')
    const cambioFinal = enZonas ? pedidoDeZonas(zonas) : pedido
    void hacer(() => window.recorte.efectosEditarImagen(proyecto.id, actual, { cambio: cambioFinal, conservar, sinFondo, guias: guias.filter((g) => g !== actual), modelo, ...(enZonas ? { zonas } : {}) }), notaDeCreacion(modelo))
  }
  const extraer = () => {
    if (trabajando || sinFlow || !zonas.length) return
    void hacer(() => window.recorte.efectosEditarImagen(proyecto.id, actual, { cambio: pedidoDeExtraer(zonas), sinFondo: true, modelo, zonas, extraer: true }), notaDeCreacion(modelo))
  }
  // Antes de poner la imagen se guarda la línea de tiempo que se ve ahora: el guardado normal espera 700 ms y se perderían los últimos cambios.
  const ponerEnLinea = () =>
    void hacer(async () => {
      if (!onGuardar()) throw new Error('No pude guardar tus cambios antes de editar la imagen.')
      return window.recorte.efectosImagenLocal(proyecto.id, actual, 'poner')
    }, 'Poniendo la imagen en la línea de tiempo…')

  // Marcar con el ratón sobre la imagen (las zonas o la parte que se recorta).
  const punto = (e: React.PointerEvent) => {
    const r = foto.current!.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }
  const cajaDe = (a: { x: number; y: number }, b: { x: number; y: number }): Caja => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })
  const marcando = (enZonas || enRecortar) && !trabajando && !comparando
  const empezar = (e: React.PointerEvent) => {
    if (!marcando || e.button !== 0 || (enZonas && zonas.length >= COLORES_ZONA.length)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    inicioMarca.current = punto(e)
  }
  const arrastrar = (e: React.PointerEvent) => {
    if (inicioMarca.current) setMarca(cajaDe(inicioMarca.current, punto(e)))
  }
  const soltar = (e: React.PointerEvent) => {
    if (!inicioMarca.current) return
    const c = cajaDe(inicioMarca.current, punto(e))
    inicioMarca.current = null
    setMarca(null)
    if (c.w < 0.02 || c.h < 0.02) return
    if (enRecortar) setCaja(c)
    else setZonas((v) => [...v, { ...c, accion: 'editar', texto: '', color }])
  }
  const proporcion = (r: number) => {
    const img = foto.current
    if (!img?.naturalWidth) return
    const propia = img.naturalWidth / img.naturalHeight
    const w = Math.min(1, r / propia)
    const h = Math.min(1, propia / r)
    setCaja({ x: (1 - w) / 2, y: (1 - h) / 2, w, h })
  }
  const cambiarZona = (i: number, c: Partial<Zona>) => setZonas((v) => v.map((z, j) => (j === i ? { ...z, ...c } : z)))
  const gotero = async (i: number) => {
    const Ojo = (window as unknown as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper
    if (!Ojo) return
    const r = await new Ojo().open().catch(() => null)
    if (r) cambiarZona(i, { color: r.sRGBHex })
  }
  const estiloCaja = (c: Caja) => ({ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` })

  const quitarFondo = () => void hacer(() => window.recorte.efectosQuitarFondo(proyecto.id, actual), 'Quitando el fondo… con tu cuenta de Flow puede tardar uno o dos minutos; si Flow no puede, se hace en tu equipo')
  const alPulsarEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      generar()
    }
  }
  const campo = (valor: string, poner: (v: string) => void, texto: string, enfocar = false) => (
    <input className="ia-campo" value={valor} maxLength={600} placeholder={texto} aria-label={texto} onChange={(e) => poner(e.target.value)} onKeyDown={alPulsarEnter} disabled={trabajando} autoFocus={enfocar} />
  )
  const alTeclado = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !trabajando) return onCerrar()
    const enCampo = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
    if (!(e.ctrlKey || e.metaKey) || enCampo || trabajando) return
    const k = e.key.toLowerCase()
    if (k === 'z' && !e.shiftKey) (e.preventDefault(), deshacer())
    else if (k === 'y' || (k === 'z' && e.shiftKey)) (e.preventDefault(), rehacer())
  }
  // Esc y Ctrl+Z / Ctrl+Y se oyen en toda la ventana: al apagarse un botón, el foco se sale del estudio.
  const teclas = useRef(alTeclado)
  teclas.current = alTeclado
  useEffect(() => {
    const oir = (e: KeyboardEvent) => teclas.current(e)
    window.addEventListener('keydown', oir)
    return () => window.removeEventListener('keydown', oir)
  }, [])
  const info = HERRAMIENTAS_IMAGEN.find((h) => h.id === herramienta)!

  return (
    <div className="ia-fondo" role="dialog" aria-modal="true" aria-labelledby="eim-titulo">
      <div className="ef-ventana ia-estudio">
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
          <button className="ia-poner-linea" onClick={ponerEnLinea} disabled={trabajando} title="Pone esta imagen encima del video, desde el principio">
            <Icon name="plus" size={14} /> A la línea de tiempo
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
          <button className="ia-separado" onClick={quitarFondo} disabled={trabajando} title="Deja solo el sujeto, sin fondo, con el modelo de imagen de tu cuenta de Flow. Si Flow no puede, se hace en tu equipo.">
            <Icon name="scissors" size={18} />
            <span>Quitar fondo</span>
          </button>
        </nav>

        <main className="ia-lienzo">
          <div className={`ia-imagen${trabajando ? ' creando' : ''}`}>
            <div className={`ia-marco${marcando ? ' marcando' : ''}${trabajando ? ' creando' : ''}`} onPointerDown={empezar} onPointerMove={arrastrar} onPointerUp={soltar}>
              <img ref={foto} key={comparando ? medio.id : actual} src={url(comparando ? medio.id : actual)} alt="" draggable={false} />
              {!comparando &&
                enZonas &&
                zonas.map((z, i) => (
                  <span key={i} className="ia-zona" style={{ ...estiloCaja(z), borderColor: COLORES_ZONA[i].hex }}>
                    <b style={{ background: COLORES_ZONA[i].hex }}>{i + 1}</b>
                  </span>
                ))}
              {!comparando && enRecortar && caja && <span className="ia-corte" style={estiloCaja(caja)} />}
              {marca && <span className="ia-zona" style={estiloCaja(marca)} />}
            </div>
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
          {((sinFlow && necesitaFlow) || error) && (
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

          {enZonas && zonas.length > 0 && (
            <div className="ia-lista">
              {zonas.map((z, i) => (
                <div key={i} className="ia-fila">
                  <b style={{ background: COLORES_ZONA[i].hex }}>{i + 1}</b>
                  <select className="ia-campo" value={z.accion} onChange={(e) => cambiarZona(i, { accion: e.target.value as Zona['accion'] })} disabled={trabajando} aria-label={`Qué hacer en la zona ${i + 1}`}>
                    <option value="editar">Cambiar</option>
                    <option value="color">Color</option>
                    <option value="quitar">Borrar</option>
                  </select>
                  {campo(z.texto, (v) => cambiarZona(i, { texto: v }), z.accion === 'editar' ? '¿Qué cambia aquí?' : '¿Qué es? (opcional)', i === zonas.length - 1)}
                  {z.accion === 'color' && (
                    <>
                      <input type="color" className="ia-color" value={z.color} onChange={(e) => cambiarZona(i, { color: e.target.value })} disabled={trabajando} aria-label="Color nuevo" />
                      <button className="ia-icono" onClick={() => void gotero(i)} disabled={trabajando} aria-label="Tomar un color de la pantalla" title="Tomar un color de la pantalla">
                        <Icon name="gotero" size={15} />
                      </button>
                    </>
                  )}
                  <button className="ia-icono" onClick={() => setZonas((v) => v.filter((_, j) => j !== i))} disabled={trabajando} aria-label={`Quitar la zona ${i + 1}`} title="Quitar esta zona">
                    <Icon name="x" size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {enRecortar && (
            <div className="ia-estilos">
              {PROPORCIONES.map((p) => (
                <button key={p.nombre} onClick={() => proporcion(p.r)} disabled={trabajando}>
                  {p.nombre}
                </button>
              ))}
            </div>
          )}

          {tomas && (
            <div className="ia-estilos">
              {PLANOS_TOMA.map((p) => (
                <button key={p.id} className={planoElegido(p.nombre) ? 'on' : ''} onClick={() => alternarPlano(p.nombre)} disabled={trabajando || (cuantosPlanos >= MAX_TOMAS && !planoElegido(p.nombre))} aria-pressed={planoElegido(p.nombre)}>
                  {p.nombre}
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
            {tomas && campo(planos, setPlanos, info.ayuda, true)}
            {tomas && cuantosPlanos > MAX_TOMAS && <span className="ia-pista">Máximo {MAX_TOMAS} planos</span>}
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
            {(enZonas || enRecortar) && <span className="ia-pista">{enRecortar ? (caja ? 'Enter o la flecha para recortar' : info.ayuda) : zonas.length ? `Aplica ${zonas.length === 1 ? 'el cambio' : `los ${zonas.length} cambios`} con la flecha` : info.ayuda}</span>}
            {enZonas && (
              <button className="ia-extraer" onClick={extraer} disabled={trabajando || sinFlow || !zonas.length} title="Deja solo lo marcado, en su sitio y sin fondo">
                Extraer
              </button>
            )}
            <button className={`ia-icono${ajustes ? ' on' : ''}`} onClick={() => setAjustes(!ajustes)} aria-label="Más opciones" aria-expanded={ajustes} title="Más opciones">
              <Icon name="sliders" size={16} />
            </button>
            <button className="ia-enviar" onClick={generar} disabled={trabajando || !listo || (necesitaFlow && sinFlow)} aria-label={capas ? 'Separar en capas' : tomas ? 'Sacar tomas' : enRecortar ? 'Recortar' : 'Crear imagen'} title={capas ? 'Separar en capas (Enter)' : tomas ? 'Sacar tomas (Enter)' : enRecortar ? 'Recortar (Enter)' : 'Crear imagen (Enter)'}>
              <Icon name="enviar" size={17} />
            </button>
          </div>
          <p className="ia-nota">{trabajando ? (nota || (capas ? 'Separando las capas… puede tardar un minuto' : tomas ? 'Sacando las tomas… puede tardar un minuto' : 'Procesando la imagen…')) : aviso || 'Cada resultado es una imagen nueva en tu biblioteca y tu historial se guarda: puedes deshacer, rehacer o volver a la original.'}</p>
        </footer>
      </div>
    </div>
  )
}
