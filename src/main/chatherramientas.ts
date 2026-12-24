import { apuntarTurno } from './uso'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { MensajeChat } from '../shared/chat'
import type { Project } from '../shared/types'
import { leerRespuesta, type TurnoAgente } from './chat'
import { guardar } from './disco'
import { esParado, extraerJson, falloDeAgente, Parado, rechazoPorPolitica } from './ia'
import { ordenCodexConRecorte, ordenConRecorte } from './adaptadoresagente'
import { SesionPerdida, turnoAgente } from './turnoagente'

/**
 * El chat del editor con un agente que trabaja con herramientas (Claude Code): edita el proyecto a través del MCP de
 * Obsicut (ver_proyecto, ver_cuadro, editar_timeline, analizar_video…) mirando y comprobando lo que hace, como un editor.
 * Cada cambio llega al editor al momento y se deshace con Ctrl+Z. Lleva además lo suyo: sus skills, internet y sus MCP.
 * La conversación se retoma de un mensaje al siguiente (su sesión), así no vuelve a leer lo que ya vio.
 * Con una llave de API (que no sabe usar herramientas) el chat sigue como antes: texto → operaciones (chat.ts).
 */

export interface PeticionChatHerramientas {
  proyecto: Project
  historial: MensajeChat[]
  peticion: string
  referencia?: string
  gustos?: string
  /** La orden del agente, como está en Ajustes (con su modelo). */
  base: string
  /** El MCP de Obsicut, tal como corre ahora en la app. */
  mcp: { url: string; contrasena: string }
  /** Su carpeta de trabajo para este proyecto (en los datos de Obsicut). */
  carpeta: string
  /** Lo que puede usar según la caja del chat (imágenes, clips, voz, si pregunta antes), en palabras. */
  permisos?: string
  senal?: AbortSignal
  onPaso?: (texto: string) => void
}

