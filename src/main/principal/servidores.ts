import { app, BrowserWindow, ipcMain } from 'electron'
import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { Creacion } from '../../shared/creacion'
import { MARCA_POR_DEFECTO } from '../../shared/timeline/subtitulosEstilo'
import { buscarBlender } from '../blender'
import { blenderParaKit } from '../pedirblender'
import { crear3dParaKit } from '../crear3d'
import { armarConEditor } from '../armareditor'
import { duracionMedio } from '../ffmpeg'
import { hayMuse, pedirMedio } from '../generar'
import { estadoFlow, pendientesFlow, recuperarFlow } from '../flow'
import { dibujarGrafico } from '../graficos'
import { estilosParaKit } from './estiloskit'
import { pararTrabajo } from '../ia'
import { iniciarMcpRecorte } from '../mcpapp'
import { herramientasRecorte, type ContextoMcp } from '../mcprecorte'
import { palabrasDeVoces } from './vozeditor'
import type { HerramientaMcp } from '../mcp'
import { registrarEfectos } from './efectos'
import { listarPiezas } from '../piezas'
import { servirGraficos } from '../servidorgraficos'
import { letraParaKit } from '../bibliotecaletras'
import { estadoVozGoogle } from '../vozgoogle'
import { charlaConAgente, conCreacion, creandoAhora, generarFraseVoz, hacerConAgente, mensaje } from './agentecreacion'
import { agregarRutas, copiarLut, copiarSonidoIncluido } from './bibliotecaproyecto'
import { dondeEsta, generarVocesDelChat } from './chateditor'
import { creacionAlEditor } from './creacionaleditor'
import { ajustes, carpetaMuestras, creaciones, enviarProgreso, inicioCreacion, proyectos, ultimoProgreso } from './estado'
import { exportarProyecto } from './exportacion'
import { animarImagen, borrarObjeto, cambiarCielo, congelarCuadro, estabilizarClip, quitarFondo, recortarObjeto, recortarPersona, pegarSuperficie, seguirZona } from './herramientasclip'
import { ingerir } from './ingesta'
import { seguirCreacion } from './pausasagente'
import { animarPieza, dibujarGraficoEn, estiloParaAgente, subtitulosListos } from './piezasgraficos'
import { transcribirProyecto } from './proyectoseditor'
import { crearAnimacionLibre, guiaAnimacionLibre } from './tallermcp'
import { usoAhora } from './usoagentes'

/** Lo que atiende a los agentes de fuera: Obsicut por MCP y el servidor de los gráficos (y del armado) del kit. */

export let mcp!: ReturnType<typeof iniciarMcpRecorte>
/** Las mismas herramientas para la ventana de Obsicut (sin el código de confirmación: el usuario aprieta el botón). */
let herramientasInternas: HerramientaMcp[] = []

// ===== Obsicut por MCP: que un agente de fuera vea y edite los proyectos =====
/** Trae la ventana al frente y le pide a la interfaz que abra algo (un proyecto o una creación). */
const alFrente = (canal: string, id: string) => {
  const w = BrowserWindow.getAllWindows()[0]
  if (!w) return
  if (w.isMinimized()) w.restore()
  w.show()
  w.focus()
  w.webContents.send(canal, id)
}
/**
 * Un turno del agente de una creación pedido por MCP: empieza ya y sigue solo (el agente de fuera
 * pregunta cómo va con ver_creacion). La interfaz lo ve trabajando por sus avisos de progreso.
 */
const enSegundoPlano = (id: string, texto: string | undefined, turno: (c: Creacion, senal: AbortSignal) => Promise<void>) => {
  if (creandoAhora.has(id)) throw new Error('El agente ya está trabajando en este video: espera a que acabe (mira ver_creacion) o páralo.')
  if (!creaciones.get(id)) throw new Error('Esa creación ya no existe.')
  ultimoProgreso.delete(id)
  void conCreacion(id, async (c, senal) => {
    if (texto) c.mensajes.push(mensaje('usuario', texto.slice(0, 2000)))
    enviarProgreso({ id: c.id, fase: 'creacion', pct: 0.02, texto: 'Empezando' })
    await turno(c, senal)
    enviarProgreso({ id: c.id, fase: 'creacion', pct: 1, texto: 'Listo' })
    return creaciones.guardar(c)
  }).catch(() => {})
}

