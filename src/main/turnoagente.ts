import { spawn } from 'node:child_process'
import { readdirSync, statSync, unlinkSync, writeFileSync, type Dirent } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ADAPTADORES, colaUtil, recordarMcpClaude, type EventoAgente } from './adaptadoresagente'
import { agenteDeOrden, sanearCodex } from './agentes'
import { apartarConfigDanada } from './configcodex'
import { pathAmpliado } from './binarios'
import { trabajoDeFondo } from './procesos'
import { entornoParaAgente, falloDeAgente, matarArbol, Parado } from './ia'
import { apuntarClaude, apuntarTurno } from './uso'
import { costoSoloDelTurno } from '../shared/equipo'

/**
 * Un turno de un agente que trabaja con herramientas en una carpeta, con los mismos
 * eventos sea cual sea el agente. Cada agente habla a su manera (Claude Code: stream-json;
 * Codex: JSONL de `exec --json`; los demás: texto suelto), y su adaptador lo traduce a
 * `EventoAgente`. Lo importante es el FIN DE TURNO explícito: cuando el agente dice que
 * terminó, Obsicut termina, aunque el proceso se quede abierto por algo que dejó de fondo.
 *
 * Los agentes con sesión (Claude Code y Codex) devuelven su id: el turno siguiente la
 * retoma, así el agente recuerda lo que vio e hizo y no lo vuelve a leer ni a medir.
 */

/** Cuánto puede pasar un trabajo largo sin decir nada ni tocar archivos antes de darlo por trabado. */
export const SIN_AVANCE = 20 * 60_000

/**
 * Lo último que cambió en la carpeta de trabajo (y hasta dos niveles dentro, sin node_modules), en ms: así se sabe que
 * el agente sigue avanzando aunque esté esperando en silencio (la voz, Flow, un render).
 */
export function ultimoArchivo(carpeta: string, nivel = 0): number {
  let ultimo = 0
  let entradas: Dirent[]
  try {
    entradas = readdirSync(carpeta, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const e of entradas) {
    if (e.name === 'node_modules' || e.name === '.git') continue
    const ruta = join(carpeta, e.name)
    try {
      ultimo = Math.max(ultimo, statSync(ruta).mtimeMs)
    } catch {
      continue
    }
    if (e.isDirectory() && nivel < 2) ultimo = Math.max(ultimo, ultimoArchivo(ruta, nivel + 1))
  }
  return ultimo
}

/** Qué agente corre la orden y si sabe trabajar con herramientas (null si no: una API, o desconocido). */
export function agenteConHerramientas(base: string): { agente: string; conSesion: boolean } | null {
  const b = base.trim()
  if (b.startsWith('antigravity:acp')) return { agente: 'antigravity', conSesion: true }
  const agente = agenteDeOrden(b)
  const a = agente ? ADAPTADORES[agente] : undefined
  return agente && a ? { agente, conSesion: a.conSesion } : null
}

/** La orden con la que se lanza el turno (para pruebas y diagnóstico). */
export function ordenDelTurno(base: string, cwd: string, sesion?: string): string | null {
  const agente = agenteDeOrden(base.trim())
  const a = agente ? ADAPTADORES[agente] : undefined
  return a ? a.orden(base, cwd, a.conSesion ? sesion : undefined) : null
}

/** Traduce una línea de un agente a eventos (exportado para las pruebas). */
export function leerLinea(agente: string, linea: string): EventoAgente[] {
  return ADAPTADORES[agente]?.leer(linea) ?? []
}

export interface PeticionTurno {
  /** El comando base del agente, como está en Ajustes (con su modelo). */
  base: string
  cwd: string
  prompt: string
  /** La conversación a retomar (solo Claude y Codex). */
  sesion?: string
  onLinea: (texto: string) => void
  senal?: AbortSignal
  timeoutMs: number
  /** Si el agente ya dejó su entrega: con eso y un rato callado, el turno terminó aunque no salga. */
  entregaLista?: () => boolean
  /** Un retoque a la orden del agente (el chat del editor le añade el MCP de Obsicut). */
  ordenFinal?: (comando: string) => string
  /** Variables de entorno de más para el agente (la contraseña del MCP de Obsicut para Codex). */
  entorno?: Record<string, string>
}

export interface ResultadoTurno {
  respuesta: string
  /** La conversación de este turno (para retomarla en el siguiente). */
  sesion?: string
  costoUsd?: number
  contexto?: number
  /** `costoUsd` es solo de este turno aunque retome una conversación (Claude Code anterior a 2.1.277 no lo acumula). */
  soloTurno?: boolean
  /** Todo lo que dijo durante el turno, texto por texto (los agentes que lo informan: Claude Code, Codex, OpenCode). */
  dichos?: string[]
}

/** Lo que el agente informó antes de fallar (su costo y su conversación), pegado al error para medirlo igual. */
export function gastoDeError(e: unknown): { costoUsd?: number; sesion?: string; soloTurno?: boolean } {
  const g = (e && typeof e === 'object' ? e : {}) as { costoUsd?: unknown; sesion?: unknown; soloTurno?: unknown }
  return {
    ...(typeof g.costoUsd === 'number' ? { costoUsd: g.costoUsd } : {}),
    ...(g.soloTurno === true ? { soloTurno: true } : {}),
    ...(typeof g.sesion === 'string' && g.sesion ? { sesion: g.sesion } : {})
  }
}

/** Un fallo al retomar: la sesión ya no existe (se borró, otra carpeta, otra cuenta). */
export class SesionPerdida extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'SesionPerdida'
  }
}

