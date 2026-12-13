import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { COSTO_CLIP, type Creacion, type MedioGenerado } from '../../../shared/creacion'
import { ESTILOS_IMAGEN } from '../../../shared/editarimagen'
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
            <img src={url(elegida.archivo)} alt="" />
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
            {ESTILOS_IMAGEN.map((e) => (
              <button key={e.id} className="chip" onClick={() => setCambio(`vuelve toda la imagen una ${e.pedido}`)}>
                {e.nombre}
              </button>
            ))}
          </div>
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
          <div className="cr-imgs-acciones">
            <button className="btn small primary" disabled={!libre || !cambio.trim()} onClick={() => void rehacerImagen()}>
              <Icon name="sparkles" size={12} /> {trabajando === 'imagen' ? 'Rehaciendo la imagen…' : 'Rehacer imagen'}
            </button>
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
          {trabajando === 'imagen' && <p className="cr-imgs-nota">Con Nano Banana 3 puede tardar uno o dos minutos.</p>}
          {error && <p className="cr-imgs-error">{error}</p>}
        </div>
      )}
    </details>
  )
}

const sinPrefijo = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
