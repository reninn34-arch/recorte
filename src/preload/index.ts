import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { EstadoActualizacion, EstadoRecetas, Progreso, RecorteApi } from '../shared/api'
import type { Project } from '../shared/types'
import type { ModeloAgente } from '../shared/creacion'

const api: RecorteApi = {
  openVideo: () => ipcRenderer.invoke('dialog:open-video'),
  crearProyecto: (ruta) => ipcRenderer.invoke('proyecto:crear', ruta),
  listarProyectos: () => ipcRenderer.invoke('proyecto:listar'),
  abrirProyecto: (id) => ipcRenderer.invoke('proyecto:abrir', id),
  guardarProyecto: (proyecto: Project) => ipcRenderer.invoke('proyecto:guardar', proyecto),
  guardarAlCerrar: (proyecto, origen) => ipcRenderer.sendSync('proyecto:guardar-ahora', proyecto, origen),
  decidirEntrega: (proyecto, decision) => ipcRenderer.invoke('proyecto:decidir-entrega', proyecto, decision),
  borrarProyecto: (id) => ipcRenderer.invoke('proyecto:borrar', id),
  borrarCreacion: (id) => ipcRenderer.invoke('creacion:borrar', id),
  agregarMedios: (id) => ipcRenderer.invoke('proyecto:agregar-medios', id),
  quitarFondo: (id, medio) => ipcRenderer.invoke('proyecto:quitar-fondo', id, medio),
  ondaDe: (id, fuente) => ipcRenderer.invoke('proyecto:onda', id, fuente),
  rutaDeArchivo: (archivo) => {
    try {
      return webUtils.getPathForFile(archivo) || null
    } catch {
      return null
    }
  },
  importarRutas: (id, rutas) => ipcRenderer.invoke('proyecto:importar-rutas', id, rutas),
  congelarCuadro: (id, fuente, segundo) => ipcRenderer.invoke('proyecto:congelar', id, fuente, segundo),
  exportarCuadro: (id, timeline, segundo) => ipcRenderer.invoke('proyecto:exportar-cuadro', id, timeline, segundo),
  carasEnTramo: (id, timeline, desde, hasta) => ipcRenderer.invoke('proyecto:caras-en-tramo', id, timeline, desde, hasta),
  seguirZona: (id, fuente, pedido) => ipcRenderer.invoke('proyecto:seguir-zona', id, fuente, pedido),
  pegarSuperficie: (id, fuente, pedido) => ipcRenderer.invoke('proyecto:pegar-superficie', id, fuente, pedido),
  anidar: (id, clips) => ipcRenderer.invoke('proyecto:anidar', id, clips),
  sincronizar: (id, fuentes) => ipcRenderer.invoke('proyecto:sincronizar', id, fuentes),
  extraerAudio: (id, fuente, desde, hasta, velocidad) => ipcRenderer.invoke('proyecto:extraer-audio', id, fuente, desde, hasta, velocidad),
  estabilizar: (id, fuente, desde, hasta) => ipcRenderer.invoke('proyecto:estabilizar', id, fuente, desde, hasta),
  animarImagen: (id, medio, tipo) => ipcRenderer.invoke('proyecto:animar-imagen', id, medio, tipo),
  quitarMedio: (id, medio, revision) => ipcRenderer.invoke('proyecto:quitar-medio', id, medio, revision),
  transcribir: (id) => ipcRenderer.invoke('proyecto:transcribir', id),
  cargarAjustes: () => ipcRenderer.invoke('ajustes:cargar'),
  guardarAjustes: (ajustes, clave) => ipcRenderer.invoke('ajustes:guardar', ajustes, clave),
  agentesEstado: () => ipcRenderer.invoke('agentes:estado'),
  agentesCalentar: (eleccion) => ipcRenderer.invoke('agentes:calentar', eleccion),
  agentesModelos: (id, forzar) => ipcRenderer.invoke('agentes:modelos', id, forzar),
  onModelosCambiaron: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, id: string, modelos: ModeloAgente[]) => cb(id, modelos)
    ipcRenderer.on('agentes:modelos-cambiaron', listener)
    return () => ipcRenderer.removeListener('agentes:modelos-cambiaron', listener)
  },
  onRecetasCambiaron: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, estado: EstadoRecetas) => cb(estado)
    ipcRenderer.on('recetas:cambiaron', listener)
    return () => ipcRenderer.removeListener('recetas:cambiaron', listener)
  },
  agentesConectar: (id) => ipcRenderer.invoke('agentes:conectar', id),
  agentesDesconectar: (id) => ipcRenderer.invoke('agentes:desconectar', id),
  agentesDesactivar: () => ipcRenderer.invoke('agentes:desactivar'),
  agentesVersiones: () => ipcRenderer.invoke('agentes:versiones'),
  recetasEstado: () => ipcRenderer.invoke('recetas:estado'),
  recetasBuscar: () => ipcRenderer.invoke('recetas:buscar'),
  agentesPago: (id, cambio) => ipcRenderer.invoke('agentes:pago', id, cambio),
  sistemaEstado: () => ipcRenderer.invoke('sistema:estado'),
  sistemaMedirRender: () => ipcRenderer.invoke('sistema:medir-render'),
  sistemaInstalar: (id) => ipcRenderer.invoke('sistema:instalar', id),
  sistemaAbrirDatos: () => ipcRenderer.invoke('sistema:abrir-datos'),
  carpetaEstado: () => ipcRenderer.invoke('carpeta:estado'),
  carpetaElegir: () => ipcRenderer.invoke('carpeta:elegir'),
  carpetaUsarPropuesta: () => ipcRenderer.invoke('carpeta:propuesta'),
  carpetaAbrir: (ruta) => ipcRenderer.invoke('carpeta:abrir', ruta),
  flowEstado: () => ipcRenderer.invoke('flow:estado'),
  flowAjustes: (cambio) => ipcRenderer.invoke('flow:ajustes', cambio),
  flowAgregarCuenta: () => ipcRenderer.invoke('flow:agregar'),
  flowQuitarCuenta: (correo) => ipcRenderer.invoke('flow:quitar', correo),
  flowAbrir: (correo) => ipcRenderer.invoke('flow:abrir', correo),
  flowLeerSaldos: () => ipcRenderer.invoke('flow:saldos'),
  efectosListar: () => ipcRenderer.invoke('efectos:listar'),
  efectosGuardar: (efecto) => ipcRenderer.invoke('efectos:guardar', efecto),
  efectosBorrar: (id) => ipcRenderer.invoke('efectos:borrar', id),
  efectosAplicar: (proyecto, clip, efecto, tramo) => ipcRenderer.invoke('efectos:aplicar', proyecto, clip, efecto, tramo),
  efectosEditarImagen: (proyecto, medio, ajustes) => ipcRenderer.invoke('efectos:editar-imagen', proyecto, medio, ajustes),
  efectosImagenLocal: (proyecto, medio, accion, caja) => ipcRenderer.invoke('efectos:imagen-local', proyecto, medio, accion, caja),
  efectosQuitarFondo: (proyecto, medio) => ipcRenderer.invoke('efectos:quitar-fondo', proyecto, medio),
  efectosSepararCapas: (proyecto, medio, ajustes) => ipcRenderer.invoke('efectos:separar-capas', proyecto, medio, ajustes),
  efectosTomas: (proyecto, medio, ajustes) => ipcRenderer.invoke('efectos:tomas', proyecto, medio, ajustes),
  efectosCamara: (proyecto, medio, ajustes) => ipcRenderer.invoke('efectos:camara', proyecto, medio, ajustes),
  efectosGenerarVistas: () => ipcRenderer.invoke('efectos:generar-vistas'),
  flowGenerar: (destino, pedido) => ipcRenderer.invoke('flow:generar', destino, pedido),
  marcaElegirLogo: () => ipcRenderer.invoke('marca:elegir-logo'),
  preferenciasCargar: () => ipcRenderer.invoke('preferencias:cargar'),
  preferenciasGuardar: (cambio) => ipcRenderer.invoke('preferencias:guardar', cambio),
  prepararExportacion: (id, timeline, opciones) => ipcRenderer.invoke('proyecto:preparar-exportacion', id, timeline, opciones),
  exportarTimeline: (id, timeline, opciones) => ipcRenderer.invoke('proyecto:exportar-timeline', id, timeline, opciones),
  exportarElegirCarpeta: (inicial) => ipcRenderer.invoke('proyecto:exportar-elegir-carpeta', inicial),
  abrirExportacion: (id) => ipcRenderer.invoke('proyecto:abrir-exportacion', id),
  exportarEditable: (id, timeline, opciones) => ipcRenderer.invoke('proyecto:exportar-editable', id, timeline, opciones),
  abrirCarpetaEditable: (id) => ipcRenderer.invoke('proyecto:abrir-carpeta-editable', id),
  vozFrase: (id, pedido) => ipcRenderer.invoke('proyecto:voz-frase', id, pedido),
  vozGrabada: (id, datos, texto) => ipcRenderer.invoke('proyecto:voz-grabada', id, datos, texto),
  vozMuestra: (voz) => ipcRenderer.invoke('voz:muestra', voz),
  musicaIncluida: () => ipcRenderer.invoke('musica:incluida'),
  importarMusica: (id, pista) => ipcRenderer.invoke('proyecto:importar-musica', id, pista),
  importarLut: (id) => ipcRenderer.invoke('proyecto:importar-lut', id),
  gastoHabitual: (agente) => ipcRenderer.invoke('creaciones:gasto-habitual', agente),
  espacioMedir: () => ipcRenderer.invoke('espacio:medir'),
  espacioLiberar: (que) => ipcRenderer.invoke('espacio:liberar', que),
  usoEstado: () => ipcRenderer.invoke('uso:estado'),
  usoActualizar: (id: string) => ipcRenderer.invoke('uso:actualizar', id),
  mcpEstado: () => ipcRenderer.invoke('mcp:estado'),
  mcpConectarClaude: () => ipcRenderer.invoke('mcp:conectar-claude'),
  mcpNuevaContrasena: () => ipcRenderer.invoke('mcp:nueva-contrasena'),
  onProyectoExterno: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, e: { proyecto: Project; quien: string; conTimeline: boolean }) => cb(e)
    ipcRenderer.on('proyecto:externo', listener)
    return () => ipcRenderer.removeListener('proyecto:externo', listener)
  },
  onChatPaso: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, e: { id: string; texto: string }) => cb(e)
    ipcRenderer.on('agente:chat-paso', listener)
    return () => ipcRenderer.removeListener('agente:chat-paso', listener)
  },
  onAbrirProyecto: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, id: string) => cb(id)
    ipcRenderer.on('proyecto:abrir', listener)
    return () => ipcRenderer.removeListener('proyecto:abrir', listener)
  },
  onAbrirCreacion: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, id: string) => cb(id)
    ipcRenderer.on('creacion:abrir-externa', listener)
    return () => ipcRenderer.removeListener('creacion:abrir-externa', listener)
  },
  ponerSonido: (id, incluido) => ipcRenderer.invoke('proyecto:poner-sonido', id, incluido),
  sonidosPropios: () => ipcRenderer.invoke('sonidos:propios'),
  sonidosPaqueteCategorias: () => ipcRenderer.invoke('sonidos:paquete-categorias'),
  sonidosPaqueteBuscar: (texto: string, categoria: string) => ipcRenderer.invoke('sonidos:paquete-buscar', texto, categoria),
  elegirAdjuntos: () => ipcRenderer.invoke('dialog:open-adjuntos'),
  elegirCarpeta: () => ipcRenderer.invoke('dialog:open-carpeta'),
  creacionesListar: () => ipcRenderer.invoke('creacion:listar'),
  creacionAbrir: (id) => ipcRenderer.invoke('creacion:abrir', id),
  creacionEnCurso: () => ipcRenderer.invoke('creacion:en-curso'),
  creacionNueva: (peticion) => ipcRenderer.invoke('creacion:nueva', peticion),
  agentePlan: (id, pedido) => ipcRenderer.invoke('agente:plan', id, pedido),
  agenteHacer: (id, pedido) => ipcRenderer.invoke('agente:hacer', id, pedido),
  agenteSeguir: (id) => ipcRenderer.invoke('agente:seguir', id),
  creacionAjustar: (id, cambios) => ipcRenderer.invoke('creacion:ajustar', id, cambios),
  creacionAdjuntar: (id, rutas, sinMensaje) => ipcRenderer.invoke('creacion:adjuntar', id, rutas, sinMensaje),
  creacionAnotar: (id, mensajes) => ipcRenderer.invoke('creacion:anotar', id, mensajes),
  creacionAprobar: (id, n) => ipcRenderer.invoke('creacion:aprobar', id, n),
  creacionVolver: (id, n) => ipcRenderer.invoke('creacion:volver', id, n),
  creacionOtroAsi: (id, peticion, n) => ipcRenderer.invoke('creacion:otro-asi', id, peticion, n),
  estilosPropios: () => ipcRenderer.invoke('estilos-propios:listar'),
  guardarEstiloPropio: (id, nombre, n) => ipcRenderer.invoke('estilos-propios:guardar', id, nombre, n),
  borrarEstiloPropio: (id) => ipcRenderer.invoke('estilos-propios:borrar', id),
  creacionAlEditor: (id) => ipcRenderer.invoke('creacion:editor', id),
  vozEstado: () => ipcRenderer.invoke('voz:estado'),
  vozGuardar: (cambio) => ipcRenderer.invoke('voz:guardar', cambio),
  vozGoogleConectar: () => ipcRenderer.invoke('voz:google-conectar'),
  vozGoogleDesconectar: () => ipcRenderer.invoke('voz:google-desconectar'),
  chatAgente: (id, timeline, historial, peticion, referencia, ajustes) =>
    ipcRenderer.invoke('agente:chat', id, timeline, historial, peticion, referencia, ajustes),
  agregarRutasProyecto: (id, rutas) => ipcRenderer.invoke('proyecto:agregar-rutas', id, rutas),
  editorDonde: (id, texto) => ipcRenderer.invoke('editor:donde', id, texto),
  pararAgente: (id) => ipcRenderer.invoke('agente:parar', id),
  habilidades: () => ipcRenderer.invoke('habilidades:ver'),
  habilidadAnadir: (carpeta) => ipcRenderer.invoke('habilidades:anadir', carpeta),
  habilidadOlvidarLeccion: (id, leccion) => ipcRenderer.invoke('habilidades:olvidar-leccion', id, leccion),
  habilidadesAbrirCarpeta: () => ipcRenderer.invoke('habilidades:abrir-carpeta'),
  estilosCatalogo: () => ipcRenderer.invoke('estilos:catalogo'),
  estiloAnadir: (id) => ipcRenderer.invoke('estilos:anadir', id),
  estiloQuitar: (id) => ipcRenderer.invoke('estilos:quitar', id),
  estiloCrear: (datos) => ipcRenderer.invoke('estilos:crear', datos),
  estiloBorrar: (id) => ipcRenderer.invoke('estilos:borrar', id),
  gustos: () => ipcRenderer.invoke('gustos:ver'),
  gustoAgregar: (texto) => ipcRenderer.invoke('gustos:agregar', texto),
  gustoQuitar: (id) => ipcRenderer.invoke('gustos:quitar', id),
  gustosActivar: (activo) => ipcRenderer.invoke('gustos:activar', activo),
  gustosOlvidar: () => ipcRenderer.invoke('gustos:olvidar'),
  gustoSenal: (tipo, detalle) => ipcRenderer.invoke('gustos:senal', tipo, detalle),
  bibliotecaVisual: pedido => ipcRenderer.invoke('biblioteca:visual', pedido),
  estilosTexto: () => ipcRenderer.invoke('estilos-texto:ver'),
  estiloTextoGuardar: (nombre, pinta, movimiento, proyecto) => ipcRenderer.invoke('estilos-texto:guardar', nombre, pinta, movimiento, proyecto),
  letrasBiblioteca: () => ipcRenderer.invoke('letras-biblioteca:ver'),
  importarLetras: () => ipcRenderer.invoke('letras-biblioteca:importar'),
  letraBibliotecaEnProyecto: (proyecto, letra) => ipcRenderer.invoke('letras-biblioteca:al-proyecto', proyecto, letra),
  estiloTextoBorrar: (id) => ipcRenderer.invoke('estilos-texto:borrar', id),
  creacionParar: (id) => ipcRenderer.invoke('creacion:parar', id),
  museEstado: () => ipcRenderer.invoke('muse:estado'),
  chatgptEstado: () => ipcRenderer.invoke('chatgpt:estado'),
  falloAnotar: (f) => ipcRenderer.send('fallos:anotar', f),
  falloAlVolver: () => ipcRenderer.invoke('fallos:alVolver'),
  onFalloAviso: (cb) => {
    const oir = (_e: unknown, texto: string): void => cb(texto)
    ipcRenderer.on('fallos:aviso', oir)
    return () => ipcRenderer.removeListener('fallos:aviso', oir)
  },
  fallosInforme: (nota) => ipcRenderer.invoke('fallos:informe', nota),
  fallosCopiar: (nota) => ipcRenderer.invoke('fallos:copiar', nota),
  fallosCorreo: (nota) => ipcRenderer.invoke('fallos:correo', nota),
  fallosGuardar: (nota) => ipcRenderer.invoke('fallos:guardar', nota),
  fallosBorrar: () => ipcRenderer.invoke('fallos:borrar'),
  actualizacionEstado: () => ipcRenderer.invoke('actualizacion:estado'),
  actualizacionBuscar: () => ipcRenderer.invoke('actualizacion:buscar'),
  actualizacionInstalar: () => ipcRenderer.invoke('actualizacion:instalar'),
  revisarAudio: (id, timeline) => ipcRenderer.invoke('audio:revisar', id, timeline),
  modelos3dEstado: () => ipcRenderer.invoke('modelos3d:estado'),
  modelos3dTraer: (pedido) => ipcRenderer.invoke('modelos3d:traer', pedido),
  modelos3dBorrar: (id) => ipcRenderer.invoke('modelos3d:borrar', id),
  listarPiezas: () => ipcRenderer.invoke('piezas:lista'),
  crearPieza: (id, peticion, referencias, base) => ipcRenderer.invoke('piezas:crear', id, peticion, referencias, base),
  pararPieza: () => ipcRenderer.invoke('piezas:parar'),
  borrarPieza: (pieza) => ipcRenderer.invoke('piezas:borrar', pieza),
  onPiezasProgreso: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, e: { texto: string }) => cb(e.texto)
    ipcRenderer.on('piezas:progreso', listener)
    return () => ipcRenderer.removeListener('piezas:progreso', listener)
  },
  animarPieza: (id, pieza, valores, duracion) => ipcRenderer.invoke('piezas:animar', id, pieza, valores, duracion),
  dibujarGrafico: (id, grafico, letras) => ipcRenderer.invoke('grafico:dibujar', id, grafico, letras),
  estilosGrafico: () => ipcRenderer.invoke('estilos-grafico:ver'),
  estiloGraficoGuardar: (id, grafico, datos) => ipcRenderer.invoke('estilos-grafico:guardar', id, grafico, datos),
  estiloGraficoRenombrar: (estilo, nombre, para) => ipcRenderer.invoke('estilos-grafico:renombrar', estilo, nombre, para),
  estiloGraficoBorrar: (estilo) => ipcRenderer.invoke('estilos-grafico:borrar', estilo),
  estiloGraficoPoner: (id, estilo, textos, letras) => ipcRenderer.invoke('estilos-grafico:poner', id, estilo, textos, letras),
  recortarPersona: (id, timeline, clip) => ipcRenderer.invoke('persona:recortar', id, timeline, clip),
  recortarObjeto: (id, timeline, clip) => ipcRenderer.invoke('objeto:recortar', id, timeline, clip),
  cambiarCielo: (id, timeline, clip, cielo) => ipcRenderer.invoke('cielo:cambiar', id, timeline, clip, cielo),
  borrarObjeto: (id, timeline, clip) => ipcRenderer.invoke('objeto:borrar', id, timeline, clip),
  animarSubtitulos: (id, timeline) => ipcRenderer.invoke('subtitulos:animar', id, timeline),
  palabrasDeVoces: (id, archivos) => ipcRenderer.invoke('voz:palabras', id, archivos),
  arreglarVoz: (id, archivo, accion, ventanas) => ipcRenderer.invoke('audio:arreglar-voz', id, archivo, accion, ventanas),
  interfazEstado: () => ipcRenderer.invoke('interfaz:estado'),
  interfazEscala: (valor) => ipcRenderer.invoke('interfaz:escala', valor),
  onInterfaz: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, e: { automatica: boolean; escala: number }) => cb(e)
    ipcRenderer.on('interfaz:escala', listener)
    return () => ipcRenderer.removeListener('interfaz:escala', listener)
  },
  vistaExistentes: (id, claves) => ipcRenderer.invoke('vista:existentes', id, claves),
  vistaPreparar: (id, timeline, desde, cerca) => ipcRenderer.invoke('vista:preparar', id, timeline, desde, cerca),
  vistaPausar: (id) => ipcRenderer.invoke('vista:pausar', id),
  vistaCuadro: (id, timeline, t) => ipcRenderer.invoke('vista:cuadro', id, timeline, t),
  vistaSalida: (id, timeline, indice) => ipcRenderer.invoke('vista:salida', id, timeline, indice),
  portadaCuadro: (id, timeline, segundo) => ipcRenderer.invoke('portada:cuadro', id, timeline, segundo),
  portadaGuardar: (id, datos) => ipcRenderer.invoke('portada:guardar', id, datos),
  portadaImportar: (id) => ipcRenderer.invoke('portada:importar', id),
  portadaTira: (id, timeline, cuantos) => ipcRenderer.invoke('portada:tira', id, timeline, cuantos),
  onVistaLista: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, e: { id: string; clave: string }) => cb(e)
    ipcRenderer.on('vista:lista', listener)
    return () => ipcRenderer.removeListener('vista:lista', listener)
  },
  onActualizacion: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, e: EstadoActualizacion) => cb(e)
    ipcRenderer.on('actualizacion', listener)
    return () => ipcRenderer.removeListener('actualizacion', listener)
  },
  onSesionCaida: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, id: Parameters<Parameters<RecorteApi['onSesionCaida']>[0]>[0]) => cb(id)
    ipcRenderer.on('agentes:sesion-caida', listener)
    return () => ipcRenderer.removeListener('agentes:sesion-caida', listener)
  },
  onHerramienta: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, p: { id: string; pct: number; texto: string }) => cb(p)
    ipcRenderer.on('herramienta', listener)
    return () => ipcRenderer.removeListener('herramienta', listener)
  },
  onProgreso: (cb) => {
    const listener = (_evento: Electron.IpcRendererEvent, progreso: Progreso) => cb(progreso)
    ipcRenderer.on('progreso', listener)
    return () => ipcRenderer.removeListener('progreso', listener)
  },
  platform: process.platform
}

contextBridge.exposeInMainWorld('recorte', api)
