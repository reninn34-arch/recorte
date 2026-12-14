import { useEffect, useState } from 'react'
import { compararVersion, NOVEDADES, novedadesPendientes, type VersionNovedades } from '../../../shared/novedades'
import type { EstiloCatalogo } from '../../../shared/estilos'
import { Icon, type IconName } from '../Icons'
import img_equipo from '../assets/novedades/equipo.png'
import img_banana1 from '../assets/novedades/banana1.png'
import img_banana2 from '../assets/novedades/banana2.png'
import img_claqueta from '../assets/novedades/claqueta.png'
import img_cursor from '../assets/novedades/cursor.png'
import img_goma from '../assets/novedades/goma.png'
import img_tarjeta1 from '../assets/novedades/tarjeta1.png'
import img_tarjeta2 from '../assets/novedades/tarjeta2.png'
import img_tarjeta3 from '../assets/novedades/tarjeta3.png'
import img_tarjeta4 from '../assets/novedades/tarjeta4.png'
import img_tarjeta5 from '../assets/novedades/tarjeta5.png'
import img_tarjeta6 from '../assets/novedades/tarjeta6.png'

/** Las piezas del collage de la portada (imágenes hechas con Nano Banana 3), de atrás hacia adelante. */
const COLLAGE: { clase: string; src: string }[] = [
  { clase: 'c-tarjeta3', src: img_tarjeta3 },
  { clase: 'c-tarjeta2', src: img_tarjeta2 },
  { clase: 'c-tarjeta1', src: img_tarjeta1 },
  { clase: 'c-tarjeta4', src: img_tarjeta4 },
  { clase: 'c-tarjeta5', src: img_tarjeta5 },
  { clase: 'c-tarjeta6', src: img_tarjeta6 },
  { clase: 'c-goma', src: img_goma },
  { clase: 'c-cursor', src: img_cursor },
  { clase: 'c-banana1', src: img_banana1 },
  { clase: 'c-banana2', src: img_banana2 },
  { clase: 'c-claqueta', src: img_claqueta },
]

/**
 * La ventana de «Novedades»: se abre sola una vez cuando Obsicut cambió de versión
 * (con lo nuevo de cada versión que no había visto) y a pedido desde Ajustes → Versión.
 * Una versión con portada se presenta en grande: los videos de los estilos en un mosaico, sus novedades en tarjetas
 * y un botón para ir a probarlo.
 */
/** Referencia estable: lleva el foco al diálogo solo cuando aparece. */
const enfocar = (el: HTMLElement | null): void => el?.focus({ preventScroll: true })

export function Novedades({ forzar, onCerrar, onEstilos, onAgentes }: { forzar?: boolean; onCerrar?: () => void; onEstilos?: () => void; onAgentes?: () => void }) {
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
    if (portada) window.recorte.estilosCatalogo().then(setCatalogo).catch(() => setCatalogo([]))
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
        <div className="novedades is-portada" tabIndex={-1} ref={enfocar} onKeyDown={(e) => e.key === 'Escape' && cerrar()}>
          <div className={`nov-mosaico ${!videos.length && portada.piezas?.length ? 'is-collage' : ''}`}>
            {videos.map((e, i) => (
              <figure key={e.id} className={`nov-cuadro ${i === 0 ? 'is-grande' : ''}`}>
                <video src={e.vista} poster={e.poster} muted loop autoPlay playsInline />
                <figcaption>{e.nombre}</figcaption>
              </figure>
            ))}
            {!videos.length && !portada.piezas?.length && <div className="nov-cuadro is-grande is-vacio" />}
            {!videos.length && portada.piezas?.length ? (
              <div className="nov-collage" aria-hidden="true">
                {COLLAGE.map((c, i) => (
                  <img key={c.clase} src={c.src} alt="" className={`nov-img ${c.clase}`} style={{ animationDelay: `${-i * 0.7}s` }} draggable={false} />
                ))}
              </div>
            ) : null}
            <span className="nov-etiqueta">
              {portada.etiqueta} · {conPortada.version}
            </span>
            <button className="nov-cerrar" aria-label="Cerrar" onClick={cerrar}>
              <Icon name="x" size={14} />
            </button>
          </div>
          <div className="nov-cuerpo">
            <h2 id="novedades-titulo">{portada.titulo}</h2>
            <p className="nov-texto">{portada.texto}</p>
            {portada.piezas?.length ? (
              <div className="nov-equipo">
                <img src={img_equipo} alt="" className="nov-equipo-img" draggable={false} />
                <div className="nov-equipo-texto">
                  <span className="nov-equipo-beta">Modo equipo · Beta</span>
                  <strong>Un director, especialistas y un revisor hacen tu video</strong>
                  <div className="nov-equipo-roles">
                    {portada.piezas.filter((p) => p.icono !== 'sparkles').map((p, i, l) => (
                      <span key={p.texto} className="nov-rol">
                        {p.texto}
                        {i < l.length - 1 && <i aria-hidden="true">›</i>}
                      </span>
                    ))}
                  </div>
                  <p>Se activa en Ajustes, en Agentes. Con Claude Code y en videos nuevos.</p>
                </div>
              </div>
            ) : null}
            <div className="nov-tarjetas">
              {conPortada.novedades.filter((n) => !(portada.piezas?.length && n.titulo.startsWith('Modo equipo'))).map((n) => (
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
              onClick={() => {
                cerrar()
                if (portada.destino === 'estilos') onEstilos?.()
                else if (portada.destino === 'agentes') onAgentes?.()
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
            <h2 id="novedades-titulo">Novedades de Obsicut {principal.version}</h2>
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
