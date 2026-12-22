import { OPERACIONES_DOC } from './chat'

/**
 * El manual de `editar_timeline` partido por temas. Mandarlo entero en la descripción de la herramienta cuesta ~9.500
 * tokens en CADA paso del agente; así va solo un índice corto y cada tema se lee una vez, cuando hace falta
 * (herramienta `ayuda_operaciones`). El texto de cada operación es el mismo de OPERACIONES_DOC: aquí solo se reparte.
 */

export interface TemaOps {
  id: string
  titulo: string
  ops: string[]
}

export const TEMAS_OPS: TemaOps[] = [
  {
    id: 'cortes',
    titulo: 'Cortes, orden, velocidad y transiciones',
    ops: ['borrar_tramo', 'quitar_pausas', 'dividir', 'borrar_clip', 'mover_clip', 'recortar_clip', 'anadir_clip', 'reconstruir', 'velocidad', 'rampa', 'clip_a_encima', 'pista', 'marcador', 'transicion']
  },
  {
    id: 'imagen',
    titulo: 'Imagen: zoom y cámara, color, looks, LUT, filtros, tapar zonas y fotogramas clave del clip',
    ops: ['zoom', 'color', 'clave', 'lut', 'curva', 'filtros', 'ajuste_capa', 'tapar', 'llenar']
  },
  {
    id: 'texto',
    titulo: 'Rótulos y subtítulos animados',
    ops: ['anadir_texto', 'cambiar_texto', 'borrar_texto', 'clave_texto', 'subtitulos_animados']
  },
  {
    id: 'audio',
    titulo: 'Audio: volumen del clip, música, efectos de sonido y narración con voz',
    ops: ['audio_clip', 'clave_volumen', 'musica', 'quitar_musica', 'sonido_clip', 'anadir_sonido', 'cambiar_sonido', 'borrar_sonido', 'cambiar_voz', 'anadir_voz', 'borrar_voz']
  },
  {
    id: 'capas',
    titulo: 'Capas encima: imágenes y videos, chroma key, gráficos editables y piezas animadas',
    ops: ['anadir_capa', 'cambiar_capa', 'borrar_capa', 'clave_capa', 'croma', 'anadir_grafico', 'cambiar_grafico', 'anadir_pieza']
  },
  {
    id: 'ia',
    titulo: 'Efectos del equipo sobre un clip: quitar fondo, rotoscopia, cielo y borrar objetos',
    ops: ['rotoscopiar', 'cambiar_cielo', 'borrar_objeto', 'recortar_persona']
  }
]

/** Consejos de base (no una receta): el que el usuario pida o lo que pida el material siempre manda. */
export const TEMA_ESTILO = `Consejos de estilo (una base, no una receta: lo que pida el usuario manda siempre, y si el material pide otra cosa, rómpelos):
- Ritmo: en un video hablado corta en las fronteras de frase y quita pausas y muletillas; para un video vertical de redes, algo cambia en pantalla (corte, zoom, rótulo, capa) cada 2–4 s. En uno pausado o cinematográfico, déjalo respirar.
- Gancho: lo más interesante en los primeros 3 s. Si el material empieza flojo, empieza por la frase más fuerte.
- Rótulos: pocas palabras, tamaño grande, contraste (caja, contorno o sombra), dentro del 90 % del ancho y sin tapar caras ni lo importante. Un estilo de letra y de color para todo el video.
- Color: lo mismo en todos los clips de una escena (un look o un ajuste parejo). Primero corrige (brillo, contraste, blancos), después estiliza.
- Sonido: un efecto por momento clave, no en cada corte; con voz encima, volumen 0.3–0.5; música bajo la voz (0.2–0.4, con ducking).
- Capas y piezas: úsalas con criterio (un título al abrir o cambiar de tema, un llamado a la acción antes del final, un cierre). Lo repetido cansa.
- Antes de entregar: mira el resultado con revisar_video y corrige lo que se vea o suene mal.
- Para lo que Obsicut no trae (una animación, un gráfico, un efecto propio): crear_animacion lo diseña con código.`

export const TEMAS_VALIDOS = [...TEMAS_OPS.map((t) => t.id), 'estilo']

let cache: Map<string, string> | null = null

/** El texto de cada tema, sacado de OPERACIONES_DOC (cada operación empieza en una línea «- {"op":"…»). */
function partir(): Map<string, string> {
  const porOp = new Map<string, string[]>()
  let actual: string | null = null
  let sueltas: string[] = []
  for (const linea of OPERACIONES_DOC.split('\n')) {
    const m = /^- \{"op":"([a-z_]+)"/.exec(linea)
    if (m) {
      actual = m[1]
      const previo = porOp.get(actual) ?? []
      previo.push(linea)
      porOp.set(actual, previo)
    } else if (actual && (/^\s/.test(linea) || linea === '')) {
      // Sigue la operación anterior (líneas con sangría: sus campos, listas de ids…).
      porOp.get(actual)!.push(linea)
    } else if (linea.trim() && !/^Operaciones disponibles/.test(linea)) {
      // Una nota general al final (p. ej. las voces de Gemini).
      sueltas.push(linea)
      actual = null
    }
  }
  const salida = new Map<string, string>()
  for (const t of TEMAS_OPS) {
    const partes: string[] = []
    for (const op of t.ops) if (porOp.has(op)) partes.push(...porOp.get(op)!)
    if (t.id === 'audio') partes.push(...sueltas)
    salida.set(t.id, `TEMA «${t.id}» — ${t.titulo}\n${partes.join('\n').trim()}`)
  }
  salida.set('estilo', TEMA_ESTILO)
  // `crear_pieza` es del chat de Obsicut, no del MCP: no está en ningún tema.
  return salida
}

/** El texto de un tema (o undefined si no existe). */
export function textoTema(id: string): string | undefined {
  cache ??= partir()
  return cache.get(id)
}

/** El tema donde se explica una operación (undefined si la operación no está en ninguno). */
export function temaDeOp(op: string): string | undefined {
  return TEMAS_OPS.find((t) => t.ops.includes(op))?.id
}

/** El índice corto para la descripción de la herramienta: cada tema con los nombres de sus operaciones. */
export function indiceTemas(): string {
  return [...TEMAS_OPS.map((t) => `- «${t.id}» (${t.titulo}): ${t.ops.join(', ')}`), '- «estilo»: consejos de base para editar con gusto (opcional).'].join('\n')
}

/** Los nombres de operación que tiene OPERACIONES_DOC (para comprobar que ninguna se queda sin tema). */
export function operacionesDelManual(): string[] {
  return [...new Set([...OPERACIONES_DOC.matchAll(/^- \{"op":"([a-z_]+)"/gm)].map((m) => m[1]))]
}
