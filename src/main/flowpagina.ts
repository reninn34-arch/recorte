import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import type { Browser, Locator, Page } from 'playwright-core'
import { costoDe, creditosDe, ICONO_FORMATO, imagenesDelMenu, MIN_EDITAR_VIDEO_S, modeloImagenBase, MODELOS_VIDEO, PALABRA_CREDITOS, type PedidoFlow } from '../shared/flow'

/**
 * Lo que Obsicut hace en la página de Google Flow, como lo haría la persona: entrar al
 * proyecto de Obsicut (o crearlo), elegir tipo, formato, cantidad y modelo, leer el costo,
 * escribir la petición, esperar a que salga y bajarlo.
 *
 * Los botones se reconocen por el nombre de su icono (`mat-icon`), que no cambia con el
 * idioma de la cuenta. La ventana es angosta a propósito: así Flow enseña su compositor
 * directo, que dice cuánto cuesta, y no su chat con un agente, que no lo dice.
 */

export const URL_FLOW = 'https://flow.google.com/'
const ANCHO = 800
const ALTO = 1000
/** Lo que se espera a que aparezca la tarjeta del pedido; si no aparece, Flow no lo empezó (no gastó). */
const EMPIEZA_MS = 45_000
const TERMINA_MS = 10 * 60_000

/** Flow no empezó a generar, así que no gastó: el pedido puede ir a otra cuenta. */
/** Flow empezó el pedido pero lo cambió por una tarjeta de error (lo bloqueó): no se reintenta, saldría igual. */
export class BloqueadoEnFlow extends Error {}

export class NoEmpezo extends Error {
  readonly aviso: string
  readonly sinSesion: boolean
  constructor(mensaje: string, aviso: string, sinSesion = false) {
    super(mensaje)
    this.aviso = aviso
    this.sinSesion = sinSesion
  }
}

const boton = (donde: Page | Locator, icono: string) => donde.locator(`button:has(mat-icon:text-is("${icono}"))`)
const caja = (page: Page) => page.locator('.base-prompt-box [role=textbox]').first()

export async function abrirPagina(b: Browser): Promise<Page> {
  const page = await b.contexts()[0].newPage()
  await page.setViewportSize({ width: ANCHO, height: ALTO })
  return page
}

async function ir(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {})
  if (page.url().startsWith('https://accounts.google.com/')) {
    throw new NoEmpezo('Esta cuenta perdió su sesión de Google: vuelve a conectarla en Ajustes.', '', true)
  }
}

/** Lo que dice Flow en sus avisos, para explicar por qué no generó. */
async function avisos(page: Page): Promise<string> {
  return page
    .evaluate(() =>
      [...document.querySelectorAll('[role=alert], [role=status], mat-snack-bar-container')]
        .map((d) => (d as HTMLElement).innerText.trim())
        .filter(Boolean)
        .join(' · ')
    )
    .catch(() => '')
}

/** El correo de la cuenta, de su botón («Cuenta de Google: Nombre (correo)»). */
export async function correoEnFlow(page: Page): Promise<string | null> {
  await ir(page, URL_FLOW)
  const etiqueta = await page.locator('[aria-label*="@"]').first().getAttribute('aria-label', { timeout: 15_000 }).catch(() => null)
  return etiqueta?.match(/\(([^()\s]+@[^()\s]+)\)/)?.[1] ?? null
}

/** Los créditos que le quedan, del menú de la cuenta (su renglón lleva el icono `movie_filter_auto`). */
export async function leerCreditos(page: Page, irAlInicio = true): Promise<number | null> {
  if (irAlInicio) await ir(page, URL_FLOW)
  await page.locator('.header-user-button').first().click({ timeout: 15_000 })
  const icono = page.locator('mat-icon:text-is("movie_filter_auto")').first()
  if (!(await icono.waitFor({ timeout: 10_000 }).then(() => true, () => false))) return null
  const texto = await icono.evaluate((d) => {
    let e = d as HTMLElement
    for (let i = 0; i < 4 && e.parentElement && !/\d/.test(e.innerText); i++) e = e.parentElement
    return e.innerText
  })
  await page.keyboard.press('Escape').catch(() => {})
  return creditosDe(texto)
}

/**
 * «Ayudar a mejorar Flow» (que Google use lo generado), en el menú principal. Lo deja como
 * se pide y lo comprueba recargando; si no quedó, falla sin generar.
 */
export async function ponerAyudarAMejorar(page: Page, quiere: boolean) {
  const leer = async () => {
    await ir(page, URL_FLOW)
    await boton(page, 'more_vert').first().click({ timeout: 20_000 })
    const opcion = page.getByRole('menuitemcheckbox').first()
    await opcion.waitFor({ timeout: 10_000 })
    // Al abrir el menú, el interruptor tarda en enseñar lo guardado.
    await page.waitForTimeout(3500)
    return { opcion, puesto: (await opcion.getAttribute('aria-checked')) === 'true' }
  }
  const { opcion, puesto } = await leer()
  if (puesto === quiere) {
    await page.keyboard.press('Escape')
    return
  }
  await opcion.click({ timeout: 10_000 })
  // Apagarlo pide confirmar: el último botón del diálogo.
  await page.locator('[role=dialog] button, [role=alertdialog] button, mat-dialog-container button').last().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(3000)
  const despues = await leer()
  await page.keyboard.press('Escape')
  if (despues.puesto !== quiere) throw new Error('No pude cambiar «Ayudar a mejorar Flow». No se generó nada.')
}

