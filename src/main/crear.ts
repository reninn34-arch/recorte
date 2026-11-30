import { spawn } from 'node:child_process'
import { pathAmpliado } from './binarios'
import { matarArbol } from './ia'

/**
 * Dos ayudas para los pasos que corren programas de fuera (HyperFrames, Python, FFmpeg) y para las respuestas del
 * agente que traen una composición HyperFrames.
 */

/** Saca el documento HTML completo de la respuesta del agente. */
export function extraerHtml(texto: string): string {
  const limpio = texto.replace(/^```(?:html)?\s*/im, '').replace(/```\s*$/m, '')
  const inicio = limpio.search(/<!doctype|<html/i)
  const fin = limpio.lastIndexOf('</html>')
  if (inicio === -1 || fin === -1) throw new Error('El agente no devolvió un documento HTML completo.')
  return limpio.slice(inicio, fin + '</html>'.length)
}

/** Corre una orden en una consola (con el PATH ampliado) y junta su salida; `senal` la para al instante. */
export function ejecutar(
  args: string[],
  cwd: string,
  timeoutMs: number,
  senal?: AbortSignal
): Promise<{ codigo: number; salida: string }> {
  return new Promise((resolver) => {
    if (senal?.aborted) return resolver({ codigo: -1, salida: 'Lo paraste.' })
    const hijo = spawn(args.join(' '), {
      cwd,
      windowsHide: true,
      shell: true,
      env: { ...process.env, PATH: pathAmpliado() }
    })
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
    hijo.stdout.on('data', (b: Buffer) => (salida += b.toString('utf8')))
    hijo.stderr.on('data', (b: Buffer) => (salida += b.toString('utf8')))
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
