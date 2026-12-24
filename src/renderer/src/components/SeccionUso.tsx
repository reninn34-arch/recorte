import { useEffect, useState } from 'react'
import type { EstadoUso, ServicioUso } from '../../../shared/api'
import { Icon } from '../Icons'
import { LogoAgente } from './Logos'

/**
 * Ajustes › Uso: cuánto le queda a cada cosa con cuota (los agentes, la voz de Google, los créditos de Flow) y cuándo se
 * renueva, con lo que cada uno informa (sin gastar). «Actualizar» vuelve a leerlo: en Claude es una consulta mínima.
 */

const LOGO: Record<string, string> = { voz: 'gemini', flow: 'gemini' }

export function hace(t?: number): string {
  if (!t) return ''
  const min = Math.round((Date.now() - t) / 60_000)
  return min < 1 ? 'leído ahora' : min < 60 ? `leído hace ${min} min` : min < 48 * 60 ? `leído hace ${Math.round(min / 60)} h` : `leído hace ${Math.round(min / 1440)} días`
}

export function cuando(ms: number): string {
  const d = new Date(ms)
  const hoy = new Date()
  const hora = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
  if (d.toDateString() === hoy.toDateString()) return `hoy a las ${hora}`
  const manana = new Date(hoy)
  manana.setDate(hoy.getDate() + 1)
  if (d.toDateString() === manana.toDateString()) return `mañana a las ${hora}`
  return `el ${d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })} a las ${hora}`
}

const PUNTO: Record<ServicioUso['nivel'], string> = { ok: 'ok', alto: 'aviso', agotado: 'error', 'sin-datos': 'medio' }

export function Fila({ s, actualizando, onActualizar }: { s: ServicioUso; actualizando: boolean; onActualizar: () => void }) {
  return (
    <div className="op-fila uso-fila">
      <LogoAgente id={(LOGO[s.id] ?? s.id) as Parameters<typeof LogoAgente>[0]['id']} size={36} />
      <div className="op-fila-texto">
        <strong>
          <span className={`agente-punto ${PUNTO[s.nivel]}`} /> {s.nombre}
          {s.cuenta && <span className="uso-cuenta">· cuenta {s.cuenta}</span>}
        </strong>
        {s.ventanas.map((v) => (
          <div key={v.nombre} className="uso-ventana">
            <div className="uso-barra" aria-hidden>
              <i className={v.usado >= 0.999 ? 'agotado' : v.usado >= 0.9 ? 'alto' : ''} style={{ width: `${Math.round(v.usado * 100)}%` }} />
            </div>
            <span>
              {v.nombre}: {Math.round(v.usado * 100)} % usado{v.renueva ? ` · se renueva ${cuando(v.renueva)}` : ''}
            </span>
          </div>
        ))}
        {s.agotadoHasta && <span className="uso-agotado">Sin cuota hasta {cuando(s.agotadoHasta)}.</span>}
        {s.actividad && !s.ventanas.length && (
          <span>
            Desde Obsicut: {s.actividad.hoy} {s.actividad.hoy === 1 ? 'turno' : 'turnos'} hoy · {s.actividad.semana} en 7 días
          </span>
        )}
        {(s.nota || s.leido) && <span>{[s.nota, hace(s.leido)].filter(Boolean).join(' · ')}</span>}
        {actualizando && <span className="uso-leyendo" role="status">Actualizando: puede tardar hasta un minuto. Mientras, ves lo último que se guardó.</span>}
        {!s.ventanas.length && !s.nota && !s.agotadoHasta && !s.actividad && <span>Todavía sin datos: se ven al usarlo.</span>}
      </div>
      {s.actualizable && (
        <div className="op-fila-lado">
          <button className="btn small" disabled={actualizando} onClick={onActualizar} title={s.id === 'claude' ? 'Hace una consulta mínima con el modelo más barato para leer tu uso' : 'Vuelve a leer los créditos'}>
            {actualizando ? 'Leyendo…' : 'Actualizar'}
          </button>
        </div>
      )}
    </div>
  )
}

/** Cuántos minutos puede tener lo guardado de Claude antes de que al abrir el panel se vuelva a leer de fondo. */
const FRESCO_MIN = 5
/** Cuándo se pidió por última vez la lectura automática al abrir (cerrar y abrir el panel no la repite antes de FRESCO_MIN). */
const ultimaAutomatica: Record<string, number> = {}

