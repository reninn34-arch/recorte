// Las tarjetas 2D del explicativo (como las de Sloth: piezas/tarjetas.tsx y ui.tsx), dibujadas en el lienzo encima del
// mundo y clavadas sobre su cosa: la cifra (que puede correr), la prueba (quién lo dijo y la frase con su dato
// subrayado en rojo cuando la voz lo dice), la imagen real con su pie y su fuente, el botón (con «no» que parpadea y se
// queda rojo), el versus, los íconos y el post. Entran como en Sloth: desenfocadas, un poco más grandes, y se asientan.

// Un formateador por precisión para toda la escena, incluso al saltar de cuadro.
const formatos = new Map()
function formatear(tj, valor) {
  const dec = Number(tj.decimales ?? (String(tj.cuenta[1]).split('.')[1]?.length || 0))
  if (!formatos.has(dec)) formatos.set(dec, new Intl.NumberFormat('es', { minimumFractionDigits: dec, maximumFractionDigits: dec }))
  return (tj.prefijo ?? '') + formatos.get(dec).format(valor) + (tj.sufijo ?? '')
}

const MONO = "Consolas, 'SF Mono', Menlo, 'DejaVu Sans Mono', monospace"
const LETRA = 'FigtreeSubs, sans-serif'
export const ROJO = '#e5484d'
export const AZUL = '#2f80ed'

const mezcla = (a, b, t) => {
  const c = (h, i) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16)
  return '#' + [0, 1, 2].map((i) => Math.round(c(a, i) + (c(b, i) - c(a, i)) * t).toString(16).padStart(2, '0')).join('')
}
/** Los colores de las tarjetas, sacados del fondo del tema (en las mismas proporciones que en Sloth). */
export function coloresDe(fondo, claro) {
  return claro
    ? { texto: '#111111', tenue: '#8f8f8f', tarjeta: '#ffffff', borde: mezcla(fondo, '#000000', 0.08), sombra: 'rgba(0,0,0,0.10)', sombraY: 14, sombraR: 40 }
    : { texto: '#ffffff', tenue: '#8a8a8a', tarjeta: mezcla(fondo, '#ffffff', 0.03), borde: mezcla(fondo, '#ffffff', 0.11), sombra: 'rgba(0,0,0,0.55)', sombraY: 18, sombraR: 50 }
}

function caja(ctx, x, y, w, h, r, col, E) {
  ctx.save()
  ctx.shadowColor = col.sombra
  ctx.shadowBlur = col.sombraR * E
  ctx.shadowOffsetY = col.sombraY * E
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fillStyle = col.tarjeta
  ctx.fill()
  ctx.restore()
  ctx.lineWidth = 2 * E
  ctx.strokeStyle = col.borde
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.stroke()
}

function icono(ctx, paths, x, y, lado, color, grosor = 2.4) {
  if (!paths) return
  ctx.save()
  ctx.translate(x, y)
  const vb = paths.vb || 24
  ctx.scale(lado / vb, lado / vb)
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = grosor
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // Phosphor relleno (como en Sloth) o Lucide de trazo
  for (const p of paths) paths.relleno ? ctx.fill(p) : ctx.stroke(p)
  ctx.restore()
}

/** Corta un texto en renglones que quepan en `ancho` (con la letra que ya tiene el ctx). */
function renglones(ctx, palabras, ancho) {
  const out = [[]]
  let usado = 0
  const esp = ctx.measureText(' ').width
  for (const p of palabras) {
    const w = ctx.measureText(p.t).width
    if (out.at(-1).length && usado + esp + w > ancho) { out.push([]); usado = 0 }
    out.at(-1).push({ ...p, w })
    usado += (out.at(-1).length > 1 ? esp : 0) + w
  }
  return out
}

/** El tamaño de una tarjeta (para clavarla sobre su cosa sin que se salga del cuadro). */
export function medir(ctx, tj, E, imgs) {
  return dibujar(ctx, tj, { E, medir: true, imgs, col: coloresDe('#000000', false), t: 0, iconos: {} })
}

/**
 * Dibuja una tarjeta con su esquina de arriba a la izquierda en (x, y). op: E (la escala sobre 1080), col (los
 * colores), t (el segundo), iconos (Path2D por nombre), imgs (las imágenes ya cargadas), en (cuándo se subraya o
 * parpadea, en segundos), medir (solo devuelve el tamaño). Devuelve { w, h }.
 */
