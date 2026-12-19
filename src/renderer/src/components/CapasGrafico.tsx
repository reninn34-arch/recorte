import { useState } from 'react'
import {
  capaEnRuta,
  conCapaCambiada,
  conCapaLlevada,
  DESENFOQUE_CRISTAL,
  hayCapaVisible,
  normalizarGrafico,
  type CapaGrafico,
  type EntradaParte,
  type Grafico,
  type RutaCapa
} from '../../../shared/grafico'
import type { MedioProyecto } from '../../../shared/types'
import { Icon } from '../Icons'

type Ruta = RutaCapa

/** El tipo de lo que se arrastra en la lista (para no confundirlo con un medio de la biblioteca). */
const TIPO_ARRASTRE_CAPA = 'application/x-recorte-capa-grafico'

const mismaRuta = (a: Ruta | null | undefined, b: Ruta | null | undefined) => Boolean(a && b && a.length === b.length && a.every((v, k) => v === b[k]))
const mismoPadre = (a: Ruta, b: Ruta) => a.length === b.length && a.slice(0, -1).every((v, k) => v === b[k])

/** La capa que se elige sola al abrir un gráfico: el primer texto desde arriba (o la de encima de todo). */
export function rutaPorDefecto(capas: CapaGrafico[]): Ruta | null {
  const buscar = (l: CapaGrafico[], base: Ruta): Ruta | null => {
    for (let i = l.length - 1; i >= 0; i--) {
      const c = l[i]
      if (c.tipo === 'texto') return [...base, i]
      if (c.tipo === 'grupo') {
        const r = buscar(c.capas, [...base, i])
        if (r) return r
      }
    }
    return null
  }
  return buscar(capas, []) ?? (capas.length ? [capas.length - 1] : null)
}

const ENTRADAS: { id: EntradaParte; nombre: string }[] = [
  { id: 'pop', nombre: 'Pop' },
  { id: 'despliegue', nombre: 'Despliegue de puntos' },
  { id: 'fundido', nombre: 'Fundido' },
  { id: 'izquierda', nombre: 'Desde la izquierda' },
  { id: 'derecha', nombre: 'Desde la derecha' },
  { id: 'arriba', nombre: 'Desde arriba' },
  { id: 'abajo', nombre: 'Desde abajo' }
]

/** Las capas sin los grupos que quedaron vacíos. */
function sinVacios(capas: CapaGrafico[]): CapaGrafico[] {
  return capas.flatMap((c): CapaGrafico[] => {
    if (c.tipo !== 'grupo') return [c]
    const dentro = sinVacios(c.capas)
    return dentro.length ? [{ ...c, capas: dentro }] : []
  })
}

const NOMBRE: Record<CapaGrafico['tipo'], string> = { forma: 'Forma', texto: 'Texto', imagen: 'Imagen', grupo: 'Grupo' }

/**
 * Un gráfico por capas (como un gráfico esencial de Premiere o el panel de capas de CapCut): la lista de sus capas, de
 * arriba (la que se ve encima) abajo, con su ojo, su candado y su nombre, que se ordenan arrastrándolas; y debajo, lo que
 * se cambia de la capa elegida: el texto, los colores, el cristal, el brillo, la sombra, su sitio y cómo entra. La capa
 * elegida es la misma que se mueve en el monitor.
 */
