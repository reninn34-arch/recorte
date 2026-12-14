import { existsSync, lstatSync, renameSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Del nombre Recorte al nombre Obsicut sin que nadie pierda nada.
 *
 * Una carpeta con el nombre viejo se RENOMBRA (no se copia: es instantáneo, no gasta disco y no puede quedar a medias) y en
 * su lugar queda un enlace con el nombre viejo que apunta a la nueva. Así todo lo que se guardó con la ruta vieja (rutas de
 * proyectos, herramientas bajadas, el MCP registrado en Claude Code) sigue funcionando. Si algo falla en cualquier paso, la
 * carpeta vuelve a su nombre y todo sigue como estaba: se usa la vieja y se reintenta en el próximo arranque.
 */

export type ResultadoMigracion = 'hecha' | 'nada' | 'fallo'

const esEnlace = (ruta: string): boolean => {
  try {
    return lstatSync(ruta).isSymbolicLink()
  } catch {
    return false
  }
}

/** Renombra `vieja` a `nueva` y deja un enlace `vieja` → `nueva`. Nunca toca nada si `nueva` ya existe. */
export function migrarCarpeta(vieja: string, nueva: string): ResultadoMigracion {
  if (existsSync(nueva) || !existsSync(vieja) || esEnlace(vieja)) return 'nada'
  try {
    renameSync(vieja, nueva)
  } catch {
    return 'fallo' // en uso o sin permiso: queda como estaba
  }
  try {
    // En Windows es una «unión» (no pide ser administrador); en Mac, un enlace simbólico.
    symlinkSync(nueva, vieja, 'junction')
    return 'hecha'
  } catch {
    try {
      renameSync(nueva, vieja)
    } catch {
      /* si tampoco vuelve, la carpeta sigue entera con el nombre nuevo */
    }
    return 'fallo'
  }
}

/** La carpeta de datos de la app (`<appData>/Obsicut`), pasando la vieja (`<appData>/recorte`) si hace falta. */
export function carpetaDeDatos(appData: string): string {
  const vieja = join(appData, 'recorte')
  const nueva = join(appData, 'Obsicut')
  migrarCarpeta(vieja, nueva)
  return !existsSync(nueva) && existsSync(vieja) ? vieja : nueva
}
