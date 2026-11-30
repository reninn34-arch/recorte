// texto.js — el texto del Explicativo (el de Sloth) para cualquier escena 3D: el titular del gancho, enorme y en
// mayúsculas, y luego la frase que se dice, palabra por palabra (Figtree; entra de borrosa a nítida con su curva; lo que
// carga sentido en negrita, el relleno más fino, una palabra con la caja de selección de Figma y, si va, un ícono
// delante). Lo arma motor3d/cine/hacer.mjs: la escena solo pone su mundo y su cámara.
//
//   const dibujar = await crearTexto({ U, DATOS })
//   E.encima((ctx, t, W, H) => dibujar(ctx, t, W, H))
//
// DATOS: __frases (las de subtitulos.txt con su segundo), __palabras, __iconos, titular, luz (el color de la última
// palabra del titular), texto: { tema: 'oscuro' | 'claro', tramos: [{ desde, tema }], banda: true }, __cierre.
// Con `soloBanda` (dentro de Recorte, que pone el texto en las pistas de su editor), solo la banda de detrás.

export async function crearTexto({ U, DATOS, soloBanda = false }) {
  const letra = new FontFace('FigtreeSubs', 'url(./figtree.ttf)', { weight: '300 900' })
  await letra.load().then((f) => document.fonts.add(f)).catch(() => {})
  const frases = DATOS.__frases || []
  const palabras = DATOS.__palabras || []
  const conf = DATOS.texto || {}
  const LUZ = DATOS.luz || '#4fb3ff'
  // los íconos de las palabras ({Icono}palabra): Phosphor relleno o Lucide de trazo
  const ICONOS = {}
  for (const [n, nodos] of Object.entries(DATOS.__iconos || {})) {
    if (nodos.ph) { const l = nodos.ph.map((d) => new Path2D(d)); l.relleno = true; l.vb = 256; ICONOS[n] = l; continue }
    ICONOS[n] = nodos.map(([tag, a]) => {
      const p = new Path2D()
      if (tag === 'path') p.addPath(new Path2D(a.d))
      else if (tag === 'circle') p.arc(+a.cx, +a.cy, +a.r, 0, Math.PI * 2)
      else if (tag === 'rect') p.rect(+a.x, +a.y, +a.width, +a.height)
      else if (tag === 'line') { p.moveTo(+a.x1, +a.y1); p.lineTo(+a.x2, +a.y2) }
      else if (tag === 'polyline' || tag === 'polygon') { const n2 = String(a.points).trim().split(/[\s,]+/).map(Number); for (let j = 0; j < n2.length; j += 2) (j ? p.lineTo(n2[j], n2[j + 1]) : p.moveTo(n2[j], n2[j + 1])); if (tag === 'polygon') p.closePath() }
      return p
    })
  }
  // el tema en cada segundo: oscuro (letra blanca) o claro (letra negra)
  const tramos = Array.isArray(conf.tramos) && conf.tramos.length ? conf.tramos.slice().sort((a, b) => a.desde - b.desde) : [{ desde: 0, tema: conf.tema || 'oscuro' }]
  const claroEn = (t) => { let x = tramos[0]; for (const tr of tramos) if (tr.desde <= t) x = tr; return x.tema === 'claro' }
  // el titular: el gancho, entero en medio segundo, la última palabra del color de la luz
  const limpia = (w) => String(w).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
  const TITULAR = (() => {
    if (!palabras.length || DATOS.titular === false) return null
    let n, textos
    if (DATOS.titular) { textos = String(DATOS.titular).split(/\s+/).filter((w) => limpia(w)); n = textos.length }
    else {
      n = palabras.findIndex((p) => /[.!?¿¡]$/.test(p.texto)) + 1
      if (n <= 0 || n > 10) return null
      textos = palabras.slice(0, n).map((p) => p.texto)
    }
    const lista = textos.map((w, k) => ({ t: w.replace(/[.,;:!?¿¡«»"]/g, '').toLocaleUpperCase('es'), desde: Math.min(palabras[Math.min(k, palabras.length - 1)].inicio - 1 / 30, (k * 3) / 30) }))
    return { palabras: lista, hasta: palabras[Math.min(n, palabras.length) - 1].fin + 10 / 30 }
  })()
  const bez = (x1, y1, x2, y2) => (x) => { let t = x; for (let i = 0; i < 8; i++) { const cx = 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3 - x, dd = 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t; if (Math.abs(dd) < 1e-6) break; t = Math.min(1, Math.max(0, t - cx / dd)) } return 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3 }
  const curva = bez(0.2, 0.7, 0.2, 1)
  const CIERRE = DATOS.__cierre?.t0 ?? Infinity

  return function dibujar(ctx, t, W, H) {
    if (t >= CIERRE) return
    const VERTICAL = H > W
    const E1 = Math.min(W, H) / 1080, TAM = 74 * E1, RENGLON = 86 * E1, ESP = TAM * 0.27, ICON = TAM * 1.12
    const ZONA = VERTICAL ? { x: W / 2, centro: (330 / 1920) * H, ancho: 940 * E1 } : { x: W / 2, centro: (862 / 1080) * H, ancho: 1600 * E1 }
    const claro = claroEn(t)
    // una banda suave del color de fondo detrás del texto, si la escena la pide (en un mundo muy cargado)
    if (conf.banda) {
      const fondo = typeof conf.banda === 'string' ? conf.banda : claro ? '#f3f5f7' : '#0b0f16'
      const g = ctx.createLinearGradient(0, 0, 0, H)
      if (VERTICAL) { g.addColorStop(0, fondo); g.addColorStop(0.11, fondo); g.addColorStop(0.25, fondo + '00') }
      else { g.addColorStop(0.66, fondo + '00'); g.addColorStop(0.8, fondo); g.addColorStop(1, fondo) }
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
    }
    if (soloBanda) return
    // el titular (mientras se ve, el texto de abajo no)
    if (TITULAR && t <= TITULAR.hasta + 0.2) {
      const sale = 1 - U.limitar((t - TITULAR.hasta) / 0.2)
      let T = 132 * E1
      const anchoTotal = (k) => { ctx.font = `800 ${k}px FigtreeSubs, sans-serif`; return TITULAR.palabras.reduce((a2, p) => a2 + ctx.measureText(p.t).width + k * 0.28, 0) }
      while (T > 70 * E1 && anchoTotal(T) > ZONA.ancho * 1.75) T -= 4 * E1
      ctx.font = `800 ${T}px FigtreeSubs, sans-serif`
      const reng = [[]]
      let us = 0
      for (const p of TITULAR.palabras) {
        const w = ctx.measureText(p.t).width
        if (us + w > ZONA.ancho && reng.at(-1).length) { reng.push([]); us = 0 }
        reng.at(-1).push({ ...p, w }); us += w + T * 0.28
      }
      const ultima = TITULAR.palabras.length - 1
      let k = -1
      const top = ZONA.centro - T * 0.62 - (reng.length > 1 ? T * 0.6 : 0)
      reng.forEach((r, ri) => {
        const total = r.reduce((a2, p) => a2 + p.w, 0) + T * 0.28 * (r.length - 1)
        let x = ZONA.x - total / 2
        const y = top + ri * T * 1.05
        for (const p of r) {
          k++
          const a = U.resorte(t - p.desde, 3.05, 0.48)
          if (t >= p.desde) {
            ctx.save()
            ctx.globalAlpha = sale * Math.min(1, a * 2)
            const sc = (1.25 - 0.25 * a) * (0.9 + 0.1 * sale)
            ctx.translate(x + p.w / 2, y + T / 2 + (1 - a) * T * 0.25)
            ctx.rotate(((1 - a) * -4 * Math.PI) / 180)
            ctx.scale(sc, sc)
            ctx.font = `800 ${T}px FigtreeSubs, sans-serif`
            ctx.textBaseline = 'middle'
            ctx.lineJoin = 'round'
            ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 30 * E1; ctx.shadowOffsetY = 10 * E1
            ctx.lineWidth = T * 0.076 * 2; ctx.strokeStyle = '#111111'
            ctx.strokeText(p.t, -p.w / 2, 0)
            ctx.shadowColor = 'transparent'
            ctx.fillStyle = k === ultima ? LUZ : '#ffffff'
            ctx.fillText(p.t, -p.w / 2, 0)
            ctx.restore()
          }
          x += p.w + T * 0.28
        }
      })
      return
    }
    // la frase que se dice, palabra por palabra
    const n = frases.findLastIndex((f) => f.p[0].a - 1 / 30 <= t)
    if (n < 0) return
    const f = frases[n]
    const fichas = f.p.map((w) => {
      const clave = Boolean(w.k || w.c)
      ctx.font = `${clave ? 800 : 600} ${TAM}px FigtreeSubs, sans-serif`
      const icono = w.i && ICONOS[w.i] ? w.i : null
      return { ...w, clave, icono, ancho: ctx.measureText(w.w).width - TAM * 0.01 * w.w.length + (icono ? ICON : 0) }
    })
    const todos = [[]]
    let usado = 0
    fichas.forEach((fi, i) => {
      const extra = (todos.at(-1).length ? ESP : 0) + fi.ancho
      if (usado + extra > ZONA.ancho && todos.at(-1).length) { todos.push([]); usado = 0 }
      todos.at(-1).push(i)
      usado += (todos.at(-1).length > 1 ? ESP : 0) + fi.ancho
    })
    // una frase larga va por páginas de dos renglones
    const paginas = []
    for (let k = 0; k < todos.length; k += 2) paginas.push(todos.slice(k, k + 2))
    const renglones = paginas[Math.max(0, paginas.findLastIndex((pg) => fichas[pg[0][0]].a - 1 / 30 <= t))]
    const color = claro ? '#111111' : '#ffffff'
    // sobre un mundo 3D (sin banda), una sombra suave para que la letra se lea encima de cualquier cosa
    const sombra = !conf.banda && conf.sombra !== false
    const avance = (fi) => curva(U.limitar((t - (fi.a - 1 / 30)) / (5 / 30)))
    renglones.forEach((r, ri) => {
      let visible = 0
      r.forEach((i, k) => (visible += avance(fichas[i]) * (fichas[i].ancho + (k ? ESP : 0))))
      let x = ZONA.x - visible / 2
      const y = ZONA.centro - TAM / 2 + ri * RENGLON
      r.forEach((i, k) => {
        const fi = fichas[i], a = avance(fi)
        const izq = x + (k ? ESP * a : 0)
        x += a * (fi.ancho + (k ? ESP : 0))
        if (a <= 0) return
        if (fi.c) {
          const pad = 10 * E1
          ctx.save()
          ctx.globalAlpha = a
          ctx.fillStyle = 'rgba(47,128,237,0.16)'
          ctx.fillRect(izq - pad, y - 2 * E1, fi.ancho + pad * 2, TAM * 1.12 + 4 * E1)
          ctx.strokeStyle = '#2f80ed'; ctx.lineWidth = 3 * E1
          ctx.strokeRect(izq - pad, y - 2 * E1, fi.ancho + pad * 2, TAM * 1.12 + 4 * E1)
          const s = U.limitar((a - 0.3) / 0.7)
          ctx.fillStyle = '#2f80ed'
          for (const [cx, cy] of [[izq - pad, y - 2 * E1], [izq + fi.ancho + pad, y + TAM * 1.12 + 2 * E1]]) { ctx.beginPath(); ctx.arc(cx, cy, 8.5 * E1 * s, 0, 7); ctx.fill() }
          ctx.restore()
        }
        ctx.save()
        ctx.globalAlpha = a * (fi.clave ? 1 : 0.74)
        ctx.filter = `blur(${(1 - a) * 12 * E1}px)`
        if (sombra) { ctx.shadowColor = claro ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 18 * E1; ctx.shadowOffsetY = 2 * E1 }
        const yy = y + (1 - a) * 10 * E1
        let xx = izq
        if (fi.icono) {
          const lado = TAM * 0.92
          ctx.save()
          ctx.translate(xx, yy + TAM * 0.14)
          const ic = ICONOS[fi.icono], vb = ic.vb || 24
          ctx.scale(lado / vb, lado / vb)
          ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
          for (const p of ic) ic.relleno ? ctx.fill(p) : ctx.stroke(p)
          ctx.restore()
          xx += ICON
        }
        ctx.font = `${fi.clave ? 800 : 600} ${TAM}px FigtreeSubs, sans-serif`
        ctx.textBaseline = 'top'
        ctx.fillStyle = color
        ctx.fillText(fi.w, xx, yy + TAM * 0.05)
        ctx.restore()
      })
    })
  }
}
