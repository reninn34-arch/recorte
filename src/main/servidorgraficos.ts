import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { SIN_PERMISO_BLENDER, type PedidoABlender } from './pedirblender'
import { leerPedido3d, type PedidoCrear3d } from './crear3d'
import { ANCHO_DISENO, conMargen, grupoNuevo, normalizarGrafico, parteDeGrafico, partesDeGrafico, zonasCristal, type Grafico, type ZonaCristal } from '../shared/grafico'

/**
 * El kit del agente (Python) no tiene Chromium: para sus gráficos editables (`python kit/kit.py grafico …`) le pide el
 * dibujo a Obsicut por aquí. Y para su video (`kit.py armar`), que lo arme el editor (`POST /armar`, armareditor.ts).
 * Escucha solo en 127.0.0.1, con una contraseña propia (no la del servidor MCP) que Obsicut deja en `kit/rutas.json` de
 * cada creación, y solo lee y escribe dentro de la carpeta de creaciones. No hace nada más.
 */

let datos: { url: string; token: string } | null = null
/** Si este Obsicut trae letras al kit (`POST /letra`). */
let conLetra = false
/** Si este Obsicut trae la biblioteca de estilos al kit (`POST /estilos`). */
let conEstilos = false
/** Blender para el kit (`POST /blender`), si el usuario lo permite. */
let conBlender: BlenderKit | null = null
/** Crear en 3D con Three.js para el kit (`POST /crear3d`). */
let conCrear3d = false
let servidor: Server | null = null

/** Dónde pedir un dibujo (para `rutas.json` del kit), o null si no está andando. */
export function datosServidorGraficos(): { url: string; token: string } | null {
  return datos
}

type Dibujar = (g: Grafico, opciones: { base: string; salida: string; escala: number }) => Promise<{ ancho: number; alto: number }>
/** Arma una receta con el editor; va diciendo cómo va. */
type Armar = (pedido: { receta: string; trabajo: string; prueba?: number[] }, onProgreso: (pct: number, texto?: string) => void) => Promise<unknown>

/** Trae una letra para el kit (`kit.py letra`): de «Mis letras» o de Google Fonts, copiada a la carpeta de trabajo. */
type Letra = (pedido: { base: string; raiz?: string; carpeta?: { dev: bigint; ino: bigint }; consulta?: string; familia?: string; peso?: number; cursiva?: boolean; probar?: boolean; incorporar?: boolean }) => Promise<unknown>

/**
 * La biblioteca de estilos de gráfico para el kit (`kit.py estilos`): verlos, el diseño de uno con sus textos y la marca
 * (con las rutas de sus letras de «Mis letras», que el kit copia a su carpeta) y guardar uno nuevo desde la carpeta de trabajo.
 */
export interface EstilosKit {
  sugerir?: (resumen: unknown) => unknown
  ver: () => unknown
  poner: (pedido: { estilo: string; textos?: string[]; marca?: string[]; logo?: string }) => unknown
  guardar: (pedido: { grafico: Grafico; nombre: string; para?: string; marca?: string[]; logo?: string; base: string }) => Promise<unknown>
}

/** Crear en 3D con Three.js (`kit.py crear3d`). */
type Crear3dKit = (pedido: PedidoCrear3d, trabajo: string, onProgreso: (pct: number, texto?: string) => void) => Promise<unknown>
/** Crear en 3D con el Blender del equipo (`kit.py blender`). Solo si el usuario lo permitió en Ajustes. */
export interface BlenderKit {
  listo: () => Promise<boolean>
  pedir: (pedido: PedidoABlender, trabajo: string, onProgreso: (pct: number, texto?: string) => void) => Promise<unknown>
}

/** El secreto con que se firma la contraseña de `/letra` de cada creación (cambia en cada arranque). */
const secretoLetra = randomBytes(32)
/** La carpeta tal cual la ve el disco: con los enlaces resueltos y, en Windows, sin mayúsculas. */
const canonica = (ruta: string): string => {
  let r = resolve(ruta)
  try {
    r = realpathSync(r)
  } catch {
    // Aún no existe: vale la ruta tal cual.
  }
  return process.platform === 'win32' ? r.toLowerCase() : r
}
/** La contraseña de `/letra` para una carpeta de trabajo: solo sirve para copiar letras ahí, no en otra creación. */
const tokenLetra = (trabajo: string): string => createHmac('sha256', secretoLetra).update(canonica(trabajo)).digest('hex')

