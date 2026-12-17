import type { MensajeChat } from '../../../shared/chat'
import type { AjustesCreacion } from '../../../shared/creacion'
import type { Project } from '../../../shared/types'
import type { Agentes } from '../hooks/agentes'
import { Icon } from '../Icons'
import { ChatAgente, type PuenteEditor } from './ChatAgente'
import { LogoAgente, LogoProveedor, PLAN_DE } from './Logos'

/**
 * Panel del agente en el editor: qué agente edita (con su logo) y el chat donde se le
 * piden cambios. Conectar o cambiar de agente lleva a Inicio, donde están todos con un clic.
 */
export function AgentePanel({
  proyecto,
  agentes,
  puente,
  onCambiarChat,
  onAjustesChat,
  onCambiarAgente,
  onAbrirAjustes
}: {
  proyecto: Project
  agentes: Agentes
  puente: React.RefObject<PuenteEditor | null>
  onCambiarChat: (id: string, mensajes: MensajeChat[]) => void
  onAjustesChat: (id: string, ajustes: AjustesCreacion) => void
  onCambiarAgente: () => void
  onAbrirAjustes: () => void
}) {
  // La selección del chat sigue visible aunque haya caducado su sesión.
  const elegido = proyecto.chatAjustes?.tareas?.video?.agente
  const activo = elegido ? agentes.lista.find(a => a.id === elegido) : agentes.activo
  const api = elegido ? null : agentes.apiActivo

  return (
    <aside className="agente-panel">
      <div className="panel-head">
        {activo || api ? (
          <button className="agente-actual" onClick={onCambiarAgente} title="Cambiar de agente">
            {activo ? (
              <LogoAgente id={activo.id} size={30} />
            ) : api ? (
              <LogoProveedor id={api.id} size={30} />
            ) : null}
            <span className="agente-actual-texto">
              <strong>{activo?.nombre ?? api?.nombre}</strong>
              <span title={activo ? PLAN_DE[activo.id] : api?.plan}>{activo ? activo.conectado && activo.instalado ? 'Mira, edita y comprueba' : 'Necesita conexión' : 'Llave de API · solo texto'}</span>
            </span>
            <span className="agente-actual-cambiar" aria-hidden="true">
              <Icon name="chevron" size={14} />
            </span>
          </button>
        ) : (
          // Sin agente: solo los que sirven. El botón para conectar uno está una sola vez, en el chat de abajo.
          <div className="agente-falta" title="Los agentes que puedes conectar">
            <div className="agente-falta-logos">
              {agentes.lista.map((a) => (
                <LogoAgente key={a.id} id={a.id} size={24} />
              ))}
            </div>
          </div>
        )}
        <button className="btn small ghost" onClick={onAbrirAjustes} title="Ajustes avanzados (API propia)">
          <Icon name="settings" size={15} />
        </button>
      </div>

      <ChatAgente
        key={proyecto.id}
        proyecto={proyecto}
        puente={puente}
        listo={agentes.listo}
        nombreAgente={activo?.nombre ?? api?.nombre}
        onCambiarChat={onCambiarChat}
        onConectar={onCambiarAgente}
        agentes={agentes}
        onAjustesChat={onAjustesChat}
      />
    </aside>
  )
}
