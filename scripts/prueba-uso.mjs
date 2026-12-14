// Cuánto le queda a cada cosa con cuota: lo que cuenta Claude Code en cada turno, lo que Codex deja en sus sesiones, la
// voz de Google del día y el aviso antes de hacer un video. npm run prueba:uso
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { iniciarUso, apuntarClaude, apuntarClaudeDeSalida, leerCodex, apuntarVoz, apuntarAgotado, apuntarTurno, deUsoAntigravity, deUsoJson, deSalidaUsoAntigravity, apuntarGemini, apuntarAntigravity, antigravityLeido, estadoUso, avisoAntesDeHacer, proximaMedianochePacifico } = await import('../src/main/uso.ts')
const { leerLinea } = await import('../src/main/turnoagente.ts')
const { textoUso } = await import('../src/main/mcprecorte.ts')

const dir = mkdtempSync(join(tmpdir(), 'recorte-uso-'))
try {
  iniciarUso(join(dir, 'uso.json'))
  const ahora = Date.UTC(2026, 10, 17, 12, 0, 0)

  // Claude Code: el rate_limit_event de stream-json llega como evento «uso» y se apunta.
  const evento = JSON.stringify({
    type: 'rate_limit_event',
    rate_limit_info: {
      status: 'allowed_warning', resetsAt: 1795014000, rateLimitType: 'seven_day', utilization: 0.95,
      unifiedWindows: { five_hour: { utilization: 0, resetsAt: 1794955200, status: 'allowed' }, seven_day: { utilization: 0.95, resetsAt: 1795014000, status: 'allowed_warning' } }
    },
    session_id: 's1'
  })
  const evs = leerLinea('claude', evento)
  assert.ok(evs.some((e) => e.t === 'uso'), JSON.stringify(evs))
  assert.equal(apuntarClaudeDeSalida(`{"type":"system"}\n${evento}\n`), true)
  let e = estadoUso({ agentes: ['claude'], voz: false }, ahora)
  const claude = e.servicios[0]
  assert.deepEqual(claude.ventanas.map((v) => [v.nombre, v.usado]), [['5 horas', 0], ['semana', 0.95]])
  assert.equal(claude.nivel, 'alto', '95 % de la semana: queda poco')
  // Ya renovada la semana, vuelve a cero.
  assert.equal(estadoUso({ agentes: ['claude'], voz: false }, 1795014000 * 1000 + 1).servicios[0].nivel, 'ok')

  // Codex: el rate_limits del último token_count de sus sesiones.
  const sesiones = join(dir, 'codex', '2026', '11', '16')
  mkdirSync(sesiones, { recursive: true })
  writeFileSync(
    join(sesiones, 'rollout-1.jsonl'),
    [
      JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', rate_limits: { primary: { used_percent: 40, window_minutes: 43200, resets_at: 1797000000 } } } }),
      JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', rate_limits: { primary: { used_percent: 77, window_minutes: 43200, resets_at: 1797445652 }, secondary: null, plan_type: 'go' } } })
    ].join('\n')
  )
  const codex = leerCodex(join(dir, 'codex'))
  assert.deepEqual(codex && [codex.ventanas[0].nombre, codex.ventanas[0].usado, codex.plan], ['mes', 0.77, 'go'], JSON.stringify(codex))

  // La voz de Google: las frases de hoy y, si se acaba, hasta la medianoche de California.
  apuntarVoz('hecha', ahora)
  apuntarVoz('hecha', ahora)
  apuntarVoz('cuota-dia', ahora)
  e = estadoUso({ agentes: [], voz: true }, ahora + 60_000)
  const voz = e.servicios[0]
  assert.equal(voz.nivel, 'agotado')
  assert.equal(voz.agotadoHasta, proximaMedianochePacifico(ahora))
  // 12:00 UTC del 17 de noviembre son las 4:00 en California (UTC−8): se renueva a las 8:00 UTC del 18.
  assert.equal(new Date(voz.agotadoHasta).toISOString(), '2026-11-18T08:00:00.000Z')
  assert.match(voz.nota, /^2 frases hoy/)

  // Un agente que no informa su uso: solo si se quedó sin plan.
  apuntarAgotado('gemini', ahora + 3 * 3600_000, ahora)
  e = estadoUso({ agentes: ['claude', 'gemini'], voz: true, flow: [{ correo: 'a@b.c', creditos: 12, leido: ahora }] }, ahora + 60_000)
  assert.equal(e.servicios.find((s) => s.id === 'gemini').nivel, 'agotado')
  assert.equal(e.servicios.find((s) => s.id === 'flow').nivel, 'alto', 'menos de 20 créditos: queda poco')

  // El aviso antes de hacer el video: a Claude le queda poco y la voz se acabó.
  const aviso = avisoAntesDeHacer(e, 'claude', true)
  assert.match(aviso, /^Antes de hacerlo: A Claude Code le queda poco esta semana: llevas el 95 %/)
  assert.match(aviso, /voz de Google ya se acabó por hoy/)
  assert.match(avisoAntesDeHacer(e, 'gemini', false), /Gemini CLI se quedó sin uso de su plan/)
  assert.equal(avisoAntesDeHacer(estadoUso({ agentes: ['claude'], voz: false }, 1795014000 * 1000 + 1), 'claude', false), null, 'todo bien: sin aviso')

  // Para el MCP, en texto.
  const texto = textoUso(e)
  // Con la cuenta de Claude Code, si tiene una (puede no ser la de la app de Claude).
  assert.match(texto, /Claude Code( \(cuenta [^)]+\))? \[queda poco\]: 5 horas: 0 % usado.*semana: 95 % usado/)
  const { cuentaClaude } = await import('../src/main/uso.ts')
  const cfg = join(dir, 'claude.json')
  writeFileSync(cfg, JSON.stringify({ oauthAccount: { emailAddress: 'alguien@ejemplo.com' } }))
  assert.equal(cuentaClaude(cfg), 'alguien@ejemplo.com')
  assert.equal(cuentaClaude(join(dir, 'no-existe.json')), undefined)
  // Si el usuario cambia de cuenta en Claude Code, la lectura de la anterior no vale (se vuelve a leer).
  const { claudeVigente } = await import('../src/main/uso.ts')
  apuntarClaude({ unifiedWindows: { five_hour: { utilization: 0.58, resetsAt: 1795000000 } } }, ahora, 'antes@ejemplo.com')
  assert.equal(claudeVigente('antes@ejemplo.com'), true)
  assert.equal(claudeVigente('ahora@ejemplo.com'), false, 'otra cuenta: no vale')
  assert.match(texto, /Voz de Google \[AGOTADO\]/)
  // Un «sin plan» viejo no gana a una lectura nueva que dice que sí queda (se veía «sin cuota» con 4 % usado).
  const t0 = 1_800_000_000_000
  apuntarAgotado('claude', t0 + 3 * 86_400_000, t0)
  apuntarClaude({ unifiedWindows: { five_hour: { utilization: 0.04, resetsAt: (t0 + 3_600_000) / 1000 } } }, t0 + 60_000)
  let c = estadoUso({ agentes: ['claude'], voz: false }, t0 + 120_000).servicios.find((x) => x.id === 'claude')
  assert.equal(c.agotadoHasta, undefined, 'la lectura nueva borra el aviso viejo')
  assert.notEqual(c.nivel, 'agotado')
  // Si la lectura nueva sí está llena, sigue sin plan.
  apuntarClaude({ unifiedWindows: { five_hour: { utilization: 1, resetsAt: (t0 + 3_600_000) / 1000 } } }, t0 + 180_000)
  c = estadoUso({ agentes: ['claude'], voz: false }, t0 + 200_000).servicios.find((x) => x.id === 'claude')
  assert.equal(c.nivel, 'agotado')
  // Una consulta lenta que acaba tarde no reemplaza una lectura más nueva.
  apuntarClaude({ unifiedWindows: { five_hour: { utilization: 0.2, resetsAt: (t0 + 3_600_000) / 1000 } } }, t0 + 400_000)
  apuntarClaude({ unifiedWindows: { five_hour: { utilization: 0.9, resetsAt: (t0 + 3_600_000) / 1000 } } }, t0 + 300_000)
  c = estadoUso({ agentes: ['claude'], voz: false }, t0 + 500_000).servicios.find((x) => x.id === 'claude')
  assert.equal(Math.round(c.ventanas[0].usado * 100), 20, 'la lectura vieja no pisa la nueva')
  // Un turno que acaba bien desmiente un «sin plan» anterior (Antigravity, Gemini, Kimi no dicen su uso).
  apuntarAgotado('antigravity', t0 + 2 * 86_400_000, t0)
  assert.equal(estadoUso({ agentes: ['antigravity'], voz: false }, t0 + 1000).servicios[0].nivel, 'agotado')
  apuntarTurno('antigravity', t0 + 5000)
  const ag = estadoUso({ agentes: ['antigravity'], voz: false }, t0 + 6000).servicios[0]
  assert.equal(ag.agotadoHasta, undefined)
  assert.notEqual(ag.nivel, 'agotado')
  // Y el aviso de uno que no informa su uso no dura días: pasadas unas horas ya no cuenta.
  apuntarAgotado('kimi', t0 + 5 * 86_400_000, t0)
  assert.equal(estadoUso({ agentes: ['kimi'], voz: false }, t0 + 3600_000).servicios[0].nivel, 'agotado')
  assert.equal(estadoUso({ agentes: ['kimi'], voz: false }, t0 + 7 * 3600_000).servicios[0].agotadoHasta, undefined)
  // Antigravity sin ninguna lectura de uso: su aviso también vence a las 6 horas.
  apuntarAgotado('antigravity', t0 + 5 * 86_400_000, t0 + 10_000)
  assert.equal(estadoUso({ agentes: ['antigravity'], voz: false }, t0 + 8 * 3600_000).servicios[0].agotadoHasta, undefined)
  apuntarTurno('antigravity', t0 + 9 * 3600_000)
  // Un aviso más nuevo que el inicio del turno no lo borra ese turno.
  apuntarAgotado('kimi', t0 + 3 * 86_400_000, t0 + 100)
  apuntarTurno('kimi', t0 + 200, t0 + 50)
  assert.equal(estadoUso({ agentes: ['kimi'], voz: false }, t0 + 300).servicios[0].nivel, 'agotado')
  // El `/usage` de Antigravity (respuesta real de su servidor).
  const textoAgy = '### Session Usage\n- Session total: data not available yet\n### Quota Limits\n- Gemini Models (Gemini 4 Neon, Carbon, Hydrogen): Weekly 100% remaining (resets Dec 19, 2026, 18:42 UTC); Five Hour 80% remaining (resets Dec 12, 2026, 23:42 UTC)\n- Claude and GPT models (Claude Opus 5.5, Claude Sonnet 5.5): Weekly 100% remaining; Five Hour 100% remaining\n'
  const vAgy = deUsoAntigravity(textoAgy)
  assert.equal(vAgy.length, 4)
  assert.equal(vAgy[0].nombre, 'Gemini · semana')
  assert.equal(vAgy[0].usado, 0)
  assert.equal(vAgy[0].renueva, Date.UTC(2026, 11, 19, 18, 42))
  assert.equal(vAgy[1].nombre, 'Gemini · 5 horas')
  assert.equal(Math.round(vAgy[1].usado * 100), 20)
  assert.equal(vAgy[2].nombre, 'Claude y GPT · semana')
  assert.equal(vAgy[2].renueva, undefined)
  // El texto real que da el servidor (familia en su línea, plazos en líneas hijas, con negritas).
  const textoReal = '### Session Usage\n- **Session total:** data not available yet\n\n### Quota Limits\n- **Gemini Models**\n  *(Models within this group: Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Hydrogen)*\n  - **Weekly Limit Remaining:** 100% remaining (resets Dec 19, 2026, 20:14 UTC)\n  - **Five Hour Limit Remaining:** 100% remaining (resets Dec 13, 2026, 01:14 UTC)\n- **Claude and GPT models**\n  *(Models within this group: Claude Opus 5.5, Claude Sonnet 5.5)*\n  - **Weekly Limit Remaining:** 100% remaining\n  - **Five Hour Limit Remaining:** 60% remaining\n'
  const vReal = deUsoAntigravity(textoReal)
  assert.deepEqual(vReal.map((v) => v.nombre), ['Gemini · semana', 'Gemini · 5 horas', 'Claude y GPT · semana', 'Claude y GPT · 5 horas'])
  assert.equal(vReal[0].renueva, Date.UTC(2026, 11, 19, 20, 14))
  assert.equal(Math.round(vReal[3].usado * 100), 40)
  // El formato anterior con viñetas «*» también se entiende.
  assert.equal(deUsoAntigravity('### Quota Limits\n* Gemini Models: Weekly 20% remaining\n')[0].usado, 0.8)
  assert.equal(apuntarAntigravity('no es el formato', t0), false)
  assert.equal(apuntarAntigravity(textoAgy, t0 + 10, 'f1'), true)
  const sAgy = estadoUso({ agentes: ['antigravity'], firmaAntigravity: 'f1', voz: false }, t0 + 20).servicios[0]
  assert.equal(sAgy.ventanas.length, 4)
  assert.equal(sAgy.nivel, 'ok')
  // Si se autoriza otra cuenta (otra firma), la lectura vieja no se muestra.
  assert.equal(estadoUso({ agentes: ['antigravity'], firmaAntigravity: 'f2', voz: false }, t0 + 30).servicios[0].ventanas.length, 0)
  assert.equal(antigravityLeido('f2'), 0)
  console.log('uso de agentes, voz y Flow: se lee, se guarda y avisa antes de hacer ✓')

  // Antigravity: la salida JSON de `antigravity usage` (cubetas con fracción que queda y hora de renovación), sin forma fija.
  const j = deUsoJson({ quotaSummary: { groups: [{ displayName: 'Gemini 4 models', buckets: [{ window: 'WEEKLY', remainingFraction: 0.25, resetTime: '2026-12-19T18:42:00Z' }, { window: 'FIVE_HOUR', remaining_percent: 100 }] }] } })
  assert.equal(j.length, 2)
  assert.deepEqual(j.map((v) => v.usado), [0.75, 0])
  assert.equal(j[0].renueva, Date.UTC(2026, 11, 19, 18, 42))
  assert.equal(deSalidaUsoAntigravity('no es nada').length, 0)
  assert.equal(deSalidaUsoAntigravity('Claude models: 60% remaining (resets Dec 19, 2026, 18:42 UTC)')[0].usado, 0.4)

  // Gemini CLI: su cuota (la de su cuenta) sale como ventanas con barra y se invalida si cambia la cuenta.
  assert.equal(apuntarGemini([{ nombre: 'Gemini 3.8 Flash · día', usado: 0.3 }], ahora, 'cuentaA'), true)
  assert.equal(estadoUso({ agentes: ['gemini'], firmaGemini: 'cuentaA', voz: false }, ahora).servicios[0].ventanas.length, 1)
  assert.equal(estadoUso({ agentes: ['gemini'], firmaGemini: 'cuentaB', voz: false }, ahora).servicios[0].ventanas.length, 0)

  // La voz con cuenta tiene barra (de unas 10 frases al día) y Flow se mide contra el mayor saldo visto.
  const vozEstado = estadoUso({ agentes: [], voz: true, vozConCuenta: true }, ahora).servicios[0]
  assert.equal(vozEstado.ventanas.length, 1)
  assert.equal(estadoUso({ agentes: [], voz: true, vozConCuenta: false }, ahora).servicios[0].ventanas.length, 0)
  const flowEstado = estadoUso({ agentes: [], voz: false, flow: [{ correo: 'a@b.c', creditos: 250 }] }, ahora).servicios[0]
  assert.equal(flowEstado.ventanas[0].usado, 0.75, '250 de 1000 (plan Pro): ha usado el 75 %')

  // Dos grupos con el mismo plazo y la misma hora de renovación no se funden: el segundo (agotado) se ve.
  const dos = deUsoJson({ groups: [{ displayName: 'Gemini', buckets: [{ window: 'WEEKLY', remainingFraction: 1, resetTime: '2026-12-19T18:42:00Z' }] }, { displayName: 'Claude', buckets: [{ window: 'WEEKLY', remainingFraction: 0, resetTime: '2026-12-19T18:42:00Z' }] }] })
  assert.deepEqual(dos.map((v) => v.usado), [0, 1])
  // Flow: el saldo baja de 1001 a 1000 y la referencia (25000) no cambia.
  estadoUso({ agentes: [], voz: false, flow: [{ correo: 'u@x.y', creditos: 1001 }] }, ahora)
  assert.ok(estadoUso({ agentes: [], voz: false, flow: [{ correo: 'u@x.y', creditos: 1000 }] }, ahora).servicios[0].ventanas[0].usado > 0.95)
  // Voz: las frases de una cuenta no se le cuentan a otra.
  for (let n = 0; n < 9; n++) apuntarVoz('hecha', ahora, undefined, 'a@x.y')
  assert.equal(estadoUso({ agentes: [], voz: true, vozConCuenta: true, cuentaVoz: 'a@x.y' }, ahora).servicios[0].ventanas[0].usado, 0.9)
  assert.equal(estadoUso({ agentes: [], voz: true, vozConCuenta: true, cuentaVoz: 'b@x.y' }, ahora).servicios[0].ventanas[0].usado, 0)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
