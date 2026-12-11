import { ipcMain } from 'electron'
import type { EstadoUso } from '../../shared/api'
import { correr, estadoAgentes } from '../agentes'
import { resolverBinario } from '../binarios'
import { estadoFlow, leerSaldosFlow, leyendoSaldosFlow } from '../flow'
import { apuntarClaudeDeSalida, claudeLeido, claudeVigente, estadoUso } from '../uso'
import { estadoVozGoogle } from '../vozgoogle'
import { ajustes } from './estado'

/** Cuánto uso les queda a los agentes, a la voz y a Flow. */

/** El uso de todo lo que tiene cuota (los agentes instalados, la voz si está conectada, Flow si tiene cuentas). */
export const usoAhora = async (): Promise<EstadoUso> => {
  const agentes = (await estadoAgentes()).filter((a) => a.instalado && a.conectado).map((a) => a.id)
  // Cambió la cuenta de Claude Code (o nunca se leyó con esta): se lee ya, de fondo; el panel la ve en su siguiente vistazo.
  if (agentes.includes('claude') && !claudeVigente()) leerClaude()
  const voz = Boolean(estadoVozGoogle().correo || (await ajustes.claveVoz()))
  return estadoUso({ agentes, voz, flow: estadoFlow().cuentas.map((c) => ({ correo: c.correo, creditos: c.creditos, leido: c.leido })) })
}
/** Una lectura de Claude a la vez (con la consulta mínima, el modelo más barato). */
let leyendoClaude: Promise<void> | null = null
const leerClaude = (): Promise<void> => {
  if (!leyendoClaude && resolverBinario('claude')) {
    leyendoClaude = correr('claude -p "Responde solo: ok" --model haiku --output-format stream-json --verbose', 90_000, 2_000_000)
      .then((r) => void apuntarClaudeDeSalida(r.salida))
      .finally(() => (leyendoClaude = null))
  }
  return leyendoClaude ?? Promise.resolve()
}
/** Vuelve a leer el uso de uno: Claude con una consulta mínima, Flow sus créditos. */
const usoActualizar = async (id: string): Promise<EstadoUso> => {
  if (id === 'claude') await leerClaude()
  else if (id === 'flow') {
    // Si ya había una lectura en curso, esta no la repite: no es un fallo, solo se devuelve lo que haya.
    const yaLeyendo = leyendoSaldosFlow()
    const antes = Math.max(0, ...estadoFlow().cuentas.map((c) => c.leido ?? 0))
    const e = await leerSaldosFlow()
    // Si ninguna cuenta se leyó de nuevo, se avisa en vez de dejar el saldo viejo como si fuera nuevo.
    if (!yaLeyendo && e.cuentas.length && Math.max(0, ...e.cuentas.map((c) => c.leido ?? 0)) <= antes) throw new Error('No pude leer los créditos de Flow ahora.')
  }
  return usoAhora()
}
// Claude no dice su uso hasta que trabaja: al abrir Recorte (y cada hora, si en ese rato el agente no trabajó, que
// lo cuenta gratis en cada turno) se le hace la consulta mínima, para que el panel no espere a un video.
const leerClaudeSiHaceFalta = () => {
  if (Date.now() - claudeLeido() > 55 * 60_000) void usoActualizar('claude').catch(() => {})
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarUsoAgentes(): void {
  setTimeout(leerClaudeSiHaceFalta, 15_000)
  setInterval(leerClaudeSiHaceFalta, 60 * 60_000)
  ipcMain.handle('uso:estado', () => usoAhora())
  ipcMain.handle('uso:actualizar', (_e, id: unknown) => usoActualizar(String(id)))
}
