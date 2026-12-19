import { useEffect, useState } from 'react'
import { adaptarMovimiento, EFECTOS_TEXTO, textoEn, COLOR_BRILLO, ESTILOS_TEXTO_LISTOS, FUENTES_TEXTO, movimientoDeTexto, pintaDeTexto, type MovimientoTexto, type PintaTexto, type TextoTL } from '../../../shared/timeline'
import { fondoTitulo, sombraBrillo } from '../rotulos'
import type { EstiloTextoGuardado } from '../../../shared/api'
import { Rotulo } from './Rotulo'
import { Icon } from '../Icons'

/** Una muestra «Aa» con la pinta de un estilo: la letra, sus colores, su caja, su borde y su sombra (como el monitor). */
function Muestra({ pinta }: { pinta: PintaTexto }) {
  const f = pinta.fuente ? FUENTES_TEXTO[pinta.fuente] : FUENTES_TEXTO.normal
  const familia = f?.familia ?? 'Arial'
  const conCaja = !pinta.sinCaja
  return (
    <span
      className="et-aa"
      style={{
        fontFamily: `"${familia}", Arial, sans-serif`,
        fontWeight: f?.negrita ? 700 : 400,
        fontStyle: f?.cursiva ? 'italic' : 'normal',
        color: pinta.color ?? '#ffffff',
        background: conCaja ? (pinta.caja ?? '#000000b0') : 'transparent',
        padding: conCaja ? '0.08em 0.35em' : undefined,
        borderRadius: conCaja ? '0.2em' : undefined,
        textTransform: pinta.mayusculas ? 'uppercase' : 'none',
        WebkitTextStroke: !conCaja && pinta.contorno ? `${(pinta.contorno * 2).toFixed(3)}em ${pinta.colorContorno ?? '#000000'}` : undefined,
        paintOrder: 'stroke fill',
        textShadow: conCaja
          ? 'none'
          : [pinta.sombra ? `${pinta.sombra}em ${pinta.sombra}em 0 ${pinta.colorSombra ?? '#000000'}` : '', pinta.brillo ? sombraBrillo(pinta.brillo, pinta.colorBrillo ?? COLOR_BRILLO) : '']
              .filter(Boolean)
              .join(', ') || (pinta.contorno ? 'none' : '0 0 0.12em #000c'),
        letterSpacing: pinta.espaciado ? `${pinta.espaciado}em` : undefined,
        ...fondoTitulo(pinta)
      }}
    >
      Aa
    </span>
  )
}

/** Si dos pintas son la misma (para marcar el estilo que ya tiene el texto). */
function igual(a: object, b: object): boolean {
  return JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())
}

