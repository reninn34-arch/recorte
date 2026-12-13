import { useEffect, useRef, useState } from 'react'
import { COSTO_CLIP, type Creacion } from '../../../shared/creacion'
import { COLORES_ZONA, ESTILOS_IMAGEN, pedidoDeZonas, type Zona } from '../../../shared/editarimagen'
import { ELEMENTOS_CAPAS, pedidoDeElemento, pedidoDeFondo } from '../../../shared/capasimagen'
import { MAX_TOMAS, PLANOS_TOMA, pedidoDeToma, planosDe } from '../../../shared/tomasimagen'
import { modeloImagenPrecision } from '../../../shared/flow'
import { MAX_REFERENCIAS_CREACION, quitarTrabajo, type GrupoMedios } from '../../../shared/mediosgenerados'
import type { IconName } from '../Icons'
import { Icon } from '../Icons'
import { mediaUrl } from '../media'

type Herramienta = 'editar' | 'zonas' | 'combinar' | 'estilo' | 'capas' | 'tomas'

const HERRAMIENTAS: { id: Herramienta; nombre: string; icono: IconName; ayuda: string }[] = [
  { id: 'editar', nombre: 'Editar', icono: 'sparkles', ayuda: 'Describe el cambio: «pon luz cálida de atardecer»' },
  { id: 'zonas', nombre: 'Seleccionar', icono: 'seleccion', ayuda: 'Arrastra sobre la imagen para marcar hasta 5 zonas' },
  { id: 'combinar', nombre: 'Combinar', icono: 'copy', ayuda: 'Elige o sube imágenes y di qué tomar de ellas: «pon la taza de la segunda imagen sobre la mesa»' },
  { id: 'estilo', nombre: 'Estilo', icono: 'image', ayuda: 'Elige un estilo y añade un detalle si quieres' },
  { id: 'capas', nombre: 'Capas', icono: 'layers', ayuda: 'Todo (personas, objetos, textos) o di cuáles: «la taza, el título»' },
  { id: 'tomas', nombre: 'Tomas', icono: 'film', ayuda: 'Planos de cámara de la misma escena: déjalo vacío o di cuáles («cenital, primer plano»)' }
]

