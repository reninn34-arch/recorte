// `kit.py letra-de`: de un cuadro de la referencia saca la letra del texto (la compara dibujando las candidatas), sus
// efectos (contorno, sombra, brillo, giro) y su entrada, como texto editable. Las letras de Google se bajan aparte solo para
// comparar y solo la que gana entra en «Mis letras». Sin red: Google Fonts se finge aquí.
// npm run prueba:letra-de
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'letra-de-')))
process.env.RECORTE_USERDATA = join(dir, 'datos')
const python = process.env.RECORTE_PYTHON || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python')
const fuentes = resolve('python', 'fuentes')

// Google Fonts fingido: el catálogo trae Anton (que aquí no está en kit/fuentes/) y su archivo es el de Obsicut.
const fetchReal = globalThis.fetch
const pedidosGoogle = []
globalThis.fetch = async (url, opciones) => {
  const u = String(url)
  if (u.startsWith('https://raw.githubusercontent.com/google/fonts/')) {
    return new Response('Family,Group,Tag,Weight\nAnton,,/Sans/Grotesque,90\nOswald,,/Sans/Grotesque,80\n')
  }
  if (u.startsWith('https://fonts.googleapis.com/css2?')) {
    pedidosGoogle.push(decodeURIComponent(u))
    if (/family=Anton(&|:|$)/.test(decodeURIComponent(u))) {
      return new Response('@font-face { src: url(https://fonts.gstatic.com/s/anton/v1/anton.ttf) format("truetype"); }')
    }
    return new Response('', { status: 400 })
  }
  if (u === 'https://fonts.gstatic.com/s/anton/v1/anton.ttf') return new Response(readFileSync(join(fuentes, 'Anton-Regular.ttf')))
  if (u.startsWith('https://') ) return new Response('', { status: 404 })
  return fetchReal(url, opciones)
}

const { letraParaKit, listarBiblioteca } = await import('../src/main/bibliotecaletras.ts')
const { servirGraficos, datosServidorLetra } = await import('../src/main/servidorgraficos.ts')

