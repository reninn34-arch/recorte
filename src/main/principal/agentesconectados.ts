import { BrowserWindow, ipcMain } from 'electron'
import { type AgenteId, type Creacion, type EleccionTarea, ID_MODELO_ACP, ID_SEGURO, type NivelModelo, type TareasCreacion } from '../../shared/creacion'
import { MODELO_CHATGPT, MODELO_MUSE_IMAGEN, MODELO_MUSE_VIDEO, modelosImagenActuales, modelosVideoVigentes } from '../../shared/flow'
import type { AjustesIA } from '../../shared/types'
import { agenteDeOrden, conectarAgente, desconectarAgente, estadoAgentes, marcarSesionCaida, VARIABLE_LLAVE, versionesAgentes } from '../agentes'
import { calentarAntigravity } from '../antigravity'
import { alCambiarCatalogo, catalogoAgente, eleccionVigente } from '../catalogo'
import type { ConfigAgente } from '../creaciones'
import { avisarSesionCaida, definirEntornoAgentes } from '../ia'
import { modeloParaVideo } from '../../shared/equipo'
import { comandoSolicitado } from '../modelos'
import { alCambiarReceta, estadoRecetas } from '../recetas'
import { buscarRecetas } from '../recetasred'
import { ajustes } from './estado'

/** Los agentes: cuál hace cada paso de una creación, cómo paga cada uno, sus modelos, y conectarlos o desconectarlos. */

export const configAgente = async (): Promise<ConfigAgente> => {
  const config = await ajustes.cargar()
  let api: ConfigAgente['api']
  if (config.activa && config.proveedor === 'api') {
    const esLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(config.baseUrl)
    const clave = (await ajustes.clave()) ?? (esLocal ? 'local' : null)
    if (clave) api = { baseUrl: config.baseUrl, modelo: config.modelo, clave }
  }
  return {
    activa: config.activa && (config.proveedor === 'cli' || api !== undefined),
    proveedor: config.proveedor,
    comandoCli: config.comandoCli,
    api
  }
}

/** El agente predeterminado sólo se usa al dejar la selección en automático. */
export const configParaTarea = async (eleccion?: EleccionTarea): Promise<ConfigAgente> => {
  if (!eleccion) return configAgente()
  const agente = (await agentesConPago()).find(a => a.id === eleccion.agente)
  const comandoCli = comandoSolicitado(eleccion, eleccionVigente(eleccion), agente)
  return { activa: true, proveedor: 'cli', comandoCli }
}

/** Misma elección en el plan, la producción, las revisiones y el chat del editor. */
export async function configParaVideo(eleccion?: EleccionTarea) {
  const base = await configParaTarea(eleccion)
  const { modoEquipo, preferirSonnet, evitarReintentos } = await ajustes.preferencias()
  const { orden, modeloFijo } = modeloParaVideo(base.comandoCli, Boolean(eleccion?.modelo || eleccion?.nivel), Boolean(preferirSonnet))
  return {
    ...base,
    evitarReintentos,
    ...(base.proveedor === 'cli' ? { comandoCli: orden } : {}),
    ...(modoEquipo ? { equipo: { modeloFijo, preferirSonnet } } : {})
  }
}

/** El agente que hace el video de esta creación (el elegido para la tarea o el de siempre). */
export const agenteDeLaTarea = async (c: Creacion): Promise<string | null> =>
  c.tareas?.video?.agente ?? (c.tareas?.video ? null : agenteDeOrden((await configParaTarea()).comandoCli ?? ''))

