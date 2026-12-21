// Una marioneta 2.5D (un personaje de recortes con articulaciones) con el formato de la biblioteca de modelos: `crear` y
// `animar`. Obsicut la arma con `python kit/kit.py marioneta` desde una imagen de cuerpo entero en pose A y copia este
// archivo como modelo.js; las piezas, sus articulaciones y sus caras están en marioneta.json, al lado. Todo sale del
// segundo t: nada se acumula, se puede dibujar cualquier cuadro suelto.
const base = new URL('./', import.meta.url).href
const M = await fetch(base + 'marioneta.json').then((r) => r.json())
const cargar = (a) => new Promise((ok, mal) => {
  const i = new Image()
  i.onload = () => ok(i)
  i.onerror = () => mal(new Error(`marioneta: no carga ${a}`))
  i.src = base + a
})
const IMG = {}
await Promise.all([...new Set([...[...M.piezas, ...(M.perfil?.piezas ?? [])].flatMap((p) => [p.archivo, ...(p.reemplazos ?? []).map((r) => r.archivo)]), ...Object.values(M.caras ?? {}), ...Object.values(M.perfil?.caras ?? {}), ...Object.values(M.hablando ?? {}), ...Object.values(M.perfil?.hablando ?? {})])].map(async (a) => { IMG[a] = await cargar(a) }))

const RAD = Math.PI / 180
const suave = (x) => x * x * (3 - 2 * x)
/**
 * Las animaciones: { d: lo que dura, avance: lo que camina en una vuelta (en altos), repite, k: [[segundo, pose], …] }.
 * Una pose, en grados: `brazo_d`/`brazo_i` cuánto se abre cada brazo (0 colgando, 90 horizontal, 170 arriba), `codo_*`
 * cuánto se dobla hacia el cuerpo (negativo, hacia fuera), `muslo_*` cuánto se abre cada pierna, `rodilla_*` cuánto se
 * dobla hacia fuera, `sube_*` cuánto se levanta un pie (en altos), `torso` y `cabeza` cuánto se ladean, `baja` cuánto
 * agacha la cabeza (0 a 1), `x` e `y` cuánto se corre el cuerpo (en altos), `estira` (1,1 se estira, 0,9 se aplasta) y
 * `tiembla`. Lo que una clave no dice vale 0 (y `estira`, 1). «_d» es su derecha (a la izquierda en pantalla).
 * Con pies sueltos (`pie_*`), el pie se queda plano en el suelo y cuelga cuando la rodilla sube; `tobillo_*` lo gira de
 * más. Las piezas con dibujos de reemplazo (`reemplazos` en marioneta.json) cambian solas de dibujo según la pose (la mano
 * con la palma de frente cuando el brazo sube; la pierna en escorzo con `frente_* ≥ 0,5`, la rodilla hacia la cámara);
 * `v_<pieza>` lo fuerza: 0 el dibujo de siempre, 1 el primer reemplazo, 2 el segundo…
 */
