/**
 * Leer el JSON que escribe un agente: suelto en su respuesta (con texto alrededor) o en un archivo. Los modelos escriben
 * JSON a mano y a veces con dos fallos que no cambian lo que quisieron decir: un salto de línea sin escapar dentro de
 * un texto (un mensaje con párrafos) o una coma antes de cerrar. Esos dos se arreglan; lo demás sigue siendo un error.
 */

/** El primer JSON (objeto o lista) que se pueda leer en el texto, tal cual (sin arreglos: el chat del editor lo usa así). */
export function extraerJson(texto: string): unknown {
  for (const datos of jsonsEn(texto, false)) return datos
  throw errorDe(texto)
}

/**
 * Todos los JSON que se puedan leer en el texto, en orden, sin contar los que van dentro de otro (con los dos arreglos de
 * arriba, salvo `tolerante: false`). Prueba cada «{» o «[»:
 * el texto de alrededor puede traer corchetes que no son JSON (un enlace en Markdown, «[nota]»…) y no por eso hay que
 * rendirse.
 */
export function* jsonsEn(texto: string, tolerante = true): Generator<unknown> {
  const t = texto.replace(/^﻿/, '')
  for (let i = t.search(/[[{]/); i !== -1; ) {
    let fin = -1
    try {
      const r = jsonDesde(t, i, tolerante)
      fin = r.fin
      yield r.datos
    } catch {
      // No era JSON: se prueba el siguiente «{» o «[».
    }
    const desde = fin === -1 ? i + 1 : fin + 1
    const siguiente = t.slice(desde).search(/[[{]/)
    i = siguiente === -1 ? -1 : desde + siguiente
  }
}

function errorDe(texto: string): Error {
  for (let i = texto.search(/[[{]/); i !== -1; ) {
    try {
      jsonDesde(texto, i, false)
    } catch (e) {
      return e instanceof Error ? e : new Error(String(e))
    }
    const siguiente = texto.slice(i + 1).search(/[[{]/)
    i = siguiente === -1 ? -1 : i + 1 + siguiente
  }
  return new Error('La respuesta no contiene JSON.')
}

function jsonDesde(texto: string, inicio: number, tolerante: boolean): { datos: unknown; fin: number } {
  // Recorre respetando cadenas para encontrar el cierre que empareja.
  const apertura = texto[inicio]
  const cierre = apertura === '{' ? '}' : ']'
  let profundidad = 0
  let enCadena = false
  let escapado = false
  for (let i = inicio; i < texto.length; i++) {
    const c = texto[i]
    if (enCadena) {
      if (escapado) escapado = false
      else if (c === '\\') escapado = true
      else if (c === '"') enCadena = false
      continue
    }
    if (c === '"') enCadena = true
    else if (c === apertura) profundidad++
    else if (c === cierre) {
      profundidad--
      if (profundidad === 0) {
        const trozo = texto.slice(inicio, i + 1)
        return { datos: tolerante ? parsearTolerante(trozo) : JSON.parse(trozo), fin: i }
      }
    }
  }
  throw new Error('El JSON de la respuesta está incompleto.')
}

/** JSON.parse, y si falla, otra vez con los saltos de línea de dentro de los textos escapados y sin comas antes de cerrar. */
export function parsearTolerante(trozo: string): unknown {
  try {
    return JSON.parse(trozo)
  } catch (e) {
    const arreglado = repararJson(trozo)
    if (arreglado === trozo) throw e
    try {
      return JSON.parse(arreglado)
    } catch {
      throw e
    }
  }
}

function repararJson(t: string): string {
  let fuera = ''
  let enCadena = false
  let escapado = false
  for (const c of t) {
    if (enCadena) {
      if (escapado) escapado = false
      else if (c === '\\') escapado = true
      else if (c === '"') enCadena = false
      else if (c === '\n') {
        fuera += '\\n'
        continue
      } else if (c === '\r') {
        fuera += '\\r'
        continue
      } else if (c === '\t') {
        fuera += '\\t'
        continue
      }
      fuera += c
      continue
    }
    if (c === '"') enCadena = true
    // Una coma justo antes de cerrar (fuera de los textos) sobra.
    else if (c === '}' || c === ']') fuera = fuera.replace(/,\s*$/, '')
    fuera += c
  }
  return fuera
}
