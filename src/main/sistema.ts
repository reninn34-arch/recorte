import { app } from 'electron'
import { exec, spawn } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, statfsSync, writeFileSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { cpus, totalmem } from 'node:os'
import { join } from 'node:path'
import type { EstadoSistema, Herramienta } from '../shared/api'
import { pathAmpliado, resolverBinario } from './binarios'
import { rutaFfmpeg } from './ffmpeg'
import { buscarPython, rutaScriptPython } from './transcribir'
import { edgeExe } from './vozgoogle'
import { navegadorGoogle } from './edgeperfil'
import { descargarHerramienta, PUEDE_BAJAR, pythonPropio } from './herramientas'
import { matarArbol } from './ia'
import { carpetaPaquetesIA, carpetaPaquetesOirIA, EARSHOT_ZIP, estadoSonidosIA, marcaInstalacionIA, menorPython, textoMarcaIA, torchEsSoloCpu, versionMenorPython } from './sonidosia'

/**
 * Lo que Ajustes enseña del equipo: el procesador, la memoria y la tarjeta gráfica, el
 * espacio en disco y lo que ocupa Recorte, y las herramientas que usan los videos (con su
 * versión, o qué falta y cómo instalarlo).
 */

function correr(orden: string, limite = 20000): Promise<{ ok: boolean; salida: string }> {
  return new Promise((resolver) => {
    exec(orden, { timeout: limite, windowsHide: true, env: { ...process.env, PATH: pathAmpliado() }, maxBuffer: 4 * 1024 * 1024 }, (e, stdout, stderr) =>
      resolver({ ok: !e, salida: `${stdout}${stderr}` })
    )
  })
}

const version = (texto: string): string | null => /\d+\.\d+(?:\.\d+)?/.exec(texto)?.[0] ?? null

let gpu: string | null | undefined
async function nombreGpu(): Promise<string | null> {
  if (gpu !== undefined) return gpu
  if (process.platform === 'win32') {
    const r = await correr('powershell -NoProfile -Command "(Get-CimInstance Win32_VideoController).Name"', 15000)
    gpu = r.ok ? r.salida.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join(' · ') || null : null
  } else {
    gpu = null
  }
  return gpu
}