/** Entra al proyecto de Obsicut en Flow o crea uno. Devuelve su dirección. */
async function proyecto(page: Page, url: string | undefined): Promise<string> {
  if (url) {
    await ir(page, url)
    if (await caja(page).waitFor({ timeout: 15_000 }).then(() => true, () => false)) return url
  }
  await ir(page, URL_FLOW)
  await boton(page, 'add')
    .last()
    .click({ timeout: 20_000 })
    .catch(() => {
      throw new NoEmpezo(
        'Flow no dejó crear un proyecto. Si es la primera vez con esta cuenta, ábrela en Ajustes → Google Flow → «Abrir Flow» y acepta su aviso.',
        ''
      )
    })
  await page.waitForURL(/\/project\//, { timeout: 30_000 })
  await caja(page).waitFor({ timeout: 30_000 })
  await page.keyboard.press('Escape').catch(() => {}) // el recorrido de bienvenida
  return page.url().split('?')[0]
}

/** Elige tipo, formato, cantidad y modelo en el panel del compositor; devuelve el costo. */
/** Los desplegables del panel del compositor: el de la proporción enseña «9:16»; el del modelo, su nombre. */
const desplegables = (page: Page) => page.locator('button:has(mat-icon:text-is("arrow_drop_down"))')
const desplegableModelo = (page: Page) => desplegables(page).filter({ hasNotText: /\d+:\d+/ }).first()

/**
 * La proporción. Para imágenes, Flow la pasó a un desplegable (diciembre de 2026, con Nano Banana 3); para video sigue
 * siendo un botón por proporción. Se prueba lo que haya.
 */
async function elegirFormato(page: Page, formato: string) {
  const icono = ICONO_FORMATO[formato] ?? ICONO_FORMATO['9:16']
  const boton = page.locator(`[role=radio]:has(mat-icon:text-is("${icono}"))`)
  const lista = desplegables(page).filter({ hasText: /\d+:\d+/ }).first()
  await boton.or(lista).first().waitFor({ timeout: 10_000 })
  if (await boton.count()) return boton.click({ timeout: 10_000 })
  await lista.click({ timeout: 10_000 })
  const ratio = ICONO_FORMATO[formato] ? formato : '9:16'
  await page.locator('[role=option], [role=menuitemradio], [role=menuitem]').filter({ hasText: new RegExp(`^\\s*(crop\\w*\\s+)?${ratio}(?!\\d)`) }).first().click({ timeout: 10_000 })
}

async function elegir(page: Page, p: PedidoFlow): Promise<number> {
  await cerrarPaneles(page).catch(() => {})
  await page.locator('.base-prompt-box button:has(mat-icon:text-matches("^crop_"))').first().click({ timeout: 15_000 })
  const opcion = (icono: string) => page.locator(`[role=radio]:has(mat-icon:text-is("${icono}"))`)
  await opcion(p.tipo === 'video' ? 'videocam' : 'image').click({ timeout: 10_000 })
  // Video por «ingredientes» (texto y referencias), no por fotogramas.
  if (p.tipo === 'video') await opcion('chrome_extension').click({ timeout: 10_000 })
  await elegirFormato(page, p.formato)
  await page.getByRole('radio', { name: 'x1', exact: true }).click({ timeout: 10_000 })
  const modelo = p.modelo ?? (p.tipo === 'video' ? MODELOS_VIDEO[0] : modeloImagenBase())
  await desplegableModelo(page).click({ timeout: 10_000 })
  if (p.tipo === 'imagen') {
    // Flow enseña aquí sus modelos: se aprovecha para enterarse de los nuevos (Obsicut los ofrece solo).
    const vistos = imagenesDelMenu(await page.getByRole('menuitem').allInnerTexts().catch(() => []))
    if (vistos.length) modelosVistos.alVer(vistos)
  }
  await page.getByRole('menuitem').filter({ hasText: modelo }).first().click({ timeout: 10_000 })
  return costoEnPanel(page)
}

/**
 * Lee el menú de modelos de imagen de Flow (sin generar nada): abre el panel del compositor, elige «imagen» y mira el
 * desplegable de modelos. Devuelve los de imagen en el orden de Flow, o [] si no pudo leerlos.
 */
export async function leerModelosImagen(page: Page): Promise<string[]> {
  try {
    await page.locator('.base-prompt-box button:has(mat-icon:text-matches("^crop_"))').first().click({ timeout: 15_000 })
    await page.locator('[role=radio]:has(mat-icon:text-is("image"))').click({ timeout: 10_000 })
    await desplegableModelo(page).click({ timeout: 10_000 })
    const items = page.getByRole('menuitem')
    await items.first().waitFor({ timeout: 10_000 })
    return imagenesDelMenu(await items.allInnerTexts())
  } catch {
    return []
  } finally {
    await cerrarPaneles(page).catch(() => {})
  }
}

/** Entra al proyecto de Obsicut de una cuenta y lee ahí los modelos de imagen. [] si no hay proyecto o no pudo. */
export async function leerModelosDeProyecto(page: Page, url: string | undefined): Promise<string[]> {
  if (!url) return []
  try {
    await ir(page, url)
    await caja(page).waitFor({ timeout: 15_000 })
    await page.keyboard.press('Escape').catch(() => {})
    return await leerModelosImagen(page)
  } catch {
    return []
  }
}

/** Quien quiera enterarse de los modelos de imagen que Flow enseña al elegir (main/flow.ts los guarda). */
export const modelosVistos: { alVer: (imagenes: string[]) => void } = { alVer: () => {} }

/** Lee el costo en el panel de ajustes del compositor (abierto): vale cuando dos lecturas seguidas coinciden. Lo cierra. */
async function costoEnPanel(page: Page): Promise<number> {
  const leer = () =>
    page
      .locator('[role=radio]')
      .first()
      .evaluate((d, palabra) => {
        let e = d as HTMLElement
        while (e.parentElement && !new RegExp(palabra, 'i').test(e.innerText)) e = e.parentElement
        return e.innerText
      }, PALABRA_CREDITOS.source)
  let costo = costoDe(await leer())
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(500)
    const otro = costoDe(await leer())
    if (i > 0 && otro === costo) break
    costo = otro
  }
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  if (costo === null) throw new NoEmpezo('Flow no dijo cuánto cuesta. No se generó nada.', '')
  return costo
}