export const ANIMACIONES = {
  quieto: { d: 3.2, k: [[0, { brazo_d: 5, brazo_i: 5 }], [1.6, { brazo_d: 7, brazo_i: 6, cabeza: 1.5, y: 0.003 }], [3.2, { brazo_d: 5, brazo_i: 5 }]] },
  // un paso: el muslo se abre y sube, la rodilla se dobla (la pantorrilla vuelve hacia adentro) y la otra pierna apoya recta
  caminar: {
    d: 0.9, avance: 0.42, k: [
      [0, { muslo_d: 20, rodilla_d: -24, sube_d: 0.03, brazo_d: 14, brazo_i: 3, codo_d: 18, torso: 2, cabeza: -1, y: 0.006 }],
      [0.225, { muslo_d: 2, rodilla_d: -4, y: -0.006, brazo_d: 7, brazo_i: 7, estira: 0.985 }],
      [0.45, { muslo_i: 20, rodilla_i: -24, sube_i: 0.03, brazo_i: 14, brazo_d: 3, codo_i: 18, torso: -2, cabeza: 1, y: 0.006 }],
      [0.675, { muslo_i: 2, rodilla_i: -4, y: -0.006, brazo_d: 7, brazo_i: 7, estira: 0.985 }],
      [0.9, { muslo_d: 20, rodilla_d: -24, sube_d: 0.03, brazo_d: 14, brazo_i: 3, codo_d: 18, torso: 2, cabeza: -1, y: 0.006 }]]
  },
  correr: {
    d: 0.5, avance: 0.95, k: [
      [0, { muslo_d: 30, rodilla_d: -40, sube_d: 0.04, brazo_d: 28, brazo_i: 8, codo_d: 85, codo_i: 40, torso: 4, y: 0.012 }],
      [0.125, { y: 0.04, estira: 1.03, muslo_d: 4, rodilla_d: -10, brazo_d: 15, brazo_i: 15, codo_d: 60, codo_i: 60 }],
      [0.25, { muslo_i: 30, rodilla_i: -40, sube_i: 0.04, brazo_i: 28, brazo_d: 8, codo_i: 85, codo_d: 40, torso: -4, y: 0.012 }],
      [0.375, { y: 0.04, estira: 1.03, muslo_i: 4, rodilla_i: -10, brazo_d: 15, brazo_i: 15, codo_d: 60, codo_i: 60 }],
      [0.5, { muslo_d: 30, rodilla_d: -40, sube_d: 0.04, brazo_d: 28, brazo_i: 8, codo_d: 85, codo_i: 40, torso: 4, y: 0.012 }]]
  },
  saludar: {
    d: 1.2, k: [[0, { brazo_d: 150, codo_d: -22, cabeza: 4, brazo_i: 6 }], [0.3, { brazo_d: 148, codo_d: 22, cabeza: 4, brazo_i: 6 }],
      [0.6, { brazo_d: 150, codo_d: -22, cabeza: 4, brazo_i: 6 }], [0.9, { brazo_d: 148, codo_d: 22, cabeza: 4, brazo_i: 6 }], [1.2, { brazo_d: 150, codo_d: -22, cabeza: 4, brazo_i: 6 }]]
  },
  hablar: {
    d: 2.4, k: [[0, { brazo_d: 16, codo_d: 60, brazo_i: 12, codo_i: 40, cabeza: 2 }], [0.6, { brazo_d: 24, codo_d: 88, brazo_i: 10, codo_i: 55, cabeza: -2, baja: 0.3 }],
      [1.2, { brazo_d: 12, codo_d: 50, brazo_i: 22, codo_i: 82, cabeza: 3 }], [1.8, { brazo_d: 20, codo_d: 75, brazo_i: 14, codo_i: 45, cabeza: -1, baja: 0.25 }],
      [2.4, { brazo_d: 16, codo_d: 60, brazo_i: 12, codo_i: 40, cabeza: 2 }]]
  },
  senalar: { d: 1, repite: false, k: [[0, { brazo_d: 6, brazo_i: 6 }], [0.35, { brazo_d: 88, torso: -3, cabeza: -4, brazo_i: 6 }], [1, { brazo_d: 86, torso: -3, cabeza: -4, brazo_i: 6 }]] },
  celebrar: {
    d: 0.8, k: [[0, { brazo_d: 155, brazo_i: 155, codo_d: -12, codo_i: -12, estira: 0.95 }], [0.2, { brazo_d: 160, brazo_i: 160, y: 0.08, estira: 1.06, muslo_d: 6, muslo_i: 6 }],
      [0.4, { brazo_d: 150, brazo_i: 150, codo_d: -12, codo_i: -12, estira: 0.95 }], [0.6, { brazo_d: 160, brazo_i: 160, y: 0.08, estira: 1.06, muslo_d: 6, muslo_i: 6 }],
      [0.8, { brazo_d: 155, brazo_i: 155, codo_d: -12, codo_i: -12, estira: 0.95 }]]
  },
  saltar: {
    d: 1.1, repite: false, k: [[0, {}], [0.2, { y: -0.03, estira: 0.9, rodilla_d: 14, rodilla_i: 14, brazo_d: 20, brazo_i: 20 }],
      [0.65, { y: 0.28, estira: 1.08, brazo_d: 130, brazo_i: 130, muslo_d: 6, muslo_i: 6 }], [0.9, { y: 0, estira: 0.92, rodilla_d: 12, rodilla_i: 12, brazo_d: 50, brazo_i: 50 }], [1.1, {}]]
  },
  asentir: { d: 1, k: [[0, {}], [0.25, { baja: 1 }], [0.5, {}], [0.75, { baja: 1 }], [1, {}]] },
  negar: { d: 1, k: [[0, {}], [0.2, { cabeza: 8, x: 0.004 }], [0.45, { cabeza: -8, x: -0.004 }], [0.7, { cabeza: 6, x: 0.003 }], [1, {}]] },
  enojarse: {
    d: 1.4, k: [[0, { brazo_d: 26, brazo_i: 26, codo_d: 25, codo_i: 25, estira: 1.03, tiembla: 0.005, cabeza: -2 }],
      [0.7, { brazo_d: 30, brazo_i: 30, codo_d: 35, codo_i: 35, estira: 1.04, tiembla: 0.006, cabeza: 2, baja: 0.3 }],
      [1.4, { brazo_d: 26, brazo_i: 26, codo_d: 25, codo_i: 25, estira: 1.03, tiembla: 0.005, cabeza: -2 }]]
  },
  llorar: {
    d: 2, k: [[0, { brazo_d: 18, brazo_i: 18, codo_d: 150, codo_i: 150, baja: 0.6 }], [0.25, { brazo_d: 18, brazo_i: 18, codo_d: 150, codo_i: 150, baja: 0.7, y: 0.01 }],
      [0.5, { brazo_d: 18, brazo_i: 18, codo_d: 150, codo_i: 150, baja: 0.6 }], [0.75, { brazo_d: 18, brazo_i: 18, codo_d: 150, codo_i: 150, baja: 0.7, y: 0.01 }],
      [2, { brazo_d: 18, brazo_i: 18, codo_d: 150, codo_i: 150, baja: 0.6 }]]
  },
  asustarse: {
    d: 1, repite: false, k: [[0, {}], [0.12, { y: 0.06, estira: 1.1, brazo_d: 60, brazo_i: 60, codo_d: 110, codo_i: 110 }],
      [0.4, { estira: 0.96, brazo_d: 50, brazo_i: 50, codo_d: 120, codo_i: 120, tiembla: 0.004 }], [1, { brazo_d: 45, brazo_i: 45, codo_d: 120, codo_i: 120, tiembla: 0.004 }]]
  },
  sorprenderse: { d: 0.8, repite: false, k: [[0, {}], [0.15, { estira: 1.08, y: 0.03, brazo_d: 35, brazo_i: 35, codo_d: 60, codo_i: 60 }], [0.8, { brazo_d: 30, brazo_i: 30, codo_d: 50, codo_i: 50 }]] },
  pensar: {
    d: 2.4, k: [[0, { brazo_d: 20, codo_d: 140, brazo_i: 18, codo_i: 95, cabeza: 6 }], [1.2, { brazo_d: 22, codo_d: 145, brazo_i: 18, codo_i: 95, cabeza: 9, baja: 0.1 }],
      [2.4, { brazo_d: 20, codo_d: 140, brazo_i: 18, codo_i: 95, cabeza: 6 }]]
  },
  bailar: {
    d: 1, k: [[0, { brazo_d: 130, brazo_i: 20, codo_i: 70, torso: 6, x: 0.02, cabeza: 6, muslo_i: 6 }], [0.25, { y: 0.02, estira: 0.96, brazo_d: 70, brazo_i: 70 }],
      [0.5, { brazo_i: 130, brazo_d: 20, codo_d: 70, torso: -6, x: -0.02, cabeza: -6, muslo_d: 6 }], [0.75, { y: 0.02, estira: 0.96, brazo_d: 70, brazo_i: 70 }],
      [1, { brazo_d: 130, brazo_i: 20, codo_i: 70, torso: 6, x: 0.02, cabeza: 6, muslo_i: 6 }]]
  },
  dormir: { d: 3, k: [[0, { cabeza: 14, baja: 0.8, brazo_d: 3, brazo_i: 3 }], [1.5, { cabeza: 15, baja: 0.9, y: 0.006, brazo_d: 4, brazo_i: 4 }], [3, { cabeza: 14, baja: 0.8, brazo_d: 3, brazo_i: 3 }]] }
}
/**
 * De perfil (si tiene `perfil` en marioneta.json, mirando a la derecha): se ve así sola cuando camina hacia un costado.
 * Los mismos nombres, pero hacia adelante y atrás: `brazo_*` y `muslo_*` cuánto van hacia adelante (negativo, atrás),
 * `codo_*` y `rodilla_*` cuánto se doblan (el codo hacia adelante, la rodilla hacia atrás), `tobillo_*` la punta del pie
 * hacia arriba. «_d» es el lado de la cámara; «_i», el de atrás. Las que no están aquí se toman de las de frente.
 */
