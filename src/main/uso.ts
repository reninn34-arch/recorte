import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { EstadoUso, ServicioUso, VentanaUso } from '../shared/api'
import { guardar } from './disco'
import { recetaVigente } from './recetas'

/**
 * Cuánto le queda a cada cosa que tiene cuota: los agentes (Claude Code, Codex, los demás cuando se quedan sin plan),
 * la voz de Google y los créditos de Flow. Se lee lo que cada uno informa, sin gastar:
 * - Claude Code cuenta su uso (5 horas y semana) en cada turno (`rate_limit_event` de stream-json).
 * - Codex lo deja en sus sesiones (`~/.codex/sessions`, el `rate_limits` de cada `token_count`).
 * - La voz de Google no dice cuánto queda: se cuentan las frases de hoy y se recuerda cuándo se acabó la del día.
 * - Los demás agentes no lo dicen: se recuerda hasta cuándo se quedaron sin plan.
 * Vive en `userData/uso.json`.
 */

interface Datos {
  /** La última lectura de Claude y de qué cuenta era (si el usuario cambia de cuenta, no vale). */
  claude?: { ventanas: VentanaUso[]; leido: number; cuenta?: string }
  /** Hasta cuándo se quedó sin plan cada agente (ms), si lo dijo. */
  /** La última lectura del `/usage` de Antigravity (cuota por familia de modelos). */
  /** `firma`: la autorización con la que se leyó (si se autoriza otra cuenta, la lectura ya no vale). */
  antigravity?: { ventanas: VentanaUso[]; leido: number; firma?: string }
  /** La última lectura de la cuota de Gemini CLI (la de su cuenta de Google); `firma`: con qué cuenta se leyó. */
  gemini?: { ventanas: VentanaUso[]; leido: number; firma?: string }
  /** La última lectura del cupo de Muse Code (`muse usage --json`) y de qué cuenta de Meta era. */
  muse?: { ventanas: VentanaUso[]; leido: number; cuenta?: string; plan?: string }
  /** El mayor saldo de créditos visto de cada cuenta de Flow: la barra se mide contra él (Flow no dice el total del plan). */
  flowMax?: Record<string, number>
  agotados: Record<string, { hasta?: number; leido: number }>
  voz?: { dia: string; frases: number; /** De qué cuenta de Google (o «llave») son las frases de hoy. */ cuenta?: string; agotadaHasta?: number; ultimoError?: string }
  /** Cuántas veces trabajó cada agente desde Obsicut, por día local (los últimos 14): lo único que se sabe de los que no informan su uso. */
  turnos?: Record<string, Record<string, number>>
}

let archivo = ''
let datos: Datos = { agotados: {} }

export function iniciarUso(ruta: string) {
  archivo = ruta
  try {
    const leido = JSON.parse(readFileSync(ruta, 'utf8')) as Partial<Datos>
    datos = { agotados: leido.agotados ?? {}, ...(leido.claude ? { claude: leido.claude } : {}), ...(leido.antigravity ? { antigravity: leido.antigravity } : {}), ...(leido.gemini ? { gemini: leido.gemini } : {}), ...(leido.muse ? { muse: leido.muse } : {}), ...(leido.flowMax ? { flowMax: leido.flowMax } : {}), ...(leido.voz ? { voz: leido.voz } : {}), ...(leido.turnos ? { turnos: leido.turnos } : {}) }
  } catch {
    datos = { agotados: {} }
  }
}

/** Si la última escritura de uso.json falló (el dato sigue en memoria y se reintenta en la siguiente). */
let falloGuardado = false

const grabar = () => {
  // Un fallo al guardar no debe romper lo que lo llamó (un turno del agente ya hecho): se avisa en el panel de uso.
  try {
    if (archivo) guardar(archivo, JSON.stringify(datos, null, 2))
    falloGuardado = false
  } catch {
    falloGuardado = true
  }
}

// Los nombres de las ventanas son de la receta de los agentes (recetas.ts): si un agente estrena una, se suma sin versión de la app.
const NOMBRE_VENTANA = (): Record<string, string> => recetaVigente().uso.ventanasClaude

/** Un `rate_limit_event` de Claude Code: el uso de cada ventana (0 a 1) y cuándo se renueva. */
export function apuntarClaude(info: unknown, ahora = Date.now(), cuenta: string | undefined = cuentaClaude()): void {
  if (!info || typeof info !== 'object') return
  const i = info as Record<string, unknown>
  const ventanas: VentanaUso[] = []
  const unificadas = i.unifiedWindows && typeof i.unifiedWindows === 'object' ? (i.unifiedWindows as Record<string, Record<string, unknown>>) : {}
  for (const [clave, v] of Object.entries(unificadas)) {
    if (!v || typeof v.utilization !== 'number') continue
    ventanas.push({ nombre: NOMBRE_VENTANA()[clave] ?? clave, usado: Math.max(0, Math.min(1, v.utilization)), ...(typeof v.resetsAt === 'number' ? { renueva: v.resetsAt * 1000 } : {}) })
  }
  // Sin las ventanas unificadas (versiones anteriores), la que viene suelta.
  if (!ventanas.length && typeof i.utilization === 'number') {
    ventanas.push({
      nombre: NOMBRE_VENTANA()[String(i.rateLimitType)] ?? String(i.rateLimitType ?? 'plan'),
      usado: Math.max(0, Math.min(1, i.utilization)),
      ...(typeof i.resetsAt === 'number' ? { renueva: i.resetsAt * 1000 } : {})
    })
  }
  if (!ventanas.length) return
  // Una lectura más vieja que la guardada de la misma cuenta (una consulta lenta que acaba tarde) no la reemplaza.
  if (datos.claude && datos.claude.cuenta === cuenta && datos.claude.leido > ahora) return
  datos.claude = { ventanas, leido: ahora, ...(cuenta ? { cuenta } : {}) }
  grabar()
}

