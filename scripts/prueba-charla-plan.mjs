// Prueba de la charla del plan: el plan llega a la app aunque el agente no lo deje en su texto final.
// Caso real (0.9.2, Sonnet, «Otro video así»): el agente escribió «…Mi idea…», usó otra herramienta y cerró; su texto
// final no traía el JSON y el usuario se quedó sin plan ni «Hazlo».
// npm run prueba:charla-plan
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { extraerJson, jsonsEn } from '../src/shared/json.ts'
import { charlaDelTurno, planDeMensaje, planVigente } from '../src/shared/modoagente.ts'

const { turnoAgente } = await import('../src/main/turnoagente.ts')
const { ADAPTADORES } = await import('../src/main/adaptadoresagente.ts')

const PLAN = {
  mensaje: '¡Listo! Lo hago igual que el anterior.',
  propuestas: ['Hazlo', 'Cambia el cierre'],
  entendi: 'Edito IMG_7087 con el estilo del video 3.',
  pasos: ['Transcribir', 'Subtítulos', 'Cuadros de cristal'],
  preguntas: []
}
const PROSA = '¡Hola! Ya vi tu video nuevo, IMG_7087 (46 s). Lo transcribo cuando me digas «Hazlo». Mi idea…'

// 1. Lo que escribió en plan.json manda, aunque su texto final sea otro.
{
  const ch = charlaDelTurno({ archivo: JSON.stringify(PLAN), respuesta: PROSA })
  assert.equal(ch.plan.entendi, PLAN.entendi)
  assert.deepEqual(ch.plan.pasos, PLAN.pasos)
  assert.equal(ch.mensaje, PLAN.mensaje)
  assert.deepEqual(ch.propuestas, PLAN.propuestas)
  console.log('plan.json manda aunque el texto final sea otro ✓')
}

// 2. Sin plan.json: el JSON que dijo antes de usar otra herramienta también vale (el caso del video 4).
{
  const ch = charlaDelTurno({ respuesta: PROSA, dichos: [`Aquí va:\n${JSON.stringify(PLAN)}`, PROSA] })
  assert.equal(ch.plan.entendi, PLAN.entendi)
  assert.equal(ch.mensaje, PLAN.mensaje)
  console.log('el plan dicho antes de otra herramienta llega ✓')
}

// 3. El JSON en su texto final, como antes, sigue valiendo.
{
  const ch = charlaDelTurno({ respuesta: JSON.stringify(PLAN) })
  assert.equal(ch.plan.entendi, PLAN.entendi)
  console.log('el JSON en el texto final, como siempre ✓')
}

// 4. JSON escrito a mano con un salto de línea dentro del mensaje y una coma de más: se lee igual.
{
  const crudo = `{"mensaje": "Primera idea.\nSegunda idea.", "entendi": "Edito el video", "pasos": ["a", "b",], "preguntas": [],}`
  const ch = charlaDelTurno({ archivo: `﻿${crudo}`, respuesta: 'Listo.' })
  assert.equal(ch.plan.entendi, 'Edito el video')
  assert.deepEqual(ch.plan.pasos, ['a', 'b'])
  assert.equal(ch.mensaje, 'Primera idea. Segunda idea.')
  console.log('JSON con salto de línea, coma de más y BOM ✓')
}

// 5. Corchetes que no son JSON antes del plan, y un JSON pequeño que no es plan: se busca el que es plan.
{
  const texto = `Ojo [nota] con {esto}. Medí {"duracion": 46}. ${JSON.stringify(PLAN)}`
  const ch = charlaDelTurno({ respuesta: texto })
  assert.equal(ch.plan.entendi, PLAN.entendi)
  assert.deepEqual([...jsonsEn('a {"x": 1} b [1, 2] c')], [{ x: 1 }, [1, 2]])
  assert.deepEqual(extraerJson('texto {"a": {"b": [1]}} más'), { a: { b: [1] } })
  assert.throws(() => extraerJson('nada aquí'), /no contiene JSON/)
  assert.throws(() => extraerJson('{"a": '), /incompleto/)
  // El chat del editor lee como siempre: sin arreglar el JSON (sus operaciones no se aplican de una respuesta rota).
  assert.throws(() => extraerJson('{"ops": [1,],}'))
  assert.deepEqual([...jsonsEn('{"ops": [1,],}', false)], [])
  console.log('se elige el JSON que es plan, no el primero ✓')
}

// 6. Solo prosa: es su mensaje, sin plan; y con él la app arma un plan para que «Hazlo» funcione sin volver a pedirlo.
{
  const ch = charlaDelTurno({ respuesta: PROSA, dichos: ['Miro el vistazo.', PROSA] })
  assert.equal(ch.plan, null)
  assert.equal(ch.mensaje, PROSA)
  const p = planDeMensaje(ch.mensaje)
  assert.equal(p.entendi, PROSA)
  assert.deepEqual([p.pasos, p.preguntas], [[], []])
  assert.equal(planDeMensaje('x'.repeat(900)).entendi.length, 400)
  assert.equal(p.deMensaje, true)
  // El plan vigente: el que entregó; si no, el de antes; un mensaje solo reemplaza a un plan armado con otro mensaje.
  const entregado = { entendi: 'Guion', pasos: [], preguntas: ['¿Voz?'], escenas: [{ texto: 'a', medio: 'diseno', visual: 'b' }] }
  assert.equal(planVigente({ plan: null, mensaje: 'Otra cosa.' }, entregado), entregado)
  assert.equal(planVigente({ plan: null, mensaje: 'Nuevo.' }, planDeMensaje('Viejo.')).entendi, 'Nuevo.')
  assert.equal(planVigente({ plan: null, mensaje: 'Solo prosa.' }, undefined).entendi, 'Solo prosa.')
  assert.equal(planVigente({ plan: entregado, mensaje: '' }, planDeMensaje('Viejo.')), entregado)
  // Sin texto final: lo último que dijo.
  assert.equal(charlaDelTurno({ respuesta: '', dichos: ['Primero.', 'Lo último.'] }).mensaje, 'Lo último.')
  assert.equal(charlaDelTurno({ respuesta: '' }), null)
  console.log('solo prosa: su mensaje y un plan para «Hazlo» ✓')
}