// Cuadros de prueba: el texto con su letra y sus efectos, sobre un fondo con degradado y algo de ruido (como un video).
const DIBUJAR = String.raw`
import sys, subprocess, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
F, salida = sys.argv[1], sys.argv[2]
def fondo(W, H):
    y = np.linspace(0, 1, H)[:, None, None]; x = np.linspace(0, 1, W)[None, :, None]
    a = (np.array([40, 70, 120]) * (1 - y) + np.array([200, 120, 60]) * y) * (0.8 + 0.2 * x)
    a = a + np.random.default_rng(0).normal(0, 3, a.shape)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
def caso(nombre, fuente, texto, tam, color, pos, contorno=0, ccont=(0, 0, 0), sombra=None, csombra=(0, 0, 0), brillo=0,
         cbrillo=(255, 210, 60), esp=0, giro=0):
    im = fondo(1080, 1920); W, H = im.size
    f = ImageFont.truetype(F + '/' + fuente, tam)
    capa = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    def esc(d, dx=0, dy=0, **kw):
        if esp == 0:
            d.text((pos[0] + dx, pos[1] + dy), texto, font=f, anchor='mm', **kw)
        else:
            tot = f.getlength(texto) + esp * tam * (len(texto) - 1); x = pos[0] - tot / 2
            for i, ch in enumerate(texto):
                d.text((x + f.getlength(texto[:i]) + i * esp * tam + dx, pos[1] + dy), ch, font=f, anchor='lm', **kw)
    if brillo:
        m = Image.new('L', (W, H), 0); esc(ImageDraw.Draw(m), fill=255, stroke_width=int(brillo * 0.5), stroke_fill=255)
        m = m.filter(ImageFilter.GaussianBlur(brillo * 0.4)); capa.paste(Image.new('RGBA', (W, H), cbrillo + (255,)), (0, 0), m)
    if sombra:
        m = Image.new('L', (W, H), 0); esc(ImageDraw.Draw(m), dx=sombra[0], dy=sombra[1], fill=255, stroke_width=contorno, stroke_fill=255)
        capa.paste(Image.new('RGBA', (W, H), csombra + (255,)), (0, 0), m)
    esc(ImageDraw.Draw(capa), fill=color + (255,), stroke_width=contorno, stroke_fill=ccont + (255,))
    if giro:
        capa = capa.rotate(-giro, center=pos, resample=Image.BICUBIC)
    im.paste(capa, (0, 0), capa); im.save(salida + '/' + nombre)
caso('contorno-sombra.png', 'Anton-Regular.ttf', 'OFERTA HOY', 150, (255, 255, 255), (540, 500), contorno=7, sombra=(9, 9), csombra=(120, 0, 30))
caso('brillo.png', 'Pacifico-Regular.ttf', 'Hola amigos', 110, (255, 250, 235), (540, 900), brillo=30, cbrillo=(255, 200, 40))
caso('girado.png', 'BebasNeue-Regular.ttf', 'NUEVO LOOK', 140, (255, 214, 10), (540, 1300), contorno=5, ccont=(20, 20, 20), esp=0.06, giro=-6)
# Un video: el texto entra subiendo en el segundo 1.
W, H, fps = 540, 960, 20
f = ImageFont.truetype(F + '/Anton-Regular.ttf', 80)
p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fps),
                      '-i', '-', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '16', salida + '/sube.mp4'], stdin=subprocess.PIPE)
for i in range(fps * 3):
    t = i / fps; im = fondo(W, H); k = min(1, max(0, (t - 1) / 0.5))
    if t >= 1:
        capa = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(capa).text((W / 2, H / 2 + 120 * (1 - k) ** 2), 'GRAN VENTA', font=f, anchor='mm', fill=(255, 255, 255, int(255 * k)),
                                  stroke_width=4, stroke_fill=(0, 0, 0, int(255 * k)))
        im.paste(capa, (0, 0), capa)
    p.stdin.write(np.asarray(im).tobytes())
p.stdin.close(); assert p.wait() == 0
# Videos como los pinta el editor: el texto quieto desde 0.5 s; se va a los 3 s en 0.4 s (opacidad de 1 a 0, con su
# escala o su desenfoque), o late, respira, se balancea o tiembla (de un estado al otro en línea recta).
fps = 30
base = Image.new('RGBA', (W, H), (0, 0, 0, 0))
ImageDraw.Draw(base).text((W / 2, H / 2), 'GRAN VENTA', font=f, anchor='mm', fill=(255, 255, 255, 255), stroke_width=4, stroke_fill=(0, 0, 0, 255))
rng = np.random.default_rng(1)
def animado(nombre, sale=None, bucle=None, total=4.5):
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fps),
                          '-i', '-', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '16', salida + '/' + nombre], stdin=subprocess.PIPE)
    fd = np.asarray(fondo(W, H)).astype(np.float32)
    for i in range(int(fps * total)):
        t = i / fps
        im = Image.fromarray(np.clip(fd + rng.normal(0, 2, fd.shape), 0, 255).astype(np.uint8))
        esc, giro, alfa, borroso = 1.0, 0.0, 1.0, 0.0
        if bucle and 0.5 <= t < total - 0.5:
            per, e, g = {'latido': (0.8, 0.08, 0), 'respirar': (2.0, 0.04, 0), 'balanceo': (1.4, 0, 4), 'temblor': (0.16, 0, 1.5)}[bucle]
            fase = ((t - 0.5) / (per / 2)) % 2
            k = fase if fase < 1 else 2 - fase
            esc, giro = 1 + e * k, (g * (2 * k - 1) if g else 0)
        if sale and t >= 3.0:
            q = min(1, (t - 3.0) / 0.4)
            alfa = 0.0 if sale == 'golpe' else 1 - q
            esc = {'encoger': 1 - 0.6 * q, 'agrandar': 1 + 0.4 * q}.get(sale, 1.0)
            borroso = 0.3 * 80 * q if sale == 'desenfoque' else 0
        if t >= 0.5 and alfa > 0:
            capa = base.rotate(giro, center=(W / 2, H / 2), resample=Image.BICUBIC) if giro else base
            if esc != 1:
                nw, nh = int(W * esc), int(H * esc)
                g2 = capa.resize((nw, nh), Image.BICUBIC)
                capa = Image.new('RGBA', (W, H), (0, 0, 0, 0)); capa.paste(g2, ((W - nw) // 2, (H - nh) // 2))
            if borroso:
                capa = capa.filter(ImageFilter.GaussianBlur(borroso / 2))
            if alfa < 1:
                a = np.asarray(capa).copy(); a[..., 3] = (a[..., 3] * alfa).astype(np.uint8); capa = Image.fromarray(a)
            im.paste(capa, (0, 0), capa)
        p.stdin.write(np.asarray(im.convert('RGB')).tobytes())
    p.stdin.close(); assert p.wait() == 0
for s_ in ['fundido', 'encoger', 'agrandar', 'desenfoque', 'golpe']:
    animado(f'sale-{s_}.mp4', sale=s_)
for b_ in ['latido', 'respirar', 'balanceo', 'temblor']:
    animado(f'bucle-{b_}.mp4', bucle=b_, total=6)
`

