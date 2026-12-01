import { Fragment, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react'
import {
  APARECER_S,
  bucleTexto,
  COLOR_PINTADO,
  DESENFOQUE_TEXTO,
  juntarExtra,
  letraDe,
  letraOscura,
  partesClave,
  pasoAnimacion,
  porPalabras,
  salidaTexto,
  sinMarcas,
  tiemposPalabras,
  type LetraTL,
  type TextoTL
} from '../../../shared/timeline'
import { anclajeRotulo, estiloRotulo } from '../rotulos'

/**
 * Un rótulo de la timeline como se ve: el mismo en el monitor y en el MP4 que pinta el motor (textos.tsx). Lo que
 * cambia en el monitor (elegirlo, arrastrarlo, sus tiradores) llega por `clase`, `estiloAntes`, los eventos y `children`.
 */

/** El tamaño de la letra de los rótulos (la variable CSS --rotulo) en un cuadro de `cw` × `ch` píxeles. */
export function tamLetraRotulo(cw: number, ch: number): number {
  return Math.min(cw, ch) * (ch > cw ? 0.06 : 0.065) * 0.93
}

/** Las letras propias del proyecto como @font-face, con la URL de cada archivo. */
export function cssLetras(letras: LetraTL[] | undefined, url: (archivo: string) => string): string {
  return (letras ?? []).map((l) => `@font-face { font-family: "Recorte ${l.id}"; src: url("${url(l.archivo)}"); font-display: block; }`).join(' ')
}

export interface PropsRotulo extends Omit<HTMLAttributes<HTMLSpanElement>, 'style' | 'className'> {
  r: TextoTL
  /** El segundo de la timeline. */
  tiempo: number
  /** Con su entrada, su salida y su bucle (reproduciendo o en el MP4); si no, quieto como queda. */
  animado: boolean
  letras?: LetraTL[]
  /** Su sitio propio (centro, en fracción del cuadro), o null para arriba, al centro o abajo. */
  libre: { x: number; y: number } | null
  /** Mientras se gira o se agranda en el monitor, el giro o el tamaño nuevos. */
  giro?: number
  tamano?: number
  clase?: string
  estiloAntes?: CSSProperties
  children?: ReactNode
}

export function Rotulo({ r, tiempo, animado, letras, libre, giro, tamano, clase = '', estiloAntes, children, ...resto }: PropsRotulo) {
  const f = letraDe(r.fuente, letras)
  const t = tamano ?? r.tamano
  return (
    <span
      {...resto}
      className={`monitor-rotulo ${libre ? 'libre' : r.posicion} ${r.sinCaja ? 'sin-caja' : ''} ${r.sinCaja && letraOscura(r) ? 'tinta' : ''} ${clase} ${r.detras ? 'detras' : ''}`}
      data-texto={r.id}
      style={{
        ...estiloAntes,
        ...(libre ? { left: `${libre.x * 100}%`, top: `${libre.y * 100}%`, ...anclajeRotulo(r, giro) } : {}),
        ...estiloRotulo(r),
        ...(animado && (r.salida || r.bucle || animaEntero(r.animacion)) ? estiloAnimado(r, tiempo - r.inicio, libre ? String(anclajeRotulo(r, giro).transform) : null) : {}),
        ...(t ? { fontSize: `calc(var(--rotulo) * ${t})` } : {}),
        ...(r.color ? { color: r.color } : {}),
        ...(r.caja && !r.sinCaja ? { background: r.caja } : {}),
        // La letra: una de la lista o una propia del proyecto (registrada con @font-face, cssLetras).
        ...(f ? { fontFamily: `"${f.css}", Arial, sans-serif`, fontWeight: f.negrita ? 700 : 400, fontStyle: f.cursiva ? 'italic' : 'normal' } : {})
      }}
    >
      {animado && r.animacion ? <TextoAnimado texto={r} dt={tiempo - r.inicio} /> : <ConClave texto={r} />}
      {children}
    </span>
  )
}

/** Un rótulo que aparece palabra a palabra, letra a letra, con rebote o subiendo (como en el MP4). */
/** El texto con sus palabras resaltadas (las de entre *asteriscos*) en su color. */
function ConClave({ texto }: { texto: TextoTL }) {
  const partes = partesClave(texto.texto)
  if (partes.length <= 1 && !partes[0]?.clave) return <>{sinMarcas(texto.texto)}</>
  return (
    <>
      {partes.map((p, i) =>
        p.clave ? (
          <span key={i} style={{ color: texto.colorClave ?? COLOR_PINTADO }}>
            {p.texto}
          </span>
        ) : (
          <Fragment key={i}>{p.texto}</Fragment>
        )
      )}
    </>
  )
}

/**
 * Un rótulo yéndose (salidaTexto): su opacidad (por la suya), su escala y su desenfoque. Se encoge hacia su punto de
 * anclaje, como en el MP4 (arriba, abajo o su sitio propio).
 */
/** Las entradas que mueven el rótulo entero (con su caja, como en el MP4): no las de palabra o letra a letra. */
const animaEntero = (a: TextoTL['animacion']): boolean =>
  a === 'pop' || a === 'rotulo' || a === 'subir' || a === 'desenfoque' || a === 'zoom' || a === 'izquierda' || a === 'derecha' || a === 'juntar'

/** Cómo está la entrada de un rótulo que se anima entero `dt` segundos después de aparecer (lo mismo que animarAss). */
function entradaEntera(r: TextoTL, dt: number): { opacidad: number; escala: number; sube: number; desenfoque: number; lado?: number; espacio?: number } {
  if (r.animacion === 'pop') {
    const e = dt < 0.13 ? 0.45 + (dt / 0.13) * 0.72 : dt < 0.24 ? 1.17 - ((dt - 0.13) / 0.11) * 0.17 : 1
    return { opacidad: Math.min(1, dt / 0.08), escala: e, sube: 0, desenfoque: 0 }
  }
  if (r.animacion === 'rotulo') return { opacidad: Math.min(1, dt / 0.15), escala: 0.86 + 0.14 * Math.min(1, dt / 0.2), sube: 0, desenfoque: 0 }
  if (r.animacion === 'subir') return { opacidad: Math.min(1, dt / 0.25), escala: 1, sube: Math.max(0, 1 - dt / 0.35), desenfoque: 0 }
  if (r.animacion === 'desenfoque') return { opacidad: Math.min(1, dt / 0.25), escala: 1, sube: 0, desenfoque: DESENFOQUE_TEXTO * (1 - Math.min(1, dt / 0.35)) }
  if (r.animacion === 'zoom') return { opacidad: Math.min(1, dt / 0.2), escala: 1.6 - 0.6 * Math.min(1, dt / 0.3), sube: 0, desenfoque: 0 }
  // Las letras se juntan: entran separadas (con su caja más ancha) y se acercan hasta su espaciado.
  if (r.animacion === 'juntar') return { opacidad: Math.min(1, dt / 0.25), escala: 1, sube: 0, desenfoque: 0, espacio: juntarExtra(dt) }
  // Desde un lado: lo que le falta por llegar, hacia la izquierda (-) o la derecha (+).
  if (r.animacion === 'izquierda' || r.animacion === 'derecha')
    return { opacidad: Math.min(1, dt / 0.25), escala: 1, sube: 0, desenfoque: 0, lado: (r.animacion === 'izquierda' ? -1 : 1) * Math.max(0, 1 - dt / 0.35) }
  return { opacidad: 1, escala: 1, sube: 0, desenfoque: 0 }
}

/**
 * Un rótulo entrando o yéndose, entero (la letra y su caja, como el MP4): su opacidad (por la suya), su escala, lo que
 * sube y su desenfoque. Se escala sobre su punto de anclaje, después de colocarlo.
 */
function estiloAnimado(r: TextoTL, dt: number, transformLibre: string | null): CSSProperties {
  const s = salidaTexto(r, dt)
  const e = animaEntero(r.animacion) ? entradaEntera(r, dt) : { opacidad: 1, escala: 1, sube: 0, desenfoque: 0 }
  const lado = e.lado ?? 0
  // El bucle (late, se balancea…) mientras está, encima de todo lo demás.
  const bu = bucleTexto(r, dt)
  const escala = s.escala * e.escala * bu.escala
  const base = transformLibre ?? (r.posicion === 'centro' ? 'translate(-50%, -50%)' : 'translateX(-50%)')
  // Con caja, el MP4 la centra en su sitio (y la escala sobre su centro); sin caja, arriba o abajo se ancla en su borde.
  const borde = !transformLibre && r.sinCaja && r.posicion !== 'centro'
  const desenfoque = s.desenfoque + e.desenfoque
  return {
    opacity: (r.opacidad ?? 1) * s.opacidad * e.opacidad,
    ...(escala !== 1 || e.sube > 0 || lado !== 0 || bu.giro !== 0
      ? {
          transform: `${base}${e.sube > 0 ? ` translateY(${(e.sube * 0.6).toFixed(3)}em)` : ''}${lado !== 0 ? ` translateX(${(lado * 1.2).toFixed(3)}em)` : ''}${bu.giro !== 0 ? ` rotate(${bu.giro.toFixed(2)}deg)` : ''}${escala !== 1 ? ` scale(${escala.toFixed(4)})` : ''}`,
          ...(borde ? { transformOrigin: r.posicion === 'arriba' ? 'center top' : 'center bottom' } : {})
        }
      : {}),
    ...(desenfoque > 0.0005 ? { filter: `blur(${desenfoque.toFixed(3)}em)` } : {}),
    ...(e.espacio && e.espacio > 0.0005 ? { letterSpacing: `${((r.espaciado ?? 0) + e.espacio).toFixed(4)}em` } : {})
  }
}

/** Lo que tarda cada palabra en pasar de borrosa a nítida (como el MP4: PALABRA_NITIDA_S en exportar.ts). */
const PALABRA_NITIDA_S = 0.3

function TextoAnimado({ texto, dt }: { texto: TextoTL; dt: number }) {
  // Las que mueven el rótulo entero las hace estiloAnimado sobre el rótulo (con su caja): aquí, la letra quieta.
  if (animaEntero(texto.animacion)) return <ConClave texto={texto} />
  const paso = pasoAnimacion(texto)
  const tiempos = tiemposPalabras(texto)
  if (texto.animacion === 'pintar') {
    // Karaoke: la frase entera en su color y cada palabra se rellena del color pintado mientras se dice (como el MP4).
    const pintado = texto.pintado ?? COLOR_PINTADO
    let k = 0
    return (
      <>
        {sinMarcas(texto.texto).split(/(\s+)/).map((x, i) => {
          if (!x || /^\s+$/.test(x)) return x
          const w = tiempos[k++]
          const p = w ? Math.max(0, Math.min(1, (dt - w.inicio) / w.dura)) : 0
          return (
            <span key={i} className="texto-pintar">
              {x}
              <span className="texto-pintar-color" aria-hidden style={{ color: pintado, clipPath: `inset(-20% ${((1 - p) * 100).toFixed(2)}% -20% -2%)` }}>
                {x}
              </span>
            </span>
          )
        })}
      </>
    )
  }
  // Palabra a palabra (con su color si está entre *asteriscos*) o letra a letra.
  const piezas =
    porPalabras(texto.animacion)
      ? partesClave(texto.texto).flatMap((p) => p.texto.split(/(\s+)/).map((x) => ({ x, clave: p.clave })))
      : Array.from(sinMarcas(texto.texto)).map((x) => ({ x, clave: false }))
  let n = 0
  return (
    <>
      {piezas.map(({ x, clave }, i) => {
        if (!x || /^\s+$/.test(x)) return x
        const desde = porPalabras(texto.animacion) ? (tiempos[n]?.inicio ?? n * paso) : n * paso
        n++
        // De borrosa a nítida: aparece y se aclara a la vez (\blur en el MP4).
        const nitida = texto.animacion === 'palabras-desenfoque'
        const op = Math.max(0, Math.min(1, (dt - desde) / (nitida ? PALABRA_NITIDA_S : APARECER_S)))
        return (
          <span
            key={i}
            style={{
              opacity: op,
              ...(nitida && op < 1 ? { display: 'inline-block', filter: `blur(${(DESENFOQUE_TEXTO * (1 - op)).toFixed(3)}em)` } : {}),
              ...(clave ? { color: texto.colorClave ?? COLOR_PINTADO } : {})
            }}
          >
            {x}
          </span>
        )
      })}
    </>
  )
}
