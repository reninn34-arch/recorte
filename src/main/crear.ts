import { spawn, type ChildProcess } from 'node:child_process'
import { pathAmpliado } from './binarios'
import { matarArbol } from './ia'

/** Para los pasos que corren programas de fuera (HyperFrames, Python, FFmpeg). */

/** Corre una orden en una consola (con el PATH ampliado) y junta su salida; `senal` la para al instante. */
export function ejecutar(args: string[], cwd: string, timeoutMs: number, senal?: AbortSignal): Promise<{ codigo: number; salida: string }> {
  return correr(() => spawn(args.join(' '), { cwd, windowsHide: true, shell: true, env: { ...process.env, PATH: pathAmpliado() } }), timeoutMs, senal)
}

/**
 * Lo mismo que `ejecutar`, pero SIN consola: el programa y cada argumento van por separado, así que un nombre de archivo
 * con `;`, `$()` o comillas nunca se interpreta como una orden. Para todo lo que lleve rutas que no son nuestras.
 */
export function ejecutarSinShell(programa: string, args: string[], cwd: string, timeoutMs: number, senal?: AbortSignal): Promise<{ codigo: number; salida: string }> {
  return correr(() => spawn(programa, args, { cwd, windowsHide: true, shell: false, env: { ...process.env, PATH: pathAmpliado() } }), timeoutMs, senal)
}

function correr(lanzar: () => ChildProcess, timeoutMs: number, senal?: AbortSignal): Promise<{ codigo: number; salida: string }> {
  return new Promise((resolver) => {
    if (senal?.aborted) return resolver({ codigo: -1, salida: 'Lo paraste.' })
    const hijo = lanzar()
    let salida = ''
    let cerrado = false
    const terminar = (codigo: number | null) => {
      if (cerrado) return
      cerrado = true
      clearTimeout(temporizador)
      senal?.removeEventListener('abort', alParar)
      resolver({ codigo: codigo ?? -1, salida })
    }
    const temporizador = setTimeout(() => {
      matarArbol(hijo)
      if (!cerrado) {
        cerrado = true
        senal?.removeEventListener('abort', alParar)
        resolver({ codigo: -1, salida: `${salida}\nTiempo agotado.` })
      }
    }, timeoutMs)
    hijo.stdout?.on('data', (b: Buffer) => (salida += b.toString('utf8')))
    hijo.stderr?.on('data', (b: Buffer) => (salida += b.toString('utf8')))
    hijo.on('error', (e) => {
      salida += `\n${e.message}`
      terminar(-1)
    })
    const alParar = () => {
      matarArbol(hijo)
      terminar(-1)
    }
    senal?.addEventListener('abort', alParar, { once: true })
    hijo.on('exit', (codigo) => setTimeout(() => terminar(codigo), 1000))
    hijo.on('close', (codigo) => terminar(codigo))
  })
}