/** Sube una referencia en el panel del «+» del compositor. El usuario ya confirmó sus derechos. */
async function subirReferencia(page: Page, ruta: string): Promise<void> {
  // Un menú o panel que quedó abierto (del pedido o la referencia anterior) tapa el botón de añadir.
  await cerrarPaneles(page).catch(() => {})
  await page.locator('.base-prompt-box button:has(mat-icon:text-is("add"))').first().click({ timeout: 10_000 })
  const panel = page.locator('.cdk-overlay-pane').filter({ has: page.locator('mat-icon:text-is("upload")') }).last()
  const [selector] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 15_000 }),
    panel.locator('button:has(mat-icon:text-is("upload"))').click({ timeout: 10_000 })
  ])
  const ext = extname(ruta).toLowerCase()
  const nombre = `recorte-${randomBytes(4).toString('hex')}${ext}`
  const antes = await referenciasPuestas(page).count()
  const esVideo = ['.mp4', '.mov', '.webm'].includes(ext)
  await selector.setFiles({
    name: nombre,
    mimeType: esVideo ? (ext === '.mov' ? 'video/quicktime' : ext === '.webm' ? 'video/webm' : 'video/mp4') : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg',
    buffer: readFileSync(ruta)
  })
  // Si Flow pide confirmar los derechos de la imagen (el usuario los declaró en Ajustes): solo en un diálogo que
  // hable de derechos. El panel de elegir referencias también es un diálogo, y su último botón es otra imagen.
  await page
    .locator('mat-dialog-container, [role=alertdialog]')
    .filter({ hasText: /derecho|rights|permiso|permission|autoriz/i })
    .locator('button')
    .last()
    .click({ timeout: 3000 })
    .catch(() => {})
  // Está subida cuando deja de decir «Subiendo» (Flow ya no enseña miniatura de lo que subes, solo un icono).
  // Por su nombre sin extensión: Flow enseña los videos subidos sin «.mp4» (las imágenes, con ella).
  const item = panel.locator('button[role=option]').filter({ hasText: nombre.slice(0, -ext.length) }).first()
  await item.waitFor({ timeout: 30_000 }).catch(() => {
    throw new Error(`Flow no empezó a subir la referencia ${ruta}.`)
  })
  // Un video tarda más en subir y procesarse que una imagen.
  for (const limite = Date.now() + (esVideo ? 300_000 : 120_000); ; ) {
    const texto = await item.innerText().catch(() => 'subiendo')
    if (!/subiendo|uploading|cargando|loading|procesando|processing/i.test(texto)) break
    if (Date.now() > limite) throw new Error(`Flow no terminó de subir ${esVideo ? 'el video' : 'la referencia'} ${ruta} a tiempo.`)
    await page.waitForTimeout(1000)
  }
  await item.click({ timeout: 10_000 })
  // Un video recién subido queda puesto al elegirlo; uno que ya estaba enseña antes su tira para recortar el tramo: se usa
  // entero (ya va cortado) con «Añadir a petición».
  if (esVideo) {
    const anadir = page.getByText(/Añadir a petición|Add to prompt/i).first()
    for (const limite = Date.now() + 20_000; (await referenciasPuestas(page).count()) <= antes && Date.now() < limite; ) {
      if (await anadir.isVisible().catch(() => false)) await anadir.click({ timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(500)
    }
  }
  // Elegida, queda puesta como «ingrediente» en el compositor.
  for (const limite = Date.now() + 10_000; (await referenciasPuestas(page).count()) <= antes; ) {
    if (Date.now() > limite) throw new Error(`Flow subió la referencia ${ruta} pero no la puso en el pedido.`)
    await page.waitForTimeout(300)
  }
}

/** El costo con lo que ya está puesto en el compositor (un video a editar cambia lo que dura y lo que cuesta). */
async function costoAhora(page: Page): Promise<number> {
  await cerrarPaneles(page).catch(() => {})
  await page.locator('.base-prompt-box button:has(mat-icon:text-matches("^crop_"))').first().click({ timeout: 15_000 })
  await page.waitForTimeout(800)
  return costoEnPanel(page)
}

/** Las referencias puestas en el compositor (antes iban en `.prompt-top-row`; ahora son «ingredientes»). */
const referenciasPuestas = (page: Page) =>
  page.locator('.base-prompt-box flow-ingredient-chip, .base-prompt-box flow-image-ingredient-chip, .base-prompt-box flow-video-ingredient-chip, .base-prompt-box .prompt-top-row img')

async function ponerReferencias(page: Page, rutas: string[]) {
  // Las del pedido anterior se quitan: cada una se quita al pulsarla (enseña una ✕).
  for (let i = await referenciasPuestas(page).count(); i > 0; i--) {
    await page
      .locator('.base-prompt-box flow-ingredient-chip button, .base-prompt-box flow-image-ingredient-chip button, .base-prompt-box button:has(mat-icon:text-is("cancel"))')
      .first()
      .click({ timeout: 5000 })
    await page.waitForTimeout(400)
  }
  if (await referenciasPuestas(page).count()) throw new Error('No pude quitar las referencias del pedido anterior en Flow.')
  for (const ruta of rutas) await subirReferencia(page, ruta)
}

/** Cierra lo que quedó abierto en Flow (el panel de referencias, un menú): si no, tapa el compositor al siguiente pedido. */
export async function cerrarPaneles(page: Page): Promise<void> {
  // Un menú abierto, el fondo transparente que deja al cerrarse a medias, o la hoja de abajo que Flow abre en su vista
  // estrecha al pulsar una tarjeta («Eliminar»): cualquiera tapa el compositor y el siguiente pedido falla.
  const abierto = page.locator('.cdk-overlay-pane, .cdk-overlay-backdrop-showing, flow-mobile-long-press-menu .backdrop')
  for (let i = 0; i < 3 && (await abierto.count().catch(() => 0)) > 0; i++) {
    await page.keyboard.press('Escape').catch(() => {})
    await page.waitForTimeout(400)
  }
  const cerrar = page.locator('.cdk-overlay-pane button:has(mat-icon:text-is("close"))').first()
  if (await cerrar.count().catch(() => 0)) await cerrar.click({ timeout: 3000 }).catch(() => {})
  // Si Escape no los cerró, un clic en su fondo sí (es lo que hace la persona).
  for (const fondo of ['flow-mobile-long-press-menu .backdrop', '.cdk-overlay-backdrop-showing']) {
    const f = page.locator(fondo).first()
    if (await f.count().catch(() => 0)) {
      await f.click({ timeout: 3000, force: true, position: { x: 5, y: 5 } }).catch(() => {})
      await page.waitForTimeout(300)
    }
  }
}

/** Flow avisa en el compositor cuando no hay puntos para lo elegido. */
async function sinPuntos(page: Page): Promise<boolean> {
  return (await page.locator('.base-prompt-box button[aria-label*="insuficiente" i], .base-prompt-box button[aria-label*="insufficient" i]').count().catch(() => 0)) > 0
}

/** El texto de un prompt como lo enseña Flow en su tarjeta mientras genera: sin saltos ni espacios dobles. */
const plano = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * Una pestaña de Flow en el proyecto de Obsicut, donde se mandan los pedidos de una cuenta uno
 * tras otro sin esperar a que acaben: Flow los genera a la vez (se probó con 8 imágenes).
 *
 * Cómo se sabe cuál tarjeta es de cada pedido: las nuevas salen siempre arriba y, mientras
 * genera, la tarjeta enseña el prompt (así se confirma que es la suya). Al terminar Flow cambia
 * la tarjeta por otra con la imagen en el mismo sitio. Cada pedido guarda cuántas tarjetas se
 * habían puesto en la pestaña al mandarlo (`puestas`): la suya está en la posición
 * `puestas ahora − puestas suyas`.
 */
export class PestanaFlow {
  /** Tarjetas que Obsicut ha puesto arriba en esta pestaña (pedidos y referencias subidas). */
  puestas = 0
  /** Los pedidos que siguen generando en la pestaña. */
  enMarcha = 0
  proyecto: string | undefined
  /** Lo último elegido en el compositor y su costo: si el siguiente pide lo mismo no se vuelve a elegir. */
  private elegido: { clave: string; costo: number } | null = null
  private cola: Promise<unknown> = Promise.resolve()

  readonly page: Page

  constructor(page: Page) {
    this.page = page
  }

  /** Lo que toca el compositor o los menús (elegir, escribir, mandar, bajar): de uno en uno. */
  aSolas<T>(fn: () => Promise<T>): Promise<T> {
    const r = this.cola.then(fn, fn)
    this.cola = r.catch(() => {})
    return r
  }

  /** Tras un fallo no se sabe qué quedó elegido en el compositor: el siguiente pedido lo vuelve a elegir. */
  olvidarEleccion(): void {
    this.elegido = null
  }

  async costo(p: PedidoFlow): Promise<number> {
    const clave = `${p.tipo}|${p.formato}|${p.modelo ?? ''}`
    if (this.elegido?.clave === clave) return this.elegido.costo
    this.elegido = null
    const costo = await elegir(this.page, p)
    this.elegido = { clave, costo }
    return costo
  }

  tarjeta(puestaSuya: number): Locator {
    return this.page.locator('flow-tile-container').nth(this.puestas - puestaSuya)
  }

  /**
   * La primera tarjeta ya hecha y su posición: la marca para contar las que salen encima. Una imagen se reconoce por su
   * data-media-id; un video no lo tiene (ni los generados ni los subidos para editar), así que vale el src de su video.
   */
  ancla(): Promise<Ancla | null> {
    return this.page.evaluate(() => {
      const idDe = (t: Element) =>
        t.querySelector('[data-media-id]')?.getAttribute('data-media-id') || t.querySelector('video[src]')?.getAttribute('src') || ''
      const ts = [...document.querySelectorAll('flow-tile-container')]
      const i = ts.findIndex((t) => idDe(t))
      return i < 0 ? null : { i, id: idDe(ts[i]) }
    })
  }

  /** Cuántas tarjetas salieron encima de la marca desde que se tomó. */
  async nuevasDesde(ancla: Ancla | null): Promise<number> {
    if (!ancla) return 0
    const j = await this.page.evaluate(
      (id) =>
        [...document.querySelectorAll('flow-tile-container')].findIndex(
          (t) => (t.querySelector('[data-media-id]')?.getAttribute('data-media-id') || t.querySelector('video[src]')?.getAttribute('src')) === id
        ),
      ancla.id
    )
    return j < 0 ? 0 : Math.max(0, j - ancla.i)
  }
}

type Ancla = { i: number; id: string }

/**
 * Espera a que salga arriba la tarjeta del pedido: una más encima de la marca y, arriba, su
 * prompt (los prompts suelen empezar igual: lo que manda es la marca). Si no sale, Flow no lo
 * empezó y no gastó.
 */
async function esperarQueEmpiece(pest: PestanaFlow, prompt: string, ancla: Ancla | null) {
  const { page } = pest
  const inicio = plano(prompt).slice(0, 40)
  const limite = Date.now() + EMPIEZA_MS
  for (;;) {
    const arriba = await page
      .locator('flow-tile-container')
      .first()
      .evaluate((d) => (d as HTMLElement).innerText)
      .catch(() => '')
    if (plano(arriba).includes(inicio) && (!ancla || (await pest.nuevasDesde(ancla)) >= 1)) return
    if (Date.now() > limite) {
      const aviso = await avisos(page)
      throw new NoEmpezo(`Flow no empezó a generar${aviso ? `: ${aviso}` : ' (¿sin créditos?)'}.`, aviso)
    }
    await page.waitForTimeout(700)
  }
}

/** Espera a que la tarjeta termine (sin % y con imagen o reproducir). La tarjeta se busca cada vez: Flow la cambia al acabar. */
/**
 * Las tarjetas de error del proyecto (Flow cambia la del pedido por una que dice «Error» y que devolverá el importe):
 * su texto, para contar las nuevas. Una así no tiene nada que bajar.
 */
export async function tarjetasConError(page: Page): Promise<string[]> {
  return page
    .locator('flow-tile-container')
    .evaluateAll((ds) =>
      ds
        .map((d) => (d as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
        .filter((t) => /^(warning\s*)?Error\b/i.test(t) || /reembols|refund/i.test(t))
    )
    .catch(() => [])
}

/** Lo que se le dice al usuario de una tarjeta de error de Flow. */
export function motivoDeError(texto: string): string {
  const persona = /prominent person|persona (conocida|famosa|reconocible)|public figure/i.test(texto)
  const daniño = /harmful|dañin|perjudicial/i.test(texto)
  const motivo = persona
    ? 'Flow bloqueó el resultado porque puede salir una persona famosa o reconocible (no deja usar a gente conocida, aunque el resultado sea otro personaje). Usa un video donde no salga nadie conocido'
    : daniño
      ? 'Flow bloqueó el resultado porque le pareció contenido dañino (por ejemplo, un animal comiendo algo que le hace daño, o violencia). Pídelo de otra forma'
      : `Flow no lo generó: ${texto.replace(/^(warning\s*)?Error\s*/i, '').slice(0, 200)}`
  return `${motivo}. Flow devuelve los puntos de un resultado bloqueado (puede tardar unos minutos).`
}

async function esperarQueTermine(page: Page, tarjeta: () => Locator, tipo: PedidoFlow['tipo'], erroresAntes = -1) {
  const fin = Date.now() + TERMINA_MS
  let ultimoAvance = Date.now()
  while (Date.now() < fin) {
    // Si apareció una tarjeta de error nueva, es la del pedido: no hay nada que esperar ni que bajar.
    if (erroresAntes >= 0) {
      const errores = await tarjetasConError(page)
      if (errores.length > erroresAntes) throw new BloqueadoEnFlow(motivoDeError(errores[0]))
    }
    const e = await tarjeta()
      .evaluate((d, esVideo) => {
        const texto = (d as HTMLElement).innerText
        const img = d.querySelector('img')
        const avanza = /\d+\s*%/.test(texto)
        // Solo una tarjeta generada (con «redo») puede ser el resultado: una subida (el video o la foto de referencia)
        // también tiene «play», y bajarla en su lugar fallaba o traía lo que se subió.
        const generada = [...d.querySelectorAll('mat-icon, i')].some((i) => i.textContent?.trim() === 'redo')
        return { avanza, lista: !avanza && generada && (esVideo ? /play_(arrow|circle)/.test(texto) : !!img?.complete && img.naturalWidth > 0), texto }
      }, tipo === 'video')
      .catch(() => ({ avanza: true, lista: false, texto: '' }))
    if (e.lista) return
    if (e.avanza) ultimoAvance = Date.now()
    else if (Date.now() - ultimoAvance > 60_000) throw new Error(`Flow no lo generó: ${e.texto.replace(/\s+/g, ' ').slice(0, 200)}`)
    await page.waitForTimeout(2000)
  }
  throw new Error('Flow no terminó en 10 minutos.')
}

/** Pone la extensión que corresponde a lo bajado (Edge lo deja con un nombre sin extensión). */
function conExtension(ruta: string, tipo: PedidoFlow['tipo']): string {
  const b = readFileSync(ruta).subarray(0, 12)
  const ext =
    b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG'
      ? '.png'
      : b[0] === 0xff && b[1] === 0xd8
        ? '.jpg'
        : b.toString('ascii', 8, 12) === 'WEBP'
          ? '.webp'
          : b.toString('ascii', 4, 8) === 'ftyp'
            ? '.mp4'
            : tipo === 'video'
              ? '.mp4'
              : '.png'
  const final = `${ruta}${ext}`
  renameSync(ruta, final)
  return final
}

/**
 * Abre el menú de la tarjeta (clic derecho) y elige «download». Con varios pedidos a la vez puede haber un menú de Flow
 * abierto (el de la cuenta, «Se restablece el…») que tapa el clic: antes de cada intento se cierran los paneles y,
 * si aun así algo tapa la tarjeta, el clic derecho se manda a la tarjeta misma.
 */
async function abrirMenuYBajar(page: Page, tarjeta: Locator): Promise<void> {
  const descargar = () => page.getByRole('menuitem').filter({ has: page.locator('mat-icon:text-is("download")') }).first()
  let ultimo: unknown = null
  for (let intento = 0; intento < 4; intento++) {
    await cerrarPaneles(page).catch(() => {})
    try {
      await tarjeta.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {})
      if (intento < 2) await tarjeta.click({ button: 'right', timeout: 6000 })
      else {
        await tarjeta.evaluate((d) => {
          const r = d.getBoundingClientRect()
          d.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }))
        })
      }
      await descargar().click({ timeout: 6000 })
      return
    } catch (e) {
      ultimo = e
      await page.waitForTimeout(600)
    }
  }
  throw new Error(`No pude abrir el menú de descarga de Flow: ${ultimo instanceof Error ? ultimo.message.split('\n')[0] : String(ultimo)}`)
}

