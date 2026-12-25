import { BrowserWindow, Menu, shell } from 'electron'
import { join } from 'node:path'
import { prepararEscala } from '../escala'
import { vigilarVentana } from './fallosapp'
import { cerrarPaginasLibres, reservarPaginas } from '../motor/rotulosRapidos'

/** La ventana de Obsicut. */

export function crearVentana(): void {
  const ventana = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    backgroundColor: '#0c0c0e',
    autoHideMenuBar: true,
    title: 'Obsicut',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  // Si la ventana muere o se traba, se levanta sola o pregunta.
  vigilarVentana(ventana)
  ventana.on('ready-to-show', () => ventana.show())
  // Las páginas de fotos que esperan abiertas no deben mantener viva la app al cerrar su ventana.
  reservarPaginas()
  ventana.on('close', cerrarPaginasLibres)
  // La interfaz crece o se achica con la ventana (o con Ctrl + / Ctrl −).
  prepararEscala(ventana)

  ventana.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  // Un archivo soltado donde nadie lo recibe no abre ese archivo en la ventana (se perdería la app).
  ventana.webContents.on('will-navigate', (evento, url) => {
    if (url.startsWith('file:') && !url.includes('/renderer/index.html')) evento.preventDefault()
  })

  // Clic derecho en un texto (la caja del chat, un rótulo, cualquier campo): cortar, copiar, pegar, seleccionar todo y
  // la ortografía, como en cualquier programa. Donde la app tiene su propio menú (el editor), ese manda.
  ventana.webContents.on('context-menu', (_evento, p) => {
    const editable = p.isEditable
    if (!editable && !p.selectionText.trim()) return
    const plantilla: Electron.MenuItemConstructorOptions[] = []
    if (editable && p.misspelledWord) {
      for (const s of p.dictionarySuggestions.slice(0, 5)) plantilla.push({ label: s, click: () => ventana.webContents.replaceMisspelling(s) })
      if (!p.dictionarySuggestions.length) plantilla.push({ label: 'Sin sugerencias', enabled: false })
      plantilla.push(
        { label: 'Agregar al diccionario', click: () => ventana.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) },
        { type: 'separator' }
      )
    }
    if (editable) plantilla.push({ label: 'Deshacer', role: 'undo', enabled: p.editFlags.canUndo }, { label: 'Rehacer', role: 'redo', enabled: p.editFlags.canRedo }, { type: 'separator' })
    plantilla.push(
      ...(editable ? [{ label: 'Cortar', role: 'cut' as const, enabled: p.editFlags.canCut }] : []),
      { label: 'Copiar', role: 'copy', enabled: p.editFlags.canCopy },
      ...(editable ? [{ label: 'Pegar', role: 'paste' as const, enabled: p.editFlags.canPaste }] : []),
      { type: 'separator' },
      { label: 'Seleccionar todo', role: 'selectAll' }
    )
    Menu.buildFromTemplate(plantilla).popup({ window: ventana })
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void ventana.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void ventana.loadFile(join(__dirname, '../renderer/index.html'))
  }
}