const AGENTE_IDS = ['kimi', 'claude', 'codex', 'gemini', 'opencode', 'antigravity', 'muse'] as const
const NIVELES_MODELO = ['rapido', 'equilibrado', 'maximo'] as const
/** Limpia lo que llega de la interfaz: solo agentes y niveles conocidos. */
export const limpiarTareas = (x: unknown): TareasCreacion | undefined => {
  if (!x || typeof x !== 'object') return undefined
  const limpiar = (e: unknown): EleccionTarea | undefined => {
    if (!e || typeof e !== 'object') return undefined
    const { agente, nivel, modelo, esfuerzo } = e as Record<string, unknown>
    if (typeof agente !== 'string' || !(AGENTE_IDS as readonly string[]).includes(agente)) return undefined
    const regla = agente === 'antigravity' ? ID_MODELO_ACP : ID_SEGURO
    return {
      agente: agente as EleccionTarea['agente'],
      ...(typeof modelo === 'string' && regla.test(modelo) ? { modelo } : {}),
      ...(typeof esfuerzo === 'string' && regla.test(esfuerzo) ? { esfuerzo } : {}),
      ...(typeof nivel === 'string' && (NIVELES_MODELO as readonly string[]).includes(nivel)
        ? { nivel: nivel as NivelModelo }
        : {})
    }
  }
  const t: TareasCreacion = {}
  const guion = limpiar((x as Record<string, unknown>).guion)
  const video = limpiar((x as Record<string, unknown>).video)
  if (guion) t.guion = guion
  if (video) t.video = video
  return guion || video ? t : undefined
}

/** Lo de imágenes y clips generados que llega de la interfaz: solo modelos conocidos. */
export const limpiarFlow = (x: unknown): Creacion['flow'] | undefined => {
  if (!x || typeof x !== 'object') return undefined
  const f = x as { imagenes?: unknown; videos?: unknown; modeloImagen?: unknown; modeloVideo?: unknown }
  if (!f.imagenes && !f.videos) return undefined
  return {
    imagenes: Boolean(f.imagenes),
    videos: Boolean(f.videos),
    ...(typeof f.modeloImagen === 'string' && (modelosImagenActuales().includes(f.modeloImagen) || f.modeloImagen === MODELO_CHATGPT || f.modeloImagen === MODELO_MUSE_IMAGEN)
      ? { modeloImagen: f.modeloImagen }
      : {}),
    ...(typeof f.modeloVideo === 'string' && (modelosVideoVigentes().includes(f.modeloVideo) || f.modeloVideo === MODELO_MUSE_VIDEO) ? { modeloVideo: f.modeloVideo } : {})
  }
}