/** Busca el `rate_limit_event` en lo que imprimió Claude Code (stream-json) y lo apunta. */
export function apuntarClaudeDeSalida(salida: string, ahora = Date.now(), cuenta: string | undefined = cuentaClaude()): boolean {
  let visto = false
  for (const l of salida.split(/\r?\n/)) {
    if (!l.includes('rate_limit_event')) continue
    try {
      const ev = JSON.parse(l) as { type?: string; rate_limit_info?: unknown }
      if (ev.type === 'rate_limit_event') {
        apuntarClaude(ev.rate_limit_info, ahora, cuenta)
        visto = true
      }
    } catch {
      // Una línea cortada: se mira la siguiente.
    }
  }
  return visto
}

const VENTANA_AGY = (): Record<string, string> => recetaVigente().uso.plazos

/**
 * La respuesta de `/usage` de Antigravity (Markdown) → una ventana por familia de modelos y plazo. Dice cuánto «queda»
 * (`Weekly 100% remaining (resets Dec 19, 2026, 18:42 UTC)`); aquí se guarda cuánto se ha usado.
 */
export function deUsoAntigravity(texto: string): VentanaUso[] {
  const ventanas: VentanaUso[] = []
  const desde = texto.search(/quota limits/i)
  const nombreFamilia = (t: string) => t.replace(/\s+models?$/i, '').replace(/\s+and\s+/gi, ' y ').trim()
  const poner = (familia: string, plazo: string, quedan: number, reinicio?: string) => {
    const hora = reinicio ? Date.parse(reinicio.replace(/,\s*(\d{1,2}:\d{2})/, ' $1')) : NaN
    ventanas.push({ nombre: `${familia} · ${VENTANA_AGY()[plazo.toLowerCase()] ?? plazo}`, usado: (100 - Math.max(0, Math.min(100, quedan))) / 100, ...(Number.isFinite(hora) ? { renueva: hora } : {}) })
  }
  // Formato real del servidor: la familia en una línea y cada plazo en una línea hija («- Weekly Limit Remaining: 100% remaining (resets …)»), con negritas.
  let familiaActual = ''
  for (const linea of (desde >= 0 ? texto.slice(desde) : texto).replace(/\*\*/g, '').split(/\r?\n/)) {
    const hija = /^\s*-\s*(weekly|five hour|daily|monthly)\b[^:]*:\s*(\d+(?:\.\d+)?)\s*%\s*remaining(?:\s*\(resets\s+([^)]+)\))?/i.exec(linea)
    if (hija) {
      if (familiaActual) poner(familiaActual, hija[1], Number(hija[2]), hija[3])
      continue
    }
    const fam = /^\s*-\s*([^:()]*\bmodels?)\s*$/i.exec(linea)
    if (fam) {
      familiaActual = nombreFamilia(fam[1])
      continue
    }
    const m = /^\s*[-*]\s*([^:(]+?)\s*(?:\([^)]*\))?\s*:\s*(.+)$/.exec(linea)
    if (!m) continue
    const familia = m[1].replace(/\s+models?$/i, '').replace(/\s+and\s+/gi, ' y ').trim()
    for (const w of m[2].matchAll(/(weekly|five hour|daily|monthly)\s+(\d+(?:\.\d+)?)\s*%\s*remaining(?:\s*\(resets\s+([^)]+)\))?/gi)) {
      const quedan = Math.max(0, Math.min(100, Number(w[2])))
      const hora = w[3] ? Date.parse(w[3].replace(/,\s*(\d{1,2}:\d{2})/, ' $1')) : NaN
      ventanas.push({ nombre: `${familia} · ${VENTANA_AGY()[w[1].toLowerCase()] ?? w[1]}`, usado: (100 - quedan) / 100, ...(Number.isFinite(hora) ? { renueva: hora } : {}) })
    }
  }
  return ventanas
}

const num = (x: unknown): number | undefined => {
  const n = typeof x === 'string' && x.trim() !== '' ? Number(x) : x
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}
const hora = (x: unknown): number | undefined => {
  if (typeof x === 'number') return x > 1e12 ? x : x * 1000
  if (typeof x === 'string') {
    const t = Date.parse(x)
    return Number.isFinite(t) ? t : undefined
  }
  if (x && typeof x === 'object' && typeof (x as { seconds?: unknown }).seconds !== 'undefined') {
    const s = num((x as { seconds?: unknown }).seconds)
    return s === undefined ? undefined : s * 1000
  }
  return undefined
}

/**
 * La salida de `antigravity usage --output-format json` (o cualquier JSON de cuota con cubetas): recorre el objeto y toma cada
 * cubeta que diga cuánto queda (`remainingFraction`, `remaining_fraction`, `remainingPercent`…) con su nombre y cuándo se renueva.
 * No se apoya en una forma fija: Google la cambia de una versión a otra.
 */