/**
 * Baja lo de la tarjeta con la opción «download» de su menú. Justo al terminar un clip, Flow aún no tiene el archivo
 * listo: el clic no hace nada, la descarga se cancela o se queda parada (visto con Flow real; bajaba solo cuando alguien
 * abría Flow y lo volvía a pedir). Así que cada intento espera a que empiece y avance, y si no, se vuelve a pedir.
 */
async function bajar(page: Page, b: Browser, tarjeta: Locator, carpeta: string, tipo: PedidoFlow['tipo']): Promise<string> {
  // El navegador cancela las descargas si la carpeta viene con «/» en Windows (visto con Flow real): siempre con resolve.
  carpeta = resolve(carpeta)
  mkdirSync(carpeta, { recursive: true })
  const cdp = await b.newBrowserCDPSession()
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: carpeta, eventsEnabled: true })
  // Lo que pasa con la descarga del intento en curso.
  let actual: { guid: string; empezo: boolean; avance: number; estado: 'nada' | 'bajando' | 'hecha' | 'cancelada' } = { guid: '', empezo: false, avance: 0, estado: 'nada' }
  cdp.on('Browser.downloadWillBegin', (e) => {
    if (actual.guid) return
    actual.guid = e.guid
    actual.empezo = true
    actual.estado = 'bajando'
    actual.avance = Date.now()
  })
  cdp.on('Browser.downloadProgress', (e) => {
    if (e.guid !== actual.guid) return
    actual.avance = Date.now()
    if (e.state === 'completed') actual.estado = 'hecha'
    if (e.state === 'canceled') actual.estado = 'cancelada'
  })
  try {
    let ultimo = ''
    for (let intento = 0; intento < INTENTOS_BAJAR; intento++) {
      if (intento) await page.waitForTimeout(ESPERA_ENTRE_BAJADAS_MS)
      actual = { guid: '', empezo: false, avance: 0, estado: 'nada' }
      const pedido = Date.now()
      await abrirMenuYBajar(page, tarjeta)
      for (;;) {
        await page.waitForTimeout(500)
        if (actual.estado === 'hecha') return conExtension(join(carpeta, actual.guid), tipo)
        if (actual.estado === 'cancelada') {
          ultimo = 'se canceló'
          break
        }
        if (!actual.empezo && Date.now() - pedido > REINTENTO_BAJAR_MS) {
          ultimo = 'no empezó'
          break
        }
        if (actual.empezo && Date.now() - actual.avance > PARADA_BAJAR_MS) {
          ultimo = 'se quedó parada'
          await cdp.send('Browser.cancelDownload', { guid: actual.guid }).catch(() => {})
          break
        }
      }
    }
    throw new Error(`Flow no dejó bajar lo generado (la descarga ${ultimo}, ${INTENTOS_BAJAR} intentos). Sigue en su proyecto: tráelo con recuperar_de_flow.`)
  } finally {
    await cdp.detach().catch(() => {})
  }
}