// 7. Un plan sin mensaje no toma el mensaje ni las respuestas de otro JSON (podrían ser de otra idea).
{
  const { mensaje, propuestas, ...soloPlan } = PLAN
  const otro = JSON.stringify({ mensaje: 'Otra idea distinta.', propuestas: ['Hazlo'] })
  const ch = charlaDelTurno({ archivo: JSON.stringify(soloPlan), respuesta: otro })
  assert.equal(ch.plan.entendi, PLAN.entendi)
  assert.equal(ch.mensaje, '')
  assert.deepEqual(ch.propuestas, [])
  const ch2 = charlaDelTurno({ respuesta: JSON.stringify(soloPlan), dichos: [otro] })
  assert.equal(ch2.plan.entendi, PLAN.entendi)
  assert.equal(ch2.mensaje, '')
  console.log('plan sin mensaje: no se mezcla con otro ✓')
}

// 8. Claude Code: cada texto que dice en el turno sale como «dicho» (no solo el de su resultado final).
{
  const linea = JSON.stringify({
    type: 'assistant',
    message: { content: [{ type: 'text', text: PROSA }, { type: 'tool_use', name: 'Write', input: { file_path: 'notas.md' } }] },
    session_id: 's1'
  })
  const evs = ADAPTADORES.claude.leer(linea)
  assert.deepEqual(evs.filter((e) => e.t === 'dicho').map((e) => e.texto), [PROSA])
  const codex = ADAPTADORES.codex.leer(JSON.stringify({ type: 'item.completed', item: { id: 'i', type: 'agent_message', text: 'hola' } }))
  assert.deepEqual(codex.filter((e) => e.t === 'dicho').map((e) => e.texto), ['hola'])
  console.log('los adaptadores dan cada texto del turno ✓')
}

// 9. Un turno de verdad con un «claude» falso que reproduce el caso: dice el plan, escribe notas.md y cierra con otro
// texto. El turno devuelve todo lo que dijo y la charla encuentra el plan.
{
  const dir = mkdtempSync(join(tmpdir(), 'recorte-charla-'))
  const bin = join(dir, 'bin')
  const trabajo = join(dir, 'trabajo')
  try {
    mkdirSync(bin)
    mkdirSync(trabajo)
    const lineas = [
      { type: 'system', subtype: 'init', session_id: 's1', claude_code_version: '2.1.300' },
      { type: 'assistant', message: { content: [{ type: 'text', text: JSON.stringify(PLAN) }] }, session_id: 's1' },
      { type: 'assistant', message: { content: [{ type: 'text', text: PROSA }, { type: 'tool_use', name: 'Write', input: { file_path: 'notas.md' } }] }, session_id: 's1' },
      { type: 'result', subtype: 'success', is_error: false, result: PROSA, total_cost_usd: 0.2, session_id: 's1' }
    ]
    const salida = lineas.map((l) => JSON.stringify(l)).join('\n')
    const falso = join(bin, process.platform === 'win32' ? 'claude.cmd' : 'claude')
    const js = join(bin, 'claude-falso.cjs')
    writeFileSync(js, `process.stdin.resume();process.stdin.on('end',()=>{require('fs').writeFileSync('notas.md','apuntes');process.stdout.write(${JSON.stringify(salida + '\n')})})`)
    writeFileSync(falso, process.platform === 'win32' ? `@node "${js}" %*\r\n` : `#!/bin/sh\nexec node "${js}" "$@"\n`)
    chmodSync(falso, 0o755)
    // La ruta del falso va en la orden misma: el turno antepone carpetas al PATH donde puede haber un Claude de verdad.
    const ordenFinal = (c) => {
      assert.match(c, /^claude\b/, c)
      return c.replace(/^claude\b/, `"${falso}"`)
    }
    const r = await turnoAgente({ base: 'claude -p', cwd: trabajo, prompt: 'hola', onLinea: () => {}, timeoutMs: 60_000, ordenFinal })
    assert.equal(r.respuesta, PROSA, 'su texto final era solo la prosa')
    assert.equal(r.dichos?.length, 2, JSON.stringify(r.dichos))
    const ch = charlaDelTurno({ respuesta: r.respuesta, dichos: r.dichos })
    assert.equal(ch.plan?.entendi, PLAN.entendi)
    console.log('turno con «claude» falso: el plan llega aunque su texto final no lo traiga ✓')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

console.log('charla del plan: todo bien')
