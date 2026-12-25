import { spawnSync } from 'node:child_process'

/**
 * Corre, una detrás de otra, todas las pruebas que no necesitan cuentas, la app abierta ni bajar modelos de IA, y al
 * final dice cuáles fallaron. Es lo que corre GitHub en cada pull request y antes de publicar una versión.
 *
 * Uso: npm run pruebas
 * Hace falta: FFmpeg 7 o más nuevo en el PATH (exportar usa «-/filter_complex»), Chrome o Edge, y Python con numpy,
 * pillow y opencv-python-headless.
 *
 * Las que quedan fuera, y por qué:
 * - Con cuentas o servicios de verdad: modo-agente, flow-real, flow-recuperar, flow-video-cortado, flow-referencias, google-sesion, configcodex (Codex
 *   instalado), antigravity y antigravity-reserva.
 * - Con la app abierta y el modelo de transcripción: e2e.
 * - Solo en Windows y Mac: herramientas (baja FFmpeg y Python como la app; corre en mac.yml) y navegador (abre Edge
 *   o Chrome como en esos sistemas; en el Linux de GitHub, Chrome no contesta por su puerto de depuración).
 * - Bajan modelos de IA de cientos de MB: kit, persona, roto, cielo y borrar.
 * - Dibujan con HyperFrames y Chrome (bajan GSAP de internet) y tardan minutos: explicativo, director, vista y
 *   subtitulos.
 */
const PRUEBAS = [
  // El formato del proyecto y la edición.
  'versiones',
  'migracion',
  'video-largo',
  'pedido-agente',
  'charla-plan',
  'edicion',
  'recortes',
  'multicam',
  'curvas',
  'filtros-clip',
  'perillas',
  'bucles-capa',
  'transiciones-propias',
  'esquinas',
  'pegar',
  'graficos',
  'catalogo',
  'receta-texto',
  'retoques',
  'revision',
  'armar-editor',
  'motor3d-editor',
  // Exportar (FFmpeg 7).
  'exportar',
  'final',
  'editable',
  'capas-textos',
  'orden-larga',
  'zona',
  'croma',
  'sonido',
  'ancla',
  'estabilizar',
  'caras',
  'proxys',
  'medios',
  'muse',
  'archivos',
  'fallos',
  'limpieza',
  // El motor (WebGL2 en Chrome) pinta igual que el MP4.
  'motor',
  // Audio.
  'audio',
  'musica',
  'niveles',
  'subtitulos-audio',
  // El agente, el MCP y los estilos.
  'mcp',
  'agente-ops',
  'mcp-ahorro',
  'trabajos', 'creacion-un-proyecto',
  'agente-creador',
  'personajes',
  'blender',
  'crear-3d',
  'mcp-puerto',
  'adaptadores',
  'recetas',
  'antigravity-acp',
  'equipo',
  'revisar',
  'editor-receta',
  'audio-editable',
  'manual',
  'letras-kit',
  'estilos-kit',
  'letra-de',
  'transiciones-referencia',
  'textos-editables',
  'subtitulos-estilo',
  'habilidades',
  'sonidos-ia',
  'paquete-sonidos',
  'estilos',
  'tomas',
  'editar-imagen',
  'efectos',
  'modelos',
  'uso',
  'voz-limite',
  // La app.
  'marca',
  'atajos',
  'navegador-predeterminado',
  'actualizar-mac'
]

const fallaron = []
const inicio = Date.now()
for (const prueba of PRUEBAS) {
  const desde = Date.now()
  console.log(`\n▶ prueba:${prueba}`)
  const r = spawnSync('npm', ['run', '-s', `prueba:${prueba}`], { stdio: 'inherit', shell: process.platform === 'win32' })
  const segundos = Math.round((Date.now() - desde) / 1000)
  if (r.status !== 0) fallaron.push(prueba)
  console.log(`${r.status === 0 ? '✓' : '✗'} prueba:${prueba} (${segundos} s)`)
}

const minutos = ((Date.now() - inicio) / 60_000).toFixed(1)
if (fallaron.length) {
  console.error(`\n${fallaron.length} de ${PRUEBAS.length} pruebas fallaron (${minutos} min): ${fallaron.join(', ')}`)
  process.exitCode = 1
} else {
  console.log(`\nLas ${PRUEBAS.length} pruebas pasaron (${minutos} min).`)
}
