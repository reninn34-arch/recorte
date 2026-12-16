import { capasPlanas, elementosDeGrafico, graficoCambiado, normalizarGrafico, type Grafico } from './grafico'
import { DURACIONES_ANIMACION, ENTRADAS_CAPA, SALIDAS_CAPA, type CapaTL, type EntradaCapa, type SalidaCapa } from './timeline'

/**
 * La biblioteca de estilos de gráfico: un gráfico que salió bien (sus capas, su aspecto y cómo entra y sale) guardado
 * para usarlo otra vez en cualquier proyecto, como los «Mogrt» de Premiere o las plantillas de texto de CapCut. Al
 * ponerlo se cambian sus huecos: los textos (en orden: el principal, el secundario…), los colores de la marca (los que
 * eran los de la marca del proyecto donde se guardó pasan a ser los del proyecto nuevo) y el logo.
 */
export interface EstiloGrafico {
  id: string
  nombre: string
  /** Para qué sirve, en una frase (lo lee el agente para elegir). */
  para?: string
  grafico: Grafico
  /** Los colores de la marca del proyecto donde se guardó: donde el diseño los usa, son los huecos de color. */
  marca?: { primary?: string; secondary?: string }
  /** Cómo va en el video: su altura, su tamaño (sobre el de su dibujo), lo que dura y cómo entra y sale. */
  capa?: MovimientoEstilo
  creado: number
}

export interface MovimientoEstilo {
  y: number
  /** Su ancho sobre el de su dibujo (1 = tal cual). */
  escala: number
  duracion: number
  entrada?: EntradaCapa
  salida?: SalidaCapa
  durEntrada?: number
  durSalida?: number
}

export const MAX_ESTILOS_GRAFICO = 60

/** Un estilo como lo ve la interfaz: con su vista previa y sus textos (sus huecos). */
export type EstiloGraficoVista = EstiloGrafico & { vista: string; textos: string[] }

const hex = (v: unknown): string | undefined => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : undefined)
const entre = (v: unknown, d: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d)

/** Los textos de un estilo, en el orden en que se cambian (sus huecos de texto). */
export function textosDeEstilo(e: { grafico: Grafico }): string[] {
  return elementosDeGrafico(e.grafico)
    .filter((x) => x.tipo === 'texto')
    .map((x) => (x as { texto: string }).texto)
}

/** Lo que guarda un estilo de cómo va la capa en el video (de una capa del editor y el ancho de su dibujo tal cual). */
export function movimientoDeCapa(c: Pick<CapaTL, 'y' | 'ancho' | 'duracion' | 'entrada' | 'salida' | 'durEntrada' | 'durSalida'>, anchoDibujo: number): MovimientoEstilo {
  return limpiarMovimiento({ ...c, escala: anchoDibujo > 0 ? c.ancho / anchoDibujo : 1 })
}

function limpiarMovimiento(x: Record<string, unknown> | Partial<MovimientoEstilo>): MovimientoEstilo {
  const m = x as Record<string, unknown>
  const [dmin, dmax] = DURACIONES_ANIMACION
  return {
    y: entre(m.y, 0.5, -0.5, 1.5),
    escala: Math.round(entre(m.escala, 1, 0.1, 6) * 1000) / 1000,
    duracion: Math.round(entre(m.duracion, 3, 0.3, 60) * 100) / 100,
    ...(ENTRADAS_CAPA.includes(m.entrada as EntradaCapa) ? { entrada: m.entrada as EntradaCapa } : {}),
    ...(SALIDAS_CAPA.includes(m.salida as SalidaCapa) ? { salida: m.salida as SalidaCapa } : {}),
    ...(typeof m.durEntrada === 'number' ? { durEntrada: entre(m.durEntrada, 0.3, dmin, dmax) } : {}),
    ...(typeof m.durSalida === 'number' ? { durSalida: entre(m.durSalida, 0.3, dmin, dmax) } : {})
  }
}

/** Un estilo guardado limpio (lo que no se entiende, fuera). Null si no se puede usar. */
export function limpiarEstiloGrafico(x: unknown): EstiloGrafico | null {
  if (!x || typeof x !== 'object') return null
  const e = x as Record<string, unknown>
  if (typeof e.id !== 'string' || !/^[\w-]{1,60}$/.test(e.id)) return null
  const grafico = normalizarGrafico(e.grafico)
  if (!grafico) return null
  delete grafico.parte
  const m = e.marca && typeof e.marca === 'object' ? (e.marca as Record<string, unknown>) : {}
  const marca = { ...(hex(m.primary) ? { primary: hex(m.primary) } : {}), ...(hex(m.secondary) ? { secondary: hex(m.secondary) } : {}) }
  const para = typeof e.para === 'string' && e.para.trim() ? e.para.trim().slice(0, 160) : undefined
  return {
    id: e.id,
    nombre: (typeof e.nombre === 'string' ? e.nombre.trim().slice(0, 40) : '') || 'Mi gráfico',
    ...(para ? { para } : {}),
    grafico,
    ...(Object.keys(marca).length ? { marca } : {}),
    ...(e.capa && typeof e.capa === 'object' ? { capa: limpiarMovimiento(e.capa as Record<string, unknown>) } : {}),
    creado: typeof e.creado === 'number' && Number.isFinite(e.creado) ? e.creado : 0
  }
}

