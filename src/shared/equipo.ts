/**
 * Modo equipo (Beta): un director reparte el trabajo entre especialistas y un revisor cierra.
 * Todo lo del modo equipo vive en este archivo, en `main/equipo.ts` y en un interruptor de Opciones:
 * quitarlos deja Obsicut como antes (ver el gancho de una línea en `pasoHacer`).
 */

export type RolEquipo = 'guion' | 'escenas' | 'textos' | 'sonido'
export type NivelEquipo = 'rapido' | 'equilibrado' | 'maximo'

export interface DatosRol {
  id: RolEquipo
  nombre: string
  /** El modelo que le toca (Claude Code: haiku, sonnet u opus). El creativo y el director llevan el potente. */
  nivel: NivelEquipo
  /** Las claves de `receta.json` que este especialista puede cambiar. */
  claves: string[]
  /** Las secciones de `kit/RECETA.md` que le sirven (el resto no lo lee). */
  secciones: string[]
  /** Herramientas de Claude Code. `todas`: también los MCP que el usuario tiene conectados (Blender…). */
  herramientas: string[] | 'todas'
}

const BASE = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep']

export const ROLES: DatosRol[] = [
  { id: 'guion', nombre: 'Guion y voz', nivel: 'equilibrado', claves: ['voz'], secciones: ['La voz (narración)', 'Reglas'], herramientas: [...BASE, 'WebSearch', 'WebFetch'] },
  {
    id: 'escenas',
    nombre: 'Escenas y animación',
    nivel: 'maximo',
    claves: ['momentos (las piezas, sus tiempos y su imagen)', 'transicion', 'fundido_final', 'filtros', 'editor (las operaciones del editor sobre clips, cámara, zoom, capas y transiciones)'],
    secciones: ['Las piezas (`tipo`)', 'Por piezas', 'Escenas vivas', 'Escena 2.5D', 'Cámara 3D', 'Transiciones con movimiento', 'Imágenes y clips generados', 'Filtros de todo el video', 'Todo el editor', 'Si falta algo en el editor', 'Revisar, ubicar', 'Reglas'],
    herramientas: 'todas'
  },
  { id: 'textos', nombre: 'Textos y subtítulos', nivel: 'maximo', claves: ['subtitulos', 'capas', 'fuente', 'color_texto', 'color_acento', 'los textos dentro de momentos (rotulo, rotulos, lineas)', 'editor (las operaciones del editor sobre textos: animaciones de entrada y salida, claves de posición, tamaño y opacidad con curva)'], secciones: ['Subtítulos (una pista editable)', 'Capas encima', 'Todo el editor', 'Si falta algo en el editor', 'Reglas'], herramientas: [...BASE] },
  { id: 'sonido', nombre: 'Sonido y música', nivel: 'rapido', claves: ['musica', 'sonidos', 'editor (solo las operaciones de audio: volumen, claves de volumen, música, ducking)'], secciones: ['La música', 'Capas encima y efectos de sonido', 'Todo el editor', 'Reglas'], herramientas: [...BASE] }
]

/** El director y el revisor llevan el modelo potente. */
export const NIVEL_DIRECTOR: NivelEquipo = 'maximo'
export const NIVEL_REVISOR: NivelEquipo = 'maximo'
export const HERRAMIENTAS_REVISOR = [...BASE]

/** Los alias de modelo de Claude Code por nivel. */
export const MODELO_CLAUDE: Record<NivelEquipo, string> = { rapido: 'haiku', equilibrado: 'sonnet', maximo: 'opus' }

export type Encargos = Partial<Record<RolEquipo, string>>

/** La respuesta del director: la idea general y un encargo corto por especialista (vacío = ese rol no hace falta). */
export interface Direccion {
  idea: string
  encargos: Encargos
}

const LARGO_IDEA = 1500
const LARGO_ENCARGO = 700

/** Valida lo que escribió el director (`equipo/direccion.json`). Devuelve null si no sirve. */
export function validarDireccion(datos: unknown): Direccion | null {
  if (!datos || typeof datos !== 'object') return null
  const d = datos as { idea?: unknown; encargos?: unknown }
  const idea = typeof d.idea === 'string' ? d.idea.trim().slice(0, LARGO_IDEA) : ''
  if (!idea || !d.encargos || typeof d.encargos !== 'object') return null
  const e = d.encargos as Record<string, unknown>
  const encargos: Encargos = {}
  for (const r of ROLES) {
    const t = typeof e[r.id] === 'string' ? (e[r.id] as string).trim().slice(0, LARGO_ENCARGO) : ''
    if (t) encargos[r.id] = t
  }
  // Sin escenas no hay video: el director siempre las encarga.
  if (!encargos.escenas) return null
  return { idea, encargos }
}

