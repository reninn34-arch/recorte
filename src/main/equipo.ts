import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { permitidasClaude } from './adaptadoresagente'
import { REVISION_CREATIVA } from '../shared/modoagente'
import { PLANOS_TOMA, pedidoDeToma } from '../shared/tomasimagen'
import { gastoDeError, type PeticionTurno, type ResultadoTurno } from './turnoagente'
import {
  conHerramientas,
  conModelo,
  HERRAMIENTAS_REVISOR,
  modeloParaRol,
  NIVEL_DIRECTOR,
  NIVEL_REVISOR,
  resumirMedicion,
  ROLES,
  rolesActivos,
  seccionesDe,
  validarDevolucion,
  validarDireccion,
  type DatosRol,
  type Direccion,
  type NivelEquipo,
  type RolEquipo,
  type RegistroTurno
} from '../shared/equipo'

/**
 * Modo equipo (Beta). Un director reparte el trabajo, los especialistas hacen su parte en `receta.json` (uno tras otro) y
 * un revisor arma, mira y entrega. Obsicut coordina con código: los agentes solo se pasan archivos en `trabajo/equipo/`.
 * Solo Claude Code (tiene niveles de modelo, sesión y lista de herramientas). Si algo falla, quien llama sigue con el
 * agente único de siempre. Todo el modo vive aquí, en shared/equipo.ts y en una línea de `pasoHacer`.
 */

const dirEquipo = (trabajo: string): string => join(trabajo, 'equipo')

/** Apunta un turno en `trabajo/equipo/medicion.jsonl` (también el del agente único, para comparar). */
/** Apunta el turno; devuelve si quedó apuntado (sin registro el trabajo sigue igual). */
export function registrarTurno(trabajo: string, reg: RegistroTurno): boolean {
  try {
    mkdirSync(dirEquipo(trabajo), { recursive: true })
    appendFileSync(join(dirEquipo(trabajo), 'medicion.jsonl'), `${JSON.stringify(reg)}\n`, 'utf8')
    return true
  } catch {
    return false
  }
}

