import { app, dialog, ipcMain, shell } from 'electron'
import { copyFileSync, mkdirSync, rmSync } from 'node:fs'
import { extname, join, relative, isAbsolute, sep } from 'node:path'
import { type Creacion, type PeticionCreacion, VOCES_GEMINI } from '../../shared/creacion'
import { prepararArchivos } from '../archivos'
import { EXTENSIONES_ADJUNTOS } from '../creaciones'
import { usoCreacion } from '../gustos'
import { copiarEntrada } from '../modoagente'
import { creandoAhora, mensaje } from './agentecreacion'
import { limpiarFlow, limpiarTareas } from './agentesconectados'
import { creaciones, inicioCreacion, proyectos } from './estado'
import { conBase } from './versiones'

/** Las creaciones en su chat: listarlas, abrirlas, crear una nueva, adjuntar material y lo que se cambia en la caja. */

const destrabar = (c: Creacion): Creacion => {
  if (c.modo === 'agente' && c.fase === 'video' && !creandoAhora.has(c.id)) {
    // Se cerró la app con el agente trabajando: vuelve a donde estaba.
    c.fase = c.agente?.resultado ? 'listo' : 'plan'
    return creaciones.guardar(c)
  }
  if (c.fase === 'video' && !creandoAhora.has(c.id)) {
    c.fase = c.salida ? 'listo' : c.voz ? 'voz' : 'guion'
    creaciones.guardar(c)
  }
  return c
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarChatCreacion(): void {
  // El logo de tu marca: se copia a la carpeta de datos de la app para que no dependa de dónde estaba el original.
  ipcMain.handle('marca:elegir-logo', async () => {
    const r = await dialog.showOpenDialog({ title: 'El logo de tu marca', properties: ['openFile'], filters: [{ name: 'Imagen', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] })
    if (r.canceled || !r.filePaths[0]) return null
    const carpeta = join(app.getPath('userData'), 'marca')
    mkdirSync(carpeta, { recursive: true })
    const destino = join(carpeta, `logo-${Date.now()}${extname(r.filePaths[0]).toLowerCase()}`)
    copyFileSync(r.filePaths[0], destino)
    return destino
  })
  ipcMain.handle('dialog:open-adjuntos', async () => {
    const r = await dialog.showOpenDialog({
      title: 'Fotos o clips para tu video',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Fotos y videos', extensions: EXTENSIONES_ADJUNTOS }]
    })
    return r.canceled ? [] : r.filePaths
  })
  // Una carpeta donde el usuario ya juntó el material del video: entra todo lo que sirva.
  ipcMain.handle('dialog:open-carpeta', async () => {
    const r = await dialog.showOpenDialog({ title: 'La carpeta con el material de tu video', properties: ['openDirectory'] })
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })
  ipcMain.handle('creacion:listar', () => creaciones.listar().map(destrabar))
  ipcMain.handle('creacion:borrar', async (_evento, id: unknown) => {
    if (typeof id !== 'string' || !creaciones.get(id)) return false
    if (creandoAhora.has(id)) throw new Error('El agente está trabajando en esa creación: espera a que acabe.')
    const carpeta = creaciones.carpeta(id)
    const dentro = (ruta: string) => {
      const rel = relative(carpeta, ruta)
      return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
    }
    const afectados = proyectos.list().filter(p => dentro(p.source.path) || p.medios?.some(m => dentro(m.ruta)) || p.mediosRetirados?.some(m => dentro(m.ruta)))
    if (afectados.length) throw new Error(`Esta conversación contiene archivos que usa ${afectados.map(p => '«' + p.name + '»').join(', ')}. La conservé para que puedas seguir editando y exportando.`)
    await shell.trashItem(carpeta)
    return true
  })
  ipcMain.handle('creacion:en-curso', () => Object.fromEntries(inicioCreacion))
  ipcMain.handle('creacion:abrir', (_evento, id: unknown) => {
    const c = typeof id === 'string' ? creaciones.get(id) : null
    return c ? destrabar(c) : null
  })
  /**
   * Lo que el usuario cambia en la caja del chat a mitad de la creación (la voz, imágenes y
   * clips, quién lo hace, «Pregúntame antes / Hazlo directo»): vale desde el siguiente turno.
   */
  ipcMain.handle('creacion:ajustar', (_evento, id: unknown, cambios: unknown) => {
    const c = typeof id === 'string' ? creaciones.get(id) : null
    if (!c) throw new Error('Esa creación ya no existe.')
    const x = (cambios ?? {}) as Record<string, unknown>
    if ('vozElegida' in x) {
      if (typeof x.vozElegida === 'string' && VOCES_GEMINI.some((v) => v.id === x.vozElegida)) c.vozElegida = x.vozElegida
      else delete c.vozElegida
    }
    if ('directo' in x) {
      if (x.directo === true) c.directo = true
      else delete c.directo
    }
    if ('flow' in x) {
      const flow = limpiarFlow(x.flow)
      if (flow) c.flow = flow
      else delete c.flow
    }
    if ('tareas' in x) {
      const tareas = limpiarTareas(x.tareas)
      if (tareas) c.tareas = tareas
      else delete c.tareas
    }
    return creaciones.guardar(c)
  })
  /** Más material desde el «+» del chat: entra a trabajo/entrada y el vistazo se rehace. */
  ipcMain.handle('creacion:adjuntar', async (_evento, id: unknown, rutas: unknown, sinMensaje: unknown) => {
    const c = typeof id === 'string' ? creaciones.get(id) : null
    if (!c) throw new Error('Esa creación ya no existe.')
    if (creandoAhora.has(c.id)) throw new Error('Espera a que el agente termine (o páralo) para añadir archivos.')
    const lista = Array.isArray(rutas) ? rutas.filter((r): r is string => typeof r === 'string') : []
    if (!lista.length) return c
    const carpeta = creaciones.carpeta(c.id)
    const preparando = join(carpeta, '.preparando')
    try {
      const { listos, descartados } = await prepararArchivos(lista, preparando)
      const nuevos = copiarEntrada(listos, carpeta, c.adjuntos.filter((a) => a.archivo.startsWith('trabajo/entrada/')).length)
      c.adjuntos.push(...nuevos)
      // El vistazo (miniaturas, fotogramas) se vuelve a preparar con lo nuevo.
      rmSync(join(carpeta, 'trabajo', 'vistazo'), { recursive: true, force: true })
      const nombres = nuevos.map((a) => a.nombre)
      // Si viaja con un mensaje del usuario, ese mensaje ya lo cuenta.
      if (nombres.length && sinMensaje !== true) {
        c.mensajes.push(mensaje('usuario', `Añadí ${nombres.length === 1 ? 'un archivo' : `${nombres.length} archivos`}: ${nombres.slice(0, 8).join(', ')}${nombres.length > 8 ? '…' : ''}`))
      }
      if (descartados.length) c.mensajes.push(mensaje('agente', `No pude usar: ${descartados.join('; ')}.`, true))
    } finally {
      rmSync(preparando, { recursive: true, force: true })
    }
    return creaciones.guardar(c)
  })
  /** Los mensajes de un cambio rápido en la timeline (el chat del editor) quedan en la conversación. */
  ipcMain.handle('creacion:anotar', (_evento, id: unknown, nuevos: unknown) => {
    const c = typeof id === 'string' ? creaciones.get(id) : null
    if (!c) throw new Error('Esa creación ya no existe.')
    const texto = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '')
    const lista = (v: unknown) => (Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string').slice(0, 20).map((t) => t.slice(0, 240)) : [])
    for (const m of Array.isArray(nuevos) ? nuevos.slice(0, 4) : []) {
      if (!m || typeof m !== 'object') continue
      const y = m as Record<string, unknown>
      if (y.rol !== 'usuario' && y.rol !== 'agente') continue
      const cambios = lista(y.cambios)
      const fallos = lista(y.fallos)
      c.mensajes.push({
        ...mensaje(y.rol, texto(y.texto, 4000), y.error === true),
        ...(cambios.length ? { cambios } : {}),
        ...(fallos.length ? { fallos } : {}),
        ...(lista(y.propuestas).length ? { propuestas: lista(y.propuestas).slice(0, 4) } : {})
      })
    }
    return creaciones.guardar(c)
  })
  ipcMain.handle('creacion:nueva', async (_evento, p: unknown) => {
    const x = (p ?? {}) as Partial<PeticionCreacion>
    if (typeof x.peticion !== 'string' || !x.peticion.trim()) throw new Error('Cuéntale al agente qué video quieres.')
    usoCreacion(x.formato === 'horizontal' ? 'horizontal' : 'vertical', typeof x.duracion === 'number' ? x.duracion : 30, typeof x.estilo === 'string' ? x.estilo : 'libre')
    return creaciones.nueva({
      peticion: x.peticion,
      estilo: typeof x.estilo === 'string' ? x.estilo : 'libre',
      formato: x.formato === 'horizontal' ? 'horizontal' : 'vertical',
      duracion: typeof x.duracion === 'number' ? x.duracion : 30,
      adjuntos: Array.isArray(x.adjuntos) ? x.adjuntos.filter((a): a is string => typeof a === 'string') : [],
      tareas: limpiarTareas(x.tareas),
      ...(limpiarFlow(x.flow) ? { flow: limpiarFlow(x.flow) } : {}),
      // La voz elegida en la caja y «Hazlo directo» (antes se perdían aquí y el agente no los recibía).
      ...(typeof x.vozElegida === 'string' && VOCES_GEMINI.some((v) => v.id === x.vozElegida) ? { vozElegida: x.vozElegida } : {}),
      ...(x.directo === true ? { directo: true } : {})
    }).then((c) => conBase(c, x.base))
  })
}