export const PERFIL = {
  quieto: { d: 3.2, k: [[0, { brazo_d: 2, brazo_i: -2, codo_d: 6, codo_i: 6 }], [1.6, { brazo_d: 3, brazo_i: -1, codo_d: 8, codo_i: 7, y: 0.003 }], [3.2, { brazo_d: 2, brazo_i: -2, codo_d: 6, codo_i: 6 }]] },
  // talón adelante, la de atrás empuja con la punta; al pasar, la que avanza dobla la rodilla y el cuerpo sube un poco
  caminar: {
    d: 0.9, avance: 0.42, k: [
      [0, { muslo_d: 24, rodilla_d: 4, tobillo_d: 6, muslo_i: -20, rodilla_i: 14, tobillo_i: -20, brazo_d: -20, codo_d: 12, brazo_i: 18, codo_i: 24, y: -0.03 }],
      [0.225, { muslo_d: 2, rodilla_d: 6, muslo_i: 16, rodilla_i: 58, tobillo_i: 4, brazo_d: -2, codo_d: 10, brazo_i: 2, codo_i: 14, y: 0.004 }],
      [0.45, { muslo_i: 24, rodilla_i: 4, tobillo_i: 6, muslo_d: -20, rodilla_d: 14, tobillo_d: -20, brazo_i: -20, codo_i: 12, brazo_d: 18, codo_d: 24, y: -0.03 }],
      [0.675, { muslo_i: 2, rodilla_i: 6, muslo_d: 16, rodilla_d: 58, tobillo_d: 4, brazo_i: -2, codo_i: 10, brazo_d: 2, codo_d: 14, y: 0.004 }],
      [0.9, { muslo_d: 24, rodilla_d: 4, tobillo_d: 6, muslo_i: -20, rodilla_i: 14, tobillo_i: -20, brazo_d: -20, codo_d: 12, brazo_i: 18, codo_i: 24, y: -0.03 }]]
  },
  correr: {
    d: 0.5, avance: 0.95, k: [
      [0, { muslo_d: 38, rodilla_d: 20, muslo_i: -26, rodilla_i: 40, tobillo_i: -25, brazo_d: -38, codo_d: 85, brazo_i: 34, codo_i: 95, torso: -6, y: -0.01 }],
      [0.125, { muslo_d: 10, rodilla_d: 30, muslo_i: 20, rodilla_i: 100, brazo_d: -5, codo_d: 85, brazo_i: 5, codo_i: 85, torso: -6, y: 0.05, estira: 1.02 }],
      [0.25, { muslo_i: 38, rodilla_i: 20, muslo_d: -26, rodilla_d: 40, tobillo_d: -25, brazo_i: -38, codo_i: 85, brazo_d: 34, codo_d: 95, torso: -6, y: -0.01 }],
      [0.375, { muslo_i: 10, rodilla_i: 30, muslo_d: 20, rodilla_d: 100, brazo_i: -5, codo_i: 85, brazo_d: 5, codo_d: 85, torso: -6, y: 0.05, estira: 1.02 }],
      [0.5, { muslo_d: 38, rodilla_d: 20, muslo_i: -26, rodilla_i: 40, tobillo_i: -25, brazo_d: -38, codo_d: 85, brazo_i: 34, codo_i: 95, torso: -6, y: -0.01 }]]
  }
}
// las que se copiaron de un video (kit.py copiar-movimiento) viven en marioneta.json, con su nombre
for (const [n, a] of Object.entries(M.animaciones ?? {})) if (a?.k?.length >= 2) ANIMACIONES[n] = { ...a, curva: a.curva !== false }