// El estado de cada agente con su forma de pago: con llave, «conectado» es tener la llave.
const agentesConPago = async () => {
  const [lista, pagos] = await Promise.all([estadoAgentes(), ajustes.pagosAgentes()])
  return lista.map((a) => {
    const admiteLlave = Boolean(VARIABLE_LLAVE[a.id])
    const p = pagos[a.id] ?? { pago: 'suscripcion' as const, tieneLlave: false }
    return {
      ...a,
      admiteLlave,
      pago: p.pago,
      tieneLlave: p.tieneLlave,
      conectado: admiteLlave && p.pago === 'llave' ? p.tieneLlave : a.conectado
    }
  })
}
// Al abrir y cada hora se pregunta a los agentes conectados qué modelos tienen (no gasta nada).
const revisarModelos = async () => {
  try {
    const conectados = (await estadoAgentes()).filter((a) => a.instalado && a.conectado)
    // Sin forzar: si la lista es de hoy no se arranca a nadie (preguntarle a Claude o a OpenCode cuesta ~600 MB).
    for (const a of conectados) await catalogoAgente(a.id as AgenteId).catch(() => [])
  } catch {
    // Se intenta en la próxima vuelta.
  }
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarAgentesConectados(): void {
  // Si los videos los hace Antigravity, se arranca al empezar a escribirle (tarda unos 30 s): el primer turno no lo
  // espera, y abrir Obsicut solo para editar no lo carga.
  ipcMain.handle('agentes:calentar', (_e, eleccion: unknown) =>
    configParaTarea((eleccion ?? undefined) as EleccionTarea | undefined)
      .then((cfg) => {
        if (cfg.activa && cfg.proveedor === 'cli' && agenteDeOrden(cfg.comandoCli ?? '') === 'antigravity') calentarAntigravity()
      })
      .catch(() => {})
  )

  ipcMain.handle('ajustes:cargar', () => ajustes.cargar())
  // Si un agente paga con llave, su proceso la recibe en su variable (p. ej. ANTHROPIC_API_KEY).
  definirEntornoAgentes(async (orden) => {
    const id = agenteDeOrden(orden)
    const variable = id ? VARIABLE_LLAVE[id] : undefined
    if (!id || !variable) return {}
    const llave = (await ajustes.llaveSiPagaConLlave(id)) ?? (id === 'gemini' ? await ajustes.claveVoz() : undefined)
    return llave ? { [variable]: llave } : {}
  })
  // Si la sesión de un agente se cae mientras trabaja, deja de contar como conectado y la
  // interfaz se entera al momento (Inicio muestra «Conectar» y sale un aviso).
  avisarSesionCaida((orden) => {
    const id = agenteDeOrden(orden)
    if (!id) return
    marcarSesionCaida(id)
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('agentes:sesion-caida', id)
  })
  ipcMain.handle('agentes:estado', () => agentesConPago())
  // Los modelos de un agente con sus esfuerzos, preguntados al propio agente (ver catalogo.ts).
  ipcMain.handle('agentes:modelos', (_evento, id: unknown, forzar: unknown) =>
    typeof id === 'string' && (AGENTE_IDS as readonly string[]).includes(id) ? catalogoAgente(id as AgenteId, forzar === true) : []
  )
  // Si un agente suma o quita modelos, la interfaz se entera sola.
  alCambiarCatalogo((id, modelos) => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('agentes:modelos-cambiaron', id, modelos)
  })
  setTimeout(() => void revisarModelos(), 20_000)
  setInterval(() => void revisarModelos(), 60 * 60_000)
  ipcMain.handle('agentes:versiones', () => versionesAgentes())
  // Las recetas de los agentes (comandos, flags, niveles): se bajan solas, firmadas, sin versión nueva de la app.
  ipcMain.handle('recetas:estado', () => estadoRecetas())
  ipcMain.handle('recetas:buscar', () => buscarRecetas())
  alCambiarReceta(() => {
    // Una receta nueva puede traer modelos o flags nuevos: se vuelve a preguntar a los agentes y se avisa a la interfaz.
    void revisarModelos()
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('recetas:cambiaron', estadoRecetas())
  })
  ipcMain.handle('agentes:pago', async (_evento, id: unknown, cambio: unknown) => {
    if (typeof id !== 'string') return agentesConPago()
    const x = (cambio ?? {}) as { pago?: unknown; llave?: unknown }
    await ajustes.guardarPagoAgente(id, {
      pago: x.pago === 'llave' || x.pago === 'suscripcion' ? x.pago : undefined,
      llave: typeof x.llave === 'string' ? x.llave : undefined
    })
    return agentesConPago()
  })
  ipcMain.handle('agentes:conectar', (_evento, id: unknown) => conectarAgente(id))
  ipcMain.handle('agentes:desconectar', async (_evento, id: unknown) => {
    const res = await desconectarAgente(id)
    // Solo deja de usar el agente que se desconecta, no el que esté editando ahora.
    const conf = await ajustes.cargar()
    if (res.ok && conf.activa && conf.proveedor === 'cli' && agenteDeOrden(conf.comandoCli) === id) {
      await ajustes.guardar({ ...conf, activa: false })
    }
    return res
  })
  ipcMain.handle('agentes:desactivar', async () => {
    const conf = await ajustes.cargar()
    return ajustes.guardar({ ...conf, activa: false })
  })

  ipcMain.handle(
    'ajustes:guardar',
    (_evento, datos: unknown, clave: unknown): Promise<AjustesIA> => {
      const entrada = (datos ?? {}) as Partial<AjustesIA>
      return ajustes.guardar(
        {
          activa: entrada.activa === true,
          proveedor: entrada.proveedor === 'cli' ? 'cli' : 'api',
          comandoCli: typeof entrada.comandoCli === 'string' ? entrada.comandoCli : '',
          baseUrl: typeof entrada.baseUrl === 'string' ? entrada.baseUrl : '',
          modelo: typeof entrada.modelo === 'string' ? entrada.modelo : ''
        },
        typeof clave === 'string' ? clave : undefined
      )
    }
  )
}