const REINTENTO_BAJAR_MS = 15_000
const PARADA_BAJAR_MS = 30_000
const ESPERA_ENTRE_BAJADAS_MS = 8000
const INTENTOS_BAJAR = 10

/** Se cortó con el pedido ya empezado en Flow (lo pagado sigue allí): se puede recuperar. */
export class CortadoEnFlow extends Error {}

/** Lo que identifica una tarjeta terminada: el id de su imagen o el src de su video (como `ancla`). */
const idDe = (tarjeta: Locator): Promise<string> =>
  tarjeta
    .evaluate((t) => t.querySelector('[data-media-id]')?.getAttribute('data-media-id') || t.querySelector('video[src]')?.getAttribute('src') || '')
    .catch(() => '')

/** Los ids de las tarjetas ya hechas del proyecto, en orden (las nuevas arriba). Un clip hecho puede salir solo como su portada. */
export function idsHechas(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('flow-tile-container')]
      .map(
        (t) =>
          t.querySelector('[data-media-id]')?.getAttribute('data-media-id') ||
          t.querySelector('video[src]')?.getAttribute('src') ||
          t.querySelector('img[src]')?.getAttribute('src') ||
          ''
      )
      .filter(Boolean)
  )
}

/**
 * Trae lo que Flow generó para un pedido que se cortó (se cerró el navegador o la app): en la pestaña del proyecto, la
 * tarjeta del tipo pedido que salió después de las que había al empezar (`vistos`) y no se bajó ya (`yaBajados`). Si aún
 * está generando, espera a que termine. Devuelve el archivo y el id de la tarjeta.
 */