/** La pose de una animación en el segundo t (pasa suave de una clave a la otra). */
function poseDe(a, t) {
  const k = a.k
  if (t <= k[0][0]) return k[0][1]
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) {
      const [t0, p0] = k[i - 1], [t1, p1] = k[i], x = (t - t0) / Math.max(1e-6, t1 - t0), p = {}
      const v = (q, n) => q?.[n] ?? (n === 'estira' ? 1 : 0)
      // las copiadas de un video (muchas claves seguidas) van por una curva que pasa por todas, sin frenar en cada una
      const pa = a.curva ? k[Math.max(0, i - 2)][1] : null, pd = a.curva ? k[Math.min(k.length - 1, i + 1)][1] : null, u = a.curva ? x : suave(x)
      for (const n of new Set([...Object.keys(p0), ...Object.keys(p1)])) {
        const v0 = v(p0, n), v1 = v(p1, n)
        if (!a.curva) { p[n] = v0 + (v1 - v0) * u; continue }
        const m0 = (v1 - v(pa, n)) / 2, m1 = (v(pd, n) - v0) / 2, u2 = u * u, u3 = u2 * u
        p[n] = (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * m1
      }
      return p
    }
  }
  return k.at(-1)[1]
}

/**
 * `opciones.accion`: la que repite si nadie le dice otra cosa. La marioneta: un grupo con los pies en el suelo, centrado,
 * de alto 1, plano y mirando a +z (de frente a la cámara). En `userData.acciones` quedan sus animaciones y en
 * `userData.marioneta` sus caras: `cara(nombre)` y `caras`; y `vista('perfil' | 'frente' | null, mira)` para fijar
 * cómo se ve (mira: 1 a la derecha, -1 a la izquierda); con null vuelve a elegir sola según hacia dónde camina.
 */
