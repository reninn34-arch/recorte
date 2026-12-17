// Prueba el modo equipo (Beta) sin agentes ni créditos: las piezas puras y el reparto con un agente de mentira.
// npm run prueba:equipo
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acumuladoPorSesion, conHerramientas, costoDeSesion, conModelo, costoSoloDelTurno, costosDeTurnos, resumirMedicion, rolesActivos, seccionesDe, validarDevolucion, validarDireccion } from '../src/shared/equipo.ts'
import { hacerConEquipo, leerMedicion } from '../src/main/equipo.ts'

// Orden de Claude: modelo y herramientas por rol.
assert.equal(conModelo('claude -p --model opus', 'haiku'), 'claude -p --model haiku')
assert.equal(conModelo('claude -p', 'sonnet'), 'claude -p --model sonnet')
assert.match(conHerramientas('claude -p --allowedTools "A B C" --disallowedTools "x"', ['Bash', 'Read']), /--allowedTools "Bash Read" --disallowedTools "x" --tools "Bash,Read" --strict-mcp-config$/)
assert.doesNotMatch(conHerramientas('claude --allowedTools "A"', ['Bash', 'mcp__x'], false), /--tools|--strict/)
console.log('modelo y herramientas por rol ✓')

// Secciones del manual.
const md = '# T\nintro\n## La voz (narración)\nvoz\n## La música (solo si)\nmusica\n### Cámara 3D (tomas)\ncam\n## Otra\nno'
assert.equal(seccionesDe(md, ['La voz', 'Cámara 3D']), '## La voz (narración)\nvoz\n\n### Cámara 3D (tomas)\ncam')
console.log('secciones del manual ✓')

// La dirección: sin escenas o sin idea no sirve; los roles vacíos no trabajan.
assert.equal(validarDireccion({ idea: 'x', encargos: { guion: 'a' } }), null)
assert.equal(validarDireccion({ idea: '', encargos: { escenas: 'a' } }), null)
const dir = validarDireccion({ idea: 'cálido', encargos: { guion: '', escenas: 'e', textos: 't', sonido: '' } })
assert.deepEqual(rolesActivos(dir).map((r) => r.id), ['escenas', 'textos'])
assert.deepEqual(validarDevolucion({ rol: 'textos', nota: 'se corta' }), { rol: 'textos', nota: 'se corta' })
assert.equal(validarDevolucion({ rol: 'nadie', nota: 'x' }), null)
console.log('dirección y devolución ✓')

