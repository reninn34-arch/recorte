import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Creacion } from '../shared/creacion'
import { estiloPorId, PREFIJO_CATALOGO } from '../shared/estilos'
import { carpetaEstiloCatalogo } from './estiloscatalogo'
import { traerModelos } from './modelos3d'

/** Los agentes que programan Three.js con soltura: a ellos se les deja la pieza libre del director. */
const PROGRAMAN_3D = new Set(['claude', 'codex'])

/**
 * Los estilos del catálogo que traen director (su carpeta tiene `kit.js` y `director.json`): el agente no programa la
 * escena, escribe `escena.json` y `motor3d/director/hacer.mjs` pone el oficio del estilo. Así sale bien con cualquier
 * agente. Vacío si el estilo no tiene director.
 */
export function seccionDirector(c: Pick<Creacion, 'estilo' | 'formato'>, trabajo: string, agente?: string, narracion = false): string {
  if (!c.estilo?.startsWith(PREFIJO_CATALOGO)) return ''
  const id = c.estilo.slice(PREFIJO_CATALOGO.length)
  const carpeta = carpetaEstiloCatalogo(id)
  if (!carpeta || !existsSync(join(carpeta, 'kit.js')) || !existsSync(join(carpeta, 'director.json'))) return ''
  const visto = estiloPorId(c.estilo)
  // el nombre de su tarjeta (sin el catálogo registrado, el del id)
  const estilo = { nombre: visto.id === c.estilo ? visto.nombre : id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, ' ') }
  let modelos: string[] = []
  try {
    traerModelos(trabajo)
    modelos = readdirSync(join(trabajo, 'modelos-3d')).filter((n) => existsSync(join(trabajo, 'modelos-3d', n, 'modelo.js')))
  } catch {
    // sin biblioteca: los objetos se arman con partes
  }
  const formato = c.formato === 'horizontal' ? '16:9' : '9:16'
  return `## Cómo se hace «${estilo.nombre}»: con el director (NO programes la escena)
Este estilo tiene director. Tú escribes \`escena.json\` (qué cosas salen y qué pasa en cada momento) y
\`node motor3d/director/hacer.mjs escena.json\` pone todo el oficio del estilo: material, luz, cámara, movimiento,
letras, sonido y render. Así sale bien hecho siempre. **Lee \`motor3d/director/LEEME.md\` entero antes de planear**; los
ejemplos están en \`habilidades/estilo-${id}/ejemplos/\`. El video va en \`"estilo": "${id}"\` y \`"formato": "${formato}"\`.

1. **La historia.** Si el usuario trajo su guion o su historia, respétala tal cual. Si solo dio un tema o un título,
   escríbela tú: un gancho en el primer segundo, el problema, la explicación y el cierre. Cada idea es un momento.
2. **La dirección es suya.** Lo que el usuario pida de luz, cámara, lente, colores, ritmo o composición va en
   \`escena.json\` y manda sobre el estilo. Lo que no pida, no lo pongas: el estilo ya lo resuelve bien.
3. \`node motor3d/director/hacer.mjs escena.json --revisa\` hasta que diga ✓ (dice todo lo que falla de una vez).
4. \`node motor3d/director/hacer.mjs escena.json --previa\` y **mira \`previas/hoja.jpg\`** (una imagen por momento): que
   se entienda, que nada tape a nada, que lo importante no quede chico. Corrige y repite.
5. \`node motor3d/director/hacer.mjs escena.json --salida salida/video.mp4\`: el video con su sonido (en primer plano,
   nada de renders en segundo plano). Entrega ese archivo. Dentro de Obsicut lo arma su editor: la escena entra como una
   toma con su sonido y la voz va en su pista. Si Obsicut no responde, el motor lo mezcla solo. No uses \`--sin-editor\`.
${
    narracion
      ? `- **Con la narración del usuario**: \`python kit/kit.py ritmo vistazo/narracion-01.wav --palabras vistazo/narracion-01.json\`
  deja \`voz/voz-ritmo.wav\` con las pausas largas acortadas y sus palabras en \`voz/voz-ritmo-palabras.json\`. Ponlas en
  \`"voz": { "archivo": "voz/voz-ritmo.wav", "palabras": "voz/voz-ritmo-palabras.json" }\` y ancla cada momento a la
  palabra en que empieza (\`"palabra"\`): así cada cosa aparece cuando se dice.
`
      : `- **Si generas la voz**: \`voz/narracion.txt\` (una frase por renglón), \`python kit/kit.py voz voz/narracion.txt\` y, en
  escena.json, \`"voz": { "frases": "voz/narracion.txt" }\` (la ruta, desde donde está escena.json). No juntes los audios: el
  motor lo hace, cada momento se ancla a la palabra en que empieza y el usuario puede corregir una frase suelta en el editor. Sin voz, usa \`"t"\` en segundos.
`
  }- **Que se vea bien hecho**: \`node motor3d/director/hacer.mjs --hechos\` lista los objetos ya hechos (un tiburón, una
  ballena, un árbol…) y los ambientes (mar, cielo, bosque). Usa un \`hecho\` siempre que sirva y ponle un \`ambiente\` si la
  historia pasa en un lugar. Lo que no esté hecho (ni en \`modelos-3d/\`${modelos.length ? `: ${modelos.join(', ')}` : ''}), ármalo con \`partes\`:
  su silueta con \`cuerpo\` y \`aleta\`, y los detalles que lo hacen reconocible. Un animal de dos bolas se ve feo.
${
    agente && PROGRAMAN_3D.has(agente)
      ? `- **Pieza libre**: solo si el usuario pide algo que no se puede armar con partes, programa esa pieza como objeto
  \`libre\` (el formato, en LEEME.md) con \`kit.material\` y \`kit.forma\` para que sea del estilo. Lo demás, con el director.
`
      : `- **No programes piezas libres** ni escenas a mano: arma todo con el vocabulario del director.
`
  }
`
}
