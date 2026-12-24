import { conectadoMuse } from './agentes'
import { estadoFlow, pedirFlow } from './flow'
import { estadoMuse, pedirMuse } from './muse'
import { esMuse, type PedidoFlow, type ResultadoFlow } from '../shared/flow'

/** ¿Se puede generar con Muse? (instalado, con sesión y sin desconectar en Obsicut). */
export const hayMuse = (): boolean => estadoMuse(conectadoMuse()).conectado

/** Genera una imagen o un clip con quien tenga el modelo elegido: Muse o Google Flow (los demás). */
export function pedirMedio(pedido: PedidoFlow, carpeta: string, senal?: AbortSignal): Promise<ResultadoFlow> {
  if (!esMuse(pedido.modelo)) return pedirFlow(pedido, carpeta, senal)
  if (!hayMuse()) return Promise.reject(new Error('Conecta Muse en Ajustes → Agentes para generar con Muse.'))
  if ((pedido.referencias?.length || pedido.video) && !estadoFlow().derechos) {
    return Promise.reject(new Error('Para mandar tus fotos o videos a Muse confirma en Opciones → Derechos de tus fotos que tienes sus derechos.'))
  }
  return pedirMuse(pedido, carpeta, senal)
}
