import type { TurnoChat } from './api'
import { ordenEdicionLocal, type OperacionTL } from './chat'
import type { Timeline } from './timeline'

// Sólo grafías inequívocas. «El/él», «mas/más», «video/vídeo» y nombres requieren texto explícito.
const acentos = new Map(['edición', 'producción', 'promoción', 'animación', 'cámara', 'música', 'también', 'iluminación',
  'gráfico', 'gráficos', 'subtítulo', 'subtítulos', 'título', 'títulos', 'rápido', 'rápida', 'duración',
  'versión', 'resolución', 'aplicación', 'información', 'único', 'única', 'aquí', 'después', 'además'
].map(p => [p.normalize('NFD').replace(/\u0301/g, ''), p]))

function corregirTilde(texto: string): string | null {
  let cambios = 0
  const resultado = texto.replace(/[\p{L}\p{M}\p{N}_]+/gu, palabra => {
    const bien = acentos.get(palabra.toLowerCase())
    if (!bien) return palabra
    cambios++
    return Array.from(bien, (c, i) => palabra[i] === palabra[i].toUpperCase() ? c.toUpperCase() : c).join('')
  })
  return cambios === 1 ? resultado : null
}

const aclarar = (error: string): TurnoChat => ({ ok: false, mensaje: '', operaciones: [], error })
const local = (op: OperacionTL): TurnoChat => ({ ok: true, mensaje: 'Ajuste local, sin consultar al modelo.', operaciones: [op] })

/** null delega. Una aclaración es una respuesta final sin operaciones ni consultas. */
export function resolverAjusteLocal(peticion: string, tl: Timeline, fps: number, elegido?: { tipo: string; id: string } | null): TurnoChat | null {
  const original = peticion.trim()
  const texto = original.replace(/^(?:(?:s[oó]lo)\s+|(cambia|corrige|baja|sube|ajusta|pon|mueve|silencia|activa|divide|quita|modifica|edita)\s+s[oó]lo\s+)/i, (_, verbo) => verbo ? verbo + ' ' : '')
  const orden = ordenEdicionLocal(texto, tl, fps)
  if (orden) return local(orden)
  const t = texto.toLowerCase().replace(/\s+/g, ' ').replace(/[.!]$/, '')
  const tilde = /^corrige la tilde del (subt[ií]tulo|texto|t[ií]tulo)(?: (seleccionado)| (?:de|en) (\d{1,4}):([0-5]\d)(?:[.,](\d{1,3}))?)?$/.exec(t)
  if (tilde) {
    const en = tilde[3] ? Number(tilde[3]) * 60 + Number(tilde[4] + '.' + (tilde[5] ?? '0')) : null
    const subTitulo = tilde[1].startsWith('sub')
    const candidatos = tl.textos.filter(x => (!subTitulo || x.subtitulo) && (en === null || (x.inicio <= en && en < x.inicio + x.duracion)))
    const sub = en !== null && candidatos.length === 1 ? candidatos[0]
      : candidatos.find(x => elegido?.tipo === 'texto' && x.id === elegido.id)
    if (!sub) {
      const tipo = subTitulo ? 'subtítulo' : 'texto'
      if (en !== null && !candidatos.length) return aclarar(`No hay un ${tipo} en ese instante. Indica el segundo exacto o el número del texto en el editor.`)
      return aclarar(candidatos.length > 1 ? `Hay varios ${tipo}s. Selecciona uno y pide «Corrige la tilde del ${tipo} seleccionado».` : `Selecciona el ${tipo} o indica el minuto y segundo donde aparece.`)
    }
    const valor = corregirTilde(sub.texto)
    const n = (subTitulo ? tl.textos.filter(x => x.subtitulo) : tl.textos).indexOf(sub) + 1
    if (!valor) return aclarar(`No puedo identificar una única tilde con seguridad. Escribe «Cambia el ${subTitulo ? 'subtítulo' : 'texto'} ${n} por “texto corregido”».`)
    return local({ op: 'cambiar_texto', texto_n: tl.textos.indexOf(sub) + 1, texto: valor })
  }
  if (original !== texto && /^(?:cambia|ajusta|modifica|edita) .*?(?:iluminaci[oó]n|luces|luz).*escena.*3d/.test(t)) {
    return aclarar('Las luces de una escena 3D renderizada están integradas en la imagen. Para cambiarlas necesito la escena fuente y autorización para renderizarla. No regeneré nada. Para ajustar la imagen puedes pedir «Pon la exposición del clip 2 a +0,5 EV».')
  }
  if (original !== texto && /^(?:cambia|corrige|baja|sube|ajusta|pon|mueve|silencia|activa|divide|quita|modifica|edita)\b/.test(t)) {
    return aclarar('No pude aislar ese cambio. Indica el elemento y el valor exactos, por ejemplo «Pon el volumen del sonido 2 al 35 %». No modifiqué el proyecto.')
  }
  return null
}
