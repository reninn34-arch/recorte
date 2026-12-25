// Lo que un agente de fuera necesita para crear sin tropezar: avisos de lo que no se aplicó, varios audios de una vez, buscar
// sonidos como se habla, saber cómo va lo que tarda y no esperar a los subtítulos animados. npm run prueba:agente-creador
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'recorte-agente-creador-'))
process.env.RECORTE_USERDATA = dir
const { ServidorMcp } = await import('../src/main/mcp.ts')
const { herramientasRecorte } = await import('../src/main/mcprecorte.ts')
const { Proyectos } = await import('../src/main/proyectos.ts')
const { buscarSonidos, textoBuscarSonidos } = await import('../src/main/buscarsonidos.ts')
const { datosIgnorados } = await import('../src/shared/chat.ts')
const { huellaSubtitulos, subtitulosAlDia } = await import('../src/shared/timeline.ts')

const dormir = (ms) => new Promise((r) => setTimeout(r, ms))
const proyectos = new Proyectos(join(dir, 'proyectos'))
const video = join(dir, 'v.mp4')
spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:d=20:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video])
const audio = join(dir, 'tono.wav')
spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=440:d=3', audio])
const id = 'p1'
mkdirSync(proyectos.carpeta(id), { recursive: true })
proyectos.create({ id, name: 'Creador', source: { path: video, name: 'v.mp4', duration: 20, width: 320, height: 180, fps: 30 }, brand: { name: 'x', primary: '#ffffff', secondary: '#000000', font: 'Inter' }, createdAt: 1, updatedAt: 1, transcription: 'pendiente' })

