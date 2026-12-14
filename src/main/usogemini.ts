import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { VentanaUso } from '../shared/api'
import { resolverBinario } from './binarios'

/**
 * La cuota de Gemini CLI, leída en silencio con la misma sesión de Google que ya usa el programa (`~/.gemini/oauth_creds.json`):
 * se le pregunta al servicio de Google que usa su `/stats` (`retrieveUserQuota`). No arranca el programa, no abre ventanas y no
 * gasta nada del modelo. Si la sesión se conectó con una llave de API (no con la cuenta), esa llave no tiene cuota que leer.
 */

const SERVICIO = 'https://cloudcode-pa.googleapis.com/v1internal'

const rutaCredenciales = () => join(homedir(), '.gemini', 'oauth_creds.json')

interface Credenciales {
  access_token?: string
  refresh_token?: string
  expiry_date?: number
}

function leerCredenciales(): Credenciales | null {
  try {
    return JSON.parse(readFileSync(rutaCredenciales(), 'utf8')) as Credenciales
  } catch {
    return null
  }
}

/** Con qué cuenta se leyó (huella de su sesión): si el usuario entra con otra cuenta de Google, la lectura vieja ya no vale. */
export function firmaGemini(): string | undefined {
  const c = leerCredenciales()
  return c?.refresh_token ? createHash('sha256').update(c.refresh_token).digest('hex').slice(0, 16) : undefined
}

/** El «cliente» de Google con el que Gemini CLI inicia sesión (público, viene dentro del propio programa instalado). */
function clienteOAuth(): { id: string; secreto: string } | null {
  const bin = resolverBinario('gemini')
  if (!bin) return null
  const candidatos: string[] = []
  try {
    let d = dirname(realpathSync(bin))
    for (let i = 0; i < 6; i++, d = dirname(d)) candidatos.push(d)
  } catch {
    // Sin enlace: quedan los sitios de siempre.
  }
  candidatos.push(join(bin, '..', '..', '@google', 'gemini-cli'), join(bin, '..', 'node_modules', '@google', 'gemini-cli'), join(bin, '..', '..', 'lib', 'node_modules', '@google', 'gemini-cli'))
  for (const d of candidatos) {
    const archivos: string[] = []
    try {
      for (const f of readdirSync(join(d, 'bundle'))) if (f.endsWith('.js')) archivos.push(join(d, 'bundle', f))
    } catch {
      // Versiones viejas: sin bundle.
    }
    archivos.push(join(d, 'node_modules', '@google', 'gemini-cli-core', 'dist', 'src', 'code_assist', 'oauth2.js'))
    for (const f of archivos) {
      try {
        const t = readFileSync(f, 'utf8')
        const id = /OAUTH_CLIENT_ID\s*=\s*["']([^"']+)["']/.exec(t)?.[1]
        const secreto = /OAUTH_CLIENT_SECRET\s*=\s*["']([^"']+)["']/.exec(t)?.[1]
        if (id && secreto) return { id, secreto }
      } catch {
        // Ese archivo no está: el siguiente.
      }
    }
  }
  return null
}

/** Un token que sirva ahora: el guardado si no ha vencido; si no, se renueva con el refresh_token (y se guarda como lo haría el programa). */
async function tokenVigente(): Promise<string> {
  const c = leerCredenciales()
  if (!c) throw new Error('Gemini CLI no está conectado con una cuenta de Google.')
  if (c.access_token && c.expiry_date && c.expiry_date - Date.now() > 60_000) return c.access_token
  if (!c.refresh_token) throw new Error('La sesión de Gemini CLI venció: vuelve a conectarla.')
  const cliente = clienteOAuth()
  if (!cliente) throw new Error('No encuentro el programa de Gemini CLI para renovar su sesión.')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cliente.id, client_secret: cliente.secreto, refresh_token: c.refresh_token, grant_type: 'refresh_token' }),
    signal: AbortSignal.timeout(20_000)
  })
  if (!r.ok) throw new Error('La sesión de Gemini CLI venció: vuelve a conectarla.')
  const j = (await r.json()) as { access_token?: string; expires_in?: number }
  if (!j.access_token) throw new Error('Google no renovó la sesión de Gemini CLI.')
  try {
    writeFileSync(rutaCredenciales(), JSON.stringify({ ...c, access_token: j.access_token, expiry_date: Date.now() + (j.expires_in ?? 3000) * 1000 }, null, 2))
  } catch {
    // Si no se puede guardar, sirve igual para esta lectura.
  }
  return j.access_token
}

async function pedir(metodo: string, cuerpo: unknown, token: string): Promise<Record<string, unknown>> {
  const r = await fetch(`${SERVICIO}:${metodo}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(30_000)
  })
  if (!r.ok) throw new Error(`Google respondió ${r.status} a la cuota de Gemini.`)
  return (await r.json()) as Record<string, unknown>
}

const nombreModelo = (id: string) =>
  id
    .replace(/^gemini-/, 'Gemini ')
    .replace(/-flash-lite/, ' Flash-Lite')
    .replace(/-flash/, ' Flash')
    .replace(/-pro/, ' Pro')
    .replace(/-preview.*/, ' (preview)')

/** La respuesta de `retrieveUserQuota` → una barra por modelo (de cada uno, la cubeta a la que más cerca está de acabarse). */
export function ventanasDeCuotaGemini(respuesta: unknown): VentanaUso[] {
  const cubetas = (respuesta as { buckets?: unknown })?.buckets
  if (!Array.isArray(cubetas)) return []
  const porModelo = new Map<string, VentanaUso>()
  for (const b of cubetas as Record<string, unknown>[]) {
    if (!b || typeof b.modelId !== 'string' || typeof b.remainingFraction !== 'number') continue
    const renueva = typeof b.resetTime === 'string' ? Date.parse(b.resetTime) : NaN
    const v: VentanaUso = { nombre: `${nombreModelo(b.modelId)} · día`, usado: Math.max(0, Math.min(1, 1 - b.remainingFraction)), ...(Number.isFinite(renueva) ? { renueva } : {}) }
    const antes = porModelo.get(b.modelId)
    if (!antes || v.usado > antes.usado) porModelo.set(b.modelId, v)
  }
  return [...porModelo.values()].sort((a, b) => a.nombre.localeCompare(b.nombre))
}

/** Lee la cuota de la cuenta con la que está conectado Gemini CLI. */
export async function leerCuotaGemini(): Promise<VentanaUso[]> {
  const token = await tokenVigente()
  const carga = await pedir('loadCodeAssist', { metadata: { ideType: 'IDE_UNSPECIFIED', platform: 'PLATFORM_UNSPECIFIED', pluginType: 'GEMINI' } }, token)
  const proyecto = typeof carga.cloudaicompanionProject === 'string' ? carga.cloudaicompanionProject : (carga.cloudaicompanionProject as { id?: string } | undefined)?.id
  const cuota = await pedir('retrieveUserQuota', proyecto ? { project: proyecto } : {}, token)
  return ventanasDeCuotaGemini(cuota)
}
