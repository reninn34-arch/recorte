import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { COSTO_CLIP, type Creacion, type MedioGenerado } from '../../../shared/creacion'
import { COLORES_ZONA, ESTILOS_IMAGEN, pedidoDeZonas, type Zona } from '../../../shared/editarimagen'
import { ELEMENTOS_CAPAS, pedidoDeElemento, pedidoDeFondo } from '../../../shared/capasimagen'
import { MAX_TOMAS, PLANOS_TOMA, pedidoDeToma, planosDe } from '../../../shared/tomasimagen'
import { modeloImagenPrecision } from '../../../shared/flow'
import { Icon } from '../Icons'
import { mediaUrl } from '../media'

/**
 * Las imágenes de Nano Banana de esta conversación, plegadas en el chat: eliges una, escribes el cambio puntual, se rehace
 * solo esa imagen y, si quieres, solo su clip. «Usar en el video» le dice al agente qué cambió para que lo ponga.
 */

interface Grupo {
  raiz: MedioGenerado
  versiones: MedioGenerado[]
  /** Los clips que salieron de esta imagen: cada familia es un clip original (el primero) y sus versiones. */
  familias: MedioGenerado[][]
}

const quitarTrabajo = (r: string) => r.replace(/^trabajo\//, '')
const sinFondoCero = (m: MedioGenerado) => m.versionDe === undefined

/** Agrupa lo generado: cada imagen con sus versiones y los clips que salieron de ella. */
export function agruparMedios(lista: MedioGenerado[]): Grupo[] {
  const imagenes = lista.filter((m) => m.tipo === 'imagen')
  const clips = lista.filter((m) => m.tipo === 'clip')
  const raices = imagenes.filter((m) => sinFondoCero(m) || !imagenes.some((o) => o.archivo === m.versionDe))
  return raices.map((raiz) => {
    const versiones = [raiz, ...imagenes.filter((m) => m !== raiz && m.versionDe === raiz.archivo)]
    const archivos = new Set(versiones.map((v) => v.archivo))
    const origen = clips.filter((k) => !k.versionDe && k.referencias.some((r) => archivos.has(r)))
    const familias = origen.map((o) => [o, ...clips.filter((k) => k.versionDe === o.archivo)])
    return { raiz, versiones, familias }
  })
}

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
  const [lista, setLista] = useState<MedioGenerado[]>([])
  const [abierto, setAbierto] = useState(false)
  const [raizId, setRaizId] = useState<string | null>(null)
  const [version, setVersion] = useState<Record<string, string>>({})
  // Qué clip original de la imagen se ve, se rehace y se manda (una imagen puede tener varios).
  const [familiaDe, setFamiliaDe] = useState<Record<string, number>>({})
  const [cambio, setCambio] = useState('')
  const [herramienta, setHerramienta] = useState<'editar' | 'zonas' | 'capas' | 'tomas'>('editar')
  const [zonas, setZonas] = useState<Zona[]>([])
  const [marca, setMarca] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const inicioMarca = useRef<{ x: number; y: number } | null>(null)
  const foto = useRef<HTMLImageElement>(null)
  const [planos, setPlanos] = useState('')
  const [elementos, setElementos] = useState('')
  const [avance, setAvance] = useState('')
  const [trabajando, setTrabajando] = useState<'imagen' | 'clip' | null>(null)
  const [error, setError] = useState('')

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
  const elegida = grupo ? (grupo.versiones.find((v) => v.archivo === version[grupo.raiz.archivo]) ?? grupo.versiones.at(-1)!) : null
  const familia = grupo ? (grupo.familias[Math.min(familiaDe[grupo.raiz.archivo] ?? 0, grupo.familias.length - 1)] ?? null) : null
  const clipActual = familia?.at(-1)
  // El clip usa la imagen que tenía al hacerse: si la elegida es otra, su clip está desfasado.
  const clipDesfasado = Boolean(grupo && elegida && clipActual && !clipActual.referencias.includes(elegida.archivo))
  const url = (r: string) => mediaUrl(`c-${c.id}`, r)
  const costoClip = c.flow?.modeloVideo ? COSTO_CLIP[c.flow.modeloVideo] : undefined
  const libre = !ocupado && trabajando === null

  async function rehacerImagen() {
    if (!grupo || !elegida || !cambio.trim() || !libre) return
    setTrabajando('imagen')
    setError('')
    try {
      const nueva = await window.recorte.creacionRehacerMedio(c.id, {
        tipo: 'imagen',
        prompt: `Edita la imagen de referencia: ${cambio.trim()}. Conserva igual la composición, los sujetos y todo lo que el cambio no mencione.`,
        referencias: [elegida.archivo],
        versionDe: grupo.raiz.archivo,
        modelo: modeloImagenPrecision()
      })
      await cargar()
      setVersion((v) => ({ ...v, [grupo.raiz.archivo]: nueva.archivo }))
      setCambio('')
    } catch (e) {
      setError(sinPrefijo(e))
    } finally {
      setTrabajando(null)
    }
  }

  async function rehacerClip() {
    if (!grupo || !elegida || !clipActual || !libre) return
    setTrabajando('clip')
    setError('')
    try {
      const origen = familia![0]
      // Las demás referencias del clip se conservan, en su orden: solo la de esta imagen pasa a la elegida.
      const enGrupo = new Set(grupo.versiones.map((v) => v.archivo))
      let puesta = false
      const referencias = origen.referencias.flatMap((r) => (enGrupo.has(r) ? (puesta ? [] : ((puesta = true), [elegida.archivo])) : [r]))
      await window.recorte.creacionRehacerMedio(c.id, {
        tipo: 'clip',
        prompt: origen.prompt,
        referencias: puesta ? referencias : [...referencias, elegida.archivo],
        versionDe: origen.archivo
      })
      await cargar()
    } catch (e) {
      setError(sinPrefijo(e))
    } finally {
      setTrabajando(null)
    }
  }

  /** Imágenes nuevas a partir de la elegida (tomas, capas): cada una es una imagen aparte en la rejilla, una tras otra. */
  async function sacarNuevas(prompts: string[], texto: string) {
    if (!grupo || !elegida || !libre || !prompts.length) return
    setTrabajando('imagen')
    setError('')
    try {
      for (let i = 0; i < prompts.length; i++) {
        setAvance(`${texto} ${i + 1} de ${prompts.length}…`)
        await window.recorte.creacionRehacerMedio(c.id, { tipo: 'imagen', prompt: prompts[i], referencias: [elegida.archivo], modelo: modeloImagenPrecision() })
        await cargar()
      }
    } catch (e) {
      setError(sinPrefijo(e))
      await cargar()
    } finally {
      setAvance('')
      setTrabajando(null)
    }
  }
  const sacarTomas = () => {
    const lista = planosDe(planos)
    void sacarNuevas(lista.map((p) => pedidoDeToma(p.pedido)), 'Sacando la toma')
  }
  const separarCapas = () => {
    const lista = (elementos.trim() ? elementos.split(',').map((x) => x.trim()).filter(Boolean) : ELEMENTOS_CAPAS).slice(0, 6)
    void sacarNuevas([...lista.map(pedidoDeElemento), pedidoDeFondo(lista)], 'Separando la capa')
  }
  async function aplicarZonas() {
    const pedido = pedidoDeZonas(zonas)
    if (!grupo || !elegida || !pedido || !libre) return
    setTrabajando('imagen')
    setError('')
    try {
      const nueva = await window.recorte.creacionRehacerMedio(c.id, {
        tipo: 'imagen',
        prompt: `Edita la primera imagen: ${pedido}. Conserva todo lo demás igual (composición, encuadre, personas, luz y colores que no se mencionan).`,
        referencias: [elegida.archivo],
        versionDe: grupo.raiz.archivo,
        modelo: modeloImagenPrecision(),
        zonas
      })
      await cargar()
      setVersion((v) => ({ ...v, [grupo.raiz.archivo]: nueva.archivo }))
      setZonas([])
    } catch (e) {
      setError(sinPrefijo(e))
    } finally {
      setTrabajando(null)
    }
  }
  // Marcar zonas con el ratón sobre la imagen (hasta 5, cada una con su cambio).
  const punto = (e: React.PointerEvent) => {
    const r = foto.current!.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }
  const cajaDe = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })
  const marcando = herramienta === 'zonas' && libre

  async function usar() {
    if (!grupo || !elegida || !libre) return
    const cambios: string[] = []
    if (elegida.archivo !== grupo.raiz.archivo) cambios.push(`la imagen ${quitarTrabajo(grupo.raiz.archivo)} ahora es ${quitarTrabajo(elegida.archivo)}`)
    // Solo el clip hecho con la imagen elegida: uno hecho con otra versión no va con esta.
    if (familia && clipActual && familia.length > 1 && clipActual.referencias.includes(elegida.archivo)) cambios.push(`su clip ${quitarTrabajo(familia[0].archivo)} ahora es ${quitarTrabajo(clipActual.archivo)}`)
    if (!cambios.length) return
    const hay = Boolean(c.agente?.resultado)
    await onUsar(
      `${hay ? 'Cambia esto en el video y vuélvelo a armar' : 'Cambia esto en el plan'}, sin tocar lo demás: ${cambios.join('; ')}. Ya están generados, no los generes otra vez.`
    )
  }

  const hayCambio = Boolean(grupo && elegida && (elegida.archivo !== grupo.raiz.archivo || (familia && clipActual && familia.length > 1 && clipActual.referencias.includes(elegida.archivo))))

  return (
    <details className="cr-imgs" open={abierto} onToggle={(e) => setAbierto((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <Icon name="image" size={13} /> Imágenes de Nano Banana · {grupos.length}
      </summary>
      <div className="cr-imgs-rejilla">
        {grupos.map((g) => {
          const v = g.versiones.find((x) => x.archivo === version[g.raiz.archivo]) ?? g.versiones.at(-1)!
          return (
            <button key={g.raiz.id} className={g.raiz.id === raizId ? 'is-on' : ''} onClick={() => setRaizId(g.raiz.id === raizId ? null : g.raiz.id)} title={g.raiz.prompt}>
              <img src={url(v.archivo)} alt="" loading="lazy" />
              {g.familias.length > 0 && <span className="cr-imgs-marca">clip</span>}
              {g.versiones.length > 1 && <span className="cr-imgs-marca v">v{g.versiones.length}</span>}
            </button>
          )
        })}
      </div>
      {grupo && elegida && (
        <div className="cr-imgs-editor">
          <div className="cr-imgs-vista">
            <div
              className={`cr-imgs-foto${marcando ? ' marcando' : ''}`}
              onPointerDown={(e) => {
                if (!marcando || e.button !== 0 || zonas.length >= COLORES_ZONA.length) return
                e.currentTarget.setPointerCapture(e.pointerId)
                inicioMarca.current = punto(e)
                setMarca({ ...inicioMarca.current, w: 0, h: 0 })
              }}
              onPointerMove={(e) => {
                if (inicioMarca.current) setMarca(cajaDe(inicioMarca.current, punto(e)))
              }}
              onPointerUp={(e) => {
                if (!inicioMarca.current) return
                const caja = cajaDe(inicioMarca.current, punto(e))
                inicioMarca.current = null
                setMarca(null)
                if (caja.w > 0.02 && caja.h > 0.02) setZonas((z) => [...z, { ...caja, accion: 'editar', texto: '', color: '#c9f26a' }])
              }}
            >
              <img ref={foto} src={url(elegida.archivo)} alt="" draggable={false} />
              {herramienta === 'zonas' &&
                [...zonas, ...(marca ? [{ ...marca, accion: 'editar' as const, texto: '', color: '' }] : [])].map((z, i) => (
                  <span key={i} className="cr-imgs-zona" style={{ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%`, borderColor: COLORES_ZONA[Math.min(i, COLORES_ZONA.length - 1)].hex }} />
                ))}
            </div>
            {clipActual && <video src={url(clipActual.archivo)} controls muted playsInline preload="metadata" />}
          </div>
          {grupo.familias.length > 1 && (
            <div className="cr-imgs-estilos">
              {grupo.familias.map((f, i) => (
                <button key={f[0].id} className={`chip${f === familia ? ' is-on' : ''}`} onClick={() => setFamiliaDe((x) => ({ ...x, [grupo.raiz.archivo]: i }))}>
                  Clip {i + 1}
                </button>
              ))}
            </div>
          )}
          {grupo.versiones.length > 1 && (
            <div className="cr-imgs-versiones">
              {grupo.versiones.map((v, i) => (
                <button key={v.id} className={v.archivo === elegida.archivo ? 'is-on' : ''} onClick={() => setVersion((x) => ({ ...x, [grupo.raiz.archivo]: v.archivo }))} title={i === 0 ? 'La original' : v.prompt}>
                  <img src={url(v.archivo)} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          <div className="cr-imgs-estilos">
            {(
              [
                ['editar', 'Editar'],
                ['zonas', 'Seleccionar'],
                ['capas', 'Capas'],
                ['tomas', 'Tomas']
              ] as const
            ).map(([id, nombre]) => (
              <button key={id} className={`chip${herramienta === id ? ' is-on' : ''}`} onClick={() => setHerramienta(id)}>
                {nombre}
              </button>
            ))}
          </div>
          {herramienta === 'zonas' && (
            <div className="cr-imgs-zonas">
              {zonas.length === 0 && <p className="cr-imgs-nota">Arrastra sobre la imagen para marcar hasta 5 zonas y di qué cambia en cada una.</p>}
              {zonas.map((z, i) => (
                <div key={i} className="cr-imgs-zona-fila">
                  <i style={{ background: COLORES_ZONA[i].hex }} />
                  <input
                    value={z.texto}
                    onChange={(e) => setZonas((v) => v.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)))}
                    placeholder="¿Qué cambia aquí?"
                    disabled={!libre}
                  />
                  <button className="chip" onClick={() => setZonas((v) => v.filter((_, j) => j !== i))} disabled={!libre} aria-label={`Quitar la zona ${i + 1}`}>
                    <Icon name="x" size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {herramienta === 'tomas' && (
            <>
              <div className="cr-imgs-estilos">
                {PLANOS_TOMA.map((p) => {
                  const lista = planos.split(/[,;\n]/).map((x) => x.trim().toLowerCase())
                  const on = lista.includes(p.nombre.toLowerCase())
                  return (
                    <button
                      key={p.id}
                      className={`chip${on ? ' is-on' : ''}`}
                      onClick={() =>
                        setPlanos((t) => {
                          const l = t.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)
                          return (l.some((x) => x.toLowerCase() === p.nombre.toLowerCase()) ? l.filter((x) => x.toLowerCase() !== p.nombre.toLowerCase()) : [...l, p.nombre]).join(', ')
                        })
                      }
                    >
                      {p.nombre}
                    </button>
                  )
                })}
              </div>
              <textarea value={planos} onChange={(e) => setPlanos(e.target.value)} rows={2} placeholder={`Planos de la misma escena (hasta ${MAX_TOMAS}); vacío: general, primer plano, contrapicado y detalle`} />
            </>
          )}
          {herramienta === 'capas' && <textarea value={elementos} onChange={(e) => setElementos(e.target.value)} rows={2} placeholder="Qué separar, separado por comas: «la taza, el título»; vacío: personas, objetos y textos" />}
          {herramienta === 'editar' && (
            <div className="cr-imgs-estilos">
            {ESTILOS_IMAGEN.map((e) => (
              <button key={e.id} className="chip" onClick={() => setCambio(`vuelve toda la imagen una ${e.pedido}`)}>
                {e.nombre}
              </button>
            ))}
            </div>
          )}
          {herramienta === 'editar' && (
          <textarea
            value={cambio}
            onChange={(e) => setCambio(e.target.value)}
            rows={2}
            placeholder="Qué cambiar de esta imagen: «pon la luz de atardecer», «quita el vaso de la mesa»…"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void rehacerImagen()
              }
            }}
          />
          )}
          <div className="cr-imgs-acciones">
            {herramienta === 'editar' && (
              <button className="btn small primary" disabled={!libre || !cambio.trim()} onClick={() => void rehacerImagen()}>
                <Icon name="sparkles" size={12} /> {trabajando === 'imagen' ? 'Rehaciendo la imagen…' : 'Rehacer imagen'}
              </button>
            )}
            {herramienta === 'zonas' && (
              <button className="btn small primary" disabled={!libre || !pedidoDeZonas(zonas)} onClick={() => void aplicarZonas()}>
                <Icon name="sparkles" size={12} /> {trabajando === 'imagen' ? 'Rehaciendo la imagen…' : zonas.length > 1 ? `Aplicar los ${zonas.length} cambios` : 'Aplicar el cambio'}
              </button>
            )}
            {herramienta === 'capas' && (
              <button className="btn small primary" disabled={!libre} onClick={separarCapas}>
                <Icon name="layers" size={12} /> {trabajando === 'imagen' ? 'Separando…' : 'Separar en capas'}
              </button>
            )}
            {herramienta === 'tomas' && (
              <button className="btn small primary" disabled={!libre || planos.split(/[,;\n]/).filter((x) => x.trim()).length > MAX_TOMAS} onClick={sacarTomas}>
                <Icon name="film" size={12} /> {trabajando === 'imagen' ? 'Sacando tomas…' : 'Sacar tomas'}
              </button>
            )}
            {clipActual && clipDesfasado && (
              <button className="btn small" disabled={!libre} onClick={() => void rehacerClip()} title="Hace de nuevo solo el clip de esta imagen, con el mismo pedido de antes">
                <Icon name="film" size={12} /> {trabajando === 'clip' ? 'Rehaciendo el clip…' : `Rehacer su clip${costoClip ? ` (≈ ${costoClip} créditos)` : ''}`}
              </button>
            )}
            {hayCambio && (
              <button className="btn small" disabled={!libre} onClick={() => void usar()} title="Le dice al agente qué cambió para que lo ponga en el video">
                <Icon name="check" size={12} /> Usar en el video
              </button>
            )}
          </div>
          {trabajando === 'imagen' && <p className="cr-imgs-nota">{avance || 'Con Nano Banana 3 puede tardar uno o dos minutos.'}</p>}
          {herramienta !== 'editar' && herramienta !== 'zonas' && trabajando === null && <p className="cr-imgs-nota">Cada resultado sale como imagen nueva en la rejilla de arriba.</p>}
          {error && <p className="cr-imgs-error">{error}</p>}
        </div>
      )}
    </details>
  )
}

const sinPrefijo = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
