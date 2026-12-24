import { ipcMain } from 'electron'
import type { EstadoUso } from '../../shared/api'
import { correr, estadoAgentes } from '../agentes'
import { resolverBinario } from '../binarios'
import { recetaVigente } from '../recetas'
import { estadoFlow, leerSaldosFlow, ultimaLecturaSinSaldo } from '../flow'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { preguntarAntigravity, rutaTokenAntigravity, sesionProbadaAntigravity, usoAntigravityCli } from '../antigravity'
import { cuentaMuse, leerUsoMuse, leyendoMuse } from '../muse'
import { firmaGemini, leerCuotaGemini } from '../usogemini'
import { apuntarAntigravity, apuntarClaudeDeSalida, apuntarGemini, cuentaClaude, estadoUso } from '../uso'
import { estadoVozGoogle } from '../vozgoogle'
import { ajustes } from './estado'

/** Cuánto uso les queda a los agentes, a la voz y a Flow. */

/** El uso de todo lo que tiene cuota (los agentes instalados, la voz si está conectada, Flow si tiene cuentas). */
export const usoAhora = async (): Promise<EstadoUso> => {
  const agentes = (await estadoAgentes()).filter((a) => a.instalado && a.conectado).map((a) => a.id)
  const firma = firmaAgy()
  // Gemini CLI pagando con llave no tiene cuota de cuenta que mostrar (aunque el archivo de su sesión siga ahí).
  const geminiConCuenta = (await ajustes.pagosAgentes()).gemini?.pago !== 'llave'
  const cuentaVoz = Boolean(estadoVozGoogle().correo)
  const voz = Boolean(cuentaVoz || (await ajustes.claveVoz()))
  const estado = estadoUso({ agentes, firmaAntigravity: firma, firmaGemini: geminiConCuenta ? firmaGemini() : undefined, cuentaMuse: cuentaMuse(), cuentaVoz: estadoVozGoogle().correo ?? undefined, voz, vozConCuenta: cuentaVoz, flow: estadoFlow().cuentas.map((c) => ({ correo: c.correo, creditos: c.creditos, leido: c.leido })) })
  // Se ve al instante lo último guardado; si algo se está leyendo de fondo, el panel lo indica.
  const leyendo = [...(leyendoClaude ? ['claude'] : []), ...(leyendoAgy ? ['antigravity'] : []), ...(leyendoGemini ? ['gemini'] : []), ...(leyendoMuse() ? ['muse'] : [])]
  return leyendo.length ? { ...estado, leyendo } : estado
}
/** Una lectura de Claude a la vez (con la consulta mínima, el modelo más barato). */
let leyendoClaude: Promise<void> | null = null
const leerClaude = (): Promise<void> => {
  if (!leyendoClaude && resolverBinario('claude')) {
    // La lectura se fecha al lanzar la consulta (no al procesarla): así nunca parece más nueva de lo que es frente a un
    // «sin plan» anotado mientras tanto.
    const inicio = Date.now()
    const cuenta = cuentaClaude()
    leyendoClaude = correr(recetaVigente().uso.consultaClaude, 90_000, 2_000_000)
      .then((r) => {
        // Si cambió la cuenta de Claude Code mientras leía, esas ventanas son de la otra: se descartan.
        if (cuentaClaude() === cuenta) apuntarClaudeDeSalida(r.salida, inicio, cuenta)
      })
      .finally(() => (leyendoClaude = null))
  }
  return leyendoClaude ?? Promise.resolve()
}
/**
 * El uso de Antigravity: su comando `/usage` (el «View Usage» de su app) responde por el servidor ACP sin gastar nada del
 * modelo, con la cuota de cada familia de modelos y cuándo se renueva. Arrancar el servidor tarda (~40 s).
 */
