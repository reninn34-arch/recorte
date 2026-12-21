import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

/**
 * Un servidor MCP mínimo (transporte «Streamable HTTP», respuestas en JSON) para que un agente
 * de fuera (Claude Code, Claude en el escritorio, Codex…) maneje Obsicut. Solo escucha en
 * 127.0.0.1 y pide la contraseña que Obsicut genera (cabecera `Authorization: Bearer …`).
 * Sin dependencias: JSON-RPC 2.0 a mano, con lo que el protocolo pide para herramientas.
 */

export interface ResultadoHerramienta {
  texto: string
  /** Una imagen PNG o JPG para que el agente la vea (base64). */
  imagen?: { datos: string; tipo: 'image/png' | 'image/jpeg' }
  /** Más imágenes, después de la primera (p. ej. el vistazo, el texto de cerca y el cierre de un análisis). */
  imagenes?: { datos: string; tipo: 'image/png' | 'image/jpeg' }[]
  error?: boolean
}

export interface HerramientaMcp {
  nombre: string
  descripcion: string
  /** JSON Schema de los argumentos. */
  esquema: Record<string, unknown>
  /** No cambia nada (para que el cliente lo sepa). */
  soloLee?: boolean
  correr: (args: Record<string, unknown>, sesion: SesionMcp, avisar?: AvisarProgreso) => Promise<ResultadoHerramienta>
}

/** Cuánto va (0 a 1) y en qué anda una herramienta que tarda. */
export type AvisarProgreso = (pct: number, texto?: string) => void

export interface SesionMcp {
  id: string
  /** Quién se conectó (`clientInfo.name`): «claude-code», «codex»… */
  cliente: string
}

const VERSIONES = ['2025-06-18', '2025-03-26', '2024-11-05']
const MAX_CUERPO = 4 * 1024 * 1024
/** Cada cuánto se le dice a quien espera una herramienta que sigue trabajando (si no, algunos agentes la dan por colgada). */
const LATIDO_MS = 10_000

interface AccesoMcp {
  herramientas: HerramientaMcp[]
  sesiones: Map<string, SesionMcp>
  revocado?: boolean
  instrucciones?: string
  sinSesion?: SesionMcp
}

export class ServidorMcp {
  private server: Server | null = null
  private principal: AccesoMcp
  private temporales = new Map<string, AccesoMcp>()
  puerto = 0
  private token: string
  private info: { nombre: string; version: string; instrucciones: string }

  constructor(herramientas: HerramientaMcp[], token: string, info: { nombre: string; version: string; instrucciones: string }) {
    this.principal = { herramientas, sesiones: new Map() }
    this.token = token
    this.info = info
  }

  /** Escucha en `puerto` (o en el siguiente libre, hasta 20 más). Devuelve el puerto usado. */
  async iniciar(puerto: number): Promise<number> {
    // Al actualizar, la app nueva arranca mientras la vieja aún suelta el puerto: se espera un poco a que quede libre antes
    // de cambiar de puerto (cambiarlo deja a los agentes conectados apuntando al de antes).
    for (let i = 0; i < 24; i++) {
      try {
        await this.escuchar(puerto)
        this.puerto = puerto
        return puerto
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error
        await new Promise((r) => setTimeout(r, 500))
      }
    }
    for (let p = puerto + 1; p < puerto + 20; p++) {
      try {
        await this.escuchar(p)
        this.puerto = p
        return p
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error
      }
    }
    throw new Error('No hay un puerto libre para el servidor MCP.')
  }

  /** El agente del chat recibe una clave por turno. Sus sesiones no son las del conector externo. */
  temporal(herramientas: HerramientaMcp[], instrucciones?: string) {
    const contrasena = nuevaContrasena()
    const acceso: AccesoMcp = { herramientas, instrucciones, sesiones: new Map(), sinSesion: { id: randomUUID(), cliente: 'editor' } }
    this.temporales.set(contrasena, acceso)
    return { contrasena, revocar: () => {
      acceso.revocado = true
      this.temporales.delete(contrasena)
    } }
  }

  detener(): void {
    for (const acceso of this.temporales.values()) acceso.revocado = true
    this.temporales.clear()
    this.server?.close()
    this.server = null
  }

