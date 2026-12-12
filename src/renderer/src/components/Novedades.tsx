import { useEffect, useState } from 'react'
import { compararVersion, NOVEDADES, novedadesPendientes, type VersionNovedades } from '../../../shared/novedades'
import type { EstiloCatalogo } from '../../../shared/estilos'
import { Icon, type IconName } from '../Icons'
import banana1 from '../assets/novedades/banana1.png'
import banana2 from '../assets/novedades/banana2.png'
import claqueta from '../assets/novedades/claqueta.png'
import cursor from '../assets/novedades/cursor.png'
import equipo from '../assets/novedades/equipo.png'
import goma from '../assets/novedades/goma.png'
import tarjeta1 from '../assets/novedades/tarjeta1.png'
import tarjeta2 from '../assets/novedades/tarjeta2.png'
import tarjeta3 from '../assets/novedades/tarjeta3.png'
import tarjeta4 from '../assets/novedades/tarjeta4.png'
import tarjeta5 from '../assets/novedades/tarjeta5.png'
import tarjeta6 from '../assets/novedades/tarjeta6.png'

/**
 * El collage de la portada de Nano Banana 3 y el Modo equipo: tarjetas inclinadas que se asoman unas sobre otras y
 * objetos sueltos encima (todas hechas con Nano Banana 3). Cada pieza lleva su sitio, giro y tamaño en el estilo.
 */
const COLLAGE: { src: string; clase: string; x: number; y: number; ancho: number; giro: number; flota?: number }[] = [
  { src: tarjeta4, clase: 'is-tarjeta', x: -2, y: 64, ancho: 19, giro: -9 },
  { src: tarjeta2, clase: 'is-tarjeta', x: 11, y: 44, ancho: 21, giro: -5 },
  { src: tarjeta1, clase: 'is-tarjeta', x: 27, y: 20, ancho: 23, giro: -3 },
  { src: tarjeta5, clase: 'is-tarjeta', x: 46, y: 34, ancho: 23, giro: 3 },
  { src: tarjeta3, clase: 'is-tarjeta', x: 64, y: 52, ancho: 20, giro: 6 },
  { src: tarjeta6, clase: 'is-tarjeta', x: 80, y: 24, ancho: 21, giro: -4 },
  { src: cursor, clase: 'is-objeto', x: 20, y: 8, ancho: 9, giro: -12, flota: 0 },
  { src: goma, clase: 'is-objeto', x: 41, y: 168, ancho: 11, giro: 22, flota: 1 },
  { src: banana2, clase: 'is-objeto', x: 3, y: 186, ancho: 14, giro: -8, flota: 2 },
  { src: banana1, clase: 'is-objeto', x: 50, y: 184, ancho: 21, giro: 0, flota: 3 },
  { src: claqueta, clase: 'is-objeto', x: 70, y: 196, ancho: 13, giro: 8, flota: 4 },
  { src: equipo, clase: 'is-objeto', x: 84, y: 188, ancho: 16, giro: 0, flota: 5 }
]

function Colage() {
  return (
    <div className="nov-colage" aria-hidden="true">
      {COLLAGE.map((p, i) => (
        <img
          key={i}
          src={p.src}
          alt=""
          draggable={false}
          className={`nov-pieza ${p.clase}`}
          style={{ left: `${p.x}%`, top: `${p.y}px`, width: `${p.ancho}%`, ['--giro' as string]: `${p.giro}deg`, ['--retraso' as string]: `${(p.flota ?? i) * -0.9}s` }}
        />
      ))}
    </div>
  )
}

/**
 * La ventana de «Novedades»: se abre sola una vez cuando Recorte cambió de versión
 * (con lo nuevo de cada versión que no había visto) y a pedido desde Ajustes → Versión.
 * Una versión con portada se presenta en grande: los videos de los estilos en un mosaico, sus novedades en tarjetas
 * y un botón para ir a probarlo.
 */