export function deUsoJson(valor: unknown): VentanaUso[] {
  const ventanas: VentanaUso[] = []
  const vistos = new Set<string>()
  const visitar = (v: unknown, camino: string[], nivel: number, grupo?: string) => {
    if (!v || typeof v !== 'object' || nivel > 8) return
    if (Array.isArray(v)) {
      v.forEach((x, i) => visitar(x, [...camino, String(i)], nivel + 1, grupo))
      return
    }
    const o = v as Record<string, unknown>
    const fraccion = num(o.remainingFraction ?? o.remaining_fraction)
    const porcentaje = num(o.remainingPercent ?? o.remaining_percent ?? o.percentRemaining ?? o.percent_remaining)
    const usadoDicho = num(o.usedFraction ?? o.used_fraction)
    const quedan = fraccion !== undefined ? fraccion : porcentaje !== undefined ? porcentaje / 100 : usadoDicho !== undefined ? 1 - usadoDicho : undefined
    if (quedan !== undefined) {
      const texto = (k: string[]) => k.map((c) => o[c]).find((x): x is string => typeof x === 'string' && x.trim() !== '')
      const propio = texto(['displayName', 'display_name', 'modelDisplayName', 'name', 'label', 'modelId', 'model_id', 'model', 'groupName', 'group'])
      // El nombre del grupo padre acompaña al de la cubeta: dos grupos con el mismo plazo y hora de renovación no se funden en una.
      const modelo = propio && grupo && propio !== grupo ? `${grupo} · ${propio}` : (propio ?? grupo)
      const plazo = texto(['window', 'period', 'interval', 'timeWindow', 'duration', 'bucketName', 'bucket', 'type', 'tokenType'])
      const ultimo = camino.filter((c) => !/^\d+$/.test(c) && !/^(buckets?|quotaBuckets?|quota_buckets?|groups?|models?|quotas?|summary|data|result)$/i.test(c)).pop()
      const etiqueta = [modelo ?? ultimo ?? 'Cuota', plazo && plazo !== modelo && !/^requests?$/i.test(plazo) ? (VENTANA_AGY()[plazo.toLowerCase().replace(/_/g, ' ')] ?? plazo.replace(/_/g, ' ').toLowerCase()) : undefined].filter(Boolean).join(' · ')
      const renueva = hora(o.resetTime ?? o.reset_time ?? o.resetsAt ?? o.resets_at ?? o.resetAt)
      const clave = `${etiqueta}|${renueva ?? ''}`
      if (!vistos.has(clave)) {
        vistos.add(clave)
        ventanas.push({ nombre: etiqueta, usado: Math.max(0, Math.min(1, 1 - quedan)), ...(renueva ? { renueva } : {}) })
      }
      return
    }
    // Un objeto que trae su propio nombre y cubetas dentro es un grupo: su nombre baja a ellas.
    const nombreGrupo = ['displayName', 'display_name', 'name', 'label', 'modelId', 'model_id', 'groupName'].map((k) => o[k]).find((x): x is string => typeof x === 'string' && x.trim() !== '')
    for (const [k, x] of Object.entries(o)) visitar(x, [...camino, k], nivel + 1, nombreGrupo ?? grupo)
  }
  visitar(valor, [], 0)
  return ventanas
}

