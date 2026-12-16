// Efectos con perillas (etapa 6a): la separación RGB y el resplandor son ajustes del clip, no un video aparte. Se
// guardan y se acotan como los demás, se animan con fotogramas clave, el agente los pone con la op «color» y con
// «clave», el motor sabe la separación RGB (y avisa que el resplandor aún no), y FFmpeg los pinta igual que el monitor:
// el rojo a la izquierda, el azul a la derecha y las luces que brillan con la misma cuenta que el filtro SVG.
// npm run prueba:perillas (hace falta FFmpeg en el PATH; la exportación entera, FFmpeg 7)
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cadenaResplandor, cadenaRgb, exportarTimeline } from '../src/main/exportar.ts'
import { aplicarOperaciones, validarOperaciones } from '../src/shared/chat.ts'
import { escenaEn, faltanEnTimeline } from '../src/shared/motor/escena.ts'
import {
  ajustesDe,
  ajustesEn,
  normalizarTimeline,
  PARAMETROS_CLAVE,
  pixelesRgb,
  ponerClave,
  RESPLANDOR_UMBRAL,
  RGB_CLIP
} from '../src/shared/timeline.ts'

const ok = async (nombre, f) => {
  await f()
  console.log('bien ', nombre)
}
const ffmpeg = process.env.RECORTE_FFMPEG || 'ffmpeg'
const dir = mkdtempSync(join(tmpdir(), 'recorte-perillas-'))
const base = () => normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2 }], textos: [] }, 2, {})

/** Un cuadro de `w`×`h` en RGB después de pasar por `cadena` (lo que va tras format=gbrp). */
function pintar(fuente, cadena, w, h) {
  const r = spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', fuente, '-filter_complex', `[0:v]format=gbrp${cadena},format=rgb24[o]`, '-map', '[o]', '-frames:v', '1', '-f', 'rawvideo', '-'], {
    maxBuffer: 1e8
  })
  assert.equal(r.status, 0, String(r.stderr))
  assert.equal(r.stdout.length, w * h * 3)
  return r.stdout
}

