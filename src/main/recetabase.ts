import type { AgenteId, ModeloAgente, NivelModelo } from '../shared/creacion'

/**
 * Las «recetas» de los agentes: todo lo que cambia cuando un agente (Claude Code, Codex, Gemini CLI, Kimi, OpenCode,
 * Antigravity) cambia por fuera, y que no es código: su comando, cómo se lanza un turno, los flags de modelo y esfuerzo,
 * los niveles, de dónde sale su sesión, los nombres de las ventanas de uso y los modelos de respaldo.
 *
 * Esta es la receta INCLUIDA en la app: siempre está y es la de respaldo. Obsicut puede bajar una más nueva (recetas.ts,
 * firmada) y usarla sin que haya versión nueva de la app. Cambiar lo que SIGNIFICA un agente (cómo se lee su salida, su
 * pantalla) sigue pidiendo versión: eso es código.
 */

export interface PermisosPorSistema {
  /** Windows. */
  win32: string
  /** Mac y Linux. */
  otro: string
}

export interface OrdenReceta {
  /**
   * La orden de un turno nuevo. Marcas: {base} (el comando del agente, con su modelo), {cwd} (la carpeta de trabajo),
   * {resto} (lo que sigue al «codex exec» del comando), {permisos} y {permitidas} (las herramientas que se le permiten).
   */
  nueva: string
  /** La del turno que retoma una sesión (con {sesion}); si no hay, el agente no retoma. */
  retomar?: string
  /** Texto del comando base que se quita antes (expresiones regulares, p. ej. flags que el agente ya no admite). */
  quitar?: string[]
  /** Lo que va en {permisos} al abrir un turno nuevo y al retomarlo. */
  permisos?: PermisosPorSistema
  permisosRetomar?: PermisosPorSistema
}

export interface RecetaAgente {
  nombre: string
  /** El programa (lo que se busca en el PATH). */
  binario: string
  /** El comando con el que se lanza (en Antigravity, la marca interna). */
  comando: string
  /** El paquete de npm con el que Obsicut lo instala (vacío: no es de npm). */
  paquete: string
  /** Archivo de credenciales, como tramos desde la carpeta personal (sin barras: sirven en cualquier sistema). */
  credenciales: string[]
  login: 'navegador' | 'ventana'
  argsLogin?: string[]
  /** Los flags de cada nivel de modelo (rápido, equilibrado, máximo). */
  niveles: Partial<Record<NivelModelo, string>>
  /** Cómo se pasa un modelo y un esfuerzo concretos: «--model {v}». */
  flagModelo?: string
  flagEsfuerzo?: string
  orden: OrdenReceta
  /** Los modelos que se ofrecen si el agente no sabe listarlos. */
  modelosRespaldo?: ModeloAgente[]
}

export interface UsoReceta {
  /** La consulta mínima con la que se lee el uso de Claude Code. */
  consultaClaude: string
  /** Nombre que se muestra de cada ventana de Claude Code. */
  ventanasClaude: Record<string, string>
  /** Nombre que se muestra de cada plazo de Antigravity y Gemini CLI. */
  plazos: Record<string, string>
}

export interface Receta {
  formato: 1
  /** Sube con cada receta nueva: nunca se acepta una más vieja que la que ya se usa. */
  serie: number
  /** Texto corto para Ajustes («Claude Code 2.4: nuevo flag de esfuerzo»). */
  nota?: string
  /** Desde qué versión de la app sirve (si no, se queda con la que trae). */
  minApp?: string
  agentes: Partial<Record<AgenteId, RecetaAgente>>
  uso: UsoReceta
}

const NOMBRE_CLAUDE = { five_hour: '5 horas', seven_day: 'semana', seven_day_opus: 'semana (Opus)', seven_day_sonnet: 'semana (Sonnet)' }