/** Lo que dijo `antigravity usage` (JSON, o Markdown/texto si no lo es) → ventanas. */
export function deSalidaUsoAntigravity(salida: string): VentanaUso[] {
  const t = salida.trim()
  const ini = t.search(/[{[]/)
  if (ini >= 0) {
    try {
      const v = deUsoJson(JSON.parse(t.slice(ini)))
      if (v.length) return v
    } catch {
      // No era JSON entero: se prueba como texto.
    }
  }
  const delTexto = deUsoAntigravity(t)
  if (delTexto.length) return delTexto
  // Líneas sueltas del estilo «Gemini 4 · semana: 80% remaining (resets …)».
  const ventanas: VentanaUso[] = []
  for (const l of t.replace(/\*\*/g, '').split(/\r?\n/)) {
    const m = /^\s*(?:[-*]\s*)?([^:\n]{2,60}?)\s*:\s*(\d+(?:\.\d+)?)\s*%\s*(remaining|left|used)(?:\s*\(resets?\s+([^)]+)\))?/i.exec(l)
    if (!m) continue
    const n = Math.max(0, Math.min(100, Number(m[2])))
    const reinicio = m[4] ? Date.parse(m[4].replace(/,\s*(\d{1,2}:\d{2})/, ' $1')) : NaN
    ventanas.push({ nombre: m[1].trim(), usado: (/used/i.test(m[3]) ? n : 100 - n) / 100, ...(Number.isFinite(reinicio) ? { renueva: reinicio } : {}) })
  }
  return ventanas
}

/** Apunta lo que dijo el uso de Antigravity (si trae cuota). */
export function apuntarAntigravity(texto: string, ahora = Date.now(), firma?: string): boolean {
  const ventanas = deSalidaUsoAntigravity(texto)
  if (!ventanas.length) return false
  datos.antigravity = { ventanas, leido: ahora, ...(firma ? { firma } : {}) }
  grabar()
  return true
}

/** Apunta la cuota de Gemini CLI (ya hecha ventanas) leída con esta cuenta. */
export function apuntarGemini(ventanas: VentanaUso[], ahora = Date.now(), firma?: string): boolean {
  if (!ventanas.length) return false
  datos.gemini = { ventanas, leido: ahora, ...(firma ? { firma } : {}) }
  grabar()
  return true
}
/** El cupo de Muse Code: la salida de `muse usage --json` (ventana de 5 horas y semana). */
export function deUsoMuse(salida: string): { ventanas: VentanaUso[]; plan?: string } {
  try {
    const a = (JSON.parse(salida.slice(salida.indexOf('{'), salida.lastIndexOf('}') + 1)) as { allowance?: Record<string, unknown> }).allowance ?? {}
    const ventanas: VentanaUso[] = []
    for (const [clave, nombre] of [['window', '5 horas'], ['weekly', 'semana']]) {
      const v = a[clave] as { usedPercent?: unknown; resetsAtMs?: unknown } | null | undefined
      if (typeof v?.usedPercent !== 'number') continue
      ventanas.push({ nombre, usado: Math.max(0, Math.min(1, v.usedPercent / 100)), ...(typeof v.resetsAtMs === 'number' ? { renueva: v.resetsAtMs } : {}) })
    }
    return { ventanas, ...(typeof a.tier === 'string' ? { plan: a.tier } : {}) }
  } catch {
    return { ventanas: [] }
  }
}
/** Apunta el cupo de Muse leído con esta cuenta (si trae ventanas). */
export function apuntarMuse(salida: string, ahora = Date.now(), cuenta?: string): boolean {
  const { ventanas, plan } = deUsoMuse(salida)
  if (!ventanas.length) return false
  datos.muse = { ventanas, leido: ahora, ...(cuenta ? { cuenta } : {}), ...(plan ? { plan } : {}) }
  grabar()
  return true
}
/** Cuándo se leyó por última vez la cuota de Gemini CLI con esta cuenta (ms), o 0. */
export const geminiLeido = (firma?: string): number => (datos.gemini && datos.gemini.firma === firma ? datos.gemini.leido : 0)

/** Cuándo se leyó por última vez el uso de Antigravity con esta autorización (ms), o 0 (nunca, o era de otra cuenta). */
export const antigravityLeido = (firma?: string): number => (datos.antigravity && datos.antigravity.firma === firma ? datos.antigravity.leido : 0)

const nombreVentanaMin = (min: number) => (min <= 300 ? '5 horas' : min <= 1440 ? 'día' : min <= 10080 ? 'semana' : 'mes')

/** El último uso que Codex dejó en sus sesiones (sin gastar nada). */
export function leerCodex(carpeta = join(homedir(), '.codex', 'sessions')): { ventanas: VentanaUso[]; leido: number; plan?: string } | null {
  if (!existsSync(carpeta)) return null
  // Las sesiones van por año/mes/día: las más nuevas primero.
  const archivos: { ruta: string; t: number }[] = []
  const recorrer = (dir: string, nivel: number) => {
    let nombres: string[] = []
    try {
      nombres = readdirSync(dir)
    } catch {
      return
    }
    for (const n of nombres.sort().reverse().slice(0, nivel < 3 ? 3 : 40)) {
      const ruta = join(dir, n)
      if (nivel < 3) recorrer(ruta, nivel + 1)
      else if (n.endsWith('.jsonl')) archivos.push({ ruta, t: statSync(ruta).mtimeMs })
    }
  }
  recorrer(carpeta, 0)
  // De cada sesión sale su último evento con cuota; vale el más reciente por la hora del evento, no por la del archivo.
  let mejor: { ventanas: VentanaUso[]; leido: number; plan?: string; orden: number } | null = null
  for (const a of archivos.sort((x, y) => y.t - x.t).slice(0, 8)) {
    let texto = ''
    try {
      texto = readFileSync(a.ruta, 'utf8')
    } catch {
      continue
    }
    const lineas = texto.split(/\r?\n/)
    for (let i = lineas.length - 1; i >= 0; i--) {
      if (!lineas[i].includes('"rate_limits"')) continue
      try {
        const ev = JSON.parse(lineas[i]) as { timestamp?: unknown; payload?: { rate_limits?: Record<string, unknown> } }
        const r = ev.payload?.rate_limits
        if (!r) continue
        const ventanas: VentanaUso[] = []
        for (const clave of ['primary', 'secondary']) {
          const v = r[clave] as { used_percent?: unknown; window_minutes?: unknown; resets_at?: unknown } | null
          if (!v || typeof v.used_percent !== 'number') continue
          ventanas.push({
            nombre: typeof v.window_minutes === 'number' ? nombreVentanaMin(v.window_minutes) : 'plan',
            usado: Math.max(0, Math.min(1, v.used_percent / 100)),
            ...(typeof v.resets_at === 'number' ? { renueva: v.resets_at * 1000 } : {})
          })
        }
        // La hora es la del evento con la cuota, no la del archivo (que cambia con cualquier otra línea que se le añada);
        // sin hora válida queda desconocida (0): no sirve para decir que una lectura es posterior a un aviso.
        const hora = typeof ev.timestamp === 'string' ? Date.parse(ev.timestamp) : NaN
        if (ventanas.length) {
          const orden = Number.isFinite(hora) ? hora : a.t
          if (!mejor || orden > mejor.orden) mejor = { ventanas, leido: Number.isFinite(hora) ? hora : 0, orden, ...(typeof r.plan_type === 'string' ? { plan: r.plan_type } : {}) }
          break
        }
      } catch {
        // Línea rota: la anterior.
      }
    }
  }
  if (!mejor) return null
  const { orden: _orden, ...lectura } = mejor
  return lectura
}

const diaLocal = (t: number) => new Date(t).toLocaleDateString('en-CA')

/** Un agente trabajó un turno desde Obsicut (se cuenta, para los que no dicen cuánto llevan). */
export function apuntarTurno(agente: string, ahora = Date.now(), inicio?: number): void {
  const turnos = (datos.turnos ??= {})
  const dias = (turnos[agente] ??= {})
  const hoy = diaLocal(ahora)
  dias[hoy] = (dias[hoy] ?? 0) + 1
  for (const d of Object.keys(dias).sort().slice(0, -14)) delete dias[d]
  // Si trabajó un turno completo, tiene plan: un «sin plan» anterior ya no vale (el de los que no informan su uso, que nada más lo desmentiría).
  // Solo el que se avisó antes de que empezara el turno: uno más nuevo (de otro turno en paralelo) se queda.
  const aviso = datos.agotados[agente]
  if (aviso && (inicio === undefined || aviso.leido <= inicio)) delete datos.agotados[agente]
  grabar()
}

/** Los turnos de hoy y de los últimos 7 días de un agente. */
export function actividadDe(agente: string, ahora = Date.now()): { hoy: number; semana: number } {
  const dias = datos.turnos?.[agente] ?? {}
  let semana = 0
  // Días de calendario locales (restar 24 h falla en los cambios de horario).
  const d = new Date(ahora)
  for (let i = 0; i < 7; i++) {
    semana += dias[diaLocal(new Date(d.getFullYear(), d.getMonth(), d.getDate() - i, 12).getTime())] ?? 0
  }
  return { hoy: dias[diaLocal(ahora)] ?? 0, semana }
}

/** Un agente se quedó sin plan (el LimiteUso): hasta cuándo, si lo dijo. */
export function apuntarAgotado(agente: string, hasta: number | undefined, ahora = Date.now()): void {
  datos.agotados[agente] = { ...(hasta ? { hasta } : {}), leido: ahora }
  grabar()
}

/** El día de la cuota de Gemini: se renueva a medianoche de California. */
function diaPacifico(t: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t))
}
/** La próxima medianoche de California (cuando se renueva la cuota del día de Gemini), en ms. */
export function proximaMedianochePacifico(t: number): number {
  const hoy = diaPacifico(t)
  // Se busca la primera hora en punto en que ya es otro día allá (con o sin horario de verano).
  let h = Math.ceil(t / 3600_000) * 3600_000
  while (diaPacifico(h) === hoy) h += 3600_000
  return h
}

