// El explicativo (python/motor3d/explicativo, como el de Sloth): las frases marcadas sobre la voz, la fila de visitas,
// los temas, el revisor (todo lo que falla de una vez) y, con navegador, las previas del ejemplo.
// npm run prueba:explicativo   (--sin-previa para saltarse el navegador)
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdtempSync, rmSync, statSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const L = await import('../python/motor3d/explicativo/linea.js')
const H = await import('../python/motor3d/explicativo/hacer.mjs')
const EJEMPLO = 'python/motor3d/explicativo/ejemplo'
const tmp = mkdtempSync(join(tmpdir(), 'recorte-explicativo-'))
try {
  // 1. Las marcas de Sloth y las frases sobre las palabras de la voz
  assert.deepEqual(L.palabrasMarcadas('Tu {CookingPot}tamal lleva [cal].'), [{ w: 'Tu', k: false, c: false }, { w: 'tamal', k: false, c: false, i: 'CookingPot' }, { w: 'lleva', k: false, c: false }, { w: 'cal.', k: false, c: true }])
  const palabras = L.palabrasDeTexto('Tu tamal lleva cal. Sí, la misma que se usa para pintar paredes.')
  const frases = L.frasesDe(palabras, ['Tu tamal lleva [cal].', 'Sí, la *misma* que se usa para [pintar] *paredes*.'])
  assert.equal(frases.length, 2)
  assert.equal(frases[1].p[0].a, palabras[4].inicio, 'cada palabra con su segundo de la voz')
  assert.ok(frases[1].p.find((w) => w.w === 'pintar').c && frases[1].p.find((w) => w.w === 'misma').k)
  console.log('las frases marcadas caen sobre las palabras de la voz ✓')

  // 2. La fila: cada visita abre un hueco nuevo; el primer momento arranca en 0; los temas
  const p = H.prepararContexto(EJEMPLO)
  const r = H.revisar(p)
  assert.deepEqual(r.errores, [])
  const lin = r.linea
  assert.equal(lin.momentos[0].t0, 0)
  assert.equal(lin.visitas.olla.length, 3, 'la olla entra tres veces: tres huecos')
  assert.deepEqual(lin.visitas.olla[1].p, L.hueco(2))
  assert.equal(lin.huecos, 7)
  assert.deepEqual(lin.temas.map((x) => x.tema), ['oscuro', 'claro'])
  console.log('la fila, las visitas y los temas ✓')

  // 3. El revisor dice todo lo que falla de una vez
  const malo = JSON.parse(JSON.stringify(p.datos))
  malo.cosas.olla.icono = 'CookingPott'
  malo.cosas.otra = { modelo: 'no-existe' }
  malo.momentos[1].cosa = 'brochaa'
  malo.momentos[2].camara = { plano: 'lejano' }
  malo.momentos[3].palabra = 'tortilla'
  malo.momentos[4].tarjeta = { tipo: 'cifra' }
  malo.momentos[5].tarjeta = { tipo: 'imagen', src: 'no-esta.jpg' }
  malo.momentos[6].tarjeta = { tipo: 'grafica' }
  malo.contador = { color: 'pierde' }
  malo.momentos[7].pose = 'baila'
  const res = H.revisar({ ...p, datos: malo, iconos: Object.fromEntries(Object.entries(p.iconos).filter(([k]) => k !== 'CookingPott')) })
  const todo = res.errores.join('\n')
  for (const e of [/no hay el ícono «CookingPott».*¿«cooking-pot»\?/, /no hay modelo «no-existe»/, /«brochaa» no está en "cosas".*¿«brocha»\?/, /plano: «lejano» no existe/, /no dice «tortilla»/, /tarjeta \(cifra\): le falta "valor"/, /no encuentro la imagen «no-esta.jpg»/, /tarjeta.tipo: «grafica» no existe/, /"contador" necesita "nota"/, /pide la pose «baila» pero no hay "personaje"/]) assert.match(todo, e)
  console.log(`el revisor dice las ${res.errores.length} cosas que fallan ✓`)

  // 3b. La voz que genera Recorte por frases (kit.py voz): se junta en una sola y cada palabra cae en su frase
  {
    const dir = join(tmp, 'voz-frases')
    cpSync(EJEMPLO, dir, { recursive: true })
    const { mkdirSync } = await import('node:fs')
    mkdirSync(join(dir, 'voz'), { recursive: true })
    const lineas = ['Tu tamal lleva cal.', 'Sí, la misma que se usa para pintar paredes.']
    writeFileSync(join(dir, 'voz', 'narracion.txt'), lineas.join('\n'))
    const memoria = {}
    lineas.forEach((l, i) => {
      const f = join('voz', `f${i}.wav`)
      spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=220:duration=${1.2 + i}`, join(dir, f)])
      memoria[l] = { texto: l, archivo: f, duracion: 1.2 + i }
    })
    writeFileSync(join(dir, 'voz', '.frases.json'), JSON.stringify(memoria))
    const m = JSON.parse(readFileSync(join(dir, 'momentos.json'), 'utf8'))
    m.voz = { frases: 'voz/narracion.txt' }
    m.momentos = [{ palabra: 'Tu tamal', cosa: 'olla' }, { palabra: 'Sí, la misma', cosa: 'brocha' }]
    writeFileSync(join(dir, 'momentos.json'), JSON.stringify(m))
    const pv = H.prepararContexto(dir)
    assert.equal(pv.palabras.length, 13)
    // al ritmo del estilo: tras el punto, 0,3 s de pausa y todo ×1,12
    assert.ok(Math.abs(pv.palabras[4].inicio - (1.2 + 0.3) / 1.12) < 0.02, `la segunda frase empieza tras la primera y su pausa, acelerada (${pv.palabras[4].inicio})`)
    assert.ok(existsSync(pv.datos.voz.archivo), 'la voz junta')
    const dura = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', pv.datos.voz.archivo], { encoding: 'utf8' }).stdout)
    assert.ok(Math.abs(dura - (1.2 + 0.3 + 2.2 + 0.35) / 1.12) < 0.08, `la voz acelerada dura lo que debe (${dura})`)
    m.voz.velocidad = 1
    writeFileSync(join(dir, 'momentos.json'), JSON.stringify(m))
    assert.ok(Math.abs(H.prepararContexto(dir).palabras[4].inicio - 1.5) < 0.02, 'con "velocidad": 1 no se acelera')
    assert.deepEqual(H.revisar(pv).errores, [])
    console.log('la voz por frases se junta y cada palabra cae en su frase ✓')
  }

  // 3b2. La pieza central: un modelo de la biblioteca que cambia con "anima"
  {
    const dir = join(tmp, 'pieza')
    cpSync(EJEMPLO, dir, { recursive: true })
    cpSync('python/modelos-3d/sonrisa', join(dir, 'modelos-3d', 'sonrisa'), { recursive: true })
    const ficha = JSON.parse(readFileSync(join(dir, 'modelos-3d', 'sonrisa', 'ficha.json'), 'utf8'))
    ficha.props = { apertura: 0, sonrisa: 0 }
    writeFileSync(join(dir, 'modelos-3d', 'sonrisa', 'ficha.json'), JSON.stringify(ficha))
    const m = JSON.parse(readFileSync(join(dir, 'momentos.json'), 'utf8'))
    m.cosas.boca = { modelo: 'sonrisa', color: 'protagonista', props: { sonrisa: 0.2 } }
    m.momentos[0].cosa = 'boca'
    m.momentos[0].anima = { apertura: 1 }
    m.momentos[2].cosa = 'boca'
    m.momentos[2].anima = { apertura: 0, sonrisa: 1 }
    writeFileSync(join(dir, 'momentos.json'), JSON.stringify(m))
    const pp = H.prepararContexto(dir)
    const rr = H.revisar(pp)
    assert.deepEqual(rr.errores, [])
    const t2 = rr.linea.momentos[2].t0
    assert.deepEqual(rr.linea.animas.boca.map((x) => x.t), [0, t2])
    const resorte = (dt) => Math.min(1, Math.max(0, dt / 0.5))
    assert.deepEqual(L.propsEn(rr.linea, 'boca', m.cosas.boca, 0, resorte), { sonrisa: 0.2, apertura: 0 }, 'lo que se anima y no trae arranca en 0')
    assert.deepEqual(L.propsEn(rr.linea, 'boca', m.cosas.boca, 0.25, resorte), { sonrisa: 0.2, apertura: 0.5 }, 'a medio resorte')
    assert.deepEqual(L.propsEn(rr.linea, 'boca', m.cosas.boca, t2 + 1, resorte), { sonrisa: 1, apertura: 0 }, 'el segundo cambio, ya asentado')
    // una prop que el modelo no tiene, y "anima" sobre un ícono
    m.momentos[2].anima = { aperturra: 1 }
    m.momentos[3].cosa = 'olla'
    m.momentos[3].anima = { abierto: 1 }
    const malo2 = H.revisar({ ...pp, datos: m }).errores.join('\n')
    assert.match(malo2, /no tiene la prop «aperturra».*¿«apertura»\?/)
    assert.match(malo2, /"anima" es para un "modelo" \(olla es un ícono\)/)
    // un modelo que importa algo o no exporta crear
    writeFileSync(join(dir, 'modelos-3d', 'sonrisa', 'modelo.js'), "import * as THREE from 'three'\nexport function animar() {}\n")
    const malo3 = H.revisar(H.prepararContexto(dir)).errores.join('\n')
    assert.match(malo3, /no exporta crear/)
    assert.match(malo3, /no importa nada/)
    console.log('la pieza central: un modelo que cambia con "anima" y el revisor de modelos ✓')
  }

  // 3b3. Combinar: clips (ventana, pantalla, capa), una imagen como cosa y la música
  {
    const M = await import('../python/motor3d/explicativo/medios.mjs')
    const dir = join(tmp, 'combina')
    cpSync(EJEMPLO, join(dir, 'explicativo'), { recursive: true })
    const { mkdirSync } = await import('node:fs')
    mkdirSync(join(dir, 'medios'), { recursive: true })
    const ff = (...a) => assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', ...a]).status, 0, a.join(' '))
    ff('-f', 'lavfi', '-i', 'color=c=red:s=320x180:r=30:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'medios', 'clip-rojo.mp4'))
    ff('-f', 'lavfi', '-i', 'sine=f=220:d=3', join(dir, 'medios', 'musica.mp3'))
    ff('-f', 'lavfi', '-i', 'color=c=green:s=100x200', '-frames:v', '1', join(dir, 'medios', 'img-cosa.png'))
    const e = join(dir, 'explicativo')
    const m = JSON.parse(readFileSync(join(e, 'momentos.json'), 'utf8'))
    m.musica = { archivo: '../medios/musica.mp3' }
    m.cosas.maiz = { imagen: '../medios/img-cosa.png' }
    delete m.momentos[2].tarjeta
    m.momentos[2].clip = { src: '../medios/clip-rojo.mp4', modo: 'ventana', sonido: true }
    delete m.momentos[4].tarjeta
    m.momentos[4].clip = '../medios/clip-rojo.mp4'
    writeFileSync(join(e, 'momentos.json'), JSON.stringify(m))
    const pc = H.prepararContexto(e)
    const rc = H.revisar(pc)
    assert.deepEqual(rc.errores, [])
    assert.ok(rc.avisos.some((x) => /momento 5\.clip: el clip dura 2\.0 s/.test(x)), 'avisa que el clip es más corto que su momento')
    const { clips } = M.clipsDe(pc.datos, e, rc.linea, 1080, 1920)
    assert.equal(clips.length, 2)
    assert.equal(clips[0].t0, rc.linea.momentos[2].t0)
    assert.ok(clips[0].sonido && !clips[1].sonido)
    // la ventana, centrada en la franja del mundo y bajo el texto; la pantalla, del ancho entero y bajo el texto
    const v = M.rectClip({ modo: 'ventana' }, 16 / 9, 1080, 1920), pa = M.rectClip({ modo: 'pantalla' }, 16 / 9, 1080, 1920)
    assert.ok(v.y > 1920 * 0.24 && v.y + v.h < 1920 * 0.9 && Math.abs(v.x + v.w / 2 - 540) <= 2)
    assert.ok(pa.w === 1080 && pa.y >= 1920 * 0.24 && pa.y + pa.h === 1920)
    // lo que falla
    m.momentos[2].clip = { src: '../medios/no-esta.mp4' }
    m.momentos[4].clip = { src: '../medios/clip-rojo.mp4', modo: 'flotante' }
    m.momentos[6].clip = '../medios/clip-rojo.mp4'
    m.cosas.maiz.imagen = '../medios/no-esta.png'
    m.musica = '../medios/no-esta.mp3'
    writeFileSync(join(e, 'momentos.json'), JSON.stringify(m))
    const malo4 = H.revisar(H.prepararContexto(e)).errores.join('\n')
    for (const x of [/momento 3\.clip: no encuentro «\.\.\/medios\/no-esta\.mp4»/, /momento 5\.clip\.modo: «flotante» no existe/, /momento 7: lleva "clip" y "tarjeta"/, /cosa «maiz»: no encuentro la imagen/, /"musica": no encuentro/]) assert.match(malo4, x)
    // ffmpeg pone el clip en movimiento en su rectángulo y su tiempo, y la mezcla lleva la música
    const mudo = join(dir, 'mudo.mp4'), con = join(dir, 'con.mp4'), fin = join(dir, 'fin.mp4')
    ff('-f', 'lavfi', '-i', 'color=c=black:s=540x960:r=30:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mudo)
    const c1 = { ...clips[0], t0: 1, t1: 2.5, desde: 0, r: M.rectClip({ modo: 'ventana' }, 16 / 9, 540, 960) }
    assert.ok(M.componerClips(mudo, con, [c1], 540, 960))
    const pix = (t) => spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', con, '-frames:v', '1', '-vf', `crop=2:2:270:${c1.r.y + c1.r.h / 2},format=rgb24`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout
    assert.ok(pix(0.5)[0] < 30, 'antes de su momento no está')
    assert.ok(pix(1.6)[0] > 180, 'en su momento, el clip (rojo) en su rectángulo')
    assert.ok(M.mezclar({ video: con, voz: null, efectos: null, musica: M.musicaDe({ musica: '../medios/musica.mp3' }, e).musica, clips: [c1], duracion: 3, salida: fin }))
    const s = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', fin], { encoding: 'utf8' }).stdout
    assert.match(s, /audio/)
    console.log('combinar: clips en ventana y pantalla, una imagen en el mundo y la música ✓')
  }

  // 3b4. Efectos de sonido: ninguno por defecto; solo los que pide un momento, de la biblioteca de grabaciones reales
  {
    const M = await import('../python/motor3d/explicativo/medios.mjs')
    const e = join(tmp, 'efectos')
    cpSync(EJEMPLO, e, { recursive: true })
    const m = JSON.parse(readFileSync(join(e, 'momentos.json'), 'utf8'))
    const p0 = H.prepararContexto(e)
    assert.deepEqual(M.efectosDe(p0.datos, e, H.revisar(p0).linea).efectos, [], 'sin pedirlos, ninguno')
    m.momentos[1].sonido = 'puerta'
    m.momentos[3].sonido = { sonido: 'monedas', volumen: 0.3, desfase: 0.2 }
    writeFileSync(join(e, 'momentos.json'), JSON.stringify(m))
    const pe = H.prepararContexto(e), re = H.revisar(pe)
    assert.deepEqual(re.errores, [])
    const ef = M.efectosDe(pe.datos, e, re.linea).efectos
    assert.equal(ef.length, 2)
    assert.ok(/puerta\.wav$/.test(ef[0].ruta) && Math.abs(ef[1].en - (re.linea.momentos[3].t0 + 0.2)) < 1e-6 && ef[1].volumen === 0.3)
    m.momentos[1].sonido = 'puertaa'
    writeFileSync(join(e, 'momentos.json'), JSON.stringify(m))
    assert.match(H.revisar(H.prepararContexto(e)).errores.join('\n'), /momento 2\.sonido: la biblioteca no tiene «puertaa»/)
    // la biblioteca ya no trae los sintetizados de antes (solo el glitch, que es digital)
    const cat = JSON.parse(readFileSync('python/sonidos/catalogo.json', 'utf8'))
    assert.deepEqual(cat.filter((c) => /sintetizado/.test(c.autor || '')).map((c) => c.id), ['glitch'])
    console.log('efectos: ninguno por defecto, los que pide un momento son grabaciones reales ✓')
  }

  // 3b5. Como en Sloth: escenas con su luz y su fondo (lo de una escena alrededor de su centro y quieto), íconos de
  // Phosphor sólidos y la boca del diseño de sonrisa en la biblioteca
  {
    const datos = {
      escenas: { espejo: { luz: 'noche', fondo: '#0b1f3a' }, consultorio: { luz: 'dia', fondo: '#eef5fc' } },
      cosas: { boca: { modelo: 'x' }, cam: { icono: 'Camera' }, cara: { icono: 'UserFocus', en: [-1.8, 0.2] } },
      momentos: [{ t: 0, escena: 'espejo', cosa: 'boca' }, { t: 1, cosa: 'cam' }, { t: 2, cosa: 'boca' }, { t: 3, escena: 'consultorio', cosa: 'boca' }, { t: 4, cosa: 'cara' }],
    }
    const r = L.resolver(datos, [], { duracion: 6 })
    assert.deepEqual(r.errores, [])
    assert.equal(r.visitas.boca.length, 2, 'en su escena, volver a la boca no la mueve: una visita por escena')
    const [esp, con] = r.escenas
    assert.deepEqual([esp.luz, con.luz], ['noche', 'dia'])
    assert.ok(Math.hypot(r.visitas.cam[0].p[0] - esp.centro[0], r.visitas.cam[0].p[2] - esp.centro[2]) < 3, 'la cámara, alrededor de la boca')
    assert.deepEqual(r.visitas.cara[0].p, [con.centro[0] - 1.8, 0, con.centro[2] + 0.2], 'su "en"')
    assert.deepEqual(r.temas.map((x) => [x.tema, x.fondo]), [['oscuro', '#0b1f3a'], ['claro', '#eef5fc']])
    assert.match(L.resolver({ ...datos, momentos: [{ t: 0, escena: 'espejoo', cosa: 'boca' }] }, [], { duracion: 2 }).errores.join(), /la escena «espejoo» no está en "escenas".*¿«espejo»\?/)
    // "vez" cuenta desde el principio de la voz, como en Sloth, y una palabra parecida vale
    const pal = L.palabrasDeTexto('un diseño de sonrisa no es todo, un diseño es crear. y cómo funcional al morder.')
    const rv = L.resolver({ cosas: { a: { icono: 'X' } }, momentos: [{ palabra: 'un diseño', cosa: 'a' }, { palabra: 'crear' }, { palabra: 'un diseño', vez: 2 }, { palabra: 'cómo funciona' }] }, pal)
    assert.deepEqual(rv.errores, [])
    // los íconos de Phosphor (rellenos, 3D sólidos) antes que Lucide
    const pi = H.prepararContexto(EJEMPLO)
    assert.ok(pi.iconos.CookingPot?.ph?.length, 'CookingPot sale de Phosphor')
    const ph = JSON.parse(readFileSync('python/motor3d/explicativo/phosphor.json', 'utf8'))
    assert.ok(Object.keys(ph).length > 1400 && ph.tooth && ph['user-focus'])
    // la boca del diseño de sonrisa: sus estados, sin importar nada
    const M = H.leerModelo('python/motor3d/explicativo', 'sonrisa-diseno')
    assert.ok(M && !M.fallas.length, JSON.stringify(M?.fallas))
    assert.deepEqual(M.props, ['abre', 'mancha', 'desgaste', 'roto', 'espacio', 'diseno', 'brilla'])
    console.log('como en Sloth: escenas con su luz, cosas alrededor, íconos sólidos de Phosphor y la boca del diseño de sonrisa ✓')
  }

  // 3b6. El cierre de la marca: el logo después de la voz, a pantalla completa (antes el agente lo ponía como clip
  // mientras hablaba, con los subtítulos encima)
  {
    const M = await import('../python/motor3d/explicativo/medios.mjs')
    const dir = join(tmp, 'cierre')
    cpSync(EJEMPLO, join(dir, 'explicativo'), { recursive: true })
    const { mkdirSync } = await import('node:fs')
    mkdirSync(join(dir, 'entrada'), { recursive: true })
    assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gold:s=360x640:r=30:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'entrada', 'logo.mp4')]).status, 0)
    const e = join(dir, 'explicativo')
    const m = JSON.parse(readFileSync(join(e, 'momentos.json'), 'utf8'))
    const sin = H.revisar(H.prepararContexto(e)).linea
    m.cierre = { clip: '../entrada/logo.mp4', dura: 2.5 }
    writeFileSync(join(e, 'momentos.json'), JSON.stringify(m))
    const pc = H.prepararContexto(e), rc = H.revisar(pc)
    assert.deepEqual(rc.errores, [])
    assert.ok(Math.abs(rc.linea.duracion - (sin.duracion + 2.5)) < 0.02, 'el cierre alarga el video: va después de la voz')
    assert.equal(rc.linea.cierre.t0, rc.linea.momentos.at(-1).t1, 'el último momento acaba donde empieza el cierre')
    assert.ok(rc.linea.cierre.t0 >= pc.palabras.at(-1).fin, 'el cierre empieza cuando ya terminó la voz')
    const c = M.clipsDe(pc.datos, e, rc.linea, 1080, 1920).clips.find((x) => x.n === 'cierre')
    assert.ok(c && c.modo === 'completa' && c.r.w === 1080 && c.r.h === 1920, 'a pantalla completa')
    // el logo como clip del último momento: el revisor avisa que va en "cierre"
    delete m.cierre
    m.momentos.at(-1).clip = '../entrada/logo.mp4'
    delete m.momentos.at(-1).tarjeta
    writeFileSync(join(e, 'momentos.json'), JSON.stringify(m))
    assert.ok(H.revisar(H.prepararContexto(e)).avisos.some((x) => /ponlo en "cierre"/.test(x)))
    console.log('el cierre de la marca va después de la voz, a pantalla completa y sin texto ✓')
  }

  // 3c. El manual del agente para la tarjeta Explicativo 3D
  {
    const { seccionExplicativo } = await import('../src/main/explicativo.ts')
    const conVoz = seccionExplicativo({ formato: 'vertical', adjuntos: [{ tipo: 'imagen' }] }, true)
    const sinVoz = seccionExplicativo({ formato: 'horizontal', adjuntos: [] }, false)
    assert.match(conVoz, /motor3d\/explicativo\/LEEME\.md/)
    assert.match(conVoz, /"formato": "9:16"/)
    assert.match(conVoz, /kit\.py ritmo/)
    assert.match(conVoz, /trajo 1 foto/)
    assert.match(sinVoz, /"formato": "16:9"/)
    assert.match(sinVoz, /"voz": \{ "frases"/)
    assert.match(sinVoz, /El gancho, en la primera frase/)
    assert.match(sinVoz, /La pieza central/)
    assert.match(sinVoz, /--modelo <id>/)
    assert.match(sinVoz, /### Combinar/)
    assert.match(seccionExplicativo({ formato: 'vertical', adjuntos: [], duracion: 35 }, false), /unos 35 s: el guion tiene unas 119 palabras/)
    assert.match(sinVoz, /dos vueltas como mucho/)
    assert.match(sinVoz, /Efectos de sonido: por defecto, ninguno/)
    assert.match(sinVoz, /Escenas, como en Sloth/)
    assert.match(sinVoz, /Los íconos son de Phosphor/)
    assert.match(sinVoz, /El cierre de la marca/)
    assert.match(sinVoz, /"modo": "ventana"/)
    assert.match(sinVoz, /kit\/kit\.py musica/)
    assert.match(sinVoz, /"anima": \{ "hierve": 1 \}/)
    assert.match(sinVoz, /todavía no tiene ninguno/)
    assert.match(seccionExplicativo({ formato: 'vertical', adjuntos: [] }, false, ['sonrisa']), /ya hay: sonrisa/)
    console.log('el manual del agente para Explicativo 3D ✓')
  }

  // 4. Las previas del ejemplo, con el navegador
  if (!process.argv.includes('--sin-previa')) {
    cpSync(EJEMPLO, join(tmp, 'ejemplo'), { recursive: true })
    const t0 = Date.now()
    const x = spawnSync(process.execPath, [join(process.cwd(), 'python/motor3d/explicativo/hacer.mjs'), join(tmp, 'ejemplo'), '--previa'], { encoding: 'utf8' })
    assert.equal(x.status, 0, x.stdout + x.stderr)
    for (let i = 1; i <= lin.momentos.length; i++) {
      const f = join(tmp, 'ejemplo', 'previas', `momento-0${i}.png`)
      assert.ok(existsSync(f) && statSync(f).size > 20_000, `previa ${i}`)
    }
    console.log(`las ${lin.momentos.length} previas del ejemplo en ${Math.round((Date.now() - t0) / 1000)} s ✓`)
  }
  void writeFileSync; void readFileSync
  console.log('\nel explicativo ✓')
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
