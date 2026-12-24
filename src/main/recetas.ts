import { createPublicKey, verify } from 'node:crypto'
import type { EstadoRecetas } from '../shared/api'
import type { AgenteId } from '../shared/creacion'
import { RECETA_BASE, type OrdenReceta, type PermisosPorSistema, type Receta, type RecetaAgente, type UsoReceta } from './recetabase'

/**
 * Las recetas de los agentes, con la que Obsicut lleva incluida y la que puede bajar sola (firmada) sin que haya versión
 * nueva de la app. Aquí no hay red ni Electron (recetasred.ts los pone): solo comprobar, mezclar y dar la vigente.
 *
 * Seguridad: lo que baja puede cambiar comandos que Obsicut lanza, así que:
 * 1. Solo vale con la firma de la clave de Obsicut (Ed25519; la pública va dentro de la app, la privada solo la tiene quien
 *    publica). Sin firma válida no se usa ni se guarda.
 * 2. Aunque la firma sea buena, cada campo se comprueba (caracteres, marcas, tamaño): una receta nunca puede encadenar
 *    comandos ni apuntar fuera de la carpeta personal.
 * 3. La serie solo sube (no se puede volver a una receta vieja) y la receta incluida siempre está de respaldo.
 */

/** La clave pública de Obsicut para las recetas (Ed25519, PEM). */
export const CLAVE_PUBLICA_RECETAS = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAasuii4Fay9+Asl5DaAndowWMOrQuejXEIBVrzAAUcME=
-----END PUBLIC KEY-----`

export const MAX_BYTES_RECETA = 256 * 1024

const AGENTES_VALIDOS: AgenteId[] = ['claude', 'codex', 'gemini', 'kimi', 'opencode', 'antigravity', 'muse']
/** Sin encadenar comandos ni redirigir: nada de ; & | < > ` $ ni saltos de línea. */
const TEXTO_ORDEN = /^[\w .\-/:=@{}"()+,]{0,600}$/
const MARCAS = new Set(['base', 'cwd', 'resto', 'permisos', 'permitidas', 'sesion'])
const MARCAS_COMANDO = new Set(['prompt'])
const SEGMENTO = /^[\w.\-]{1,60}$/

function marcasValidas(texto: string, permitidas: Set<string>): boolean {
  for (const m of texto.matchAll(/\{(\w+)\}/g)) if (!permitidas.has(m[1])) return false
  return !/[{}]/.test(texto.replace(/\{\w+\}/g, ''))
}

const esTexto = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
const esObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function permisos(v: unknown): PermisosPorSistema | undefined | null {
  if (v === undefined) return undefined
  if (!esObjeto(v) || !esTexto(v.win32, 300) || !esTexto(v.otro, 300)) return null
  if (!TEXTO_ORDEN.test(v.win32) || !TEXTO_ORDEN.test(v.otro)) return null
  return { win32: v.win32, otro: v.otro }
}

function orden(v: unknown): OrdenReceta | null {
  if (!esObjeto(v) || !esTexto(v.nueva, 600) || !TEXTO_ORDEN.test(v.nueva) || !marcasValidas(v.nueva, MARCAS)) return null
  const fuera: OrdenReceta = { nueva: v.nueva }
  if (v.retomar !== undefined) {
    if (!esTexto(v.retomar, 600) || !TEXTO_ORDEN.test(v.retomar) || !marcasValidas(v.retomar, MARCAS)) return null
    fuera.retomar = v.retomar
  }
  if (v.quitar !== undefined) {
    if (!Array.isArray(v.quitar) || v.quitar.length > 6) return null
    for (const r of v.quitar) {
      if (!esTexto(r, 120)) return null
      try {
        new RegExp(r)
      } catch {
        return null
      }
    }
    fuera.quitar = v.quitar as string[]
  }
  const p = permisos(v.permisos)
  const pr = permisos(v.permisosRetomar)
  if (p === null || pr === null) return null
  if (p) fuera.permisos = p
  if (pr) fuera.permisosRetomar = pr
  return fuera
}

function modelos(v: unknown): RecetaAgente['modelosRespaldo'] | null {
  if (!Array.isArray(v) || v.length > 40) return null
  const fuera: NonNullable<RecetaAgente['modelosRespaldo']> = []
  for (const m of v) {
    if (!esObjeto(m) || !esTexto(m.id, 120) || !/^[\w.\-/:]{1,120}$/.test(m.id) || !esTexto(m.nombre, 80)) return null
    if (!Array.isArray(m.esfuerzos) || m.esfuerzos.length > 10 || !m.esfuerzos.every((e) => esTexto(e, 20) && /^\w+$/.test(e))) return null
    fuera.push({ id: m.id, nombre: m.nombre, esfuerzos: m.esfuerzos as string[], ...(typeof m.anterior === 'boolean' ? { anterior: m.anterior } : {}), ...(typeof m.gratis === 'boolean' ? { gratis: m.gratis } : {}), ...(esTexto(m.esfuerzoDefecto, 20) ? { esfuerzoDefecto: m.esfuerzoDefecto } : {}) })
  }
  return fuera
}

function agente(id: AgenteId, v: unknown): RecetaAgente | null {
  if (!esObjeto(v)) return null
  const base = RECETA_BASE.agentes[id]
  if (!esTexto(v.nombre, 60) || !v.nombre.trim() || /[<>]/.test(v.nombre)) return null
  if (!esTexto(v.binario, 40) || !/^[\w.\-]+$/.test(v.binario)) return null
  // Antigravity no es un programa de texto: su marca y su servidor son fijos.
  const acp = id === 'antigravity'
  if (acp && (v.comando !== base.comando || v.binario !== base.binario)) return null
  if (!esTexto(v.comando, 200) || !TEXTO_ORDEN.test(v.comando) || !marcasValidas(v.comando, MARCAS_COMANDO)) return null
  if (!acp && !(v.comando === v.binario || v.comando.startsWith(`${v.binario} `))) return null
  if (!esTexto(v.paquete, 80) || (v.paquete !== '' && !/^(@[\w.\-]+\/)?[\w.\-]+$/.test(v.paquete))) return null
  if (!Array.isArray(v.credenciales) || v.credenciales.length > 6 || !v.credenciales.every((s) => esTexto(s, 60) && SEGMENTO.test(s) && s !== '.' && s !== '..')) return null
  if (v.login !== 'navegador' && v.login !== 'ventana') return null
  let argsLogin: string[] | undefined
  if (v.argsLogin !== undefined) {
    if (!Array.isArray(v.argsLogin) || v.argsLogin.length > 6 || !v.argsLogin.every((a) => esTexto(a, 40) && /^[\w.\-]+$/.test(a))) return null
    argsLogin = v.argsLogin as string[]
  }
  if (!esObjeto(v.niveles)) return null
  const niveles: RecetaAgente['niveles'] = {}
  for (const [n, f] of Object.entries(v.niveles)) {
    if ((n !== 'rapido' && n !== 'equilibrado' && n !== 'maximo') || !esTexto(f, 120) || !TEXTO_ORDEN.test(f) || /[{}"]/.test(f)) return null
    niveles[n] = f
  }
  const flag = (f: unknown): string | undefined | null => {
    if (f === undefined) return undefined
    return esTexto(f, 60) && /^[\w .\-=]*\{v\}$/.test(f) && /^[\w .\-=]*$/.test(f.replace('{v}', '')) ? f : null
  }
  const flagModelo = flag(v.flagModelo)
  const flagEsfuerzo = flag(v.flagEsfuerzo)
  if (flagModelo === null || flagEsfuerzo === null) return null
  const o = orden(v.orden)
  if (!o) return null
  let respaldo: RecetaAgente['modelosRespaldo']
  if (v.modelosRespaldo !== undefined) {
    const m = modelos(v.modelosRespaldo)
    if (!m) return null
    respaldo = m
  }
  return {
    nombre: v.nombre.trim(),
    binario: v.binario,
    comando: v.comando,
    paquete: v.paquete,
    credenciales: v.credenciales as string[],
    login: v.login,
    ...(argsLogin ? { argsLogin } : {}),
    niveles,
    ...(flagModelo ? { flagModelo } : {}),
    ...(flagEsfuerzo ? { flagEsfuerzo } : {}),
    orden: o,
    ...(respaldo ? { modelosRespaldo: respaldo } : {})
  }
}

function textosPorClave(v: unknown, max: number): Record<string, string> | null {
  if (!esObjeto(v) || Object.keys(v).length > max) return null
  const fuera: Record<string, string> = {}
  for (const [k, t] of Object.entries(v)) {
    if (!/^[\w ]{1,40}$/.test(k) || !esTexto(t, 40) || /[<>]/.test(t)) return null
    fuera[k] = t
  }
  return fuera
}

function uso(v: unknown): UsoReceta | null {
  if (!esObjeto(v)) return null
  if (!esTexto(v.consultaClaude, 300) || !/^claude -p "[^"`$;&|<>]{1,80}"[\w .\-=]*$/.test(v.consultaClaude)) return null
  const ventanas = textosPorClave(v.ventanasClaude, 20)
  const plazos = textosPorClave(v.plazos, 20)
  if (!ventanas || !plazos) return null
  return { consultaClaude: v.consultaClaude, ventanasClaude: ventanas, plazos }
}

/** Comprueba una receta bajada, campo por campo. Devuelve la receta limpia o el motivo por el que no vale. */
export function validarReceta(crudo: unknown): { ok: true; receta: Receta } | { ok: false; motivo: string } {
  if (!esObjeto(crudo)) return { ok: false, motivo: 'no es una receta' }
  if (crudo.formato !== 1) return { ok: false, motivo: 'formato desconocido' }
  if (typeof crudo.serie !== 'number' || !Number.isInteger(crudo.serie) || crudo.serie < 1 || crudo.serie > 1e9) return { ok: false, motivo: 'serie inválida' }
  if (crudo.minApp !== undefined && (!esTexto(crudo.minApp, 20) || !/^\d+\.\d+\.\d+$/.test(crudo.minApp))) return { ok: false, motivo: 'versión mínima inválida' }
  if (crudo.nota !== undefined && (!esTexto(crudo.nota, 200) || /[<>]/.test(crudo.nota))) return { ok: false, motivo: 'nota inválida' }
  if (!esObjeto(crudo.agentes)) return { ok: false, motivo: 'faltan los agentes' }
  const agentes: Receta['agentes'] = {}
  for (const [id, a] of Object.entries(crudo.agentes)) {
    if (!AGENTES_VALIDOS.includes(id as AgenteId)) continue // un agente que esta versión no conoce: se ignora
    const limpio = agente(id as AgenteId, a)
    if (!limpio) return { ok: false, motivo: `la receta de ${id} no vale` }
    agentes[id as AgenteId] = limpio
  }
  let usoLimpio = RECETA_BASE.uso
  if (crudo.uso !== undefined) {
    const u = uso(crudo.uso)
    if (!u) return { ok: false, motivo: 'la receta de uso no vale' }
    usoLimpio = u
  }
  return { ok: true, receta: { formato: 1, serie: crudo.serie, ...(typeof crudo.nota === 'string' ? { nota: crudo.nota } : {}), ...(typeof crudo.minApp === 'string' ? { minApp: crudo.minApp } : {}), agentes, uso: usoLimpio } }
}

/** ¿La firma (base64) es de la clave de Obsicut sobre estos bytes exactos? */
export function firmaValida(bytes: Buffer, firmaBase64: string, clavePem: string = CLAVE_PUBLICA_RECETAS): boolean {
  try {
    const firma = Buffer.from(firmaBase64.trim(), 'base64')
    if (firma.length !== 64) return false
    return verify(null, bytes, createPublicKey(clavePem), firma)
  } catch {
    return false
  }
}

export const versionMayorOIgual = (a: string, b: string): boolean => {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  }
  return true
}

let bajada: Receta | null = null
let vigente: Receta & { agentes: Record<AgenteId, RecetaAgente> } = RECETA_BASE
let estado: EstadoRecetas = { serie: 0 }

/** Mezcla la receta incluida con la bajada: la bajada manda en lo que trae; lo demás sigue como venía en la app. */
function mezclar(extra: Receta | null): typeof vigente {
  if (!extra) return RECETA_BASE
  return { ...RECETA_BASE, serie: extra.serie, ...(extra.nota ? { nota: extra.nota } : {}), agentes: { ...RECETA_BASE.agentes, ...extra.agentes } as typeof RECETA_BASE.agentes, uso: extra.uso }
}

/** La receta que se usa ahora (siempre hay una: la incluida es el respaldo). */
export const recetaVigente = (): typeof vigente => vigente
export const recetaDe = (id: AgenteId): RecetaAgente => vigente.agentes[id]
export const estadoRecetas = (): EstadoRecetas => ({ ...estado, serie: vigente.serie, ...(vigente.nota ? { nota: vigente.nota } : {}) })

/**
 * Pone una receta bajada, ya firmada y comprobada, a trabajar. Falla (y deja la que había) si es más vieja o igual que la
 * que se usa, o si pide una versión de la app más nueva.
 */
export function aplicarReceta(receta: Receta, versionApp: string): { ok: true } | { ok: false; motivo: string } {
  if (receta.serie <= vigente.serie) return { ok: false, motivo: 'no es más nueva que la que ya se usa' }
  if (receta.minApp && !versionMayorOIgual(versionApp, receta.minApp)) return { ok: false, motivo: `pide Obsicut ${receta.minApp} o más nuevo` }
  bajada = receta
  vigente = mezclar(receta)
  return { ok: true }
}

/** Quien quiere enterarse cuando entra una receta nueva (el catálogo de modelos, la interfaz). */
const oyentes: (() => void)[] = []
export function alCambiarReceta(cb: () => void): void {
  oyentes.push(cb)
}
export function alActualizarRecetas(): void {
  for (const cb of oyentes) {
    try {
      cb()
    } catch {
      // Un oyente que falla no frena a los demás.
    }
  }
}

export function anotarRevision(cuando: number, aviso?: string): void {
  estado = { ...estado, revisado: cuando, ...(aviso ? { aviso } : { aviso: undefined }) }
}

/** Vuelve a la receta incluida (para las pruebas y por si algo sale mal al aplicar). */
export function olvidarRecetaBajada(): void {
  bajada = null
  vigente = RECETA_BASE
  estado = { serie: 0 }
}
export const recetaBajada = (): Receta | null => bajada