/** Una frase de voz con la cuenta o la clave de Google: hecha, o la cuota del día se acabó. */
export function apuntarVoz(r: 'hecha' | 'cuota-dia' | 'limite', ahora = Date.now(), detalle?: string, cuenta?: string): void {
  const dia = diaPacifico(ahora)
  // Las frases se cuentan por cuenta (o por llave): al entrar con otra cuenta el contador empieza de cero.
  let v = datos.voz?.dia === dia ? datos.voz : { dia, frases: 0 }
  if (cuenta && v.cuenta !== cuenta) v = { dia, frases: 0, cuenta }
  if (cuenta) v.cuenta = cuenta
  if (r === 'hecha') {
    v.frases += 1
    delete v.agotadaHasta
    delete v.ultimoError
  } else {
    // Con la cuenta, Google responde igual al límite por minuto que al del día: solo se da por agotada una hora y se reintenta.
    v.agotadaHasta = r === 'limite' ? ahora + 60 * 60_000 : proximaMedianochePacifico(ahora)
    if (detalle) v.ultimoError = detalle.slice(0, 300)
  }
  datos.voz = v
  grabar()
}

/** Borra la marca de «agotada» (al conectar o salir de la cuenta de la voz). */
export function limpiarVozAgotada(): void {
  if (!datos.voz) return
  delete datos.voz.agotadaHasta
  delete datos.voz.ultimoError
  grabar()
}

/** Si la voz de Google está agotada ahora (hasta cuándo). */
export function vozAgotadaHasta(ahora = Date.now()): number | null {
  const h = datos.voz?.agotadaHasta
  return h && h > ahora ? h : null
}

/** La cuenta con la que está conectado Claude Code (puede no ser la de la app de Claude del usuario). */
export function cuentaClaude(ruta = join(homedir(), '.claude.json')): string | undefined {
  try {
    const c = JSON.parse(readFileSync(ruta, 'utf8')) as { oauthAccount?: { emailAddress?: unknown } }
    return typeof c.oauthAccount?.emailAddress === 'string' ? c.oauthAccount.emailAddress : undefined
  } catch {
    return undefined
  }
}

/** Si la última lectura de Claude es de la cuenta con la que está conectado ahora. */
export function claudeVigente(cuenta: string | undefined = cuentaClaude()): boolean {
  const c = datos.claude
  return Boolean(c && c.cuenta === cuenta)
}

