import { app, BrowserWindow, protocol } from 'electron'
import { usarArchivoMcp } from './adaptadoresagente'
import { registrarCatalogo } from './estiloscatalogo'
import { join } from 'node:path'
import { carpetaDeDatos } from './migracion'
import { prepararAgentes } from './agentes'
import { iniciarRecetas } from './recetasred'
import { activarHerramientas } from './herramientas'
import { cerrarEdgesOciosos } from './edgeperfil'
import { cerrarNavegador3d } from './navegador3d'
import { cerrarAntigravity } from './antigravity'
import { usarListaDeModelos } from './modelos'
// Los niveles (rápido, equilibrado, máximo) salen de la lista que se lee de cada agente: no hay nombres que envejezcan.
usarListaDeModelos(catalogoRecordado)
import { catalogoRecordado } from './catalogo'
import { registrarMedia } from './media'
import { iniciarUso } from './uso'
import { prepararActualizaciones } from './actualizar'
import { registrarAgenteCreacion } from './principal/agentecreacion'
import { registrarAgentesConectados } from './principal/agentesconectados'
import { migrarVideos, registrarAjustesApp } from './principal/ajustesapp'
import { registrarBibliotecaProyecto } from './principal/bibliotecaproyecto'
import { registrarCatalogos } from './principal/catalogos'
import { registrarChatCreacion } from './principal/chatcreacion'
import { registrarChatEditor } from './principal/chateditor'
import { registrarCreacionAlEditor } from './principal/creacionaleditor'
import { carpetaMuestras, creaciones, iniciarEstado, proyectos } from './principal/estado'
import { registrarExportacion } from './principal/exportacion'
import { registrarModelos3d } from './principal/modelos3dapp'
import { registrarMotor } from './principal/motor'
import { anotarFallo } from './fallos'
import { noAbrio, programaListo, registrarFallos, vigilarPrograma } from './principal/fallosapp'
import { registrarHerramientasClip } from './principal/herramientasclip'
import { registrarIngesta } from './principal/ingesta'
import { registrarPausasAgente } from './principal/pausasagente'
import { registrarPiezasGraficos } from './principal/piezasgraficos'
import { registrarProyectosEditor } from './principal/proyectoseditor'
import { registrarServidores } from './principal/servidores'
import { registrarUsoAgentes } from './principal/usoagentes'
import { crearVentana } from './principal/ventana'
import { registrarVersiones } from './principal/versiones'
import { registrarVozEditor } from './principal/vozeditor'

// El esquema tiene que declararse antes de que Electron esté listo.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'recorte-media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  }
])

// El nombre de la app es Obsicut (antes Recorte). La carpeta de datos (proyectos, ajustes, sesiones) se renombra sola y deja
// un enlace con el nombre viejo, así que quien actualiza no pierde nada (ver migracion.ts).
app.setName('Obsicut')
// Una copia abierta con su propia carpeta de datos (--user-data-dir: pruebas) no toca las carpetas reales.
if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', carpetaDeDatos(app.getPath('appData')))
// Desde aquí, un error interno se anota y no cierra Obsicut (ver principal/fallosapp.ts).
vigilarPrograma()

app.whenReady().then(() => {
  // Lo que Obsicut bajó (FFmpeg, Python, Node.js) va primero en el PATH de todo lo que lanza.
  activarHerramientas()
  // Primero las recetas guardadas (firmadas): todo lo que lanza un agente las usa.
  iniciarRecetas()
  prepararAgentes()
  prepararActualizaciones()
  iniciarEstado()
  iniciarUso(join(app.getPath('userData'), 'uso.json'))
  // Los MCP de Claude Code que se vieron al arrancarlo (los de sus plugins), para permitirlos en el modo agente.
  usarArchivoMcp(join(app.getPath('userData'), 'mcp-claude.json'))
  // Los estilos de la sección «Estilos», como tipos de video (para que el agente siga el de la tarjeta elegida).
  registrarMotor()
  registrarCatalogo()
  registrarMedia(proyectos, creaciones, carpetaMuestras)

  // Lo demás, por partes (ver principal/): cada una registra sus canales de la interfaz y arranca lo suyo.
  registrarFallos()
  registrarIngesta()
  registrarAgentesConectados()
  registrarUsoAgentes()
  registrarAgenteCreacion()
  registrarPausasAgente()
  registrarChatCreacion()
  registrarVersiones()
  registrarCreacionAlEditor()
  registrarVozEditor()
  registrarProyectosEditor()
  registrarBibliotecaProyecto()
  registrarHerramientasClip()
  registrarPiezasGraficos()
  registrarModelos3d()
  void migrarVideos()
  registrarAjustesApp()
  registrarExportacion()
  registrarChatEditor()
  registrarCatalogos()
  registrarServidores()

  crearVentana()
  programaListo()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) crearVentana()
  })
}).catch((error: unknown) => {
  anotarFallo('programa', error)
  void noAbrio(error)
})

// Al salir, cierra el Edge sin ventana que Flow y la voz dejan abierto un rato entre pedidos.
let cerrandoEdges = false
app.on('before-quit', (e) => {
  if (cerrandoEdges) return
  cerrandoEdges = true
  e.preventDefault()
  cerrarAntigravity()
  void Promise.race([Promise.all([cerrarEdgesOciosos(), cerrarNavegador3d()]), new Promise((r) => setTimeout(r, 9000))]).finally(() => app.quit())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