export async function recuperarEnPestana(
  b: Browser,
  pest: PestanaFlow,
  pedido: { tipo: PedidoFlow['tipo']; vistos: string[]; yaBajados: string[] },
  carpeta: string,
  enDescarga: <T>(fn: () => Promise<T>) => Promise<T>
): Promise<{ archivo: string; id: string }> {
  const { page } = pest
  // La pestaña puede venir de antes: se vuelve a cargar para ver el proyecto como está ahora.
  if (pest.proyecto) await ir(page, pest.proyecto)
  await page.locator('flow-tile-container').first().waitFor({ timeout: 30_000 }).catch(() => {})
  const esVideo = pedido.tipo === 'video'
  const fin = Date.now() + TERMINA_MS
  // Al volver a abrir el proyecto, Flow tarda en enseñar lo que sigue generando: si no sale nada nuevo, se recarga y se
  // espera un rato (más con un video) antes de dar por hecho que no lo generó.
  const sinNada = Date.now() + (esVideo ? 6 : 2) * 60_000
  let recargado = Date.now()
  while (Date.now() < fin) {
    const ts = await page.evaluate(() =>
      [...document.querySelectorAll('flow-tile-container')].map((t) => {
        // Un clip ya hecho, al volver a abrir el proyecto, sale como su portada (img) con «play_circle», sin <video>.
        const iconos = [...t.querySelectorAll('mat-icon')].map((x) => x.textContent?.trim())
        const id =
          t.querySelector('[data-media-id]')?.getAttribute('data-media-id') ||
          t.querySelector('video[src]')?.getAttribute('src') ||
          t.querySelector('img[src]')?.getAttribute('src') ||
          ''
        const video = !!t.querySelector('video') || iconos.includes('play_circle') || iconos.includes('play_arrow')
        // Una tarjeta hecha puede enseñar «100 %» encima: genera la que aún no tiene imagen, portada ni video.
        return { id, video, generada: iconos.includes('redo'), generando: !id && /\d+\s*%/.test((t as HTMLElement).innerText) }
      })
    )
    const i = ts.some((t) => t.generando) ? -1 : cualEs(ts, pedido.vistos, pedido.yaBajados, esVideo)
    if (i < 0) {
      if (!ts.some((t) => t.generando) && Date.now() > sinNada) {
        throw new Error('En el proyecto de Flow no hay nada nuevo de ese pedido: Flow no llegó a generarlo (o ya se bajó).')
      }
      if (Date.now() - recargado > 15_000) {
        await page.reload().catch(() => {})
        recargado = Date.now()
      }
      await page.waitForTimeout(3000)
      continue
    }
    const tarjeta = page.locator('flow-tile-container').nth(i)
    const archivo = await pest.aSolas(() => enDescarga(() => bajar(page, b, tarjeta, carpeta, pedido.tipo)))
    return { archivo, id: ts[i].id }
  }
  throw new Error('Flow sigue generándolo después de 10 minutos. Prueba recuperar_de_flow más tarde.')
}