async function tamano(ruta: string, limite = 20000): Promise<number> {
  let total = 0
  let vistos = 0
  const pila = [ruta]
  while (pila.length && vistos < limite) {
    const actual = pila.pop()!
    let entradas
    try {
      entradas = await readdir(actual, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entradas) {
      vistos += 1
      const p = join(actual, e.name)
      if (e.isDirectory()) pila.push(p)
      else if (e.isFile()) total += await stat(p).then((s) => s.size, () => 0)
    }
  }
  return total
}

const enWindows = PUEDE_BAJAR

async function herramientas(): Promise<Herramienta[]> {
  const python = await buscarPython()
  const comandoPython = python ? [python.cmd, ...python.args].map((x) => (x.includes(' ') ? `"${x}"` : x)).join(' ') : null
  const [ff, py, paquetes, hf, npm] = await Promise.all([
    correr(`"${rutaFfmpeg()}" -version`),
    comandoPython ? correr(`${comandoPython} --version`) : Promise.resolve({ ok: false, salida: '' }),
    comandoPython
      ? correr(
          `${comandoPython} -c "import importlib.util as u;print('FALTAN:'+','.join(m for m in ['faster_whisper','numpy','cv2'] if u.find_spec(m) is None))"`
        )
      : Promise.resolve({ ok: false, salida: '' }),
    resolverBinario('hyperframes') ? correr('hyperframes --version', 30000) : Promise.resolve({ ok: false, salida: '' }),
    correr('npm --version')
  ])
  const faltan = /FALTAN:(.*)/.exec(paquetes.salida)?.[1]?.trim() ?? null
  const sonidosIA = estadoSonidosIA(py.ok ? menorPython(py.salida) : null)
  const nombresPaquetes: Record<string, string> = { faster_whisper: 'faster-whisper', numpy: 'NumPy', cv2: 'OpenCV' }

  return [
    {
      id: 'ffmpeg',
      nombre: 'FFmpeg',
      descripcion: 'Lee, corta, mezcla y exporta los videos. Lo usa todo Recorte.',
      estado: ff.ok ? 'ok' : 'falta',
      version: ff.ok ? version(ff.salida.split('\n')[0]) : null,
      detalle: ff.ok ? undefined : 'No está',
      descargable: !ff.ok && enWindows,
      ayuda: ff.ok || enWindows ? undefined : 'https://ffmpeg.org/download.html'
    },
    {
      id: 'python',
      nombre: 'Python',
      descripcion: 'Corre la transcripción en tu equipo y el seguimiento de caras. Se instala con sus paquetes.',
      estado: py.ok ? 'ok' : 'falta',
      version: py.ok ? version(py.salida) : null,
      descargable: !py.ok && enWindows,
      ayuda: py.ok || enWindows ? undefined : 'https://www.python.org/downloads/'
    },
    {
      id: 'paquetes-python',
      nombre: 'Paquetes de Python',
      descripcion: 'faster-whisper (transcribir y sincronizar la voz), NumPy y OpenCV (caras).',
      estado: !comandoPython ? 'falta' : faltan === '' ? 'ok' : 'falta',
      version: faltan === '' ? 'Listos' : null,
      detalle:
        faltan && faltan !== '' ? `Faltan ${faltan.split(',').map((m) => nombresPaquetes[m] ?? m).join(', ')}` : !comandoPython ? 'Primero instala Python' : undefined,
      instalable: Boolean(comandoPython) && faltan !== ''
    },
    {
      id: 'sonidos-ia',
      nombre: 'Sonidos con IA',
      descripcion: 'Opcional: el agente crea sonidos a medida para tu video con earshot (MIT), los mide y los guarda en tu biblioteca. Baja unos 450 MB.',
      estado: sonidosIA.crear ? 'ok' : 'opcional',
      version: sonidosIA.crear ? 'Listo' : null,
      detalle: !comandoPython ? 'Primero instala Python' : undefined,
      instalable: Boolean(comandoPython) && !sonidosIA.crear
    },
    {
      id: 'sonidos-ia-oir',
      nombre: 'Oír con IA',
      descripcion: 'Opcional: deja que el agente escuche qué suena en un sonido y si encaja con lo que busca. Baja unos 1,5 GB (PyTorch y modelos) y necesita «Sonidos con IA».',
      estado: sonidosIA.oir ? 'ok' : 'opcional',
      version: sonidosIA.oir ? 'Listo' : null,
      detalle: !sonidosIA.crear ? 'Primero activa «Sonidos con IA»' : undefined,
      instalable: Boolean(comandoPython) && sonidosIA.crear && !sonidosIA.oir
    },
    {
      id: 'hyperframes',
      nombre: 'HyperFrames',
      descripcion: 'Convierte en video lo que diseña el agente en «Crear con IA».',
      estado: hf.ok ? 'ok' : 'falta',
      version: hf.ok ? (version(hf.salida) ?? 'instalado') : null,
      instalable: !hf.ok && npm.ok
    },
    {
      id: 'node',
      nombre: 'Node.js',
      descripcion: 'Con npm, Recorte baja los agentes y HyperFrames.',
      estado: npm.ok ? 'ok' : 'falta',
      version: npm.ok ? `npm ${version(npm.salida) ?? ''}`.trim() : null,
      descargable: !npm.ok && enWindows,
      ayuda: npm.ok || enWindows ? undefined : 'https://nodejs.org/'
    },
    {
      id: 'edge',
      nombre: 'Navegador para tus cuentas',
      descripcion: (() => {
        const nav = navegadorGoogle()
        if (!nav) return 'Opcional: para entrar con tu cuenta de Google (la voz de AI Studio y Flow) hace falta Chrome, Edge, Brave, Vivaldi u Opera.'
        if (nav.predeterminado) return `Para entrar con tu cuenta de Google (la voz de AI Studio y Flow) se usa tu navegador predeterminado, ${nav.nombre}.`
        if (nav.noCompatible) return `Tu navegador predeterminado (${nav.noCompatible}) no deja que Recorte lo maneje: para tus cuentas de Google se usa ${nav.nombre}.`
        return `Para entrar con tu cuenta de Google (la voz de AI Studio y Flow) se usa ${nav.nombre}.`
      })(),
      estado: edgeExe() ? 'ok' : 'opcional',
      version: edgeExe() ? `${navegadorGoogle()?.nombre ?? 'instalado'}${navegadorGoogle()?.predeterminado ? ' · predeterminado' : ''}` : null
    }
  ]
}

export async function estadoSistema(): Promise<EstadoSistema> {
  const datos = app.getPath('userData')
  let disco: EstadoSistema['disco'] = null
  try {
    const s = statfsSync(datos)
    disco = { libre: s.bavail * s.bsize, total: s.blocks * s.bsize }
  } catch {
    // Sin statfs (raro): no se enseña.
  }
  const [lista, nombreG, proyectos, creaciones, agentes] = await Promise.all([
    herramientas(),
    nombreGpu(),
    tamano(join(datos, 'proyectos')),
    tamano(join(datos, 'creaciones')),
    tamano(join(datos, 'agentes'))
  ])
  return {
    procesador: cpus()[0]?.model.trim() ?? 'Procesador',
    hilos: cpus().length,
    memoria: totalmem(),
    gpu: nombreG,
    disco,
    uso: { proyectos, creaciones, agentes },
    herramientas: lista
  }
}

/**
 * pip como proceso directo (no `exec`): sin entrada, sin barra de progreso y leyendo su
 * salida en vivo para contar qué baja. Con `exec` se quedaba colgado hasta el límite.
 */
function pip(
  python: { cmd: string; args: string[] },
  args: string[],
  onProgreso: (pct: number, texto: string) => void,
  limite = 30 * 60_000,
  entornoMinimo = false,
  /** Se llama una vez cuando el proceso de pip de verdad terminó (aunque el resultado ya se haya devuelto por el plazo). */
  alTerminar?: () => void
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolver) => {
    // `entornoMinimo`: para instalar código de fuera (el zip de earshot ejecuta su script de instalación): solo lo
    // imprescindible, sin las claves y tokens que pueda haber en el entorno de la app.
    const base: NodeJS.ProcessEnv = entornoMinimo ? {} : { ...process.env }
    if (entornoMinimo) {
      for (const k of ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'LANG', 'LC_ALL', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'SSL_CERT_FILE', 'REQUESTS_CA_BUNDLE', 'PIP_CERT'])
        if (process.env[k] !== undefined) base[k] = process.env[k]
    }
    const hijo = spawn(
      python.cmd,
      [...python.args, '-m', 'pip', ...args, '--disable-pip-version-check', '--no-input', '--progress-bar', 'off', '--no-warn-script-location'],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...base, PATH: pathAmpliado(), PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' } }
    )
    let salida = ''
    let vistos = 0
    const leer = (b: Buffer) => {
      const t = b.toString('utf8')
      salida = (salida + t).slice(-8000)
      for (const m of t.matchAll(/(?:Downloading|Using cached)\s+(\S+?)(?:-\d[^\s]*)?\.(?:whl|tar\.gz)/g)) {
        vistos += 1
        onProgreso(Math.min(0.85, 0.05 + vistos * 0.03), `Bajando ${m[1].replace(/_/g, '-')}`)
      }
      if (/Installing collected packages/.test(t)) onProgreso(0.9, 'Instalando los paquetes')
    }
    hijo.stdout.on('data', leer)
    hijo.stderr.on('data', leer)
    let agotado = false
    const reloj = setTimeout(() => {
      // No se da por terminado hasta que el proceso de verdad se cierre (si no, un reintento chocaría con él).
      agotado = true
      matarArbol(hijo)
      // Si ni así se cierra (un proceso nieto con la salida abierta), se da por perdido a los 20 s: la espera no es eterna.
      if (process.platform !== 'win32') setTimeout(() => hijo.kill('SIGKILL'), 5_000).unref?.()
      setTimeout(() => resolver({ ok: false, error: 'pip tardó demasiado (30 min). Revisa tu conexión y prueba otra vez.' }), 20_000).unref?.()
    }, limite)
    let terminado = false
    const terminar = (): void => {
      if (terminado) return
      terminado = true
      alTerminar?.()
    }
    hijo.on('exit', terminar)
    hijo.on('error', (e) => {
      // Si pip llegó a arrancar, un error (p. ej. al mandarle una señal) no dice que haya terminado: eso lo dice 'exit'.
      if (hijo.pid === undefined) terminar()
      clearTimeout(reloj)
      resolver({ ok: false, error: e.message })
    })
    hijo.on('close', (codigo) => {
      clearTimeout(reloj)
      if (agotado) return resolver({ ok: false, error: 'pip tardó demasiado (30 min). Revisa tu conexión y prueba otra vez.' })
      resolver(codigo === 0 ? { ok: true } : { ok: false, error: salida.trim().split(/\r?\n/).slice(-4).join(' ').slice(-300) })
    })
  })
}

