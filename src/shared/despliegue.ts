import { durEntradaCapa, type CapaTL } from './timeline/capas'

/** El reloj es local a cada panel. La superficie se abre antes de que se retire la tinta. */
export function faseDespliegue(c: CapaTL, dt: number) {
  if (!c.grafico || c.entrada !== 'despliegue') return 1
  return Math.min(1, Math.max(0, (dt + (c.pasadoDespliegue ?? 0)) / durEntradaCapa(c)))
}

// El mismo frente en el monitor, el sombreador y el filtro de FFmpeg.
export function pintarDespliegue(ctx: CanvasRenderingContext2D, imagen: HTMLImageElement, p: number) {
  const { width: w, height: h } = ctx.canvas
  ctx.clearRect(0, 0, w, h)
  if (p <= 0) return
  ctx.save()
  const t = Math.min(1, p / 0.55)
  const nivel = 1 - 1.1 * t * t * (3 - 2 * t)
  ctx.beginPath()
  ctx.moveTo(0, h)
  for (let i = 0; i <= 180; i++) {
    const x = i / 180
    ctx.lineTo(x * w, (nivel + 0.056 * Math.sin(25 * x + 8 * p) * Math.sin(Math.PI * t)) * h)
  }
  ctx.lineTo(w, h)
  ctx.clip()
  ctx.drawImage(imagen, 0, 0, w, h)
  ctx.globalCompositeOperation = 'source-atop'
  const fin = (1.39 - 1.5 * p) * h
  const velo = (color: string) => {
    const g = ctx.createLinearGradient(0, fin - 0.29 * h, 0, fin)
    g.addColorStop(0, color)
    g.addColorStop(1, 'transparent')
    return g
  }
  ctx.fillStyle = velo('#404c70')
  ctx.fillRect(0, 0, w, h)
  const paso = h / 44
  ctx.fillStyle = velo('#adbce1')
  ctx.beginPath()
  for (let y = paso/2; y < Math.min(fin + paso, h); y += paso) {
    for (let x = paso/2; x < w; x += paso) {
      ctx.moveTo(x + paso * 0.18, y)
      ctx.arc(x, y, paso * 0.18, 0, Math.PI * 2)
    }
  }
  ctx.fill()
  ctx.restore()
}


export function filtroDespliegue(c: CapaTL) {
  if (faseDespliegue(c, 0) >= 1) return ''
  const d = durEntradaCapa(c)
  const pasado = c.pasadoDespliegue ?? 0
  const p = `((T+${pasado})/${d})`
  const t = `min(1,${p}/0.55)`
  const frente = `1-1.1*${t}*${t}*(3-2*${t})+0.056*sin(25*X/W+8*${p})*sin(PI*${t})`
  const punto = 'lt(hypot(mod(X*44/H,1)-0.5,mod(Y*44/H,1)-0.5),0.18)'
  const velo = `clip((1.39-1.5*${p}-Y/H)/0.29,0,1)`
  const rgb = ['r','g','b'].map((canal,i) =>
    `${canal}='lerp(${canal}(X,Y),if(${punto},${[173,188,225][i]},${[64,76,112][i]}),${velo})'`)
  return `,format=gbrap,geq=${rgb.join(':')}:a='if(lt(Y/H,${frente}),0,alpha(X,Y))':interpolation=nearest:enable='lt(t,${d-pasado})',format=rgba`
}