let leyendoAgy: Promise<boolean> | null = null
/** Con qué autorización se leyó (huella del contenido del token: el servidor lo reescribe en cada arranque aunque sea el mismo): si el usuario autoriza otra cuenta de Google, cambia el archivo del token y la lectura vieja no vale. */
const firmaAgy = (): string | undefined => {
  try {
    return createHash('sha256').update(readFileSync(rutaTokenAntigravity())).digest('hex').slice(0, 16)
  } catch {
    return undefined
  }
}
const leerAntigravity = (): Promise<boolean> => {
  // Sin autorización guardada no se abre su servidor: pediría iniciar sesión con Google.
  if (!leyendoAgy && firmaAgy() === undefined) return Promise.resolve(false)
  if (!leyendoAgy) {
    const inicio = Date.now()
    const firma = firmaAgy()
    leyendoAgy = sesionProbadaAntigravity()
      // En silencio con su propio comando de uso; solo el programa anterior (sin ese comando) usa el `/usage` del servidor.
      .then(async (probada) => {
        if (!probada) throw new Error('sin sesión')
        return (await usoAntigravityCli()) ?? (await preguntarAntigravity('/usage', 3 * 60_000))
      })
      // Si se autorizó otra cuenta mientras leía, esa lectura es de la anterior: no se guarda.
      .then((texto) => firmaAgy() === firma && apuntarAntigravity(texto, inicio, firma))
      .catch(() => false)
      .finally(() => (leyendoAgy = null))
  }
  return leyendoAgy
}
/** Una lectura de la cuota de Gemini CLI a la vez (una consulta a Google con su sesión: no abre ni gasta nada). */
let leyendoGemini: Promise<boolean> | null = null
const leerGemini = (): Promise<boolean> => {
  if (!leyendoGemini) {
    const inicio = Date.now()
    const firma = firmaGemini()
    leyendoGemini = leerCuotaGemini()
      // Si entró con otra cuenta mientras leía, esa lectura es de la anterior: no se guarda.
      .then((ventanas) => firmaGemini() === firma && apuntarGemini(ventanas, inicio, firma))
      .catch(() => false)
      .finally(() => (leyendoGemini = null))
  }
  return leyendoGemini
}
/** Vuelve a leer el uso de uno: Claude con una consulta mínima, Flow sus créditos. */
const usoActualizar = async (id: string): Promise<EstadoUso> => {
  if (id === 'claude') await leerClaude()
  else if (id === 'antigravity') {
    // Una actualización pedida a mano que no consigue la cuota avisa en vez de dejar la lectura vieja como nueva.
    if (!(await leerAntigravity())) throw new Error('No pude leer el uso de Antigravity ahora.')
  }
  else if (id === 'muse') {
    if (!(await leerUsoMuse())) throw new Error('No pude leer el uso de Muse ahora.')
  }
  else if (id === 'gemini') {
    // Desconectado en Obsicut, o pagando con llave: no se lee nada (la sesión de su terminal no es de Obsicut).
    const conectado = (await estadoAgentes()).some((a) => a.id === 'gemini' && a.instalado && a.conectado)
    if (!conectado || (await ajustes.pagosAgentes()).gemini?.pago === 'llave') throw new Error('Gemini CLI no está conectado con una cuenta de Google en Obsicut: su cuota solo se lee así, no con una llave.')
    if (!(await leerGemini())) throw new Error('No pude leer el uso de Gemini CLI ahora (su cuota solo se lee si entraste con tu cuenta de Google, no con una llave).')
  } else if (id === 'flow') {
    await leerSaldosFlow()
    // Si esa lectura (la propia o la que ya estaba en curso) no consiguió ningún saldo, se avisa en vez de dejar el viejo como nuevo.
    if (ultimaLecturaSinSaldo()) throw new Error('No pude leer los créditos de Flow ahora.')
  }
  return usoAhora()
}
// Claude y Antigravity no dicen su uso hasta que se les pregunta, y preguntarles cuesta arrancarlos (cientos de MB):
// se hace al abrir el panel de uso (la interfaz pide `uso:actualizar` si lo que hay es viejo), no al abrir Obsicut.

/** Sus canales de la interfaz: una vez, al abrir la app. */
export function registrarUsoAgentes(): void {
  ipcMain.handle('uso:estado', () => usoAhora())
  ipcMain.handle('uso:actualizar', (_e, id: unknown) => usoActualizar(String(id)))
}