/**
 * Instala lo que se puede desde la app: baja FFmpeg, Python o Node.js a la carpeta de
 * Recorte (ver herramientas.ts), o instala los paquetes de Python y HyperFrames.
 */
/** Si «Sonidos con IA» o «Oír con IA» se está instalando (los dos escriben en la misma carpeta). */
let instalandoIA = false
/** Procesos de pip de «Sonidos con IA» que siguen vivos aunque ya se haya respondido (tras el plazo): el candado sigue puesto. */
let pipsIAVivos = 0
const pipIA = (python: { cmd: string; args: string[] }, args: string[], onProgreso: (pct: number, texto: string) => void) => {
  pipsIAVivos += 1
  return pip(python, args, onProgreso, undefined, true, () => {
    pipsIAVivos -= 1
  })
}

export async function instalarHerramienta(
  id: string,
  onProgreso: (pct: number, texto: string) => void = () => {}
): Promise<{ ok: boolean; error?: string }> {
  if (id === 'python') {
    // Python y, en el mismo paso, sus paquetes: el Python propio va delante del del sistema, y sin NumPy ni OpenCV
    // fallaría lo que los usa (transcribir, separar a la persona, animar una imagen, las caras).
    try {
      await descargarHerramienta('python', (pct, texto) => onProgreso(pct * 0.4, texto === 'Listo' ? 'Python bajado' : texto))
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
    const propio = pythonPropio()
    if (!propio) return { ok: false, error: 'Bajé Python, pero no lo encuentro. Prueba otra vez.' }
    onProgreso(0.4, 'Preparando faster-whisper, NumPy y OpenCV (unos minutos)')
    const r = await pip({ cmd: propio, args: [] }, ['install', '-r', rutaScriptPython('requirements.txt')], (pct, texto) => onProgreso(0.4 + pct * 0.6, texto))
    return r.ok
      ? { ok: true }
      : { ok: false, error: `Python quedó instalado, pero no pude poner sus paquetes (${r.error ?? 'pip falló'}). Pulsa «Instalar» en «Paquetes de Python» para intentarlo otra vez.` }
  }
  if (id === 'ffmpeg' || id === 'node') {
    try {
      await descargarHerramienta(id, onProgreso)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }
  if (id === 'paquetes-python') {
    const python = await buscarPython()
    if (!python) return { ok: false, error: 'Primero descarga Python (justo arriba).' }
    onProgreso(0.05, 'Preparando faster-whisper, NumPy y OpenCV (unos minutos)')
    return pip(python, ['install', '-r', rutaScriptPython('requirements.txt')], onProgreso)
  }
  if (id === 'sonidos-ia' || id === 'sonidos-ia-oir') {
    // Uno a la vez (los dos escriben en la misma carpeta), y «Oír con IA» solo sobre «Sonidos con IA» ya instalado.
    if (instalandoIA || pipsIAVivos > 0) return { ok: false, error: 'Ya se está instalando «Sonidos con IA»: espera a que termine.' }
    if (id === 'sonidos-ia-oir' && !estadoSonidosIA().crear) return { ok: false, error: 'Primero activa «Sonidos con IA».' }
    instalandoIA = true // antes de cualquier espera: dos pulsaciones seguidas no pueden pasar las dos
    try {
      const python = await buscarPython()
      if (!python) return { ok: false, error: 'Primero descarga Python (justo arriba).' }
      const nivel = id === 'sonidos-ia' ? 'crear' : 'oir'
      const menor = await versionMenorPython(python, true)
      if (!menor) return { ok: false, error: 'No pude saber qué versión de Python es. Revisa Python en Ajustes y prueba otra vez.' }
      // Un nivel ya instalado con este mismo Python no se reinstala encima (cambiaría sus paquetes bajo lo que ya los usa);
      // si el Python es otro, sí: sus módulos compilados no valen y hay que ponerlos de nuevo.
      if (estadoSonidosIA(menor)[nivel]) return { ok: true }
      if (nivel === 'oir' && !estadoSonidosIA(menor).crear) return { ok: false, error: 'Primero vuelve a instalar «Sonidos con IA» (cambió el Python).' }
      // Cada nivel en su carpeta: instalar «Oír con IA» no cambia ni rompe lo que usa «Sonidos con IA».
      const destino = nivel === 'crear' ? carpetaPaquetesIA() : carpetaPaquetesOirIA()
      mkdirSync(destino, { recursive: true })
      // Sin marca = no instalado: una instalación cortada a medias se repite sin quedar «lista» por error.
      rmSync(marcaInstalacionIA(nivel), { force: true })
      // `--upgrade`: si una instalación anterior quedó a medias, se reemplazan sus carpetas.
      if (nivel === 'crear') {
        onProgreso(0.05, 'Bajando earshot y sus paquetes (unos minutos)')
        // Del zip de una versión fija (sin necesitar git); los paquetes van a su carpeta, sin tocar el Python.
        const r = await pipIA(python, ['install', '--upgrade', '--target', destino, EARSHOT_ZIP, 'librosa>=0.10'], onProgreso)
        if (!r.ok) return { ok: false, error: r.error ?? 'No pude instalar earshot.' }
      } else {
        onProgreso(0.05, 'Bajando PyTorch (es grande: unos minutos)')
        // PyTorch solo desde el índice de procesador (la normal trae CUDA y pesa varios GB), y transformers aparte, de PyPI.
        const t = await pipIA(python, ['install', '--upgrade', '--target', destino, '--index-url', 'https://download.pytorch.org/whl/cpu', 'torch>=2.6'], (pct, texto) => onProgreso(pct * 0.8, texto))
        if (!t.ok) return { ok: false, error: t.error ?? 'No pude instalar PyTorch.' }
        if (!torchEsSoloCpu()) {
          rmSync(join(destino, 'torch'), { recursive: true, force: true })
          return { ok: false, error: 'PyTorch no salió en su versión para procesador (la otra pesa varios GB). No lo dejé instalado.' }
        }
        onProgreso(0.8, 'Bajando transformers')
        const r = await pipIA(python, ['install', '--upgrade', '--target', destino, 'transformers>=4.40'], (pct, texto) => onProgreso(0.8 + pct * 0.2, texto))
        if (!r.ok) return { ok: false, error: r.error ?? 'No pude instalar transformers.' }
      }
      writeFileSync(marcaInstalacionIA(nivel), textoMarcaIA(menor))
      return estadoSonidosIA(menor)[nivel] ? { ok: true } : { ok: false, error: 'La instalación no quedó completa. Prueba otra vez.' }
    } finally {
      instalandoIA = false
    }
  }
  if (id === 'hyperframes') {
    const destino = join(app.getPath('userData'), 'agentes')
    mkdirSync(destino, { recursive: true })
    onProgreso(0.1, 'Instalando HyperFrames')
    const r = await correr(`npm install --no-audit --no-fund --prefix "${destino}" hyperframes@latest`, 10 * 60_000)
    return r.ok && resolverBinario('hyperframes') ? { ok: true } : { ok: false, error: r.salida.trim().slice(-300) || 'npm no pudo instalarlo.' }
  }
  return { ok: false, error: 'Eso se instala desde su página.' }
}
