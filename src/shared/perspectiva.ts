/**
 * La perspectiva de una capa pegada a una superficie (etapa 7): sus cuatro esquinas en el cuadro y la cuenta que lleva
 * cada punto de la capa a su sitio (una homografía), igual para el monitor (matrix3d de CSS), el motor (pintor.ts) y
 * FFmpeg (perspective). Las esquinas van en orden de reloj desde arriba a la izquierda: arriba-izq, arriba-der,
 * abajo-der, abajo-izq.
 */

export type Punto2 = [number, number]
/** Una matriz 3×3 por filas: (x, y) va a ((m0·x + m1·y + m2) / w, (m3·x + m4·y + m5) / w) con w = m6·x + m7·y + m8. */
export type Matriz3 = number[]

/** Resuelve A·x = b (8×8) por eliminación con pivote. null si no tiene solución (esquinas en línea). */
function resolver(A: number[][], b: number[]): number[] | null {
  const n = b.length
  const M = A.map((fila, i) => [...fila, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let f = c + 1; f < n; f++) if (Math.abs(M[f][c]) > Math.abs(M[p][c])) p = f
    if (Math.abs(M[p][c]) < 1e-12) return null
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let f = 0; f < n; f++) {
      if (f === c) continue
      const k = M[f][c] / M[c][c]
      if (k) for (let j = c; j <= n; j++) M[f][j] -= k * M[c][j]
    }
  }
  return M.map((fila, i) => fila[n] / fila[i])
}

/** La homografía que lleva los cuatro puntos `de` a los cuatro `a` (en el mismo orden). null si no se puede. */
export function homografia(de: Punto2[], a: Punto2[]): Matriz3 | null {
  if (de.length !== 4 || a.length !== 4) return null
  const A: number[][] = []
  const b: number[] = []
  for (let i = 0; i < 4; i++) {
    const [x, y] = de[i]
    const [u, v] = a[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y])
    b.push(u)
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y])
    b.push(v)
  }
  const h = resolver(A, b)
  return h ? [...h, 1] : null
}

export function aplicarHomografia(m: Matriz3, x: number, y: number): Punto2 {
  const w = m[6] * x + m[7] * y + m[8]
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w]
}

export function invertir3(m: Matriz3): Matriz3 | null {
  const [a, b, c, d, e, f, g, h, i] = m
  const A = e * i - f * h
  const B = -(d * i - f * g)
  const C = d * h - e * g
  const det = a * A + b * B + c * C
  if (Math.abs(det) < 1e-15) return null
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det]
}

/** Las esquinas de un rectángulo de w×h (en el orden de las esquinas de una capa). */
export const esquinasRect = (w: number, h: number): Punto2[] => [
  [0, 0],
  [w, 0],
  [w, h],
  [0, h]
]

/**
 * Si las cuatro esquinas forman un cuadrilátero que se puede dibujar: convexo, sin cruzarse y con algo de área (un
 * texto pegado a una pared nunca se ve del revés). `minimo`: el área más chica, en la misma unidad al cuadrado.
 */
export function esquinasValidas(c: Punto2[], minimo = 1e-6): boolean {
  if (c.length !== 4 || c.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return false
  let signo = 0
  let area = 0
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = c[i]
    const [bx, by] = c[(i + 1) % 4]
    const [cx, cy] = c[(i + 2) % 4]
    const cruz = (bx - ax) * (cy - by) - (by - ay) * (cx - bx)
    if (Math.abs(cruz) < 1e-12) return false
    const s = Math.sign(cruz)
    if (signo && s !== signo) return false
    signo = s
    area += ax * by - bx * ay
  }
  return signo > 0 && Math.abs(area) / 2 >= minimo
}

/**
 * Lo que pone el monitor: la capa (un elemento de w×h píxeles con su origen arriba a la izquierda) deformada hasta las
 * esquinas `a` (en píxeles del monitor), como transform de CSS. null si no se puede.
 */
export function matrizCss(w: number, h: number, a: Punto2[]): string | null {
  const m = homografia(esquinasRect(w, h), a)
  if (!m) return null
  const n = (v: number) => (Math.abs(v) < 1e-12 ? 0 : Number(v.toPrecision(10)))
  return `matrix3d(${[m[0], m[3], 0, m[6], m[1], m[4], 0, m[7], 0, 0, 1, 0, m[2], m[5], 0, m[8]].map(n).join(',')})`
}
