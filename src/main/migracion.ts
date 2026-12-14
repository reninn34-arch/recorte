import { existsSync, lstatSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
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

/** Borrar la marca nunca debe impedir el arranque: si no se puede, queda pendiente y se reintenta. */
const quitarMarca = (marca: string): void => {
  try {
    rmSync(marca, { force: true })
  } catch {
    /* queda pendiente para el próximo arranque */
  }
}

const existe = (ruta: string): boolean => {
  try {
    lstatSync(ruta)
    return true
  } catch {
    return false
  }
}

export const esCarpetaReal = (ruta: string): boolean => {
  try {
    const e = lstatSync(ruta)
    return e.isDirectory() && !e.isSymbolicLink()
  } catch {
    return false
  }
}

/** El nombre viejo es un enlace que apunta a OTRO sitio que el nuevo (no es el nuestro): no hay que adoptar la carpeta nueva. */
export const enlaceAjeno = (vieja: string, nueva: string): boolean => {
  try {
    return esEnlace(vieja) && existsSync(nueva) && realpathSync(vieja) !== realpathSync(nueva)
  } catch {
    return false
  }
}

/** En Windows es una «unión» (no pide ser administrador); en Mac, un enlace simbólico. */
const enlazar = (vieja: string, nueva: string): boolean => {
  try {
    symlinkSync(nueva, vieja, 'junction')
    return true
  } catch {
    return false
  }
}

/**
 * Renombra `vieja` a `nueva` y deja un enlace `vieja` → `nueva`. Nunca toca nada si `nueva` ya existe por su cuenta.
 * Antes de renombrar deja una marca junto a `nueva`: si el proceso se corta entre el renombrado y el enlace, el siguiente
 * arranque ve la marca, sabe que esa carpeta es la suya y completa el enlace.
 */
export function migrarCarpeta(vieja: string, nueva: string): ResultadoMigracion {
  const marca = `${nueva}.migrando`
  if (existsSync(marca)) {
    if (existsSync(nueva) && !existe(vieja)) {
      if (!enlazar(vieja, nueva)) return 'fallo'
      quitarMarca(marca)
      return 'hecha'
    }
    if (!existsSync(nueva) && existsSync(vieja)) {
      quitarMarca(marca) // el renombrado no llegó a hacerse: se parte de cero
    } else if (esEnlace(vieja)) {
      quitarMarca(marca) // el enlace ya estaba: solo faltaba limpiar la marca
      return 'nada'
    } else {
      return 'nada' // la ruta vieja volvió a existir como carpeta real: la marca queda hasta poder enlazar sin pisar nada
    }
  }
  if (existsSync(nueva) || !existsSync(vieja) || esEnlace(vieja)) return 'nada'
  try {
    writeFileSync(marca, 'migrando')
  } catch {
    return 'fallo' // sin poder dejar la marca no se arriesga nada
  }
  try {
    renameSync(vieja, nueva)
  } catch {
    quitarMarca(marca)
    return 'fallo' // en uso o sin permiso: queda como estaba
  }
  if (enlazar(vieja, nueva)) {
    quitarMarca(marca)
    return 'hecha'
  }
  try {
    renameSync(nueva, vieja)
    quitarMarca(marca)
  } catch {
    /* si tampoco vuelve, la marca sigue: el próximo arranque completa el enlace */
  }
  return 'fallo'
}

/**
 * La carpeta de datos de la app (`<appData>/Obsicut`), pasando la vieja (`<appData>/recorte`) si hace falta.
 * Si hay DOS carpetas reales (la vieja con sus datos y una nueva que no salió de ella), se sigue con la vieja y no se toca la otra.
 */
export function carpetaDeDatos(appData: string): string {
  const vieja = join(appData, 'recorte')
  const nueva = join(appData, 'Obsicut')
  migrarCarpeta(vieja, nueva)
  if ((esCarpetaReal(vieja) || enlaceAjeno(vieja, nueva)) && existsSync(nueva)) return vieja
  return !existsSync(nueva) && existsSync(vieja) ? vieja : nueva
}