/** Cuándo se leyó por última vez el uso de Claude con la cuenta de ahora (ms), o 0 (nunca, o era de otra cuenta). */
export function claudeLeido(): number {
  return claudeVigente() ? (datos.claude?.leido ?? 0) : 0
}

/** Frases de voz gratis que da Google por cuenta y día (aproximado). */
const FRASES_VOZ_DIA = 10
/** Los créditos mensuales de los planes de Google con Flow (Pro y Ultra): de ahí se parte hasta ver un saldo mayor. */
const PLANES_FLOW = [1000, 25000]
const NIVEL_ALTO = 0.9
/** Cuánto vale un «sin plan» de un agente que no informa su uso (ms). */
const AVISO_SIN_DATOS_MS = 6 * 3600_000

/**
 * «Sin plan hasta tal hora» vale mientras no haya una lectura posterior que diga que sí queda cuota. Si el agente
 * dice su uso (Claude, Codex) y es más nuevo que el aviso y ninguna ventana vigente está llena, el aviso era viejo.
 */
function agotadoVigente(hasta: number | undefined, avisadoEn: number | undefined, ventanas: VentanaUso[], leido: number | undefined, ahora: number): number | undefined {
  if (!hasta) return undefined
  const llena = ventanas.some((v) => (!v.renueva || v.renueva > ahora) && v.usado >= 0.999)
  if (leido && avisadoEn && leido > avisadoEn && ventanas.length && !llena) return undefined
  return hasta
}

function nivelDe(ventanas: VentanaUso[], agotadoHasta: number | undefined, ahora: number): ServicioUso['nivel'] {
  if (agotadoHasta && agotadoHasta > ahora) return 'agotado'
  // Una ventana que ya se renovó no cuenta.
  const vigentes = ventanas.filter((v) => !v.renueva || v.renueva > ahora)
  if (vigentes.some((v) => v.usado >= 0.999)) return 'agotado'
  if (vigentes.some((v) => v.usado >= NIVEL_ALTO)) return 'alto'
  return ventanas.length ? 'ok' : 'sin-datos'
}

const NOMBRES: Record<string, string> = { claude: 'Claude Code', codex: 'ChatGPT · Codex', gemini: 'Gemini CLI', kimi: 'Kimi', opencode: 'OpenCode', antigravity: 'Antigravity', muse: 'Muse Code' }

/**
 * El uso de todo, para el panel y el MCP. `agentes`: los agentes instalados (sus ids); `flow`: los créditos de cada
 * cuenta de Flow (null si no se han leído); `voz`: si hay cuenta o clave de voz conectada.
 */
