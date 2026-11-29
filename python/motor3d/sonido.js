// sonido.js — el sonido de los estilos 3D de Recorte, con la misma línea de tiempo que la imagen. Ya NO sintetiza nada:
// los efectos, ambientes y la música que antes se inventaban aquí con osciladores y ruido sonaban falsos (el usuario,
// 28-nov-2026). Ahora anota qué va y cuándo, y `sonido-real.mjs` lo arma con grabaciones reales de la biblioteca de
// Recorte (python/sonidos y python/musica, CC0).
//
//   import { crearMezcla } from './sonido.js'
//   const M = crearMezcla(8, { conVoz: true })
//   M.efecto('puerta', 1.2, { vol: 0.4 })     // un efecto REAL de la biblioteca (`kit.py sonidos`), solo si hace falta
//   M.musica('colchon', 0, 8)                 // música real de la biblioteca: 'colchon' (calma) o 'pulso' (alegre),
//                                             // o { pista: 'calma-nevada' } para elegirla
//   const p = M.pedidos()                     // { efectos, musica }: lo arma sonido-real.mjs
//
// Por defecto, sin música ni efectos: M.musica solo suena si el usuario la pidió (el guion exporta MUSICA = true), y
// lo que el guion de un estilo llama por costumbre (M.toca en cada cosa que entra, M.fondo, M.tono, M.ruido) ya no suena. Un efecto va solo si el usuario lo pide o si lo que se ve hace ese ruido de verdad.

const SR = 48000

export function crearMezcla(duracion, op = {}) {
  const conVoz = Boolean(op.conVoz)
  // la música, solo si el usuario la pidió (el guion exporta MUSICA = true): sin pedido, el video va sin música
  const conMusica = Boolean(op.musica)
  const efectos = [], musica = []
  const M = { duracion, conVoz, SR }
  // lo que antes se inventaba: no suena (se deja la llamada para que los guiones viejos sigan corriendo)
  M.toca = () => {}
  M.tono = () => {}
  M.ruido = () => {}
  M.fondo = () => {}
  M.menor = (fn) => fn()
  M.azar = (semilla) => { let s = 0; for (const c of String(semilla)) s = (s * 31 + c.charCodeAt(0)) >>> 0; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); r.rango = (a, b) => a + (b - a) * r(); r.elige = (l) => l[Math.floor(r() * l.length)]; return r }
  M.sonidos = []
  /** Un efecto real de la biblioteca de Recorte, en el segundo t. o: vol (0..1, 0,45 por defecto). */
  M.efecto = (id, t, o = {}) => { if (t >= 0 && t < duracion) efectos.push({ sonido: String(id), en: t, volumen: o.vol ?? 0.45 }) }
  /** Música real de la biblioteca entre t0 y t1, solo si se pidió (op.musica) y sin voz (la voz manda). nombre: 'colchon' o 'pulso'; o.pista: una pista. */
  M.musica = (nombre, t0, t1, o = {}) => { if (!conVoz && conMusica) musica.push({ nombre, t0, t1: Math.min(t1, duracion), volumen: Math.min(1, 0.6 * (o.vol ?? 1)), pista: o.pista || null }) }
  M.pedidos = () => ({ efectos: efectos.slice(), musica: musica.slice() })
  /** Un WAV en silencio del largo del video (para lo que todavía lo pide); el sonido de verdad lo arma sonido-real.mjs. */
  M.aWav = () => {
    const n = Math.ceil(duracion * SR), bytes = new Uint8Array(44 + n * 4), dv = new DataView(bytes.buffer)
    const txt = (o, s) => { for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i) }
    txt(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); txt(8, 'WAVE'); txt(12, 'fmt ')
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true); dv.setUint32(24, SR, true); dv.setUint32(28, SR * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true)
    txt(36, 'data'); dv.setUint32(40, n * 4, true)
    return bytes
  }
  return M
}
