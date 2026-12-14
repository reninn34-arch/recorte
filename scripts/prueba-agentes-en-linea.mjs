// Lo del agente que llega sin versión nueva (src/main/agentesenlinea.ts): las habilidades e indicaciones de master se
// bajan, mandan sobre las de la app y no quedan a medias. Con un GitHub de mentira. npm run prueba:agentes-en-linea
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const datos = mkdtempSync(join(tmpdir(), 'obsicut-en-linea-'))
process.env.RECORTE_USERDATA = datos
const A = await import('../src/main/agentesenlinea.ts')
const H = await import('../src/main/habilidades.ts')

const habilidad = (nombre, extra = '') => `---\nnombre: ${nombre}\ncuando: cuando el usuario pide algo de prueba muy concreto\n${extra}---\n\nPasos.\n`
const huella = (t) => createHash('sha1').update(`blob ${Buffer.byteLength(t)}\0${t}`).digest('hex')
let pedidos = []
const github = (archivos, romper) => async (url) => {
  pedidos.push(url)
  const json = (o) => new Response(JSON.stringify(o))
  if (url.endsWith('/commits/master')) return json({ sha: 'abc' })
  if (url.includes('/git/trees/')) return json({ tree: Object.entries(archivos).map(([path, t]) => ({ path, type: 'blob', sha: huella(t), size: t.length })) })
  const ruta = url.split('/abc/')[1]
  return new Response(ruta === romper ? 'cortado' : archivos[ruta])
}
const ids = () => H.listarHabilidades().map((h) => h.id)

try {
  const traidas = join(datos, 'indicaciones-de-la-app.md')
  writeFileSync(traidas, '<!-- solo un comentario -->\n')
  assert.equal(A.leerIndicaciones(traidas), '')

  const v1 = {
    'python/habilidades/escoger-tomas/HABILIDAD.md': habilidad('Cambiada en línea'),
    'python/habilidades/nueva/HABILIDAD.md': habilidad('Nueva'),
    'python/habilidades/futura/HABILIDAD.md': habilidad('Futura', 'desde: 9.0.0\n'),
    'python/habilidades/../fuera.md': 'no',
    'python/indicaciones.md': '<!-- nota -->\nSaluda antes de empezar.\n'
  }
  assert.equal(await A.actualizarAgentes(github(v1)), true)
  assert.ok(!pedidos.some((u) => u.includes('fuera.md')), 'una ruta que se sale no se pide')
  assert.equal(H.listarHabilidades().find((h) => h.id === 'escoger-tomas').nombre, 'Cambiada en línea')
  assert.ok(ids().includes('nueva') && ids().includes('copiar-un-video'))
  assert.ok(!ids().includes('futura'), 'la que pide una app más nueva no se usa')
  assert.equal(A.leerIndicaciones(traidas), 'Saluda antes de empezar.')
  console.log('lo de master manda sobre lo de la app ✓')

  pedidos = []
  assert.equal(await A.actualizarAgentes(github(v1)), false)
  assert.equal(pedidos.length, 2, 'sin cambios no se baja nada')

  const v2 = { 'python/habilidades/otra/HABILIDAD.md': habilidad('Otra') }
  await assert.rejects(A.actualizarAgentes(github(v2, 'python/habilidades/otra/HABILIDAD.md')), /no llegó entero/)
  assert.ok(ids().includes('nueva') && !ids().includes('otra'), 'si falla queda lo anterior')
  assert.equal(await A.actualizarAgentes(github(v2)), true)
  assert.ok(ids().includes('otra') && !ids().includes('nueva'))
  assert.equal(A.leerIndicaciones(traidas), '')
  console.log('no queda a medias y sigue a master ✓')

  writeFileSync(join(datos, 'agentes-en-linea', 'estado.json'), JSON.stringify({ app: '0.0.1', huella: 'x' }))
  assert.equal(A.carpetaEnLinea(), null)
  console.log('tras actualizar la app manda lo que trae hasta volver a bajar ✓')
} finally {
  rmSync(datos, { recursive: true, force: true })
}