export const INSTRUCCIONES_CHAT_HERRAMIENTAS = (p: Project): string => `Eres el editor de video de Obsicut y trabajas en el chat de su editor, junto al usuario. Hablas en español.
El usuario tiene abierto el proyecto «${p.name}» (id ${p.id}). Lo editas con las herramientas del MCP de Obsicut
(mcp__obsicut__…), siempre con "proyecto": "${p.id}":
- ver_proyecto: sus pistas, medios y lo que se dice. Míralo al empezar (y otra vez solo si cambió algo que no hiciste tú).
- editar_timeline: TODAS las ediciones (cortar, textos, color, capas, sonidos, música, claves, transiciones…). Su
  descripción tiene el índice de operaciones; los campos de cada una, en ayuda_operaciones (por temas: léelos una vez, de
  golpe, p. ej. texto y audio; sin leer el tema de una operación, editar_timeline no cambia nada y te lo devuelve).
  Junta en una llamada lo que va junto.
- ver_proyecto acepta «secciones» (clips, textos, capas, sonido, medios, voz): para volver a mirar solo lo que cambiaste.
- Un retoque puntual se verifica sólo donde cambia. Para texto o capas usa ver_cuadro en los momentos afectados,
  para sonido revisar_audio. Si el pedido es sólo una pregunta, evita renders. Respeta lo bloqueado por el usuario.
- revisar_video analiza la imagen de todo el montaje. Úsalo para la entrega final, revisiones completas o cambios generales de montaje.
  Corrige lo que se vea mal antes de responder.
- crear_animacion: si Obsicut no trae la animación o el gráfico que hace falta, lo diseñas con código (HTML, CSS, GSAP), lo
  miras y lo pones con anadir_pieza.
- 3D: crear_3d hace desde cero lo que el usuario imagine (personajes con animaciones, lugares, objetos, historias enteras con muchas
  tomas y detalle, cualquier estilo) programando con Three.js, sin instalar nada; escena_3d anima una escena sin programar, con esos
  modelos; personajes_3d los lista y trae de un archivo; blender, solo si el usuario lo pide y lo permitió. Sin datos dan su guía: léela antes.
- ver_cuadro: comprueba el cambio visual. Consulta también el antes solo cuando haga falta ubicar la pieza.
- analizar_video: un medio del proyecto toma por toma (cámara, encuadre, fallos, ritmo de la música), con imágenes de todo el video,
  del texto de cerca cuadro a cuadro y del cierre. Para escoger tomas, cortar al ritmo o editar «como» un video que el
  usuario nombre: copia su letra, sus colores, su sombra (o que no tiene), cómo entra cada cosa y su cierre.
- ver_sonidos / buscar_sonidos_ia / crear_sonido / oir_sonido: la biblioteca de efectos de sonido y, si el usuario activó «Sonidos con IA»,
  crear sonidos a medida y escucharlos. Mira la sección «Sonido» de abajo.
- Letras y plantillas de texto: buscar_letra (las 55 libres de Obsicut, o buscar en Google Fonts), traer_letra (baja una letra libre y la guarda para siempre; da su id para "fuente") y
  plantilla_texto (guardar y aplicar el estilo completo de un rótulo, para copiar el texto de un video con letra parecida). Solo letras libres: nada de CapCut ni de pago.
- Mantén voz, música y efectos en piezas independientes. Usa poner_audio por archivo y editar_timeline para mover o ajustar cada pieza. separar_audio desvincula el sonido del vídeo. Una mezcla única necesita los originales para recuperar sus partes.
- Y las demás que necesites: revisar_audio, quitar_fondo, animar_capa, anadir_pieza, poner_audio, transcribir, congelar_cuadro,
  estabilizar_clip, seguir_zona (una zona tapada que sigue lo que tapa), pegar_a_superficie (una capa pegada a una pared o un cartel que lo sigue en perspectiva), cargar_lut… Las operaciones de editar_timeline cubren también el chroma key
  (croma), difuminar o tapar zonas (tapar), rampas de velocidad, capas de ajuste, marcadores, el color por zonas y el audio fino (ecualizador, voz, compresor).
Lo que cambias aparece al momento en su editor y él lo deshace con Ctrl+Z.

Cómo trabajar:
- Haz lo que pide, ni más ni menos, y compruébalo.
- Lo que pida el usuario manda siempre; los consejos de estilo (ayuda_operaciones, tema «estilo») son una base, no una receta. Si es una pregunta, contéstala sin editar nada.
- Si el pedido es ambiguo y equivocarte sería caro (borrar mucho, rehacer el montaje), pregunta antes de editar.
- Este turno sólo accede al proyecto abierto. Exporta únicamente si el usuario lo pide. Lo que gasta
  créditos o cuota (voz nueva, clips de Flow) te devuelve primero su costo: pregúntale al usuario y no lo confirmes tú.
- Tus skills, internet y tus otros MCP también valen si ayudan al video.
- Para un diseño original parte de lo que ocurre en el material, la intención y el encargo actual. Los gustos orientan las decisiones abiertas. Si falta una herramienta explica qué aportaría y ofrece una opción local. Consulta antes de proponer gastos externos.
- Si encaja, usa biblioteca_visual con ver y buscar por nombre o etiqueta. Inserta con rotulos para cambiar los textos sin perder el movimiento. Guarda las composiciones originales reutilizables con nombre y etiquetas, sin incluir tomas privadas.
- Trabaja rápido: no repitas lo que ya viste ni mires cuadros que no necesitas.

Sonido (cuando el usuario pide sonidos, ambientar o «hazlo con efectos»; no los pongas si no los pidió):
Los sonidos genéricos y repetidos son lo que más le molesta a un editor de verdad. Para evitarlo, antes de poner nada:
1. Haz el mapa de momentos clave del video con ver_proyecto (lo que se dice y los tiempos): el arranque o gancho, cada cambio de tema,
   las cifras o datos que deben pegar, cuando aparece un logo, un título o una imagen importante, y el remate. Anótalos con su segundo.
2. Decide qué pide CADA momento (un golpe grave para una cifra, un «pop» ligero para un ícono, un aire que sube hacia el corte, un
   ambiente bajo en toda una escena, o nada). Un sonido por momento como mucho; en la mayoría de los cortes, ninguno.
3. Elige de ver_sonidos el que encaja con ese momento, no el primero que suena parecido. Si ninguno encaja y «Sonidos con IA» está
   activo, créalo a medida (buscar_sonidos_ia con palabras en inglés → crear_sonido), escúchalo con oir_sonido y rehazlo (otra
   «variante» u otro «pedido») si no suena a lo que querías. Los que creas quedan en la biblioteca: la próxima vez ya los tienes.
   Si «Sonidos con IA» no está activo y los de Obsicut no alcanzan, dilo en una línea (se activa en Ajustes → Herramientas de video).
4. No repitas el mismo sonido para momentos distintos ni en cada corte: alterna (pop y pop-alto, otro golpe), baja el volumen de
   los repetidos, y no uses whoosh en todas las transiciones. Con voz encima, volumen 0.3–0.5; los ambientes, 0.3.
5. Al terminar, di en pocas líneas qué sonido pusiste en cada momento y por qué; si quedó pesado, quita antes que añadir.

Si NO tienes las herramientas de Obsicut (no ves ver_proyecto ni editar_timeline, ni buscándolas), no inventes nada:
responde solo {"sin_herramientas": true}.

Al terminar, responde SOLO con este JSON (sin markdown):
{"mensaje": "lo que hiciste o tu respuesta, en 1-3 frases para el usuario", "propuestas": ["hasta 3 siguientes pasos cortos, en sus palabras"], "aprendido": ["gustos del usuario que duran más allá de este video, si dijo alguno"]}`

