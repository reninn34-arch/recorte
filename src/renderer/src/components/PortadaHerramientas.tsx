import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { FUENTES_TEXTO } from '../../../shared/timeline'
import { Icon } from '../Icons'

/** Cierra algo flotante al tocar fuera de él o con Escape. */
function useFuera(abierto: boolean, ref: React.RefObject<HTMLElement | null>, onCerrar: () => void, ref2?: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => {
      const en = e.target as Node
      if (ref.current && !ref.current.contains(en) && !ref2?.current?.contains(en)) onCerrar()
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCerrar()
      }
    }
    window.addEventListener('mousedown', fuera)
    window.addEventListener('keydown', tecla, true)
    return () => {
      window.removeEventListener('mousedown', fuera)
      window.removeEventListener('keydown', tecla, true)
    }
  }, [abierto, ref, ref2, onCerrar])
}

/** Un botón de la barra que abre un panel flotante debajo. */
export function Desplegable({
  boton,
  titulo,
  activo,
  ancho = 240,
  className = '',
  alAbrir,
  children
}: {
  boton: ReactNode
  titulo: string
  activo?: boolean
  ancho?: number
  className?: string
  /** Se llama cada vez que se abre el panel (para refrescar lo que muestra). */
  alAbrir?: () => void
  children: (cerrar: () => void) => ReactNode
}) {
  const [abierto, setAbierto] = useState(false)
  /** Dónde va el panel en la pantalla (fijo: así no lo corta un panel que se desplaza, como el inspector). */
  const [sitio, setSitio] = useState<{ top?: number; bottom?: number; left: number; maxHeight: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const cerrar = () => setAbierto(false)
  useFuera(abierto, ref, cerrar, pop)
  const abrir = () => {
    alAbrir?.()
    const r = ref.current?.getBoundingClientRect()
    if (r) {
      const abajo = window.innerHeight - r.bottom - 16
      const arriba = r.top - 16
      const haciaArriba = abajo < 260 && arriba > abajo
      const alto = Math.min(520, Math.max(160, haciaArriba ? arriba : abajo))
      setSitio({
        left: Math.min(window.innerWidth - ancho - 8, Math.max(8, r.left + r.width / 2 - ancho / 2)),
        ...(haciaArriba ? { bottom: window.innerHeight - r.top + 8 } : { top: r.bottom + 8 }),
        maxHeight: alto
      })
    }
    setAbierto(true)
  }
  return (
    <div className="pt-desp" ref={ref}>
      <button className={`pt-boton ${className} ${abierto || activo ? 'is-on' : ''}`} title={titulo} aria-label={titulo} aria-expanded={abierto} onClick={() => (abierto ? cerrar() : abrir())}>
        {boton}
      </button>
      {abierto &&
        sitio &&
        // Va fuera, en la página: dentro de un panel que se desplaza (el inspector) quedaría cortado.
        createPortal(
          <div ref={pop} className="pt-pop" style={{ width: ancho, position: 'fixed', transform: 'none', zIndex: 100, ...sitio }} role="dialog" aria-label={titulo}>
            {children(cerrar)}
          </div>,
          document.body
        )}
    </div>
  )
}

const porCategoria = (c: string) => Object.keys(FUENTES_TEXTO).filter((k) => FUENTES_TEXTO[k].categoria === c)
const GRUPOS_LETRA: { id: string; nombre: string; letras: string[] }[] = [
  { id: 'todas', nombre: 'Todas', letras: Object.keys(FUENTES_TEXTO) },
  { id: 'basicas', nombre: 'Básicas', letras: Object.keys(FUENTES_TEXTO).filter((k) => !FUENTES_TEXTO[k].categoria) },
  { id: 'titulares', nombre: 'Titulares', letras: porCategoria('Titulares') },
  { id: 'divertidas', nombre: 'Divertidas', letras: porCategoria('Divertidas') },
  { id: 'manuscritas', nombre: 'Manuscritas', letras: porCategoria('Manuscritas') },
  { id: 'elegantes', nombre: 'Elegantes', letras: [...porCategoria('Elegantes'), 'elegante', 'cursiva'] },
  { id: 'mias', nombre: 'Mis letras', letras: [] }
]

/** La lista de letras: cada una escrita con su propia letra, con filtros arriba. */
export function ListaLetras({
  valor,
  onCambio,
  propias = [],
  biblioteca = [],
  onImportar,
  avisoImportar
}: {
  valor: string
  onCambio: (letra: string) => void
  propias?: { id: string; nombre: string; familia: string }[]
  /** Letras de la biblioteca del usuario que el proyecto aún no tiene (Google Fonts que trajo él o el agente). */
  biblioteca?: { id: string; nombre: string }[]
  /** «Importar mi letra»: el usuario trae un .ttf/.otf suyo a la biblioteca. */
  onImportar?: () => void
  avisoImportar?: string
}) {
  const [grupo, setGrupo] = useState('todas')
  const letras = GRUPOS_LETRA.find((g) => g.id === grupo)?.letras ?? []
  return (
    <div className="pt-letras">
      <div className="pt-chips">
        {GRUPOS_LETRA.map((g) => (
          <button key={g.id} className={grupo === g.id ? 'is-on' : ''} onClick={() => setGrupo(g.id)}>
            {g.nombre}
          </button>
        ))}
      </div>
      <div className="pt-letras-lista" role="listbox" aria-label="Letras">
        {letras.map((id) => {
          const f = FUENTES_TEXTO[id]
          return (
            <button
              key={id}
              role="option"
              aria-selected={valor === id}
              className={valor === id ? 'is-on' : ''}
              onClick={() => onCambio(id)}
              style={{ fontFamily: `"${f.familia}", Arial`, fontWeight: f.negrita ? 700 : 400, fontStyle: f.cursiva ? 'italic' : 'normal' }}
            >
              {f.nombre}
              {valor === id && <Icon name="check" size={14} />}
            </button>
          )
        })}
        {(grupo === 'todas' || grupo === 'mias') &&
          propias.map((l) => (
            <button key={l.id} role="option" aria-selected={valor === l.id} className={valor === l.id ? 'is-on' : ''} onClick={() => onCambio(l.id)} style={{ fontFamily: `"${l.familia}", Arial` }} title="Letra propia del proyecto">
              {l.nombre}
              {valor === l.id && <Icon name="check" size={14} />}
            </button>
          ))}
        {(grupo === 'todas' || grupo === 'mias') &&
          biblioteca.map((l) => (
            <button key={l.id} role="option" aria-selected={false} onClick={() => onCambio(l.id)} title="De tu biblioteca de letras: se copia a este proyecto al elegirla">
              {l.nombre}
            </button>
          ))}
        {grupo === 'mias' && !propias.length && !biblioteca.length && <p className="tl-dim et-vacio">Aquí van las letras que traes de Google Fonts (pídeselas al agente) para usarlas en cualquier proyecto.</p>}
      </div>
      {onImportar && (
        <div className="pt-letras-pie">
          <button type="button" className="chip" onClick={onImportar} title="Trae un archivo .ttf u .otf tuyo: queda en «Mis letras» y el agente también puede usarlo">
            Importar mi letra…
          </button>
          {avisoImportar && <p className="tl-dim et-vacio">{avisoImportar}</p>}
        </div>
      )}
    </div>
  )
}

const PALETA = [
  '#ffffff', '#d9d9d9', '#a6a6a6', '#737373', '#404040', '#1a1a1a', '#000000',
  '#ffd6d6', '#ff8a8a', '#ff3b3b', '#e3262e', '#a3141b', '#ffb36b', '#ff7a1a',
  '#fff3a3', '#ffe11a', '#f2c200', '#c9f26a', '#5fd35f', '#1f9e4a', '#0e5c32',
  '#c2f0ff', '#5fd7ff', '#1aa3ff', '#1f5fd3', '#14307a', '#b98aff', '#ff6fc2'
]

type ConGotero = { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }

/** El selector de color: el gotero, los colores del cuadro elegido y una paleta fija; o un hex a mano. */
export function SelectorColor({ valor, onCambio, deFoto, tituloFoto = 'Del cuadro' }: { valor: string; onCambio: (color: string) => void; deFoto: string[]; tituloFoto?: string }) {
  const [hex, setHex] = useState(valor)
  useEffect(() => setHex(valor), [valor])
  const Gotero = (window as unknown as ConGotero).EyeDropper
  const muestra = (c: string) => (
    <button key={c} className={`pt-muestra ${c.toLowerCase() === valor.toLowerCase() ? 'is-on' : ''}`} style={{ background: c }} title={c} aria-label={c} onClick={() => onCambio(c)} />
  )
  return (
    <div className="pt-color">
      <div className="pt-color-fila">
        {Gotero && (
          <button
            className="pt-boton"
            title="Tomar un color de la pantalla"
            aria-label="Tomar un color de la pantalla"
            onClick={() =>
              void new Gotero()
                .open()
                .then((r) => onCambio(r.sRGBHex))
                .catch(() => {})
            }
          >
            <Icon name="gotero" size={15} />
          </button>
        )}
        <span className="pt-muestra grande" style={{ background: valor }} />
        <input
          className="pt-hex"
          value={hex}
          spellCheck={false}
          aria-label="Color en hexadecimal"
          onChange={(e) => {
            const v = e.target.value.trim()
            setHex(v)
            const c = v.startsWith('#') ? v : `#${v}`
            if (/^#[0-9a-f]{6}$/i.test(c)) onCambio(c.toLowerCase())
          }}
        />
        <label className="pt-muestra otro" title="Otro color">
          <input type="color" value={valor} onChange={(e) => onCambio(e.target.value)} aria-label="Otro color" />
        </label>
      </div>
      {deFoto.length > 0 && (
        <>
          <span className="pt-sub">{tituloFoto}</span>
          <div className="pt-muestras">{deFoto.map(muestra)}</div>
        </>
      )}
      <span className="pt-sub">Colores</span>
      <div className="pt-muestras">{PALETA.map(muestra)}</div>
    </div>
  )
}

/** Los colores que más pesan en una imagen (para ofrecerlos en el selector), distintos entre sí. */
export function coloresDeImagen(img: HTMLImageElement | null, cuantos = 7): string[] {
  if (!img || !img.naturalWidth) return []
  try {
    const c = document.createElement('canvas')
    c.width = 48
    c.height = 48
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) return []
    ctx.drawImage(img, 0, 0, 48, 48)
    const datos = ctx.getImageData(0, 0, 48, 48).data
    const cubos = new Map<number, { n: number; r: number; g: number; b: number }>()
    for (let i = 0; i < datos.length; i += 4) {
      const r = datos[i]
      const g = datos[i + 1]
      const b = datos[i + 2]
      const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5)
      const x = cubos.get(k) ?? { n: 0, r: 0, g: 0, b: 0 }
      x.n++
      x.r += r
      x.g += g
      x.b += b
      cubos.set(k, x)
    }
    const lista = [...cubos.values()].sort((a, b) => b.n - a.n).map((x) => [x.r / x.n, x.g / x.n, x.b / x.n])
    const elegidos: number[][] = []
    for (const c of lista) {
      if (elegidos.every((e) => Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2]) > 48)) elegidos.push(c)
      if (elegidos.length >= cuantos) break
    }
    return elegidos.map((c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`)
  } catch {
    return []
  }
}
