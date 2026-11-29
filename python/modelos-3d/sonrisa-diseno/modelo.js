/**
 * Sonrisa (diseño de sonrisa): una boca vista de frente, sin cara. Labio superior e inferior (rosados, suaves, con sus
 * arrugas finas) y dentro la arcada superior (incisivos centrales, laterales, caninos y primeros premolares) con su encía
 * festoneada, y un asomo de los dientes de abajo. Hecha por el agente del usuario en un video de OdontoHouse (Sloth) y
 * pasada a Three.js puro para la biblioteca de Recorte.
 *
 *   import { crear, animar } from './modelo.js'
 *   const boca = crear(THREE)
 *   escena.add(boca)
 *   animar(boca, t, { abre: 1, mancha: 0, desgaste: 0, roto: 0, espacio: 0, diseno: 0, brilla: 0 })   // en cada cuadro
 *
 * Props (todas de 0 a 1): `abre` (0 cerrada → 1 sonrisa abierta), `mancha` (una mancha amarillo-marrón en el central de
 * la izquierda), `desgaste` (bordes de los incisivos cortos, irregulares y amarillentos), `roto` (al lateral de la derecha
 * le falta la esquina), `espacio` (un hueco entre los centrales), `diseno` (el diseño de sonrisa: blanco natural, parejos,
 * sin mancha ni hueco; manda sobre las otras) y `brilla` (mientras vale más de 0, un destello recorre los dientes cada 2 s).
 * Mide 1,32 de ancho y 1,11 de alto; se para en el piso, en el origen, y mira a +z. Solo usa el núcleo de Three.js.
 */