  private escuchar(puerto: number): Promise<void> {
    return new Promise((ok, mal) => {
      const server = createServer((req, res) => void this.atender(req, res))
      server.once('error', mal)
      server.listen(puerto, '127.0.0.1', () => {
        server.off('error', mal)
        this.server = server
        ok()
      })
    })
  }

  private autorizado(req: IncomingMessage): AccesoMcp | undefined {
    const dado = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '')?.[1]?.trim() ?? ''
    const a = Buffer.from(dado)
    const b = Buffer.from(this.token)
    return a.length === b.length && timingSafeEqual(a, b) ? this.principal : this.temporales.get(dado)
  }

  private async atender(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // Contra el «DNS rebinding»: solo se aceptan nombres locales, y ninguna página web.
    const host = (req.headers.host ?? '').replace(/:\d+$/, '')
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) return responder(res, 403, { error: 'Host no permitido' })
    const origen = req.headers.origin
    if (origen && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origen)) return responder(res, 403, { error: 'Origen no permitido' })
    const ruta = (req.url ?? '/').split('?')[0]
    if (ruta !== '/mcp') return responder(res, 404, { error: 'Usa /mcp' })
    const acceso = this.autorizado(req)
    if (!acceso) return responder(res, 401, { error: 'Falta la contraseña de Obsicut (Authorization: Bearer …)' })
    if (req.method === 'DELETE') {
      const sid = req.headers['mcp-session-id']
      if (typeof sid === 'string') acceso.sesiones.delete(sid)
      return responder(res, 200, {})
    }
    // El servidor responde cada llamada en JSON; solo una herramienta que tarda contesta con eventos (SSE), para decir cómo va.
    if (req.method !== 'POST') return responder(res, 405, { error: 'Solo POST' })

    let cuerpo: unknown
    try {
      cuerpo = JSON.parse(await leer(req))
    } catch {
      return responder(res, 400, rpcError(null, -32700, 'JSON inválido'))
    }
    const lote = Array.isArray(cuerpo)
    const mensajes = (lote ? cuerpo : [cuerpo]) as Record<string, unknown>[]
    const sidDado = req.headers['mcp-session-id']
    let sesion = typeof sidDado === 'string' ? acceso.sesiones.get(sidDado) : undefined
    const cabeceras: Record<string, string> = {}

    const respuestas: unknown[] = []
    for (const m of mensajes) {
      if (acceso.revocado) return responder(res, 401, { error: 'El turno ya terminó.' })
      if (!m || typeof m !== 'object' || m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
        // Respuestas del cliente a algo nuestro: no pedimos nada, se ignoran.
        continue
      }
      const id = m.id as string | number | undefined
      const params = (m.params ?? {}) as Record<string, unknown>
      if (m.method === 'initialize') {
        const cliente = ((params.clientInfo as { name?: unknown } | undefined)?.name as string) || 'agente'
        sesion = { id: randomUUID(), cliente: String(cliente).slice(0, 60) }
        acceso.sesiones.set(sesion.id, sesion)
        cabeceras['Mcp-Session-Id'] = sesion.id
        const pedida = typeof params.protocolVersion === 'string' ? params.protocolVersion : VERSIONES[0]
        respuestas.push(
          rpcOk(id, {
            protocolVersion: VERSIONES.includes(pedida) ? pedida : VERSIONES[0],
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: this.info.nombre, version: this.info.version },
            instructions: acceso.instrucciones ?? this.info.instrucciones
          })
        )
        continue
      }
      if (id === undefined) continue // una notificación (initialized, cancelled…)
      if (!sesion) sesion = acceso.sinSesion ?? { id: 'sin-sesion', cliente: 'agente' }
      if (m.method === 'ping') respuestas.push(rpcOk(id, {}))
      else if (m.method === 'tools/list') {
        respuestas.push(
          rpcOk(id, {
            tools: acceso.herramientas.map((h) => ({
              name: h.nombre,
              description: h.descripcion,
              inputSchema: h.esquema,
              ...(h.soloLee ? { annotations: { readOnlyHint: true } } : {})
            }))
          })
        )
      } else if (m.method === 'tools/call') {
        const h = acceso.herramientas.find((x) => x.nombre === params.name)
        if (!h) {
          respuestas.push(rpcError(id, -32602, `No existe la herramienta «${String(params.name)}».`))
          continue
        }
        // El avance, si quien llama lo pidió (`progressToken`) y acepta eventos. La respuesta se vuelve SSE con el primer aviso.
        const ficha = (params._meta as { progressToken?: unknown } | undefined)?.progressToken
        const quiereAvance = !lote && (typeof ficha === 'string' || typeof ficha === 'number') && /text\/event-stream/i.test(req.headers.accept ?? '')
        const empezo = Date.now()
        let ultimo = -1
        let dicho = ''
        const mandar = (valor: number, message?: string) => {
          if (res.destroyed) return
          if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', ...cabeceras })
          // El protocolo pide que el avance siempre suba, aunque solo sea un latido.
          ultimo = Math.max(valor, ultimo + 0.001)
          evento(res, { jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: ficha, progress: Math.round(ultimo * 1000) / 1000, total: 100, ...(message ? { message } : {}) } })
        }
        const avisar = quiereAvance
          ? (pct: number, texto?: string) => {
              const valor = Number.isFinite(pct) ? Math.max(0, Math.min(99, Math.round(pct * 100))) : 0
              if (texto) dicho = texto
              if (valor >= Math.floor(ultimo) + 1) mandar(valor, dicho || undefined)
            }
          : undefined
        const latido = quiereAvance ? setInterval(() => mandar(Math.max(0, ultimo), `${dicho || 'Trabajando'} (${Math.round((Date.now() - empezo) / 1000)} s)`), LATIDO_MS) : undefined
        let r: ResultadoHerramienta
        try {
          r = await h.correr((params.arguments ?? {}) as Record<string, unknown>, sesion, avisar)
        } catch (error) {
          r = { texto: error instanceof Error ? error.message : String(error), error: true }
        } finally {
          clearInterval(latido)
        }
        // Un dato que la herramienta no conoce se ignora: se dice, para que no parezca que se usó.
        const conocidos = (h.esquema as { properties?: Record<string, unknown> }).properties ?? {}
        const sobran = Object.keys((params.arguments ?? {}) as object).filter((x) => !(x in conocidos))
        if (sobran.length && !r.error) {
          r = { ...r, texto: `${r.texto}\n\nOJO: ${h.nombre} no tiene ${sobran.slice(0, 8).map((x) => `"${x.slice(0, 40)}"`).join(', ')}, así que no lo usé. Sus datos son: ${Object.keys(conocidos).join(', ') || 'ninguno'}.` }
        }
        respuestas.push(
          rpcOk(id, {
            content: [
              { type: 'text', text: r.texto },
              ...[...(r.imagen ? [r.imagen] : []), ...(r.imagenes ?? [])].map((i) => ({ type: 'image', data: i.datos, mimeType: i.tipo }))
            ],
            ...(r.error ? { isError: true } : {})
          })
        )
      } else respuestas.push(rpcError(id, -32601, `Método no disponible: ${m.method}`))
    }
    if (res.headersSent) {
      evento(res, respuestas[0])
      res.end()
      return
    }
    if (respuestas.length === 0) return responder(res, 202, null, cabeceras)
    responder(res, 200, lote ? respuestas : respuestas[0], cabeceras)
  }
}