try {
  await ok('se guardan y se acotan como los demás ajustes del clip, y se animan con claves', () => {
    const tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2, ajustes: { rgb: 3, resplandor: 0.4 } }], textos: [] }, 2, {})
    assert.deepEqual(tl.clips[0].ajustes, { rgb: 1, resplandor: 0.4 })
    assert.equal(ajustesDe(undefined).rgb, 0)
    assert.equal(ajustesDe(undefined).resplandor, 0)
    assert.ok(PARAMETROS_CLAVE.includes('rgb') && PARAMETROS_CLAVE.includes('resplandor'))
    let a = ponerClave(ponerClave(base(), 'c1', 'rgb', 0, 0), 'c1', 'rgb', 1, 0.8)
    a = ponerClave(ponerClave(a, 'c1', 'resplandor', 0, 1), 'c1', 'resplandor', 2, 0)
    const medio = ajustesEn(a.clips[0], 0.5)
    assert.ok(medio.rgb > 0.1 && medio.rgb < 0.7, `rgb a medio camino: ${medio.rgb}`)
    assert.ok(ajustesEn(a.clips[0], 1.5).resplandor < 1 && ajustesEn(a.clips[0], 1.5).resplandor > 0)
  })

  await ok('el agente los pone con «color» y los anima con «clave»', () => {
    const ops = validarOperaciones([{ op: 'color', clip: 1, rgb: 0.4, resplandor: 0.5 }])
    assert.equal(ops.length, 1, 'la op con rgb y resplandor es válida')
    const r = aplicarOperaciones(base(), ops, { duracionFuente: 2 })
    assert.equal(r.timeline.clips[0].ajustes.rgb, 0.4)
    assert.equal(r.timeline.clips[0].ajustes.resplandor, 0.5)
    const claves = validarOperaciones([
      { op: 'clave', clip: 1, parametro: 'rgb', en: 0, valor: 0 },
      { op: 'clave', clip: 1, parametro: 'rgb', en: 0.3, valor: 0.8 },
      { op: 'clave', clip: 1, parametro: 'resplandor', en: 0.3, valor: 0.9 }
    ])
    assert.equal(claves.length, 3, 'las claves de rgb y resplandor son válidas')
    const c = aplicarOperaciones(base(), claves, { duracionFuente: 2 })
    assert.equal(c.timeline.clips[0].claves?.rgb?.length, 2)
    assert.equal(c.timeline.clips[0].claves?.resplandor?.length, 1)
  })

  await ok('el motor corre lo mismo que FFmpeg y deja el resplandor para FFmpeg', () => {
    const conRgb = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2, ajustes: { rgb: 0.5 } }], textos: [] }, 2, {})
    const o = { ancho: 1280, alto: 720, formato: 'original', medidas: { principal: { w: 1280, h: 720 } } }
    const e = escenaEn(conRgb, 0.5, o)
    assert.equal(e.pinturas[0].color.rgb, pixelesRgb(0.5, 1280))
    assert.equal(pixelesRgb(0.5, 1280), Math.round(0.5 * RGB_CLIP * 1280))
    assert.deepEqual(e.faltan, [])
    assert.deepEqual(faltanEnTimeline(conRgb), [])
    const conLuz = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2, ajustes: { resplandor: 0.3 } }], textos: [] }, 2, {})
    assert.deepEqual(faltanEnTimeline(conLuz), ['resplandor'])
    assert.deepEqual(escenaEn(conLuz, 0.5, o).faltan, ['resplandor'])
    const luzAnimada = ponerClave(ponerClave(base(), 'c1', 'resplandor', 0, 0), 'c1', 'resplandor', 1, 0.6)
    assert.deepEqual(faltanEnTimeline(luzAnimada), ['resplandor'], 'con claves, aunque empiece en 0')
  })

  await ok('FFmpeg: el rojo se corre a la izquierda y el azul a la derecha, los píxeles de pixelesRgb', () => {
    const px = pixelesRgb(0.5, 400)
    assert.ok(px >= 2)
    // Una raya blanca de 1 px en x = 200 sobre negro.
    const cuadro = pintar('color=black:s=400x4,drawbox=x=200:y=0:w=1:h=4:color=white:t=fill', cadenaRgb(0.5, 400, null), 400, 4)
    const donde = (canal) => [...Array(400).keys()].filter((x) => cuadro[x * 3 + canal] > 128)
    assert.deepEqual(donde(0), [200 - px], 'rojo a la izquierda')
    assert.deepEqual(donde(1), [200], 'verde quieto')
    assert.deepEqual(donde(2), [200 + px], 'azul a la derecha')
    assert.equal(cadenaRgb(0, 400, null), '', 'sin separación no se añade nada')
    assert.ok(cadenaRgb(0, 400, '@ef0').includes('rgbashift@ef0=rh=0:bh=0'), 'con claves va con nombre aunque empiece en 0')
  })

  await ok('FFmpeg: el resplandor suma las luces desenfocadas en «screen» (la cuenta del filtro SVG)', () => {
    // Un gris parejo de 200: A = 200/255; las luces B = (A − umbral) / (1 − umbral); sale A + k·B·(1 − A).
    const k = 0.8
    const cuadro = pintar('color=c=0xC8C8C8:s=64x64', cadenaResplandor(k, 64, '0', false), 64, 64)
    const A = 200 / 255
    const B = Math.round(Math.min(255, Math.max(0, (200 - Math.round(RESPLANDOR_UMBRAL * 255)) / (1 - RESPLANDOR_UMBRAL)))) / 255
    const quiero = 255 * (A + k * B * (1 - A))
    const centro = (32 * 64 + 32) * 3
    assert.ok(Math.abs(cuadro[centro] - quiero) <= 2, `resplandor sobre gris: ${cuadro[centro]} y la cuenta da ${quiero.toFixed(1)}`)
    // Lo oscuro (bajo el umbral) no cambia.
    const oscuro = pintar('color=c=0x505050:s=64x64', cadenaResplandor(1, 64, '0', false), 64, 64)
    assert.ok(Math.abs(oscuro[centro] - 0x50) <= 1, `lo oscuro no brilla: ${oscuro[centro]}`)
    assert.equal(cadenaResplandor(0, 64, '0', false), '')
    assert.ok(cadenaResplandor(0, 64, '3', true).includes('blend@luz3='), 'con claves, el blend va con nombre')
  })

  // La exportación entera (FFmpeg 7, como en GitHub): un golpe de separación RGB con claves y un resplandor que se
  // enciende. Al principio, el borde rojo/azul del video está limpio; en el golpe, el rojo se corre.
  const version = spawnSync(ffmpeg, ['-version'], { encoding: 'utf8' }).stdout ?? ''
  const mayor = Number(/version n?(\d+)/.exec(version)?.[1] ?? 0)
  if (mayor >= 7) {
    await ok('el MP4: el golpe de separación RGB y el resplandor animados, cuadro a cuadro', async () => {
      const fuente = join(dir, 'fuente.mp4')
      mkdirSync(join(dir, 'media'), { recursive: true })
      const r0 = spawnSync(
        ffmpeg,
        ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=320x360:d=2:r=30', '-f', 'lavfi', '-i', 'color=c=white:s=320x360:d=2:r=30', '-filter_complex', 'hstack', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', '-crf', '10', fuente],
        { encoding: 'utf8' }
      )
      assert.equal(r0.status, 0, r0.stderr)
      const proyecto = { id: 'p', name: 'prueba', source: { path: fuente, width: 640, height: 360, fps: 30, duration: 2 }, brand: { primary: '#ffffff' }, medios: [] }
      let tl = base()
      // El golpe de RGB llega a 1 de 1.1 a 1.4 s y se va; el resplandor se enciende después, de 1.5 a 1.95 s.
      for (const [en, v] of [[0, 0], [0.9, 0], [1.1, 1], [1.4, 1], [1.5, 0]]) tl = ponerClave(tl, 'c1', 'rgb', en, v)
      for (const [en, v] of [[0, 0], [1.5, 0], [1.95, 1]]) tl = ponerClave(tl, 'c1', 'resplandor', en, v)
      const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas'))
      assert.ok(r.ok, r.error)
      const mp4 = join(dir, 'salidas', 'timeline-prueba-original.mp4')
      const fila = (t) => {
        const o = spawnSync(ffmpeg, ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', 'crop=640:2:0:180', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout
        assert.ok(o.length >= 640 * 3, 'no pude leer el cuadro del MP4')
        return o
      }
      // Justo a la izquierda del borde (x = 314): negro limpio al principio; con el golpe, el rojo del blanco llega ahí.
      const px = pixelesRgb(1, 640)
      const antes = fila(0.2)
      const golpe = fila(1.25)
      const brillo = fila(1.9)
      const x = 320 - Math.ceil(px / 2)
      const rgb = (f) => [...f.subarray(x * 3, x * 3 + 3)]
      assert.ok(rgb(antes).every((v) => v < 30), `sin golpe, junto al borde todo negro (${rgb(antes)})`)
      assert.ok(golpe[x * 3] > 150 && golpe[x * 3 + 2] < 60, `con el golpe, el rojo se corre a la izquierda (${rgb(golpe)})`)
      // Con el resplandor, el blanco brilla sobre el negro de al lado, en gris (los tres canales).
      assert.ok(rgb(brillo).every((v) => v > 25 && v < 200) && Math.max(...rgb(brillo)) - Math.min(...rgb(brillo)) < 30, `el resplandor ilumina junto al blanco (${rgb(brillo)})`)
    })
  } else {
    console.log('(sin FFmpeg 7 no pruebo la exportación entera; en GitHub sí)')
  }
  console.log('prueba-perillas: todo bien')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