/**
 * Cuál de las tarjetas (las nuevas arriba) es la del pedido. Solo cuentan las generadas (las subidas no tienen «redo») del
 * tipo pedido, encima de la primera que ya estaba al empezar (`vistos`; al recargar Flow puede cargar más de las de abajo)
 * y sin bajar aún: de esas, la más antigua (las de encima son de pedidos posteriores). Si ninguna de antes aparece (los
 * ids de un video pueden cambiar al recargar), las nuevas son las que sobran arriba. -1 si no hay.
 */
export function cualEs(ts: { id: string; video: boolean; generada: boolean }[], vistos: string[], yaBajados: string[], esVideo: boolean): number {
  const antes = new Set(vistos)
  const bajados = new Set(yaBajados)
  let tope = ts.findIndex((t) => antes.has(t.id))
  if (tope < 0) tope = vistos.length ? Math.max(0, ts.length - vistos.length) : ts.length
  for (let i = tope - 1; i >= 0; i--) {
    const t = ts[i]
    if (t.id && t.generada && t.video === esVideo && !bajados.has(t.id)) return i
  }
  return -1
}

/** ¿Falló porque se cerró el navegador o la pestaña de Flow (a mano, o porque alguien cerró el programa)? */
export function seCerro(page: Page, b: Browser, e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e)
  return page.isClosed() || !b.isConnected() || /has been closed|browser.*closed|target closed|disconnected|Target crashed/i.test(m)
}

/** Qué decir cuando se cerró el navegador con el pedido ya empezado: lo pagado no se pierde, está en la web de Flow. */
export function cerradoAMedias(p: Pick<PedidoFlow, 'tipo'>, creditos: number, proyecto: string | undefined): string {
  const que = p.tipo === 'video' ? 'el clip' : 'la imagen'
  return `Se cerró el navegador de Flow mientras generaba. Flow ya había empezado ${que}${creditos > 0 ? ` (gastó ${creditos} créditos)` : ''}, así que ` +
    `sigue en el proyecto de Obsicut en la web de Flow${proyecto ? ` (${proyecto})` : ' (flow.google.com)'}: tráelo con recuperar_de_flow ` +
    '(sin preguntarle al usuario). No lo pidas otra vez: gastaría de nuevo.'
}