export const RECETA_BASE: Receta & { agentes: Record<AgenteId, RecetaAgente> } = {
  formato: 1,
  serie: 0,
  agentes: {
    claude: {
      nombre: 'Claude Code',
      binario: 'claude',
      comando: 'claude -p',
      paquete: '@anthropic-ai/claude-code',
      credenciales: ['.claude', '.credentials.json'],
      login: 'ventana',
      argsLogin: ['auth', 'login', '--claudeai'],
      niveles: { rapido: '--model haiku', equilibrado: '--model sonnet', maximo: '--model opus' },
      flagModelo: '--model {v}',
      flagEsfuerzo: '--effort {v}',
      orden: {
        // acceptEdits: escribe solo dentro de su directorio de trabajo; stream-json para ver qué hace.
        nueva: '{base} --permission-mode acceptEdits --allowedTools "{permitidas}" --disallowedTools "mcp__recorte" --output-format stream-json --verbose',
        retomar: '{base} --permission-mode acceptEdits --allowedTools "{permitidas}" --disallowedTools "mcp__recorte" --output-format stream-json --verbose --resume {sesion}'
      }
    },
    codex: {
      nombre: 'ChatGPT (Codex)',
      binario: 'codex',
      comando: 'codex exec',
      paquete: '@openai/codex',
      credenciales: ['.codex', 'auth.json'],
      login: 'navegador',
      argsLogin: ['login'],
      // Los nombres de modelo de Codex no están verificados: usa el suyo por defecto.
      niveles: {},
      flagModelo: '-m {v}',
      flagEsfuerzo: '-c model_reasoning_effort={v}',
      orden: {
        nueva: '{base} --json --skip-git-repo-check {permisos} -C "{cwd}" -',
        // `resume` no lleva -s ni -C: el sandbox va por configuración y la carpeta es donde se lanza.
        retomar: 'codex exec resume {resto} --json --skip-git-repo-check {permisos} {sesion} -',
        // En Windows su sandbox rechaza todo comando: ahí va sin sandbox. En Mac y Linux, con su sandbox y con internet.
        permisos: { win32: '--dangerously-bypass-approvals-and-sandbox', otro: '-s workspace-write -c sandbox_workspace_write.network_access=true' },
        permisosRetomar: { win32: '--dangerously-bypass-approvals-and-sandbox', otro: '-c sandbox_mode=workspace-write -c sandbox_workspace_write.network_access=true' }
      }
    },
    gemini: {
      nombre: 'Gemini CLI',
      binario: 'gemini',
      comando: 'gemini -p',
      paquete: '@google/gemini-cli',
      credenciales: ['.gemini', 'oauth_creds.json'],
      login: 'ventana',
      // Los alias de Gemini CLI: `pro` y `flash` se convierten en el mejor de cada uno al que llega la cuenta.
      niveles: { rapido: '-m flash', maximo: '-m pro' },
      flagModelo: '-m {v}',
      orden: {
        // `-p` lleva valor: sin él, el siguiente flag se toma como el prompt. El pedido llega por stdin.
        quitar: ['\\s-p(?=\\s|$)'],
        nueva: '{base} --yolo --skip-trust -p "Sigue al pie de la letra las instrucciones de arriba."'
      },
      modelosRespaldo: [
        { id: 'gemini-3.8-flash', nombre: 'Gemini 3.8 Flash', esfuerzos: [] },
        { id: 'gemini-3.1-pro-preview', nombre: 'Gemini 3.1 Pro (preview)', esfuerzos: [], anterior: false },
        { id: 'gemini-3.1-flash-lite', nombre: 'Gemini 3.1 Flash-Lite', esfuerzos: [] },
        { id: 'gemini-2.5-pro', nombre: 'Gemini 2.5 Pro', esfuerzos: [], anterior: true },
        { id: 'gemini-2.5-flash', nombre: 'Gemini 2.5 Flash', esfuerzos: [], anterior: true }
      ]
    },
    kimi: {
      nombre: 'Kimi Code',
      binario: 'kimi',
      comando: 'kimi -p "@{prompt}"',
      paquete: '@moonshot-ai/kimi-code',
      credenciales: ['.kimi-code', 'credentials'],
      login: 'navegador',
      argsLogin: ['login'],
      niveles: { rapido: '-m kimi-code/kimi-for-coding-highspeed', equilibrado: '-m kimi-code/kimi-for-coding', maximo: '-m kimi-code/k3.1-pro' },
      flagModelo: '-m {v}',
      orden: {
        // Kimi Code 2.x ya no deja combinar `-p` con `--auto` ni con `--yolo`: con `-p` trabaja solo.
        quitar: ['\\s--(auto|yolo)\\b|\\s-y\\b'],
        nueva: '{base}'
      },
      modelosRespaldo: [
        { id: 'kimi-code/kimi-for-coding-highspeed', nombre: 'K2.7 Highspeed', esfuerzos: [] },
        { id: 'kimi-code/kimi-for-coding', nombre: 'K2.8', esfuerzos: [] },
        { id: 'kimi-code/k3.1-pro', nombre: 'K3.1 Pro', esfuerzos: [] }
      ]
    },
    opencode: {
      nombre: 'OpenCode',
      binario: 'opencode',
      comando: 'opencode run',
      paquete: 'opencode-ai',
      credenciales: ['.local', 'share', 'opencode', 'auth.json'],
      login: 'ventana',
      argsLogin: ['auth', 'login'],
      // OpenCode elige solo entre sus modelos gratis; sin flag.
      niveles: {},
      flagModelo: '-m {v}',
      flagEsfuerzo: '--variant {v}',
      orden: {
        nueva: '{base} --format json --auto --dir "{cwd}"',
        retomar: '{base} --format json --auto --dir "{cwd}" -s {sesion}'
      }
    },
    muse: {
      nombre: 'Muse Code',
      binario: 'muse',
      // Sin contribuir: lo del usuario no se usa para entrenar (su plan lo trae encendido).
      comando: 'muse exec --prompt-file "{prompt}" --contributor-mode off',
      // No es de npm: se baja con el instalador de Meta (ver agentes.ts).
      paquete: '',
      credenciales: ['.config', 'muse', 'auth.json'],
      login: 'ventana',
      niveles: {},
      flagModelo: '--model {v}',
      flagEsfuerzo: '--reasoning-effort {v}',
      orden: {
        nueva: '{base} {permisos}',
        // Como Codex: en Windows sin sandbox (el suyo crea cuentas de Windows y pide administrador); en Mac y Linux, con él.
        permisos: { win32: '--yolo', otro: '--disable-approval --trust-workspace' }
      }
    },
    antigravity: {
      nombre: 'Antigravity · Google',
      binario: 'agy_acp_server',
      // Marca interna: `preguntarAgente` la reconoce y habla ACP con el servidor de Google.
      comando: 'antigravity:acp',
      paquete: '',
      credenciales: [],
      login: 'navegador',
      niveles: {},
      flagModelo: '--model {v}',
      flagEsfuerzo: '--effort {v}',
      orden: { nueva: '{base}' }
    }
  },
  uso: {
    consultaClaude: 'claude -p "Responde solo: ok" --strict-mcp-config --model haiku --output-format stream-json --verbose',
    ventanasClaude: NOMBRE_CLAUDE,
    plazos: { 'five hour': '5 horas', weekly: 'semana', daily: 'día', monthly: 'mes' }
  }
}
