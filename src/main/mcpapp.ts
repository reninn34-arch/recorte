import { app } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { EstadoMcp } from '../shared/api'
import { correr } from './agentes'
import { resolverBinario } from './binarios'
import { guardar } from './disco'
import { nuevaContrasena, ServidorMcp } from './mcp'
import type { AjustesCreacion } from '../shared/creacion'
import { herramientasDelTurno, herramientasRecorte, INSTRUCCIONES_MCP, type ContextoMcp } from './mcprecorte'
import { trabajos } from './trabajos'

/** Si Claude Code ya tiene a Obsicut registrado (para todos sus proyectos) con esta dirección y contraseña. */
function claudeConectado(url: string, contrasena: string, nombre = NOMBRE): boolean {
  try {
    const cfg = JSON.parse(readFileSync(join(homedir(), '.claude.json'), 'utf8')) as { mcpServers?: Record<string, { url?: string; headers?: Record<string, string> }> }
    const s = cfg.mcpServers?.[nombre]
    return s?.url === url && s.headers?.Authorization === `Bearer ${contrasena}`
  } catch {
    return false
  }
}

/** El puerto de siempre (si está ocupado, el siguiente libre). */
const PUERTO = 47110
/** Cómo lo ven los agentes («mcp__obsicut__…»): con el nombre de antes («recorte») hablaban de Recorte. */
const NOMBRE = 'obsicut'
const NOMBRE_VIEJO = 'recorte'

interface ConfigMcp {
  contrasena: string
  puerto: number
}

/**
 * El servidor MCP de Obsicut mientras la app está abierta: su contraseña vive en
 * `userData/mcp.json` (se genera sola) y el botón de Ajustes lo registra en Claude Code.
 */
export function iniciarMcpRecorte(ctx: ContextoMcp) {
  const archivo = join(app.getPath('userData'), 'mcp.json')
  let config: ConfigMcp = { contrasena: nuevaContrasena(), puerto: PUERTO }
  try {
    if (existsSync(archivo)) {
      const leido = JSON.parse(readFileSync(archivo, 'utf8')) as Partial<ConfigMcp>
      if (typeof leido.contrasena === 'string' && leido.contrasena.length >= 24) config.contrasena = leido.contrasena
      if (typeof leido.puerto === 'number') config.puerto = leido.puerto
    }
  } catch {
    // Un mcp.json roto se rehace.
  }
  // Lo que sigue de fondo (clips de Flow, exportar) se guarda: si la app se cierra a medias, ver_trabajo dice qué pasó.
  trabajos.guardarEn(join(app.getPath('userData'), 'trabajos.json'))
  // Conservar las confirmaciones de gasto entre turnos del mismo proyecto durante su vigencia.
  const chats = new Map<string, { fecha: number; herramientas: ReturnType<typeof herramientasRecorte> }>()
  let servidor: ServidorMcp | null = null
  let error: string | undefined
  const url = () => `http://127.0.0.1:${config.puerto}/mcp`

  const arrancar = async () => {
    servidor?.detener()
    chats.clear()
    // Para probar una copia de la app junto a la instalada: sin servidor (no le quita el puerto ni el registro en Claude Code).
    if (process.env.RECORTE_SIN_MCP === '1') {
      servidor = null
      error = 'Desactivado en esta copia de prueba.'
      return
    }
    // Si Claude Code ya lo tenía registrado con esta dirección y contraseña, se mantiene al día solo.
    const antes = { url: url(), contrasena: config.contrasena }
    const conNombreViejo = claudeConectado(antes.url, antes.contrasena, NOMBRE_VIEJO)
    const estabaConectado = conNombreViejo || claudeConectado(antes.url, antes.contrasena)
    servidor = new ServidorMcp(herramientasRecorte(ctx), config.contrasena, { nombre: NOMBRE, version: app.getVersion(), instrucciones: INSTRUCCIONES_MCP })
    try {
      // Primero el puerto que ya conocen los agentes (esperándolo si la versión anterior aún lo suelta); si no, otro.
      config.puerto = await servidor.iniciar(config.puerto)
      error = undefined
    } catch (e) {
      servidor = null
      error = e instanceof Error ? e.message : String(e)
    }
    guardar(archivo, JSON.stringify(config, null, 2))
    // Cambió el puerto y Claude Code apuntaba al de antes: se vuelve a registrar con el nuevo (las sesiones ya abiertas
    // tienen que reconectarse; las nuevas lo toman solas).
    // También si estaba registrado con el nombre viejo: pasa a «obsicut» solo.
    if (servidor && estabaConectado && (url() !== antes.url || conNombreViejo) && resolverBinario('claude')) {
      if (conNombreViejo) await correr(`claude mcp remove ${NOMBRE_VIEJO} -s user`, 30_000)
      await correr(`claude mcp remove ${NOMBRE} -s user`, 30_000)
      await correr(`claude mcp add --scope user --transport http ${NOMBRE} ${url()} --header "Authorization: Bearer ${config.contrasena}"`, 30_000)
    }
  }
  void arrancar()

  return {
    paraEditor(proyecto: string, opciones: AjustesCreacion) {
      if (!servidor || !proyecto) throw new Error('No hay conexión con el editor.')
      const ahora = Date.now()
      for (const [id, chat] of chats) if (ahora - chat.fecha > 30 * 60_000) chats.delete(id)
      const herramientas = chats.get(proyecto)?.herramientas ?? herramientasRecorte(ctx, { proyecto })
      chats.set(proyecto, { herramientas, fecha: ahora })
      const instrucciones = `Editas sólo el proyecto ${proyecto}. Empieza por ver_proyecto con ese id. Consulta ayuda_operaciones por tema. Si la edición cambia, vuelve a leerla antes de modificarla. Pide permiso antes de consumir créditos.`
      return { url: url(), ...servidor.temporal(herramientasDelTurno(herramientas, opciones), instrucciones) }
    },
    estado(): EstadoMcp {
      return {
        activo: servidor !== null,
        url: url(),
        contrasena: config.contrasena,
        ...(error ? { error } : {}),
        claudeInstalado: resolverBinario('claude') !== null,
        claudeConectado: claudeConectado(url(), config.contrasena),
        // Para otros agentes: lo mismo que se registra en Claude Code.
        configJson: JSON.stringify({ mcpServers: { [NOMBRE]: { type: 'http', url: url(), headers: { Authorization: `Bearer ${config.contrasena}` } } } }, null, 2)
      }
    },
    /** Lo registra en Claude Code para todos los proyectos del usuario (reemplaza el anterior). */
    async conectarClaude(): Promise<{ ok: boolean; error?: string }> {
      if (!servidor) return { ok: false, error: error ?? 'El servidor no está activo.' }
      if (!resolverBinario('claude')) return { ok: false, error: 'Claude Code no está instalado. Conéctalo primero en «Agentes».' }
      await correr(`claude mcp remove ${NOMBRE_VIEJO} -s user`, 30_000)
      await correr(`claude mcp remove ${NOMBRE} -s user`, 30_000)
      const r = await correr(`claude mcp add --scope user --transport http ${NOMBRE} ${url()} --header "Authorization: Bearer ${config.contrasena}"`, 30_000)
      return r.codigo === 0 ? { ok: true } : { ok: false, error: r.salida.trim().slice(-400) || 'Claude Code no lo aceptó.' }
    },
    /** Cambia la contraseña (los agentes conectados tienen que volver a conectarse). */
    async nuevaContrasena(): Promise<EstadoMcp> {
      config.contrasena = nuevaContrasena()
      await arrancar()
      return this.estado()
    }
  }
}
