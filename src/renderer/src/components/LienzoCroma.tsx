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
  color = vec4(q / 255.0, a * c.a);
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
      const s = gl.createShader(tipo)!
      gl.shaderSource(s, codigo)
      gl.compileShader(s)
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, sombra(gl.VERTEX_SHADER, VERTICES))
    gl.attachShader(prog, sombra(gl.FRAGMENT_SHADER, FRAGMENTOS))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      c.dataset.error = gl.getProgramInfoLog(prog) ?? 'sin WebGL'
      onFalloRef.current?.()
      return
    }
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const p = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(p)
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
    const tex = gl.createTexture()
    gl.uniform1i(gl.getUniformLocation(prog, 'imagen'), 0)
    const uClave = gl.getUniformLocation(prog, 'claveUV')
    const uUmbral = gl.getUniformLocation(prog, 'umbral')
    const uDerrame = gl.getUniformLocation(prog, 'derrame')

    const dibujar = () => {
      if (!vivo) return
      cuadro = requestAnimationFrame(dibujar)
      const el = fuenteRef.current()
      if (!el) return
      const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth
      const h = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight
      if (!w || !h || (el instanceof HTMLVideoElement && el.readyState < 2)) return
      // Tan grande como se ve en pantalla (con un tope): no hace falta más para el monitor.
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const cw = Math.max(2, Math.min(w, Math.round(c.clientWidth * dpr)))
      const ch = Math.max(2, Math.min(h, Math.round(cw * (h / w))))
      if (c.width !== cw || c.height !== ch) {
        c.width = cw
        c.height = ch
      }
      const k = cromaRef.current
      const [kr, kg, kb] = rgbDeHex(k.color)
      const [ku, kv] = uvClave(kr, kg, kb)
      const { similitud, mezcla } = parametrosCroma(k)
      gl.viewport(0, 0, cw, ch)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.uniform2f(uClave, ku, kv)
      gl.uniform2f(uUmbral, similitud, mezcla)
      gl.uniform2f(uDerrame, canalDominante(k), k.derrame)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    cuadro = requestAnimationFrame(dibujar)
    return () => {
      vivo = false
      cancelAnimationFrame(cuadro)
      gl.deleteTexture(tex)
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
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