export function leerMedicion(trabajo: string): RegistroTurno[] {
  try {
    return readFileSync(join(dirEquipo(trabajo), 'medicion.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as RegistroTurno)
  } catch {
    return []
  }
}

/** Aparta de salida/ lo que el equipo dejó desde `desde`, para que el agente único no lo recupere como entrega. */
export function apartarSalidaDelEquipo(trabajo: string, desde: number): void {
  const salida = join(trabajo, 'salida')
  try {
    const nuevos = readdirSync(salida).filter((n) => {
      try {
        // Solo los videos: las imágenes y demás recursos de salida/ los sigue usando la receta.
        return /\.(mp4|mov|webm|mkv|m4v)$/i.test(n) && statSync(join(salida, n)).isFile() && statSync(join(salida, n)).mtimeMs >= desde - 2000
      } catch {
        return false
      }
    })
    // Las imágenes que quedan sirven a la receta, pero no son una entrega: se anotan para que
    // la recuperación automática no las tome como si lo fueran.
    const conservados = readdirSync(salida).filter((n) => {
      try {
        return /\.(png|jpe?g|webp)$/i.test(n) && statSync(join(salida, n)).isFile() && statSync(join(salida, n)).mtimeMs >= desde - 2000
      } catch {
        return false
      }
    })
    if (conservados.length) {
      mkdirSync(dirEquipo(trabajo), { recursive: true })
      writeFileSync(join(dirEquipo(trabajo), 'conservados.json'), JSON.stringify(conservados), 'utf8')
    }
    if (!nuevos.length) return
    const aparte = join(salida, 'descartado-equipo')
    mkdirSync(aparte, { recursive: true })
    for (const n of nuevos) renameSync(join(salida, n), join(aparte, n))
  } catch {
    // Sin salida/ no hay nada que apartar.
  }
}

export interface ContextoEquipo {
  trabajo: string
  /** El comando base de Claude Code, como está en Ajustes. */
  base: string
  /** El pedido con su contexto (formato, duración, voz, medios), el mismo que lee el agente único. */
  pedido: string
  /** El plan que aprobó el usuario. */
  plan?: { entendi: string; pasos: string[] }
  /** La conversación del plan: el director la retoma (ya vio los archivos). */
  sesionPlan?: string
  /** Lo que ya llevaba gastado esa conversación (lo guardó la creación): base del registro del director si el anterior no tiene `sesion`. */
  costoPlan?: number
  /** El usuario eligió un modelo para esta tarea: se respeta en todos los pasos. */
  modeloFijo: boolean
  preferirSonnet?: boolean
  onLinea: (t: string) => void
  /** Lanza un turno de Claude Code (con el control de parada y de límite de uso de quien llama). */
  lanzar: (p: Pick<PeticionTurno, 'base' | 'prompt' | 'sesion' | 'ordenFinal'>) => Promise<ResultadoTurno>
  /** Reglas del manual que solo le tocan a un rol: la voz elegida y el audio subido (guion), y qué se puede generar y a qué costo (escenas). */
  reglas?: Partial<Record<RolEquipo, string>>
  /** El pedido habla de copiar la edición de un video y hay videos adjuntos: un analista busca cuál es la referencia. */
  buscarReferencia?: boolean
  /** Ya hay una entrega válida (resultado.json y un archivo nuevo). */
  entregaLista: () => boolean
}

const leer = (ruta: string): string => {
  try {
    return readFileSync(ruta, 'utf8')
  } catch {
    return ''
  }
}

function leerJson(ruta: string): unknown {
  try {
    return JSON.parse(leer(ruta).replace(/^﻿/, ''))
  } catch {
    return null
  }
}

async function turno(ctx: ContextoEquipo, paso: string, nivel: NivelEquipo, herramientas: string[] | 'todas', prompt: string, sesion?: string): Promise<ResultadoTurno> {
  const modelo = modeloParaRol(nivel, ctx.modeloFijo, ctx.preferirSonnet)
  const t0 = Date.now()
  // Al retomar la conversación del plan, Claude Code informa el acumulado: lo que ya llevaba es la base (como en el agente único).
  const antes = sesion && sesion === ctx.sesionPlan && ctx.costoPlan !== undefined ? { costoAntes: ctx.costoPlan } : {}
  try {
    const r = await ctx.lanzar({
      base: modelo ? conModelo(ctx.base, modelo) : ctx.base,
      prompt,
      ...(sesion ? { sesion } : {}),
      ordenFinal: (c) => (herramientas === 'todas' ? conHerramientas(c, permitidasClaude(), false) : conHerramientas(c, herramientas))
    })
    const id = r.sesion ?? sesion
    registrarTurno(ctx.trabajo, { ts: t0, paso, agente: 'claude', ...(modelo ? { modelo } : {}), ms: Date.now() - t0, ...(r.costoUsd !== undefined ? { costoUsd: r.costoUsd } : {}), ...(r.soloTurno ? { soloTurno: true } : {}), ...(r.contexto ? { contexto: r.contexto } : {}), ...(id ? { sesion: id } : {}), ...antes, ok: true })
    return r
  } catch (e) {
    // Si el agente informó su costo antes de fallar, cuenta igual (puede haber dejado la entrega).
    const g = gastoDeError(e)
    const id = g.sesion ?? sesion
    registrarTurno(ctx.trabajo, { ts: t0, paso, agente: 'claude', ...(modelo ? { modelo } : {}), ms: Date.now() - t0, ...(g.costoUsd !== undefined ? { costoUsd: g.costoUsd } : {}), ...(g.soloTurno ? { soloTurno: true } : {}), ...(id ? { sesion: id } : {}), ...antes, ok: false })
    throw e
  }
}

const FORMATO_DIRECCION = `{"idea": "tono, ritmo y sensación del video en 4 a 8 líneas, con tus palabras",
 "encargos": {"guion": "…", "escenas": "…", "textos": "…", "sonido": "…"}}`

function promptDirector(ctx: ContextoEquipo, hayRef: boolean): string {
  const plan = ctx.plan ? `\nEL PLAN QUE EL USUARIO APROBÓ:\n${ctx.plan.entendi}\n${ctx.plan.pasos.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n` : ''
  return `Eres el DIRECTOR de un equipo que hace este video: un especialista de guion y voz, uno de escenas y animación, uno de textos y uno de sonido. Tú no haces el video: lo dejas claro para que cada uno haga su parte y todo se sienta de una sola mano.
${ctx.sesionPlan ? 'Ya miraste los archivos y apuntaste en notas.md: no lo repitas.' : 'Mira vistazo/LEEME.txt y notas.md si existen; no abras los originales pesados.'}

${ctx.pedido}
${plan}
${hayRef ? `El analista dejó la receta de la referencia en \`equipo/referencia.md\`: léela y reparte cada parte en el encargo de quien le toca (los especialistas leerán su sección).\n` : ''}
Escribe \`equipo/direccion.json\` (UTF-8 sin BOM) con este formato y nada más:
${FORMATO_DIRECCION}
- «idea»: respeta la visión del usuario y concreta la intención, el ritmo y el lenguaje de movimiento. Traslada los tiempos, textos, colores y exclusiones exactos al encargo correspondiente.
- Cada encargo: de 2 a 5 líneas, lo que ese especialista decide y entrega, con lo que necesita de los otros (por ejemplo, las escenas se ajustan a la duración de cada frase de la voz).
- Deja el encargo vacío ("") en el rol que no hace falta: «guion» solo si el video va sin voz (si el usuario trajo su narración, «guion» la coloca y la sincroniza, sin generar otra voz); «sonido» si no lleva música ni efectos; «textos» si no lleva rótulos ni subtítulos. «escenas» siempre se llena.
${HERRAMIENTAS_DEL_EQUIPO}
${EL_EDITOR_ENTERO}
Copia también la idea a \`direccion.md\`. No hagas el video ni lances renders. Termina diciendo en una línea cómo lo ves.`
}

const EL_EDITOR_ENTERO = `EL EDITOR LO SABE TODO, Y EL EQUIPO TAMBIÉN: sois un equipo de edición y animación profesional, no un montador de fotos con zoom. Los especialistas tienen toda la edición del editor de Recorte (\`kit/EDITOR.md\`, desde la clave \`editor\` de la receta): fotogramas clave de posición, tamaño, giro y opacidad con curva en clips, textos y capas; animaciones de entrada y de salida de los textos (de borroso a nítido, palabra a palabra, letras que se juntan, golpe…); zoom y cámara con la curva que haga falta (un golpe que frena, uno parejo, un paneo); rampas de velocidad; transiciones; color y looks; capas de ajuste; filtros; chroma; sonido fino. Piensa en TODOS los conceptos de edición y animación que el video pide y encárgalos con precisión: qué hace la cámara en cada escena y con qué curva, cómo entra y sale cada texto y si crece con la cámara, qué respira, qué se acelera. Si algo que el video necesita no existe en el kit ni en el editor, el especialista lo CREA (código propio, editable por el usuario); nunca se cambia por algo más simple. Con una referencia que copiar, copiar es ser fiel: cada toma, cada zoom y cada animación de texto con sus números (están en \`equipo/referencia.md\`).
`

/**
 * Lo que de verdad pueden hacer los especialistas, para que el director pida lo que existe y diga por qué camino.
 * Los especialistas trabajan con el kit de la carpeta; las herramientas de Obsicut por MCP no les llegan: lo equivalente
 * (tomas, editar imagen, cámara, efecto) es de «escenas», con los comandos del kit.
 */
const HERRAMIENTAS_DEL_EQUIPO = `LO QUE PUEDE HACER CADA ESPECIALISTA (pide solo esto; tú no lo ejecutas, lo encargas con el camino concreto):
- Escenas y animación: reutilizar lo ya generado en \`medios/\` (clips e imágenes) y montarlo en otro orden o con otros tiempos; pedir una IMAGEN nueva (\`kit.py imagen\`, con \`--ref\` de las fotos del usuario) para otra posición, ángulo o plano de lo mismo; pedir CLIPS a Flow (\`kit.py medios\`: cuestan créditos); dar movimiento de cámara a una foto (zoom, desplazamiento, temblor), capas con profundidad y animar piezas recortadas sin créditos.
- Textos: títulos en textos de la receta con fuente y animación, iconos aparte, subtítulos, gráficos compuestos editables (\`kit.py grafico\`) y letras.
- Guion y voz; sonido y música.
- Lo generativo de Obsicut lo tiene el especialista de escenas por el kit (el MCP de Obsicut no llega al equipo, pero esto es lo mismo): TOMAS (\`kit.py tomas <imagen> --planos …\`: otros planos de la misma escena con Nano Banana 3), EDITAR UNA IMAGEN (\`kit.py editar-imagen <imagen> "<cambio>"\`: solo lo pedido, lo demás igual), CÁMARA sobre una imagen (\`kit.py clip "<escena>" --ref <imagen> --camara orbita|acercar|alejar|paneo-izquierda|paneo-derecha|subir|bajar|dron|fija\`), EFECTO sobre un video que ya existe (\`kit.py clip "<cambio>" --efecto --video <clip>\`: Omni, cuesta créditos), PIEZAS SIN FONDO (\`--recorte\`) y capas (\`kit.py separar\`).
- En el encargo de «escenas», di para cada escena por qué camino va: reutilizar, mover la cámara, imagen nueva o clip nuevo. Si un cambio exige un clip nuevo, dilo, y nunca pidas más clips ni gastes más de lo que el usuario aprobó (lo que aprobó manda).
`

function promptAnalista(ctx: ContextoEquipo): string {
  return `Eres el ANALISTA DE REFERENCIA de un equipo que hace un video. El usuario pide copiar la FORMA de la edición de un video (su ritmo, textos, color, cierre), nunca su contenido (sus imágenes, su música, su marca).

${ctx.pedido}

0. Busca cuál de los videos de \`entrada/\` (mira \`vistazo/LEEME.txt\`) es la referencia: el que el usuario señala como ejemplo («como este», «igual que»); el material del usuario no lo es. Si ninguno lo es, escribe \`equipo/referencia.md\` con solo «(sin referencia)» y termina.
1. Lee la habilidad \`habilidades/copiar-un-video/HABILIDAD.md\` si existe, y analiza la referencia: \`python kit/kit.py analizar entrada/<referencia> --referencia\` (local y gratis). Si solo se pide ritmo o cámara omite --referencia. Indica al director qué recursos se recuperan para no duplicarlos. MIRA las imágenes que deja en \`analisis/\` (la hoja general, las tiras de las tomas largas, los textos de cerca, el cierre).
2. Compara fotogramas cercanos al inicio, mitad y fin de los efectos. Anota si hay volumen 3D, trayectorias de partículas, reflejos y aceleración de cámara. Para cotejar un efecto breve, usa python kit/kit.py comparar-efecto VIDEO REFERENCIA --desde T --desde-ref R --duracion S y mira la hoja. Copia solo lo que el usuario pide de ella (si dice «igualito», todo; si dice «el ritmo», eso). Lo que la referencia hace mal no se copia.
3. Escribe \`equipo/referencia.md\` (UTF-8 sin BOM). La primera línea es «archivo: entrada/<la referencia>». Luego UNA sección por especialista, concreta y con lo medido, sin adornos:
## Guion y voz
(cómo habla, ritmo de las frases, si abre con pregunta o gancho hablado)
## Escenas y animación
(duración de las tomas y cómo cambia, gancho de los primeros segundos, qué entra y cómo, transiciones (el tipo y la duración de cada corte, de la columna «entra con» de \`tomas.md\`, para ponerlos en la receta como transiciones del editor), color y luz. LA CÁMARA POR TOMA, CON NÚMEROS: copia de \`analisis/<nombre>/tomas.md\` y de \`analisis.json\` el zoom total de cada toma, su forma (golpe al principio y se frena, o parejo) con la curva \`curva_zoom\`, y el paneo. Mira las tiras y escribe también lo que los números no dicen: qué queda en cuadro al inicio y al final de cada toma, si el movimiento acompaña a un objeto, si los textos crecen o se mueven con la cámara)
## Textos y subtítulos
(dónde van, tamaño respecto al cuadro, letra y su parecido en Google Fonts, colores, sombra o caja; LA ANIMACIÓN DE CADA TEXTO TAL COMO LA VES en las tiras de \`tomas/toma-NN-texto-tira.jpg\`: si entra de borroso a nítido, palabra a palabra, subiendo, de golpe…, cuánto dura y si crece, se mueve o se desvanece; cierre con su texto)
## Sonido y música
(tempo, si corta en el golpe, efectos en los cortes)
Después de cada parte, traduce lo que viste a operaciones del editor cuando existan (lee \`kit/EDITOR.md\`: por ejemplo «texto de borroso a nítido» es la animación «desenfoque», y un zoom con golpe son claves con la curva «frena»), para que el especialista las escriba tal cual. Si algo de la referencia no lo hace ni el kit ni el editor, anótalo como «hay que crearlo». No hagas el video. Termina en una línea.`
}

function promptEspecialista(ctx: ContextoEquipo, rol: DatosRol, idea: string, encargo: string, extra = '', hayRef = false): string {
  const deRef = hayRef ? seccionesDe(leer(join(ctx.trabajo, 'equipo', 'referencia.md')), [rol.nombre]) : ''
  const receta = seccionesDe(leer(join(ctx.trabajo, 'kit', 'RECETA.md')), rol.secciones)
  const hechas = ['guion', 'escenas', 'textos', 'sonido'].filter((x) => existsSync(join(dirEquipo(ctx.trabajo), `${x}.md`)))
  return `Eres el especialista de «${rol.nombre}» en un equipo que hace un video. Hablas en español y trabajas en esta carpeta.

LA IDEA DEL DIRECTOR (todos la comparten):
${idea}

TU ENCARGO:
${encargo}
${extra}${ctx.reglas?.[rol.id] ? `\nLO QUE EL USUARIO ELIGIÓ Y CUÁNTO SE PUEDE GASTAR (del manual; mandan sobre todo lo demás):\n${ctx.reglas[rol.id]}\n` : ''}${deRef ? `\nLA REFERENCIA QUE SE COPIA (solo tu parte; copia la forma, nunca su contenido):\n${deRef}\n` : ''}
${ctx.pedido}

CÓMO TRABAJAS
- Tu parte vive en \`receta.json\`. Cambia SOLO estas claves: ${rol.claves.join(', ')}. Lo de los demás se queda tal cual (los otros especialistas lo completan; si ya hay algo suyo, léelo y ajústate).
${rol.id === 'escenas' || rol.id === 'textos' ? '- Puedes añadir entradas a biblioteca.guardar e insertar en receta.json para tus capas y textos. Conserva las entradas ajenas y comprueba los índices finales.' : ''}
- Conserva las indicaciones precisas del usuario. Si un efecto básico queda corto, diseña su recorrido mediante claves o código propio y separa cada elemento editable.
- Si \`receta.json\` no existe, créala con lo mínimo (ancho, alto, fps, duracion, salida «salida/final.mp4») y tus claves.
- NO armes el video final ni lances renders: lo arma el revisor. Para comprobar tu parte puedes sacar fotogramas con \`python kit/kit.py armar receta.json --prueba 1,3,5\`.
${rol.id === 'escenas' ? `- OTRO PLANO DE CÁMARA DE UNA IMAGEN (si el usuario permitió generar imágenes): \`python kit/kit.py imagen "<texto>" --ref <la imagen>\` con un texto como este, cambiando solo el plano. Planos que ya conoce Obsicut: ${PLANOS_TOMA.map((x) => x.nombre).join(', ')}. Texto de ejemplo: «${pedidoDeToma('un plano cenital', '')}»\n` : ''}- Ya hay trabajo de: ${hechas.length ? hechas.join(', ') : 'nadie todavía'} (mira \`equipo/*.md\` si te sirve).
- TODO EL EDITOR ES TUYO: además de las piezas de la receta puedes usar la clave \`editor\` (operaciones del editor: claves con curva, animaciones de texto, cámara y zoom, rampas…). Mira \`kit/EDITOR.md\` y lee solo los temas que uses; \`revision/inventario.txt\` (lo deja \`armar --prueba\`) te dice la numeración de clips, textos y capas: léela DESPUÉS de tu último cambio a la receta y vuelve a leerla si algo cambió. Si falta algo que el video necesita, NUNCA lo entregues como un video o una imagen ya hecha encima (el usuario no podría cambiarlo y en el editor se ve distinto): acércate con lo editable (textos, gráficos, capas con animar o claves, piezas) y escribe en tu nota «Falta en el editor: …» (lee «Si falta algo en el editor» en \`kit/RECETA.md\`).
${rol.id === 'escenas' || rol.id === 'textos' ? '- Con una referencia, copiar es ser fiel: usa los números de la referencia (zoom, forma del movimiento, tiempos, tamaño y animación de cada texto) y comprueba con \`python kit/kit.py armar receta.json --prueba …\` que tu parte se ve como ella.\n' : ''}- Al terminar escribe \`equipo/${rol.id}.md\` con 2 o 3 líneas: qué dejaste y qué necesita saber el siguiente. Archivos de texto en UTF-8 SIN BOM.
- \`AGENTS.md\` es el manual completo; léelo solo si te falta algo. Lo tuyo del kit, aquí:

${receta || '(lee kit/RECETA.md)'}`
}

function promptRevisor(ctx: ContextoEquipo, idea: string, segunda: boolean, referencia: string | null): string {
  return `Eres el REVISOR de un equipo que hizo este video. Tu parte: armarlo, mirarlo y entregarlo.

LA IDEA DEL DIRECTOR:
${idea}

${ctx.pedido}

1. Arma el video EN PRIMER PLANO y espera a que acabe: \`python kit/kit.py armar receta.json\`.
2. Míralo en pequeño: \`revision/hoja-final.jpg\` y, si hace falta, unos pocos fotogramas con \`--prueba\`. Comprueba que se vea lo que se pidió, que la voz y las escenas coincidan, que ningún texto se corte y que el audio suene.
${REVISION_CREATIVA}
${referencia ? `2b. Compáralo con la referencia: \`python kit/kit.py revisar salida/<tu video> --referencia ${referencia}\` y abre lo que deja en \`revision/\` (tu video al lado de la referencia, cortes por segundo, tramos vacíos). Mira \`equipo/referencia.md\`: ¿se parece en ritmo, textos, color, transiciones y cierre, con el contenido del usuario? Comprueba solo lo que se pidió replicar y conserva los cambios expresos del usuario.
2c. COMPÁRALO TOMA POR TOMA, CON NÚMEROS (no a ojo): \`python kit/kit.py comparar salida/<tu video> ${referencia}\` y lee \`revision/comparar-tomas.md\`: la cámara de cada toma (zoom total y su forma: golpe o parejo), el paneo, el texto, el encuadre y la duración, contra los del original. Cada diferencia en lo que el usuario pidió copiar es un fallo: no entregues una copia «parecida». Mira también las tiras de cortes de \`revision/\` para ver las animaciones de los textos y el movimiento. Antes de entregar, di en tu resumen qué tomas siguen distintas y por qué.\n` : ''}3. Si algo falla y es un ajuste (un texto, un tiempo, un zoom, la entrada de un texto), arréglalo tú en \`receta.json\`, con la clave \`editor\` si hace falta (\`kit/EDITOR.md\`; la numeración, en \`revision/inventario.txt\`), y vuelve a armar y a comparar.
${segunda ? '4. Ya hubo una vuelta con el especialista: no devuelvas más; deja la mejor versión.' : '4. Si el problema es de fondo y le toca a UN especialista (guion, escenas, textos o sonido), NO entregues: escribe `equipo/devolucion.json` con {"rol": "escenas", "nota": "qué cambiar, concreto"} y termina.'}
5. Si está bien, entrega: lee en AGENTS.md los pasos 6 y 7 y escribe \`resultado.json\` como dicen. Termina sin dejar procesos abiertos.`
}

