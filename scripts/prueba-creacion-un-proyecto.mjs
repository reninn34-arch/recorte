// Una creación tiene un solo proyecto del editor: el agente, que la leyó hace minutos, no pisa el que se le dio mientras
// trabajaba (si no, cada vez que se abría se creaba un proyecto más). npm run prueba:creacion-un-proyecto
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { Creaciones } = await import('../src/main/creaciones.ts')
const cs = new Creaciones(mkdtempSync(join(tmpdir(), 'pisar-')))
const c0 = await cs.nueva({ peticion: 'x', estilo: 'libre', formato: 'vertical', duracion: 20, adjuntos: [], modo: 'agente' })
const agente = cs.get(c0.id)            // el agente la lee al empezar
const editor = cs.get(c0.id)            // mientras trabaja, se abre en el editor
editor.proyectoEditor = 'P1'; editor.editorSalida = 'salidas/v1.mp4'; cs.guardar(editor)
agente.version = 2; cs.guardar(agente)  // el agente termina y guarda su copia vieja
assert.equal(cs.get(c0.id).proyectoEditor, 'P1', 'no pisa el proyecto')
assert.equal(cs.get(c0.id).version, 2)
const otra = cs.get(c0.id); otra.proyectoEditor = 'P2'; cs.guardar(otra)
assert.equal(cs.get(c0.id).proyectoEditor, 'P2', 'quien lo cambia a propósito, lo cambia')
console.log('no se duplica: ok')