export function Novedades({ forzar, onCerrar, onEstilos, onAjustesAgentes }: { forzar?: boolean; onCerrar?: () => void; onEstilos?: () => void; onAjustesAgentes?: () => void }) {
  const [lista, setLista] = useState<VersionNovedades[]>([])
  const [actual, setActual] = useState<string | null>(null)
  const [catalogo, setCatalogo] = useState<EstiloCatalogo[]>([])

  useEffect(() => {
    void (async () => {
      try {
        const [e, p] = await Promise.all([window.recorte.actualizacionEstado(), window.recorte.preferenciasCargar()])
        setActual(e.version)
        if (p.novedadesVistas === e.version) return
        setLista(novedadesPendientes(e.version, p.novedadesVistas))
      } catch {
        // Sin novedades no pasa nada.
      }
    })()
  }, [])

  const mostrar = forzar ? NOVEDADES.filter((v) => !actual || compararVersion(v.version, actual) <= 0).slice(0, 3) : lista
  // la versión con portada se presenta en grande aunque haya otras más nuevas (van debajo, como lista)
  const conPortada = mostrar.find((v) => v.portada)
  const portada = conPortada?.portada
  useEffect(() => {
    if (portada && !portada.collage) window.recorte.estilosCatalogo().then(setCatalogo).catch(() => setCatalogo([]))
  }, [portada])
  if (!mostrar.length) return null

  function cerrar() {
    setLista([])
    if (actual) void window.recorte.preferenciasGuardar({ novedadesVistas: actual }).catch(() => {})
    onCerrar?.()
  }

  const principal = mostrar[0]
  if (portada && conPortada) {
    const videos = portada.estilos.map((id) => catalogo.find((e) => e.id === id)).filter((e): e is EstiloCatalogo => Boolean(e?.vista)).slice(0, 5)
    // debajo, solo lo que es más nuevo que la portada (lo anterior ya está contado en ella)
    const otras = mostrar.filter((v) => compararVersion(v.version, conPortada.version) > 0)
    return (
      <div className="novedades-fondo" role="dialog" aria-modal="true" aria-labelledby="novedades-titulo" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
        <div className="novedades is-portada" onKeyDown={(e) => e.key === 'Escape' && cerrar()}>
          <div className={`nov-mosaico ${portada.collage ? 'is-colage' : ''}`}>
            {portada.collage ? (
              <Colage />
            ) : (
              <>
                {videos.map((e, i) => (
                  <figure key={e.id} className={`nov-cuadro ${i === 0 ? 'is-grande' : ''}`}>
                    <video src={e.vista} poster={e.poster} muted loop autoPlay playsInline />
                    <figcaption>{e.nombre}</figcaption>
                  </figure>
                ))}
                {!videos.length && <div className="nov-cuadro is-grande is-vacio" />}
              </>
            )}
            <span className="nov-etiqueta">
              <Icon name="sparkles" size={12} /> {portada.etiqueta} · {conPortada.version}
            </span>
            <button className="nov-cerrar" aria-label="Cerrar" onClick={cerrar}>
              <Icon name="x" size={14} />
            </button>
          </div>
          <div className="nov-cuerpo">
            <h2 id="novedades-titulo">{portada.titulo}</h2>
            <p className="nov-texto">{portada.texto}</p>
            <div className="nov-tarjetas">
              {conPortada.novedades.map((n) => (
                <div key={n.titulo} className="nov-tarjeta">
                  <span className="nov-icono">
                    <Icon name={n.icono as IconName} size={16} />
                  </span>
                  <strong>{n.titulo}</strong>
                  <p>{n.texto}</p>
                </div>
              ))}
            </div>
            {otras.map((v) => (
              <section key={v.version} className="novedades-version">
                <span>Versión {v.version}</span>
                {v.novedades.map((n) => (
                  <div key={n.titulo} className="novedades-item">
                    <span className="op-icono">
                      <Icon name={n.icono as IconName} size={16} />
                    </span>
                    <div>
                      <strong>{n.titulo}</strong>
                      <p>{n.texto}</p>
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </div>
          <div className="nov-pie">
            <button className="btn ghost" onClick={cerrar}>
              Ahora no
            </button>
            <button
              className="btn primary nov-boton"
              autoFocus
              onClick={() => {
                cerrar()
                if (portada.destino === 'estilos') onEstilos?.()
                else if (portada.destino === 'ajustes-agentes') onAjustesAgentes?.()
              }}
            >
              {portada.boton} <Icon name="chevron" size={14} />
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="novedades-fondo" role="dialog" aria-modal="true" aria-labelledby="novedades-titulo" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div className="novedades" onKeyDown={(e) => e.key === 'Escape' && cerrar()}>
        <div className="novedades-cabeza">
          <span className="novedades-sello">
            <Icon name="gift" size={20} />
          </span>
          <div>
            <h2 id="novedades-titulo">Novedades de Recorte {principal.version}</h2>
            <p>{principal.resumen}</p>
          </div>
        </div>
        {mostrar.map((v) => (
          <section key={v.version} className="novedades-version">
            {mostrar.length > 1 && <span>Versión {v.version}</span>}
            {v.novedades.map((n) => (
              <div key={n.titulo} className="novedades-item">
                <span className="op-icono">
                  <Icon name={n.icono as IconName} size={16} />
                </span>
                <div>
                  <strong>{n.titulo}</strong>
                  <p>{n.texto}</p>
                </div>
              </div>
            ))}
          </section>
        ))}
        <div className="novedades-pie">
          <button className="btn primary" autoFocus onClick={cerrar}>
            Entendido
          </button>
        </div>
      </div>
    </div>
  )
}