// Reparto completo con un agente de mentira.
const trabajo = mkdtempSync(join(tmpdir(), 'equipo-'))
mkdirSync(join(trabajo, 'kit'), { recursive: true })
writeFileSync(join(trabajo, 'kit', 'RECETA.md'), '## Subtítulos (una pista editable)\nsubs\n## La música (solo)\nmus\n## Todo el editor: la clave `editor`\ntodo-el-editor\n')
let entregado = false
const llamadas = []
const lanzar = async (p) => {
  llamadas.push(p)
  const e = join(trabajo, 'equipo')
  if (/Eres el DIRECTOR/.test(p.prompt)) writeFileSync(join(e, 'direccion.json'), JSON.stringify({ idea: 'cálido y pausado', encargos: { escenas: 'las escenas', textos: 'los textos', sonido: 'la música' } }))
  else if (/«Escenas y animación»/.test(p.prompt)) writeFileSync(join(trabajo, 'receta.json'), '{}')
  else if (/Eres el REVISOR/.test(p.prompt)) {
    if (llamadas.filter((x) => /Eres el REVISOR/.test(x.prompt)).length === 1) { mkdirSync(join(trabajo, 'salida'), { recursive: true }); writeFileSync(join(trabajo, 'salida', 'malo.mp4'), 'x'); writeFileSync(join(trabajo, 'salida', 'fondo.png'), 'x') }
    if (llamadas.filter((x) => /Eres el REVISOR/.test(x.prompt)).length === 1) writeFileSync(join(e, 'devolucion.json'), JSON.stringify({ rol: 'textos', nota: 'el título se corta' }))
    else entregado = true
  }
  return { respuesta: 'ok', costoUsd: 0.5 }
}
const lineas = []
const r = await hacerConEquipo({ trabajo, base: 'claude -p --model opus', pedido: 'PEDIDO', plan: { entendi: 'x', pasos: ['uno', 'dos', 'tres', 'cuatro'] }, modeloFijo: false, reglas: { escenas: 'MAX 3 CLIPS', guion: 'VOZ ELEGIDA ANA' }, onLinea: (t) => lineas.push(t), lanzar, entregaLista: () => entregado })
const pasosAnunciados = lineas.filter((l) => /^PASO \d+:/.test(l)).map((l) => Number(/^PASO (\d+)/.exec(l)[1]))
assert.equal(pasosAnunciados[0], 1)
assert.equal(pasosAnunciados.at(-1), 4)
assert.deepEqual(pasosAnunciados, [...pasosAnunciados].sort((a, b) => a - b))
assert.equal(r.respuesta, 'ok')
assert.ok(!existsSync(join(trabajo, 'salida', 'malo.mp4')) && existsSync(join(trabajo, 'salida', 'descartado-equipo', 'malo.mp4'))) // el video rechazado se aparta
assert.ok(existsSync(join(trabajo, 'salida', 'fondo.png'))) // y los recursos de la receta se quedan
const roles = llamadas.map((l) => (/Eres el DIRECTOR/.test(l.prompt) ? 'director' : /Eres el REVISOR/.test(l.prompt) ? 'revisor' : /«(.+?)»/.exec(l.prompt)[1]))
assert.deepEqual(roles, ['director', 'Escenas y animación', 'Textos y subtítulos', 'Sonido y música', 'revisor', 'Textos y subtítulos', 'revisor'])
assert.match(llamadas[1].base, /--model opus/)
assert.match(llamadas[2].base, /--model opus/) // textos: copiar animaciones con precisión lleva el potente
assert.match(llamadas[3].base, /--model haiku/)
assert.match(llamadas[1].prompt, /MAX 3 CLIPS/) // escenas: el gasto aprobado
assert.doesNotMatch(llamadas[1].prompt, /VOZ ELEGIDA ANA/)
assert.doesNotMatch(llamadas[2].prompt, /MAX 3 CLIPS/)
assert.match(llamadas[2].prompt, /subs/) // solo sus secciones del kit
assert.match(llamadas[1].prompt, /kit\/EDITOR\.md/) // todo el editor: la clave «editor» y su manual
assert.match(llamadas[2].prompt, /editor \(las operaciones del editor sobre textos/)
assert.match(llamadas[2].prompt, /todo-el-editor/) // la sección «Todo el editor» de RECETA.md llega a quien escribe «editor»
assert.match(llamadas[0].prompt, /EL EDITOR LO SABE TODO/) // el director conoce todo lo que se puede pedir
assert.doesNotMatch(llamadas[2].prompt, /\nmus\n/)
assert.match(llamadas[5].prompt, /el título se corta/)
assert.match(llamadas[2].ordenFinal('claude --allowedTools "A B" --x'), /--allowedTools "Bash Read Write Edit Glob Grep"/)
assert.match(llamadas[1].ordenFinal('claude --allowedTools "A"'), /WebSearch/) // escenas: las herramientas completas
assert.doesNotMatch(llamadas[1].ordenFinal('claude --allowedTools "A"'), /--strict-mcp-config/)
assert.match(llamadas[2].ordenFinal('claude --allowedTools "A"'), /--strict-mcp-config/) // textos: sin MCP
const m = resumirMedicion(leerMedicion(trabajo))
assert.equal(m.turnos, 7)
assert.equal(m.costoUsd, 3.5)
console.log('reparto: director → especialistas → revisor → un solo especialista corrige → entrega ✓')

// Con referencia: el analista va primero, cada especialista lee solo su sección y el revisor compara.
{
  const llam = []
  mkdirSync(join(trabajo, 'entrada'), { recursive: true })
  writeFileSync(join(trabajo, 'entrada', 'ref.mp4'), 'x')
  let listo = false
  const lanz = async (p) => {
    llam.push(p)
    const e = join(trabajo, 'equipo')
    if (/Eres el ANALISTA/.test(p.prompt)) writeFileSync(join(e, 'referencia.md'), 'archivo: entrada/ref.mp4\n## Escenas y animación\ntomas de 1,2 s que se acortan\n## Textos y subtítulos\nletra gruesa amarilla con sombra suave\n## Sonido y música\ncorta en el golpe\n')
    else if (/Eres el DIRECTOR/.test(p.prompt)) writeFileSync(join(e, 'direccion.json'), JSON.stringify({ idea: 'ágil', encargos: { escenas: 'e', textos: 't' } }))
    else if (/Eres el REVISOR/.test(p.prompt)) listo = true
    return { respuesta: 'ok' }
  }
  await hacerConEquipo({ trabajo, base: 'claude -p', pedido: 'P', modeloFijo: false, buscarReferencia: true, onLinea: () => {}, lanzar: lanz, entregaLista: () => listo })
  assert.match(llam[0].prompt, /ANALISTA/)
  assert.match(llam[1].prompt, /referencia\.md/)
  const textos = llam.find((l) => /«Textos y subtítulos»/.test(l.prompt))
  assert.match(textos.prompt, /letra gruesa amarilla/)
  assert.doesNotMatch(textos.prompt, /corta en el golpe/)
  assert.match(llam.at(-1).prompt, /--referencia entrada\/ref\.mp4/)
  // El revisor compara toma por toma con números y el analista traduce a operaciones del editor.
  assert.match(llam.at(-1).prompt, /kit\.py comparar salida\/<tu video> entrada\/ref\.mp4/)
  assert.match(llam[0].prompt, /EDITOR\.md/)
  assert.match(llam[0].prompt, /curva_zoom/)
  assert.ok(llam.some((l) => /kit\.py tomas/.test(l.prompt)))
  assert.ok(llam.some((l) => /kit\.py editar-imagen/.test(l.prompt)))
  // Los planos de «tomas» y los movimientos de cámara del kit son los de la app (no se separan).
  const kit = readFileSync(new URL('../python/kit/kit.py', import.meta.url), 'utf8')
  const { PLANOS_TOMA } = await import('../src/shared/tomasimagen.ts')
  const { MOVIMIENTOS_CAMARA, VELOCIDADES_CAMARA } = await import('../src/shared/efectos.ts')
  for (const p of PLANOS_TOMA) assert.ok(kit.includes(p.pedido), `kit.py no trae el plano «${p.id}» de la app`)
  for (const m of MOVIMIENTOS_CAMARA) assert.ok(kit.includes(m.prompt), `kit.py no trae el movimiento «${m.id}» de la app`)
  for (const v of VELOCIDADES_CAMARA) assert.ok(kit.includes(v.prompt), `kit.py no trae la velocidad «${v.id}» de la app`)
  console.log('referencia: analista → director → cada uno su parte → el revisor compara ✓')
}

// Modo equipo: el director retoma la conversación del plan y su registro guarda lo que ya llevaba (base si el anterior no tiene sesión).
{
  const t2 = mkdtempSync(join(tmpdir(), 'equipo-plan-'))
  let fin = false
  const lz = async (p) => {
    if (/Eres el DIRECTOR/.test(p.prompt)) { writeFileSync(join(t2, 'equipo', 'direccion.json'), JSON.stringify({ idea: 'x', encargos: { escenas: 'e' } })); return { respuesta: 'ok', costoUsd: 1.15, sesion: p.sesion } }
    if (/«Escenas y animación»/.test(p.prompt)) writeFileSync(join(t2, 'receta.json'), '{}')
    if (/Eres el REVISOR/.test(p.prompt)) fin = true
    return { respuesta: 'ok', costoUsd: 0.1 }
  }
  await hacerConEquipo({ trabajo: t2, base: 'claude -p', pedido: 'P', sesionPlan: 'plan-1', costoPlan: 0.4, modeloFijo: true, onLinea: () => {}, lanzar: lz, entregaLista: () => fin })
  const dir = leerMedicion(t2).find((x) => x.paso === 'director')
  assert.equal(dir.sesion, 'plan-1')
  assert.equal(dir.costoAntes, 0.4)
  assert.equal(Math.round(costosDeTurnos([{ ts: 1, paso: 'plan', agente: 'claude', ms: 1, costoUsd: 0.4, ok: true }, dir])[1] * 100) / 100, 0.75)
  rmSync(t2, { recursive: true, force: true })
  console.log('equipo: el director retoma el plan y cuenta solo lo suyo ✓')
}

// Claude Code anterior a 2.1.277 informa al retomar solo lo de esa llamada: se cuenta entero, sin restar lo de antes.
{
  assert.equal(costoSoloDelTurno('2.1.276'), true)
  assert.equal(costoSoloDelTurno('2.0.99'), true)
  assert.equal(costoSoloDelTurno('1.9.0'), true)
  assert.equal(costoSoloDelTurno('2.1.277'), false)
  assert.equal(costoSoloDelTurno('2.2.0'), false)
  assert.equal(costoSoloDelTurno(undefined), false, 'sin versión: como hoy (acumulado)')
  const viejo = [
    { ts: 1, paso: 'plan', agente: 'claude', ms: 1, costoUsd: 0.4, sesion: 's', soloTurno: true, ok: true },
    { ts: 2, paso: 'agente-unico', agente: 'claude', ms: 1, costoUsd: 0.3, sesion: 's', costoAntes: 0.4, soloTurno: true, ok: true },
    { ts: 3, paso: 'agente-unico', agente: 'claude', ms: 1, costoUsd: 0.5, sesion: 's', costoAntes: 0.7, soloTurno: true, ok: true }
  ]
  assert.deepEqual(costosDeTurnos(viejo).map((x) => Math.round(x * 100) / 100), [0.4, 0.3, 0.5])
  // Un intento que falla en medio también cuenta para lo que lleva la conversación (0,40 + 0,30 + 0,50).
  const conFallo = [
    { ts: 1, paso: 'agente-unico', agente: 'claude', ms: 1, costoUsd: 0.4, sesion: 's', soloTurno: true, ok: true },
    { ts: 2, paso: 'agente-unico', agente: 'claude', ms: 1, costoUsd: 0.3, sesion: 's', costoAntes: 0.4, soloTurno: true, ok: false },
    { ts: 3, paso: 'agente-unico', agente: 'claude', ms: 1, costoUsd: 0.5, sesion: 's', costoAntes: 0.4, soloTurno: true, ok: true }
  ]
  assert.equal(Math.round(acumuladoPorSesion(conFallo).get('s') * 100) / 100, 1.2)
  const r2 = (v) => Math.round(v * 100) / 100
  const costo = (x) => r2(costoDeSesion(x).costo)
  // Con un intento fallido en medio: la sesión guardada no lo ve, el registro sí.
  assert.equal(costo({ turno: 0.5, soloTurno: true, antes: 0.4, delRegistro: 1.2, anotado: true }), 1.2)
  // Con un Claude Code que informa el acumulado, manda ese.
  assert.equal(costoDeSesion({ turno: 2, soloTurno: false, antes: 1, delRegistro: 5, anotado: true }).costo, 2)
  // Turnos que no se pudieron apuntar e intentos fallidos que sí, en la misma conversación: cada uno cuenta una vez.
  {
    const regs = []
    const apuntar = (ts, costoUsd, costoAntes, ok) => regs.push({ ts, paso: 'agente-unico', agente: 'claude', ms: 1, costoUsd, soloTurno: true, sesion: 'p', ...(costoAntes !== undefined ? { costoAntes } : {}), ok })
    const yaApuntado = (ses) => (ses ? ses.costoUsd - (ses.sinRegistro ?? 0) : undefined)
    let ses
    // 0,40 apuntado.
    apuntar(1, 0.4, undefined, true)
    ses = { costoUsd: 0.4 }
    // 0,50 que no se pudo apuntar: 0,90.
    let c = costoDeSesion({ turno: 0.5, soloTurno: true, antes: ses.costoUsd, delRegistro: acumuladoPorSesion(regs).get('p'), anotado: false, sinRegistro: ses.sinRegistro })
    assert.equal(r2(c.costo), 0.9)
    ses = { costoUsd: c.costo, sinRegistro: c.sinRegistro }
    // Un intento fallido de 0,30 que sí se apunta (la sesión no cambia).
    apuntar(2, 0.3, yaApuntado(ses), false)
    // 0,20 apuntado: 0,40 + 0,50 + 0,30 + 0,20.
    apuntar(3, 0.2, yaApuntado(ses), true)
    c = costoDeSesion({ turno: 0.2, soloTurno: true, antes: ses.costoUsd, delRegistro: acumuladoPorSesion(regs).get('p'), anotado: true, sinRegistro: ses.sinRegistro })
    assert.equal(r2(c.costo), 1.4)
    // Si el primer turno de la conversación es el que no se apuntó, tampoco se cuenta dos veces.
    const regs2 = []
    c = costoDeSesion({ turno: 0.5, soloTurno: true, delRegistro: undefined, anotado: false })
    ses = { costoUsd: c.costo, sinRegistro: c.sinRegistro }
    regs2.push({ ts: 1, paso: 'agente-unico', agente: 'claude', ms: 1, costoUsd: 0.2, soloTurno: true, sesion: 'q', costoAntes: yaApuntado(ses), ok: true })
    c = costoDeSesion({ turno: 0.2, soloTurno: true, antes: ses.costoUsd, delRegistro: acumuladoPorSesion(regs2).get('q'), anotado: true, sinRegistro: ses.sinRegistro })
    assert.equal(r2(c.costo), 0.7)
    // Un turno sin coste informado en medio no hace olvidar lo que no se pudo apuntar.
    {
      const regs3 = []
      const apuntar3 = (ts, costoUsd, costoAntes, ok) => regs3.push({ ts, paso: 'agente-unico', agente: 'claude', ms: 1, ...(costoUsd !== undefined ? { costoUsd } : {}), soloTurno: true, sesion: 'r', ...(costoAntes !== undefined ? { costoAntes } : {}), ok })
      apuntar3(1, 0.4, undefined, true)
      let s3 = { costoUsd: 0.4 }
      let c3 = costoDeSesion({ turno: 0.5, soloTurno: true, antes: s3.costoUsd, delRegistro: acumuladoPorSesion(regs3).get('r'), anotado: false, sinRegistro: s3.sinRegistro })
      s3 = { costoUsd: c3.costo, sinRegistro: c3.sinRegistro }
      // Turno correcto sin coste: la sesión guarda lo que llevaba (como hace modoagente) y conserva lo no apuntado.
      apuntar3(2, undefined, yaApuntado(s3), true)
      c3 = costoDeSesion({ turno: undefined, soloTurno: true, antes: s3.costoUsd, anotado: true, sinRegistro: s3.sinRegistro })
      assert.equal(c3.costo, undefined)
      assert.equal(r2(c3.sinRegistro), 0.5)
      s3 = { costoUsd: c3.costo ?? s3.costoUsd, sinRegistro: c3.sinRegistro }
      apuntar3(3, 0.3, yaApuntado(s3), false)
      apuntar3(4, 0.2, yaApuntado(s3), true)
      c3 = costoDeSesion({ turno: 0.2, soloTurno: true, antes: s3.costoUsd, delRegistro: acumuladoPorSesion(regs3).get('r'), anotado: true, sinRegistro: s3.sinRegistro })
      assert.equal(r2(c3.costo), 1.4)
    }
    // Sin medir, no se apunta y no cuenta como perdido.
    assert.equal(costoDeSesion({ turno: 0.2, soloTurno: true, antes: 1, anotado: false, medido: false }).sinRegistro, undefined)
  }
  // Si se actualiza a mitad de la conversación, el primer acumulado nuevo resta lo que ya se contó.
  const mezcla = [...viejo, { ts: 4, paso: 'agente-unico', agente: 'claude', ms: 1, costoUsd: 1.5, sesion: 's', ok: true }]
  assert.equal(Math.round(costosDeTurnos(mezcla)[3] * 100) / 100, 0.3)
  console.log('costo: Claude Code viejo cuenta cada turno entero ✓')
}

// Sin entrega, falla (quien llama sigue con el agente único).
entregado = false
await assert.rejects(hacerConEquipo({ trabajo, base: 'claude -p', pedido: 'P', modeloFijo: true, onLinea: () => {}, lanzar: async (p) => { if (/Eres el DIRECTOR/.test(p.prompt)) writeFileSync(join(trabajo, 'equipo', 'direccion.json'), JSON.stringify({ idea: 'x', encargos: { escenas: 'e' } })); return { respuesta: '' } }, entregaLista: () => false }), /entrega/)
rmSync(trabajo, { recursive: true, force: true })
console.log('sin entrega: falla para volver al agente único ✓')

// El manual del editor del kit (kit/EDITOR.md) sale del manual de operaciones: si cambia, hay que volver a generarlo.
{
  const { manualEditor } = await import('./generar-manual-editor.mjs')
  const actual = readFileSync(new URL('../python/kit/EDITOR.md', import.meta.url), 'utf8')
  assert.equal(actual, manualEditor(), 'python/kit/EDITOR.md está viejo: node --experimental-strip-types --no-warnings --import ./scripts/ts-sin-extension.mjs scripts/generar-manual-editor.mjs')
  assert.match(actual, /clave_texto/)
  assert.match(actual, /"desenfoque"/)
  console.log('manual del editor (EDITOR.md) al día ✓')
}

// Lo que tardó y costó una entrega: solo la ronda cuenta en «esta versión»; el total, si hubo turnos antes.
{
  const { gastoEntrega, textoGasto, medirEntrega, detalleTiempos } = await import('../src/shared/equipo.ts')
  const regs = [
    { ts: 1000, paso: 'agente-unico', agente: 'claude', ms: 60_000, costoUsd: 0.4, ok: true },
    { ts: 200_000, paso: 'agente-unico', agente: 'claude', ms: 120_000, costoUsd: 0.75, ok: true },
    { ts: 400_000, paso: 'agente-unico', agente: 'claude', ms: 30_000, costoUsd: 0.1, ok: true }
  ]
  const g = gastoEntrega(regs, 150_000, 150_000 + 6 * 60_000)
  assert.deepEqual(g, { minutos: 6, turnos: 2, usd: 0.85, usdTotal: 1.25 })
  assert.equal(textoGasto(g), 'Esta versión: 6 min · US$0.85 · todo el video: US$1.25')
  // Sin costo informado (otros agentes), solo el tiempo; sin turnos anteriores, sin total.
  const sinCosto = gastoEntrega([{ ts: 5, paso: 'agente-unico', agente: 'codex', ms: 1, ok: true }], 0, 30_000)
  assert.deepEqual(sinCosto, { minutos: 0.5, turnos: 1 })
  assert.equal(textoGasto(sinCosto), 'Esta versión: menos de 1 min')
  assert.equal(textoGasto(gastoEntrega(regs.slice(1), 150_000, 150_000 + 90_000)), 'Esta versión: 1,5 min · US$0.75')
  // Al retomar la misma conversación, Claude Code informa el acumulado: cuenta solo lo que subió.
  const retomada = [
    { ts: 1000, paso: 'agente-unico', agente: 'claude', ms: 60_000, costoUsd: 0.4, sesion: 's1', ok: true },
    { ts: 200_000, paso: 'agente-unico', agente: 'claude', ms: 120_000, costoUsd: 1.15, sesion: 's1', ok: true }
  ]
  assert.deepEqual(gastoEntrega(retomada, 150_000, 150_000 + 60_000), { minutos: 1, turnos: 1, usd: 0.75, usdTotal: 1.15 })
  // Otra conversación cuenta entera; un turno que falló pero informó su costo, también.
  const otra = [...retomada, { ts: 300_000, paso: 'agente-unico', agente: 'claude', ms: 1000, costoUsd: 0.2, sesion: 's2', ok: false }]
  assert.deepEqual(gastoEntrega(otra, 150_000, 330_000), { minutos: 3, turnos: 2, usd: 0.95, usdTotal: 1.35 })
  assert.deepEqual(gastoEntrega(otra, 150_000, 210_000), { minutos: 1, turnos: 1, usd: 0.75, usdTotal: 1.15 })
  const medida = medirEntrega(otra, 150_000, 330_000)
  assert.deepEqual(medida.tiempos, { agenteMs: 120_000, restoMs: 60_000, fallidos: 1 })
  assert.match(detalleTiempos(medida), /2 turnos · 1 con error · Agente y herramientas: 2 min 0 s/)
  assert.deepEqual(medirEntrega(regs, 150_000, 210_000).tiempos, { agenteMs: 10_000, restoMs: 50_000, fallidos: 0 })
  // Un registro viejo (sin conversación) y el primero nuevo que la retoma: la base es lo que la creación guardó.
  const mixta = [
    { ts: 1000, paso: 'agente-unico', agente: 'claude', ms: 60_000, costoUsd: 0.4, ok: true },
    { ts: 200_000, paso: 'agente-unico', agente: 'claude', ms: 120_000, costoUsd: 1.15, sesion: 's1', costoAntes: 0.4, ok: true }
  ]
  assert.deepEqual(gastoEntrega(mixta, 150_000, 150_000 + 60_000), { minutos: 1, turnos: 1, usd: 0.75, usdTotal: 1.15 })
  console.log('gasto de cada entrega ✓')
}