export function CapasGrafico({
  grafico,
  letras,
  imagenes,
  hayLogo,
  onCambiar,
  elegida: elegidaFuera,
  onElegir: onElegirFuera
}: {
  grafico: Grafico
  letras: { id: string; nombre: string }[]
  imagenes: MedioProyecto[]
  hayLogo: boolean
  onCambiar: (g: Grafico) => void
  /** La capa elegida (la comparte con el monitor); sin ella, la lleva este panel. */
  elegida?: Ruta | null
  onElegir?: (r: Ruta | null) => void
}) {
  const capas = grafico.capas ?? []
  const [elegidaPropia, setElegidaPropia] = useState<Ruta | null>(null)
  const pedida = onElegirFuera ? elegidaFuera : elegidaPropia
  const elegir = (r: Ruta | null) => (onElegirFuera ? onElegirFuera(r) : setElegidaPropia(r))
  // La elegida, si sigue ahí; si no (o no hay), la de por defecto. En una parte, solo esa capa y las suyas.
  const enParte = (r: Ruta | null | undefined) => !grafico.parte || (r?.[0] === grafico.parte.capa)
  const ruta: Ruta | null = pedida && capaEnRuta(capas, pedida) && enParte(pedida) ? pedida : grafico.parte ? [grafico.parte.capa] : rutaPorDefecto(capas)
  const elegidaCapa = capaEnRuta(capas, ruta)
  const [arrastrada, setArrastrada] = useState<Ruta | null>(null)
  const [sobre, setSobre] = useState<Ruta | null>(null)
  // Animado por partes: cada capa de arriba del todo es su capa del video, así que esas no se cambian de sitio ni se quitan.
  const porPartes = Boolean(grafico.parte)
  const cambiar = (ruta: Ruta, c: Partial<CapaGrafico>) => onCambiar({ ...grafico, capas: conCapaCambiada(capas, ruta, (x) => ({ ...x, ...c }) as CapaGrafico) })
  const sinLa = (r: Ruta) => ({ ...grafico, capas: conCapaCambiada(capas, r, () => null) })
  // Quitar una capa vale si el gráfico sigue siendo válido y no se queda sin nada que se vea (contando lo que oculta un
  // grupo); un grupo vacío se va con ella.
  const sePuedeQuitar = (r: Ruta) => {
    // Lo que queda, tal como se dibuja (sin los textos vacíos que el normalizador quita).
    const queda = normalizarGrafico(sinLa(r))
    return queda !== null && (!hayCapaVisible(normalizarGrafico(grafico)?.capas ?? []) || hayCapaVisible(queda.capas ?? []))
  }
  const quitar = (r: Ruta) => {
    if (!sePuedeQuitar(r)) return
    onCambiar({ ...grafico, capas: sinVacios(sinLa(r).capas) })
    elegir(null)
  }
  const llevar = (r: Ruta, hasta: number) => {
    onCambiar({ ...grafico, capas: conCapaLlevada(capas, r, hasta) })
    elegir([...r.slice(0, -1), Math.max(0, hasta)])
  }
  const numero = (v: string, d: number) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d)
  // Una capa dentro de un grupo bloqueado también lo está.
  const bloqueadaEn = (r: Ruta) => r.some((_, k) => Boolean(capaEnRuta(capas, r.slice(0, k + 1))?.bloqueada))

  const deslizador = (etiqueta: string, valor: number | undefined, poner: (v: number | undefined) => void, max = 1, paso = 0.05) => (
    <label className="pz-campo">
      <span>{etiqueta}</span>
      <input type="range" min={0} max={max} step={paso} value={valor ?? 0} onChange={(x) => poner(Number(x.target.value) || undefined)} />
    </label>
  )

  const nombreDe = (c: CapaGrafico, i: number) => c.nombre || (c.tipo === 'texto' ? c.texto.split('\n')[0].slice(0, 30) || `Texto ${i + 1}` : `${NOMBRE[c.tipo]} ${i + 1}`)

  /** Una fila de la lista: ojo, candado y nombre; se elige con un toque y se ordena arrastrándola entre sus hermanas. */
  const fila = (c: CapaGrafico, r: Ruta, hondura: number): React.JSX.Element[] => {
    const i = r[r.length - 1]
    const fija = porPartes && hondura === 0
    const esElegida = mismaRuta(r, ruta)
    const destino = Boolean(arrastrada && sobre && mismaRuta(r, sobre) && !mismaRuta(arrastrada, r))
    const filas = [
      <div
        key={r.join('-')}
        className={`gr-capa-fila ${esElegida ? 'is-elegida' : ''} ${c.oculta ? 'is-oculta' : ''} ${destino ? 'is-destino' : ''}`}
        style={{ paddingLeft: 4 + 14 * hondura }}
        role="option"
        aria-selected={esElegida}
        tabIndex={0}
        draggable={!fija}
        title={fija ? undefined : 'Toca para cambiarla · arrástrala para ponerla encima o debajo'}
        onClick={() => elegir(r)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            elegir(r)
          }
        }}
        onDragStart={(e) => {
          e.dataTransfer.setData(TIPO_ARRASTRE_CAPA, JSON.stringify(r))
          e.dataTransfer.effectAllowed = 'move'
          setArrastrada(r)
        }}
        onDragEnd={() => {
          setArrastrada(null)
          setSobre(null)
        }}
        onDragOver={(e) => {
          // Solo entre hermanas (dentro del mismo grupo): sacarla de un grupo cambiaría dónde se ve.
          if (!arrastrada || fija || !mismoPadre(arrastrada, r)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          if (!mismaRuta(sobre, r)) setSobre(r)
        }}
        onDrop={(e) => {
          e.preventDefault()
          const desde = arrastrada
          setArrastrada(null)
          setSobre(null)
          if (desde && mismoPadre(desde, r) && !mismaRuta(desde, r)) llevar(desde, i)
        }}
      >
        <button
          className={`gr-capa-boton ${c.oculta ? '' : 'is-on'}`}
          title={c.oculta ? 'Mostrar' : 'Ocultar'}
          aria-label={c.oculta ? 'Mostrar' : 'Ocultar'}
          onClick={(e) => {
            e.stopPropagation()
            cambiar(r, { oculta: c.oculta ? undefined : true })
          }}
        >
          <Icon name={c.oculta ? 'ojo-no' : 'ojo'} size={12} />
        </button>
        <button
          className={`gr-capa-boton ${c.bloqueada ? 'is-on' : ''}`}
          title={c.bloqueada ? 'Desbloquear' : 'Bloquear (para no cambiarla sin querer)'}
          aria-label={c.bloqueada ? 'Desbloquear' : 'Bloquear'}
          onClick={(e) => {
            e.stopPropagation()
            cambiar(r, { bloqueada: c.bloqueada ? undefined : true })
          }}
        >
          <Icon name={c.bloqueada ? 'candado' : 'candado-abierto'} size={12} />
        </button>
        <span className="gr-capa-nombre">{nombreDe(c, i)}</span>
        <span className="gr-capa-tipo">{NOMBRE[c.tipo]}</span>
      </div>
    ]
    if (c.tipo === 'grupo') for (const j of [...c.capas.keys()].reverse()) filas.push(...fila(c.capas[j], [...r, j], hondura + 1))
    return filas
  }

  /** Lo que se cambia de la capa elegida. */
  const controlesDe = (c: CapaGrafico, ruta: Ruta) => {
    const i = ruta[ruta.length - 1]
    const hondura = ruta.length - 1
    const hermanas = hondura === 0 ? capas.length : ((capaEnRuta(capas, ruta.slice(0, -1)) as Extract<CapaGrafico, { tipo: 'grupo' }> | undefined)?.capas.length ?? 1)
    const bloqueada = bloqueadaEn(ruta)
    return (
      <div className="gr-elemento">
        <div className="gr-cabeza">
          <span>{nombreDe(c, i)}{bloqueada && ' · bloqueada'}</span>
          {/* La lista va de la de encima a la de abajo: «subir» la pone más arriba (encima de la otra). */}
          {!(porPartes && hondura === 0) && !bloqueada && (
            <span className="gr-acciones">
              <button className="chip" title="Encima" disabled={i === hermanas - 1} onClick={() => llevar(ruta, i + 1)}>
                ↑
              </button>
              <button className="chip" title="Debajo" disabled={i === 0} onClick={() => llevar(ruta, i - 1)}>
                ↓
              </button>
              <button className="chip" title="Quitar" disabled={!sePuedeQuitar(ruta)} onClick={() => quitar(ruta)}>
                <Icon name="trash" size={12} />
              </button>
            </span>
          )}
        </div>
        {bloqueada && <p className="tl-dim">Está bloqueada: quítale el candado en la lista para cambiarla.</p>}
        <fieldset className="gr-campos" disabled={bloqueada}>
          <label className="pz-campo">
            <span>Nombre</span>
            <input className="tl-texto-input" value={c.nombre ?? ''} placeholder={nombreDe({ ...c, nombre: undefined } as CapaGrafico, i)} maxLength={40} onChange={(x) => cambiar(ruta, { nombre: x.target.value || undefined })} />
          </label>
        {c.tipo === 'texto' && (
          <>
            <textarea className="tl-texto-input gr-texto" rows={Math.min(4, c.texto.split('\n').length)} value={c.texto} onChange={(x) => cambiar(ruta, { texto: x.target.value })} />
            <div className="gr-fila">
              <label className="pz-campo">
                <span>Tamaño</span>
                <input className="tl-texto-input" type="number" min={8} max={600} value={c.tamano} onChange={(x) => cambiar(ruta, { tamano: numero(x.target.value, c.tamano) })} />
              </label>
              <label className="pz-campo">
                <span>Color</span>
                <input type="color" className="tl-color" value={c.color} onChange={(x) => cambiar(ruta, { color: x.target.value })} />
              </label>
              <label className="pz-campo">
                <span>Degradado</span>
                <span className="pz-color">
                  <input type="checkbox" checked={Boolean(c.color2)} onChange={(x) => cambiar(ruta, { color2: x.target.checked ? '#ffffff' : undefined, angulo: x.target.checked ? 90 : undefined })} />
                  {c.color2 && <input type="color" className="tl-color" value={c.color2} onChange={(x) => cambiar(ruta, { color2: x.target.value })} />}
                </span>
              </label>
            </div>
            <div className="gr-fila">
              <label className="pz-campo">
                <span>Letra</span>
                <select value={c.fuente ?? 'normal'} onChange={(x) => cambiar(ruta, { fuente: x.target.value === 'normal' ? undefined : x.target.value })}>
                  {letras.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className="pz-campo">
                <span>Grosor</span>
                <select value={c.peso} onChange={(x) => cambiar(ruta, { peso: Number(x.target.value) })}>
                  <option value={400}>Normal</option>
                  <option value={600}>Media</option>
                  <option value={700}>Negrita</option>
                  <option value={900}>Negra</option>
                </select>
              </label>
            </div>
          </>
        )}
        {c.tipo === 'forma' && (
          <>
            <div className="gr-fila">
              <label className="pz-campo">
                <span>Relleno</span>
                <span className="pz-color">
                  <input
                    type="checkbox"
                    checked={Boolean(c.relleno)}
                    disabled={Boolean(c.relleno) && !c.borde && !c.cristal}
                    title={c.relleno && !c.borde && !c.cristal ? 'Una forma sin borde ni cristal necesita relleno' : undefined}
                    onChange={(x) => cambiar(ruta, { relleno: x.target.checked ? '#ffffff' : undefined, relleno2: undefined })}
                  />
                  {c.relleno && <input type="color" className="tl-color" value={c.relleno} onChange={(x) => cambiar(ruta, { relleno: x.target.value })} />}
                </span>
              </label>
              {c.relleno && (
                <label className="pz-campo">
                  <span>Degradado</span>
                  <span className="pz-color">
                    <input type="checkbox" checked={Boolean(c.relleno2)} onChange={(x) => cambiar(ruta, { relleno2: x.target.checked ? '#000000' : undefined, angulo: x.target.checked ? 90 : undefined })} />
                    {c.relleno2 && <input type="color" className="tl-color" value={c.relleno2} onChange={(x) => cambiar(ruta, { relleno2: x.target.value })} />}
                  </span>
                </label>
              )}
              <label className="pz-campo">
                <span>Cristal</span>
                <span className="pz-color">
                  <input
                    type="checkbox"
                    checked={Boolean(c.cristal)}
                    disabled={Boolean(c.cristal) && !c.relleno && !c.borde}
                    title={c.cristal && !c.relleno && !c.borde ? 'Una forma sin relleno ni borde necesita el cristal' : undefined}
                    onChange={(x) => cambiar(ruta, { cristal: x.target.checked ? { tinte: '#ffffff', opacidad: 0.35 } : undefined })}
                  />
                  {c.cristal && <input type="color" className="tl-color" value={c.cristal.tinte} onChange={(x) => cambiar(ruta, { cristal: { ...c.cristal!, tinte: x.target.value } })} />}
                </span>
              </label>
            </div>
            {c.cristal && deslizador('Tinte del cristal', c.cristal.opacidad ?? 0.35, (v) => cambiar(ruta, { cristal: { ...c.cristal!, opacidad: v ?? 0 } }))}
            {/* Cuánto desenfoca el video que tiene detrás (px de diseño; sin poner, 24). En 0, deja verlo nítido. */}
            {c.cristal && deslizador('Desenfoca lo de detrás', c.cristal.desenfoque ?? DESENFOQUE_CRISTAL, (v) => cambiar(ruta, { cristal: { ...c.cristal!, desenfoque: v ?? 0 } }), 60, 1)}
            <div className="gr-fila">
              <label className="pz-campo">
                <span>Ancho</span>
                <input className="tl-texto-input" type="number" min={1} max={8000} value={c.ancho} onChange={(x) => cambiar(ruta, { ancho: numero(x.target.value, c.ancho) })} />
              </label>
              <label className="pz-campo">
                <span>Alto</span>
                <input className="tl-texto-input" type="number" min={1} max={8000} value={c.alto} onChange={(x) => cambiar(ruta, { alto: numero(x.target.value, c.alto) })} />
              </label>
            </div>
            <div className="gr-fila">
              {deslizador('Brillo por dentro', c.brilloDentro, (v) => cambiar(ruta, { brilloDentro: v, colorBrilloDentro: v ? (c.colorBrilloDentro ?? '#ffffff') : undefined }))}
              {c.brilloDentro !== undefined && <input type="color" className="tl-color" value={c.colorBrilloDentro ?? '#ffffff'} onChange={(x) => cambiar(ruta, { colorBrilloDentro: x.target.value })} />}
            </div>
          </>
        )}
        {c.tipo === 'imagen' && (
          <div className="gr-fila">
            <label className="pz-campo">
              <span>Imagen</span>
              <select value={c.medio} onChange={(x) => cambiar(ruta, { medio: x.target.value })}>
                {hayLogo && <option value="logo">El logo de la marca</option>}
                {imagenes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="pz-campo">
              <span>Alto</span>
              <input className="tl-texto-input" type="number" min={8} max={1600} value={c.alto} onChange={(x) => cambiar(ruta, { alto: numero(x.target.value, c.alto) })} />
            </label>
          </div>
        )}
        <div className="gr-fila">
          {deslizador('Brillo', c.brillo, (v) => cambiar(ruta, { brillo: v, colorBrillo: v ? (c.colorBrillo ?? '#ffffff') : undefined }))}
          {c.brillo !== undefined && <input type="color" className="tl-color" value={c.colorBrillo ?? '#ffffff'} onChange={(x) => cambiar(ruta, { colorBrillo: x.target.value })} />}
        </div>
        <div className="gr-fila">
          {deslizador('Sombra', c.sombra, (v) => cambiar(ruta, { sombra: v, colorSombra: v ? (c.colorSombra ?? '#000000') : undefined }))}
          {deslizador('Opacidad', c.opacidad ?? 1, (v) => cambiar(ruta, { opacidad: v === undefined ? 0 : v >= 0.995 ? undefined : v }))}
        </div>
        <div className="gr-fila">
          <label className="pz-campo">
            <span>X</span>
            <input className="tl-texto-input" type="number" value={c.x} onChange={(x) => cambiar(ruta, { x: numero(x.target.value, c.x) })} />
          </label>
          <label className="pz-campo">
            <span>Y</span>
            <input className="tl-texto-input" type="number" value={c.y} onChange={(x) => cambiar(ruta, { y: numero(x.target.value, c.y) })} />
          </label>
          <label className="pz-campo">
            <span>Giro</span>
            <input className="tl-texto-input" type="number" min={-360} max={360} value={c.giro ?? 0} onChange={(x) => cambiar(ruta, { giro: numero(x.target.value, 0) || undefined })} />
          </label>
        </div>
        {hondura === 0 && !porPartes && capas.length > 1 && (
          <div className="gr-fila">
            <label className="pz-campo">
              <span>Entra</span>
              <select value={c.entrada ?? ''} onChange={(x) => cambiar(ruta, { entrada: (x.target.value || undefined) as EntradaParte | undefined })}>
                <option value="">Con el gráfico</option>
                {ENTRADAS.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="pz-campo">
              <span>Después de (s)</span>
              <input className="tl-texto-input" type="number" min={0} max={10} step={0.05} value={c.retraso ?? 0} onChange={(x) => cambiar(ruta, { retraso: numero(x.target.value, 0) || undefined })} />
            </label>
          </div>
        )}
        </fieldset>
      </div>
    )
  }

  return (
    <>
      <p className="tl-dim">
        Capas de {grafico.lienzo?.ancho ?? 0} × {grafico.lienzo?.alto ?? 0}. La de arriba de la lista es la que se ve encima. Toca una para cambiarla, o haz doble clic en ella en el monitor y arrástrala (Esc para dejarla).
      </p>
      <div className="gr-capas" role="listbox" aria-label="Capas del gráfico">
        {(grafico.parte ? [grafico.parte.capa] : [...capas.keys()].reverse()).flatMap((i) => fila(capas[i], [i], 0))}
      </div>
      {elegidaCapa && ruta && controlesDe(elegidaCapa, ruta)}
    </>
  )
}