/** El uso de todo, al día: se lee al abrirse y cada 30 s si `cadaTanto`, y `actualizar(id)` lo vuelve a leer en su origen. */
export function useUso(onAviso?: (texto: string) => void, cadaTanto = false) {
  const [uso, setUso] = useState<EstadoUso | null>(null)
  const [haciendo, setHaciendo] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const leer = () => void window.recorte.usoEstado?.().then(setUso).catch(() => {})

  useEffect(() => {
    leer()
    if (!cadaTanto) return
    // Cambia mientras el agente trabaja: se vuelve a mirar cada 30 s.
    const reloj = setInterval(leer, 30_000)
    return () => clearInterval(reloj)
  }, [cadaTanto])

  // Mientras el proceso principal lee algo de fondo, se vuelve a mirar hasta que termine (aunque no se mire cada 30 s).
  const leyendoFondo = Boolean(uso?.leyendo?.length)
  useEffect(() => {
    if (!leyendoFondo) return
    const reloj = setInterval(leer, 3_000)
    return () => clearInterval(reloj)
  }, [leyendoFondo])

  async function actualizar(id: string, enSilencio = false) {
    setHaciendo((h) => [...h, id])
    if (!enSilencio) setError(null)
    try {
      setUso(await window.recorte.usoActualizar(id))
      // Si la lectura salió bien, un fallo anterior ya no vale (también tras una lectura automática).
      setError(null)
    } catch {
      // La lectura automática al abrir no avisa si falla (p. ej. Gemini CLI conectado con una llave, sin cuota que leer).
      if (!enSilencio) {
        setError('No pude leer el uso ahora.')
        onAviso?.('No pude leer el uso ahora.')
      }
    } finally {
      setHaciendo((h) => h.filter((x) => x !== id))
    }
  }
  // Lo que lee el proceso principal de fondo (la consulta de Claude) también cuenta como «actualizando».
  const leyendo = [...new Set([...haciendo, ...(uso?.leyendo ?? [])])]
  /** Al abrir el panel: se ve ya lo guardado y, si ya es viejo, se refresca de fondo (sin esperar ni tapar nada). */
  const alAbrir = () => {
    for (const id of ['claude', 'antigravity', 'gemini', 'muse']) {
      const c = uso?.servicios.find((x) => x.id === id)
      if (c?.actualizable && !leyendo.includes(id) && Date.now() - (c.leido ?? 0) > FRESCO_MIN * 60_000 && Date.now() - (ultimaAutomatica[id] ?? 0) > FRESCO_MIN * 60_000) {
        ultimaAutomatica[id] = Date.now()
        void actualizar(id, true)
      }
    }
  }
  return { uso, haciendo: leyendo, error, actualizar, leer, alAbrir }
}

export function SeccionUso({ onAviso }: { onAviso: (texto: string) => void }) {
  const { uso, haciendo, actualizar, leer, alAbrir } = useUso(onAviso)
  // Con el panel a la vista se pregunta lo que esté viejo (una vez que se sabe qué hay).
  const hayUso = Boolean(uso)
  useEffect(() => {
    if (hayUso) alAbrir()
  }, [hayUso])

  if (!uso?.servicios.length) return null
  return (
    <section className="op-seccion">
      <div className="op-titulo">
        <h3>Uso</h3>
        <button className="btn small ghost" onClick={leer} title="Volver a mirar">
          <Icon name="repetir" size={14} />
        </button>
      </div>
      <div className="op-tarjeta">
        {uso.servicios.map((s) => (
          <Fila key={s.id} s={s} actualizando={haciendo.includes(s.id)} onActualizar={() => void actualizar(s.id)} />
        ))}
      </div>
      {uso.aviso && <p className="op-nota uso-agotado">{uso.aviso}</p>}
      <p className="op-nota">
        Lo que informa cada uno, sin gastar: Claude lo cuenta en cada turno, Codex lo guarda en sus sesiones, y Antigravity, Gemini CLI y Muse lo dicen cuando se les pregunta en silencio (sin abrir su app). Flow y la voz de Google no dicen el total: su barra es un cálculo. Los que no informan (Kimi, OpenCode) muestran lo que trabajan desde Obsicut. Si a un agente
        le queda poco o la voz se acabó por hoy, Obsicut te avisa en el plan antes de hacer el video.
      </p>
    </section>
  )
}