/**
 * Hace el video con el equipo. Devuelve la respuesta del revisor (su resumen) y la conversación del director.
 * Lanza un error si el equipo no llegó a una entrega: quien llama sigue con el agente único.
 */
/** El chat marca los pasos del plan con líneas «PASO n: …»: el equipo las anuncia él, repartidas entre sus fases. */
function anunciadorDePasos(ctx: ContextoEquipo): (fase: number, fases: number) => void {
  const pasos = ctx.plan?.pasos ?? []
  let ultimo = 0
  return (fase, fases) => {
    if (!pasos.length) return
    const n = Math.min(pasos.length, Math.max(1, fases <= 1 ? pasos.length : Math.round(1 + ((fase - 1) / (fases - 1)) * (pasos.length - 1))))
    if (n <= ultimo) return
    ultimo = n
    ctx.onLinea(`PASO ${n}: ${pasos[n - 1]}`)
  }
}

export async function hacerConEquipo(ctx: ContextoEquipo): Promise<{ respuesta: string }> {
  const inicio = Date.now()
  const dir = dirEquipo(ctx.trabajo)
  mkdirSync(dir, { recursive: true })
  for (const f of ['direccion.json', 'devolucion.json']) rmSync(join(dir, f), { force: true })

  // Con una referencia para copiar, un analista la estudia una sola vez y su receta se reparte por rol.
  let hayRef = false
  let refArchivo: string | null = null
  if (ctx.buscarReferencia) {
    rmSync(join(dir, 'referencia.md'), { force: true })
    ctx.onLinea('Equipo (Beta): el analista estudia el video de referencia')
    await turno(ctx, 'analista', NIVEL_DIRECTOR, HERRAMIENTAS_REVISOR, promptAnalista(ctx))
    const ref = leer(join(dir, 'referencia.md'))
    const dicha = /^archivo:\s*(entrada\/[^\s"'`]+)/im.exec(ref)?.[1] ?? null
    // Solo vale un video que de verdad está en entrada/ (no una ruta que se salga de ahí).
    refArchivo = dicha && !dicha.includes('..') && existsSync(join(ctx.trabajo, dicha)) ? dicha : null
    hayRef = ref.trim().length > 40 && refArchivo !== null
    if (!hayRef) ctx.onLinea('El analista no encontró una referencia que copiar: el equipo sigue sin ella')
  }
  const anunciar = anunciadorDePasos(ctx)
  anunciar(1, 3)
  ctx.onLinea('Equipo (Beta): el director piensa cómo lo van a hacer')
  await turno(ctx, 'director', NIVEL_DIRECTOR, HERRAMIENTAS_REVISOR, promptDirector(ctx, hayRef), ctx.sesionPlan)
  const direccion: Direccion | null = validarDireccion(leerJson(join(dir, 'direccion.json')))
  if (!direccion) throw new Error('El director no dejó su dirección (equipo/direccion.json).')

  const activos = rolesActivos(direccion)
  ctx.onLinea(`Equipo (Beta): trabajan ${activos.map((r) => r.nombre).join(', ')}`)
  const fases = activos.length + 2
  const correr = async (rol: DatosRol, extra = '') => {
    ctx.onLinea(`${rol.nombre}: trabajando`)
    await turno(ctx, rol.id, rol.nivel, rol.herramientas, promptEspecialista(ctx, rol, direccion.idea, direccion.encargos[rol.id] ?? '', extra, hayRef))
  }
  for (const [i, rol] of activos.entries()) {
    anunciar(i + 2, fases)
    await correr(rol)
  }
  if (!existsSync(join(ctx.trabajo, 'receta.json'))) throw new Error('El equipo no dejó receta.json.')

  anunciar(fases, fases)
  ctx.onLinea('Revisor: arma el video y lo mira')
  let r = await turno(ctx, 'revisor', NIVEL_REVISOR, HERRAMIENTAS_REVISOR, promptRevisor(ctx, direccion.idea, false, refArchivo))
  const dev = validarDevolucion(leerJson(join(dir, 'devolucion.json')))
  if (dev) {
    // Una devolución válida manda sobre cualquier entrega ya escrita: esa versión no se acepta.
    rmSync(join(dir, 'devolucion.json'), { force: true })
    rmSync(join(ctx.trabajo, 'resultado.json'), { force: true })
    apartarSalidaDelEquipo(ctx.trabajo, inicio)
    // A quien pide el revisor, aunque el director lo hubiera omitido (solo él puede cambiar sus claves).
    const rol = ROLES.find((x) => x.id === dev.rol) ?? activos[0]
    ctx.onLinea(`Revisor: le pide un cambio a ${rol.nombre}`)
    await correr(rol, `\nEL REVISOR PIDE (cambia solo esto, no rehagas lo demás): ${dev.nota}\n`)
    ctx.onLinea('Revisor: arma otra vez y entrega')
    r = await turno(ctx, 'revisor-2', NIVEL_REVISOR, HERRAMIENTAS_REVISOR, promptRevisor(ctx, direccion.idea, true, refArchivo))
  }
  const m = resumirMedicion(leerMedicion(ctx.trabajo))
  if (m.costoUsd > 0) ctx.onLinea(`Equipo (Beta): ${m.turnos} pasos, ${Math.round(m.ms / 60000)} min, ${m.costoUsd.toFixed(2)} USD`)
  if (!ctx.entregaLista()) throw new Error('El revisor no dejó la entrega.')
  writeFileSync(join(dir, 'ultimo.json'), JSON.stringify({ direccion, medicion: m }, null, 1), 'utf8')
  return { respuesta: r.respuesta }
}