function VistaEfecto({ estilo, activo }: { estilo: EstiloTextoGuardado; activo: boolean }) {
  const [tiempo, setTiempo] = useState(0)
  useEffect(() => {
    if (!activo || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const inicio = performance.now()
    const reloj = window.setInterval(() => setTiempo(((performance.now() - inicio) / 1000) % 2.6), 40)
    return () => window.clearInterval(reloj)
  }, [activo])
  const base: TextoTL = { id: estilo.id, texto: estilo.id === 'trama-azul' ? 'este\ntexto' : estilo.id === 'cine-ritmo' ? 'Mi voz' : estilo.pinta.fuenteClave ? 'Mi *voz*' : 'Aa', inicio: 0, duracion: 2.6, posicion: 'centro', ...estilo.pinta }
  const titulo = { ...base, ...adaptarMovimiento(base, estilo.movimiento ?? {}) }
  const dt = activo ? tiempo : 1.4
  const r = textoEn(titulo, dt)
  return (
    <span className="et-vista">
      <Rotulo r={r} tiempo={dt} animado={activo && tiempo > 0} libre={{ x: r.x ?? 0.5, y: r.y ?? 0.5 }} giro={r.giro} estiloAntes={{ opacity: r.opacidad }} />
    </span>
  )
}

export function EstilosTexto({ proyecto, texto, onPoner }: { proyecto?: string; texto: TextoTL; onPoner: (pinta: PintaTexto, movimiento?: MovimientoTexto) => void }) {
  const [pestana, setPestana] = useState<'listos' | 'mios' | 'efectos'>('listos')
  const [mios, setMios] = useState<EstiloTextoGuardado[]>([])
  const [nombre, setNombre] = useState<string | null>(null)
  const [vista, setVista] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  useEffect(() => {
    let vivo = true
    void window.recorte
      .estilosTexto()
      .then((l) => vivo && setMios(l))
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [])
  const actual = pintaDeTexto(texto)
  function elegida(e: EstiloTextoGuardado) {
    if (!igual(actual, pintaDeTexto(e.pinta))) return false
    if (!e.movimiento) return true
    const objetivo = adaptarMovimiento(texto, e.movimiento)
    return igual(movimientoDeTexto(texto), movimientoDeTexto({ ...objetivo, duracion: texto.duracion }))
  }

  async function guardar() {
    if (!nombre?.trim() || guardando) return
    setGuardando(true)
    try {
      setMios(await window.recorte.estiloTextoGuardar(nombre.trim(), actual, movimientoDeTexto(texto), proyecto))
      setPestana('mios')
      setNombre(null)
      setError('')
    } catch {
      setError('No se pudo guardar el estilo. Vuelve a intentarlo.')
    } finally {
      setGuardando(false)
    }
  }

  const lista: EstiloTextoGuardado[] = pestana === 'listos' ? ESTILOS_TEXTO_LISTOS : pestana === 'efectos' ? EFECTOS_TEXTO : mios
  return (
    <div className="et">
      <div className="et-cabeza">
        <div className="at-pestanas et-pestanas" role="tablist" aria-label="Estilos del texto">
          <button role="tab" aria-selected={pestana === 'listos'} className={pestana === 'listos' ? 'is-on' : ''} onClick={() => setPestana('listos')}>
            Listos
          </button>
          <button role="tab" aria-selected={pestana === 'efectos'} className={pestana === 'efectos' ? 'is-on' : ''} onClick={() => setPestana('efectos')}>
            Efectos
          </button>
          <button role="tab" aria-selected={pestana === 'mios'} className={pestana === 'mios' ? 'is-on' : ''} onClick={() => setPestana('mios')}>
            Míos{mios.length ? ` · ${mios.length}` : ''}
          </button>
        </div>
      </div>
      {lista.length === 0 ? (
        <p className="tl-dim et-vacio">Aún no tienes estilos guardados. Arregla un texto como te guste y toca «Guardar este estilo como mío».</p>
      ) : (
        <div className={pestana === 'listos' ? 'et-rejilla' : 'et-rejilla et-animados'} role="listbox" aria-label={pestana === 'efectos' ? 'Efectos animados' : 'Estilos del texto'}>
          {lista.map((e) => (
            <div key={e.id} className="et-celda">
              <button role="option" onMouseEnter={() => setVista(e.id)} onMouseLeave={() => setVista('')}
                onFocus={() => setVista(e.id)} onBlur={() => setVista('')} aria-selected={elegida(e)} className={`et-tarjeta ${elegida(e) ? 'is-on' : ''}`} title={e.nombre} aria-label={e.nombre} onClick={() => onPoner(e.pinta, e.movimiento)}>
                {pestana === 'listos' ? <Muestra pinta={e.pinta} /> : <>
                  <VistaEfecto estilo={e} activo={vista === e.id} />
                  <span className="et-nombre">{e.nombre}</span>
                </>}
              </button>
              {pestana === 'mios' && (
                <button
                  className="et-borrar"
                  title={`Borrar «${e.nombre}»`}
                  aria-label={`Borrar «${e.nombre}»`}
                  onClick={() => void window.recorte.estiloTextoBorrar(e.id).then(setMios)}
                >
                  <Icon name="x" size={10} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {nombre === null ? (
        <button className="btn small ghost et-guardar" onClick={() => setNombre('Mi estilo ' + (mios.length + 1))}>
          <Icon name="plus" size={13} /> Guardar este estilo como mío
        </button>
      ) : (
        <div className="et-formulario" onKeyDown={e => {
          e.stopPropagation()
          if (e.key === 'Escape') setNombre(null)
        }}>
          <input autoFocus aria-label="Nombre del estilo" maxLength={40} value={nombre} onFocus={e => e.target.select()}
            onChange={e => setNombre(e.target.value)} onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); void guardar() }
            }} />
          <button className="btn small primary" disabled={guardando || !nombre.trim()} onClick={() => void guardar()}>Guardar</button>
          <button className="btn small ghost" disabled={guardando} aria-label="Cancelar" onClick={() => setNombre(null)}><Icon name="x" size={12} /></button>
          {error && <span role="alert">{error}</span>}
        </div>
      )}
    </div>
  )
}
