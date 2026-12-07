import { dialog, ipcMain, shell } from 'electron'
import { mkdirSync } from 'node:fs'
import { anadirEstilo, borrarEstilo, catalogoEstilos, crearEstilo, quitarEstilo } from '../estiloscatalogo'
import { agregarABiblioteca, letraDeBibliotecaParaProyecto, listarBiblioteca } from '../bibliotecaletras'
import { borrarEstiloTexto, guardarEstiloTexto, leerEstilosTexto } from '../estilostexto'
import { activarGustos, agregarGustos, cargarGustos, olvidarGustos, quitarGusto, senalGusto } from '../gustos'
import { proyectos } from './estado'
import { anadirHabilidad, carpetaHabilidadesUsuario, habilidadesConLecciones, leerLecciones, olvidarLeccion } from '../habilidades'

/** Las habilidades del agente, los estilos, los estilos de texto y los gustos. */

// Las habilidades del agente (ver habilidades.ts): verlas, añadir las suyas y olvidar una lección.
const vistaHabilidades = () =>
  habilidadesConLecciones().map((h) => ({ id: h.id, nombre: h.nombre, cuando: h.cuando, origen: h.origen, aprendido: h.aprendido }))

// La sección «Estilos» (ver estiloscatalogo.ts): el catálogo, añadir o quitar uno y crear los suyos.
const vistaEstilos = () => catalogoEstilos((id) => leerLecciones(id).length)
const esId = (x: unknown): x is string => typeof x === 'string' && /^[a-z0-9][a-z0-9-]{1,48}$/.test(x)

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarCatalogos(): void {
  ipcMain.handle('habilidades:ver', () => vistaHabilidades())
  ipcMain.handle('habilidades:anadir', async (_evento, carpeta: unknown) => {
    const eleccion = await dialog.showOpenDialog(
      carpeta
        ? { title: 'Elige la carpeta de la habilidad', properties: ['openDirectory'] }
        : { title: 'Elige la habilidad (.md)', properties: ['openFile'], filters: [{ name: 'Habilidad', extensions: ['md'] }] }
    )
    const ruta = eleccion.filePaths[0]
    if (eleccion.canceled || !ruta) return null
    const r = anadirHabilidad(ruta)
    return r.id ? { ok: true, id: r.id } : { ok: false, error: r.error }
  })
  ipcMain.handle('habilidades:olvidar-leccion', (_evento, id: unknown, leccion: unknown) => {
    if (typeof id === 'string' && typeof leccion === 'string') olvidarLeccion(id, leccion)
    return vistaHabilidades()
  })
  ipcMain.handle('habilidades:abrir-carpeta', async () => {
    mkdirSync(carpetaHabilidadesUsuario(), { recursive: true })
    await shell.openPath(carpetaHabilidadesUsuario())
  })
  ipcMain.handle('estilos:catalogo', () => vistaEstilos())
  ipcMain.handle('estilos:anadir', (_evento, id: unknown) => {
    if (esId(id)) anadirEstilo(id)
    return vistaEstilos()
  })
  ipcMain.handle('estilos:quitar', (_evento, id: unknown) => {
    if (esId(id)) quitarEstilo(id)
    return vistaEstilos()
  })
  ipcMain.handle('estilos:crear', (_evento, datos: unknown) => {
    const d = (datos ?? {}) as { nombre?: unknown; descripcion?: unknown; grupo?: unknown }
    const r = crearEstilo({
      nombre: typeof d.nombre === 'string' ? d.nombre : '',
      descripcion: typeof d.descripcion === 'string' ? d.descripcion : '',
      grupo: typeof d.grupo === 'string' ? d.grupo : undefined
    })
    return { ...r, catalogo: vistaEstilos() }
  })
  ipcMain.handle('estilos:borrar', (_evento, id: unknown) => {
    if (esId(id)) borrarEstilo(id)
    return vistaEstilos()
  })

  // El criterio que Recorte aprende del usuario (ver shared/gustos.ts).
  ipcMain.handle('gustos:ver', () => cargarGustos())
  ipcMain.handle('estilos-texto:ver', () => leerEstilosTexto())
  ipcMain.handle('estilos-texto:guardar', (_evento, nombre: unknown, pinta: unknown, movimiento: unknown) => guardarEstiloTexto(typeof nombre === 'string' ? nombre : 'Mi estilo', pinta, movimiento))
  // La biblioteca de letras (Google Fonts) del usuario: verla y copiar una a un proyecto.
  ipcMain.handle('letras-biblioteca:ver', () => listarBiblioteca().map((l) => ({ id: l.id, nombre: l.nombre })))
  // «Importar mi letra»: el usuario elige sus .ttf/.otf; quedan en su biblioteca (y el agente las ve con buscar_letra).
  ipcMain.handle('letras-biblioteca:importar', async () => {
    const eleccion = await dialog.showOpenDialog({ title: 'Elige tus letras (.ttf o .otf)', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Letras', extensions: ['ttf', 'otf'] }] })
    if (eleccion.canceled) return { agregadas: [], fallos: 0 }
    const agregadas: { id: string; nombre: string }[] = []
    let fallos = 0
    for (const ruta of eleccion.filePaths) {
      const l = agregarABiblioteca(ruta, 400, 'Mi equipo')
      if (l) agregadas.push({ id: l.id, nombre: l.nombre })
      else fallos++
    }
    return { agregadas, fallos }
  })
  ipcMain.handle('letras-biblioteca:al-proyecto', (_evento, proyecto: unknown, letra: unknown) =>
    typeof proyecto === 'string' && typeof letra === 'string' && /^[\w-]+$/.test(proyecto) ? letraDeBibliotecaParaProyecto(proyectos.carpeta(proyecto), letra) : null
  )
  ipcMain.handle('estilos-texto:borrar', (_evento, id: unknown) => (typeof id === 'string' ? borrarEstiloTexto(id) : leerEstilosTexto()))
  ipcMain.handle('gustos:agregar', (_evento, texto: unknown) => {
    if (typeof texto === 'string' && texto.trim()) agregarGustos([texto], 'dicho')
    return cargarGustos()
  })
  ipcMain.handle('gustos:quitar', (_evento, id: unknown) => (typeof id === 'string' ? quitarGusto(id) : cargarGustos()))
  ipcMain.handle('gustos:activar', (_evento, activo: unknown) => activarGustos(activo !== false))
  ipcMain.handle('gustos:olvidar', () => olvidarGustos())
  ipcMain.handle('gustos:senal', (_evento, tipo: unknown, detalle: unknown) => {
    if ((tipo === 'deshizo' || tipo === 'corrigio' || tipo === 'eligio' || tipo === 'paro') && typeof detalle === 'string') senalGusto(tipo, detalle)
  })
}