/** Los roles que trabajan, en el orden de siempre (la voz manda sobre las escenas; el sonido va al final). */
export function rolesActivos(d: Direccion): DatosRol[] {
  return ROLES.filter((r) => d.encargos[r.id])
}

/** Cambia (o pone) el modelo en la orden base de Claude Code. */
export function conModelo(base: string, modelo: string): string {
  const sin = base.replace(/\s--model(?:\s+|=)\S+/g, '')
  return `${sin.trim()} --model ${modelo}`
}

/** No cambiar un modelo pedido por la persona ni agregar opciones de Claude a otros CLI. */
export function modeloParaVideo(orden: string, seleccion: boolean, preferirSonnet: boolean) {
  const fijo = seleccion || /(?:^|\s)--model(?:=|\s)/.test(orden)
  const ahorro = preferirSonnet && !fijo && /^\s*claude(?:\.exe|\.cmd)?(?:\s|$)/i.test(orden)
  return { orden: ahorro ? conModelo(orden, 'sonnet') : orden, modeloFijo: fijo }
}

export function modeloParaRol(nivel: NivelEquipo, fijo: boolean, preferirSonnet = false) {
  if (fijo) return undefined
  return MODELO_CLAUDE[preferirSonnet && nivel === 'maximo' ? 'equilibrado' : nivel]
}

/** Cambia la lista de herramientas permitidas en la orden armada por el adaptador de Claude Code. */
export function conHerramientas(comando: string, permitidas: string[], restringir = true): string {
  const con = comando.replace(/--allowedTools "[^"]*"/, `--allowedTools "${permitidas.join(' ')}"`)
  if (!restringir) return con
  // `--allowedTools` solo aprueba sin preguntar: no quita las demás. `--tools` deja solo las herramientas propias de la
  // lista y `--strict-mcp-config` (sin `--mcp-config`) no carga ningún MCP.
  const propias = permitidas.filter((p) => !p.startsWith('mcp__'))
  return `${con} --tools "${propias.join(',')}" --strict-mcp-config`
}

/** De un manual en markdown, solo las secciones («## …») cuyo título empieza por alguno de `titulos`. */
export function seccionesDe(markdown: string, titulos: string[]): string {
  const partes = markdown.split(/^(?=#{2,3} )/m)
  const quiero = (p: string) => {
    const t = p.split('\n', 1)[0].replace(/^#+\s*/, '').trim()
    return titulos.some((x) => t.startsWith(x))
  }
  return partes.filter(quiero).join('\n').trim()
}

/** Lo que el revisor deja si algo está mal: a quién se devuelve y qué decirle. */
export interface Devolucion {
  rol: RolEquipo
  nota: string
}

export function validarDevolucion(datos: unknown): Devolucion | null {
  if (!datos || typeof datos !== 'object') return null
  const d = datos as { rol?: unknown; nota?: unknown }
  const rol = ROLES.find((r) => r.id === d.rol)
  const nota = typeof d.nota === 'string' ? d.nota.trim().slice(0, 800) : ''
  return rol && nota ? { rol: rol.id, nota } : null
}

/** Una línea del registro de medición (`trabajo/equipo/medicion.jsonl`). */
export interface RegistroTurno {
  entrada?: { bytes: number; huella: string; bloques: { bytes: number; huella: string }[]; repetidos: number }
  ts: number
  paso: string
  agente: string
  modelo?: string
  ms: number
  costoUsd?: number
  contexto?: number
  /** La conversación del agente: al retomarla, Claude Code informa el costo acumulado de toda la conversación. */
  sesion?: string
  /** Lo que la conversación ya llevaba gastado al retomarla (lo guarda la creación): base para un registro viejo sin `sesion`. */
  costoAntes?: number
  /** `costoUsd` es solo de este turno, no el acumulado de la conversación (Claude Code anterior a 2.1.277). */
  soloTurno?: boolean
  ok: boolean
}

/**
 * Si el costo que informa esta versión de Claude Code al retomar una conversación es solo el de esa llamada: antes de
 * 2.1.277 empezaba de cero en cada `--resume`. Sin versión (otro agente, o no la dijo) se da por acumulado, como hoy.
 */
export function costoSoloDelTurno(version: string | undefined): boolean {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec((version ?? '').trim())
  if (!m) return false
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])]
  return a < 2 || (a === 2 && (b < 1 || (b === 1 && c < 277)))
}