/** La marca del proyecto del editor donde entrará la creación de esta carpeta de trabajo (si ya entró en uno). */
function marcaDelProyectoDe(trabajo: string): { primary: string; secondary: string; logo?: string } | null {
  const carpeta = dirname(resolve(trabajo))
  const id = basename(carpeta)
  try {
    if (resolve(creaciones.carpeta(id)) !== carpeta) return null
  } catch {
    return null
  }
  const destino = creaciones.get(id)?.proyectoEditor
  const brand = destino ? proyectos.abrir(destino)?.brand : undefined
  return brand ? { primary: brand.primary, secondary: brand.secondary, ...(brand.logo ? { logo: brand.logo } : {}) } : null
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarServidores(): void {
  // El kit del agente pide aquí el dibujo de sus gráficos editables (no tiene Chromium); solo dentro de las creaciones.
  void servirGraficos(
    join(app.getPath('userData'), 'creaciones'),
    (g, o) => dibujarGrafico(o.base, g, { imagenes: {}, escala: o.escala, base: o.base, salida: o.salida }),
    // El video del agente lo arma el editor (`kit.py armar`): lo mismo que el usuario abre y exporta.
    // Con la marca que llevará el proyecto al abrirlo: la del proyecto donde entra la versión, si ya lo tiene; si no, la
    // de Ajustes de marca (o la de siempre). Así sus colores «marca» se ven igual en el video del agente que en el editor.
    async (pedido, onProgreso) => {
      const delProyecto = marcaDelProyectoDe(pedido.trabajo)
      if (delProyecto) return armarConEditor(pedido, onProgreso, undefined, delProyecto)
      const guardada = (await ajustes.preferencias().catch(() => null))?.marca
      return armarConEditor(pedido, onProgreso, undefined, guardada ? { primary: guardada.primary, secondary: guardada.secondary, ...(guardada.logo && existsSync(guardada.logo) ? { logo: guardada.logo } : {}) } : MARCA_POR_DEFECTO)
    },
    // La letra de una referencia (`kit.py letra`): de «Mis letras» o de Google Fonts, para que el texto siga siendo texto.
    (pedido) => letraParaKit(pedido),
    // La biblioteca de estilos de gráfico (`kit.py estilos`): la misma de «Mis estilos» del editor.
    estilosParaKit,
    // Blender (`kit.py blender`), si el usuario lo permitió.
    { listo: async () => (await ajustes.preferencias()).blender === true && Boolean(buscarBlender()), pedir: blenderParaKit },
    // Crear en 3D con Three.js (`kit.py crear3d`): siempre.
    crear3dParaKit
  ).catch(() => {})
  const contexto: ContextoMcp = {
    proyectos,
    uso: () => usoAhora(),
    blenderPermitido: async () => (await ajustes.preferencias()).blender === true,
    listarCreaciones: () => creaciones.listar(),
    ingerir: (ruta) => ingerir(ruta),
    agregarRutas,
    transcribir: (id) => transcribirProyecto(id),
    exportar: (id, timeline, opciones, avisar) => exportarProyecto(id, timeline, opciones, avisar),
    copiarSonido: copiarSonidoIncluido,
    donde: (id) => dondeEsta(id),
    avisarCambio: (proyecto, quien, conTimeline) => {
      const { transcript: _t, ...ligero } = proyecto
      for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien, conTimeline: Boolean(conTimeline) })
    },
    abrirEnApp: (id) => alFrente('proyecto:abrir', id),
    quitarFondo: (id, medio) => quitarFondo(id, medio),
    clip: {
      congelar: (id, fuente, segundo) => congelarCuadro(id, fuente, segundo),
      estabilizar: (id, fuente, desde, hasta) => estabilizarClip(id, fuente, desde, hasta),
      seguirZona: (id, fuente, pedido) => seguirZona(id, fuente, pedido),
      pegarSuperficie: (id, fuente, pedido) => pegarSuperficie(id, fuente, pedido),
      cargarLut: (id, ruta) => copiarLut(id, ruta)
    },
    piezas: { listar: listarPiezas, animar: animarPieza },
    taller: { guia: guiaAnimacionLibre, crear: crearAnimacionLibre },
    dibujarGrafico: (id, g, letras) => dibujarGraficoEn(id, g, letras),
    estiloGrafico: (id, letras) => estiloParaAgente(id, letras),
    subtitulos: (id, tl, avisar) => subtitulosListos(id, tl, avisar),
    palabrasDeVoces: (id, archivos) => palabrasDeVoces(id, archivos),
    persona: async (id, tl, clip) => {
      const r = await recortarPersona(id, tl, clip)
      return { medio: r.medio, duracion: r.duracion }
    },
    recortarObjeto: async (id, tl, clip, zona) => {
      const r = await recortarObjeto(id, tl, clip, zona)
      return { medio: r.medio, duracion: r.duracion }
    },
    cambiarCielo: async (id, tl, clip, cielo) => {
      const r = await cambiarCielo(id, tl, clip, cielo)
      return { medio: r.medio, duracion: r.duracion }
    },
    borrarObjeto: async (id, tl, clip, zona, hasta) => {
      const r = await borrarObjeto(id, tl, clip, zona, hasta)
      return { medio: r.medio, duracion: r.duracion }
    },
    animarImagen: (id, medio, tipo) => animarImagen(id, medio, tipo),
    // ===== Crear por MCP (6.3) =====
    creaciones: {
      nueva: (p) => creaciones.nueva(p),
      get: (id) => creaciones.get(id),
      carpeta: (id) => creaciones.carpeta(id),
      guardar: (c) => {
        creaciones.guardar(c)
      }
    },
    trabajando: (id) => (creandoAhora.has(id) ? { desde: inicioCreacion.get(id) ?? Date.now(), ...ultimoProgreso.get(id) } : null),
    charlar: (id, texto) => enSegundoPlano(id, texto, (c, senal) => charlaConAgente(c, senal)),
    hacer: (id, texto) => enSegundoPlano(id, texto, (c, senal) => hacerConAgente(c, senal, texto)),
    seguir: (id) => {
      if (creandoAhora.has(id)) throw new Error('El agente ya está trabajando en este video.')
      void seguirCreacion(id).catch(() => {})
    },
    parar: (id) => pararTrabajo(`creacion:${id}`),
    alEditor: (id) => creacionAlEditor(id),
    abrirCreacionEnApp: (id) => alFrente('creacion:abrir-externa', id),
    voz: {
      conectada: async () => Boolean((await ajustes.claveVoz()) || estadoVozGoogle().correo),
      porDefecto: async () => (await ajustes.estadoVoz()).vozGemini ?? 'Kore',
      generar: (texto, voz, salida) => generarFraseVoz(texto, voz, salida),
      carpetaMuestras,
      duracion: (ruta) => duracionMedio(ruta),
      delChat: (id, tl, ops) => generarVocesDelChat(id, tl, ops)
    },
    flow: {
      conectado: () => estadoFlow().cuentas.length > 0,
      derechos: () => estadoFlow().derechos === true,
      generar: (pedido, carpeta) => pedirMedio(pedido, carpeta),
      muse: () => hayMuse(),
      pendientes: (carpeta) => pendientesFlow(carpeta),
      recuperar: (id) => recuperarFlow(id)
    }
  }
  mcp = iniciarMcpRecorte(contexto)
  herramientasInternas = herramientasRecorte(contexto, { interna: true })
  registrarEfectos(() => herramientasInternas)
  ipcMain.handle('mcp:estado', () => mcp.estado())
  ipcMain.handle('mcp:conectar-claude', () => mcp.conectarClaude())
  ipcMain.handle('mcp:nueva-contrasena', () => mcp.nuevaContrasena())
}