const SIN_SESION = /no conversation found|no rollout found|resume failed|session.{0,30}(not found|no existe|does not exist)|no (such|matching) (session|thread)|could not (find|resume)|failed to resume|thread .{0,40}not found/i

/** Lanza un turno del agente en su carpeta. Se puede parar; termina al fin de turno del agente. */
export async function turnoAgente(p: PeticionTurno): Promise<ResultadoTurno> {
  if (p.senal?.aborted) throw new Parado()
  const agente = agenteDeOrden(p.base.trim())
  const ad = agente ? ADAPTADORES[agente] : undefined
  if (!agente || !ad) throw new Error('Este agente no sabe trabajar con herramientas en una carpeta.')
  const sesion = ad.conSesion ? p.sesion : undefined
  let comando = ad.orden(p.base, p.cwd, sesion)
  if (p.ordenFinal) comando = p.ordenFinal(comando)
  let archivoPrompt: string | null = null
  if (comando.includes('{prompt}')) {
    // Kimi toma el prompt como archivo (`-p "@{prompt}"`), no por stdin.
    archivoPrompt = join(tmpdir(), `recorte-agente-${Date.now()}.txt`)
    writeFileSync(archivoPrompt, p.prompt, 'utf8')
    comando = comando.replaceAll('{prompt}', archivoPrompt)
  }
  if (agente === 'codex') {
    const aviso = await sanearCodex()
    if (aviso) p.onLinea(aviso)
  }
  const extra = await entornoParaAgente(comando)
  return new Promise<ResultadoTurno>((resolver, rechazar) => {
    // Un render largo debe poder esperarse en primer plano: si el agente lo deja en segundo
    // plano y termina su turno, al cerrar su proceso se corta el render (y no hay entrega).
    // Claude Code acepta estos topes por entorno (por defecto, 2 y 10 min).
    const esperaLarga = { BASH_DEFAULT_TIMEOUT_MS: String(30 * 60_000), BASH_MAX_TIMEOUT_MS: String(60 * 60_000) }
    const hijo = spawn(comando, { cwd: p.cwd, shell: true, windowsHide: true, env: { ...process.env, ...esperaLarga, ...extra, ...p.entorno, PATH: pathAmpliado() } })
    let resto = ''
    let restoErr = ''
    let respuesta = ''
    /** Cada texto que dijo en el turno (los últimos, sin pasarse de tamaño). */
    const dichos: string[] = []
    let final: Extract<EventoAgente, { t: 'fin' }> | null = null
    let idSesion: string | undefined
    /** La versión que anunció el agente: con Claude Code viejo, el costo de un turno retomado no es acumulado. */
    let version = ''
    let error = ''
    // Todo lo que imprimió (lo último), para el registro del turno en su carpeta si algo falla.
    let salidaTodo = ''
    const guardarRegistro = (codigo: number | null) => {
      try {
        writeFileSync(join(p.cwd, 'agente-ultimo-turno.log'), `${new Date().toISOString()} · código ${codigo}\n${comando}\n\n--- salida ---\n${salidaTodo}\n\n--- errores ---\n${error}\n`, 'utf8')
      } catch {
        // Sin registro, el error igual se cuenta en el chat.
      }
    }
    let cerrado = false
    const inicioTurno = Date.now()
    let ultimaSalida = Date.now()
    let graciaFinal: ReturnType<typeof setTimeout> | null = null
    let finEn = 0
    let avisoFondo = false

    const limpiar = () => {
      if (!archivoPrompt) return
      try {
        unlinkSync(archivoPrompt)
      } catch {
        // Se borra solo con el tiempo.
      }
    }
    const fin = (e?: Error) => {
      if (cerrado) return
      cerrado = true
      clearTimeout(reloj)
      if (sinAvance) clearInterval(sinAvance)
      clearInterval(vigia)
      if (graciaFinal) clearTimeout(graciaFinal)
      p.senal?.removeEventListener('abort', alParar)
      limpiar()
      if (e) {
        // El costo informado se mide aunque el turno falle (puede haber dejado su entrega).
        if (final?.costoUsd !== undefined) Object.assign(e, { costoUsd: final.costoUsd, ...(costoSoloDelTurno(version) ? { soloTurno: true } : {}) })
        if (idSesion) Object.assign(e, { sesion: idSesion })
        rechazar(e)
      } else {
        apuntarTurno(agente, Date.now(), inicioTurno)
        resolver({ respuesta: (final?.respuesta || respuesta).trim(), ...(dichos.length ? { dichos: [...dichos] } : {}), ...(idSesion ? { sesion: idSesion } : {}), ...(final?.costoUsd !== undefined ? { costoUsd: final.costoUsd, ...(costoSoloDelTurno(version) ? { soloTurno: true } : {}) } : {}), ...(final?.contexto ? { contexto: final.contexto } : {}) })
      }
    }
    const terminar = (codigo: number | null) => {
      if (cerrado) return
      if (resto.trim()) procesar(resto, false)
      if (restoErr.trim()) procesar(restoErr, true)
      resto = restoErr = ''
      guardarRegistro(codigo)
      if (final && !final.ok) {
        const dijo = colaUtil(final.error ?? '') || colaUtil(error) || 'El agente terminó con un error.'
        if (sesion && SIN_SESION.test(`${dijo} ${error}`)) return fin(new SesionPerdida(dijo))
        return fin(new Error(falloDeAgente(p.base, dijo)))
      }
      // Con fin de turno o con la entrega hecha, el código de salida no importa: pudo cerrarlo
      // Obsicut o morir al cerrar lo que el agente dejó de fondo.
      if (final?.ok || codigo === 0 || p.entregaLista?.()) return fin()
      const dijo = colaUtil(error) || colaUtil(respuesta)
      // Codex no arrancó por su configuración dañada (cambió durante el turno): se aparta
      // para que el siguiente intento ya funcione.
      const apartada = agente === 'codex' ? apartarConfigDanada(`${error}\n${respuesta}`) : null
      if (apartada) return fin(new Error(`${apartada} Vuelve a pedirlo y seguirá.`))
      if (sesion && SIN_SESION.test(dijo)) return fin(new SesionPerdida(dijo))
      fin(new Error(falloDeAgente(p.base, dijo || `El agente terminó con código ${codigo} sin decir nada.`)))
    }
    const procesar = (linea: string, deStderr: boolean) => {
      if (deStderr) {
        const t = linea.replace(/\x1b\[[0-9;]*m/g, '').trim()
        if (ad.stderrEsAvance && t.length > 3 && !/^(\[?\d{4}-\d\d-\d\d|debug|trace)/i.test(t)) p.onLinea(t.slice(0, 160))
        return
      }
      for (const ev of ad.leer(linea)) {
        if (ev.t === 'linea') p.onLinea(ev.texto)
        else if (ev.t === 'sesion') idSesion = ev.id
        else if (ev.t === 'uso') apuntarClaude(ev.info)
        else if (ev.t === 'mcp') recordarMcpClaude(ev.servidores)
        else if (ev.t === 'version') version = ev.version
        else if (ev.t === 'respuesta') respuesta = ad.conSesion ? ev.texto : respuesta + ev.texto
        else if (ev.t === 'dicho') {
          dichos.push(ev.texto.slice(0, 40_000))
          if (dichos.length > 40) dichos.shift()
        }
        else if (ev.t === 'fin') {
          final = ev
          finEn = Date.now()
          // Dijo que terminó: si no sale (dejó un servidor o un shell abierto), se le da un respiro y se cierra.
          // Pero un «fin» no siempre es el final: Claude Code cierra un turno, y si le llega el aviso de un render que
          // dejó corriendo (o de una tarea vieja) sigue trabajando. Mientras hable o tenga un render en marcha, se espera.
          if (!graciaFinal) {
            const revisar = async () => {
              if (cerrado) return
              const callado = Date.now() - Math.max(ultimaSalida, finEn) >= 10_000
              const deFondo = callado ? await trabajoDeFondo(hijo.pid) : false
              if (cerrado) return
              if (!callado || deFondo) {
                if (deFondo && !avisoFondo) {
                  avisoFondo = true
                  p.onLinea('El agente espera a que termine su render: Obsicut no lo corta')
                }
                graciaFinal = setTimeout(() => void revisar(), 10_000)
                return
              }
              matarArbol(hijo)
              terminar(0)
            }
            graciaFinal = setTimeout(() => void revisar(), 10_000)
          }
        }
      }
    }

    // Un trabajo largo (un video entero) no se corta por reloj mientras avance: solo si lleva SIN_AVANCE sin decir nada
    // ni tocar archivos en su carpeta (esperar a la voz o a Flow también crea archivos), o si pasa el tope de seguridad.
    // Un turno corto (una pregunta) sí tiene su tiempo fijo.
    const largo = p.timeoutMs >= 30 * 60_000
    const tope = largo ? Math.max(p.timeoutMs * 3, 2 * 60 * 60_000) : p.timeoutMs
    const reloj = setTimeout(() => {
      matarArbol(hijo)
      fin(new Error(largo ? `El agente lleva ${Math.round(tope / 60_000)} min trabajando: lo paré por si se quedó dando vueltas.` : `El agente tardó demasiado (${Math.round(p.timeoutMs / 60_000)} min).`))
    }, tope)
    const sinAvance = largo
      ? setInterval(() => {
          if (cerrado) return
          const ultimo = Math.max(ultimaSalida, ultimoArchivo(p.cwd))
          if (Date.now() - ultimo > SIN_AVANCE) {
            matarArbol(hijo)
            fin(new Error(`El agente lleva ${Math.round(SIN_AVANCE / 60_000)} min sin avanzar (sin decir nada ni crear archivos).`))
          }
        }, 60_000)
      : null
    const alParar = () => {
      matarArbol(hijo)
      fin(new Parado())
    }
    p.senal?.addEventListener('abort', alParar, { once: true })
    // Los agentes sin fin de turno: si ya escribió su entrega y lleva un rato callado, terminó.
    const vigia = setInterval(() => {
      if (cerrado || !p.entregaLista) return
      if (Date.now() - ultimaSalida > 90_000 && p.entregaLista()) {
        p.onLinea('El agente entregó y quedó esperando: Obsicut cierra su sesión')
        matarArbol(hijo)
        terminar(0)
      }
    }, 5000)

    hijo.stdout.on('data', (b: Buffer) => {
      ultimaSalida = Date.now()
      salidaTodo = (salidaTodo + b.toString('utf8')).slice(-200_000)
      resto += b.toString('utf8')
      const lineas = resto.split(/\r?\n/)
      resto = lineas.pop() ?? ''
      for (const l of lineas) procesar(l, false)
    })
    hijo.stderr.on('data', (b: Buffer) => {
      ultimaSalida = Date.now()
      const t = b.toString('utf8')
      error = (error + t).slice(-2000)
      restoErr += t
      const lineas = restoErr.split(/\r?\n/)
      restoErr = lineas.pop() ?? ''
      for (const l of lineas) procesar(l, true)
    })
    hijo.on('error', () => fin(new Error(`No pude lanzar el agente («${comando.slice(0, 60)}»).`)))
    hijo.on('close', terminar)
    // 'close' espera a que se cierre su salida, y un proceso que el agente dejó de fondo la
    // mantiene abierta: al salir el agente, se da un respiro para lo último y se cierra.
    hijo.on('exit', (codigo) => setTimeout(() => terminar(codigo), 1500))
    if (archivoPrompt) hijo.stdin.end()
    else hijo.stdin.end(p.prompt, 'utf8')
  })
}
