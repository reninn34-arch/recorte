import { ipcMain } from 'electron'
import type { Creacion } from '../../shared/creacion'
import type { LimiteUso } from '../modoagente'
import { apuntarAgotado } from '../uso'
import { charlaConAgente, conCreacion, creandoAhora, hacerConAgente, mensaje } from './agentecreacion'
import { agenteDeLaTarea } from './agentesconectados'
import { creaciones, enviarProgreso } from './estado'

/** Cuando al agente se le acaba el uso del plan a mitad: la pausa, «Seguir donde iba» y reanudar solo. */

// ===== Sin uso del plan a mitad: pausa, «Seguir donde iba» y reanudar solo =====
const horaCorta = (ms: number): string => {
  const d = new Date(ms)
  const hoy = new Date()
  const hora = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
  if (d.toDateString() === hoy.toDateString()) return `hoy a las ${hora}`
  const manana = new Date(hoy)
  manana.setDate(hoy.getDate() + 1)
  if (d.toDateString() === manana.toDateString()) return `mañana a las ${hora}`
  return `el ${d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })} a las ${hora}`
}
/** Deja la creación en pausa (nada se pierde) y, si se sabe cuándo se renueva, la reanuda sola. */
export const pausar = (c: Creacion, etapa: 'plan' | 'hacer', desde: number, e: LimiteUso, queda: { pedido?: string; cambio?: string } = {}) => {
  if (!c.agente) c.agente = { registro: [], rondas: 0 }
  const agente = c.tareas?.video?.agente
  c.agente.pausa = { motivo: 'limite', etapa, desde, ...(e.reanudar ? { reanudar: e.reanudar } : {}), ...(agente ? { agente } : {}), ...queda }
  // Para el panel de uso: este agente quedó sin plan hasta entonces.
  void agenteDeLaTarea(c).then((id) => id && apuntarAgotado(id, e.reanudar))
  const cuando = e.reanudar
    ? `Se renueva ${horaCorta(e.reanudar)}: a esa hora sigo solo desde donde iba, con la app abierta.`
    : 'Cuando se renueve, dale a «Seguir donde iba».'
  c.mensajes.push({
    ...mensaje(
      'agente',
      `Se acabó el uso de tu plan justo mientras ${etapa === 'plan' ? 'preparaba el plan' : 'hacía el video'}. No se pierde nada: lo que llevo sigue en su carpeta. ${cuando} Si no quieres esperar, elige otro agente en la caja y dale a «Seguir donde iba»: continúa desde lo que dejé.`
    ),
    propuestas: ['Seguir donde iba']
  })
  creaciones.guardar(c)
  programarReanudar(c)
}
const relojes = new Map<string, ReturnType<typeof setTimeout>>()
/** A la hora en que se renueva el uso, sigue solo (si nadie lo siguió antes). */
const programarReanudar = (c: Creacion) => {
  const id = c.id
  const cuando = c.agente?.pausa?.reanudar
  clearTimeout(relojes.get(id))
  relojes.delete(id)
  if (!cuando) return
  // setTimeout no aguanta más de ~24 días; se revisa cada 6 horas como mucho.
  const espera = Math.min(Math.max(5_000, cuando - Date.now()), 6 * 3_600_000)
  relojes.set(
    id,
    setTimeout(() => {
      relojes.delete(id)
      const actual = creaciones.get(id)
      if (!actual?.agente?.pausa?.reanudar) return
      if (Date.now() < actual.agente.pausa.reanudar) return programarReanudar(actual)
      if (creandoAhora.has(id)) return
      void seguirCreacion(id).catch(() => {})
    }, espera)
  )
}
/** Sigue una creación en pausa: la charla o el video, desde donde se cortó. */
export const seguirCreacion = (id: unknown) =>
  conCreacion(id, async (c, senal) => {
    const pausa = c.agente?.pausa
    if (!pausa) throw new Error('No hay nada en pausa en esta creación.')
    clearTimeout(relojes.get(c.id))
    relojes.delete(c.id)
    c.mensajes.push(mensaje('usuario', 'Seguir donde iba'))
    if (pausa.etapa === 'plan') {
      delete c.agente!.pausa
      await charlaConAgente(c, senal)
    } else {
      await hacerConAgente(c, senal, undefined, true)
    }
    enviarProgreso({ id: c.id, fase: 'creacion', pct: 1, texto: 'Listo' })
    return creaciones.guardar(c)
  })

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarPausasAgente(): void {
  ipcMain.handle('agente:seguir', (_evento, id: unknown) => seguirCreacion(id))
  // Al abrir la app, las pausas con hora vuelven a esperar su hora.
  for (const c of creaciones.listar()) if (c.agente?.pausa?.reanudar) programarReanudar(c)
}