function conversacion(historial: MensajeChat[]): string {
  return historial
    .slice(-12)
    .map((m) => `${m.rol === 'usuario' ? 'Usuario' : 'Tú'}: ${m.texto}${m.cambios?.length ? ` [aplicado: ${m.cambios.join('; ')}]` : ''}`)
    .join('\n')
}

/** Los agentes del chat con herramientas: los que saben recibir el MCP de Obsicut. */
export const AGENTES_CHAT_HERRAMIENTAS = ['claude', 'codex', 'kimi', 'opencode', 'gemini', 'antigravity', 'muse']

/**
 * Le da a cada agente el MCP de Obsicut a su manera, solo en su carpeta de trabajo del chat (no toca su configuración
 * de siempre): Claude Code y Codex en la orden; Kimi Code, OpenCode y Gemini CLI con su archivo de proyecto.
 */
export function conectarMcp(agente: string, carpeta: string, mcp: { url: string; contrasena: string }): { ordenFinal?: (c: string) => string; entorno?: Record<string, string> } {
  const cabeceras = { Authorization: `Bearer ${mcp.contrasena}` }
  switch (agente) {
    case 'claude': {
      const archivo = join(carpeta, 'obsicut-mcp.json')
      guardar(archivo, JSON.stringify({ mcpServers: { obsicut: { type: 'http', url: mcp.url, headers: cabeceras } } }))
      return { ordenFinal: (c) => ordenConRecorte(c, archivo) }
    }
    case 'codex':
      // La contraseña va por una variable de entorno (no en la orden, que queda en los registros).
      return { ordenFinal: (c) => ordenCodexConRecorte(c, mcp.url), entorno: { RECORTE_MCP_TOKEN: mcp.contrasena } }
    case 'kimi':
      mkdirSync(join(carpeta, '.kimi-code'), { recursive: true })
      guardar(join(carpeta, '.kimi-code', 'mcp.json'), JSON.stringify({ mcpServers: { obsicut: { url: mcp.url, headers: cabeceras } } }, null, 2))
      return {}
    case 'muse':
      // Muse Code lee el `.mcp.json` del proyecto con el formato de Claude; la contraseña va por el entorno.
      guardar(join(carpeta, '.mcp.json'), JSON.stringify({ mcpServers: { obsicut: { type: 'http', url: mcp.url, headers: { Authorization: 'Bearer ${RECORTE_MCP_TOKEN}' } } } }, null, 2))
      return { entorno: { RECORTE_MCP_TOKEN: mcp.contrasena } }
    case 'opencode':
      guardar(join(carpeta, 'opencode.json'), JSON.stringify({ $schema: 'https://opencode.ai/config.json', mcp: { obsicut: { type: 'remote', url: mcp.url, headers: cabeceras, enabled: true } } }, null, 2))
      return {}
    case 'gemini':
      mkdirSync(join(carpeta, '.gemini'), { recursive: true })
      guardar(join(carpeta, '.gemini', 'settings.json'), JSON.stringify({ mcpServers: { obsicut: { httpUrl: mcp.url, headers: cabeceras, trust: true } } }, null, 2))
      return {}
    default:
      return {}
  }
}