/**
 * Lo que costó cada turno por sí solo. Al retomar una conversación, Claude Code informa el total
 * acumulado de esa conversación: dentro de una misma `sesion` se cuenta solo lo que subió desde el
 * turno anterior. Una conversación nueva (o un registro sin `sesion`) cuenta entero.
 */
export function costosDeTurnos(regs: RegistroTurno[]): number[] {
  return repasar(regs).costos
}

/**
 * Lo que lleva gastado cada conversación según el registro (también los intentos que fallaron): con un Claude Code
 * viejo, que informa solo cada turno, es la base que hay que guardar con la sesión.
 */
/**
 * Lo gastado en toda la conversación con un Claude Code que informa solo el turno. El registro tiene también los intentos
 * que fallaron, pero no los turnos que no se pudieron apuntar: esos se llevan aparte, con la sesión (`sinRegistro`), y se
 * suman al registro. Nunca baja de lo que ya guardaba la sesión más este turno. Con un Claude Code que informa el acumulado,
 * ese manda. `medido` es false si este turno no se mide (entonces no se apunta y no cuenta como perdido).
 */
export function costoDeSesion(p: {
  turno?: number
  soloTurno?: boolean
  antes?: number
  delRegistro?: number
  anotado: boolean
  sinRegistro?: number
  medido?: boolean
}): { costo?: number; sinRegistro?: number } {
  // Un turno sin coste informado no cambia lo que la sesión ya llevaba sin apuntar: se conserva para el siguiente.
  if (p.turno === undefined) return { costo: undefined, ...(p.sinRegistro ? { sinRegistro: p.sinRegistro } : {}) }
  if (!p.soloTurno) return { costo: p.turno }
  const sinRegistro = (p.sinRegistro ?? 0) + (p.medido !== false && !p.anotado ? p.turno : 0)
  const cuentas = [p.antes !== undefined ? p.antes + p.turno : undefined, p.delRegistro !== undefined ? p.delRegistro + sinRegistro : undefined].filter(
    (v): v is number => v !== undefined
  )
  return { costo: cuentas.length ? Math.max(...cuentas) : p.turno + (p.sinRegistro ?? 0), ...(sinRegistro > 0 ? { sinRegistro } : {}) }
}

export function acumuladoPorSesion(regs: RegistroTurno[]): Map<string, number> {
  return repasar(regs).ultimo
}

function repasar(regs: RegistroTurno[]): { costos: number[]; ultimo: Map<string, number> } {
  const ultimo = new Map<string, number>()
  const orden = regs.map((r, i) => i).sort((a, b) => regs[a].ts - regs[b].ts || a - b)
  const costos = regs.map(() => 0)
  for (const i of orden) {
    const r = regs[i]
    if (r.costoUsd === undefined) continue
    const antes = r.sesion ? (ultimo.get(r.sesion) ?? r.costoAntes) : undefined
    if (r.soloTurno) {
      // Claude Code viejo: lo que informó ya es solo este turno. La conversación lleva lo de antes más esto.
      costos[i] = r.costoUsd
      if (r.sesion) ultimo.set(r.sesion, (antes ?? 0) + r.costoUsd)
      continue
    }
    costos[i] = antes !== undefined && r.costoUsd >= antes ? r.costoUsd - antes : r.costoUsd
    if (r.sesion) ultimo.set(r.sesion, r.costoUsd)
  }
  return { costos, ultimo }
}

/** Lo que gastó una entrega: sus turnos desde `desde` y, aparte, todo lo de la creación (desde la charla del plan). */
export interface GastoEntrega {
  /** Minutos de esta versión, de principio a fin (el agente, Obsicut armando y revisando). */
  minutos: number
  /** Turnos del agente en esta versión. */
  turnos: number
  tiempos?: { agenteMs: number; restoMs: number; fallidos: number }
  /** Costo de esta versión que informa el agente, en dólares (solo si lo informa). */
  usd?: number
  /** Costo de todo lo de esta creación hasta ahora (plan, versiones anteriores y esta), si el agente lo informa. */
  usdTotal?: number
  /** Qué agente lo hizo. */
  agente?: string
  /** Cuánto subió su cupo mientras lo hacía, en puntos de 100 (incluye lo que se usara fuera de Obsicut en ese rato). */
  cupo?: { nombre: string; puntos: number }
}