let renders = 0
const servidor = new ServidorMcp(
  herramientasRecorte({
    proyectos,
    listarCreaciones: () => [],
    avisarCambio: () => {},
    abrirEnApp: () => {},
    exportar: async (_id, _tl, _op, avisar) => {
      for (const pct of [0.1, 0.1, 0.5, 0.9]) {
        avisar?.(pct, `Dibujando ${pct}`)
        await dormir(30)
      }
      return _op.fps === 25 ? { ok: false, error: 'sin espacio' } : { ok: true, output: 'C:/videos/final.mp4' }
    },
    // Un render de mentira que tarda, guarda como el de verdad y cuenta cuántos se hicieron.
    subtitulos: async (pid, tl) => {
      renders++
      await dormir(400)
      const hf = { ...tl.subtitulosHF, medio: 'm-subs', huella: huellaSubtitulos(tl), inicio: 0, duracion: 5 }
      const p = proyectos.abrir(pid)
      if (huellaSubtitulos(p.timeline) === huellaSubtitulos(tl)) {
        p.timeline = { ...p.timeline, subtitulosHF: hf }
        p.medios = [{ id: 'm-subs', ruta: video, nombre: 'subs.webm', tipo: 'video', duracion: 5 }]
        proyectos.save(p)
      }
      return { ...tl, subtitulosHF: hf }
    }
  }),
  'secreto-de-prueba-0123456789',
  { nombre: 'recorte', version: '0', instrucciones: 'x' }
)
const puerto = await servidor.iniciar(48100 + Math.floor(Math.random() * 100))
let sid = null
let k = 0
const pedir = async (name, args, { meta, acepta } = {}) => {
  const r = await fetch(`http://127.0.0.1:${puerto}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secreto-de-prueba-0123456789', ...(acepta ? { Accept: acepta } : {}), ...(sid ? { 'Mcp-Session-Id': sid } : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++k, method: 'tools/call', params: { name, arguments: args, ...(meta ? { _meta: meta } : {}) } })
  })
  sid = r.headers.get('mcp-session-id') ?? sid
  return r
}
const llamar = async (name, args) => (await (await pedir(name, args)).json()).result
const decir = (r) => r.content[0].text
const tl = () => proyectos.abrir(id).timeline

try {
  // 1. Mover un texto con un solo eje, y avisar de lo que se descarta.
  await llamar('ayuda_operaciones', { temas: ['texto'] })
  await llamar('editar_timeline', { proyecto: id, operaciones: [{ op: 'anadir_texto', inicio: 0, duracion: 2, texto: 'Hola' }] })
  let r = await llamar('editar_timeline', { proyecto: id, operaciones: [{ op: 'cambiar_texto', texto_n: 1, y: 0.3 }] })
  assert.ok(!r.isError, decir(r))
  assert.equal(tl().textos[0].y, 0.3)
  assert.equal(tl().textos[0].x, 0.5, 'la otra dirección queda donde estaba')
  assert.doesNotMatch(decir(r), /OJO/)
  await llamar('editar_timeline', { proyecto: id, operaciones: [{ op: 'cambiar_texto', texto_n: 1, x: 0.2 }] })
  assert.deepEqual([tl().textos[0].x, tl().textos[0].y], [0.2, 0.3])
  r = await llamar('editar_timeline', { proyecto: id, operaciones: [{ op: 'cambiar_texto', texto_n: 1, y: 0.4, altura: 9 }, { op: 'inventada' }] })
  assert.match(decir(r), /OJO.*"altura" de «cambiar_texto» \(operación 1\).*«inventada»/s)
  assert.equal(tl().textos[0].y, 0.4, 'lo que sí se entiende se aplica')
  assert.match(decir(await llamar('editar_timeline', { proyecto: id, operaciones: [{ op: 'inventada' }] })), /No entendí.*inventada/s)
  assert.deepEqual(datosIgnorados([{ op: 'anadir_sonido', sonido: 'pop', inicio: 1, volumen: 0.5 }, { op: 'cambiar_texto', texto_n: 1, texto: 'a', color: '#ff0000', tamano: 40 }]), [], 'nada de más')
  console.log('un solo eje y aviso de lo que no se aplicó ✓')

  // 2. Varios audios de una vez, con fundidos, recorte y repetición.
  const antes = proyectos.abrir(id)
  r = await llamar('poner_audio', { proyecto: id, piezas: [
    { tipo: 'sonido', ruta: audio, inicio: 0, duracion: 10, repetir: true, entra: 1, sale: 2, volumen: 0.2 },
    { tipo: 'sonido', ruta: audio, inicio: 1, desde: 0.5, duracion: 1 },
    { tipo: 'sonido', ruta: audio, inicio: 4 },
    { tipo: 'sonido', sonido: 'pop', inicio: 2 },
    { tipo: 'voz', ruta: audio, inicio: 5, limpiar: false, texto: 'hola' },
    { tipo: 'musica', ruta: audio }
  ] })
  assert.ok(!r.isError, decir(r))
  const s = tl().sonidos
  assert.equal(s.length, 4)
  const ambiente = s.find((x) => x.volumen === 0.2)
  assert.ok(Math.abs(ambiente.duracion - 10) < 0.05 && ambiente.entra === 1 && ambiente.sale === 2, JSON.stringify(ambiente))
  const recortado = s.find((x) => x.inicio === 1)
  assert.deepEqual([recortado.desde, recortado.duracion], [0.5, 1])
  assert.equal(recortado.archivo, s.find((x) => x.inicio === 4).archivo, 'el mismo archivo se copia una vez')
  assert.equal(tl().musica.volumen, 0.6, 'el volumen de música de toda la app')
  assert.equal(tl().voces.length, 1)
  assert.deepEqual(proyectos.abrir(id).antesDelAgente, antes.timeline, 'todo se deshace de una vez')
  const archivos = () => readdirSync(join(proyectos.carpeta(id), 'media')).length
  const [cuantos, igual] = [archivos(), JSON.stringify(tl())]
  r = await llamar('poner_audio', { proyecto: id, piezas: [{ tipo: 'sonido', ruta: audio, inicio: 3 }, { tipo: 'sonido', ruta: audio, inicio: 99 }, { tipo: 'sonido', sonido: 'no-hay', inicio: 1 }, { tipo: 'sonido', ruta: audio, fundido: 1 }] })
  assert.ok(r.isError)
  assert.match(decir(r), /Pieza 2:.*Pieza 3:.*no-hay.*Pieza 4:.*fundido.*No puse ninguno/s)
  r = await llamar('poner_audio', { proyecto: id, piezas: [{ tipo: 'sonido', ruta: audio, inicio: 3 }, { tipo: 'sonido', ruta: audio, inicio: 3, desde: 8 }] })
  assert.match(decir(r), /"desde" queda después/)
  assert.deepEqual([archivos(), JSON.stringify(tl())], [cuantos, igual], 'un lote que falla no deja nada')
  console.log('varios audios de una vez, todo o nada ✓')

  // 3. Buscar como se habla.
  const nombres = (q) => buscarSonidos(q).sonidos.map((x) => `${x.id} ${x.nombre} ${x.detalle}`).join('\n')
  assert.match(nombres('mensaje'), /notificacion/)
  assert.match(nombres('pájaros'), /p[aá]jaro|bird/i)
  assert.match(nombres('pasos'), /pasos/i)
  assert.match(nombres('llamada'), /telefono/)
  assert.equal(buscarSonidos('palabra-xyzq').total, 0)
  assert.ok(!buscarSonidos('puerta qwertz').exactos && buscarSonidos('puerta qwertz').total > 0, 'sin todas las palabras, las que se acercan')
  assert.match(await textoBuscarSonidos('ornitorrinco'), /Sonidos con IA/)
  assert.ok(buscarSonidos('', 'Whooshes').total > 5 && buscarSonidos('viento', 'Whooshes').sonidos.every((x) => /Whooshes/.test(x.detalle)))
  console.log('buscar sonidos con sinónimos ✓')

  // 4. Cómo va lo que tarda: por eventos, de fondo y con su fallo.
  const ev = await pedir('exportar', { proyecto: id }, { meta: { progressToken: 'a1' }, acepta: 'application/json, text/event-stream' })
  assert.match(ev.headers.get('content-type'), /event-stream/)
  const mensajes = (await ev.text()).split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)))
  const avances = mensajes.filter((m) => m.method === 'notifications/progress').map((m) => m.params)
  assert.deepEqual(avances.map((a) => a.progress), [10, 50, 90], 'sube y no repite')
  assert.ok(avances.every((a) => a.progressToken === 'a1'))
  assert.match(mensajes.at(-1).result.content[0].text, /final\.mp4/)
  const sinPedirlo = await pedir('exportar', { proyecto: id }, { acepta: 'application/json, text/event-stream' })
  assert.match(sinPedirlo.headers.get('content-type'), /json/, 'sin progressToken, JSON como siempre')
  await sinPedirlo.json()
  r = await llamar('exportar', { proyecto: id, segundo_plano: true })
  const trabajo = decir(r).match(/t-[0-9a-f]{8}/)[0]
  assert.match(decir(await llamar('ver_trabajo', { proyecto: id, trabajo })), /TRABAJANDO/)
  assert.match(decir(await llamar('ver_trabajo', { proyecto: id, trabajo, esperar: 5 })), /LISTO.*final\.mp4/)
  r = await llamar('exportar', { proyecto: id, segundo_plano: true, fps: 25 })
  assert.match(decir(await llamar('ver_trabajo', { proyecto: id, trabajo: decir(r).match(/t-[0-9a-f]{8}/)[0], esperar: 5 })), /FALLÓ.*sin espacio/)
  assert.ok((await llamar('ver_trabajo', { proyecto: id, trabajo: 't-00000000' })).isError)
  assert.match(decir(await llamar('exportar', { proyecto: id, bitrate: 9 })), /no tiene "bitrate"/, 'un dato que la herramienta no conoce se dice')
  console.log('avance por eventos y trabajos de fondo ✓')

  // 5. Los subtítulos animados no frenan: varias ediciones seguidas, un solo render al final, y editar mientras dibuja.
  const p = proyectos.abrir(id)
  p.timeline = { ...p.timeline, subtitulosHF: { pieza: 'subs', valores: {} }, textos: [...p.timeline.textos, { ...p.timeline.textos[0], id: 'sub1', texto: 'uno dos', inicio: 1, duracion: 2, subtitulo: true }] }
  proyectos.save(p)
  const n = p.timeline.textos.length
  const t0 = Date.now()
  for (const t of ['uno', 'dos', 'tres']) {
    r = await llamar('editar_timeline', { proyecto: id, operaciones: [{ op: 'cambiar_texto', texto_n: n, texto: t }] })
    assert.ok(!r.isError, decir(r))
    assert.match(decir(r), /de fondo/)
  }
  assert.equal(renders, 0, 'editar no espera al render')
  assert.ok(Date.now() - t0 < 2500)
  assert.match(decir(await llamar('ver_trabajo', { proyecto: id })), /en unos segundos/)
  while (renders === 0) await dormir(50)
  r = await llamar('editar_timeline', { proyecto: id, operaciones: [{ op: 'cambiar_texto', texto_n: 1, y: 0.7 }] })
  assert.ok(!r.isError, decir(r))
  await dormir(700)
  assert.ok(subtitulosAlDia(tl()), 'quedan al día solos')
  assert.equal(tl().textos[0].y, 0.7, 'sin perder lo que se editó mientras dibujaba')
  r = await llamar('editar_timeline', { proyecto: id, operaciones: [{ op: 'cambiar_texto', texto_n: 1, y: 0.2 }] })
  assert.ok(!r.isError, `el render de fondo no obliga a releer: ${decir(r)}`)
  assert.doesNotMatch(decir(r), /de fondo/, 'lo que no toca los subtítulos no los vuelve a dibujar')
  console.log('subtítulos animados de fondo ✓')
  console.log('prueba agente-creador: ok')
} finally {
  servidor.detener()
  rmSync(dir, { recursive: true, force: true })
}
