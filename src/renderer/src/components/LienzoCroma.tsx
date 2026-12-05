import { useEffect, useRef } from 'react'
import { canalDominante, type CromaCapa, parametrosCroma, rgbDeHex, uvClave } from '../../../shared/timeline'

const VERTICES = `#version 300 es
in vec2 p;
out vec2 uv;
void main() { uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`

// Las mismas cuentas que el MP4 (src/shared/timeline/croma.ts: `chromakey` de FFmpeg y el derrame): la distancia se mide
// en U/V (color sin luz) entre el píxel (BT.601 de rango limitado) y el color quitado (BT.601 de rango completo).
const FRAGMENTOS = `#version 300 es
precision highp float;
uniform sampler2D imagen;
uniform vec2 claveUV;     // U y V del color quitado, de 0 a 255
uniform vec2 umbral;      // similitud y mezcla
uniform vec2 derrame;     // canal dominante (-1 ninguno) y cuánto
in vec2 uv;
out vec4 color;
void main() {
  vec4 c = texture(imagen, uv);
  vec3 p = clamp(c.rgb, 0.0, 1.0) * 255.0;
  // Como chromakey: la distancia es la media de la del píxel y sus 8 vecinos (los bordes se repiten).
  vec2 paso = 1.0 / vec2(textureSize(imagen, 0));
  float diff = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec3 q = clamp(texture(imagen, uv + vec2(float(i), float(j)) * paso).rgb, 0.0, 1.0) * 255.0;
      float u = 128.0 - 0.148223 * q.r - 0.290993 * q.g + 0.439216 * q.b;
      float v = 128.0 + 0.439216 * q.r - 0.367788 * q.g - 0.071427 * q.b;
      vec2 d = vec2(u, v) - claveUV;
      diff += sqrt(dot(d, d) / (255.0 * 255.0 * 2.0));
    }
  }
  diff /= 9.0;
  float a = umbral.y > 0.0 ? clamp((diff - umbral.x) / umbral.y, 0.0, 1.0) : (diff > umbral.x ? 1.0 : 0.0);
  vec3 q = p;
  if (derrame.x > -0.5 && derrame.y > 0.0) {
    int k = int(derrame.x + 0.5);
    float otros = (q[(k + 1) % 3] + q[(k + 2) % 3]) * 0.5;
    if (q[k] > otros) q[k] -= (q[k] - otros) * derrame.y;
  }
  float alfa = a * c.a;
  color = vec4(q / 255.0 * alfa, alfa); // premultiplicado: se reduce bien al dibujar en el lienzo
}`

// Segunda pasada: el cuadro ya con el chroma key (a resolución de origen) se reduce al lienzo, como hace el MP4 al escalar.
const FRAGMENTOS_REDUCIR = `#version 300 es
precision highp float;
uniform sampler2D clave;
in vec2 uv;
out vec4 color;
void main() {
  // La primera pasada dejó la imagen con la fila de arriba al final: se vuelve a dar la vuelta al leerla.
  vec4 c = texture(clave, vec2(uv.x, 1.0 - uv.y));
  color = c.a > 0.0 ? vec4(c.rgb / c.a, c.a) : vec4(0.0);
}`

