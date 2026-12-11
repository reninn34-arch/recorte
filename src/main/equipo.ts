import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { permitidasClaude } from './adaptadoresagente'
import type { PeticionTurno, ResultadoTurno } from './turnoagente'
import {
  conHerramientas,
  conModelo,
  HERRAMIENTAS_REVISOR,
  MODELO_CLAUDE,
  NIVEL_DIRECTOR,
  NIVEL_REVISOR,
  resumirMedicion,
  rolesActivos,
  seccionesDe,
  validarDevolucion,
  validarDireccion,
  type DatosRol,
  type Direccion,
  type NivelEquipo,
  type RegistroTurno
} from '../shared/equipo'

/**
 * Modo equipo (Beta). Un director reparte el trabajo, los especialistas hacen su parte en `receta.json` (uno tras otro) y
 * un revisor arma, mira y entrega. Recorte coordina con código: los agentes solo se pasan archivos en `trabajo/equipo/`.
 * Solo Claude Code (tiene niveles de modelo, sesión y lista de herramientas). Si algo falla, quien llama sigue con el
 * agente único de siempre. Todo el modo vive aquí, en shared/equipo.ts y en una línea de `pasoHacer`.
 */

const dirEquipo = (trabajo: string): string => join(trabajo, 'equipo')

/** Apunta un turno en `trabajo/equipo/medicion.jsonl` (también el del agente único, para comparar). */
export function registrarTurno(trabajo: string, reg: RegistroTurno): void {
  try {
    mkdirSync(dirEquipo(trabajo), { recursive: true })
    appendFileSync(join(dirEquipo(trabajo), 'medicion.jsonl'), `${JSON.stringify(reg)}\n`, 'utf8')
  } catch {
    // Sin registro el trabajo sigue igual.
  }
}