/**
 * Dónde pedir una letra (para `rutas.json` del kit de la creación que trabaja en `trabajo`), o null si no está andando.
 * La contraseña va atada a esa carpeta: con ella, el agente de una creación no puede escribir letras en otra.
 */
export function datosServidorLetra(trabajo: string): { url: string; token: string } | null {
  return datos && conLetra ? { url: datos.url.replace(/\/grafico$/, '/letra'), token: tokenLetra(trabajo) } : null
}

/** Dónde pedir la biblioteca de estilos de gráfico (para `rutas.json` del kit), o null si no está andando. */
export function datosServidorEstilos(): { url: string; token: string } | null {
  return datos && conEstilos ? { url: datos.url.replace(/\/grafico$/, '/estilos'), token: datos.token } : null
}

/** Dónde pedir que el editor arme una receta (para `rutas.json` del kit), o null si no está andando. */
export function datosServidorArmar(): { url: string; token: string } | null {
  return datos ? { url: datos.url.replace(/\/grafico$/, '/armar'), token: datos.token } : null
}

/** Dónde pedir algo a Blender (para `rutas.json` del kit), o null si no está andando. El permiso se mira en cada pedido. */
export function datosServidorBlender(): { url: string; token: string } | null {
  return datos && conBlender ? { url: datos.url.replace(/\/grafico$/, '/blender'), token: datos.token } : null
}
/** Dónde crear en 3D con Three.js (para `rutas.json` del kit), o null si no está andando. */
export function datosServidorCrear3d(): { url: string; token: string } | null {
  return datos && conCrear3d ? { url: datos.url.replace(/\/grafico$/, '/crear3d'), token: datos.token } : null
}
/** Si el agente que crea videos puede usar Blender ahora (está instalado y el usuario lo permitió). */
export const blenderEnElKit = async (): Promise<boolean> => Boolean(datos && (await conBlender?.listo().catch(() => false)))

const dentroDe = (raiz: string, ruta: string): boolean => {
  const r = resolve(raiz)
  return resolve(ruta).startsWith(r + sep)
}

/** Como dentroDe, pero con los enlaces simbólicos resueltos (false si alguna de las dos no existe). */
const dentroReal = (raiz: string, ruta: string): boolean => {
  try {
    const r = relative(realpathSync(raiz), realpathSync(ruta))
    return Boolean(r) && !r.startsWith('..') && !isAbsolute(r)
  } catch {
    return false
  }
}

function leer(req: IncomingMessage, max = 1_000_000, plazoMs = 0): Promise<string> {
  return new Promise((ok, mal) => {
    let cuerpo = ''
    // Con plazo: si el cuerpo no termina de llegar a tiempo, se corta (para lo que se lee antes de mirar la contraseña).
    const reloj = plazoMs
      ? setTimeout(() => {
          mal(new Error('El pedido tardó demasiado'))
          req.destroy()
        }, plazoMs)
      : undefined
    const fin = () => reloj && clearTimeout(reloj)
    req.setEncoding('utf8')
    req.on('data', (c: string) => {
      cuerpo += c
      if (cuerpo.length > max) {
        fin()
        mal(new Error('Demasiado grande'))
        req.destroy()
      }
    })
    req.on('end', () => {
      fin()
      ok(cuerpo)
    })
    req.on('error', (e) => {
      fin()
      mal(e)
    })
  })
}

