import { app, ipcMain, shell } from 'electron'
import { copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Creacion, PeticionCreacion } from '../../shared/creacion'
import { gastoHabitual } from '../../shared/gastohabitual'
import { liberarEspacio, medirLiberable, type EntornoLimpieza } from '../limpieza'
import { archivosVersion, armarBase, baseDe, EstilosPropios, versionBase } from '../estilospropios'
import { creandoAhora, mensaje, textoError } from './agentecreacion'
import { creaciones } from './estado'

/** Las versiones de una creación: «Así está bien», volver a una anterior, «Otro video así» y «Mis estilos». */

let propios!: EstilosPropios

/** Un video nuevo que parte del estilo de otro: copia su paquete a trabajo/base-estilo/. */
export const conBase = (c: Creacion, base: PeticionCreacion['base']): Creacion => {
  if (!base) return c
  const destino = join(creaciones.carpeta(c.id), 'trabajo', 'base-estilo')
  try {
    if (typeof base.propio === 'string') {
      const meta = propios.copiarA(base.propio, destino)
      c.base = baseDe(meta, 'propio', meta.id)
    } else if (typeof base.creacion === 'string') {
      const o = creaciones.get(base.creacion)
      if (!o) return c
      const n = typeof base.version === 'number' && base.version >= 1 && base.version <= o.version ? base.version : versionBase(o)
      armarBase(o, creaciones.carpeta(o.id), n, destino)
      c.base = baseDe({ nombre: o.guion?.titulo ?? o.nombre }, 'creacion', o.id, n)
    }
  } catch (e) {
    c.mensajes.push(mensaje('agente', `No pude copiar el estilo de partida: ${textoError(e)}. Lo hago desde cero.`, true))
  }
  return creaciones.guardar(c)
}
const sinTrabajar = (id: unknown): Creacion => {
  const c = typeof id === 'string' ? creaciones.get(id) : null
  if (!c) throw new Error('Esa creación ya no existe.')
  if (creandoAhora.has(c.id)) throw new Error('El agente está trabajando en este video: espera a que acabe.')
  return c
}
const numVersion = (c: Creacion, n: unknown): number => {
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > c.version) throw new Error('Esa versión no existe.')
  return n
}
/** Deja la versión n como la vigente: su video y su receta (la de ahora queda guardada aparte). */
const volverA = (c: Creacion, n: number): void => {
  const carpeta = creaciones.carpeta(c.id)
  const { video, receta } = archivosVersion(carpeta, n)
  if (!video) throw new Error(`El video de la versión ${n} ya no está. Si liberaste espacio, búscalo en la papelera.`)
  const trabajo = join(carpeta, 'trabajo')
  const actual = join(trabajo, 'receta.json')
  if (receta) {
    if (existsSync(actual)) copyFileSync(actual, join(trabajo, `receta-antes-de-volver-a-v${n}.json`))
    copyFileSync(join(carpeta, receta), actual)
  }
  const guardada = c.versiones?.find((v) => v.n === n)?.resultado
  const fotos = [0, 1, 2, 3, 4, 5].map((i) => `salidas/agente-v${n}-r${i}.jpg`).filter((r) => existsSync(join(carpeta, r)))
  const resultado = guardada ?? {
    archivo: video,
    tipo: /\.(png|jpg)$/i.test(video) ? ('imagen' as const) : ('video' as const),
    resumen: `Versión ${n}.`,
    comprobaciones: [],
    revision: fotos.filter((r) => !/-r0\.jpg$/.test(r)),
    ...(receta ? { receta } : {})
  }
  if (!c.agente) c.agente = { registro: [], rondas: 0 }
  c.agente.resultado = resultado
  // Un cambio en pausa se pidió sobre otra versión: ya no se reanuda.
  delete c.agente.pausa
  c.agente.nota = `OJO: el usuario VOLVIÓ a la versión ${n} (${video.replace('salidas/', '')}): lo que hiciste después no le sirvió.${receta ? ` receta.json ya es la de esa versión (la que tenías quedó en receta-antes-de-volver-a-v${n}.json).` : ''} Parte de la versión ${n} y conserva todo lo que no se pide cambiar.`
  if (resultado.tipo === 'video') {
    c.salida = video
    c.portada = resultado.revision[1] ?? resultado.revision[0] ?? c.portada
  }
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarVersiones(): void {
  // ===== Versiones: «Así está bien», volver a una anterior, «Otro video así» y «Mis estilos» =====
  propios = new EstilosPropios(join(app.getPath('userData'), 'estilos-propios'))
  const entorno: EntornoLimpieza = {
    creaciones: () => creaciones.listar(),
    carpeta: (id) => creaciones.carpeta(id),
    proyectos: join(app.getPath('userData'), 'proyectos'),
    trabajando: (id) => creandoAhora.has(id),
    aPapelera: (ruta) => shell.trashItem(ruta)
  }
  ipcMain.handle('espacio:medir', () => medirLiberable(entorno))
  ipcMain.handle('espacio:liberar', (_evento, que: unknown) => {
    if (que !== 'copias' && que !== 'versiones') throw new Error('No sé qué liberar.')
    return liberarEspacio(entorno, que)
  })
  ipcMain.handle('creaciones:gasto-habitual', (_evento, agente: unknown) => gastoHabitual(creaciones.listar(), typeof agente === 'string' ? agente : undefined))
  ipcMain.handle('creacion:aprobar', (_evento, id: unknown, n: unknown) => {
    const c = sinTrabajar(id)
    const v = numVersion(c, n)
    const vigente = c.agente?.resultado?.archivo === archivosVersion(creaciones.carpeta(c.id), v).video
    if (!vigente) volverA(c, v)
    c.aprobada = v
    c.mensajes.push(mensaje('usuario', `Así está bien (versión ${v}).`))
    c.mensajes.push({
      ...mensaje('agente', `Anotado: la versión ${v} es la buena. Si me pides algo, parto de ella y conservo lo demás. Con «Otro video así» hago uno nuevo con este mismo estilo, o guárdalo en «Mis estilos» para usarlo cuando quieras.`),
      propuestas: []
    })
    return creaciones.guardar(c)
  })
  ipcMain.handle('creacion:volver', (_evento, id: unknown, n: unknown) => {
    const c = sinTrabajar(id)
    const v = numVersion(c, n)
    volverA(c, v)
    c.mensajes.push(mensaje('usuario', `Vuelve a la versión ${v}.`))
    c.mensajes.push({ ...mensaje('agente', `Volví a la versión ${v}. Lo que me pidas ahora parte de ella.`), propuestas: [] })
    return creaciones.guardar(c)
  })
  /** «Otro video así»: una creación nueva con lo mismo de esta (agente, formato, voz, Flow) y su estilo de base. */
  ipcMain.handle('creacion:otro-asi', async (_evento, id: unknown, peticion: unknown, n: unknown) => {
    const o = typeof id === 'string' ? creaciones.get(id) : null
    if (!o) throw new Error('Esa creación ya no existe.')
    if (typeof peticion !== 'string' || !peticion.trim()) throw new Error('Cuéntale de qué trata el video nuevo.')
    const v = typeof n === 'number' ? numVersion(o, n) : versionBase(o)
    const nueva = await creaciones.nueva({
      peticion: peticion.trim().slice(0, 4000),
      estilo: o.estilo,
      formato: o.formato,
      duracion: o.duracion,
      adjuntos: [],
      ...(o.tareas ? { tareas: o.tareas } : {}),
      ...(o.flow ? { flow: o.flow } : {}),
      ...(o.vozElegida ? { vozElegida: o.vozElegida } : {}),
      ...(o.directo ? { directo: true } : {})
    })
    // En la misma conversación que aquella (la de la primera creación).
    nueva.hilo = o.hilo ?? o.id
    return conBase(nueva, { creacion: o.id, version: v })
  })
  ipcMain.handle('estilos-propios:listar', () => propios.listar())
  ipcMain.handle('estilos-propios:guardar', (_evento, id: unknown, nombre: unknown, n: unknown) => {
    const c = typeof id === 'string' ? creaciones.get(id) : null
    if (!c) throw new Error('Esa creación ya no existe.')
    const v = typeof n === 'number' ? numVersion(c, n) : versionBase(c)
    const e = propios.guardar(c, creaciones.carpeta(c.id), v, typeof nombre === 'string' ? nombre : '')
    c.mensajes.push({ ...mensaje('agente', `Guardé el estilo de la versión ${v} como «${e.nombre}» en «Mis estilos». Lo eliges al crear un video nuevo.`), propuestas: [] })
    creaciones.guardar(c)
    return e
  })
  ipcMain.handle('estilos-propios:borrar', (_evento, id: unknown) => {
    if (typeof id === 'string') propios.borrar(id)
    return propios.listar()
  })
}
