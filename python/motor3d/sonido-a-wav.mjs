#!/usr/bin/env node
// El sonido de una escena a WAV: node sonido-a-wav.mjs <guion.js> <salida.wav> [--voz]
// El guion exporta DURACION y sonido(M). Con --voz: modo narración (sin música, los efectos un poco más bajos).
// Todo sale de grabaciones reales de la biblioteca de Recorte (sonido-real.mjs): nada se sintetiza.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sonidoReal } from './sonido-real.mjs'

const [guion, salida, ...resto] = process.argv.slice(2)
if (!guion || !salida) { console.error('uso: node sonido-a-wav.mjs <guion.js> <salida.wav> [--voz]'); process.exit(1) }
const G = await import(pathToFileURL(resolve(guion)).href)
if (typeof G.sonido !== 'function' || !G.DURACION) { console.error('El guion tiene que exportar DURACION y sonido(M).'); process.exit(1) }
const r = await sonidoReal(G, { conVoz: resto.includes('--voz'), salida: resolve(salida), desde: process.cwd() })
if (r.faltan.length) console.log(`(no encontré en la biblioteca: ${r.faltan.join(', ')})`)
console.log(`listo: ${resolve(salida)} (${G.DURACION} s, ${r.efectos} efectos, ${r.musica ? 'con música' : 'sin música'})`)
