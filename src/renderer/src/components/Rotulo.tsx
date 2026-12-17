import { particulasTitulo, tiemposAdornos } from '../../../shared/efectosTitulo'
import { Fragment, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react'
import {
  APARECER_S,
  bucleTexto,
  COLOR_PINTADO,
  DESENFOQUE_TEXTO,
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
import { anclajeRotulo, estiloRotulo, fondoTitulo } from '../rotulos'
import { animaEntero, entradaEntera, tamLetraRotulo } from '../../../shared/entradaTexto'

export { tamLetraRotulo }

/**
 * Un rótulo de la timeline como se ve: el mismo en el monitor y en el MP4 que pinta el motor (textos.tsx). Lo que
 * cambia en el monitor (elegirlo, arrastrarlo, sus tiradores) llega por `clase`, `estiloAntes`, los eventos y `children`.
 */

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
  edicion?: ReactNode
  children?: ReactNode
}

export function Rotulo({ r, tiempo, animado, letras, libre, giro, tamano, clase = '', estiloAntes, edicion, children, ...resto }: PropsRotulo) {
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
        ...(f ? { fontFamily: `"${f.css}", Arial, sans-serif`, fontWeight: f.negrita ? 700 : 400, fontStyle: f.cursiva ? 'italic' : 'normal' } : {}),
        ...fondoTitulo(r)
      }}
    >
      {edicion ?? (animado && r.animacion ? <TextoAnimado texto={r} dt={tiempo - r.inicio} /> : <ConClave texto={r} />)}
      {!edicion && (r.confeti || r.barrido) ? <Adornos titulo={r} dt={tiempo - r.inicio} /> : null}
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

/** «Píldora»: lo que tarda cada palabra en saltar a su sitio (como el estilo de subtítulos Píldora). */
const SALTO_PILDORA_S = 0.16
/** El rebote del salto (back.out(3) de GSAP): pasa un poco de 1 y vuelve. */
const rebote = (p: number): number => {
  const c = 3
  const x = Math.max(0, Math.min(1, p)) - 1
  return 1 + (c + 1) * x * x * x + c * x * x
}

/**
 * «Píldora» (el estilo de subtítulos de TikTok): cada palabra salta a su sitio cuando se dice y la que suena va sobre
 * una píldora de color (`pintado`). Las resaltadas (*así*) van en su color y, sobre la píldora, en blanco.
 */
function TextoPildora({ texto, dt }: { texto: TextoTL; dt: number }) {
  const tiempos = tiemposPalabras(texto)
  const pildora = texto.pintado ?? COLOR_PINTADO
  const clave = texto.colorClave ?? COLOR_PINTADO
  const piezas = partesClave(texto.texto).flatMap((p) => p.texto.split(/(\s+)/).map((x) => ({ x, clave: p.clave })))
  // Una palabra puede venir en trozos (*timidez*, con su coma pegada): todos sus trozos van con el tiempo de esa palabra.
  let n = -1
  let pegado = false
  return (
    <>
      {piezas.map(({ x, clave: esClave }, i) => {
        if (!x) return x
        if (/^\s+$/.test(x)) {
          pegado = false
          return x
        }
        if (!pegado) n++
        pegado = true
        const w = tiempos[n]
        const desde = w?.inicio ?? 0
        const suena = w ? dt >= desde && dt < desde + w.dura : false
        const p = (dt - desde) / SALTO_PILDORA_S
        const salto = rebote(p)
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              whiteSpace: 'pre',
              opacity: Math.max(0, Math.min(1, p)),
              borderRadius: '0.2em',
              padding: '0 0.16em',
              margin: '0 -0.16em',
              ...(p < 1 ? { transform: `translateY(${(0.25 * (1 - salto)).toFixed(3)}em) scale(${(0.55 + 0.45 * salto).toFixed(4)})` } : {}),
              ...(suena ? { background: pildora, textShadow: 'none', ...(esClave ? { color: '#ffffff' } : {}) } : esClave ? { color: clave } : {})
            }}
          >
            {x}
          </span>
        )
      })}
    </>
  )
}

function TextoAnimado({ texto, dt }: { texto: TextoTL; dt: number }) {
  // Las que mueven el rótulo entero las hace estiloAnimado sobre el rótulo (con su caja): aquí, la letra quieta.
  if (animaEntero(texto.animacion)) return <ConClave texto={texto} />
  if (texto.animacion === 'cascada') return <LetrasConRebote titulo={texto} dt={dt} />
  if (texto.animacion === 'pildora') return <TextoPildora texto={texto} dt={dt} />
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

function Adornos({ titulo, dt }: { titulo: TextoTL; dt: number }) {
  const { vuelo, inicio, paso } = tiemposAdornos(titulo)
  dt += titulo.relojEfectos?.pasado ?? 0
  const brillo = (dt - inicio) / paso
  return (
    <>
      {titulo.barrido && brillo >= 0 && brillo < 1 ? (
        <span aria-hidden style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', overflow: 'hidden', pointerEvents: 'none' }}>
          <span style={{
            position: 'absolute', top: '-30%', height: '160%', width: '32%', left: (-42 + 154 * brillo) + '%',
            transform: 'skewX(-22deg)', opacity: titulo.barrido,
            background: 'linear-gradient(90deg, transparent, #ffffff66 30%, white 52%, #ffffff44 78%, transparent)'
          }} />
        </span>
      ) : null}
      {titulo.confeti ? particulasTitulo(titulo.confeti, dt / vuelo).map((p, i) => (
        <span key={i} aria-hidden style={{
          position: 'absolute', pointerEvents: 'none', top: '50%', left: '50%', width: p.tam + 'em', height: p.tam + 'em',
          borderRadius: i % 3 ? '12%' : '50%', background: p.color, opacity: p.opacidad,
          transform: 'translate(-50%, -50%) translate(' + p.x + 'em,' + p.y + 'em) rotate(' + p.giro + 'deg) scaleX(' + p.escala + ')'
        }} />
      )) : null}
    </>
  )
}

function LetrasConRebote({ titulo, dt }: { titulo: TextoTL; dt: number }) {
  const letras = partesClave(titulo.texto).flatMap(p => Array.from(p.texto.normalize('NFC'), x => ({ x, clave: p.clave })))
  const n = letras.filter(l => l.x.trim()).length
  dt += titulo.relojEfectos?.pasado ?? 0
  const total = Math.min((titulo.relojEfectos?.duracion ?? titulo.duracion) * 0.9, 0.85, 0.23 + n * 0.037)
  const salto = Math.min(0.23, total * 0.55)
  let indice = 0
  return <>{letras.map(({ x, clave }, i) => {
    if (!x.trim()) return x
    const inicio = indice++ * (total - salto) / Math.max(1, n - 1)
    const p = Math.max(0, Math.min(1, (dt - inicio) / salto))
    const y = 0.49 * (1 - p) ** 2 - 0.15 * Math.sin(Math.PI * p)
    return <span key={i} style={{
      display: 'inline-block', opacity: Math.min(1, p * 1.7),
      transform: 'translateY(' + y + 'em) scale(' + (1 - y * 0.75) + ')',
      ...(clave ? { color: titulo.colorClave ?? COLOR_PINTADO } : {})
    }}>{x}</span>
  })}</>
}
