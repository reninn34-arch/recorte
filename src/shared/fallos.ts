/** Los fallos de Obsicut: qué se guarda de cada uno y cómo se le quita lo privado antes de guardarlo o compartirlo. */

/** A dónde se mandan los informes. */
export const CORREO_FALLOS = 'obsicut@gmail.com'

/**
 * El mensaje listo para mandar. El informe entero no cabe en un enlace de correo (Windows corta cerca de 2000 letras): va
 * copiado y se pega. En el enlace viaja solo lo que la persona escribió, ya limpio.
 */
export function enlaceCorreo(version: string, nota = ''): string {
  let cuerpo = nota.trim().slice(0, 600)
  const armar = () =>
    `mailto:${CORREO_FALLOS}?subject=${encodeURIComponent(`Fallo en Obsicut ${version}`)}&body=${encodeURIComponent(`${cuerpo ? `Qué estaba haciendo:\r\n${cuerpo}\r\n\r\n` : ''}El informe ya está copiado. Pégalo aquí debajo (Ctrl+V, o Cmd+V en Mac):\r\n\r\n`)}`
  // las tildes y los emojis ocupan varias letras en el enlace
  while (armar().length > 1800 && cuerpo) cuerpo = [...cuerpo].slice(0, -40).join('')
  return armar()
}

export type OrigenFallo = 'interfaz' | 'pantalla' | 'ventana' | 'programa' | 'cierre' | 'proyecto'

export interface Fallo {
  cuando: number
  version: string
  origen: OrigenFallo
  mensaje: string
  detalle?: string
  /** Cuántas veces seguidas pasó lo mismo. */
  veces?: number
}

/** Lo que se ve antes de compartirlo: el texto entero, tal cual saldría. */
export interface InformeFallos {
  texto: string
  cuantos: number
}

const CODIGO = /\b(?:file:\/\/\/?)?[^\s"'`()<>|*?]*[\\/](?:out|app\.asar)[\\/]([^\s"'`()<>|*?]*\.(?:js|mjs|cjs))/gi
/** Lo que puede ir en una ruta (con espacios: los nombres los llevan). */
const TRAMO = `[^"'\`()\\n\\r<>|*?]`
/** Si la ruta acaba en un archivo conocido, llega hasta ahí y lo que sigue se queda (si no hay otra barra: sería una carpeta con ese nombre). Si no, se quita todo. */
const FIN = `(?:${TRAMO}*?\\.(?:mp4|mov|mkv|webm|avi|m4v|mp3|wav|m4a|aac|ogg|flac|png|jpe?g|webp|gif|svg|heic|json|txt|srt|ass|md|pdf|zip|exe|py|[cm]?js|tsx?|html|css|ttf|otf|cube)(?![\\w.-])(?![^\"'\`()\\n\\r,;]*[\\\\/])|${TRAMO}*)`
const RUTA = new RegExp(
  [
    `(?:file:///?)?(?<![A-Za-z])[A-Za-z]:[\\\\/]${FIN}`,
    `\\\\\\\\[^\\s\\\\"'\`]+\\\\${FIN}`,
    `(?:file://)?(?<![\\w.:/~-])/(?:Users|home|Volumes|private|var|tmp|mnt|media)/${FIN}`
  ].join('|'),
  'gi'
)

/**
 * Quita lo que no hace falta para arreglar un fallo: rutas (con el nombre de la persona y de sus videos), correos, llaves,
 * contraseñas y lo que va detrás de «?» en una dirección. Ante la duda, quita de más.
 */
export function sinDatosPrivados(texto: string, usuario = ''): string {
  let t = texto
    // el código de Obsicut se queda (dice dónde falló), sin la carpeta donde está instalado
    .replace(CODIGO, (_, resto: string) => `obsicut:${resto.replace(/\\/g, '/')}`)
    .replace(RUTA, (ruta) => {
      const linea = /:\d+:\d+$/.exec(ruta)?.[0] ?? ''
      const ext = /\.[A-Za-z0-9]{1,5}(?=(?::\d+:\d+)?$)/.exec(ruta)?.[0] ?? ''
      return `<ruta>${ext}${linea}`
    })
    .replace(/(https?:\/\/[^\s"'<>?#]+)[?#][^\s"'<>]*/gi, '$1?…')
    .replace(/(https?:\/\/)[^\s/@"'<>]+@/gi, '$1')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<correo>')
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, '$1 <llave>')
    .replace(/((?:api[_-]?key|token|secret|password|contrase(?:ñ|n)a|clave|llave|cookie|authorization)["']?\s*[:=]\s*["']?)(?!<|Bearer|Basic)[^\s"',;}]+/gi, '$1<llave>')
    .replace(/\b(?:sk|pk|gsk|ghp|gho|xox[a-z]|AIza|ya29)[-_.\w|]{12,}/g, '<llave>')
    .replace(/\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{32,}\b/g, '<llave>')
  if (usuario.length >= 3) t = t.replace(new RegExp(`(?<![\\p{L}\\d])${usuario.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`, 'giu'), '<usuario>')
  return t
}

const NOMBRES: Record<OrigenFallo, string> = {
  interfaz: 'Error en la interfaz',
  pantalla: 'Una pantalla dejó de funcionar',
  ventana: 'La ventana se cerró o se trabó',
  programa: 'Error interno',
  cierre: 'Obsicut se cerró de golpe',
  proyecto: 'Un proyecto no se pudo leer'
}

/** El informe que la persona lee, copia o guarda. No se manda solo a ninguna parte. */
export function armarInforme(fallos: Fallo[], equipo: string[], nota = ''): string {
  const lineas = ['INFORME DE FALLOS DE OBSICUT', '', ...equipo, '']
  if (nota.trim()) lineas.push('Qué estaba haciendo:', nota.trim(), '')
  if (!fallos.length) lineas.push('No hay fallos guardados.')
  for (const f of fallos) {
    lineas.push(`— ${new Date(f.cuando).toISOString().slice(0, 16).replace('T', ' ')} UTC · ${f.version} · ${NOMBRES[f.origen]}${(f.veces ?? 1) > 1 ? ` (${f.veces} veces)` : ''}`)
    lineas.push(f.mensaje)
    if (f.detalle) lineas.push(f.detalle)
    lineas.push('')
  }
  return lineas.join('\n').trimEnd() + '\n'
}