export function servirGraficos(raiz: string, dibujar: Dibujar, armar?: Armar, letra?: Letra, estilos?: EstilosKit, blender?: BlenderKit, crear3d?: Crear3dKit): Promise<void> {
  if (servidor) return Promise.resolve()
  conLetra = Boolean(letra)
  conEstilos = Boolean(estilos)
  conBlender = blender ?? null
  conCrear3d = Boolean(crear3d)
  // Un armado cada vez: dos a la vez se quitarían el equipo el uno al otro.
  let cola: Promise<unknown> = Promise.resolve()
  const token = randomBytes(24).toString('hex')
  const responder = (res: import('node:http').ServerResponse, codigo: number, cuerpo: unknown) => {
    res.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(cuerpo))
  }
  const s = createServer(async (req, res) => {
    try {
      const host = (req.headers.host ?? '').replace(/:\d+$/, '')
      if (!['127.0.0.1', 'localhost'].includes(host) || req.headers.origin) return responder(res, 403, { error: 'No permitido' })
      const ruta = (req.url ?? '').split('?')[0]
      if (req.method !== 'POST' || (ruta !== '/grafico' && !(ruta === '/armar' && armar) && !(ruta === '/letra' && letra) && !(ruta === '/estilos' && estilos) && !(ruta === '/blender' && blender) && !(ruta === '/crear3d' && crear3d)))
        return responder(res, 404, { error: 'Usa POST /grafico, /armar, /letra, /estilos, /crear3d o /blender' })
      const dado = Buffer.from(/^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '')?.[1]?.trim() ?? '')
      const igual = (esperado: Buffer) => dado.length === esperado.length && timingSafeEqual(dado, esperado)
      // `/letra` tiene su propia contraseña por creación (se mira abajo, con la carpeta del pedido).
      if (ruta !== '/letra' && !igual(Buffer.from(token))) return responder(res, 401, { error: 'Contraseña incorrecta' })
      if (ruta === '/armar' && armar) {
        const pedido = JSON.parse(await leer(req)) as { receta?: unknown; base?: unknown; prueba?: unknown }
        const base = typeof pedido.base === 'string' && isAbsolute(pedido.base) ? pedido.base : ''
        const receta = typeof pedido.receta === 'string' && isAbsolute(pedido.receta) ? pedido.receta : ''
        if (!base || !receta || !dentroDe(raiz, base) || !dentroDe(base, receta) || !/\.json$/i.test(receta)) {
          return responder(res, 400, { error: 'La receta tiene que ser un .json dentro de la carpeta de trabajo de la creación.' })
        }
        const prueba = Array.isArray(pedido.prueba) ? pedido.prueba.filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && t >= 0).slice(0, 40) : []
        // La respuesta va por partes: una línea JSON por paso ({"progreso"}) y al final {"fin": resultado}.
        res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8' })
        const linea = (x: unknown) => {
          if (!res.writableEnded) res.write(`${JSON.stringify(x)}\n`)
        }
        let ultimo = -1
        const turno = cola.then(() =>
          armar({ receta, trabajo: base, ...(prueba.length ? { prueba } : {}) }, (pct, texto) => {
            // Como mucho un aviso por cada 2 %, para no inundar al kit.
            const p = Math.round(pct * 50)
            if (p === ultimo) return
            ultimo = p
            linea({ progreso: Math.round(pct * 1000) / 1000, ...(texto ? { texto } : {}) })
          })
        )
        cola = turno.catch(() => {})
        const fin = await turno.catch((e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }))
        linea({ fin })
        res.end()
        return
      }
      if (ruta === '/crear3d' && crear3d) {
        const pedido = JSON.parse(await leer(req)) as Record<string, unknown>
        const base = typeof pedido.base === 'string' && isAbsolute(pedido.base) ? pedido.base : ''
        if (!base || !dentroReal(raiz, base)) return responder(res, 400, { error: 'Pídelo desde la carpeta de trabajo de la creación.' })
        res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8' })
        const linea = (x: unknown) => {
          if (!res.writableEnded) res.write(`${JSON.stringify(x)}\n`)
        }
        const fin = await crear3d(leerPedido3d(pedido), base, (pct, texto) => linea({ progreso: Math.round(pct * 1000) / 1000, ...(texto ? { texto } : {}) })).then(
          (r) => ({ ok: true, ...(r as object) }),
          (e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) })
        )
        linea({ fin })
        res.end()
        return
      }
      if (ruta === '/blender' && blender) {
        const pedido = JSON.parse(await leer(req)) as Record<string, unknown>
        const base = typeof pedido.base === 'string' && isAbsolute(pedido.base) ? pedido.base : ''
        if (!base || !dentroReal(raiz, base)) return responder(res, 400, { error: 'Pídelo desde la carpeta de trabajo de la creación.' })
        if (!(await blender.listo())) return responder(res, 403, { error: SIN_PERMISO_BLENDER })
        const t = (k: string, max = 400) => (typeof pedido[k] === 'string' && (pedido[k] as string).trim() ? (pedido[k] as string).trim().slice(0, max) : undefined)
        res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8' })
        const linea = (x: unknown) => {
          if (!res.writableEnded) res.write(`${JSON.stringify(x)}\n`)
        }
        const fin = await blender
          .pedir(
            {
              codigo: typeof pedido.codigo === 'string' ? pedido.codigo : '', threejs: t('threejs', 500_000),
              tipo: t('tipo'), nombre: t('nombre', 80), descripcion: t('descripcion'), importa: t('importa', 1000), hacer: t('hacer'), formato: t('formato'),
              guardar: pedido.guardar === true, reemplazar: pedido.reemplazar === true, continuar: pedido.continuar === true
            },
            base,
            (pct, texto) => linea({ progreso: Math.round(pct * 1000) / 1000, ...(texto ? { texto } : {}) })
          )
          .then((r) => ({ ok: true, ...(r as object) }), (e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }))
        linea({ fin })
        res.end()
        return
      }
      if (ruta === '/estilos' && estilos) {
        const pedido = JSON.parse(await leer(req)) as { accion?: unknown; estilo?: unknown; textos?: unknown; marca?: unknown; grafico?: unknown; nombre?: unknown; para?: unknown; logo?: unknown; base?: unknown }
        const textos = Array.isArray(pedido.textos) ? pedido.textos.filter((t): t is string => typeof t === 'string').map((t) => t.slice(0, 400)).slice(0, 20) : undefined
        const marca = Array.isArray(pedido.marca) ? pedido.marca.filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 2) : undefined
        try {
          if (pedido.accion === 'ver') return responder(res, 200, estilos.ver())
          if (pedido.accion === 'sugerir') return responder(res, 200, estilos.sugerir?.('resumen' in pedido ? pedido.resumen : undefined) ?? [])
          if (pedido.accion === 'poner') {
            if (typeof pedido.estilo !== 'string' || !pedido.estilo.trim()) return responder(res, 400, { error: 'Dime "estilo": su id o su nombre (míralos con kit.py estilos).' })
            const logo = typeof pedido.logo === 'string' && pedido.logo.trim() && !isAbsolute(pedido.logo) ? pedido.logo.trim().slice(0, 400) : undefined
            return responder(res, 200, estilos.poner({ estilo: pedido.estilo.trim().slice(0, 80), ...(textos ? { textos } : {}), ...(marca?.length ? { marca } : {}), ...(logo ? { logo } : {}) }))
          }
          if (pedido.accion === 'guardar') {
            const grafico = normalizarGrafico(pedido.grafico)
            if (!grafico) return responder(res, 400, { error: 'El gráfico no lleva nada que se vea (ni un texto ni una imagen).' })
            const base = typeof pedido.base === 'string' && isAbsolute(pedido.base) ? pedido.base : ''
            if (!base || !dentroReal(raiz, base)) return responder(res, 400, { error: 'Guarda desde la carpeta de trabajo de la creación.' })
            const nombre = typeof pedido.nombre === 'string' && pedido.nombre.trim() ? pedido.nombre.trim().slice(0, 40) : ''
            if (!nombre) return responder(res, 400, { error: 'Dale un nombre al estilo ("nombre").' })
            const para = typeof pedido.para === 'string' && pedido.para.trim() ? pedido.para.trim().slice(0, 160) : undefined
            const logo = typeof pedido.logo === 'string' && pedido.logo.trim() ? pedido.logo.trim().slice(0, 400) : undefined
            return responder(res, 200, await estilos.guardar({ grafico, nombre, ...(para ? { para } : {}), ...(marca?.length ? { marca } : {}), ...(logo ? { logo } : {}), base: canonica(base) }))
          }
          return responder(res, 400, { error: '"accion" es ver, poner o guardar.' })
        } catch (e) {
          return responder(res, 400, { error: e instanceof Error ? e.message : String(e) })
        }
      }
      if (ruta === '/letra' && letra) {
        // Antes de leer el cuerpo (la contraseña depende de la carpeta que trae): sin una contraseña con la forma de las
        // nuestras no se lee nada, y lo que se lee es poco y con plazo.
        if (!/^[0-9a-f]{64}$/.test(dado.toString())) return responder(res, 401, { error: 'Contraseña incorrecta para esta creación' })
        const pedido = JSON.parse(await leer(req, 16_000, 10_000)) as { base?: unknown; consulta?: unknown; familia?: unknown; peso?: unknown; cursiva?: unknown; probar?: unknown; incorporar?: unknown }
        const base = typeof pedido.base === 'string' && isAbsolute(pedido.base) ? pedido.base : ''
        // La contraseña tiene que ser la de esa carpeta (la de otra creación no sirve para escribir aquí). Se mira antes que
        // la ruta, para que sin contraseña no se sepa qué carpetas existen.
        // La contraseña se compara con la ruta real (enlaces resueltos) y desde ahí se trabaja con esa ruta, no con la que llegó.
        const real = base ? canonica(base) : ''
        if (!real || !igual(Buffer.from(createHmac('sha256', secretoLetra).update(real).digest('hex')))) return responder(res, 401, { error: 'Contraseña incorrecta para esta creación' })
        // La ruta real también tiene que estar dentro de las creaciones.
        if (!dentroReal(raiz, real)) return responder(res, 400, { error: 'La letra se copia dentro de la carpeta de trabajo de la creación.' })
        // Qué carpeta es (disco e inodo), atada a la que pasó la contraseña: si entre medias la cambiaron por un enlace a otra,
        // su ruta real ya no es la misma y no se sigue. Si la cambian después, la copia lo nota.
        const fija = statSync(real, { bigint: true, throwIfNoEntry: false })
        if (!fija || canonica(real) !== real) return responder(res, 400, { error: 'La carpeta de trabajo cambió: vuelve a pedir la letra.' })
        const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : undefined)
        return responder(
          res,
          200,
          await letra({
            base: real,
            raiz,
            carpeta: { dev: fija.dev, ino: fija.ino },
            consulta: texto(pedido.consulta),
            familia: texto(pedido.familia),
            peso: typeof pedido.peso === 'number' && Number.isFinite(pedido.peso) ? pedido.peso : undefined,
            cursiva: pedido.cursiva === true,
            probar: pedido.probar === true,
            incorporar: pedido.incorporar === true
          })
        )
      }
      const pedido = JSON.parse(await leer(req)) as { grafico?: unknown; salida?: unknown; base?: unknown; ancho_video?: unknown }
      const normal = normalizarGrafico(pedido.grafico)
      if (normal) delete normal.parte // las partes las arma Obsicut
      if (!normal) return responder(res, 400, { error: 'El gráfico no lleva nada que se vea (ni un texto ni una imagen).' })
      const base = typeof pedido.base === 'string' && isAbsolute(pedido.base) ? pedido.base : ''
      const salida = typeof pedido.salida === 'string' && isAbsolute(pedido.salida) ? pedido.salida : ''
      if (!base || !salida || !dentroDe(raiz, base) || !dentroDe(base, salida) || !/\.png$/i.test(salida)) {
        return responder(res, 400, { error: 'La salida tiene que ser un .png dentro de la carpeta de trabajo de la creación.' })
      }
      const anchoVideo = typeof pedido.ancho_video === 'number' && pedido.ancho_video >= 100 && pedido.ancho_video <= 8000 ? pedido.ancho_video : ANCHO_DISENO
      const d = await dibujar(normal, { base, salida, escala: anchoVideo / ANCHO_DISENO })
      // Si el margen creció al dibujar, el gráfico lo lleva (y sus partes, que se dibujan con el mismo): así los cristales caen en su sitio.
      const grafico = conMargen(normal, d.ancho, anchoVideo / ANCHO_DISENO)
      // Animado por partes: además del entero, cada parte en su PNG (mismo tamaño), al lado del de salida.
      const indices = partesDeGrafico(grafico)
      const partes: { salida: string; capa: number; grafico: Grafico; entrada?: string; retraso?: number; zonas?: ZonaCristal[] }[] = []
      if (indices) {
        const grupo = grupoNuevo()
        for (const i of indices) {
          const parte = parteDeGrafico(grafico, grupo, i)
          const s = salida.replace(/\.png$/i, `.parte-${i + 1}.png`)
          await dibujar(parte, { base, salida: s, escala: anchoVideo / ANCHO_DISENO })
          const c = grafico.capas![i]
          const zonasParte = zonasCristal(parte)
          partes.push({ salida: s, capa: i, grafico: parte, ...(c.entrada ? { entrada: c.entrada } : {}), ...(c.retraso ? { retraso: c.retraso } : {}), ...(zonasParte.length ? { zonas: zonasParte } : {}) })
        }
      }
      // Los cristales que desenfocan lo de detrás: el dibujo no puede (es un PNG aparte), el kit lo hace al armar con estas zonas.
      const zonas = zonasCristal(grafico)
      return responder(res, 200, { ancho: d.ancho, alto: d.alto, ancho_capa: Math.round((d.ancho / anchoVideo) * 1000) / 1000, grafico, ...(zonas.length ? { zonas } : {}), ...(partes.length ? { partes } : {}) })
    } catch (e) {
      return responder(res, 500, { error: e instanceof Error ? e.message : String(e) })
    }
  })
  // Un armado largo (minutos) contesta por partes: que Node no corte la conexión mientras tanto.
  s.requestTimeout = 0
  s.timeout = 0
  return new Promise((ok, mal) => {
    s.once('error', mal)
    s.listen(0, '127.0.0.1', () => {
      s.off('error', mal)
      const dir = s.address()
      if (dir && typeof dir === 'object') datos = { url: `http://127.0.0.1:${dir.port}/grafico`, token }
      servidor = s
      ok()
    })
  })
}