export function dibujar(ctx, tj, op) {
  const { E, col, t, x = 0, y = 0 } = op
  const pinta = !op.medir
  const significa = { protagonista: '#ffb347', segundo: '#5b8cff', dinero: '#2bb673', pierde: ROJO, regla: AZUL, ajeno: '#a78bfa', apagado: '#8a8f98' }
  const colorDe = (c, otro) => (c ? significa[c] ?? c : otro)
  ctx.textBaseline = 'alphabetic'
  if (tj.tipo === 'cifra') {
    const tam = 120 * E, ic = tj.icono ? op.iconos?.[tj.icono] : null
    let valor = String(tj.valor ?? '')
    if (Array.isArray(tj.cuenta) && op.en != null) {
      // el número corre de un valor al otro y frena al llegar
      const k = Math.min(1, Math.max(0, (t - op.en) / 1.1)), e = 1 - (1 - k) ** 3
      const v = tj.cuenta[0] + (tj.cuenta[1] - tj.cuenta[0]) * e
      valor = formatear(tj, v)
    }
    ctx.font = `700 ${tam}px ${MONO}`
    // La caja es fija durante la animación, también al contar hacia atrás con decimales.
    const wv = tj.cuenta
      ? Math.max(...tj.cuenta.map(v => ctx.measureText(formatear(tj, v)).width))
      : ctx.measureText(valor).width
    ctx.font = `600 ${tam * 0.3}px ${LETRA}`
    const wn = tj.nota ? ctx.measureText(tj.nota).width : 0
    ctx.font = `500 ${tam * 0.2}px ${LETRA}`
    const wf = tj.fuente ? ctx.measureText(tj.fuente).width : 0
    const col1 = Math.max(wv, wn, wf)
    const pad = [tam * 0.16, tam * 0.36], gap = tam * 0.22
    const w = pad[1] * 2 + (ic ? tam * 0.8 + gap : 0) + col1
    const h = pad[0] * 2 + tam + (tj.nota ? tam * 0.3 + 6 * E : 0) + (tj.fuente ? tam * 0.2 + 6 * E : 0)
    if (pinta) {
      caja(ctx, x, y, w, h, 30 * E, col, E)
      const color = colorDe(tj.color, col.texto)
      let cx = x + pad[1]
      if (ic) { icono(ctx, ic, cx, y + h / 2 - tam * 0.4, tam * 0.8, color); cx += tam * 0.8 + gap }
      const centro = !ic
      const xx = (ww) => (centro ? x + (w - ww) / 2 : cx)
      let cy = y + pad[0] + tam * 0.82
      ctx.font = `700 ${tam}px ${MONO}`; ctx.fillStyle = color
      ctx.fillText(valor, xx(ctx.measureText(valor).width), cy)
      if (tj.nota) { cy += 6 * E + tam * 0.3; ctx.font = `600 ${tam * 0.3}px ${LETRA}`; ctx.fillStyle = col.tenue; ctx.fillText(tj.nota, xx(wn), cy) }
      if (tj.fuente) { cy += 6 * E + tam * 0.22; ctx.font = `500 ${tam * 0.2}px ${LETRA}`; ctx.globalAlpha *= 0.8; ctx.fillStyle = col.tenue; ctx.fillText(tj.fuente, xx(wf), cy) }
    }
    return { w, h }
  }
  if (tj.tipo === 'prueba') {
    const tam = 50 * E, ancho = Math.min(940 * E, op.anchoMax ?? 940 * E)
    const pad = [tam * 0.48, tam * 0.64, tam * 0.6]
    const ic = tj.icono ? op.iconos?.[tj.icono] : null
    const logo = tj.logo ? op.imgs?.[tj.logo] : null
    ctx.font = `700 ${tam}px ${LETRA}`
    const partes = [
      ...String(tj.antes ?? '').split(/\s+/).filter(Boolean).map((p) => ({ t: p })),
      ...String(tj.frase ?? '').split(/\s+/).filter(Boolean).map((p) => ({ t: p, frase: true })),
      ...String(tj.despues ?? '').split(/\s+/).filter(Boolean).map((p) => ({ t: p })),
    ]
    const sub = String(tj.subraya ?? tj.frase ?? '').toLowerCase()
    partes.forEach((p) => { if (p.frase && sub.split(/\s+/).some((s) => s && p.t.toLowerCase().replace(/[^\p{L}\p{N}%$]/gu, '') === s.replace(/[^\p{L}\p{N}%$]/gu, ''))) p.sub = true })
    const lin = renglones(ctx, partes, ancho - pad[1] * 2)
    const h = pad[0] + tam * 1.16 + tam * 0.28 + lin.length * tam * 1.25 + pad[2]
    if (pinta) {
      caja(ctx, x, y, ancho, h, 28 * E, col, E)
      let cx = x + pad[1]
      const cyc = y + pad[0] + tam * 0.58
      if (logo) { ctx.save(); ctx.beginPath(); ctx.arc(cx + tam * 0.58, cyc, tam * 0.58, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.clip(); ctx.drawImage(logo, cx, cyc - tam * 0.58, tam * 1.16, tam * 1.16); ctx.restore(); cx += tam * 1.16 + 16 * E }
      if (ic) { icono(ctx, ic, cx, cyc - tam * 0.52, tam * 1.05, col.texto, 2.6); cx += tam * 1.05 + 16 * E }
      ctx.font = `600 ${tam * 0.56}px ${LETRA}`; ctx.fillStyle = col.tenue
      ctx.fillText(tj.fuente ?? '', cx, cyc + tam * 0.2)
      ctx.font = `700 ${tam}px ${LETRA}`
      const esp = ctx.measureText(' ').width
      const p = op.en == null ? 1 : Math.min(1, Math.max(0, (t - op.en) / (8 / 30)))
      const k = 1 - (1 - p) ** 3
      lin.forEach((r, i) => {
        let lx = x + pad[1]
        const ly = y + pad[0] + tam * 1.16 + tam * 0.28 + (i + 0.85) * tam * 1.25
        for (const w of r) {
          ctx.fillStyle = col.texto
          ctx.fillText(w.t, lx, ly)
          if (w.sub && k > 0) {
            // el subrayado rojo a mano, que se dibuja cuando la voz lo dice
            ctx.save(); ctx.translate(lx - w.w * 0.02, ly + 10 * E); ctx.rotate(-0.012)
            ctx.fillStyle = ROJO; ctx.beginPath(); ctx.roundRect(0, 0, (w.w + esp * 0.6) * k, 7 * E, 7 * E); ctx.fill(); ctx.restore()
          }
          lx += w.w + esp
        }
      })
    }
    return { w: ancho, h }
  }
  if (tj.tipo === 'imagen') {
    const img = op.imgs?.[tj.src]
    const maxW = op.anchoMax ?? 820 * E, maxH = op.altoMax ?? 760 * E
    const iw = img?.naturalWidth || 4, ih = img?.naturalHeight || 3
    const k = Math.min(maxW / iw, maxH / ih)
    const w = iw * k, hi = ih * k
    const pie = tj.pie || tj.fuente ? 18 * E + 34 * E + (tj.fuente && tj.pie ? 30 * E : 0) : 0
    const h = 18 * E * 2 + hi + pie
    if (pinta) {
      caja(ctx, x, y, w + 36 * E, h, 26 * E, col, E)
      ctx.save(); ctx.beginPath(); ctx.roundRect(x + 18 * E, y + 18 * E, w, hi, 16 * E); ctx.clip()
      if (img) ctx.drawImage(img, x + 18 * E, y + 18 * E, w, hi)
      ctx.restore()
      let cy = y + 18 * E + hi + 18 * E + 30 * E
      if (tj.pie) { ctx.font = `700 ${34 * E}px ${LETRA}`; ctx.fillStyle = col.texto; ctx.fillText(tj.pie, x + 18 * E, cy, w); cy += 32 * E }
      if (tj.fuente) { ctx.font = `500 ${25 * E}px ${LETRA}`; ctx.fillStyle = col.tenue; ctx.fillText(tj.fuente, x + 18 * E, cy, w) }
    }
    return { w: w + 36 * E, h }
  }
  if (tj.tipo === 'boton') {
    const tam = 56 * E, ic = tj.icono ? op.iconos?.[tj.icono] : null
    ctx.font = `800 ${tam}px ${LETRA}`
    const wt = ctx.measureText(tj.texto ?? '').width
    const w = wt + tam * 1.6 + (ic ? tam * 1.1 : 0), h = tam * 2
    if (pinta) {
      // con «no»: cuando la voz lo dice, parpadea y se queda rojo (no se puede)
      let fondo = AZUL
      if (op.no != null && t >= op.no) { const k = (t - op.no) * 30; fondo = k < 12 ? (Math.floor(k / 3) % 2 ? AZUL : ROJO) : ROJO }
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 30 * E; ctx.shadowOffsetY = 12 * E
      ctx.fillStyle = fondo; ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill(); ctx.restore()
      let cx = x + tam * 0.8
      if (ic) { icono(ctx, ic, cx, y + h / 2 - tam * 0.45, tam * 0.9, '#ffffff', 2.8); cx += tam * 1.1 }
      ctx.font = `800 ${tam}px ${LETRA}`; ctx.fillStyle = '#ffffff'; ctx.fillText(tj.texto ?? '', cx, y + h / 2 + tam * 0.36)
      if (op.no != null && t >= op.no + 0.4) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 8 * E; ctx.beginPath(); ctx.moveTo(x + h * 0.4, y + h * 0.5); ctx.lineTo(x + w - h * 0.4, y + h * 0.5); ctx.stroke() }
    }
    return { w, h }
  }
  if (tj.tipo === 'versus') {
    const tam = 58 * E
    ctx.font = `800 ${tam}px ${LETRA}`
    const wa = ctx.measureText(tj.a ?? '').width, wb = ctx.measureText(tj.b ?? '').width
    const cw = Math.max(wa, wb) + tam * 1.1, h = tam * 2.2, gap = tam * 1.3
    const w = cw * 2 + gap
    if (pinta) {
      caja(ctx, x, y, cw, h, 24 * E, col, E)
      caja(ctx, x + cw + gap, y, cw, h, 24 * E, col, E)
      ctx.fillStyle = col.texto
      ctx.fillText(tj.a ?? '', x + (cw - wa) / 2, y + h / 2 + tam * 0.36)
      ctx.fillStyle = colorDe(tj.color, ROJO)
      ctx.fillText(tj.b ?? '', x + cw + gap + (cw - wb) / 2, y + h / 2 + tam * 0.36)
      ctx.font = `800 ${tam * 1.2}px ${LETRA}`; ctx.fillStyle = col.tenue
      const wn = ctx.measureText('≠').width
      ctx.fillText('≠', x + cw + (gap - wn) / 2, y + h / 2 + tam * 0.42)
    }
    return { w, h }
  }
  if (tj.tipo === 'iconos' || tj.tipo === 'logos') {
    const lista = (tj.tipo === 'iconos' ? tj.iconos : tj.logos) || []
    const lado = 110 * E, gap = 34 * E, pad = 30 * E
    const w = pad * 2 + lista.length * lado + (lista.length - 1) * gap, h = pad * 2 + lado
    if (pinta) {
      caja(ctx, x, y, w, h, 28 * E, col, E)
      lista.forEach((n, i) => {
        const cx = x + pad + i * (lado + gap), cy = y + pad
        if (tj.tipo === 'iconos') icono(ctx, op.iconos?.[n], cx, cy, lado, colorDe(tj.color, col.texto), 2.2)
        else if (op.imgs?.[n]) { ctx.save(); ctx.beginPath(); ctx.roundRect(cx, cy, lado, lado, 22 * E); ctx.clip(); ctx.drawImage(op.imgs[n], cx, cy, lado, lado); ctx.restore() }
        if (tj.tachados) { ctx.strokeStyle = ROJO; ctx.lineWidth = 9 * E; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx - 6 * E, cy + lado + 6 * E); ctx.lineTo(cx + lado + 6 * E, cy - 6 * E); ctx.stroke() }
      })
    }
    return { w, h }
  }
  if (tj.tipo === 'post') {
    const w = 880 * E, tam = 44 * E, pad = 34 * E
    ctx.font = `700 ${tam}px ${LETRA}`
    const lin = renglones(ctx, String(tj.titulo ?? '').split(/\s+/).filter(Boolean).map((t2) => ({ t: t2 })), w - pad * 2)
    const h = pad * 2 + 40 * E + 20 * E + lin.length * tam * 1.25 + 24 * E + 36 * E
    if (pinta) {
      caja(ctx, x, y, w, h, 24 * E, col, E)
      ctx.fillStyle = '#ff4500'; ctx.beginPath(); ctx.arc(x + pad + 20 * E, y + pad + 20 * E, 20 * E, 0, 7); ctx.fill()
      ctx.font = `700 ${28 * E}px ${LETRA}`; ctx.fillStyle = col.texto; ctx.fillText(`r/${String(tj.sub ?? '').replace(/^r\//, '')}`, x + pad + 52 * E, y + pad + 30 * E)
      if (tj.fecha) { ctx.font = `500 ${26 * E}px ${LETRA}`; ctx.fillStyle = col.tenue; ctx.fillText(`· ${tj.fecha}`, x + pad + 52 * E + ctx.measureText(`r/${tj.sub} `).width + 20 * E, y + pad + 30 * E) }
      ctx.font = `700 ${tam}px ${LETRA}`; ctx.fillStyle = col.texto
      const esp = ctx.measureText(' ').width
      lin.forEach((r, i) => { let lx = x + pad; for (const p of r) { ctx.fillText(p.t, lx, y + pad + 60 * E + (i + 0.85) * tam * 1.25); lx += p.w + esp } })
      ctx.font = `600 ${28 * E}px ${LETRA}`; ctx.fillStyle = col.tenue
      ctx.fillText(`▲ ${Number(tj.votos ?? 0).toLocaleString('es')}    💬 ${Number(tj.comentarios ?? 0).toLocaleString('es')}`.replace('💬', '◼'), x + pad, y + h - pad)
    }
    return { w, h }
  }
  return { w: 0, h: 0 }
}

export const TIPOS = ['cifra', 'prueba', 'imagen', 'boton', 'versus', 'iconos', 'logos', 'post']