/** Un cuadro de la capa con el chroma key puesto: lo dibuja con WebGL a partir del video o la foto (que queda oculto). */
export function LienzoCroma({ croma, fuente, onFallo }: { croma: CromaCapa; fuente: () => HTMLVideoElement | HTMLImageElement | null; onFallo?: () => void }) {
  const lienzo = useRef<HTMLCanvasElement | null>(null)
  const cromaRef = useRef(croma)
  cromaRef.current = croma
  const fuenteRef = useRef(fuente)
  fuenteRef.current = fuente
  // Sin WebGL que sirva, la capa avisa para seguir viéndose sin el chroma key (mejor eso que desaparecer).
  const onFalloRef = useRef(onFallo)
  onFalloRef.current = onFallo

  useEffect(() => {
    const c = lienzo.current
    if (!c) return
    const gl = c.getContext('webgl2', { premultipliedAlpha: false, alpha: true, preserveDrawingBuffer: true })
    if (!gl) {
      onFalloRef.current?.()
      return
    }
    let vivo = true
    let cuadro = 0
    const sombra = (tipo: number, codigo: string) => {
      const s = gl.createShader(tipo)
      if (!s) return null
      gl.shaderSource(s, codigo)
      gl.compileShader(s)
      return s
    }
    // Dos pasadas: la máscara se calcula sobre los píxeles de la fuente (sin mezclar téxeles vecinos), como FFmpeg, y
    // luego el resultado se reduce al tamaño del lienzo.
    const crear = (frag: string) => {
      const pr = gl.createProgram()
      const v = sombra(gl.VERTEX_SHADER, VERTICES)
      const f = sombra(gl.FRAGMENT_SHADER, frag)
      if (!pr || !v || !f) return null
      gl.attachShader(pr, v)
      gl.attachShader(pr, f)
      gl.linkProgram(pr)
      return gl.getProgramParameter(pr, gl.LINK_STATUS) ? pr : null
    }
    const prog = crear(FRAGMENTOS)
    const progReducir = crear(FRAGMENTOS_REDUCIR)
    if (!prog || !progReducir) {
      c.dataset.error = 'sin WebGL'
      onFalloRef.current?.()
      return
    }
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const enlazar = (pr: WebGLProgram) => {
      const p = gl.getAttribLocation(pr, 'p')
      gl.enableVertexAttribArray(p)
      gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
    }
    const tex = gl.createTexture()
    const texClave = gl.createTexture()
    const fbo = gl.createFramebuffer()
    if (!buf || !tex || !texClave || !fbo) {
      onFalloRef.current?.()
      return
    }
    let wClave = 0
    let hClave = 0
    // Lo último que se dibujó: sin cambios (otra foto o cuadro, otros ajustes, otro tamaño del lienzo), no se vuelve a calcular.
    let huella = ''
    const uClave = gl.getUniformLocation(prog, 'claveUV')
    const uUmbral = gl.getUniformLocation(prog, 'umbral')
    const uDerrame = gl.getUniformLocation(prog, 'derrame')
    const parametros = (t: WebGLTexture | null, filtro: number) => {
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtro)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtro)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    }
    // Si el contexto se pierde o algo falla al dibujar, la capa vuelve a verse sin chroma (no se queda en blanco).
    let fallo = false
    const fallar = () => {
      if (fallo) return
      fallo = true
      onFalloRef.current?.()
    }
    const alPerder = (e: Event) => {
      e.preventDefault()
      fallar()
    }
    c.addEventListener('webglcontextlost', alPerder)

    const dibujar = () => {
      if (!vivo || fallo) return
      cuadro = requestAnimationFrame(dibujar)
      const el = fuenteRef.current()
      if (!el) return
      const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth
      const h = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight
      if (!w || !h || (el instanceof HTMLVideoElement && el.readyState < 2)) return
      try {
        // El lienzo, tan grande como se ve en pantalla (con un tope).
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        const cw = Math.max(2, Math.min(w, Math.round(c.clientWidth * dpr)))
        const ch = Math.max(2, Math.min(h, Math.round(cw * (h / w))))
        if (c.width !== cw || c.height !== ch) {
          c.width = cw
          c.height = ch
        }
        const k = cromaRef.current
        const nueva = `${el instanceof HTMLVideoElement ? el.currentTime : 0}|${el.currentSrc || el.src}|${w}x${h}|${cw}x${ch}|${k.color}|${k.tolerancia}|${k.suavizado}|${k.derrame}`
        if (nueva === huella) return
        huella = nueva
        const [kr, kg, kb] = rgbDeHex(k.color)
        const [ku, kv] = uvClave(kr, kg, kb)
        const { similitud, mezcla } = parametrosCroma(k)
        // Pasada 1: la fuente (téxeles sin mezclar) con el chroma key, a su resolución, en una textura.
        if (wClave !== w || hClave !== h) {
          gl.bindTexture(gl.TEXTURE_2D, texClave)
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
          parametros(texClave, gl.LINEAR)
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texClave, 0)
          wClave = w
          hClave = h
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer incompleto')
        gl.useProgram(prog)
        enlazar(prog)
        gl.viewport(0, 0, w, h)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, tex)
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el)
        parametros(tex, gl.NEAREST)
        gl.uniform1i(gl.getUniformLocation(prog, 'imagen'), 0)
        gl.uniform2f(uClave, ku, kv)
        gl.uniform2f(uUmbral, similitud, mezcla)
        gl.uniform2f(uDerrame, canalDominante(k), k.derrame)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        // Pasada 2: al lienzo, reducido con interpolación.
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.useProgram(progReducir)
        enlazar(progReducir)
        gl.viewport(0, 0, cw, ch)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.bindTexture(gl.TEXTURE_2D, texClave)
        parametros(texClave, gl.LINEAR)
        gl.uniform1i(gl.getUniformLocation(progReducir, 'clave'), 0)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) fallar()
      } catch {
        fallar()
      }
    }
    cuadro = requestAnimationFrame(dibujar)
    return () => {
      vivo = false
      cancelAnimationFrame(cuadro)
      c.removeEventListener('webglcontextlost', alPerder)
      gl.deleteTexture(tex)
      gl.deleteTexture(texClave)
      gl.deleteFramebuffer(fbo)
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
      gl.deleteProgram(progReducir)
    }
  }, [])

  return <canvas ref={lienzo} className="monitor-croma-lienzo" aria-hidden="true" />
}

/** El color (#rrggbb) del punto (u, v), de 0 a 1, de un video o una foto: el promedio de un cuadrito para no coger ruido. */
export function colorEnPunto(el: HTMLVideoElement | HTMLImageElement, u: number, v: number): string | null {
  const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth
  const h = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight
  if (!w || !h) return null
  const lado = 5
  const cv = document.createElement('canvas')
  cv.width = lado
  cv.height = lado
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  try {
    ctx.drawImage(el, Math.round(u * w - lado / 2), Math.round(v * h - lado / 2), lado, lado, 0, 0, lado, lado)
    const d = ctx.getImageData(0, 0, lado, lado).data
    let r = 0
    let g = 0
    let b = 0
    let n = 0
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 8) continue
      r += d[i]
      g += d[i + 1]
      b += d[i + 2]
      n++
    }
    if (!n) return null
    const h2 = (x: number) => Math.round(x / n).toString(16).padStart(2, '0')
    return `#${h2(r)}${h2(g)}${h2(b)}`
  } catch {
    return null
  }
}