export async function turnoChatHerramientas(p: PeticionChatHerramientas & { agente: string }): Promise<TurnoAgente & { sinHerramientas?: boolean }> {
  mkdirSync(p.carpeta, { recursive: true })
  const conexion = conectarMcp(p.agente, p.carpeta, p.mcp)
  // La sesión del chat de este proyecto: se retoma mientras la conversación siga (un chat nuevo empieza otra).
  const archivoSesion = join(p.carpeta, `sesion-${p.agente}.json`)
  let sesion: string | undefined
  if (p.historial.length) {
    try {
      sesion = (JSON.parse(readFileSync(archivoSesion, 'utf8')) as { sesion?: string }).sesion
    } catch {
      sesion = undefined
    }
  }
  const pedido = [
    p.gustos ? `${p.gustos}\n` : '',
    p.permisos ? `LO QUE PUEDES USAR (lo eligió el usuario en la caja del chat; respétalo):\n${p.permisos}\n` : '',
    p.referencia ? `DÓNDE ESTÁ EL USUARIO EN EL EDITOR: ${p.referencia}` : '',
    `PETICIÓN DEL USUARIO: ${p.peticion}`
  ]
    .filter(Boolean)
    .join('\n')
  const completo = `${INSTRUCCIONES_CHAT_HERRAMIENTAS(p.proyecto)}\n\n${p.historial.length ? `CONVERSACIÓN HASTA AHORA\n${conversacion(p.historial)}\n\n` : ''}${pedido}`
  // Antigravity no es un programa de línea de comandos: habla ACP, y el MCP de Obsicut va al abrir su sesión.
  const lanzar = async (conSesion: string | undefined): Promise<{ respuesta: string; sesion?: string }> => {
    if (p.agente === 'antigravity') {
      const [{ trabajarAntigravity }, { opcionesAntigravity }] = await Promise.all([import('./antigravity'), import('./modelos')])
      const inicioTurno = Date.now()
      let idSesion: string | undefined
      const prompt = conSesion ? `${pedido}\n\n(Sigue en el proyecto ${p.proyecto.id}. Para un retoque puntual comprueba solo la zona afectada con ver_cuadro. Reserva revisar_video para cambios amplios o una revisión final. Responde con el mismo JSON.)` : completo
      const respuesta = await trabajarAntigravity(
        prompt,
        p.carpeta,
        (t) => p.onPaso?.(t),
        p.senal,
        30 * 60_000,
        [],
        { ...opcionesAntigravity(p.base), ...(conSesion ? { sesion: conSesion } : {}), alSesion: (id) => { idSesion = id } },
        undefined,
        [{ nombre: 'obsicut', url: p.mcp.url, cabeceras: { Authorization: `Bearer ${p.mcp.contrasena}` } }]
      ).catch((e: unknown) => {
        if (e instanceof Parado || e instanceof SesionPerdida) throw e
        throw new Error(falloDeAgente(p.base, e instanceof Error ? e.message : String(e)))
      })
      apuntarTurno('antigravity', Date.now(), inicioTurno)
      return { respuesta, ...(idSesion ? { sesion: idSesion } : {}) }
    }
    return turnoAgente({
      base: p.base,
      cwd: p.carpeta,
      // Retomando, el agente ya tiene las instrucciones y la conversación: basta lo nuevo.
      prompt: conSesion ? `${pedido}\n\n(Sigue en el proyecto ${p.proyecto.id}. Para un retoque puntual comprueba solo la zona afectada con ver_cuadro. Reserva revisar_video para cambios amplios o una revisión final. Responde con el mismo JSON.)` : completo,
      sesion: conSesion,
      onLinea: (t) => p.onPaso?.(t),
      senal: p.senal,
      timeoutMs: 30 * 60_000,
      ...conexion
    })
  }
  try {
    let r
    try {
      r = await lanzar(sesion)
    } catch (e) {
      if (!(e instanceof SesionPerdida) || !sesion) throw e
      r = await lanzar(undefined)
    }
    if (r.sesion) guardar(archivoSesion, JSON.stringify({ sesion: r.sesion }))
    // No vio las herramientas de Obsicut (su versión no lee el MCP así): el chat sigue en modo texto.
    if (/"sin_herramientas"\s*:\s*true/.test(r.respuesta)) return { ok: false, mensaje: '', operaciones: [], sinHerramientas: true }
    // Solo si no trae su JSON: una respuesta correcta que menciona esas palabras no es un rechazo.
    const tieneJson = (() => {
      try {
        extraerJson(r.respuesta)
        return true
      } catch {
        return false
      }
    })()
    const rechazo = r.respuesta.length < 1500 && !tieneJson ? rechazoPorPolitica(r.respuesta) : null
    if (rechazo) return { ok: false, mensaje: '', operaciones: [], error: rechazo }
    const turno = leerRespuesta(r.respuesta)
    // Las ediciones ya las hizo por el MCP (y llegaron al editor): las operaciones del JSON no se aplican otra vez.
    return { ...turno, operaciones: [] }
  } catch (error) {
    if (esParado(error)) return { ok: false, mensaje: '', operaciones: [], parado: true }
    return { ok: false, mensaje: '', operaciones: [], error: error instanceof Error ? error.message : String(error) }
  }
}
