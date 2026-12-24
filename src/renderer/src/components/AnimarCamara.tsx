import { useEffect, useState } from 'react'
import { COSTO_CLIP } from '../../../shared/creacion'
import { MOVIMIENTOS_CAMARA, VELOCIDADES_CAMARA } from '../../../shared/efectos'
import { esMuse, MODELO_EDITAR_VIDEO, MODELO_MUSE_VIDEO, modelosVideoVigentes, type EstadoFlow } from '../../../shared/flow'
import type { MedioProyecto, Project } from '../../../shared/types'
import { Icon } from '../Icons'
import { mediaUrl } from '../media'

/** Cómo se ve el movimiento sobre la propia imagen (solo una muestra: el resultado real lo hace Veo). */
const MUESTRA: Record<string, string> = {
  acercar: 'scale(1.35)',
  alejar: 'scale(0.82)',
  'paneo-izquierda': 'translateX(10%) scale(1.25)',
  'paneo-derecha': 'translateX(-10%) scale(1.25)',
  subir: 'translateY(9%) scale(1.25)',
  bajar: 'translateY(-9%) scale(1.25)',
  orbita: 'rotate(6deg) scale(1.3)',
  dron: 'translateY(10%) scale(1.45) rotate(-2deg)',
  fija: 'none'
}

/**
 * «Animar con cámara»: una imagen de la biblioteca se vuelve un clip de 8 s con Veo (Google Flow) y el movimiento
 * de cámara elegido. Gasta créditos de Flow: aquí se ve el costo y solo se manda al apretar el botón.
 */
export function AnimarCamara({ proyecto, medio, onCerrar, onAviso }: { proyecto: Project; medio: MedioProyecto; onCerrar: () => void; onAviso: (t: string) => void }) {
  const [conMuse, setConMuse] = useState(false)
  const modelos = [...modelosVideoVigentes().filter((m) => m !== MODELO_EDITAR_VIDEO), ...(conMuse ? [MODELO_MUSE_VIDEO] : [])]
  const [mov, setMov] = useState('acercar')
  const [vel, setVel] = useState('normal')
  const [escena, setEscena] = useState('')
  const [modelo, setModelo] = useState(modelos[0])
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  const [flow, setFlow] = useState<EstadoFlow | null>(null)
  const [alto, setAlto] = useState(false)

  useEffect(() => {
    void window.recorte.flowEstado().then(setFlow).catch(() => {})
    void window.recorte.museEstado().then((e) => setConMuse(e.conectado)).catch(() => {})
  }, [])
  // La muestra se repite: vuelve al inicio y se mueve.
  useEffect(() => {
    setAlto(false)
    const t = window.setTimeout(() => setAlto(true), 80)
    return () => window.clearTimeout(t)
  }, [mov])

  const muse = esMuse(modelo)
  const sinCuentas = !muse && flow !== null && flow.cuentas.length === 0
  const sinDerechos = flow !== null && (muse || flow.cuentas.length > 0) && flow.derechos !== true
  const costo = COSTO_CLIP[modelo] ?? 20

  async function generar() {
    setTrabajando(true)
    setError('')
    try {
      const r = await window.recorte.efectosCamara(proyecto.id, medio.id, { movimiento: mov, velocidad: vel, escena, modelo })
      onAviso(r)
      onCerrar()
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
      setTrabajando(false)
    }
  }

  return (
    <div className="novedades-fondo" role="dialog" aria-modal="true" aria-labelledby="cam-titulo" onMouseDown={(e) => e.target === e.currentTarget && !trabajando && onCerrar()}>
      <div className="ef-ventana" onKeyDown={(e) => e.key === 'Escape' && !trabajando && onCerrar()}>
        <div className="ef-cabeza">
          <div>
            <h2 id="cam-titulo">Animar con cámara</h2>
            <span className="tl-dim">{medio.nombre} a un clip de 8 s con {muse ? 'Muse Video 2' : 'Veo (Google Flow)'}</span>
          </div>
          <button className="btn small ghost" onClick={onCerrar} disabled={trabajando} aria-label="Cerrar">
            <Icon name="x" size={14} />
          </button>
        </div>
        <div className="ef-cuerpo ef-camara">
          <div>
            <div className="ef-muestra">
              <img src={mediaUrl(proyecto.id, `medio/${medio.id}`)} alt="" draggable={false} style={{ transform: alto ? MUESTRA[mov] : 'none' }} />
            </div>
            <span className="tl-dim ef-nota">Muestra del movimiento sobre tu imagen. El resultado real lo hace {muse ? 'Muse' : 'Veo'}.</span>
          </div>
          <div>
            <div className="ef-etiqueta">Movimiento de cámara</div>
            <div className="ef-movs">
              {MOVIMIENTOS_CAMARA.map((m) => (
                <button key={m.id} className={`ef-mov${mov === m.id ? ' on' : ''}`} onClick={() => setMov(m.id)} disabled={trabajando}>
                  <strong>{m.nombre}</strong>
                  <span>{m.detalle}</span>
                </button>
              ))}
            </div>
            <div className="ef-etiqueta">Velocidad</div>
            <div className="ef-seg">
              {VELOCIDADES_CAMARA.map((v) => (
                <button key={v.id} className={vel === v.id ? 'on' : ''} onClick={() => setVel(v.id)} disabled={trabajando}>
                  {v.nombre}
                </button>
              ))}
            </div>
            <div className="ef-etiqueta">Qué pasa en la escena (opcional)</div>
            <textarea className="ef-campo" rows={2} maxLength={600} value={escena} onChange={(e) => setEscena(e.target.value)} disabled={trabajando} placeholder="La doctora sonríe y ajusta sus guantes, luz cálida de ventana." />
            {modelos.length > 1 && (
              <>
                <div className="ef-etiqueta">Modelo</div>
                <div className="ef-seg">
                  {modelos.map((m) => (
                    <button key={m} className={modelo === m ? 'on' : ''} onClick={() => setModelo(m)} disabled={trabajando}>
                      {m}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        {(sinCuentas || sinDerechos || error) && (
          <p className="ef-aviso" role="alert">
            {error || (sinCuentas ? 'Conecta una cuenta de Google Flow en Ajustes → Google Flow.' : 'En Ajustes → Google Flow confirma que tienes los derechos de lo que mandas a Flow.')}
          </p>
        )}
        <div className="ef-pie">
          <span className="tl-dim">
            <Icon name="clock" size={13} /> {muse ? 'Gasta cupo de tu plan de Muse' : <>Aprox. <strong>{costo} créditos</strong> de Flow</>} · tarda unos minutos
          </span>
          <span className="ef-botones">
            <button className="btn small ghost" onClick={onCerrar} disabled={trabajando}>
              Cancelar
            </button>
            <button className="btn small primary" onClick={() => void generar()} disabled={trabajando || sinCuentas || sinDerechos}>
              {trabajando ? 'Generando… (unos minutos)' : 'Generar clip'}
            </button>
          </span>
        </div>
      </div>
    </div>
  )
}