/** Cambia en todo el diseño los colores de `mapa` (en minúsculas) por los suyos. */
function recolorear(v: unknown, mapa: Map<string, string>): unknown {
  if (typeof v === 'string') return hex(v) && mapa.has(hex(v)!) ? mapa.get(hex(v)!) : v
  if (Array.isArray(v)) return v.map((x) => recolorear(x, mapa))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, recolorear(x, mapa)]))
  return v
}

/**
 * El gráfico de un estilo, listo para dibujar en un proyecto: con sus textos (en orden; los que falten, los del estilo),
 * los colores de su marca y solo las imágenes que tiene (el logo, si hay; las demás, si son de este proyecto). Null si
 * así no queda nada que se vea.
 */
export function graficoDeEstilo(
  e: EstiloGrafico,
  o: { marca?: { primary?: string; secondary?: string; logo?: string }; textos?: string[]; medios?: string[] } = {}
): Grafico | null {
  const mapa = new Map<string, string>()
  const nueva1 = hex(o.marca?.primary)
  const nueva2 = hex(o.marca?.secondary) ?? nueva1
  // El secundario primero: si en el proyecto de origen eran el mismo color, manda el principal.
  if (e.marca?.secondary && nueva2) mapa.set(e.marca.secondary, nueva2)
  if (e.marca?.primary && nueva1) mapa.set(e.marca.primary, nueva1)
  let g = (mapa.size ? recolorear(e.grafico, mapa) : JSON.parse(JSON.stringify(e.grafico))) as Grafico
  const textos = (o.textos ?? []).map((t) => t.slice(0, 400)).filter((t) => t.trim())
  if (textos.length) g = graficoCambiado(g, undefined, textos) ?? g
  // Las imágenes que no hay en este proyecto se quitan (un logo sin logo, una foto de otro proyecto).
  const hay = (m: string) => (m === 'logo' ? Boolean(o.marca?.logo) : Boolean(o.medios?.includes(m)))
  if (g.capas?.length) {
    const quitar = (capas: NonNullable<Grafico['capas']>): NonNullable<Grafico['capas']> =>
      capas.filter((c) => c.tipo !== 'imagen' || hay(c.medio)).map((c) => (c.tipo === 'grupo' ? { ...c, capas: quitar(c.capas) } : c))
    g = { ...g, capas: quitar(g.capas) }
  } else g = { ...g, elementos: g.elementos.filter((x) => x.tipo !== 'imagen' || hay(x.medio)) }
  const limpio = normalizarGrafico(g)
  if (limpio) delete limpio.parte
  return limpio
}

/** Las letras propias (de la biblioteca: `letra-…`) que usa un gráfico. */
export function letrasDeGrafico(g: Grafico): string[] {
  const ids = new Set<string>()
  for (const x of g.capas?.length ? capasPlanas(g.capas) : g.elementos) if (x.tipo === 'texto' && x.fuente && /^letra-[a-f0-9]{8}$/.test(x.fuente)) ids.add(x.fuente)
  return [...ids]
}

/** El estilo con ese id o, si no, con ese nombre (sin distinguir mayúsculas ni acentos). */
export function buscarEstiloGrafico<T extends { id: string; nombre: string }>(lista: T[], clave: string): T | undefined {
  const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
  return lista.find((x) => x.id === clave) ?? lista.find((x) => n(x.nombre) === n(clave))
}

/** Para el agente que edita: los estilos guardados (nombre, para qué sirve, sus textos), o nada si no hay. */
export function estilosParaPrompt(lista: EstiloGrafico[]): string {
  if (!lista.length) return ''
  const lineas = lista.slice(0, 30).map((e) => {
    const textos = textosDeEstilo(e).map((t) => t.replace(/\s+/g, ' ').slice(0, 40))
    return `- «${e.nombre}»${e.para ? ` (${e.para})` : ''}${textos.length ? `: ${textos.join(' | ')}` : ''}`
  })
  return (
    'GRÁFICOS GUARDADOS DEL USUARIO («Mis estilos» en la pestaña Gráficos). Si uno encaja, úsalo antes que componer otro: ' +
    '{"op":"anadir_grafico","inicio":T,"estilo":"NOMBRE","textos":["PALABRA","la frase"]} (un texto por cada texto del ' +
    'estilo, en su orden; lleva sus colores de marca, su tamaño, altura y entrada).\n' +
    lineas.join('\n')
  )
}