/** Una contraseña nueva para el servidor. */
export function nuevaContrasena(): string {
  return randomBytes(24).toString('base64url')
}

function rpcOk(id: unknown, result: unknown) {
  return { jsonrpc: '2.0', id, result }
}

function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

function responder(res: ServerResponse, estado: number, cuerpo: unknown, cabeceras: Record<string, string> = {}): void {
  res.writeHead(estado, { ...(cuerpo === null ? {} : { 'Content-Type': 'application/json' }), ...cabeceras })
  res.end(cuerpo === null ? undefined : JSON.stringify(cuerpo))
}

/** Un mensaje por el flujo de eventos. */
function evento(res: ServerResponse, cuerpo: unknown): void {
  res.write(`event: message\ndata: ${JSON.stringify(cuerpo)}\n\n`)
}

function leer(req: IncomingMessage): Promise<string> {
  return new Promise((ok, mal) => {
    let tam = 0
    const partes: Buffer[] = []
    req.on('data', (b: Buffer) => {
      tam += b.length
      if (tam > MAX_CUERPO) {
        mal(new Error('Demasiado grande'))
        req.destroy()
      } else partes.push(b)
    })
    req.on('end', () => ok(Buffer.concat(partes).toString('utf8')))
    req.on('error', mal)
  })
}
