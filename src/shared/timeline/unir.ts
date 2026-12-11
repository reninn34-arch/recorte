import { nuevoId } from './base'
import type { Timeline } from './documento'
import { duracionTimeline } from './leer'

/**
 * Junta las timelines de varios tramos (los capítulos de un video largo) en una sola, una tras otra:
 * los clips siguen en orden en la pista principal y lo que va en un segundo fijo (textos, voz, capas, sonidos, capas de
 * ajuste y marcadores) se corre lo que dura lo anterior. La música es una sola, de corrido bajo todo el video: la del
 * primer tramo (la que empieza en el segundo 0; se repite si es corta). Si el primero no trae, no hay música (la de los
 * demás empieza en su propio segundo y no sirve desde el principio). Los filtros, las pistas y las letras salen del primero que los tenga.
 */
export function unirTimelines(partes: Timeline[]): Timeline {
  if (!partes.length) throw new Error('No hay nada que juntar.')
  const vistos = new Set<string>()
  // Un id repetido entre dos tramos (el mismo clip en dos capítulos) se renueva: cada pieza se edita por su cuenta.
  const unico = (id: string, prefijo: string): string => {
    let nuevo = id
    while (vistos.has(nuevo)) nuevo = nuevoId(prefijo)
    vistos.add(nuevo)
    return nuevo
  }
  const clips: Timeline['clips'] = []
  const textos: Timeline['textos'] = []
  const voces: NonNullable<Timeline['voces']> = []
  const capas: NonNullable<Timeline['capas']> = []
  const sonidos: NonNullable<Timeline['sonidos']> = []
  const ajustesCapa: NonNullable<Timeline['ajustesCapa']> = []
  const marcadores: NonNullable<Timeline['marcadores']> = []
  const letras: NonNullable<Timeline['letras']> = []
  let desfase = 0
  for (const tl of partes) {
    for (const c of tl.clips) clips.push({ ...c, id: unico(c.id, 'clip') })
    for (const t of tl.textos) textos.push({ ...t, id: unico(t.id, 'texto'), inicio: t.inicio + desfase })
    for (const v of tl.voces ?? []) voces.push({ ...v, id: unico(v.id, 'voz'), inicio: v.inicio + desfase })
    for (const c of tl.capas ?? []) capas.push({ ...c, id: unico(c.id, 'capa'), inicio: c.inicio + desfase })
    for (const s of tl.sonidos ?? []) sonidos.push({ ...s, id: unico(s.id, 'sonido'), inicio: s.inicio + desfase })
    for (const a of tl.ajustesCapa ?? []) ajustesCapa.push({ ...a, id: unico(a.id, 'ajuste'), inicio: a.inicio + desfase })
    for (const m of tl.marcadores ?? []) marcadores.push({ ...m, id: unico(m.id, 'marca'), t: m.t + desfase })
    for (const l of tl.letras ?? []) if (!letras.some((x) => x.id === l.id)) letras.push(l)
    desfase += duracionTimeline(tl)
  }
  const primero = <K extends keyof Timeline>(k: K): Timeline[K] | undefined => partes.find((p) => p[k] !== undefined)?.[k]
  const { tramos: _tramos, ...musica } = partes[0].musica ?? ({} as NonNullable<Timeline['musica']>)
  const hayMusica = Boolean(partes[0].musica)
  const pistas = primero('pistas')
  const filtros = primero('filtros')
  const portada = primero('portada')
  return {
    version: 1,
    clips,
    textos,
    ...(voces.length ? { voces } : {}),
    ...(capas.length ? { capas } : {}),
    ...(sonidos.length ? { sonidos } : {}),
    ...(ajustesCapa.length ? { ajustesCapa } : {}),
    ...(marcadores.length ? { marcadores } : {}),
    ...(letras.length ? { letras } : {}),
    ...(hayMusica ? { musica: musica as NonNullable<Timeline['musica']> } : {}),
    ...(pistas ? { pistas } : {}),
    ...(filtros ? { filtros } : {}),
    ...(portada ? { portada } : {})
  }
}