/** El gasto de una entrega a partir del registro: solo cuenta en dólares lo que el agente informó. */
export function gastoEntrega(regs: RegistroTurno[], desde: number, hasta: number): GastoEntrega {
  regs = regs.filter(r => r.ts <= hasta)
  const costos = costosDeTurnos(regs)
  const ronda = regs.filter((r) => r.ts >= desde)
  const usd = costos.reduce((s, x, i) => (regs[i].ts >= desde ? s + x : s), 0)
  const usdTotal = costos.reduce((s, x) => s + x, 0)
  const redondo = (x: number): number => Math.round(x * 100) / 100
  return {
    minutos: Math.max(0, Math.round(((hasta - desde) / 60_000) * 10) / 10),
    turnos: ronda.length,
    ...(usd > 0 ? { usd: redondo(usd) } : {}),
    ...(usdTotal > 0 && usdTotal - usd > 0.005 ? { usdTotal: redondo(usdTotal) } : {})
  }
}

/** Cada ts es el inicio de un turno. Dos turnos simultáneos sólo ocupan una vez el reloj de la entrega. */
export function medirEntrega(regs: RegistroTurno[], desde: number, hasta: number): GastoEntrega {
  const gasto = gastoEntrega(regs, desde, hasta)
  const ronda = regs.filter(r => r.ts >= desde && r.ts <= hasta).sort((a, b) => a.ts - b.ts)
  if (!ronda.length) return gasto
  let agenteMs = 0
  let fin = desde
  for (const r of ronda) {
    const final = Math.min(hasta, r.ts + (Number.isFinite(r.ms) ? Math.max(0, r.ms) : 0))
    agenteMs += Math.max(0, final - Math.max(fin, r.ts))
    fin = Math.max(fin, final)
  }
  return { ...gasto, tiempos: { agenteMs, restoMs: hasta - desde - agenteMs, fallidos: ronda.filter(r => !r.ok).length } }
}

export function detalleTiempos(g: GastoEntrega): string {
  if (!g.tiempos) return ''
  const tiempo = (ms: number) => {
    const s = Math.round(ms / 1000)
    return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`
  }
  const { agenteMs, restoMs, fallidos } = g.tiempos
  return [`${g.turnos} ${g.turnos === 1 ? 'turno' : 'turnos'}`, fallidos ? `${fallidos} con error` : '',
    `Agente y herramientas: ${tiempo(agenteMs)}`, `Resto del proceso y esperas: ${tiempo(restoMs)}`].filter(Boolean).join(' · ')
}

/** «Esta versión: 6 min · US$1.20 · todo el video: US$1.85». Sin costo informado, solo el tiempo. */
export function textoGasto(g: GastoEntrega): string {
  const min = g.minutos < 1 ? 'menos de 1 min' : `${g.minutos.toLocaleString('es', { maximumFractionDigits: 1 })} min`
  const usd = (x: number): string => `US$${x.toFixed(2)}`
  return [`Esta versión: ${min}`, g.usd !== undefined ? usd(g.usd) : null, g.usdTotal !== undefined ? `todo el video: ${usd(g.usdTotal)}` : null, g.cupo ? `cerca del ${g.cupo.puntos} % de tu cupo (${g.cupo.nombre})` : null]
    .filter(Boolean)
    .join(' · ')
}

/** Suma de un registro: lo que costó y tardó el video entero. */
export function resumirMedicion(regs: RegistroTurno[]): { turnos: number; ms: number; costoUsd: number; porPaso: Record<string, { ms: number; costoUsd: number }> } {
  const porPaso: Record<string, { ms: number; costoUsd: number }> = {}
  let ms = 0
  let costoUsd = 0
  const costos = costosDeTurnos(regs)
  regs.forEach((r, i) => {
    ms += r.ms
    costoUsd += costos[i]
    const p = (porPaso[r.paso] ??= { ms: 0, costoUsd: 0 })
    p.ms += r.ms
    p.costoUsd += costos[i]
  })
  return { turnos: regs.length, ms, costoUsd: Math.round(costoUsd * 10000) / 10000, porPaso }
}