const sinPrefijo = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
type Caja = { x: number; y: number; w: number; h: number }
const estiloCaja = (c: Caja): React.CSSProperties => ({ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` })

/**
 * El estudio de una imagen del video, con el mismo aspecto que «Editar con IA» del editor: la imagen manda, las herramientas
 * a la izquierda, las versiones a la derecha y la barra de pedido abajo. Cada resultado es una versión nueva de la imagen
 * (o una imagen nueva, en Capas y Tomas); «Rehacer su clip» hace solo el clip de esa imagen, con su costo a la vista.
 */
export function EstudioImagenCreacion({
  creacion: c,
  grupo,
  otros,
  ocupado,
  recargar,
  onUsar,
  onCerrar
}: {
  creacion: Creacion
  grupo: GrupoMedios
  /** Las demás imágenes del video, para usarlas de referencia. */
  otros: GrupoMedios[]
  ocupado: boolean
  recargar: () => Promise<void>
  onUsar: (texto: string) => Promise<unknown>
  onCerrar: () => void
}) {
  const [herramienta, setHerramienta] = useState<Herramienta>('editar')
  const [cambio, setCambio] = useState('')
  const [estilo, setEstilo] = useState('')
  const [planos, setPlanos] = useState('')
  const [elementos, setElementos] = useState('')
  const [zonas, setZonas] = useState<Zona[]>([])
  const [marca, setMarca] = useState<Caja | null>(null)
  const inicioMarca = useRef<{ x: number; y: number } | null>(null)
  const foto = useRef<HTMLImageElement>(null)
  const archivo = useRef<HTMLInputElement>(null)
  // Las imágenes de referencia: otras del video y las que subes tú.
  const [refs, setRefs] = useState<string[]>([])
  const [propias, setPropias] = useState<string[]>([])
  const [trabajando, setTrabajando] = useState(false)
  const [nota, setNota] = useState('')
  const [error, setError] = useState('')
  const [elegida, setElegida] = useState(grupo.versiones.at(-1)!.archivo)
  const [familiaIdx, setFamiliaIdx] = useState(0)
  const [comparando, setComparando] = useState(false)

  const versiones = grupo.versiones
  const iVersion = Math.max(0, versiones.findIndex((v) => v.archivo === elegida))
  const familia = grupo.familias[Math.min(familiaIdx, grupo.familias.length - 1)]
  const clipActual = familia?.at(-1)
  const clipDesfasado = Boolean(clipActual && !clipActual.referencias.includes(elegida))
  const url = (r: string) => mediaUrl(`c-${c.id}`, r)
  const costoClip = c.flow?.modeloVideo ? COSTO_CLIP[c.flow.modeloVideo] : undefined
  const libre = !ocupado && !trabajando
  const info = HERRAMIENTAS.find((h) => h.id === herramienta)!
  const enZonas = herramienta === 'zonas'
  const marcando = enZonas && libre && !comparando

  // Si la versión elegida desaparece (se recargó la lista), vuelve a la última.
  useEffect(() => {
    if (!versiones.some((v) => v.archivo === elegida)) setElegida(versiones.at(-1)!.archivo)
  }, [versiones, elegida])
  const teclas = useRef<(e: KeyboardEvent) => void>(() => {})
  teclas.current = (e) => {
    if (e.key === 'Escape' && !trabajando) onCerrar()
  }
  useEffect(() => {
    const oir = (e: KeyboardEvent) => teclas.current(e)
    window.addEventListener('keydown', oir)
    return () => window.removeEventListener('keydown', oir)
  }, [])

  const conReferencias = (pedido: string) => (refs.length ? `${pedido} Las demás imágenes son de referencia: toma de ellas solo lo que pide el cambio.` : pedido)
  const modelo = modeloImagenPrecision()

  /** Una versión nueva de la imagen que se ve (queda elegida). */
  async function nuevaVersion(prompt: string, extra: { zonas?: Zona[] } = {}) {
    const nueva = await window.recorte.creacionRehacerMedio(c.id, {
      tipo: 'imagen',
      prompt,
      referencias: [elegida, ...refs],
      versionDe: grupo.raiz.archivo,
      modelo,
      ...extra
    })
    await recargar()
    setElegida(nueva.archivo)
  }
  /** Imágenes nuevas a partir de la que se ve (tomas, capas): cada una es una imagen aparte, una tras otra. */
  async function imagenesNuevas(prompts: string[], texto: string) {
    for (let i = 0; i < prompts.length; i++) {
      setNota(`${texto} ${i + 1} de ${prompts.length}…`)
      await window.recorte.creacionRehacerMedio(c.id, { tipo: 'imagen', prompt: prompts[i], referencias: [elegida], modelo })
      await recargar()
    }
  }
  async function hacer(accion: () => Promise<void>, texto: string) {
    if (!libre) return
    setTrabajando(true)
    setNota(texto)
    setError('')
    try {
      await accion()
    } catch (e) {
      setError(sinPrefijo(e))
      await recargar()
    } finally {
      setTrabajando(false)
      setNota('')
    }
  }

  const listaPlanos = planos.split(/[,;\n]/).filter((x) => x.trim())
  const planoElegido = (nombre: string) => planos.split(/[,;\n]/).some((x) => x.trim().toLowerCase() === nombre.toLowerCase())
  const alternarPlano = (nombre: string) =>
    setPlanos((t) => {
      const l = t.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)
      return (l.some((x) => x.toLowerCase() === nombre.toLowerCase()) ? l.filter((x) => x.toLowerCase() !== nombre.toLowerCase()) : [...l, nombre]).join(', ')
    })
  const estiloElegido = ESTILOS_IMAGEN.find((e) => e.id === estilo)
  const pedidoEstilo = estiloElegido ? `Vuelve toda la imagen una ${estiloElegido.pedido}, con la misma composición y los mismos sujetos${cambio.trim() ? `. ${cambio.trim()}` : ''}` : ''
  const listo =
    herramienta === 'capas' ||
    (herramienta === 'tomas' && listaPlanos.length <= MAX_TOMAS) ||
    (enZonas ? Boolean(pedidoDeZonas(zonas)) : herramienta === 'estilo' ? Boolean(pedidoEstilo) : Boolean(cambio.trim()))

  const generar = () => {
    if (!libre || !listo) return
    if (herramienta === 'capas') {
      const lista = (elementos.trim() ? elementos.split(',').map((x) => x.trim()).filter(Boolean) : ELEMENTOS_CAPAS).slice(0, 6)
      return void hacer(() => imagenesNuevas([...lista.map(pedidoDeElemento), pedidoDeFondo(lista)], 'Separando la capa'), 'Separando las capas… puede tardar un minuto')
    }
    if (herramienta === 'tomas') return void hacer(() => imagenesNuevas(planosDe(planos).map((p) => pedidoDeToma(p.pedido)), 'Sacando la toma'), 'Sacando las tomas… puede tardar un minuto')
    if (enZonas) {
      const z = zonas
      return void hacer(async () => {
        await nuevaVersion(`Edita la primera imagen: ${pedidoDeZonas(z)}. Conserva todo lo demás igual (composición, encuadre, personas, luz y colores que no se mencionan).`, { zonas: z })
        setZonas([])
      }, 'Creando la imagen… con Nano Banana 3 puede tardar uno o dos minutos')
    }
    const pedido = herramienta === 'estilo' ? pedidoEstilo : cambio.trim()
    void hacer(async () => {
      await nuevaVersion(conReferencias(`Edita la primera imagen: ${pedido}. Conserva igual la composición, los sujetos y todo lo que el cambio no mencione.`))
      setCambio('')
      setEstilo('')
    }, 'Creando la imagen… con Nano Banana 3 puede tardar uno o dos minutos')
  }

  const rehacerClip = () => {
    if (!clipActual || !familia) return
    const origen = familia[0]
    // Las demás referencias del clip se conservan, en su orden: solo la de esta imagen pasa a la elegida.
    const enGrupo = new Set(versiones.map((v) => v.archivo))
    let puesta = false
    const referencias = origen.referencias.flatMap((r) => (enGrupo.has(r) ? (puesta ? [] : ((puesta = true), [elegida])) : [r]))
    void hacer(async () => {
      await window.recorte.creacionRehacerMedio(c.id, { tipo: 'clip', prompt: origen.prompt, referencias: puesta ? referencias : [...referencias, elegida], versionDe: origen.archivo })
      await recargar()
    }, 'Rehaciendo el clip con Flow… el resto del video no se toca')
  }

  const hayCambio = elegida !== grupo.raiz.archivo || Boolean(familia && clipActual && familia.length > 1 && clipActual.referencias.includes(elegida))
  const usar = async () => {
    const cambios: string[] = []
    if (elegida !== grupo.raiz.archivo) cambios.push(`la imagen ${quitarTrabajo(grupo.raiz.archivo)} ahora es ${quitarTrabajo(elegida)}`)
    // Solo el clip hecho con la imagen elegida: uno hecho con otra versión no va con esta.
    if (familia && clipActual && familia.length > 1 && clipActual.referencias.includes(elegida)) cambios.push(`su clip ${quitarTrabajo(familia[0].archivo)} ahora es ${quitarTrabajo(clipActual.archivo)}`)
    if (!cambios.length) return
    const hay = Boolean(c.agente?.resultado)
    await onUsar(`${hay ? 'Cambia esto en el video y vuélvelo a armar' : 'Cambia esto en el plan'}, sin tocar lo demás: ${cambios.join('; ')}. Ya están generados, no los generes otra vez.`)
    onCerrar()
  }

  // Marcar zonas con el ratón sobre la imagen.
  const punto = (e: React.PointerEvent) => {
    const r = foto.current!.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }
  const cajaDe = (a: { x: number; y: number }, b: { x: number; y: number }): Caja => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })
  const empezar = (e: React.PointerEvent) => {
    if (!marcando || e.button !== 0 || zonas.length >= COLORES_ZONA.length) return
    e.currentTarget.setPointerCapture(e.pointerId)
    inicioMarca.current = punto(e)
    setMarca({ ...inicioMarca.current, w: 0, h: 0 })
  }
  const arrastrar = (e: React.PointerEvent) => {
    if (inicioMarca.current) setMarca(cajaDe(inicioMarca.current, punto(e)))
  }
  const soltar = (e: React.PointerEvent) => {
    if (!inicioMarca.current) return
    const caja = cajaDe(inicioMarca.current, punto(e))
    inicioMarca.current = null
    setMarca(null)
    if (caja.w > 0.02 && caja.h > 0.02) setZonas((z) => [...z, { ...caja, accion: 'editar', texto: '', color: '#c9f26a' }])
  }

  const alternarRef = (a: string) => setRefs((r) => (r.includes(a) ? r.filter((x) => x !== a) : r.length < MAX_REFERENCIAS_CREACION ? [...r, a] : r))
  async function subirReferencias(files: FileList | null) {
    const rutas = [...(files ?? [])].map((f) => window.recorte.rutaDeArchivo(f)).filter((r): r is string => Boolean(r))
    if (!rutas.length) return
    setError('')
    try {
      const nuevas = await window.recorte.creacionAgregarReferencia(c.id, rutas)
      setPropias((p) => [...p, ...nuevas])
      setRefs((r) => [...r, ...nuevas].slice(0, MAX_REFERENCIAS_CREACION))
    } catch (e) {
      setError(sinPrefijo(e))
    }
  }
  const candidatas = [...otros.map((g) => g.versiones.at(-1)!.archivo), ...propias]

  const alPulsarEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      generar()
    }
  }
  const campo = (valor: string, cambiar: (v: string) => void, ayuda: string) => (
    <input className="ia-campo" value={valor} onChange={(e) => cambiar(e.target.value)} onKeyDown={alPulsarEnter} disabled={trabajando} placeholder={ayuda} aria-label={ayuda} />
  )

  return (
    <div className="ia-fondo" role="dialog" aria-modal="true" aria-labelledby="eic-titulo">
      <div className="ef-ventana ia-estudio">
        <header className="ia-cabeza">
          <h2 id="eic-titulo">
            <Icon name="sparkles" size={15} /> Imagen del video
          </h2>
          <span className="ia-nombre">{quitarTrabajo(elegida)}</span>
          <button className="ia-icono" onClick={() => setElegida(versiones[iVersion - 1].archivo)} disabled={trabajando || iVersion === 0} aria-label="Versión anterior" title="Versión anterior">
            <Icon name="undo" size={16} />
          </button>
          <button className="ia-icono" onClick={() => setElegida(versiones[iVersion + 1].archivo)} disabled={trabajando || iVersion >= versiones.length - 1} aria-label="Versión siguiente" title="Versión siguiente">
            <Icon name="redo" size={16} />
          </button>
          <button className="ia-icono" onClick={() => setElegida(grupo.raiz.archivo)} disabled={trabajando || elegida === grupo.raiz.archivo} aria-label="Volver a la original" title="Volver a la original">
            <Icon name="image" size={16} />
          </button>
          <button className="ia-poner-linea" onClick={() => void usar()} disabled={!libre || !hayCambio} title="Le dice al agente qué imagen y qué clip cambiaron para que los ponga en el video">
            <Icon name="check" size={14} /> Usar en el video
          </button>
          <button className="ia-icono" onClick={onCerrar} disabled={trabajando} aria-label="Cerrar" title="Cerrar (Esc)">
            <Icon name="x" size={16} />
          </button>
        </header>

        <nav className="ia-herramientas" aria-label="Herramientas">
          {HERRAMIENTAS.map((h) => (
            <button key={h.id} className={herramienta === h.id ? 'on' : ''} onClick={() => setHerramienta(h.id)} disabled={trabajando} aria-pressed={herramienta === h.id}>
              <Icon name={h.icono} size={18} />
              <span>{h.nombre}</span>
            </button>
          ))}
        </nav>

        <main className="ia-lienzo">
          <div className={`ia-imagen${trabajando ? ' creando' : ''}`}>
            <div className={`ia-marco${marcando ? ' marcando' : ''}${trabajando ? ' creando' : ''}`} onPointerDown={empezar} onPointerMove={arrastrar} onPointerUp={soltar}>
              <img ref={foto} key={comparando ? grupo.raiz.archivo : elegida} src={url(comparando ? grupo.raiz.archivo : elegida)} alt="" draggable={false} />
              {!comparando &&
                enZonas &&
                zonas.map((z, i) => (
                  <span key={i} className="ia-zona" style={{ ...estiloCaja(z), borderColor: COLORES_ZONA[i].hex }}>
                    <b style={{ background: COLORES_ZONA[i].hex }}>{i + 1}</b>
                  </span>
                ))}
              {marca && <span className="ia-zona" style={estiloCaja(marca)} />}
            </div>
          </div>
          {elegida !== grupo.raiz.archivo && (
            <button className="ia-comparar" onPointerDown={() => setComparando(true)} onPointerUp={() => setComparando(false)} onPointerLeave={() => setComparando(false)}>
              <Icon name="ojo" size={13} /> Mantén para ver la original
            </button>
          )}
          {clipActual && (
            <div className="ia-clip">
              <video key={clipActual.archivo} src={url(clipActual.archivo)} controls muted playsInline preload="metadata" />
              {grupo.familias.length > 1 && (
                <div className="ia-clip-fam">
                  {grupo.familias.map((f, i) => (
                    <button key={f[0].id} className={f === familia ? 'on' : ''} onClick={() => setFamiliaIdx(i)}>
                      Clip {i + 1}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>

        <aside className="ia-versiones" aria-label="Versiones">
          {versiones.map((v, i) => (
            <button key={v.id} className={elegida === v.archivo ? 'on' : ''} onClick={() => setElegida(v.archivo)} disabled={trabajando} title={i === 0 ? 'Original' : `Versión ${i}`}>
              <img src={url(v.archivo)} alt={i === 0 ? 'Original' : `Versión ${i}`} draggable={false} />
            </button>
          ))}
        </aside>

        <footer className="ia-pie">
          {error && (
            <p className="ia-aviso" role="alert">
              {error}
            </p>
          )}

          {clipActual && clipDesfasado && !trabajando && (
            <div className="ia-clip-aviso">
              <span>La imagen cambió y el clip todavía usa la anterior.</span>
              <button className="ia-extraer" onClick={rehacerClip} disabled={!libre}>
                Rehacer su clip{costoClip ? ` (≈ ${costoClip} créditos)` : ''}
              </button>
            </div>
          )}

          {(herramienta === 'combinar' || refs.length > 0) && (
            <div className="ia-guias ia-guias-centro">
              {candidatas.map((a) => (
                <button key={a} className={refs.includes(a) ? 'on' : ''} onClick={() => alternarRef(a)} disabled={trabajando} aria-pressed={refs.includes(a)} title="Usarla de referencia">
                  <img src={url(a)} alt="" loading="lazy" draggable={false} />
                </button>
              ))}
              <button className="ia-subir" onClick={() => archivo.current?.click()} disabled={trabajando} title="Subir una imagen tuya de referencia">
                <Icon name="plus" size={16} />
              </button>
              <input ref={archivo} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { void subirReferencias(e.target.files); e.target.value = '' }} />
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
                  <select className="ia-campo" value={z.accion} onChange={(e) => setZonas((v) => v.map((x, j) => (j === i ? { ...x, accion: e.target.value as Zona['accion'] } : x)))} disabled={trabajando} aria-label={`Qué hacer en la zona ${i + 1}`}>
                    <option value="editar">Cambiar</option>
                    <option value="color">Color</option>
                    <option value="quitar">Borrar</option>
                  </select>
                  {campo(z.texto, (v) => setZonas((l) => l.map((x, j) => (j === i ? { ...x, texto: v } : x))), z.accion === 'editar' ? '¿Qué cambia aquí?' : '¿Qué es? (opcional)')}
                  {z.accion === 'color' && <input type="color" className="ia-color" value={z.color} onChange={(e) => setZonas((l) => l.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} disabled={trabajando} aria-label="Color nuevo" />}
                  <button className="ia-icono" onClick={() => setZonas((v) => v.filter((_, j) => j !== i))} disabled={trabajando} aria-label={`Quitar la zona ${i + 1}`} title="Quitar esta zona">
                    <Icon name="x" size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {herramienta === 'tomas' && (
            <div className="ia-estilos">
              {PLANOS_TOMA.map((p) => (
                <button key={p.id} className={planoElegido(p.nombre) ? 'on' : ''} onClick={() => alternarPlano(p.nombre)} disabled={trabajando || (listaPlanos.length >= MAX_TOMAS && !planoElegido(p.nombre))} aria-pressed={planoElegido(p.nombre)}>
                  {p.nombre}
                </button>
              ))}
            </div>
          )}

          <div className="ia-barra" key={herramienta}>
            {herramienta === 'capas' && campo(elementos, setElementos, info.ayuda)}
            {herramienta === 'tomas' && campo(planos, setPlanos, info.ayuda)}
            {(herramienta === 'editar' || herramienta === 'combinar' || herramienta === 'estilo') && (
              <textarea className="ia-campo" rows={2} maxLength={1500} value={cambio} onChange={(e) => setCambio(e.target.value)} onKeyDown={alPulsarEnter} disabled={trabajando} placeholder={info.ayuda} aria-label={info.ayuda} autoFocus />
            )}
            {enZonas && <span className="ia-pista">{zonas.length ? `Aplica ${zonas.length === 1 ? 'el cambio' : `los ${zonas.length} cambios`} con la flecha` : info.ayuda}</span>}
            {herramienta !== 'combinar' && herramienta !== 'capas' && herramienta !== 'tomas' && (
              <button className={`ia-icono${refs.length ? ' on' : ''}`} onClick={() => setHerramienta('combinar')} disabled={trabajando} aria-label="Imágenes de referencia" title="Imágenes de referencia">
                <Icon name="paperclip" size={16} />
              </button>
            )}
            <button className="ia-enviar" onClick={generar} disabled={!libre || !listo} aria-label={herramienta === 'capas' ? 'Separar en capas' : herramienta === 'tomas' ? 'Sacar tomas' : 'Crear imagen'} title={herramienta === 'capas' ? 'Separar en capas (Enter)' : herramienta === 'tomas' ? 'Sacar tomas (Enter)' : 'Crear imagen (Enter)'}>
              <Icon name="enviar" size={17} />
            </button>
          </div>
          <p className="ia-nota">{trabajando ? nota : herramienta === 'capas' || herramienta === 'tomas' ? 'Cada resultado sale como una imagen nueva del video.' : 'Cada cambio es una versión nueva: puedes volver a cualquiera. El clip se rehace solo cuando tú lo pides.'}</p>
        </footer>
      </div>
    </div>
  )
}
