import { chromium, type BrowserServer } from 'playwright-core'

/**
 * Un navegador sin ventana que se queda abierto un rato para dibujar lo 3D. Abrirlo y cerrarlo en cada vista previa costaba
 * más que dibujarla; así, la segunda sale casi al instante. Se cierra solo si nadie lo usa.
 */
const OCIO = 3 * 60_000
let abierto: Promise<BrowserServer | null> | null = null
let reloj: ReturnType<typeof setTimeout> | undefined
let usos = 0

async function abrir(): Promise<BrowserServer | null> {
  for (const channel of ['msedge', 'chrome']) {
    try {
      const s = await chromium.launchServer({ channel, headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] })
      s.on('close', () => (abierto = null))
      return s
    } catch {
      /* el otro */
    }
  }
  return null
}

/** Corre algo con la dirección del navegador en el entorno (vacío si no hay: cada guion abre el suyo). */
export async function conNavegador3d<T>(hacer: (entorno: Record<string, string>) => Promise<T>): Promise<T> {
  // en las pruebas, un navegador abierto no las dejaría terminar: lo piden aparte
  if (!process.versions.electron && !process.env.OBSICUT_NAVEGADOR3D) return hacer({})
  clearTimeout(reloj)
  usos++
  try {
    abierto ??= abrir()
    const s = await abierto
    if (!s) abierto = null
    return await hacer(s ? { RECORTE_NAVEGADOR: s.wsEndpoint() } : {})
  } finally {
    if (--usos === 0) reloj = setTimeout(() => void cerrarNavegador3d(), OCIO)
  }
}

export async function cerrarNavegador3d(): Promise<void> {
  clearTimeout(reloj)
  const s = await abierto
  abierto = null
  await s?.close().catch(() => {})
}