export function leerMedicion(trabajo: string): RegistroTurno[] {
  try {
    return readFileSync(join(dirEquipo(trabajo), 'medicion.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as RegistroTurno)
  } catch {
    return []
  }
}

export interface ContextoEquipo {
  trabajo: string
  /** El comando base de Claude Code, como está en Ajustes. */
  base: string
  /** El pedido con su contexto (formato, duración, voz, medios), el mismo que lee el agente único. */
  pedido: string
  /** El plan que aprobó el usuario. */
  plan?: { entendi: string; pasos: string[] }
  /** La conversación del plan: el director la retoma (ya vio los archivos). */
  sesionPlan?: string
  /** El usuario eligió un modelo para esta tarea: se respeta en todos los pasos. */
  modeloFijo: boolean
  onLinea: (t: string) => void
  /** Lanza un turno de Claude Code (con el control de parada y de límite de uso de quien llama). */
  lanzar: (p: Pick<PeticionTurno, 'base' | 'prompt' | 'sesion' | 'ordenFinal'>) => Promise<ResultadoTurno>
  /** Ya hay una entrega válida (resultado.json y un archivo nuevo). */
  entregaLista: () => boolean
}

const leer = (ruta: string): string => {
  try {
    return readFileSync(ruta, 'utf8')
  } catch {
    return ''
  }
}

function leerJson(ruta: string): unknown {
  try {
    return JSON.parse(leer(ruta).replace(/^﻿/, ''))
  } catch {
    return null
  }
}

async function turno(ctx: ContextoEquipo, paso: string, nivel: NivelEquipo, herramientas: string[] | 'todas', prompt: string, sesion?: string): Promise<ResultadoTurno> {
  const modelo = ctx.modeloFijo ? undefined : MODELO_CLAUDE[nivel]
  const t0 = Date.now()
  try {
    const r = await ctx.lanzar({
      base: modelo ? conModelo(ctx.base, modelo) : ctx.base,
      prompt,
      ...(sesion ? { sesion } : {}),
      ordenFinal: herramientas === 'todas' ? undefined : (c) => conHerramientas(c, herramientas)
    })
    registrarTurno(ctx.trabajo, { ts: t0, paso, agente: 'claude', ...(modelo ? { modelo } : {}), ms: Date.now() - t0, ...(r.costoUsd !== undefined ? { costoUsd: r.costoUsd } : {}), ...(r.contexto ? { contexto: r.contexto } : {}), ok: true })
    return r
  } catch (e) {
    registrarTurno(ctx.trabajo, { ts: t0, paso, agente: 'claude', ...(modelo ? { modelo } : {}), ms: Date.now() - t0, ok: false })
    throw e
  }
}

const FORMATO_DIRECCION = `{"idea": "tono, ritmo y sensación del video en 4 a 8 líneas, con tus palabras",
 "encargos": {"guion": "…", "escenas": "…", "textos": "…", "sonido": "…"}}`

function promptDirector(ctx: ContextoEquipo): string {
  const plan = ctx.plan ? `\nEL PLAN QUE EL USUARIO APROBÓ:\n${ctx.plan.entendi}\n${ctx.plan.pasos.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n` : ''
  return `Eres el DIRECTOR de un equipo que hace este video: un especialista de guion y voz, uno de escenas y animación, uno de textos y uno de sonido. Tú no haces el video: lo dejas claro para que cada uno haga su parte y todo se sienta de una sola mano.
${ctx.sesionPlan ? 'Ya miraste los archivos y apuntaste en notas.md: no lo repitas.' : 'Mira vistazo/LEEME.txt y notas.md si existen; no abras los originales pesados.'}

${ctx.pedido}
${plan}
Escribe \`equipo/direccion.json\` (UTF-8 sin BOM) con este formato y nada más:
${FORMATO_DIRECCION}
- «idea»: la dirección creativa, libre. Dónde quieres llevarlo, qué debe sentir quien lo vea, cómo respira. No pongas reglas ni cifras de estilo.
- Cada encargo: de 2 a 5 líneas, lo que ese especialista decide y entrega, con lo que necesita de los otros (por ejemplo, las escenas se ajustan a la duración de cada frase de la voz).
- Deja el encargo vacío ("") en el rol que no hace falta: «guion» si el video va sin voz o el usuario trajo su narración; «sonido» si no lleva música ni efectos; «textos» si no lleva rótulos ni subtítulos. «escenas» siempre se llena.
Copia también la idea a \`direccion.md\`. No hagas el video ni lances renders. Termina diciendo en una línea cómo lo ves.`
}

function promptEspecialista(ctx: ContextoEquipo, rol: DatosRol, idea: string, encargo: string, extra = ''): string {
  const receta = seccionesDe(leer(join(ctx.trabajo, 'kit', 'RECETA.md')), rol.secciones)
  const hechas = ['guion', 'escenas', 'textos', 'sonido'].filter((x) => existsSync(join(dirEquipo(ctx.trabajo), `${x}.md`)))
  return `Eres el especialista de «${rol.nombre}» en un equipo que hace un video. Hablas en español y trabajas en esta carpeta.

LA IDEA DEL DIRECTOR (todos la comparten):
${idea}

TU ENCARGO:
${encargo}
${extra}
${ctx.pedido}

CÓMO TRABAJAS
- Tu parte vive en \`receta.json\`. Cambia SOLO estas claves: ${rol.claves.join(', ')}. Lo de los demás se queda tal cual (los otros especialistas lo completan; si ya hay algo suyo, léelo y ajústate).
- Si \`receta.json\` no existe, créala con lo mínimo (ancho, alto, fps, duracion, salida «salida/final.mp4») y tus claves.
- NO armes el video final ni lances renders: lo arma el revisor. Para comprobar tu parte puedes sacar fotogramas con \`python kit/kit.py armar receta.json --prueba 1,3,5\`.
- Ya hay trabajo de: ${hechas.length ? hechas.join(', ') : 'nadie todavía'} (mira \`equipo/*.md\` si te sirve).
- Al terminar escribe \`equipo/${rol.id}.md\` con 2 o 3 líneas: qué dejaste y qué necesita saber el siguiente. Archivos de texto en UTF-8 SIN BOM.
- \`AGENTS.md\` es el manual completo; léelo solo si te falta algo. Lo tuyo del kit, aquí:

${receta || '(lee kit/RECETA.md)'}`
}

function promptRevisor(ctx: ContextoEquipo, idea: string, segunda: boolean): string {
  return `Eres el REVISOR de un equipo que hizo este video. Tu parte: armarlo, mirarlo y entregarlo.

LA IDEA DEL DIRECTOR:
${idea}

${ctx.pedido}

1. Arma el video EN PRIMER PLANO y espera a que acabe: \`python kit/kit.py armar receta.json\`.
2. Míralo en pequeño: \`revision/hoja-final.jpg\` y, si hace falta, unos pocos fotogramas con \`--prueba\`. Comprueba que se vea lo que se pidió, que la voz y las escenas coincidan, que ningún texto se corte y que el audio suene.
3. Si algo menor falla (un texto, un tiempo), arréglalo tú en \`receta.json\` y vuelve a armar.
${segunda ? '4. Ya hubo una vuelta con el especialista: no devuelvas más; deja la mejor versión.' : '4. Si el problema es de fondo y le toca a UN especialista (guion, escenas, textos o sonido), NO entregues: escribe `equipo/devolucion.json` con {"rol": "escenas", "nota": "qué cambiar, concreto"} y termina.'}
5. Si está bien, entrega: lee en AGENTS.md los pasos 6 y 7 y escribe \`resultado.json\` como dicen. Termina sin dejar procesos abiertos.`
}

/**
 * Hace el video con el equipo. Devuelve la respuesta del revisor (su resumen) y la conversación del director.
 * Lanza un error si el equipo no llegó a una entrega: quien llama sigue con el agente único.
 */
export async function hacerConEquipo(ctx: ContextoEquipo): Promise<{ respuesta: string }> {
  const dir = dirEquipo(ctx.trabajo)
  mkdirSync(dir, { recursive: true })
  for (const f of ['direccion.json', 'devolucion.json']) rmSync(join(dir, f), { force: true })

  ctx.onLinea('Equipo (Beta): el director piensa cómo lo van a hacer')
  await turno(ctx, 'director', NIVEL_DIRECTOR, HERRAMIENTAS_REVISOR, promptDirector(ctx), ctx.sesionPlan)
  const direccion: Direccion | null = validarDireccion(leerJson(join(dir, 'direccion.json')))
  if (!direccion) throw new Error('El director no dejó su dirección (equipo/direccion.json).')

  const activos = rolesActivos(direccion)
  ctx.onLinea(`Equipo (Beta): trabajan ${activos.map((r) => r.nombre).join(', ')}`)
  const correr = async (rol: DatosRol, extra = '') => {
    ctx.onLinea(`${rol.nombre}: trabajando`)
    await turno(ctx, rol.id, rol.nivel, rol.herramientas === 'todas' ? permitidasClaude() : rol.herramientas, promptEspecialista(ctx, rol, direccion.idea, direccion.encargos[rol.id] ?? '', extra))
  }
  for (const rol of activos) await correr(rol)
  if (!existsSync(join(ctx.trabajo, 'receta.json'))) throw new Error('El equipo no dejó receta.json.')

  ctx.onLinea('Revisor: arma el video y lo mira')
  let r = await turno(ctx, 'revisor', NIVEL_REVISOR, HERRAMIENTAS_REVISOR, promptRevisor(ctx, direccion.idea, false))
  const dev = validarDevolucion(leerJson(join(dir, 'devolucion.json')))
  if (dev && !ctx.entregaLista()) {
    rmSync(join(dir, 'devolucion.json'), { force: true })
    const rol = activos.find((x) => x.id === dev.rol) ?? activos[0]
    ctx.onLinea(`Revisor: le pide un cambio a ${rol.nombre}`)
    await correr(rol, `\nEL REVISOR PIDE (cambia solo esto, no rehagas lo demás): ${dev.nota}\n`)
    ctx.onLinea('Revisor: arma otra vez y entrega')
    r = await turno(ctx, 'revisor-2', NIVEL_REVISOR, HERRAMIENTAS_REVISOR, promptRevisor(ctx, direccion.idea, true))
  }
  const m = resumirMedicion(leerMedicion(ctx.trabajo))
  if (m.costoUsd > 0) ctx.onLinea(`Equipo (Beta): ${m.turnos} pasos, ${Math.round(m.ms / 60000)} min, ${m.costoUsd.toFixed(2)} USD`)
  if (!ctx.entregaLista()) throw new Error('El revisor no dejó la entrega.')
  writeFileSync(join(dir, 'ultimo.json'), JSON.stringify({ direccion, medicion: m }, null, 1), 'utf8')
  return { respuesta: r.respuesta }
}