/** Abre la pestaña de Flow de la cuenta en el proyecto de Obsicut (o crea uno). */
export async function abrirPestanaFlow(b: Browser, url: string | undefined): Promise<PestanaFlow> {
  const p = new PestanaFlow(await abrirPagina(b))
  p.proyecto = await proyecto(p.page, url)
  return p
}

/**
 * Genera el pedido en la pestaña y lo baja a `carpeta`. Mandarlo y bajarlo van de uno en uno;
 * la espera mientras Flow genera, a la vez con los demás pedidos de la pestaña. Si cuesta más
 * que el tope, no genera.
 */
export async function generarEnPestana(
  b: Browser,
  pest: PestanaFlow,
  p: PedidoFlow,
  tope: number,
  carpeta: string,
  enDescarga: <T>(fn: () => Promise<T>) => Promise<T>,
  alEmpezar?: (vistos: string[], creditos: number) => void
): Promise<{ creditos: number; archivo: string; id?: string }> {
  const { page } = pest
  const { creditos, suya, erroresAntes } = await pest.aSolas(async () => {
    // Todo lo que salga arriba desde aquí (referencias subidas y la tarjeta del pedido) se cuenta con esta marca,
    // también si algo falla: de eso depende encontrar las tarjetas de los demás pedidos de la pestaña.
    const marca = await pest.ancla()
    try {
      let creditos = await pest.costo(p)
      // Editando un video, lo que cuesta depende de lo que dura: se mira cuando ya está puesto.
      if (!p.video && creditos > tope) throw new NoEmpezo(`Cuesta ${creditos} créditos y el tope es ${tope}. No se generó nada.`, '')
      if (!p.video && creditos > 0 && (await sinPuntos(page))) {
        throw new NoEmpezo(`A esta cuenta de Flow no le quedan puntos para esto (cuesta ${creditos}). No se generó nada.`, 'puntos insuficientes')
      }
      await ponerReferencias(page, [...(p.referencias ?? []), ...(p.video ? [p.video] : [])])
      if (p.video) {
        // Lo elegido ya no vale para el siguiente pedido (el costo era el de este video).
        pest.olvidarEleccion()
        // Si Flow no dice el costo con el video puesto es que no lo acepta (muy corto, por ejemplo): no es culpa de la
        // cuenta, así que es un error normal (un NoEmpezo la dejaría descansando como si no tuviera puntos).
        creditos = await costoAhora(page).catch((e) => {
          if (e instanceof NoEmpezo) throw new Error(`Flow no acepta este video para editarlo (dura menos de ${MIN_EDITAR_VIDEO_S} s o no lo admite). No se generó nada.`)
          throw e
        })
        if (creditos > tope) throw new NoEmpezo(`Editar este video cuesta ${creditos} puntos y el tope es ${tope}. No se generó nada.`, '')
        if (creditos > 0 && (await sinPuntos(page))) {
          throw new NoEmpezo(`A esta cuenta de Flow no le quedan puntos para esto (cuesta ${creditos}). No se generó nada.`, 'puntos insuficientes')
        }
      }
      await caja(page).click({ timeout: 10_000 })
      await page.keyboard.insertText(p.prompt.split(/\s+/).join(' '))
      await page.waitForTimeout(400)
      const ancla = await pest.ancla()
      const erroresAntes = (await tarjetasConError(page)).length
      await boton(page, 'arrow_forward').last().click({ timeout: 10_000 })
      await esperarQueEmpiece(pest, p.prompt, ancla)
      // Flow ya lo empezó (y cobró): lo que ya había en el proyecto, para encontrar lo suyo si algo se corta.
      if (alEmpezar) alEmpezar(await idsHechas(page).catch(() => []), creditos)
      // Las referencias y la del pedido (arriba del todo); si no había marca (proyecto vacío), la del pedido.
      pest.puestas += Math.max(1, await pest.nuevasDesde(marca))
      return { creditos, suya: pest.puestas, erroresAntes }
    } catch (e) {
      pest.puestas += await pest.nuevasDesde(marca).catch(() => 0)
      pest.olvidarEleccion()
      // Que no quede abierto el panel de referencias o un menú: taparía el compositor en el siguiente pedido.
      await cerrarPaneles(page)
      throw e
    }
  })
  pest.enMarcha++
  try {
    await esperarQueTermine(page, () => pest.tarjeta(suya), p.tipo, erroresAntes)
    const id = await idDe(pest.tarjeta(suya))
    const archivo = await pest.aSolas(() => enDescarga(() => bajar(page, b, pest.tarjeta(suya), carpeta, p.tipo)))
    return { creditos, archivo, ...(id ? { id } : {}) }
  } catch (e) {
    // Flow ya lo empezó (y cobró): si se cerró el navegador o la pestaña, lo hecho sigue en el proyecto de Flow.
    if (seCerro(page, b, e)) throw new CortadoEnFlow(cerradoAMedias(p, creditos, pest.proyecto))
    // Si falló al bajarlo, puede que no hubiera nada que bajar: Flow cambió su tarjeta por una de error (bloqueado).
    if (!(e instanceof BloqueadoEnFlow)) {
      const errores = await tarjetasConError(page)
      if (erroresAntes >= 0 && errores.length > erroresAntes) throw new BloqueadoEnFlow(motivoDeError(errores[0]))
    }
    throw e
  } finally {
    pest.enMarcha--
  }
}