const env = { ...process.env, PYTHONIOENCODING: 'utf-8', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' }
try {
  const raiz = join(dir, 'datos', 'creaciones')
  const trabajo = join(raiz, 'c1', 'trabajo')
  const entrada = join(trabajo, 'entrada')
  mkdirSync(join(trabajo, 'kit'), { recursive: true })
  mkdirSync(entrada, { recursive: true })
  for (const n of ['kit.py', 'reconocer.py', 'analizar.py']) cpSync(join('python', 'kit', n), join(trabajo, 'kit', n))
  cpSync(fuentes, join(trabajo, 'kit', 'fuentes'), { recursive: true })
  writeFileSync(join(dir, 'dibujar.py'), DIBUJAR)
  const dibujo = spawnSync(python, [join(dir, 'dibujar.py'), fuentes, entrada], { encoding: 'utf8', env })
  assert.equal(dibujo.status, 0, dibujo.stderr)

  const kit = (...args) =>
    new Promise((ok) =>
      execFile(python, ['kit/kit.py', 'letra-de', ...args], { cwd: trabajo, encoding: 'utf8', env, maxBuffer: 1 << 24 }, (e, stdout, stderr) =>
        ok({ status: e ? (e.code ?? 1) : 0, stdout, stderr })
      )
    )
  const medir = async (...args) => {
    const r = await kit(...args)
    assert.equal(r.status, 0, r.stderr || r.stdout)
    const j = JSON.parse(r.stdout)
    assert.equal(j.textos.length, 1)
    return { ...j, t: j.textos[0] }
  }
  const cerca = (v, esperado, margen, que) => assert.ok(typeof v === 'number' && Math.abs(v - esperado) <= margen, `${que}: ${v}, esperaba ${esperado} ± ${margen}`)

  // Letra de palo con contorno negro y sombra granate, sin decirle dónde está el texto.
  const a = await medir('entrada/contorno-sombra.png', '--segundo', '0', '--texto', 'OFERTA HOY', '--sin-red')
  assert.equal(a.letra.familia, 'Anton', JSON.stringify(a.letra))
  assert.equal(a.letra.confianza, 'alta')
  assert.equal(a.t.fuente, 'kit/fuentes/Anton-Regular.ttf')
  cerca(a.t.tam, 150 / 1080, 0.008, 'tamaño')
  assert.equal(a.t.color, '#ffffff')
  cerca(a.t.contorno, 7 / 150, 0.008, 'contorno')
  assert.equal(a.t.color_contorno, '#000000')
  cerca(a.t.sombra, 9 / 150, 0.012, 'sombra')
  assert.match(a.t.color_sombra, /^#[5-9a][0-9a-f]00[0-3][0-9a-f]$/, a.t.color_sombra)
  assert.equal(a.t.brillo, undefined, 'sin brillo')
  assert.equal(a.t.giro, undefined, 'derecho')
  cerca(a.t.y, 500 / 1920, 0.01, 'altura')
  assert.ok(a.parecido >= 0.9, `parecido ${a.parecido}`)
  assert.ok(existsSync(join(trabajo, a.hoja)), 'deja la hoja para revisar')
  console.log('letra, contorno y sombra ✓')

  // Manuscrita con brillo amarillo: el relleno es la letra (no el halo), y no la gira.
  const b = await medir('entrada/brillo.png', '--segundo', '0', '--texto', 'Hola amigos', '--sin-red')
  assert.equal(b.letra.familia, 'Pacifico', JSON.stringify(b.letra))
  assert.match(b.t.color, /^#ff[ef][0-9a-f]e[0-9a-f]$/, b.t.color)
  assert.equal(b.t.contorno, undefined, 'el halo no es un contorno')
  assert.ok(b.t.brillo > 0.03, `brillo ${b.t.brillo}`)
  assert.match(b.t.color_brillo, /^#ff[c-f][0-9a-f][0-6][0-9a-f]$/, b.t.color_brillo)
  assert.equal(b.t.giro, undefined, 'derecho')
  cerca(b.t.tam, 110 / 1080, 0.01, 'tamaño')
  console.log('brillo ✓')

  // Estrecha, girada 6° en contra del reloj y con letras separadas.
  const c = await medir('entrada/girado.png', '--segundo', '0', '--texto', 'NUEVO LOOK', '--sin-red')
  assert.equal(c.letra.familia, 'BebasNeue', JSON.stringify(c.letra))
  cerca(c.t.giro, -6, 1, 'giro')
  cerca(c.t.x, 540 / 1080, 0.02, 'centro con giro (x)')
  cerca(c.t.y, 1300 / 1920, 0.02, 'centro con giro (y)')
  cerca(c.t.espaciado, 0.06, 0.02, 'espaciado')
  cerca(c.t.contorno, 5 / 140, 0.008, 'contorno')
  console.log('giro y espaciado ✓')

  // Un video: el texto entra subiendo; la zona a mano.
  const v = await medir('entrada/sube.mp4', '--segundo', '2.5', '--texto', 'GRAN VENTA', '--entra', '0.9', '--zona', '0.05,0.35,0.95,0.65', '--sin-red')
  assert.equal(v.letra.familia, 'Anton')
  assert.equal(v.t.animacion, 'subir', JSON.stringify(v.entrada))
  assert.equal(v.t.desde, 0.9)
  assert.equal(v.t.bucle, undefined, 'quieto después de entrar: sin bucle')
  console.log('la entrada del texto ✓')

  // Cómo se va (con --sale): la salida del editor, cuánto dura y cuándo se fue del todo («hasta»). Todas en 0.4 s desde 3 s.
  const zonaV = ['--zona', '0.05,0.4,0.95,0.6', '--sin-red']
  const salidas = ['fundido', 'encoger', 'agrandar', 'desenfoque', 'golpe']
  const vanse = await Promise.all(salidas.map((s) => medir(`entrada/sale-${s}.mp4`, '--segundo', '2.5', '--texto', 'GRAN VENTA', '--sale', '2.9', ...zonaV)))
  salidas.forEach((s, i) => {
    const { t, salida } = vanse[i]
    if (s === 'golpe') {
      assert.equal(t.salida, undefined, `de golpe: sin salida (${JSON.stringify(salida)})`)
      cerca(t.hasta, 3.0, 0.07, 'de golpe: se fue')
      return
    }
    assert.equal(t.salida, s, `sale con ${s}: ${JSON.stringify(salida)}`)
    cerca(t.dur_salida, 0.4, 0.12, `${s}: lo que dura`)
    cerca(t.hasta, 3.4, 0.12, `${s}: cuándo se fue`)
    assert.equal(t.bucle, undefined, `${s}: sin bucle`)
  })
  console.log('la salida del texto ✓')

  // Si late, respira, se balancea o tiembla: el bucle del editor, con su periodo.
  const bucles = { latido: 0.8, respirar: 2, balanceo: 1.4, temblor: 0.16 }
  const laten = await Promise.all(Object.keys(bucles).map((b) => medir(`entrada/bucle-${b}.mp4`, '--segundo', '3', '--texto', 'GRAN VENTA', ...zonaV)))
  Object.entries(bucles).forEach(([b, periodo], i) => {
    const { t, bucle } = laten[i]
    assert.equal(t.bucle, b, `${b}: ${JSON.stringify(bucle)}`)
    cerca(bucle.periodo, periodo, periodo * 0.2, `${b}: su periodo`)
    assert.equal(t.salida, undefined, `${b}: sin salida`)
  })
  console.log('el bucle del texto ✓')

  // Datos que no sirven: un error claro, no un texto inventado.
  const mal = await kit('entrada/contorno-sombra.png', '--segundo', '0', '--texto', 'X', '--zona', '0.5,0.5,0.4,0.6')
  assert.notEqual(mal.status, 0)

  // Con Obsicut: la letra que no está en el kit la busca en Google Fonts (bajada aparte, solo para comparar); la que gana
  // entra en «Mis letras» y en fuentes/ del trabajo, y las demás que probó no.
  rmSync(join(trabajo, 'kit', 'fuentes', 'Anton-Regular.ttf'))
  const pedidosLetra = []
  await servirGraficos(raiz, async () => ({ ancho: 1, alto: 1 }), undefined, (p) => (pedidosLetra.push(p), letraParaKit(p)))
  writeFileSync(join(trabajo, 'kit', 'rutas.json'), JSON.stringify({ letra: datosServidorLetra(trabajo) }))
  // Corrido desde una subcarpeta: las rutas que responde Obsicut son de la carpeta de trabajo, no de donde se corre.
  const desdeSub = await new Promise((ok) =>
    execFile(python, ['../kit/kit.py', 'letra-de', 'contorno-sombra.png', '--segundo', '0', '--texto', 'OFERTA HOY'],
      { cwd: entrada, encoding: 'utf8', env, maxBuffer: 1 << 24 }, (e, stdout, stderr) => ok({ status: e ? (e.code ?? 1) : 0, stdout, stderr }))
  )
  assert.equal(desdeSub.status, 0, desdeSub.stderr || desdeSub.stdout)
  const g = { ...JSON.parse(desdeSub.stdout), t: JSON.parse(desdeSub.stdout).textos[0] }
  assert.equal(g.letra.familia, 'Anton', JSON.stringify(g.letra))
  assert.equal(g.letra.de, 'Google Fonts')
  assert.match(g.t.fuente, /^fuentes\/[^/]+\.ttf$/)
  assert.ok(existsSync(join(trabajo, g.t.fuente)))
  const mias = listarBiblioteca()
  assert.equal(mias.length, 1, JSON.stringify(mias.map((l) => l.familia)))
  assert.match(mias[0].familia, /Anton/)
  assert.ok(readdirSync(join(dir, 'datos', 'letras-prueba')).some((n) => n.startsWith('anton-')), 'las de comparar, aparte')
  assert.ok(pedidosGoogle.length >= 1)
  // Lo que entra es el mismo archivo que se midió: se pide con el grosor con que se bajó para comparar.
  const probados = pedidosLetra.filter((p) => p.probar && p.familia === 'Anton').map((p) => p.peso)
  const entra = pedidosLetra.find((p) => p.incorporar)
  assert.ok(entra && probados.includes(entra.peso), JSON.stringify(pedidosLetra.map(({ base, raiz, carpeta, ...p }) => p)))
  console.log('la letra de Google: se compara aparte y solo la que gana entra en «Mis letras» ✓')
} catch (e) {
  console.error(e)
  process.exitCode = 1
} finally {
  rmSync(dir, { recursive: true, force: true })
  // El servidor del kit sigue escuchando: se cierra con el proceso.
  process.exit(process.exitCode ?? 0)
}