export function estadoUso(op: { agentes: string[]; firmaAntigravity?: string; firmaGemini?: string; cuentaMuse?: string; cuentaVoz?: string; flow?: { correo: string; creditos: number | null; leido?: number }[]; voz: boolean; vozConCuenta?: boolean }, ahora = Date.now()): EstadoUso {
  const servicios: ServicioUso[] = []
  for (const id of op.agentes) {
    const agotado = datos.agotados[id]
    const aviso = agotado?.hasta && agotado.hasta > ahora ? agotado.hasta : undefined
    // Los que no dicen su uso (Gemini, Kimi, OpenCode, Antigravity) no pueden desmentir el aviso: dura a lo más unas
    // horas, para que subir de plan (o que se renueve antes de lo dicho) no lo deje pegado días.
    const vigenteSinDatos = id === 'claude' || id === 'codex' || (id === 'muse' && Boolean(datos.muse) && datos.muse?.cuenta === op.cuentaMuse) || (id === 'antigravity' && Boolean(datos.antigravity) && datos.antigravity?.firma === op.firmaAntigravity) || !agotado?.leido || ahora - agotado.leido < AVISO_SIN_DATOS_MS
    let hasta = vigenteSinDatos ? aviso : undefined
    if (id === 'claude') {
      // Una lectura de otra cuenta (el usuario cambió de cuenta en Claude Code) no vale: se vuelve a leer.
      const c = claudeVigente() ? datos.claude : undefined
      // Las ventanas que ya se renovaron vuelven a cero.
      const ventanas = (c?.ventanas ?? []).map((v) => (v.renueva && v.renueva <= ahora ? { ...v, usado: 0, renueva: undefined } : v))
      const cuenta = cuentaClaude()
      hasta = agotadoVigente(aviso, agotado?.leido, ventanas, c?.leido, ahora)
      servicios.push({
        id,
        nombre: NOMBRES[id],
        ventanas,
        ...(cuenta ? { cuenta } : {}),
        ...(c ? { leido: c.leido } : {}),
        ...(hasta ? { agotadoHasta: hasta } : {}),
        nivel: nivelDe(ventanas, hasta, ahora),
        actividad: actividadDe(id, ahora),
        actualizable: true
      })
      continue
    }
    if (id === 'codex') {
      const c = leerCodex()
      const ventanas = (c?.ventanas ?? []).map((v) => (v.renueva && v.renueva <= ahora ? { ...v, usado: 0, renueva: undefined } : v))
      hasta = agotadoVigente(aviso, agotado?.leido, ventanas, c?.leido, ahora)
      servicios.push({
        id,
        nombre: NOMBRES[id],
        ventanas,
        ...(c ? { leido: c.leido } : {}),
        ...(c?.plan ? { nota: `Plan ${c.plan}` } : {}),
        ...(hasta ? { agotadoHasta: hasta } : {}),
        nivel: nivelDe(ventanas, hasta, ahora),
        actividad: actividadDe(id, ahora)
      })
      continue
    }
    if (id === 'gemini' && datos.gemini && datos.gemini.firma === op.firmaGemini) {
      const c = datos.gemini
      const ventanas = c.ventanas.map((v) => (v.renueva && v.renueva <= ahora ? { ...v, usado: 0, renueva: undefined } : v))
      hasta = agotadoVigente(aviso, agotado?.leido, ventanas, c.leido, ahora)
      servicios.push({ id, nombre: NOMBRES[id], ventanas, leido: c.leido, ...(hasta ? { agotadoHasta: hasta } : {}), nivel: nivelDe(ventanas, hasta, ahora), actividad: actividadDe(id, ahora), actualizable: true })
      continue
    }
    if (id === 'antigravity' && datos.antigravity && datos.antigravity.firma === op.firmaAntigravity) {
      const c = datos.antigravity
      const ventanas = c.ventanas.map((v) => (v.renueva && v.renueva <= ahora ? { ...v, usado: 0, renueva: undefined } : v))
      hasta = agotadoVigente(aviso, agotado?.leido, ventanas, c.leido, ahora)
      servicios.push({ id, nombre: NOMBRES[id], ventanas, leido: c.leido, ...(hasta ? { agotadoHasta: hasta } : {}), nivel: nivelDe(ventanas, hasta, ahora), actividad: actividadDe(id, ahora), actualizable: true })
      continue
    }
    if (id === 'muse') {
      // Lo leído con otra cuenta de Meta no vale: se vuelve a leer.
      const c = datos.muse?.cuenta === op.cuentaMuse ? datos.muse : undefined
      const ventanas = (c?.ventanas ?? []).map((v) => (v.renueva && v.renueva <= ahora ? { ...v, usado: 0, renueva: undefined } : v))
      hasta = agotadoVigente(aviso, agotado?.leido, ventanas, c?.leido, ahora)
      const nota = c ? (c.plan ? `Plan ${c.plan}` : '') : 'Su uso se lee con «Actualizar» (no gasta cupo).'
      servicios.push({ id, nombre: NOMBRES[id], ventanas, ...(op.cuentaMuse ? { cuenta: op.cuentaMuse } : {}), ...(c ? { leido: c.leido } : {}), ...(nota ? { nota } : {}), ...(hasta ? { agotadoHasta: hasta } : {}), nivel: nivelDe(ventanas, hasta, ahora), actividad: actividadDe(id, ahora), actualizable: true })
      continue
    }
    // Los demás no dicen cuánto llevan: Obsicut cuenta lo que trabajan desde aquí y avisa si se quedan sin plan.
    servicios.push({
      id,
      nombre: NOMBRES[id] ?? id,
      ventanas: [],
      ...(hasta ? { agotadoHasta: hasta } : {}),
      nota: hasta ? undefined : id === 'antigravity' || id === 'gemini' ? 'Su uso se lee con «Actualizar» (no gasta cuota).' : 'Su plan no informa cuánto queda: Obsicut cuenta lo que trabaja desde aquí y avisa si se queda sin plan.',
      actividad: actividadDe(id, ahora),
      ...(id === 'antigravity' || id === 'gemini' ? { actualizable: true } : {}),
      nivel: hasta ? 'agotado' : 'sin-datos'
    })
  }
  if (op.voz) {
    // Solo cuentan las frases de la cuenta que está conectada ahora (o de la llave si no hay cuenta).
    const delDia = datos.voz?.dia === diaPacifico(ahora) ? datos.voz : undefined
    const v = delDia && (delDia.cuenta === undefined || delDia.cuenta === (op.cuentaVoz ?? 'llave')) ? delDia : undefined
    const hasta = vozAgotadaHasta(ahora) ?? undefined
    // Con la cuenta de Google gratis son unas 10 frases al día: eso da la barra. Con una clave de AI Studio no hay tope que medir.
    const ventanas: VentanaUso[] = op.vozConCuenta !== false
      ? [{ nombre: 'día', usado: hasta ? 1 : Math.min(0.99, (v?.frases ?? 0) / FRASES_VOZ_DIA), renueva: proximaMedianochePacifico(ahora) }]
      : []
    servicios.push({
      id: 'voz',
      nombre: 'Voz de Google',
      ventanas,
      nota: `${v?.frases ?? 0} frases hoy${ventanas.length ? ` de unas ${FRASES_VOZ_DIA} gratis (es un cálculo: Google no dice cuánto queda y avisa cuando se acaba)` : ' con tu clave de AI Studio (sin tope que medir)'}.${datos.voz?.ultimoError ? ` Último error: ${datos.voz.ultimoError}` : ''}`,
      ...(hasta ? { agotadoHasta: hasta } : {}),
      nivel: ventanas.length ? nivelDe(ventanas, hasta, ahora) : hasta ? 'agotado' : 'sin-datos'
    })
  }
  if (op.flow?.length) {
    const leidas = op.flow.filter((c) => c.creditos !== null)
    const creditos = leidas.reduce((s, c) => s + (c.creditos ?? 0), 0)
    // Flow no dice el total del plan: la barra se mide contra el mayor saldo visto (y, al principio, contra los planes conocidos).
    const maximos = (datos.flowMax ??= {})
    let hayCambio = false
    for (const c of leidas) {
      const n = c.creditos ?? 0
      if (n > (maximos[c.correo] ?? 0)) {
        maximos[c.correo] = n
        hayCambio = true
      }
    }
    if (hayCambio) grabar()
    // La referencia sale del mayor saldo visto (nunca del saldo que queda), así no baja de plan al gastar créditos.
    const total = leidas.reduce((s, c) => s + (PLANES_FLOW.find((p) => p >= (maximos[c.correo] ?? 0)) ?? maximos[c.correo] ?? 0), 0)
    const ventanas: VentanaUso[] = leidas.length && total > 0 ? [{ nombre: 'créditos', usado: Math.max(0, Math.min(1, 1 - creditos / total)) }] : []
    servicios.push({
      id: 'flow',
      nombre: 'Google Flow',
      ventanas,
      ...(leidas.length ? { creditos } : {}),
      nota: leidas.length ? `Quedan ${creditos} créditos en ${leidas.length === 1 ? 'tu cuenta' : `${leidas.length} cuentas`}${ventanas.length ? `, de unos ${total} (la barra es un cálculo: Flow no dice el total de tu plan)` : ''}` : 'Créditos sin leer',
      ...(leidas.length ? { leido: Math.max(...leidas.map((c) => c.leido ?? 0)) } : {}),
      nivel: !leidas.length ? 'sin-datos' : creditos < 20 ? (creditos <= 0 ? 'agotado' : 'alto') : 'ok',
      actualizable: true
    })
  }
  return { servicios, ...(falloGuardado ? { aviso: 'No pude guardar el uso en el disco: se ve bien ahora, pero puede perderse si cierras Obsicut.' } : {}) }
}

