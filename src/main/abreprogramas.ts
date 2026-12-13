/**
 * Mientras un agente trabaja dentro de Recorte no debe abrirse nada en la pantalla del usuario: ni la
 * aplicación de Antigravity, ni el navegador, ni un archivo con su programa (en Windows, ejecutar
 * «kit.py» sin «python» delante lo ABRE con el programa asociado, que puede ser un editor).
 *
 * Este archivo no importa nada: la prueba lo lee tal cual.
 */

/** La regla que se le dice al agente en cada pedido. */
export const REGLA_SIN_ABRIR =
  'Trabajas dentro de Recorte: no abras ninguna aplicación, ventana, navegador ni archivo en la pantalla del usuario ' +
  '(nada de start, Start-Process, Invoke-Item, explorer, open, xdg-open, antigravity ni agy). ' +
  'Los programas se ejecutan llamando a su intérprete («python kit/kit.py», no «kit/kit.py») y los archivos se leen, no se abren.'

/** Parte una línea en órdenes (;, |, &, salto de línea) y cada una en palabras, respetando las comillas. */
function ordenes(linea: string): string[][] {
  const salida: string[][] = []
  let palabras: string[] = []
  let palabra = ''
  let hay = false
  let comilla = ''
  const cerrarPalabra = () => {
    if (hay) palabras.push(palabra)
    palabra = ''
    hay = false
  }
  const cerrarOrden = () => {
    cerrarPalabra()
    if (palabras.length) salida.push(palabras)
    palabras = []
  }
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i]
    if (comilla) {
      if (c === '\\' && comilla === '"' && linea[i + 1] === '"') {
        palabra += '"'
        i++
      } else if (c === comilla) comilla = ''
      else palabra += c
    } else if (c === '"' || c === "'") {
      comilla = c
      hay = true
    } else if (c === '&' && !hay && !palabras.length && linea[i + 1] !== '&') {
      // El «&» de PowerShell que llama a un programa: lo que sigue es la orden.
    } else if (c === ';' || c === '|' || c === '&' || c === '\n' || c === ')' || c === '}' || ((c === '(' || c === '{') && !hay)) {
      cerrarOrden()
    } else if (c === ' ' || c === '\t' || c === '\r') {
      cerrarPalabra()
    } else {
      palabra += c
      hay = true
    }
  }
  cerrarOrden()
  return salida
}

/** El nombre del programa sin carpeta ni «.exe»/«.cmd». */
const programa = (p: string) =>
  p
    .replace(/^.*[\\/]/, '')
    .replace(/\.(exe|cmd|bat|com)$/i, '')
    .toLowerCase()

const ABREN = new Set(['start', 'saps', 'start-process', 'invoke-item', 'ii', 'explorer', 'antigravity', 'agy', 'code', 'notepad', 'xdg-open'])
/** En Windows, poner un archivo de estos como orden lo abre con su programa asociado en vez de ejecutarlo. */
const DOCUMENTO = /\.(py|pyw|js|mjs|ts|json|md|txt|html?|svg|csv|xml|yml|yaml|srt|ass|jpe?g|png|webp|gif|mp4|mov|mp3|wav|pdf)$/i

/** ¿Esta orden de terminal abriría algo en la pantalla? Devuelve qué, o null si no. */
export function abreAlgo(linea: string, plataforma: string = process.platform, hondo = 0): string | null {
  if (/\bos\.startfile\s*\(|\bwebbrowser\.open/.test(linea)) return 'abrir desde Python'
  // El texto pegado (here-strings y heredocs) no son órdenes, y una orden partida en renglones es una sola.
  const limpia = linea
    .replace(/@(['"])\r?\n[\s\S]*?\r?\n\1@/g, ' TEXTO ')
    .replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, '$3 ')
    .replace(/[ \t][\\`^]\r?\n/g, ' ')
  for (const palabras of ordenes(limpia)) {
    const [primera, ...resto] = palabras
    const nombre = programa(primera)
    // Una orden dentro de otra: cmd /c …, powershell -Command …
    if (hondo < 3 && /^(cmd|powershell|pwsh|bash|sh)$/.test(nombre)) {
      const i = resto.findIndex((a) => /^([/-]c|-command|-lc)$/i.test(a))
      if (i >= 0) {
        const dentro = abreAlgo(resto.slice(i + 1).join(' '), plataforma, hondo + 1)
        if (dentro) return dentro
      }
      continue
    }
    // «start = 1» es una variable, no la orden.
    if (resto[0]?.startsWith('=')) continue
    if (plataforma === 'darwin' && nombre === 'open') return primera
    if (nombre === 'start-process' || nombre === 'saps') {
      // Sin ventana propia sigue siendo trabajo de fondo.
      if (!resto.some((a) => /^-(nonewwindow|nnw)$/i.test(a)) && !/-windowstyle\s+hidden/i.test(resto.join(' '))) return primera
      continue
    }
    if (ABREN.has(nombre)) return primera
    if (plataforma === 'win32' && DOCUMENTO.test(primera) && !/[$(){}=<>]/.test(primera)) return primera
  }
  return null
}

/** Lo mismo para una petición de permiso de ACP: la orden que quiere correr o la herramienta de navegador. */
export function permisoQueAbre(params: Record<string, unknown>, plataforma: string = process.platform): string | null {
  const llamada = (params.toolCall ?? {}) as { title?: unknown; rawInput?: unknown }
  const entrada = (llamada.rawInput ?? {}) as Record<string, unknown>
  const titulo = typeof llamada.title === 'string' ? llamada.title : ''
  if (/open_browser_url|browser_subagent/i.test(`${titulo} ${String(entrada.tool ?? entrada.name ?? '')}`)) return 'el navegador'
  const orden = entrada.CommandLine ?? entrada.commandLine ?? entrada.command
  if (typeof orden !== 'string') return null
  const args = Array.isArray(entrada.args) ? entrada.args.filter((a): a is string => typeof a === 'string') : []
  return abreAlgo([orden, ...args.map((a) => (/\s/.test(a) ? `"${a}"` : a))].join(' '), plataforma)
}

/** El PATH sin la aplicación de Antigravity del usuario: el agente no puede lanzarla por su nombre. */
export function sinAppAntigravity(path: string, separador: string): string {
  return path
    .split(separador)
    .filter((p) => !/[\\/]Programs[\\/]Antigravity([\\/]|$)|Antigravity\.app([\\/]|$)/i.test(p))
    .join(separador)
}
