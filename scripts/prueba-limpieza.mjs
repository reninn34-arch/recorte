// Liberar espacio: solo se van las copias idénticas y las versiones que nadie usa. Y lo que se dice del gasto de un video.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { liberarEspacio, medirLiberable } from '../src/main/limpieza.ts'
import { gastoHabitual, textoGastoHabitual } from '../src/shared/gastohabitual.ts'
import { cupoGastado } from '../src/main/uso.ts'

const raiz = mkdtempSync(join(tmpdir(), 'obsicut-limpieza-'))
const DIA = 24 * 3600_000
const ahora = Date.now()
const lista = []
const ocupadas = new Set()
const papelera = []
const env = {
  creaciones: () => lista,
  carpeta: (id) => join(raiz, 'creaciones', id),
  proyectos: join(raiz, 'proyectos'),
  trabajando: (id) => ocupadas.has(id),
  aPapelera: async (r) => { papelera.push(r); rmSync(r) }
}
const ID = (n) => `0000000${n}-aaaa-bbbb-cccc-000000000000`
const crear = (n, archivos, extra = {}) => {
  const id = ID(n)
  for (const [r, t] of Object.entries(archivos)) {
    const ruta = join(env.carpeta(id), r)
    mkdirSync(join(ruta, '..'), { recursive: true })
    writeFileSync(ruta, t)
  }
  const c = { id, fase: 'listo', version: 1, mensajes: [], updatedAt: ahora - 30 * DIA, ...extra }
  lista.push(c)
  return (r) => existsSync(join(env.carpeta(id), r))
}
const proyecto = (nombre, texto) => {
  mkdirSync(join(env.proyectos, nombre), { recursive: true })
  writeFileSync(join(env.proyectos, nombre, 'proyecto.json'), texto)
}

try {
  const V = (n) => `video ${n} `.repeat(500)
  const cinco = Object.fromEntries([1, 2, 3, 4, 5, 12].flatMap((n) => [[`salidas/agente-v${n}.mp4`, V(n)], [`salidas/agente-v${n}-r1.jpg`, 'foto']]))
  const a = crear(1, { ...cinco, 'trabajo/salida/a.mp4': V(5), 'trabajo/salida/otro.mp4': 'nada que ver', 'trabajo/salida/casi.mp4': V(4).replace(/.$/, 'X'), 'trabajo/salida/.pieza.mp4': V(5) }, { version: 12, aprobada: 2, salida: 'salidas/agente-v3.mp4' })
  const enUso = crear(2, { ...cinco, 'trabajo/salida/b.mp4': V(5) }, { version: 12 })
  proyecto('p', JSON.stringify({ medios: [{ ruta: `C:\\x\\creaciones\\${ID(2)}\\trabajo\\salida\\b.mp4` }, { ruta: join(env.carpeta(ID(2)), 'salidas', 'agente-v1.mp4') }], entregaPendiente: { salida: 'salidas/agente-v2.mp4' } }))
  const ocupada = crear(3, { ...cinco, 'trabajo/salida/c.mp4': V(5) }, { version: 12 })
  ocupadas.add(ID(3))
  const pausa = crear(4, { ...cinco, 'trabajo/salida/c.mp4': V(5) }, { version: 12, agente: { pausa: {} } })
  const reciente = crear(5, { ...cinco, 'trabajo/salida/d.mp4': V(12) }, { version: 12, updatedAt: ahora - DIA })
  const receta = crear(6, { ...cinco, 'trabajo/salida/e.mp4': V(5), 'trabajo/receta.json': '{"base":"salida/e.mp4","otra":"../salidas/agente-v1.mp4"}' }, { version: 12 })

  const destino = crear(7, { ...cinco, 'trabajo/salida/f.mp4': V(5), 'trabajo/receta.json': '{"salida": "salida/f.mp4"}', 'salidas/agente-v5.receta.json': '{"salida":"trabajo\\\\salida\\\\f.mp4"}' }, { version: 12 })

  const m = await medirLiberable(env, ahora)
  assert.equal(m.copias.archivos, 2)
  assert.ok(a('trabajo/salida/a.mp4'), 'medir no toca nada')

  const r = await liberarEspacio(env, 'copias', ahora)
  assert.deepEqual([r.archivos, r.bytes, r.fallos], [2, V(5).length * 2, 0])
  assert.ok(!destino('trabajo/salida/f.mp4'), 'nombrar su destino no es usarlo')
  assert.ok(!a('trabajo/salida/a.mp4') && a('salidas/agente-v5.mp4'))
  for (const f of ['otro.mp4', 'casi.mp4', '.pieza.mp4']) assert.ok(a(`trabajo/salida/${f}`), f)
  assert.ok(enUso('trabajo/salida/b.mp4') && ocupada('trabajo/salida/c.mp4') && pausa('trabajo/salida/c.mp4') && reciente('trabajo/salida/d.mp4') && receta('trabajo/salida/e.mp4'))
  assert.equal(papelera.length, 0)

  await liberarEspacio(env, 'versiones', ahora)
  const quedan = (x) => [1, 2, 3, 4, 5, 12].filter((n) => x(`salidas/agente-v${n}.mp4`))
  assert.deepEqual(quedan(a), [2, 3, 5, 12], 'aprobada, vigente y las dos últimas')
  assert.ok(a('salidas/agente-v1-r1.jpg'), 'las fotos del historial se quedan')
  assert.deepEqual(quedan(enUso), [1, 2, 5, 12], 'lo del editor se queda (v1 no se confunde con v12)')
  assert.deepEqual(quedan(ocupada).length, 6)
  assert.deepEqual(quedan(pausa).length, 6)
  assert.deepEqual(quedan(receta), [1, 5, 12])
  assert.ok(papelera.length > 0 && papelera.every((p) => p.includes('salidas')))

  // El gasto que se anuncia: solo con datos de verdad.
  const con = (minutos, agente, puntos) => ({ updatedAt: 1, mensajes: [{}, { gasto: { minutos, turnos: 1, agente, ...(puntos ? { cupo: { nombre: 'semana', puntos } } : {}) } }, { gasto: { minutos: 1, turnos: 1 } }] })
  assert.equal(gastoHabitual([con(20, 'claude', 5)], 'claude'), null)
  assert.match(textoGastoHabitual(null), /gasta cupo/)
  assert.deepEqual(gastoHabitual([con(20, 'claude', 4), con(40, 'claude', 8), con(5, 'muse', 17)], 'claude'), { videos: 2, minutos: 30, cupo: { nombre: 'semana', puntos: 6 } })
  const s = (leido, usado, renueva = 9e9, cuenta) => ({ leido, cuenta, ventanas: [{ nombre: '5 horas', usado: usado * 2, renueva: 5e9 }, { nombre: 'semana', usado, renueva }] })
  assert.deepEqual(cupoGastado(s(1000, 0.1), s(9000, 0.16), 2000), { nombre: 'semana', puntos: 6 })
  assert.equal(cupoGastado(s(1000, 0.1), s(1500, 0.16), 2000), null, 'sin lectura nueva no se sabe')
  assert.equal(cupoGastado(s(1000, 0.1), s(9000, 0.16, 9e9, 'otra'), 2000), null, 'otra cuenta')
  assert.equal(cupoGastado(undefined, s(9000, 0.16), 2000), null)
  assert.ok(readFileSync('python/motor3d/explicativo/LICENSE-sloth.txt', 'utf8').includes('Copyright (c) 2026 Vancci'))
  console.log('Limpieza: solo salen copias idénticas y versiones sin uso; el gasto se dice con datos ✓')
} finally {
  rmSync(raiz, { recursive: true, force: true })
}