export function crear(THREE, opciones = {}) {
  const grupo = new THREE.Group()
  const textura = (a) => {
    const t = new THREE.Texture(IMG[a])
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  const material = (a) => new THREE.MeshBasicMaterial({ map: textura(a), transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, toneMapped: false })
  /** Una manera de verse (de frente, de perfil): sus piezas colgando de una raíz en la cadera, de alto 1. */
  const vista = (V) => {
    const k = 1 / V.alto_px, X = (x) => (x - V.centro_x) * k, Y = (y) => (V.suelo - y) * k
    const caja = new THREE.Group(), raiz = new THREE.Group()
    caja.add(raiz)
    const por = Object.fromEntries(V.piezas.map((p) => [p.nombre, p]))
    const pivote = (n) => (por[n] ? por[n].pivote : [V.centro_x, V.suelo])
    // las piernas cuelgan de la raíz (la cadera), no del torso: si el torso se ladea, las piernas no
    const padreDe = (p) => (p.nombre.startsWith('muslo') ? null : p.padre)
    const juntas = {}, mallas = {}, reemplazos = {}
    const hacer = (p) => {
      if (juntas[p.nombre]) return juntas[p.nombre]
      const papa = padreDe(p), arriba = papa ? hacer(por[papa]) : raiz, pp = papa ? pivote(papa) : [V.centro_x, por.torso?.pivote[1] ?? V.suelo]
      const j = new THREE.Group()
      j.name = p.nombre
      j.position.set(X(p.pivote[0]) - X(pp[0]), Y(p.pivote[1]) - Y(pp[1]), 0)
      j.userData.reposo = j.position.clone()
      const [x, y, w, h] = p.caja
      const malla = new THREE.Mesh(new THREE.PlaneGeometry(w * k, h * k), material(p.archivo))
      malla.position.set(X(x + w / 2) - X(p.pivote[0]), Y(y + h / 2) - Y(p.pivote[1]), p.orden * 0.004 + (p.nombre.endsWith('_i') ? 0.0015 : 0))
      // su izquierda, apenas delante de la derecha: cuando las manos o las piernas se cruzan, cada una tiene su capa y no se mezclan
      malla.renderOrder = p.orden + (p.nombre.endsWith('_i') ? 0.5 : 0)
      malla.castShadow = false
      j.add(malla)
      // sus otros dibujos: cada uno gira sobre la misma articulación y apunta adonde apuntaría el de siempre
      reemplazos[p.nombre] = (p.reemplazos ?? []).map((r) => {
        const g = new THREE.Group(), e = (r.escala ?? 1) * k, [rx, ry, rw, rh] = r.caja
        g.rotation.z = ((p.reposo ?? 0) - (r.reposo ?? 0)) * RAD
        const m = new THREE.Mesh(new THREE.PlaneGeometry(rw * e, rh * e), material(r.archivo))
        const capa = r.orden != null ? r.orden * 0.004 + (p.nombre.endsWith('_i') ? 0.0015 : 0) : malla.position.z
        // `ancho`: el dibujo, más ancho o más flaco a lo ancho de la pieza
        m.scale.x = r.ancho ?? 1
        m.position.set((rx + rw / 2 - r.pivote[0]) * e * (r.ancho ?? 1), -(ry + rh / 2 - r.pivote[1]) * e, capa)
        m.renderOrder = r.orden != null ? r.orden + (p.nombre.endsWith('_i') ? 0.5 : 0) : malla.renderOrder
        g.add(m)
        g.visible = false
        j.add(g)
        return { ...r, g }
      })
      arriba.add(j)
      juntas[p.nombre] = j
      mallas[p.nombre] = malla
      return j
    }
    raiz.position.set(0, Y(por.torso?.pivote[1] ?? V.suelo), 0)
    raiz.userData.reposo = raiz.position.clone()
    V.piezas.forEach(hacer)
    grupo.add(caja)
    return { caja, raiz, juntas, mallas, reemplazos, por, ancho: V.ancho_px * k }
  }
  const frente = vista(M), perfil = M.perfil?.piezas?.length ? vista(M.perfil) : null
  if (perfil) { perfil.perfil = true; perfil.caja.visible = false }
  // las caras: la cabeza cambia de imagen
  // `hablando`: cada gesto con la boca abierta (habla sin quitarse el gesto), como «Feliz|habla»
  const conHabla = (c, h) => ({ ...c, ...Object.fromEntries(Object.entries(h ?? {}).map(([n, a]) => [`${n}|habla`, a])) })
  const caras = Object.keys(M.caras ?? {}), todas = conHabla(M.caras, M.hablando), texCaras = Object.fromEntries(Object.keys(todas).map((n) => [n, textura(todas[n])]))
  // de perfil, la cabeza va en la pieza `cabeza` si la hay, si no en el torso; sus caras están en perfil.caras
  const pc = conHabla(M.perfil?.caras ?? {}, M.perfil?.hablando), texPerfil = Object.fromEntries(Object.keys(pc).map((n) => [n, textura(pc[n])]))
  const cabezas = [[frente.mallas.cabeza, texCaras], [perfil && (perfil.mallas.cabeza ?? perfil.mallas.torso), texPerfil]]
    .filter(([c]) => c).map(([c, tex]) => [c, tex, c.material.map])
  // cara(n, true): el gesto n hablando (con la boca abierta), si lo tiene
  const cara = (n, habla) => {
    for (const [c, tex, normal] of cabezas) {
      const t = (n != null && ((habla && tex[`${n}|habla`]) || tex[n])) || normal
      if (c.material.map !== t) { c.material.map = t; c.material.needsUpdate = true }
    }
  }
  const D = { frente, perfil, accion: opciones.accion, fija: null }
  const fijar = (v, mira = 1) => { D.fija = v == null ? null : { perfil: v === 'perfil' && !!perfil, mira: mira < 0 ? -1 : 1 } }
  grupo.userData.marioneta = { caras, cara, hablaCon: Object.keys(M.hablando ?? {}), juntas: frente.juntas, vista: fijar, tienePerfil: !!perfil }
  grupo.userData.personaje = D
  grupo.userData.acciones = Object.fromEntries(Object.entries(ANIMACIONES).map(([n, a]) => [n, { duracion: a.d, avance: a.avance ?? 0, repite: a.repite !== false }]))
  grupo.userData.tam = new THREE.Vector3(frente.ancho, 1, 0.05)
  animar(grupo, 0, {})
  return grupo
}

/** La mezcla de las capas pedidas: [{ accion, t, peso }] → una pose. */
function mezclar(capas, tabla = ANIMACIONES) {
  const p = {}
  let total = 0
  for (const c of capas) {
    const a = tabla[c.accion] ?? ANIMACIONES[c.accion]
    if (!a || !(c.peso > 0)) continue
    total += c.peso
    const q = poseDe(a, Math.max(0, Math.min(a.d, c.t)))
    for (const [n, v] of Object.entries(q)) p[n] = (p[n] ?? 0) + (n === 'estira' ? v - 1 : v) * c.peso
  }
  if (total > 0) for (const n in p) p[n] /= total
  p.estira = 1 + (p.estira ?? 0)
  return p
}

function poner(V, p, t) {
  const J = V.juntas, por = V.por, de = !!V.perfil
  const g = (n) => p[n] ?? 0
  const r = V.raiz
  // respira siempre
  const resp = Math.sin(t * 2.2)
  r.position.copy(r.userData.reposo)
  r.position.x += (de ? 0 : g('x')) + g('tiembla') * Math.sin(t * 61)
  r.position.y += g('y')
  r.scale.set(1 / Math.sqrt(p.estira), p.estira, 1)
  for (const s of ['d', 'i']) {
    // de frente, cada lado se abre hacia su costado; de perfil, los dos van hacia adelante (a la derecha)
    const signo = de ? 1 : s === 'd' ? -1 : 1
    const brazo = J[`brazo_${s}`], ante = J[`antebrazo_${s}`], muslo = J[`muslo_${s}`], pierna = J[`pierna_${s}`]
    const rb = por[`brazo_${s}`]?.reposo ?? 0, ra = por[`antebrazo_${s}`]?.reposo ?? rb
    const rm = por[`muslo_${s}`]?.reposo ?? 0, rp = por[`pierna_${s}`]?.reposo ?? rm
    if (brazo) brazo.rotation.z = (signo * (g(`brazo_${s}`) + 1.2 * resp) - rb) * RAD
    if (ante) ante.rotation.z = ((de ? 1 : -signo) * g(`codo_${s}`) - (ra - rb)) * RAD
    if (muslo) {
      muslo.rotation.z = (signo * g(`muslo_${s}`) - rm) * RAD
      muslo.position.copy(muslo.userData.reposo)
      muslo.position.y += g(`sube_${s}`)
    }
    if (pierna) pierna.rotation.z = M.rodillas === false ? 0 : ((de ? -1 : signo) * g(`rodilla_${s}`) - (rp - rm)) * RAD
    // el pie se apoya plano (lo que giran muslo y pierna, al revés) y cuelga a medida que la rodilla se dobla o sube
    const pie = J[`pie_${s}`]
    if (pie && muslo && pierna) {
      const lim = (x) => Math.max(0, Math.min(1, x))
      const apoyo = lim(1 - Math.abs(g(`rodilla_${s}`)) / 50) * lim(1 - g(`frente_${s}`)) * lim(1 - g(`sube_${s}`) / 0.06)
      pie.rotation.z = -apoyo * (muslo.rotation.z + pierna.rotation.z) + signo * g(`tobillo_${s}`) * RAD
    }
  }
  if (J.torso) {
    J.torso.rotation.z = g('torso') * RAD
    J.torso.scale.y = 1 + 0.006 * resp
  }
  if (J.cabeza) {
    J.cabeza.rotation.z = g('cabeza') * RAD
    J.cabeza.position.copy(J.cabeza.userData.reposo)
    J.cabeza.position.y -= 0.012 * g('baja')
    J.cabeza.scale.y = 1 - 0.035 * g('baja')
  }
  // los dibujos de reemplazo: el que pide la pose (`v_<pieza>`) o el primero cuyo `cuando` se cumple
  const elegidos = {}, ocultas = new Set()
  const apunta = (n) => {
    let a = por[n]?.reposo ?? 0
    for (let o = J[n]; o && o !== r.parent; o = o.parent) a += o.rotation.z / RAD
    a = ((a % 360) + 540) % 360 - 180
    return Math.abs(a)
  }
  for (const [n, vs] of Object.entries(V.reemplazos)) {
    if (!vs.length) continue
    let e = -1
    if (p[`v_${n}`] != null) e = Math.min(vs.length, Math.round(p[`v_${n}`])) - 1
    else e = vs.findIndex((v) => Object.entries(v.cuando ?? {}).every(([c, [lo, hi]]) => { const x = c === 'apunta' ? apunta(n) : g(c); return x >= lo && x <= hi }))
    elegidos[n] = e
    if (e >= 0) for (const o of vs[e].oculta ?? []) ocultas.add(o)
  }
  for (const [n, m] of Object.entries(V.mallas)) {
    const e = elegidos[n] ?? -1
    m.visible = e < 0 && !ocultas.has(n)
    for (const [i, v] of (V.reemplazos[n] ?? []).entries()) v.g.visible = i === e && !ocultas.has(n)
  }
}

/**
 * Cómo está en el segundo t. `estado`: { capas: [{ accion, t, peso }] } para mezclar (lo usa `actuar`) o { accion } para
 * repetir una; sin nada, quieto. `rumbo` (radianes, como lo da `actuar`): si tiene perfil y va hacia un costado, se ve
 * de perfil mirando hacia allá.
 */
export function animar(grupo, t, estado = {}) {
  const D = grupo.userData.personaje
  if (!D) return
  let capas = estado.capas
  if (!Array.isArray(capas)) {
    const n = ANIMACIONES[estado.accion] ? estado.accion : ANIMACIONES[D.accion] ? D.accion : 'quieto', a = ANIMACIONES[n]
    capas = [{ accion: n, t: a.repite === false ? Math.min(t, a.d) : t % a.d, peso: 1 }]
  }
  let dePerfil = false, mira = 1
  if (D.fija) ({ perfil: dePerfil, mira } = D.fija)
  else if (D.perfil && Number.isFinite(estado.rumbo)) {
    const l = Math.sin(estado.rumbo)
    if (Math.abs(l) > 0.7) { dePerfil = true; mira = l < 0 ? -1 : 1 }
  }
  // la de frente se pone siempre (la revisión de movimiento la mira); la de perfil, cuando se ve
  const pf = mezclar(capas)
  poner(D.frente, pf, t)
  D.frente.caja.visible = !dePerfil
  if (D.perfil) {
    D.perfil.caja.visible = dePerfil
    if (dePerfil) {
      const pp = mezclar(capas, { ...ANIMACIONES, ...PERFIL })
      poner(D.perfil, pp, t)
      D.perfil.caja.scale.x = mira
      D.perfil.caja.position.x = pf.x ?? 0
    }
  }
}
