// Dibujo real del lienzo de tarjetas, sin proveedores, render de Three.js ni descargas.
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const codigo = readFileSync(new URL('../python/motor3d/explicativo/tarjetas.js', import.meta.url), 'utf8')
const browser = await chromium.launch({ channel: process.env.OBSICUT_CHROMIUM || 'chrome', headless: true })
try {
  const pagina = await browser.newPage({ offline: true })
  const resultados = await pagina.evaluate(async fuente => {
    const url = URL.createObjectURL(new Blob([fuente], { type: 'text/javascript' }))
    const { dibujar, coloresDe } = await import(url)
    URL.revokeObjectURL(url)
    const lienzo = document.createElement('canvas')
    lienzo.width = 2048
    lienzo.height = 480
    const ctx = lienzo.getContext('2d', { willReadFrequently: true })
    let extremos
    const pintar = ctx.fillText.bind(ctx)
    ctx.fillText = (valor, x, y, max = Infinity) => {
      extremos = [valor, x, x + Math.min(ctx.measureText(valor).width, max)]
      if (max === Infinity) pintar(valor, x, y)
      else pintar(valor, x, y, max)
    }
    return [0.5, 1].flatMap(E => [[1234567.8, 0], [0, 12.3], [-100, 4]].map(cuenta => {
      const tj = { tipo: 'cifra', cuenta, valor: '0', prefijo: '$', sufijo: ' USD', decimales: 2 }
      const op = { E, col: coloresDe('#111111', false), en: 0 }
      const { w, h } = dibujar(ctx, tj, { ...op, medir: true, t: 0 })
      const cuadros = []
      for (const t of [0, 0.2, 0.6, 1.1]) {
        ctx.clearRect(0, 0, lienzo.width, lienzo.height)
        const tam = dibujar(ctx, tj, { ...op, t })
        const [valor, izq, der] = extremos
        if (tam.w !== w || tam.h !== h || izq < 0 || der > w || !ctx.getImageData(w / 2, h / 2, 1, 1).data[3]) throw Error('Cifra fuera de su tarjeta ' + valor)
        cuadros.push(valor)
      }
      return cuadros
    }))
  }, codigo)
  assert.equal(resultados.length, 6)
  for (const cuadros of resultados) {
    assert.notEqual(cuadros[0], cuadros.at(-1))
    for (const valor of cuadros) assert.match(valor, /,\d{2} USD$/)
  }
  console.log('24 cuadros con cifras animadas y decimales dentro de sus tarjetas.')
} finally {
  await browser.close()
}