const c01 = (x) => Math.min(1, Math.max(0, x))
const sstep = (a, b, x) => { const t = c01((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const redondo = (x) => Math.round(x * 400) / 400
const Y0 = 0.52

// ——— La forma de la boca: lo mismo en los labios y en la máscara de lo que se ve por dentro ———
const anchoBoca = (a) => 0.6 + 0.06 * a
const comisura = (a) => 0.03 + 0.12 * a
const labios = (xn, a) => {
  const s = Math.max(0, 1 - xn * xn)
  const m = comisura(a) * xn * xn
  const arriba = m + a * 0.34 * Math.pow(s, 0.7)
  const abajo = m - a * 0.17 * Math.pow(s, 0.85)
  const ax = Math.abs(xn)
  const arco = (0.036 * Math.exp(-(((ax - 0.17) / 0.1) ** 2)) - 0.03 * Math.exp(-((xn / 0.07) ** 2))) * Math.sqrt(s)
  const fueraSup = arriba + (0.33 - 0.07 * a) * Math.pow(s, 0.5) + arco
  const fueraInf = abajo - (0.37 - 0.06 * a) * Math.pow(s, 0.45)
  const z0 = 0.2 - 0.26 * xn * xn - 0.02 * a
  return { s, arriba, abajo, fueraSup, fueraInf, z0, fondoSup: 0.025 + 0.15 * Math.sqrt(s), fondoInf: 0.025 + 0.17 * Math.sqrt(s) }
}

/** Junta los vértices repetidos (como mergeVertices de three/addons, sin importarlo). */
function juntar(THREE, g, tol = 1e-4) {
  const p = g.attributes.position, idx = g.index ? g.index.array : Array.from({ length: p.count }, (_, i) => i)
  const mapa = new Map(), nuevos = [], de = new Array(p.count)
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) / tol)},${Math.round(p.getY(i) / tol)},${Math.round(p.getZ(i) / tol)}`
    let j = mapa.get(k)
    if (j === undefined) { j = nuevos.length / 3; mapa.set(k, j); nuevos.push(p.getX(i), p.getY(i), p.getZ(i)) }
    de[i] = j
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(nuevos, 3))
  out.setIndex(Array.from(idx, (i) => de[i]))
  return out
}

function geoLabio(THREE, sup, a) {
  const PIEL_SUP = new THREE.Color('#c9636d'), PIEL_INF = new THREE.Color('#d77880'), MUCOSA = new THREE.Color('#8e3440'), HUMEDO = new THREE.Color('#b04b57')
  const NU = 84, NT = 30, W = anchoBoca(a)
  const pos = [], col = [], uv = [], idx = []
  const c = new THREE.Color()
  for (let i = 0; i <= NU; i++) {
    const xn = Math.sin((i / NU - 0.5) * Math.PI)
    const L = labios(xn, a)
    const dentro = sup ? L.arriba : L.abajo, fuera = sup ? L.fueraSup : L.fueraInf
    const yc = (dentro + fuera) / 2, h = Math.max(Math.abs(fuera - dentro) / 2, 0.004), d = sup ? L.fondoSup : L.fondoInf
    for (let j = 0; j < NT; j++) {
      const t = (j / NT) * Math.PI * 2, sn = Math.sin(t), cs = Math.cos(t)
      pos.push(xn * W, yc + h * sn, L.z0 + d * cs + (sup ? -1 : 1) * 0.35 * sn * d)
      uv.push(i / NU, j / NT)
      c.copy(sup ? PIEL_SUP : PIEL_INF)
      c.lerp(HUMEDO, sstep(0.35, 0.95, sup ? -sn : sn) * 0.45)
      c.lerp(MUCOSA, sstep(0.1, -0.7, cs))
      c.multiplyScalar(1 - 0.22 * (1 - L.s) ** 3)
      col.push(c.r, c.g, c.b)
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NT; j++) {
    const a0 = i * NT + j, a1 = i * NT + ((j + 1) % NT), b0 = (i + 1) * NT + j, b1 = (i + 1) * NT + ((j + 1) % NT)
    idx.push(a0, b0, a1, a1, b0, b1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Un diente: el borde (incisal) en y = 0 y la corona hacia +y; su cara mira a +z. */
function geoDiente(THREE, fo) {
  const { tipo, w, corona, alto, T, lado, desg, roto, semilla } = fo
  const hw = w / 2, incisivo = tipo === 'central' || tipo === 'lateral'
  const rM = tipo === 'central' ? 0.016 : tipo === 'lateral' ? 0.028 : 0.026
  const rD = tipo === 'central' ? 0.036 : tipo === 'lateral' ? 0.052 : 0.03
  const borde = (x) => {
    const q = x * lado
    let y = 0
    if (incisivo) y = 0.008 * (q / hw) ** 2
    else {
      const qt = tipo === 'canino' ? -0.1 * w : 0, e = 0.016, dq = q - qt
      const pend = dq < 0 ? (tipo === 'canino' ? 0.44 : 0.5) : tipo === 'canino' ? 0.6 : 0.54
      y = (Math.sqrt(dq * dq + e * e) - e) * pend * (1 - 0.6 * desg)
    }
    if (desg > 0 && tipo !== 'premolar') {
      const k = incisivo ? 1 : 0.45
      const dientes = 0.011 * Math.sin(q * 64 + semilla * 7.3) + 0.007 * Math.sin(q * 151 + semilla * 3.1) + 0.003 * Math.sin(q * 290 + semilla)
      y += desg * k * (0.036 + dientes + 0.01 * (q / hw))
    }
    const r = q < 0 ? rM : rD, dx = Math.abs(q) - (hw - r)
    if (dx > 0) y += r - Math.sqrt(Math.max(0, r * r - dx * dx))
    if (roto > 0) {
      const cw = 0.58 * w, u = (q - (hw - cw)) / cw
      if (u > 0) y = Math.max(y, roto * (0.135 * Math.min(u, 1) ** 0.9 + 0.008 * Math.sin(u * 21) * Math.min(1, u * 4)))
    }
    return y
  }
  const ancho = (h) => {
    const c = h / corona
    let k = incisivo ? 1 - 0.28 * sstep(0.4, 1.0, c) : 0.97 + 0.03 * sstep(0, 0.3, c) - 0.32 * sstep(0.35, 1.0, c)
    k -= 0.18 * sstep(1, alto / corona, c)
    return hw * k
  }
  const grosor = (h) => { const base = incisivo ? 0.32 : 0.5; return T * (base + (1 - base) * sstep(0, 0.65, h / corona)) }
  const caja = new THREE.BoxGeometry(2, 2, 2, 16, 30, 6)
  const g = juntar(THREE, caja)
  caja.dispose()
  const p = g.attributes.position
  const S = new THREE.Vector3(hw, alto / 2, T), R = 0.022
  const P = new THREE.Vector3(), dentro = new THREE.Vector3(), lim = new THREE.Vector3(S.x - R, S.y - R, S.z - R)
  const denso = (t) => Math.sign(t) * Math.pow(Math.abs(t), 0.78)
  for (let i = 0; i < p.count; i++) {
    P.set(denso(p.getX(i)) * S.x, denso(p.getY(i)) * S.y, denso(p.getZ(i)) * S.z)
    dentro.set(Math.min(lim.x, Math.max(-lim.x, P.x)), Math.min(lim.y, Math.max(-lim.y, P.y)), Math.min(lim.z, Math.max(-lim.z, P.z)))
    const dir = P.clone().sub(dentro)
    if (dir.lengthSq() > 1e-12) P.copy(dentro).add(dir.normalize().multiplyScalar(R))
    const X = P.x / S.x, v = (P.y / S.y + 1) / 2, Z = P.z / S.z
    const x = X * ancho(v * alto), yb = borde(x), y = yb + v * (alto - yb), c = y / corona
    const zc = -0.028 * (x / hw) ** 2 - 0.05 * (Math.min(c, 1.4) - 0.45) ** 2 + 0.026 * (1 - Math.min(c, 1.3))
    p.setXYZ(i, x, y, Z * grosor(y) + zc)
  }
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

const SUP = [
  { tipo: 'central', w: 0.205, corona: 0.295, base: -0.06, T: 0.066, zenit: 0.235 },
  { tipo: 'lateral', w: 0.158, corona: 0.245, base: -0.032, T: 0.058, zenit: 0.213 },
  { tipo: 'canino', w: 0.172, corona: 0.29, base: -0.048, T: 0.074, zenit: 0.242 },
  { tipo: 'premolar', w: 0.158, corona: 0.235, base: -0.02, T: 0.068, zenit: 0.215 },
]
const INF = [
  { tipo: 'central', w: 0.128, corona: 0.2, base: -0.105, T: 0.048, zenit: 0 },
  { tipo: 'lateral', w: 0.136, corona: 0.21, base: -0.1, T: 0.05, zenit: 0 },
  { tipo: 'canino', w: 0.158, corona: 0.24, base: -0.088, T: 0.064, zenit: 0 },
]
const A_SUP = 0.8, Z_SUP = 0.12, A_INF = 0.95, Z_INF = 0.05, TECHO = 0.45, PISO = -0.42
const DESORDEN = [
  [
    { dy: 0.012, rz: -0.03, ry: 0.05, dz: 0.004, dzen: -0.022, tono: 0.3 },
    { dy: -0.016, rz: 0.06, ry: -0.12, dz: -0.012, dzen: 0.024, tono: 0.55 },
    { dy: 0.01, rz: -0.03, ry: 0.06, dz: 0.01, dzen: -0.012, tono: 0.8 },
    { dy: -0.006, rz: 0.02, ry: 0.0, dz: 0, dzen: 0.018, tono: 0.6 },
  ],
  [
    { dy: -0.006, rz: 0.035, ry: -0.06, dz: -0.006, dzen: 0.016, tono: 0.2 },
    { dy: 0.014, rz: -0.05, ry: 0.1, dz: 0.012, dzen: -0.02, tono: 0.5 },
    { dy: -0.012, rz: 0.02, ry: -0.04, dz: 0.004, dzen: 0.02, tono: 0.85 },
    { dy: 0.008, rz: -0.02, ry: 0.03, dz: 0, dzen: -0.012, tono: 0.65 },
  ],
]
const xEnArco = (a, s) => {
  let x = s
  for (let k = 0; k < 8; k++) { const u = 2 * a * x, q = Math.sqrt(1 + u * u); x -= ((u * q + Math.asinh(u)) / (4 * a) - s) / q }
  return x
}
const colocaSup = (esp, irr) => {
  const out = []
  for (const lado of [-1, 1]) {
    let s = (esp * 0.06) / 2 + 0.002
    SUP.forEach((d, i) => {
      const sc = s + d.w / 2
      s += d.w + 0.004
      const x0 = xEnArco(A_SUP, sc), D = DESORDEN[lado < 0 ? 0 : 1][i], fi = Math.atan(2 * A_SUP * x0)
      out.push({ ...d, i, lado, x: lado * x0, y: d.base + D.dy * irr, z: Z_SUP - A_SUP * x0 * x0 + D.dz * irr, ry: lado * fi + D.ry * irr, rz: D.rz * irr, mitad: (d.w / 2) * Math.cos(fi), zen: d.zenit + D.dzen * irr, tono: D.tono })
    })
  }
  return out.sort((a, b) => a.x - b.x)
}
const colocaInf = () => {
  const out = []
  for (const lado of [-1, 1]) {
    let s = 0.002
    INF.forEach((d, i) => {
      const sc = s + d.w / 2
      s += d.w + 0.003
      const x0 = xEnArco(A_INF, sc), fi = Math.atan(2 * A_INF * x0)
      out.push({ ...d, i, lado, x: lado * x0, y: d.base, z: Z_INF - A_INF * x0 * x0, ry: lado * fi, rz: 0, mitad: (d.w / 2) * Math.cos(fi), zen: 0, tono: 0.4 })
    })
  }
  return out
}

function geoEncia(THREE, dientes, esp) {
  const NX = 140, XM = 0.64
  const papila = (a, b) => Math.min(a.zen, b.zen) - 0.085
  const margen = (x) => {
    for (let k = 0; k < dientes.length; k++) {
      const d = dientes[k]
      if (Math.abs(x - d.x) <= d.mitad) {
        const u = (x - d.x) / d.mitad, vecino = u < 0 ? dientes[k - 1] : dientes[k + 1]
        let P = vecino ? papila(d, vecino) : d.zen - 0.06
        if (vecino && vecino.lado !== d.lado) P += esp * 0.035
        return { y: P + (d.zen - P) * Math.sqrt(Math.max(0, 1 - u * u)), u, T: d.T }
      }
    }
    const sig = dientes.findIndex((d) => d.x > x)
    if (sig > 0) { const a = dientes[sig - 1], b = dientes[sig]; return { y: papila(a, b) + (a.lado !== b.lado ? esp * 0.035 : 0), u: 1, T: Math.min(a.T, b.T) } }
    const ult = sig === 0 ? dientes[0] : dientes[dientes.length - 1]
    return { y: ult.zen - 0.06, u: 1, T: ult.T }
  }
  const filas = [[0.03, -0.035], [0.004, -0.006], [0.0, 0.004], [0.008, 0.017], [0.025, 0.027], [0.05, 0.031]]
  const ALTO = 0.47, NF = filas.length + 8, pos = [], idx = []
  for (let i = 0; i <= NX; i++) {
    const x = -XM + (2 * XM * i) / NX, M = margen(x), fi = Math.atan(2 * A_SUP * x), nx = Math.sin(fi), nz = Math.cos(fi)
    const zA = Z_SUP - A_SUP * x * x, frente = M.T - 0.03 * M.u * M.u
    for (let j = 0; j < NF; j++) {
      let dy, dn
      if (j < filas.length) [dy, dn] = filas[j]
      else { const t = (j - filas.length + 1) / (NF - filas.length); dy = 0.05 + (ALTO - M.y - 0.05) * t; dn = 0.031 - 0.03 * t * t }
      const o = frente + dn
      pos.push(x + nx * o, M.y + dy, zA + nz * o)
    }
  }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NF - 1; j++) { const a0 = i * NF + j, b0 = (i + 1) * NF + j; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// ——— Los materiales: lo de adentro de la boca solo se ve por la abertura de los labios ———
const VERT = 'uniform mat4 uBocaInv;\nvarying vec3 vBoca;\nvarying vec3 vLocal;\n'
const FRAG = 'uniform mat4 uBocaInv;\nuniform vec3 uCam;\nuniform float uAncho, uC2, uAU, uAL, uOrilla, uBrilla, uBrX, uMancha, uCorona, uDesg;\nuniform vec2 uManchaC;\nvarying vec3 vBoca;\nvarying vec3 vLocal;\n'
const MASCARA = `
{
  vec3 rayo = vBoca - uCam;
  float dz = abs(rayo.z) < 1e-4 ? 1e-4 : rayo.z;
  vec2 pP = vBoca.xy;
  for (int k = 0; k < 2; k++) {
    float xq = clamp(pP.x / uAncho, -1.0, 1.0);
    float zL = 0.25 - 0.27 * xq * xq;
    pP = uCam.xy + rayo.xy * ((zL - uCam.z) / dz);
  }
  float xn = pP.x / uAncho;
  if (abs(xn) >= 0.97) discard;
  float sB = 1.0 - xn * xn;
  float mB = uC2 * xn * xn;
  if (pP.y > mB + uAU * pow(sB, 0.7) + uOrilla || pP.y < mB - uAL * pow(sB, 0.85) - uOrilla) discard;
}
`
const ESMALTE = `
{
  float hL = vLocal.y;
  float halo = (1.0 - smoothstep(0.0, 0.07, hL)) * (1.0 - 0.85 * uDesg);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.85, 0.93), halo * 0.6);
  float cuello = smoothstep(uCorona * 0.45, uCorona, hL);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.98, 0.9, 0.74), cuello * 0.45);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.63, 0.4), uDesg * (1.0 - smoothstep(0.0, 0.035, hL)) * 0.6);
  if (uMancha > 0.001) {
    vec2 dm = (vBoca.xy - uManchaC) / vec2(0.075, 0.065);
    float ang = atan(dm.y, dm.x);
    float dd = length(dm) * (1.0 + 0.16 * sin(ang * 3.0 + 1.3) + 0.09 * sin(ang * 7.0 + 0.4));
    float k = (1.0 - smoothstep(0.5, 1.0, dd)) * uMancha;
    float nucleo = (1.0 - smoothstep(0.0, 0.55, dd)) * uMancha;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.5, 0.2), k * 0.9);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.48, 0.3, 0.1), nucleo * 0.75);
  }
}
`
const DESTELLO = `
{
  float banda = exp(-pow((vBoca.x - uBrX) / 0.09, 2.0));
  float ancha = exp(-pow((vBoca.x - uBrX) / 0.28, 2.0));
  vec3 Vv = normalize(vViewPosition);
  vec3 Lb = normalize(vec3(uBrX * 0.8, 0.45, 1.0));
  float esp = pow(max(dot(normal, normalize(Lb + Vv)), 0.0), 70.0);
  totalEmissiveRadiance += vec3(1.0, 0.98, 0.95) * uBrilla * (banda * 0.2 + esp * ancha * 1.8);
}
`

function hazMaterial(m, U, clase) {
  const propio = { mancha: { value: 0 }, manchaC: { value: new U.THREE.Vector2() }, corona: { value: 0.27 }, desg: { value: 0 } }
  m.onBeforeCompile = (s) => {
    const dentro = clase !== 'labio'
    Object.assign(s.uniforms, { uBocaInv: U.bocaInv, uCam: U.cam, uAncho: U.ancho, uC2: U.c2, uAU: U.au, uAL: U.al, uOrilla: U.orilla, uBrilla: U.brilla, uBrX: U.brX, uMancha: propio.mancha, uManchaC: propio.manchaC, uCorona: propio.corona, uDesg: propio.desg })
    s.vertexShader = (VERT + s.vertexShader).replace('#include <project_vertex>', '#include <project_vertex>\n  vLocal = transformed;\n  vBoca = (uBocaInv * modelMatrix * vec4(transformed, 1.0)).xyz;')
    let fr = FRAG + s.fragmentShader
    if (dentro) fr = fr.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + MASCARA)
    if (clase === 'diente') {
      fr = fr.replace('#include <color_fragment>', '#include <color_fragment>\n' + ESMALTE)
      fr = fr.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + DESTELLO)
    }
    s.fragmentShader = fr
  }
  m.customProgramCacheKey = () => 'sonrisa-diseno-' + clase
  return { m, propio }
}

function lienzo(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c
}
function texturaLabio(THREE) {
  const c = lienzo(512, 16), g = c.getContext('2d')
  g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 16)
  for (let i = 0; i < 150; i++) {
    const x = (i / 150) * 512 + Math.sin(i * 12.9898) * 2, k = 0.5 + 0.5 * Math.abs(Math.sin(i * 78.233))
    g.fillStyle = `rgba(40,40,40,${0.35 * k})`; g.fillRect(x, 0, 1.2 + k, 16)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}
function texturaEstrella(THREE) {
  const c = lienzo(256, 256), g = c.getContext('2d')
  const halo = g.createRadialGradient(128, 128, 0, 128, 128, 60)
  halo.addColorStop(0, 'rgba(255,255,255,1)'); halo.addColorStop(0.25, 'rgba(255,255,250,0.55)'); halo.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = halo; g.fillRect(0, 0, 256, 256)
  for (const [dx, dy, largo] of [[1, 0, 124], [0, 1, 124], [0.707, 0.707, 46], [0.707, -0.707, 46]]) {
    const rayo = g.createLinearGradient(128 - dx * largo, 128 - dy * largo, 128 + dx * largo, 128 + dy * largo)
    rayo.addColorStop(0, 'rgba(255,255,255,0)'); rayo.addColorStop(0.5, 'rgba(255,255,255,1)'); rayo.addColorStop(1, 'rgba(255,255,255,0)')
    g.strokeStyle = rayo; g.lineWidth = largo > 100 ? 5 : 3
    g.beginPath(); g.moveTo(128 - dx * largo, 128 - dy * largo); g.lineTo(128 + dx * largo, 128 + dy * largo); g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function crear(THREE, opciones = {}) {
  const U = { THREE, bocaInv: { value: new THREE.Matrix4() }, cam: { value: new THREE.Vector3(0, 0, 10) }, ancho: { value: 0.66 }, c2: { value: 0 }, au: { value: 0 }, al: { value: 0 }, orilla: { value: 0 }, brilla: { value: 0 }, brX: { value: 0 } }
  const tex = { labio: texturaLabio(THREE), estrella: texturaEstrella(THREE) }
  const labio = hazMaterial(new THREE.MeshPhysicalMaterial({ color: opciones.colorLabios || '#ffffff', vertexColors: true, roughness: 0.4, clearcoat: 0.45, clearcoatRoughness: 0.32, sheen: 0.6, sheenColor: new THREE.Color('#ffc4c8'), sheenRoughness: 0.5, bumpMap: tex.labio, bumpScale: 0.5 }), U, 'labio')
  const esmalte = () => hazMaterial(new THREE.MeshPhysicalMaterial({ color: '#f1ece3', roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.15, ior: 1.6, sheen: 0.25, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.4 }), U, 'diente')
  const mats = {
    labio,
    sup: Array.from({ length: 8 }, esmalte),
    inf: esmalte(),
    encia: hazMaterial(new THREE.MeshPhysicalMaterial({ color: '#ec8a93', roughness: 0.48, clearcoat: 0.35, clearcoatRoughness: 0.3, sheen: 0.4, sheenColor: new THREE.Color('#ffd0d4') }), U, 'encia'),
    boca: hazMaterial(new THREE.MeshStandardMaterial({ color: '#3a1015', roughness: 0.85, side: THREE.BackSide }), U, 'boca'),
    lengua: hazMaterial(new THREE.MeshPhysicalMaterial({ color: '#b8505b', roughness: 0.55, clearcoat: 0.3 }), U, 'boca'),
    estrella: new THREE.MeshBasicMaterial({ map: tex.estrella, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 }),
  }
  const grupo = new THREE.Group()
  grupo.name = 'sonrisa-diseno'
  // su caja: la de la boca abierta, para medirla igual abierta o cerrada (no se pinta)
  const W = anchoBoca(1)
  const caja = new THREE.Mesh(new THREE.BoxGeometry(2 * W, 1.11, 0.78), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }))
  caja.position.set(0, (0.6 - 0.51) / 2 + Y0, 0.03)
  caja.userData.sinColor = true
  grupo.add(caja)
  const boca = new THREE.Group()
  boca.position.set(0, Y0, 0)
  grupo.add(boca)
  const sup = new THREE.Mesh(undefined, labio.m), inf = new THREE.Mesh(undefined, labio.m)
  for (const x of [sup, inf]) { x.castShadow = true; x.receiveShadow = true; boca.add(x) }
  const adentro = new THREE.Group()
  boca.add(adentro)
  const puestosInf = colocaInf()
  const dientesInf = puestosInf.map((d) => {
    const m = new THREE.Mesh(geoDiente(THREE, { tipo: d.tipo, w: d.w, corona: d.corona, alto: d.base - PISO, T: d.T, lado: -d.lado, desg: 0, roto: 0, semilla: d.i }), mats.inf.m)
    m.position.set(d.x, d.y, d.z); m.rotation.set(0, d.ry, Math.PI); m.receiveShadow = true
    adentro.add(m)
    return m
  })
  const dientesSup = Array.from({ length: 8 }, (_, k) => { const m = new THREE.Mesh(undefined, mats.sup[k].m); m.receiveShadow = true; adentro.add(m); return m })
  const encia = new THREE.Mesh(undefined, mats.encia.m)
  encia.receiveShadow = true
  adentro.add(encia)
  const lengua = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), mats.lengua.m)
  lengua.position.set(0, -0.27, -0.16); lengua.scale.set(0.4, 0.1, 0.22)
  const fondoBoca = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mats.boca.m)
  fondoBoca.position.set(0, 0.03, -0.1); fondoBoca.scale.set(0.56, 0.42, 0.32)
  const estrella = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mats.estrella)
  adentro.add(lengua, fondoBoca, estrella)
  // lo de adentro sabe, al pintarse, dónde está la cámara respecto a la boca (para su máscara)
  const alPintar = (_r, _s, camara) => {
    U.bocaInv.value.copy(boca.matrixWorld).invert()
    U.cam.value.setFromMatrixPosition(camara.matrixWorld).applyMatrix4(U.bocaInv.value)
  }
  grupo.userData.sonrisa = { U, mats, boca, sup, inf, adentro, dientesSup, dientesInf, encia, estrella, alPintar, clave: {}, puestosInf }
  grupo.traverse((o) => { if (o.isMesh) o.onBeforeRender = alPintar })
  animar(grupo, 0, opciones)
  return grupo
}

const ANTES = [0xd9 / 255, 0xc7 / 255, 0xa0 / 255], AMARILLO = [0xc9 / 255, 0xb1 / 255, 0x83 / 255], DESPUES = [0xec / 255, 0xe5 / 255, 0xd6 / 255]

export function animar(grupo, t, estado = {}) {
  const S = grupo.userData.sonrisa
  if (!S) return
  const { U, mats } = S
  const THREE = U.THREE
  const a = redondo(c01(estado.abre ?? 1)), arregla = c01(estado.diseno ?? 0), irr = redondo(1 - arregla)
  const desg = redondo(c01(estado.desgaste ?? 0) * irr), rot = redondo(c01(estado.roto ?? 0) * irr), esp = redondo(c01(estado.espacio ?? 0) * irr)
  const man = c01(estado.mancha ?? 0) * irr
  // la geometría solo se rehace cuando cambia lo que la forma
  const C = S.clave
  if (C.a !== a) {
    S.sup.geometry?.dispose(); S.inf.geometry?.dispose()
    S.sup.geometry = geoLabio(THREE, true, a); S.inf.geometry = geoLabio(THREE, false, a)
    C.a = a
  }
  if (C.esp !== esp || C.irr !== irr || C.desg !== desg || C.rot !== rot) {
    S.puestosSup = colocaSup(esp, irr)
    S.puestosSup.forEach((d, k) => {
      const m = S.dientesSup[k]
      m.geometry?.dispose()
      m.geometry = geoDiente(THREE, { tipo: d.tipo, w: d.w, corona: d.corona, alto: TECHO - d.base, T: d.T, lado: d.lado, desg: d.tipo === 'premolar' ? 0 : desg, roto: d.tipo === 'lateral' && d.lado > 0 ? rot : 0, semilla: d.i + (d.lado > 0 ? 10 : 0) })
      m.position.set(d.x, d.y, d.z); m.rotation.set(0, d.ry, d.rz)
    })
    if (C.esp !== esp || C.irr !== irr) { S.encia.geometry?.dispose(); S.encia.geometry = geoEncia(THREE, S.puestosSup, esp) }
    Object.assign(C, { esp, irr, desg, rot })
  }
  S.adentro.visible = a > 0.01
  U.ancho.value = anchoBoca(a); U.c2.value = comisura(a); U.au.value = a * 0.34; U.al.value = a * 0.17; U.orilla.value = 0.004 + 0.022 * a
  const p = c01((t % 2) / 1.1), q = p * p * (3 - 2 * p), brX = -0.85 + 1.7 * q
  const fuerza = c01(estado.brilla ?? 0) * Math.sin(Math.PI * p) * sstep(0.2, 0.7, a)
  U.brilla.value = fuerza; U.brX.value = brX
  const blanco = new THREE.Color().setRGB(...ANTES).lerp(new THREE.Color().setRGB(...DESPUES), arregla)
  const amarillo = new THREE.Color().setRGB(...AMARILLO)
  S.puestosSup.forEach((d, k) => {
    const m = mats.sup[k]
    m.m.color.copy(blanco).lerp(amarillo, d.tono * 0.45 * irr + (d.tipo === 'canino' ? 0.12 : 0))
    m.m.roughness = 0.4 - 0.2 * arregla; m.m.clearcoat = 0.45 + 0.45 * arregla; m.m.clearcoatRoughness = 0.3 - 0.2 * arregla
    m.propio.corona.value = d.corona
    m.propio.desg.value = d.tipo === 'premolar' ? 0 : desg * (d.tipo === 'canino' ? 0.45 : 1)
    const manchado = d.tipo === 'central' && d.lado < 0
    m.propio.mancha.value = manchado ? man : 0
    if (manchado) m.propio.manchaC.value.set(d.x + 0.018, d.y + 0.125)
  })
  mats.inf.m.color.copy(blanco).lerp(amarillo, 0.25 * irr)
  mats.inf.m.roughness = 0.4 - 0.2 * arregla; mats.inf.m.clearcoat = 0.45 + 0.45 * arregla
  mats.inf.propio.corona.value = 0.2
  // la estrella aparece cuando el destello pasa por el central de la derecha
  const central = S.puestosSup.find((d) => d.tipo === 'central' && d.lado > 0)
  const chispa = fuerza * Math.exp(-(((brX - central.x) / 0.16) ** 2))
  mats.estrella.opacity = chispa
  S.estrella.visible = chispa > 0.01
  S.estrella.position.set(central.x + 0.03, central.y + 0.17, 0.26)
  S.estrella.rotation.set(0, 0, q * 1.2)
  S.estrella.scale.setScalar(0.16 + 0.12 * chispa)
  // las piezas nuevas también avisan a la máscara dónde está la cámara
  grupo.traverse((o) => { if (o.isMesh && o.onBeforeRender !== S.alPintar) o.onBeforeRender = S.alPintar })
}