/** Una lectura de antes de empezar solo sirve para comparar si es de hace poco. */
const LECTURA_FRESCA = 30 * 60_000

/**
 * Cuánto subió el cupo de un agente entre dos lecturas: la ventana más larga que siga siendo la misma (si se renovó en
 * medio, no se puede saber). null si no hay dos lecturas que comparar.
 */
export function cupoGastado(antes: ServicioUso | undefined, despues: ServicioUso | undefined, inicio: number): { nombre: string; puntos: number } | null {
  if (!antes?.leido || !despues?.leido || antes.cuenta !== despues.cuenta) return null
  if (inicio - antes.leido > LECTURA_FRESCA || despues.leido <= inicio) return null
  const pares = despues.ventanas.flatMap((d) => {
    const a = antes.ventanas.find((x) => x.nombre === d.nombre)
    const misma = a && a.renueva !== undefined && d.renueva !== undefined && Math.abs(a.renueva - d.renueva) < 10 * 60_000
    const puntos = a ? Math.round((d.usado - a.usado) * 100) : 0
    return misma && puntos >= 1 ? [{ nombre: d.nombre, puntos, renueva: d.renueva! }] : []
  })
  const larga = pares.sort((x, y) => y.renueva - x.renueva)[0]
  return larga ? { nombre: larga.nombre, puntos: larga.puntos } : null
}

const fecha = (ms: number) =>
  new Date(ms).toLocaleString('es', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

/**
 * Antes de hacer un video: si al agente que lo hará le queda poco (90 % o más de alguna ventana, o se quedó sin plan),
 * o si la voz de Google ya se acabó por hoy, el aviso para el plan. null si todo está bien.
 */
export function avisoAntesDeHacer(estado: EstadoUso, agente: string | null, conVoz: boolean): string | null {
  const partes: string[] = []
  const a = agente ? estado.servicios.find((s) => s.id === agente) : undefined
  if (a?.agotadoHasta) partes.push(`${a.nombre} se quedó sin uso de su plan hasta el ${fecha(a.agotadoHasta)}: si lo hago ahora se detendrá y seguirá solo cuando se renueve.`)
  else if (a && (a.nivel === 'alto' || a.nivel === 'agotado')) {
    const v = [...a.ventanas].filter((x) => x.usado >= NIVEL_ALTO).sort((x, y) => y.usado - x.usado)[0]
    if (v) {
      partes.push(
        `A ${a.nombre} le queda poco${v.nombre === '5 horas' ? ' en estas 5 horas' : ` ${v.nombre === 'semana' ? 'esta semana' : `este ${v.nombre}`}`}: llevas el ${Math.round(v.usado * 100)} %${v.renueva ? ` y se renueva el ${fecha(v.renueva)}` : ''}. Un video así puede quedarse a medias; si pasa, sigue solo cuando se renueve.`
      )
    }
  }
  const voz = estado.servicios.find((s) => s.id === 'voz')
  if (conVoz && voz?.agotadoHasta) {
    partes.push(`La voz de Google ya se acabó por hoy (se renueva el ${fecha(voz.agotadoHasta)}): si lo hago ahora, saldrá sin narración. Puedes esperar o poner una clave de AI Studio en Ajustes → Voz.`)
  }
  return partes.length ? `Antes de hacerlo: ${partes.join(' ')}` : null
}
